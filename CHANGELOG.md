# Changelog

All notable changes to Aegis are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/), and the project aims to follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added — Team tier (cloud)
- **Tamper-evident ledger.** The local spend ledger is SHA-256 hash-chained;
  `aegis doctor` verifies the chain. The canonical serialization is pinned by a
  vector test shared with the cloud verifier so the two can never drift.
- **`aegis login` / `sync` / `logout` / `policy`.** Sync pushes only the records
  after the last-synced hash, refuses to sync a locally-broken chain, and
  auto-realigns on a server head mismatch. Cognito auth via the IDP JSON API.
- **Serverless control plane** (`cloud/`) — ingest / report / policy Lambdas,
  DynamoDB single-table store with idempotent hash-keyed writes and an
  optimistic-locked chain head, and Terraform for the whole stack (DynamoDB,
  Cognito, API Gateway + JWT authorizer, least-privilege IAM).
- **Org spend dashboard** (`cloud/dashboard/`) — a static SPA: spend by
  developer / project / model / day, and policy view/edit for admins.

### Added — v0.2 trust
- Fail-loud config validation (a bad budget errors instead of running unbudgeted).
- Ledger durability: atomic writes, advisory locking, self-healing appends,
  `aegis gc`. Crash-safe accounting with `/resume` recovery.
- Per-turn cost in the transcript; risk flags and diff previews in permission
  prompts; `aegis doctor`.

### Added — v0.1 core
- Interactive terminal agent on the Claude Agent SDK: streaming, permission
  prompts, sessions, slash commands, one-shot `-p` mode.
- Cost governance: live meter, graceful budget caps, pre-run estimates, local
  spend ledger and `aegis spend` reports.

[Unreleased]: https://github.com/sarthaksukhral/aegis/commits/main
