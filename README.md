# Aegis

**A budget-governed coding agent for your terminal. Powered by Claude.**

Aegis is an interactive coding agent — it reads your code, edits files, runs
commands, and asks permission before doing anything sensitive — with one thing
no mainstream agent CLI does well: **cost governance built into the product**.

- **Live cost meter** in the status bar: session spend, today's spend, and a
  budget bar, updated as tokens stream.
- **Hard budget caps that stop gracefully.** `--budget 0.50` warns at 80%,
  then at 100% tells the agent to finish or safely abandon the current change
  and summarize — one wrap-up turn, then tools are blocked. Exhaustion is a
  recorded, explained stop, never a silent kill (a native SDK backstop at 130%
  guards against a runaway wrap-up turn).
- **Pre-run estimates with honest numbers.** `aegis estimate "..."` prints a
  worst-case ceiling (pure arithmetic) and a typical figure (median of your
  own prior sessions in this project) — never a fake single prediction. No API
  call is made.
- **Local spend ledger.** Every turn appends to `~/.aegis/ledger.jsonl`;
  `aegis spend --by project|model|day` reports on it. No telemetry — the
  ledger never leaves your machine.

Built on the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk),
which bundles the same engine that powers Claude Code — so Aegis gets
best-in-class tool execution, permissions, sessions, and CLAUDE.md/skills
compatibility for free, and spends its complexity budget on cost governance.

> **Status: working prototype.** Core harness + cost engine built and
> unit-tested (33 tests). Interactive REPL needs a live-credential smoke pass.
> Not yet published to npm.

## Install & run (development)

```bash
npm install
npm run build

export ANTHROPIC_API_KEY=sk-ant-...   # console.anthropic.com/settings/keys

node dist/cli.js                       # interactive REPL
node dist/cli.js -p "explain this repo"          # one-shot, read-only
node dist/cli.js -p "fix the bug" --allow-write  # one-shot, can edit
node dist/cli.js --budget 0.50                   # REPL with a 50¢ cap
node dist/cli.js estimate "refactor the auth module"
node dist/cli.js spend --by day
```

Bedrock / Vertex / Foundry work via the SDK's env flags
(`CLAUDE_CODE_USE_BEDROCK=1`, `CLAUDE_CODE_USE_VERTEX=1`, …).

## In the REPL

| Input | Effect |
|---|---|
| plain text | send to the agent |
| `Esc` | interrupt the agent mid-turn |
| `/help` | commands |
| `/model [name]` | show / switch model live |
| `/cost` | session spend + budget state |
| `/budget <usd>` | set or raise the cap |
| `/resume [n]` | list / resume prior sessions in this directory |
| `/clear` | fresh conversation |

Permission prompts offer **allow once / always allow (persists to
`.claude/settings.local.json`) / deny** — deny sends your reason back to the
agent so it can adjust.

## Architecture

```
UI (Ink/React)         src/ui/       renders, collects input; single useInput state machine
Session (plain TS)     src/session/  long-lived query() over a push InputQueue; translates
                                     SDK messages → AppEvents; permission bridge; crash
                                     recovery via resume
Cost (pure TS)         src/cost/     pricing (longest-prefix lookup), meter (SDK-cost
                                     reconciliation), budget governor (ok→warned→
                                     wrapping_up→halted), JSONL ledger, estimators
```

The cost layer imports neither the SDK nor React — it's 100% unit-testable,
and it's where the product lives. Pricing can be patched without a release via
`~/.aegis/pricing.json`.

## Development

```bash
npm run dev        # tsx, no build step
npm test           # vitest (cost engine, input queue, event translation)
npm run typecheck
```

---

*Aegis is an independent project built on the Claude Agent SDK — it is not
Claude Code and not an Anthropic product.*
