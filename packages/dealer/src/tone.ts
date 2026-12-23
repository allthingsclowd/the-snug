/** How the dealer talks, and who hears the banter. */

export type Tone = 'clean' | 'cheeky' | 'rude';
/** How much the dealer says to one person: nothing, nudges only, banter too, or everything. */
export type Dial = 'quiet' | 'reminders' | 'friendly' | 'chatty';

export const TONES: readonly Tone[] = ['clean', 'cheeky', 'rude'];
export const DIALS: readonly Dial[] = ['quiet', 'reminders', 'friendly', 'chatty'];

/** Mildest of the group's tone and each seated person's own limit; kids in the room forces clean. */
export function tableTone(t: { group: Tone; people: Tone[]; kids: boolean }): Tone {
  if (t.kids) return 'clean';
  return [t.group, ...t.people].reduce((a, b) => (TONES.indexOf(b) < TONES.indexOf(a) ? b : a));
}

/** Only people who turned the dealer up to friendly or chatty hear banter. */
export const hearsBanter = (dial: Dial): boolean => dial === 'friendly' || dial === 'chatty';
