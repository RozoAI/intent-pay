---
name: verify
description: Check an intent-pay SDK or example app change with builds, unit tests and static checks (no browser) before calling it done. Use after editing packages/connectkit, packages/pay-common or examples/nextjs-app, and before opening or updating a PR.
user-invocable: true
---

# Verify an intent-pay change

Run from the repo root with pnpm and Node 22 (as CI does).

**Allow-rule.** Start every command here with `env -i`, a throwaway home and only the variables shown. Never pass the inherited shell environment or your real home: tools find saved logins there. Exercise only the flows this skill names as mock. Anything else needs the founder.

```sh
H="$(mktemp -d)"    # once per shell, before anything else; a command stops if H is not set
```

This recipe never starts the example app or a browser.

## Checks

```sh
env -i PATH="$PATH" HOME="${H:?}" pnpm install --frozen-lockfile
env -i PATH="$PATH" HOME="${H:?}" pnpm build:common
env -i PATH="$PATH" HOME="${H:?}" pnpm build:pay
env -i PATH="$PATH" HOME="${H:?}" pnpm lint
env -i PATH="$PATH" HOME="${H:?}" pnpm --filter @rozoai/intent-common test
env -i PATH="$PATH" HOME="${H:?}" pnpm --filter @rozoai/intent-pay test
env -i PATH="$PATH" HOME="${H:?}" pnpm --filter examples/nextjs-app typecheck    # uses the built SDK: rebuild after every SDK edit
env -i PATH="$PATH" HOME="${H:?}" pnpm --filter examples/nextjs-app test:gate
```

- The install needs its install scripts, as in CI, and is a cold one because the throwaway home has no package cache: slower is fine. Start without a `node_modules` folder, since pnpm may refuse one that was installed from another store.
- `test:gate` only checks that every page has a page test. It starts no browser and does not run those tests.
- Put the logic you change behind a unit test in `packages/connectkit/test` or `packages/pay-common/test`, with the API client replaced by a stub as the existing tests do.

## Needs the founder

- Anything that starts the example app or Playwright: `pnpm dev:example`, `test:pages`, `test:e2e:mocked`, `test:e2e` and every other `test:e2e:*` script. The example app has no switch that points it at a mock API and turns telemetry off, so even a mock-wallet run calls the live API.
- Any click through the payment flow, "Create Payment" included: it can create a real order before a wallet confirms anything.
- So modal, page and wallet changes stay unverified in a browser here. Say so when the change touches them.

Say what you ran and what it showed. If a step failed, give the error.
