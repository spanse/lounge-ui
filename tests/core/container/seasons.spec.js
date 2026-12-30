// What can be done with a whole season, and with one episode, without watching it.
import { devices } from '@playwright/test';
import { ADMIN, must, signIn } from '../../support/server.js';
import { change, data, library } from '../../support/library.js';
import { expect, test, withBar } from '../../support/page.js';

test.use({ choices: { view: 'Grid' } });
const more = (lounge) => lounge.root.getByRole('button', { name: 'More for this season' });
const season = (lounge) => lounge.root.locator('.l-season .pick');
const menu = (lounge) => lounge.root.locator('.l-season .pop, .l-sheet .pop');
const press = async (lounge, name) => {
  await more(lounge).click();
  await menu(lounge).getByRole('button', { name, exact: true }).click();
};
const says = (lounge) => lounge.root.locator('.rail .ep .s');
const states = async () => {
  const { episodes } = await library();
  return (await Promise.all(episodes.map(data))).map(({ Played, PlayCount, PlaybackPositionTicks, LastPlayedDate = '' }) => ({
    Played,
    PlayCount,
    PlaybackPositionTicks,
    LastPlayedDate,
  }));
};
const playlists = async () => {
  const { token, id } = await signIn(ADMIN),
    { Items } = await must(`/Items?userId=${id}&recursive=true&includeItemTypes=Playlist`, { token });
  return Promise.all(
    Items.map(async (i) => ({
      id: i.Id,
      name: i.Name,
      open: (await must('/Playlists/' + i.Id, { token })).OpenAccess,
      items: (await must(`/Playlists/${i.Id}/Items?userId=${id}`, { token })).Items.map((e) => e.Name),
    })),
  );
};
test.afterEach(async () => {
  const { token } = await signIn(ADMIN);
  for (const { id } of await playlists()) await must('/Items/' + id, { token, method: 'DELETE' });
});

test('a season is marked as watched, and put back exactly as it was', async ({ lounge }) => {
  const { episodes } = await library();
  await change(episodes[0], { Played: true, PlayCount: 3, LastPlayedDate: '2026-02-03T04:05:06Z' });
  await change(episodes[1], { PlaybackPositionTicks: 2e7, PlayCount: 1, LastPlayedDate: '2026-02-04T04:05:06Z' });
  const before = await states();
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(says(lounge)).toHaveText(['Watched', /left$/]);
  await season(lounge).click();
  await expect(menu(lounge).getByRole('button')).toHaveText(['Season 11 left']);
  await lounge.page.keyboard.press('Escape');

  await press(lounge, 'Mark as watched');
  await expect(says(lounge)).toHaveText(['Watched', 'Watched']);
  await expect.poll(async () => (await states()).map((e) => e.Played)).toEqual([true, true]);
  await season(lounge).click();
  await expect(menu(lounge).getByRole('button')).toHaveText(['Season 1Watched']);
  await lounge.page.keyboard.press('Escape');

  await press(lounge, 'Put back as it was');
  await expect(says(lounge)).toHaveText(['Watched', /left$/]);
  await expect.poll(states).toEqual(before);
  // Once is enough.
  await more(lounge).click();
  await expect(menu(lounge).getByRole('button', { name: 'Mark as watched', exact: true })).toBeVisible();
  await expect(menu(lounge).getByRole('button', { name: 'Put back as it was' })).toHaveCount(0);
});

test('a season is marked as not watched, and the row of episodes stays where it is', async ({ lounge, page }) => {
  const { episodes } = await library();
  for (const e of episodes) await change(e, { Played: true });
  // So that there is something to move.
  await page.setViewportSize({ width: 1010, height: 700 });
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(says(lounge)).toHaveText(['Watched', 'Watched']);
  const rail = lounge.root.locator('.rail');
  await rail.evaluate((r) => (r.style.paddingRight = '900px'));
  await rail.evaluate((r) => (r.scrollLeft = 130));
  await press(lounge, 'Mark as not watched');
  await expect.poll(async () => (await states()).map((e) => e.Played)).toEqual([false, false]);
  await expect(says(lounge)).not.toHaveText(['Watched', 'Watched']);
  await expect(lounge.root.locator('.title .acts .play').first()).toHaveText('Play');
  expect(await rail.evaluate((r) => r.scrollLeft)).toBe(130);
});

