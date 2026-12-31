/**
 * The pictures beside the rules: which cards to draw, and what to say under them. Data only, so the tests can hold every
 * one of them up against the rules engine. `PICTURES` goes with the coach's sentences; `guide` is the quick guide that
 * opens over a game, and follows that group's house rules.
 */
import { SUITS, suitName } from '@snug/engine';
import type { Card, chaseTheAce, pontoon, rummy, shithead, spoilFive, Suit, switchGame } from '@snug/engine';

export interface Row {
  /** In the order drawn. 'back' is a card face down. */
  cards?: (Card | 'back')[];
  /** Paper notes, for the game with no cards. */
  notes?: string[];
  /** What the picture shows, in words. It must make sense without the picture. */
  says: string;
  /** Best first: drawn with a › between the cards. */
  ranked?: boolean;
  /** The cards that matter, ringed in gold. */
  lit?: Card[];
  /** The second card may, or may not, go on the first. */
  ok?: boolean;
}
export interface Section { title: string; rows: Row[] }

const backs = (n: number): 'back'[] => Array.from({ length: n }, () => 'back');

const BEST_THREE: Row = { cards: ['5H', 'JH', 'AH'], ranked: true, says: 'The best three, when hearts are trumps' };
const TRICK: Row = { cards: ['KC', '4H', '9C'], lit: ['4H'], says: 'The only trump wins: five points' };
const RED_AND_BLACK: Row[] = [
  { cards: ['10D', '2D'], ranked: true, says: 'Red: high wins' },
  { cards: ['2S', '10S'], ranked: true, says: 'Black: low wins' },
];
const SET: Row = { cards: ['8C', '8D', '8S'], says: 'A set: the same number' };
const RUN: Row = { cards: ['4H', '5H', '6H'], says: 'A run: in a row, in one suit' };
const JOINS: Row = { cards: ['4H', '5H', '6H', '7H'], lit: ['7H'], says: 'The seven joins the run' };
const TAKE: Row[] = [{ cards: ['back'], says: 'From the pack' }, { cards: ['9D'], says: 'Or from the pile' }];
const PONTOON: Row = { cards: ['AS', 'KS'], says: 'Pontoon: an ace with a ten or a picture' };
const OLD_MAID: Row = { cards: ['QS'], says: 'The Old Maid: a queen with no partner' };

