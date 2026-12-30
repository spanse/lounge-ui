// Collections: renaming and deleting one without leaving Lounge, and who may.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, must, signIn, signedIn } from '../../support/server.js';
import { library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

const heading = (lounge) => lounge.root.locator('.bar h1, .l-where h1');
const more = (lounge) => lounge.root.getByRole('button', { name: 'More for this collection' });
const menu = (lounge) => lounge.root.getByRole('group', { name: 'More for this collection' });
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
  test.use({ choices: { view: 'Grid' } });

  test('is renamed, and keeps everything else that is known about it', async ({ lounge }) => {
    const id = await make('Colours', 'Moss', 'Amber'),
      had = { Overview: 'All of them.', Tags: ['mood'], Genres: ['Drama'], ProviderIds: { Tmdb: '1234' }, OfficialRating: 'PG' };
    await ask('/Items/' + id, { method: 'POST', body: { ...(await about(id)), ...had } });
    await openCollection(lounge, 'Colours');
    await more(lounge).click();
    await expect(menu(lounge).getByRole('button')).toHaveText(['Rename', 'Open in Jellyfin', 'Delete']);
    await menu(lounge).getByRole('button', { name: 'Rename' }).click();
    const name = menu(lounge).getByLabel('Name of the collection');
    await expect(name).toHaveValue('Colours');
    await name.fill('Shades');
    await menu(lounge).getByRole('button', { name: 'Rename' }).click();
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
    await more(lounge).click();
    await menu(lounge).getByRole('button', { name: 'Delete' }).click();
    await expect(menu(lounge)).toContainText('Delete the collection "Colours"? What is in it stays in your library.');
    await menu(lounge).getByRole('button', { name: 'Keep it' }).click();
    await expect(menu(lounge).getByRole('button', { name: 'Rename' })).toBeVisible();
    expect(await names()).toEqual(['Colours', 'Dark']);
    await menu(lounge).getByRole('button', { name: 'Delete' }).click();
    await menu(lounge).getByRole('button', { name: 'Delete the collection' }).click();
    // Back to the others.
    await expect(heading(lounge)).toHaveText('Collections');
    await expect(lounge.titles()).toHaveText(['Dark']);
    await expect(lounge.root.locator('.note')).toHaveText('Colours was deleted.');
    expect(await names()).toEqual(['Dark']);

    // The last one takes its place in the menu with it.
    await lounge.root.locator('.tile', { hasText: 'Dark' }).click();
    await more(lounge).click();
    await menu(lounge).getByRole('button', { name: 'Delete' }).click();
    await menu(lounge).getByRole('button', { name: 'Delete the collection' }).click();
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
    await more(lounge).click();
    await menu(lounge).getByRole('button', { name: 'Rename' }).click();
    await menu(lounge).getByLabel('Name of the collection').fill('Shades');
    await menu(lounge).getByRole('button', { name: 'Rename' }).click();
    await expect(lounge.root.locator('.note')).toHaveText('Could not rename it.');
    await more(lounge).click();
    await menu(lounge).getByRole('button', { name: 'Delete' }).click();
    await menu(lounge).getByRole('button', { name: 'Delete the collection' }).click();
    await expect(lounge.root.locator('.note')).toHaveText('Could not delete it.');
    await expect(heading(lounge)).toHaveText('Colours');
    await expect(lounge.titles()).toHaveText(['Moss (2022)']);
    // That it was told is what is tested here.
    lounge.errors.length = 0;
  });
});

test.describe('for someone else', () => {
  test.use({ storageState: signedIn(VIEWER), choices: { view: 'Grid' } });

  test('can only be opened in Jellyfin', async ({ lounge }) => {
    await make('Colours', 'Moss');
    await openCollection(lounge, 'Colours');
    await more(lounge).click();
    await expect(menu(lounge).getByRole('button')).toHaveText(['Open in Jellyfin']);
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
      await more(lounge).click();
      // Only an administrator can rename one.
      await expect(menu(lounge).getByRole('button')).toHaveText(['Open in Jellyfin', 'Delete']);
      await menu(lounge).getByRole('button', { name: 'Delete' }).click();
      await menu(lounge).getByRole('button', { name: 'Delete the collection' }).click();
      await expect(heading(lounge)).toHaveText('Everything');
      expect(await names()).toEqual([]);
    } finally {
      await allow(Policy.EnableCollectionManagement);
    }
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });

  test('is renamed and deleted among the options', async ({ lounge }) => {
    await make('Colours', 'Moss');
    await lounge.open();
    await lounge.root.getByRole('button', { name: 'Menu', exact: true }).tap();
    await lounge.row('Collections').tap();
    await lounge.root.locator('.tile', { hasText: 'Colours' }).tap();
    await expect(heading(lounge)).toHaveText('Colours');
    const options = lounge.root.getByRole('button', { name: 'Options' }),
      whole = lounge.root.locator('.l-sheet .l-pair').first();
    await options.tap();
    await whole.getByRole('button', { name: 'Rename' }).tap();
    await whole.getByLabel('Name of the collection').fill('Shades');
    await whole.getByRole('button', { name: 'Rename' }).tap();
    await expect(heading(lounge)).toHaveText('Shades');
    await options.tap();
    await whole.getByRole('button', { name: 'Delete' }).tap();
    await expect(whole).toContainText('stays in your library');
    for (const b of await whole.getByRole('button').all()) {
      const r = await b.boundingBox();
      expect(r.x + r.width).toBeLessThanOrEqual(viewport.width);
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(40);
    }
    await whole.getByRole('button', { name: 'Delete the collection' }).tap();
    await expect(heading(lounge)).toHaveText('Everything');
    expect(await names()).toEqual([]);
  });
});
