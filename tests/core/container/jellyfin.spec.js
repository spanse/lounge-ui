// What Lounge leaves to Jellyfin: the ways there, and the links and libraries that only Jellyfin knows what to do with.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, must, signIn, signedIn } from '../../support/server.js';
import { library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

const leads = (lounge) => lounge.page.getByRole('button', { name: 'Open in Jellyfin', exact: true });
const about = ({ Id }) => new RegExp('#/details\\?id=' + Id + '&serverId=');
const heading = (lounge, text) => lounge.root.locator('.side h2', { hasText: text });
// The server's own page about how its web client is set up.
const withLinks = (page, menuLinks) =>
  page.route('**/web/config.json', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), menuLinks } });
  });
// An account that may only see books and home videos.
const onlyOthers = async (page) => {
  await page.route(/\/UserViews\?/, async (route) => {
    const response = await route.fetch(),
      json = await response.json();
    json.Items = [
      { Id: 'films', Name: 'Empty films', CollectionType: 'movies' },
      { Id: 'books', Name: 'Books', CollectionType: 'books' },
      { Id: 'home', Name: 'Holidays', CollectionType: 'homevideos' },
    ];
    await route.fulfill({ response, json });
  });
  await page.route(/\/Items\?.*IncludeItemTypes=(Movie|Series)/i, (route) => route.fulfill({ json: { Items: [], TotalRecordCount: 0 } }));
};

let lists;
const make = async (path) => {
  const { token } = await signIn(ADMIN),
    { Id } = await must(path, { token, method: 'POST', body: path.startsWith('/Playlists') ? lists.body : undefined });
  lists.made.push(Id);
  return { Id };
};
test.beforeEach(async () => {
  const { user, find } = await library();
  lists = { made: [], body: { Name: 'For later', Ids: [find('Moss').Id], UserId: user, MediaType: 'Video', IsPublic: true } };
});
test.afterEach(async () => {
  const { token } = await signIn(ADMIN);
  for (const id of lists.made) await must('/Items/' + id, { token, method: 'DELETE' });
});

