// Playlists: as a part of the library, and the page of one, where it is played and changed.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, call, must, signIn, signedIn } from '../../support/server.js';
import { change, library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

const heading = (lounge) => lounge.root.locator('.bar h1');
const rows = (lounge) => lounge.root.locator('.l-item .t');
const button = (lounge, name) => lounge.root.locator('.l-playlist-top').getByRole('button', { name, exact: true });
const back = (lounge) => lounge.root.getByRole('button', { name: 'Back', exact: true });

let list;
test.beforeEach(async () => {
  const { token, user, find } = await library();
  const Ids = ['Moss', 'Slate S01E01', 'Amber', 'Cobalt'].map((name) => find(name).Id);
  list = await must('/Playlists', {
    token,
    method: 'POST',
    body: { Name: 'For later', Ids, UserId: user, MediaType: 'Video', IsPublic: false },
  });
});
test.afterEach(async () => {
  const { token, id } = await signIn(ADMIN),
    { Items } = await must(`/Items?userId=${id}&recursive=true&includeItemTypes=Playlist`, { token });
  for (const i of Items) await must('/Items/' + i.Id, { token, method: 'DELETE' });
});
// What the server has in it, in its order.
const kept = async () => {
  const { token, id } = await signIn(ADMIN);
  return (await must(`/Playlists/${list.Id}/Items?userId=${id}`, { token })).Items.map((i) => i.Name.split(' (')[0]);
};
async function openList(lounge) {
  await lounge.open();
  await lounge.row('Playlists').click();
  await expect(lounge.titles()).toHaveText(['For later']);
  await lounge.root.locator('.tile', { hasText: 'For later' }).click();
  await expect(rows(lounge)).toHaveCount(4);
}

test.describe('on a computer', () => {
  test.use({ choices: { view: 'Grid' } });

  test('are a part of the library, and not left to Jellyfin', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.row('Playlists')).toHaveClass(/big/);
    await expect(lounge.row('Playlists').locator('.n')).toHaveText('1');
    await expect(lounge.root.locator('.side h2', { hasText: 'More in Jellyfin' })).toHaveCount(0);
    await lounge.row('Playlists').click();
    await expect(heading(lounge)).toHaveText('Playlists');
    await expect(lounge.root.locator('.tile .s')).toContainText('4 items');
  });

  test('open in Lounge, in their own order, and lead to a title and back', async ({ lounge, page }) => {
    await openList(lounge);
    await expect(heading(lounge)).toHaveText('For later');
    await expect(lounge.root.locator('.bar .n')).toHaveText('4 items');
    await expect(rows(lounge)).toHaveText(['Moss (2022)', 'Slate S01E01', 'Amber (2020)', 'Cobalt (2021)']);
    await expect(lounge.root.locator('.l-item').nth(1)).toContainText('Slate  ·  S1 E1');
    await expect(page.locator('html.lounge-on')).toBeAttached();
    // An episode leads to its series.
    await lounge.root.getByRole('button', { name: 'Open Slate', exact: true }).click();
    await expect(lounge.root.locator('.title .panel')).toContainText('Slate');
    await back(lounge).click();
    await expect(rows(lounge)).toHaveCount(4);
    await back(lounge).click();
    await expect(lounge.titles()).toHaveText(['For later']);
  });

  test('play from any place, with what follows it', async ({ lounge, page }) => {
    const { find } = await library();
    await change(find('Moss'), { PlaybackPositionTicks: 100e7 });
    await openList(lounge);
    const sent = page.waitForRequest((r) => /\/Sessions\/\w+\/Playing\?/.test(r.url()));
    await lounge.root.getByRole('button', { name: /^Play Slate S01E01/ }).click();
    const asked = new globalThis.URL((await sent).url()).searchParams;
    const ids = [...asked].find(([k]) => /^itemIds$/i.test(k))[1];
    expect(ids.split(',')).toEqual(['Slate S01E01', 'Amber', 'Cobalt'].map((n) => find(n).Id));
    await expect(page.locator('.videoPlayerContainer video')).toBeAttached({ timeout: 30000 });
  });

  test('can be put in another order', async ({ lounge }) => {
    await openList(lounge);
    await button(lounge, 'Edit').click();
    await expect(button(lounge, 'Up')).toBeDisabled();
    await lounge.root.locator('.l-pick', { hasText: 'Cobalt' }).click();
    await expect(button(lounge, 'Down')).toBeDisabled();
    // Pressed twice in the same place, it goes on with the same one.
    await button(lounge, 'Up').click();
    await button(lounge, 'Up').click();
    await expect(rows(lounge)).toHaveText(['Moss (2022)', 'Cobalt (2021)', 'Slate S01E01', 'Amber (2020)']);
    await expect.poll(kept).toEqual(['Moss', 'Cobalt', 'Slate S01E01', 'Amber']);
    await button(lounge, 'Last').click();
    await expect.poll(kept).toEqual(['Moss', 'Slate S01E01', 'Amber', 'Cobalt']);
    await button(lounge, 'First').click();
    await expect.poll(kept).toEqual(['Cobalt', 'Moss', 'Slate S01E01', 'Amber']);
  });

  test('let something be removed, and put back in its place', async ({ lounge }) => {
    await openList(lounge);
    await button(lounge, 'Edit').click();
    await lounge.root.locator('.l-pick', { hasText: 'Slate' }).click();
    await button(lounge, 'Remove').click();
    await expect.poll(kept).toEqual(['Moss', 'Amber', 'Cobalt']);
    await expect(rows(lounge)).toHaveCount(4);
    await expect(lounge.root.locator('.bar .n')).toHaveText('3 items');
    await button(lounge, 'Put back').click();
    await expect.poll(kept).toEqual(['Moss', 'Slate S01E01', 'Amber', 'Cobalt']);
    await button(lounge, 'Remove').click();
    await button(lounge, 'Done').click();
    await expect(rows(lounge)).toHaveText(['Moss (2022)', 'Amber (2020)', 'Cobalt (2021)']);
    await back(lounge).click();
    await expect(lounge.root.locator('.tile .s')).toContainText('3 items');
  });

  test('keep the other copy of a film that is in it twice', async ({ lounge }) => {
    const { token, user, find } = await library();
    await must(`/Playlists/${list.Id}/Items?ids=${find('Moss').Id}&userId=${user}`, { token, method: 'POST' });
    await lounge.open();
    await lounge.row('Playlists').click();
    await lounge.root.locator('.tile', { hasText: 'For later' }).click();
    await expect(rows(lounge)).toHaveCount(5);
    await button(lounge, 'Edit').click();
    await lounge.root.locator('.l-pick', { hasText: 'Moss' }).last().click();
    await button(lounge, 'Up').click();
    await expect.poll(kept).toEqual(['Moss', 'Slate S01E01', 'Amber', 'Moss', 'Cobalt']);
    await button(lounge, 'Remove').click();
    await expect.poll(kept).toEqual(['Moss', 'Slate S01E01', 'Amber', 'Cobalt']);
  });

  test('can be renamed and deleted, which leaves the films', async ({ lounge }) => {
    await openList(lounge);
    // Apart from what is done to one row, and only while it is changed.
    await expect(button(lounge, 'Whole playlist')).toHaveCount(0);
    await button(lounge, 'Edit').click();
    await button(lounge, 'Whole playlist').click();
    const menu = lounge.root.locator('.l-playlist .pop');
    await menu.getByLabel('Name of the playlist').fill('Tonight');
    await menu.getByRole('button', { name: 'Rename' }).click();
    await expect(heading(lounge)).toHaveText('Tonight');
    await button(lounge, 'Whole playlist').click();
    await menu.getByRole('button', { name: 'Delete the playlist' }).click();
    await expect(menu).toContainText('Delete "Tonight"? What is in it stays in your library.');
    await menu.getByRole('button', { name: 'Delete it' }).click();
    // It was the only one.
    await expect(heading(lounge)).toHaveText('Everything');
    await expect(lounge.titles()).toHaveCount(4);
    await expect(lounge.row('Playlists')).toHaveCount(0);
  });

  test('one that was deleted does not come back with what was being read meanwhile', async ({ lounge, page }) => {
    const { find } = await library(),
      menu = lounge.root.locator('.l-playlist .pop');
    let answer;
    const asked = new Promise((done) => (answer = done)),
      had = [];
    await openList(lounge);
    await page.route(/\/Items\?.*IncludeItemTypes=BoxSet/i, async (route) => {
      const response = await route.fetch();
      had.push((await response.json()).Items.length);
      await asked;
      await route.fulfill({ response });
    });
    await change(find('Moss'), { IsFavorite: true });
    await button(lounge, 'Edit').click();
    await button(lounge, 'Whole playlist').click();
    await menu.getByLabel('Name of the playlist').fill('Tonight');
    await menu.getByRole('button', { name: 'Rename' }).click();
    await expect.poll(() => had).toEqual([1]);
    await button(lounge, 'Whole playlist').click();
    await menu.getByRole('button', { name: 'Delete the playlist' }).click();
    await menu.getByRole('button', { name: 'Delete it' }).click();
    await expect(lounge.row('Playlists')).toHaveCount(0);
    answer();
    // That this is known now shows that the answer has come in.
    await expect(lounge.row('Favourites').locator('.n')).toHaveText('1');
    await expect(lounge.row('Playlists')).toHaveCount(0);
  });

  test.describe('in Advanced', () => {
    test.use({ choices: { view: 'Grid', mode: 'advanced' } });

    test('can be shared with everyone, or made private again', async ({ lounge }) => {
      const total = lounge.root.locator('.l-total'),
        menu = lounge.root.locator('.l-playlist .pop'),
        row = (name) => menu.getByRole('button', { name }),
        // Someone who may not see it is told that it does not exist.
        seen = async () => (await call('/Playlists/' + list.Id, { token: (await signIn(VIEWER)).token })).status;
      await openList(lounge);
      await expect(total).toContainText('Private');
      expect(await seen()).toBe(404);
      await button(lounge, 'Edit').click();
      await button(lounge, 'Whole playlist').click();
      await expect(menu.getByRole('heading', { name: 'Sharing' })).toBeVisible();
      await expect(row('Private')).toHaveText('PrivateOnly you');
      await expect(row('Private')).toHaveAttribute('aria-pressed', 'true');
      await expect(row('Shared')).toHaveText('SharedEveryone on this server');
      // The menu stays open and says which one it is, so that a mistake is taken back in the same place.
      await row('Shared').click();
      await expect(row('Shared')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(seen).toBe(200);
      await row('Private').click();
      await expect.poll(seen).toBe(404);
      await row('Shared').click();
      await expect.poll(seen).toBe(200);
      await lounge.page.keyboard.press('Escape');
      await button(lounge, 'Done').click();
      await expect(total).toContainText('Shared with everyone');
      // Nothing else about it has changed.
      expect(await kept()).toEqual(['Moss', 'Slate S01E01', 'Amber', 'Cobalt']);
    });

    test('a change that the server refuses is taken back', async ({ lounge, page }) => {
      await page.route('**/Playlists/' + list.Id, (route) =>
        route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 500, body: '' }),
      );
      await openList(lounge);
      await button(lounge, 'Edit').click();
      await button(lounge, 'Whole playlist').click();
      const menu = lounge.root.locator('.l-playlist .pop');
      await menu.getByRole('button', { name: 'Shared' }).click();
      await expect(lounge.root.locator('.note')).toHaveText('Could not save that change.');
      await expect(menu.getByRole('button', { name: 'Private' })).toHaveAttribute('aria-pressed', 'true');
      // That it was told is what is tested here.
      lounge.errors.length = 0;
    });

    test('say so when they are shared with someone by name, which other apps can do', async ({ lounge }) => {
      const { token } = await signIn(ADMIN),
        { id } = await signIn(VIEWER);
      await must('/Playlists/' + list.Id, { token, method: 'POST', body: { Users: [{ UserId: id, CanEdit: false }] } });
      await openList(lounge);
      await expect(lounge.root.locator('.l-total')).toContainText('Shared with 1 other');
      await button(lounge, 'Edit').click();
      await button(lounge, 'Whole playlist').click();
      await expect(lounge.root.locator('.l-playlist .pop').getByRole('button', { name: 'Private' })).toHaveText('PrivateYou and 1 other');
    });
  });

  test('show up as soon as the first one is made', async ({ lounge }) => {
    const { token } = await signIn(ADMIN);
    await must('/Items/' + list.Id, { token, method: 'DELETE' });
    await lounge.open();
    await expect(lounge.titles()).toHaveCount(4);
    await expect(lounge.row('Playlists')).toHaveCount(0);
    await lounge.openTitle('Amber');
    await lounge.root.locator('.title').getByRole('button', { name: 'More...' }).first().click();
    await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
    await lounge.root.getByRole('button', { name: 'Add to playlist' }).click();
    await lounge.root.getByLabel('New playlist').fill('Another');
    await lounge.root.getByRole('button', { name: 'Create' }).click();
    await expect(lounge.row('Playlists')).toBeVisible();
  });

  test.describe('in Ultra Basic', () => {
    test.use({ choices: { view: 'Grid', mode: 'basic' } });
    test('can only be opened and played', async ({ lounge }) => {
      await openList(lounge);
      await expect(lounge.root.locator('.l-playlist-top button')).toHaveText(['Play all']);
      await expect(lounge.root.locator('.l-item').first().getByRole('button')).toHaveText(['Play', 'Open']);
    });
  });
});

