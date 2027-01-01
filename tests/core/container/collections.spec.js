// Collections: renaming and deleting one without leaving Lounge, and who may.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, must, signIn, signedIn } from '../../support/server.js';
import { library } from '../../support/library.js';
import { VIEWS, expect, inTheWay, resize, test } from '../../support/page.js';

const heading = (lounge) => lounge.root.locator('.bar h1, .l-where h1');
const edit = (lounge) => lounge.root.getByRole('button', { name: 'Edit this collection' });
const menu = (lounge) => lounge.root.getByRole('group', { name: 'Edit this collection' });
const button = (lounge, name) => menu(lounge).getByRole('button', { name, exact: true });
const ask = async (path, options) => must(path, { token: (await signIn(ADMIN)).token, ...options });

const collections = async () => (await ask('/Items?recursive=true&includeItemTypes=BoxSet&sortBy=SortName')).Items;
const names = async () => (await collections()).map((i) => i.Name);
// The server says that one is made a little before it knows what is in it.
const make = async (name, ...films) => {
  const { user, find } = await library(),
    { Id } = await ask(`/Collections?name=${name}&ids=${films.map((film) => find(film).Id)}`, { method: 'POST' });
  await expect.poll(async () => (await ask(`/Items?userId=${user}&parentId=${Id}`)).Items.length).toBe(films.length);
  return Id;
};
const about = async (id) => ask(`/Items/${id}?userId=${(await signIn(ADMIN)).id}`);
test.afterEach(async () => {
  for (const { Id } of await collections()) await ask('/Items/' + Id, { method: 'DELETE' });
});
const openCollection = async (lounge, name) => {
  await lounge.open();
  await lounge.row('Collections').click();
  await lounge.root.locator('.tile', { hasText: name }).click();
  await expect(heading(lounge)).toHaveText(name);
};

