#!/usr/bin/env bash
# Practises the whole deployment in a throwaway Kubernetes cluster on this machine: builds the image, installs Traefik
# and the chart, and asks the questions that matter. Touches no real cluster: it uses its own kubeconfig.
#   deploy/rehearse.sh          practise, then delete the cluster
#   deploy/rehearse.sh --keep   leave the cluster running to look around in
#   deploy/rehearse.sh --stop   delete it
# Needs Docker running, kind, kubectl and helm.
set -euo pipefail
cd "$(dirname "$0")/.."

CLUSTER=snug-rehearsal
HOST=cards.example
# The name on the cluster's own certificate, as when a front door outside the cluster holds the public one.
INSIDE=snug.lab.example
PORT=${SNUG_REHEARSE_PORT:-18443}
TRAEFIK_CHART=41.6.0
KUBECONFIG=${TMPDIR:-/tmp}/$CLUSTER.yaml
export KUBECONFIG

for c in docker kind kubectl helm curl openssl; do command -v "$c" >/dev/null || { echo "$c is not installed" >&2; exit 1; }; done
if [ "${1:-}" = --stop ]; then kind delete cluster --name "$CLUSTER"; rm -f "$KUBECONFIG"; exit; fi

passed=0
ok() { passed=$((passed + 1)); printf '  ok    %s\n' "$1"; }
bad() { printf '  WRONG %s\n' "$1" >&2; kubectl -n the-snug get pods,events >&2 || true; kubectl -n the-snug logs deploy/snug --tail=30 >&2 || true; exit 1; }
same() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: got '$2', wanted '$3'"; fi; }
# Asks as the front door would: a connection to the inside name, checked against its certificate, with the public name
# in the request.
CERT=$(mktemp)
ask() { curl -sS --cacert "$CERT" --max-time 10 --resolve "$INSIDE:$PORT:127.0.0.1" "$@"; }
code() { ask -o /dev/null -w '%{http_code}' "$@"; }

echo '1. Build the image'
docker build -q -t the-snug:rehearsal . >/dev/null

echo '2. A cluster of one node'
kind delete cluster --name "$CLUSTER" >/dev/null 2>&1 || true
# Something else on this port would answer in the cluster's place, and make no sense at all.
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then echo "Port $PORT is in use. Pick another: SNUG_REHEARSE_PORT=18444 deploy/rehearse.sh" >&2; exit 1; fi
[ "${1:-}" = --keep ] || trap 'kind delete cluster --name "$CLUSTER" >/dev/null 2>&1; rm -f "$KUBECONFIG"' EXIT
kind create cluster --name "$CLUSTER" --wait 120s --config - >/dev/null 2>&1 <<YAML
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
    extraPortMappings: [{containerPort: 30443, hostPort: $PORT, listenAddress: 127.0.0.1}]
YAML
kind load docker-image the-snug:rehearsal --name "$CLUSTER" >/dev/null 2>&1

echo '3. Traefik'
# It believes X-Forwarded-For from the container network only, which here plays the part of the proxy at the front door.
OUTSIDE=$(docker network inspect kind -f '{{range .IPAM.Config}}{{println .Subnet}}{{end}}' | grep -v : | head -1)
PODS=$(kubectl get nodes -o jsonpath='{.items[0].spec.podCIDR}')
helm repo add traefik https://traefik.github.io/charts --force-update >/dev/null
# Fetched here and handed over, so nothing depends on the cluster being allowed to download from Docker Hub.
IMAGE=docker.io/traefik:$(helm show chart traefik/traefik --version "$TRAEFIK_CHART" | awk '$1 == "appVersion:" { print $2 }')
docker pull -q "$IMAGE" >/dev/null
docker save "$IMAGE" | docker exec -i "$CLUSTER-control-plane" ctr -n k8s.io images import - >/dev/null
helm install traefik traefik/traefik --version "$TRAEFIK_CHART" -n traefik --create-namespace \
  --set service.type=NodePort --set ports.websecure.nodePort=30443 \
  --set service.spec.externalTrafficPolicy=Local \
  --set "ports.websecure.forwardedHeaders.trustedIPs={$OUTSIDE}" >/dev/null
