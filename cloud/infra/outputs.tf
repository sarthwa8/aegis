output "api_base_url" {
  description = "Base URL the CLI syncs to. Set as AEGIS_CLOUD_URL / `aegis login --url`."
  value       = aws_apigatewayv2_stage.default.invoke_url
}

output "cognito_user_pool_id" {
  description = "Cognito user pool ID (create developer accounts here)."
  value       = aws_cognito_user_pool.users.id
}

output "cognito_cli_client_id" {
  description = "App client ID the CLI authenticates with."
  value       = aws_cognito_user_pool_client.cli.id
}

output "spend_table_name" {
  description = "DynamoDB table holding the spend ledger."
  value       = aws_dynamodb_table.spend.name
}
