# Penny — project notes for agents

Companion CLI for AI coding agents (usage, AI blame, shared notes, cross-agent handoffs), plus an optional budget-governed agent (`penny agent`) on the Claude Agent SDK (TypeScript + Ink). Published to npm as `penny-code`; the binary is `penny`.

## Companion layer

- `src/agents/` parses Claude Code transcripts and Codex rollout logs into one `AgentSessionInfo` shape; every companion command (`usage`, `blame`, `memorySync`, `crossHandoff`, `overview`) consumes only that shape. Add a new agent by adding a reader there.
- Codex format: `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl`, `{timestamp,type,payload}`; `token_count` events carry cumulative usage and `rate_limits`. Claude Code doesn't store plan limits locally — don't claim it does.
- Claude Code hooks must fail open and never exit 2.
- Agents often write files via the shell (`cat > f <<'EOF'`, Python `s.replace`); `src/agents/shellWrites.ts` turns those into edits. Keep it conservative: a missed write is fine, a wrong attribution isn't.
- `plugin/` is the Claude Code plugin (slash commands + hooks); it shells out to `plugin/scripts/penny.sh`, which uses an installed `penny` or `npx penny-code@0`. Hooks there set `PENNY_HOOK=1` and must always exit 0.
- Website screenshots are recorded with vhs against synthetic fixtures only — never real user sessions.

## Layering rules (enforce these)

- `src/cost/` is pure TS: no SDK imports, no React, no I/O except `ledger.ts`.
- `src/session/agentSession.ts` is the ONLY file that touches raw SDK message types; everything else consumes the `AppEvent` union from `src/session/events.ts`.
- `src/ui/App.tsx` owns the single `useInput` hook and depends on the `SessionLike` interface, not on `AgentSession`; dialogs are presentational.
- `src/demo/demoSession.ts` subclasses `AgentSession` and feeds it synthetic SDK messages, so the demo exercises the production meter/governor/permission paths. Keep it that way rather than faking the UI.

- Handoffs (`src/handoff.ts`) and memory (`src/memory.ts`) are pure-ish file modules; `src/projectCommands.ts` binds them to a session and a directory (the project, or a temp dir in the demo). Activity for handoffs comes from `src/session/activity.ts`, fed by `AgentSession`; denied tool calls are subtracted via `createCanUseTool`'s `onDenied`.

## Commands

- `npm run dev` (tsx), `npm test` (vitest), `npm run typecheck`, `npm run build` (tsup), `npm run demo`.
- Live sessions need `ANTHROPIC_API_KEY`; without it the REPL prints onboarding and exits 1. `penny demo` needs no key.

## Verified SDK facts (0.3.332, don't re-derive)

- `result.total_cost_usd` is CUMULATIVE for the query() — read deltas between results. On a resumed session the first result may already include the transcript's earlier spend (`CostMeter.completeTurn` handles both cases).
- `result.usage` is per-turn, main loop only. `result.modelUsage` is cumulative.
- One API response arrives as several `assistant` messages sharing `message.id` and identical `usage` — dedupe by id.
- `result.queued_turn_count` = user sends still queued; queued sends can coalesce into one turn.
- `maxBudgetUsd` counts only spend since that query() started → `error_max_budget_usd` result. We size it at 1.3× budget minus spend so far, and rebuild the query (`resume`) when `/budget` changes.
- `Query.close()` terminates the engine subprocess — required for a clean exit.
- Auth failure → assistant message with `error: "authentication_failed"`.
- `canUseTool` options require `toolUseID` and `requestId`; it may resolve to `null`.

## Product constraints

- Own branding only — never present as "Claude Code", and no "Powered by Claude" byline: Penny works with every agent, not one vendor.
- API-key auth only (or Bedrock/Vertex/Foundry env flags); no claude.ai login.
- Anything budget-related fails loud: a malformed budget/config/price must error, never fall back to unbudgeted.
