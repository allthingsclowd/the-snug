/**
 * Draws every icon the app needs from the two pictures in apps/web/brand, using the browser the tests already use.
 * Run it after changing either picture: node scripts/make-icons.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const root = new URL('../apps/web/', import.meta.url);
const read = (name: string) => readFileSync(new URL(`brand/${name}`, root), 'utf8');
const big = read('icon.svg');
const small = read('icon-small.svg');
// Android may cut an icon to a circle, so this one keeps the card well inside it.
const safe = big.replace('translate(23 6) scale(.91)', 'translate(77 60) scale(.7)');
if (safe === big) throw new Error('icon.svg has changed shape: the Android icon needs its card made smaller here');

const browser = await chromium.launch();
async function draw(svg: string, size: number): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}img{display:block;width:100vw;height:100vh}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`);
  await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  const png = await page.screenshot({ omitBackground: true });
  await page.close();
  return png;
}

/** An .ico is a short list of sizes, then the pictures. Browsers have taken PNGs inside one for many years. */
function ico(pictures: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let at = head.length;
  pictures.forEach(({ size, png }, i) => {
    const o = 6 + 16 * i;
    head.writeUInt8(size, o);
    head.writeUInt8(size, o + 1);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...pictures.map((p) => p.png)]);
}

const save = (name: string, data: Buffer | string) => writeFileSync(new URL(`public/${name}`, root), data);
save('icon.svg', small);
save('favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await draw(small, size) })))));
save('apple-touch-icon.png', await draw(big, 180));
save('icon-192.png', await draw(big, 192));
save('icon-512.png', await draw(big, 512));
save('icon-maskable-512.png', await draw(safe, 512));
await browser.close();
