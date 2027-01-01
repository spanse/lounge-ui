// Playing on another device and watching together, with a TV that does what the server tells it, and once with a second browser.
import { devices } from '@playwright/test';
import { ADMIN, VIEWER, call, must, signIn, signedIn } from '../../../support/server.js';
import { turnOn } from '../../../support/device.js';
import { library } from '../../../support/library.js';
import { expect, test } from '../../../support/page.js';

test.use({ choices: { view: 'Grid', mode: 'advanced' } });

const TV = 'Living Room TV';
const foot = (lounge, name) => lounge.root.locator('.foot').getByRole('button', { name, exact: true });
const choose = async (lounge, name = TV) => {
  await foot(lounge, 'Play on').click();
  await lounge.root.locator('.pop .l-place-to', { hasText: name }).click();
};
const bar = (lounge) => lounge.root.locator('.l-deck-far');
const press = (lounge, name) => bar(lounge).getByRole('button', { name, exact: true }).click();
const play = async (lounge, name) => {
  await lounge.openTitle(name);
  await lounge.root.locator('.title .play').click();
};
const note = (lounge, text) => expect(lounge.root.locator('.note')).toContainText(text);
// Another mode, without loading the page again.
const change = async (lounge, mode) => {
  await foot(lounge, 'Settings').click();
  await lounge.root.getByRole('button', { name: 'Lounge settings' }).click();
  await lounge.root.getByRole('group', { name: 'Mode', exact: true }).getByRole('button', { name: mode }).click();
  await lounge.root.locator('.l-back').click();
};

let tv;
test.beforeEach(async () => {
  tv = await turnOn();
});
test.afterEach(() => tv.off());

test('what is played starts on the device that was chosen, and is controlled from here', async ({ lounge }) => {
  const { find } = await library(),
    moss = find('Moss').Id;
  await lounge.open();
  await expect(foot(lounge, 'Play on')).toHaveText('Devices');
  await choose(lounge);
  await expect(foot(lounge, 'Play on')).toHaveText(TV);
  await expect(foot(lounge, 'Play on')).toHaveClass(/ on/);
  await expect(bar(lounge)).toHaveCount(0);
  await lounge.openTitle('Moss');
  await expect(lounge.root.locator('.title .l-quiet')).toContainText('On ' + TV);
  await lounge.root.locator('.title .play').click();
  await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)On ' + TV);
  await expect.poll(() => tv.playing()).toMatchObject({ id: moss, at: 0 });
  // The page stays as it is.
  await expect(lounge.root.locator('.title')).toBeVisible();
  await expect(lounge.page.locator('.videoPlayerContainer')).toHaveCount(0);

  await press(lounge, 'Forward 30 seconds');
  await expect.poll(() => tv.playing().at).toBeGreaterThanOrEqual(30);
  await press(lounge, 'Pause');
  await expect.poll(() => tv.playing().IsPaused).toBe(true);
  await press(lounge, 'Play');
  await expect.poll(() => tv.playing().IsPaused).toBe(false);
  await bar(lounge).getByRole('slider', { name: 'Volume' }).fill('35');
  await expect.poll(() => tv.playing().VolumeLevel).toBe(35);
  await bar(lounge).getByRole('slider', { name: 'Place in the film' }).fill('200');
  await expect.poll(() => tv.playing().at).toBe(200);
  await press(lounge, 'Stop ' + TV);
  await expect.poll(() => tv.playing()).toBe(null);
  await expect(bar(lounge)).toHaveCount(0);
  // It is still where the next film starts, until this device is chosen again.
  await expect(foot(lounge, 'Play on')).toHaveText(TV);
  await choose(lounge, 'This device');
  await expect(foot(lounge, 'Play on')).toHaveText('Devices');
});

test('what a device already plays is shown, and goes on here where it was', async ({ lounge }) => {
  const { find } = await library();
  await tv.begin(find('Moss').Id);
  await lounge.open();
  await choose(lounge);
  await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)');
  await bar(lounge).getByRole('slider', { name: 'Place in the film' }).fill('120');
  await expect.poll(() => tv.playing().at).toBe(120);
  await press(lounge, 'Continue on this device');
  await expect.poll(() => tv.playing()).toBe(null);
  const video = lounge.page.locator('.videoPlayerContainer video');
  await expect.poll(() => video.evaluate((v) => v.currentTime), { timeout: 30000 }).toBeGreaterThan(119);
  await expect(lounge.root.locator('.l-deck-far')).toHaveCount(0);
});

