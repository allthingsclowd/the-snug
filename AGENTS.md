# Agents working on The Snug

Read `docs/decisions/0000-how-the-code-fits-together.md` before changing anything.

## Gate

`npm run check` must be green: typecheck, tests and the web build. `npm run e2e` runs the browser tests (CI runs both).
CI runs it on Node 22 and 24. `npm run test:long` plays thousands of whole games (up to 10,000 of a kind); run it after a rules change.

## Rules

- Node 22.18 or newer. TypeScript that Node runs directly: no enums, namespaces or parameter properties; `.ts` in imports.
- A branch and pull request per stage. Never merge without the owner's say-so.
- No personal details in code, tests, docs, commits or issues. Example people are Mary, Pat, Dave and Aoife.
  The one exception is the owner's own story about his dad, in the README and in commits about it.
- No adverts, trackers, purchases, streaks, real money or photos. Children's games stay clean.
- Only `view(state, seat)` lets game state out of the engine.
- Every table fits without scrolling on phones held upright and on iPads, both ways up. The browser tests check the sizes: a new game or
  board joins them.
- A new game follows the list in `docs/decisions/0000-how-the-code-fits-together.md`, "Adding a game".
- A change a player can see goes in the help too: the coach's words, the quick guide or the page about two devices.
- After changing words the coach says, record them again: `scripts/record-voice.ts`. The recordings are never in git, so count
  them in the image before a release.
