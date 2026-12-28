import { words } from './speech.ts';

/** A sentence with the word being read lit up. `at` is that word, or -1 when nothing is being read. */
export const Said = ({ text, at }: { text: string; at: number }) => (
  <>{words(text).map((w, j) => <span key={j} className={j === at ? 'said' : j < at ? 'heard' : undefined}>{w.text} </span>)}</>
);
