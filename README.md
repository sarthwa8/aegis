<h1 align="center">Aegis</h1>

<p align="center">
  <strong>Spend control for AI coding agents.</strong><br>
  A terminal coding agent with a budget it actually respects, plus a cost meter and budget cap for Claude Code.
</p>
<p align="center">
  <a href="https://sarthwa8.github.io/aegis/">Website</a> ·
  <a href="https://sarthwa8.github.io/aegis/docs/">Docs</a> ·
  <a href="https://sarthwa8.github.io/aegis/explorer/">Spend Explorer</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/aegis-code"><img alt="npm" src="https://img.shields.io/npm/v/aegis-code?color=c9a24a&label=npm"></a>
  <a href="https://github.com/sarthwa8/aegis/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/sarthwa8/aegis/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-c9a24a"></a>
  <img alt="Node 20+" src="https://img.shields.io/badge/node-%E2%89%A520-c9a24a">
</p>

<p align="center">
  <img src="docs/demo.gif" alt="Aegis demo: the agent fixes a flaky test, the budget warns at 82%, asks the agent to wrap up at 100%, then halts; /budget 1 lets it continue." width="880">
  <br>
  <sub><code>aegis demo</code> — a scripted agent running on the real budget engine. No API key, nothing billed.</sub>
</p>

---

Coding agents spend money non-deterministically. One prompt becomes forty tool calls, every turn re-sends the whole conversation, and you find out what it cost when the invoice arrives. Hitting Ctrl+C to stop the bleeding leaves a half-edited file and no explanation.

Aegis is an interactive coding agent, built on the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk), the same engine that powers Claude Code. It reads your code, edits files, runs commands, and asks before anything sensitive. What it adds is **cost governance designed into the product**: you set a budget, watch it live, and when the money runs out the agent finishes or safely abandons its current change and tells you what's done and what isn't.

## Try it in 30 seconds

```bash
npx aegis-code demo
```

No API key needed. The demo is a scripted agent, but everything around it is real: plan approval, the meter, the budget governor, the permission prompts, the handoff and the `/budget` recovery.

## Use Claude Code? Keep it.

```bash
npx aegis-code cc spend              # what your Claude Code sessions cost, at API prices
npm i -g aegis-code && aegis cc install --budget 2
```

`aegis cc install` adds a status line to Claude Code (session cost, context size, budget bar) and a `PreToolUse` hook that warns once at 80% and, at the cap, denies tool calls with an instruction to wrap up and summarize. It backs up your settings, leaves your own hooks alone, fails open if anything goes wrong, and `aegis cc uninstall` removes it cleanly.

## Install

```bash
npm install -g aegis-code          # Node 20+; installs the `aegis` command
export ANTHROPIC_API_KEY=sk-ant-...  # https://console.anthropic.com/settings/keys
aegis --budget 1                     # an interactive session capped at $1
```

Amazon Bedrock, Google Vertex AI and Microsoft Foundry work too: set `CLAUDE_CODE_USE_BEDROCK=1`, `CLAUDE_CODE_USE_VERTEX=1` or `CLAUDE_CODE_USE_FOUNDRY=1` with that platform's usual credentials.

## What you get

**A live meter.** The status bar shows session spend, today's spend across every session, and a budget bar, updated as tokens stream. Each turn's cost is printed inline as it completes.

**A budget that lands the plane.** `--budget 0.50` doesn't just kill the process at 50¢:

| Spend | What happens |
|---|---|
| 80% | A warning; nothing is blocked. |
| 100% | The agent is told, in plain words, to stop starting new work, finish or safely abandon the current change, and summarize what's done and what remains. It gets one turn to do it. |
| That turn ends | **Halted.** Every tool call is denied at the permission boundary and new prompts are refused, because even a text-only reply costs money. `/budget 2` raises the cap and picks up where it left off. |
| 120% mid-turn | If the wrap-up turn itself runs away, it's stopped. |
| 130% | The SDK's native hard stop, sized to the spend already incurred. A backstop that should never fire. |

**Honest estimates, before you spend anything.** Example output; the "Typical" line appears once a project has history:

```text
$ aegis estimate "add rate limiting to the login route"

aegis estimate  ·  claude-opus-5-5

  Worst case     ≤ $7.17     15 turns at full output, nothing cached
  With caching   ≤ $3.31     same 15 turns, history re-read from the prompt cache
  Typical here   ~ $0.38     median of 14 sessions in this project · p90 $1.12 · ~6 turns

  No API call was made. Cap it with: aegis --budget 2
```

