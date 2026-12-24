# How the code fits together

This is the one page to read before changing anything.

## The rule everything hangs on

**One list of legal moves drives everything.** The rules engine lists what a player may do. The app shows that list as
buttons, computer players choose from it, and later a text message will number it and speech will be matched against it.
Nothing else in the project decides whether a move is allowed, and an AI model never will.

## The pieces

| Path | Job | May depend on |
|---|---|---|
| `packages/engine` | Cards, rules, scoring, computer players. Pure functions: no clock, network or storage | nothing |
| `packages/dealer` | Turns game events into words: plain facts, and banter by tone. Who hears what | engine |
| `packages/messages` | What a message is, quick replies, making links harmless | nothing |
| `apps/server/src/core` | People, groups, invites, chat, games, reminders. Talks to the outside only through `ports.ts` | the packages |
| `apps/server/src/local` | The Mac version of those ports: SQLite, WebSocket, timers, web server, test panel | core |
| `scripts/serve.ts`, `infra` | The same server at a public https address, behind Caddy or Traefik, without the test panel | `apps/server/src/local` |
| `Dockerfile`, `deploy` | That server in a container, and the Helm chart, rehearsal and restore script for Kubernetes | `scripts/serve.ts` |
| `apps/web` | The app people see. Also builds a stand-alone page for playing the computer | the packages |

The AWS version (Stage 4) is a second set of ports beside `local`. The core must not notice the difference.

## How a move travels

1. The phone sends `{ seq, move }`. `seq` is the step the player was looking at.
2. The server checks it is that person's seat, that `seq` is still current, and that the engine lists the move as legal.
   A double tap carries an old `seq`, so it does nothing.
3. The engine returns the next state. The server then lets the dealer deal and computer players play, one step at a time,
   until a person has to act.
4. Each step becomes a **frame**: what one particular seat may see after that step. The phone plays frames back at a pace
   people can follow. The server never waits.
5. State, log and group summary are saved together, only if nothing else changed them first.

## Secrets

- `view(state, seat)` is the only way game state leaves the engine. It never contains another hand, the undealt cards,
  the kitty or a thrown-away card.
- Computer players are given a view too, never the state.
- Declining to rob is not a step, so nobody can tell from the count that somebody had the chance.
- 45 can end early, but only when what is face up proves who won.
- People are known inside a group by a member id made for that group. Nothing sent to a phone says which other groups
  a person is in, except to whoever runs The Snug (below).
- To someone who isn't in a group, everything about it answers "not found". One exception: whoever runs The Snug can see
  which groups there are and who is in them, take anyone out, and close any of them, but not what is said or played.
- That power counts only on their own main phone. Any organiser can make a "new phone" link for someone in their group, so a
  phone that came that way never has it.

## Style

- TypeScript that Node can run directly: no enums, no namespaces, no parameter properties, `.ts` in import paths.
- Plain words in anything a player reads. Say what a button will do.
- No personal details in code, tests, docs or issues. Example people are Mary, Pat, Dave and Aoife.