test.describe('for someone it was shared with only to watch', () => {
  test.use({ storageState: signedIn(VIEWER), choices: { view: 'Grid', mode: 'advanced' } });
  test('cannot be changed', async ({ lounge }) => {
    const { token } = await signIn(ADMIN),
      { id } = await signIn(VIEWER);
    expect((await call('/Playlists/' + list.Id, { token, method: 'POST', body: { Users: [{ UserId: id, CanEdit: false }] } })).status).toBe(
      204,
    );
    await openList(lounge);
    await expect(button(lounge, 'Shuffle')).toBeVisible();
    await expect(button(lounge, 'Edit')).toHaveCount(0);
    await expect(lounge.root.locator('.l-total')).not.toContainText(/Shared|Private/);
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });
  test('fit, and can be changed', async ({ lounge }) => {
    await lounge.open();
    await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).tap();
    await lounge.row('Playlists').tap();
    await lounge.root.locator('.tile', { hasText: 'For later' }).tap();
    await expect(rows(lounge)).toHaveCount(4);
    await expect(lounge.root.locator('.l-where')).toContainText('4 items');
    await button(lounge, 'Edit').tap();
    await lounge.root.locator('.l-pick', { hasText: 'Amber' }).tap();
    await button(lounge, 'First').tap();
    await expect.poll(kept).toEqual(['Amber', 'Moss', 'Slate S01E01', 'Cobalt']);
    // Nothing reaches past the edge, and every button is large enough.
    for (const b of await lounge.root.locator('.l-playlist button').all()) {
      const r = await b.boundingBox();
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(viewport.width);
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(40);
    }
  });
});
