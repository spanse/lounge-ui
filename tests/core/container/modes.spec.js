// The three modes: which buttons there are in each, and that nothing is lost by choosing another.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, call, must, signIn } from '../../support/server.js';
import { change, library } from '../../support/library.js';
import { expect, test } from '../../support/page.js';

// What Ultra Basic has in each place, what Normal adds to that, and what Advanced adds to that. So every mode has everything of the one
// before it, and a new button is not there until it is listed in the mode that it belongs to.
const BUTTONS = {
  'beside Search': [[], [], ['Filter']],
  'at the foot of the menu': [['Settings', 'Curator', 'Dashboard'], [], ['Play on', 'Watch together']],
  'above the library': [
    ['Flow', 'Grid', 'List', 'Bookshelf'],
    ['Show under each title', 'A to Z, lowest first', 'Rating', 'Year', 'Added', 'More ways to sort'],
    [],
  ],
  'on the page of a film': [
    ['Resume'],
    [
      'Less',
      'Play from the start',
      'Play on a TV or another device',
      'Add to favourites',
      'Mark as watched',
      'Your rating',
      'Lists and details',
    ],
    [],
  ],
  'behind its three dots': [
    [],
    ['Add to playlist', 'Add to collection', 'Download', 'Edit details', 'Refresh details', 'Delete'],
    ['Open in Jellyfin'],
  ],
  'in the row of its tabs': [['Cast', 'Less', 'More like this'], ['Scenes', 'Extras', 'Details'], []],
  'in the row of the tabs of a series': [['Episodes', 'Less', 'Cast', 'More like this', 'Season: Season 1'], ['Extras', 'Details'], []],
  'in the list of its seasons': [['Season 1'], ['Mark as watched: Season 1'], []],
  'at an episode': [['Open Slate S01E01'], ['Mark as watched: Slate S01E01'], []],
  'in an opened episode': [
    ['Resume', 'Close', 'Audio: None', 'Subtitles: None'],
    ['Play from the start', 'Download', 'More for this episode'],
    [],
  ],
  'behind the three dots of an episode': [[], ['Add to favourites', 'Add to playlist'], ['Open in Jellyfin']],
  'for changing a collection': [[], [], ['Rename', 'Open in Jellyfin', 'Delete the collection']],
  'above a playlist': [['Play all'], ['Edit', 'Shuffle'], []],
  'for changing a playlist': [[], ['First', 'Up', 'Down', 'Last', 'Remove', 'Whole playlist'], []],
  'for the whole of a playlist': [[], ['Rename', 'Delete the playlist'], ['Private', 'Shared', 'Open in Jellyfin']],
};
const MODES = { basic: 'Ultra Basic', normal: 'Normal', advanced: 'Advanced' };
const ALL = ['Amber (2020)', 'Cobalt (2021)', 'Moss (2022)', 'Slate'];
const softly = expect.configure({ soft: true, timeout: 8000 });

// Their names, without how much is left of what was begun or what is said beside them.
const names = (place) =>
  place
    .getByRole('button')
    .evaluateAll((all) =>
      all.map((b) =>
        (b.getAttribute('aria-label') || (b.matches('.l-said') ? b.firstChild : b).innerText).replace(/, .* left$/, '').trim(),
      ),
    );
const mode = (lounge, name) => lounge.root.getByRole('group', { name: 'Mode', exact: true }).getByRole('button', { name });
const kept = async (who) => {
  const { token, id } = await signIn(who);
  return (await call('/Lounge/Settings/' + id, { token })).data.Settings.mode;
};

