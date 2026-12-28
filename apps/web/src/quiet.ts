/** One person may have two devices open. Only the one they touched last makes a sound. */
import { api } from './api.ts';

const hushes = new Set<() => void>();
/** Calls this when this device should stop talking, because another is in use. */
export function onQuiet(hush: () => void): () => void {
  hushes.add(hush);
  return () => void hushes.delete(hush);
}

/** Whether this was the last one touched, as far as it knows. */
let lastTouched = false;
/** `device` was touched last. */
export function touched(device: string, me: string): void {
  lastTouched = device === me;
  if (lastTouched) return;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  for (const hush of hushes) hush();
}

/** It may have missed another being touched. */
export const unsure = (): void => void (lastTouched = false);

/** From now on, says so the first time this device is touched after another one was. */
export function sayWhenTouched(): () => void {
  const on = () => {
    if (lastTouched) return;
    lastTouched = true;
    api('/api/me/here', {}).catch(() => { lastTouched = false; });
  };
  document.addEventListener('pointerdown', on, true);
  return () => document.removeEventListener('pointerdown', on, true);
}
