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
 *   that reached the wallet, with `rejected` (explicit EIP-1193 code 4001 on
 *   a single injected EVM request, before the wallet accepted anything; see
 *   `DispatchOptions.rejectable`), `submitted` with a transaction hash the
 *   wallet confirmed it sent, or `unknown` (anything else, optionally with a
 *   `candidateTxHash`).
 * - While a dispatch with either hook is in flight, a second dispatch in the
 *   same SDK instance is refused synchronously with `WalletDispatchBusyError`
 *   (double click guard).
 * - Hooks are bound to the payment (RozoPayButton `payId`). When a payment
 *   registered hooks and they cannot be resolved at dispatch time, the
 *   dispatch fails with `WalletDispatchUnboundError` and no wallet request.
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
  | {
      outcome: "unknown";
      error?: unknown;
      /** Hash the transaction would have, with no proof it was submitted. */
      candidateTxHash?: string;
    };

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

/**
 * Thrown when the payment being paid registered dispatch hooks that cannot be
 * resolved now (the button unmounted, or hooks were passed without a payId).
 */
export class WalletDispatchUnboundError extends Error {
  constructor() {
    super("This payment's wallet checks are not available. Reload the page and try again.");
    this.name = "WalletDispatchUnboundError";
  }
}

/**
 * Thrown, with no wallet request made, when the payment this dispatch was
 * started for is no longer the payment being paid (it was replaced while the
 * transaction was being prepared). Reported as `rejected`: nothing was sent.
 */
export class WalletDispatchStaleError extends Error {
  constructor() {
    super("The payment changed before the wallet was asked. Nothing was sent.");
    this.name = "WalletDispatchStaleError";
  }
}

/**
 * Thrown, with no wallet request made, when a transaction hash for this
 * payment was found while `beforeWalletDispatch` was running: the payment is
 * already paid, so the wallet is not asked. The hash is reported as
 * `submitted`.
 */
export class WalletDispatchSettledError extends Error {
  readonly txHash: string | undefined;
  constructor(txHash: string | undefined) {
    super("This payment was already sent. The wallet was not asked again.");
    this.name = "WalletDispatchSettledError";
    this.txHash = txHash;
  }
}

type HooksRef = { current: WalletDispatchHooks };

/**
 * A registration's callbacks are valid when at least one hook is a function.
 * RozoPayButton registers only while one of the two props is set, and writes
 * the current props into the ref on every render, before effect cleanups
 * run. A render that removes both props therefore leaves an empty object in
 * a still registered ref until the cleanup runs; that object is not valid
 * and never makes a marked payment run unguarded.
 */
function hasValidHooks(hooks: WalletDispatchHooks | undefined): hooks is WalletDispatchHooks {
  return (
    typeof hooks?.beforeWalletDispatch === "function" ||
    typeof hooks?.onWalletDispatchResult === "function"
  );
}

/**
 * Hooks per payment. Every live registration is kept, in registration order,
 * so several buttons can share one payId: a cleanup removes only its own
 * entry, and a dispatch uses the most recent live registration. A payment
 * that ever registered hooks stays marked, so a dispatch for it once no
 * registration is live fails closed instead of running unguarded.
 */
