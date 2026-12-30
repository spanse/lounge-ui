// Scenes and extras on the Title Page, and what is said about a title elsewhere.
import { ADMIN, inContainer, must, scanned, signIn, until } from '../../support/server.js';
import { change, library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

test.use({ choices: { view: 'Grid' } });
const TICKS = 1e7;
const tab = (lounge, name) => lounge.root.locator('.title .tabs').getByRole('button', { name, exact: true });
const openTab = async (lounge, title, name) => {
  await lounge.openTitle(title);
  await tab(lounge, 'More...').click();
  await tab(lounge, name).click();
};
const tiles = (lounge) => lounge.root.locator('.l-starts .ep');
const video = (lounge) => lounge.page.locator('.videoPlayerContainer video');
const LONG = { timeout: 30000 };
const place = (lounge) => video(lounge).evaluate((v) => v.currentTime);
// The server's answer about one title, with something added.
const also = (page, { Id }, more) =>
  page.route(new RegExp(`/Items/${Id}\\?`), async (route) => {
    const answer = await route.fetch(),
      item = await answer.json();
    await route.fulfill({ response: answer, json: { ...item, ...more(item) } });
  });

test('a film starts from any of its scenes, and they begin where it was stopped', async ({ lounge, page }) => {
  const moss = (await library()).find('Moss');
  await change(moss, { PlaybackPositionTicks: 250 * TICKS });
  await also(page, moss, () => ({
    Chapters: ['The gate', 'The path', 'The moss', 'The end'].map((Name, i) => ({ Name, StartPositionTicks: i * 100 * TICKS })),
  }));
  await lounge.open();
  await openTab(lounge, 'Moss', 'Scenes');
  await expect(tiles(lounge).locator('.t')).toHaveText(['The gate', 'The path', 'The moss', 'The end']);
  await expect(tiles(lounge).locator('.s')).toHaveText(['The beginning', '2 min in', '3 min in', '5 min in']);
  // Without a picture it says when the scene begins.
  await expect(tiles(lounge).nth(1).locator('.pic')).toContainText('1:40');
  await expect(tiles(lounge).nth(2)).toHaveClass(/ now/);
  await expect(lounge.root.locator('.l-starts .now')).toHaveCount(1);
  await lounge.root.getByRole('button', { name: /Play The path/ }).click();
  await expect.poll(() => place(lounge), LONG).toBeGreaterThan(99);
  expect(await place(lounge)).toBeLessThan(130);
});

test.describe('as the first thing on the page of a film', () => {
  test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('lounge-trial', JSON.stringify({ scenes: 'first' }))));

  test('they are there for a film that has them, and nothing else is in their place until that is known', async ({ lounge, page }) => {
    const { find } = await library(),
      open = (title) => lounge.root.locator('.title .tabs').getByRole('button', { name: title, exact: true });
    let answer;
    const asked = new Promise((done) => (answer = done));
    await page.route(new RegExp(`/Items/${find('Moss').Id}\\?`), async (route) => {
      const response = await route.fetch(),
        item = await response.json();
      await asked;
      item.Chapters = ['The gate', 'The moss'].map((Name, i) => ({ Name, StartPositionTicks: i * 200 * TICKS }));
      await route.fulfill({ response, json: item });
    });
    await lounge.open();
    await lounge.openTitle('Moss');
    const row = lounge.root.locator('.title .tabs'),
      place = await row.boundingBox();
    await expect(row).toBeHidden();
    await expect(lounge.root.locator('.title .section')).toBeHidden();
    answer();
    await expect(open('Scenes')).toHaveAttribute('aria-pressed', 'true');
    await expect(tiles(lounge).locator('.t')).toHaveText(['The gate', 'The moss']);
    expect(await row.boundingBox()).toEqual(place);
    // One without any has its cast there, as always.
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await lounge.openTitle('Cobalt');
    await expect(open('Cast')).toHaveAttribute('aria-pressed', 'true');
  });
});

test('without chapters, the pictures of the player are what a scene is chosen by', async ({ lounge, page }) => {
  const moss = (await library()).find('Moss'),
    colours = ['red', 'lime', 'blue', 'yellow'];
  await also(page, moss, (item) => ({
    // As if it were a film of 40 minutes, with a picture for each of them.
    RunTimeTicks: 40 * 60 * TICKS,
    Trickplay: {
      [item.MediaSources[0].Id]: { 320: { Width: 320, Height: 180, TileWidth: 2, TileHeight: 2, ThumbnailCount: 40, Interval: 60000 } },
    },
  }));
  const asked = [];
  await page.route(/\/Trickplay\/320\/\d+\.jpg/, (route) => {
    asked.push(new URL(route.request().url()).pathname.split('/').pop());
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">${colours.map((c, i) => `<rect x="${(i % 2) * 320}" y="${Math.floor(i / 2) * 180}" width="320" height="180" fill="${c}"/>`).join('')}</svg>`,
    });
  });
  await lounge.open();
  await openTab(lounge, 'Moss', 'Scenes');
  await expect(tiles(lounge)).toHaveCount(8);
  await expect(tiles(lounge).nth(2).locator('.t')).toHaveText('10 min in');
  const colour = (n) =>
    tiles(lounge)
      .nth(n)
      .locator('canvas')
      .evaluate((c) => Array.from(c.getContext('2d').getImageData(9, 9, 1, 1).data).join());
  // Minute 0 is the first picture of its sheet, minute 5 the second and minute 10 the third.
  await expect.poll(() => colour(0)).toBe('255,0,0,255');
  await expect.poll(() => colour(1)).toBe('0,255,0,255');
  await expect.poll(() => colour(2)).toBe('0,0,255,255');
  // Those that the row was not moved to are not fetched.
  expect(asked).not.toContain('8.jpg');
  await tiles(lounge).nth(7).scrollIntoViewIfNeeded();
  await expect.poll(() => colour(7)).toBe('255,255,0,255');
});

