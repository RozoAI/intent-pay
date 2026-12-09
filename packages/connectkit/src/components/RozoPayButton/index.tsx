import { useCallback, useEffect, useMemo, useRef } from "react";

import { usePayContext } from "../../hooks/usePayContext";
import { TextContainer } from "./styles";

import {
  getChainById as getChainByIdUnsafe,
  getChainExplorerTxUrl,
  getRozoPayOrderView,
  PaymentBouncedEvent,
  PaymentCompletedEvent,
  PaymentPayoutCompletedEvent,
  PaymentStartedEvent,
  PaymentStatus,
  RozoPayEventType,
  RozoPayHydratedOrderWithOrg,
  rozoSolana,
  rozoStellar,
  writeRozoPayOrderID,
} from "@rozoai/intent-common";
import { AnimatePresence, Variants } from "framer-motion";
import { getAddress } from "viem";
import { ROUTES } from "../../constants/routes";
import { useRozoPay } from "../../hooks/useRozoPay";
import { ROZO_EVENTS } from "../../lib/analytics/events";
import {
  PaymentEventData,
  usePaymentEvents,
} from "../../payment/paymentEventContext";
import { PayParams } from "../../payment/paymentFsm";
import type { WalletDispatchHooks } from "../../payment/walletDispatch";
import { useAnalytics } from "../../provider/AnalyticsProvider";
import { ResetContainer } from "../../styles";
import { validateAddressForChainAsync } from "../../types/chainAddress";
import { parseErrorMessage } from "../../utils/errorParser";
import { validatePayoutToken } from "../../utils/validatePayoutToken";
import ThemedButton, { ThemeContainer } from "../Common/ThemedButton";
import { RozoPayButtonCustomProps, RozoPayButtonProps } from "./types";

/** Safe getChainById — returns null instead of throwing for unknown chains. */
function getChainById(chainId: number) {
  try {
    return getChainByIdUnsafe(chainId);
  } catch {
    return null;
  }
}

/**
 * A button that shows the Rozo Pay checkout. Replaces the traditional
 * Connect Wallet » approve » execute sequence with a single action.
 */
export function RozoPayButton(props: RozoPayButtonProps): JSX.Element {
  const { theme, mode, customTheme } = props;
  const context = usePayContext();

  return (
    <RozoPayButtonCustom {...props}>
      {({ show }) => (
        <ResetContainer
          $useTheme={theme ?? context.theme}
          $useMode={mode ?? context.mode}
          $customTheme={customTheme ?? context.customTheme}
        >
          <ThemeContainer onClick={props.disabled ? undefined : show}>
            <ThemedButton
              theme={theme ?? context.theme}
              mode={mode ?? context.mode}
              customTheme={customTheme ?? context.customTheme}
            >
              <RozoPayButtonInner />
            </ThemedButton>
          </ThemeContainer>
        </ResetContainer>
      )}
    </RozoPayButtonCustom>
  );
}

