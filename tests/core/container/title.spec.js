// A title's own page: what can be done with a film, a series and an episode.
import { ADMIN, call, must, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';
import { change, data, library } from '../../support/library.js';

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
