// A title's own page: what can be done with a film, a series and an episode.
import { ADMIN, call, must, signIn } from '../../support/server.js';
import { expect, test, withBar } from '../../support/page.js';
import { change, data, library, longStory, muchToSay, watchPage } from '../../support/library.js';

test.use({ choices: { view: 'Grid' } });
const more = (lounge) => lounge.root.getByRole('group', { name: 'More for this title' });
const reveal = (lounge) => lounge.root.locator('.title .acts').getByRole('button', { name: /^More/ }).first().click();

test('shows what a film is', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  const panel = lounge.root.locator('.title .panel');
  await expect(panel.locator('.l-known')).toContainText('2022');
  await expect(panel.locator('.l-known')).toContainText('7 min');
  await expect(panel.locator('.play')).toHaveText('Play');
  await expect(panel.locator('.l-quiet')).toContainText('Ends');
  await lounge.root.locator('.title .tabs').getByRole('button', { name: /^More/ }).click();
  await lounge.root.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(lounge.root.locator('.title dl.info')).toContainText('/media/Films/Moss (2022)/Moss (2022).webm');
});

test('marks a film as a favourite and as watched, and takes it back', async ({ lounge }) => {
  const moss = (await library()).find('Moss');
  await lounge.open();
  await lounge.openTitle('Moss');
  await reveal(lounge);
  await lounge.root.getByRole('button', { name: 'Add to favourites' }).click();
  await expect.poll(async () => (await data(moss)).IsFavorite).toBe(true);
  await lounge.root.getByRole('button', { name: 'Remove from favourites' }).click();
  await expect.poll(async () => (await data(moss)).IsFavorite).toBe(false);
  await lounge.root.getByRole('button', { name: 'Mark as watched' }).click();
  await expect.poll(async () => (await data(moss)).Played).toBe(true);
  await lounge.root.getByRole('button', { name: 'Mark as not watched' }).click();
  await expect.poll(async () => (await data(moss)).Played).toBe(false);
});

test('keeps a rating', async ({ lounge }) => {
  const moss = (await library()).find('Moss');
  await lounge.open();
  await lounge.openTitle('Moss');
  await reveal(lounge);
  await lounge.root.getByRole('button', { name: 'Your rating' }).click();
  await lounge.root.getByRole('button', { name: '8 out of 10' }).click();
  await expect.poll(async () => (await data(moss)).Rating).toBe(8);
  await lounge.root.getByRole('button', { name: 'Your rating: 8' }).click();
  await lounge.root.getByRole('button', { name: 'Remove my rating' }).click();
  await expect.poll(async () => (await data(moss)).Rating ?? null).toBe(null);
});

test('says when a change could not be saved, and takes it back', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await reveal(lounge);
  await page.route('**/*FavoriteItems/**', (route) => route.abort());
  await lounge.root.getByRole('button', { name: 'Add to favourites' }).click();
  await expect(lounge.root.locator('.note')).toContainText('Could not save that change.');
  await expect(lounge.root.getByRole('button', { name: 'Add to favourites' })).toHaveAttribute('aria-pressed', 'false');
  lounge.errors.splice(0);
});

test('lists the episodes, and marks one as watched', async ({ lounge }) => {
  const { episodes } = await library();
  await lounge.open();
  await lounge.openTitle('Slate');
  const rail = lounge.root.locator('.rail .ep');
  await expect(rail).toHaveCount(2);
  await rail.first().locator('.tick').click();
  await expect(rail.first().locator('.s')).toHaveText('Watched');
  await expect.poll(async () => (await data(episodes[0])).Played).toBe(true);
  // Play goes on with the next one.
  await expect(lounge.root.locator('.title .acts .play').first()).toHaveText('Play S1 E2');
  await expect(rail.nth(1)).toHaveClass(/now/);
});

test('opens an episode under its row, and closes it', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Slate');
  const go = lounge.root.locator('.rail .ep .go').first(),
    opened = lounge.root.locator('.l-episode');
  await go.click();
  await expect(go).toHaveAttribute('aria-expanded', 'true');
  await expect(opened.getByRole('button', { name: 'Play episode' })).toBeVisible();
  await opened.getByRole('button', { name: 'Close' }).click();
  await expect(opened).toHaveCount(0);
  await expect(go).toHaveAttribute('aria-expanded', 'false');
});

