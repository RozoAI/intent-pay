---
name: verify
description: Check an intent-pay SDK or example app change end to end before calling it done. Use after editing packages/connectkit, packages/pay-common or examples/nextjs-app, and before opening or updating a PR.
user-invocable: true
---

# Verify an intent-pay change

Run from the repo root with pnpm and Node 22 (as CI does). Keep `.env.e2e` and `.env.local` out of the checkout: the test config loads them.

## Automated checks

1. `pnpm install --frozen-lockfile`
2. `pnpm build:common && pnpm build:pay` (the example app imports the built SDK, so rebuild after every SDK edit)
3. `pnpm lint`
4. `pnpm --filter @rozoai/intent-common test` and `pnpm --filter @rozoai/intent-pay test`
5. `pnpm --filter examples/nextjs-app typecheck`

## Use it in the example app

1. `pnpm dev:example`, then open http://localhost:3000 and the route your change affects: `/bridge`, `/checkout` or `/deposit`.
2. Open the payment modal, go through the changed step, go back, close and reopen it. Check desktop and phone width, and the browser console.
3. Stop before confirming in a wallet. Creating a payment in the example calls the live API, so do not create one just to test.

Then stop the dev server and run the browser gates. They use a mock wallet and no funds, and start their own server:

- `pnpm --filter examples/nextjs-app test:gate` (every page has a spec)
- `pnpm --filter examples/nextjs-app test:pages` (needs Playwright Chromium)
- `E2E_START_SERVER=1 pnpm --filter examples/nextjs-app test:e2e:mocked` for modal and payment flow changes

## Not part of this recipe

- `pnpm test:e2e` and the per-route `test:e2e:*` projects spend real funds from real wallets, and `test:e2e:checkout-api` writes to the live API. They need the founder.
- Real wallet popups and on-chain settlement are therefore unverified here. Say so when the change touches them.

Say what you ran and what it showed. If it did not build or start, give the error.
