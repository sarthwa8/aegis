variable "region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "us-east-1"
}

variable "name_prefix" {
  description = "Prefix for all resource names."
  type        = string
  default     = "aegis"
}

variable "lambda_dist_dir" {
  description = "Path to the built Lambda bundles (cloud/dist after `npm run build`)."
  type        = string
  default     = "../dist"
}

variable "log_retention_days" {
  description = "CloudWatch log retention."
  type        = number
  default     = 30
}
