# Put The Snug on your own Kubernetes cluster

You'll build the game into a container, practise in a throwaway cluster on your Mac, then run it on a Raspberry Pi with
Helm and open it to the family at <https://cards.example.com>. Each part says what to type, what you should see, and why.

The [architecture guide](architecture.md) has the pictures: how traffic flows and how DNS works.

**You need:** Docker, `kubectl`, `helm`, `kind`, `trivy` and GitHub's `gh` on your Mac (`sqlite3` is there already); a cluster with an ingress controller (Traefik here),
cert-manager and a StorageClass; and a way in from the internet on port 443.

## The words, in one minute

| Word | What it is |
|---|---|
| **Image** | The app and everything it needs, packed in one file. Never changes once built |
| **Container** | An image, running |
| **Pod** | One or more containers Kubernetes runs together, with its own address. Thrown away and replaced freely |
| **Deployment** | "Keep one of these pods running." Replaces it if it dies |
| **Service** | A fixed name for pods that come and go |
| **Ingress** | "Requests for this name go to that Service." Traefik reads it and does it |
| **PersistentVolumeClaim** | "I need 2 GB of disk that outlives the pod" |
| **Secret** | A small locked box: a certificate, a password |
| **Namespace** | A folder for all of the above |
| **Chart** | Templates for all of the above, with blanks. **Helm** fills in the blanks from your **values** and sends the result |
| **Release** | One installed copy of a chart. Ours is called `snug` |

You describe what you want; Kubernetes keeps comparing that with what is, and fixes the difference. That's the whole idea.

## Part 1. Practise on your Mac

Nothing here touches your real cluster.

```sh
cd ~/the-snug
deploy/rehearse.sh --keep
```

The first run downloads a lot, so give it 10 to 20 minutes. It builds the image, starts a one-node cluster inside Docker
(*kind*, "Kubernetes in Docker"), installs Traefik and the game, then checks what matters: HTTPS, live moves, sign-in, a
guesser being stopped, and the database surviving a new pod and even an uninstall. It ends with `All … checks passed`.

Now look around. The first line points `kubectl` at the practice cluster, in this Terminal window only:

```sh
export KUBECONFIG=${TMPDIR:-/tmp}/snug-rehearsal.yaml
kubectl -n the-snug get pods,services,ingress,pvc
```

Try these and watch what happens:

1. **Kill the pod.** Kubernetes makes another, with a new name and address, within seconds:

   ```sh
   kubectl -n the-snug delete pod -l app.kubernetes.io/component=server
   kubectl -n the-snug get pods -o wide --watch      # Ctrl-C to stop
   ```

2. **Find the pod behind the Service:** `kubectl -n the-snug get endpointslices`

3. **See what Helm really sent:** `helm -n the-snug get manifest snug | less`. No magic, just the templates in
   `deploy/helm/the-snug/templates` with the blanks filled in.

4. **Ask the cluster's DNS a question,** from a throwaway pod:

   ```sh
   kubectl run ask --rm -it --restart=Never --image=busybox:1.37 -- nslookup snug.the-snug.svc.cluster.local
   ```

5. **See a NetworkPolicy work.** Ask the same from inside the game's own pod. It gets no answer, because the chart lets
   that pod call nobody, not even the DNS server:

   ```sh
   kubectl -n the-snug exec deploy/snug -- nslookup snug.the-snug.svc.cluster.local
   ```

   kind's network enforces policies. Plain Flannel, common on Pi clusters, does not.

Tidy up, and point this window back at your real cluster:

```sh
deploy/rehearse.sh --stop
unset KUBECONFIG
```

## Part 2. Build the image and put it in a registry

A Pi can't reach into your Mac, so the image goes to a **registry**, a library of images. This uses GitHub's.

> **Keep it private.** The image contains the coach's voice, which is a real person's. GitHub makes new images private;
> step 4 checks.

1. **Let Docker push.** Your GitHub login needs permission to write packages, once:

   ```sh
   gh auth refresh -s write:packages
   gh auth token | docker login ghcr.io -u YOUR-GITHUB-NAME --password-stdin
   ```

