// How much has to be fetched and done before Lounge can be used, and what it costs while nobody uses it.
import { FREEZE, IDLE, expect, test } from './measure.js';

const files = (page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((r) => r.name.includes('/Lounge/'))
      .map((r) => ({ name: r.name.split('/Lounge/')[1].split('?')[0], sent: r.encodedBodySize, fetched: r.transferSize })),
  );
const sum = (all) => all.reduce((n, r) => n + r.sent, 0) / 1000;

test('is small to download', async ({ meter, page }) => {
  await meter.open();
  const first = await files(page),
    start = first.filter((r) => r.name === 'files/start.js'),
    code = first.filter((r) => /\.(js|css)$/.test(r.name));
  expect(code.length).toBeGreaterThan(5);
  meter.limit('for everyone, also without Lounge', sum(start), 6, 'kB');
  meter.limit('scripts and styles', sum(code), 250, 'kB');
  meter.limit('everything before the first page', sum(first), 300, 'kB');
  meter.limit('requests', first.length, 24);
});

test.describe('on the next visit', () => {
  test.use({ large: false });
  test('fetches none of it again', async ({ meter, page }) => {
    await meter.open();
    await page.reload();
    await expect(meter.lounge.root.locator('.cap h2')).toBeVisible({ timeout: 30000 });
    const all = (await files(page)).filter((r) => /\.(js|css|woff2)$/.test(r.name));
    expect(all.length).toBeGreaterThan(5);
    expect(all.filter((r) => r.fetched).map((r) => r.name)).toEqual([]);
  });
});

test('opens a library of 2,000 titles', async ({ meter, page }) => {
  await page.addInitScript(() => {
    const look = () => {
      if (document.querySelector('#lounge .cap h2')) window.there = performance.now();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await meter.open();
  const took = await page.evaluate(
    () => window.there - performance.getEntriesByType('resource').find((r) => r.name.includes('/lounge.js')).responseEnd,
  );
  meter.limit('from its script to the first titles', took, 2 * FREEZE, 'ms');
  const { nodes, heap } = await meter.kept();
  meter.limit('elements and texts', nodes, 3500);
  meter.limit('memory, with Jellyfin', heap, 40, 'MB');
});

test('asks the server little, however large the library is', async ({ meter, page }) => {
  const asked = [];
  page.on('request', (r) => /\/(User)?Items|\/Shows|\/UserViews|\/Lounge\/(Me|Themes|Daily|Curator)/.test(r.url()) && asked.push(r.url()));
  await meter.open();
  const questions = asked.filter((u) => !/\/(Images|icons)\//.test(u));
  meter.limit('questions', questions.length, 14);
  meter.limit('pictures and icons', asked.length - questions.length, 50);
});

test('does nothing while nothing happens', async ({ meter }) => {
  await meter.open();
  const idle = await meter.during(() => meter.wait(3000));
  meter.limit('layouts', idle.layouts, 3);
  meter.limit('animation frames', idle.frames, 1);
  meter.limit('script in 3 seconds', idle.script, IDLE, 'ms');
});

const countContexts = (page) =>
  page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    window.contexts = 0;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      if (/webgl/.test(kind)) window.contexts++;
      return getContext.call(this, kind, ...options);
    };
  });

test('finds out about hardware acceleration without holding up the page', async ({ meter, page }) => {
  await countContexts(page);
  const told = page.waitForRequest((r) => r.url().endsWith('/Lounge/Settings/Device'));
  await meter.open();
  expect((await told).postDataJSON().Renderer).toMatch(/swiftshader/i);
  expect(await page.evaluate(() => window.contexts), 'WebGL contexts made on the page').toBe(0);
});

test('finds out only once nobody does anything', async ({ meter, page }) => {
  let told = 0;
  page.on('request', (r) => r.url().endsWith('/Lounge/Settings/Device') && told++);
  await page.addInitScript(() => {
    const real = window.Worker;
    window.workers = 0;
    window.Worker = function (...all) {
      if (/^blob:/.test(all[0])) window.workers++;
      return new real(...all);
    };
  });
  await meter.open();
  await page.reload();
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(600 + i * 10, 300);
    await meter.wait(500);
  }
  expect(await page.evaluate(() => window.workers)).toBe(0);
  told = 0;
  await expect.poll(() => told, { timeout: 15000 }).toBe(1);
});

test('nor when the settings are opened before that', async ({ lounge, page }) => {
  await countContexts(page);
  await lounge.openSettings();
  await expect(lounge.root.getByRole('status', { name: 'Hardware Acceleration' })).toContainText('Not available on this device');
  expect(await page.evaluate(() => window.contexts), 'WebGL contexts made on the page').toBe(0);
});

test('does nothing on Jellyfin’s other pages', async ({ meter, page }) => {
  await meter.open();
  await page.evaluate(() => (location.hash = '#/dashboard'));
  await expect(page.locator('html.lounge-on')).toHaveCount(0);
  await meter.rest();
  const away = await meter.during(() => meter.wait(3000));
  meter.limit('animation frames', away.frames, 1);
  meter.limit('script in 3 seconds', away.script, IDLE, 'ms');
});