test('its subtitles and audio are chosen from here', async ({ lounge, page }) => {
  const stream = (Type, Index, DisplayTitle) => ({ Type, Index, DisplayTitle }),
    tracks = bar(lounge).getByRole('button', { name: 'Subtitles and audio' }),
    menu = bar(lounge).getByRole('group', { name: 'Subtitles and audio' });
  let streams = [];
  // The films of the demo library have neither.
  await page.route(/\/Sessions\?/, async (route) => {
    const response = await route.fetch(),
      json = await response.json();
    for (const s of json) if (s.NowPlayingItem) s.NowPlayingItem.MediaStreams = streams;
    await route.fulfill({ response, json });
  });
  await tv.begin((await library()).find('Moss').Id);
  await lounge.open();
  await choose(lounge);
  await expect(tracks).toBeDisabled();
  streams = [stream('Video', 0, '4K'), stream('Audio', 1, 'English'), stream('Audio', 2, 'French'), stream('Subtitle', 3, 'Dutch')];
  await expect(tracks).toBeEnabled();
  await tracks.click();
  await expect(menu.getByRole('button')).toHaveText(['Off', 'Dutch', 'English', 'French']);
  await menu.getByRole('button', { name: 'Dutch' }).click();
  await expect.poll(() => tv.state.SubtitleStreamIndex).toBe(3);
  await expect(menu).toHaveCount(0);
  await tracks.click();
  await expect(menu.getByRole('button', { name: 'Dutch' })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: 'French' }).click();
  await expect.poll(() => tv.last('GeneralCommand')).toMatchObject({ Name: 'SetAudioStreamIndex', Arguments: { Index: '2' } });
});

test('with a slow TV, the bar shows what was pressed straight away, and stays between two episodes', async ({ lounge, page }) => {
  const { episodes } = await library(),
    slow = await turnOn({ name: 'Old TV', slow: 1300 }),
    what = bar(lounge).locator('.l-what'),
    pause = bar(lounge).getByRole('button', { name: 'Pause', exact: true });
  await slow.begin(...episodes.map((e) => e.Id));
  await lounge.open();
  await choose(lounge, 'Old TV');
  await expect(what).toContainText('S1 E1On Old TV');
  await page.evaluate(() => {
    window.changes = [];
    const look = () => {
      const deck = document.querySelector('.l-deck-far'),
        now = deck ? deck.querySelector('.l-what b').textContent + ' ' + deck.querySelector('.l-main').getAttribute('aria-label') : 'gone';
      if (now !== window.changes.at(-1)) window.changes.push(now);
      requestAnimationFrame(look);
    };
    look();
  });
  await pause.click();
  await expect.poll(() => slow.playing().IsPaused).toBe(true);
  await press(lounge, 'Play');
  await expect.poll(() => slow.playing().IsPaused).toBe(false);
  await press(lounge, 'Next');
  await expect(what).toContainText('S1 E2');
  // Nothing comes after it.
  await expect(bar(lounge).getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await press(lounge, 'Stop Old TV');
  await expect.poll(() => slow.playing()).toBe(null);
  await expect(bar(lounge)).toHaveCount(0);
  const [one, two] = ['Slate  \u00b7  S1 E1', 'Slate  \u00b7  S1 E2'];
  expect(await page.evaluate(() => window.changes)).toEqual([one + ' Pause', one + ' Play', one + ' Pause', two + ' Pause', 'gone']);
  await slow.off();
});

test('the device is kept when the page is loaded again, and let go when it is turned off', async ({ lounge }) => {
  const { find } = await library();
  await tv.begin(find('Moss').Id);
  await lounge.open();
  await choose(lounge);
  await lounge.page.reload();
  await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)');
  await expect(foot(lounge, 'Play on')).toHaveText(TV);
  await tv.off();
  await note(lounge, TV + ' is no longer there. Lounge plays on this device again.');
  await expect(bar(lounge)).toHaveCount(0);
  await expect(foot(lounge, 'Play on')).toHaveText('Devices');
});

