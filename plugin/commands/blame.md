---
description: Which AI session wrote the lines of a file, and the prompt behind them (Penny)
argument-hint: "[file or file:10-40]"
---

Use Penny to find out which lines an AI agent wrote.

Target: $ARGUMENTS

1. Run with the Bash tool: `bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" blame <target>`, quoting the target. If no target was given, run it with no target: Penny then lists the files in this folder that an AI edited, most recent first.
2. If it lists files instead of blaming one, show the user the top few and offer to blame one.
3. Otherwise summarize: what share of the file came from AI sessions, which session and prompt produced most of it, and when. For a line range (`file:10-40`), also read those lines and explain in one or two sentences what they do and why the prompt led to them.
