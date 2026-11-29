# Changelog

All notable changes to Penny are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/), and the project follows
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- **Renamed to Penny** (npm `penny-code`, command `penny`) and repositioned as a companion to the coding agents you already use, rather than a replacement for them.
- Plain `penny` now prints a one-screen overview. Penny's own agent moved to `penny agent` (same options: `--budget`, `--plan`, `-p`, `--resume`, …).
- Website redesigned: minimal and dark, with a pixel-art penny; every product visual is a real screenshot of the tool. Removed the "Powered by Claude" byline everywhere.

### Added
- **Claude Code plugin** (`plugin/`, marketplace in `.claude-plugin/`): `/penny:overview`, `usage`, `blame`, `notes`, `handoff`, `pickup` and `budget` as slash commands, plus automatic handoffs, for people who use Claude Code in the desktop app or without a terminal.
- **Blame and handoffs see files written through the shell.** Agents often create files with `cat > file <<'EOF'` or patch them with a Python `replace` script instead of their edit tools; those now count as edits.
- `penny blame` with no file, or a file that doesn't exist, lists the files in the folder an AI edited.
- `penny handoff` says how long ago the session was last active, and warns when it's more than three days old.
- **`penny usage`**: usage per agent (Claude Code and Codex), the last five hours, the heaviest session, and Codex plan limits with time to reset.
- **`penny blame <file>`**: which AI session wrote each line and the prompt behind it, read retroactively from session logs.
- **`penny memory`**: one set of project notes synced into `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, Cursor rules and Copilot instructions; `check` for CI.
- **`penny handoff` / `penny pickup --to claude|codex|gemini`**: cross-agent handoffs.
- **Auto-handoffs for Claude Code**: `penny cc install` adds a SessionEnd hook that writes a handoff when a session that changed files ends.

## [0.1.0] — 2026-11-29

First public release, published to npm as `penny-code` (the command is `penny`).

### Added
- **Interactive coding agent** on the Claude Agent SDK: streaming output, permission prompts (allow once, always allow, deny with a reason), sessions with `--continue` and `--resume`, slash commands, and crash recovery.
- **Live spend meter**: session spend, today's spend and a budget bar in the status line, plus each turn's cost inline.
- **Budget governor**: `--budget` warns at 80%, gives the agent one wrap-up turn at 100%, then halts. A halt blocks every tool call *and* refuses new prompts until `/budget` raises the cap. The SDK's native hard stop sits at 130% as a backstop.
- **`penny estimate`**: a no-cache worst case, a with-caching ceiling, and the median and p90 of your own past sessions in the project. No API call. `--json` output.
- **Hash-chained spend ledger** (`~/.penny/ledger.jsonl`) with `penny spend` (`--by project|model|day`, `--days`, `--json`), integrity checks in `penny doctor`, and repair via `penny gc`.
- **`penny demo`**: a scripted session on the real budget engine. No API key, nothing billed.
- **`penny config`** to set a default budget and model, and **`penny models`** to list built-in prices.
- **One-shot mode for scripts and CI**: `penny -p` is read-only by default. Exit code `3` means the budget stopped the run, and `--json` prints a machine-readable result.
- **Safer permission prompts**: line diffs for edits, and risk flags for `rm -rf`, `curl | sh`, `sudo`, force-push, `chmod 777`, writes outside the project, and reads of `$ANTHROPIC_*`.
- **Handoffs**: a budget stop, `/handoff [note]`, or quitting after the agent changed files writes `.penny/handoffs/*.md` with the reason, cost, the agent's done/not-done summary, files changed and commands run. `penny --pickup` / `/pickup` continues the newest one in a fresh session, which costs far less than `--resume`. `penny handoffs` lists them.
- **Project memory**: `/remember`, `/memory` and `/forget` manage `.penny/memory.md`, which is appended to every session's system prompt.
- **Context-cost tracking**: context size in the status bar, `/context` for what each request costs to re-read it, and a one-time nudge past 150k tokens.
- **Session history**: `penny sessions` and `penny spend --by session`.
- **Penny for Claude Code**: `penny cc install` adds a cost status line and a PreToolUse budget guard (warns at 80%, denies tools with a wrap-up instruction at the cap, always fails open). `penny cc spend` prices every Claude Code transcript at API list prices, merging subagent files and counting each response once. `penny cc budget`, `status` and `uninstall`.
- **Plan, then pay**: `--plan` / `/plan` has the agent investigate read-only and present a plan with an estimated cost to approve with auto-edit, approve with review, or keep refining.
- **Loop guard**: pauses the agent when the same call fails three times in a row or repeats five times in a short span.
- **`/undo`** restores files changed since your last prompt via SDK file checkpoints; **`--effort`** / `/effort` sets reasoning effort.
- **Spend by git branch**: sessions record their branch; `penny spend --by branch`. Handoffs include the branch and uncommitted diff.
- **Website, docs and Spend Explorer** (`web/`): a browser tool that reads a Penny ledger or Claude Code transcripts locally, verifies ledger hash chains, and reprices the same tokens on other models.
- **Team tier (beta, self-hosted)**: `penny login`, `sync`, `policy`, `logout`, and a serverless control plane in `cloud/` (Lambda, DynamoDB, Cognito, Terraform) that re-verifies each device's ledger chain before recording spend. Includes an org dashboard.

### Fixed (before release)
- The ledger recorded the SDK's *cumulative* session cost on every turn, which inflated `penny spend`. Each record now holds that turn's own cost.
- Resumed sessions double-counted earlier spend, because the SDK's first result after a resume can include the transcript's history. Reconciliation now detects this.
- The live meter double-counted API responses that the SDK delivers as several messages with identical usage, which could fire the budget warning early.
- `/budget` raised the governor's limit but not the SDK's hard stop. Raising the budget now rebuilds the hard stop, and the hard stop accounts for spend already incurred.
- `--budget abc`, `--budget 0` and `--budget $5` silently ran *unbudgeted*. Budgets are now parsed strictly (`$5` is accepted) and invalid values are rejected.
- Two sessions finishing a turn at the same moment could fork the ledger's hash chain. Appends now run under an advisory lock.
- Ctrl+C could leave the process hanging on the engine subprocess. Exiting now closes it and prints the session's cost and a resume command.
- Sessions didn't set a permission mode, so the engine could start in `auto` mode, where a classifier approves tool calls and Penny's prompts never appear. Manual approval is now explicit.
- The price table was out of date. It now covers Claude Opus 5.5 and 5, Sonnet 5.5 and 5, Haiku 5.5, and Fable 5.2 and 5.1, with their published cache-read rates.

[Unreleased]: https://github.com/sarthwa8/penny/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sarthwa8/penny/releases/tag/v0.1.0
