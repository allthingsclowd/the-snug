#!/usr/bin/env bash
# Runs on the server, as root. scripts/deploy.sh sends it and starts it; it is safe to run again.
#   setup.sh install <release> <https address>   set the machine up if needed, then switch to this release
#   setup.sh rollback                            switch back to the release before
set -euo pipefail

# Node 24 LTS, from nodejs.org, checked against the SHA-256 published in its SHASUMS256.txt. To update, change both.
NODE_VERSION=24.24.0
NODE_SHA256=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
# The key Caddy signs its packages with: https://caddyserver.com/docs/install
CADDY_KEY=65760C51EDEA2017CEA2CA15155B6D79CA56EA34

APP=/opt/the-snug
DATA=/var/lib/the-snug
export DEBIAN_FRONTEND=noninteractive

say() { printf '%s\n' "$*"; }
die() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }
apt() { apt-get -qq -y -o DPkg::Lock::Timeout=300 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$@" >/dev/null; }

machine() {
  [ "$(uname -m)" = x86_64 ] || die "this needs an x86-64 server"
  # A brand-new machine is still finishing its own first start.
  if command -v cloud-init >/dev/null; then cloud-init status --wait >/dev/null 2>&1 || true; fi

  if [ ! -f /swapfile ] && [ -z "$(swapon --show --noheadings)" ]; then
    say 'Adding 1 GB of swap'
    dd if=/dev/zero of=/swapfile.new bs=1M count=1024 status=none
    chmod 600 /swapfile.new
    mkswap /swapfile.new >/dev/null
    mv /swapfile.new /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  if [ -f /swapfile ] && [[ $'\n'$(swapon --show=NAME --noheadings)$'\n' != *$'\n/swapfile\n'* ]]; then swapon /swapfile; fi

  local missing=''
  for p in ca-certificates curl gnupg xz-utils unattended-upgrades; do dpkg -s "$p" >/dev/null 2>&1 || missing="$missing $p"; done
  if [ -n "$missing" ]; then
    say "Installing$missing"
    apt update
    # shellcheck disable=SC2086 # one word per package
    apt install $missing
  fi

  local keyring=/usr/share/keyrings/caddy-stable-archive-keyring.gpg
  if [ ! -f "$keyring" ] || ! command -v caddy >/dev/null; then
    say 'Installing Caddy'
    curl -fsSL --retry 3 https://dl.cloudsmith.io/public/caddy/stable/gpg.key -o "$WORK/caddy.asc"
    local got
    got=$(gpg --batch --homedir "$WORK" --show-keys --with-colons "$WORK/caddy.asc" 2>/dev/null | awk -F: '$1 == "pub" { n++ } $1 == "fpr" && !f { f = $10 } END { print n ":" f }')
    [ "$got" = "1:$CADDY_KEY" ] || die "the Caddy signing key is not the one expected ($got)"
    gpg --batch --yes --homedir "$WORK" --dearmor -o "$keyring" "$WORK/caddy.asc"
    chmod 644 "$keyring"
    echo "deb [signed-by=$keyring] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" > /etc/apt/sources.list.d/caddy-stable.list
    apt update
    apt install caddy
  fi

  if [ ! -x "/opt/node-$NODE_VERSION/bin/node" ]; then
    say "Installing Node $NODE_VERSION"
    curl -fsSL --retry 3 "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz" -o "$WORK/node.tar.xz"
    echo "$NODE_SHA256  $WORK/node.tar.xz" | sha256sum --check --quiet || die 'the Node download does not match its checksum'
    rm -rf "/opt/node-$NODE_VERSION.new"
    mkdir -p "/opt/node-$NODE_VERSION.new"
    tar -xJf "$WORK/node.tar.xz" -C "/opt/node-$NODE_VERSION.new" --strip-components=1 --no-same-owner
    mv "/opt/node-$NODE_VERSION.new" "/opt/node-$NODE_VERSION"
  fi
  ln -sfn "/opt/node-$NODE_VERSION" /opt/node

  id the-snug >/dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin the-snug
  install -d -o the-snug -g the-snug -m 700 "$DATA"
  install -d -m 755 /etc/systemd/journald.conf.d
  if [ ! -f /etc/systemd/journald.conf.d/the-snug.conf ]; then
    printf '[Journal]\nSystemMaxUse=100M\nMaxRetentionSec=14day\n' > /etc/systemd/journald.conf.d/the-snug.conf
    systemctl restart systemd-journald
  fi
}

# Puts one release's own settings in place and restarts what changed. Fails if the server does not come up healthy.
activate() {
  local release=$1 files=$1/infra/server host
  [ -f "$release/scripts/serve.ts" ] || die "$release is not a release"
  # shellcheck source=/dev/null
  host=$(. /etc/the-snug.env && printf '%s' "${SNUG_URL#https://}")

  sed "s/SNUG_HOST/$host/" "$files/Caddyfile" > "$WORK/Caddyfile"
  # For a rehearsal away from the real address: certificates Caddy makes itself, for this machine only. GitHub's machines
  # may have a proxy of their own at 127.0.0.2:443, and then nothing can listen on every address at once.
  if [ -f /etc/the-snug.local-certs ]; then sed -i 's/# LOCAL_CERTS/local_certs\n\tskip_install_trust\n\tdefault_bind 127.0.0.1/' "$WORK/Caddyfile"; fi
  caddy validate --adapter caddyfile --config "$WORK/Caddyfile" >"$WORK/caddy.log" 2>&1 || { cat "$WORK/caddy.log" >&2; die 'the Caddy settings are not valid'; }

  install -m 644 "$files/the-snug.service" "$files/the-snug-backup.service" "$files/the-snug-backup.timer" /etc/systemd/system/
  install -m 644 "$files/52the-snug" /etc/apt/apt.conf.d/52the-snug
  ln -sfn "$release" "$APP/current.new"
  mv -T "$APP/current.new" "$APP/current"
  systemd-analyze verify /etc/systemd/system/the-snug.service /etc/systemd/system/the-snug-backup.service /etc/systemd/system/the-snug-backup.timer || say 'Note: systemd had something to say about the units, above'
  systemctl daemon-reload
  systemctl enable --quiet the-snug.service
  systemctl enable --quiet --now the-snug-backup.timer
  systemctl restart the-snug.service

  local ok='' i
  for i in $(seq 1 30); do
    if curl -fsS --max-time 3 -o /dev/null -H "Host: $host" http://127.0.0.1:8080/healthz 2>/dev/null; then ok=$i; break; fi
    sleep 1
  done
  if [ -z "$ok" ]; then
    journalctl -u the-snug.service -n 20 --no-pager >&2 || true
    return 1
  fi

  if ! cmp -s "$WORK/Caddyfile" /etc/caddy/Caddyfile || ! systemctl is-active --quiet caddy; then
    install -m 644 "$WORK/Caddyfile" /etc/caddy/Caddyfile
    systemctl enable --quiet caddy
    systemctl restart caddy || return 1
  fi
}

# In its own process, because bash ignores `set -e` inside anything whose failure is being tested.
switch_to() { bash "$SELF" activate "$1"; }

install_release() {
  local release=$APP/releases/$1 url=$2 before=''
  if ! [[ $1 =~ ^[A-Za-z0-9._-]+$ ]] || ! [ -d "$release" ]; then die "no release called $1"; fi
  [[ $url =~ ^https://[a-z0-9.-]+$ ]] || die 'the address must be https:// and a name'
  chown -R root:root "$release"
  chmod -R u=rwX,go=rX "$release"
  machine
  printf 'SNUG_URL=%s\nSNUG_DATA=%s\nPORT=8080\n' "$url" "$DATA" > /etc/the-snug.env

  if [ -f "$DATA/snug.sqlite" ]; then
    say 'Copying the database first'
    runuser -u the-snug -- env SNUG_DATA="$DATA" /opt/node/bin/node --disable-warning=ExperimentalWarning "$release/scripts/backup.ts" before-update
  fi

  before=$(readlink -f "$APP/current" 2>/dev/null || true)
  if [ ! -d "$before" ] || [ "$before" = "$release" ]; then before=''; fi
  if ! switch_to "$release"; then
    if [ -n "$before" ]; then
      say 'The new version did not start. Going back to the one before.'
      switch_to "$before" || die 'neither version started'
      rm -rf "$release"
      die 'the new version did not start, so the one before is running again'
    fi
    die 'the server did not start'
  fi
  if [ -n "$before" ]; then ln -sfn "$before" "$APP/previous"; fi

  # Keep this release and the one before.
  local d
  for d in "$APP"/releases/*/; do
    d=${d%/}
    if [ "$d" != "$(readlink -f "$APP/current")" ] && [ "$d" != "$(readlink -f "$APP/previous" 2>/dev/null || true)" ]; then rm -rf "$d"; fi
  done
  say "Running $1"
}

rollback() {
  local now before
  now=$(readlink -f "$APP/current")
  before=$(readlink -f "$APP/previous" 2>/dev/null || true)
  if [ ! -d "$before" ] || [ "$before" = "$now" ]; then die 'there is no version before this one'; fi
  switch_to "$before" || die 'that version did not start'
  ln -sfn "$now" "$APP/previous"
  say "Running $(basename "$before")"
}

[ "$(id -u)" = 0 ] || die 'run this as root'
SELF=$(readlink -f "$0")
cd /
if [ "${1:-}" != activate ]; then
  exec 9>/run/the-snug-setup.lock
  flock -n 9 || die 'another update is already running'
fi
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

case "${1:-}" in
  install) [ $# = 3 ] || die 'usage: setup.sh install <release> <https address>'; install_release "$2" "$3" ;;
  rollback) rollback ;;
  activate) activate "$2" ;; # only from switch_to, above
  *) die 'usage: setup.sh install <release> <https address> | rollback' ;;
esac