The ceilings are arithmetic on how the API actually bills (every turn re-sends the history). "Typical" is the median and p90 of *your own* past sessions in this project. You get both, clearly labeled, and never a single made-up number.

**See the plan, and its price, before anything changes.** `aegis --plan` (or `/plan`) has the agent investigate read-only and then propose a plan with an estimate of what carrying it out will cost. Approve it with auto-edit, approve it with edit-by-edit review, or keep planning.

**A loop guard for stuck agents.** When the same call fails three times in a row, or repeats five times in a short span, Aegis pauses the agent and tells you why, before a stuck retry loop re-reads a growing context over and over.

**Undo and effort.** `/undo` restores the files the agent changed since your last prompt (via the engine's file checkpoints). `--effort low` or `/effort low` trades reasoning depth for cost on routine work.

**A spend ledger you can trust.** Every turn is appended to `~/.aegis/ledger.jsonl`. Each record is SHA-256 hash-chained to the one before it, so an edited or reordered record is detectable, and `aegis doctor` checks the chain. `aegis spend --by project|model|day|session|branch` reports on it; `--by branch` answers "what did this feature cost in agent spend". The [Spend Explorer](https://sarthwa8.github.io/aegis/explorer/) charts it in your browser without uploading anything. Nothing leaves your machine.

**Permission prompts you can actually evaluate.** Edits show a line diff before you approve them. Shell commands are flagged when they look dangerous: `rm -rf`, `curl … | sh`, `sudo`, force-push, `chmod 777`, writes outside the project, reads of `$ANTHROPIC_*`. Choose allow once, always allow (saved to `.claude/settings.local.json`), or deny with a reason the agent sees.

<p align="center"><img src="docs/permission-prompt.png" alt="An Aegis permission prompt showing a one-line diff of the proposed edit, with allow once, always allow and deny options." width="760"></p>

**Built for scripts and CI.**

```bash
aegis -p "summarize what changed in src/ since main" --budget 0.25 --json
```

One-shot mode is read-only unless you pass `--allow-write`. It exits `0` on success, `1` on error and **`3` when the budget stopped the run**, so a CI job can gate on spend. `--json` prints `{ result, costUsd, budgetExhausted, turns, sessionId, … }`.

**Handoffs instead of lost context.** When the budget stops a session, Aegis writes a note to `.aegis/handoffs/`: why it stopped, what it cost, the agent's own done/not-done summary, the files it changed and the commands it ran. `/handoff [note]` writes one whenever you like, and if you quit after the agent changed files, one is written for you. Then `aegis --pickup` (or `/pickup`) starts a **fresh** session from the newest note. That's a one-page brief instead of `--resume`, which re-reads the entire earlier transcript on every turn and pays for it each time. It also works for handing a task to a teammate: the note is plain markdown.

**Project memory.** `/remember use pnpm, never npm` saves a note to `.aegis/memory.md` that every future session in the project follows. `/memory` lists the notes and `/forget 2` removes one. Memory is plain markdown you can edit or commit, and it's kept short on purpose: every request pays to read it.

**Know what your context costs.** The status bar shows how big the conversation has grown (`ctx 84k`). `/context` turns that into money: what each request costs to re-read it, from the prompt cache and without. Past 150k tokens Aegis suggests a handoff, because by then a fresh session is usually the cheaper way to continue.

**Session history.** `aegis sessions` lists past sessions in a project with what each cost. `aegis spend --by session` and `aegis handoffs` cover the rest.

## Commands

| Command | What it does |
|---|---|
| `aegis` | Interactive session. `--budget <usd>`, `-m <model>`, `--plan`, `--effort <level>`, `-c` to continue the last session here, `-r <id>` to resume one. |
| `aegis -p "<prompt>"` | One prompt, non-interactive. `--allow-write`, `--json`, `--budget`. |
| `aegis demo` | The scripted tour. No key, no cost. |
| `aegis estimate "<task>"` | Worst case, with-caching and typical cost. No API call. `--max-turns`, `--json`. |
| `aegis --pickup` | Start a fresh session from the newest open handoff in this project. |
| `aegis spend` | Spend from your ledger. `--by project\|model\|day\|session\|branch`, `--days 7`, `--json`. |
| `aegis cc install` | Cost status line and budget guard for Claude Code. `--budget`, `--force`, `--project`. |
| `aegis cc spend` | What your Claude Code sessions cost at API prices. `--days`, `--json`. |
| `aegis cc budget` | Show or set the Claude Code per-session cap (`off` removes it). Also `cc status`, `cc uninstall`. |
| `aegis sessions` | Past sessions here with their cost and turns. `--all` for every project. |
| `aegis handoffs` | Handoff notes in this project. `--show` prints the newest. |
| `aegis models` | Every model Aegis can price, with per-token rates. |
| `aegis config` | Show settings. `aegis config set budget 2`, `aegis config set model claude-sonnet-5-5`, `aegis config unset budget`. |
| `aegis doctor` | Checks credentials, config, and the integrity of your spend data. |
| `aegis gc` | Quarantines corrupt ledger lines (e.g. after a crash mid-write). |

Inside a session: `/cost`, `/budget <usd>`, `/plan [off]`, `/effort [level]`, `/undo`, `/context`, `/handoff [note]`, `/pickup`, `/remember <note>`, `/memory`, `/forget <n>`, `/loopguard on|off`, `/model [name]`, `/resume [n]`, `/help`, `/quit`. **Esc** interrupts the agent; **Ctrl+C** exits and prints the session's cost and how to resume it.

## Configuration

`aegis config set budget 2` makes every session start with a $2 cap. Pass `--budget` to override it for one session.

Prices ship with Aegis and are used for the live meter and estimates. When the engine reports its own cost at the end of a turn, that figure wins. To add a model or correct a price without waiting for a release, create `~/.aegis/pricing.json` (USD per million tokens):

```json
{
  "my-fine-tuned-model": { "in": 3, "out": 15, "cacheRead": 0.3, "cacheWrite": 3.75 }
}
```

Your project's `CLAUDE.md` and `.claude/settings.json` are honored, because Aegis runs on the same engine as Claude Code.

## Team tier (self-hosted, optional)

If a team wants one view of what its agents cost, `cloud/` contains a serverless control plane for your own AWS account: API Gateway, Lambda, DynamoDB and Cognito, all in Terraform. `aegis sync` pushes the hash-chained ledger, and the server **re-verifies the chain against the last head it stored for that device before recording anything**. A tampered or reordered ledger is rejected, so an org can trust a spend rollup sourced from laptops it doesn't control. Only spend metadata ever leaves a machine: never source code, prompts, or API keys. It also serves org-wide policy (per-session and per-developer daily caps, model allow and block lists) and a dashboard. See [`cloud/README.md`](cloud/README.md). It's newer than the CLI; treat it as beta.

## Privacy

No telemetry. The CLI talks to the model provider you configure and nothing else. Your ledger, sessions and settings live in `~/.aegis/`; handoffs and project memory live in your project's `.aegis/` folder (add it to `.gitignore`, or commit it to share with your team). The team tier is opt-in and receives only what you explicitly `aegis sync`.

## FAQ

**How is this different from Claude Code?** Aegis runs on the Claude Agent SDK, so the agent loop, tools and permissions come from the same engine. The difference is everything around cost and continuity: the live meter, the wrap-up-then-halt budget, estimates, handoffs and `--pickup` (continue cheaply instead of re-reading a transcript), project memory, context-cost tracking, the verifiable ledger, and exit codes for CI. Aegis is an independent project and not an Anthropic product.

**Are the numbers exact?** They are the engine's own cost estimates, reconciled turn by turn, and they track closely. Your Anthropic Console invoice is the billing record of truth.

**What happens to my code when the budget runs out?** The agent gets one turn to finish or back out of its current change and write a summary. Then tools are blocked, so nothing is left half-applied by a hard kill.

**Which models?** Any Claude model the SDK supports. `aegis models` lists the ones with built-in prices. The default is `claude-opus-5-5`; change it with `-m` or `aegis config set model`.

## How it's built

```
src/ui/        Ink (React for terminals) — one input state machine, presentational dialogs
src/session/   the only code that touches raw SDK messages; translates them into app events,
               runs the permission bridge, recovers from crashes by resuming the session
src/cost/      pure TypeScript, no SDK or UI imports — pricing, the live meter, the budget
               governor, estimates, the hash-chained ledger
src/claudecode/ Claude Code integration — transcript pricing, the status line, the budget guard hook
cloud/         the optional team control plane (Lambda + DynamoDB + Cognito, Terraform)
web/           the website, docs and Spend Explorer (Next.js, static export; pricing synced from src/)
```

The cost layer is fully unit-tested, including multi-process ledger appends and resumed-session cost reconciliation. CI runs on Linux, macOS and Windows.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: price-table updates, more risk patterns, and Windows polish.

## License

[MIT](LICENSE) © Sarthak Sukhral. Aegis is an independent project built on the Claude Agent SDK. It is not affiliated with or endorsed by Anthropic.
