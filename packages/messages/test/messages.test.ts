import { describe, expect, it } from 'vitest';
import { cleanText, hasLink, isQuickReplyId, MAX_TEXT, QUICK_REPLIES, quickText, segments } from '../src/index.ts';

const ok = (raw: unknown) => {
  const r = cleanText(raw);
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r.text;
};
const refused = (raw: unknown) => {
  const r = cleanText(raw);
  if (r.ok) throw new Error(`accepted: ${r.text}`);
  return r.reason;
};

describe('quick replies', () => {
  it('has the five agreed replies, in order', () => {
    expect(QUICK_REPLIES.map((q) => [q.id, q.text])).toEqual([
      ['well-played', 'Well played'],
      ['kettle', "Kettle's on"],
      ['back-in-five', 'Back in five'],
      ['good-luck', 'Good luck'],
      ['good-night', 'Good night'],
    ]);
  });
  it('knows its own ids and nothing else', () => {
    expect(isQuickReplyId('kettle')).toBe(true);
    expect(isQuickReplyId('Kettle')).toBe(false);
    expect(isQuickReplyId(3)).toBe(false);
    expect(quickText('good-night')).toBe('Good night');
    expect(quickText('nope')).toBeNull();
  });
});

describe('cleanText', () => {
  it('refuses anything that is not a string', () => {
    for (const raw of [undefined, null, 5, {}, ['hi'], true]) expect(refused(raw)).toMatch(/words/);
  });
  it('refuses empty and blank messages in plain words', () => {
    expect(refused('')).toMatch(/nothing to send/i);
    expect(refused('   \n\n\t  ')).toMatch(/nothing to send/i);
    expect(refused('\u0000\u0007\u200B')).toMatch(/nothing to send/i);
  });
  it('trims the ends', () => {
    expect(ok('  Kettle on?  \n')).toBe('Kettle on?');
  });
  it('keeps new lines but strips other control characters', () => {
    expect(ok('Mary\u0007 says\u0000 hi\nto Pat')).toBe('Mary says hi\nto Pat');
    expect(ok('one\r\ntwo\rthree')).toBe('one\ntwo\nthree');
    expect(ok('a\tb')).toBe('a b');
  });
  it('strips invisible marks that can reverse or hide text', () => {
    expect(ok('abc\u202Edef\u200Bg')).toBe('abcdefg');
  });
  it('allows two blank lines in a row, and no more', () => {
    expect(ok('a\n\n\nb')).toBe('a\n\n\nb');
    expect(ok('a\n\n\n\n\n\n\nb')).toBe('a\n\n\nb');
    expect(ok('a\n  \n \n\n\n\nb')).toBe('a\n\n\nb');
  });
  it('normalises accents to one form', () => {
    const decomposed = 'Aoife cafe\u0301';
    expect(ok(decomposed)).toBe('Aoife caf\u00E9');
  });
  it('counts characters as people do, so emoji take one place each', () => {
    expect(ok('🍀'.repeat(MAX_TEXT))).toHaveLength(MAX_TEXT * 2);
    expect(refused('🍀'.repeat(MAX_TEXT + 1))).toMatch(/too long.*1001.*1000/);
  });
  it('allows exactly the longest message and refuses one more', () => {
    expect(ok('x'.repeat(MAX_TEXT))).toHaveLength(MAX_TEXT);
    expect(refused('x'.repeat(MAX_TEXT + 1))).toMatch(/too long/);
  });
  it('measures the length after tidying', () => {
    expect(ok(`   ${'x'.repeat(MAX_TEXT)}   `)).toHaveLength(MAX_TEXT);
  });
});

describe('segments', () => {
  const links = (text: string) => segments(text).filter((s) => s.t === 'link').map((s) => s.text);

  it('leaves ordinary words alone', () => {
    expect(segments('Good game, Pat. See you Tuesday!')).toEqual([{ t: 'text', text: 'Good game, Pat. See you Tuesday!' }]);
    expect(links('e.g. 3.14 or 10.5, Mr.Smith')).toEqual([]);
  });
  it('finds full web addresses', () => {
    expect(segments('Look at https://example.com/a?b=1 now')).toEqual([
      { t: 'text', text: 'Look at ' },
      { t: 'link', text: 'https://example.com/a?b=1' },
      { t: 'text', text: ' now' },
    ]);
  });
  it('finds bare domains, www addresses and emails', () => {
    expect(links('try example.ie or www.example.com/x')).toEqual(['example.ie', 'www.example.com/x']);
    expect(links('mail mary@example.org please')).toEqual(['mary@example.org']);
    expect(links('router at 192.168.0.1:8080')).toEqual(['192.168.0.1:8080']);
    expect(links('JAVASCRIPT:alert(1)')).toEqual(['JAVASCRIPT:alert(1)']);
  });
  it('leaves sentence punctuation outside the link', () => {
    expect(links('Go to example.com.')).toEqual(['example.com']);
    expect(links('(see https://example.com/page)')).toEqual(['https://example.com/page']);
  });
  it('puts the text back together exactly', () => {
    const text = 'a example.com b https://x.org/y. c mary@example.org!';
    expect(segments(text).map((s) => s.text).join('')).toBe(text);
    expect(hasLink(text)).toBe(true);
    expect(hasLink('no links here')).toBe(false);
  });
  it('gives nothing for empty text', () => {
    expect(segments('')).toEqual([]);
  });
});
