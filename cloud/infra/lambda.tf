# Package the built handlers (cloud/dist/*.mjs + shared chunk) into one zip and
# run each entry as its own function. Run `npm run build` in cloud/ first.
data "archive_file" "bundle" {
  type        = "zip"
  source_dir  = var.lambda_dist_dir
  output_path = "${path.module}/.build/handlers.zip"
}

# Least-privilege execution role: write logs, touch only the spend table.
resource "aws_iam_role" "lambda" {
  name = "${var.name_prefix}-lambda"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "lambda" {
  name = "${var.name_prefix}-lambda-policy"
  role = aws_iam_role.lambda.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "arn:aws:logs:*:*:*"
      },
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:Query",
          "dynamodb:BatchWriteItem",
        ]
        Resource = aws_dynamodb_table.spend.arn
      },
    ]
  })
}

locals {
  functions = {
    ingest = "ingest.handler"
    report = "report.handler"
    policy = "policy.handler"
  }
}

resource "aws_cloudwatch_log_group" "fn" {
  for_each          = local.functions
  name              = "/aws/lambda/${var.name_prefix}-${each.key}"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "fn" {
  for_each         = local.functions
  function_name    = "${var.name_prefix}-${each.key}"
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs20.x"
  handler          = each.value
  filename         = data.archive_file.bundle.output_path
  source_code_hash = data.archive_file.bundle.output_base64sha256
  timeout          = 15
  memory_size      = 256

  environment {
    variables = {
      AEGIS_TABLE = aws_dynamodb_table.spend.name
    }
  }

  depends_on = [aws_cloudwatch_log_group.fn]
}
