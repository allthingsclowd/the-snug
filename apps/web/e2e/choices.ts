/**
 * Every choice a player can have in every game, and how to make it with taps. `what` is what the player would say they
 * did: `every-choice.spec.ts` makes each of them at least once, so both sides of every choice are tried.
 */
import type { Locator, Page } from '@playwright/test';
import { cardName, goFish, rankName, rankOf, solitaire as sol, suitName, suitOf, whoAmI } from '@snug/engine';
import type { Card, Rank, Rng } from '@snug/engine';

export interface Choice {
  what: string;
  move: unknown;
  /** Makes this move on the screen, with the taps a player would use. */
  tap: (on: Screen) => Promise<void>;
  /** For a move the screen fills in itself, such as a suggested name. Otherwise it has to send exactly `move`. */
  accepts?: (sent: any) => boolean;
}

const the = (card: Card) => `the ${cardName(card)}`;
/** The first words of a card's button: "5 of hearts", "king of spades". */
export const spoken = (card: Card) => (/^\d/.test(rankOf(card)) ? `${rankOf(card)} of ${suitName(suitOf(card))}` : cardName(card));
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const NUMBER = ['no', 'one', 'two', 'three', 'four'];

export class Screen {
  readonly page: Page;
  readonly hand: Locator;
  constructor(page: Page) {
    this.page = page;
    this.hand = page.getByRole('region', { name: 'Your hand' });
  }
  button(name: string | RegExp, within: Page | Locator = this.page) { return within.getByRole('button', { name, exact: true }); }
  async press(...names: (string | RegExp)[]) { for (const name of names) await this.button(name).click(); }
  /** Taps cards in your hand. */
  async pick(...cards: Card[]) { for (const card of cards) await this.hand.getByRole('button', { name: new RegExp(`(^|: )${spoken(card)}\\b`) }).first().click(); }
  async type(label: string | RegExp, text: string) { await this.page.getByRole('textbox', { name: label }).fill(text); }
}

/** `state` is for the one thing a player can't see and has to get right in the end: who they are in Who Am I? */
type Choices = (view: any, rng: Rng, state: any) => Choice[];
const some = <T>(from: readonly T[], n: number, rng: Rng): T[] => {
  const left = [...from];
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(rng.below(left.length), 1)[0]!);
};

const trickGame: Choices = (view, rng) => {
  const { moves } = view.you;
  const robs = moves.some((m: any) => m.t === 'rob');
  const aceUp = view.turnUp && rankOf(view.turnUp) === 'A';
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'play': {
        const play = async (on: Screen) => { await on.pick(m.card); await on.press(`Play ${the(m.card)}`); };
        if (!robs) return [{ what: 'play a card', move: m, tap: play }];
        return [
          { what: 'say no to the turned-up card by playing another', move: m, tap: async (on) => { await on.pick(m.card); await on.press(`No, play ${the(m.card)}`); } },
          { what: 'say no to the turned-up card, then play', move: m, tap: async (on) => { await on.press('No'); await play(on); } },
          { what: 'say yes, think better of it, then play', move: m, tap: async (on) => { await on.press('Yes, take it', 'Don’t take it'); await play(on); } },
        ];
      }
      case 'rob': return [{
        what: aceUp ? 'take the ace you turned up' : 'take the turned-up card', move: m,
        tap: async (on) => { await on.press('Yes, take it'); await on.pick(m.discard); await on.press(`Give up ${the(m.discard)}`); },
      }];
      case 'keep': {
        const no = aceUp ? 'No, leave it there' : 'No, and say I have the ace';
        const what = aceUp ? 'leave the ace you turned up' : 'own up to the ace and leave the card';
        return [{ what, move: m, tap: (on) => on.press(no) }, { what: `say yes, think better of it, then ${what}`, move: m, tap: (on) => on.press('Yes, take it', 'Go back', no) }];
      }
      case 'bid': return [{ what: `bid ${m.amount}`, move: m, tap: (on) => on.press(`Bid ${m.amount}`) }];
      case 'take': return [{ what: 'match the bid as dealer', move: m, tap: (on) => on.press(`Match ${m.amount}`) }];
      case 'pass': return [{ what: 'pass', move: m, tap: (on) => on.press('Pass') }];
      case 'trumps': return [{ what: `name ${suitName(m.suit)} as trumps`, move: m, tap: (on) => on.press(capital(suitName(m.suit))) }];
      case 'throw': {
        const cards = some<Card>(m.from, m.count, rng);
        return [{ what: 'throw the extra cards away', move: { t: 'throw', cards }, tap: async (on) => { await on.pick(...cards); await on.press(`Throw away these ${m.count}`); } }];
      }
      default: throw new Error(`No way to make ${JSON.stringify(m)}`);
    }
  });
};

