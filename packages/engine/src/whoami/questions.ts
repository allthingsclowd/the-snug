/** The ready-made questions, and reading a typed one well enough to answer it from the list. */
import type { Person } from './people.ts';
import { PEOPLE } from './people.ts';
import type { Answer, ListId } from './types.ts';

export type QuestionId =
  | 'woman' | 'fake' | 'alive' | 'old' | 'ie' | 'gb' | 'us' | 'eu'
  | 'sport' | 'football' | 'music' | 'band' | 'screen' | 'comedy' | 'science' | 'politics' | 'explorer'
  | 'writer' | 'art' | 'nobel' | 'royal' | 'book' | 'legend' | 'animal' | 'toon' | 'powers';

export interface Question {
  id: QuestionId;
  /** Asked in full. */
  text: string;
  /** For a small button, and for the list of answers. */
  short: string;
  /** Other ways of typing it, after "am I", "was I", "do I" and the like. */
  also: string[];
}

const q = (id: QuestionId, short: string, text: string, ...also: string[]): Question => ({ id, short, text, also });

export const QUESTION_GROUPS: readonly { title: string; questions: readonly Question[] }[] = [
  {
    title: 'Who I am',
    questions: [
      q('woman', 'A woman or girl', 'Am I a woman or a girl?', 'woman', 'girl', 'female', 'lady'),
      q('fake', 'Made up', 'Am I made up, or from a legend?', 'made up', 'fictional', 'fictional character', 'fictional person', 'imaginary', 'not real', 'character'),
      q('ie', 'Irish', 'Am I Irish?', 'irish', 'from ireland', 'irishman', 'irishwoman'),
      q('alive', 'Alive today', 'Am I a real person who is alive today?', 'alive', 'alive today', 'still alive', 'living', 'still living', 'alive now'),
      q('old', 'Born before 1900', 'Am I a real person, born before 1900?', 'born before 1900'),
      q('gb', 'British', 'Am I British?', 'british', 'from britain', 'from great britain', 'from the uk'),
      q('us', 'American', 'Am I American?', 'american', 'from america', 'from the usa', 'from the us', 'from the states', 'from the united states'),
      q('eu', 'Mainland Europe', 'Am I from mainland Europe?', 'from mainland europe', 'from the continent'),
    ],
  },
  {
    title: 'Famous for',
    questions: [
      q('sport', 'Sport', 'Am I known for sport?', 'known for sport', 'famous for sport', 'in sport', 'sportsperson', 'sports person', 'sports star', 'play sport', 'play sports'),
      q('football', 'Football', 'Am I known for football?', 'known for football', 'famous for football', 'footballer', 'play football', 'soccer player', 'football player'),
      q('music', 'Music', 'Am I known for music?', 'known for music', 'famous for music', 'musician', 'in music'),
      q('band', 'Being in a band', 'Am I famous for being in a band or a group?', 'in band', 'in group', 'in pop group', 'in rock band'),
      q('screen', 'Films or TV', 'Am I known for films or TV?', 'in films', 'on tv', 'on television', 'in film', 'in movie', 'in movies', 'film star', 'movie star', 'known for films', 'known for tv', 'in films or tv'),
      q('comedy', 'Comedy', 'Am I a comedian, or from a comedy?', 'comedian', 'from comedy', 'in comedy', 'known for comedy'),
      q('science', 'Science', 'Am I known for science, medicine or inventions?', 'scientist', 'known for science', 'famous for science', 'in science'),
      q('politics', 'Politics', 'Am I known for politics or campaigning?', 'politician', 'in politics', 'known for politics', 'famous for politics'),
      q('explorer', 'Exploring', 'Am I an explorer, a pilot or an astronaut?', 'explorer'),
    ],
  },
  {
    title: 'More',
    questions: [
      q('writer', 'Writer', 'Am I known for writing?', 'writer', 'author', 'known for writing', 'famous for writing', 'write', 'write books'),
      q('art', 'Artist', 'Am I known for painting or drawing?', 'artist', 'painter', 'known for art', 'known for painting', 'paint'),
      q('nobel', 'Nobel winner', 'Did I win a Nobel Prize?', 'win nobel prize', 'nobel prize winner', 'nobel winner'),
      q('royal', 'Royal', 'Am I a king, a queen, a prince or a princess?', 'royal', 'royalty', 'in royal family'),
      q('book', 'From a book', 'Did I first appear in a storybook or a novel?', 'character in book', 'character from book', 'from book', 'in book'),
      q('legend', 'From an old tale', 'Am I from a fairy tale or an old legend?', 'from fairy tale', 'from legend', 'in fairy tale', 'legend', 'from old tale'),
      q('animal', 'Animal', 'Am I an animal?', 'animal'),
      q('toon', 'Cartoon or puppet', 'Am I best known as a cartoon or a puppet?', 'cartoon', 'cartoon character', 'puppet', 'cartoon or puppet', 'animated'),
      q('powers', 'Magic powers', 'Do I have magic or special powers?', 'magic', 'magical', 'have magic', 'have powers', 'have magic powers', 'have super powers', 'have superpowers', 'have special powers'),
    ],
  },
];
export const QUESTIONS: readonly Question[] = QUESTION_GROUPS.flatMap((g) => g.questions);
const BY_ID = new Map(QUESTIONS.map((x) => [x.id, x]));
export const questionById = (id: unknown): Question | undefined => (typeof id === 'string' ? BY_ID.get(id as QuestionId) : undefined);

/** The people in one of the lists. */
export const peopleIn = (list: ListId): Person[] =>
  list === 'everyone' ? [...PEOPLE] : PEOPLE.filter((x) => x.is.has(list === 'irish' ? 'ie' : 'kids'));
export const personNamed = (name: string | null): Person | undefined => PEOPLE.find((x) => x.name === name);

/** Letters and figures only, without accents: "Dolores O’Riordan" and "dolores oriordan" are the same. */
export const plain = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l')
    .replace(/['’‘`´.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The meat of a typed question: "Am I a man?" becomes "man". */
const gist = (text: string): string =>
  plain(text).replace(/^(am i|was i|were i|do i|did i|have i|can i|im|i am|is it|are you)\b/, '').replace(/\b(an?|the)\b(?! (uk|usa?|states|united states|continent)\b)/g, '').replace(/\s+/g, ' ').trim();

const TYPED = new Map<string, (p: Person) => Answer>();
for (const x of QUESTIONS) {
  const answer = (p: Person): Answer => (p.is.has(x.id) ? 'yes' : 'no');
  for (const phrase of [gist(x.text), ...x.also]) TYPED.set(phrase, answer);
}
const no = (id: string) => (p: Person): Answer => (p.is.has(id) ? 'no' : 'yes');
for (const w of ['man', 'boy', 'male', 'man or boy']) TYPED.set(w, no('woman'));
for (const w of ['real', 'real person']) TYPED.set(w, no('fake'));
TYPED.set('dead', (p) => (p.is.has('fake') ? 'not-sure' : p.is.has('alive') ? 'no' : 'yes'));

/** Answers a typed question from the list when it plainly asks something the list knows. Null when it doesn't. */
export function answerTyped(text: string, person: Person): Answer | null {
  return TYPED.get(gist(text))?.(person) ?? null;
}
