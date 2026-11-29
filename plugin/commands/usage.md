---
description: What each coding agent used this week and in the last five hours, with Codex plan limits (Penny)
allowed-tools: Bash(bash:*)
---

!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" usage 2>&1`

Explain this usage report in plain language. Point out the heaviest session and, if limits are shown, how close the user is to them and when they reset. Costs are "at API prices": on a subscription plan that's a yardstick for how heavy the work was, not a bill. Claude Code doesn't store plan limits on disk; if the user wants them, tell them to run `/usage`.
