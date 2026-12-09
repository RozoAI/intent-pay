import {
  assert,
  assertNotNull,
  bscUSDT,
  buildCheckoutPayload,
  checkoutPayment,
  createPayment,
  debugJson,
  DepositAddressPaymentOptionData,
  DepositAddressPaymentOptionMetadata,
  DepositAddressPaymentOptions,
  ExternalPaymentOptionMetadata,
  ExternalPaymentOptions,
  ExternalPaymentOptionsString,
  FeeResponseData,
  formatPaymentResponseToHydratedOrder,
  generateEVMDeepLink,
  generateSolanaDeepLink,
  generateStellarDeepLink,
  getChainById,
  getPayment,
  isValidSolanaAddress,
  PaymentResponse,
  PlatformType,
  RozoPayHydratedOrderWithOrg,
  RozoPayOrder,
  RozoPayOrderWithOrg,
  rozoSolana,
  rozoStellar,
  rozoStellarEURC,
  rozoStellarUSDC,
  rozoStellarUSDT0,
  solana,
  stellar,
  Token,
  WalletPaymentOption,
  writeRozoPayOrderID,
} from "@rozoai/intent-common";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  encodeFunctionData,
  erc20Abi,
  formatUnits,
  getAddress,
  Hex,
  hexToBytes,
  parseUnits,
} from "viem";
import {
  useAccount,
  useCapabilities,
  useConfig,
  useSendTransaction,
  useSwitchChain,
  useWalletClient,
  useWriteContract,
} from "wagmi";
import { useWriteContracts } from "wagmi/experimental";
import { estimateGas, getBalance, getBytecode, getGasPrice } from "wagmi/actions";
import {
  convertPreferredSymbolsToTokens,
  getSourcePaymentToken,
  isNativeToken,
  isSamePaymentSource,
  normalizeSourceTokenAddress,
  sourceTokenChainId,
} from "../utils/token";
import {
  beginRequestScope,
  cancelRequestScope,
  createPaymentAttemptLock,
  createRequestGeneration,
  isAbortError,
  PAYMENT_REQUEST_SCOPE,
  type RequestGeneration,
} from "../utils/paymentRequestScope";
import { resolveChainObject } from "../defaultConfig";

