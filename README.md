<p align="center">
  <a href="https://thegeekwiththepeak.com"><img src="docs/images/geek-with-the-peak.png" width="300" alt="The Geek with the Peak" /></a>
</p>

<h1 align="center"><img src="apps/web/public/icon-192.png" width="56" alt="" /><br />The Snug</h1>

<p align="center">
  <strong>A private card room for family and friends, running on a shelf of Raspberry Pis.</strong><br />
  No adverts. No tracking. No strangers. Nothing to buy.
</p>

<p align="center">
  <img src="docs/images/screen-table.png" width="230" alt="Twenty-Five being played on a phone" />
  <img src="docs/images/screen-games.png" width="230" alt="Choosing one of the games" />
  <img src="docs/images/screen-invite.png" width="230" alt="An invite, with a countdown" />
</p>

A snug is the small room in an Irish pub where you could play cards in peace. This one lets a family in two countries
sit at the same table, with a dealer who has opinions.

> [!IMPORTANT]
> Messages are encrypted on their way to the server, but **not end to end**. Whoever runs the server could read them.
> Tell the people you invite.

**Jump to:** [Try it](#try-it-in-two-minutes) · [Architecture](#architecture) · [Kubernetes](#how-it-runs-on-kubernetes) ·
[Running it](#looking-after-it) · [Fork it](#make-it-your-own) · [All the docs](#all-the-docs)

## What you get

- **Fourteen games:** Twenty-Five, Forty-Five, One Hundred and Ten, Gin Rummy, Rummy, Shithead, Switch, Pontoon, Texas
  Hold'em (chips, never money), Chase the Ace, Go Fish, Old Maid, Who Am I? and Solitaire.
- **Real people or the computer.** With two or more people it's people only. On your own, the computer plays.
- **Live or over a few days,** with reminders that wait for each player's own morning.
- **Invites by name.** A link works once, for four minutes or a week, and the organiser still lets each person in.
- **Groups of their own.** Anyone who's been let in can start a group and invite people to it. Whoever runs the server can see
  who's in each group, remove anyone and close any group, but can't read the chat of groups they're not in.
  An organiser can hand their group to someone else, or close it.
- **A chat you can tidy.** Change or delete what you said. An organiser can delete anything in their group's chat.
- **Voice chat, if a group wants it.** Talk while you play, like a phone call. It's off until the organiser turns it on, every
  microphone starts off, and nothing is recorded: the sound goes from phone to phone, not through the server.
- **A coach** who explains each game aloud, with pictures of the cards, and a **"Why?"** button for a refused card or a lost trick.
- **A quick guide** behind the **?** button in every game: winning hands, special cards, and in the Twenty-Five family what
  beats what with this deal's trumps. It opens over the table, so nobody loses their place.
- **Made for older eyes:** big cards, big buttons, plain words, one screen with no scrolling in play.

## Try it in two minutes

You need [Node](https://nodejs.org) 22.18 or newer.

```sh
npm ci
npm start
```

It prints a link and a QR code for phones on the same Wi-Fi. The first time, it also prints a **one-time owner link**: open
it on your own phone and tap **Sit down**. The page at `http://localhost:8080/test` makes pretend players, so you can try a
full table alone. It opens on this computer only.

## Architecture

One small server, one database file, and an app in the browser. There's no app store, no cloud service and no AI in the
rules: one plain list of legal moves drives the buttons, the computer players and the server's checks.

```mermaid
flowchart LR
    subgraph browser["Phone or tablet"]
        web["<b>apps/web</b><br/>React app"]
        solo["Playing alone:<br/>the whole game runs here"]
    end
    subgraph server["One Node process"]
        local["<b>apps/server/src/local</b><br/>web server, live channel,<br/>SQLite, timers"]
        core["<b>apps/server/src/core</b><br/>people, groups, invites,<br/>chat, games"]
        dealer["<b>packages/dealer</b><br/>the dealer's words"]
        engine["<b>packages/engine</b><br/>rules, scoring,<br/>computer players"]
    end
    db[("snug.sqlite")]
    web -- "HTTPS: a move" --> local
    local -- "WebSocket: what you may see" --> web
    local --> core
    core --> dealer
    core --> engine
    local --> db
    web --- solo
    solo -. "same code, in the page" .-> engine
    other["Another phone"] <-. "voice chat" .-> web
```

### What happens when someone plays a card

```mermaid
sequenceDiagram
    autonumber
    participant M as Mary's phone
    participant S as Server
    participant E as Rules engine
    participant D as Database
    participant P as Pat's phone
    M->>S: play the 5 of trumps, at step 42
    S->>S: Is it her seat? Is 42 still the latest step?
    S->>E: is this one of the legal moves?
    E-->>S: yes, and here is the new state
    S->>D: save it, unless something else got there first
    par to each player, only what that seat may see
        S-->>M: her new table
        S-->>P: his new table
    end
```

- **Nobody can peek.** Game state leaves the engine through one function, `view(state, seat)`. It never contains another
  player's hand or the undealt cards. Computer players get the same view a person would.
- **A double tap does nothing,** because each move names the step it was made at.
- **A lost connection loses nothing.** Each move is saved before anyone hears of it.
- **Groups stay apart.** To anyone outside a group, everything about it answers "not found".
- **The server never hears a voice chat.** It introduces the phones, and the sound goes
  [from phone to phone](docs/kubernetes/architecture.md#voice-chat-phone-to-phone), encrypted, without it.

More in [How the code fits together](docs/decisions/0000-how-the-code-fits-together.md).

## How it runs on Kubernetes

<p align="center">
  <img src="docs/images/pi-cluster.jpg" width="620" alt="A stack of Raspberry Pi boards in a clear case on a bookshelf, with network cables, and a small Jetson computer with a camera beside it" /><br />
  <em>The whole data centre. The card room lives in that stack.</em>
</p>

| Node | What it is | Job |
|---|---|---|
| `kube-cp-01` | Raspberry Pi 4, 4 GB | Control plane |
| `kube-pi4-01` | Raspberry Pi 4, 4 GB | Worker. **The Snug runs here** |
| `kube-pi3-01` to `03` | Raspberry Pi 3, 1 GB each | Workers |
| `kube-jetson-01` | NVIDIA Jetson, 4 GB (the clear box with the camera) | Worker with a GPU, for other projects |

The cluster is Kubernetes 1.35 on arm64, looked after with Spectro Cloud Palette. The Snug asks for very little: a
twentieth of a processor and 128 MB of memory.

### From a phone to the Pi

```mermaid
flowchart TB
    phone["📱 A phone, anywhere"]
    dns["Public DNS<br/>Route 53"]
    subgraph home["Home"]
        router["Router<br/>forwards port 443 and nothing else"]
        edge["Front door VM<br/>Traefik + CrowdSec"]
        subgraph k8s["Kubernetes cluster"]
            lb["Traefik ingress<br/>on an address from MetalLB"]
            subgraph ns["namespace: the-snug"]
                pod["Pod: snug<br/>one, never two"]
                pvc[("Volume: snug-data<br/>snug.sqlite + 7 nightly copies")]
                job["CronJob: snug-backup<br/>03:30"]
            end
            cm["cert-manager"]
        end
    end
    phone -. "where is it?" .-> dns
    phone == "HTTPS" ==> router ==> edge == "HTTPS again" ==> lb == "HTTP" ==> pod
    pod --- pvc
    job --- pvc
    cm -. "certificate" .-> lb
```

The [architecture guide](docs/kubernetes/architecture.md) follows this hop by hop: north-south and east-west traffic, the
two certificates, the DNS, and which hop to suspect when something breaks.

### What the Helm chart installs

| Object | Why it's there |
|---|---|
| **Deployment** | One pod. The database is one file and the list of who's connected is in memory, so a second would be a second card room |
| **Service, Ingress** | A fixed name for the pod, and the rule that sends your address to it |
| **PersistentVolumeClaim** | The database. It survives a new pod, an upgrade and even an uninstall |
| **CronJob** | A copy of the database each night, the last seven kept |
| **NetworkPolicy** | In from Traefik only, out to nowhere. Needs a network that enforces it: Calico and Cilium do, plain Flannel doesn't |

The pod runs as an ordinary user with no name, on a read-only disk, with no key to the Kubernetes API.

### How a new version gets there

```mermaid
flowchart LR
    a["Tests pass"] --> b["Build the image<br/>for arm64"] --> c["Scan it for<br/>secrets and holes"] --> d["Push to a<br/>private registry"]
    d --> e["Copy the<br/>database"] --> f["helm upgrade"] --> g["New pod starts,<br/>/healthz answers"]
    g -. "if it's wrong" .-> h["helm rollback"]
```

It's done by hand, with one new tag for each build. No pipeline holds a key to the cluster.

```sh
TAG=$(date +%Y-%m-%d)-1
IMAGE=ghcr.io/YOUR-GITHUB-NAME/the-snug
docker build --platform linux/arm64 -t $IMAGE:$TAG .
trivy image --scanners secret,vuln --severity HIGH,CRITICAL $IMAGE:$TAG
docker push $IMAGE:$TAG

# Put the new tag in my-values.yaml, then:
kubectl -n the-snug create job --from=cronjob/snug-backup before-$TAG
kubectl -n the-snug wait --for=condition=complete job/before-$TAG --timeout=2m
helm upgrade snug deploy/helm/the-snug -n the-snug -f deploy/helm/the-snug/my-values.yaml
kubectl -n the-snug rollout status deploy/snug
```

The game is away for up to half a minute, and everyone's app reconnects by itself. First time? The
[tutorial](docs/kubernetes/tutorial.md) goes from nothing to a working card room, starting with a practice cluster on your
own computer.

## Looking after it

| To | Run |
|---|---|
| See how it is | `kubectl -n the-snug get pods,pvc,certificate` |
| Read what the server says | `kubectl -n the-snug logs deploy/snug` |
| Go back to the last version | `helm -n the-snug rollback snug` |
| Copy the database now | `kubectl -n the-snug create job --from=cronjob/snug-backup copy-now` |
| Put a copy back | `deploy/restore.sh COPY.sqlite` |
| Practise the whole thing safely | `deploy/rehearse.sh` |
| Remove it, keeping the database | `helm -n the-snug uninstall snug` |

The nightly copies sit on the same disk as the database. They undo a mistake, not a dead disk, so
[bring one somewhere else](docs/kubernetes/tutorial.md#living-with-it) now and then.

No cluster? [Run it on one small AWS server](docs/run-your-own.md) instead, for about $7 a month.

## Make it your own

**[Fork it, step by step](docs/make-it-your-own.md)** covers your name and icon, your address, the coach's voice and going
live. In short:

1. Fork, `npm ci`, `npm run check`, `npm start`.
2. Put your own name and pictures in `apps/web/src/ui/Brand.tsx` and `apps/web/brand/`, then run
   `node scripts/make-icons.ts`.
3. Copy `deploy/helm/the-snug/my-values.example.yaml` to `my-values.yaml` and fill it in. Git ignores it.
4. Follow the [Kubernetes tutorial](docs/kubernetes/tutorial.md), or [the AWS one](docs/run-your-own.md).

## Working on it

```sh
npm run check       # types, unit tests and the web build
npm run e2e         # browser tests (first: npx playwright install chromium)
npm run test:long   # thousands of whole games, after a rules change
npm run build:solo --workspace=@snug/web   # one HTML file for playing alone, no server
```

| Path | What's in it |
|---|---|
| `packages/engine` | Cards, rules, scoring and computer players. Pure functions |
| `packages/dealer`, `packages/messages` | The dealer's words, and what a chat message is |
| `apps/server`, `apps/web` | The server and the app |
| `deploy` | The Helm chart, the rehearsal and the restore script |
| `infra` | The small AWS server, in Terraform |

Start with [How the code fits together](docs/decisions/0000-how-the-code-fits-together.md) and [AGENTS.md](AGENTS.md),
which has the house rules for people and agents alike. Found a hole? See [SECURITY.md](SECURITY.md).

## All the docs

| Read | For |
|---|---|
| [Make it your own](docs/make-it-your-own.md) | Forking it |
| [Kubernetes tutorial](docs/kubernetes/tutorial.md) | Putting it on a cluster, from nothing |
| [Kubernetes architecture](docs/kubernetes/architecture.md) | Traffic, certificates and DNS, with pictures |
| [Run it on AWS](docs/run-your-own.md) and [why it's built so](infra/README.md) | One small server instead |
| [How the code fits together](docs/decisions/0000-how-the-code-fits-together.md) | Changing the code |

## Licence

The code and the docs are under the [MIT licence](LICENSE): use them, change them, share them. **The Geek with the Peak name, logo,
cap and icon are not included.** Swap in your own, as [the forking guide](docs/make-it-your-own.md) shows.

<p align="center"><sub>Dealt by <a href="https://thegeekwiththepeak.com">Geek with the Peak</a> ♠</sub></p>