for (const [where, viewport] of [
  ['a large window', { width: 1920, height: 1300 }],
  ['a full screen', { width: 1920, height: 1080 }],
  ['a low window', { width: 1280, height: 720 }],
  ['a narrow window', { width: 960, height: 900 }],
])
  test('moves nothing when episodes are opened and closed in ' + where, async ({ lounge, page }) => {
    await page.setViewportSize(viewport);
    await muchToSay(page, (await library()).episodes[1]);
    await lounge.open();
    await lounge.openTitle('Slate');
    const go = lounge.root.locator('.rail .ep .go'),
      opened = lounge.root.locator('.l-episode'),
      frames = lounge.root.locator('.l-frames'),
      still = () => page.waitForFunction(() => !window.LoungeMoves.running);
    // The space is there before anything is chosen, as outlines without words or pictures.
    await expect(go).toHaveCount(2);
    await expect(frames).toHaveCSS('opacity', '1');
    await expect(frames).toHaveText('');
    await still();
    const first = await watchPage(page);
    await go.first().click();
    await expect(opened.locator('.l-story')).toBeVisible();
    await expect(frames).toHaveCSS('opacity', '0');
    await still();
    // It comes into view, for which only a window that is too low for all of it scrolls.
    const { height, top } = await first();
    expect(height).toHaveLength(1);
    expect(Math.max(...top) > 0).toBe(viewport.height < 1200);
    const rest = await watchPage(page);
    await go.nth(1).click();
    await expect(opened.locator('.l-credits')).toContainText('Somebody Longname 0');
    await expect(opened.locator('.choices button')).toHaveCount(3);
    await still();
    await opened.getByRole('button', { name: 'Close' }).click();
    await expect(opened).toHaveCount(0);
    await expect(frames).toHaveCSS('opacity', '1');
    await still();
    const after = await rest();
    expect(after.height).toEqual(height);
    expect(after.top).toHaveLength(1);
    expect(after.row).toHaveLength(1);
  });

test('has no space for an episode on the page of a film', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await expect(lounge.root.locator('.title .play')).toBeVisible();
  await expect(lounge.root.locator('.l-frames')).toHaveCount(0);
});

for (const [where, viewport] of [
  ['a computer', { width: 1600, height: 900 }],
  ['a low window', { width: 1280, height: 720 }],
])
  test('opens the rest of the description of an episode on ' + where, async ({ lounge, page }) => {
    await page.setViewportSize(viewport);
    const story = await longStory(page, (await library()).episodes[0]);
    await lounge.open();
    await lounge.openTitle('Slate');
    await lounge.root.locator('.rail .ep .go').first().click();
    const opened = lounge.root.locator('.l-episode'),
      text = opened.getByText(story),
      cut = () => text.evaluate((p) => p.scrollHeight > p.clientHeight + 2);
    await expect(text).toBeVisible();
    expect(await cut()).toBe(true);
    await opened.getByRole('button', { name: 'Read more' }).click();
    await expect(opened.getByRole('button', { name: 'Show less' })).toBeVisible();
    expect(await cut()).toBe(false);
    // What is below makes room for it.
    await expect
      .poll(async () => {
        const [p, below] = [await text.boundingBox(), await opened.locator('.l-credits').boundingBox()];
        return below.y - p.y - p.height;
      })
      .toBeGreaterThanOrEqual(0);
    await opened.getByRole('button', { name: 'Show less' }).click();
    await expect(opened.getByRole('button', { name: 'Read more' })).toBeVisible();
    expect(await cut()).toBe(true);
  });

test('adds a film to a new playlist', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Amber');
  await reveal(lounge);
  await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
  await lounge.root.getByRole('button', { name: 'Add to playlist' }).click();
  await lounge.root.getByLabel('New playlist').fill('For later');
  await lounge.root.getByRole('button', { name: 'Create' }).click();
  await expect(lounge.root.locator('.note')).toHaveText('Added to For later.');
  const { token, id } = await signIn(ADMIN),
    made = (await must(`/Items?userId=${id}&recursive=true&includeItemTypes=Playlist`, { token })).Items.filter(
      (p) => p.Name === 'For later',
    );
  expect(made).toHaveLength(1);
  expect((await must(`/Playlists/${made[0].Id}/Items?userId=${id}`, { token })).Items.map((i) => i.Name)).toEqual(['Amber (2020)']);
  await call('/Items/' + made[0].Id, { token, method: 'DELETE' });
});

