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
| `apps/server/src/core` | People, groups, invites, chat, games, reminders, who is in a voice chat. Talks to the outside only through `ports.ts` | the packages |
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

## One person, two devices

- A second device comes by a link its person makes, or an organiser makes for them. Either way it waits, and only a yes on a
  device they already use lets it in. Then it reaches all their groups, so an organiser can't make one for whoever runs The
  Snug. Their link is no good once they stop running the group, even if the device has sat down. A "new phone" is different:
  the organiser lets it in, it reaches one group, and the old phone loses that group. A tablet they had already keeps it.
- A group's game is on the server, so both devices always show it.
- A game played alone still runs in the page, and works with no internet. The page sends the server a copy after each move,
  and the server passes it to the person's other devices (`core/progress.ts`, `web/src/table/progress.ts`). The server never
  looks inside it. It is the player's own game, so it may hold the state and not only a view.
- When two copies have gone their own ways, nobody is asked. Of one game, the copy further on wins. Of two games, the one
  played last.
- Each device counts its own games of Solitaire, and the totals are added up, so none is counted twice.
- Sound, speech bubbles and how a hand is sorted stay with the device. The one touched last is the only one to make a sound.
- The sign-in cookie lasts 400 days and is renewed each time the app opens.

## Voice chat

It is `talk` in the code, because `voice` there is the coach's recordings.

- The sound goes from phone to phone (WebRTC), encrypted, and never reaches the server. The server knows who is in it and whose
  microphone is on, and passes on what two phones need to tell each other to connect, unread.
- All of that is in memory (`ports.talking`). Nothing about a voice chat is ever stored. So voice chat does need one thing of the
  ports beside `local`: a single process, always running, that everyone is connected to. Ports made of short-lived ones would
  have to keep who is in it somewhere they share.
- A phone says "still here" every 20 seconds. After 90 without a word it's put out, and so, at once, is anyone who leaves the
  group. The others' phones hang up on whoever the server says has gone.
- Each phone has a connection to each of the others, so eight people is the most. Of any two, the one that joined later makes
  the connection; if it breaks, the same phone makes a new one from nothing.
- Every microphone starts off, and only a tap turns one on. It goes off by itself when The Snug is out of sight or the phone
  takes it for a call. Back within a minute it comes on again; after that it takes another tap.
- What the screen says about a microphone comes from the microphone. The server's word is for the others, and can be late.

## Tests

- Every choice is made on the screen, both ways, under every house rule: `apps/web/e2e/every-choice.spec.ts`. A new kind of move
  has to say how it is made with taps, in `choices.ts` beside it, or its game's test fails. A new house rule is found by itself.
- The other side of a choice is where a game stopped dead on Christmas Day. The tests had only ever said "No".

## Adding a game

Bastard Brag was the latest: copy how it joins in.

| Where | What |
|---|---|
| `packages/engine/src/<game>/` | The rules, the scoring, `view` and the computer player. Then `registry.ts` and `index.ts` |
| `packages/dealer/src/facts/`, `games.ts` | What the dealer says about each event, to each person who hears it |
| `apps/web/src/table/boards/`, `index.ts` | The table. It has to fit every phone and iPad size without scrolling, with the most players it takes |
| `apps/web/src/ui/cards.tsx` | `GAME_ART`, its picture in the list of games |
| `apps/web/src/coach/rules-text.ts`, `pictures.ts` | The coach's words, pictures for each sentence, and the quick guide. Then record the words |
| `apps/web/e2e/choices.ts`, `every-choice.spec.ts` | How each kind of move is made with taps, and how many kinds there are |
| Tests | Engine, dealer, server and browser tests of its own, and a full table in `voice-chat.spec.ts` |
| `docs/games/`, `GLOSSARY.md`, both READMEs | Its rules in plain words, any new words, and the number of games |

- A name that isn't fit for children needs a `cleanName`, which groups with children in the room see instead.
- A computer player must always bring a game to an end. Two that only ever swapped went on for ever, so in Bastard Brag they
  get keener to knock each time round.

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
  phone that came that way never has it. Nor can an organiser make the owner a link for a second device.

## Style

- TypeScript that Node can run directly: no enums, no namespaces, no parameter properties, `.ts` in import paths.
- Plain words in anything a player reads. Say what a button will do.
- No personal details in code, tests, docs or issues, with the one exception in `AGENTS.md`. Example people are Mary, Pat, Dave and Aoife.
