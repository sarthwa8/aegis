---
description: Show or set a per-session spending cap for Claude Code (Penny)
argument-hint: "[dollars | off]"
---

Manage Penny's per-session budget for Claude Code.

Request: $ARGUMENTS

Run with the Bash tool: `bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" cc budget <request>` (for example `cc budget 5` or `cc budget off`), or with no argument to show the current one. Then explain: with a budget set, Penny warns at 80% of it and, at the cap, stops tool calls and asks Claude to wrap up with a summary of what's done and what's left, so nothing is cut off mid-edit. Spend is counted at API list prices. It takes effect on the next tool call; no restart needed.
