// What a theme does to the page.
import { expect, test } from '../../../support/page.js';

// The panels are read against the moving background.
test.use({ moving: true });
const WHITE = 'rgb(255, 255, 255)';

for (const name of ['Accessible (Minimal)', 'Aquarium', 'Deep Space', 'Default'])
  test(`official theme ${name} works in every view`, async ({ lounge, page }) => {
    await lounge.openSettings();
    if (name !== 'Default') await lounge.choose(name);
    await page.evaluate(() => (location.hash = '#/home'));
    await lounge.root.locator('.side .row', { hasText: 'Films' }).first().click();
    for (const view of ['Grid', 'List', 'Bookshelf', 'Flow']) {
      await lounge.root.locator('.bar').getByText(view, { exact: true }).click();
      await expect(lounge.root.getByText('Cobalt').first(), view).toBeAttached();
    }
    await expect(page.locator('link.lounge-theme')).toHaveCount(0);
  });

test('uses each option of a standard theme', async ({ lounge, page }) => {
  await lounge.openSettings();
  await lounge.choose('Brass');
  expect(await lounge.css('.bar h1', 'color')).toBe('rgb(255, 243, 214)');
  expect(await lounge.css('.menu h2', 'color')).toBe('rgb(236, 210, 150)');
  expect(await lounge.css('.side', 'box-shadow')).toContain('rgba(200, 150, 58, 0.65)');
  expect(await lounge.css('.side', 'border-radius')).toBe('2px');
  expect(await lounge.css('.side', '--fill')).toBe('0.8');
  expect(await page.evaluate(() => window.LoungeTank.frost)).toBe(1);
  await expect(lounge.root.locator('.moves-jelly').first()).toBeAttached();
  await page.evaluate(() => (location.hash = '#/home'));
  await lounge.root.locator('.side .row', { hasText: 'Films' }).first().click();
  await lounge.root.locator('.bar').getByText('Bookshelf', { exact: true }).click();
  await expect(lounge.root.locator('.l-board').first()).toBeVisible();
  expect(await lounge.css('.l-board', 'background-image')).toContain('rgb(226, 176, 74)');
});

test('uses its default for every bad value', async ({ lounge, page }) => {
  await lounge.openSettings();
  const usual = await Promise.all(['.bar h1', '.menu h2'].map((s) => lounge.css(s, 'color')));
  await lounge.choose('Bad values');
  expect(usual).toEqual([WHITE, WHITE]);
  expect(await lounge.css('.bar h1', 'color')).toBe(WHITE);
  expect(await lounge.css('.menu h2', 'color')).toBe(WHITE);
  expect(await lounge.css('.side', '--shade')).toBe('10,12,22');
  expect(await lounge.css('.side', '--fill')).toBe('0.3');
  expect(await lounge.css('.side', '--shelf')).toBe('#6d452b');
  expect(await lounge.css('.side', 'outline-style')).toBe('none');
  await expect(page.locator('link.lounge-theme')).toHaveCount(0);
});

test('leaves a non-standard theme as it is, and takes its stylesheet away with it', async ({ lounge, page }) => {
  await lounge.openSettings();
  await lounge.choose('Free');
  expect(await lounge.css('.side', 'outline-style')).toBe('dashed');
  expect(await lounge.css('.bar h1', 'color')).toBe('rgb(32, 0, 0)');
  await lounge.choose('Default');
  await expect(page.locator('link.lounge-theme')).toHaveCount(0);
  expect(await lounge.css('.side', 'outline-style')).toBe('none');
  expect(await lounge.css('.bar h1', 'color')).toBe(WHITE);
});

test('has every shape, corner and hover on the page', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.root.locator('.side .row', { hasText: 'Films' }).first().click();
  await lounge.root.locator('.bar').getByText('Grid', { exact: true }).click();
  await expect(lounge.root.locator('.tile .poster').first()).toBeVisible();
  // The class is what the unit tests check. Here it is whether each one looks different.
  const looks = (prefix, values, selector, property) =>
    page.evaluate(
      ([prefix, values, selector, property]) => {
        const app = document.querySelector('#lounge .app'),
          was = app.className;
        const seen = values.map((v) => {
          app.className = was.replace(new RegExp(prefix + '-\\w+'), prefix + '-' + v);
          return property.map((p) => getComputedStyle(document.querySelector(selector)).getPropertyValue(p)).join();
        });
        app.className = was;
        return new Set(seen).size;
      },
      [prefix, values, selector, property],
    );
  expect(await looks('shape', ['rounded', 'square', 'arch', 'cut', 'bell'], '#lounge .tile .poster', ['border-radius', 'clip-path'])).toBe(
    5,
  );
  expect(await looks('corners', ['round', 'soft', 'square'], '#lounge .side', ['border-radius'])).toBe(3);
  const tile = lounge.root.locator('.tile').first();
  await tile.hover();
  await page.addStyleTag({ content: '#lounge .tile { transition: none !important; }' });
  expect(await looks('hover', ['lift', 'wobble', 'glow', 'none'], '#lounge .tile', ['transform', 'background-image'])).toBe(4);
});

test('takes scripts and outside links out of a drawing', async ({ lounge, page }) => {
  const asked = [];
  page.on('request', (r) => r.url().includes('example.com') && asked.push(r.url()));
  await lounge.openSettings();
  await lounge.choose('Brass');
  const icon = lounge.root.locator('.side .row', { hasText: 'Films' }).first().locator('.pet');
  await expect(icon.locator('circle')).toBeAttached();
  const html = await icon.innerHTML();
  expect(html).not.toMatch(/script|onclick|onload|example\.com/i);
  expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  expect(asked).toEqual([]);
});

test('darkens a white background, so that white text can be read', async ({ lounge, page }) => {
  await page.addInitScript(() => {
    // Notes how much of its light the background may keep.
    let tank;
    window.tamed = [];
    Object.defineProperty(window, 'LoungeTank', {
      configurable: true,
      get: () => tank,
      set: (made) => {
        const { tame } = made;
        made.tame = (v) => (window.tamed.push(v), tame.call(made, v));
        tank = made;
      },
    });
  });
  await lounge.openSettings();
  await lounge.choose('White with a name');
  await expect.poll(() => page.evaluate(() => window.tamed.at(-1))).toBeCloseTo(0.52, 1);
  await lounge.choose('Default');
  await expect.poll(() => page.evaluate(() => window.tamed.at(-1))).toBe(1);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('shows a theme without anything wider than the screen', async ({ lounge, page }) => {
    await lounge.openSettings();
    await lounge.choose('Brass');
    await expect(lounge.root.locator('.l-phone').first()).toBeAttached();
    const wide = await lounge.root
      .locator('.l-card, .l-types')
      .evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().right > innerWidth).length);
    expect(wide).toBe(0);
    // Nor any name wider than its button, or a word broken in two.
    const cut = await lounge.root
      .locator('.l-choice b')
      .evaluateAll((all) =>
        all
          .filter((el) => el.scrollWidth > el.clientWidth + 1 || (!el.textContent.includes(' ') && el.offsetHeight > 30))
          .map((el) => el.textContent),
      );
    expect(cut).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
