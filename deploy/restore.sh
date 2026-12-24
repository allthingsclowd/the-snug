#!/usr/bin/env bash
# Puts a copy of the database back into the cluster kubectl is pointing at.
#   deploy/restore.sh FILE [namespace] [release]      (the-snug and snug if not given)
# The game stops first and starts again after. What was there stays on the volume as before-restore-<time>.sqlite.
# Nothing is swapped until the copy has arrived whole: a copy into a pod can stop short without saying so.
set -euo pipefail
FILE=${1:?Usage: deploy/restore.sh FILE [namespace] [release]}
NS=${2:-the-snug}
RELEASE=${3:-snug}
k() { kubectl -n "$NS" "$@"; }

[ "$(head -c 15 "$FILE")" = 'SQLite format 3' ] || { echo "$FILE is not a database" >&2; exit 1; }
want=$(shasum -a 256 <"$FILE" | cut -d' ' -f1)
image=$(k get deploy "$RELEASE" -o jsonpath='{.spec.template.spec.containers[0].image}')
pull=$(k get deploy "$RELEASE" -o jsonpath='{.spec.template.spec.containers[0].imagePullPolicy}')
secrets=$(k get deploy "$RELEASE" -o jsonpath='{.spec.template.spec.imagePullSecrets}')
claim=$(k get deploy "$RELEASE" -o jsonpath='{.spec.template.spec.volumes[?(@.name=="data")].persistentVolumeClaim.claimName}')

if [ -t 0 ]; then
  printf 'Replace the database of %s in %s, on %s? Type yes: ' "$RELEASE" "$NS" "$(kubectl config current-context)"
  read -r answer
  [ "$answer" = yes ] || { echo 'Nothing changed.'; exit 1; }
fi

echo 'Stopping the game'
trap 'k delete pod restore --ignore-not-found --now >/dev/null; k scale "deploy/$RELEASE" --replicas=1 >/dev/null; echo "The game is starting again"' EXIT
k scale "deploy/$RELEASE" --replicas=0 >/dev/null
k wait --for=delete pod -l "app.kubernetes.io/instance=$RELEASE,app.kubernetes.io/component=server" --timeout=90s >/dev/null

# A small pod to hold the volume meanwhile: the game's own image, doing nothing, with the same few rights.
k apply -f - >/dev/null <<YAML
apiVersion: v1
kind: Pod
metadata: {name: restore}
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  imagePullSecrets: ${secrets:-[]}
  securityContext: {runAsNonRoot: true, runAsUser: 10001, runAsGroup: 10001, fsGroup: 10001, seccompProfile: {type: RuntimeDefault}}
  containers:
    - name: restore
      image: $image
      imagePullPolicy: $pull
      command: [sleep, "3600"]
      volumeMounts: [{name: data, mountPath: /data}]
      securityContext: {allowPrivilegeEscalation: false, readOnlyRootFilesystem: true, capabilities: {drop: [ALL]}}
  volumes: [{name: data, persistentVolumeClaim: {claimName: $claim}}]
YAML
k wait --for=condition=ready pod/restore --timeout=5m >/dev/null

echo 'Sending the copy'
got=
for _ in 1 2 3; do
  k exec -i restore -- sh -c 'cat > /data/incoming.sqlite' <"$FILE"
  got=$(k exec restore -- sha256sum /data/incoming.sqlite | cut -d' ' -f1)
  [ "$got" = "$want" ] && break
done
[ "$got" = "$want" ] || { echo 'The copy did not arrive whole. The database is as it was.' >&2; exit 1; }

# The -wal file is part of the old database: it goes with it, never with the new one.
# shellcheck disable=SC2016  # the pod's shell fills these in, not this one
k exec restore -- sh -ec '
  cd /data; old=before-restore-$(date +%Y%m%d%H%M%S).sqlite
  for end in "" -wal -shm; do [ ! -e "snug.sqlite$end" ] || mv "snug.sqlite$end" "$old$end"; done
  mv incoming.sqlite snug.sqlite; echo "The old one is /data/$old"'
