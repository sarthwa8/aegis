# Identity. Developers authenticate here; the JWT carries org + role as custom
# claims, which every handler trusts for scoping. SAML/OIDC federation can be
# attached to this pool for enterprise SSO without changing the handlers.
resource "aws_cognito_user_pool" "users" {
  name = "${var.name_prefix}-users"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  schema {
    name                = "orgId"
    attribute_data_type = "String"
    mutable             = true
    string_attribute_constraints {
      min_length = 1
      max_length = 64
    }
  }

  schema {
    name                = "role"
    attribute_data_type = "String"
    mutable             = true
    string_attribute_constraints {
      min_length = 1
      max_length = 32
    }
  }

  password_policy {
    minimum_length    = 12
    require_lowercase = true
    require_uppercase = true
    require_numbers   = true
    require_symbols   = true
  }
}

# Public client for the CLI device flow (no secret — it's a native app).
resource "aws_cognito_user_pool_client" "cli" {
  name         = "${var.name_prefix}-cli"
  user_pool_id = aws_cognito_user_pool.users.id

  generate_secret = false
  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]
  access_token_validity  = 1  # hours
  refresh_token_validity = 30 # days
  token_validity_units {
    access_token  = "hours"
    refresh_token = "days"
  }
}
