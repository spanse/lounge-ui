// Ultra Simple: what it leaves out, and that all of it comes back.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, call, signIn } from '../../support/server.js';
import { change, library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

const ALL = ['Amber (2020)', 'Cobalt (2021)', 'Moss (2022)', 'Slate'];
const group = (lounge) => lounge.root.getByRole('group', { name: 'Ultra Simple' });
const kept = async (who) => {
  const { token, id } = await signIn(who);
  return (await call('/Lounge/Settings/' + id, { token })).data.Settings.ultra;
};
const buttons = (lounge, where) => lounge.root.locator(where).getByRole('button');

// The demo server has nothing that Lounge leaves to Jellyfin, so it is said to have music.
const withMusic = (page) =>
  page.route(/\/UserViews\?/, async (route) => {
    const response = await route.fetch(),
      json = await response.json();
    json.Items.push({ Id: 'music', Name: 'Music', CollectionType: 'music' });
    await route.fulfill({ response, json });
  });

test.describe('on a computer', () => {
  test.use({ choices: { view: 'Grid', ultra: true } });

  test('leaves the parts of the library and the views', async ({ lounge, page }) => {
    await withMusic(page);
    await lounge.open();
    await expect(lounge.titles()).toHaveText(ALL);
    await expect(lounge.row('Films')).toBeVisible();
    await expect(lounge.root.locator('.side h2')).toHaveCount(0);
    await expect(lounge.row('Music')).toHaveCount(0);
    await expect(lounge.root.getByRole('checkbox')).toHaveCount(0);
    await expect(buttons(lounge, '.bar')).toHaveText(['Flow', 'Grid', 'List', 'Bookshelf']);
    await expect(lounge.root.locator('.l-plate')).toHaveCount(0);
  });

  test('leaves only Play beside a film that was stopped halfway', async ({ lounge }) => {
    await change((await library()).find('Moss'), { PlaybackPositionTicks: 100e7 });
    await lounge.open();
    await lounge.openTitle('Moss');
    await expect(buttons(lounge, '.title .panel > .acts')).toHaveText([/^Resume/]);
  });

  test('has no Details under More... next to the episodes', async ({ lounge }) => {
    await lounge.open();
    await lounge.openTitle('Slate');
    await expect(buttons(lounge, '.title .panel > .acts')).toHaveCount(1);
    await lounge.root.locator('.tabs').getByRole('button', { name: 'More...' }).click();
    await expect(lounge.root.locator('.tabs .l-tab')).toHaveText(['Episodes', 'Cast', 'More like this']);
  });

  test('leaves only Play in an opened episode that was stopped halfway', async ({ lounge }) => {
    const { find } = await library();
    await change(find('Slate S01E01'), { PlaybackPositionTicks: 2e7 });
    await lounge.open();
    await lounge.openTitle('Slate');
    await lounge.root
      .getByRole('button', { name: /^Open Slate/ })
      .first()
      .click();
    const episode = lounge.root.locator('.l-episode');
    // Whatever can be left out is known by the time the story is there.
    await expect(episode.locator('.l-story')).toBeVisible();
    await expect(buttons(lounge, '.l-episode .l-screen')).toHaveText([/^Resume/]);
  });
});

test.describe('in the settings', () => {
  test.use({ choices: { view: 'Grid' } });

  test('passes over what was chosen before, and brings it back', async ({ lounge, page }) => {
    await withMusic(page);
    await lounge.open();
    await expect(lounge.root.locator('.side h2')).toHaveText([/^Libraries/, 'More in Jellyfin']);
    const year = lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'Year' }),
      shows = lounge.root.getByRole('checkbox', { name: 'Films' });
    await year.click();
    await shows.click();
    await expect(lounge.titles()).toHaveText(ALL.slice(0, 3).reverse());
    await expect(lounge.root.locator('.l-plate')).toHaveCount(3);

    await lounge.openSettings();
    await group(lounge).getByRole('button', { name: 'On' }).click();
    await expect.poll(() => kept(ADMIN)).toBe(true);
    await lounge.root.locator('.l-back').click();
    await expect(lounge.titles()).toHaveText(ALL);
    await page.reload();
    await expect(lounge.titles()).toHaveText(ALL, { timeout: 30000 });
    await lounge.row('Series').click();
    await expect(lounge.titles()).toHaveText(['Slate']);
    await lounge.row('Everything').click();

    await lounge.openSettings();
    await group(lounge).getByRole('button', { name: 'Off' }).click();
    await expect.poll(() => kept(ADMIN)).toBe(false);
    await lounge.root.locator('.l-back').click();
    await expect(lounge.titles()).toHaveText(ALL.slice(0, 3).reverse());
    await expect(year).toHaveAttribute('aria-pressed', 'true');
    await expect(shows).toHaveAttribute('aria-checked', 'true');
    await expect(lounge.root.locator('.l-plate')).toHaveCount(3);
  });

  test('can be turned on for someone else, without changing it for oneself', async ({ lounge }) => {
    await lounge.openSettings();
    const whose = lounge.root.getByRole('group', { name: 'Change Settings For...' });
    await whose.getByText(VIEWER.name).click();
    await expect(lounge.root.locator('.bar h1')).toHaveText('Settings for ' + VIEWER.name);
    await group(lounge).getByRole('button', { name: 'On' }).click();
    await expect.poll(() => kept(VIEWER)).toBe(true);
    expect(await kept(ADMIN)).toBe(false);
    await whose.getByRole('button', { name: 'Me' }).click();
    await expect(group(lounge).getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid', ultra: true } });

  test('leaves out the same', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.titles()).toHaveText(ALL);
    await lounge.root.getByRole('button', { name: 'Options' }).tap();
    await expect(lounge.root.locator('.l-sheet h3')).toHaveText(['View']);
    await lounge.root.locator('.l-sheet').getByRole('button', { name: 'Done' }).tap();
    await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).tap();
    await expect(lounge.row('Favourites')).toBeVisible();
    await expect(lounge.root.locator('.side h2', { hasText: /Libraries|Genres/ })).toHaveCount(0);
    await lounge.root.locator('.l-tabbar button', { hasText: 'Series' }).tap();
    await lounge.openTitle('Slate');
    await expect(buttons(lounge, '.title .panel > .acts')).toHaveCount(1);
    await expect(lounge.root.locator('.tabs .l-tab')).toHaveText(['Episodes', 'Cast', 'More like this']);
  });
});
