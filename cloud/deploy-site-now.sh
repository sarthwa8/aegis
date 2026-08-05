#!/usr/bin/env bash
# Instant public landing-page link WITHOUT CloudFront — serves cloud/site/
# straight from an S3 static-website bucket. Use this when CloudFront isn't
# available yet (e.g. a brand-new AWS account awaiting verification).
#
# Tradeoffs vs. the CloudFront path: the URL is http:// (not https) and uglier.
# This bucket is standalone (NOT part of the Terraform stack), so it won't
# interfere with `./deploy.sh` — switch to the CloudFront URL once verified,
# then delete this bucket (command printed at the end).

set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$here"

command -v aws >/dev/null || { echo "AWS CLI not found."; exit 1; }
aws sts get-caller-identity >/dev/null 2>&1 || { echo "AWS not configured. Run: aws configure"; exit 1; }
[ -f site/index.html ] || { echo "site/index.html not found."; exit 1; }

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
RAND="$(openssl rand -hex 3 2>/dev/null || echo $RANDOM)"
BUCKET="aegis-site-now-${ACCOUNT}-${RAND}"

echo "▸ Creating public website bucket: $BUCKET ($REGION)"
if [ "$REGION" = "us-east-1" ]; then
  aws s3api create-bucket --bucket "$BUCKET" >/dev/null
else
  aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
    --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null
fi

echo "▸ Allowing public reads"
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration \
  "BlockPublicAcls=false,IgnorePublicAcls=false,BlockPublicPolicy=false,RestrictPublicBuckets=false"

aws s3api put-bucket-policy --bucket "$BUCKET" --policy "$(cat <<POLICY
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "PublicRead",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::$BUCKET/*"
  }]
}
POLICY
)"

echo "▸ Enabling static website hosting"
aws s3 website "s3://$BUCKET" --index-document index.html

echo "▸ Uploading the landing page"
aws s3 cp site/index.html "s3://$BUCKET/index.html" --content-type "text/html; charset=utf-8" >/dev/null

URL="http://${BUCKET}.s3-website-${REGION}.amazonaws.com"
printf "\n\033[1;32m✓ Live.\033[0m\n\n  Public link (share with anyone):  %s\n\n" "$URL"
echo "To update it later:  aws s3 cp site/index.html s3://$BUCKET/index.html --content-type 'text/html; charset=utf-8'"
echo "To delete it later:  aws s3 rb s3://$BUCKET --force"