test.describe('on a computer', () => {
  test.use({ choices: { view: 'Grid', mode: 'advanced' } });

  test('is renamed, and keeps everything else that is known about it', async ({ lounge }) => {
    const id = await make('Colours', 'Moss', 'Amber'),
      had = { Overview: 'All of them.', Tags: ['mood'], Genres: ['Drama'], ProviderIds: { Tmdb: '1234' }, OfficialRating: 'PG' };
    await ask('/Items/' + id, { method: 'POST', body: { ...(await about(id)), ...had } });
    await openCollection(lounge, 'Colours');
    await edit(lounge).click();
    const name = menu(lounge).getByLabel('Name of the collection');
    await expect(name).toHaveValue('Colours');
    // There is nothing to save yet.
    await expect(button(lounge, 'Rename')).toBeDisabled();
    await name.fill('Shades');
    await button(lounge, 'Rename').click();
    await expect(heading(lounge)).toHaveText('Shades');
    await expect(lounge.titles()).toHaveCount(2);
    expect(await about(id)).toMatchObject({ Name: 'Shades', ...had });
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(lounge.titles()).toHaveText(['Shades']);
  });

  test('is only deleted once that is confirmed, which leaves the films', async ({ lounge }) => {
    await make('Colours', 'Moss', 'Amber');
    await make('Dark', 'Cobalt');
    await openCollection(lounge, 'Colours');
    await edit(lounge).click();
    const place = await button(lounge, 'Delete the collection').boundingBox();
    await button(lounge, 'Delete the collection').click();
    await expect(menu(lounge)).toContainText('Delete "Colours"? What is in it stays in your library.');
    // Pressed twice by mistake, nothing is deleted: what keeps it is where the first press was.
    await expect(button(lounge, 'Keep it')).toBeVisible();
    expect(await button(lounge, 'Keep it').boundingBox()).toEqual(place);
    await button(lounge, 'Keep it').click();
    await expect(button(lounge, 'Delete it')).toHaveCount(0);
    expect(await names()).toEqual(['Colours', 'Dark']);
    await button(lounge, 'Delete the collection').click();
    await button(lounge, 'Delete it').click();
    // Back to the others.
    await expect(heading(lounge)).toHaveText('Collections');
    await expect(lounge.titles()).toHaveText(['Dark']);
    await expect(lounge.root.locator('.note')).toHaveText('Colours was deleted.');
    expect(await names()).toEqual(['Dark']);

    // The last one takes its place in the menu with it.
    await lounge.root.locator('.tile', { hasText: 'Dark' }).click();
    await edit(lounge).click();
    await button(lounge, 'Delete the collection').click();
    await button(lounge, 'Delete it').click();
    await expect(heading(lounge)).toHaveText('Everything');
    await expect(lounge.row('Collections')).toHaveCount(0);
    await expect(lounge.titles()).toHaveCount(4);
    expect(await names()).toEqual([]);
  });

  test('stays as it is when the server refuses', async ({ lounge, page }) => {
    const id = await make('Colours', 'Moss');
    await page.route(new RegExp('/Items/' + id), (route) =>
      route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 500, body: '' }),
    );
    await openCollection(lounge, 'Colours');
    await edit(lounge).click();
    await menu(lounge).getByLabel('Name of the collection').fill('Shades');
    await button(lounge, 'Rename').click();
    await expect(lounge.root.locator('.note')).toHaveText('Could not rename it.');
    await edit(lounge).click();
    await button(lounge, 'Delete the collection').click();
    await button(lounge, 'Delete it').click();
    await expect(lounge.root.locator('.note')).toHaveText('Could not delete it.');
    await expect(heading(lounge)).toHaveText('Colours');
    await expect(lounge.titles()).toHaveText(['Moss (2022)']);
    // That it was told is what is tested here.
    lounge.errors.length = 0;
  });

  test('has Edit below its name, in the same place in every view and with nothing over or under it', async ({ lounge, page }) => {
    await make('Colours', 'Moss', 'Amber', 'Cobalt');
    await openCollection(lounge, 'Colours');
    // The bar is only about how the list looks. Sorting is dimmed, as a collection has an order of its own.
    await expect(lounge.root.locator('.bar').getByRole('button', { name: /edit/i })).toHaveCount(0);
    await expect(lounge.root.locator('.bar').getByRole('button', { name: 'Rating', exact: true })).toBeDisabled();
    for (const [width, height] of [
      [1600, 900],
      [1366, 657],
      [960, 950],
      [960, 640],
    ]) {
      await resize(page, width, height);
      const place = await edit(lounge).boundingBox();
      for (const [view, what] of Object.entries(VIEWS)) {
        await lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name: view, exact: true }).click();
        await expect(lounge.root.locator(what).first()).toBeVisible();
        const where = `${view} in a window of ${width} x ${height}`;
        expect(await edit(lounge).boundingBox(), where).toEqual(place);
        expect(await inTheWay(edit(lounge)), where).toEqual([]);
      }
    }
    // A search is not about the collection.
    await lounge.root.locator('#lounge-search').fill('amb');
    await expect(lounge.titles()).toHaveText(['Amber (2020)']);
    await expect(edit(lounge)).toHaveCount(0);
  });

  test('can be deleted when nothing is left in it', async ({ lounge }) => {
    await make('Colours', 'Moss');
    await openCollection(lounge, 'Colours');
    await lounge.openTitle('Moss');
    await expect(edit(lounge)).toHaveCount(0);
    await lounge.root.locator('.title .acts').getByRole('button', { name: 'More...' }).click();
    await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
    await lounge.root.getByRole('button', { name: 'Remove from Colours' }).click();
    await expect(lounge.root.locator('.msg')).toHaveText('Nothing here yet.');
    expect(await inTheWay(edit(lounge))).toEqual([]);
    await edit(lounge).click();
    await button(lounge, 'Delete the collection').click();
    await button(lounge, 'Delete it').click();
    await expect(heading(lounge)).toHaveText('Everything');
    expect(await names()).toEqual([]);
  });
});

