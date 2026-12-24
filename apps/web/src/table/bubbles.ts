/** Whether this phone shows the speech bubbles. On until someone who knows the game turns them off. */
const KEY = 'snug-bubbles';

export function bubblesOn(): boolean {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}
export function setBubblesOn(on: boolean): void {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* Private browsing: it lasts until the page closes. */ }
}
