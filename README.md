<p align="center"><img src="web/public/coin.png" width="96" height="96" alt="Penny: a pixel-art copper penny stamped with a terminal prompt"></p>
<h1 align="center">Penny</h1>

<p align="center">
  <strong>The companion for your AI coding agents.</strong><br>
  See what Claude Code and Codex used, which lines they wrote and why, keep every agent on the same project notes, and hand work between them.
</p>
<p align="center">
  <a href="https://penny-code.vercel.app/">Website</a> ·
  <a href="https://penny-code.vercel.app/docs/">Docs</a> ·
  <a href="https://penny-code.vercel.app/explorer/">Spend Explorer</a>
</p>

<p align="center">
  <a href="https://github.com/sarthwa8/penny/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/sarthwa8/penny/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-13704a"></a>
  <img alt="Node 20+" src="https://img.shields.io/badge/node-%E2%89%A520-13704a">
</p>

<p align="center">
  <img src="web/public/screens/overview.png" alt="Running penny in a project: this week's usage for Claude Code and Codex, sessions in this project, an open handoff, project-note sync state and next steps." width="820">
</p>

---

Coding agents are very good at the work and not very good at telling you about it afterwards. How close are you to your plan's limit? Which of these lines did an agent write, and what were you asking for at the time? Why does every agent need to be told "we use pnpm" separately? Where did the last session leave off?

Penny answers those from the session files your agents already keep on your machine. It isn't another coding agent: you keep using Claude Code, Codex, Cursor or whatever you like.

```bash
npx penny-code            # one-screen overview for the current project
```

## What it does

| Command | What you get |
|---|---|
| `penny` | Overview: this week's usage per agent, sessions in this project, open handoffs, note sync state, next steps. |
| `penny usage` | Tokens per agent, the last five hours, the heaviest session, and **Codex plan limits with time to reset**. Costs at API prices as a yardstick. |
| `penny blame <file>` | **Which AI session wrote each line, and the prompt behind it.** Works on code written before you installed Penny. `file:10-40` for line by line. |
| `penny memory add "…"` | One set of project notes, written into `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, Cursor rules and Copilot instructions inside a managed block. `penny memory check` fails CI on drift. |
| `penny handoff` / `penny pickup --to codex` | A one-page handoff from the latest session (task, files changed, commands, the agent's last words) and a fresh session in any agent that starts from it. |
| `penny cc install --budget 2` | For Claude Code: a status line with session cost, a spending cap that asks Claude to wrap up instead of stopping mid-edit, and auto-handoffs when a session ends. `penny cc uninstall` removes it. |

<p align="center">
  <img src="web/public/screens/blame.png" alt="penny blame src/orders.ts: lines grouped by the AI session and prompt that wrote them." width="820">
</p>

## Supported agents

| Agent | Usage, blame, handoffs | Shared notes |
|---|---|---|
| Claude Code | yes | yes (`CLAUDE.md`) |
| Codex CLI | yes, including plan limits | yes (`AGENTS.md`) |
| OpenCode | not yet | yes (`AGENTS.md`) |
| Cursor | not yet | yes (`.cursor/rules/penny.mdc`) |
| Gemini CLI | can pick up handoffs | yes (`GEMINI.md`) |
| GitHub Copilot | not yet | yes (`.github/copilot-instructions.md`) |

Penny reads `~/.claude/projects` (or `CLAUDE_CONFIG_DIR`) and `~/.codex/sessions` (or `CODEX_HOME`). Adding an agent needs a stable, documented session format; open an issue if you'd like one.

## Install

```bash
npm install -g penny-code     # Node 20+; installs the `penny` command
```

### Inside Claude Code, without a terminal

If you use Claude Code in the desktop app or don't want a terminal, install Penny as a Claude Code plugin. Its features become slash commands in the chat:

```
/plugin marketplace add sarthwa8/penny
/plugin install penny@penny
```

| Command | What it does |
|---|---|
| `/penny:overview` | one-screen summary of usage and this project |
| `/penny:usage` | usage per agent, last five hours, Codex limits |
| `/penny:blame [file]` | which AI session wrote a file's lines; no file lists AI-edited files |
| `/penny:notes [add "…"]` | one set of project notes for every agent |
| `/penny:handoff` · `/penny:pickup` | write a handoff, or continue the latest one here |
| `/penny:budget [usd\|off]` | per-session spending cap |

The plugin also writes a handoff automatically when a session that changed files ends. It uses your installed `penny` if there is one, otherwise `npx penny-code` (Node 20+). If you also ran `penny cc install`, run `penny cc uninstall` so the hooks don't run twice.

## Penny's own agent (optional)

Penny also includes a small coding agent on the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk) for people who pay per token with an API key and want hard cost control: a live meter, a budget that warns at 80%, gives the agent one wrap-up turn at 100% and then halts with a handoff, plan-then-pay, a loop guard, `/undo`, and a hash-chained spend ledger.

```bash
npx penny-code demo                  # scripted tour on the real budget engine, no key needed
export ANTHROPIC_API_KEY=sk-ant-...
penny agent --budget 1               # interactive, capped at $1
penny agent -p "summarize src/" --budget 0.25 --json
penny estimate "add rate limiting to login"
```

See the [docs](https://penny-code.vercel.app/docs/#own-agent) for the full command list. A self-hosted team tier for pooled spend lives in [`cloud/`](cloud/README.md) (beta).

## Privacy

No telemetry, no server, no account. Penny reads your agents' local session files and writes only to your project's `.penny/` folder, the instruction files you sync, and (if you install the extras) Claude Code's settings, after backing them up. The [Spend Explorer](https://penny-code.vercel.app/explorer/) reads files in your browser and uploads nothing.

## How it's built

```
src/agents/     readers for Claude Code and Codex session logs → one AgentSessionInfo shape
src/usage.ts, src/blame.ts, src/memorySync.ts, src/crossHandoff.ts, src/overview.ts
                the companion commands
src/claudecode/ Claude Code integration: transcript pricing, status line, budget guard and SessionEnd hooks
src/cost/       pure TypeScript pricing, meter, budget governor, estimates, hash-chained ledger
src/session/, src/ui/   Penny's own agent (Agent SDK + Ink)
cloud/          optional team control plane (Lambda + DynamoDB + Cognito, Terraform)
web/            website, docs and Spend Explorer (Next.js static export)
```

CI runs the test suite on Linux, macOS and Windows.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: readers for more agents, price-table updates, and Windows polish.

## License

[MIT](LICENSE) © Sarthak Sukhral. Penny is an independent project. It is not affiliated with or endorsed by Anthropic or OpenAI.