test('the list keeps places for what is turned on later, and says so when there is nothing', async ({ lounge }) => {
  await tv.off();
  await lounge.open();
  await foot(lounge, 'Play on').click();
  const pop = lounge.root.locator('.foot .pop');
  await expect(pop.locator('.l-free').first()).toHaveText('Open Jellyfin on your TV or phone, and it is listed here.');
  const tall = () => pop.evaluate((el) => el.offsetHeight),
    before = await tall();
  tv = await turnOn();
  await expect(pop.locator('button', { hasText: TV })).toBeVisible();
  expect(await tall()).toBe(before);
  // One that goes keeps its place, and can no longer be chosen.
  await tv.off();
  await expect(pop.locator('button', { hasText: TV })).toBeDisabled();
  await expect(pop.locator('button', { hasText: TV })).toContainText('No longer there');
});

test('what someone else watches is only replaced after a question', async ({ lounge }) => {
  const { find } = await library(),
    theirs = await turnOn({ who: VIEWER, name: 'Kitchen' });
  await theirs.begin(find('Moss').Id);
  await lounge.open();
  await choose(lounge, 'Kitchen');
  const pop = lounge.root.locator('.foot .pop');
  await expect(pop).toContainText('viewer is watching Moss (2022) on Kitchen. What you play there takes its place.');
  await pop.getByRole('button', { name: 'Choose another device' }).click();
  await expect(pop.locator('.l-place-to', { hasText: 'Kitchen' })).toBeVisible();
  await expect(foot(lounge, 'Play on')).toHaveText('Devices');
  await pop.locator('.l-place-to', { hasText: 'Kitchen' }).click();
  await pop.getByRole('button', { name: 'Use Kitchen' }).click();
  await expect(foot(lounge, 'Play on')).toHaveText('Kitchen');
  await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)');
  await theirs.off();
});

test('Jellyfin\u2019s own player can still be given to a device, and Lounge says so instead of that nothing started', async ({
  lounge,
}) => {
  await lounge.open();
  await foot(lounge, 'Play on').click();
  await lounge.root.locator('.pop .l-place-to', { hasText: 'Google Cast' }).click();
  await lounge.page.locator('.MuiMenu-root li, .actionSheetMenuItem', { hasText: TV }).click();
  await play(lounge, 'Moss');
  await expect.poll(() => (tv.playing() || {}).at).toBe(0);
  await note(lounge, 'Playing on ' + TV + '.');
  await expect(lounge.root.locator('.title')).toBeVisible();
});

test('another browser plays it as it was asked to', async ({ lounge, browser }) => {
  test.setTimeout(90000);
  const context = await browser.newContext({ storageState: signedIn(VIEWER) }),
    other = await context.newPage();
  await other.goto('/web/#/home');
  await lounge.open();
  await foot(lounge, 'Play on').click();
  await lounge.root.locator('.pop .l-place-to', { hasText: VIEWER.name }).click();
  await play(lounge, 'Moss');
  const video = other.locator('.videoPlayerContainer video');
  await expect.poll(() => video.evaluate((v) => v.currentTime), { timeout: 30000 }).toBeGreaterThan(0.5);
  await press(lounge, 'Pause');
  await expect.poll(() => video.evaluate((v) => v.paused)).toBe(true);
  await press(lounge, 'Forward 30 seconds');
  await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(30);
  await press(lounge, 'Stop Chrome');
  await expect(video).toHaveCount(0);
  await context.close();
});

test('without Advanced, the device goes on with what it plays, and the next film starts here', async ({ lounge, page }) => {
  const { find } = await library();
  await lounge.open();
  await choose(lounge);
  await play(lounge, 'Moss');
  await expect.poll(() => tv.playing()).toMatchObject({ id: find('Moss').Id });
  await change(lounge, 'Normal');
  await note(lounge, 'What you play now starts on this device. Devices is only in Advanced.');
  await expect(foot(lounge, 'Play on')).toHaveCount(0);
  await expect(foot(lounge, 'Watch together')).toHaveCount(0);
  await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)On ' + TV);
  await lounge.row('Everything').click();
  await lounge.openTitle('Amber');
  await expect(lounge.root.locator('.title .l-quiet')).not.toContainText(TV);
  await lounge.root.locator('.title .play').click();
  await expect
    .poll(() => page.locator('.videoPlayerContainer video').evaluate((v) => v.currentTime), { timeout: 30000 })
    .toBeGreaterThan(0);
  expect(tv.playing()).toMatchObject({ id: find('Moss').Id });
});

