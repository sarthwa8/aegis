# Aegis — project notes for agents

Budget-governed coding agent CLI on the Claude Agent SDK (TypeScript + Ink).

## Layering rules (enforce these)

- `src/cost/` is pure TS: no SDK imports, no React, no I/O except `ledger.ts`.
- `src/session/agentSession.ts` is the ONLY file that touches raw SDK message
  types; everything else consumes the `AppEvent` union from `src/session/events.ts`.
- `src/ui/App.tsx` owns the single `useInput` hook; dialogs are presentational.

## Commands

- `npm run dev` (tsx), `npm test` (vitest), `npm run typecheck`, `npm run build` (tsup).
- Live smoke needs `ANTHROPIC_API_KEY`; without it the CLI prints onboarding and exits 1.

## Verified SDK facts (0.3.205, don't re-derive)

- Result messages carry `total_cost_usd` (number) and snake_case `usage`
  (`input_tokens`, `output_tokens`, `cache_creation_input_tokens`,
  `cache_read_input_tokens`).
- Auth failure → assistant message with `error: "authentication_failed"`.
- Options include native `maxBudgetUsd` (hard stop, `error_max_budget_usd`
  result subtype) — we set it to 1.3× the user budget as a backstop under the
  graceful governor.
- `canUseTool` receives `title`/`displayName`/`suggestions`; echo suggestions
  with destination `localSettings` in `updatedPermissions` to persist rules.

## Product constraints

- Own branding only — never present as "Claude Code" (byline: "Powered by Claude").
- API-key auth only; no claude.ai login.
