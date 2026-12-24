// The files a theme brings: fonts, pictures, videos, sounds and clips. The theme "full" has one of each.
import { expect, test } from '../../../support/page.js';

test.use({ choices: { theme: 'full', view: 'Grid' } });
const made = (name) => new RegExp('/Lounge/Themes/full/made/' + name.replace('.', '\\.') + '\\?');
const section = (lounge, name) => lounge.root.locator('.side .row', { hasText: name }).first();

test('uses its fonts, frame, pointer, slider and icons', async ({ lounge }) => {
  await lounge.open();
  await section(lounge, 'Films').click();
  expect(await lounge.css('.bar h1', 'font-family')).toMatch(/^"?Lounge full \w+ headings 0/);
  expect(await lounge.css('.app', 'font-family')).toMatch(/^"?Lounge full \w+ text 0/);
  expect(
    await lounge.page.evaluate(() => [...document.fonts].filter((f) => f.family.includes('Lounge full')).map((f) => f.status)),
  ).toEqual(['loaded', 'loaded']);
  const frame = await lounge.root
    .locator('.tile .poster')
    .first()
    .evaluate((el) => getComputedStyle(el, '::after').backgroundImage);
  expect(frame).toMatch(made('frame.png'));
  expect(await lounge.css('.app', 'cursor')).toMatch(/pointer\.png\?\w+"?\) 3 4/);
  expect(await lounge.css('.side .row', 'cursor')).toMatch(/button\.png\?\w+"?\) 5 6/);
  expect(await lounge.css('.app', '--thumb')).toContain('icons/slider.svg');
  expect(await lounge.css('.app', '--thumb-w')).toBe('60px');
  await expect(section(lounge, 'Films').locator('.pet .i-spin.when')).toBeAttached();
  await expect(lounge.root.locator('.side svg.l-own').first()).toBeVisible();
  expect(await lounge.page.evaluate(() => window.LoungeTank.trail)).toBe('sparks');
});

test('gives each part of the library its colour and background', async ({ lounge, page }) => {
  const film = page.waitForResponse((r) => made('films.webm').test(r.url()));
  await lounge.open();
  expect(await lounge.css('.app', '--acc')).toBe('#60d0ff');
  await section(lounge, 'Films').click();
  expect((await film).status()).toBeLessThan(300);
  await expect.poll(() => lounge.css('.app', '--acc')).toBe('#ffb060');
  await section(lounge, 'Series').click();
  await expect.poll(() => lounge.css('.app', '--acc')).toBe('#60ffb0');
});

test('shows its loading screen on the next visit', async ({ lounge, page }) => {
  await lounge.open();
  // Held back, so that the loading screen is there long enough to look at.
  await page.route('**/lounge.js?*', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.reload();
  const cover = page.locator('#lounge-cover');
  await expect(cover.locator('img')).toHaveAttribute('src', /icons\/loading\.svg/);
  expect(await cover.evaluate((el) => el.style.background)).toContain('rgb(16, 32, 48)');
  await expect(cover).toHaveCount(0, { timeout: 30000 });
});

test.describe('with sounds', () => {
  test.use({ choices: { theme: 'full', view: 'Grid', sound: 'Normal' } });
  test('plays its sound files', async ({ lounge, page }) => {
    await page.addInitScript(() => {
      window.heard = 0;
      const { start } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...given) {
        window.heard++;
        return start.apply(this, given);
      };
    });
    const file = page.waitForResponse((r) => made('tap.ogg').test(r.url()));
    await lounge.open();
    await section(lounge, 'Films').click();
    await lounge.root.locator('.tile', { hasText: 'Cobalt' }).first().click();
    expect((await file).ok()).toBe(true);
    await expect.poll(() => page.evaluate(() => window.heard)).toBeGreaterThan(0);
  });
});

test.describe('with full animations', () => {
  test.use({ choices: { theme: 'full', view: 'Grid', motion: 'Full' } });
  const clip = (page) => page.locator('.l-clip');

  test('shows its intro once a day, and a click skips it', async ({ lounge, page }) => {
    await page.goto('/web/#/home');
    await expect(clip(page)).toHaveClass(/on/, { timeout: 30000 });
    expect(await clip(page).locator('video').getAttribute('src')).toMatch(made('intro.webm'));
    await clip(page).click();
    await expect(clip(page)).toHaveCount(0);
    await page.reload();
    await expect(lounge.root.locator('.bar h1').first()).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#lounge-cover')).toHaveCount(0);
    await expect(clip(page)).toHaveCount(0);
  });

  test('plays a clip on the way to another category', async ({ lounge, page }) => {
    await page.addInitScript(() => localStorage.setItem('lounge-intro', ''));
    await lounge.open();
    await clip(page).click();
    await expect(clip(page)).toHaveCount(0);
    await section(lounge, 'Series').click();
    await expect(page.locator('video.l-sweep')).toHaveAttribute('src', made('change.webm'));
    await expect(page.locator('video.l-sweep')).toHaveCount(0);
  });

  test('plays a clip before a film, and dresses the player', async ({ lounge, page }) => {
    await lounge.open();
    await clip(page).click();
    await expect(clip(page)).toHaveCount(0);
    await section(lounge, 'Films').click();
    await lounge.root.locator('.tile', { hasText: 'Cobalt' }).first().click();
    await lounge.root.locator('.acts .play').first().click();
    await expect(clip(page).locator('video')).toHaveAttribute('src', made('play.webm'));
    await expect(page.locator('html.lounge-player.corners-soft')).toBeAttached({ timeout: 30000 });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim())).toBe('#ffb060');
  });
});

test('leaves its clips out with reduced animations', async ({ lounge, page }) => {
  const asked = [];
  page.on('request', (r) => /made\/(intro|play|change)\.webm/.test(r.url()) && asked.push(r.url()));
  await lounge.open();
  await section(lounge, 'Series').click();
  await expect(lounge.root.locator('.bar h1')).toHaveText('Series');
  await expect(page.locator('.l-clip, .l-sweep')).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('says in the settings what the theme is, and who made it', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(lounge.root.getByText('Has every kind of file. By The tests.')).toBeVisible();
  await lounge.leaf('Background');
  await expect(lounge.root.getByRole('button', { name: 'Plain colours' })).toBeVisible();
});
