// The moving background, which is most of the work for the graphics card. There is none here, so this counts what one would be asked.
import { ADMIN, signIn } from '../../support/server.js';
import { IDLE, expect, test } from './measure.js';

test.use({ choices: { motion: 'Full', view: 'Flow', back: 'film' } });
const canvas = (lounge) => lounge.root.locator('.scene canvas').first();
const share = (lounge) => canvas(lounge).evaluate((el) => el.width / el.clientWidth);

test('asks little of the graphics card for each picture', async ({ meter, page, lounge }) => {
  await meter.open();
  await expect(canvas(lounge)).toBeVisible();
  // A slow computer is still loading posters when the page is there. That is not what is measured here.
  const quiet = () => expect.poll(async () => (await meter.during(() => meter.wait(1000))).uploads, { timeout: 30000 }).toBe(0);
  await quiet();
  // Nor is another size for the background, which such a computer still tries now and then.
  await page.evaluate(() => (window.LoungeTank.fixed = true));
  await quiet();
  const did = await meter.during(() => meter.wait(3000));
  expect(did.draws, 'the background moves').toBeGreaterThan(50);
  // It moves slowly, so 20 pictures a second are enough whatever the screen shows.
  meter.limit('drawing steps in a second', (did.draws / did.time) * 1000, 14 * 23);
  meter.limit('pictures sent to the graphics card', did.uploads, 0);
  meter.note('script for each frame', did.work / did.frames);
  meter.limit('layouts', did.layouts, 1);
});

test.describe('with a picture from the theme', () => {
  test.use({ choices: { theme: 'deep-space', motion: 'Full', view: 'Flow', back: 'film' } });
  test('draws it as seldom as the light, because it drifts as slowly', async ({ meter, page }) => {
    await meter.open();
    await page.evaluate(() => (window.LoungeTank.fixed = true));
    // It starts late on a slow computer.
    await expect.poll(async () => (await meter.during(() => meter.wait(500))).draws, { timeout: 30000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await meter.during(() => meter.wait(1000))).uploads, { timeout: 30000 }).toBe(0);
    const did = await meter.during(() => meter.wait(3000));
    expect(did.draws, 'it moves').toBeGreaterThan(50);
    meter.limit('drawing steps in a second', (did.draws / did.time) * 1000, 14 * 23);
  });
  test('looks for changes only now and then with still backgrounds', async ({ meter, page, lounge }) => {
    const { id } = await signIn(ADMIN);
    await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ detail: 'Still' })), 'lounge-' + id);
    await meter.open();
    await expect.poll(async () => (await meter.during(() => meter.wait(1500))).draws, { timeout: 30000 }).toBe(0);
    await expect(canvas(lounge)).toBeVisible();
    // A slow computer can still try another size for the background once. So the quietest of three looks counts.
    let least = Infinity;
    for (let i = 0; i < 3 && least > 12; i++) {
      const did = await meter.during(() => meter.wait(3000));
      least = Math.min(least, (did.frames / did.time) * 1000);
    }
    meter.limit('frames in a second', least, 12);
  });
});

test.describe('on a very sharp screen', () => {
  test.use({ deviceScaleFactor: 3 });
  test('is not drawn sharper than anyone can see', async ({ meter, page, lounge }) => {
    // Keeps it from being drawn smaller on a computer that cannot keep up, such as this one.
    await page.addInitScript(() => {
      let tank;
      Object.defineProperty(window, 'LoungeTank', {
        get: () => tank,
        set: (made) => {
          tank = Object.assign(made, { fixed: true });
        },
      });
    });
    await meter.open();
    meter.limit('pixels drawn for each on the page', await share(lounge), 1.5);
  });
});

test.describe('without a graphics card', () => {
  test.use({ moving: false });
  test('is a picture that does not move', async ({ meter, page, lounge }) => {
    await meter.open();
    await expect(page.locator('html.lounge-tank')).toHaveCount(0);
    await expect(lounge.root.locator('.scene canvas')).toHaveCount(1);
    await meter.wait(1500);
    meter.limit('drawing steps', (await meter.during(() => meter.wait(1500))).draws, 0);
    expect(await page.evaluate(() => window.LoungeTank.running)).toBe(false);
  });
});

test('stops on other pages', async ({ meter, page }) => {
  await meter.open();
  await page.evaluate(() => (location.hash = '#/dashboard'));
  await expect(page.locator('html.lounge-on')).toHaveCount(0);
  meter.limit('drawing steps', (await meter.during(() => meter.wait(1500))).draws, 0);
});

test.describe('while a film plays', () => {
  test.use({ large: false, choices: { motion: 'Full', view: 'Grid', back: 'film' } });
  test('leaves the graphics card to the film', async ({ meter, page, lounge }) => {
    await meter.open();
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .acts .play').first().click();
    await expect(page.locator('#videoOsdPage:not(.hide)')).toBeAttached({ timeout: 30000 });
    await expect(page.locator('html.lounge-on')).toHaveCount(0);
    await meter.wait(1000);
    const did = await meter.during(() => meter.wait(3000));
    meter.limit('drawing steps', did.draws, 0);
    // Jellyfin's own controls need some as well.
    meter.limit('script in 3 seconds', did.script, IDLE, 'ms');
  });
});
