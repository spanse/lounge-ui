// Narrowing the library to what is not watched, and by picture, decade and age rating.
import { devices } from '@playwright/test';
import { change, library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

const ALL = ['Amber', 'Cobalt', 'Moss', 'Slate'];
const button = (lounge) => lounge.root.locator('.l-finder').getByRole('button', { name: 'Filter' });
const panel = (lounge) => lounge.root.getByRole('group', { name: 'Filter', exact: true });
const group = (lounge, name) => panel(lounge).getByRole('group', { name, exact: true });
const choice = (lounge, name) => panel(lounge).getByRole('button', { name: new RegExp('^' + name) });
// One choice, on or off.
const press = async (lounge, name) => {
  await button(lounge).click();
  await choice(lounge, name).click();
  await choice(lounge, 'Done').click();
};
const count = (lounge, name) => lounge.row(name).locator('.n');
const total = (lounge) => lounge.root.locator('.bar .n');
const names = async (lounge) => (await lounge.titles().allTextContents()).map((t) => t.replace(/ \(.*/, ''));
const lists = (lounge, titles) => expect.poll(() => names(lounge)).toEqual(titles);

// The films of the demo library are all alike, so the server's answer about them is made different.
const VARIED = {
  Amber: { ProductionYear: 1948, OfficialRating: 'R', Width: 3840, Height: 1600 },
  Cobalt: { ProductionYear: 1994, OfficialRating: 'TV-PG', Width: 1920, Height: 800 },
  Moss: { ProductionYear: 2022, OfficialRating: 'PG-13' },
};
const varied = (page) =>
  page.route(/\/Items\?.*IncludeItemTypes=Movie/, async (route) => {
    const response = await route.fetch(),
      json = await response.json();
    for (const i of json.Items) Object.assign(i, VARIED[i.Name.split(' ')[0]]);
    await route.fulfill({ response, json });
  });

test.describe('on a computer', () => {
  test.use({ choices: { view: 'Grid', mode: 'advanced' } });

  test('shows only what is not watched, and counts by it', async ({ lounge, page }) => {
    const { find } = await library();
    await change(find('Amber'), { Played: true });
    await change(find('Slate S01E01'), { Played: true });
    await lounge.open();
    await lounge.row('Everything').click();
    await lists(lounge, ALL);
    await expect(button(lounge)).not.toHaveClass(/ on/);
    await press(lounge, 'Unwatched');
    // The button is lit for as long as anything is on.
    await expect(button(lounge)).toHaveClass(/ on/);
    // A series with episodes left is not watched.
    await lists(lounge, ['Cobalt', 'Moss', 'Slate']);
    await expect(total(lounge)).toHaveText('3 of 4 titles');
    await expect(count(lounge, 'Everything')).toHaveText('3');
    await expect(count(lounge, 'Films')).toHaveText('2');
    // It stays on in every part of the library, and has no say in a search.
    await lounge.row('Films').click();
    await lists(lounge, ['Cobalt', 'Moss']);
    await lounge.root.locator('#lounge-search').fill('amber');
    await lists(lounge, ['Amber']);
    await lounge.root.locator('#lounge-search').fill('');
    await lists(lounge, ['Cobalt', 'Moss']);
    await press(lounge, 'Unwatched');
    await lists(lounge, ALL.slice(0, 3));
    await expect(total(lounge)).toHaveText('3 titles');
    await expect(button(lounge)).not.toHaveClass(/ on/);
    // The next visit starts with everything again.
    await press(lounge, 'Unwatched');
    await lists(lounge, ['Cobalt', 'Moss']);
    await page.reload();
    await expect(button(lounge)).toBeEnabled({ timeout: 30000 });
    await expect(button(lounge)).not.toHaveClass(/ on/);
    await lounge.row('Everything').click();
    await lists(lounge, ALL);
  });

  test('has every choice of the library, each with how many titles it leaves', async ({ lounge, page }) => {
    await varied(page);
    await lounge.open();
    await button(lounge).click();
    await expect(group(lounge, 'Show only').getByRole('button')).toHaveText(['Unwatched4', 'Watched0']);
    // The picture of a series is that of its episodes, as the server measured them.
    await expect(group(lounge, 'Picture').getByRole('button')).toHaveText(['4K1', 'HD1', 'SD2']);
    await expect(group(lounge, 'Decade').getByRole('button')).toHaveText(['2020s2', '1990s1', 'Older1']);
    // In the order of the server, not of the alphabet.
    await expect(group(lounge, 'Age rating').getByRole('button')).toHaveText(['TV-PG1', 'PG-131', 'R1']);
    await expect(choice(lounge, 'Watched')).toBeDisabled();
    await expect(choice(lounge, 'Show all')).toBeDisabled();
    const place = await choice(lounge, '1990s').boundingBox();
    await choice(lounge, '4K').click();
    await lists(lounge, ['Amber']);
    await choice(lounge, 'HD').click();
    await lists(lounge, ['Amber', 'Cobalt']);
    await expect(choice(lounge, '4K')).toHaveAttribute('aria-pressed', 'true');
    // What would leave nothing cannot be pressed, and everything stays where it is.
    await expect(choice(lounge, '2020s')).toBeDisabled();
    await expect(choice(lounge, 'TV-PG')).toBeEnabled();
    expect(await choice(lounge, '1990s').boundingBox()).toEqual(place);
    await choice(lounge, '1990s').click();
    await lists(lounge, ['Cobalt']);
    await expect(group(lounge, 'Picture').getByRole('button')).toHaveText(['4K0', 'HD1', 'SD0']);
    await expect(choice(lounge, '4K')).toBeEnabled();
    await choice(lounge, 'Show all').click();
    await lists(lounge, ALL);
    await choice(lounge, 'Done').click();
    await expect(panel(lounge)).toHaveCount(0);
  });

  test('is all in sight, beside the menu, and stays in the window when that gets smaller', async ({ lounge, page }) => {
    await varied(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await lounge.open();
    await button(lounge).click();
    const side = await lounge.root.locator('.side').boundingBox(),
      whole = async (height) => {
        const box = await panel(lounge).boundingBox();
        expect(box.x).toBeGreaterThan(side.x + side.width);
        expect(box.y).toBeGreaterThan(0);
        expect(box.y + box.height).toBeLessThan(height);
      };
    await whole(720);
    expect(await panel(lounge).evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    await page.setViewportSize({ width: 1100, height: 480 });
    await expect(async () => whole(480)).toPass();
    // The last row is in reach, whatever is above it.
    await expect(choice(lounge, 'Done')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(panel(lounge)).toHaveCount(0);
  });

  test('says so when nothing is left, and shows all again', async ({ lounge, page }) => {
    await varied(page);
    await change((await library()).find('Moss'), { PlaybackPositionTicks: 100e7 });
    await lounge.open();
    await lists(lounge, ['Moss']);
    await lounge.row('Everything').click();
    await button(lounge).click();
    await choice(lounge, 'Older').click();
    await lists(lounge, ['Amber']);
    await choice(lounge, 'Done').click();
    await expect(count(lounge, 'Continue watching')).toHaveText('0');
    await lounge.row('Continue watching').click();
    const said = lounge.root.locator('.msg');
    await expect(said).toContainText('Nothing here matches the filter.');
    await said.getByRole('button', { name: 'Show all' }).click();
    await lists(lounge, ['Moss']);
  });

  test('opens a title at random', async ({ lounge }) => {
    await lounge.open();
    await lounge.row('Films').click();
    await button(lounge).click();
    await choice(lounge, 'Random title').click();
    await expect(lounge.root.locator('.title .panel')).toContainText(/Amber|Cobalt|Moss/);
    await expect(panel(lounge)).toHaveCount(0);
  });
});

test.describe('in Flow', () => {
  test.use({ choices: { view: 'Flow', mode: 'advanced' } });
  const now = (lounge) => lounge.root.locator('.cap h2');

  test('goes on with the next one when a film is watched', async ({ lounge, page }) => {
    await lounge.open();
    await press(lounge, 'Unwatched');
    await page.keyboard.press('Home');
    await expect(now(lounge)).toHaveText('Amber (2020)');
    await page.keyboard.press('ArrowRight');
    await expect(now(lounge)).toHaveText('Cobalt (2021)');
    await lounge.root.getByRole('button', { name: 'Open', exact: true }).click();
    await lounge.root.locator('.title .acts').getByRole('button', { name: 'More...' }).click();
    await lounge.root.getByRole('button', { name: 'Mark as watched' }).click();
    await expect(lounge.root.getByRole('button', { name: 'Mark as not watched' })).toBeVisible();
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(now(lounge)).toHaveText('Moss (2022)');
    await expect(total(lounge)).toHaveText('3 of 4 titles');
  });

  test('turns to a title at random, and opens one in a view that does not turn', async ({ lounge, page }) => {
    await lounge.open();
    await page.keyboard.press('Home');
    await expect(now(lounge)).toHaveText('Amber (2020)');
    await button(lounge).click();
    await choice(lounge, 'Random title').click();
    await expect(now(lounge)).not.toHaveText('Amber (2020)');
    await expect(lounge.root.locator('.title')).toHaveCount(0);
    for (const view of ['Bookshelf', 'List'])
      await lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name: view, exact: true }).click();
    await button(lounge).click();
    await choice(lounge, 'Random title').click();
    await expect(lounge.root.locator('.title .panel')).toContainText(/Amber|Cobalt|Moss|Slate/);
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid', mode: 'advanced' } });

  test('is among the options, which stay open while it is changed', async ({ lounge, page }) => {
    await varied(page);
    await change((await library()).find('Moss'), { Played: true });
    await lounge.open();
    const options = lounge.root.getByRole('button', { name: 'Options' }),
      sheet = lounge.root.locator('.l-sheet'),
      tap = (name) => sheet.getByRole('button', { name: new RegExp('^' + name) }).tap(),
      where = lounge.root.locator('.l-top-bar p');
    await options.tap();
    await tap('Filter');
    await tap('Unwatched');
    await lists(lounge, ['Amber', 'Cobalt', 'Slate']);
    await expect(where).toHaveText('3 of 4 titles');
    await tap('1990s');
    await lists(lounge, ['Cobalt']);
    await tap('Show all');
    await lists(lounge, ALL);
    await tap('Older');
    await tap('Back');
    await expect(sheet.getByRole('button', { name: 'Filter' })).toHaveClass(/ on/);
    await tap('Done');
    await expect(options).toHaveClass(/ on/);
    await lists(lounge, ['Amber']);
    // The options start with the first of them again.
    await options.tap();
    await expect(sheet.getByRole('heading', { name: 'View' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Back' })).toHaveCount(0);
    await tap('Done');
    // It has no say in a search, so it is not among the options of one.
    await lounge.root.getByRole('button', { name: 'Search', exact: true }).tap();
    await lounge.root.locator('#lounge-search').fill('mos');
    await lists(lounge, ['Moss']);
    await expect(options).not.toHaveClass(/ on/);
    await options.tap();
    await expect(sheet.getByRole('heading', { name: 'View' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Filter' })).toHaveCount(0);
  });
});
