locals {
  name = "the-snug-prod-${var.region}"
  fqdn = "${var.host}.${var.zone}"
}

# No user_data on purpose: scripts/deploy.sh sets the server up over SSH. Nothing lands in the state, and changing the
# setup never makes Terraform replace the server and its data.
resource "aws_lightsail_instance" "snug" {
  name              = local.name
  availability_zone = "${var.region}a"
  blueprint_id      = var.blueprint_id
  bundle_id         = var.bundle_id
  ip_address_type   = "ipv4"

  # After the server's own nightly copy (03:30), so each snapshot holds that too. AWS keeps the last seven.
  add_on {
    type          = "AutoSnapshot"
    snapshot_time = "04:00"
    status        = "Enabled"
  }
}

resource "aws_lightsail_static_ip" "snug" {
  name = local.name
}

resource "aws_lightsail_static_ip_attachment" "snug" {
  static_ip_name = aws_lightsail_static_ip.snug.name
  instance_name  = aws_lightsail_instance.snug.name

  lifecycle {
    replace_triggered_by = [aws_lightsail_instance.snug.created_at]
  }
}

# 0.0.0.0/0 is justified in README.md. Port 22 is not here, so it is closed: scripts/deploy.sh opens it to one address
# while it works, then sets the firewall back to exactly this.
resource "aws_lightsail_instance_public_ports" "snug" {
  instance_name = aws_lightsail_instance.snug.name

  dynamic "port_info" {
    for_each = toset([80, 443])
    content {
      protocol  = "tcp"
      from_port = port_info.value
      to_port   = port_info.value
      cidrs     = ["0.0.0.0/0"]
    }
  }

  lifecycle {
    replace_triggered_by = [aws_lightsail_instance.snug.created_at]
  }
}

data "aws_route53_zone" "existing" {
  name         = var.zone
  private_zone = false
}

resource "aws_route53_record" "cards" {
  zone_id = data.aws_route53_zone.existing.zone_id
  name    = local.fqdn
  type    = "A"
  ttl     = 300
  records = [aws_lightsail_static_ip.snug.ip_address]
}

# Counts Lightsail only, so other things in the same account don't set it off.
resource "aws_budgets_budget" "snug" {
  count = var.budget_email == "" ? 0 : 1

  name         = "${local.name}-monthly"
  budget_type  = "COST"
  limit_amount = "15"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "Service"
    values = ["Amazon Lightsail"]
  }

  dynamic "notification" {
    for_each = toset(["ACTUAL", "FORECASTED"])
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = 100
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value
      subscriber_email_addresses = [var.budget_email]
    }
  }
}
