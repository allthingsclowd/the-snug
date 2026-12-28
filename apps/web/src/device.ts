/** What sort of device this is, in the words the app uses for it, and which other one its owner might like to play on. */

type Word = 'phone' | 'iPad' | 'tablet' | 'computer' | 'device';

/**
 * The name the server keeps for this device. Most iPads say they are a Mac, but no Mac has a touch screen. An iPhone
 * asking for the desktop site says so too, and only its size gives it away. The screen's, as an iPad's window can be tiny.
 */
export function deviceLabel(ua = navigator.userAgent, touches = navigator.maxTouchPoints, shortSide = Math.min(screen.width, screen.height)): string {
  if (/iPad/.test(ua)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Mac/.test(ua)) return touches > 1 ? (shortSide < 500 ? 'iPhone' : 'iPad') : 'Mac';
  return 'Computer';
}

/** A device's name as one plain word. The name came from the device itself, so nothing else in it is ever shown. */
export function wordFor(label: string): Word {
  if (/ipad/i.test(label)) return 'iPad';
  if (/phone/i.test(label)) return 'phone';
  if (/tablet/i.test(label)) return 'tablet';
  return /^(mac|computer|laptop)$/i.test(label) ? 'computer' : 'device';
}

/** The same, for a list of them: in full when it is one of ours. */
export const deviceName = (label: string): string => (/^(iPad|iPhone|Android phone|Android tablet|Mac|Computer)$/.test(label) ? label : wordFor(label).replace(/^[a-z](?!P)/, (c) => c.toUpperCase()));

/** The device to offer somebody on this one. */
export const otherWord = (label: string): Word => (wordFor(label) === 'phone' ? (/android/i.test(label) ? 'tablet' : 'iPad') : 'phone');

/** Whether they already have the other sort: a phone, for something bigger, and something bigger, for a phone. */
export function hasOther(devices: { label: string; you: boolean; main: boolean; pending: boolean }[]): boolean {
  const here = devices.find((d) => d.you);
  const isPhone = (label: string) => wordFor(label) === 'phone';
  return devices.some((d) => d !== here && d.main && !d.pending && isPhone(d.label) !== isPhone(here?.label ?? 'phone'));
}
