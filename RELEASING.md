# Releasing Aegis

Three GitHub Actions workflows automate quality, publishing, and deployment.

## CI — the quality gate (`ci.yml`)

Runs on every push to `main` and every PR. Four parallel jobs typecheck, test,
and build the **CLI**, **cloud** control plane, and **dashboard**, and run
`terraform fmt`/`validate` on the infra. Nothing merges red. No secrets needed.

## Publish the CLI to npm (`release-cli.yml`)

Fires on a version tag. To cut a release:

```bash
# bump "version" in package.json, commit, then:
git tag v0.2.0
git push origin v0.2.0
```

The workflow reinstalls, re-runs typecheck/test/build, and `npm publish`es with
**provenance** (a signed, verifiable link from the package back to this commit
and workflow).

**Prerequisites**
- Repo secret **`NPM_TOKEN`** — an npm *automation* token with publish rights.
- The package name in `package.json` (`aegis-agent`) must be available/owned on
  npm. `aegis` itself is taken — pick and claim your final name before the first
  real tag (the site/README say `aegis`; keep them in sync with the package name).
- Provenance requires a public repo and the `id-token: write` permission (already
  set in the workflow).

## Deploy the cloud (`deploy-cloud.yml`)

**Manual and approval-gated** — trigger it from the Actions tab, choose a region,
and approve the `production` environment prompt. (Infrastructure changes should
be deliberate, never a side effect of a tag.) It assumes an AWS role via OIDC,
`terraform apply`s the stack, then builds the dashboard, writes its `config.js`
from the Terraform outputs, syncs it to S3, and invalidates CloudFront.

**Prerequisites**
- Repo secret **`AWS_DEPLOY_ROLE_ARN`** — an IAM role that trusts GitHub's OIDC
  provider (`token.actions.githubusercontent.com`) for this repo, with
  permissions to manage the stack (DynamoDB, Lambda, IAM, API Gateway, Cognito,
  S3, CloudFront).
- A **remote Terraform backend** (S3 + DynamoDB lock). CI runs are ephemeral, so
  local state would be lost between runs — see `cloud/infra/backend.tf.example`.
- A GitHub **environment named `production`** with a required reviewer, so a human
  approves each apply.

### Deploying from a laptop instead

For a first deploy or local iteration you don't need any of the CI secrets — just
AWS credentials and Terraform. Follow `cloud/README.md`; local state is fine
there. Move to the workflow once the backend and role are set up.
