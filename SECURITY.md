# Security policy

Aegis runs an AI agent that can read files, edit them, and execute shell commands on your machine, with your permission. Security reports are taken seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private reporting instead: [Report a vulnerability](https://github.com/sarthwa8/aegis/security/advisories/new).

Include what you found, how to reproduce it, and the impact you expect. You'll get an acknowledgement within a few days. Fixes ship in a patch release with credit, unless you'd rather stay anonymous.

## In scope

- Ways to make a tool run without the permission prompt it should have triggered.
- Ways to keep spending after the budget has halted a session (tools or new prompts getting through).
- Ledger tampering that `aegis doctor`, or the team tier's server-side chain verification, fails to detect.
- Leaks of API keys or team-tier tokens (`~/.aegis/cloud.json` is written with mode 0600).
- Team tier: crossing org boundaries, or acting as another developer or org.

## Out of scope

- Behavior you approved through a permission prompt.
- Risk flags that miss a dangerous command. The flags are advisory annotations, not a sandbox, though better patterns are very welcome as pull requests.
- Issues in the Claude Agent SDK itself. Report those to Anthropic.