test.describe('on a computer', () => {
  let made;
  test.beforeEach(async () => {
    const { token, user, find } = await library(),
      Ids = ['Moss', 'Amber'].map((name) => find(name).Id),
      body = { Name: 'For later', Ids, UserId: user, MediaType: 'Video', IsPublic: false };
    made = [
      await must('/Collections?name=Colours&ids=' + Ids, { token, method: 'POST' }),
      await must('/Playlists', { token, method: 'POST', body }),
    ];
  });
  test.afterEach(async () => {
    const { token } = await signIn(ADMIN);
    for (const { Id } of made) await must('/Items/' + Id, { token, method: 'DELETE' });
  });

  Object.entries(MODES).forEach(([id, name], n) =>
    test.describe('in ' + name, () => {
      test.use({ choices: { view: 'Grid', mode: id } });

      test('every place has the buttons of its mode, and no others', async ({ lounge, page }) => {
        const { find } = await library(),
          { root } = lounge,
          title = root.locator('.title'),
          button = (text, place = root) => place.getByRole('button', { name: text, exact: true }).first(),
          back = () => button('Back').click(),
          card = (text) => root.locator('.tile', { hasText: text }).click(),
          // What is behind a button is not there either without the button.
          has = (where, place) =>
            softly
              .poll(async () => (place ? await names(root.locator(place)) : []).sort(), where)
              .toEqual(
                BUTTONS[where]
                  .slice(0, n + 1)
                  .flat()
                  .sort(),
              ),
          behind = async (where, opener, place) => {
            if (!(await opener.count())) return has(where);
            await opener.click();
            await has(where, place);
            return page.keyboard.press('Escape');
          };
        await change(find('Moss'), { PlaybackPositionTicks: 100e7 });
        await change(find('Slate S01E01'), { PlaybackPositionTicks: 2e7 });
        await lounge.open();
        await lounge.row('Everything').click();
        await has('beside Search', '.l-finder');
        await has('at the foot of the menu', '.side .foot');
        await has('above the library', '.bar');

        await lounge.openTitle('Moss');
        if (n) await button('More...', title.locator('.panel > .acts')).click();
        await has('on the page of a film', '.title .panel > .acts');
        await behind('behind its three dots', button('Lists and details'), '.title .acts .pop');
        await button('More...', title.locator('.tabs')).click();
        await has('in the row of its tabs', '.title .tabs');
        await back();

        await lounge.openTitle('Slate');
        await expect(title.locator('.rail .ep')).toHaveCount(2);
        await button('More...', title.locator('.tabs')).click();
        await has('in the row of the tabs of a series', '.title .tabs');
        await behind('in the list of its seasons', title.locator('.l-season .pick'), '.l-season .pop');
        await has('at an episode', '.title .rail .ep >> nth=0');
        await button('Open Slate S01E01').click();
        // Whatever can be left out is known by the time the story is there.
        await expect(title.locator('.l-episode .l-story')).toBeVisible();
        await has('in an opened episode', '.title .l-episode');
        await behind('behind the three dots of an episode', button('More for this episode'), '.title .l-episode .pop');
        await back();

        await lounge.row('Collections').click();
        await card('Colours');
        await expect(root.locator('.bar h1')).toHaveText('Colours');
        await behind('for changing a collection', button('Edit this collection'), '.bar .pop');
        await lounge.row('Playlists').click();
        await card('For later');
        await expect(root.locator('.l-item')).toHaveCount(2);
        await has('above a playlist', '.l-playlist-top');
        if (n) await button('Edit').click();
        await has('for changing a playlist', n ? '.l-playlist .l-tools, .l-playlist .acts > .drop' : undefined);
        await behind('for the whole of a playlist', button('Whole playlist'), '.l-playlist .pop');
      });
    }),
  );
});

