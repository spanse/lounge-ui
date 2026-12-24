// Lounge stays open for days in the desktop app, so using it must not leave anything behind.
import { expect, test } from './measure.js';

test.use({ choices: { motion: 'Full', view: 'Grid', back: 'film' } });

test('keeps nothing of the pages that were left', async ({ meter, page, lounge }) => {
  await meter.open();
  const view = (name) => lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true }).click();
  const round = async () => {
    for (const name of ['List', 'Bookshelf', 'Flow', 'Grid']) await view(name);
    await expect(lounge.root.locator('.tile').first()).toBeVisible();
    await lounge.root.locator('.tile').nth(2).click();
    await expect(lounge.root.locator('.title .panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(lounge.root.locator('.title')).toHaveCount(0);
    await page.evaluate(() => (location.hash = '#/mypreferencesmenu'));
    await expect(page.locator('html.lounge-on')).toHaveCount(0);
    await page.evaluate(() => (location.hash = '#/home'));
    await expect(page.locator('html.lounge-on')).toBeAttached();
    await expect(lounge.root.locator('.leaving')).toHaveCount(0);
  };
  // The first rounds fill what is kept on purpose, such as pictures that are used again.
  for (let i = 0; i < 3; i++) await round();
  await meter.wait(1000);
  const before = await meter.kept();
  for (let i = 0; i < 10; i++) await round();
  await meter.wait(1000);
  const after = await meter.kept();
  // A slow computer can still hold on to the last page that was left. What is really kept is there after every round.
  for (let i = 0; i < 3 && after.nodes - before.nodes > 100; i++) {
    await round();
    await meter.wait(1000);
    const again = await meter.kept();
    for (const what in again) after[what] = Math.min(after[what], again[what]);
  }
  meter.limit('more memory after 10 rounds', after.heap - before.heap, 3, 'MB');
  meter.limit('more elements and texts', after.nodes - before.nodes, 100);
  meter.limit('more listeners', after.listeners - before.listeners, 5);
  meter.limit('more pictures on the graphics card', after.textures - before.textures, 0);
  // Without a graphics card Lounge may give up the moving background during this, which is what it should do.
  lounge.errors.splice(0, Infinity, ...lounge.errors.filter((e) => !e.includes('This computer is too slow for it.')));
});
