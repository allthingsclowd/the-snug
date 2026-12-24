/**
 * What a message is, the quick replies, and making text harmless before anyone sees it.
 * Pure functions with no dependencies: the server cleans what arrives, the app splits what it shows.
 */

/** The longest message, counted in characters as a person would count them (code points). */
export const MAX_TEXT = 1000;

export type QuickReplyId = 'well-played' | 'kettle' | 'back-in-five' | 'good-luck' | 'good-night';

export interface Message {
  id: string;
  /** Milliseconds since 1970. */
  at: number;
  /** A member id in the group, or 'dealer'. */
  from: string;
  /** A member id for a private word, or null for the whole group. */
  to: string | null;
  text: string;
  quick?: QuickReplyId;
  /** The person who wrote it has changed the words since. */
  edited?: boolean;
  /** True for lines the dealer wrote: facts and banter. */
  dealer?: boolean;
}

export const QUICK_REPLIES: readonly { id: QuickReplyId; text: string }[] = [
  { id: 'well-played', text: 'Well played' },
  { id: 'kettle', text: "Kettle's on" },
  { id: 'back-in-five', text: 'Back in five' },
  { id: 'good-luck', text: 'Good luck' },
  { id: 'good-night', text: 'Good night' },
];

export const isQuickReplyId = (value: unknown): value is QuickReplyId =>
  typeof value === 'string' && QUICK_REPLIES.some((q) => q.id === value);

/** The words for a quick reply, or null if there's no such reply. */
export const quickText = (id: unknown): string | null => QUICK_REPLIES.find((q) => q.id === id)?.text ?? null;

/** Characters as a person counts them: an emoji is one, not two. */
export const lengthOf = (text: string): number => [...text].length;

// Control characters other than the newline, and the invisible marks that can reverse or hide text.
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g;
const INVISIBLE = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Tidies what someone typed, or says in plain words why it can't be sent. */
export function cleanText(raw: unknown): { ok: true; text: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'A message has to be written words.' };
  const text = raw
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(CONTROL, '')
    .replace(INVISIBLE, '')
    .replace(/[ \u00A0]+\n/g, '\n')
    // At most two blank lines in a row.
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  if (text === '') return { ok: false, reason: 'There is nothing to send. Write something first.' };
  const length = lengthOf(text);
  if (length > MAX_TEXT) {
    return { ok: false, reason: `That message is too long: ${length} characters, and the most is ${MAX_TEXT}. Try splitting it in two.` };
  }
  return { ok: true, text };
}

export type Segment = { t: 'text'; text: string } | { t: 'link'; text: string };

// Common endings, plus any two-letter country ending such as .ie or .uk. Over-eager is safe: a link is only ever
// shown as plain text that can't be tapped.
const TLDS = 'com|net|org|info|biz|edu|gov|io|co|app|dev|xyz|online|site|shop|store|club|live|link|click|top|vip|win|bet|me|tv|ai|[a-z]{2}';
const LINK = new RegExp(
  [
    String.raw`[a-z][a-z0-9+.-]*:\/\/[^\s<>"']+`, // http://, https://, ftp:// and friends
    String.raw`(?:mailto|tel|sms|javascript|data):[^\s<>"']+`,
    String.raw`[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}`, // email
    String.raw`www\.[^\s<>"']+`,
    String.raw`\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/[^\s<>"']*)?`, // 192.168.0.1:8080/x
    String.raw`\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.(?:${TLDS})\b(?::\d+)?(?:\/[^\s<>"']*)?`,
  ].join('|'),
  'gi',
);

/** A full stop or closing bracket at the end of a sentence isn't part of the address; a bracket the address opened is. */
function trimEnd(link: string): string {
  const count = (s: string, c: string) => s.split(c).length - 1;
  for (;;) {
    const last = link.at(-1);
    if (last === undefined) return link;
    if (last === ')' && count(link, '(') >= count(link, ')')) return link;
    if (!".,!?;:'\")]".includes(last)) return link;
    link = link.slice(0, -1);
  }
}

/** Splits text so the app can show web addresses and emails as plain, non-clickable text. */
export function segments(text: string): Segment[] {
  const out: Segment[] = [];
  const push = (t: Segment['t'], part: string) => {
    if (part === '') return;
    const last = out[out.length - 1];
    if (last && last.t === t) last.text += part;
    else out.push({ t, text: part });
  };
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    const link = trimEnd(match[0]);
    if (link === '') continue;
    push('text', text.slice(at, match.index));
    push('link', link);
    at = match.index + link.length;
  }
  push('text', text.slice(at));
  return out;
}

/** True if the text has anything that looks like a link. */
export const hasLink = (text: string): boolean => segments(text).some((s) => s.t === 'link');
