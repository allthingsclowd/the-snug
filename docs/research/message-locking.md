# How do we lock messages, and get them back after a lost phone?

Research for Wayfinder ticket #6. Checked 2026-12-23 against primary sources (RFCs, W3C spec,
WebKit blog, library repos and npm metadata). Where a source doesn't settle a point, this file
says so.

## Recommendation (short)

1. **Protocol: MLS (RFC 9420) via `ts-mls`.** It covers groups, 1:1 chats (a two-person MLS group)
   and several devices per person (each device is its own MLS client). It's pure TypeScript, so
   one codebase runs in the browser PWA, the Capacitor apps (same web code) and the Node server's
   tests.
2. **libsodium (`libsodium-wrappers`) as the helper library**, for bits MLS doesn't cover:
   locking voice clips, and the optional recovery-key backup.
3. **Not libsignal.** The licence is AGPL-3.0, the npm package is a native Node module (not for
   browsers), and its README says "use outside of Signal is unsupported".
4. **Lost phone, default case: old history is gone on that phone,** unless another of the
   person's own devices still works. The organiser approves the new phone, and messages flow from
   then on. That's MLS's design, not a gap in it (RFC 9750 §6.6, §6.7).
5. **An optional printed recovery card comes later.** It holds a random key that unlocks an
   encrypted history backup the server stores but can't read. For an 85-year-old the realistic
   form is a card in an envelope kept with their papers, or held by a trusted relative. It must
   never be a password they have to remember.
6. **The server and the AI dealer are never MLS members.** The server only passes along
   ciphertext. Game moves go to the game engine on a separate channel. The AI dealer and judge
   only ever see what a player chooses to send it.

## 1. Which library and protocol

| | ts-mls | libsodium / libsodium.js | libsignal |
|---|---|---|---|
| What it is | MLS (RFC 9420) in TypeScript | Building blocks: boxes, secretbox, secretstream, pwhash | Signal Protocol (Double Ratchet, X3DH/PQXDH), plus Signal's own extras |
| Groups / 1:1 / multiple devices | All three are part of the protocol (RFC 9750 §3.7, §6.1) | You'd have to build the group protocol yourself, which counts as home-made | 1:1 ratchets. Groups and multiple devices need Signal's server-side extras |
| Runs in the browser | Yes: "browsers, Node.js, and serverless" (README) | Yes: WebAssembly and pure-JS builds | No: npm `@signalapp/libsignal-client` loads a native module (`node-gyp-build`) |
| Licence | MIT (repo + npm) | ISC (repo LICENSE files) | AGPL-3.0-only (repo + npm) |
| Activity | v2.0.0 on 2026-11-30, commits up to 2026-12-23 | libsodium 1.0.23 on 2026-12-21, libsodium.js 0.9.0 on 2026-12-22 | v0.110.0 on 2026-12-18 |
| Audit | README: "has not undergone a formal security audit" | Long track record; widely deployed | Run by Signal |
| Other notes | Core dependency is only `@hpke/core`. Uses `@noble/*` for some ciphersuites. Post-quantum suites (ML-KEM, X-Wing) are available | — | README: "Use outside of Signal is unsupported", APIs "subject to change without notice" |

Sources: <https://github.com/LukaJCB/ts-mls>, <https://github.com/jedisct1/libsodium>,
<https://github.com/jedisct1/libsodium.js>, <https://github.com/signalapp/libsignal>, plus
`gh api repos/...` and `npm view` (licence, release dates, dependencies) run on 2026-12-23.

**Other options looked at:** OpenMLS (Rust, MIT, v0.9.0 2026-08). It's the more mature MLS
implementation, but in a browser it means a WebAssembly build and Rust tooling. Keep it as the
fallback, or as a way to test ts-mls against a second implementation. Wire's `core-crypto` is
GPL-3.0, so it has the same licence problem as libsignal.

**The risk with ts-mls is that nobody has audited it.** Ways to reduce that risk:

- pin the exact version;
- run the RFC 9420 test vectors and check ts-mls against OpenMLS in CI;
- use a conservative classical ciphersuite: `MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519`, the
  RFC 9420 mandatory-to-implement suite;
- re-check the audit status before anyone outside the owner's family joins.

### How The Snug maps onto MLS

- **Whole-group chat:** one MLS group per Snug group. Every device of every member is a leaf.
- **One-to-one within a group:** a separate MLS group holding both people's devices. This is the
  standard pattern. MLS has no "send to one member" inside a group.
- **New device approval:** an existing member's device (the organiser's, or the person's own
  older device) adds the new device's KeyPackage in a Commit. The organiser-approval step is The
  Snug's **Authentication Service**. RFC 9750 §4 notes that whoever controls the AS can
  impersonate members, so the binding "this device belongs to this person" must be signed by the
  organiser's or person's device, not created by the server alone.
- **Voice clips (~1 min):** encrypt the audio blob with a fresh random key (libsodium
  `crypto_secretstream` or WebCrypto AES-GCM). Upload the ciphertext and send the key plus a hash
  inside an MLS application message.

## 2. Key storage in the browser and the apps

**WebCrypto facts (W3C Web Cryptography API):**

