// What Lounge leaves to Jellyfin: the links and the libraries that only Jellyfin knows what to do with.
import { expect, test } from '../../support/page.js';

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

test.describe('in the menu', () => {
  test.use({ choices: { view: 'Grid' } });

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

test.describe('in Ultra Basic', () => {
  test.use({ choices: { view: 'Grid', mode: 'basic' } });

  test('is left out', async ({ lounge, page }) => {
    await withLinks(page, [{ name: 'Requests', url: 'https://requests.example/new' }]);
    const read = page.waitForResponse('**/web/config.json');
    await lounge.open();
    await read;
    await expect(lounge.row('Films')).toBeVisible();
    await expect(lounge.root.locator('.side h2')).toHaveCount(0);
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