2. **Build it for a Pi.** `arm64` is the Pi's kind of processor; most Macs share it. Use a new tag every time: a node that
   already has a tag never asks for it again.

   ```sh
   cd ~/the-snug
   TAG=$(date +%Y-%m-%d)-1
   IMAGE=ghcr.io/YOUR-GITHUB-NAME/the-snug
   docker build --platform linux/arm64 -t $IMAGE:$TAG .
   ```

3. **Look inside before it leaves your Mac.** `.dockerignore` starts from nothing and names what may go in, so there
   should be no surprises. Check anyway. The first command should list only app files; the second should find no secrets
   and nothing `CRITICAL`.

   ```sh
   docker run --rm $IMAGE:$TAG find /app /data -type f -not -path '*/voice/*' -not -path '*/node_modules/*'
   trivy image --scanners secret,vuln --severity HIGH,CRITICAL $IMAGE:$TAG
   ```

4. **Send it,** then check a stranger can't have it. The last command must be refused:

   ```sh
   docker push $IMAGE:$TAG
   curl -s -o /dev/null -w '%{http_code}\n' "https://ghcr.io/token?scope=repository:YOUR-GITHUB-NAME/the-snug:pull"
   ```

   You want `401` or `403`. `200` can mean it's public: open the package on GitHub, then **Package settings**.

## Part 3. Install it on the Pi

1. **Check you're talking to the right cluster.** Always do this first.

   ```sh
   kubectl config current-context
   kubectl get nodes
   ```

2. **Make a namespace,** and have Kubernetes refuse anything in it that runs as root:

   ```sh
   kubectl create namespace the-snug
   kubectl label namespace the-snug pod-security.kubernetes.io/enforce=restricted
   ```

3. **Give the cluster a key to the registry.** On GitHub, make a *classic* token with only `read:packages`
   (**Settings → Developer settings → Personal access tokens**). Paste it when asked; it isn't shown or kept in your
   shell's history. (The `read` line is for zsh, the Mac's usual shell.)

   ```sh
   read -rs 'TOKEN?Paste the token, then Return: '; echo
   kubectl -n the-snug create secret docker-registry ghcr \
     --docker-server=ghcr.io --docker-username=YOUR-GITHUB-NAME --docker-password="$TOKEN"
   unset TOKEN
   ```

4. **Write your values.** Copy the example and fill in your own. Git ignores the copy, since it holds addresses at home.

   ```sh
   cd ~/the-snug/deploy/helm/the-snug
   cp -n my-values.example.yaml my-values.yaml
   open -e my-values.yaml
   ```

   - `image.tag`: the tag you just pushed.
   - `trustedProxies`: the pod network and your front door. To find the first:
     `kubectl get nodes -o jsonpath='{.items[*].spec.podCIDR}'`. If you see `10.244.0.0/24 10.244.1.0/24`, use
     `10.244.0.0/16`.
   - `ingress.tls.name`: with a front door, a name in a domain cert-manager can prove. Without one, leave it empty.

5. **See what would happen,** then do it:

   ```sh
   cd ~/the-snug
   helm upgrade --install snug deploy/helm/the-snug -n the-snug -f deploy/helm/the-snug/my-values.yaml --dry-run=server | less
   helm upgrade --install snug deploy/helm/the-snug -n the-snug -f deploy/helm/the-snug/my-values.yaml --wait --timeout 10m
   ```

   `upgrade --install` means "make it so, whether or not it's there already". The first pull is slow on a Pi.

6. **Check it.** You want the pod `1/1 Running`, the claim `Bound` and the certificate `READY True`, which can take a few
   minutes:

   ```sh
   kubectl -n the-snug get pods,pvc,certificate -o wide
   kubectl -n the-snug logs deploy/snug
   ```

7. **Knock on the cluster's door from your Mac,** as the front door will. Put in the inside name and Traefik's address
   (`kubectl -n traefik get service traefik`):

   ```sh
   INSIDE=snug.lab.example.com; LB=192.168.1.20
   curl --resolve $INSIDE:443:$LB -H 'Host: cards.example.com' https://$INSIDE/healthz
   ```

   `{"ok":true}` means everything inside the house works. There's no `-k`, so the certificate was checked too.

## Part 4. Open the front door

In this order. Each step needs the one before.

1. **DNS.** One A record: `cards.example.com` → your home's public address, TTL 300. Check:

   ```sh
   dig +short cards.example.com
   ```

