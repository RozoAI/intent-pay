# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.1.69] - 2026-12-10

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**:
  - Optional wallet dispatch hooks on `RozoPayButton` (payId mode): `beforeWalletDispatch(ctx)` is awaited immediately before every wallet send request (EVM transfer, EIP-5792 batch, native send, Solana, Stellar) and can stop it by throwing; `onWalletDispatchResult(ctx, result)` reports each request that reached the wallet once, as `rejected`, `submitted` with the tx hash, or `unknown`. While a hooked request is open a second one is refused with the newly exported `WalletDispatchBusyError`. Several buttons may share one payId; a dispatch uses the most recent mounted button's hooks. (#123)
  - `hideManualTransferOptions` (payId mode) offers only connected-wallet payment and hides deposit address and exchange or payment-app options. (#123)
  - Without these props behaviour is unchanged. (#123)

## [0.1.68] - 2026-11-13

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**:
  - Wallet deeplinks open on the order's chain when it is known: Trust Wallet uses `coin_id=501` for Solana orders instead of always `60` (Ethereum). (#120)
  - The empty token list now explains the other connected wallet's balance (e.g. "Your Solana wallet has 10.27 USDC; this payment needs 10.61 USDC") and offers to pay from it; "Refresh balance" also refreshes that wallet. (#120)

## [0.1.67] - 2026-11-13

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**:
  - Stellar WalletConnect sign-and-submit: a wallet response with a missing or unrecognised status (or a non-rejection error after the request was sent) is no longer reported as a failed payment with a retry. The transaction hash is derived from the XDR that was sent and checked on Horizon: found and successful continues as paid, found and failed is a real failure, and not found only becomes retryable after a Horizon ledger closes later than the transaction's max time. When the outcome stays unknown the modal shows "Payment Status Unknown" with a support button and no retry. Before signing a new transaction the payer account's earlier unresolved submissions are re-checked on chain, and a later confirmed one requires an explicit "Pay Again Anyway". `payment_submitted` and `payment_failed` carry `submission_outcome` and `wallet_status`. Fixes a double payment where the wallet had already broadcast the first transaction &nbsp;-&nbsp; by @shawnmuggle and **Claude** in https://github.com/RozoAI/intent-pay/pull/118 [<samp>(51bf1)</samp>](https://github.com/RozoAI/intent-pay/commit/51bf1034)

---

## [0.1.66] - 2026-11-10

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**:
  - Pay-with-token failed state: a wallet whose own RPC node is unreachable ("RPC endpoint not found or unavailable", -32603) now gets the title "Wallet Network Unavailable" and copy that points to another wallet, an exchange or another network; `classifyWalletFailure` returns `rpcUnavailable`, and `payment_failed` plus the fallback `payment_method_selected` event carry `rpc_unavailable`. The fallback button reads "Pay from another wallet or exchange" for every failure kind. The failed-state title, body and both buttons follow the payer's language (host's explicit `options.language`, else browser languages, else English) in en, ru, zh, zh-TW, es, ja, ko, id, pt-BR, vi and ms; the rest of the modal is unchanged &nbsp;-&nbsp; by @shawnmuggle and **Claude** in https://github.com/RozoAI/intent-pay/pull/116 [<samp>(0379b)</samp>](https://github.com/RozoAI/intent-pay/commit/0379b5ee)

---

## [0.1.65] - 2026-10-31

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**:
  - Deposit QR encodes the bare address by default, so exchange withdraw screens can scan it; an "Advanced QR" checkbox switches to the full payment URI (network, token, amount) for self-custody wallets. Orders with a memo keep the full URI and get no toggle &nbsp;-&nbsp; by @shawnmuggle and **Claude** in https://github.com/RozoAI/intent-pay/pull/114 [<samp>(ff273)</samp>](https://github.com/RozoAI/intent-pay/commit/ff2739bf)

---

## [0.1.64] - 2026-10-27

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**:
  - Pay-with-token failure state: a wallet-side JSON-RPC internal error (-32603) is now titled "Wallet Could Not Send" with plain copy instead of "Payment Cancelled" plus raw viem text; a "Pay another way" button routes to the deposit-address flow (primary on wallet-internal errors or after 2 consecutive failures, otherwise tertiary); `payment_failed` gains `failure_kind`, `rpc_error_code`, `consecutive_failures`, `sender_account_type` (eoa / eip7702 / contract / unknown), `wallet_id`, `wallet_name` &nbsp;-&nbsp; by @shawnmuggle and **Claude** in https://github.com/RozoAI/intent-pay/pull/112 [<samp>(07c5b)</samp>](https://github.com/RozoAI/intent-pay/commit/07c5b5e1)

---

## [0.1.63] - 2026-10-26

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**:
  - Empty wallet state now offers "Show all coins in this wallet" (relaxes button-level chain / symbol preference, keeps merchant limits) and "Send from an exchange or another wallet" (deposit-address flow) exits; refresh becomes a secondary link; new `no_tokens_exit_clicked` analytics event &nbsp;-&nbsp; by @shawnmuggle and **Claude** in https://github.com/RozoAI/intent-pay/pull/110 [<samp>(cf6d1)</samp>](https://github.com/RozoAI/intent-pay/commit/cf6d1499)

---

## [0.1.62] - 2026-10-22

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**:
  - Make PayWithToken auto-transfer StrictMode-safe &nbsp;-&nbsp; by @akbarsaputrait [<samp>(bd6c7)</samp>](https://github.com/RozoAI/intent-pay/commit/bd6c7c23)
- **examples**:
  - Disable React StrictMode so the SDK auto-transfer fires in dev/E2E &nbsp;-&nbsp; by @akbarsaputrait [<samp>(f95e2)</samp>](https://github.com/RozoAI/intent-pay/commit/f95e2341)
- **release**:
  - Publish after git push &nbsp;-&nbsp; by @akbarsaputrait [<samp>(1fde2)</samp>](https://github.com/RozoAI/intent-pay/commit/1fde24c0)
  - Handle missing npm versions &nbsp;-&nbsp; by @akbarsaputrait [<samp>(0af9d)</samp>](https://github.com/RozoAI/intent-pay/commit/0af9db7d)
  - Publish from CI &nbsp;-&nbsp; by @akbarsaputrait [<samp>(ca5dc)</samp>](https://github.com/RozoAI/intent-pay/commit/ca5dce3f)
- **solana**:
  - Priority fee + rebroadcast until confirmed, explicit retry on expiry &nbsp;-&nbsp; by @shawnmuggle and **Claude Opus 5.5** in https://github.com/RozoAI/intent-pay/issues/108 [<samp>(718b3)</samp>](https://github.com/RozoAI/intent-pay/commit/718b3675)

---


## [0.1.60] - 2026-10-08

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Precheck native gas before ERC20 wallet payments &nbsp;-&nbsp; by @shawnmuggle [<samp>(b7b93d9d)</samp>](https://github.com/RozoAI/intent-pay/commit/b7b93d9d)
- **e2e**: Repair the /bridge page gate broken by the Playwright pin &nbsp;-&nbsp; by @akbarsaputrait [<samp>(c7587bb3)</samp>](https://github.com/RozoAI/intent-pay/commit/c7587bb3)

---

## [0.1.59] - 2026-10-07

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**: Correct native-token (SOL/ETH/XLM) payment amounts end-to-end &nbsp;-&nbsp; by @akbarsaputrait [<samp>(fc97bc82)</samp>](https://github.com/RozoAI/intent-pay/commit/fc97bc82)
- Normalize EVM address and fix deposit options native token &nbsp;-&nbsp; by @akbarsaputrait [<samp>(82089ec8)</samp>](https://github.com/RozoAI/intent-pay/commit/82089ec8)
- **connectkit**: Dual-chain connect, query migration, Stellar deeplink &nbsp;-&nbsp; by @akbarsaputrait [<samp>(f8cdd3a5)</samp>](https://github.com/RozoAI/intent-pay/commit/f8cdd3a5)
- **native-payments**: Enable native sources and canonical API payloads &nbsp;-&nbsp; by @akbarsaputrait [<samp>(f86d5591)</samp>](https://github.com/RozoAI/intent-pay/commit/f86d5591)
- Support Stellar USDT0 pay-in, payout, and direct settlement &nbsp;-&nbsp; by @akbarsaputrait [<samp>(7699a742)</samp>](https://github.com/RozoAI/intent-pay/commit/7699a742)
- **sdk**: Improve waiting deposit address information &nbsp;-&nbsp; by @akbarsaputrait [<samp>(bdf76ae9)</samp>](https://github.com/RozoAI/intent-pay/commit/bdf76ae9)
- **deposit**: Wrong-chain guard copy on the deposit address page &nbsp;-&nbsp; by @shawnmuggle [<samp>(8b26a6e9)</samp>](https://github.com/RozoAI/intent-pay/commit/8b26a6e9)
- **deposit**: Narrow the wrong-chain line and add a support fallback &nbsp;-&nbsp; by @shawnmuggle [<samp>(6613ff83)</samp>](https://github.com/RozoAI/intent-pay/commit/6613ff83)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Deposit address and exactly amount &nbsp;-&nbsp; by @akbarsaputrait [<samp>(f8cc0501)</samp>](https://github.com/RozoAI/intent-pay/commit/f8cc0501)
- **connectkit**: Native source deposit + structured errors &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e8b7b234)</samp>](https://github.com/RozoAI/intent-pay/commit/e8b7b234)
- **payment**: Correct fee quote, Stellar deep links, and token normalization for multi-chain payments &nbsp;-&nbsp; by @akbarsaputrait [<samp>(9f8b87d5)</samp>](https://github.com/RozoAI/intent-pay/commit/9f8b87d5)
- **sdk**: Code review P0/P1 fixes, mobile flow, UX improvements &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b88614a9)</samp>](https://github.com/RozoAI/intent-pay/commit/b88614a9)
- Force EVM connect on Phantom deeplink, safe disconnectAll &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e742e50f)</samp>](https://github.com/RozoAI/intent-pay/commit/e742e50f)
- **connectkit**: Re-enable switch native token for merchant payment &nbsp;-&nbsp; by @akbarsaputrait [<samp>(6e11a53f)</samp>](https://github.com/RozoAI/intent-pay/commit/6e11a53f)
- **solana**: Use payment.source.amount instead from walletOptions &nbsp;-&nbsp; by @akbarsaputrait [<samp>(2850c4f3)</samp>](https://github.com/RozoAI/intent-pay/commit/2850c4f3)
- **example**: Stub `@x402/*` missing transitive deps from `@coinbase/cdp-sdk` &nbsp;-&nbsp; by @akbarsaputrait [<samp>(960cab9d)</samp>](https://github.com/RozoAI/intent-pay/commit/960cab9d)
- **pay-common**: Preserve Stellar USDT0 payout token &nbsp;-&nbsp; by @akbarsaputrait [<samp>(0038a483)</samp>](https://github.com/RozoAI/intent-pay/commit/0038a483)
- **common**: Normalize comparision address &nbsp;-&nbsp; by @akbarsaputrait [<samp>(317d3608)</samp>](https://github.com/RozoAI/intent-pay/commit/317d3608)
- **connectkit**: Honor preferredSymbol in payId mode &nbsp;-&nbsp; by @akbarsaputrait [<samp>(ab502395)</samp>](https://github.com/RozoAI/intent-pay/commit/ab502395)
- Address native-token review findings (P0/P1/P2) &nbsp;-&nbsp; by @akbarsaputrait [<samp>(267cd322)</samp>](https://github.com/RozoAI/intent-pay/commit/267cd322)
- **connectkit**: Keep native sources in payId preferredTokens &nbsp;-&nbsp; by @akbarsaputrait [<samp>(4e7d7f8b)</samp>](https://github.com/RozoAI/intent-pay/commit/4e7d7f8b)
- **native**: Send source-token amounts and reuse stored payment quotes &nbsp;-&nbsp; by @akbarsaputrait [<samp>(6a289645)</samp>](https://github.com/RozoAI/intent-pay/commit/6a289645)

---

## [0.1.54] - 2026-09-30

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**: Rank native suggested sources and mark the last-used payment option &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b2e7d859)</samp>](https://github.com/RozoAI/intent-pay/commit/b2e7d859)

---

## [0.1.53] - 2026-09-29

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Expose the suggested source when listing payId payment tokens &nbsp;-&nbsp; by @akbarsaputrait [<samp>(d3d3f477)</samp>](https://github.com/RozoAI/intent-pay/commit/d3d3f477)

---

## [0.1.52] - 2026-09-29

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**: Add a `suggestedSource` ordering hint for payId payment flows &nbsp;-&nbsp; by @shawnmuggle [<samp>(5a6a91ac)</samp>](https://github.com/RozoAI/intent-pay/commit/5a6a91ac)

---

## [0.1.51] - 2026-09-23

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Preserve wallet rejection object messages instead of displaying or reporting `[object Object]` &nbsp;-&nbsp; by @shawnmuggle [<samp>(3613e87f)</samp>](https://github.com/RozoAI/intent-pay/commit/3613e87f)

---

## [0.1.49] - 2026-09-17

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Prevent stale and duplicate wallet payment requests &nbsp;-&nbsp; by @akbarsaputrait [<samp>(fbc65ffe)</samp>](https://github.com/RozoAI/intent-pay/commit/fbc65ffe)
- **connectkit**: Harden wallet-confirmation modal guards &nbsp;-&nbsp; by @akbarsaputrait [<samp>(2990541b)</samp>](https://github.com/RozoAI/intent-pay/commit/2990541b)

---

## [0.1.48] - 2026-09-16

### ⚠ BREAKING CHANGES

- **connectkit**: Remove SDK-provided EVM WalletConnect. Consumers that need EVM WalletConnect must provide their own wagmi connector via `connectors`; Stellar WalletConnect remains supported. &nbsp;-&nbsp; by @akbarsaputrait [<samp>(42bf9d81)</samp>](https://github.com/RozoAI/intent-pay/commit/42bf9d81)

### &nbsp;&nbsp;&nbsp;🚀 Features

- Add Stellar WalletConnect source tx-hash fallback while waiting for payment confirmation &nbsp;-&nbsp; by @akbarsaputrait [<samp>(cb0a7aa2)</samp>](https://github.com/RozoAI/intent-pay/commit/cb0a7aa2)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **stellar**: Pre-check XLM spendable balance and surface Horizon `result_codes` &nbsp;-&nbsp; by @akbarsaputrait [<samp>(8b66df91)</samp>](https://github.com/RozoAI/intent-pay/commit/8b66df91)
- **stellar**: Harden XLM fee guard &nbsp;-&nbsp; by @akbarsaputrait [<samp>(8b853bbf)</samp>](https://github.com/RozoAI/intent-pay/commit/8b853bbf)
- **payment**: Derive wallet payment amount from backend source quote &nbsp;-&nbsp; by @akbarsaputrait [<samp>(be08d397)</samp>](https://github.com/RozoAI/intent-pay/commit/be08d397)
- Revert appId change &nbsp;-&nbsp; by @akbarsaputrait [<samp>(a1d9c4e0)</samp>](https://github.com/RozoAI/intent-pay/commit/a1d9c4e0)
- Don't treat WalletConnect pending status as confirmed submission &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e44d9a99)</samp>](https://github.com/RozoAI/intent-pay/commit/e44d9a99)
- **connectkit**: Preserve external EVM WalletConnect tx-hash recovery &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b7abf4ca)</samp>](https://github.com/RozoAI/intent-pay/commit/b7abf4ca)

---

## [0.1.46] - 2026-09-12

### &nbsp;&nbsp;&nbsp;🚀 Features

- Add WalletConnect wallet option (desktop QR + copy page) &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b53ee195)</samp>](https://github.com/RozoAI/intent-pay/commit/b53ee195e7d976e41ea0b4c84e9bb8baae120370)
- **connectkit**: WalletConnect QR + desktop no-extension fallback &nbsp;-&nbsp; by @akbarsaputrait [<samp>(2d1bf75b)</samp>](https://github.com/RozoAI/intent-pay/commit/2d1bf75bbcb403a03df9561f3531bdc74b85b2d0)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Enable MetaMask WalletConnect fallback for no-extension &nbsp;-&nbsp; by @akbarsaputrait [<samp>(3b70bae0)</samp>](https://github.com/RozoAI/intent-pay/commit/3b70bae0d348d15bb7e84410206e7a79f04a06d3)
- **connectkit**: Route injected wallets directly, only WC stubs to QR &nbsp;-&nbsp; by @akbarsaputrait [<samp>(29f50c06)</samp>](https://github.com/RozoAI/intent-pay/commit/29f50c0649f346fd6089698c3902792261b72c77)
- **connectkit**: Add OKX name + keep walletConnectFallback for no-extension stub &nbsp;-&nbsp; by @akbarsaputrait [<samp>(5dfcbe7a)</samp>](https://github.com/RozoAI/intent-pay/commit/5dfcbe7acb570753675cb3d2c7b2536faf6bfd19)
- **connectkit**: Keep WalletConnect desktop-only &nbsp;-&nbsp; by @akbarsaputrait [<samp>(26723fb4)</samp>](https://github.com/RozoAI/intent-pay/commit/26723fb40b2210b1cff958513363a4c9835fbc77)
- Fix payment state walletconnect confirmed tx &nbsp;-&nbsp; by @akbarsaputrait [<samp>(12a6d7bb)</samp>](https://github.com/RozoAI/intent-pay/commit/12a6d7bbe23d10915401a89c253d7d42a8ebce1c)
- Fix walletconnect confirmation payout hash &nbsp;-&nbsp; by @akbarsaputrait [<samp>(adfaec89)</samp>](https://github.com/RozoAI/intent-pay/commit/adfaec8922601c92aa90826bebb2e0fda8171391)
- Stop discarding the real create-payment error &nbsp;-&nbsp; by @shawnmuggle [<samp>(4c1340b8)</samp>](https://github.com/RozoAI/intent-pay/commit/4c1340b8d92b0a778e979a980366c33097521811)

  The four `createPayment` call sites replaced the API's parsed failure with a
  bare `Failed to create Rozo payment`, and `parseErrorMessage` could return a
  non-string that callers stringified to `[object Object]`. Between them they
  accounted for 19 of the 27 our-side payment failures observed in the
  2026-09-03..09 checkout window — all on Stellar (chain 1500) — with no
  recorded cause. Errors now carry the API's own message.

---

## [0.1.45] - 2026-09-06

### &nbsp;&nbsp;&nbsp;🚀 Features

- Expose Stellar deeplink generation in pay-common &nbsp;-&nbsp; by @akbarsaputrait [<samp>(90623fe2)</samp>](https://github.com/RozoAI/intent-pay/commit/90623fe28a43c895e4e5c9f149e3453fb7e1682a)
- Adjust fee info and memo guard in connectkit &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e976f5a5)</samp>](https://github.com/RozoAI/intent-pay/commit/e976f5a505fa2fcc53765970030b7432cf555f7f)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Prevent nullable memo and tighten warning text &nbsp;-&nbsp; by @akbarsaputrait [<samp>(ff6242f4)</samp>](https://github.com/RozoAI/intent-pay/commit/ff6242f493fdcdbbe8eeea3acaf2a9defbd31605)
- Harden XLM deeplink and deposit payload handling &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e3fb14c7)</samp>](https://github.com/RozoAI/intent-pay/commit/e3fb14c727c2d3ddf487e7a813be74c9e85caaed)
- Fix memo warning text &nbsp;-&nbsp; by @akbarsaputrait [<samp>(56f47102)</samp>](https://github.com/RozoAI/intent-pay/commit/56f47102351935e922f9528320f3fb5d7f3a93a0)

---

## [0.1.44] - 2026-09-04

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Trigger resize and remove extra '+' on fees &nbsp;-&nbsp; by @akbarsaputrait [<samp>(297ed)</samp>](https://github.com/RozoAI/intent-pay/commit/297ed980)

---

## [0.1.43] - 2026-09-04

### &nbsp;&nbsp;&nbsp;🚀 Features

- Add confirm dialog on waiting for deposit, and fix close/back button visibility &nbsp;-&nbsp; by @akbarsaputrait [<samp>(2e512)</samp>](https://github.com/RozoAI/intent-pay/commit/2e51297a)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Undefined balance too low fiatISO &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e7937)</samp>](https://github.com/RozoAI/intent-pay/commit/e793752f)
- Use extraFields instead &nbsp;-&nbsp; by @akbarsaputrait [<samp>(1f62f)</samp>](https://github.com/RozoAI/intent-pay/commit/1f62f04d)
- Workspaced deps wrong version &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b3ab5)</samp>](https://github.com/RozoAI/intent-pay/commit/b3ab5623)
- Isolate payment request scopes and harden deposit-address flow &nbsp;-&nbsp; by @akbarsaputrait [<samp>(8cd6e)</samp>](https://github.com/RozoAI/intent-pay/commit/8cd6e4b5)

---

## [0.1.42] - 2026-09-02

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **pay-common**: Use `extraFields` instead &nbsp;-&nbsp; by @akbarsaputrait [<samp>(1f62f)</samp>](https://github.com/RozoAI/intent-pay/commit/1f62f04d)

---

## [0.1.40] - 2026-08-11

### &nbsp;&nbsp;&nbsp;🚀 Features

- Propagate intent to getFee and carry settlementMode through payId hydration &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e2d5c)</samp>](https://github.com/RozoAI/intent-pay/commit/e2d5cc69)
- **connectkit**: Add preferred chain/tokens property on RozoPayButton payId mode &nbsp;-&nbsp; by @akbarsaputrait [<samp>(5a88d)</samp>](https://github.com/RozoAI/intent-pay/commit/5a88dd95)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Forward top-level intent through the hydrate_order effect &nbsp;-&nbsp; by @akbarsaputrait [<samp>(3f66c)</samp>](https://github.com/RozoAI/intent-pay/commit/3f66c4a8)
- Dedupe REQUIRED_CHAINS by chain.id, not object identity &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e80e1)</samp>](https://github.com/RozoAI/intent-pay/commit/e80e168b)
- Chain: undefined (id: 8453) — pass explicit chain object, tighten viem peer range &nbsp;-&nbsp; by @akbarsaputrait [<samp>(6b3cd)</samp>](https://github.com/RozoAI/intent-pay/commit/6b3cde10)
- Bad state &nbsp;-&nbsp; by @akbarsaputrait [<samp>(99e77)</samp>](https://github.com/RozoAI/intent-pay/commit/99e77d96)
- Address code review — stellar_direct in getFee, cache poison, legacy export, workspace:* dep, buttonProps cleanup &nbsp;-&nbsp; by @akbarsaputrait [<samp>(93c00)</samp>](https://github.com/RozoAI/intent-pay/commit/93c00cd1)

### &nbsp;&nbsp;&nbsp;🔨 Refactor

- Extract shared buildFeeQuoteParams helper &nbsp;-&nbsp; by @akbarsaputrait [<samp>(2ec6c)</samp>](https://github.com/RozoAI/intent-pay/commit/2ec6c011)

### &nbsp;&nbsp;&nbsp;🧪 Tests

- **pay-common**: Add getFee/createPayment body-identity invariant test &nbsp;-&nbsp; by @akbarsaputrait [<samp>(6586e)</samp>](https://github.com/RozoAI/intent-pay/commit/6586e9e7)

---

## [0.1.39] - 2026-07-26

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **sdk**: Cache built-in PostHog instance across AnalyticsProvider remounts &nbsp;-&nbsp; by @akbarsaputrait [<samp>(097c2)</samp>](https://github.com/RozoAI/intent-pay/commit/097c29a4)

---

## [0.1.38] - 2026-07-26

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **stellar**:
  - Add stellar_direct settlement support &nbsp;-&nbsp; by @akbarsaputrait [<samp>(350ba)</samp>](https://github.com/RozoAI/intent-pay/commit/350ba62a)
  - Improve Stellar wallet UX &nbsp;-&nbsp; by @akbarsaputrait [<samp>(458b0)</samp>](https://github.com/RozoAI/intent-pay/commit/458b0636)
- **sdk**:
  - Prevent duplicate checkout calls and stale-order createPayment fallback &nbsp;-&nbsp; by @akbarsaputrait [<samp>(a13ac)</samp>](https://github.com/RozoAI/intent-pay/commit/a13ace70)
  - Dedupe WalletConnect Core to stop double-init warning &nbsp;-&nbsp; by @akbarsaputrait [<samp>(4e5dc)</samp>](https://github.com/RozoAI/intent-pay/commit/4e5dc1b2)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **stellar**:
  - Auto connect gate, wallet options, and persistence storage &nbsp;-&nbsp; by @akbarsaputrait [<samp>(ecd37)</samp>](https://github.com/RozoAI/intent-pay/commit/ecd37739)
  - Address PR review feedback &nbsp;-&nbsp; by @akbarsaputrait [<samp>(62157)</samp>](https://github.com/RozoAI/intent-pay/commit/62157552)

### &nbsp;&nbsp;&nbsp;⚡ Performance

- Lazy-load @stellar/stellar-sdk off the render-critical path &nbsp;-&nbsp; by @akbarsaputrait [<samp>(c0508)</samp>](https://github.com/RozoAI/intent-pay/commit/c0508f01)

### &nbsp;&nbsp;&nbsp;🧪 Tests

- Improve connectkit test &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b8c64)</samp>](https://github.com/RozoAI/intent-pay/commit/b8c64796)

---

## [0.1.37] - 2026-07-17

### &nbsp;&nbsp;&nbsp;🚀 Features

- **sdk**:
  - Add wallet deeplink logos with @web3icons/react to CheckoutMode &nbsp;-&nbsp; by @akbarsaputrait [<samp>(d09c5)</samp>](https://github.com/RozoAI/intent-pay/commit/d09c5c6b)
  - Add ?paymentId query param support to CheckoutMode &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b4815)</samp>](https://github.com/RozoAI/intent-pay/commit/b48150e8)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **sdk**:
  - Standardize displayDecimals and improve typography &nbsp;-&nbsp; by @akbarsaputrait [<samp>(7318c)</samp>](https://github.com/RozoAI/intent-pay/commit/7318ca40)
  - Address Codex review - forced-connect timeout re-render + MetaMask deeplink domain &nbsp;-&nbsp; by @akbarsaputrait [<samp>(2c9b0)</samp>](https://github.com/RozoAI/intent-pay/commit/2c9b0804)
  - Wallet deeplinks point to /checkout path &nbsp;-&nbsp; by @akbarsaputrait [<samp>(0ec72)</samp>](https://github.com/RozoAI/intent-pay/commit/0ec72f60)
  - Phantom in-app browser race condition in auto-navigate effect &nbsp;-&nbsp; by @akbarsaputrait [<samp>(24b43)</samp>](https://github.com/RozoAI/intent-pay/commit/24b4323c)
  - Show all supported wallets in MobileConnectors &nbsp;-&nbsp; by @akbarsaputrait [<samp>(dfe91)</samp>](https://github.com/RozoAI/intent-pay/commit/dfe91718)
  - UserDisconnected flag prevents reconnect loop after Pay-with-another-wallet &nbsp;-&nbsp; by @akbarsaputrait [<samp>(9f33b)</samp>](https://github.com/RozoAI/intent-pay/commit/9f33b0ab)
  - Mobile wallet UX fixes and connection stability &nbsp;-&nbsp; by @akbarsaputrait [<samp>(0adee)</samp>](https://github.com/RozoAI/intent-pay/commit/0adee842)
  - Guard window.innerWidth against SSR in ScrollArea/SelectToken &nbsp;-&nbsp; by @akbarsaputrait [<samp>(611be)</samp>](https://github.com/RozoAI/intent-pay/commit/611be293)
- **example**: Stub @x402/* missing transitive deps from @coinbase/cdp-sdk &nbsp;-&nbsp; by @akbarsaputrait [<samp>(323cc)</samp>](https://github.com/RozoAI/intent-pay/commit/323cc8c3)

### &nbsp;&nbsp;&nbsp;🧹 Chores

- CI(pr-review): migrate to claude-code-action v2, retire raw-API script &nbsp;-&nbsp; by @akbarsaputrait [<samp>(69300)</samp>](https://github.com/RozoAI/intent-pay/commit/69300c6c)
- Demo: make Rozo Pay Playground non-indexable &nbsp;-&nbsp; by @akbarsaputrait [<samp>(155bb)</samp>](https://github.com/RozoAI/intent-pay/commit/155bb6ba)

---

## [0.1.36] - 2026-07-14

### &nbsp;&nbsp;&nbsp;🚀 Features

- NormalizeTokenAddress, dualChainConnect, useQuery migration &nbsp;-&nbsp; by @akbarsaputrait [<samp>(8dfbf)</samp>](https://github.com/RozoAI/intent-pay/commit/8dfbf278)
- **mobile**: Unified wallet chooser, eager hydration, deposit address loading state &nbsp;-&nbsp; by @akbarsaputrait [<samp>(d9117)</samp>](https://github.com/RozoAI/intent-pay/commit/d91171c3)
- **sdk**: Emit payment_no_tokens_available on empty SelectToken &nbsp;-&nbsp; by @akbarsaputrait [<samp>(dd983)</samp>](https://github.com/RozoAI/intent-pay/commit/dd9838b2)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**:
  - Remove memo requirement from Solana payment flows &nbsp;-&nbsp; by @akbarsaputrait [<samp>(c98b4)</samp>](https://github.com/RozoAI/intent-pay/commit/c98b46fe)
  - Update memo requirement for Stellar payments &nbsp;-&nbsp; by @akbarsaputrait [<samp>(86934)</samp>](https://github.com/RozoAI/intent-pay/commit/869342e2)
- **dualChainConnect**:
  - Skip injector page on mobile dual-chain tap &nbsp;-&nbsp; by @akbarsaputrait [<samp>(66fbd)</samp>](https://github.com/RozoAI/intent-pay/commit/66fbd342)
- **ios**:
  - Open deeplink via <a> tag click, skip WAITING_WALLET intermediate page &nbsp;-&nbsp; by @akbarsaputrait [<samp>(0bee7)</samp>](https://github.com/RozoAI/intent-pay/commit/0bee72f3)
- **mobile**:
  - Dedup injected wallets, img dimensions, deposit address order &nbsp;-&nbsp; by @akbarsaputrait [<samp>(8aa6c)</samp>](https://github.com/RozoAI/intent-pay/commit/8aa6c0ec)
- **sdk**:
  - Guard isDNTEnabled against SSR (window undefined) &nbsp;-&nbsp; by @akbarsaputrait [<samp>(d9b65)</samp>](https://github.com/RozoAI/intent-pay/commit/d9b6566f)
  - Allow payment options fetch for every appId, incl. default &nbsp;-&nbsp; by @akbarsaputrait [<samp>(732a5)</samp>](https://github.com/RozoAI/intent-pay/commit/732a5ac4)

---

## [0.1.34] - 2026-07-07

### &nbsp;&nbsp;&nbsp;🚀 Features

- **conneckit**: Enhance error handling in payment flows &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e9d4c)</samp>](https://github.com/RozoAI/intent-pay/commit/e9d4cbf8)

---

## [0.1.33] - 2026-07-07

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**: Ensure fresh order state is used in payment flows and fee calculations &nbsp;-&nbsp; by @akbarsaputrait [<samp>(43466)</samp>](https://github.com/RozoAI/intent-pay/commit/434666ea)

---

## [0.1.32] - 2026-07-05

### &nbsp;&nbsp;&nbsp;🚀 Features

- **connectkit**:
  - Add useAutoConnectGate readiness helper &nbsp;-&nbsp; by @akbarsaputrait [<samp>(a88d5)</samp>](https://github.com/RozoAI/intent-pay/commit/a88d521d)
  - Add usePayinPolling fallback hook &nbsp;-&nbsp; by @akbarsaputrait [<samp>(f4dd4)</samp>](https://github.com/RozoAI/intent-pay/commit/f4dd43b5)
  - 60s poll fallback for deposit payin detection &nbsp;-&nbsp; by @akbarsaputrait [<samp>(7daff)</samp>](https://github.com/RozoAI/intent-pay/commit/7daff1da)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- **connectkit**:
  - Gate auto-navigate on wallet+order readiness &nbsp;-&nbsp; by @akbarsaputrait [<samp>(593d1)</samp>](https://github.com/RozoAI/intent-pay/commit/593d164d)
  - Show spinner in SelectMethod while gate waits &nbsp;-&nbsp; by @akbarsaputrait [<samp>(13da0)</samp>](https://github.com/RozoAI/intent-pay/commit/13da0507)
  - Cover unhydrated/payout_completed in readiness gate &nbsp;-&nbsp; by @akbarsaputrait [<samp>(833a9)</samp>](https://github.com/RozoAI/intent-pay/commit/833a9294)
  - Reset payin poll hash when disabled &nbsp;-&nbsp; by @akbarsaputrait [<samp>(c045c)</samp>](https://github.com/RozoAI/intent-pay/commit/c045ce0d)

---

## [0.1.31] - 2026-07-01

### &nbsp;&nbsp;&nbsp;🚀 Features

- Check capabilities wallet for contract based dataSuffix &nbsp;-&nbsp; by @akbarsaputrait [<samp>(d67e3)</samp>](https://github.com/RozoAI/intent-pay/commit/d67e33c8)
- Support Base builder code attribution via dataSuffix &nbsp;-&nbsp; by @akbarsaputrait [<samp>(7e0fa)</samp>](https://github.com/RozoAI/intent-pay/commit/7e0faad2)
- Check capabilities wallet for contract based dataSuffix" &nbsp;-&nbsp; by @akbarsaputrait [<samp>(528bb)</samp>](https://github.com/RozoAI/intent-pay/commit/528bbf89)
- Enhance example app layout and provider for cookie management &nbsp;-&nbsp; by @akbarsaputrait [<samp>(4e17a)</samp>](https://github.com/RozoAI/intent-pay/commit/4e17abdc)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Use EIP-5792 writeContractsAsync for dataSuffix on Base App / Coinbase Wallet &nbsp;-&nbsp; by @akbarsaputrait [<samp>(9fee8)</samp>](https://github.com/RozoAI/intent-pay/commit/9fee8f60)
- Improve mobile wallet connection for Solana and EVM integration &nbsp;-&nbsp; by @akbarsaputrait [<samp>(1d9b6)</samp>](https://github.com/RozoAI/intent-pay/commit/1d9b6c36)

---

## [0.1.30] - 2026-06-29

### &nbsp;&nbsp;&nbsp;🚀 Features

- Remove same-chain e2e and add restricted env &nbsp;-&nbsp; by @akbarsaputrait [<samp>(c8f65)</samp>](https://github.com/RozoAI/intent-pay/commit/c8f65248)
- Support Base builder code attribution via dataSuffix &nbsp;-&nbsp; by @akbarsaputrait [<samp>(ed686)</samp>](https://github.com/RozoAI/intent-pay/commit/ed686953)
- Enhance Base builder code attribution with dataSuffix support in payment flow &nbsp;-&nbsp; by @akbarsaputrait [<samp>(dd66e)</samp>](https://github.com/RozoAI/intent-pay/commit/dd66ebbc)

---

## [0.1.29] - 2026-06-11

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Revert see receipt button should appear by default &nbsp;-&nbsp; by @akbarsaputrait [<samp>(b54e4)</samp>](https://github.com/RozoAI/intent-pay/commit/b54e4f34)

---

## [0.1.28] - 2026-06-11

### &nbsp;&nbsp;&nbsp;🚀 Features

- E2E USDC Base to Stellar &nbsp;-&nbsp; by @akbarsaputrait [<samp>(3e441)</samp>](https://github.com/RozoAI/intent-pay/commit/3e441067)
- E2E USDC Stellar to Base &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e8e95)</samp>](https://github.com/RozoAI/intent-pay/commit/e8e95b88)
- E2E USDC Solana to Base/stellar &nbsp;-&nbsp; by @akbarsaputrait [<samp>(93c76)</samp>](https://github.com/RozoAI/intent-pay/commit/93c76d42)

---

## [0.1.27] - 2026-06-10

### &nbsp;&nbsp;&nbsp;🚀 Features

- Enhance payment tracking with analytics events for confirmation and payment states &nbsp;-&nbsp; by @akbarsaputrait [<samp>(aebb5)</samp>](https://github.com/RozoAI/intent-pay/commit/aebb5f63)
- Force to use checkout API if token switched and rozoPaymentId exist &nbsp;-&nbsp; by @akbarsaputrait [<samp>(96360)</samp>](https://github.com/RozoAI/intent-pay/commit/963600d1)
- Introduce new playground with preview and code toggle &nbsp;-&nbsp; by @akbarsaputrait [<samp>(6b125)</samp>](https://github.com/RozoAI/intent-pay/commit/6b125aaa)
- Improve playground state and snippet &nbsp;-&nbsp; by @akbarsaputrait [<samp>(545d8)</samp>](https://github.com/RozoAI/intent-pay/commit/545d8307)
- Add logo and favicon &nbsp;-&nbsp; by @akbarsaputrait [<samp>(43f5d)</samp>](https://github.com/RozoAI/intent-pay/commit/43f5da7c)
- Add resetPayId for checkout mode &nbsp;-&nbsp; by @akbarsaputrait [<samp>(38915)</samp>](https://github.com/RozoAI/intent-pay/commit/3891529d)
- Introduce "telemetry" props to prevent analytics and sanitize sensitive data &nbsp;-&nbsp; by @akbarsaputrait [<samp>(e0cdf)</samp>](https://github.com/RozoAI/intent-pay/commit/e0cdfadf)
- Add data-testid attributes to modal and options list for E2E testing &nbsp;-&nbsp; by @akbarsaputrait [<samp>(038ce)</samp>](https://github.com/RozoAI/intent-pay/commit/038ce874)
- Add e2e test on playground &nbsp;-&nbsp; by @akbarsaputrait [<samp>(00107)</samp>](https://github.com/RozoAI/intent-pay/commit/00107192)
- Add payment confirmed state on Confirmation modal &nbsp;-&nbsp; by @akbarsaputrait [<samp>(7dad9)</samp>](https://github.com/RozoAI/intent-pay/commit/7dad9f6b)

### &nbsp;&nbsp;&nbsp;🐞 Bug Fixes

- Build &nbsp;-&nbsp; by @akbarsaputrait [<samp>(28f1e)</samp>](https://github.com/RozoAI/intent-pay/commit/28f1e526)
- Use local playwright binary and make webServer opt-in via E2E_START_SERVER &nbsp;-&nbsp; by @akbarsaputrait [<samp>(bf52e)</samp>](https://github.com/RozoAI/intent-pay/commit/bf52e0d3)
- Update fee handling to check for null values and improve fee caching expiration &nbsp;-&nbsp; by @akbarsaputrait [<samp>(26fec)</samp>](https://github.com/RozoAI/intent-pay/commit/26fecc7d)
- **e2e**: Pay Now not rendered before config confirmed, assert not visible &nbsp;-&nbsp; by @akbarsaputrait [<samp>(8c13e)</samp>](https://github.com/RozoAI/intent-pay/commit/8c13e47f)

---

## [0.1.26] - 2026-06-02

### ✨ New Features

- **Payment validation error analytics** — Added `payment_validation_error` event to analytics, captured when validation fails both on button open and in `RozoPayProvider.showPayment`

### 🐛 Bug Fixes

- **Fix analytics amount field** — Use `toUnits` from `payParams` when available, falling back to `destFinalCallTokenAmount.usd` (was incorrectly using `.amount`)
- **Fix payment quote indentation bug** — Resolved misplaced try/catch block that caused `PAYMENT_QUOTE_RECEIVED` to fire outside the try scope
- **Fix Pusher unsubscribe ref** — Added `pusherUnsubscribe` to the `useEffect` dependency array instead of suppressing the lint rule
- **Fix `paymentState` dep in route effect** — Removed stale `paymentState` from dependency array to prevent unnecessary re-runs
- **Fix `preferredSymbol` re-render** — Wrapped `preferredSymbol` in `useMemo` in `BridgeMode` and `DepositMode` example components to prevent inline array recreation

### 🔧 Improvements

- **Decouple PostHog type** — Replaced direct `PostHog` import from `posthog-js` with a minimal local interface (`PostHogCapture`) in `AnalyticsProvider` and `RozoPayProvider`, removing the hard dependency on `posthog-js` types
- **Guard PostHog captures before init** — Added `__loaded` check before calling `posthog.capture()`, so events are silently dropped (no-op) if the consumer passes a PostHog instance that hasn't been initialized yet
- Updated `viem` to v2.52.0, `posthog-js` to v1.378.1, and various transitive dependency bumps

---

## [0.1.24] - 2026-06-01

### ✨ New Features

- **resetPayId for checkout mode** — Added ability to reset payment ID in checkout mode, enabling cleaner re-initiation of checkout flows
- **New example playground** — Replaced old playground with Next.js app featuring live preview and code snippet toggle
- **Logo and favicon** — Added logo and favicon to example app
- **PostHog analytics** — Enhanced payment tracking with analytics events for confirmation and payment state transitions; added `posthog-js` as optional peer dependency

### 🐛 Bug Fixes

- **Checkout API enforcement** — Force checkout API usage when token is switched and `rozoPaymentId` already exists, preventing stale payment state
- Fixed build issues

### 🔧 Improvements

- Updated `@rozoai/intent-common` to v0.1.18
- Updated `next` to v15.5.18 in example app
- Replaced playground with full Next.js example app (`examples/nextjs-app`)

---

## [0.1.22] - 2026-05-25

### ✨ New Features

- **HyperEVM support** — Added HyperEVM chain to the payment system

### 🔧 Improvements

- Updated package versions and dependency resolutions
- Removed WorldChain support (consolidated chain set)

### 🔒 Security

- Removed malicious code injection found in `tailwind.config.js`

---

## [0.1.21] - 2026-05-16

### ✨ New Features

- **WalletConnect upgrade** — Upgraded WalletConnect module with improved reliability
- **RozoPay rename** — Renamed all DaimoPay components and hooks to RozoPay for consistency and clarity

### 🐛 Bug Fixes

- Fixed `payerAddress` on payment completed
- Fixed `destinationAddress` for Solana payment to refer to payment state instead of stale prop
- Fixed filtered preferred tokens and prevented multiple checkout triggers
- Fixed `payId` props adjustment with checkout API

### 🔧 Improvements

- Updated dependencies and improved provider setup documentation
- Added cleanup plan for unused files and duplicate code consolidation

---

## [0.1.20] - 2026-05-08

### ✨ New Features

- Integrated `useRozoPayUI` for payment state management
- Added reset payment functionality in demo example

### 🐛 Bug Fixes

- Normalized chainId validation in config panel and demo examples to ensure proper address validation

### 🔧 Improvements

- Bumped version and updated dependencies
- Removed `feeType` from basic example
- Improved local storage handling

---

## [0.1.19] - 2026-04-25

### ✨ New Features

- Enhanced currency formatting across payment components

### 🔧 Improvements

- Improved payment option handling
- Added `RozoPayButton` props reference documentation
- Updated README with improved documentation

---

## [0.1.18] - 2026-04-16

### ✨ New Features

- Enhanced checkout page with configurable payment settings and improved payment button integration
- QR address support for mobile payment flows

### 🔧 Improvements

- Updated example app navigation and content layout for improved UX and accessibility
- Upgraded `@tanstack/react-query` to v5.95.0
- Added design context documentation for example app
- Updated `zod` dependency version

---

## [0.1.17] - 2026-03-11

### 🐛 Bug Fixes

- Fixed options loading — improved fallback configuration for deposit address options
- Improved error handling in bridge-utils for token and address validation
- Enhanced payment state management in Solana and Stellar components

### 🔧 Improvements

- Updated `@rozoai/intent-common` to v0.1.13
- Improved SVG components with unique IDs for better accessibility

---

## [0.1.16] - 2026-02-05

### ✨ New Features

- **Request ID tracking** — Added request ID to payment state management to prevent stale updates
- **Sender address tracking** — Enhanced payment state with sender address tracking

### 🐛 Bug Fixes

- Fixed race condition in payment state
- Fixed modal z-index handling for WalletConnect overlay
- Improved button transition styles
- Fixed duplicate Stellar wallet connection prompts

### 🔧 Improvements

- Added `knip` configuration for code analysis
- Enhanced Stellar wallet integration documentation
- Streamlined package scripts
- Added comprehensive architecture and troubleshooting documentation

---

## [0.1.15] - 2026-01-30

### ✨ New Features

- Added Solana deep link generation
- Added new wallet icons and image support

### 🐛 Bug Fixes

- Fixed loading state for payment options
- Fixed external Stellar kit race conditions and options state
- Fixed Stellar EURC payment state
- Fixed Pusher state and polling strategy

### 🔧 Improvements

- Refactored chain type validation to use `chain.type` instead of helper functions
- Updated package scripts to use pnpm
- Improved payment event handling
- Updated dependencies

---

## [0.1.10] - 2025-12-21

### 🐛 Bug Fixes

- Fixed pay-to-address with EURC token
- Fixed EURC mobile support

### ✨ New Features

- Added EURC support for mobile payments

---

## [0.1.7] - 2025-12-19

### ✨ New Features

#### EURC Token Support

- Added Base EURC token: `0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42`
- Added Stellar EURC token: `EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2`
- Enabled EURC bridging between Base and Stellar networks
- Updated token type definitions to include `NATIVE_EURC` token type

#### Preferred Token Configuration

- Added `preferredTokenAddress` support in wallet payment options
- Enhanced bridge configuration to support preferred token addresses
- Improved `preferredSymbol` to follow `supportedTokens` configuration
- Auto-detect preferred tokens across all chains and filter payment options

### 🐛 Bug Fixes

- Fixed `preferredTokens` props handling to properly respect explicit token preferences
- Resolved token filtering logic issues across different payment methods

### 🔧 Improvements

- Enhanced EVM payment options fetching logic
- Enhanced EURC-specific warning messages in demo pages

---

## [0.1.5] - 2025-12-17

### ✨ New Features

- **Pusher integration** — Enabled real-time payment status updates via Pusher (enabled by default)
- Implemented `updatePaymentPayInTxHash` on payment completion
- Extracted payout polling logic
- Improved wallet chain list selection and available tokens based on selected chain
- Added `receiverMemo` optional support

### 🐛 Bug Fixes

- Fixed Solana payment options
- Fixed deposit deeplink
- Fixed deposit token address and amount
- Fixed ESLint errors and added Husky lint-staged

### 🔧 Improvements

- Cleared cached payment options on payment completed
- Refreshed options on completed EVM wallet connector
- Improved token/chain logo on deposit options

---

## [0.1.4] - 2025-12-12

### ✨ New Features

- **Multiple chain token support** — Handle multiple chains' available tokens
- Support `exactOut` for precise payment amounts
- Improved payment event emitter for non-EVM chains

### 🐛 Bug Fixes

- Fixed `onPaymentCompleted` and `onPayoutCompleted` events
- Fixed payment options and connected wallet-only support
- Fixed Solana pay-in
- Fixed EVM switch token state

### 🔧 Improvements

- Improved payment event emitter for EVM chains

---

## [0.1.0] - 2025-12-02

### ✨ New Features

- **Multi-chain support** — Added ETH (Polygon), Solana payment flows
- Introduced new API for Manage Payment
- Created new payment API with adjusted supported tokens/chains
- Added `toAddress` unified prop (removed separate `toStellar` and `toSolana` props)
- Pay-in USDC on Ethereum
- BSC shown as default chain; validated `toChain` and `toToken`
- Improved Stellar payment and confirmation TX hash

---

## [0.0.42] - 2025-11-22

### ✨ New Features

- **WorldChain support** — Implemented USDC payments on WorldChain
- World minikit integration

---

## [0.0.40] - 2025-11-21

### ✨ New Features

- EVM pay without fee

### 🔧 Improvements

- Adjusted fee display and improved wallet options

---

## [0.0.37] - 2025-11-19

### ✨ New Features

- Implemented Stellar payment options via tRPC
- Implemented `onPayoutCompleted` hook
- Added EVM deeplink generation for pay-to-address
- Improved QR code pay-to-address
- Export Wagmi config

### 🐛 Bug Fixes

- Fixed `onPaymentStarted` trigger
- Fixed switch token/chain and payment options state

### 🔧 Improvements

- Moved API to common package, extracted API and bridge utils
- Improved error handlers and store state
- Improved external Stellar kit and states
- Improved Stellar singleton kit and wallet options
- Removed unused logos and chains to reduce build size
- Removed `daimoOrderId` reference

---

## [0.0.29] - 2025-10-15

### ✨ New Features

- Added WalletConnect to Stellar network
- Force chainId on EVM; fixed `connectedWalletOnly`

### 🔧 Improvements

- Improved wallet options logic
- Improved wallet balance caching and reduced state
- Improved logger, BNB and default decimal balance

---

## [0.0.26] - 2025-10-03

### ✨ New Features

- Added USDT BNB pay-to-address support
- Improved `showProcessingPayout` for MercadoPago

### 🐛 Bug Fixes

- Fixed `window` undefined (SSR)
- Fixed payment ID set correctly
- Fixed major issue: switch chain rehydrate

### 🔧 Improvements

- Migrated to bun for faster installs

---

## [0.0.25] - 2025-09-21

### ✨ New Features

- Added BNB payment options

---

## [0.0.24] - 2025-09-13

### 🐛 Bug Fixes

- Fixed infinite re-renders caused by inline object props in `RozoPayButton` — used `JSON.stringify()` in dependency arrays for `metadata`, `preferredTokens`, and `paymentOptions`

### 🔧 Improvements

- Excluded Daimo services; migrated to Rozo backend API

---

## [0.0.22] - 2025-09-01

### ✨ New Features

- Improved completed payment flow
- Added Freighter wallet support (Stellar)

---

## [0.0.21] - 2025-08-25

### 🔧 Improvements

- Improved Pay In/Out USDC on Solana

---

## [0.0.20] - 2025-08-21

### 🔧 Improvements

- Updated Rozo API URL

---

## [0.0.19] - 2025-08-21

### 🔧 Improvements

- Updated intent API URL

---

## [0.0.18] - 2025-08-21

### ✨ New Features

- Implemented Pay In USDC on Polygon and Solana
- Implemented Pay Out USDC on Base

---

## [0.0.17] - 2025-08-06

### ✨ New Features

- Added Stellar payment method
- Updated Stellar Expert URL

### 🐛 Bug Fixes

- Updated payment ID reference from `externalId` to `id`

---

## [0.0.15] - 2025-07-11

### 🔧 Improvements

- Rebranding and rebase with Daimo Pay latest version
- Removed global component; updated `intent-pay` package version

---

## [0.0.14] - 2025-07-07

### ✨ New Features

- Added Rozo logo assets
- Added `showSupport` prop to `PoweredByFooter`
- Added intercom; hidden TRX/ETH chains

### 🔧 Improvements

- Updated Daimo Pay upstream; minor improvements
- Improved GitHub workflow

---

## Support

For questions and support:

- 📧 [GitHub Issues](https://github.com/RozoAI/intent-pay/issues)
- 📖 [Documentation](https://github.com/RozoAI/intent-pay)
- 💬 [Discord Community](https://discord.gg/rozoai)
