# The server

One small AWS Lightsail server in Ireland. The owner's steps are in [docs/run-your-own.md](../docs/run-your-own.md);
this page says what is here and why.

| Thing | What | Cost a month |
|---|---|---|
| Server | Ubuntu 24.04 LTS (`ubuntu_24_04`), 1 GB memory, 2 vCPUs, 40 GB disk, 2 TB transfer (`micro_3_0`) | $7 |
| Address | A static IPv4 address | nothing while attached |
| Name | One `A` record, `cards`, in the existing `example.com` zone, which is read and otherwise left alone | nothing extra |
| Snapshots | One a day at 04:00 UTC, the last seven kept | $0.05 a GB stored: cents |
| Alarm | An email if Lightsail reaches, or looks like reaching, $15 in a month | nothing |

Prices are before VAT. The alarm counts Lightsail only, so other things in the account don't set it off. It is an
alarm, not a limit: it doesn't switch anything off.

To check the two ids still exist: `aws lightsail get-bundles --region eu-west-1` and
`aws lightsail get-blueprints --region eu-west-1`.

## Why 80 and 443 are open to the whole internet (0.0.0.0/0)

- The people who play are family in another country, on home broadband and mobile phones whose addresses change without
  notice. There is no list of addresses to allow.
- Port 443 takes TLS only. Behind it, everything but the sign-in page needs a sign-in that only a personal, one-time
  invite gives.
- Port 80 does two things: it sends browsers to HTTPS, and answers the certificate authority's checks. Nothing is served
  over it.
- Nothing else is open. The app listens on 127.0.0.1 only, so only Caddy reaches it. The server has no IPv6 address.

## SSH

**Port 22 is closed.** Terraform doesn't list it, and AWS closes every port that isn't listed.

`scripts/deploy.sh` asks AWS to open it to one address, the Mac it runs on, and sets the firewall back on its way out,
even after a failure or Ctrl+C. If the Mac loses power half way, `scripts/deploy.sh close` or the next `terraform apply`
puts it right. It signs in with a temporary key and certificate from AWS (`get-instance-access-details`), and checks the
server against the fingerprints AWS recorded. No key is kept on the Mac and `~/.ssh` isn't touched.

**The console's "Connect using SSH" button does not work while port 22 is closed**: it comes in through that port too.
In an emergency without the Mac: Lightsail console, the server, Networking, add an SSH rule, restrict it to "Allow
Lightsail browser SSH", connect, then delete the rule. The next `terraform apply` would also remove it.

For the first minute of the server's life, before Terraform sets the firewall, Lightsail's own defaults apply: SSH and
port 80 open. Only keys can sign in, and nothing of The Snug is on it yet.

## What Terraform keeps

State is a file in this folder, `terraform.tfstate`, which git ignores, as it does `terraform.tfvars` and saved plans.
There are **no secrets in it**: it holds addresses, names and the alarm's email address. The server has no user data, on
purpose. Keep the file: without it Terraform doesn't know the server is yours. One owner with one Mac doesn't need
shared state; if that changes, move it to a private, versioned S3 bucket.

Changing `blueprint_id`, `bundle_id`, `region` or the name makes Terraform **replace the server and lose its data**.
`terraform plan` says "must be replaced". Run `scripts/deploy.sh backup` first.

## On the server (`infra/server/`)

- `setup.sh`: the whole set-up, safe to repeat. Node from nodejs.org, checked against a fixed SHA-256; Caddy from its own
  signed packages, with the key's fingerprint checked; 1 GB of swap; the settings below.
- `the-snug.service`: runs as its own user, may write only to `/var/lib/the-snug`, and can talk only to the same machine.
- `the-snug-backup.timer`: at 03:30 UTC SQLite writes a consistent copy to `/var/lib/the-snug/backups`, and seven are kept.
- `Caddyfile`: HTTPS and its certificate. No list of visits is kept, and faults are logged without addresses.
- `52the-snug`: daily security updates, and a restart at 05:30 UTC when one needs it. Games carry on where they were.

Versions live in `/opt/the-snug/releases`: the present one and the one before. A new version that doesn't start is put
back by itself. Node isn't updated by the daily updates: change its version and checksum at the top of `setup.sh`, then
deploy.

## What the owner's AWS login must be allowed to do

Lightsail in `eu-west-1`; read the zone and change records in Route 53; make a budget. An account's non-root users may
need "IAM access to billing" switched on for the budget. If only the budget fails, everything else is still made: set
`budget_email = ""` and apply again.