const switchGame: Choices = (view, rng) => {
  const { moves, hand, drew } = view.you;
  const fits = moves.some((m: any) => m.t === 'play');
  const owed = Boolean(view.owed);
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'play': {
        const held = hand.filter((c: Card) => rankOf(c) === rankOf(m.card));
        const one = { t: 'play', cards: [m.card] };
        const single = new RegExp(`^(Play|Only) ${the(m.card)}$`);
        const out: Choice[] = view.phase === 'drawn'
          ? [{ what: 'play the card you drew', move: one, tap: (on) => on.press('Play it') }, { what: 'tap the card you drew, and play it', move: one, tap: async (on) => { await on.pick(m.card); await on.press(single); } }]
          : [{ what: owed ? 'answer with a card instead of picking up' : 'play one card', move: one, tap: async (on) => { await on.pick(m.card); await on.press(single); } }];
        if (m.most > 1) {
          const cards = [m.card, ...some<Card>(m.more, m.most - 1, rng)];
          const all = cards.length === held.length;
          out.push({ what: 'play cards of one number together', move: { t: 'play', cards }, tap: async (on) => { await on.pick(...cards); await on.press(all ? /^Play (both|all) / : /^Play these /); } });
          if (all) {
            out.push({
              what: 'play every card of a number with one button', move: { t: 'play', cards },
              tap: async (on) => { await on.pick(m.card); await on.press(/^Play (both|all) /); },
              accepts: (sent) => sent.t === 'play' && sent.cards[0] === m.card && [...sent.cards].sort().join() === [...cards].sort().join(),
            });
          }
        }
        return out;
      }
      case 'suit': return [{ what: `change the suit to ${suitName(m.suit)}`, move: m, tap: (on) => on.press(capital(suitName(m.suit))) }];
      case 'draw': return [{
        what: owed ? 'pick up what you owe' : fits ? 'pick up though a card fits' : 'pick up because nothing fits',
        move: { t: 'draw' }, tap: (on) => on.press(owed ? /^Pick up \w+ cards$/ : 'Pick up a card'),
      }];
      case 'keep': return [{ what: fits ? `keep a drawn card that fits` : 'keep a drawn card that doesn’t fit', move: m, tap: (on) => on.press('Keep it') }];
      case 'pass': return [{ what: 'pass, with nothing left to pick up', move: m, tap: (on) => on.press('Pass') }];
      default: throw new Error(`No way to make ${JSON.stringify(m)} with ${drew}`);
    }
  });
};

