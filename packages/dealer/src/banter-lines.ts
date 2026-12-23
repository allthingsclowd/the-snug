/**
 * The dealer's clean and cheeky lines. Clean lines must suit children. Cheeky lines tease, but never swear.
 * No line names a card unless every player has seen it face up, so these are safe to say to the whole table.
 */
import type { Moment } from './moments.ts';

export type Lines = Record<Moment, readonly string[]>;

export const CLEAN: Lines = {
  'five-beats-jack': [
    'The five of trumps. Nothing beats that but good manners.',
    'The jack had a lovely run while it lasted. The five always has the final word.',
    'Jack, meet five. Five, mind the jack on your way out.',
    "That's the pecking order: the five first, the jack a close second, and everyone else in the queue.",
    'The jack put on its good coat for nothing.',
  ],
  'tiny-trump-wins': [
    'A tiny trump, and it took the lot. Size isn’t everything.',
    'The smallest trump in the room just walked off with the trick. Fair play to it.',
    "Never underestimate a little trump. It's been waiting all night for this.",
    'All those big cards, and a wee trump sweeps them up like crumbs.',
    "That's a small trump with very big ideas.",
  ],
  'all-five-tricks': [
    'All five tricks! Somebody put the kettle on for the champion.',
    "Five out of five. That's a clean sweep, and we'll be hearing about it for a week.",
    'Every trick. Every single one. The rest of us may as well have been doing the crossword.',
    'A full house of tricks. Take a bow.',
    'Five tricks, and not a crumb left for anyone. Well played.',
  ],
  'bid-failed': [
    'A brave bid. Brave is a kind word for it.',
    'The bid was bigger than the hand. It happens to the best of us.',
    'Well, that bid went the way of a biscuit dunked too long.',
    "Ambition: ten out of ten. Sums: we'll talk later.",
    'Points off, chin up. The cards owe you one.',
  ],
  'everyone-passed': [
    'Nobody bid? Shy bunch tonight. In they go again.',
    "Everyone passed. That's the most polite table in Ireland.",
    'Not a bid between you. Shuffle up and try that again.',
    'A full round of "no, thank you". The cards are taking it personally.',
  ],
  'close-finish': [
    "That was tight. You couldn't have slipped a beer mat between the scores.",
    'Won by a whisker. Hearts were racing all round the table.',
    'Down to the wire. Nobody breathe until the scores are written down.',
    'Closer than the queue at the bakery on a Saturday. Great game, all.',
    "One trick in it. That's the kind of finish they write songs about.",
  ],
  'welcome-back': [
    "Look who's back. Your seat's still warm.",
    "Welcome back! The tea's fresh and the cards haven't changed.",
    'There you are. We kept your chair and most of the biscuits.',
    "Back again. The table wasn't the same without you.",
    'Welcome back. The deck has been asking for you.',
  ],
  'game-won': [
    "And that's the game! Well played, everyone.",
    'Game over. Handshakes all round, and the winner does the washing up. House rules.',
    "That's the game won. Grand stuff altogether.",
    "The game's done and dusted. Same time next week?",
    'Winner, winner. Somebody fetch the good biscuits.',
  ],
};

export const CHEEKY: Lines = {
  'five-beats-jack': [
    'You had the jack all along? Bless your heart.',
    'The jack strutted in like it owned the place. The five showed it the door.',
    'Poor jack. All dressed up and nowhere to go.',
    "Second-best is a lovely place to be. Ask the jack, it's there a lot.",
    'That jack was sure of itself for about four seconds.',
  ],
  'tiny-trump-wins': [
    "Beaten by a tiddler of a trump. Someone's going to be sore about that.",
    'A wee trump with a big mouth, and it backed it up.',
    'All that royalty on the table, and a little numbered trump nicks the lot. The cheek of it.',
    "That trump was so small you'd need your reading glasses. Still won, mind.",
    "Somebody counted their trumps. Somebody else didn't.",
  ],
  'all-five-tricks': [
    'All five. Ah, would you stop. Leave some for the rest of us.',
    'A clean sweep. Is it skill, or is the deck in on it? We may never know.',
    'Five tricks. The rest of the table has gone very quiet.',
    "All five tricks. Somebody's making the next pot of tea, and it isn't the winner.",
    "Five from five. There'll be no living with them now.",
  ],
  'bid-failed': [
    "That bid wrote a cheque the hand couldn't cash.",
    'Big talk at the bidding, small change at the end.',
    "Bold bid. Let's never speak of it again.",
    'The cards heard that bid and laughed out loud.',
    'Bidding like a lord, playing like a lodger.',
  ],
  'everyone-passed': [
    'Not one bid? Chickens, the lot of you. Lovely chickens.',
    "Everyone passed. Ye'd pass the salt slower.",
    'Nobody fancied it? Ye must all be holding rubbish. In they go.',
    "A table full of passes. I've seen braver sheep.",
  ],
  'close-finish': [
    "That close? Someone's going to want a recount.",
    'Won by a nose. The runners-up will be muttering about that last trick for days.',
    "So close I had to sit down. Well, I'm always sitting down. Still.",
    'A photo finish. Somebody fetch a tissue for the runners-up.',
    "Squeaked it. Don't let them tell you it was all skill.",
  ],
  'welcome-back': [
    'Back already? We were just talking about you. All good, mostly.',
    'The wanderer returns. We nearly gave your seat to the cat.',
    "Welcome back. We didn't touch your cards. Much.",
    'Ah, there you are. Was the kettle that far away?',
    'Back at last. We started a search party, and by search party I mean we said your name once.',
  ],
  'game-won': [
    'Game over. The winner may now be unbearable for exactly one week.',
    "And that's the game. Gracious in victory, now. Go on, try it.",
    'Game won. The rest will be blaming the shuffle in three, two, one…',
    "That's the lot. Winners, enjoy it. Everyone else, there's always the rematch.",
    'Done. Somebody write it down before the stories start growing.',
  ],
};
