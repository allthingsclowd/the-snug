# scripts/deploy.sh reads these.
output "instance_name" {
  value = aws_lightsail_instance.snug.name
}

output "region" {
  value = var.region
}

output "ip" {
  value = aws_lightsail_static_ip.snug.ip_address
}

output "url" {
  value = "https://${local.fqdn}"
}