const shithead: Choices = (view) => {
  const { moves, seat } = view.you;
  const mine = view.seats[seat];
  const from = view.you.hand.length ? 'hand' : 'up';
  const cards: Card[] = from === 'hand' ? view.you.hand : mine.up;
  const canPlay = moves.some((m: any) => m.t === 'play');
  const most = (rank: Rank) => moves.filter((m: any) => m.t === 'play' && m.rank === rank).length;
  const pile = `${view.pile.length === 1 ? '1 card' : `${view.pile.length} cards`}`;
  /** Cards of one rank are one stack, named by its first card. */
  const stack = (on: Screen, rank: Rank) => on.hand.getByRole('button', { name: new RegExp(`^(${cards.filter((c) => rankOf(c) === rank).map(spoken).join('|')})\\b`) }).click();
  const row = (on: Screen, name: string, card: Card) => on.button(new RegExp(`^${spoken(card)}$`), on.page.getByRole('group', { name })).click();
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'swap': return [{ what: 'swap a card before the start', move: m, tap: async (on) => { await row(on, 'Hand', m.give); await row(on, 'Table', m.take); await on.press(`Swap the ${rankName(rankOf(m.give))} for the ${rankName(rankOf(m.take))}`); } }];
      case 'ready': return [{ what: 'say you’re ready', move: m, tap: (on) => on.press('I’m ready') }];
      case 'play': {
        const n = most(m.rank);
        const where = from === 'hand' ? 'from your hand' : 'from your face-up cards';
        return [{
          what: m.count === n ? (n === 1 ? `play a card ${where}` : `play all of a number ${where}`) : 'play only some of a number', move: m,
          tap: async (on) => {
            await stack(on, m.rank);
            await on.press(m.count < n ? `Play only ${NUMBER[m.count]} of them` : n === 1 ? `Play the ${rankName(m.rank)}` : n === 2 ? /^Play both / : `Play all ${NUMBER[n]}`);
          },
        }];
      }
      case 'blind': return [{ what: 'turn over a face-down card', move: m, tap: (on) => on.press(`Face-down card ${m.at + 1}`, 'Turn it over and play it') }];
      case 'take': {
        if (m.with) {
          // With a card that fits picked, the screen offers to play it, so only one that doesn't fit can go up with the pile.
          if (most(m.with)) return [];
          return [{ what: canPlay ? 'take up the pile with a face-up card, though another fits' : 'take up the pile with a face-up card', move: m, tap: async (on) => { await stack(on, m.with); await on.press(`Take the ${rankName(m.with)} and the pile (${pile})`); } }];
        }
        if (!canPlay) return [{ what: 'pick up because nothing fits', move: m, tap: (on) => on.press(`Nothing fits: pick up the pile (${pile})`) }];
        const wrong = cards.map((c) => rankOf(c)).find((r) => !most(r));
        return [
          { what: 'pick up though a card fits', move: m, tap: (on) => on.press('Pick up pile') },
          ...(wrong ? [{ what: 'choose a card that doesn’t fit, then pick up', move: m, tap: async (on: Screen) => { await stack(on, wrong); await on.press('Pick up'); } }] : []),
        ];
      }
      default: throw new Error(`No way to make ${JSON.stringify(m)}`);
    }
  });
};

/** Taking a card, in both rummy games: with the buttons under your hand, or by tapping the pack or the pile. */
const drawing = (view: any, m: any): Choice[] => {
  const top: Card = view.discards.at(-1);
  return m.from === 'pack' ? [
    { what: 'take from the pack with the button', move: m, tap: (on) => on.press('Take from the pack') },
    { what: 'take from the pack by tapping it', move: m, tap: (on) => on.press(/^Take from the pack, /) },
  ] : [
    { what: 'take the turned-up card with the button', move: m, tap: (on) => on.press(`Take ${the(top)}`) },
    { what: 'take the turned-up card by tapping it', move: m, tap: (on) => on.press(/^Take the .+ from the pile$/) },
  ];
};

const gin: Choices = (view) => {
  const { moves } = view.you;
  const knocks = moves.filter((m: any) => m.t === 'knock');
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'draw': return drawing(view, m);
      case 'pass': return [{ what: 'leave the first card', move: m, tap: (on) => on.press('Leave it') }];
      case 'discard': return [{ what: knocks.length ? 'throw a card away though you could knock' : 'throw a card away', move: m, tap: async (on) => { await on.pick(m.card); await on.press(`Throw away ${the(m.card)}`); } }];
      case 'knock': {
        const move = { t: 'knock', card: m.card };
        const button = m.points ? new RegExp(`^Knock with ${m.points}\\b`) : /^Gin!/;
        const what = m.points ? 'knock' : 'go gin';
        return m === knocks[0]
          ? [{ what, move, tap: (on) => on.press(button) }]
          : [{ what: `${what}, throwing a card of your own choice`, move, tap: async (on) => { await on.pick(m.card); await on.press(button); } }];
      }
      default: throw new Error(`No way to make ${JSON.stringify(m)}`);
    }
  });
};

