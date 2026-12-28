/** How to play on a second device, in short spoken sentences. `has` is the device already in use, and `adding` the new one. */
export function bothLines(has: string, adding: string): string[] {
  return [
    `You can play on your ${has} and your ${adding}, and swap whenever you like.`,
    adding === 'computer'
      ? `On your ${has}, copy the link, send it to yourself, and open it on your computer.`
      : `Open the camera on your ${adding} and point it at the code on your ${has}. Tap the link that comes up.`,
    `On your ${adding}, tap Sit down.`,
    `Back on your ${has}, tap Yes, that’s my ${adding}.`,
    'That’s it. Stop on one and carry on with the other, even in the middle of a game.',
  ];
}

/** Every pair the app offers, for recording. */
export const BOTH_PAIRS: [has: string, adding: string][] = [['phone', 'iPad'], ['phone', 'tablet'], ['iPad', 'phone'], ['tablet', 'phone'], ['computer', 'phone'], ['phone', 'computer']];
