/**
 * SAMPLES: every line needs the owner's approval (Wayfinder: How rude is rude?)
 *
 * Rude means mild swearing and slagging about how someone plays, never about who they are: no slurs, and nothing
 * about appearance, age, gender or nationality. Only heard when the group, every seated person and the room (no
 * children) all allow it. No line names a card unless every player has seen it face up.
 */
import type { Lines } from './banter-lines.ts';

export const RUDE: Lines = {
  'five-beats-jack': [
    'The jack got absolutely flattened by the five. Brutal stuff altogether.',
    "Led the jack into the five? That's a bloody expensive way to learn the pecking order.",
    'Bollocks to the jack. The five eats jacks for breakfast.',
    'Some eejit thought the jack was safe. The five had other ideas.',
    'Feck me, the five just mugged the jack in broad daylight.',
  ],
  'tiny-trump-wins': [
    "Beaten by that little trump? Ah, for feck's sake.",
    "A titchy trump took the lot. Somebody wasn't counting, were they?",
    "That's one of the smallest trumps in the pack, and it still made a holy show of ye.",
    'Bloody hell, a tiddler of a trump scooping the trick. Mortifying.',
    'Ye let that wee trump win? Shocking play. Shocking.',
  ],
  'all-five-tricks': [
    "All five tricks. The rest of ye played like you'd your oven gloves on.",
    'A clean sweep. Jaysus, did anyone else bother turning up?',
    "Five tricks. That's not a game, that's a bloody mugging.",
    'All five, and the rest of the table defended like a sieve.',
    'Five out of five. The rest of ye might as well have been playing snap.',
  ],
  'bid-failed': [
    'That bid was pure bollocks, and the cards knew it.',
    'Bid big, played shite. A classic.',
    'What in the name of God was that bid? Points off, and deservedly so.',
    "That bid had notions. Feckin' notions.",
    'Bidding like a millionaire on the hand of a pauper. Off with the points.',
  ],
  'everyone-passed': [
    'Nobody bid? Ye shower of chickens.',
    "All passed. Christ, it's like a wake in here.",
    'Not one of ye had the guts to bid. Deal the bloody things again.',
    'Pass, pass, pass. Riveting stuff. Shuffle up, for feck’s sake.',
  ],
  'close-finish': [
    'That was tighter than a duck’s arse. Well played, all.',
    'Won by a hair. The runners-up will be cursing that last trick till Christmas.',
    'Jaysus, that was close. My nerves are in bits.',
    'Close enough to make a bishop swear. Fair play.',
    'A whisker in it. Whoever played that daft card halfway through knows who they are.',
  ],
  'welcome-back': [
    "Back at last. Thought you'd done a runner when the cards turned bad.",
    "Oh, look who's decided to grace us. Sit down, the game won't play itself.",
    'Welcome back. Your last hand was so bad we nearly binned it for you.',
    'Back, are ye? Grand. Try and play better than last time, for God’s sake.',
    "There you are. We were about to deal you out, ya divil.",
  ],
  'game-won': [
    'Game over. Some of that card play was shite. The winners, though: fair bloody play.',
    "That's the game. Somebody owes somebody a pint, and it isn't the winner.",
    'Done. The winners played a blinder; the rest played like a bag of spanners.',
    'Game won, and not a minute too soon. Some of that play was rotten.',
    "The game's over. Go on, gloat. You've earned it, ya chancer.",
  ],
};
