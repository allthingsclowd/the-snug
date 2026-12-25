# How The Snug runs on Kubernetes

What each part does, how a tap on a phone in one country reaches a Raspberry Pi in another, and how names turn into
addresses along the way. To build it, follow the [tutorial](tutorial.md).

Addresses here are examples. `203.0.113.10` is the home's public address, `192.168.1.x` is the home network and
`10.x` is inside the cluster.

## The whole picture

```mermaid
flowchart TB
    phone["📱 Phone, anywhere"]
    r53["Public DNS<br/>(Route 53)"]
    subgraph home["Home"]
        router["Router<br/>203.0.113.10<br/>forwards port 443 only"]
        edge["Front door VM<br/>192.168.1.10<br/>Traefik + CrowdSec"]
        subgraph cluster["Kubernetes cluster"]
            lb["Traefik<br/>192.168.1.20, lent by MetalLB"]
            svc["Service: snug<br/>10.96.x.x:80"]
            pod["Pod: the-snug<br/>10.244.1.x:8080"]
            disk[("Volume<br/>snug.sqlite")]
        end
    end
    phone -. "1 where is cards.example.com?" .-> r53
    phone == "2 HTTPS" ==> router == "3" ==> edge == "4 HTTPS again" ==> lb == "5 HTTP" ==> pod --- disk
    svc -. "tells Traefik which pod" .-> lb
```

Two words you'll meet everywhere:

- **North-south** is traffic crossing the cluster's edge: a phone asking for a page.
- **East-west** is traffic between things inside the cluster: Traefik asking the DNS server a question.

The names come from network diagrams, which put the outside world at the top and the servers in a row.

## North-south: one tap, hop by hop

Mary, in another country, plays a card.

| Hop | From → to | Protected by | What happens |
|---|---|---|---|
| 1 | Phone → public DNS | – | "Where is `cards.example.com`?" → `203.0.113.10` |
| 2 | Phone → router | HTTPS | The router has one rule: anything on port 443 goes to the front door. Every other port is shut |
| 3 | Router → front door | same HTTPS | The router rewrites the destination to `192.168.1.10` and passes the packets on, still sealed |
| 4 | Front door → cluster | **new** HTTPS | The front door unseals the request, checks the name, and seals it again for the cluster |
| 5 | Cluster's Traefik → pod | plain HTTP | Traefik unseals it, matches the name to an Ingress, and passes it to the pod's own address |

The answer goes back the same way. Nothing in the house ever starts a conversation with the phone.

### Why two Traefiks?

The front door lives outside every cluster, so a cluster can be rebuilt without the internet seeing it, and an attacker
meets a small machine that holds no data. The cluster's Traefik knows what runs where. If you have no front door, point
the router straight at the cluster's Traefik; the chart doesn't mind.

### Two certificates

A certificate proves a name. Each HTTPS hop needs its own.

| | The public one | The one inside |
|---|---|---|
| Name on it | `cards.example.com` | a home-network name, such as `snug.lab.example.com` |
| Shown by | the front door | the cluster's Traefik |
| Checked by | every phone | the front door |
| How it's proved | **TLS-ALPN-01**: Let's Encrypt calls the address on port 443 and the front door answers | **DNS-01**: cert-manager puts a code in public DNS and Let's Encrypt reads it |
| Needs | DNS pointing home **first**, port 443 open | a key that may write DNS codes. Nothing has to be reachable |

So the front door asks the cluster for a connection under one name (the *SNI*, on the outside of the envelope) while the
request inside still says `Host: cards.example.com`. The front door checks the first; the cluster's Traefik and the
game check the second.

### Live moves: the WebSocket

Pages are question and answer. A game needs the server to speak first: "Pat has played." So the app opens one
**WebSocket**: an ordinary HTTPS request to `/live` that asks to be *upgraded*, gets `101 Switching Protocols`, and then
stays open both ways. It takes the same five hops. Each open app holds one, and all of them end in the same pod, which is
how one player's move reaches the others in a fraction of a second.

When the pod restarts, every WebSocket drops. The app notices, reconnects and asks for the current table. Nothing is
lost, because each move was written to disk before it was announced.

### Voice chat: phone to phone

Voices don't take the five hops. The server only introduces the phones: what one has to say arrives as an ordinary request, and
goes down the other's WebSocket. The sound then goes straight from one to the other if it can, encrypted, which is called
*WebRTC*.

