#!/usr/bin/env bash
# Puts The Snug on its server, from the owner's Mac, with the owner's own AWS login. See docs/run-your-own.md.
#   scripts/deploy.sh              build, send, start, check
#   scripts/deploy.sh link         show the one-time owner link
#   scripts/deploy.sh rollback     go back to the version before
#   scripts/deploy.sh logs         the last 100 lines from the server
#   scripts/deploy.sh backup       copy the database, now, to data/ on this Mac
#   scripts/deploy.sh shell        a terminal on the server
#   scripts/deploy.sh close        shut the SSH door, if one of the above was cut off
#   scripts/deploy.sh bundle FILE  only build and pack
#
# SSH is closed to everyone. Each command opens it to this Mac's present address only, and closes it again on the way
# out. The key is a temporary one that AWS hands out for the asking: nothing is read from or written to ~/.ssh.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=''
DOOR=''

say() { printf '%s\n' "$*"; }
die() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }
need() { for c in "$@"; do command -v "$c" >/dev/null || die "$c is not installed"; done; }

ports() {
  local web='fromPort=80,toPort=80,protocol=tcp,cidrs=0.0.0.0/0'
  local tls='fromPort=443,toPort=443,protocol=tcp,cidrs=0.0.0.0/0'
  # This sets the whole list: any port not named is closed.
  aws lightsail put-instance-public-ports --region "$REGION" --instance-name "$NAME" --port-infos "$web" "$tls" "$@" --output json >/dev/null
}

finish() {
  local code=$?
  trap - EXIT INT TERM
  if [ -n "$DOOR" ]; then
    # Bash 3.2, which Macs have, counts an empty list as unset: only use it once it is filled in.
    if [ -n "$WHO" ]; then ssh "${SSH[@]}" -O exit "$WHO" 2>/dev/null || true; fi
    if ports; then say 'SSH is closed again.'
    else
      printf '\nWARNING: SSH is still open to this address. Run: scripts/deploy.sh close\n' >&2
      code=1
    fi
  fi
  if [ -n "$TMP" ]; then rm -rf "$TMP"; fi
  exit "$code"
}

workspace() {
  # Short, because the path of an SSH control socket has a small limit.
  TMP=$(mktemp -d /tmp/snug.XXXXXX)
  trap finish EXIT
  trap 'exit 130' INT TERM
}

server() {
  need aws terraform node ssh curl
  NAME=$(terraform -chdir="$ROOT/infra" output -raw instance_name 2>/dev/null) || NAME=
  [[ $NAME =~ ^[A-Za-z0-9-]+$ ]] || die 'no server yet: run terraform apply in infra/ first'
  REGION=$(terraform -chdir="$ROOT/infra" output -raw region)
  IP=$(terraform -chdir="$ROOT/infra" output -raw ip)
  URL=$(terraform -chdir="$ROOT/infra" output -raw url)
  export AWS_PAGER=''
  aws lightsail get-instance-state --region "$REGION" --instance-name "$NAME" --output text >/dev/null || die 'AWS did not answer: sign in to AWS in this terminal, then try again'
}

