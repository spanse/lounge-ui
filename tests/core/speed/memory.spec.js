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
  // What is really left behind grows with every round. A slow computer can also hold on to one page for a while, which shows
  // up once. So the smallest growth of three times five rounds counts.
  const least = { heap: Infinity, nodes: Infinity, listeners: Infinity, textures: Infinity };
  let last = await meter.kept();
  for (let i = 0; i < 3; i++) {
    for (let n = 0; n < 5; n++) await round();
    await meter.wait(1000);
    const now = await meter.kept();
    for (const what in least) least[what] = Math.min(least[what], now[what] - last[what]);
    last = now;
  }
  meter.limit('more memory after 5 rounds', least.heap, 1.5, 'MB');
  meter.limit('more elements and texts', least.nodes, 50);
  meter.limit('more listeners', least.listeners, 2);
  meter.limit('more pictures on the graphics card', least.textures, 0);
  // Without a graphics card Lounge may give up the moving background during this, which is what it should do.
  lounge.errors.splice(0, Infinity, ...lounge.errors.filter((e) => !e.includes('This computer is too slow for it.')));
});

test.describe('in Flow and Grid', () => {
  test.use({ choices: { motion: 'Full', view: 'Flow', back: 'none' } });
  test('asks for posters no larger than they are shown', async ({ meter, lounge, page }) => {
    const size = (img) => img.evaluate((el) => +new URL(el.src).searchParams.get('fillHeight') / el.offsetHeight / devicePixelRatio);
    const flow = lounge.root.locator('.flow .slide img').first(),
      tile = lounge.root.locator('.grid .tile img').first();
    await page.setViewportSize({ width: 1600, height: 900 });
    await meter.open();
    await expect(flow).toBeVisible();
    // The sizes are in steps, so a little more than that is right.
    expect(await size(flow)).toBeLessThan(1.6);
    expect(await size(flow)).toBeGreaterThanOrEqual(1);
    // A larger window gets sharper ones.
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(() => size(flow)).toBeGreaterThanOrEqual(1);
    await lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Grid', exact: true }).click();
    await expect(tile).toBeVisible();
    expect(await size(tile)).toBeLessThan(1.6);
    expect(await size(tile)).toBeGreaterThanOrEqual(1);
  });
});
