variable "region" {
  description = "AWS region. Ireland, near the people who play."
  type        = string
  default     = "eu-west-1"
}

variable "zone" {
  description = "Your domain: a Route 53 zone that already exists, such as example.com. It is only read, never changed, apart from the one record added."
  type        = string
}

variable "host" {
  description = "The name in front of the zone: cards makes cards.example.com."
  type        = string
  default     = "cards"
}

variable "blueprint_id" {
  description = "Ubuntu 24.04 LTS."
  type        = string
  default     = "ubuntu_24_04"
}

variable "bundle_id" {
  description = "Micro: 1 GB memory, 2 vCPUs, 40 GB disk, 2 TB transfer, public IPv4, $7 a month."
  type        = string
  default     = "micro_3_0"
}

variable "budget_email" {
  description = "Where AWS sends the $15 alarm. An empty string makes no alarm."
  type        = string

  validation {
    condition     = var.budget_email == "" || can(regex("^[^@ ]+@[^@ ]+$", var.budget_email))
    error_message = "Give an email address, or an empty string for no alarm."
  }
}