export function createWalletDispatchRegistry() {
  // Each registration gets its own entry object, so the same ref registered
  // twice (e.g. a React StrictMode remount) is still removed one at a time.
  const byPayId = new Map<string, { ref: HooksRef }[]>();
  const marked = new Set<string>();
  let unboundButtons = 0;
  return {
    /** Registers hooks for a payment; returns the cleanup. */
    register(payId: string | null | undefined, ref: HooksRef): () => void {
      if (payId == null || payId === "") {
        unboundButtons += 1;
        return () => {
          unboundButtons -= 1;
        };
      }
      const entry = { ref };
      const live = byPayId.get(payId);
      if (live) live.push(entry);
      else byPayId.set(payId, [entry]);
      marked.add(payId);
      let removed = false;
      return () => {
        if (removed) return;
        removed = true;
        const list = byPayId.get(payId);
        if (!list) return;
        const i = list.indexOf(entry);
        if (i !== -1) list.splice(i, 1);
        if (list.length === 0) byPayId.delete(payId);
      };
    },
    /**
     * Hooks for the payment being paid, `undefined` for a payment that never
     * registered any, or a WalletDispatchUnboundError to fail closed.
     * Only a live registration whose callbacks are valid (see
     * `hasValidHooks`) counts; the most recent one wins.
     */
    resolve(
      payId: string | null | undefined,
    ): WalletDispatchHooks | undefined | WalletDispatchUnboundError {
      if (payId != null && payId !== "") {
        const live = byPayId.get(payId);
        if (live) {
          for (let i = live.length - 1; i >= 0; i--) {
            const hooks = live[i]!.ref.current;
            if (hasValidHooks(hooks)) return hooks;
          }
        }
        if (marked.has(payId)) return new WalletDispatchUnboundError();
      }
      return unboundButtons > 0 ? new WalletDispatchUnboundError() : undefined;
    },
    /** True when the payment registered hooks (resolvable or not). */
    has(payId: string | null | undefined): boolean {
      return (payId != null && marked.has(payId)) || unboundButtons > 0;
    },
  };
}
export type WalletDispatchRegistry = ReturnType<typeof createWalletDispatchRegistry>;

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
 * True only for an explicit EIP-1193 user rejection: numeric `code === 4001`
 * on the error the send call raised, or on viem's documented `cause` chain
 * (wagmi wraps the provider's error as ContractFunctionExecutionError ->
 * TransactionExecutionError -> UserRejectedRequestError, and viem builds
 * UserRejectedRequestError only from code 4001). A name alone, a string
 * code, or a code found under any other property (`.error`, `.data`) does
 * not count. Callers also require `rejectable` for the path.
 */
export function isExplicitUserRejection(error: unknown): boolean {
  let cur: unknown = error;
  for (let depth = 0; depth < 8 && cur != null && typeof cur === "object"; depth++) {
    const e = cur as { code?: unknown; cause?: unknown };
    if (e.code === USER_REJECTED_CODE) return true;
    cur = e.cause;
  }
  return false;
}

export type WalletDispatchReporter = (result: WalletDispatchResult) => void;

export interface DispatchOptions<T> {
  /** Maps the send result to a tx hash; undefined means the outcome is unknown. */
  hashOf: (result: T) => string | undefined;
  /**
   * A tx hash known without proof the transaction was submitted (signed only,
   * or a wallet that could not confirm its broadcast). Reported as
   * `unknown` with `candidateTxHash`, never as `submitted`.
   */
  candidateHashOf?: (result: T) => string | undefined;
  /**
   * True only for a single wallet request whose failure can prove that
   * nothing was sent: an injected EVM provider's `eth_sendTransaction` or
   * `wallet_sendCalls` (before a bundle id). Composite sign-and-send calls,
   * WalletConnect sessions, Solana and Stellar leave it false: every error is
   * `unknown`.
   */
  rejectable?: boolean;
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
  /**
   * False once the payment this dispatch was started for is no longer the
   * payment being paid. Checked after `beforeWalletDispatch`, immediately
   * before the wallet request; false means no request is made.
   */
  stillCurrent?: () => boolean;
}

export type BoundWalletDispatch = <T>(
  ctx: WalletDispatchContext,
  send: () => Promise<T>,
  opts: DispatchOptions<T>,
) => Promise<T>;

/**
 * Bind wallet dispatches to the payment being paid now. Call it at the start
 * of a pay flow, before any await: the payment id and its hooks are captured
 * here and used through to the wallet request. If another payment replaces
 * it meanwhile, a hooked dispatch makes no wallet request (stale). A payment
 * without hooks keeps today's behaviour exactly.
 *
 * When no hooks were bound, the registry is checked again immediately before
 * the send: hooks may have been registered for this payment while the
 * transaction was being built. A payment that is still not marked sends
 * exactly as before (same synchronous call, same promise). A payment that
 * became marked resolves again and uses its live hooks, or fails closed.
 */