test.describe('from the page of a film', () => {
  // This does not take Advanced.
  test.use({ choices: { view: 'Grid' } });
  const cast = (lounge) => lounge.root.locator('.title').getByRole('button', { name: 'Play on a TV or another device' });

  test('a device gets that film, whatever it plays already, and everything after it starts here again', async ({ lounge, page }) => {
    const { find } = await library(),
      theirs = await turnOn({ who: VIEWER, name: 'Kitchen' });
    await theirs.begin(find('Amber').Id);
    await lounge.open();
    await expect(foot(lounge, 'Settings')).toBeVisible();
    await expect(foot(lounge, 'Play on')).toHaveCount(0);
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .acts').getByRole('button', { name: 'More...' }).click();
    await cast(lounge).click();
    // Only other devices, as Play is for this one.
    await expect(lounge.root.locator('.title .pop .l-place-to', { hasText: 'This device' })).toHaveCount(0);
    await lounge.root.locator('.title .pop .l-place-to', { hasText: 'Kitchen' }).click();
    await lounge.root.getByRole('button', { name: 'Use Kitchen' }).click();
    await expect.poll(() => theirs.playing()).toMatchObject({ id: find('Moss').Id });
    await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)On Kitchen');
    await expect(page.locator('.videoPlayerContainer')).toHaveCount(0);
    // The page is loaded again while it is on.
    await page.reload();
    await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)On Kitchen');
    await press(lounge, 'Stop Kitchen');
    await expect(bar(lounge)).toHaveCount(0);
    await expect.poll(() => theirs.playing()).toBe(null);
    await play(lounge, 'Moss');
    await expect
      .poll(() => page.locator('.videoPlayerContainer video').evaluate((v) => v.currentTime), { timeout: 30000 })
      .toBeGreaterThan(0);
    expect(theirs.playing()).toBe(null);
    await theirs.off();
  });
});

test.describe('on a phone', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid', mode: 'advanced' } });

  test('the list has its size before the devices are in it, and the phone is a remote control', async ({ lounge, page }) => {
    let answer;
    const asked = new Promise((done) => (answer = done)),
      { find } = await library();
    await page.route(/\/Sessions\?/, async (route) => {
      await asked;
      await route.continue();
    });
    await lounge.open();
    await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).tap();
    await foot(lounge, 'Play on').tap();
    const sheet = lounge.root.locator('.l-sheet'),
      tall = () => sheet.locator('.pop').evaluate((el) => el.offsetHeight);
    await expect(sheet.locator('p.l-place-to')).toHaveCount(3);
    const before = await tall();
    answer();
    await expect(sheet.getByRole('button', { name: TV })).toBeVisible();
    expect(await tall()).toBe(before);
    await sheet.getByRole('button', { name: TV }).tap();
    await expect(sheet).toHaveCount(0);
    await lounge.root.locator('.l-tabbar button', { hasText: 'Films' }).tap();
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .play').tap();
    await expect.poll(() => tv.playing()).toMatchObject({ id: find('Moss').Id });
    // The bar has one button. The others are behind what it shows.
    await expect(bar(lounge).locator('.l-buttons button')).toHaveCount(1);
    await bar(lounge).locator('.l-what').tap();
    await expect(sheet.locator('.l-far-name')).toHaveText('Moss (2022)');
    await sheet.getByRole('button', { name: 'Forward 30 seconds' }).tap();
    await expect.poll(() => tv.playing().at).toBeGreaterThanOrEqual(30);
    await sheet.getByRole('button', { name: 'Pause' }).tap();
    await expect.poll(() => tv.playing().IsPaused).toBe(true);
    await sheet.getByRole('button', { name: 'Stop' }).tap();
    await expect.poll(() => tv.playing()).toBe(null);
    await expect(bar(lounge)).toHaveCount(0);
  });
});

