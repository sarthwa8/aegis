---
description: One-screen summary of your coding agents' usage and this project (Penny)
allowed-tools: Bash(bash:*)
---

Penny's overview for this project:

!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" 2>&1`

Summarize this for the user in a few short lines: this week's usage, what's going on in this project, and the one or two most useful next steps. Penny's output names terminal commands; refer to them by their slash commands instead (`penny usage` → `/penny:usage`, `penny blame` → `/penny:blame`, `penny memory` → `/penny:notes`, `penny handoff` → `/penny:handoff`, `penny cc install --budget` → `/penny:budget`). Don't invent numbers that aren't in the output.