const rummy: Choices = (view) => {
  const { moves, melds, hand } = view.you;
  const kept = new Set(melds.flat());
  const same = (a: Card[], b: Card[]) => a.length === b.length && a.every((c) => b.includes(c));
  // The buttons that are there before any card is picked: two at most, sets and runs first.
  const ready = [
    ...melds.flatMap((x: Card[]) => moves.filter((m: any) => m.t === 'meld' && same(m.cards, x))),
    ...moves.filter((m: any, i: number) => m.t === 'layoff' && !kept.has(m.card) && moves.findIndex((x: any) => x.t === 'layoff' && x.card === m.card) === i),
  ].slice(0, 2);
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'draw': return drawing(view, m);
      case 'meld': return [
        { what: 'lay down a set or run you picked out', move: m, tap: async (on) => { await on.pick(...m.cards); await on.press(/^Lay down /); } },
        ...(ready.includes(m) ? [{ what: 'lay down a set or run with its button', move: m, tap: (on: Screen) => on.button(/^Lay down /).nth(ready.indexOf(m)).click() }] : []),
      ];
      case 'layoff': {
        // A card has a button for each of the first two places it could go.
        const places = moves.filter((x: any) => x.t === 'layoff' && x.card === m.card);
        const nth = places.indexOf(m);
        const mine = view.melds[m.meld].by === view.you.seat ? 'your own' : 'someone else’s';
        return [
          ...(nth < 2 ? [{ what: `add a card you picked to ${mine} set or run`, move: m, tap: async (on: Screen) => { await on.pick(m.card); await on.button(/^Add /).nth(nth).click(); } }] : []),
          ...(ready.includes(m) ? [{ what: 'add a card with its button', move: m, tap: (on: Screen) => on.button(new RegExp(`^Add ${the(m.card)} to `)).click() }] : []),
        ];
      }
      case 'discard': return [{ what: hand.length === 1 ? 'throw your last card away' : ready.length ? 'throw a card away though you could lay some down' : 'throw a card away', move: m, tap: async (on) => { await on.pick(m.card); await on.press(`Throw away ${the(m.card)}`); } }];
      default: throw new Error(`No way to make ${JSON.stringify(m)}`);
    }
  });
};

const fish: Choices = (view) => view.you.moves.map((m: any): Choice => {
  const held: Card[] = view.you.hand.filter((c: Card) => rankOf(c) === m.rank);
  return {
    what: `ask the player ${m.to} to your left`, move: m,
    tap: async (on) => {
      await on.hand.getByRole('button', { name: new RegExp(`^${spoken(held[0]!)}`) }).click();
      await on.hand.getByRole('button', { name: new RegExp(` for ${goFish.rankPlural(m.rank)}$`) }).nth(view.seats.filter((s: any) => s.seat !== view.you.seat && s.cards > 0).findIndex((s: any) => s.seat === m.to)).click();
    },
  };
});

const maid: Choices = (view) => view.you.moves.map((m: any): Choice => ({
  what: m.at === 0 ? 'take the first card' : m.at === view.fan.count - 1 ? 'take the last card' : 'take a card from the middle', move: m,
  tap: (on) => on.press(`Card ${m.at + 1} of ${view.fan.count}, face down`, new RegExp(`^Take card ${m.at + 1} from `)),
}));

const ace: Choices = (view) => {
  const { moves, next, seat, card } = view.you;
  const swap = moves.some((m: any) => m.t === 'swap');
  return moves.map((m: any): Choice => (m.t === 'keep'
    ? { what: swap ? (next === seat ? 'keep your card as dealer' : 'keep your card') : 'keep your king', move: m, tap: (on) => on.press(rankOf(card) === 'K' ? 'Keep your king' : 'Keep it') }
    : { what: next === seat ? 'swap with the pack as dealer' : 'swap with your neighbour', move: m, tap: (on) => on.press(next === seat ? 'Swap with the pack' : /^Swap with (?!the pack)/) }));
};

const bragging: Choices = (view) => view.you.moves.map((m: any): Choice => {
  switch (m.t) {
    case 'swap': return { what: 'swap one card', move: m, tap: async (on) => { await on.pick(m.give, m.take); await on.press(`Swap ${the(m.give)} for ${the(m.take)}`); } };
    case 'all': return { what: 'swap all three', move: m, tap: (on) => on.press('Swap all three') };
    case 'knock': return { what: 'knock', move: m, tap: (on) => on.press('Knock') };
    case 'keep': return { what: 'stay as you are after a knock', move: m, tap: (on) => on.press('Stay as you are') };
    default: throw new Error(`No way to make ${JSON.stringify(m)}`);
  }
});

/** Presses the plus or the minus until the button says this many, then the button. */
async function chips(on: Screen, says: RegExp, to: number) {
  const button = on.page.locator('.chip-stepper .primary');
  for (let i = 0; i < 60; i++) {
    const now = Number(((await button.textContent()) ?? '').match(says)?.[1]);
    if (now === to) return button.click();
    await on.page.locator(`.chip-stepper .${now < to ? 'more' : 'less'}`).click();
  }
  throw new Error(`The button never said ${to}`);
}

