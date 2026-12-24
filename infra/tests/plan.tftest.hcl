# `terraform test` plans with a pretend AWS: no account, nothing made.
mock_provider "aws" {}

variables {
  zone         = "example.com"
  budget_email = "mary@example.com"
}

run "opens_the_web_and_nothing_else" {
  command = plan

  assert {
    condition     = toset([for p in aws_lightsail_instance_public_ports.snug.port_info : "${p.protocol}/${p.from_port}-${p.to_port}"]) == toset(["tcp/80-80", "tcp/443-443"])
    error_message = "Only 80 and 443 may be open. SSH is opened by scripts/deploy.sh, to one address, while it works."
  }

  assert {
    condition     = aws_lightsail_instance.snug.bundle_id == "micro_3_0" && aws_lightsail_instance.snug.user_data == null
    error_message = "One $7 server, with nothing in its user data."
  }

  assert {
    condition     = aws_route53_record.cards.name == "cards.example.com" && aws_route53_record.cards.type == "A"
    error_message = "The record must be cards.example.com."
  }

  assert {
    condition     = one(aws_budgets_budget.snug).limit_amount == "15"
    error_message = "The alarm goes at $15."
  }
}

run "can_do_without_the_alarm" {
  command = plan
  variables {
    budget_email = ""
  }
  assert {
    condition     = length(aws_budgets_budget.snug) == 0
    error_message = "No address, no alarm."
  }
}
