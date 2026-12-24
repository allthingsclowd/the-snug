/** Reading a typed name: forgiving about capitals, accents, spaces, punctuation and small slips. */
import type { Person } from './people.ts';
import { PEOPLE } from './people.ts';
import { peopleIn, plain } from './questions.ts';
import type { ListId } from './types.ts';

export const NAME_MAX = 40;
export const QUESTION_MAX = 80;

/** What a player typed, made safe to show: no control or invisible characters, one line, single spaces. Null if it won't do. */
export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string' || raw.length > 1000) return null;
  const text = raw.replace(/[\p{Zl}\p{Zp}\t\r\n]/gu, ' ').replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim();
  return text && [...text].length <= max && /[\p{L}\p{N}]/u.test(text) ? text : null;
}

/** Without spaces either, so "O' Riordan" and "van gogh" match however they are spaced. */
const key = (text: string): string => plain(text).replace(/ /g, '');
const guessKey = (text: string): string => key(plain(text).replace(/^(am i|i am|im|is it) /, '')).replace(/^the(?=.{4})/, '');

/** Words too common to know someone by. */
const VAGUE = new Set(['the', 'and', 'from', 'story', 'queen', 'king', 'princess', 'prince', 'count', 'lady', 'little', 'father', 'miss', 'captain', 'wonder', 'woman', 'boy', 'pig', 'duck', 'mouse', 'frog', 'mac', 'ii', 'viii', 'arc', 'white', 'hood', 'wonderland', 'builder', 'snow', 'postman', 'pat', 'bob', 'mr', 'mrs', 'doo', 'man', 'toy', 'red', 'riding', 'winnie']);

/** Every way of naming someone: in full, by another name, by surname; made-up people by any one of their names. */
const waysOf = (p: Person): { full: string[]; part: string[]; first: string | null } => {
  const words = plain(p.name).split(' ');
  const part = (p.is.has('fake') ? words : words.length > 1 ? words.slice(-1) : []).filter((w) => w.length > 2 && !VAGUE.has(w));
  return { full: [p.name, ...p.also].map(guessKey), part, first: !p.is.has('fake') && words.length > 1 ? words[0]! : null };
};
const WAYS = new Map(PEOPLE.map((p) => [p, waysOf(p)]));

/** How many slips apart two words are: a letter wrong, missing, extra, or two swapped. Stops counting past 2. */
function slips(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let n = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2]! + 1);
      row.push(n);
    }
    before = last;
    last = row;
  }
  return last[b.length]!;
}
const slipsAllowed = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

/** Who a guess means. `unclear` fits more than one ("Williams"); `unknown` is nobody on the list. */
export type Reading = { who: Person } | 'unclear' | 'unknown';

function exactly(people: readonly Person[], k: string): Reading {
  const full = people.filter((p) => WAYS.get(p)!.full.includes(k));
  if (full.length) return full.length === 1 ? { who: full[0]! } : 'unclear';
  // A real person's first name alone is never enough: there is always another Paul.
  if (people.some((p) => WAYS.get(p)!.first === k)) return 'unclear';
  const part = people.filter((p) => WAYS.get(p)!.part.includes(k));
  return part.length === 1 ? { who: part[0]! } : part.length ? 'unclear' : 'unknown';
}

function nearly(people: readonly Person[], k: string): Reading {
  const allowed = slipsAllowed(k.length);
  let best = allowed + 1;
  let near: Person[] = [];
  for (const p of people) {
    const { full, part } = WAYS.get(p)!;
    const n = Math.min(...[...full, ...part].map((w) => slips(k, w)));
    if (n < best) [best, near] = [n, [p]];
    else if (n === best && n <= allowed) near.push(p);
  }
  return near.length === 1 ? { who: near[0]! } : near.length ? 'unclear' : 'unknown';
}

/**
 * Reads a guess against the dealer's list. It depends only on what was typed and which list is in play, never on who
 * the guesser is, so asking them to be clearer gives nothing away.
 */
export function readGuess(text: string, list: ListId): Reading {
  const k = guessKey(text);
  if (!k) return 'unknown';
  // The list in play first, so a surname only one of them has is enough; then anyone else the dealer knows.
  for (const read of [exactly, nearly]) {
    for (const people of [peopleIn(list), PEOPLE]) {
      const found = read(people, k);
      if (found !== 'unknown') return found;
    }
  }
  return 'unknown';
}

/** The same name, give or take capitals, accents, spaces and punctuation. */
export const sameName = (a: string, b: string): boolean => guessKey(a) !== '' && guessKey(a) === guessKey(b);

/** For a computer judging a guess at a name somebody typed: near enough to say yes? */
export function nearEnough(guess: string, name: string): boolean {
  if (sameName(guess, name)) return true;
  const [a, b] = [readGuess(guess, 'everyone'), readGuess(name, 'everyone')];
  if (typeof a === 'object' && typeof b === 'object') return a.who === b.who;
  const [g, n] = [guessKey(guess), guessKey(name)];
  const surname = plain(name).split(' ').at(-1)!;
  return slips(g, n) <= slipsAllowed(n.length) || (g.length > 2 && g === surname);
}