/** One entry for each of the coach's sentences in rules-text.ts, after the welcome. Empty where words do better. */
export const PICTURES: Record<string, Row[][]> = {
  'twenty-five': [
    [{ cards: ['7H'], says: 'A heart is turned up, so hearts are trumps' }],
    [{ cards: ['AH'], says: 'You hold the ace of trumps' }, { cards: ['7H'], says: 'So you may swap a card for this' }],
    [{ cards: ['9C'], says: 'A club is led' }, { cards: ['4C', '2H'], says: 'Play a club, or a trump' }],
    [BEST_THREE],
    [TRICK, ...RED_AND_BLACK],
  ],
  'forty-five': [
    [BEST_THREE],
    [{ cards: ['5H'], says: 'The best trump played: five extra' }],
    [TRICK],
    RED_AND_BLACK,
  ],
  'one-hundred-and-ten': [
    [{ cards: backs(5), says: 'Five spare cards, face down' }],
    [{ notes: ['10', '15', '20', '25', '60'], says: 'The bids' }],
    [BEST_THREE],
    [TRICK, { cards: ['5H'], says: 'The best trump: five extra' }],
    RED_AND_BLACK,
  ],
  'who-am-i': [
    [{ notes: ['Cleopatra', 'Mozart', '?'], says: 'You see everyone’s name but your own' }],
    [{ notes: ['Am I a singer?'], says: 'Yes or no, nothing else' }],
    [{ notes: ['Yes'], says: 'Go again' }, { notes: ['No'], says: 'Next player' }],
    [],
    [{ notes: ['Am I Mozart?'], says: 'Your guess, instead of a question' }],
    [],
    [],
  ],
  shithead: [
    [],
    [{ cards: backs(3), says: 'Face down: no looking' }, { cards: ['KH', '2D', '10S'], says: 'Face up: your best cards' }],
    [{ cards: ['9C', 'QD'], ok: true, says: 'A queen goes on a nine' }, { cards: ['9S', '4H'], ok: false, says: 'A four doesn’t' }],
    [{ cards: ['2S'], says: 'Goes on anything' }, { cards: ['10H'], says: 'Clears the pile' }, { cards: ['6C', '6D', '6H', '6S'], says: 'So do four of a kind' }],
    [],
    [{ cards: ['KH', '2D', '10S'], says: 'Now these' }],
    [{ cards: backs(3), says: 'And last of all, these' }],
  ],
  switch: [
    [],
    [{ cards: ['7H'], says: 'On the pile' }, { cards: ['7C', 'KH'], says: 'Either goes: a seven, or a heart' }],
    [{ cards: ['back'], says: 'Nothing fits? Pick one up' }],
    [{ cards: ['AS'], says: 'Goes on anything, and you pick the suit' }],
    [{ cards: ['2D'], says: 'Pick up two' }, { cards: ['2C', '2H'], says: 'Two of them: pick up four' }],
    [{ cards: ['8C'], says: 'Miss a turn' }, { cards: ['JD'], says: 'Back the other way' }],
    [{ cards: ['9S'], says: 'Last card!' }],
  ],
  'gin-rummy': [
    [SET, RUN],
    TAKE,
    [{ cards: ['KC'], says: 'Ten' }, { cards: ['AD'], says: 'One' }, { cards: ['7S'], says: 'Seven' }],
    [{ cards: ['2C', '3D', '4S'], says: 'Nine left over: you may knock' }],
    [JOINS],
    [],
    [],
    [],
  ],
  rummy: [
    [],
    TAKE,
    [SET, RUN],
    [JOINS],
    [{ cards: ['QC'], says: 'Throw one away to finish' }],
    [{ cards: ['KC'], says: 'Ten' }, { cards: ['AD'], says: 'One' }, { cards: ['7S'], says: 'Seven' }],
    [],
  ],
  'chase-the-ace': [
    [{ cards: ['KC', '9D', '4S', 'AH'], ranked: true, says: 'Best to worst' }],
    [{ cards: ['back'], says: 'One card, and only you look' }],
    [{ cards: ['3C'], says: 'Low: swap it' }, { cards: ['JD'], says: 'High: keep it' }],
    [{ cards: ['KS'], says: 'A king stops the swap' }],
    [{ cards: ['back'], says: 'The dealer cuts the pack' }],
    [{ cards: ['9H', '4C', 'JD', '2S'], lit: ['2S'], says: 'The two loses a life' }],
    [],
    [],
  ],
  'bastard-brag': [
    [{ cards: backs(3), says: 'Yours: only you look' }, { cards: ['8C', 'JD', '4S'], says: 'The middle: for everyone' }],
    [{ cards: ['9H', 'JD'], says: 'Swap one for one' }],
    [{ cards: ['3C', '3H', '3S'], says: 'Three threes: the best of all' }, { cards: ['7H', '8H', '9H'], says: 'A running flush' }],
    [{ cards: ['9C', '10D', 'JS'], says: 'A run' }, { cards: ['2S', '8S', 'KS'], says: 'A flush' }],
    [{ cards: ['AC', '2D', '3H'], says: 'The best run' }],
    [],
    [],
    [{ cards: ['KC', '9D', '4H'], says: 'Only king high: this loses a life' }],
    [],
  ],
  'go-fish': [
    [{ cards: ['7C', '7D', '7H', '7S'], says: 'A book of sevens' }],
    [{ cards: ['back'], says: 'The pool' }],
    [{ cards: ['7C', '7H', 'KD'], says: 'You may ask for sevens or kings' }],
    [{ cards: ['7D', '7S'], says: 'You get every seven they have' }],
    [{ cards: ['back'], says: 'Go fish!' }],
    [],
    [],
  ],
  'old-maid': [
    [OLD_MAID],
    [{ cards: ['7C', '7H'], says: 'A pair' }, { cards: ['KS', 'KD'], says: 'A pair' }],
    [{ cards: backs(4), says: 'Tap one of theirs' }],
    [{ cards: ['9C', '9D'], says: 'It matches: down they go' }],
    [{ cards: ['QS'], says: 'Say nothing!' }],
    [],
    [],
  ],
  pontoon: [
    [{ cards: ['KH', '8C'], says: 'Eighteen' }, { cards: ['AD', '6S'], says: 'Seven or seventeen' }],
    [{ cards: ['9H'], says: 'Look, then put a stake on it' }],
    [{ cards: ['9C', '7D'], says: 'Sixteen: stick, twist or buy' }],
    [{ cards: ['KD', '8S', '5C'], says: 'Twenty-three: bust' }],
    [{ ...PONTOON, says: 'Pontoon' }, { cards: ['2C', '3H', '4D', '4S', '6C'], says: 'Five card trick' }],
    [{ cards: ['8C', '8H'], says: 'The same number: you may split' }],
    [PONTOON],
    [],
  ],
  'texas-holdem': [
    [{ cards: ['AS', 'KD'], says: 'Only you see these' }, { cards: ['KH', '7C', '2D', 'KS', '9H'], says: 'Everyone shares these' }],
    [{ cards: ['KD', 'KH', 'KS', 'AS', '9H'], lit: ['KD', 'KH', 'KS'], says: 'Your best five: three kings' }],
    [],
    [{ cards: ['KH', '7C', '2D'], says: 'First three' }, { cards: ['KS'], says: 'One more' }, { cards: ['9H'], says: 'The last' }],
    [{ cards: ['9C', '9D'], says: 'A pair: near the bottom' }, { cards: ['5H', '6H', '7H', '8H', '9H'], says: 'The top. Tap ? in the game to see all ten' }],
    [],
    [],
    [],
  ],
  solitaire: [
    [{ cards: ['AS', '2S', '3S'], says: 'Home, one suit at a time, ace first' }],
    [{ cards: ['6S', '5H'], ok: true, says: 'Red on black' }, { cards: ['6C', '5S'], ok: false, says: 'Not black on black' }],
    [],
    [{ cards: ['back', 'QH'], says: 'Move the queen, and the card under her turns over' }],
    [{ cards: ['KC'], says: 'Only a king in an empty column' }],
    [{ cards: ['back'], says: 'Tap the pack for more' }],
    [],
  ],
};

