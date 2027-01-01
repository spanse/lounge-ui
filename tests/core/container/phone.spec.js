// The same library on a phone, with a finger.
import { devices } from '@playwright/test';
import { ADMIN, PLUGIN, must, signIn } from '../../support/server.js';
import { big } from '../../support/big.js';
import { library, longStory, muchToSay, watchPage } from '../../support/library.js';
import { VIEWS, expect, inTheWay, test } from '../../support/page.js';

const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });
const tab = (lounge, name) => lounge.root.locator('.l-tabbar button', { hasText: name });
const menu = (lounge) => lounge.root.locator('.side');
const heading = (lounge) => lounge.root.locator('.l-top-bar h1');
// How much of it is below the page, where it cannot be seen.
const below = (button) => button.evaluate((el) => el.getBoundingClientRect().bottom - el.closest('.main').getBoundingClientRect().bottom);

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

test('keeps what is chosen before the library is there', async ({ lounge, page }) => {
  await page.route(/\/Items\?/, async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.fallback();
  });
  await page.goto('/web/#/home');
  await tab(lounge, 'Films').tap();
  await expect(lounge.root.locator('.scroll .tile')).toHaveCount(3);
  await expect(heading(lounge)).toHaveText('Films');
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
              '.l-top-bar button, .l-tabbar button, .title .acts button, .title .choices button, .title .panel, .title .tabs button, .main .scroll',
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
      await expect(lounge.root.locator('.l-top .choices button')).toHaveCount(2);
      await fits('a series');
      await lounge.root.locator('.rail .ep .go').first().tap();
      await expect(lounge.root.locator('.l-episode .choices button')).toHaveCount(2);
      await fits('an opened episode');
      await lounge.root.locator('.l-episode').getByRole('button', { name: 'Close' }).tap();
      await expect(lounge.root.locator('.title .panel > .acts button')).toHaveText([/Play|Resume/, 'More...']);
      await lounge.root.locator('.title .acts').getByRole('button', { name: 'More for this title' }).tap();
      const sheet = lounge.root.locator('.l-sheet');
      for (const act of ['Shuffle', 'Favourite', 'Watched', 'Rate']) await expect(sheet.locator('.l-all')).toContainText(act);
      await sheet.getByRole('button', { name: 'Add to favourites' }).tap();
      await expect(sheet.getByRole('button', { name: 'Remove from favourites' })).toHaveAttribute('aria-pressed', 'true');
      await sheet.getByRole('button', { name: 'Your rating' }).tap();
      await sheet.getByRole('button', { name: '8 out of 10' }).tap();
      await expect(sheet).toHaveCount(0);
    });

    test('has the buttons of a search above what it found in every view, and Play in sight', async ({ lounge }) => {
      await lounge.open();
      await lounge.root.getByRole('button', { name: 'Search', exact: true }).tap();
      await lounge.root.locator('#lounge-search').fill('a');
      const sheet = lounge.root.locator('.l-sheet'),
        finds = lounge.root.getByRole('group', { name: 'Search in' }).getByRole('button'),
        play = lounge.root.locator('.cap .play, .l-desk .play');
      for (const [view, what] of Object.entries(VIEWS)) {
        await lounge.root.getByRole('button', { name: 'Options' }).tap();
        await sheet.getByRole('button', { name: view, exact: true }).tap();
        await sheet.getByRole('button', { name: 'Done' }).tap();
        await expect(lounge.root.locator(what).first()).toBeVisible();
        for (const button of await finds.all()) expect(await inTheWay(button), view).toEqual([]);
        await expect(play).toHaveCount(/Flow|Bookshelf/.test(view) ? 1 : 0);
        for (const button of await play.all()) expect(await below(button), view).toBeLessThanOrEqual(0);
      }
    });
  });

test.describe('in Flow', () => {
  test.use({ choices: { 'phone-view': 'Flow' } });
  test('has room for all the information about a title', async ({ page, lounge }) => {
    await big(page);
    await lounge.open();
    const facts = lounge.root.locator('.cap .facts');
    await expect(facts).toContainText('Rated');
    expect(await facts.evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight].map((n) => n > 1))).toEqual([
      false,
      false,
    ]);
  });
});

test.describe('in Bookshelf', () => {
  test.use({ choices: { 'phone-view': 'Bookshelf' } });
  test('has at least five cases on a shelf, wide enough for a finger', async ({ page, lounge }) => {
    await big(page);
    await lounge.open();
    await expect(lounge.root.locator('.l-spine').first()).toBeAttached();
    const shelves = await lounge.root.locator('.l-spine').evaluateAll((all) => {
      const rows = {};
      for (const e of all) (rows[e.style.top || e.offsetTop] = rows[e.style.top || e.offsetTop] || []).push(e.offsetWidth);
      return Object.values(rows);
    });
    expect(shelves.length).toBeGreaterThan(1);
    for (const row of shelves) expect(row.length).toBeGreaterThanOrEqual(5);
    expect(Math.min(...shelves.flat())).toBeGreaterThanOrEqual(40);
  });
});

test('can be left to Jellyfin on phones', async ({ lounge }) => {
  const path = `/Plugins/${PLUGIN}/Configuration`,
    { token } = await signIn(ADMIN),
    before = await must(path, { token });
  await must(path, { token, method: 'POST', body: { ...before, Phones: false } });
  try {
    await lounge.stayAway();
  } finally {
    const again = await signIn(ADMIN);
    await must(path, { token: again.token, method: 'POST', body: before });
  }
});

test('opens the rest of the description of an episode', async ({ lounge, page }) => {
  const story = await longStory(page, (await library()).episodes[0]);
  await lounge.open();
  await lounge.openTitle('Slate');
  await lounge.root.locator('.rail .ep .go').first().tap();
  const opened = lounge.root.locator('.l-episode'),
    text = opened.getByText(story),
    cut = () => text.evaluate((p) => p.scrollHeight > p.clientHeight + 2);
  await expect(text).toBeVisible();
  expect(await cut()).toBe(true);
  await opened.getByRole('button', { name: 'Read more' }).tap();
  await expect(opened.getByRole('button', { name: 'Show less' })).toBeVisible();
  expect(await cut()).toBe(false);
});

test('moves nothing when another episode is opened, and when it is closed', async ({ lounge, page }) => {
  await muchToSay(page, (await library()).episodes[1]);
  await lounge.open();
  await lounge.openTitle('Slate');
  const go = lounge.root.locator('.rail .ep .go'),
    opened = lounge.root.locator('.l-episode'),
    still = () => page.waitForFunction(() => !window.LoungeMoves.running);
  await expect(go).toHaveCount(2);
  await still();
  await go.first().tap();
  await expect(opened.locator('.l-story')).toBeVisible();
  await still();
  const stop = await watchPage(page);
  await go.nth(1).tap();
  await expect(opened.locator('.l-credits')).toContainText('Somebody Longname 0');
  await still();
  await go.nth(1).tap();
  await expect(opened).toHaveCount(0);
  await still();
  const { height, top, row } = await stop();
  expect([height, top, row].map((l) => l.length)).toEqual([1, 1, 1]);
});
