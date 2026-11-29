---
description: Write a handoff note from your latest session in this project, so any agent can continue it (Penny)
argument-hint: "[optional note for whoever picks this up]"
---

Write a Penny handoff for this project.

Note from the user (may be empty): $ARGUMENTS

Run with the Bash tool: `bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" handoff`, adding `--note "<note>"` if a note was given. Then tell the user where the note was saved and that they can continue it with `/penny:pickup` here, or `penny pickup --to codex` (or `--to gemini`) in a terminal. If Penny warns that the session is several days old, repeat that warning.
