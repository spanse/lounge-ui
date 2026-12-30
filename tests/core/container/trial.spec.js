// The versions of some parts, side by side in the settings until one of each is chosen. This goes away with 15-trial.js.
import { devices } from '@playwright/test';
import { expect, test } from '../../support/page.js';

const panel = (lounge) => lounge.root.getByRole('region', { name: 'Versions To Try' });
const version = (lounge, part, name) => panel(lounge).getByRole('group', { name: part }).getByRole('button', { name, exact: true });

test('shows a part in its other version at once, and keeps it on this device', async ({ lounge, page }) => {
  await lounge.openSettings();
  const pair = lounge.root.locator('.l-quick'),
    one = lounge.root.locator('.l-finder').getByRole('button', { name: 'Filter' });
  await expect(version(lounge, 'Filter', 'Under Search')).toHaveAttribute('aria-pressed', 'true');
  await expect(pair).toBeVisible();
  await version(lounge, 'Filter', 'Beside Search').click();
  await expect(one).toBeVisible();
  await expect(pair).toHaveCount(0);
  await page.reload();
  await lounge.open();
  await expect(one).toBeVisible();
  await expect(pair).toHaveCount(0);
});

test.describe('in Ultra Simple', () => {
  test.use({ choices: { ultra: true } });

  test('dims all of them, because it has none of these parts', async ({ lounge }) => {
    await lounge.openSettings();
    const all = panel(lounge).getByRole('button');
    await expect(all).toHaveCount(8);
    for (const button of await all.all()) await expect(button).toBeDisabled();
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch });

  test('leaves the filter out, which is the same in both versions there', async ({ lounge }) => {
    await lounge.openSettings();
    await expect(panel(lounge).getByRole('heading', { level: 3 })).toHaveText([
      'Devices And Together',
      'Scenes Of A Film',
      'A Whole Season',
    ]);
  });
});
