import { UserRejectedRequestError } from "viem";
import { describe, expect, it, vi } from "vitest";
import {
  createWalletDispatchGuard,
  dispatchToWallet,
  isExplicitUserRejection,
  WalletDispatchBusyError,
  type WalletDispatchContext,
  type WalletDispatchHooks,
  type WalletDispatchResult,
} from "../src/payment/walletDispatch.js";

const HASH = `0x${"ab".repeat(32)}`;

const ctx: WalletDispatchContext = {
  paymentId: "pay_1",
  kind: "evm_erc20_transfer",
  chainId: 8453,
  payerAddress: "0x1111111111111111111111111111111111111111",
  token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  recipient: "0x2222222222222222222222222222222222222222",
  amount: "1000000",
};

/** Fake EIP-1193 wallet: records every request it receives. */
function fakeWallet(answer: () => Promise<string>) {
  const requests: string[] = [];
  return {
    requests,
    send: () => {
      requests.push("eth_sendTransaction");
      return answer();
    },
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function recordingHooks(before?: WalletDispatchHooks["beforeWalletDispatch"]) {
  const results: WalletDispatchResult[] = [];
  const order: string[] = [];
  const hooks: WalletDispatchHooks = {
    beforeWalletDispatch: async (c) => {
      order.push("before");
      await before?.(c);
    },
    onWalletDispatchResult: (_c, r) => {
      order.push(`result:${r.outcome}`);
      results.push(r);
    },
  };
  return { hooks, results, order };
}

describe("dispatchToWallet without hooks", () => {
  it("returns the send promise itself: no extra await, no guard", async () => {
    const guard = createWalletDispatchGuard();
    const wallet = fakeWallet(async () => HASH);
    const sent = Promise.resolve(HASH);
    const send = vi.fn(() => {
      wallet.requests.push("eth_sendTransaction");
      return sent;
    });
    const p = dispatchToWallet(undefined, guard, ctx, send, { hashOf: (h) => h });
    // Called synchronously and the very same promise is handed back.
    expect(send).toHaveBeenCalledTimes(1);
    expect(p).toBe(sent);
    expect(guard.isBusy()).toBe(false);
    // Concurrent dispatches are not serialized when no hook is set.
    void dispatchToWallet({}, guard, ctx, wallet.send, { hashOf: (h) => h });
    expect(wallet.requests).toHaveLength(2);
    await p;
  });

  it("propagates the original error unchanged", async () => {
    const err = new Error("boom");
    await expect(
      dispatchToWallet(undefined, createWalletDispatchGuard(), ctx, () => Promise.reject(err), {
        hashOf: (h: string) => h,
      }),
    ).rejects.toBe(err);
  });
});

describe("dispatchToWallet with beforeWalletDispatch", () => {
  it("awaits the hook before the wallet sees any request", async () => {
    const gate = deferred<void>();
    const { hooks, order, results } = recordingHooks(() => gate.promise);
    const wallet = fakeWallet(async () => HASH);
    const p = dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, wallet.send, {
      hashOf: (h) => h,
    });
    await Promise.resolve();
    expect(wallet.requests).toHaveLength(0);
    gate.resolve();
    await expect(p).resolves.toBe(HASH);
    expect(wallet.requests).toHaveLength(1);
    expect(order).toEqual(["before", "result:submitted"]);
    expect(results[0]).toEqual({ outcome: "submitted", txHash: HASH });
  });

  it("a throwing hook makes no wallet request and reports nothing", async () => {
    const refusal = new Error("This order is being paid from another page. Do not pay again.");
    const { hooks, results } = recordingHooks(() => {
      throw refusal;
    });
    const guard = createWalletDispatchGuard();
    const wallet = fakeWallet(async () => HASH);
    await expect(
      dispatchToWallet(hooks, guard, ctx, wallet.send, { hashOf: (h) => h }),
    ).rejects.toBe(refusal);
    expect(wallet.requests).toHaveLength(0);
    expect(results).toHaveLength(0);
    // The guard is released so the page can ask again later.
    expect(guard.isBusy()).toBe(false);
  });

  it("double click: the second dispatch is refused synchronously, one wallet request", async () => {
    const { hooks } = recordingHooks();
    const guard = createWalletDispatchGuard();
    const answer = deferred<string>();
    const wallet = fakeWallet(() => answer.promise);
    const first = dispatchToWallet(hooks, guard, ctx, wallet.send, { hashOf: (h) => h });
    const second = dispatchToWallet(hooks, guard, ctx, wallet.send, { hashOf: (h) => h });
    await expect(second).rejects.toBeInstanceOf(WalletDispatchBusyError);
    await new Promise((r) => setTimeout(r, 0));
    expect(wallet.requests).toHaveLength(1);
    answer.resolve(HASH);
    await expect(first).resolves.toBe(HASH);
    expect(guard.isBusy()).toBe(false);
  });

  it("explicit 4001 rejection is reported as rejected", async () => {
    const { hooks, results } = recordingHooks();
    const rejection = Object.assign(new Error("User rejected the request."), { code: 4001 });
    const wallet = fakeWallet(() => Promise.reject(rejection));
    await expect(
      dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, wallet.send, { hashOf: (h) => h }),
    ).rejects.toBe(rejection);
    expect(results).toEqual([{ outcome: "rejected", error: rejection }]);
  });

  it("viem-wrapped rejection (ContractFunctionExecutionError -> UserRejectedRequestError) is rejected", async () => {
    const { hooks, results } = recordingHooks();
    const inner = new UserRejectedRequestError(new Error("denied"));
    const outer = Object.assign(new Error("The contract function reverted"), { cause: inner });
    const wallet = fakeWallet(() => Promise.reject(outer));
    await expect(
      dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, wallet.send, { hashOf: (h) => h }),
    ).rejects.toBe(outer);
    expect(results[0]?.outcome).toBe("rejected");
  });

  it.each([
    ["timeout", new Error("Timed out while waiting for transaction")],
    ["disconnect", Object.assign(new Error("Disconnected"), { code: 4900 })],
    ["internal rpc", Object.assign(new Error("Unexpected error"), { code: -32603 })],
    ["vague", "something went wrong"],
  ])("%s is reported as unknown", async (_label, error) => {
    const { hooks, results } = recordingHooks();
    const wallet = fakeWallet(() => Promise.reject(error));
    await expect(
      dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, wallet.send, { hashOf: (h) => h }),
    ).rejects.toBe(error);
    expect(results).toEqual([{ outcome: "unknown", error }]);
  });

  it("a 4001 after the wallet accepted (EIP-5792 bundle) is unknown, never rejected", async () => {
    const { hooks, results } = recordingHooks();
    let accepted = false;
    const rejection = Object.assign(new Error("rejected later"), { code: 4001 });
    await expect(
      dispatchToWallet(
        hooks,
        createWalletDispatchGuard(),
        ctx,
        async () => {
          accepted = true; // wallet_sendCalls returned a bundle id
          throw rejection; // waitForCallsStatus failed
        },
        { hashOf: (h: string) => h, accepted: () => accepted },
      ),
    ).rejects.toBe(rejection);
    expect(results[0]?.outcome).toBe("unknown");
  });

  it("a send result without a hash is unknown", async () => {
    const { hooks, results } = recordingHooks();
    await dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, async () => ({}), {
      hashOf: () => undefined,
    });
    expect(results).toEqual([{ outcome: "unknown" }]);
  });

  it("reports at most once: an early recovered hash wins over the late wallet answer", async () => {
    const { hooks, results } = recordingHooks();
    const answer = deferred<string>();
    let report: ((r: WalletDispatchResult) => void) | undefined;
    const p = dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, () => answer.promise, {
      hashOf: (h) => h,
      onReporter: (r) => {
        report = r;
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    report?.({ outcome: "submitted", txHash: HASH });
    answer.reject(Object.assign(new Error("late rejection"), { code: 4001 }));
    await expect(p).rejects.toThrow("late rejection");
    expect(results).toEqual([{ outcome: "submitted", txHash: HASH }]);
  });

  it("a hash recovered while the wallet never answers releases the guard", async () => {
    // External WalletConnect connectors can submit without ever resolving.
    const { hooks, results } = recordingHooks();
    const guard = createWalletDispatchGuard();
    let report: ((r: WalletDispatchResult) => void) | undefined;
    void dispatchToWallet(hooks, guard, ctx, () => new Promise<string>(() => {}), {
      hashOf: (h) => h,
      onReporter: (r) => {
        report = r;
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(guard.isBusy()).toBe(true);
    report?.({ outcome: "submitted", txHash: HASH });
    expect(results).toEqual([{ outcome: "submitted", txHash: HASH }]);
    expect(guard.isBusy()).toBe(false);
    // A later payment is not refused as busy.
    const next = fakeWallet(async () => HASH);
    await expect(
      dispatchToWallet(hooks, guard, ctx, next.send, { hashOf: (h) => h }),
    ).resolves.toBe(HASH);
    expect(next.requests).toHaveLength(1);
  });

  it("a synchronously throwing send is reported and the guard released", async () => {
    const { hooks, results } = recordingHooks();
    const guard = createWalletDispatchGuard();
    await expect(
      dispatchToWallet(
        hooks,
        guard,
        ctx,
        () => {
          throw new Error("connector not ready");
        },
        { hashOf: (h: string) => h },
      ),
    ).rejects.toThrow("connector not ready");
    expect(results[0]?.outcome).toBe("unknown");
    expect(guard.isBusy()).toBe(false);
  });

  it("a throwing onWalletDispatchResult does not break the payment", async () => {
    const hooks: WalletDispatchHooks = {
      beforeWalletDispatch: () => {},
      onWalletDispatchResult: () => {
        throw new Error("reporter broke");
      },
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      dispatchToWallet(hooks, createWalletDispatchGuard(), ctx, async () => HASH, {
        hashOf: (h) => h,
      }),
    ).resolves.toBe(HASH);
    spy.mockRestore();
  });
});

describe("onWalletDispatchResult only", () => {
  it("reports without guarding", async () => {
    const results: WalletDispatchResult[] = [];
    const guard = createWalletDispatchGuard();
    const hooks: WalletDispatchHooks = { onWalletDispatchResult: (_c, r) => results.push(r) };
    await dispatchToWallet(hooks, guard, ctx, async () => HASH, { hashOf: (h) => h });
    expect(guard.isBusy()).toBe(false);
    expect(results).toEqual([{ outcome: "submitted", txHash: HASH }]);
  });
});

describe("isExplicitUserRejection", () => {
  it("finds 4001 on cause or Solana adapter .error chains", () => {
    expect(isExplicitUserRejection({ code: 4001 })).toBe(true);
    expect(isExplicitUserRejection({ cause: { cause: { code: 4001 } } })).toBe(true);
    expect(
      isExplicitUserRejection({ name: "WalletSignTransactionError", error: { code: 4001 } }),
    ).toBe(true);
    expect(
      isExplicitUserRejection({ name: "WalletSignTransactionError", message: "User rejected" }),
    ).toBe(false);
    expect(isExplicitUserRejection(null)).toBe(false);
    expect(isExplicitUserRejection("4001")).toBe(false);
  });
});