test.describe('on a phone, from the page of a film', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { 'phone-view': 'Grid' } });

  test('a TV is chosen in the same menu as everything else for it', async ({ lounge }) => {
    const { find } = await library(),
      sheet = lounge.root.locator('.l-sheet');
    await lounge.open();
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .acts').getByRole('button', { name: 'More' }).tap();
    await sheet.getByRole('button', { name: 'Play on a TV or another device' }).tap();
    await sheet.getByRole('button', { name: TV }).tap();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => tv.playing()).toMatchObject({ id: find('Moss').Id });
    await expect(bar(lounge).locator('.l-what')).toContainText('Moss (2022)');
  });
});

test.describe('groups', () => {
  const group = async (who, path, body) => must('/SyncPlay/' + path, { token: (await signIn(who)).token, method: 'POST', body });
  test.afterEach(async () => {
    for (const who of [ADMIN, VIEWER]) await call('/SyncPlay/Leave', { token: (await signIn(who)).token, method: 'POST' });
  });

  test('one can be opened and left, and says who is in it', async ({ lounge }) => {
    await lounge.open();
    await expect(foot(lounge, 'Watch together')).toHaveText('Together');
    await foot(lounge, 'Watch together').click();
    const pop = lounge.root.locator('.foot .pop');
    await expect(pop.locator('.l-free')).toHaveText('No group is open now.');
    await pop.getByRole('button', { name: 'Open a group' }).click();
    await expect(foot(lounge, 'Watch together')).toHaveText('1 person');
    await expect(foot(lounge, 'Watch together')).toHaveClass(/ on/);
    const { token } = await signIn(VIEWER),
      [{ GroupId, GroupName }] = await must('/SyncPlay/List', { token });
    expect(GroupName).toBe('admin\u2019s group');
    await group(VIEWER, 'Join', { GroupId });
    await expect(foot(lounge, 'Watch together')).toHaveText('2 people');
    await lounge.openTitle('Moss');
    await expect(lounge.root.locator('.title .l-quiet')).toContainText('For 2 people');
    await foot(lounge, 'Watch together').click();
    await expect(pop).toContainText('admin and viewer');
    await pop.getByRole('button', { name: 'Leave the group' }).click();
    await expect(foot(lounge, 'Watch together')).toHaveText('Together');
    await note(lounge, 'You left admin\u2019s group.');
  });

  test('one is left with Advanced', async ({ lounge }) => {
    await lounge.open();
    await foot(lounge, 'Watch together').click();
    await lounge.root.getByRole('button', { name: 'Open a group' }).click();
    await expect(foot(lounge, 'Watch together')).toHaveText('1 person');
    await change(lounge, 'Ultra Basic');
    await note(lounge, 'You left admin\u2019s group. Together is only in Advanced.');
    await expect.poll(async () => must('/SyncPlay/List', { token: (await signIn(ADMIN)).token })).toEqual([]);
  });

  test('joining one brings Play back to this device', async ({ lounge }) => {
    await group(VIEWER, 'New', { GroupName: 'Film night' });
    await lounge.open();
    await choose(lounge);
    await foot(lounge, 'Watch together').click();
    await lounge.root.locator('.pop button', { hasText: 'Join Film night' }).click();
    await expect(foot(lounge, 'Watch together')).toHaveText('2 people');
    await expect(foot(lounge, 'Play on')).toHaveText('Devices');
    // And the other way round, as a device cannot follow a group for someone else.
    await choose(lounge);
    await expect(foot(lounge, 'Watch together')).toHaveText('Together');
    await expect(foot(lounge, 'Play on')).toHaveText(TV);
  });

  test('is only offered to who may use it', async ({ lounge }) => {
    const { token, id } = await signIn(ADMIN),
      { Policy } = await must('/Users/' + id, { token }),
      allow = (SyncPlayAccess) => must(`/Users/${id}/Policy`, { token, method: 'POST', body: { ...Policy, SyncPlayAccess } });
    try {
      await allow('JoinGroups');
      await lounge.open();
      await foot(lounge, 'Watch together').click();
      await expect(lounge.root.locator('.pop .l-free')).toHaveText('No group is open now.');
      await expect(lounge.root.getByRole('button', { name: 'Open a group' })).toHaveCount(0);
      await allow('None');
      await lounge.page.reload();
      await expect(foot(lounge, 'Play on')).toBeVisible();
      await expect(foot(lounge, 'Watch together')).toHaveCount(0);
    } finally {
      await allow(Policy.SyncPlayAccess);
    }
  });
});
