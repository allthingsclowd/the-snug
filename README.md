<p align="center">
  <a href="https://thegeekwiththepeak.com"><img src="docs/images/the-snug.jpg" alt="The Snug, by the Geek with the Peak, beside a card table in a small pub room: a lamp, six mugs of tea, a hand of cards, and snow at the window. Visit thegeekwiththepeak.com" /></a>
</p>

<h1 align="center">The Snug</h1>

<p align="center">
  <strong>Family card games, for families who aren't in the same room.</strong><br />
  Live, online, up to ten at a table. No adverts. No tracking. No strangers. Nothing to buy.
</p>

<p align="center">
  <img src="docs/images/screen-family.png" width="31%" alt="Five people at one table of Twenty-Five, each on their own phone" />
  <img src="docs/images/screen-guide.png" width="31%" alt="The quick guide to Texas Hold'em, with winning hands drawn in cards" />
  <img src="docs/images/screen-voice.png" width="31%" alt="Five people in a voice chat, one of them talking" />
</p>

A snug is the small room in an Irish pub where you could play cards in peace. This one lets a family in two countries
sit at the same table, with a dealer who has opinions.

**Jump to:** [The whole family](#the-whole-family-live-at-one-table) · [Fork it](#fork-it-for-your-own-folks) ·
[Everyone's welcome](#everyones-welcome) · [Architecture](#architecture) · [Kubernetes](#how-it-runs-on-kubernetes) ·
[All the docs](#all-the-docs)

## A Christmas present for my dad

My dad is 85 and lives in Ireland. I'm in the UK, and this is how we keep in touch.

His phone wasn't helping. It's an Android, and it had collected spyware and pop-ups the way a good coat collects dog hair.
You know the sort of thing: a "free" card game with nine adverts, a torch that wants your contacts, a miracle cure for your
knees. None of it was his fault. Somebody gets paid each time a trusting person taps the big green button, and we can do
better than that.

I could have written a stern letter. I built him a card room instead: his own family round the table, cards big enough to
read, and nobody selling anything.

<p align="center">
  <img src="docs/images/trailer-adverts.jpg" width="31%" alt="Nine pop-up adverts in a heap, and the words: without closing nine adverts first" />
  <img src="docs/images/trailer-tea.jpg" width="31%" alt="A hand in a red woolly sleeve holding up a mug: hold my tea" />
  <img src="docs/images/trailer-dad.jpg" width="31%" alt="A laughing grandad in a paper crown, by the fire with his phone. Happy Christmas, Dad. His answer: your turn, son" /><br />
  <sub>From the trailer, coming soon to a phone near you. The adverts are made up, but only just. Every painting on this page
  is AI slop, the one at the top included. The trailer owns up to it on every frame.</sub>
</p>

**Do your own folks a favour: next time you're home, have a look at their phones.** If they never grew up with computers,
you may get a surprise. Put the kettle on, bin any app that none of you recognise, and let
[Google's own clean-up steps](https://support.google.com/chrome/answer/2765944?hl=en-GB&co=GENIE.Platform%3DAndroid) do the
rest. Then deal them in.

Happy Christmas, Dad. Your turn.

## The whole family, live, at one table

Everyone plays on their own phone, from their own kitchen, at the same table at the same moment.

<p align="center">
  <img src="docs/images/trailer-kitchens.jpg" width="31%" alt="One game of Twenty-Five on five phones, from five different kitchens" />
  <img src="docs/images/trailer-sea.jpg" width="31%" alt="A map with a card flying over the Irish Sea, from me to Dad: there's a whole sea between us" />
  <img src="docs/images/trailer-voice.jpg" width="31%" alt="A voice chat with shouts of ha ha, my trick, and is that the kettle: so I can hear him enjoying it" />
</p>

- **Real people, not robots.** With two or more of you, it's people only. If somebody has to go, the computer can mind their
  cards till they're back. On your own, it'll give you a game.
- **Voice chat, if you want it,** for up to eight. Talk while you play, like a phone call, and hear the groans. It's off until
  the organiser turns it on, every microphone starts off, and nothing is recorded: the sound goes from phone to phone, not
  through the server. Between one home and another, it needs
  [a setting switched on](docs/kubernetes/architecture.md#voice-chat-phone-to-phone).
- **Phone or iPad, or both.** Start a game on one and carry on with the other, in the middle of a hand if you like. The iPad
  scans a code, the phone asks "Is this your iPad?", and that's the lot. If your dad is a sea away, you can start it for him
  and send the link. Solitaire and games against the computer come along too.
- **Tonight, or all week.** Play live, or let a game run over a few days: it waits, and shows whose go it is.
- **Your own rules.** Every family plays it differently, so each group picks its house rules, game by game.
- **No strangers.** You invite each person by name. A link works once, for four minutes or a week, and you still let them in
  yourself. There's no sign-up page and nobody to find you.
- **No peeking.** Your cards never go to anyone else's phone, however clever the nephew.

| Fifteen games | At the table |
|---|---|
| **Twenty-Five**, **Forty-Five** | 2 to 10 |
| **One Hundred and Ten** | 2 to 9 |
| **Texas Hold'em** (chips, never money), **Chase the Ace**, **Bastard Brag**, **Old Maid**, **Who Am I?** | 2 to 8 |
| **Pontoon** | 2 to 7 |
| **Rummy**, **Switch**, **Go Fish** | 2 to 6 |
| **Shithead** | 2 to 5 |
| **Gin Rummy** | 2 |
| **Solitaire** | You and your thoughts |

<p align="center">
  <img src="docs/images/screen-games.png" width="31%" alt="Choosing one of the games, Chase the Ace and Bastard Brag among them" />
  <img src="docs/images/screen-brag.png" width="31%" alt="Bastard Brag: three cards in the middle, three of your own, and buttons to swap all three or knock" />
  <img src="docs/images/screen-invite.png" width="31%" alt="An invite, with a countdown" />
</p>

> [!IMPORTANT]
> Messages are encrypted on their way to the server, but **not end to end**. Whoever runs the server could read them.
> Tell the people you invite.

### Forgotten the rules? It draws you pictures

<p align="center">
  <img src="docs/images/guide-twenty-five.png" width="31%" alt="The quick guide to Twenty-Five: clubs are trumps, best card first, with the ones you're holding ringed in gold" />
  <img src="docs/images/guide-switch.png" width="31%" alt="The quick guide to Switch: what an ace, two, eight and jack do" />
  <img src="docs/images/guide-rummy.png" width="31%" alt="The quick guide to Rummy: a set, a run, and what cards count against you" />
</p>

- **A quick guide** behind the **?** button in every game: winning hands, special cards, and in the Twenty-Five family what
  beats what with this deal's trumps. It opens over the table, so nobody loses their place.
- **A coach** who explains each game aloud before the first deal, with the cards to match. The page about adding an iPad reads
  itself aloud too.
- **A "Why?" button** for a refused card or a lost trick. It has settled worse arguments.
- **Made for older eyes:** big cards, big buttons, plain words, and no scrolling in play, bar the very fullest tables.
- **Made for an iPad, either way up.** Held sideways, the table is on the left, and your cards and the buttons for
  your go are on the right, all in one place. Upright, they are under the table, as on a phone, only bigger.

### Groups and chat

- **Groups of their own.** Anyone who's been let in can start a group and invite people to it. An organiser can hand their
  group to someone else, or close it.
- **Somebody in charge.** Whoever runs the server can see who's in each group, remove anyone and close any group. The app
  doesn't show them the chat of groups they're not in.
- **A chat you can tidy.** Change or delete what you said. An organiser can delete anything in their group's chat.

## Fork it for your own folks

<p align="center">
  <img src="docs/images/trailer-fork.jpg" width="46%" alt="A fork in a blaze of heavenly light, with a sprout on the end: it's free" />
</p>

To start you need a Mac or Linux computer, a free [GitHub](https://github.com) account,
[Git](https://git-scm.com/downloads) and [Node](https://nodejs.org) 22.18 or newer. You'll be playing on your own Wi-Fi in a
few minutes. Allow an evening to put it where the whole family can reach it. Nobody has tried it on Windows yet: if you get it
going there, tell us how.

1. **Fork it.** Press **Fork** at the top of this page, then **Create fork**. That copy is yours, and nothing you do to it
   can hurt this one.

2. **Bring it home.** In a terminal, with your own GitHub name in the first line:

   ```sh
   git clone https://github.com/YOUR-GITHUB-NAME/the-snug.git
   cd the-snug
   npm ci
   npm start
   ```

3. **Sit down.** It prints a link and a QR code. The first time, that's a **one-time owner link**: open it on your own phone,
   on the same Wi-Fi, and tap **Sit down**. Nobody else about? `http://localhost:8080/test`, on that computer only, makes
   pretend players, so you can try a full table alone.

4. **Put your own name over the door.** [The guide](docs/make-it-your-own.md#2-put-your-own-name-over-the-door) shows where
   your name, logo and colours go. Then send your changes up to your fork:

   ```sh
   git add -A
   git commit -m "Our own name over the door"
   git push
   ```

   The first time, you may have to [sign Git in to GitHub](https://docs.github.com/en/get-started/git-basics/set-up-git).

5. **Give it a home the family can reach:** [your own Kubernetes cluster](docs/kubernetes/tutorial.md), for the price of the
   electricity, or [one small AWS server](docs/run-your-own.md), for about $7 a month plus VAT.
   [Which would suit you, and what each one needs](docs/make-it-your-own.md#5-put-it-somewhere).

6. **Deal them in.** Make a group and invite each person by name. For anyone who takes a while to find their glasses, and
   that's most of us, choose the link that lasts a week.

7. **Keep it fresh.** To take in what's new here later, send up your own changes first, as in step 4. Then run these. The
   first line is only needed once:

   ```sh
   git remote add upstream https://github.com/allthingsclowd/the-snug.git
   git fetch upstream
   git merge upstream/grazzer
   ```

**[Make it your own](docs/make-it-your-own.md)** has the rest: icons, the coach's voice, what each kind of server needs, and
what to check before you invite anyone.

## Everyone's welcome

Copy it, rename it, take it apart to see how it works. The code is [MIT licensed](LICENSE), so you needn't ask.

- **Something broken?** [Open an issue](https://github.com/allthingsclowd/the-snug/issues/new).
- **Is your family's rule missing?** Look in the group's house rules first. If it isn't there, open an issue and tell us how
  it goes.
- **Fixed something, or taught it your granny's favourite game?** Send a pull request. If it's your first ever, even better.
  Run `npm run check` before you send it, and see
  [what a new game needs](docs/decisions/0000-how-the-code-fits-together.md#adding-a-game).
- **One thing won't change:** no adverts, no trackers and nothing to buy.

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
    solo -. "your place, for your<br/>other device" .-> local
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
- **Two devices, one person.** Both show the same table at once, and only the one you touched last makes a sound. A second
  device gets in only when its owner says yes on the first.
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

Your own settings live in `my-values.yaml`, copied from `my-values.example.yaml` beside it. Git ignores it.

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

No cluster? [Run it on one small AWS server](docs/run-your-own.md) instead.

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
| The rules of [Twenty-Five](docs/games/twenty-five.md), [Forty-Five](docs/games/forty-five.md), [One Hundred and Ten](docs/games/one-hundred-and-ten.md) and [Bastard Brag](docs/games/bastard-brag.md) | Settling an argument. The quick guide in the app covers every game |
| [How the code fits together](docs/decisions/0000-how-the-code-fits-together.md) | Changing the code, or [adding a game](docs/decisions/0000-how-the-code-fits-together.md#adding-a-game) |

## Licence

The code and the docs are under the [MIT licence](LICENSE): use them, change them, share them. **The Geek with the Peak name, logo,
cap and icon are not included.** Swap in your own, as [the forking guide](docs/make-it-your-own.md) shows.

<p align="center">
  <img src="docs/images/trailer-puppy.jpg" width="46%" alt="A puppy in a red bow beside a laptop. The words 'a puppy' are crossed out, so it reads: AI is for life, not just for Christmas" />
</p>

<p align="center"><sub>Dealt by <a href="https://thegeekwiththepeak.com">Geek with the Peak</a> ♠</sub></p>
