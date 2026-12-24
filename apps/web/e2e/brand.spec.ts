import { expect, test } from '@playwright/test';
import { axe } from './family.ts';

test('the icon and the name on the door are there, and stay out of the way at the table', async ({ page, request }) => {
  for (const [path, type] of [['/favicon.ico', 'image/x-icon'], ['/icon.svg', 'image/svg+xml'], ['/apple-touch-icon.png', 'image/png']] as const) {
    const res = await request.get(path);
    expect([res.status(), res.headers()['content-type']]).toEqual([200, type]);
  }
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()['content-type']).toBe('image/png');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to The Snug' })).toBeVisible();
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Dealt by Geek with the Peak' })).toBeVisible();
  for (const img of await page.locator('.mark, .brand img').all()) expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await axe(page, 'the welcome page');
  await page.screenshot({ path: 'test-results/screens/brand-welcome.png' });

  await page.getByRole('link', { name: 'Play the computer while you wait' }).click();
  await expect(footer).toBeVisible();
  await page.getByRole('button', { name: /^(Start|Deal|Play)/ }).first().click();
  await expect(page.locator('.play')).toBeVisible();
  await expect(footer).toHaveCount(0);
});
