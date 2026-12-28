# Run The Snug for your family

This puts The Snug at <https://cards.example.com>, on one small server in Ireland. You need a Mac with Node 22.18 or
newer, Terraform and the AWS command line, and an AWS login for the account that holds `example.com`.

**Cost:** $7 a month plus VAT, and a few cents for snapshots. AWS emails you if it looks like passing $15.

**Before you invite anyone:** messages are encrypted on their way to the server, but **not end to end yet**. Whoever runs
the server could read them. That's you, so tell people.

## The first time

About 15 minutes, most of it waiting. Don't open the address before step 4, or your own network may remember for up to 15
minutes that it doesn't exist.

1. **Sign in to AWS** in Terminal, your usual way. This should print your account number:

   ```sh
   aws sts get-caller-identity --query Account --output text
   ```

2. **Say what is yours:** your domain, which must already be a Route 53 zone, and where the cost alarm goes:

   ```sh
   cd ~/the-snug/infra
   cp -n terraform.tfvars.example terraform.tfvars
   open -e terraform.tfvars
   ```

3. **Make the server.** Read the plan before the last line: it should say 6 to add, 0 to change, 0 to destroy.
   Takes 2 to 3 minutes. If it stops with an error, run all three lines again.

   ```sh
   terraform init
   terraform plan -out tfplan
   terraform apply tfplan
   ```

4. **Put The Snug on it.** Builds the app, opens SSH to your Mac only, sets the server up, closes SSH, and checks the
   address answers. Takes 5 to 8 minutes the first time, with a minute or so for the certificate.

   ```sh
   cd ~/the-snug
   scripts/deploy.sh
   ```

5. **Sit down first.** It ends by printing your one-time owner link. Send it to your own phone, open it in Safari or
   Chrome, and tap **Sit down**. Until you do, whoever has that link could own the server. To see it again:

   ```sh
   scripts/deploy.sh link
   ```

## Invite someone

1. Make a group, tap **People**, type their name and tap **Make an invite link**.
2. Choose how long it lasts: four minutes if they're ready to play now, or a week. Send it by WhatsApp or text with the
   buttons, or let them scan the code. It works once, on a phone that isn't already in the group.
3. They open it on the phone they'll play on and tap **Sit down**. Safari or Chrome is best: a page opened inside another
   app, such as Facebook, may not stay signed in.
4. You let them in, on the same page. They can then add The Snug to their home screen. On an iPhone or iPad, sit down first:
   the icon takes a copy of the sign-in when it's made.

Ring them while they do it the first time. If a link is lost or used up, make another.

## Add their iPad

They tap **Use my iPad too** on their phone and scan the code. If they're far away, start it for them: on **People**, tap **Add
a tablet for** them and send the link. They open it on the iPad and tap **Sit down**, then **Yes, that's my iPad** on their
phone. Their phone goes on working, and their games are on both.

**X has a new phone** is for a phone that's lost or broken. It takes the group away from the old one.

## Voice chat between homes

People in a group can talk while they play once its organiser ticks **Voice chat** in the group's settings. On the same Wi-Fi
that's all it takes. For phones in different homes, get a terminal on the server (`scripts/deploy.sh shell`) and name a server
that helps them find each other. Cloudflare's is free and needs no account:

```sh
echo 'SNUG_STUN=stun:stun.cloudflare.com:3478' | sudo tee /etc/the-snug.own.env
sudo systemctl restart the-snug
```

Updates keep it. What it learns, and what to do when two phones still can't connect:
[Voice chat, phone to phone](kubernetes/architecture.md#voice-chat-phone-to-phone).

## Update it

```sh
cd ~/the-snug
scripts/deploy.sh
```

One or two minutes. Games carry on where they were. The database is copied first, and if the new version doesn't start,
the old one comes back by itself. Recorded voices in `apps/web/voice/` go along too.

## If something is wrong

| To | Run |
|---|---|
| Go back to the version before | `scripts/deploy.sh rollback` |
| See what the server says | `scripts/deploy.sh logs` |
| Copy the database to `data/` on this Mac | `scripts/deploy.sh backup` |
| Get a terminal on the server | `scripts/deploy.sh shell` |
| Make sure SSH is closed | `scripts/deploy.sh close` |

- **"Could not reach the server over SSH":** turn off any VPN and try again.
- **The address doesn't open but the script says the server is running:** the certificate is still coming. Wait ten minutes.
- **Someone sees "Too many tries":** they wait a few minutes. It's there to stop strangers guessing.

**To go back to last night's data**, get a terminal on the server, then, with the date you want:

```sh
sudo systemctl stop the-snug
sudo ls /var/lib/the-snug/backups
sudo rm -f /var/lib/the-snug/snug.sqlite-wal /var/lib/the-snug/snug.sqlite-shm
sudo -u the-snug cp /var/lib/the-snug/backups/snug-2026-12-25.sqlite /var/lib/the-snug/snug.sqlite
sudo systemctl start the-snug
```

The server keeps seven nightly copies, and AWS keeps seven daily snapshots of the whole machine.

## Take it all down

This deletes the server, **its snapshots and everything in it**. The first line keeps a copy of the database on this Mac.

```sh
cd ~/the-snug
scripts/deploy.sh backup
terraform -chdir=infra destroy
```

It stops costing anything from then on. `example.com` itself isn't touched.

Why it is built this way: [infra/README.md](../infra/README.md).
