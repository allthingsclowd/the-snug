# The Snug

Private card rooms and messages for family and friends. No adverts, no tracking, no strangers.

Status: Stage 1. Twenty-Five, 45 and 110 play on one Mac, with phones joining over the Wi-Fi.

> **Messages are not end-to-end encrypted yet.** That comes before anyone beyond the owner joins.
> Plain Wi-Fi only for now: no microphone or HTTPS until a later stage.

## Run it

```sh
node --version   # 22.18 or newer
npm ci
npm start
```

`npm start` builds the app if needed, starts it on this Mac's Wi-Fi address, and prints a link and QR code.
The first time, it prints a one-time owner link: open it on your own phone and tap **Sit down**.

The test panel at `http://localhost:8080/test` opens only on this Mac. It makes pretend people, opens a tab as
each, skips time ahead and drops connections. Data lives in `data/`, which git ignores.

## Play the computer

`npm run build:solo --workspace=@snug/web` makes `apps/web/dist-solo/solo.html`: one file, no server, nothing sent anywhere.

## Checks

```sh
npm run check   # typecheck, tests, web build
npm run e2e     # browser tests, screenshots in test-results/screens
npm run test:long   # 10,000 games of each kind
```

How the code fits together: [docs/decisions/0000-how-the-code-fits-together.md](docs/decisions/0000-how-the-code-fits-together.md).