# Kubernetes is asked whether it's up, here and below: Helm's own --wait has sat for five minutes beside a running pod.
kubectl -n traefik rollout status deploy/traefik --timeout=5m >/dev/null ||
  { kubectl -n traefik get pods,events >&2; exit 1; }

echo '4. The Snug'
kubectl create namespace the-snug >/dev/null
# Kubernetes itself then refuses any pod here that runs as root or asks for extra rights.
kubectl label namespace the-snug pod-security.kubernetes.io/enforce=restricted >/dev/null
TMP=$(mktemp -d)
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$INSIDE" -addext "subjectAltName=DNS:$INSIDE" -keyout "$TMP/key" -out "$TMP/crt" 2>/dev/null
kubectl -n the-snug create secret tls the-snug-tls --key "$TMP/key" --cert "$TMP/crt" >/dev/null
cp "$TMP/crt" "$CERT"
rm -rf "$TMP"
kubectl -n the-snug create secret generic relay --from-literal=secret=shared-with-the-relay >/dev/null
install() {
  helm upgrade --install snug deploy/helm/the-snug -n the-snug \
    --set host="$HOST" --set ingress.tls.name="$INSIDE" --set image.repository=the-snug --set image.tag=rehearsal --set image.pullPolicy=Never \
    --set "trustedProxies={$PODS,$OUTSIDE}" --set 'ingress.annotations.traefik\.ingress\.kubernetes\.io/router\.entrypoints=websecure' \
    --set 'voiceChat.stun={stun:stun.example:3478}' --set 'voiceChat.relay.urls={turns:turn.example:443?transport=tcp}' --set voiceChat.relay.existingSecret=relay "$@" >/dev/null
  kubectl -n the-snug rollout status deploy/snug --timeout=3m >/dev/null || bad 'the game did not start'
}
install

