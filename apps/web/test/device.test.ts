import { describe, expect, it } from 'vitest';
import { deviceLabel, deviceName, hasOther, otherWord, wordFor } from '../src/device.ts';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 Version/27.0 Mobile/15E148 Safari/604.1';

describe('what a device calls itself', () => {
  it('knows an iPad from a Mac, though most iPads say they are one', () => {
    expect(deviceLabel(MAC, 5, 820)).toBe('iPad');
    expect(deviceLabel(MAC, 0, 1080)).toBe('Mac');
    expect(deviceLabel('Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X)', 5, 744)).toBe('iPad');
    // An iPhone asking for the desktop site says the same.
    expect(deviceLabel(MAC, 5, 393)).toBe('iPhone');
  });
  it('knows a phone from a tablet, and the rest', () => {
    expect(deviceLabel(IPHONE, 5, 393)).toBe('iPhone');
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 16; Pixel 10) Chrome/140 Mobile Safari/537.36', 5, 412)).toBe('Android phone');
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 16; SM-X210) Chrome/140 Safari/537.36', 5, 800)).toBe('Android tablet');
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 1080)).toBe('Computer');
  });
  it('is named in words, and nothing odd is repeated', () => {
    expect(['iPad', 'iPhone', 'Android phone', 'Android tablet', 'Mac', 'Computer', 'New phone', 'Pat’s <b>bank</b>'].map(wordFor)).toEqual(['iPad', 'phone', 'phone', 'tablet', 'computer', 'computer', 'phone', 'device']);
    expect(['Android tablet', 'iPad (this one)', 'New phone', '<b>'].map(deviceName)).toEqual(['Android tablet', 'iPad', 'Phone', 'Device']);
    expect(['iPhone', 'Android phone', 'iPad', 'Android tablet', 'Mac'].map(otherWord)).toEqual(['iPad', 'tablet', 'phone', 'phone', 'phone']);
  });
  it('knows when somebody already has both', () => {
    const d = (label: string, you = false, over = {}) => ({ label, you, main: true, pending: false, ...over });
    expect(hasOther([d('iPhone', true)])).toBe(false);
    expect(hasOther([d('iPhone', true), d('iPad')])).toBe(true);
    // An iPad from before we could tell is down as a Mac.
    expect(hasOther([d('iPhone', true), d('Mac')])).toBe(true);
    expect(hasOther([d('iPhone', true), d('iPhone')])).toBe(false);
    expect(hasOther([d('iPhone', true), d('iPad', false, { pending: true })])).toBe(false);
    expect(hasOther([d('iPad', true), d('iPhone')])).toBe(true);
    expect(hasOther([d('iPad', true), d('Mac')])).toBe(false);
  });
});