test('a mark that the server refuses is taken back', async ({ lounge, page }) => {
  await page.route(/\/PlayedItems\//, (route) => route.fulfill({ status: 500, body: '' }));
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(says(lounge)).toHaveCount(2);
  const was = await says(lounge).allTextContents();
  await press(lounge, 'Mark as watched');
  await expect(lounge.root.locator('.note')).toHaveText('Could not save that change.');
  await expect(says(lounge)).toHaveText(was);
  await more(lounge).click();
  await expect(menu(lounge).getByRole('button', { name: 'Put back as it was' })).toHaveCount(0);
  // That it was told is what is tested here.
  lounge.errors.length = 0;
});

test('a season is added to a new playlist, in its order and for nobody else', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(says(lounge)).toHaveCount(2);
  await press(lounge, 'Add to playlist');
  await menu(lounge).getByLabel('New playlist').fill('Weekend');
  await menu(lounge).getByRole('button', { name: 'Create' }).click();
  await expect(lounge.root.locator('.note')).toHaveText('Added to Weekend.');
  expect(await playlists()).toMatchObject([{ name: 'Weekend', open: false, items: ['Slate S01E01', 'Slate S01E02'] }]);
  await expect(lounge.row('Playlists').locator('.n')).toHaveText('1');
});

test('a season is shuffled and downloaded on its own', async ({ lounge, page }) => {
  const { token, user, find } = await library(),
    { Items } = await must(`/Shows/${find('Slate').SeriesId || find('Slate').Id}/Seasons?userId=${user}`, { token }).catch(() => ({}));
  const files = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(says(lounge)).toHaveCount(2);
  await press(lounge, 'Download');
  const row = menu(lounge).getByRole('button', { name: /^Season 1: 2 episodes/ });
  await expect(menu(lounge).getByRole('button')).toHaveCount(2);
  await row.click();
  await expect.poll(() => files.sort()).toEqual(['Slate S01E01.webm', 'Slate S01E02.webm']);
  const sent = page.waitForRequest((r) => /\/Sessions\/\w+\/Playing\?/.test(r.url()));
  await press(lounge, 'Shuffle');
  const asked = Object.fromEntries([...new URL((await sent).url()).searchParams].map(([k, v]) => [k.toLowerCase(), v]));
  expect(asked).toMatchObject({ playcommand: 'PlayShuffle', itemids: Items[0].Id });
  await expect(page.locator('.videoPlayerContainer video')).toBeAttached({ timeout: 30000 });
});

test('nothing in the menu of a season moves when its episodes come in', async ({ lounge, page }) => {
  let answer;
  const asked = new Promise((done) => (answer = done));
  await page.route(/\/Shows\/\w+\/Episodes\?/, async (route) => {
    await asked;
    await route.continue();
  });
  await lounge.open();
  await lounge.openTitle('Slate');
  await more(lounge).click();
  const buttons = menu(lounge).getByRole('button'),
    names = ['Mark as watched', 'Shuffle', 'Add to playlist', 'Download', 'Open in Jellyfin'],
    places = async () => Promise.all((await buttons.all()).map((b) => b.boundingBox()));
  await expect(buttons).toHaveText(names);
  // Settled, as it opens with a movement.
  await expect.poll(async () => JSON.stringify(await places()) === JSON.stringify(await places())).toBe(true);
  const before = await places();
  for (const name of names.slice(1, 4)) await expect(buttons.filter({ hasText: name })).toBeDisabled();
  answer();
  for (const name of names) await expect(buttons.filter({ hasText: name })).toBeEnabled();
  expect(await places()).toEqual(before);
});

test('an episode becomes a favourite, and is listed with the others at once', async ({ lounge }) => {
  const { find } = await library(),
    second = find('Slate S01E02');
  await lounge.open();
  await lounge.openTitle('Slate');
  await lounge.root.getByRole('button', { name: 'Open Slate S01E02' }).click();
  const own = lounge.root.locator('.l-episode'),
    pressed = async (name) => {
      await own.getByRole('button', { name: 'More for this episode' }).click();
      await own.getByRole('button', { name, exact: true }).click();
    };
  await pressed('Add to favourites');
  await expect(lounge.root.locator('.note')).toHaveText('Added to your favourites.');
  await expect.poll(async () => (await data(second)).IsFavorite).toBe(true);
  await expect(lounge.row('Favourites').locator('.n')).toHaveText('1');
  await lounge.row('Favourites').click();
  await expect(lounge.root.locator('.l-stills .tile .t')).toHaveText(['Slate S01E02']);
  await lounge.root.locator('.l-stills .tile').click();
  await pressed('Remove from favourites');
  await expect.poll(async () => (await data(second)).IsFavorite).toBe(false);
  await expect(lounge.row('Favourites').locator('.n')).toHaveText('0');
});