open_door() {
  local me=${SNUG_SSH_FROM:-} i
  [ -n "$me" ] || me=$(curl -4 -fsS --max-time 15 https://checkip.amazonaws.com) || die 'could not find the address of this Mac'
  [[ $me =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die "this does not look like an IPv4 address: $me"
  say "Opening SSH to $me only, for now."
  SSH=()
  WHO=''
  DOOR=1
  ports "fromPort=22,toPort=22,protocol=tcp,cidrs=$me/32"

  # A temporary key, its certificate, and the server's own fingerprints as AWS saw them, so this can't be an impostor.
  for i in $(seq 1 30); do
    # shellcheck disable=SC2016 # that is JavaScript
    if aws lightsail get-instance-access-details --region "$REGION" --instance-name "$NAME" --protocol ssh --output json > "$TMP/access.json" 2>"$TMP/access.err" &&
      node -e '
        const fs = require("node:fs");
        const [dir, ip] = process.argv.slice(1);
        const a = JSON.parse(fs.readFileSync(`${dir}/access.json`, "utf8")).accessDetails;
        const keys = (a.hostKeys ?? []).filter((k) => /^[\w@.-]+$/.test(k.algorithm) && /^[\w+/=]+$/.test(k.publicKey));
        if (!a.privateKey || !a.certKey || !/^[\w-]+$/.test(a.username) || (!keys.length && process.env.SNUG_TRUST_FIRST !== "1")) process.exit(1);
        const put = (name, text) => fs.writeFileSync(`${dir}/${name}`, text.trimEnd() + "\n", { mode: 0o600 });
        put("key", a.privateKey);
        put("key-cert.pub", a.certKey);
        put("known_hosts", keys.map((k) => `${ip} ${k.algorithm} ${k.publicKey}`).join("\n"));
        put("user", a.username);
      ' "$TMP" "$IP" 2>/dev/null; then break; fi
    if [ "$i" = 30 ]; then
      cat "$TMP/access.err" >&2
      die 'AWS has not given a key and the fingerprints of the server after 5 minutes. Try again; if it keeps happening, run it once with SNUG_TRUST_FIRST=1 in front, which trusts the server without the fingerprint check'
    fi
    if [ "$i" = 1 ]; then say 'Waiting for the server to be ready...'; fi
    sleep 10
  done
  rm -f "$TMP/access.json"
  local strict=yes
  if [ "${SNUG_TRUST_FIRST:-}" = 1 ]; then strict=accept-new; fi
  # -F /dev/null: none of this Mac's own SSH settings or keys take part.
  SSH=(-F /dev/null -i "$TMP/key" -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes
    -o "UserKnownHostsFile=$TMP/known_hosts" -o GlobalKnownHostsFile=/dev/null -o "StrictHostKeyChecking=$strict"
    -o ConnectTimeout=10 -o ServerAliveInterval=15 -o LogLevel=ERROR
    -o ControlMaster=auto -o ControlPersist=600 -o "ControlPath=$TMP/c")
  WHO="$(cat "$TMP/user")@$IP"
  for i in $(seq 1 12); do
    if ssh "${SSH[@]}" "$WHO" true 2>"$TMP/ssh.err"; then return; fi
    sleep 5
  done
  cat "$TMP/ssh.err" >&2
  die 'could not reach the server over SSH. On a VPN, or an address that changes? Turn it off, or name the address with SNUG_SSH_FROM'
}

# shellcheck disable=SC2029 # every value put into a command here is made by this script or checked above
remote() { ssh "${SSH[@]}" "$WHO" "$@"; }

owner_link() { remote 'sudo cat /var/lib/the-snug/owner-link 2>/dev/null' || true; }

pack() {
  local out=$1 stage=$TMP/stage p
  need node npm tar
  cd "$ROOT"
  if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    say 'Fetching the parts it is built from...'
    npm ci --no-audit --no-fund
  fi
  say 'Building the app...'
  npm run build --silent
  mkdir -p "$stage/apps/server" "$stage/apps/web" "$stage/packages" "$stage/scripts" "$stage/infra" "$stage/node_modules/@snug"
  cp package.json "$stage/"
  cp -R apps/server/package.json apps/server/src "$stage/apps/server/"
  # The test panel stays at home.
  rm "$stage/apps/server/src/local/test-panel.ts"
  cp -R apps/web/dist "$stage/apps/web/"
  if [ -d apps/web/voice ]; then cp -R apps/web/voice "$stage/apps/web/"; say "With $(find apps/web/voice -name '*.mp3' | wc -l | tr -d ' ') recordings."; fi
  for p in engine dealer messages; do
    mkdir -p "$stage/packages/$p"
    cp -R "packages/$p/package.json" "packages/$p/src" "$stage/packages/$p/"
    ln -s "../../packages/$p" "$stage/node_modules/@snug/$p"
  done
  cp -R node_modules/ws "$stage/node_modules/"
  cp scripts/serve.ts scripts/backup.ts "$stage/scripts/"
  cp -R infra/server "$stage/infra/"
  find "$stage" -name '.DS_Store' -delete
  chmod -R u=rwX,go=rX "$stage"
  # Without these a Mac adds its own hidden files to the archive.
  local flags=()
  if [[ $(tar --version) == *bsdtar* ]]; then flags=(--no-xattrs --no-mac-metadata); fi
  COPYFILE_DISABLE=1 tar ${flags[@]+"${flags[@]}"} -czf "$out" -C "$stage" .
  rm -rf "$stage"
}

deploy() {
  server
  local release i link
  release=$(date -u +%Y%m%d-%H%M%S)
  pack "$TMP/snug.tgz"
  open_door
  say 'Sending it...'
  remote "umask 077 && cat > /tmp/snug-$release.tgz" < "$TMP/snug.tgz"
  say 'Setting it up. The first time takes a few minutes...'
  remote "sudo bash -euc 'mkdir -p /opt/the-snug/releases/$release; tar -xzf /tmp/snug-$release.tgz -C /opt/the-snug/releases/$release --no-same-owner; rm /tmp/snug-$release.tgz; bash /opt/the-snug/releases/$release/infra/server/setup.sh install $release $URL'"
  link=$(owner_link)

  say "Checking ${URL} ..."
  # Asks the server itself by address, in case this network still remembers the name not existing.
  for i in $(seq 1 36); do
    if curl -fsS --max-time 5 --resolve "${URL#https://}:443:$IP" "$URL/healthz" >/dev/null 2>"$TMP/curl.err"; then i=ok; break; fi
    if [ "$i" = 1 ]; then say 'Waiting for its certificate...'; fi
    sleep 5
  done
  if [ "$i" != ok ]; then
    cat "$TMP/curl.err" >&2
    remote 'sudo journalctl -u caddy -n 20 --no-pager -o cat' >&2 || true
    die "the server is running but $URL does not answer yet. Caddy keeps trying for a certificate: wait ten minutes and open the address"
  fi
  say ''
  say "The Snug is open: $URL"
  if [ -n "$link" ]; then
    say 'Nobody owns it yet. Open this on your own phone and tap "Sit down". It works once, so keep it to yourself:'
    say "  $link"
  fi
}

close_up() { server; ports; say 'SSH is closed.'; }

case "${1:-deploy}" in
  deploy) workspace; deploy ;;
  bundle) [ $# = 2 ] || die 'usage: scripts/deploy.sh bundle FILE'; case $2 in /*) out=$2 ;; *) out=$PWD/$2 ;; esac; workspace; pack "$out" ;;
  link)
    workspace; server; open_door; link=$(owner_link)
    if [ -n "$link" ]; then say "  $link"; else say 'Somebody already owns this server, so there is no owner link.'; fi ;;
  rollback) workspace; server; open_door; remote 'sudo bash /opt/the-snug/current/infra/server/setup.sh rollback' ;;
  logs) workspace; server; open_door; remote 'sudo journalctl -u the-snug -u the-snug-backup -u caddy -n 100 --no-pager' ;;
  backup)
    workspace; server; open_door; mkdir -p "$ROOT/data"; file=$ROOT/data/server-$(date -u +%Y%m%d-%H%M%S).sqlite
    # shellcheck disable=SC2016 # for the server to work out
    remote 'sudo systemctl start the-snug-backup.service && sudo bash -c "cat \$(ls -1 /var/lib/the-snug/backups/snug-*.sqlite | tail -1)"' > "$TMP/copy"
    [ "$(head -c 15 "$TMP/copy")" = 'SQLite format 3' ] || die 'what came back is not a database'
    (umask 077 && cat "$TMP/copy" > "$file"); say "Copied to $file" ;;
  shell) workspace; server; open_door; ssh -t "${SSH[@]}" "$WHO" || true ;;
  close) close_up ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
