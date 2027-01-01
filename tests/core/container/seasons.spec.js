// What can be done with a whole season, and with one episode, without watching it.
import { devices } from '@playwright/test';
import { ADMIN, must, signIn } from '../../support/server.js';
import { change, data, library } from '../../support/library.js';
import { expect, resize, test, withBar } from '../../support/page.js';

test.use({ choices: { view: 'Grid' } });
const season = (lounge) => lounge.root.locator('.l-season .pick');
const menu = (lounge) => lounge.root.locator('.l-season .pop, .l-sheet .pop');
const row = (lounge) => menu(lounge).locator('.l-with button').first();
const tick = (lounge) => menu(lounge).locator('.tick');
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

test('a season is ticked in the list, which stays open, and a second press puts it back exactly as it was', async ({ lounge }) => {
  const { episodes } = await library();
  await change(episodes[0], { Played: true, PlayCount: 3, LastPlayedDate: '2026-02-03T04:05:06Z' });
  await change(episodes[1], { PlaybackPositionTicks: 2e7, PlayCount: 1, LastPlayedDate: '2026-02-04T04:05:06Z' });
  const before = await states();
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(says(lounge)).toHaveText(['Watched', /left$/]);
  await season(lounge).click();
  await expect(row(lounge)).toHaveText('Season 11 left');
  await expect(tick(lounge)).toHaveAttribute('aria-pressed', 'false');

  await tick(lounge).click();
  await expect(row(lounge)).toHaveText('Season 1Watched');
  await expect(tick(lounge)).toHaveAttribute('aria-pressed', 'true');
  await expect(says(lounge)).toHaveText(['Watched', 'Watched']);
  await expect.poll(async () => (await states()).map((e) => e.Played)).toEqual([true, true]);

  // Pressed by mistake: what was watched before stays watched, and the other goes on where it was stopped.
  await expect(tick(lounge)).toHaveAccessibleName('Put back as it was: Season 1');
  await tick(lounge).click();
  await expect(row(lounge)).toHaveText('Season 11 left');
  await expect(says(lounge)).toHaveText(['Watched', /left$/]);
  await expect.poll(states).toEqual(before);
  await expect(tick(lounge)).toHaveAccessibleName('Mark as watched: Season 1');
});

test('a watched season is marked as not watched, and the row of episodes stays where it is', async ({ lounge, page }) => {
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
  await season(lounge).click();
  await expect(tick(lounge)).toHaveAccessibleName('Mark as not watched: Season 1');
  await tick(lounge).click();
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
  await season(lounge).click();
  await tick(lounge).click();
  await expect(lounge.root.locator('.note')).toHaveText('Could not save that change.');
  await expect(says(lounge)).toHaveText(was);
  await expect(tick(lounge)).toHaveAttribute('aria-pressed', 'false');
  await expect(tick(lounge)).toHaveAccessibleName('Mark as watched: Season 1');
  // That it was told is what is tested here.
  lounge.errors.length = 0;
});

test('each episode has a tick of its own, beside its name', async ({ lounge }) => {
  const { find } = await library(),
    second = lounge.root.locator('.rail .ep').nth(1);
  await lounge.open();
  await lounge.openTitle('Slate');
  await expect(second).toContainText('Slate S01E02');
  await second.locator('.tick').click();
  await expect(second.locator('.tick')).toHaveAttribute('aria-pressed', 'true');
  await expect(says(lounge).nth(1)).toHaveText('Watched');
  await expect.poll(async () => (await data(find('Slate S01E02'))).Played).toBe(true);
  // The season counts along.
  await season(lounge).click();
  await expect(row(lounge)).toHaveText('Season 11 left');
  await lounge.page.keyboard.press('Escape');
  await second.locator('.tick').click();
  await expect.poll(async () => (await data(find('Slate S01E02'))).Played).toBe(false);
  expect((await data(find('Slate S01E01'))).Played).toBe(false);
});

test('an episode becomes a favourite, and is listed with the others at once', async ({ lounge }) => {
  const { find } = await library(),
    second = find('Slate S01E02');
  await lounge.open();
  await lounge.openTitle('Slate');
  await lounge.root.getByRole('button', { name: 'Open Slate S01E02' }).click();
  const own = lounge.root.locator('.l-episode'),
    more = own.getByRole('button', { name: 'More for this episode' }),
    pressed = async (name) => {
      await more.click();
      await own.getByRole('button', { name, exact: true }).click();
    };
  // It is at the end of the page, so its menu opens above it.
  await more.click();
  const button = await more.boundingBox(),
    menu = await own.getByRole('group', { name: 'More for this episode' }).boundingBox();
  expect(menu.y + menu.height).toBeLessThanOrEqual(button.y);
  await more.click();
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

// Next to the tabs of a series there is its season, so that row is the first to become too full.
test('nothing in the row of a series lies over anything else, however wide the window is', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Slate');
  await withBar(page);
  await lounge.root.locator('.tabs').getByRole('button', { name: 'More...' }).click();
  const all = lounge.root.locator('.title .tabs').locator('.l-tab, .l-open, .pick');
  await expect(all).toHaveCount(7);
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
  const widths = [
    1010, 1024, 1110, 1111, 1200, 1240, 1241, 1279, 1280, 1290, 1291, 1340, 1341, 1366, 1400, 1401, 1420, 1421, 1530, 1531, 1541, 1600,
    1620, 1621, 1640, 1641, 1799, 1800, 1920,
  ];
  for (const width of widths) {
    await resize(page, width);
    expect(await crowded(), 'in a window of ' + width).toEqual([]);
  }
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });

  test('the seasons come up from the bottom with their ticks, and nothing is wider than the screen', async ({ lounge }) => {
    await lounge.open();
    await lounge.openTitle('Slate');
    await expect(says(lounge)).toHaveCount(2);
    expect(await lounge.root.locator('.title').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await season(lounge).tap();
    await expect(row(lounge)).toHaveText('Season 12 episodes');
    const [a, b] = [await row(lounge).boundingBox(), await tick(lounge).boundingBox()];
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    expect(b.x + b.width).toBeLessThanOrEqual(viewport.width);
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(40);
    await tick(lounge).tap();
    await expect(row(lounge)).toHaveText('Season 1Watched');
    await expect(says(lounge)).toHaveText(['Watched', 'Watched']);
  });
});