test.describe('in the settings', () => {
  test.use({ choices: { view: 'Grid' } });
  // The demo server has nothing that Lounge leaves to Jellyfin, so it is said to have books.
  test.beforeEach(({ page }) =>
    page.route(/\/UserViews\?/, async (route) => {
      const response = await route.fetch(),
        json = await response.json();
      json.Items.push({ Id: 'books', Name: 'Books', CollectionType: 'books' });
      await route.fulfill({ response, json });
    }),
  );

  test('Ultra Basic passes over what was chosen before, and Normal brings it back', async ({ lounge, page }) => {
    await lounge.open();
    const headings = lounge.root.locator('.side h2'),
      year = lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'Year' }),
      films = lounge.root.getByRole('checkbox', { name: 'Films' });
    await expect(headings).toHaveText([/^Libraries/, 'More in Jellyfin']);
    await year.click();
    await films.click();
    await expect(lounge.titles()).toHaveText(ALL.slice(0, 3).reverse());
    await expect(lounge.root.locator('.l-plate')).toHaveCount(3);

    await lounge.openSettings();
    await expect(mode(lounge, 'Normal')).toHaveAttribute('aria-pressed', 'true');
    await mode(lounge, 'Ultra Basic').click();
    await expect.poll(() => kept(ADMIN)).toBe('basic');
    await lounge.root.locator('.l-back').click();
    await expect(lounge.titles()).toHaveText(ALL);
    await expect(headings).toHaveCount(0);
    await expect(lounge.row('Books')).toHaveCount(0);
    await expect(lounge.root.getByRole('checkbox')).toHaveCount(0);
    await expect(lounge.root.locator('.l-plate')).toHaveCount(0);
    await page.reload();
    await expect(lounge.titles()).toHaveText(ALL, { timeout: 30000 });
    await lounge.row('Series').click();
    await expect(lounge.titles()).toHaveText(['Slate']);
    await lounge.row('Everything').click();

    await lounge.openSettings();
    await mode(lounge, 'Normal').click();
    await expect.poll(() => kept(ADMIN)).toBe('normal');
    await lounge.root.locator('.l-back').click();
    await expect(lounge.titles()).toHaveText(ALL.slice(0, 3).reverse());
    await expect(year).toHaveAttribute('aria-pressed', 'true');
    await expect(films).toHaveAttribute('aria-checked', 'true');
    await expect(lounge.root.locator('.l-plate')).toHaveCount(3);
  });

  test('the filter of Advanced is off in Normal, and as it was when Advanced is chosen again', async ({ lounge }) => {
    const { find } = await library(),
      filter = lounge.root.locator('.l-finder').getByRole('button', { name: 'Filter' }),
      choose = async (name) => {
        // Without loading the page again, as a filter is not kept from one visit to the next.
        await lounge.root.locator('.side .foot').getByRole('button', { name: 'Settings' }).click();
        await lounge.root.getByRole('button', { name: 'Lounge settings' }).click();
        await mode(lounge, name).click();
        await lounge.root.locator('.l-back').click();
      };
    await change(find('Amber'), { Played: true });
    await lounge.open();
    await choose('Advanced');
    await filter.click();
    await lounge.root.getByRole('button', { name: /^Unwatched/ }).click();
    await expect(lounge.titles()).toHaveText(ALL.slice(1));
    await choose('Normal');
    await expect(lounge.titles()).toHaveText(ALL);
    await expect(lounge.root.locator('.bar .n')).toHaveText('4 titles');
    await expect(filter).toHaveCount(0);
    await choose('Advanced');
    await expect(lounge.titles()).toHaveText(ALL.slice(1));
    await expect(filter).toHaveClass(/ on/);
  });

  test('one can be chosen for someone else, without changing one\u2019s own', async ({ lounge }) => {
    await lounge.openSettings();
    const whose = lounge.root.getByRole('group', { name: 'Change Settings For...' });
    await whose.getByText(VIEWER.name).click();
    await expect(lounge.root.locator('.bar h1')).toHaveText('Settings for ' + VIEWER.name);
    await mode(lounge, 'Ultra Basic').click();
    await expect.poll(() => kept(VIEWER)).toBe('basic');
    expect(await kept(ADMIN)).toBe('normal');
    await whose.getByRole('button', { name: 'Me' }).click();
    await expect(mode(lounge, 'Normal')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  const OPTIONS = {
    basic: ['View'],
    normal: ['View', 'Sort by', 'Show with each title'],
    advanced: ['View', 'Sort by', 'Show with each title'],
  };

  Object.entries(MODES).forEach(([id, name], n) =>
    test.describe('in ' + name, () => {
      test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid', mode: id } });

      test('has the same as on a computer', async ({ lounge }) => {
        const { root } = lounge,
          sheet = root.locator('.l-sheet'),
          tab = (text) => root.locator('.l-tabbar button', { hasText: text }),
          foot = root.locator('.side .foot').getByRole('button');
        await lounge.open();
        await expect(lounge.titles()).toHaveText(ALL);
        await root.getByRole('button', { name: 'Options' }).tap();
        await expect(sheet.locator('h3')).toHaveText(OPTIONS[id]);
        await expect(sheet.getByRole('button', { name: 'Filter' })).toHaveCount(n > 1 ? 1 : 0);
        await sheet.getByRole('button', { name: 'Done' }).tap();
        await tab('Menu').tap();
        await expect(lounge.row('Favourites')).toBeVisible();
        await expect(foot.filter({ hasText: /Devices|Together/ })).toHaveCount(n > 1 ? 2 : 0);

        await tab('Films').tap();
        await lounge.openTitle('Moss');
        await expect(root.locator('.title .tabs .l-tab')).toHaveText(
          n ? ['Cast', 'More like this', 'Scenes', 'Extras', 'Details'] : ['Cast', 'More like this'],
        );
        await expect(root.locator('.title .panel > .acts').getByRole('button')).toHaveCount(n ? 2 : 1);
        if (n) await root.locator('.title .acts').getByRole('button', { name: 'More' }).tap();
        await expect(sheet.getByRole('button', { name: 'Play on a TV or another device' })).toHaveCount(n ? 1 : 0);
        await expect(sheet.getByRole('button', { name: 'Open in Jellyfin' })).toHaveCount(n > 1 ? 1 : 0);
        if (n) await sheet.locator('.l-dim').tap({ position: { x: 20, y: 60 } });
        await root.getByRole('button', { name: 'Back', exact: true }).tap();
        await tab('Series').tap();
        await lounge.openTitle('Slate');
        await expect(root.locator('.rail .ep')).toHaveCount(2);
        await expect(root.locator('.rail .ep .tick')).toHaveCount(n ? 2 : 0);
        await root.locator('.l-season .pick').tap();
        await expect(root.locator('.l-sheet .tick, .l-season .pop .tick')).toHaveCount(n ? 1 : 0);
      });
    }),
  );
});
