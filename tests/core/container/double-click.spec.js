// Double click protection: the second half of a double click is left out, and nothing else is.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, call, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';

const NAME = 'Double Click Protection';
// Lets the time of a click run out.
// eslint-disable-next-line playwright/no-wait-for-timeout -- the time itself is what is tested
const later = (page, ms = 1100) => page.waitForTimeout(ms);
const heart = (lounge) => lounge.root.getByRole('button', { name: /(Add to|Remove from) favourites/ });
// Opens a film's page with its favourite button in sight, which each click turns on or off.
async function favourite(lounge) {
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts').getByRole('button', { name: /^More/ }).first().click();
  await expect(heart(lounge)).toHaveAttribute('aria-pressed', 'false');
  // Past the time after the click that opened it.
  await later(lounge.page);
  await lounge.page.evaluate(() => {
    window.clicks = 0;
    document.querySelector('#lounge').addEventListener('click', () => window.clicks++, true);
  });
}
const clicks = (page) => page.evaluate(() => window.clicks);
const film = async (page) => {
  await expect(page.locator('#videoOsdPage:not(.hide)')).toBeAttached({ timeout: 30000 });
  await expect(page.locator('html.lounge-player')).toBeAttached();
  await expect.poll(() => page.evaluate(() => document.querySelector('video')?.currentTime > 0)).toBe(true);
};
const paused = (page) => page.evaluate(() => document.querySelector('video').paused);

