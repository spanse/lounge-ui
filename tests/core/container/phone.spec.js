// The same library on a phone, with a finger.
import { devices } from '@playwright/test';
import { ADMIN, PLUGIN, must, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';
import { unwatched } from './library.js';

const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });
test.beforeEach(unwatched);
const tab = (lounge, name) => lounge.root.locator('.l-tabbar button', { hasText: name });
const menu = (lounge) => lounge.root.locator('.side');
const heading = (lounge) => lounge.root.locator('.l-top-bar h1');

test('has the library along the bottom, and Back, Search and Options at the top', async ({ lounge }) => {
  await lounge.open();
  await expect(lounge.root.locator('.l-tabbar button b')).toHaveText(['All', 'Continue', 'Films', 'Series', 'Menu']);
  await tab(lounge, 'Films').tap();
  await expect(heading(lounge)).toHaveText('Films');
  await expect(lounge.titles()).toHaveCount(3);
  await lounge.root.getByRole('button', { name: 'Search', exact: true }).tap();
  await lounge.root.locator('#lounge-search').fill('slate');
  await expect(lounge.titles()).toHaveText(['Slate']);
  await lounge.root.getByRole('button', { name: 'Back', exact: true }).tap();
  await expect(lounge.titles()).toHaveCount(3);
});

test('keeps the menu open while libraries are chosen, and closes it for another page', async ({ lounge }) => {
  await lounge.open();
  await tab(lounge, 'Menu').tap();
  await expect(menu(lounge)).toHaveClass(/l-shown/);
  await lounge.root.getByRole('checkbox', { name: 'Films' }).tap();
  await expect(lounge.root.getByRole('checkbox', { name: 'Films' })).toHaveAttribute('aria-checked', 'true');
  await expect(menu(lounge)).toHaveClass(/l-shown/);
  await expect(lounge.root.locator('.l-top-bar p')).toHaveText('Everything, 3 titles');
  await lounge.row('Favourites').tap();
  await expect(menu(lounge)).not.toHaveClass(/l-shown/);
  await expect(heading(lounge)).toHaveText('Favourites');
});

test('opens its options in a sheet at the bottom, which stays until it is done', async ({ lounge }) => {
  await lounge.open();
  await lounge.root.getByRole('button', { name: 'Options' }).tap();
  const sheet = lounge.root.locator('.l-sheet');
  await sheet.getByRole('button', { name: 'List', exact: true }).tap();
  await expect(lounge.root.locator('.scroll .line').first()).toBeAttached();
  await sheet.getByRole('button', { name: 'Year', exact: true }).tap();
  await expect(sheet.getByRole('button', { name: 'Year' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await expect(sheet).toHaveCount(0);
});

test('has a view of its own for the account', async ({ lounge }) => {
  await lounge.open();
  await lounge.root.getByRole('button', { name: 'Options' }).tap();
  await lounge.root.locator('.l-sheet').getByRole('button', { name: 'Bookshelf' }).tap();
  await expect
    .poll(async () => {
      const { token, id } = await signIn(ADMIN);
      const { Settings } = await must('/Lounge/Settings/' + id, { token });
      return [Settings.view, Settings['phone-view']];
    })
    .toEqual(['Flow', 'Bookshelf']);
});

test('keeps Jellyfin’s own menu away from the edge of the screen', async ({ lounge, page }) => {
  await lounge.open();
  for (const el of await page.locator('.PrivateSwipeArea-root, .mainDrawerHandle').all()) await expect(el).toBeHidden();
  const edge = await page.evaluate(() => document.elementFromPoint(2, innerHeight / 2).closest('#lounge') !== null);
  expect(edge).toBe(true);
});

for (const [name, size] of [
  ['upright', viewport],
  ['on its side', { width: 851, height: 393 }],
])
  test.describe(name, () => {
    test.use({ viewport: size });
    test('fits every page on the screen, with room for a finger', async ({ lounge }) => {
      await lounge.open();
      const fits = async (page) => {
        const odd = await lounge.root.evaluate((root) =>
          [
            ...root.querySelectorAll(
              '.l-top-bar button, .l-tabbar button, .title .acts button, .title .panel, .title .tabs button, .main .scroll',
            ),
          ]
            .filter((el) => el.offsetWidth && getComputedStyle(el).visibility !== 'hidden')
            .filter((el) => {
              const b = el.getBoundingClientRect();
              return b.left < -1 || b.right > innerWidth + 1 || (el.matches('button') && (b.width < 40 || b.height < 40));
            })
            .map((el) => el.className + ' ' + el.textContent.slice(0, 20)),
        );
        expect(odd, page).toEqual([]);
        expect(await lounge.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page).toBe(true);
      };
      await fits('the grid');
      await lounge.root.locator('.tile', { hasText: 'Slate' }).tap();
      await expect(lounge.root.locator('.rail .ep')).toHaveCount(2);
      await fits('a series');
      // Everything that is behind More on a computer is there.
      for (const act of ['Shuffle', 'Favourite', 'Watched', 'Rate']) await expect(lounge.root.locator('.title .l-all')).toContainText(act);
    });
  });

test('can be left to Jellyfin on phones', async ({ lounge, page }) => {
  expect(lounge).toBeTruthy();
  const path = `/Plugins/${PLUGIN}/Configuration`,
    { token } = await signIn(ADMIN),
    before = await must(path, { token });
  await must(path, { token, method: 'POST', body: { ...before, Phones: false } });
  try {
    await page.goto('/web/#/home');
    await page.waitForTimeout(5000);
    await expect(page.locator('html.lounge-on')).toHaveCount(0);
  } finally {
    const again = await signIn(ADMIN);
    await must(path, { token: again.token, method: 'POST', body: before });
  }
});
