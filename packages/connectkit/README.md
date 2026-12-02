# Intent Pay

Rozo Intent Pay is a React SDK for accepting stablecoin payments in your app.
Users pay from a wallet on a supported chain, and you receive the asset and chain you choose. See [Supported chains and tokens](#supported-chains-and-tokens).

## Quickstart — Get your `appId` and run a payment

Every payment takes a required `appId`. **You do not need to email anyone or wait for approval to get one** — `appId` is a namespace string you choose to group your transactions in the Rozo dashboard.

There are two ways to get going:

### 1. Try it now with the public sandbox `appId`

Use the shared sandbox `appId` `rozoSandbox` to run the SDK end-to-end immediately, no signup required:

```tsx
"use client";
import { RozoPayButton } from "@rozoai/intent-pay";

<RozoPayButton
  appId="rozoSandbox"          // public shared sandbox — testing only
  toChain={8453}               // Base
  toAddress="0xRecipient..."   // your receiving address
  toToken="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" // USDC on Base
  toUnits="1"                  // display amount, in USDC (string, not base units)
  intent="Pay"
  preferredSymbol={["USDC", "USDT"]}
  onPaymentCompleted={(e) => console.log("done", e.paymentId)}
/>
```

> `rozoSandbox` is a **shared, public** sandbox namespace meant only for trying the SDK out. **Do not use it in production** — transactions under it are co-mingled with everyone else's test traffic and the namespace may be cleared at any time. Switch to your own `appId` (below) before you ship.

### 2. Get a production `appId` + API key (self-serve, no approval)

When you're ready for production — your own namespace, webhook events, branded checkout, and API-key auth — self-register through the Rozo merchant portal. It's a 2-minute, fully self-serve flow (email OTP → pick a slug → done). No human approval step:

1. Open the [Rozo Partners portal](https://partners.rozo.ai/) and enter your email; you'll get a 6-digit code.
2. Choose **"Wallet (Dapp developer)"** as the account type (developers don't need to provide a settlement wallet — that's only for merchants).
3. Pick a slug (e.g. `coffee-studio`). The portal derives your `appId` automatically: `wallet_<slug>` (or `merchant_<slug>` for merchant accounts).
4. You're dropped into **Settings → API Keys**, where you issue your first `rz_live_...` API key (shown once — copy it). Pass it as the `X-API-Key` header when your `appId` uses a portal-issued prefix.

That's the whole loop — no email to support, no domain whitelisting request.

### Minimal end-to-end (provider → button → result)

```bash
npm install @rozoai/intent-pay @rozoai/intent-common \
  @tanstack/react-query wagmi viem \
  @creit.tech/stellar-wallets-kit @stellar/stellar-sdk
```

```tsx
// providers.tsx — wrap your app once (see docs/PROVIDER_SETUP.md for SSR details)
"use client";
import { getDefaultConfig, RozoPayProvider } from "@rozoai/intent-pay";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createConfig, WagmiProvider } from "wagmi";

export function Providers({ children }: { children: React.ReactNode }) {
  const [config] = useState(() =>
    createConfig(getDefaultConfig({
      appName: "Your App",
      ssr: true,
      // Optional: Base builder code attribution (https://docs.base.org/apps/builder-codes)
      // dataSuffix: Attribution.toDataSuffix({ codes: [process.env.NEXT_PUBLIC_BASE_BUILDER_CODE] }),
    })));
  const [qc] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={qc}>
        <RozoPayProvider>{children}</RozoPayProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

Then drop a `<RozoPayButton appId="rozoSandbox" ... />` (snippet above) anywhere inside the provider and read the result from `onPaymentCompleted`, or poll with the `useRozoPayStatus()` hook / `getPayment(id)` on your backend.

> **Embedding inside a wallet's in-app browser (Base App, MetaMask, Phantom)?** `ssr: true` alone does not eliminate the auto-connect flash on first load — you also need cookie-persisted `initialState`. See [PROVIDER_SETUP.md § Minimizing the Wallet Reconnect Flash](../../docs/PROVIDER_SETUP.md#minimizing-the-wallet-reconnect-flash-in-app-browsers) (required, not optional, for this use case).

> **Result truth lives on the backend.** Treat `onPaymentCompleted` as a UI hint and confirm settlement server-side (webhook or `getPayment`) before fulfilling.

### Native source tokens (ETH / BNB / POL / SOL, Beta)

Native gas tokens are **payment sources**, not native destination payouts. They are Beta and invite-only: your merchant `appId` must have that source chain's native asset enabled by Rozo (`ETH@1`, `ETH@8453`, `ETH@42161`, `BNB@56`, `POL@137`, `SOL@900`); an unsupported or unavailable route stays hidden. A native option also needs a nonzero wallet balance and a usable price. The deposit-address picker asks for the same merchant `appId` independently of wallet options.

`preferredTokens` is a hard allowlist: if you supply only USDC/USDT, native sources will not show even when available. Omit it to use SDK defaults, or include native source tokens explicitly:

```tsx
import { baseETH, baseUSDC, solanaSOL } from "@rozoai/intent-common";

<RozoPayButton
  appId="your-opted-in-app-id"
  toChain={8453}
  toToken={baseUSDC.token}
  toAddress="0xRecipient..."
  toUnits="1"
  preferredTokens={[baseUSDC, baseETH, solanaSOL]}
/>
```

`baseETH.token` is common's zero-address native marker; the SDK matches it against the proxy's EVM `0xEeee…` source sentinel. `solanaSOL.token` is the System Program (`11111111111111111111111111111111`), **not** wrapped SOL (`So111…12`). Token options remain subject to merchant opt-in and backend quote support; showing an option does not guarantee a route can settle. See [native-token rollout plan](../../docs/native-token-payments-plan.md) for staging checks.

## Features

- 🌱 Cross-chain payments with the tokens and chains listed below.
- 💡 Single transaction, no multiple wallet steps.
- 🔑 No private keys shared: users pay from their own wallet.
- 💱 Works with major wallets and exchanges.
- 💨 Integrate in minutes, minimal code required.

## Supported Infrastructure

### Supported Wallets

**EVM Wallets:** MetaMask, Coinbase Wallet, Trust Wallet, Rainbow Wallet, Family Wallet, Zerion, OKX, Bitget

**Solana Wallets:** Phantom, Backpack, Solflare

**Stellar Wallets:** Albedo, Freighter, Hot Wallet, etc. (Refer to: <https://stellarwalletskit.dev/#compatible-wallets>)

**Mobile Wallets:** All above wallets with mobile app support and deep-linking

### Supported chains and tokens

Status labels (GA, Beta, Invite-only) are defined in the [Rozo overview](https://docs.rozo.ai/start/overview#status-labels); Beta and invite-only routes may differ from GA routes in fees, limits, settlement timing or availability, and can change. As of 2026-12-02. This matches the [Intent Pay SDK matrix on docs.rozo.ai](https://docs.rozo.ai/integration/rozointentpay#supported-chains-and-tokens). The live list is `GET https://intentapiv4.rozo.ai/functions/v1/payment-api/payments/supported`; confirm a specific pair with a dryrun quote.

| Pay-in asset | Pay-in chains (chain ID) | Settlement asset and chains | Status |
| --- | --- | --- | --- |
| USDC | Ethereum (`1`), Arbitrum (`42161`), Base (`8453`), BNB Chain (`56`), Polygon (`137`), Solana (`900`), Stellar (`1500`), HyperEVM (`999`) | USDC on any settlement chain below | GA |
| USDC | Ethereum, Arbitrum, Base, BNB Chain, Polygon, Solana, Stellar | USDT0 on Stellar | Beta, up to 10,000 USD per order |
| USDT | Ethereum (`1`), Arbitrum (`42161`), BNB Chain (`56`), Polygon (`137`), Solana (`900`) | USDC on any settlement chain below | GA |
| USDT | Ethereum, Arbitrum, BNB Chain, Polygon, Solana | USDT0 on Stellar | Beta, up to 10,000 USD per order |
| EURC | Base (`8453`), Stellar (`1500`) | EURC on Base or Stellar only | Available on EURC routes |
| USDT0 | Stellar (`1500`) | USDC on Stellar, Base or Solana | Beta, up to 10,000 USD per order |
| ETH | Ethereum (`1`), Base (`8453`), Arbitrum (`42161`) | USDC | Beta, invite-only |
| BNB | BNB Chain (`56`) | USDC | Beta, invite-only |
| SOL | Solana (`900`) | USDC | Beta, invite-only |
| POL | Polygon (`137`) | USDC | Beta, invite-only |

| Settlement asset | Chains (chain ID) | Status |
| --- | --- | --- |
| USDC | Ethereum (`1`), Arbitrum (`42161`), Base (`8453`), BNB Chain (`56`), Polygon (`137`), Solana (`900`), Stellar (`1500`), HyperEVM (`999`) | GA |
| EURC | Base (`8453`), Stellar (`1500`) | Available on EURC routes. Only an EURC pay-in settles to EURC. |
| USDT0 | Stellar (`1500`) | Beta. The receiver needs a trustline to the USDT0 issuer. |

USDT is a pay-in asset only; USDT settlement is a private beta and is not offered in this SDK. Other assets Rozo accepts, such as BTC (over Lightning, GA, and on-chain Bitcoin, Beta, both at [checkout.rozo.ai/btc](https://checkout.rozo.ai/btc)), USDT on TRON or TON, and ZEC, are offered through Rozo Checkout or dedicated API routes, not through this SDK. See [Accepted cryptocurrencies](https://docs.rozo.ai/start/accepted-currencies).

## Documentation

You can find the full Rozo Pay documentation at [docs.rozo.ai](https://docs.rozo.ai).

For in-repo SDK prop reference, see [RozoPayButton Props](https://github.com/RozoAI/intent-pay/blob/master/docs/ROZO_PAY_BUTTON_PROPS.md).

For correct provider setup (Next.js App Router, Vite, SSR patterns), see [Provider Setup Guide](https://github.com/RozoAI/intent-pay/blob/master/docs/PROVIDER_SETUP.md).

For analytics, telemetry opt-out, and what data is tracked, see [Analytics & Telemetry](https://github.com/RozoAI/intent-pay/blob/master/docs/ANALYTICS.md).

## Examples

Check out complete examples and code snippets at [Complete Examples](https://docs.rozo.ai/integration/rozointentpay/examples), including:

- Framework-specific examples (Next.js, Vite/CRA)
- Use case examples (E-commerce checkout, Donation component, Stellar payout)
- Complete code examples ready to copy-paste

You can also check out the [Next.js example app](https://github.com/RozoAI/intent-pay/tree/master/examples/nextjs-app) in this repository.

## Demo

Check out our Demo Page at [demo.rozo.ai](https://demo.rozo.ai/)

You can also try the intent-based bridge built with this SDK at [intents.rozo.ai/bridge](https://intents.rozo.ai/bridge?utm_source=npm&utm_medium=readme).

### Local Development

Clone the repository and build the SDK in `dev` mode:

```sh
git clone https://github.com/RozoAI/intent-pay.git
cd intent-pay/packages/connectkit
pnpm i
pnpm run dev
```

The rollup bundler will now watch file changes in the background. Try using one of the examples for testing:

```sh
cd examples/nextjs-app
pnpm i
pnpm run dev
```

Any changes will be reflected on the Pay button in the example app.

## Contracts

[`packages/contract`](https://github.com/RozoAI/intent-pay/tree/master/packages/contract) contains the contracts inherited from the upstream Daimo Pay project. The audit below covers the upstream Daimo Pay contracts, not Rozo's payment routing; for how Rozo handles funds in transit, see the [Rozo overview](https://docs.rozo.ai/start/overview#settlement-and-custody).

Audits of upstream Daimo Pay:

- [Nethermind, 2025 Apr](https://github.com/user-attachments/files/20544714/NM-0500-Daimo-Pay-final-report.pdf)

## Support

[Contact us](mailto:hi@rozo.ai) if you'd like to integrate Rozo Pay.

## License

See [LICENSE](https://github.com/RozoAI/intent-pay/blob/master/packages/connectkit/LICENSE) for more information.

## Credits

Rozo Intent Pay SDK is a fork of [Daimo](https://github.com/daimo-eth/pay) developed by [Daimo](https://daimo.com). We're grateful to them for making cross chain payment fast, simple and open-source.

Daimo Pay SDK is a fork of [Connectkit](https://github.com/family/connectkit) developed by [Family](https://family.co). We're grateful to them for making Connectkit fast, beatiful and open-source.

## Release

Prepare releases on a clean branch containing current `origin/master`, then merge the generated release commit through a pull request. Script runs lint/tests and updates version; stable releases also add a `CHANGELOG.md` entry. CI is sole npm publisher after a tag on merged `master`.

```sh
# Validate Git state, npm version, and release plan without changing files.
pnpm run publish:latest -- --dry-run

# Prepare latest release files for a release PR.
pnpm run publish:latest

# Prepare next beta (patch bump plus beta prerelease) for a release PR.
pnpm run publish:beta

# After release PR merges, update local master and tag it. CI publishes with latest or beta tag.
git switch master
git pull --ff-only origin master
git tag v<version>
git push --atomic origin v<version>
```

`--dry-run` performs only preflight. Script never commits, tags, pushes, or publishes. CI verifies tag matches package version and targets `master` before publishing; prereleases publish with npm `beta` tag. `intent-common` is published separately when its source/API changes; publish it before intent-pay and update intent-pay's dependency pin.
