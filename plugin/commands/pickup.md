---
description: Continue the latest open handoff in this project, in this session (Penny)
allowed-tools: Bash(bash:*)
---

The latest open handoff in this project:

!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" pickup --print 2>&1`

If Penny says there's no open handoff, tell the user and suggest `/penny:handoff`. Otherwise summarize the handoff in three short lines (the task, where it stopped, what's left) and ask the user whether to continue it now. On a yes, carry on with the work as described, starting by checking the current state of the files it mentions.