test('a menu at the edge does not make the page scroll sideways', async ({ lounge, page }) => {
  await page.setViewportSize({ width: 1600, height: 800 });
  await lounge.open();
  await lounge.openTitle('Amber');
  await withBar(page);
  await lounge.root.locator('.title .panel > .acts').getByRole('button', { name: 'More...' }).click();
  await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
  const menu = lounge.root.locator('.title .pop');
  await expect(menu).toBeVisible();
  for (const width of [1366, 1345, 1300, 1280, 1245]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await lounge.root.locator('.title').evaluate((el) => el.scrollWidth - el.clientWidth), 'in a window of ' + width).toBe(0);
    // Nor is there anything to scroll to in the menu.
    expect(await menu.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  }
});

test('asks before it deletes anything', async ({ lounge }) => {
  await lounge.open();
  await lounge.openTitle('Amber');
  await reveal(lounge);
  await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
  await lounge.root.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(lounge.root.getByText('This cannot be undone.')).toBeVisible();
  await lounge.root.getByRole('button', { name: 'Keep it' }).click();
  await expect(lounge.root.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  expect((await library()).find('Amber')).toBeTruthy();
});

test('offers to go on where a film was stopped', async ({ lounge }) => {
  await change((await library()).find('Moss'), { PlaybackPositionTicks: 100e7 });
  await lounge.open();
  await lounge.openTitle('Moss');
  await expect(lounge.root.locator('.title .acts .play').first()).toHaveText('Resume, 5 min left');
  await reveal(lounge);
  await expect(more(lounge).or(lounge.root).getByRole('button', { name: 'Play from the start' }).first()).toBeVisible();
});

const startDownload = async (lounge) => {
  await reveal(lounge);
  await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
  await lounge.root.getByRole('button', { name: 'Download', exact: true }).click();
};

test('downloads the file of a film', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), startDownload(lounge)]);
  expect(file.suggestedFilename()).toBe('Moss (2022).webm');
  expect(await file.failure()).toBe(null);
  expect(page.context().pages()).toHaveLength(1);
});

test('gives the desktop app an address that the server accepts', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  // Only now, because Jellyfin's page expects much more of an app while it starts.
  await page.evaluate(() => (window.NativeShell = { downloadFile: (file) => (window.asked = file) }));
  await startDownload(lounge);
  const { url, filename } = await page.evaluate(() => window.asked);
  expect(filename).toBe('Moss (2022).webm');
  // Opened outside the app, so only the address says who is asking.
  expect((await fetch(url, { headers: { Range: 'bytes=0-9' } })).status).toBe(206);
});

test('downloads every episode of a series', async ({ lounge, page }) => {
  const files = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  await lounge.open();
  await lounge.openTitle('Slate');
  await startDownload(lounge);
  const season = lounge.root.getByRole('button', { name: /^Season 1: 2 episodes\s+·\s+\d+ MB$/ });
  await expect(season).toBeVisible();
  expect(files).toEqual([]);
  await season.click();
  await expect.poll(() => files.sort()).toEqual(['Slate S01E01.webm', 'Slate S01E02.webm']);
  await expect(season).toHaveCount(0);
});

