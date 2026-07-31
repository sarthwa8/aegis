# Static hosting for the spend dashboard: a private S3 bucket fronted by
# CloudFront (Origin Access Control). The SPA uses a hash router, so no
# custom error routing is needed — index.html serves every route.

resource "aws_s3_bucket" "dashboard" {
  bucket_prefix = "${var.name_prefix}-dashboard-"
}

resource "aws_s3_bucket_public_access_block" "dashboard" {
  bucket                  = aws_s3_bucket.dashboard.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_cloudfront_origin_access_control" "dashboard" {
  name                              = "${var.name_prefix}-dashboard-oac"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "dashboard" {
  enabled             = true
  default_root_object = "index.html"
  comment             = "${var.name_prefix} spend dashboard"

  origin {
    domain_name              = aws_s3_bucket.dashboard.bucket_regional_domain_name
    origin_id                = "s3-dashboard"
    origin_access_control_id = aws_cloudfront_origin_access_control.dashboard.id
  }

  default_cache_behavior {
    target_origin_id       = "s3-dashboard"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    # AWS managed "CachingOptimized" policy.
    cache_policy_id = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# Let only this distribution read the bucket.
data "aws_iam_policy_document" "dashboard_bucket" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.dashboard.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.dashboard.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "dashboard" {
  bucket = aws_s3_bucket.dashboard.id
  policy = data.aws_iam_policy_document.dashboard_bucket.json
}

# A dedicated Cognito app client for the browser (public, no secret).
resource "aws_cognito_user_pool_client" "web" {
  name            = "${var.name_prefix}-web"
  user_pool_id    = aws_cognito_user_pool.users.id
  generate_secret = false
  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]
  access_token_validity  = 1
  refresh_token_validity = 30
  token_validity_units {
    access_token  = "hours"
    refresh_token = "days"
  }
}

output "dashboard_url" {
  description = "CloudFront URL for the spend dashboard."
  value       = "https://${aws_cloudfront_distribution.dashboard.domain_name}"
}

output "dashboard_distribution_id" {
  description = "CloudFront distribution id (for cache invalidation on redeploy)."
  value       = aws_cloudfront_distribution.dashboard.id
}

output "dashboard_bucket" {
  description = "S3 bucket to upload the built dashboard (dist/) into."
  value       = aws_s3_bucket.dashboard.bucket
}

output "cognito_web_client_id" {
  description = "Cognito app client id for the dashboard (bake into config.js)."
  value       = aws_cognito_user_pool_client.web.id
}
