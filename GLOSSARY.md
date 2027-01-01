# Glossary

One line each. Use these words in code, docs and anything a player reads.

## People and groups

- **Group**: a private card room with its own people, chat, games, house rules, scores and dealer.
- **Organiser**: the member of a group who invites people, confirms who they are, and removes them.
- **Member**: a person who belongs to a group.
- **Member id**: a random id made for one person in one group; it is the only id a phone is given for other people, so nobody can tell which other groups someone is in.
- **Main device**: a phone, tablet or computer that reaches everything its person has, and can let in another; the first one they sat down on, and any they say yes to.
- **Second device**: another of the same person's devices; it waits until they say yes on a main one, whoever made the link.
- **New phone**: a link from an organiser for somebody whose old phone is gone; it reaches that one group, and takes it away from the old phone.
- **Invite**: a one-time link made for one named person; it is used up when they tap **Sit down**, then the organiser confirms them.
- **Kids in the room**: a switch that makes the whole group clean at once, whatever else is set; anyone can switch it on, only the organiser can switch it off.

## The table

- **Seat**: a numbered place at a game, held by a person or a computer player.
- **Dealer**: the seat that deals this deal; the deal passes to the left each time. Also the app's own voice at the table (see Dealer, the voice).
- **Deal**: one round, from shuffling the cards to the last trick; a game is several deals.
- **Hand**: the cards one seat holds.
- **Trick**: one card from each seat in turn; the best card wins it, and its winner leads next.
- **Lead**: the first card of a trick.
- **Trumps**: the suit that beats every other suit for this deal; the ace of hearts is always a trump too.
- **Turn-up**: in 25 and 45, the card turned face up after the deal; its suit is trumps.
- **Rob**: swap one card from your hand for the turn-up; open to whoever holds the ace of trumps, or the dealer if an ace was turned up.
- **Hold back**: not playing the five, jack or ace of hearts of trumps to a trump lead, allowed unless a better trump was led (sometimes called reneging).
- **Best trump / bonus**: the highest trump played in a deal, and the extra points it earns whoever played it.
- **Jink**: winning all five tricks in one deal.
- **Bid**: in 110, the points a player promises to win this deal: 10, 15, 20, 25 or 60 (all five tricks).
- **Match**: in 110, the dealer taking the top bid by equalling it rather than going higher (the engine's `take` move).
- **Kitty**: in 110, the five spare cards dealt face down; the bid winner picks them up and throws five away.
- **Lives**: what you lose instead of scoring points, in Chase the Ace and Bastard Brag; lose your last and you are out.
- **Middle**: in Bastard Brag, the three cards face up on the table, which you swap yours with.
- **Knock**: in Bastard Brag, ending the deal because you think somebody else's hand is worse; everyone else gets one more go.
- **Target**: the score that wins the game; in the 25 family 25, 31, 41, 45, 55, 110 or 220.
- **Side**: a player on their own, or partners who share a score.
- **House rules**: switches a group sets for each game, each starting on a stated default; see `docs/games/`.

## Pace and play

- **Pace, live**: everyone is at the table now; a quiet player can be minded after 90 seconds.
- **Pace, slow**: turns can be hours or days apart; reminders wait for each person's morning, and nobody forfeits.
- **Mind my hand**: ask a computer player to play your seat until you take it back; others can ask for it when someone has gone quiet.
- **Computer player, gentle**: a computer player that thinks less and sometimes picks its second-best idea, as people do.
- **Computer player, sharp**: a computer player that thinks harder and always picks its best idea.

## The dealer's voice and chat

- **Dealer, the voice**: the app's ready-written lines at the table, with a "Dealer" badge; not a person, and not an AI.
- **Tone, clean**: lines fit for anyone, children included; only lines a person has approved.
- **Tone, cheeky**: gentle slagging; the starting limit for each person.
- **Tone, rude**: swearing and slagging about how you play, never who you are; only when everyone at the table has chosen it.
- **Table tone**: the mildest of the group's tone, each seated person's limit, and kids in the room.
- **Chat dial**: how much the app says to one person, set by that person.
- **Quiet**: the dial setting that says only what the game needs.
- **Reminders**: the dial setting that adds "it's your go"; no banter.
- **Friendly**: the dial setting that adds the dealer's banter to the reminders.
- **Chatty**: the dial setting where the dealer talks back; not built yet.
- **Voice chat**: talking to each other while you play, from phone to phone; off until the group's organiser turns it on. `talk` in the code, because `voice` there is the coach's recordings.
- **Relay**: a server that passes the sound of a voice chat on, still sealed, when two phones can't reach each other; optional, and run by whoever runs The Snug.

## Inside the code

- **Engine**: `packages/engine`; the rules, scoring and computer players, as pure functions.
- **State**: everything about a game, including every hand; in a group game it never leaves the server; a game played alone is kept in that browser, with a copy on the server for the same person's other devices.
- **View**: what one seat may see, made by `view(state, seat)`; the only way game state leaves the engine.
- **Offer**: one legal move as the engine lists it; throwing away cards is offered as a template ("pick five of these").
- **Move**: what a player actually does, checked against the offers before it is played.
- **Step**: one move or dealer action, with the new state and the events it caused.
- **Event**: a fact about a step, such as "Pat won the trick", that the dealer turns into words.
- **Frame**: one seat's view after one step, with its plain-words fact; the phone plays frames back at a pace people can follow.
- **seq**: the step a phone was looking at when it sent a move; an old `seq` changes nothing, so a double tap is harmless.
- **Progress**: what follows somebody between their own devices: the game they're playing alone, how many games of Solitaire they've played, and which games the coach has explained.
- **Rules version**: a number each game carries, raised when its rules change.