2. **The front door.** Add a route for the name: to the cluster's Traefik over HTTPS, checking for the inside name, with a
   certificate of its own. If yours is Traefik too, it looks like this:

   ```yaml
   # In its main configuration
   certificatesResolvers:
     own:
       acme: {email: you@example.com, storage: /var/lib/traefik/acme-own.json, tlsChallenge: {}}

   # In its routes
   http:
     routers:
       snug: {rule: "Host(`cards.example.com`)", entryPoints: [websecure], service: snug, tls: {certResolver: own}}
     services:
       snug:
         loadBalancer:
           serversTransport: snug
           servers: [{url: "https://192.168.1.20"}]
           healthCheck: {path: /healthz, hostname: cards.example.com}
     serversTransports:
       snug: {serverName: snug.lab.example.com}
   ```

   DNS has to come first, because Let's Encrypt calls the name to check it's yours. If it fails, wait and read the log
   before trying again: five failures in an hour and it stops listening for a while.

3. **Try it from outside.** Turn the Wi-Fi off on your phone and open <https://cards.example.com>.

## Part 5. Sit down

Until somebody owns the server, a one-time link is waiting on the volume. **Open it straight away**: whoever does first
owns the server.

```sh
kubectl -n the-snug exec deploy/snug -- cat /data/owner-link
```

Send it to your own phone, open it in Safari or Chrome and tap **Sit down**. Then make a group and invite people from
**People**. Each link works once, for four minutes or a week, and you let each person in.

## Voice chat between homes

People in a group can talk while they play once its organiser ticks **Voice chat** in the group's settings. On the same Wi-Fi
that's all it takes. Phones in different homes need a *STUN* server, which tells each one the address the internet sees it at.
Name one in your values, as `my-values.example.yaml` does, and run the `helm upgrade` line again:

```yaml
voiceChat:
  stun: ["stun:stun.cloudflare.com:3478"]
```

Some mobile networks need a relay as well. [How it works, and what each of them learns](architecture.md#voice-chat-phone-to-phone).

## Living with it

**A new version.** Build and push with a new tag, change `image.tag`, and run the same `helm upgrade` line. The game is
away for up to half a minute, and everyone's app reconnects by itself.

**Go back.**

```sh
helm -n the-snug history snug
helm -n the-snug rollback snug            # to the one before
```

This brings back the old program, not old data.

**Copies.** One is made each night, and the last seven are kept, on the same disk as the database. To make one now and
bring it to your Mac, which you should do every so often:

```sh
JOB=copy-$(date +%H%M%S)
kubectl -n the-snug create job --from=cronjob/snug-backup $JOB
kubectl -n the-snug wait --for=condition=complete job/$JOB --timeout=2m
FILE=snug-$(date -u +%F).sqlite
kubectl -n the-snug exec deploy/snug -- cat /data/backups/$FILE > ~/Documents/$FILE
sqlite3 ~/Documents/$FILE 'pragma integrity_check'      # should print: ok
```

The copy holds everybody's messages, so treat it as private.

**Put a copy back.** This stops the game, sends the file, checks it arrived whole, swaps it in and starts the game again.
The old database stays on the volume beside it.

```sh
deploy/restore.sh ~/Documents/$FILE
```

**Take it away.** `helm -n the-snug uninstall snug` removes everything except the database. To
bring the game back with it, put `storage: {existingClaim: snug-data}` in your values and run the `helm upgrade` line
again. To delete the database as well, for good: `kubectl -n the-snug delete pvc snug-data`.

## When it goes wrong

`kubectl -n the-snug describe pod -l app.kubernetes.io/component=server` and read **Events**, at the bottom.

| You see | It means |
|---|---|
| `ImagePullBackOff` | Wrong tag, or the registry key is missing or has expired |
| `exec format error` | The image was built for another processor. Add `--platform linux/arm64` |
| `Pending`, "unbound … PersistentVolumeClaims" | No StorageClass, or its node is full or away |
| `CrashLoopBackOff` | It starts and stops. `kubectl -n the-snug logs deploy/snug --previous` says why |
| `Evicted`, "DiskPressure" | The node's disk filled up, so Kubernetes threw pods off it. Free some space there |
| Certificate `READY False` | `kubectl -n the-snug describe challenges` |
| Pod is fine, the site isn't | [Which hop?](architecture.md#if-something-breaks-which-hop) |