- `crypto.subtle` and `CryptoKey` are `[SecureContext]`, so the app needs HTTPS (or
  `localhost`).
- A key made with `extractable: false` can't be exported by script (§6.2, §13.4).
- `CryptoKey` objects can be serialised, so they can be stored in IndexedDB as they are (§13.5,
  §5.2). <https://www.w3.org/TR/WebCryptoAPI/>

**Catch:** ts-mls does its maths in JS (`@hpke/core`, `@noble/*`), so MLS secrets live as byte
arrays and can't be non-extractable `CryptoKey`s. Practical pattern:

- one **non-extractable AES-GCM "device wrapping key"** per device, made with WebCrypto and kept
  in IndexedDB;
- the serialised MLS state and message history are encrypted with it before they're written to
  IndexedDB.

That stops a copied IndexedDB dump being read elsewhere. It doesn't protect against malicious
script running on our own page, so a strict CSP and no third-party scripts still matter.

**Capacitor apps:** the same web code works, but the device wrapping key belongs in the iOS
Keychain or Android Keystore through a maintained Capacitor secure-storage plugin. Which plugin
isn't researched here; it's an open follow-up.

### Safari's "7-day" claim, checked against WebKit's own posts

- **Safari 13.1 / ITP (WebKit blog, 2020-03-24):** Safari deletes "all of a website's
  script-writable storage after seven days of Safari use without user interaction on the site".
  That includes IndexedDB, LocalStorage and Service Worker registrations and cache. **Home Screen
  web apps "have their own counter of days of use"**, and WebKit does "not expect the first-party
  in such a web application to have its website data deleted."
  <https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/>
  - The claim is true, with two corrections: it counts seven days *of Safari use*, not calendar
    days, and it doesn't apply to a PWA added to the Home Screen.
- **Safari 17 storage policy (WebKit blog, 2023-08-10):** origins are excluded from eviction if
  they have an active page or their storage is in "persistent mode". `StorageManager.persist()`
  is granted "based on heuristics like whether the website is opened as a Home Screen Web App."
  The post doesn't say whether persistent mode also exempts an origin from the ITP inactivity
  deletion. <https://webkit.org/blog/14403/updates-to-storage-policy/>

**What this means for The Snug:**

- On iPhone, tell people to "Add to Home Screen", or use the Capacitor app.
- Call `navigator.storage.persist()`.
- Treat browser storage as something that **can** vanish, so the lost-phone plan below covers
  this case too.

## 3. After a lost phone

**What MLS gives (RFC 9750):**

- Each device has its own keys (§3.7).
- A new device "will not gain access to the history even if it is owned by someone who owns
  another member of the group" (§6.7).
- Recovery means joining again as a new member and removing the old one, and that "does not
  provide the member with access to group messages" from the lost period (§6.6).
- Adding history restore outside MLS is allowed, but it weakens forward secrecy and
  post-compromise security (§6.7).

<https://www.rfc-editor.org/rfc/rfc9750.html>

### Options, from least to most effort

| Option | Getting history back | Burden on an 85-year-old | Notes |
|---|---|---|---|
| **A. Start fresh** (default) | No. New messages only | None. The organiser approves the new phone | The organiser's Commit also removes the lost phone, which cuts it off |
| **B. Transfer from your other device** | Yes, if a tablet or laptop of theirs survives | Low if a relative helps. Both devices in the same room, scan a QR code | The old device encrypts its history to the new device's key |
| **C. Printed recovery card** | Yes, from a server-held encrypted backup | Keep a card safe: an envelope with their papers, or a copy with a trusted relative | Random 256-bit key shown as words/QR (libsodium `secretbox`/`secretstream`). Not a memorised password, so no `pwhash` guessing risk. The server stores ciphertext only |
| D. Server keeps a readable copy | Yes | None | **Rejected:** that isn't end-to-end encryption |

**Realistic for 80-somethings:**

- Ship **A** first. A card room's chat history is nice to have, not precious.
- Add **B** when multiple devices land.
- Offer **C** as an opt-in, set up by the organiser together with the person.
- Whatever is chosen, the losing step must be explained in the app in one plain sentence.

## 4. Keeping the server and the AI dealer out

**The server** is the MLS Delivery Service. RFC 9750 §5: "even a malicious DS cannot add itself
to groups or recover the group key". However, it "may be able to determine group membership or
prevent changes".

- So the server still sees metadata: who's in which group, when messages are sent, and their
  sizes.
- Accept that, and keep logs short.

**The AI dealer / rules judge** is never added as an MLS leaf.

- Game state goes to the server-side game engine on its own channel, outside the encrypted chat.
- Asking the judge is an explicit action by a player. The question goes to the AI in clear text,
  and the screen makes that obvious.
- Private chat is never sent to the AI.
- Adding a bot as an MLS member would give the server (which runs the bot) the group key, which
  defeats the point.

## Open follow-ups

- Pick and check a Capacitor secure-storage plugin (Keychain/Keystore).
- Confirm ts-mls passes the RFC 9420 test vectors, and run interop checks against OpenMLS.
- Decide whether the organiser's device or the person's existing device is enough to approve a
  new one (an AS policy). Remember the organiser then becomes a high-value target (RFC 9750 §4).
