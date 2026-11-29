---
description: Project notes every agent follows, synced into CLAUDE.md, AGENTS.md, GEMINI.md, Cursor and Copilot (Penny)
argument-hint: "[add \"note\" | remove <number> | sync | check]"
---

Manage Penny's shared project notes.

Request: $ARGUMENTS

Run with the Bash tool: `bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" memory <request>`, keeping the note's text quoted as one argument (for example `memory add "use pnpm, never npm"`). With no request, run `bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" memory` to list the notes and which instruction files are in sync. Then tell the user what changed. Penny only edits its own marked block inside each file and leaves the rest alone.