test('the scenes of an episode are in its menu', async ({ lounge, page }) => {
  const [first] = (await library()).episodes;
  await also(page, first, () => ({ Chapters: [0, 3].map((s, i) => ({ Name: 'Part ' + (i + 1), StartPositionTicks: s * TICKS })) }));
  await lounge.open();
  await lounge.openTitle('Slate');
  await lounge.root.locator('.rail .ep .go').first().click();
  await lounge.root.getByRole('button', { name: 'More for this episode' }).click();
  await lounge.root.getByRole('button', { name: 'Start from a scene' }).click();
  await lounge.root.locator('.pop button', { hasText: 'Part 2' }).click();
  await expect.poll(() => place(lounge), LONG).toBeGreaterThanOrEqual(3);
});

test.describe('extras', () => {
  const FOLDERS = ['Films/Amber (2020)/behind the scenes', 'Films/Amber (2020)/deleted scenes', 'Shows/Slate (2023)/interviews'],
    ON_SEASON = 'Shows/Slate (2023)/Season 01/featurettes';
  // How many extras a title has, as soon as their length is known.
  const count = async ({ Id }) => {
    const { token } = await signIn(ADMIN);
    return (await must(`/Items/${Id}/SpecialFeatures`, { token })).filter((x) => x.RunTimeTicks).length;
  };
  const refresh = async (some) => {
    const { token, find, items } = await library();
    await must('/Library/Refresh', { token, method: 'POST' });
    await until('the extras', async () => {
      const [film, series] = await Promise.all([find('Amber'), items.find((i) => i.Type === 'Series')].map(count));
      return some ? film === 2 && series === 1 : film + series === 0;
    });
    await scanned(token);
  };
  test.beforeAll(async () => {
    test.setTimeout(120000);
    const put = (folder, name) => `mkdir -p "${folder}"; cp "Films/Amber (2020)/Amber (2020).webm" "${folder}/${name}.webm"`;
    inContainer(
      'sh',
      '-ec',
      ['cd /media']
        .concat(
          ['Painting it orange', 'A scene in blue', 'Who is Slate'].map((name, i) => put(FOLDERS[i], name)),
          put(ON_SEASON, 'The first year'),
        )
        .join('\n'),
    );
    await refresh(true);
  });
  test.afterAll(async () => {
    inContainer('sh', '-ec', `cd /media; rm -rf ${[...FOLDERS, ON_SEASON].map((f) => `"${f}"`).join(' ')}`);
    await refresh(false);
  });

  test('what comes with a film is listed with what it is, and plays', async ({ lounge }) => {
    await lounge.open();
    await openTab(lounge, 'Amber', 'Extras');
    await expect(tiles(lounge)).toHaveCount(2);
    await expect(tiles(lounge).filter({ hasText: 'Painting it orange' })).toContainText('Behind the scenes');
    await expect(tiles(lounge).filter({ hasText: 'A scene in blue' })).toContainText('Deleted scene');
    await lounge.root.getByRole('button', { name: /Play A scene in blue/ }).click();
    await expect.poll(() => place(lounge), LONG).toBeGreaterThan(0.3);
    // When it ends, the page is as it was.
    await expect(video(lounge)).toHaveCount(0, LONG);
    await expect(tab(lounge, 'Extras')).toHaveAttribute('aria-pressed', 'true');
  });

  test('and with a series and its seasons', async ({ lounge }) => {
    await lounge.open();
    await openTab(lounge, 'Slate', 'Extras');
    await expect(tiles(lounge)).toHaveText([/Who is Slate.*Interview/, /The first year.*Season 1.*Featurette/]);
    await expect(tab(lounge, 'Scenes')).toHaveCount(0);
  });
});

test('a title without scenes or extras keeps their tabs, dimmed', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Cobalt');
  await tab(lounge, 'More...').click();
  await expect(tab(lounge, 'Details')).toBeEnabled();
  await expect(tab(lounge, 'Scenes')).toBeDisabled();
  await expect(tab(lounge, 'Extras')).toBeDisabled();
});

test('says what critics think, and leads to other sites about a film', async ({ lounge, page }) => {
  const { token, id } = await signIn(ADMIN),
    { find } = await library(),
    path = '/Items/' + find('Cobalt').Id,
    before = await must(`${path}?userId=${id}`, { token });
  try {
    await must(path, {
      token,
      method: 'POST',
      body: { ...before, CriticRating: 87, Taglines: ['Everything is blue.'], ProviderIds: { Imdb: 'tt0000001' } },
    });
    await page.addInitScript(() => (window.open = (url) => (window.opened = url)));
    await lounge.open();
    await openTab(lounge, 'Cobalt', 'Details');
    await expect(lounge.root.locator('.title .l-known')).toContainText('Critics87 / 100');
    await expect(lounge.root.locator('.title .info')).toContainText('Everything is blue.');
    await lounge.root.locator('.title .info').getByRole('button', { name: 'IMDb' }).click();
    expect(await page.evaluate(() => window.opened)).toBe('https://www.imdb.com/title/tt0000001');
  } finally {
    await must(path, { token, method: 'POST', body: before });
  }
});