test('downloads one episode', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Slate');
  await lounge.root.locator('.rail .ep .go').nth(1).click();
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    lounge.root.locator('.l-episode').getByRole('button', { name: 'Download' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('Slate S01E02.webm');
});

// The demo files have no sound, so the server's answer about an episode is given these tracks.
const TRACKS = [
  { Type: 'Audio', Index: 1, DisplayTitle: 'Japanese - Opus' },
  { Type: 'Audio', Index: 2, DisplayTitle: 'English - Opus' },
  { Type: 'Subtitle', Index: 3, DisplayTitle: 'English - SRT' },
];
const withTracks = async (page, episodes) => {
  for (const { Id } of episodes)
    await page.route(new RegExp(`/Items/${Id}\\?`), async (route) => {
      const answer = await route.fetch(),
        item = await answer.json();
      item.MediaSources[0].DefaultAudioStreamIndex = 1;
      item.MediaSources[0].MediaStreams.push(...TRACKS);
      await route.fulfill({ response: answer, json: item });
    });
};
// What the server is asked to play. It is not told, so nothing starts.
const orders = async (page) => {
  const list = [];
  await page.route(/\/Sessions\/[^/]+\/Playing\?/, (route) => {
    list.push(Object.fromEntries([...new globalThis.URL(route.request().url()).searchParams].map(([k, v]) => [k.toLowerCase(), v])));
    return route.abort();
  });
  return list;
};

test('gives every episode its own audio and subtitles', async ({ lounge, page }) => {
  const { episodes } = await library();
  await withTracks(page, episodes);
  const asked = await orders(page);
  await lounge.open();
  await lounge.openTitle('Slate');
  const top = lounge.root.locator('.l-top'),
    opened = lounge.root.locator('.l-episode');
  await expect(top.locator('.l-for')).toHaveText('For S1 E1');
  await lounge.root.locator('.rail .ep .go').nth(1).click();
  await expect(opened.getByRole('button', { name: 'Audio: Japanese - Opus' })).toBeVisible();
  await expect(opened.locator('.l-credits')).not.toContainText('Audio');
  await opened.getByRole('button', { name: /^Audio/ }).click();
  await opened.getByRole('button', { name: 'English - Opus', exact: true }).click();
  await opened.getByRole('button', { name: /^Subtitles/ }).click();
  await opened.getByRole('button', { name: 'English - SRT', exact: true }).click();
  await expect(opened.getByRole('button', { name: 'Audio: English - Opus' })).toBeVisible();
  // The episode at the top keeps its own.
  await expect(top.getByRole('button', { name: 'Audio: Japanese - Opus' })).toBeVisible();
  await opened.getByRole('button', { name: 'Play episode' }).click();
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toMatchObject({
    itemids: episodes[1].Id,
    mediasourceid: episodes[1].Id,
    audiostreamindex: '2',
    subtitlestreamindex: '3',
  });
  lounge.errors.splice(0);
});

test('shows the same choice at the top and in the episode that Play starts', async ({ lounge, page }) => {
  await withTracks(page, (await library()).episodes);
  await lounge.open();
  await lounge.openTitle('Slate');
  const top = lounge.root.locator('.l-top'),
    opened = lounge.root.locator('.l-episode');
  await lounge.root.locator('.rail .ep .go').first().click();
  await top.getByRole('button', { name: /^Audio/ }).click();
  await top.getByRole('button', { name: 'English - Opus', exact: true }).click();
  await expect(opened.getByRole('button', { name: 'Audio: English - Opus' })).toBeVisible();
});

test('does not start the next episode with what was picked for the last one', async ({ lounge, page }) => {
  const { episodes } = await library();
  await withTracks(page, episodes);
  const asked = await orders(page);
  await lounge.open();
  await lounge.openTitle('Slate');
  const top = lounge.root.locator('.l-top');
  await top.getByRole('button', { name: /^Audio/ }).click();
  await top.getByRole('button', { name: 'English - Opus', exact: true }).click();
  await lounge.root.locator('.rail .ep .tick').first().click();
  await expect(top.locator('.l-for')).toHaveText('For S1 E2');
  await expect(top.getByRole('button', { name: 'Audio: Japanese - Opus' })).toBeVisible();
  await lounge.root.locator('.title .acts .play').first().click();
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0].itemids).toBe(episodes[1].Id);
  expect(asked[0]).not.toHaveProperty('mediasourceid');
  expect(asked[0]).not.toHaveProperty('audiostreamindex');
  lounge.errors.splice(0);
});

test('offers no downloads to an account that may not download', async ({ lounge, page }) => {
  await page.route(/\/Users\/[0-9a-f]{32}$/, async (route) => {
    const answer = await route.fetch(),
      me = await answer.json();
    await route.fulfill({ response: answer, json: { ...me, Policy: { ...me.Policy, EnableContentDownloading: false } } });
  });
  await lounge.open();
  await lounge.openTitle('Slate');
  await reveal(lounge);
  await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
  await expect(lounge.root.getByRole('button', { name: 'Add to playlist' })).toBeVisible();
  await expect(lounge.root.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0);
});