test.describe('for someone else', () => {
  test.use({ storageState: signedIn(VIEWER), choices: { view: 'Grid', mode: 'advanced' } });

  test('cannot be changed', async ({ lounge }) => {
    await make('Colours', 'Moss');
    await openCollection(lounge, 'Colours');
    await expect(lounge.titles()).toHaveText(['Moss (2022)']);
    await expect(edit(lounge)).toHaveCount(0);
  });

  test('can be deleted by who may manage collections', async ({ lounge }) => {
    await make('Colours', 'Moss');
    const { id } = await signIn(VIEWER),
      { Policy } = await ask('/Users/' + id),
      allow = (EnableCollectionManagement) =>
        ask(`/Users/${id}/Policy`, { method: 'POST', body: { ...Policy, EnableCollectionManagement } });
    await allow(true);
    try {
      await openCollection(lounge, 'Colours');
      await edit(lounge).click();
      // Only an administrator can rename one.
      await expect(menu(lounge).getByRole('button')).toHaveText(['Delete the collection']);
      await button(lounge, 'Delete the collection').click();
      await button(lounge, 'Delete it').click();
      await expect(heading(lounge)).toHaveText('Everything');
      expect(await names()).toEqual([]);
    } finally {
      await allow(Policy.EnableCollectionManagement);
    }
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid', mode: 'advanced' } });

  test('has Edit above its titles in every view, also on its side', async ({ lounge, page }) => {
    await make('Colours', 'Moss', 'Amber', 'Cobalt');
    await lounge.open();
    await lounge.root.getByRole('button', { name: 'Menu', exact: true }).tap();
    await lounge.row('Collections').tap();
    await lounge.root.locator('.tile', { hasText: 'Colours' }).tap();
    await expect(heading(lounge)).toHaveText('Colours');
    const sheet = lounge.root.locator('.l-sheet');
    for (const [width, height] of [
      [viewport.width, viewport.height],
      [viewport.height, viewport.width],
    ]) {
      await resize(page, width, height);
      for (const [view, what] of Object.entries(VIEWS)) {
        await lounge.root.getByRole('button', { name: 'Options' }).tap();
        await sheet.getByRole('button', { name: view, exact: true }).tap();
        await sheet.getByRole('button', { name: 'Done' }).tap();
        await expect(lounge.root.locator(what).first()).toBeVisible();
        const where = `${view} on a screen of ${width} x ${height}`,
          r = await edit(lounge).boundingBox();
        expect(await inTheWay(edit(lounge)), where).toEqual([]);
        expect(Math.min(r.width, r.height), where).toBeGreaterThanOrEqual(40);
      }
    }
  });

  test('is renamed and deleted with Edit below its name', async ({ lounge }) => {
    await make('Colours', 'Moss');
    await lounge.open();
    await lounge.root.getByRole('button', { name: 'Menu', exact: true }).tap();
    await lounge.row('Collections').tap();
    await expect(heading(lounge)).toHaveText('Collections');
    await expect(edit(lounge)).toHaveCount(0);
    await lounge.root.locator('.tile', { hasText: 'Colours' }).tap();
    await expect(heading(lounge)).toHaveText('Colours');
    await expect(lounge.root.locator('.l-top-bar').getByRole('button')).toHaveCount(3);
    expect(await inTheWay(edit(lounge))).toEqual([]);
    await edit(lounge).tap();
    await menu(lounge).getByLabel('Name of the collection').fill('Shades');
    await button(lounge, 'Rename').tap();
    await expect(heading(lounge)).toHaveText('Shades');
    await edit(lounge).tap();
    await button(lounge, 'Delete the collection').tap();
    await expect(menu(lounge)).toContainText('stays in your library');
    for (const b of await menu(lounge).getByRole('button').all()) {
      const r = await b.boundingBox();
      expect(r.x + r.width).toBeLessThanOrEqual(viewport.width);
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(40);
    }
    await button(lounge, 'Delete it').tap();
    await expect(heading(lounge)).toHaveText('Everything');
    expect(await names()).toEqual([]);
  });
});