export function bindWalletDispatch(
  registry: ReturnType<typeof createWalletDispatchRegistry>,
  guard: WalletDispatchGuard,
  currentPayId: () => string | null | undefined,
): BoundWalletDispatch {
  const payId = currentPayId();
  const bound = registry.resolve(payId);
  return <T>(ctx: WalletDispatchContext, send: () => Promise<T>, opts: DispatchOptions<T>) => {
    if (bound instanceof WalletDispatchUnboundError) return Promise.reject(bound);
    let hooks = bound;
    if (hooks === undefined) {
      if (!registry.has(payId)) return send();
      const late = registry.resolve(payId);
      if (late === undefined || late instanceof WalletDispatchUnboundError) {
        return Promise.reject(late ?? new WalletDispatchUnboundError());
      }
      hooks = late;
    }
    const stillCurrent = () => currentPayId() === payId;
    if (!stillCurrent()) return Promise.reject(new WalletDispatchStaleError());
    return dispatchToWallet(hooks, guard, ctx, send, { ...opts, stillCurrent });
  };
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
  // While beforeWalletDispatch runs there is no granted dispatch to report
  // to yet. A hash found then (the payment is already paid) is held: the
  // guard is released at once, the wallet is never asked, and the hash is
  // reported when the hook resolves. If the hook throws, nothing was granted
  // and nothing is reported.
  let beforeDone = !before;
  let found: WalletDispatchResult | null = null;
  const report: WalletDispatchReporter = (result) => {
    if (reported) return;
    if (!beforeDone) {
      if (!found) {
        found = result;
        release();
      }
      return;
    }
    reported = true;
    try {
      onResult?.(ctx, result);
    } catch (e) {
      console.error("[WALLET DISPATCH] onWalletDispatchResult threw:", e);
    }
    release();
  };

  const unknown = (value: T | undefined, error?: unknown): WalletDispatchResult => {
    const candidate = value === undefined ? undefined : opts.candidateHashOf?.(value);
    return {
      outcome: "unknown",
      ...(error !== undefined ? { error } : {}),
      ...(candidate ? { candidateTxHash: candidate } : {}),
    };
  };

  const observe = (p: Promise<T>): Promise<T> =>
    p.then(
      (value) => {
        const hash = opts.hashOf(value);
        report(hash ? { outcome: "submitted", txHash: hash } : unknown(value));
        return value;
      },
      (error: unknown) => {
        const rejected =
          opts.rejectable === true &&
          !(opts.accepted?.() ?? false) &&
          isExplicitUserRejection(error);
        report(rejected ? { outcome: "rejected", error } : unknown(undefined, error));
        throw error;
      },
    );

  const start = (): Promise<T> => {
    try {
      return observe(send());
    } catch (e) {
      return observe(Promise.reject(e));
    }
  };

  // Claimed synchronously whenever a hook is set, before any await: a second
  // click in the same tick sees the guard and never reaches the wallet.
  if (!guard.tryEnter()) return Promise.reject(new WalletDispatchBusyError());
  entered = true;
  // Installed before the hook is awaited, so a hash found meanwhile is kept.
  opts.onReporter?.(report);

  return (async () => {
    try {
      await before?.(ctx);
    } catch (e) {
      release();
      throw e;
    } finally {
      beforeDone = true;
    }
    if (found) {
      const paid = found as WalletDispatchResult;
      report(paid);
      throw new WalletDispatchSettledError(paid.outcome === "submitted" ? paid.txHash : undefined);
    }
    if (opts.stillCurrent && !opts.stillCurrent()) {
      const error = new WalletDispatchStaleError();
      report({ outcome: "rejected", error });
      throw error;
    }
    try {
      return await start();
    } finally {
      release();
    }
  })();
}