test.describe('on a computer', () => {
  test.use({ choices: { view: 'Grid' } });

  test('has a page for every title', async ({ lounge, page }) => {
    const { find } = await library();
    await lounge.open();
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .acts').getByRole('button', { name: 'More...' }).click();
    await lounge.root.getByRole('button', { name: 'Lists and details' }).click();
    await leads(lounge).click();
    await expect(page).toHaveURL(about(find('Moss')));
    await expect(page.locator('#itemDetailPage:not(.hide)')).toBeVisible();
    await expect(page.locator('html.lounge-on')).toHaveCount(0);
  });

  test('has a page for every episode, which opens above its button', async ({ lounge, page }) => {
    const { find } = await library();
    await lounge.open();
    await lounge.openTitle('Slate');
    await lounge.root
      .getByRole('button', { name: /^Open Slate/ })
      .first()
      .click();
    const more = lounge.root.getByRole('button', { name: 'More for this episode' });
    await more.click();
    const button = await more.boundingBox(),
      menu = await lounge.root.getByRole('group', { name: 'More for this episode' }).boundingBox();
    expect(menu.y + menu.height).toBeLessThanOrEqual(button.y);
    await leads(lounge).click();
    await expect(page).toHaveURL(about(find('Slate S01E01')));
  });

  test('has a page for every collection', async ({ lounge, page }) => {
    const { find } = await library(),
      set = await make('/Collections?name=Colours&ids=' + find('Moss').Id);
    await lounge.open();
    // Among all titles, the three dots are for sorting.
    await expect(lounge.root.getByRole('button', { name: 'More ways to sort' })).toBeEnabled();
    await lounge.row('Collections').click();
    await lounge.root.locator('.tile', { hasText: 'Colours' }).click();
    await expect(lounge.root.locator('.bar h1')).toHaveText('Colours');
    await expect(lounge.root.getByRole('button', { name: 'More ways to sort' })).toHaveCount(0);
    await lounge.root.getByRole('button', { name: 'More for this collection' }).click();
    await leads(lounge).click();
    await expect(page).toHaveURL(about(set));
  });

  test('has a page for every playlist', async ({ lounge, page }) => {
    const list = await make('/Playlists');
    await lounge.open();
    await lounge.row('Playlists').click();
    await lounge.root.locator('.tile', { hasText: 'For later' }).click();
    await lounge.root.getByRole('button', { name: 'More for this playlist' }).click();
    await leads(lounge).click();
    await expect(page).toHaveURL(about(list));
  });

  test('has the links that the server adds to its menu, and only those that are links', async ({ lounge, page, context }) => {
    await context.route('https://requests.example/**', (route) => route.fulfill({ body: 'Requests', contentType: 'text/html' }));
    await withLinks(page, [
      { name: 'Requests', icon: 'star', url: 'https://requests.example/new' },
      { name: 'Trick', url: 'javascript:alert(1)' },
      { name: 'Nowhere' },
    ]);
    await lounge.open();
    await expect(heading(lounge, 'Links')).toBeVisible();
    await expect(lounge.row('Trick')).toHaveCount(0);
    await expect(lounge.row('Nowhere')).toHaveCount(0);
    const opened = context.waitForEvent('page');
    await lounge.row('Requests').click();
    await expect(await opened).toHaveURL('https://requests.example/new');
    await expect(page.locator('html.lounge-on')).toBeAttached();
  });

  test('has no place for links without any', async ({ lounge, page }) => {
    const read = page.waitForResponse('**/web/config.json');
    await lounge.open();
    await read;
    await expect(lounge.row('Films')).toBeVisible();
    await expect(heading(lounge, 'Links')).toHaveCount(0);
  });

  test('has the libraries of someone who has no films or series', async ({ lounge, page }) => {
    await onlyOthers(page);
    await lounge.open();
    await expect(lounge.root.locator('.msg')).toContainText('No films or series here. These open in Jellyfin.');
    await expect(lounge.root.locator('.msg').getByRole('button')).toHaveText(['Books', 'Holidays']);
    await lounge.root.locator('.msg').getByRole('button', { name: 'Holidays' }).click();
    await expect(page).toHaveURL(/#\/list\?parentId=home&serverId=/);
  });
});

test.describe('in Ultra Simple', () => {
  test.use({ choices: { view: 'Grid', ultra: true } });

  test('is left out of a title and the menu', async ({ lounge, page }) => {
    await withLinks(page, [{ name: 'Requests', url: 'https://requests.example/new' }]);
    const read = page.waitForResponse('**/web/config.json');
    await lounge.open();
    await read;
    await expect(lounge.row('Films')).toBeVisible();
    await expect(lounge.root.locator('.side h2')).toHaveCount(0);
    await lounge.openTitle('Moss');
    await expect(lounge.root.locator('.title .acts').getByRole('button')).toHaveText([/^Play/]);
  });

  test('is in the menu for someone who has nothing else', async ({ lounge, page }) => {
    await onlyOthers(page);
    await lounge.open();
    await expect(heading(lounge, 'More in Jellyfin')).toBeVisible();
    await expect(lounge.row('Books')).toBeVisible();
    await lounge.row('Holidays').click();
    await expect(page).toHaveURL(/#\/list\?parentId=home&serverId=/);
  });
});

test.describe('on a phone', () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });

  test('has a page for a collection, among the options', async ({ lounge, page }) => {
    const { find } = await library(),
      set = await make('/Collections?name=Colours&ids=' + find('Moss').Id);
    await lounge.open();
    await lounge.root.getByRole('button', { name: 'Menu', exact: true }).tap();
    await lounge.row('Collections').tap();
    await lounge.root.locator('.tile', { hasText: 'Colours' }).tap();
    await expect(lounge.root.locator('.l-where h1')).toHaveText('Colours');
    await lounge.root.getByRole('button', { name: 'Options' }).tap();
    await expect(page.locator('.l-sheet h3').first()).toHaveText('This collection');
    await leads(lounge).tap();
    await expect(page).toHaveURL(about(set));
  });
});

test.describe('for someone who may not change the playlist', () => {
  test.use({ storageState: signedIn(VIEWER), choices: { view: 'Grid' } });

  test('has a page for it, and nothing that changes it', async ({ lounge }) => {
    await make('/Playlists');
    await lounge.open();
    await lounge.row('Playlists').click();
    await lounge.root.locator('.tile', { hasText: 'For later' }).click();
    await lounge.root.getByRole('button', { name: 'More for this playlist' }).click();
    await expect(lounge.root.getByRole('group', { name: 'More for this playlist' }).getByRole('button')).toHaveText(['Open in Jellyfin']);
  });
});