import type { ApiVersion } from "@rozoai/intent-common";
import { createMemoInstruction } from "@solana/spl-memo";
import {
  createAssociatedTokenAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import bs58 from "bs58";
import { waitForCallsStatus } from "viem/actions";
import { PayButtonPaymentProps } from "../components/RozoPayButton/types";
import { ROUTES } from "../constants/routes";
import { DEFAULT_ROZO_APP_ID, getStellarInsufficientXlmMessage } from "../constants/rozoConfig";
import { calculateStellarSpendableStroops } from "../utils/stellar/spendableBalance";
import { getDataSuffix } from "../defaultConnectors";
import { ROZO_EVENTS } from "../lib/analytics/events";
import {
  buildCreatePaymentPayload,
  buildDepositWalletOption,
  resolveDepositSourceAmount,
  resolveSourceAmountUnits,
  resolveWalletPaymentAmount,
  type WalletSourceQuoteOrder,
  withWalletSourceQuote,
} from "../payment/createPaymentPayload";
import { shouldRecoverEvmWalletConnectTx } from "../payment/shouldRecoverEvmWalletConnectTx";
import { assertNativeSpendable } from "../payment/nativeSpendable";
import {
  estimatePriorityFeeMicroLamports,
  priorityFeeInstructions,
  rebroadcastUntilConfirmed,
  SOLANA_CU_LIMIT_DEFAULT,
  SOLANA_CU_LIMIT_WITH_ATA_CREATE,
} from "../payment/solanaSend";
import {
  feeToUsd,
  fetchNativeUsdPrice,
  findErc20GasShortfall,
  InsufficientNativeGasError,
  walletMaySponsorGas,
} from "../payment/erc20GasPrecheck";
import { waitForPaymentSourceTxHash } from "../payment/waitForPaymentSourceTxHash";
import {
  createWalletDispatchGuard,
  createWalletDispatchRegistry,
  WalletDispatchUnboundError,
  dispatchToWallet as runWalletDispatch,
  type DispatchOptions,
  type WalletDispatchContext,
  type WalletDispatchHooks,
  type WalletDispatchReporter,
} from "../payment/walletDispatch";
import { PaymentEvent, PayParams } from "../payment/paymentFsm";
import {
  hasRelaxableSourcePreference,
  resolvePayIdSourcePreference,
} from "../payment/resolvePayIdSourcePreference";
import { useAnalytics } from "../provider/AnalyticsProvider";
import { useStellar } from "../provider/StellarContextProvider";
import { Store } from "../stateStore";
import { createPaymentFailureError, parseErrorMessage } from "../utils/errorParser";
import { detectPlatform } from "../utils/platform";
import { TrpcClient } from "../utils/trpc";
import { WalletConfigProps } from "../wallets/walletConfigs";
import { DeeplinkChainFamily, resolveDeeplinkChainFamily } from "../wallets/deeplinkChain";
import { useDepositAddressOptions } from "./useDepositAddressOptions";
import { useExternalPaymentOptions } from "./useExternalPaymentOptions";
import useIsMobile from "./useIsMobile";
import { useOrderUsdLimits } from "./useOrderUsdLimits";
import { useRozoPay } from "./useRozoPay";
import { useSolanaPaymentOptions } from "./useSolanaPaymentOptions";
import { useStellarPaymentOptions } from "./useStellarPaymentOptions";
import { useWalletPaymentOptions } from "./useWalletPaymentOptions";

/** Creates (or loads) a payment and manages the corresponding modal. */
export interface PaymentState {
  generatePreviewOrder: () => void;
  resetOrder: (payParams?: Partial<PayParams> | null) => Promise<void>;

  /// RozoPayButton props (resolved for the current payId, or undefined in appId mode)
  buttonProps: PayButtonPaymentProps | undefined;
  buttonPropsMap: Map<string, PayButtonPaymentProps>;
  setButtonProps: (key: string, props: PayButtonPaymentProps) => void;
  removeButtonProps: (key: string) => void;
  /// Current payId (for payId mode buttons) to look up buttonProps
  currentPayId: string | undefined;

  /// Effective source-token preference (payParams or payId-derived) and the
  /// payer-facing relaxation of the button-level narrowing.
  sourcePreference: {
    preferredTokens: Token[] | undefined;
    preferredChains: number[] | undefined;
    relaxed: boolean;
    canRelax: boolean;
    relax: () => void;
  };

  /// Modal options
  connectedWalletOnly: boolean;
  setConnectedWalletOnly: (value: boolean) => void;

  /// Pay ID for loading an existing order
  setPayId: (id: string | undefined) => void;
  /// Pay params for creating an order on the fly,
  setPayParams: (payParams: PayParams | undefined) => Promise<void>;
  payParams: PayParams | undefined;
  suggestedSource: PayParams["suggestedSource"];

  /// True if the user is entering an amount (deposit) vs preset (checkout).
  isDepositFlow: boolean;
  paymentWaitingMessage: string | undefined;
  depositAddressState: "idle" | "creating" | "ready";
  setDepositAddressState: (state: "idle" | "creating" | "ready") => void;
  walletPaymentState: "idle" | "waiting" | "processing";
  setWalletPaymentState: (state: "idle" | "waiting" | "processing") => void;
  /// External payment options, loaded from server and filtered by EITHER
  /// 1. the RozoPayButton paymentOptions, or 2. those of rozoPayOrder
  externalPaymentOptions: ReturnType<typeof useExternalPaymentOptions>;
  selectedWallet: WalletConfigProps | undefined;
  selectedWalletDeepLink: string | undefined;
  showSolanaPaymentMethod: boolean;
  showStellarPaymentMethod: boolean;
  solanaPaymentEligible: boolean;
  stellarPaymentEligible: boolean;
  paymentOptions: ExternalPaymentOptionsString[] | undefined;
  /// Payment options actually in force: button payParams, else payId-mode
  /// button props, else the order's own metadata (same chain as
  /// externalPaymentOptions.filterIds). Undefined means everything allowed.
  effectivePaymentOptions: ExternalPaymentOptionsString[] | undefined;
  walletPaymentOptions: ReturnType<typeof useWalletPaymentOptions>;
  solanaPaymentOptions: ReturnType<typeof useSolanaPaymentOptions>;
  stellarPaymentOptions: ReturnType<typeof useStellarPaymentOptions>;
  depositAddressOptions: ReturnType<typeof useDepositAddressOptions>;
  selectedExternalOption: ExternalPaymentOptionMetadata | undefined;
  selectedTokenOption: WalletPaymentOption | undefined;
  selectedSolanaTokenOption: WalletPaymentOption | undefined;
  selectedStellarTokenOption: WalletPaymentOption | undefined;
  selectedDepositAddressOption: DepositAddressPaymentOptionMetadata | undefined;
  getOrderUsdLimit: () => number;
  setPaymentWaitingMessage: (message: string | undefined) => void;
  tokenMode: "evm" | "solana" | "stellar" | "all";
  tokenModeExplicit: boolean;
  setTokenMode: (mode: "evm" | "solana" | "stellar" | "all") => void;
  setSelectedWallet: (wallet: WalletConfigProps | undefined) => void;
  setSelectedWalletDeepLink: (deepLink: string | undefined) => void;
  setSelectedExternalOption: (option: ExternalPaymentOptionMetadata | undefined) => void;
  setSelectedTokenOption: (option: WalletPaymentOption | undefined) => void;
  setSelectedSolanaTokenOption: (option: WalletPaymentOption | undefined) => void;
  setSelectedStellarTokenOption: (option: WalletPaymentOption | undefined) => void;
  setSelectedDepositAddressOption: (
    option: DepositAddressPaymentOptionMetadata | undefined,
  ) => void;
  setChosenUsd: (usd: number) => void;
  payWithToken: (
    walletOption: WalletPaymentOption,
    store: Store<PaymentState, PaymentEvent>,
    options?: { skipGasPrecheck?: boolean },
  ) => Promise<{ txHash: Hex; success: boolean }>;
  /** Throw `InsufficientNativeGasError` when the payer cannot cover the ERC20
   * network fee. Call before any wallet interaction. Fails open. */
  precheckErc20WalletGas: (walletOption: WalletPaymentOption) => Promise<void>;
  payWithExternal: (option: ExternalPaymentOptions) => Promise<string>;
  payWithDepositAddress: (
    option: DepositAddressPaymentOptionMetadata,
    store: Store<PaymentState, PaymentEvent>,
    fees: FeeResponseData | null,
    log?: (message: string) => void,
  ) => Promise<(DepositAddressPaymentOptionData & { externalId: string; memo: string }) | null>;
  payWithSolanaToken: (
    walletPaymentOption: WalletPaymentOption,
  ) => Promise<{ txHash: string; success: boolean }>;
  payWithSolanaTokenRozo: (
    walletPaymentOption: WalletPaymentOption,
    rozoPayment: {
      destAddress: string;
      amount: bigint;
      memo?: string;
    },
    options?: { onSigned?: (txHash: string) => void },
  ) => Promise<{ txHash: string; success: boolean }>;
  payWithStellarToken: (
    walletPaymentOption: WalletPaymentOption,
    rozoPayment: {
      destAddress: string;
      amount: bigint;
      memo?: string;
    },
  ) => Promise<{ signedTx: string; success: boolean }>;
  openInWalletBrowser: ({
    wallet,
    amountUsd,
    customDeeplink,
  }: {
    wallet: WalletConfigProps;
    amountUsd?: number;
    customDeeplink?: string;
  }) => void;
  /// Chain family the order is pinned to, for chain-aware wallet deeplinks.
  walletDeeplinkChainFamily: DeeplinkChainFamily | undefined;
  senderEnsName: string | undefined;
  setTxHash: (txHash: string) => void;
  txHash: string | undefined;
  setRozoPaymentId: (paymentId: string) => void;
  rozoPaymentId: string | undefined;
  setSenderAddress: (address: string | undefined) => void;
  senderAddress: string | undefined;
  pendingPaymentAttemptId: string | undefined;
  tryClaimPaymentAttempt: (orderId: string) => boolean;
  replacePaymentAttempt: (orderId: string, nextOrderId: string) => boolean;
  releasePaymentAttempt: (orderId: string) => void;
  clearPaymentAttempt: () => void;

  /// Opt-in wallet dispatch hooks (RozoPayButton beforeWalletDispatch /
  /// onWalletDispatchResult), bound to the payment (payId). Every wallet send
  /// goes through dispatchToWallet, which resolves the hooks of the payment
  /// being paid at dispatch time. Returns the cleanup.
  registerWalletDispatchHooks: (
    payId: string | null | undefined,
    hooks: { current: WalletDispatchHooks },
  ) => () => void;
  /// True when the payment being paid registered dispatch hooks.
  paymentHasWalletDispatchHooks: () => boolean;
  dispatchToWallet: <T>(
    ctx: WalletDispatchContext,
    send: () => Promise<T>,
    opts: DispatchOptions<T>,
  ) => Promise<T>;

  // Wallet addresses for refresh coordination
  ethWalletAddress: string | undefined;
  solanaPubKey: string | undefined;
  stellarPubKey: string | undefined;

  // Order amount for refresh coordination
  orderUsdAmount: number | undefined;

  createPayment: (
    option: WalletPaymentOption,
    store: Store<PaymentState, PaymentEvent>,
  ) => Promise<PaymentResponse | undefined>;
}

export function usePaymentState({
  trpc,
  lockPayParams,
  setRoute,
  log,
  redirectReturnUrl,
  apiVersion = "v2",
}: {
  trpc: TrpcClient;
  lockPayParams: boolean;
  setRoute: (route: ROUTES, data?: Record<string, any>) => void;
  log: (...args: any[]) => void;
  redirectReturnUrl?: string;
  apiVersion?: ApiVersion;
}): PaymentState {
  // Cache for payment validation to avoid repeated checks
  const paymentValidationCache = useRef<Map<string, boolean>>(new Map());
  const pay = useRozoPay();
  const { capture } = useAnalytics();

  // Track deposit address calls to prevent duplicates
  const depositAddressCallRef = useRef<Set<DepositAddressPaymentOptions>>(new Set());

  // Generation scoped to payWithDepositAddress calls: switching options
  // while creation is in flight must not let the old request's continuations
  // mutate shared state. Capture myGen at entry; after every await, bail
  // when isStale(myGen) instead of calling setRozoPaymentId / dispatching.
  const depositRequestGenRef = useRef<RequestGeneration>(createRequestGeneration());

  // Dedupes handleCreateRozoPayment's checkout call, keyed by
  // `${payId}:${chainId}:${tokenAddress}` — so an overlapping call for the
  // SAME requested source token awaits the first call's in-flight promise
  // instead of firing a second checkout POST, while a call for a DIFFERENT
  // source token (e.g. switching USDC Base -> USDT ETH on the same payId)
  // never reuses a stale result cached under the previous token's key.
  // Claimed synchronously — before any await — same pattern as
  // PayWithStellarToken/PayWithSolanaToken's checkoutInFlightRef.
  const rozoPaymentCheckoutInFlightRef = useRef<Map<string, Promise<PaymentResponse>>>(new Map());
  const paymentAttemptLockRef = useRef(createPaymentAttemptLock());
  const [pendingPaymentAttemptId, setPendingPaymentAttemptId] = useState<string>();

  // Opt-in wallet dispatch hooks; see payment/walletDispatch.ts. Without
  // registered hooks every send runs exactly as before.
  const walletDispatchRegistryRef = useRef(createWalletDispatchRegistry());
  const walletDispatchGuardRef = useRef(createWalletDispatchGuard());
  // The payId this state is paying, updated synchronously by setPayId.
  const currentPayIdRef = useRef<string | undefined>(undefined);
  const registerWalletDispatchHooks = useCallback(
    (payId: string | null | undefined, hooks: { current: WalletDispatchHooks }) =>
      walletDispatchRegistryRef.current.register(payId, hooks),
    [],
  );
  const paymentHasWalletDispatchHooks = useCallback(
    () => walletDispatchRegistryRef.current.has(currentPayIdRef.current),
    [],
  );
  const dispatchToWallet = <T,>(
    ctx: WalletDispatchContext,
    send: () => Promise<T>,
    opts: DispatchOptions<T>,
  ): Promise<T> => {
    // Resolved once, at the start of this dispatch, for the payment it pays.
    const hooks = walletDispatchRegistryRef.current.resolve(currentPayIdRef.current);
    if (hooks instanceof WalletDispatchUnboundError) return Promise.reject(hooks);
    return runWalletDispatch(hooks, walletDispatchGuardRef.current, ctx, send, opts);
  };

  // Browser state.
  const [platform, setPlatform] = useState<PlatformType>();
  useEffect(() => {
    if (typeof window !== "undefined") {
      setPlatform(detectPlatform(window.navigator.userAgent));
    }
  }, []);

  // Wallet state.
  const { address: ethWalletAddress, connector: ethConnector } = useAccount();
  const wagmiConfig = useConfig();
  const senderEnsName = undefined;
  const { switchChainAsync } = useSwitchChain();

  const { sendTransactionAsync } = useSendTransaction();
  const { writeContractAsync } = useWriteContract();
  const { data: walletClient } = useWalletClient();
  const { data: walletCapabilities, isPending: capabilitiesPending } = useCapabilities();
  const { writeContractsAsync } = useWriteContracts();
  // ponytail: order.metadata.dataSuffix survives ROZO_INVOICE_URL redirects where the
  // consumer's wagmi config (globalDataSuffix) is absent. Invoice checkout fetches the
  // order first and passes metadata.dataSuffix into getDefaultConfig, but this fallback
  // covers the in-SDK path where the order is already loaded.
  const resolvedDataSuffix =
    getDataSuffix() ?? (pay.order?.metadata?.dataSuffix as Hex | undefined);

  // Solana wallet state.
  const solanaWallet = useWallet();
  const { connection } = useConnection();
  const solanaPubKey = solanaWallet.publicKey?.toBase58();

  // Stellar wallet state.
  const {
    publicKey: stellarPublicKey,
    account: stellarAccount,
    kit: stellarKit,
    connector: stellarConnector,
    server: stellarServer,
    refreshAccount: refreshStellarAccount,
    setWallet: setStellarWallet,
  } = useStellar();
  const stellarPubKey = stellarPublicKey;

  // From RozoPayButton props
  const [buttonPropsMap, setButtonPropsMap] = useState<Map<string, PayButtonPaymentProps>>(
    new Map(),
  );
  const [currentPayId, setCurrentPayId] = useState<string | undefined>(undefined);
  const [currPayParams, setCurrPayParams] = useState<PayParams>();

  const setButtonProps = useCallback((key: string, props: PayButtonPaymentProps) => {
    setButtonPropsMap((prev) => {
      const next = new Map(prev);
      next.set(key, props);
      return next;
    });
  }, []);

  const removeButtonProps = useCallback((key: string) => {
    setButtonPropsMap((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }, []);

  // Derive buttonProps for the current payId (payId mode) or undefined (appId mode)
  const buttonProps = currentPayId ? buttonPropsMap.get(currentPayId) : undefined;

  // Payer-initiated relaxation of the button-level source preference
  // (preferredChains / preferredSymbol / preferredTokens) from the SelectToken
  // empty state. Merchant paymentOptions and the destination-derived floor stay.
  // Resets whenever the payId changes.
  const [sourcePreferenceRelaxed, setSourcePreferenceRelaxed] = useState(false);
  useEffect(() => {
    setSourcePreferenceRelaxed(false);
  }, [currentPayId]);
  const relaxSourcePreference = useCallback(() => setSourcePreferenceRelaxed(true), []);
  const canRelaxSourcePreference =
    !sourcePreferenceRelaxed && currentPayId != null && hasRelaxableSourcePreference(buttonProps);

  // Ref to store latest payParams synchronously to avoid stale closures
  const currPayParamsRef = useRef<PayParams>();

  /** Incremented on each setPayParams/resetOrder so only the latest completion updates state. */
  const previewRequestIdRef = useRef(0);

  // Update ref whenever currPayParams changes
  useEffect(() => {
    currPayParamsRef.current = currPayParams;
  }, [currPayParams]);

  // Modal options
  const [connectedWalletOnly, setConnectedWalletOnly] = useState<boolean>(false);

  const [paymentWaitingMessage, setPaymentWaitingMessage] = useState<string>();
  const [isDepositFlow, setIsDepositFlow] = useState<boolean>(false);
  const [depositAddressState, setDepositAddressState] = useState<"idle" | "creating" | "ready">(
    "idle",
  );
  const [walletPaymentState, setWalletPaymentState] = useState<"idle" | "waiting" | "processing">(
    "idle",
  );

  const [tokenMode, setTokenModeRaw] = useState<"evm" | "solana" | "stellar" | "all">("evm");
  // Tracks whether tokenMode was set by an explicit user action (e.g. clicking a wallet in SelectMethod).
  // When true, SelectToken must not override it to "all" just because multiple wallets are connected.
  const tokenModeExplicitRef = useRef(false);
  const setTokenMode = useCallback((mode: "evm" | "solana" | "stellar" | "all") => {
    tokenModeExplicitRef.current = true;
    setTokenModeRaw(mode);
  }, []);
  const tokenModeExplicit = tokenModeExplicitRef.current;

  const [txHash, setTxHash] = useState<string | undefined>(undefined);
  const [rozoPaymentId, setRozoPaymentId] = useState<string | undefined>(undefined);
  const [senderAddress, setSenderAddress] = useState<string | undefined>(undefined);

  // TODO: backend should determine whether to show solana payment method
  const paymentOptions = useMemo(() => {
    return currPayParams?.paymentOptions;
  }, [currPayParams?.paymentOptions]);

  // payId mode has no currPayParams (see stablePayParams above) — paymentOptions/
  // preferredTokens/preferredChains for that mode live only on buttonProps, the
  // raw props RozoPayButtonCustom publishes via setButtonProps. Falling back to
  // them here is the same pattern externalPaymentOptions' filterIds already uses.
  const effectivePaymentOptions = currPayParams?.paymentOptions ?? buttonProps?.paymentOptions;
  const effectivePreferredTokens = currPayParams?.preferredTokens ?? buttonProps?.preferredTokens;
  // Helper: normalize preferredChains to accept both rozo and native chain IDs
  const solanaChainIds = useMemo(() => [solana.chainId, rozoSolana.chainId], []);
  const stellarChainIds = useMemo(() => [stellar.chainId, rozoStellar.chainId], []);

  const includesSolanaChain = useCallback(
    (chains: number[] | undefined) => chains?.some((c) => solanaChainIds.includes(c)) ?? false,
    [],
  );
  const includesStellarChain = useCallback(
    (chains: number[] | undefined) => chains?.some((c) => stellarChainIds.includes(c)) ?? false,
    [],
  );

  const effectivePreferredChains = currPayParams?.preferredChains ?? buttonProps?.preferredChains;

  // Include by default if paymentOptions not provided. Solana bridging is only
  // supported on the destination chain.
  const showSolanaPaymentMethod = useMemo(() => {
    if (effectivePreferredChains && effectivePreferredChains.length > 0) {
      if (!includesSolanaChain(effectivePreferredChains)) return false;
    }
    return (
      (effectivePaymentOptions == null ||
        effectivePaymentOptions?.includes(ExternalPaymentOptions.Solana)) &&
      pay.order != null
      // isCCTPV1Chain(getOrderDestChainId(pay.order))
    );
  }, [effectivePaymentOptions, effectivePreferredChains, pay.order, includesSolanaChain]);

  const showStellarPaymentMethod = useMemo(() => {
    if (effectivePreferredChains && effectivePreferredChains.length > 0) {
      if (!includesStellarChain(effectivePreferredChains)) return false;
    }

    // If preferredTokens exists and has no Stellar tokens, don't show Stellar method
    if (effectivePreferredTokens && effectivePreferredTokens.length > 0) {
      const hasStellarToken = effectivePreferredTokens
        .filter((v) => !!v)
        .some((t) => stellarChainIds.includes(t.chainId));
      if (!hasStellarToken) {
        return false;
      }
    }

    // Otherwise, show based on paymentOptions and order
    return (
      (effectivePaymentOptions == null ||
        effectivePaymentOptions?.includes(ExternalPaymentOptions.Stellar)) &&
      pay.order != null
    );
  }, [
    effectivePaymentOptions,
    effectivePreferredTokens,
    effectivePreferredChains,
    pay.order,
    includesStellarChain,
    stellarChainIds,
  ]);

  // Order-independent eligibility for Solana/Stellar. Same rules as
  // show{Solana,Stellar}PaymentMethod but WITHOUT the `pay.order != null` gate,
  // so the modal's auto-navigate-to-SELECT_TOKEN effect can fire the moment the
  // wallet reconnects, instead of racing the async createPreviewOrder() call.
  // The order gate stays on the show* flags because tapping a tile starts a
  // payment (needs an order); auto-navigating to the token screen does not.
  const solanaPaymentEligible = useMemo(() => {
    if (effectivePreferredChains && effectivePreferredChains.length > 0) {
      if (!includesSolanaChain(effectivePreferredChains)) return false;
    }
    return (
      effectivePaymentOptions == null ||
      effectivePaymentOptions.includes(ExternalPaymentOptions.Solana)
    );
  }, [effectivePaymentOptions, effectivePreferredChains, includesSolanaChain]);

  const stellarPaymentEligible = useMemo(() => {
    if (effectivePreferredChains && effectivePreferredChains.length > 0) {
      if (!includesStellarChain(effectivePreferredChains)) return false;
    }
    if (effectivePreferredTokens && effectivePreferredTokens.length > 0) {
      const hasStellarToken = effectivePreferredTokens
        .filter((v) => !!v)
        .some((t) => stellarChainIds.includes(t.chainId));
      if (!hasStellarToken) return false;
    }
    return (
      effectivePaymentOptions == null ||
      effectivePaymentOptions.includes(ExternalPaymentOptions.Stellar)
    );
  }, [
    effectivePaymentOptions,
    effectivePreferredTokens,
    effectivePreferredChains,
    includesStellarChain,
    stellarChainIds,
  ]);

  // Memoize usdRequired and destChainId to prevent unnecessary refetches when order object reference changes
  const usdRequired = useMemo(
    () => pay.order?.destFinalCallTokenAmount.usd,
    [pay.order?.destFinalCallTokenAmount.usd],
  );
  const destChainId = useMemo(
    () => pay.order?.destFinalCallTokenAmount.token.chainId,
    [pay.order?.destFinalCallTokenAmount.token.chainId],
  );

  // Memoize appId from currPayParams to prevent unnecessary refetches when payParams object reference changes
  // This is important because appId may change from default (rozoIntentPay) to user-provided
  const orderAppId = (pay.order?.metadata as any)?.appId as string | undefined;
  const stableAppId = useMemo(
    () => currPayParams?.appId ?? orderAppId ?? DEFAULT_ROZO_APP_ID,
    [currPayParams?.appId, orderAppId],
  );

  // Create a stable payParams object that only changes when appId actually changes
  // This prevents unnecessary refetches in payment option hooks when currPayParams reference changes
  // The hooks extract appId internally and memoize it, so they won't refetch unless appId changes
  const stablePayParams = useMemo(() => {
    if (currPayParams) {
      return {
        ...currPayParams,
        appId: stableAppId,
      };
    }

    // payId mode: derive source-token filter from the loaded order, then let
    // the button's own preferredChains/preferredTokens/preferredSymbol (never
    // reachable here otherwise — payId mode has no payParams of its own)
    // override or narrow that derivation.
    if (pay.order && pay.order.destFinalCallTokenAmount) {
      const destSymbol = pay.order.destFinalCallTokenAmount.token.symbol;
      const { preferredSymbol, preferredTokens, preferredChains } = resolvePayIdSourcePreference(
        destSymbol,
        buttonProps,
        sourcePreferenceRelaxed,
      );

      return {
        toChain: pay.order.destFinalCallTokenAmount.token.chainId,
        toToken: pay.order.destFinalCallTokenAmount.token.token,
        toAddress: "",
        preferredTokens,
        preferredChains,
        appId: stableAppId,
        preferredSymbol,
        suggestedSource:
          buttonProps && "suggestedSource" in buttonProps ? buttonProps.suggestedSource : undefined,
      } as PayParams;
    }

    return undefined;
  }, [stableAppId, currPayParams, pay.order, buttonProps, sourcePreferenceRelaxed]);

  // UI state. Selection for external payment (Binance, etc) vs wallet payment.
  const externalPaymentOptionsAll = useExternalPaymentOptions({
    trpc,
    // allow <RozoPayButton payId={...} paymentOptions={override} />
    filterIds: effectivePaymentOptions ?? pay.order?.metadata.payer?.paymentOptions,
    platform,
    usdRequired,
    mode: pay.order?.mode,
  });
  const walletPaymentOptions = useWalletPaymentOptions({
    trpc,
    address: ethWalletAddress,
    usdRequired,
    destChainId,
    isDepositFlow,
    payParams: stablePayParams,
    log,
  });
  const solanaPaymentOptions = useSolanaPaymentOptions({
    trpc,
    address: solanaPubKey,
    usdRequired,
    isDepositFlow,
    payParams: stablePayParams,
  });
  const stellarPaymentOptions = useStellarPaymentOptions({
    trpc,
    address: stellarPubKey,
    usdRequired,
    isDepositFlow,
    payParams: stablePayParams,
  });
  const depositAddressOptionsAll = useDepositAddressOptions({
    trpc,
    usdRequired,
    mode: pay.order?.mode,
    payParams: stablePayParams,
  });

  // payId-mode `hideManualTransferOptions`: offer only connected-wallet
  // payment, never a copyable deposit address, QR or exchange hand-off.
  const hideManualTransferOptions =
    buttonProps != null &&
    "payId" in buttonProps &&
    buttonProps.hideManualTransferOptions === true;
  const depositAddressOptions = useMemo(
    () =>
      hideManualTransferOptions
        ? { options: [], loading: false, error: null }
        : depositAddressOptionsAll,
    [hideManualTransferOptions, depositAddressOptionsAll],
  );
  const externalPaymentOptions = useMemo(
    () =>
      hideManualTransferOptions
        ? {
            ...externalPaymentOptionsAll,
            options: new Map() as typeof externalPaymentOptionsAll.options,
            loading: false,
          }
        : externalPaymentOptionsAll,
    [hideManualTransferOptions, externalPaymentOptionsAll],
  );

  const chainOrderUsdLimits = useOrderUsdLimits({ trpc });

  const [selectedExternalOption, setSelectedExternalOption] =
    useState<ExternalPaymentOptionMetadata>();

  const [selectedTokenOption, setSelectedTokenOption] = useState<WalletPaymentOption>();

  const [selectedSolanaTokenOption, setSelectedSolanaTokenOption] = useState<WalletPaymentOption>();

  const [selectedStellarTokenOption, setSelectedStellarTokenOption] =
    useState<WalletPaymentOption>();

  const [selectedDepositAddressOption, setSelectedDepositAddressOption] =
    useState<DepositAddressPaymentOptionMetadata>();

  // Clear processing set when selectedDepositAddressOption changes to allow retries
  useEffect(() => {
    depositAddressCallRef.current.clear();
  }, [selectedDepositAddressOption]);

  const [selectedWallet, setSelectedWallet] = useState<WalletConfigProps>();
  const [selectedWalletDeepLink, setSelectedWalletDeepLink] = useState<string>();

  const getOrderUsdLimit = () => {
    const DEFAULT_USD_LIMIT = 20000;
    if (pay.order == null || chainOrderUsdLimits.loading) {
      return DEFAULT_USD_LIMIT;
    }
    const destChainId = pay.order.destFinalCallTokenAmount.token.chainId;
    return destChainId in chainOrderUsdLimits.limits
      ? chainOrderUsdLimits.limits[destChainId]
      : DEFAULT_USD_LIMIT;
  };

  // Cached validation helper to avoid repeated checks
  const validatePaymentRequirements = useCallback(
    (walletOption: WalletPaymentOption, paymentState: string) => {
      const cacheKey = `${walletOption.required.token.token}-${walletOption.fees.token.token}-${paymentState}`;

      if (paymentValidationCache.current.has(cacheKey)) {
        return paymentValidationCache.current.get(cacheKey)!;
      }

      const isValid =
        paymentState === "payment_unpaid" ||
        walletOption.required.token.token === walletOption.fees.token.token;

      paymentValidationCache.current.set(cacheKey, isValid);
      return isValid;
    },
    [],
  );

  const handleCreateRozoPayment = async (
    walletOption: WalletPaymentOption,
    store: Store<PaymentState, PaymentEvent>,
    // Generation guard: when the caller was superseded (e.g. deposit option
    // switched mid-flight), skip every shared-state mutation — including
    // setRozoPaymentId and error dispatch — so the stale response can never
    // overwrite the active payment. Defaults to always-current for callers
    // with their own scoping (payWithToken).
    isCurrent: () => boolean = () => true,
  ): Promise<PaymentResponse | undefined> => {
    // Read from ref instead of closure to get latest value and avoid stale state
    const payParams = currPayParamsRef.current;
    const order = pay.order;

    // Narrow order to the specific shapes supported by buildCreatePaymentPayload.
    // In error/idle states `pay.order` can be a plain RozoPayOrder or null,
    // which is not assignable to the expected OrderLike type.
    const orderForPayload =
      order && "org" in order
        ? (order as RozoPayHydratedOrderWithOrg | RozoPayOrderWithOrg)
        : undefined;

    // Backend rejects checkout when rotating to a native source token.
    const existingPayId = order?.externalId ?? rozoPaymentId ?? undefined;
    const shouldCheckout = !!existingPayId && !isNativeToken(walletOption.required.token.token);
    if (!payParams || shouldCheckout) {
      if (!existingPayId) {
        throw new Error("No pay params provided");
      }
      try {
        // Keyed by payId + requested source (chain, token), not payId alone
        // — a genuinely different source-token selection (e.g. USDC Base ->
        // USDT ETH on the same payId) must never reuse a cached checkout
        // result for the PREVIOUS source token. Only truly concurrent
        // requests for the identical source dedupe.
        const checkoutCacheKey = `${existingPayId}:${walletOption.required.token.chainId}:${walletOption.required.token.token.toLowerCase()}`;

        // Claim the in-flight slot synchronously (no await before this
        // point) so an overlapping call for the same key always awaits
        // this same promise instead of racing a second checkout POST.
        let inFlight = rozoPaymentCheckoutInFlightRef.current.get(checkoutCacheKey);
        if (!inFlight) {
          const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
          inFlight = (async () => {
            const paymentRes = await getPayment(existingPayId, undefined, {
              signal: request.signal,
            });
            if (paymentRes.error) {
              throw paymentRes.error;
            }
            if (!paymentRes?.data) {
              throw new Error("Failed to fetch payment");
            }
            // The payment already pays from the selected source — nothing to
            // rotate. Skip the checkout round-trip: a same-source checkout only
            // churns the quote/deposit address, and the backend rejects
            // checkout when the source is native. The fetched response already
            // carries the receiver address the UI needs.
            if (isSamePaymentSource(paymentRes.data, walletOption.required.token)) {
              return paymentRes.data;
            }
            const checkoutRes = await checkoutPayment(
              existingPayId,
              buildCheckoutPayload(paymentRes.data, {
                chainId: walletOption.required.token.chainId,
                tokenSymbol: walletOption.required.token.symbol,
                tokenAddress: walletOption.required.token.token,
                amount: resolveSourceAmountUnits(walletOption.required),
              }),
              undefined,
              { signal: request.signal },
            );
            if (checkoutRes.error) {
              throw checkoutRes.error;
            }
            if (!checkoutRes?.data) {
              throw new Error("Failed to checkout payment");
            }
            return checkoutRes.data;
          })();
          rozoPaymentCheckoutInFlightRef.current.set(checkoutCacheKey, inFlight);
        } else {
          log?.(
            `[handleCreateRozoPayment] checkout already in flight for ${checkoutCacheKey}, awaiting shared result`,
          );
        }

        const checkoutData = await inFlight;
        // Superseded while awaiting: drop the result, never adopt its id.
        if (!isCurrent()) return undefined;
        setRozoPaymentId(checkoutData.id);
        return checkoutData;
      } catch (error) {
        if (isAbortError(error)) return undefined;
        // Clear the in-flight guard so a genuine retry can re-checkout
        // instead of forever awaiting this failed attempt's rejection.
        const checkoutCacheKey = `${existingPayId}:${walletOption.required.token.chainId}:${walletOption.required.token.token.toLowerCase()}`;
        rozoPaymentCheckoutInFlightRef.current.delete(checkoutCacheKey);
        // Stale failure: the active flow moved on — don't error it.
        if (!isCurrent()) return undefined;

        const message = parseErrorMessage(error);
        store.dispatch({
          type: "error",
          order: order as RozoPayOrder,
          message,
        });
        return undefined;
      }
    }

    try {
      const payload = buildCreatePaymentPayload({
        payParams,
        order: orderForPayload,
        walletOption,
        apiVersion,
        feeTypeOverride: payParams.feeType,
        includeOrderMetadata: false,
      });

      log?.(`[handleCreateRozoPayment] payload: ${JSON.stringify(payload, null, 2)}`);

      const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
      const response = await createPayment(payload, { signal: request.signal });

      log?.(`[handleCreateRozoPayment] response: ${JSON.stringify(response, null, 2)}`);

      if (!response?.id) {
        throw new Error("Payment creation failed");
      }

      // Superseded while awaiting: drop the result, never adopt its id.
      if (!isCurrent()) return undefined;
      setRozoPaymentId(response.id);
      return response;
    } catch (error) {
      if (isAbortError(error)) return undefined;
      // Stale failure: the active flow moved on — don't error it.
      if (!isCurrent()) return undefined;
      const message = parseErrorMessage(error);
      store.dispatch({
        type: "error",
        order: order as RozoPayOrder,
        message,
      });
    }
  };

  /**
   * Pre-flight native-gas check for an ERC20 wallet payment. Throws
   * `InsufficientNativeGasError` when the payer provably cannot cover the
   * network fee, otherwise resolves. Fails open (see payment/erc20GasPrecheck).
   *
   * Every read passes an explicit `chainId`, so this is safe to run before the
   * wallet has been switched to the target chain — which is the point: block
   * *before* the switch prompt, so a payer holding no native coin never sees a
   * wallet popup at all.
   *
   * `transfer` is only used to make `estimateGas` simulate a realistic calldata
   * shape. ERC20 transfer gas is independent of recipient and amount, so
   * callers that do not have the hydrated quote yet may omit it.
   */
  const precheckErc20WalletGas = async (
    walletOption: WalletPaymentOption,
    transfer?: { recipient: string; amount: bigint },
  ): Promise<void> => {
    const gasTag = `[PAY ERC20 GAS] ${walletOption.required.token.symbol}@${walletOption.required.token.chainId}`;
    if (ethWalletAddress == null) {
      log(`${gasTag}: skip — no wallet address.`);
      return;
    }
    const chainId = walletOption.required.token.chainId;
    // Native sources have their own spendable check in payWithToken.
    if (isNativeToken(walletOption.required.token.token)) {
      log(`${gasTag}: skip — native source, checked in payWithToken.`);
      return;
    }
    // While capabilities are loading we cannot tell a sponsored smart wallet
    // from a plain EOA, so fail open.
    if (capabilitiesPending) {
      log(`${gasTag}: skip — wallet capabilities still loading. Fail open.`);
      return;
    }
    const chainObject = resolveChainObject(chainId);
    if (chainObject == null) {
      log(`${gasTag}: skip — unknown chain ${chainId}. Fail open.`);
      return;
    }
    const chainCapabilities = walletCapabilities?.[chainId];
    if (walletMaySponsorGas(chainCapabilities)) {
      log(`${gasTag}: skip — wallet advertises gas sponsorship. Fail open.`);
      return;
    }

    const sender = getAddress(ethWalletAddress);
    const tokenAddress = getAddress(walletOption.required.token.token);
    log(`${gasTag}: checking native gas for sender ${sender}.`);
    const shortfall = await findErc20GasShortfall(
      {
        debug: (message) => log(message),
        getNativeBalance: async () =>
          (await getBalance(wagmiConfig, { address: sender, chainId })).value,
        getGasPrice: () => getGasPrice(wagmiConfig, { chainId }),
        getPayerCode: () => getBytecode(wagmiConfig, { address: sender, chainId }),
        estimateTransferGas: () =>
          estimateGas(wagmiConfig, {
            account: sender,
            to: tokenAddress,
            chainId,
            data: encodeFunctionData({
              abi: erc20Abi,
              functionName: "transfer",
              args: [getAddress(transfer?.recipient ?? sender), transfer?.amount ?? 0n],
            }),
          }),
      },
      {
        chainId,
        chainName: chainObject.name,
        nativeSymbol: chainObject.nativeCurrency.symbol,
        nativeDecimals: chainObject.nativeCurrency.decimals,
        tokenSymbol: walletOption.required.token.symbol,
      },
    );
    if (shortfall) {
      const price = await fetchNativeUsdPrice(shortfall.nativeSymbol);
      const gasEstimateUsd = feeToUsd(
        shortfall.requiredFee,
        shortfall.nativeDecimals,
        price,
      );
      log(
        `${gasTag}: BLOCKED — need ~${formatUnits(shortfall.requiredFee, shortfall.nativeDecimals)} ${shortfall.nativeSymbol}` +
          `${gasEstimateUsd != null ? ` ($${gasEstimateUsd.toFixed(2)})` : ""}, hold ${formatUnits(shortfall.nativeBalance, shortfall.nativeDecimals)} ${shortfall.nativeSymbol}.`,
      );
      throw new InsufficientNativeGasError({ ...shortfall, gasEstimateUsd });
    }
    log(`${gasTag}: ok — enough native gas.`);
  };

  /** Commit to a token + amount = initiate payment. */
  const payWithToken = async (
    walletOption: WalletPaymentOption,
    store: Store<PaymentState, PaymentEvent>,
    options?: { skipGasPrecheck?: boolean },
  ): Promise<{ txHash: Hex; success: boolean }> => {
    assert(ethWalletAddress != null, `[PAY TOKEN] null ethWalletAddress when paying on ethereum`);
    assert(
      pay.paymentState === "preview" ||
        pay.paymentState === "unhydrated" ||
        pay.paymentState === "payment_unpaid" ||
        pay.paymentState === "payment_started",
      `[PAY TOKEN] paymentState is ${pay.paymentState}, must be preview, unhydrated, payment_unpaid, or payment_started`,
    );

    // Set sender address for tracking
    setSenderAddress(ethWalletAddress);

    const { required, fees } = walletOption;

    // Early validation using cached validation
    if (!validatePaymentRequirements(walletOption, pay.paymentState)) {
      throw new Error(
        `[PAY TOKEN] required token ${debugJson(
          required,
        )} does not match fees token ${debugJson(fees)}`,
      );
    }

    // Payment amount comes from the hydrated backend source quote below.
    let paymentAmount: bigint;

    // Read the freshest order straight from the store instead of the `pay`
    // closure snapshot. `payWithToken` is a plain (non-useCallback) function
    // recreated on every usePaymentState render, but the component calling
    // it (e.g. PayWithToken's handleTransfer) may itself be a memoized
    // callback holding an older reference — trusting `pay.order` there can
    // read a stale externalId/preferredChainId (e.g. right after switching
    // back from a Solana/Stellar checkout) and wrongly hit createPayment
    // instead of checkout.
    const currentPayState = pay.store.getState();
    const currentOrder = assertNotNull(
      currentPayState.type !== "idle" ? currentPayState.order : pay.order,
      "[PAY TOKEN] no order available",
    );

    // Check if we need to refresh the Rozo payment (cache this check).
    // "Refresh" means checkout, not create — handleCreateRozoPayment routes
    // to checkout whenever an externalId exists, and only creates a brand
    // new payment when there isn't one yet.
    const previousChainId = currentOrder.preferredChainId
      ? Number(currentOrder.preferredChainId)
      : null;
    const previousTokenAddress = currentOrder.preferredTokenAddress ?? null;

    // If we have an existing payment and the selected source token differs
    // — by chain OR by token address on the same chain (e.g. USDC Base ->
    // USDT ETH) — the payment must be refreshed via checkout. Comparing
    // chainId alone missed same-chain token switches, silently reusing the
    // stale order with no checkout call at all.
    const hasExistingPayment = currentOrder.externalId != null;
    const sourceChanged =
      (previousChainId != null &&
        sourceTokenChainId(previousChainId) !== sourceTokenChainId(required.token.chainId)) ||
      (previousTokenAddress != null &&
        normalizeSourceTokenAddress(previousChainId ?? required.token.chainId, previousTokenAddress) !==
          normalizeSourceTokenAddress(required.token.chainId, required.token.token));
    const needRozoPayment =
      hasExistingPayment &&
      (previousChainId !== null || previousTokenAddress != null
        ? sourceChanged
        : currentOrder.destFinalCallTokenAmount?.token?.chainId !== required.token.chainId);

    log?.(
      `[PAY TOKEN] Chain check: previousChain=${previousChainId}, previousToken=${previousTokenAddress}, currentChain=${required.token.chainId}, currentToken=${required.token.token}, hasExistingPayment=${hasExistingPayment}, needRozoPayment=${needRozoPayment}`,
    );

    // Prepare transaction parameters early (before async operations)
    const isNativeSource = isNativeToken(required.token.token);
    const tokenAddress = isNativeSource ? null : getAddress(required.token.token);

    // Get hydrated order efficiently with parallel preparation
    let hydratedOrder: RozoPayHydratedOrderWithOrg;
    let paymentId: string | undefined;

    capture(ROZO_EVENTS.PAYMENT_QUOTE_REQUESTED, {
      payment_id: pay.order?.externalId,
      source_chain: walletOption.required.token.chainId,
      token_symbol: walletOption.required.token.symbol,
      amount:
        currPayParamsRef.current?.toUnits != null
          ? String(currPayParamsRef.current.toUnits)
          : pay.order?.destFinalCallTokenAmount?.usd != null
            ? String(pay.order.destFinalCallTokenAmount.usd)
            : undefined,
    });

    try {
      // CRITICAL: Always check needRozoPayment FIRST - if switching chains, MUST create new payment
      if (needRozoPayment) {
        // Create Rozo payment and hydrate in one step (cross-chain switch)
        const res = await handleCreateRozoPayment(walletOption, store as any);

        if (!res) {
          throw createPaymentFailureError(store);
        }

        paymentId = res.id;
        hydratedOrder = withWalletSourceQuote(formatPaymentResponseToHydratedOrder(res), res);
      } else if (pay.paymentState === "payment_unpaid" || pay.paymentState === "payment_started") {
        // Order is already hydrated for same chain, use it directly
        hydratedOrder = pay.order;
      } else {
        // Hydrate existing order (from preview/unhydrated state)
        const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
        const res = await pay.hydrateOrder(ethWalletAddress, walletOption, {
          signal: request.signal,
        });
        hydratedOrder = res.order;
      }

      capture(ROZO_EVENTS.PAYMENT_QUOTE_RECEIVED, {
        source_chain: walletOption.required.token.chainId,
        token_symbol: walletOption.required.token.symbol,
        payment_id: hydratedOrder.externalId ?? paymentId,
        fee: walletOption.fees.amount,
      });
    } catch (quoteError) {
      capture(ROZO_EVENTS.PAYMENT_QUOTE_FAILED, {
        source_chain: walletOption.required.token.chainId,
        token_symbol: walletOption.required.token.symbol,
        error_message: parseErrorMessage(quoteError),
      });
      throw quoteError;
    }

    if (paymentId ?? hydratedOrder.externalId) {
      const newId = (paymentId ?? hydratedOrder.externalId) || undefined;
      setRozoPaymentId(newId);

      // Handle payment state transitions. Re-read fresh — `currentPayState`
      // above may itself be stale by now (setPaymentStarted et al. from
      // needRozoPayment's handleCreateRozoPayment call could have advanced
      // the FSM since it was captured).
      const currentState = pay.store.getState().type;

      if (currentState === "payment_started" && paymentId) {
        // A new payment was created while in payment_started state (cross-chain switch)
        // First transition back to payment_unpaid, then to payment_started with new order
        const oldPaymentId = currentOrder.externalId;
        if (oldPaymentId) {
          try {
            await pay.setPaymentUnpaid(oldPaymentId);
            await pay.setPaymentStarted(String(newId), hydratedOrder);
          } catch (e) {
            // State might have changed during async operations
            console.warn("[PAY TOKEN] State transition failed, attempting direct start:", e);
            // Try to set started directly if state is already unpaid
            try {
              await pay.setPaymentStarted(String(newId), hydratedOrder);
            } catch (e2) {
              console.error("[PAY TOKEN] Could not start payment:", e2);
              throw e2;
            }
          }
        } else {
          await pay.setPaymentStarted(String(newId), hydratedOrder);
        }
      } else if (currentState !== "payment_started") {
        // State is not payment_started (preview, unhydrated, or payment_unpaid)
        // Transition to payment_started
        try {
          await pay.setPaymentStarted(String(newId), hydratedOrder);
        } catch (e) {
          console.error("[PAY TOKEN] Could not start payment:", e);
          throw e;
        }
      }
      // else: reusing the same order in payment_started state (no paymentId), no state change needed
    }

    const destinationAddress = hydratedOrder.intentAddr;
    paymentAmount = resolveWalletPaymentAmount(
      hydratedOrder as WalletSourceQuoteOrder,
      walletOption,
    );

    // Execute transaction with optimized error handling
    let transactionRecoveredFromApi = false;
    let reportDispatch: WalletDispatchReporter | undefined;
    // An explicit 4001 proves nothing was sent only for a single request to
    // an injected provider; a WalletConnect session relays to another device
    // (and may still broadcast), so its errors are always `unknown`.
    const evmRejectable = ethConnector?.id !== "walletConnect";
    const dispatchCtx = (
      kind: WalletDispatchContext["kind"],
      amount: bigint,
    ): WalletDispatchContext => ({
      paymentId: (paymentId ?? hydratedOrder.externalId) || undefined,
      kind,
      chainId: required.token.chainId,
      payerAddress: ethWalletAddress,
      token: required.token.token,
      recipient: destinationAddress,
      amount: amount.toString(),
    });
    const transactionPromise = (async () => {
      try {
        if (required.token.chainId !== bscUSDT.chainId) {
          await switchChainAsync({ chainId: required.token.chainId });
        }

        if (isNativeSource) {
          // Check spendable balance on the selected chain before opening wallet.
          const recipient = getAddress(destinationAddress);
          const sender = getAddress(ethWalletAddress);
          const chainId = required.token.chainId;
          const [balance, gasPrice] = await Promise.all([
            getBalance(wagmiConfig, { address: sender, chainId }),
            getGasPrice(wagmiConfig, { chainId }),
          ]);
          // Estimate the transfer fee, but never let an estimate that reverts
          // *because* the account cannot cover value + gas mask the spendable
          // check below. A bare native transfer is 21000 gas; fall back to that.
          let gas: bigint;
          try {
            gas = await estimateGas(wagmiConfig, {
              account: sender,
              to: recipient,
              value: paymentAmount,
              chainId,
            });
          } catch {
            gas = 21_000n;
          }
          assertNativeSpendable(
            balance.value,
            paymentAmount,
            gas * gasPrice,
            required.token.symbol,
          );
          // dataSuffix intentionally omitted — appending data to bare ETH transfers
          // changes wallet UI display; builder-code attribution targets contract calls.
          return await dispatchToWallet(
            dispatchCtx("evm_native_transfer", paymentAmount),
            () => sendTransactionAsync({ to: recipient, value: paymentAmount }),
            {
              hashOf: (hash) => hash,
              rejectable: evmRejectable,
              onReporter: (report) => {
                reportDispatch = report;
              },
            },
          );
        } else {
          log?.(`[PAY ERC20] dataSuffix: ${resolvedDataSuffix ?? "(none)"}`);

          // EIP-5792 path: only when wallet advertises dataSuffix capability (Base App / Coinbase Wallet).
          const chainCapabilities = walletCapabilities?.[required.token.chainId];
          const supportsDataSuffix =
            !capabilitiesPending && resolvedDataSuffix != null && !!chainCapabilities?.dataSuffix;
          const paymentAmount = resolveWalletPaymentAmount(
            hydratedOrder as WalletSourceQuoteOrder,
            walletOption,
          );

          // Native-gas precheck: don't open the wallet for a transfer the
          // payer cannot pay the network fee for. Fails open (see module).
          // PayWithToken normally runs this earlier, before the chain switch;
          // this call keeps the hook safe for direct callers.
          if (!options?.skipGasPrecheck) {
            await precheckErc20WalletGas(walletOption, {
              recipient: destinationAddress,
              amount: paymentAmount,
            });
          }

          if (supportsDataSuffix) {
            if (!walletClient) throw new Error("No walletClient available");
            // Once the wallet returned a bundle id it accepted the request:
            // a later failure (timeout, missing receipt) is never a rejection.
            let bundleAccepted = false;
            return await dispatchToWallet(
              dispatchCtx("evm_erc20_batch", paymentAmount),
              async () => {
                const { id } = await writeContractsAsync({
                  contracts: [
                    {
                      abi: erc20Abi,
                      address: tokenAddress!,
                      functionName: "transfer",
                      args: [getAddress(destinationAddress), paymentAmount],
                    },
                  ],
                  capabilities: {
                    dataSuffix: {
                      value: resolvedDataSuffix,
                      optional: true,
                    },
                  },
                  chainId: required.token.chainId,
                });
                bundleAccepted = true;
                const result = await waitForCallsStatus(walletClient, {
                  id,
                  pollingInterval: 1000,
                  timeout: 120_000,
                });
                if (!result.receipts?.[0]) throw new Error("No receipt from batched call");
                return result.receipts[0].transactionHash;
              },
              {
                hashOf: (hash) => hash,
                accepted: () => bundleAccepted,
                rejectable: evmRejectable,
                onReporter: (report) => {
                  reportDispatch = report;
                },
              },
            );
          }

          return await dispatchToWallet(
            dispatchCtx("evm_erc20_transfer", paymentAmount),
            () =>
              writeContractAsync({
                abi: erc20Abi,
                address: tokenAddress!,
                chainId: required.token.chainId,
                // Pass the chain object explicitly, not just chainId — avoids
                // depending on wagmi's config.chains registry lookup at call
                // time, which has surfaced as `chain: undefined (id: 8453)`
                // in production (see 20260810-intent-pay-chain-undefined-base.md).
                chain: resolveChainObject(required.token.chainId),
                functionName: "transfer",
                args: [getAddress(destinationAddress), paymentAmount],
                dataSuffix: resolvedDataSuffix,
              }),
            {
              hashOf: (hash) => hash,
              rejectable: evmRejectable,
              onReporter: (report) => {
                reportDispatch = report;
              },
            },
          );
        }
      } catch (e) {
        // Wallet rejections must release the UI lock before FSM recovery,
        // which can wait on a stale order after the modal was closed.
        clearPaymentAttempt();
        if (hydratedOrder.externalId && !transactionRecoveredFromApi) {
          try {
            await pay.setPaymentUnpaid(hydratedOrder.externalId);
          } catch (resetErr) {
            console.error("[PAY TOKEN] failed to reset to unpaid:", resetErr);
          }
        }
        console.error(`[PAY TOKEN] error sending token: ${e}`);
        throw e;
      }
    })();
    void transactionPromise.then(clearPaymentAttempt, clearPaymentAttempt);

    let paymentTxHash: Hex;
    const activePaymentId = paymentId ?? hydratedOrder.externalId ?? undefined;
    if (shouldRecoverEvmWalletConnectTx(ethConnector?.id, activePaymentId)) {
      // External EVM WalletConnect connectors can submit without returning a
      // tx response. Keep recovery for consumers who bring their own connector,
      // while defaultConfig no longer constructs one.
      const pollingController = new AbortController();
      try {
        const result = await Promise.race([
          transactionPromise.then((txHash) => ({ txHash, recovered: false })),
          waitForPaymentSourceTxHash(activePaymentId, {
            signal: pollingController.signal,
            ignoreTxHash: hydratedOrder.sourceStartTxHash,
          }).then((txHash) => ({ txHash, recovered: true })),
        ]);
        paymentTxHash = result.txHash;
        transactionRecoveredFromApi = result.recovered;
        if (result.recovered) {
          // The wallet has not answered; the payment API already saw the
          // transfer. Report that hash (no-op without dispatch hooks).
          reportDispatch?.({ outcome: "submitted", txHash: paymentTxHash });
          clearPaymentAttempt();
          log?.(
            `[PAY TOKEN] Recovered external WalletConnect tx hash from payment API: ${paymentTxHash}`,
          );
        }
      } finally {
        pollingController.abort();
      }
    } else {
      paymentTxHash = await transactionPromise;
    }

    // Set transaction hash and return result
    setTxHash(paymentTxHash);
    return { txHash: paymentTxHash, success: true };
  };

  // @NOTE: This is Pay In Solana by Rozo (default)
  const payWithSolanaToken = async (
    walletPaymentOption: WalletPaymentOption,
  ): Promise<{ txHash: string; success: boolean }> => {
    const inputToken = walletPaymentOption.required.token.token;
    const payerPublicKey = solanaWallet.publicKey;
    assert(payerPublicKey != null, "[PAY SOLANA] null payerPublicKey when paying on solana");
    assert(pay.order?.id != null, "[PAY SOLANA] null orderId when paying on solana");
    assert(
      pay.paymentState === "preview" ||
        pay.paymentState === "unhydrated" ||
        pay.paymentState === "payment_unpaid",
      `[PAY SOLANA] paymentState is ${pay.paymentState}, must be preview or unhydrated or payment_unpaid`,
    );

    let hydratedOrder: RozoPayHydratedOrderWithOrg;
    if (pay.paymentState !== "payment_unpaid") {
      const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
      const res = await pay.hydrateOrder(
        // @TODO: Revalidate this
        undefined, // refundAddress
        walletPaymentOption,
        { signal: request.signal },
      );
      hydratedOrder = res.order;

      log(
        `[PAY SOLANA] Hydrated order: ${JSON.stringify(
          hydratedOrder,
        )}, checking out with Solana ${inputToken}`,
      );
    } else {
      hydratedOrder = pay.order;
    }

    const paymentTxHash = await (async () => {
      const serializedTx = await trpc.getSolanaSwapAndBurnTx.query({
        orderId: pay.order.id.toString(),
        userPublicKey: assertNotNull(
          payerPublicKey,
          "[PAY SOLANA] wallet.publicKey cannot be null",
        ).toString(),
        inputTokenMint: inputToken,
      });
      const tx = VersionedTransaction.deserialize(hexToBytes(serializedTx));
      const txHash = await dispatchToWallet(
        {
          paymentId: hydratedOrder.externalId ?? undefined,
          kind: "solana",
          chainId: walletPaymentOption.required.token.chainId,
          payerAddress: payerPublicKey.toBase58(),
          token: inputToken,
          recipient: hydratedOrder.intentAddr ?? "",
          amount: walletPaymentOption.required.amount,
        },
        () => solanaWallet.sendTransaction(tx, connection),
        { hashOf: (hash) => hash },
      );
      return txHash;
    })();

    try {
      await pay.paySolanaSource({
        paymentTxHash: paymentTxHash,
        sourceToken: inputToken,
      });
      return { txHash: paymentTxHash, success: true };
    } catch {
      console.error(`[PAY SOLANA] could not verify payment tx on chain: ${paymentTxHash}`);
      return { txHash: paymentTxHash, success: false };
    }
  };

  // @NOTE: This is Pay In Solana by Rozo
  const payWithSolanaTokenRozo = async (
    walletPaymentOption: WalletPaymentOption,
    rozoPayment: {
      destAddress: string;
      amount: bigint;
      memo?: string;
    },
    options?: { onSigned?: (txHash: string) => void },
  ): Promise<{ txHash: string; success: boolean }> => {
    try {
      log?.("[PAY SOLANA] Starting Solana payment transaction", {
        ...rozoPayment,
        amount: rozoPayment.amount.toString(),
      });

      const payerPublicKey = solanaWallet.publicKey;

      // Initial validation
      if (!payerPublicKey) {
        throw new Error("Solana Public key is null");
      }

      // Set sender address for tracking
      setSenderAddress(payerPublicKey.toBase58());

      if (!pay.order?.id) {
        throw new Error("Order ID is null");
      }

      if (!connection || !solanaWallet) {
        throw new Error("Solana services not initialized");
      }

      log("[PAY SOLANA] Preparing transaction", {
        destination: rozoPayment.destAddress,
        amount: rozoPayment.amount.toString(),
      });

      log("[PAY SOLANA] Setting up transaction...");

      const instructions: TransactionInstruction[] = [];

      // Validate destination address before creating PublicKey
      if (!rozoPayment.destAddress || rozoPayment.destAddress.trim() === "") {
        throw new Error("Destination address is required for Solana payment");
      }

      // Validate that the address is a valid Solana Base58 address
      // Check for invalid characters that would cause Base58 decode errors
      if (!isValidSolanaAddress(rozoPayment.destAddress)) {
        throw new Error(`Invalid Solana destination address format: ${rozoPayment.destAddress}`);
      }

      let fromKey: PublicKey;
      let toKey: PublicKey;
      try {
        fromKey = new PublicKey(payerPublicKey);
        toKey = new PublicKey(rozoPayment.destAddress);
      } catch (error: any) {
        throw new Error(
          `Invalid Solana address format: ${error.message}. ` +
            `Destination address: ${rozoPayment.destAddress}`,
        );
      }

      const transferAmount = rozoPayment.amount;
      let createsRecipientAta = false;
      const writableAccounts: PublicKey[] = [fromKey, toKey];
      if (isNativeToken(walletPaymentOption.required.token.token)) {
        instructions.push(
          SystemProgram.transfer({
            fromPubkey: fromKey,
            toPubkey: toKey,
            lamports: transferAmount,
          }),
        );
      } else {
        const mintAddress = new PublicKey(walletPaymentOption.required.token.token);
        const senderTokenAccount = await getAssociatedTokenAddress(mintAddress, fromKey);
        const recipientTokenAccount = await getAssociatedTokenAddress(mintAddress, toKey);
        const recipientTokenInfo = await connection.getAccountInfo(recipientTokenAccount);
        writableAccounts.splice(1, 1, senderTokenAccount, recipientTokenAccount);

        if (!recipientTokenInfo) {
          createsRecipientAta = true;
          instructions.push(
            createAssociatedTokenAccountInstruction(
              payerPublicKey,
              recipientTokenAccount,
              toKey,
              mintAddress,
              TOKEN_PROGRAM_ID,
            ),
          );
        }

        instructions.push(
          createTransferCheckedInstruction(
            senderTokenAccount,
            mintAddress,
            recipientTokenAccount,
            fromKey,
            transferAmount,
            walletPaymentOption.required.token.decimals,
          ),
        );
      }

      // Add memo if provided
      if (rozoPayment.memo) {
        log("[PAY SOLANA] Adding memo instruction:", rozoPayment.memo);
        const memoInstruction = createMemoInstruction(rozoPayment.memo);
        instructions.push(memoInstruction);
      }

      // Create and partially sign transaction
      log("[PAY SOLANA] Building transaction...");
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      log("[PAY SOLANA] Got blockhash:", blockhash);

      // Priority fee: without it congested leaders can drop the tx and it
      // never lands (2026-10-20 incident). Placed first in the tx.
      const priorityFeeMicroLamports = await estimatePriorityFeeMicroLamports(
        connection,
        writableAccounts,
      );
      const computeUnitLimit = createsRecipientAta
        ? SOLANA_CU_LIMIT_WITH_ATA_CREATE
        : SOLANA_CU_LIMIT_DEFAULT;
      log("[PAY SOLANA] Priority fee", { priorityFeeMicroLamports, computeUnitLimit });

      const transaction = new Transaction();
      transaction.recentBlockhash = blockhash;
      transaction.lastValidBlockHeight = lastValidBlockHeight;
      transaction.feePayer = payerPublicKey;
      priorityFeeInstructions(computeUnitLimit, priorityFeeMicroLamports).forEach((ix) =>
        transaction.add(ix),
      );
      instructions.forEach((instruction) => transaction.add(instruction));

      if (isNativeToken(walletPaymentOption.required.token.token)) {
        const [balance, feeResponse] = await Promise.all([
          connection.getBalance(fromKey),
          connection.getFeeForMessage(transaction.compileMessage(), "confirmed"),
        ]);
        const fee = feeResponse.value;
        if (!Number.isSafeInteger(balance) || fee == null || !Number.isSafeInteger(fee)) {
          throw new Error("Could not determine spendable SOL balance or transaction fee");
        }
        assertNativeSpendable(BigInt(balance), transferAmount, BigInt(fee), "SOL");
      }

      // Serialize the transaction
      log("[PAY SOLANA] Serializing transaction...");
      const serializedTransaction = bs58.encode(
        transaction.serialize({
          requireAllSignatures: false,
          verifySignatures: false,
        }),
      );

      const tx = Transaction.from(bs58.decode(serializedTransaction));
      const solanaDispatchCtx: WalletDispatchContext = {
        paymentId: pay.order?.externalId ?? undefined,
        kind: "solana",
        chainId: walletPaymentOption.required.token.chainId,
        payerAddress: payerPublicKey.toBase58(),
        token: walletPaymentOption.required.token.token,
        recipient: rozoPayment.destAddress,
        amount: transferAmount.toString(),
      };

      // Preferred path: sign in the wallet, then broadcast ourselves and
      // rebroadcast until confirmed or the blockhash expires. A single
      // wallet-side broadcast can be silently dropped.
      if (solanaWallet.signTransaction) {
        log("[PAY SOLANA] Sending transaction to wallet for signing...");
        const signed = await dispatchToWallet(
          solanaDispatchCtx,
          () => solanaWallet.signTransaction!(tx),
          // Signed is not submitted: the broadcast below may never land. Report
          // `unknown` carrying the signature as the candidate hash.
          {
            hashOf: () => undefined,
            candidateHashOf: (s) => (s.signature ? bs58.encode(s.signature) : undefined),
          },
        );
        if (!signed.signature) {
          throw new Error("Wallet returned an unsigned Solana transaction");
        }
        const txHash = bs58.encode(signed.signature);
        // If the wallet swapped the blockhash we cannot prove when it expires,
        // so never report expiry (null): rebroadcast, then hand off to the
        // normal confirmation wait.
        const validUntil = signed.recentBlockhash === blockhash ? lastValidBlockHeight : null;
        log("[PAY SOLANA] Signed. Broadcasting:", txHash);
        options?.onSigned?.(txHash);
        const outcome = await rebroadcastUntilConfirmed({
          connection,
          rawTransaction: signed.serialize(),
          signature: txHash,
          lastValidBlockHeight: validUntil,
          log,
        });
        log("[PAY SOLANA] Broadcast outcome:", outcome.status, txHash);
        return { txHash, success: true };
      }

      // Fallback for wallets without signTransaction: wallet broadcasts once.
      log("[PAY SOLANA] Sending transaction to wallet (sign and send)...");
      const txHash = await dispatchToWallet(
        solanaDispatchCtx,
        () => solanaWallet.sendTransaction(tx, connection),
        { hashOf: (hash) => hash },
      );
      log("[PAY SOLANA] Transaction sent! Hash:", txHash);
      return { txHash: txHash, success: true };
    } catch (error) {
      console.error(`[PAY SOLANA] Error: ${error}`);
      throw error;
    }
  };

  // Stellar payment
  /**
   * Execute a payment using Stellar token
   * @param payToken - The token amount to pay
   * @returns Transaction hash and success status
   */
  const payWithStellarToken = async (
    walletPaymentOption: WalletPaymentOption,
    rozoPayment: {
      destAddress: string;
      amount: bigint;
      memo?: string;
    },
  ): Promise<{ signedTx: string; success: boolean }> => {
    try {
      if (!stellarServer || !stellarKit) {
        throw new Error("Stellar services not initialized");
      }

      if (!stellarPublicKey) {
        throw new Error("Stellar Public key is null");
      }

      // Set sender address for tracking
      setSenderAddress(stellarPublicKey);

      let account = stellarAccount;

      if (!account) {
        account = await refreshStellarAccount();
      }

      if (!account) {
        throw new Error("Stellar account is null");
      }

      const destinationAddress = rozoPayment.destAddress;

      // Ensure kit is on the correct wallet (idempotent — no second prompt if already connected).
      if (stellarConnector) {
        await setStellarWallet(stellarConnector);
      }
      const sourceAccount = await stellarServer.loadAccount(stellarPublicKey);

      // Pre-submit check: verify spendable XLM balance covers network fee.
      // Selling liabilities are locked in open offers and cannot pay transaction fees.
      const nativeBalance = sourceAccount.balances?.find(
        (balance) => balance.asset_type === "native",
      );

      if (!nativeBalance) {
        throw new Error("Could not determine XLM balance");
      }

      const spendableStroops = calculateStellarSpendableStroops({
        nativeBalance,
        subentryCount: sourceAccount.subentry_count ?? 0,
        numSponsored: sourceAccount.num_sponsored ?? 0,
        numSponsoring: sourceAccount.num_sponsoring ?? 0,
      });

      const baseFeeStroops = await stellarServer.fetchBaseFee();
      const baseFeeXlm = baseFeeStroops / 10_000_000; // stroops to XLM

      if (isNativeToken(walletPaymentOption.required.token.token)) {
        assertNativeSpendable(spendableStroops, rozoPayment.amount, BigInt(baseFeeStroops), "XLM");
      } else if (spendableStroops < BigInt(baseFeeStroops)) {
        const spendable = Number(spendableStroops) / 10_000_000;
        throw new Error(getStellarInsufficientXlmMessage(spendable, baseFeeXlm));
      }

      // @stellar/stellar-sdk is ~14M — load it only when actually building a
      // Stellar transaction, not on every SDK mount.
      const { Asset, Memo, Networks, Operation, TransactionBuilder } =
        await import("@stellar/stellar-sdk");

      let destAsset: InstanceType<typeof Asset>;
      if (isNativeToken(walletPaymentOption.required.token.token)) {
        destAsset = Asset.native();
      } else if (walletPaymentOption.required.token.token === rozoStellarUSDC.token) {
        destAsset = new Asset(
          walletPaymentOption.required.token.symbol,
          rozoStellarUSDC.token.split(":")[1],
        );
      } else if (walletPaymentOption.required.token.token === rozoStellarEURC.token) {
        destAsset = new Asset(
          walletPaymentOption.required.token.symbol,
          rozoStellarEURC.token.split(":")[1],
        );
      } else if (walletPaymentOption.required.token.token === rozoStellarUSDT0.token) {
        destAsset = new Asset(
          walletPaymentOption.required.token.symbol,
          rozoStellarUSDT0.token.split(":")[1],
        );
      } else {
        throw new Error("Unsupported token");
      }
      const fee = String(baseFeeStroops);

      // Build transaction
      const transaction = new TransactionBuilder(sourceAccount, {
        fee,
        networkPassphrase: Networks.PUBLIC,
      })
        .addOperation(
          Operation.payment({
            destination: destinationAddress,
            asset: destAsset,
            amount: formatUnits(rozoPayment.amount, walletPaymentOption.required.token.decimals),
          }),
        )
        .setTimeout(180);

      if (rozoPayment.memo) {
        transaction.addMemo(Memo.text(String(rozoPayment.memo)));
      }

      const transactionBuilder = transaction.build();

      log("[PAY STELLAR] Transaction built", transactionBuilder.toXDR());
      return { signedTx: transactionBuilder.toXDR(), success: true };
    } catch (error: any) {
      log("[PAY STELLAR] Error", error);
      throw new Error(error.message);
    }
  };

  const payWithExternal = async (option: ExternalPaymentOptions) => {
    assert(pay.order != null, "[PAY EXTERNAL] order cannot be null");
    assert(platform != null, "[PAY EXTERNAL] platform cannot be null");

    const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
    const { order } = await pay.hydrateOrder(undefined, undefined, {
      signal: request.signal,
    });
    const externalPaymentOptionData = await trpc.getExternalPaymentOptionData.query({
      id: order.id.toString(),
      externalPaymentOption: option,
      platform,
      redirectReturnUrl,
    });
    assert(externalPaymentOptionData != null, "[PAY EXTERNAL] missing externalPaymentOptionData");

    log(
      `[PAY EXTERNAL] hydrated order: ${debugJson(
        order,
      )}, checking out with external payment: ${option}`,
    );

    setPaymentWaitingMessage(externalPaymentOptionData.waitingMessage);

    return externalPaymentOptionData.url;
  };

  const payWithDepositAddress = async (
    option: DepositAddressPaymentOptionMetadata,
    store: Store<PaymentState, PaymentEvent>,
    fees: FeeResponseData | null,
    log?: (message: string) => void,
  ) => {
    // POS: native-source deposits are disabled until the deposit flow can
    // resolve a source-token quote. The deposit catalog exposes no native
    // amount/price, so any checkout/create here would send the USD charge as
    // native units (the 0.7-ETH-for-$0.70 bug). Fail closed with a clear note.
    if (isNativeToken(option.token.token)) {
      throw new Error(
        "[PAY DEPOSIT ADDRESS] native source deposits are not supported yet; choose a stablecoin.",
      );
    }

    // Prevent duplicate calls for the same option
    if (depositAddressCallRef.current.has(option.id)) {
      log?.(`[PAY DEPOSIT ADDRESS] Already processing ${option}, skipping duplicate call`);
      return null;
    }

    // Mark this option as being processed
    depositAddressCallRef.current.add(option.id);
    // Claim the generation synchronously (no await before this point) so an
    // overlapping call for a NEW option always supersedes this one.
    const myGen = depositRequestGenRef.current.next();
    const isCurrent = () => !depositRequestGenRef.current.isStale(myGen);
    setDepositAddressState("creating");
    log?.(`[PAY DEPOSIT ADDRESS] Starting processing for ${JSON.stringify(option)}`);

    let depositAddressCompleted = false;

    try {
      const payParams = currPayParamsRef.current;
      let order: RozoPayHydratedOrderWithOrg;
      // Raw pay-in quote (human-readable source-token units, fee-inclusive)
      // straight from the payment response — the only correct quantity for
      // the deposit QR and "Send Exactly".
      let quotedSourceAmount: string | null = null;

      if (!payParams) {
        // payId mode: fetch existing payment and checkout with the selected token
        const existingPayId = pay.order?.externalId ?? undefined;
        if (!existingPayId) {
          throw new Error("No pay params and no existing payment ID");
        }

        log?.(`[PAY DEPOSIT ADDRESS] payId mode — fetching payment ${existingPayId}`);

        const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
        const paymentRes = await getPayment(existingPayId, undefined, {
          signal: request.signal,
        });
        // Superseded while awaiting: never adopt this option's payment.
        if (!isCurrent()) return null;
        if (paymentRes.error) {
          throw paymentRes.error;
        }
        if (!paymentRes?.data) {
          throw new Error("Failed to fetch payment");
        }

        if (isSamePaymentSource(paymentRes.data, option.token)) {
          // Same-source deposit: reuse the fetched payment instead of a
          // checkout round-trip that only churns the deposit address.
          setRozoPaymentId(paymentRes.data.id);
          quotedSourceAmount = paymentRes.data.source?.amount ?? null;
          order = formatPaymentResponseToHydratedOrder(
            paymentRes.data,
          ) as RozoPayHydratedOrderWithOrg;
          log?.(
            `[PAY DEPOSIT ADDRESS] payId mode — reused order ${order.id} for ${order.usdValue} USD`,
          );
        } else {
          let sourceChainId = Number(option.token.chainId);

          if (sourceChainId === solana.chainId) {
            sourceChainId = rozoSolana.chainId;
          } else if (sourceChainId === stellar.chainId) {
            sourceChainId = rozoStellar.chainId;
          }

          const checkoutRes = await checkoutPayment(
            existingPayId,
            buildCheckoutPayload(paymentRes.data, {
              chainId: sourceChainId,
              tokenSymbol: option.token.symbol,
              tokenAddress: option.token.token,
              amount: String(paymentRes.data.destination?.amount ?? "0"),
            }),
            undefined,
            { signal: request.signal },
          );
          // Superseded while awaiting: never adopt this option's payment.
          if (!isCurrent()) return null;
          if (checkoutRes.error) {
            throw checkoutRes.error;
          }
          if (!checkoutRes?.data) {
            throw new Error("Failed to checkout payment");
          }

          setRozoPaymentId(checkoutRes.data.id);
          quotedSourceAmount = checkoutRes.data.source?.amount ?? null;
          order = formatPaymentResponseToHydratedOrder(
            checkoutRes.data,
          ) as RozoPayHydratedOrderWithOrg;

          log?.(
            `[PAY DEPOSIT ADDRESS] payId mode — checked out order ${order.id} for ${order.usdValue} USD`,
          );
        }
      } else {
        // Create a new payment — or checkout the existing one — bound to
        // the selected source chain/token. hydrateOrder alone never updates
        // preferredChainId/preferredTokenAddress, so switching options kept
        // showing the first option's deposit address.
        log?.("[PAY DEPOSIT ADDRESS] creating payment for selected source token");

        const res = await handleCreateRozoPayment(
          buildDepositWalletOption(
            option,
            fees,
            Number(pay.order?.destFinalCallTokenAmount?.usd ?? 0),
          ) as WalletPaymentOption,
          store,
          isCurrent,
        );
        // Superseded while awaiting: never adopt this option's payment.
        if (!isCurrent()) return null;
        if (!res) {
          throw createPaymentFailureError(store);
        }

        setRozoPaymentId(res.id);
        quotedSourceAmount = res.source?.amount ?? null;
        order = formatPaymentResponseToHydratedOrder(res) as RozoPayHydratedOrderWithOrg;
      }

      log?.(
        `[PAY DEPOSIT ADDRESS] hydrated order ${order.id} for ${order.usdValue} USD, checking out with deposit address: ${option}`,
      );

      // const result = await trpc.getDepositAddressForOrder.query({
      //   orderId: order.id.toString(),
      //   option,
      // });

      // Authoritative pay-in quantity (human-readable source-token units,
      // fee-inclusive) for the deposit QR and "Send Exactly". Never the
      // destination USD value: that underpays when fees are nonzero or the
      // source asset isn't $1-pegged.
      const sourceAmount = resolveDepositSourceAmount(quotedSourceAmount, fees, order.usdValue);

      const chain = getChainById(option.token.chainId);

      log?.(`[PAY DEPOSIT ADDRESS] order: ${debugJson(order)}`);

      if (!order.preferredChainId || !order.preferredTokenAddress) {
        throw new Error("Preferred chain or token address not found");
      }

      const preferredToken = getSourcePaymentToken(
        Number(order.preferredChainId),
        order.preferredTokenAddress,
      );

      if (!preferredToken) {
        throw new Error("Preferred token not found");
      }

      let uriDeeplink: string | null = null;

      // Use Solana deep link if it's a Solana chain.
      // Solana pay-in no longer requires a memo.
      if ([solana.chainId, rozoSolana.chainId].includes(preferredToken.chainId)) {
        uriDeeplink = generateSolanaDeepLink({
          amountUnits: sourceAmount,
          recipientAddress: order.intentAddr,
          tokenAddress: preferredToken.token,
          memo: order.memo || undefined,
        });
      }
      // Stellar Classic (G-address + memo): SEP-0007 pay URI so wallets
      // prefill destination, amount, asset and memo from the QR.
      else if ([stellar.chainId, rozoStellar.chainId].includes(preferredToken.chainId)) {
        uriDeeplink = generateStellarDeepLink({
          destination: order.intentAddr,
          amount: sourceAmount,
          tokenAddress: preferredToken.token,
          tokenSymbol: preferredToken.symbol,
          memo: order.memo || undefined,
        });
      }
      // Otherwise use EVM deep link
      else {
        uriDeeplink = generateEVMDeepLink({
          amountUnits: parseUnits(sourceAmount, preferredToken.decimals).toString(),
          chainId: preferredToken.chainId,
          recipientAddress: order.intentAddr,
          tokenAddress: preferredToken.token,
        });
      }

      depositAddressCompleted = true;
      setDepositAddressState("ready");
      return {
        address: order.intentAddr,
        amount: sourceAmount,
        suffix: `${option.token.symbol} ${chain.name}`,
        uri: uriDeeplink ?? "",
        expirationS:
          order.expirationTs != null
            ? Number(order.expirationTs)
            : Math.floor(Date.now() / 1000) + 300,
        externalId: order.externalId ?? "",
        memo: order.memo || "",
      };
    } catch (error) {
      // Aborted or superseded: stay quiet so a stale option never errors
      // the active flow.
      if (isAbortError(error) || !isCurrent()) {
        setDepositAddressState("idle");
        return null;
      }
      const message = parseErrorMessage(error);
      store.dispatch({
        type: "error",
        order: pay.order as RozoPayOrder,
        message,
      });
      return null;
    } finally {
      if (!depositAddressCompleted) {
        setDepositAddressState("idle");
      }
      // Remove from processing set when done (allow retries after completion/failure)
      depositAddressCallRef.current.delete(option.id);
      log?.(`[PAY DEPOSIT ADDRESS] Finished processing for ${option}`);
    }
  };

  const tryClaimPaymentAttempt = useCallback((orderId: string) => {
    const claimed = paymentAttemptLockRef.current.tryClaim(orderId);
    if (claimed) setPendingPaymentAttemptId(orderId);
    return claimed;
  }, []);
  const replacePaymentAttempt = useCallback((orderId: string, nextOrderId: string) => {
    const replaced = paymentAttemptLockRef.current.replace(orderId, nextOrderId);
    if (replaced) setPendingPaymentAttemptId(nextOrderId);
    return replaced;
  }, []);
  const releasePaymentAttempt = useCallback((orderId: string) => {
    paymentAttemptLockRef.current.release(orderId);
    if (paymentAttemptLockRef.current.activeId() == null) {
      setPendingPaymentAttemptId(undefined);
    }
  }, []);
  const clearPaymentAttempt = useCallback(() => {
    paymentAttemptLockRef.current.clear();
    setPendingPaymentAttemptId(undefined);
  }, []);

  const { isIOS } = useIsMobile();

  // Open the wallet's in-app browser on the chain family the order is already
  // pinned to (e.g. Trust on Solana for a Solana-only invoice).
  const walletDeeplinkChainFamily = useMemo(
    () =>
      resolveDeeplinkChainFamily({
        preferredChains: stablePayParams?.preferredChains,
        paymentOptions: effectivePaymentOptions,
        orderPreferredChainId:
          pay.order?.preferredChainId != null ? Number(pay.order.preferredChainId) : null,
      }),
    [stablePayParams?.preferredChains, effectivePaymentOptions, pay.order?.preferredChainId],
  );

  const openInWalletBrowser = ({
    wallet,
    amountUsd,
    customDeeplink,
  }: {
    wallet: WalletConfigProps;
    amountUsd?: number;
    customDeeplink?: string;
  }) => {
    // A merchant deeplink may send without the checkout page; a payment with
    // dispatch hooks only ever opens the checkout page, which runs the lock.
    if (paymentHasWalletDispatchHooks()) customDeeplink = undefined;
    const paymentState = pay.paymentState;
    let payId = "";

    if (!customDeeplink) {
      assert(
        paymentState === "payment_unpaid",
        `[OPEN IN WALLET BROWSER] paymentState is ${paymentState}, must be payment_unpaid`,
      );

      payId = writeRozoPayOrderID(pay.order.id);
    }

    assert(
      wallet.getRozoPayDeeplink != null,
      `openInWalletBrowser: missing deeplink for ${wallet.name}`,
    );

    let ref: string | undefined = undefined;

    // Refer to: https://stackoverflow.com/a/78637988/13172178
    if (wallet.name === "Phantom") {
      ref = isIOS ? "1598432977" : "app.phantom";
    }

    const deeplink = wallet.getRozoPayDeeplink({
      payId: pay.order?.externalId ?? pay.rozoPaymentId ?? payId,
      ref,
      // Use stableAppId (payParams.appId ?? order.metadata.appId ?? default)
      // so payId mode — where currPayParams is null — still forwards an appId
      // in the invoice deeplink instead of dropping it (missingAppId on invoice).
      appId: stableAppId,
      customDeeplink,
      chainFamily: walletDeeplinkChainFamily,
    });

    // If we are in IOS, we don't open the deeplink in a new window, because it
    // will not work, the link will be opened in the page WAITING_WALLET
    if (!isIOS) {
      window.open(deeplink, "_blank");
    }
    setSelectedWallet(wallet);
    setSelectedWalletDeepLink(deeplink);
    setRoute(ROUTES.WAITING_WALLET, {
      amountUsd,
      payId,
      wallet_name: wallet.name,
    });
  };

  /** User picked a different deposit amount. */
  const setChosenUsd = (usd: number) => {
    assert(pay.paymentState === "preview", "[SET CHOSEN USD] paymentState is not preview");

    // Too expensive to make an API call to regenerate preview order each time
    // the user changes the amount. Instead, we modify the order in memory.
    pay.setChosenUsd(usd);
  };

  const setPayId = useCallback(
    async (payId: string | undefined) => {
      if (lockPayParams || payId == null) return;

      // Reset FSM and all UI selection state before loading the new payId.
      // The caller (RozoPayButton) already deduplicates via prevPayIdRef so
      // this only fires on actual changes.
      cancelRequestScope(PAYMENT_REQUEST_SCOPE);
      const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
      setDepositAddressState("idle");
      pay.reset();
      setRozoPaymentId(undefined);
      setSelectedExternalOption(undefined);
      setSelectedTokenOption(undefined);
      setSelectedSolanaTokenOption(undefined);
      setSelectedStellarTokenOption(undefined);
      setSelectedDepositAddressOption(undefined);
      setSelectedWallet(undefined);
      setSelectedWalletDeepLink(undefined);
      setPaymentWaitingMessage(undefined);
      setSenderAddress(undefined);
      setRoute(ROUTES.SELECT_METHOD);

      currentPayIdRef.current = payId;
      setCurrentPayId(payId);
      try {
        await pay.setPayId(payId, { signal: request.signal });
      } catch (error) {
        if (!isAbortError(error)) throw error;
      }
    },
    [lockPayParams, pay],
  );

  /** Called whenever params change. */
  const setPayParams = useCallback(
    async (payParams: PayParams | undefined) => {
      if (!payParams || lockPayParams) return;
      assert(payParams != null, "[SET PAY PARAMS] payParams cannot be null");
      currentPayIdRef.current = undefined;

      // Convert preferredSymbol to preferredTokens if needed
      const finalPreferredTokens = convertPreferredSymbolsToTokens(
        payParams.preferredSymbol,
        payParams.preferredTokens,
      );
      const updatedPayParams = {
        ...payParams,
        preferredTokens: finalPreferredTokens,
      };

      // Update ref synchronously BEFORE async operations to prevent stale closures
      currPayParamsRef.current = updatedPayParams;

      const myId = ++previewRequestIdRef.current;
      log?.("[SET PAY PARAMS] setting payParams", updatedPayParams);
      cancelRequestScope(PAYMENT_REQUEST_SCOPE);
      const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
      pay.reset();
      setRozoPaymentId(undefined);
      try {
        await pay.createPreviewOrder(updatedPayParams, { signal: request.signal });
      } catch (error) {
        if (!isAbortError(error)) throw error;
        return;
      }
      if (myId === previewRequestIdRef.current) {
        setCurrPayParams(updatedPayParams);
        setIsDepositFlow(updatedPayParams.toUnits == null);
      } else {
        log?.(
          `[SET PAY PARAMS] skipped setCurrPayParams (stale request myId=${myId}, current=${previewRequestIdRef.current})`,
        );
      }
    },
    [lockPayParams, pay, currPayParamsRef],
  );

  const generatePreviewOrder = useCallback(async () => {
    cancelRequestScope(PAYMENT_REQUEST_SCOPE);
    const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
    pay.reset();
    if (currPayParams == null) return;
    try {
      await pay.createPreviewOrder(currPayParams, { signal: request.signal });
    } catch (error) {
      if (!isAbortError(error)) throw error;
    }
  }, [pay, currPayParams]);

  const resetOrder = useCallback(
    async (payParams?: Partial<PayParams> | null) => {
      log?.("[resetOrder] Called with params:", {
        currentParams: currPayParams,
        newParams: payParams,
      });

      // null = explicit clear: wipe currPayParams entirely (no preview re-created)
      if (payParams === null) {
        cancelRequestScope(PAYMENT_REQUEST_SCOPE);
        setDepositAddressState("idle");
        pay.reset();
        setRozoPaymentId(undefined);
        setSelectedExternalOption(undefined);
        setSelectedTokenOption(undefined);
        setSelectedSolanaTokenOption(undefined);
        setSelectedStellarTokenOption(undefined);
        setSelectedDepositAddressOption(undefined);
        setSelectedWallet(undefined);
        setSelectedWalletDeepLink(undefined);
        setPaymentWaitingMessage(undefined);
        setSenderAddress(undefined);
        setCurrPayParams(undefined);
        currPayParamsRef.current = undefined;
        tokenModeExplicitRef.current = false;
        setRoute(ROUTES.SELECT_METHOD);
        return;
      }

      const mergedPayParams: PayParams | undefined =
        payParams != null && currPayParams != null
          ? {
              ...currPayParams,
              // If we are providing new preferredSymbols but NOT providing new preferredTokens,
              // we must clear the inherited preferredTokens so they can be recalculated from the symbols.
              ...(payParams.preferredSymbol !== undefined && payParams.preferredTokens === undefined
                ? { preferredTokens: undefined }
                : {}),
              ...payParams,
            }
          : currPayParams;

      // Clear the old order & state
      cancelRequestScope(PAYMENT_REQUEST_SCOPE);
      const request = beginRequestScope(PAYMENT_REQUEST_SCOPE);
      setDepositAddressState("idle");
      pay.reset();
      setRozoPaymentId(undefined);
      setSelectedExternalOption(undefined);
      setSelectedTokenOption(undefined);
      setSelectedSolanaTokenOption(undefined);
      setSelectedStellarTokenOption(undefined);
      setSelectedDepositAddressOption(undefined);
      setSelectedWallet(undefined);
      setSelectedWalletDeepLink(undefined);
      setPaymentWaitingMessage(undefined);
      setSenderAddress(undefined);
      tokenModeExplicitRef.current = false;

      // Set the new payParams
      if (mergedPayParams) {
        // Convert preferredSymbol to preferredTokens if needed
        const finalPreferredTokens = convertPreferredSymbolsToTokens(
          mergedPayParams.preferredSymbol,
          mergedPayParams.preferredTokens,
        );
        const updatedPayParams = {
          ...mergedPayParams,
          preferredTokens: finalPreferredTokens,
        };

        // Update ref synchronously BEFORE async operations to prevent stale closures
        currPayParamsRef.current = updatedPayParams;

        const myId = ++previewRequestIdRef.current;
        try {
          await pay.createPreviewOrder(updatedPayParams, { signal: request.signal });
          if (myId === previewRequestIdRef.current) {
            setCurrPayParams(updatedPayParams);
            setIsDepositFlow(updatedPayParams.toUnits == null);
          } else {
            log?.(
              `[resetOrder] skipped setCurrPayParams (stale request myId=${myId}, current=${previewRequestIdRef.current})`,
            );
          }
        } catch (error) {
          if (isAbortError(error)) return;
          if (myId === previewRequestIdRef.current) {
            console.error("[resetOrder] Failed to create preview order:", error);
          }
          throw error;
        }
      }

      setRoute(ROUTES.SELECT_METHOD);
    },
    [pay, JSON.stringify(currPayParams)],
  );

  const orderUsdAmount = useMemo(() => {
    return !isDepositFlow ? Number(currPayParams?.toUnits) : undefined;
  }, [isDepositFlow, currPayParams]);

  return {
    buttonProps,
    buttonPropsMap,
    setButtonProps,
    removeButtonProps,
    currentPayId,
    connectedWalletOnly,
    setConnectedWalletOnly,
    setPayId,
    setPayParams,
    payParams: currPayParams,
    sourcePreference: {
      preferredTokens: stablePayParams?.preferredTokens,
      preferredChains: stablePayParams?.preferredChains,
      relaxed: sourcePreferenceRelaxed,
      canRelax: canRelaxSourcePreference,
      relax: relaxSourcePreference,
    },
    suggestedSource: stablePayParams?.suggestedSource,
    tokenMode,
    tokenModeExplicit,
    setTokenMode,
    generatePreviewOrder,
    isDepositFlow,
    paymentWaitingMessage,
    depositAddressState,
    setDepositAddressState,
    walletPaymentState,
    setWalletPaymentState,
    selectedExternalOption,
    selectedTokenOption,
    selectedSolanaTokenOption,
    selectedStellarTokenOption,
    showSolanaPaymentMethod,
    showStellarPaymentMethod,
    solanaPaymentEligible,
    stellarPaymentEligible,
    selectedWallet,
    paymentOptions,
    effectivePaymentOptions:
      effectivePaymentOptions ??
      (pay.order?.metadata.payer?.paymentOptions as ExternalPaymentOptionsString[] | undefined),
    externalPaymentOptions,
    selectedWalletDeepLink,
    walletPaymentOptions,
    solanaPaymentOptions,
    stellarPaymentOptions,
    depositAddressOptions,
    selectedDepositAddressOption,
    createPayment: handleCreateRozoPayment,
    getOrderUsdLimit,
    resetOrder,
    setSelectedWallet,
    setSelectedWalletDeepLink,
    setPaymentWaitingMessage,
    setSelectedExternalOption,
    setSelectedTokenOption,
    setSelectedSolanaTokenOption,
    setSelectedStellarTokenOption,
    setSelectedDepositAddressOption,
    setChosenUsd,
    payWithToken,
    precheckErc20WalletGas,
    payWithExternal,
    payWithDepositAddress,
    payWithSolanaToken,
    payWithSolanaTokenRozo,
    payWithStellarToken,
    openInWalletBrowser,
    walletDeeplinkChainFamily,
    senderEnsName: senderEnsName ?? undefined,
    txHash,
    setTxHash,
    setRozoPaymentId,
    rozoPaymentId,
    setSenderAddress,
    senderAddress,
    pendingPaymentAttemptId,
    tryClaimPaymentAttempt,
    replacePaymentAttempt,
    releasePaymentAttempt,
    clearPaymentAttempt,
    registerWalletDispatchHooks,
    paymentHasWalletDispatchHooks,
    dispatchToWallet,
    ethWalletAddress,
    solanaPubKey,
    stellarPubKey,
    orderUsdAmount,
  };
}
