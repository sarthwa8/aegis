#!/usr/bin/env bash
# One-command deploy for the Aegis Team tier (control plane + dashboard).
# Run from the repo's cloud/ directory:  ./deploy.sh
#
# Prereqs (see DEPLOY.md): an AWS account, `aws configure` done, plus Terraform
# and Node 20 installed. This runs entirely on YOUR machine with YOUR creds.

set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$here"

step() { printf "\n\033[1;33m▸ %s\033[0m\n" "$1"; }
die() { printf "\n\033[1;31m✗ %s\033[0m\n" "$1" >&2; exit 1; }

# --- 0. Preflight ---------------------------------------------------------
step "Checking tools"
command -v aws       >/dev/null || die "AWS CLI not found. Install it, then run: aws configure"
command -v terraform >/dev/null || die "Terraform not found. Install it (brew install terraform)."
command -v node      >/dev/null || die "Node.js not found. Install Node 20+ (brew install node)."

step "Checking AWS credentials"
aws sts get-caller-identity >/dev/null 2>&1 || die "AWS is not configured. Run: aws configure  (then re-run this script)."
who="$(aws sts get-caller-identity --query Arn --output text)"
echo "  Deploying as: $who"
echo "  Region:       $REGION"

# --- 1. Build the Lambda bundles -----------------------------------------
step "Building backend (Lambda handlers)"
npm install --silent
npm run build

# --- 2. Provision the AWS stack ------------------------------------------
step "Provisioning AWS (Terraform) — review the plan, then type 'yes'"
terraform -chdir=infra init -input=false
terraform -chdir=infra apply -var="region=$REGION"

# --- 3. Build + upload the dashboard -------------------------------------
step "Building and uploading the dashboard"
API_URL="$(terraform -chdir=infra output -raw api_base_url)"
WEB_CLIENT="$(terraform -chdir=infra output -raw cognito_web_client_id)"
BUCKET="$(terraform -chdir=infra output -raw dashboard_bucket)"
DIST_ID="$(terraform -chdir=infra output -raw dashboard_distribution_id)"

pushd dashboard >/dev/null
npm install --silent
npm run build
printf 'window.AEGIS_CONFIG = { apiUrl: "%s", region: "%s", clientId: "%s" };\n' \
  "$API_URL" "$REGION" "$WEB_CLIENT" > dist/config.js
aws s3 sync dist "s3://$BUCKET" --delete
popd >/dev/null

step "Invalidating CloudFront cache (dashboard)"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null

# --- 3b. Publish the public landing page ---------------------------------
step "Publishing the public landing page"
SITE_BUCKET="$(terraform -chdir=infra output -raw site_bucket)"
SITE_DIST="$(terraform -chdir=infra output -raw site_distribution_id)"
aws s3 sync site "s3://$SITE_BUCKET" --delete
aws cloudfront create-invalidation --distribution-id "$SITE_DIST" --paths "/*" >/dev/null

# --- 4. Done -------------------------------------------------------------
URL="$(terraform -chdir=infra output -raw dashboard_url)"
SITE_URL="$(terraform -chdir=infra output -raw site_url)"
POOL_ID="$(terraform -chdir=infra output -raw cognito_user_pool_id)"
CLI_CLIENT="$(terraform -chdir=infra output -raw cognito_cli_client_id)"

printf "\n\033[1;32m✓ Deployed.\033[0m\n"
cat <<DONE

  Public landing page (share with anyone):  $SITE_URL
  Team dashboard (login-gated):              $URL

Create your login (pick a strong password), then send some spend up:

  aws cognito-idp admin-create-user --user-pool-id $POOL_ID \\
    --username you@example.com \\
    --user-attributes Name=email,Value=you@example.com Name=custom:orgId,Value=demo Name=custom:role,Value=admin
  aws cognito-idp admin-set-user-password --user-pool-id $POOL_ID \\
    --username you@example.com --password 'ChangeMe!23' --permanent

  aegis login --url $API_URL --region $REGION --client-id $CLI_CLIENT --org demo
  aegis sync

Then open the link and sign in. To tear everything down later:
  terraform -chdir=infra destroy -var="region=$REGION"
DONE
