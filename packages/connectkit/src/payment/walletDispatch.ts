/**
 * Opt-in hooks around the moment a payment is handed to a wallet.
 *
 * An integrator that must make sure a payment is dispatched to a wallet at
 * most once (for example across tabs or devices, with a server-side lock) can
 * pass `beforeWalletDispatch` and `onWalletDispatchResult` to RozoPayButton.
 *
 * - `beforeWalletDispatch(ctx)` is awaited immediately before every wallet
 *   send request for the payment. If it throws or rejects, no wallet request
 *   is made and the error propagates to the payment UI.
 * - `onWalletDispatchResult(ctx, result)` is called exactly once per dispatch
 *   that reached the wallet, with `rejected` (explicit user rejection, EIP-1193
 *   code 4001 on the error chain, before the wallet accepted anything),
 *   `submitted` with the transaction hash, or `unknown` (anything else).
 * - While a dispatch guarded by `beforeWalletDispatch` is in flight, a second
 *   dispatch in the same SDK instance is refused synchronously with
 *   `WalletDispatchBusyError` (double click guard).
 *
 * When no hook is provided, `dispatchToWallet` calls the send function
 * directly and returns its promise unchanged: no extra await, no guard.
 */

export type WalletDispatchKind =
  /** ERC-20 `transfer` through `eth_sendTransaction`. */
  | "evm_erc20_transfer"
  /** ERC-20 `transfer` through EIP-5792 `wallet_sendCalls`. */
  | "evm_erc20_batch"
  /** Native coin transfer through `eth_sendTransaction`. */
  | "evm_native_transfer"
  /** Solana transaction handed to the wallet (sign, or sign and send). */
  | "solana"
  /** Stellar transaction handed to the wallet (sign, or sign and submit). */
  | "stellar";

export interface WalletDispatchContext {
  /** Rozo payment id the request pays, when known. */
  paymentId: string | undefined;
  kind: WalletDispatchKind;
  /** Source chain id (EVM chain id; Rozo ids for Solana and Stellar). */
  chainId: number;
  /** Address the wallet pays from. */
  payerAddress: string;
  /** Token contract / mint / asset id, or the SDK's native-token marker. */
  token: string;
  /** Address the transfer pays to. */
  recipient: string;
  /** Amount in the token's smallest unit, as a decimal string. */
  amount: string;
}

export type WalletDispatchResult =
  | { outcome: "rejected"; error: unknown }
  | { outcome: "submitted"; txHash: string }
  | { outcome: "unknown"; error?: unknown };

export interface WalletDispatchHooks {
  beforeWalletDispatch?: (ctx: WalletDispatchContext) => Promise<void> | void;
  onWalletDispatchResult?: (ctx: WalletDispatchContext, result: WalletDispatchResult) => void;
}

/** Thrown when a guarded dispatch is already in flight in this SDK instance. */
export class WalletDispatchBusyError extends Error {
  constructor() {
    super("A wallet request for this payment is already open.");
    this.name = "WalletDispatchBusyError";
  }
}

export function createWalletDispatchGuard() {
  let busy = false;
  return {
    tryEnter(): boolean {
      if (busy) return false;
      busy = true;
      return true;
    },
    exit() {
      busy = false;
    },
    isBusy: () => busy,
  };
}
export type WalletDispatchGuard = ReturnType<typeof createWalletDispatchGuard>;

const USER_REJECTED_CODE = 4001;

/**
 * True only when the error chain carries an explicit user rejection
 * (EIP-1193 code 4001, or viem's UserRejectedRequestError). Everything else,
 * including timeouts, disconnects and vague connector errors, is not.
 */
export function isExplicitUserRejection(error: unknown): boolean {
  let cur: unknown = error;
  for (let depth = 0; depth < 8 && cur != null && typeof cur === "object"; depth++) {
    const e = cur as { code?: unknown; name?: unknown; cause?: unknown; error?: unknown };
    if (e.code === USER_REJECTED_CODE) return true;
    if (e.name === "UserRejectedRequestError") return true;
    cur = e.cause ?? e.error;
  }
  return false;
}

export type WalletDispatchReporter = (result: WalletDispatchResult) => void;

export interface DispatchOptions<T> {
  /** Maps the send result to a tx hash; undefined means the outcome is unknown. */
  hashOf: (result: T) => string | undefined;
  /**
   * True once the wallet accepted the request (e.g. an EIP-5792 bundle id was
   * returned, or a Solana transaction was signed). A failure after that point
   * is never a rejection.
   */
  accepted?: () => boolean;
  /**
   * Receives the once-only reporter, so a caller that learns the outcome
   * another way (a hash recovered from the API, a signature known before the
   * broadcast finishes) can report it first.
   */
  onReporter?: (report: WalletDispatchReporter) => void;
}

/**
 * Run one wallet send for a payment through the optional hooks.
 * `send` performs the wallet request and is only called after
 * `beforeWalletDispatch` resolved.
 */
export function dispatchToWallet<T>(
  hooks: WalletDispatchHooks | undefined,
  guard: WalletDispatchGuard,
  ctx: WalletDispatchContext,
  send: () => Promise<T>,
  opts: DispatchOptions<T>,
): Promise<T> {
  const before = hooks?.beforeWalletDispatch;
  const onResult = hooks?.onWalletDispatchResult;
  if (!before && !onResult) return send();

  // The guard is released once per dispatch: when the outcome is reported
  // (including a hash learned another way while the wallet never answers,
  // e.g. an external WalletConnect connector) or when the send settles.
  let entered = false;
  const release = () => {
    if (!entered) return;
    entered = false;
    guard.exit();
  };

  let reported = false;
  const report: WalletDispatchReporter = (result) => {
    if (reported) return;
    reported = true;
    try {
      onResult?.(ctx, result);
    } catch (e) {
      console.error("[WALLET DISPATCH] onWalletDispatchResult threw:", e);
    }
    release();
  };

  const observe = (p: Promise<T>): Promise<T> =>
    p.then(
      (value) => {
        const hash = opts.hashOf(value);
        report(hash ? { outcome: "submitted", txHash: hash } : { outcome: "unknown" });
        return value;
      },
      (error: unknown) => {
        const rejected = !(opts.accepted?.() ?? false) && isExplicitUserRejection(error);
        report(rejected ? { outcome: "rejected", error } : { outcome: "unknown", error });
        throw error;
      },
    );

  const start = (): Promise<T> => {
    opts.onReporter?.(report);
    try {
      return observe(send());
    } catch (e) {
      return observe(Promise.reject(e));
    }
  };

  if (!before) return start();

  // Claimed synchronously, before any await: a second click in the same
  // tick sees the guard and never reaches the wallet.
  if (!guard.tryEnter()) return Promise.reject(new WalletDispatchBusyError());
  entered = true;

  return (async () => {
    try {
      await before(ctx);
    } catch (e) {
      release();
      throw e;
    }
    try {
      return await start();
    } finally {
      release();
    }
  })();
}
