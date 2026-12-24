terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.75.0"
    }
  }

  # State stays in this folder, which git ignores. It holds no secrets (see README.md), but it is the only record of
  # what was made: keep it.
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      service    = "the-snug"
      env        = "prod"
      created-by = "terraform"
    }
  }
}