```mermaid
flowchart LR
    m["📱 Mary"]
    s["The Snug<br/>introduces them"]
    p["📱 Pat"]
    a["STUN server<br/>where does the internet see me?"]
    r["Relay, if there is one"]
    m -- "1" --> a
    p -- "1" --> a
    m -- "2 how to reach me" --> s -- "2" --> p
    m <== "3 the sound" ==> p
    m <-. "only if 3 can't be done" .-> r <-.-> p
```

A phone on your Wi-Fi knows itself as `192.168.1.x`, which is no use to a phone in another house. So there are two kinds of
help. Both are off until you choose them, under `voiceChat` in the chart's values, and it's the phones that call them: the
server still calls nobody.

| | What it does | What it learns | Without it |
|---|---|---|---|
| **STUN server** | Tells a phone the address the internet sees it at | That address, and nothing about the game | Only phones on the same network can connect |
| **Relay** (*TURN*) | Passes the sound on when two phones can't reach each other. Some mobile networks make that impossible | Both addresses. The sound stays sealed | Those two see "can't connect yet", and it keeps trying |

Cloudflare's STUN server is free and needs no account: `stun:stun.cloudflare.com:3478`.

A relay you run yourself. [coturn](https://github.com/coturn/coturn) works, and TCP alone is enough, so it needs no range of
open ports. The Snug gives each phone a password for it that lasts twelve hours, made from a secret the two servers share.

```sh
turnserver -n --listening-ip=$IP --relay-ip=$IP --no-udp --no-tls --realm=snug \
  --use-auth-secret --static-auth-secret=$SECRET \
  --denied-peer-ip=0.0.0.0-255.255.255.255 --allowed-peer-ip=$IP --no-multicast-peers --no-tcp-relay
```

**Keep the last line, and give the relay a container or a machine of its own.** Anyone in a voice chat has a password for the
relay, and could ask it to pass on more than voices. The last line stops it reaching any address but its own, which is all two
phones need when both go through it. Its own address is still open to them, so nothing else should be listening there.

This is tried with two browsers on one machine and the relay in a container. Putting it behind the front door on port 443 isn't
tried yet.

### Who is really calling?

The game limits how often one address may try invite links. But the pod only ever sees Traefik's address. So each proxy
adds the address *it* was called from to a header:

```
X-Forwarded-For: 198.51.100.7, 192.168.1.10
                 └ Mary's phone  └ the front door
```

Anyone can write that header themselves, so the game reads it **from the right**, stepping over proxies it has been told
to trust (`trustedProxies` in the chart: the pod network and the front door), and stops at the first address it doesn't
know. That's the caller. Whatever a cheat wrote sits further left and is never read. The same list decides whose word is
taken that a request came over HTTPS.

One more setting matters: the Service in front of Traefik uses `externalTrafficPolicy: Local`. With the usual `Cluster`,
Kubernetes may bounce a request through another node and replace the caller's address with the node's.

## East-west: inside the cluster

```mermaid
flowchart LR
    subgraph n1["Worker node"]
        t["Traefik pod<br/>10.244.1.14"]
        s["the-snug pod<br/>10.244.1.30"]
        b["backup pod<br/>(03:30, a few seconds)"]
        v[("volume")]
        k["kubelet"]
    end
    subgraph n0["Control plane node"]
        api["Kubernetes API"]
        dns["CoreDNS"]
        cm["cert-manager"]
    end
    t -- "HTTP :8080" --> s
    k -- "GET /healthz" --> s
    s --- v
    b --- v
    t -. "watches Ingresses, Services, Secrets" .-> api
    cm -. "writes the certificate Secret" .-> api
```

- **Every pod has its own address** from the pod network. The network plugin (Flannel here) carries packets between
  nodes by wrapping them in ordinary UDP between the nodes' real addresses (*VXLAN*).
- **A pod's address changes each time it is replaced.** A **Service** is the fixed point: a name and a virtual address.
  No machine owns that address. A program on every node, *kube-proxy*, rewrites packets sent to it so they go to a live pod.
- **Traefik skips that last step.** It asks the Kubernetes API which pods are behind the Service and calls them directly.
  The Service still matters: it says which pods belong, and only *ready* ones are listed.
- **The health checks** come from the *kubelet*, the agent on the pod's own node. Three misses on *readiness* and Traefik
  stops sending people; six on *liveness* and the pod is restarted.
- **The Snug itself calls nobody.** No database server, no cloud service, no Kubernetes API. The database is a file, so
  the busiest east-west link in most apps is a disk read here.

### Who may talk to whom

By default any pod may call any other. The chart includes a **NetworkPolicy**: in from Traefik's namespace only, out to
nowhere.

> **Plain Flannel does not enforce it.** Kubernetes accepts the policy and nothing happens. Calico and Cilium do enforce
> it. Until the cluster has one of those, any pod in it could call the game's port directly. What stands in the way then
> is the game's own checks: it answers only to its own name, and every request needs a signed-in device. Such a pod sits
> inside the trusted pod network, so it could also lie about its address and dodge the limits on guessing. The invite
> links are too long to guess with or without a limit.

## How the DNS works

DNS turns names into addresses. Three separate systems are involved, and most confusion comes from mixing them up.

### 1. Public DNS: how phones find the house

```mermaid
sequenceDiagram
    participant P as Phone
    participant R as Phone company's resolver
    participant IE as .com servers
    participant Z as example.com zone (Route 53)
    P->>R: cards.example.com?
    R->>IE: who looks after example.com?
    IE-->>R: these four Route 53 servers (NS records)
    R->>Z: cards.example.com?
    Z-->>R: A 203.0.113.10, keep for 300 seconds
    R-->>P: 203.0.113.10
```

- One **A record** does the job: `cards.example.com → the home's public address`. The website on `example.com` is a
  different record in the same zone and isn't touched.
- The **TTL** is how long others may remember the answer. Five minutes means a move to another server takes five minutes
  to reach everyone.
- **"No such name" is remembered too**, here for up to 15 minutes. Don't open the address before the record exists.
- The home needs a **fixed** public address, or something that updates the record when it changes.
- DNS only finds the house. The *name* travels on with the request, and it's the name, not the address, that Traefik uses
  to pick an app. That's how one address serves many sites.

### 2. Cluster DNS: how pods find each other

**CoreDNS** runs inside the cluster and answers for names nobody outside can see:

```
snug.the-snug.svc.cluster.local → 10.96.x.x   (the Service's address)
 │    │        └ the cluster's own ending
 │    └ namespace
 └ Service
```

Each pod is set up to ask CoreDNS first. In the same namespace, just `snug` is enough. CoreDNS passes every other name to
the node's normal resolver. The Snug asks it nothing.

### 3. The home network

At home, a phone on the Wi-Fi asks the same public DNS and gets the same public address: its own router's. The packet has
to go out and turn straight back in, a *hairpin*. Some routers do that and some don't. If the game works on mobile data
but not on your Wi-Fi, this is why. The cure is a DNS entry on the home router saying `cards.example.com` is
`192.168.1.10`, the front door. The certificate still matches, because the name hasn't changed.

The certificate for the inside hop uses DNS too, but only as a noticeboard: Let's Encrypt reads a code from a public TXT
record. The inside name needs no address in public DNS at all, because the front door is configured with the cluster's
address directly.

## Why it is built this way

| Choice | Why | The price |
|---|---|---|
| One pod, never two | The database is one file, and the list of who's connected is in memory | Updates mean up to half a minute away: `Recreate` stops the old pod before the new one starts, and the front door checks only every 10 seconds whether it's back |
| Storage on one node's disk (`local-path`) | Simple and quick, and nothing else to run | The pod is tied to that node. If the node dies, the game is down until you restore a copy elsewhere |
| Nightly copy on the same volume | Undoes a mistake | Doesn't survive the disk. Take a copy off the cluster too |
| No root, read-only disk, no Kubernetes key | A break-in finds little to use | Only `/data` and `/tmp` can be written |
| Image in a private registry | The image holds the coach's voice, recorded by a real person | The cluster needs a pull token |
| Plain HTTP for the last hop | It stays inside the cluster | Someone who controls a node could read it. They could also read the database, so HTTPS here wouldn't help |

Messages are encrypted on every hop outside the cluster but are **not locked end to end**: whoever runs the server could
read them.

## If something breaks, which hop?

Work inwards. The first one that fails is where to look.

| Ask | If it fails |
|---|---|
| `dig +short cards.example.com` | No address: the DNS record. An old address: wait for the TTL |
| `curl -I https://cards.example.com/` from mobile data | No connection: the router, or the front door VM. Certificate error: the front door's certificate |
| The same, but `502`, `503` or `504` | The front door is fine and can't reach a healthy cluster |
| `404 page not found` in plain text | One of the Traefiks doesn't know the name: look at the route, then at `kubectl get ingress` |
| `{"error":"Not here"}` | It reached the game, which was told a different address: check `host` in your values |
| Page loads, moves don't arrive | The WebSocket. Something on the way isn't passing upgrades |
| In a voice chat, someone "can't connect yet" | [Their networks won't let them meet](#voice-chat-phone-to-phone): no STUN server is set, or they need a relay. Changing between Wi-Fi and mobile data often helps |
| Everyone gets "Too many tries" together | `trustedProxies` is missing a proxy, so everyone looks like one caller |
