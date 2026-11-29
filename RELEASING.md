# Releasing Penny

## CI — the quality gate (`ci.yml`)

Runs on every push to `main` and every pull request:

- **CLI**: typecheck, test and build on Linux (Node 20, 22, 24), macOS and Windows.
- **Package smoke test**: `npm pack`, install the tarball globally, and run the installed `penny` binary, the same way users get it.
- **Cloud**, **Dashboard**: typecheck, test, build.
- **Terraform**: `fmt -check` and `validate`.

No secrets needed.

## Publish to npm (`release-cli.yml`)

The package is **`penny-code`**, and it installs the `penny` command.

```bash
# 1. Move "Unreleased" entries in CHANGELOG.md under the new version.
npm version patch          # or minor / major: bumps package.json, commits, tags vX.Y.Z
git push --follow-tags
```

The tag triggers the workflow. It checks that the tag matches `package.json`, reruns typecheck, test and build, publishes with **npm provenance** (a signed link from the package back to the exact commit and workflow), and creates a GitHub Release with generated notes.

**One-time setup:** create an npm *granular access token* with publish rights for `penny-code` and save it as the repo secret `NPM_TOKEN`:

```bash
gh secret set NPM_TOKEN --repo sarthwa8/penny
```

### Publishing from a laptop instead

For the very first release, or without CI:

```bash
npm login
npm publish --access public      # prepublishOnly runs typecheck, test and build first
```

A laptop publish has no provenance attestation. Prefer the tag workflow once `NPM_TOKEN` is set.

## Landing page (`pages.yml`)

Pushing changes to `cloud/site/`, `docs/demo.gif` or `docs/og.png` to `main` deploys a mirror of the website to GitHub Pages at <https://sarthwa8.github.io/penny/> (the main site is <https://penny-code.vercel.app>, deployed by Vercel on every push). Repo settings → Pages → Source must be **GitHub Actions**.

## Deploy the team tier (`deploy-cloud.yml`)

**Manual and approval-gated.** Trigger it from the Actions tab, choose a region, and approve the `production` environment prompt. It assumes an AWS role via OIDC, runs `terraform apply`, builds the dashboard, syncs it to S3, and invalidates CloudFront.

Prerequisites:
- Repo secret **`AWS_DEPLOY_ROLE_ARN`**: an IAM role that trusts GitHub's OIDC provider for this repo.
- A **remote Terraform backend** (S3 + DynamoDB lock), because CI runners are ephemeral. See `cloud/infra/backend.tf.example`.
- A GitHub **environment named `production`** with a required reviewer.

For a first deploy from a laptop, `cloud/deploy.sh` does everything with local state. Keep `terraform.tfstate` somewhere safe: it is the only record of what Terraform created.

## Re-recording the demo GIF

```bash
npm run build && vhs docs/demo.tape
```
