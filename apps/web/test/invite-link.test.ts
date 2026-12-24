import { describe, expect, it } from 'vitest';
import { secretIn } from '../src/invite-link.ts';

const secret = 'aB3_-'.repeat(8);

describe('finding the invite in what was pasted', () => {
  it('takes the link, the whole message, or the end of the link', () => {
    for (const pasted of [
      `https://cards.example.com/#/join/${secret}`,
      `cards.example.com/#/link/${secret}`,
      `https://cards.example.com/%23/join/${secret}`,
      `https%3A%2F%2Fcards.example.com%2F%23%2Fjoin%2F${secret}`,
      `Pat, you’re invited to play cards in The Snug. Open this in the next 4 minutes and tap “Sit down”: https://cards.example.com/#/join/${secret}\n`,
      ` ${secret}\n`,
    ]) expect(secretIn(pasted), pasted).toBe(secret);
  });

  it('finds nothing in anything else', () => {
    for (const pasted of ['', 'hello', 'https://cards.example.com/', 'https://cards.example.com/#/join/', 'https://cards.example.com/#/join/short', `see you ${secret}`]) expect(secretIn(pasted), pasted).toBeNull();
  });
});
