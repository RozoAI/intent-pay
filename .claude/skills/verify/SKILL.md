---
name: verify
description: Check an intent-pay SDK or example app change end to end before calling it done. Use after editing packages/connectkit, packages/pay-common or examples/nextjs-app, and before opening or updating a PR.
user-invocable: true
---

# Verify an intent-pay change

Run from the repo root with pnpm and Node 22 (as CI does).

**Allow-rule.** Start every command here with `env -i` and only the variables shown, never the inherited shell environment, and exercise only the flows this skill names as mock. Anything else needs the founder.

`env -i` alone is not enough here: the live API address is a constant in `packages/pay-common/src/api/base.ts` and the example's app id is a constant in `examples/nextjs-app/app/const.ts`. No variable switches the example to a test backend. So do not click through the example by hand; use the suites below.

First run `ls -A examples/nextjs-app | grep '^\.env'`. It must print only `.env.example` and `.env.e2e.example`: the app and the test config load the others.

## Automated checks

```sh
env -i PATH="$PATH" HOME="$HOME" pnpm install --frozen-lockfile
env -i PATH="$PATH" HOME="$HOME" pnpm build:common
env -i PATH="$PATH" HOME="$HOME" pnpm build:pay    # the example imports the built SDK: rebuild after every SDK edit
env -i PATH="$PATH" HOME="$HOME" pnpm lint
env -i PATH="$PATH" HOME="$HOME" pnpm --filter @rozoai/intent-common test
env -i PATH="$PATH" HOME="$HOME" pnpm --filter @rozoai/intent-pay test
env -i PATH="$PATH" HOME="$HOME" pnpm --filter examples/nextjs-app typecheck
```

## Mock flows in a browser

Needs Playwright Chromium and a free port 3000. Both browser suites start their own server.

```sh
env -i PATH="$PATH" HOME="$HOME" pnpm --filter examples/nextjs-app test:gate     # every page has a spec
env -i PATH="$PATH" HOME="$HOME" pnpm --filter examples/nextjs-app test:pages    # mock wallet
env -i PATH="$PATH" HOME="$HOME" E2E_START_SERVER=1 E2E_REAL_API=false E2E_NATIVE_VIABILITY=false \
  pnpm --filter examples/nextjs-app test:e2e:mocked
```

- These suites create no order, but opening the modal in them still reads live quotes and options.
- To exercise a changed step, add or extend a spec in the mocked suite. Stub the responses it needs and abort `**/payment-api/**`, as `e2e/native/deposit-catalog.spec.ts` does, so a click cannot create an order.

## Needs the founder

- Pressing "Create Payment" on `/checkout`: it creates a real order in the live API before any wallet confirmation. It is not part of self-verification.
- Opening the payment modal by hand: on a phone it creates an order at once, and on desktop choosing how to pay can create one.
- `pnpm test:e2e`, the other `test:e2e:*` projects and `test:e2e:checkout-api`: they spend real funds or write to the live API.
- Real wallet popups and on-chain settlement stay unverified here. Say so when the change touches them.

Say what you ran and what it showed. If it did not build or start, give the error.
