// Episodes away from their series: in a search, among the favourites, and as what comes next.
import { devices } from '@playwright/test';
import { change, library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

test.use({ choices: { view: 'Grid' } });
const tiles = (lounge) => lounge.root.locator('.l-stills .tile');
const among = (lounge, name) => lounge.root.getByRole('group', { name }).getByRole('button');
const opened = (lounge) => lounge.root.locator('.title .l-episode');
const back = (lounge) => lounge.root.getByRole('button', { name: 'Back', exact: true });
const search = (lounge, words) => lounge.root.locator('#lounge-search').fill(words);

test('a search finds them, and each opens on the page of its series', async ({ lounge }) => {
  const { find } = await library();
  await change(find('Slate S01E01'), { Played: true });
  await lounge.open();
  await search(lounge, 's01e');
  await expect(among(lounge, 'Search in')).toHaveText(['Titles 0', 'Episodes 2', 'People 0']);
  // Nothing else was found, so they are what is shown.
  await expect(among(lounge, 'Search in').nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles(lounge).locator('.t')).toHaveText(['Slate S01E01', 'Slate S01E02']);
  await expect(tiles(lounge).first().locator('.s')).toHaveText(['Slate · S1 E1', 'Watched']);
  await tiles(lounge).nth(1).click();
  await expect(lounge.root.locator('.title .panel h1')).toHaveText('Slate');
  await expect(lounge.root.locator('.title').getByRole('button', { name: 'Play episode' })).toBeVisible();
  await expect(opened(lounge)).toContainText('S01E02');
  await back(lounge).click();
  await expect(tiles(lounge)).toHaveCount(2);
  await expect(lounge.root.locator('#lounge-search')).toHaveValue('s01e');
});

test('titles come first, and what else was found is one press away', async ({ lounge }) => {
  await lounge.open();
  await search(lounge, 'slate');
  await expect(lounge.titles()).toHaveText(['Slate']);
  await expect(among(lounge, 'Search in')).toHaveText(['Titles 1', 'Episodes 2', 'People 0']);
  await among(lounge, 'Search in').nth(1).click();
  await expect(tiles(lounge)).toHaveCount(2);
  // It goes on with those, whatever is searched for next.
  await search(lounge, 'nothing like this');
  await expect(lounge.root.locator('.msg')).toHaveText('No episodes match.');
});

test('the buttons above the results keep their places when the rest of the answer comes in', async ({ lounge, page }) => {
  let answer;
  const asked = new Promise((done) => (answer = done));
  await page.route(/\/Items\?.*IncludeItemTypes=Episode/i, async (route) => {
    if (!/searchTerm=/i.test(route.request().url())) return route.continue();
    await asked;
    const response = await route.fetch(),
      { Items } = await response.json();
    // Enough for a second digit.
    return route.fulfill({ response, json: { Items: Array.from({ length: 12 }, (_, i) => ({ ...Items[i % 2], Id: 'copy' + i })) } });
  });
  await lounge.open();
  await search(lounge, 'slate');
  const buttons = among(lounge, 'Search in'),
    places = async () => Promise.all((await buttons.all()).map((b) => b.boundingBox()));
  await expect(buttons).toHaveText(['Titles 1', 'Episodes', 'People'], { useInnerText: true });
  const before = await places();
  answer();
  await expect(buttons).toHaveText(['Titles 1', 'Episodes 12', 'People 0'], { useInnerText: true });
  expect(await places()).toEqual(before);
});

test('a favourite is among the favourites, as long as it is one', async ({ lounge, page }) => {
  const { find } = await library(),
    second = find('Slate S01E02');
  await change(second, { IsFavorite: true });
  await lounge.open();
  await expect(lounge.row('Favourites').locator('.n')).toHaveText('1');
  await lounge.row('Favourites').click();
  await expect(among(lounge, 'Favourites')).toHaveText(['Titles 0', 'Episodes 1']);
  await expect(tiles(lounge).locator('.t')).toHaveText(['Slate S01E02']);
  await expect(tiles(lounge).locator('.s').first()).toHaveText('Slate · S1 E2');
  await tiles(lounge).click();
  await expect(opened(lounge)).toContainText('S01E02');
  await back(lounge).click();
  await expect(tiles(lounge)).toHaveCount(1);
  // Taken back in standard Jellyfin. Lounge has heard of it when it is opened again.
  await page.evaluate(() => (location.hash = '#/mypreferencesmenu'));
  await expect(lounge.root).toBeHidden();
  await change(second, { IsFavorite: false });
  await page.evaluate(() => (location.hash = '#/home'));
  await expect(tiles(lounge)).toHaveCount(0);
  await expect(among(lounge, 'Favourites')).toHaveCount(0);
});

test('what is next goes by how long Jellyfin waits for it', async ({ lounge, page }) => {
  const { user, find } = await library(),
    long = new Date(Date.now() - 60 * 864e5).toISOString();
  await change(find('Slate S01E01'), { Played: true, LastPlayedDate: long });
  await lounge.open();
  await expect(lounge.root.locator('.bar h1:not(.wings *)')).toHaveText('Continue watching');
  await expect(lounge.titles()).toHaveText(['Slate']);
  // As Jellyfin's own settings keep it.
  await page.evaluate((key) => localStorage.setItem(key, '30'), user + '-maxDaysForNextUp');
  await page.reload();
  await expect(lounge.titles()).toHaveCount(4, { timeout: 30000 });
  await expect(lounge.row('Continue watching').locator('.n')).toHaveText('0');
});

test('a series counts as added when its last episode was', async ({ lounge, page }) => {
  const last = [];
  await page.route(/\/Items\?.*IncludeItemTypes=Movie/, async (route) => {
    const response = await route.fetch(),
      json = await response.json();
    // The oldest here, but its episodes are of today.
    for (const i of json.Items) {
      i.DateCreated = i.Type === 'Series' ? '2001-01-01T00:00:00Z' : '2020-01-01T00:00:00Z';
      if (i.Type === 'Series') last.push(i.DateLastMediaAdded);
    }
    await route.fulfill({ response, json });
  });
  await lounge.open();
  await expect(lounge.titles()).toHaveCount(4);
  expect(Date.parse(last[0]), 'as the server knows it').toBeGreaterThan(Date.parse('2020-01-01'));
  await lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'Added' }).click();
  await expect(lounge.titles().first()).toHaveText('Slate');
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });

  test('are two beside each other, below what else was found', async ({ lounge }) => {
    await lounge.open();
    await lounge.root.getByRole('button', { name: 'Search', exact: true }).tap();
    await search(lounge, 's01e');
    await expect(tiles(lounge)).toHaveCount(2);
    const [a, b] = await Promise.all([0, 1].map((n) => tiles(lounge).nth(n).boundingBox())),
      buttons = await lounge.root.getByRole('group', { name: 'Search in' }).boundingBox();
    expect(a.y).toBe(b.y);
    expect(a.y).toBeGreaterThan(buttons.y + buttons.height);
    await tiles(lounge).nth(1).tap();
    await expect(opened(lounge)).toContainText('S01E02');
  });
});