const pontoon: Choices = (view, rng) => view.you.moves.flatMap((m: any): Choice[] => {
  const split = view.hands[view.you.seat].length > 1 ? ' on a split hand' : '';
  const bank = view.phase === 'bank' ? 'as the bank, ' : '';
  const amounts = (what: string, says: RegExp): Choice[] => {
    const sums: [string, number][] = [['the least', m.min], ['the most', m.max]];
    if (m.max - m.min > 1) sums.push(['something between', m.min + 1 + rng.below(m.max - m.min - 1)]);
    return sums.map(([how, amount]) => ({ what: `${what} ${how}`, move: { t: m.t, amount }, tap: (on) => chips(on, says, amount) }));
  };
  switch (m.t) {
    case 'stake': return amounts('stake', /^Stake (\d+) chips?$/);
    case 'buy': return amounts('buy a card for', /^Buy a card for (\d+)$/);
    case 'twist': return [{ what: `${bank}twist${split}`, move: m, tap: (on) => on.press('Twist') }];
    case 'stick': return [{ what: `${bank}stick${split}`, move: m, tap: (on) => on.press(/^Stick on \d+$/) }];
    case 'split': return [{ what: split ? 'split again' : 'split a pair', move: m, tap: (on) => on.press('Split them') }];
    default: throw new Error(`No way to make ${JSON.stringify(m)}`);
  }
});

const poker: Choices = (view) => view.you.moves.flatMap((m: any): Choice[] => {
  switch (m.t) {
    case 'fold': return [{ what: 'fold', move: m, tap: (on) => on.press('Fold') }];
    case 'check': return [{ what: 'check', move: m, tap: (on) => on.press('Check') }];
    case 'call': return [{ what: m.allIn ? 'call with all you have' : 'call', move: { t: 'call' }, tap: (on) => on.press(m.allIn ? `Call ${m.amount}, all in` : `Call ${m.amount}`) }];
    case 'raise': {
      const fit = (n: number) => Math.min(m.max, Math.max(m.min, Math.round(n)));
      const share = (part: number) => fit(view.level + part * (view.pot + view.you.owe));
      const verb = m.bet ? 'bet' : 'raise';
      const sums: [string, string, number][] = [['the least', 'Least', m.min], ['half the pot', 'Half pot', share(0.5)], ['the pot', 'Pot', share(1)], ['all you have', 'All in', m.max]];
      const says = (to: number) => (to === m.max ? `All in: ${to}` : m.bet ? `Bet ${to}` : `Raise to ${to}`);
      const step = view.blinds[0];
      const out: Choice[] = sums.map(([how, preset, to]) => ({
        what: `${verb} ${how}`, move: { t: 'raise', to }, tap: (on) => on.press(m.bet ? 'Bet…' : 'Raise…', preset, says(to)),
      }));
      if (m.min + step < m.max) {
        const to = m.min + step;
        out.push({ what: `${verb} a little more than the least`, move: { t: 'raise', to }, tap: (on) => on.press(m.bet ? 'Bet…' : 'Raise…', `${step} ${step === 1 ? 'chip' : 'chips'} more`, says(to)) });
      }
      return out;
    }
    default: throw new Error(`No way to make ${JSON.stringify(m)}`);
  }
});