/** The house rules of the game being played, as its engine names them. Empty on the help pages, which have no game to ask. */
const rulesOf = <C>(view: unknown): Partial<C> => (view as { config?: C } | null)?.config ?? {};

const yourGo = (...rows: Row[]): Section => ({ title: 'On your go', rows });

/** The quick guide: the few things worth a glance in the middle of a game. */
export function guide(gameId: string, view: unknown): Section[] {
  switch (gameId) {
    case 'twenty-five':
    case 'forty-five':
    case 'one-hundred-and-ten': {
      const v = (view ?? {}) as Partial<spoilFive.View>;
      const bonus = v.bonus ?? (gameId === 'twenty-five' ? 0 : 5);
      const target = v.target ?? { 'twenty-five': 25, 'forty-five': 45 }[gameId as string] ?? 110;
      // Drawn in this deal's trumps, so a picture never shows a "trump" that isn't one just now.
      const trumps = v.trumps ?? 'H';
      const [led, other] = SUITS.filter((s) => s !== trumps) as [Suit, Suit];
      const of = (rank: string, suit: Suit) => `${rank}${suit}` as Card;
      const suit = suitName(led).slice(0, -1);
      const only = v.config?.auction?.onlyBidderWins ? ', but only a player who wins the bid can finish' : '';
      const rows: Row[] = [
        { cards: [of('K', led), of('4', trumps), of('9', led)], lit: [of('4', trumps)], says: `When ${suitName(trumps)} are trumps, even a small one beats the other suits.` },
        { cards: [of('9', led), of('K', led), of('K', other)], lit: [of('K', led)], says: 'No trump played? The best card of the suit that was led wins.' },
      ];
      if (bonus) rows.push({ cards: [of('5', trumps)], says: `The best trump played in the deal gets ${bonus === 6 ? 'six' : 'five'} extra. This one can’t be beaten.` });
      return [
        { title: `Five points a trick, first to ${target}${only}`, rows },
        { title: 'What you may play', rows: [
          { cards: [of('9', led), of('4', led), of('2', trumps)], lit: [of('4', led), of('2', trumps)], says: `When a ${suit} is led: a ${suit} or a trump. If you have neither, anything.` },
          { cards: [of('5', trumps), of('J', trumps), 'AH'], says: 'When a trump is led you must play one, but you may keep these back unless a better trump was led.' },
        ] },
      ];
    }
    case 'who-am-i':
      return [yourGo(
        { notes: ['Am I a singer?'], says: 'Ask something with a yes or no answer.' },
        { notes: ['Yes'], says: 'You go again.' },
        { notes: ['No'], says: 'The go passes on.' },
        { notes: ['Am I Mozart?'], says: 'Guess when you think you know. A wrong guess costs you your go.' },
      )];
    case 'shithead': {
      const c = rulesOf<shithead.Config>(view);
      const special: Row[] = [
        { cards: ['2S'], says: 'Goes on anything, and anything goes on it.' },
        { cards: ['10H'], says: 'Goes on anything, clears the pile, and you go again.' },
      ];
      if (c.sevensLow) special.push({ cards: ['7D'], says: 'The next player must play a seven or lower, or a card that goes on anything.' });
      if (c.eightsClear) special.push({ cards: ['8C'], says: 'See-through: goes on anything, and you beat the card under it.' });
      special.push({ cards: ['6C', '6D', '6H', '6S'], says: 'Four of a kind clears the pile too.' });
      return [
        { title: 'Special cards', rows: special },
        yourGo(
          { cards: ['9C', 'QD'], ok: true, says: 'Play the same or higher. Aces are high.' },
          { cards: ['9S', '4H'], ok: false, says: 'Too low. If you can’t play, pick up the pile.' },
        ),
        { title: 'Which cards, when', rows: [
          { cards: ['JC', '5D', '9H'], says: 'First your hand, while you have one.' },
          { cards: ['KH', '2D', '10S'], says: 'Then your face-up cards.' },
          { cards: backs(3), says: 'Then your face-down ones, blind.' },
        ] },
      ];
    }
    case 'switch': {
      const c = rulesOf<switchGame.Config>(view);
      return [
        { title: 'Special cards', rows: [
          { cards: ['AS'], says: 'You pick the next suit. It goes on anything, except when you have cards to pick up.' },
          { cards: ['2D'], says: 'The next player picks up two, unless they play a two as well.' },
          { cards: ['8C'], says: 'The next player misses a turn.' },
          ...(c.jacks === 'black'
            ? [{ cards: ['JS', 'JC'], says: 'The next player picks up five, unless they play a jack.' }, { cards: ['JD'], says: 'A red jack cancels it.' }] as Row[]
            : [{ cards: ['JD'], says: c.players === 2 ? 'Does nothing special with only two playing.' : 'Turns the play round the other way.' }] as Row[]),
        ] },
        yourGo(
          { cards: ['7H', '7C'], says: 'Match the number.' },
          { cards: ['7H', 'KH'], says: 'Or match the suit.' },
          ...(c.several === false ? [] : [{ cards: ['7C', '7S'], says: 'Two or more the same can go down together.' }] as Row[]),
        ),
      ];
    }
    case 'gin-rummy':
      return [
        { title: 'What to collect', rows: [SET, RUN] },
        { title: 'What’s left over counts against you', rows: [
          { cards: ['KC', 'QD', 'JS'], says: 'Pictures are ten each.' },
          { cards: ['AD', '7S'], says: 'Aces are one, and the rest are what they say.' },
          { cards: ['2C', '3D', '4S'], says: 'Nine left over. With ten or less, you may knock.' },
        ] },
        { title: 'After a knock', rows: [{ ...JOINS, says: 'The other player’s spare seven joins the run, so it no longer counts against them.' }] },
      ];
    case 'rummy': {
      const c = rulesOf<rummy.Config>(view);
      const both = c.aces === 'both';
      return [
        { title: 'What to put down', rows: [SET, RUN, ...(both ? [{ cards: ['QS', 'KS', 'AS'], says: 'Aces can be high as well as low.' }] as Row[] : []), c.ownFirst ? { ...JOINS, says: 'The seven joins the run, but only once you’ve put down some of your own.' } : JOINS] },
        { title: 'Caught holding cards', rows: [
          { cards: ['KC', 'QD', 'JS'], says: 'Pictures are ten each.' },
          { cards: ['AD', '7S'], says: `Aces are ${both ? 'fifteen' : 'one'}, and the rest are what they say.` },
        ] },
        yourGo({ cards: ['back'], says: 'Take one, from the pack or the pile.' }, { cards: ['QC'], says: 'Throw one away to finish.' }),
      ];
    }
    case 'chase-the-ace':
      return [
        { title: 'What’s high, what’s low', rows: [{ cards: ['KC', 'QD', 'JS', '10H', '2D', 'AH'], ranked: true, says: 'Best to worst. The lowest loses a life.' }] },
        yourGo(
          { cards: ['3C'], says: 'Low? Swap it with the next player. The dealer swaps with the pack.' },
          { cards: ['JD'], says: 'High? Keep it.' },
          { cards: ['KS'], says: 'A king is safe, and stops anyone swapping with you.' },
          ...((view as chaseTheAce.View | null)?.dealerKing === 'life' ? [{ cards: ['back', 'KH'], says: 'If the dealer cuts a king from the pack, the dealer loses a life.' }] as Row[] : []),
        ),
      ];
    case 'bastard-brag':
      return [
        { title: 'Good hands, best first', rows: [
          { cards: ['3C', '3H', '3S'], says: 'Three of a kind. Three threes are best, then aces, kings and so on down.' },
          { cards: ['7H', '8H', '9H'], says: 'A running flush: three in a row, one suit.' },
          { cards: ['9C', '10D', 'JS'], says: 'A run: three in a row, any suits. Ace, two, three is the best.' },
          { cards: ['2S', '8S', 'KS'], says: 'A flush: all one suit.' },
          { cards: ['7C', '7D', 'QH'], lit: ['7C', '7D'], says: 'A pair.' },
          { cards: ['KC', '9D', '4H'], lit: ['KC'], says: 'High card: none of these, so your best card counts.' },
        ] },
        yourGo(
          { cards: ['9H', 'JD'], says: 'Swap one of yours for one in the middle, or swap all three.' },
          { says: 'Happy with your hand? Knock. Everyone else gets one more go, then the worst hand loses a life.' },
          { says: 'You can’t knock on your first go.' },
          { says: 'If there’s a tie for worst, they all lose a life, unless that would put everyone out.' },
        ),
      ];
    case 'go-fish':
      return [
        { title: 'What to collect', rows: [{ cards: ['7C', '7D', '7H', '7S'], says: 'All four alike make a book. Most books wins.' }] },
        yourGo(
          { cards: ['7C', '7H', 'KD'], says: 'With these you may ask for sevens or kings, and nothing else.' },
          { cards: ['7D', '7S'], says: 'If they have any, you get them all, and ask again.' },
          { cards: ['back'], says: 'If not, go fish: take one from the pool.' },
        ),
      ];
    case 'old-maid':
      return [
        { title: 'Get rid of pairs', rows: [
          { cards: ['7C', '7H'], says: 'A pair: the same number, any suits.' },
          { cards: ['KS', 'KD'], says: 'A pair of kings.' },
        ] },
        { title: 'Don’t get stuck with her', rows: [{ ...OLD_MAID, says: 'The odd queen out. Whoever has her at the end loses.' }] },
        yourGo({ cards: backs(4), says: 'Take one of the cards held out to you, without seeing it.' }),
      ];
    case 'pontoon':
      return [
        { title: 'Winning hands, best first', rows: [
          { ...PONTOON, says: 'Pontoon: an ace with a ten or a picture. Paid double.' },
          { cards: ['2C', '3H', '4D', '4S', '6C'], says: 'Five card trick: five cards and not bust. Paid double.' },
          { cards: ['7C', '6D', '8H'], says: 'Twenty-one in three or four cards.' },
          { cards: ['KH', '9S'], says: 'Then the nearest to twenty-one. The bank wins ties.' },
          { cards: ['KD', '8S', '5C'], says: 'Over twenty-one is bust, and your stake is lost.' },
        ] },
        { title: 'What cards count', rows: [
          { cards: ['KC', 'QD', 'JS'], says: 'Pictures are ten each.' },
          { cards: ['AD'], says: 'An ace is one or eleven, whichever suits you.' },
          { cards: ['9C', '7D'], says: `You need ${rulesOf<pontoon.Config>(view).stickOn === 16 ? 'sixteen' : 'fifteen'} or more to stick, unless you have the bank.` },
        ] },
      ];
    case 'texas-holdem':
      return [{ title: 'Winning hands, best first', rows: [
        { cards: ['10H', 'JH', 'QH', 'KH', 'AH'], says: 'Royal flush: ten to ace, one suit' },
        { cards: ['5S', '6S', '7S', '8S', '9S'], says: 'Straight flush: five in a row, one suit' },
        { cards: ['QC', 'QD', 'QH', 'QS', '4D'], lit: ['QC', 'QD', 'QH', 'QS'], says: 'Four of a kind' },
        { cards: ['JC', 'JD', 'JS', '8C', '8H'], says: 'Full house: three of one, two of another' },
        { cards: ['2D', '6D', '9D', 'JD', 'KD'], says: 'Flush: all one suit' },
        { cards: ['6C', '7D', '8S', '9H', '10C'], says: 'Straight: five in a row, any suits' },
        { cards: ['7C', '7H', '7S', 'KD', '2S'], lit: ['7C', '7H', '7S'], says: 'Three of a kind' },
        { cards: ['KC', 'KS', '5D', '5H', '9C'], lit: ['KC', 'KS', '5D', '5H'], says: 'Two pairs' },
        { cards: ['10D', '10S', 'AC', '6H', '3C'], lit: ['10D', '10S'], says: 'A pair' },
        { cards: ['AD', 'JH', '8D', '5C', '2H'], lit: ['AD'], says: 'High card: none of these, so your best card counts' },
      ] }];
    case 'solitaire':
      return [
        { title: 'In the columns', rows: [
          { cards: ['6S', '5H'], ok: true, says: 'One lower, and the other colour.' },
          { cards: ['6C', '5S'], ok: false, says: 'Not the same colour.' },
          { cards: ['KC'], says: 'Only a king goes in an empty column.' },
        ] },
        { title: 'At the top', rows: [{ cards: ['AS', '2S', '3S'], says: 'Home: one suit each, from the ace up to the king.' }] },
      ];
    default:
      return [];
  }
}