test.describe('while it is off', () => {
  test.use({ choices: { view: 'Grid' } });
  test('takes both clicks', async ({ lounge, page }) => {
    await favourite(lounge);
    await heart(lounge).dblclick();
    expect(await clicks(page)).toBe(2);
    await expect(heart(lounge)).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('while nobody has chosen', () => {
  // Nothing that Lounge knows, as for an account that never opened its settings.
  test.use({ choices: { view: 'Grid', single: null, wait: null } });
  test('leaves out the second click', async ({ lounge, page }) => {
    await favourite(lounge);
    await heart(lounge).dblclick();
    expect(await clicks(page)).toBe(1);
    await expect(heart(lounge)).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('while it is on', () => {
  test.use({ choices: { view: 'Grid', single: true, wait: 1000 } });

  test('leaves out the second click, and takes the next one after the time', async ({ lounge, page }) => {
    await favourite(lounge);
    await heart(lounge).dblclick();
    expect(await clicks(page)).toBe(1);
    await expect(heart(lounge)).toHaveAttribute('aria-pressed', 'true');
    await later(page);
    await heart(lounge).click();
    expect(await clicks(page)).toBe(2);
    await expect(heart(lounge)).toHaveAttribute('aria-pressed', 'false');
  });

  test('still takes one click after the other from whoever keeps clicking', async ({ lounge, page }) => {
    await favourite(lounge);
    const { x, y, width, height } = await heart(lounge).boundingBox(),
      press = () => page.mouse.click(x + width / 2, y + height / 2);
    await press();
    await later(page, 550);
    await press();
    expect(await clicks(page)).toBe(1);
    await later(page, 550);
    await press();
    expect(await clicks(page)).toBe(2);
  });

  test('takes a quick click somewhere else, and the keyboard', async ({ lounge, page }) => {
    await favourite(lounge);
    await heart(lounge).dblclick();
    await page.keyboard.press('Enter');
    await expect(heart(lounge)).toHaveAttribute('aria-pressed', 'false');
    expect(await clicks(page)).toBe(2);
    await lounge.row('Films').click();
    await lounge.row('Series').click();
    await expect(lounge.row('Series')).toHaveClass(/ on/);
  });

  test('does not let a double click on a title press what opens under it', async ({ lounge, page }) => {
    await lounge.open();
    await page.evaluate(() => {
      window.clicks = 0;
      document.querySelector('#lounge').addEventListener('click', () => window.clicks++, true);
    });
    await lounge.root.locator('.tile', { hasText: 'Moss' }).dblclick({ delay: 60 });
    await expect(lounge.root.locator('.title .panel').first()).toContainText('Moss');
    expect(await clicks(page)).toBe(1);
  });

  test('still selects a word that is clicked twice', async ({ lounge, page }) => {
    await lounge.open();
    const box = lounge.root.locator('#lounge-search');
    await box.fill('Moss');
    await box.dblclick({ position: { x: 60, y: 20 } });
    expect(await page.evaluate(() => getSelection().toString())).toBe('Moss');
  });

  test('covers the buttons over a film, and leaves a double click on the picture alone', async ({ lounge, page }) => {
    await lounge.open();
    await lounge.openTitle('Moss');
    await later(page);
    await lounge.root.locator('.title .acts .play').first().dblclick();
    await film(page);
    expect(await paused(page)).toBe(false);
    await later(page);
    await page.mouse.move(400, 300);
    await page.locator('.btnPause').first().dblclick();
    await expect.poll(() => paused(page)).toBe(true);
    // Long enough for a second click to have started it again.
    await later(page, 500);
    expect(await paused(page)).toBe(true);
    await page.mouse.dblclick(400, 300);
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  });
});

test.describe('with a finger', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid', single: true, wait: 1000 } });
  test('leaves out the second tap', async ({ lounge, page }) => {
    await lounge.open();
    const menu = lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }),
      { x, y, width, height } = await menu.boundingBox(),
      tap = () => page.touchscreen.tap(x + width / 2, y + height / 2);
    await tap();
    await tap();
    await expect(lounge.root.locator('.side')).toHaveClass(/l-shown/);
    await later(page);
    await tap();
    await expect(lounge.root.locator('.side')).not.toHaveClass(/l-shown/);
  });
});

test.describe('in the settings', () => {
  const group = (lounge) => lounge.root.getByRole('group', { name: NAME }),
    slider = (lounge) => lounge.root.getByRole('slider', { name: 'How long a second click is ignored' }),
    kept = async (who) => {
      const { token, id } = await signIn(who),
        { single, wait } = (await call('/Lounge/Settings/' + id, { token })).data.Settings;
      return [single, wait];
    };

  test('has a switch and a time, and remembers both', async ({ lounge, page }) => {
    await lounge.openSettings();
    await expect(slider(lounge)).toBeDisabled();
    await group(lounge).getByRole('button', { name: 'On' }).click();
    await expect(slider(lounge)).toHaveAttribute('aria-valuetext', '0.5 seconds');
    await slider(lounge).press('End');
    await expect(slider(lounge)).toHaveAttribute('aria-valuetext', '1.0 seconds');
    await expect.poll(() => kept(ADMIN)).toEqual([true, 1000]);
    await slider(lounge).press('Home');
    await expect.poll(() => kept(ADMIN)).toEqual([true, 200]);
    await page.reload();
    await lounge.openSettings();
    await expect(slider(lounge)).toHaveAttribute('aria-valuetext', '0.2 seconds');
    // It belongs to the person, so another theme leaves it as it is.
    await lounge.choose('Brass');
    await expect(group(lounge).getByRole('button', { name: 'On' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('can be turned on for someone else, without changing it for oneself', async ({ lounge }) => {
    await lounge.openSettings();
    await lounge.root.getByRole('group', { name: 'Change Settings For...' }).getByText(VIEWER.name).click();
    await expect(lounge.root.locator('.bar h1')).toHaveText('Settings for ' + VIEWER.name);
    await group(lounge).getByRole('button', { name: 'On' }).click();
    await expect.poll(() => kept(VIEWER)).toEqual([true, 500]);
    expect(await kept(ADMIN)).toEqual([false, 500]);
    await lounge.root.getByRole('group', { name: 'Change Settings For...' }).getByRole('button', { name: 'Me' }).click();
    await expect(group(lounge).getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  });
});