const parlour: Choices = (view, rng, state) => {
  const { moves, seat } = view.you;
  const list = whoAmI.peopleIn(view.list);
  const guess = (what: string, text: string): Choice => ({ what, move: { t: 'guess', text }, tap: async (on) => { await on.press('Guess who I am'); await on.type('I think I am…', text); await on.press('Guess'); } });
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'name': {
        const text = 'Daniel O’Donnell';
        return [
          { what: 'type a name for someone', move: { t: 'name', text }, tap: async (on) => { await on.press(/^Put a name on /); await on.type(/^A famous name for /, text); await on.press('Stick it on'); } },
          { what: 'take a suggested name for someone', move: { t: 'name', text: list[0]!.name }, tap: (on) => on.press(/^Put a name on /, 'Suggest someone', 'Stick it on'), accepts: (sent) => sent.t === 'name' && list.some((p) => p.name === sent.text) },
        ];
      }
      case 'ask': {
        const group = whoAmI.QUESTION_GROUPS.find((g) => g.questions.some((q) => q.id === m.q))!;
        const question = whoAmI.questionById(m.q)!;
        return [{ what: `ask about “${group.title}”`, move: m, tap: (on) => on.press(group.title, question.short, `Ask “${question.text}”`) }];
      }
      case 'ask-own': {
        const text = 'Would I like a cup of tea?';
        return [{ what: 'ask a question of your own', move: { t: 'ask-own', text }, tap: async (on) => { await on.press('Ask my own'); await on.type('Ask something with a yes or no answer', text); await on.press('Ask'); } }];
      }
      case 'guess': {
        const me: string = state.names[seat];
        const others = list.filter((p) => p.name !== me);
        return [guess('guess who you are, and be right', me), guess('guess who you are, and be wrong', others[rng.below(others.length)]!.name)];
      }
      case 'give-up': return [{ what: 'give up', move: m, tap: (on) => on.press('Guess who I am', 'I give up', 'Yes, give up and tell me') }];
      case 'answer': return [{ what: `say “${m.answer}” to a ${view.pending.kind}`, move: m, tap: (on) => on.press({ yes: 'Yes', no: 'No', 'not-sure': 'Not sure' }[m.answer as 'yes']) }];
      default: throw new Error(`No way to make ${JSON.stringify(m)} in seat ${seat}`);
    }
  });
};

const solitaire: Choices = (view) => {
  const { moves, hint } = view.you;
  /** A card's button. Only a strip of it may show, so it's tapped near its corner; and not so soon that it looks like a double tap. */
  const tapCard = async (on: Screen, card: Card) => {
    await on.page.waitForTimeout(260);
    await on.page.locator(`button[data-card="${card}"]`).click({ position: { x: 12, y: 8 } });
  };
  const go = (m: any): Choice[] => {
    const { worth, all } = sol.placesFor(view, m.card);
    const home = !view.waste.includes(m.card) && !view.columns.some((c: any) => c.up.includes(m.card));
    if (worth.length === 1 && !home) return worth[0] === m.to ? [{ what: m.to === 'home' ? 'send a card home with one tap' : 'move a card with one tap', move: m, tap: (on) => tapCard(on, m.card) }] : [];
    // Nowhere useful to go: the card says so, and stays.
    if (!worth.length || !all.includes(m.to)) return [];
    return [{
      what: home ? 'bring a card back from home' : m.to === 'home' ? 'choose home, of the places a card could go' : 'choose a column, of the places a card could go', move: m,
      tap: async (on) => {
        await tapCard(on, m.card);
        const place = m.to === 'home' ? on.page.locator('.kl-home.lit') : on.page.locator('.kl-col').nth(m.to);
        await place.getByRole('button', { name: /(^P|: p)ut the .+ here$|^Send the .+ home$/ }).click();
      },
    }];
  };
  return moves.flatMap((m: any): Choice[] => {
    switch (m.t) {
      case 'turn': return [{ what: view.stock ? 'turn cards from the pack' : 'go through the pack again', move: m, tap: (on) => on.press(view.stock ? /^The pack: turn / : 'Go through the pack again') }];
      case 'undo': return [{ what: 'undo', move: m, tap: (on) => on.press('Undo') }];
      case 'finish': return [{ what: 'let the rest go home by itself', move: m, tap: (on) => on.press('Finish it for me') }];
      // Asked for in the "New deal" box, which is only there when you play by yourself: see solitaire.spec.ts.
      case 'give-up': return [];
      case 'move': {
        const made = go(m);
        const hinted = hint?.t === 'move' && hint.card === m.card && hint.to === m.to;
        return hinted && made.length ? [...made, { ...made[0]!, what: 'ask for a hint, and do as it says', tap: async (on) => { await on.press('Hint'); await made[0]!.tap(on); } }] : made;
      }
      default: throw new Error(`No way to make ${JSON.stringify(m)}`);
    }
  });
};

export const CHOICES: Record<string, Choices> = {
  solitaire,
  'twenty-five': trickGame, 'forty-five': trickGame, 'one-hundred-and-ten': trickGame,
  switch: switchGame, shithead, 'gin-rummy': gin, rummy, 'go-fish': fish, 'old-maid': maid, 'chase-the-ace': ace, 'bastard-brag': bragging,
  pontoon, 'texas-holdem': poker, 'who-am-i': parlour,
};