echo '5. Ask it things'
for _ in $(seq 1 30); do [ "$(code "https://$INSIDE:$PORT/healthz")" = 200 ] && break; sleep 1; done
# The server knows its address without a port, as it will have in real life.
H="Host: $HOST"
same 'it answers over HTTPS, through Traefik' "$(ask -H "$H" "https://$INSIDE:$PORT/healthz")" '{"ok":true}'
same 'the app is there' "$(code -H "$H" "https://$INSIDE:$PORT/")" 200
same 'there is no test panel' "$(code -H "$H" "https://$INSIDE:$PORT/test")" 404
same 'a stranger is not signed in' "$(code -H "$H" "https://$INSIDE:$PORT/api/me")" 401
same 'any other name gets nothing' "$(code -H 'Host: other.example' "https://$INSIDE:$PORT/")" 404
if grep -qi '^strict-transport-security' <<<"$(ask -H "$H" -D - -o /dev/null "https://$INSIDE:$PORT/")"; then ok 'it knows it is behind HTTPS'; else bad 'it does not know it is behind HTTPS'; fi

# One caller guessing at invites is stopped, and nobody else is: so the caller's own address gets all the way through.
guess() { code -H "$H" -H "X-Forwarded-For: $1" "https://$INSIDE:$PORT/api/invites/guess-$2-xxxxxxxxxxxxxxxxxxxx"; }
for i in $(seq 1 40); do last=$(guess 203.0.113.7 "$i"); done
same 'someone guessing at invites is stopped' "$last" 429
same 'and nobody else is' "$(guess 203.0.113.8 1)" 404

link=$(kubectl -n the-snug exec deploy/snug -- cat /data/owner-link)
case $link in "https://$HOST/#/join/"*) ok 'the owner link is waiting' ;; *) bad 'there is no owner link' ;; esac
sat=$(ask -c - -o /dev/null -H "$H" -H "Origin: https://$HOST" -H 'Content-Type: application/json' -d '{"device":"iPhone","name":"Pat"}' "https://$INSIDE:$PORT/api/invites/${link##*/}/sit" | awk '$6 == "snug" { print $7 }')
[ -n "$sat" ] || bad 'the owner could not sit down'
me() { code -H "$H" -H "Cookie: snug=$sat" "https://$INSIDE:$PORT/api/me"; }
same 'the owner sits down' "$(me)" 200
tell() { ask -H "$H" -H "Cookie: snug=$sat" -H "Origin: https://$HOST" -H 'Content-Type: application/json' -d "$2" "https://$INSIDE:$PORT/api/groups$1"; }
group=$(tell '' '{"name":"Family"}' | sed -E 's/.*"id":"([^"]+)".*/\1/')
tell "/$group" '{"talk":true}' >/dev/null
help=$(tell "/$group/talk" '{"join":true}')
case $help in *shared-with-the-relay*) bad 'a phone was told the secret of the relay' ;; esac
case $help in *'"stun:stun.example:3478"'*'"turns:turn.example:443?transport=tcp"'*'"credential":'*) ok 'a phone joining a voice chat is told what can help it' ;; *) bad "a phone joining a voice chat was told: $help" ;; esac
# A WebSocket through Traefik: 101 is "yes, stay connected". curl then waits, so give it two seconds.
up=$( (ask --http1.1 --max-time 2 -D - -o /dev/null -H "$H" -H "Origin: https://$HOST" -H "Cookie: snug=$sat" -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlLXNudWctc2l4dGVlbg==' "https://$INSIDE:$PORT/live" 2>/dev/null || true) | awk 'NR == 1 { print $2 }')
same 'live moves get through' "$up" 101

kubectl -n the-snug delete pod -l app.kubernetes.io/component=server --wait >/dev/null
kubectl -n the-snug rollout status deploy/snug --timeout=90s >/dev/null
for _ in $(seq 1 30); do [ "$(me)" = 200 ] && break; sleep 1; done
same 'the owner is still signed in after the pod is replaced' "$(me)" 200

kubectl -n the-snug create job --from=cronjob/snug-backup backup-now >/dev/null
kubectl -n the-snug wait --for=condition=complete job/backup-now --timeout=90s >/dev/null || bad 'the nightly copy failed'
copy=$(kubectl -n the-snug exec deploy/snug -- sh -c 'ls /data/backups')
case $copy in snug-*.sqlite) ok 'the nightly copy works' ;; *) bad "the nightly copy left: $copy" ;; esac

copy_file=$(mktemp)
kubectl -n the-snug exec deploy/snug -- cat "/data/backups/$copy" >"$copy_file"
deploy/restore.sh "$copy_file" </dev/null >/dev/null 2>&1 || bad 'putting the copy back failed'
rm -f "$copy_file"
kubectl -n the-snug rollout status deploy/snug --timeout=90s >/dev/null
for _ in $(seq 1 30); do [ "$(me)" = 200 ] && break; sleep 1; done
same 'the copy goes back, and the owner is in it' "$(me)" 200

helm uninstall snug -n the-snug --wait >/dev/null
same 'uninstalling keeps the database' "$(kubectl -n the-snug get pvc snug-data -o jsonpath='{.status.phase}')" Bound
install --set storage.existingClaim=snug-data
for _ in $(seq 1 30); do [ "$(me)" = 200 ] && break; sleep 1; done
same 'and installing again finds it' "$(me)" 200

printf '\nAll %d checks passed.\n' "$passed"
if [ "${1:-}" = --keep ]; then printf 'Look around:  export KUBECONFIG=%s\nWhen done:    deploy/rehearse.sh --stop\n' "$KUBECONFIG"; fi
