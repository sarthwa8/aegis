# Contributing to Penny

Thanks for helping. Penny is small on purpose. The bar for a change is that it makes the agent's spend more visible, more predictable, or more trustworthy, or that it fixes something broken.

## Setup

```bash
git clone https://github.com/sarthwa8/penny.git && cd penny
npm install
npm run dev -- demo        # run from source, no build step
npm test                   # vitest
npm run typecheck
npm run build              # → dist/cli.js
```

A live session needs `ANTHROPIC_API_KEY`. Almost everything can be developed and tested without one: `penny demo` drives the real session layer with scripted SDK messages.

## Ground rules

- **`src/cost/` stays pure.** No SDK imports, no React, no I/O except `ledger.ts`. This is where the product's correctness lives, and it must stay unit-testable with plain function calls.
- **`src/session/agentSession.ts` is the only file that reads raw SDK message types.** Everything else consumes the `AppEvent` union from `src/session/events.ts`, so SDK changes touch one file.
- **The UI owns one `useInput` hook** (`src/ui/App.tsx`). Dialogs are presentational.
- **Fail loud on anything budget-related.** A malformed budget, config or price must error out, never quietly fall back to "unbudgeted".
- **Never claim precision you don't have.** Estimates are labeled as ceilings or history, never presented as one confident prediction.

## Pull requests

- Add or update tests for behavior changes. Bug fixes should come with a test that failed before the fix.
- `npm run typecheck && npm test && npm run build` must pass. CI runs the same on Linux, macOS and Windows.
- If you change the ledger's canonical serialization in `src/cost/hashchain.ts`, also change `cloud/src/domain/hashchain.ts` and the shared vector test. The two must hash byte for byte identically.
- Note user-visible changes under "Unreleased" in `CHANGELOG.md`.

## Updating prices

`src/cost/pricing.ts` holds the built-in table. Link the official pricing page in your PR and add a case to `tests/pricing.test.ts`.

## Re-recording the demo GIF

```bash
npm run build && vhs docs/demo.tape     # needs https://github.com/charmbracelet/vhs
```
