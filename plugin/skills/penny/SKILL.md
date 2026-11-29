---
name: penny
description: Use when the user asks how much they've used Claude Code or Codex (tokens, cost, plan limits, heaviest session), which lines of code an AI agent wrote and why, wants to hand work to another agent or pick up a handoff, or wants a project rule that every coding agent follows (CLAUDE.md, AGENTS.md and the like).
---

Penny reads the session logs Claude Code and Codex keep on this machine. Run it with the Bash tool through the plugin's wrapper, which uses an installed `penny` or falls back to npx:

`bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" <command>`

| Question | Command |
|---|---|
| Usage this week, last 5 hours, Codex limits | `usage` |
| Overview of this project | (no command) |
| Who wrote this file / these lines | `blame <file>` or `blame <file>:10-40`; no file lists AI-edited files |
| Write a handoff note | `handoff --note "..."` |
| Read the latest handoff | `pickup --print` |
| A rule for every agent | `memory add "..."`, `memory` to list, `memory sync` |
| Per-session budget | `cc budget 5`, `cc budget off` |

Costs are at API list prices, a yardstick on subscription plans. Claude Code doesn't store its plan limits on disk, so for those, point the user to `/usage`. Report what Penny printed; don't estimate numbers it didn't show.