test('an episode is added to a playlist', async ({ lounge }) => {
  const { token, user, find } = await library();
  await must('/Playlists', {
    token,
    method: 'POST',
    body: { Name: 'Weekend', Ids: [find('Moss').Id], UserId: user, MediaType: 'Video' },
  });
  await lounge.open();
  await lounge.openTitle('Slate');
  await lounge.root.getByRole('button', { name: 'Open Slate S01E02' }).click();
  const own = lounge.root.locator('.l-episode');
  await own.getByRole('button', { name: 'More for this episode' }).click();
  await own.getByRole('button', { name: 'Add to playlist' }).click();
  await own.getByRole('button', { name: 'Weekend' }).click();
  await expect(lounge.root.locator('.note')).toHaveText('Added to Weekend.');
  expect((await playlists())[0].items).toEqual(['Moss (2022)', 'Slate S01E02']);
});

test.describe('with ticks in the list of seasons', () => {
  test('a season is ticked there, and the list stays open', async ({ lounge, page }) => {
    await page.addInitScript(() => localStorage.setItem('lounge-trial', JSON.stringify({ season: 'ticks' })));
    const { episodes } = await library();
    await change(episodes[0], { Played: true });
    const before = await states();
    await lounge.open();
    await lounge.openTitle('Slate');
    await expect(more(lounge)).toHaveCount(0);
    await season(lounge).click();
    const tick = menu(lounge).locator('.tick'),
      row = menu(lounge).locator('.l-said');
    await expect(row).toHaveText('Season 11 left');
    await expect(tick).toHaveAccessibleName('Mark as watched: Season 1');
    await tick.click();
    await expect(row).toHaveText('Season 1Watched');
    await expect(tick).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await states()).map((e) => e.Played)).toEqual([true, true]);
    // Pressed by mistake: a second press takes it back, and what was watched before stays watched.
    await tick.click();
    await expect(row).toHaveText('Season 11 left');
    await expect.poll(states).toEqual(before);
  });
});

// Next to the tabs of a series there is its season, so that row is the first to become too full.
test('nothing in the row of a series lies over anything else, however wide the window is', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Slate');
  await withBar(page);
  await lounge.root.locator('.tabs').getByRole('button', { name: 'More...' }).click();
  const all = lounge.root.locator('.title .tabs').locator('.l-tab, .l-open, .pick, .round');
  await expect(all).toHaveCount(8);
  const crowded = () =>
    all.evaluateAll((buttons) => {
      const edge = document.querySelector('#lounge .title .panel').getBoundingClientRect().right,
        section = document.querySelector('#lounge .title .section').getBoundingClientRect().top,
        name = (b) => b.getAttribute('aria-label') || b.textContent;
      return buttons.flatMap((a, i) => {
        const r = a.getBoundingClientRect();
        return [
          r.right > edge && name(a) + ' leaves the panel',
          a.matches('.pick') && a.firstChild.scrollWidth > a.firstChild.clientWidth && name(a) + ' is cut',
          r.bottom > section + 4 && name(a) + ' is under the episodes',
          ...buttons.slice(i + 1).map((b) => {
            const q = b.getBoundingClientRect();
            return (
              Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 &&
              Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1 &&
              name(a) + ' and ' + name(b)
            );
          }),
        ].filter(Boolean);
      });
    });
  for (const width of [1010, 1024, 1110, 1111, 1200, 1279, 1280, 1340, 1341, 1366, 1420, 1421, 1541, 1600, 1640, 1641, 1799, 1800, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await crowded(), 'in a window of ' + width).toEqual([]);
  }
});

test.describe('in Ultra Simple', () => {
  test.use({ choices: { view: 'Grid', ultra: true } });
  test('there is only the choice of a season', async ({ lounge }) => {
    await lounge.open();
    await lounge.openTitle('Slate');
    await expect(lounge.root.locator('.l-season').getByRole('button')).toHaveCount(1);
    await season(lounge).click();
    await expect(menu(lounge).getByRole('button')).toHaveText(['Season 1']);
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });

  test('both are beside each other, and what can be done comes up from the bottom', async ({ lounge }) => {
    await lounge.open();
    await lounge.openTitle('Slate');
    await expect(says(lounge)).toHaveCount(2);
    const [a, b] = [await season(lounge).boundingBox(), await more(lounge).boundingBox()];
    expect(a.x).toBeGreaterThan(0);
    expect(b.x).toBeGreaterThan(a.x + a.width);
    expect(b.x + b.width).toBeLessThan(viewport.width);
    // Nothing makes the page wider than the screen.
    expect(await lounge.root.locator('.title').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await press(lounge, 'Mark as watched');
    await expect(says(lounge)).toHaveText(['Watched', 'Watched']);
  });
});
