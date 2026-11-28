# Aegis — Team tier (cloud control plane)

The optional, self-hostable backend for Aegis. Developers keep working locally
with their own keys; this plane only aggregates **spend metadata** — never source
code, never API keys — and only what each developer chooses to `aegis sync`.

## What it does

- **Verifies before it trusts.** The CLI hash-chains its local ledger; `aegis
  sync` pushes a batch, and the ingest Lambda re-verifies the chain against the
  device's stored head before recording anything. A tampered or reordered
  ledger is rejected — so org spend totals are trustworthy without trusting each
  developer's machine.
- **Org dashboards** via `GET /v1/report` (rollups by developer / project /
  model / day).
- **Policy-as-code** via `GET|PUT /v1/policy` — budget caps and model
  allowlists the CLI (and CI) enforce.

## Architecture

```
CLI  ──aegis sync──▶  API Gateway (HTTP + Cognito JWT authorizer)
                         │
              ┌──────────┼───────────┐
              ▼          ▼           ▼
          ingest      report      policy      (Lambda, nodejs20.x, ESM)
              │          │           │
              └──────────┴───────────┘
                         ▼
                 DynamoDB  (single table, PAY_PER_REQUEST, PITR, SSE)
```

- **Pure domain** (`src/domain/`) — hash-chain verification, spend aggregation,
  policy evaluation. No AWS imports; fully unit-tested. The hash-chain
  serialization is byte-identical to the CLI's (a pinned vector test on both
  sides guarantees they never drift).
- **AWS adapter** (`src/aws/dynamo.ts`) — single-table access; records keyed by
  content hash so replays are idempotent; head advanced under an optimistic lock.
- **Handlers** (`src/handlers/`) — thin; auth + org scoping come from the
  verified JWT claims, never the request body.
- **Infra** (`infra/`) — Terraform: DynamoDB, Cognito (user pool + CLI client),
  three Lambdas with least-privilege IAM, HTTP API with a Cognito JWT authorizer,
  CloudWatch logs.

## Deploy (one-time)

Prereqs: AWS credentials configured, Terraform ≥ 1.6, Node ≥ 20.

```bash
cd cloud
npm install
npm run build            # bundles handlers → dist/*.mjs (Lambda ESM)

cd infra
terraform init
terraform apply          # review the plan, then approve

terraform output         # api_base_url, cognito_user_pool_id,
                         # cognito_cli_client_id, spend_table_name
```

Create a developer (until self-signup / SSO is wired):

```bash
aws cognito-idp admin-create-user --user-pool-id <POOL_ID> \
  --username dev@yourco.com \
  --user-attributes Name=email,Value=dev@yourco.com Name=custom:orgId,Value=yourco Name=custom:role,Value=developer
aws cognito-idp admin-set-user-password --user-pool-id <POOL_ID> \
  --username dev@yourco.com --password '<StrongPassw0rd!>' --permanent
```

Connect the CLI and sync:

```bash
aegis login --url <api_base_url> --region <region> \
            --client-id <cognito_cli_client_id> --org yourco
aegis sync           # pushes the local hash-chained ledger
aegis policy         # shows the org policy
```

Set an org policy (admin role required):

```bash
curl -X PUT "$AEGIS_CLOUD_URL/v1/policy" \
  -H "authorization: Bearer $ID_TOKEN" -H "content-type: application/json" \
  -d '{"perSessionCapUsd":2.0,"modelAllowlist":["claude-sonnet-5-5","claude-haiku-5-5"]}'
```

## The fastest path: `./deploy.sh`

From `cloud/`, once AWS is configured (`aws configure`), `./deploy.sh` does the
whole thing — builds the backend, `terraform apply`, builds + uploads the
dashboard **and** the public landing page, invalidates CloudFront, and prints
both links:

- **Public landing page** (`cloud/site/`) — no login, share with anyone.
- **Team dashboard** (`cloud/dashboard/`) — Cognito sign-in, real spend data.

The manual steps below are the same thing broken out.

## Deploy the dashboard (static SPA → S3 + CloudFront)

The `terraform apply` above also provisions the dashboard's S3 bucket, CloudFront
distribution, and a web Cognito client. Build the SPA, write its runtime config,
and upload:

```bash
cd dashboard
npm install
npm run build                                    # → dashboard/dist

# Point the built app at your API (Terraform outputs), then sync to S3:
API_URL=$(terraform -chdir=../infra output -raw api_base_url)
REGION=$(terraform -chdir=../infra output -raw region 2>/dev/null || echo us-east-1)
WEB_CLIENT=$(terraform -chdir=../infra output -raw cognito_web_client_id)
BUCKET=$(terraform -chdir=../infra output -raw dashboard_bucket)

cat > dist/config.js <<EOF
window.AEGIS_CONFIG = { apiUrl: "$API_URL", region: "$REGION", clientId: "$WEB_CLIENT" };
EOF

aws s3 sync dist "s3://$BUCKET" --delete
# open the dashboard_url from terraform output
```

The dashboard uses a hash router, so no CloudFront error-routing is needed. It
signs in with the same Cognito users as the CLI and reads `/v1/report` and
`/v1/policy`. Admins can edit the policy from the Policy tab.

## Redeploy after code changes

```bash
# backend
npm run build && (cd infra && terraform apply)
# dashboard
(cd dashboard && npm run build) && aws s3 sync dashboard/dist "s3://$BUCKET" --delete
```

## Cost & privacy

DynamoDB and Lambda are pay-per-request and scale to zero — an idle org costs
effectively nothing. No source code, prompts, or API keys ever reach this plane;
it stores only spend metadata (tokens, cost, model, project path, timestamps).
Run it in your own AWS account for full data ownership.

## Not yet wired (roadmap)

Self-serve signup / SAML federation on the Cognito pool; S3 + Athena
FOCUS-format exports; a GSI on `developer` for large orgs (queries currently
scan-filter within an org partition, which is fine to moderate scale). The
dashboard (`dashboard/`) is built and deployable; live sign-in needs a running
Cognito pool with a confirmed user.