/** Like RozoPayButton, but with custom styling. */
function RozoPayButtonCustom(props: RozoPayButtonCustomProps): JSX.Element {
  const context = usePayContext();

  const { subscribe, reset } = usePaymentEvents();
  const { capture } = useAnalytics();

  // Stable string key for the whole props object — raw `props` is a new
  // reference every render, so memos/effects must key off this instead or
  // they recompute/refire every render, which cascades into an infinite
  // update loop (React error #185) whenever a resulting setState causes
  // this component's parent to re-render.
  const propsJson = JSON.stringify(props);

  // Memoize payParams/payId with proper dependency tracking
  // For object/array props, we serialize them to detect deep changes
  const { payParams, payId } = useMemo(() => {
    // Handle payId mode
    if ("payId" in props) {
      return { payParams: null, payId: props.payId };
    }

    // Handle appId mode
    if ("appId" in props) {
      const chain = getChainById(props.toChain);
      if (!chain) {
        // Unknown chain — still build payParams so the SDK can operate.
        // Reown/wagmi may still resolve the chain at wallet-connect time.
        const {
          appId,
          toChain,
          toAddress,
          toToken,
          toUnits,
          intent,
          paymentOptions,
          preferredChains,
          preferredTokens,
          preferredSymbol,
          feeType,
          externalId,
          metadata,
          showProcessingPayout,
          receiverMemo,
        } = props;

        return {
          payParams: {
            appId,
            toChain,
            toToken,
            toUnits,
            toAddress,
            intent,
            paymentOptions,
            preferredChains,
            preferredTokens,
            preferredSymbol,
            evmChains: undefined,
            externalId,
            metadata,
            showProcessingPayout,
            feeType,
            receiverMemo,
          } as PayParams,
          payId: null,
        };
      }

      const isEvm = chain.type === "evm";
      const {
        appId,
        toChain,
        toAddress,
        toToken,
        toUnits,
        intent,
        paymentOptions,
        preferredChains,
        preferredTokens,
        preferredSymbol,
        feeType,
        externalId,
        metadata,
        showProcessingPayout,
        receiverMemo,
      } = props;

      const commonParams = {
        appId,
        toChain,
        toToken,
        toUnits,
        intent,
        paymentOptions,
        preferredChains,
        preferredTokens,
        preferredSymbol,
        evmChains: undefined,
        externalId,
        metadata,
        showProcessingPayout,
        feeType,
        receiverMemo,
      };

      if (isEvm) {
        return {
          payParams: {
            ...commonParams,
            toAddress,
            toCallData: undefined,
            refundAddress: undefined,
          } as PayParams,
          payId: null,
        };
      } else {
        // Non-EVM: Route to appropriate address field
        const isSolana = rozoSolana.chainId === toChain;
        const isStellar = rozoStellar.chainId === toChain;

        return {
          payParams: {
            ...commonParams,
            toAddress: getAddress("0x0000000000000000000000000000000000000000"),
            toSolanaAddress: isSolana ? toAddress : undefined,
            toStellarAddress: isStellar ? toAddress : undefined,
          } as PayParams,
          payId: null,
        };
      }
    }

    return { payParams: null, payId: null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsJson]);

  const { paymentState, log } = context;
  const { order } = useRozoPay();

  const isToStellar = useMemo(() => {
    if (!payParams) return false;
    // ponytail: safe wrapper — getChainById already returns null for unknown chains
    const chain = getChainById(payParams.toChain);
    return chain?.type === "stellar";
  }, [payParams?.toChain]);

  const isToSolana = useMemo(() => {
    if (!payParams) return false;
    const chain = getChainById(payParams.toChain);
    return chain?.type === "solana";
  }, [payParams?.toChain]);

  // Store validation error ref
  const validationErrorRef = useRef<any>(null);

  // Validate address format matches chain type and chain/token support
  useEffect(() => {
    if (!("appId" in props && props.toAddress)) return;

    let cancelled = false;
    (async () => {
      const isValid = await validateAddressForChainAsync(
        props.toChain,
        props.toAddress,
      );
      if (cancelled) return;

      if (!isValid) {
        const chain = getChainById(props.toChain);
        const chainLabel = chain?.name ?? `Chain ${props.toChain}`;
        const expectedFormat =
          chain?.type === "evm"
            ? "0x... (EVM address)"
            : chain?.type === "solana"
              ? "Base58 encoded address (32-44 chars)"
              : "G... (Stellar address, 56 chars)";
        console.error(
          `[RozoPayButton] Invalid address format for ${chainLabel} (chain ${props.toChain}). ` +
            `Received: ${props.toAddress}. ` +
            `Expected format: ${expectedFormat}`,
        );
      }

      // Validate chain and token support for payouts
      const validationError = validatePayoutToken(props.toChain, props.toToken);

      if (validationError) {
        console.error(
          `[RozoPayButton] Validation error: ${validationError.message}`,
        );
        validationErrorRef.current = validationError;
      } else {
        validationErrorRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsJson]);

  // Track previous values to prevent unnecessary API calls
  const prevPayIdRef = useRef<string | null>(null);
  const prevPayParamsRef = useRef<string | null>(null);

  // Handle payId changes — dedicated effect with minimal dependencies
  useEffect(() => {
    if (payId == null) return;
    if (payId === prevPayIdRef.current) return;
    prevPayIdRef.current = payId;
    prevPayParamsRef.current = null;
    paymentState.setPayId(payId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payId]);

  // Publish raw button props (paymentOptions, preferredChains, preferredTokens,
  // preferredSymbol) so payId mode can read them — payId mode builds its
  // payParams from the loaded order (see usePaymentState's stablePayParams),
  // not from this component's memoized payParams/payId pair, so those props
  // must reach it via context instead.
  const { setButtonProps, removeButtonProps } = paymentState;
  const buttonKey = payId ?? `appId-${propsJson}`;
  useEffect(() => {
    context.log("[PAY BUTTON] Props", props);
    setButtonProps(buttonKey, props);
    return () => removeButtonProps(buttonKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsJson, buttonKey, setButtonProps, removeButtonProps]);

  // Handle payParams changes — separate effect
  // Use JSON.stringify to detect deep changes since payParams is a new object each render
  const payParamsJson = payParams ? JSON.stringify(payParams) : null;
  useEffect(() => {
    if (payParams == null) return;
    if (payParamsJson === prevPayParamsRef.current) return;
    prevPayParamsRef.current = payParamsJson;
    prevPayIdRef.current = null;
    paymentState.setPayParams(payParams);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payParamsJson]);

  // Set the confirmation message
  const { setConfirmationMessage } = context;
  useEffect(() => {
    if (props.confirmationMessage) {
      setConfirmationMessage(props.confirmationMessage);
    }
  }, [props.confirmationMessage, setConfirmationMessage]);

  // Set the redirect return url
  const { setRedirectReturnUrl } = context;
  useEffect(() => {
    if ("redirectReturnUrl" in props && props.redirectReturnUrl) {
      setRedirectReturnUrl(props.redirectReturnUrl as string);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsJson, setRedirectReturnUrl]);

  // Set the onOpen and onClose callbacks
  const { setOnOpen, setOnClose } = context;
  useEffect(() => {
    setOnOpen(props.onOpen);
    return () => setOnOpen(undefined);
  }, [props.onOpen, setOnOpen]);

  useEffect(() => {
    setOnClose(props.onClose);
    return () => setOnClose(undefined);
  }, [props.onClose, setOnClose]);

  // Opt-in wallet dispatch hooks. The ref always holds this render's
  // callbacks; the modal this button opens uses them (registered in show()).
  const walletDispatchHooksRef = useRef<WalletDispatchHooks>({});
  walletDispatchHooksRef.current = {
    beforeWalletDispatch: props.beforeWalletDispatch,
    onWalletDispatchResult: props.onWalletDispatchResult,
  };
  const hasWalletDispatchHooks =
    props.beforeWalletDispatch != null || props.onWalletDispatchResult != null;
  const { setWalletDispatchHooks } = paymentState;
  useEffect(() => {
    if (!hasWalletDispatchHooks) return;
    // Register on mount too, so a modal opened by the SDK itself for this
    // payment still goes through the hooks.
    setWalletDispatchHooks(walletDispatchHooksRef);
    return () => setWalletDispatchHooks(null, walletDispatchHooksRef);
  }, [hasWalletDispatchHooks, setWalletDispatchHooks]);

  // Functions to show and hide the modal
  const { children, closeOnSuccess, resetOnSuccess, connectedWalletOnly } =
    props;
  const show = useCallback(() => {
    // The modal this button opens dispatches through this button's hooks
    // (none registered when the button has none).
    setWalletDispatchHooks(hasWalletDispatchHooks ? walletDispatchHooksRef : null);
    // Check for validation errors before showing payment
    if (validationErrorRef.current) {
      context.log(
        "[RozoPayButton] Validation error detected, showing error page",
        validationErrorRef.current,
      );
      context.setOpen(true);
      capture(ROZO_EVENTS.PAYMENT_VALIDATION_ERROR, {
        source_chain:
          payParams?.toChain ?? order?.destFinalCallTokenAmount.token.chainId,
        token:
          payParams?.toToken ?? order?.destFinalCallTokenAmount.token.symbol,
        error_message: parseErrorMessage(validationErrorRef.current),
      });
      context.setRoute(ROUTES.ERROR, {
        validationError: validationErrorRef.current,
      });
      return;
    }

    const modalOptions = {
      closeOnSuccess,
      resetOnSuccess,
      connectedWalletOnly,
    };
    context.showPayment(modalOptions);
  }, [
    connectedWalletOnly,
    closeOnSuccess,
    resetOnSuccess,
    context,
    hasWalletDispatchHooks,
    setWalletDispatchHooks,
  ]);
  const hide = useCallback(() => context.setOpen(false), [context]);

  // Type guard to check if order is hydrated
  const isHydratedOrder = (
    order: any,
  ): order is RozoPayHydratedOrderWithOrg => {
    return order && typeof order === "object" && "intentAddr" in order;
  };

  // Helper function to safely extract transaction hash from order
  const getSourceTxHash = (order: any): string | null => {
    if (!order || typeof order !== "object") {
      return null;
    }

    // Check for transaction hash fields directly on the order
    if ("sourceStartTxHash" in order && order.sourceStartTxHash) {
      return order.sourceStartTxHash as string;
    }

    if ("payinTransactionHash" in order && order.payinTransactionHash) {
      return order.payinTransactionHash as string;
    }

    // Check nested source object (for hydrated orders)
    if (
      "source" in order &&
      order.source &&
      typeof order.source === "object" &&
      "txHash" in order.source &&
      order.source.txHash !== null &&
      typeof order.source.txHash === "string"
    ) {
      return order.source.txHash as string;
    }

    return null;
  };

  const getDestinationTxHash = (
    order: RozoPayHydratedOrderWithOrg,
  ): string | null => {
    if (!isHydratedOrder(order)) {
      return null;
    }

    if ("payoutTransactionHash" in order && order.payoutTransactionHash) {
      return order.payoutTransactionHash;
    }

    if (
      "destination" in order &&
      order.destination &&
      typeof order.destination === "object" &&
      "txHash" in order.destination &&
      order.destination.txHash !== null &&
      typeof order.destination.txHash === "string"
    ) {
      return order.destination.txHash as string;
    }

    return null;
  };

  const orderIdString = useMemo(() => {
    return order?.externalId
      ? order.externalId
      : order?.id
        ? String(order.id)
        : null;
  }, [order]);

  // Helper to safely convert order ID (string or bigint) to RozoPayOrderID
  const getOrderIdString = useCallback((orderId: string | bigint): string => {
    return typeof orderId === "string" ? orderId : writeRozoPayOrderID(orderId);
  }, []);

  // Helper to normalize order ID for event filtering
  // Ensures consistent comparison between event order IDs and button order IDs
  const normalizeOrderId = useCallback((order: any): string | null => {
    if (!order) return null;
    // Prefer externalId (correlation ID), fallback to internal ID
    return order.externalId
      ? order.externalId
      : order.id
        ? String(order.id)
        : null;
  }, []);

  // Helper to create event objects
  const createPaymentStartedEvent = useCallback(
    (data: any): PaymentStartedEvent | null => {
      const currentOrder = data?.order || order;
      if (!currentOrder) return null;

      return {
        type: RozoPayEventType.PaymentStarted,
        paymentId: orderIdString || getOrderIdString(currentOrder.id),
        chainId: currentOrder.destFinalCallTokenAmount.token.chainId,
        txHash: null,
        payment: getRozoPayOrderView(currentOrder),
      };
    },
    [order, orderIdString],
  );

  const createPaymentCompletedEvent = useCallback(
    (data: any): PaymentCompletedEvent | null => {
      const currentOrder = data?.order || order;
      if (!currentOrder) return null;

      // Only create event if order is in completed state and has transaction hash
      const txHash = getSourceTxHash(currentOrder);
      if (!txHash) {
        // Order not ready yet - skip event creation
        return null;
      }

      const orderView = getRozoPayOrderView(currentOrder);
      return {
        type: RozoPayEventType.PaymentCompleted,
        paymentId: currentOrder.externalId,
        sourceChainId: orderView.source
          ? Number(orderView.source.chainId)
          : null,
        destinationChainId: currentOrder.destFinalCallTokenAmount.token.chainId,
        txHash,
        payerAddress:
          data?.payerAddress ?? orderView.source?.payerAddress ?? null,
        payment: orderView,
        rozoPaymentId:
          orderIdString ?? getOrderIdString(currentOrder.id) ?? null,
      };
    },
    [order, orderIdString],
  );

  const createPaymentBouncedEvent = useCallback(
    (data: any): PaymentBouncedEvent | null => {
      const currentOrder = data?.order || order;
      if (!currentOrder) return null;

      // Only create event if order has transaction hash
      const txHash = getSourceTxHash(currentOrder);
      if (!txHash) {
        // Order not ready yet - skip event creation
        return null;
      }

      return {
        type: RozoPayEventType.PaymentBounced,
        paymentId: orderIdString || getOrderIdString(currentOrder.id),
        chainId: currentOrder.destFinalCallTokenAmount.token.chainId,
        txHash,
        payment: getRozoPayOrderView(currentOrder),
        rozoPaymentId:
          orderIdString ?? getOrderIdString(currentOrder.id) ?? null,
      };
    },
    [order, orderIdString],
  );

  const createPayoutCompletedEvent = useCallback(
    (data: any): PaymentPayoutCompletedEvent | null => {
      const currentOrder = data?.order || order;
      if (!currentOrder) return null;

      const sourceChain = currentOrder.destFinalCallTokenAmount.token.chainId;
      const destChain = isToStellar
        ? rozoStellar.chainId
        : isToSolana
          ? rozoSolana.chainId
          : (payParams?.toChain ?? sourceChain);

      // Only create event if both transaction hashes are available
      const paymentTxHash = getSourceTxHash(currentOrder);
      const payoutTxHash = getDestinationTxHash(
        currentOrder as RozoPayHydratedOrderWithOrg,
      );

      if (!paymentTxHash || !payoutTxHash) {
        // Order not ready yet - skip event creation
        return null;
      }

      return {
        type: RozoPayEventType.PaymentPayoutCompleted,
        paymentId: currentOrder.externalId || getOrderIdString(currentOrder.id),
        paymentTx: {
          hash: paymentTxHash,
          chainId: sourceChain,
          url: getChainExplorerTxUrl(sourceChain, paymentTxHash) || "",
        },
        payoutTx: {
          hash: payoutTxHash,
          chainId: destChain,
          url: getChainExplorerTxUrl(destChain, payoutTxHash) || "",
        },
        payment: getRozoPayOrderView(currentOrder),
        rozoPaymentId:
          orderIdString ?? getOrderIdString(currentOrder.id) ?? null,
      };
    },
    [order, isToStellar, isToSolana, payParams?.toChain, orderIdString],
  );

  // Payment events: call these three event handlers.
  const {
    onPaymentStarted,
    onPaymentCompleted,
    onPaymentBounced,
    onPayoutCompleted,
  } = props;

  // Subscribe to payment events using Event Emitter Pattern
  // This works reliably in both workspace and built packages
  useEffect(() => {
    if (!orderIdString) {
      return;
    }

    /**
     * Subscribe to all payment events
     *
     * Each button filters events to only process events for its own order.
     * This prevents duplicate callback execution when multiple buttons exist on the same page.
     */
    const unsubscribers = [
      subscribe(PaymentStatus.PaymentStarted, (data: PaymentEventData) => {
        const eventOrderId = normalizeOrderId(data.order);
        if (!eventOrderId || eventOrderId !== orderIdString) {
          log?.(`[PAY BUTTON] Skipping payment_started - order mismatch`, {
            eventOrderId,
            buttonOrderId: orderIdString,
          });
          return; // Skip events for other orders
        }

        const event = createPaymentStartedEvent(data);
        if (event !== null) {
          log("[PAY BUTTON] Payment Started Event", { order: data, event });
          onPaymentStarted?.(event);
        }
      }),

      subscribe(PaymentStatus.PaymentCompleted, (data: PaymentEventData) => {
        const eventOrderId = normalizeOrderId(data.order);
        if (!eventOrderId || eventOrderId !== orderIdString) {
          log?.(`[PAY BUTTON] Skipping payment_completed - order mismatch`, {
            eventOrderId,
            buttonOrderId: orderIdString,
          });
          return; // Skip events for other orders
        }

        const event = createPaymentCompletedEvent(data);
        if (event !== null) {
          log("[PAY BUTTON] Payment Completed Event", { order: data, event });
          onPaymentCompleted?.(event);
        }
      }),

      subscribe(PaymentStatus.PaymentBounced, (data: PaymentEventData) => {
        const eventOrderId = normalizeOrderId(data.order);
        if (!eventOrderId || eventOrderId !== orderIdString) {
          log?.(`[PAY BUTTON] Skipping payment_bounced - order mismatch`, {
            eventOrderId,
            buttonOrderId: orderIdString,
          });
          return; // Skip events for other orders
        }

        const event = createPaymentBouncedEvent(data);
        if (event !== null) {
          log("[PAY BUTTON] Payment Bounced Event", { order: data, event });
          onPaymentBounced?.(event);
        }
      }),

      subscribe(
        PaymentStatus.PaymentPayoutCompleted,
        (data: PaymentEventData) => {
          const eventOrderId = normalizeOrderId(data.order);
          if (!eventOrderId || eventOrderId !== orderIdString) {
            log?.(`[PAY BUTTON] Skipping payout_completed - order mismatch`, {
              eventOrderId,
              buttonOrderId: orderIdString,
            });
            return; // Skip events for other orders
          }

          const event = createPayoutCompletedEvent(data);
          if (event !== null) {
            log("[PAY BUTTON] Payment Payout Completed Event", {
              order: data,
              event,
            });
            onPayoutCompleted?.(event);
          }
        },
      ),
    ];

    // Cleanup: unsubscribe and reset events for this order
    return () => {
      unsubscribers.forEach((unsub) => unsub());
      reset();
    };
  }, [
    orderIdString,
    normalizeOrderId,
    createPaymentStartedEvent,
    createPaymentCompletedEvent,
    createPaymentBouncedEvent,
    createPayoutCompletedEvent,
    onPaymentStarted,
    onPaymentCompleted,
    onPaymentBounced,
    onPayoutCompleted,
  ]);

  // Open the modal by default if the defaultOpen prop is true
  const hasAutoOpened = useRef(false);
  useEffect(() => {
    if (!props.defaultOpen || hasAutoOpened.current) return;
    if (order == null) return;
    show();
    hasAutoOpened.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, props.defaultOpen, hasAutoOpened.current]);

  // Validation
  if ((payId == null) == (payParams == null)) {
    throw new Error("Must specify either payId or appId, not both");
  }

  return children({ show, hide });
}

RozoPayButtonCustom.displayName = "RozoPayButton.Custom";

RozoPayButton.Custom = RozoPayButtonCustom;

const contentVariants: Variants = {
  initial: {
    zIndex: 2,
    opacity: 0,
    x: "-100%",
  },
  animate: {
    opacity: 1,
    x: 0.1,
    transition: {
      duration: 0.4,
      ease: [0.25, 1, 0.5, 1],
    },
  },
  exit: {
    zIndex: 1,
    opacity: 0,
    x: "-100%",
    pointerEvents: "none",
    position: "absolute",
    transition: {
      duration: 0.4,
      ease: [0.25, 1, 0.5, 1],
    },
  },
};

export function RozoPayButtonInner() {
  const { order } = useRozoPay();
  const label = order?.metadata?.intent ?? "Pay";

  return (
    <AnimatePresence initial={false}>
      <TextContainer
        initial={"initial"}
        animate={"animate"}
        exit={"exit"}
        variants={contentVariants}
        style={{
          height: 40,
        }}
      >
        {label}
      </TextContainer>
    </AnimatePresence>
  );
}
