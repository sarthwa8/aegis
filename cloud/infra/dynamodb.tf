# Single-table spend store. Pay-per-request so it scales to zero when idle —
# fitting a product whose whole point is not wasting money.
resource "aws_dynamodb_table" "spend" {
  name         = "${var.name_prefix}-spend"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }
}
