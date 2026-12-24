/** Computer players: work out who still fits, ask what splits them best, and guess when few are left. */
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { cleanText, nearEnough, readGuess } from './names.ts';
import type { Person } from './people.ts';
import { answerTyped, peopleIn } from './questions.ts';
import type { Answer, Move, View } from './types.ts';

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you!;
  const offers = you.moves;
  const pick = <T>(from: readonly T[]): T => from[rng.below(from.length)]!;

  const naming = offers.find((o) => o.t === 'name');
  if (naming) return { t: 'name', text: pick(unseen(view)).name };
  if (offers.some((o) => o.t === 'answer')) return { t: 'answer', answer: judge(view) };

  const fits = stillFit(view);
  const guess = (who: Person): Move => ({ t: 'guess', text: who.name });
  /** Questions that would tell the ones still in it apart, and how many would say yes. */
  const useful = offers.flatMap((o) => {
    if (o.t !== 'ask') return [];
    const yes = fits.filter((x) => x.is.has(o.q)).length;
    return yes > 0 && yes < fits.length ? [{ q: o.q, off: Math.abs(yes - fits.length / 2) }] : [];
  });

  if (!fits.length) {
    // The name isn't on the list, or someone's answer was a slip. Ask what's left, then own up.
    const asks = offers.flatMap((o) => (o.t === 'ask' ? [o.q] : []));
    return asks.length ? { t: 'ask', q: pick(asks) } : { t: 'give-up' };
  }
  if (level === 'sharp') {
    if (fits.length <= 2 || !useful.length) return guess(pick(fits));
    const best = Math.min(...useful.map((u) => u.off));
    return { t: 'ask', q: pick(useful.filter((u) => u.off === best)).q };
  }
  // Gentle: asks whatever comes to mind, and can't resist a wild guess.
  if (!useful.length || fits.length <= 2 || (fits.length <= 12 && rng.below(3) === 0)) return guess(pick(fits));
  return { t: 'ask', q: pick(useful).q };
}

/** Names nobody in sight is wearing. */
function unseen(view: View): Person[] {
  const seen = new Set(view.seats.map((s) => s.name));
  return peopleIn(view.list).filter((x) => !seen.has(x.name));
}

/** Who this player could still be, from their own answers. */
function stillFit(view: View): Person[] {
  const notes = view.you!.notes;
  const wrong = new Set(notes.flatMap((n) => {
    const read = n.kind === 'guess' && n.answer === 'no' ? readGuess(n.text, view.list) : null;
    return read && typeof read === 'object' ? [read.who.name] : [];
  }));
  // The dealer never gives two people the same name, but players might.
  const from = view.picks === 'dealer' ? unseen(view) : peopleIn('everyone');
  return from.filter((x) => !wrong.has(x.name) && notes.every((n) => n.q === null || n.answer === 'not-sure' || x.is.has(n.q) === (n.answer === 'yes')));
}

/** Answers for another player, only when it's plain. */
function judge(view: View): Answer {
  const { seat, kind, text, q } = view.pending!;
  const name = view.seats[seat]!.name!;
  if (kind === 'guess') return nearEnough(text, name) ? 'yes' : 'no';
  const read = readGuess(name, 'everyone');
  if (typeof read === 'object') {
    if (q) return read.who.is.has(q) ? 'yes' : 'no';
    const known = answerTyped(text, read.who);
    if (known) return known;
  }
  // "Am I Bono?" is a guess in all but name.
  const asked = cleanText(text.replace(/\?+$/, ''), 80);
  const who = asked && /^am i /i.test(asked) ? readGuess(asked, 'everyone') : null;
  return who && typeof who === 'object' && typeof read === 'object' ? (who.who === read.who ? 'yes' : 'no') : 'not-sure';
}
