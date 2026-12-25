// TV Channels: the guide, joining a channel, and what is remembered of it.
import { data } from '../../../support/library.js';
import { ADMIN, VIEWER, call, inContainer, must, signIn, until } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';

test.use({ choices: { view: 'Grid' } });
const NAMES = ['Aspen', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir', 'Ginkgo', 'Hazel'],
  FOLDER = '/Library/VirtualFolders?name=Channels';
const guide = async (who) => (await must('/Lounge/Channels?offset=0', { token: (await signIn(who)).token })).Channels;
const watched = async (id) => {
  const { PlaybackPositionTicks, PlayCount, Played, LastPlayedDate } = await data({ Id: id });
  return { PlaybackPositionTicks, PlayCount, Played, LastPlayedDate };
};

// A library of its own that is long enough for a channel, and gone again afterwards: other tests count what there is.
test.beforeAll(async () => {
  test.setTimeout(180000);
  inContainer(
    'sh',
    '-ec',
    `mkdir -p /media/Channels; cd /media/Channels
     /usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -y -f lavfi -i color=teal:s=64x36:d=3900:r=1 -c:v libvpx -deadline realtime -cpu-used 16 -g 10 /media/long.webm
     for n in ${NAMES.join(' ')}; do mkdir -p "$n (2001)"; ln -f /media/long.webm "$n (2001)/$n (2001).webm"; done`,
  );
  const { token } = await signIn(ADMIN);
  await must(FOLDER + '&collectionType=movies&paths=/media/Channels&refreshLibrary=true', {
    token,
    method: 'POST',
    body: { LibraryOptions: { EnableInternetProviders: false, TypeOptions: [{ Type: 'Movie', MetadataFetchers: [], ImageFetchers: [] }] } },
  });
  await until('the channels', async () => (await guide(ADMIN)).length > 0);
});
test.afterAll(async () => {
  const { token } = await signIn(ADMIN);
  await must(FOLDER + '&refreshLibrary=true', { token, method: 'DELETE' });
  inContainer('rm', '-rf', '/media/Channels', '/media/long.webm');
  await until('the library', async () => (await call('/Items/Counts', { token })).data.MovieCount === 3);
});

const openGuide = async (lounge) => {
  await lounge.open();
  await lounge.row('TV Channels').click();
  await expect(lounge.root.locator('.l-cell').first()).toBeVisible();
};
const video = (page) => page.locator('.videoPlayerContainer video');
const reached = (page) => video(page).evaluate((v) => v.currentTime);
// Which of the player's controls can be seen.
const controls = (page) =>
  page
    .locator('.osdHeader button, #videoOsdPage button, #videoOsdPage input')
    .evaluateAll((all) =>
      all.filter((el) => el.getClientRects().length).map((el) => el.className.match(/buttonMute|osdVolumeSlider|btn\w+/)?.[0] || 'back'),
    );
const LONG = { timeout: 30000 };

test('is the same for everyone, without gaps', async () => {
  const mine = await guide(ADMIN),
    theirs = await guide(VIEWER);
  expect(mine.map((c) => c.Name)).toContain('Movie Channel');
  expect(theirs).toEqual(mine);
  for (const { Programs } of mine) Programs.slice(1).forEach((p, i) => expect(p.Start).toBe(Programs[i].End));
});

test('has something on from where the guide starts, and two weeks planned by the daily task', async () => {
  const half = Math.floor(Date.now() / 1800000) * 1800000;
  for (const { Programs } of await guide(ADMIN)) expect(Programs[0].Start).toBeLessThanOrEqual(half);
  const { token } = await signIn(ADMIN),
    task = async () => (await must('/ScheduledTasks', { token })).find((t) => t.Key === 'LoungePlanChannels');
  expect((await task()).Triggers.map((t) => t.Type)).toContain('DailyTrigger');
  await must('/ScheduledTasks/Running/' + (await task()).Id, { token, method: 'POST' });
  await until('the task', async () => (await task()).State === 'Idle');
  const { Plans } = JSON.parse(inContainer('cat', '/config/data/lounge-channels/schedule.json'));
  for (const { Slots } of Object.values(Plans)) expect(Slots[Slots.length - 1].End).toBeGreaterThan(Date.now() + 15 * 86400000);
});

test('leaves out what an account may not see', async () => {
  const { token } = await signIn(ADMIN),
    viewer = (await must('/Users', { token })).find((u) => u.Name === VIEWER.name),
    policy = (change) => must(`/Users/${viewer.Id}/Policy`, { token, method: 'POST', body: { ...viewer.Policy, ...change } });
  await policy({ EnableAllFolders: false, EnabledFolders: [] });
  try {
    const them = await signIn(VIEWER);
    expect((await must('/Lounge/Channels?offset=0', { token: them.token })).Channels).toEqual([]);
    expect((await call('/Lounge/Channels/films/Join', { token: them.token, method: 'POST' })).status).toBe(404);
  } finally {
    await must(`/Users/${viewer.Id}/Policy`, { token: (await signIn(ADMIN)).token, method: 'POST', body: viewer.Policy });
  }
});

test('needs an account', async () => {
  expect((await call('/Lounge/Channels')).status).toBe(401);
  expect((await call('/Lounge/Channels/films/Join', { method: 'POST' })).status).toBe(401);
});

test('shows what is on, and what comes later', async ({ lounge }) => {
  await openGuide(lounge);
  const { root, page } = lounge,
    watch = root.locator('.l-program .play');
  await expect(watch).toHaveText('Watch channel');
  await expect(root.locator('.l-when b')).toHaveText('On now');
  await page.keyboard.press('ArrowRight');
  await expect(watch).toBeDisabled();
  await expect(watch).toContainText('Starts at');
  const later = root.getByRole('button', { name: 'Later' }),
    earlier = root.getByRole('button', { name: 'Earlier' });
  await expect(earlier).toBeDisabled();
  const before = await root.locator('.l-hours span').first().textContent();
  await later.click();
  await expect(root.locator('.l-hours span').first()).not.toHaveText(before);
  await earlier.click();
  await expect(root.locator('.l-hours span').first()).toHaveText(before);
  await expect(root.locator('.l-program .acts button')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(root.locator('.l-guide')).toHaveCount(0);
});

test('joins what is on where it is now, goes on to what follows, and forgets it', async ({ lounge }) => {
  await openGuide(lounge);
  const { page, root } = lounge,
    channel = (await guide(ADMIN)).find((c) => c.Key === 'films'),
    now = Date.now(),
    on = channel.Programs.findIndex((p) => p.Start <= now && p.End > now),
    { Item, Start } = channel.Programs[on],
    before = await watched(Item);
  await root.locator('[data-key=films] .l-on').click();
  await root.locator('.l-program .play').click();
  await expect.poll(() => reached(page), LONG).toBeGreaterThan((now - Start) / 1000 - 15);
  expect(await video(page).evaluate((v) => v.currentTime)).toBeLessThan((Date.now() - Start) / 1000 + 15);
  const { token } = await signIn(ADMIN),
    session = async () => (await must('/Sessions', { token })).find((s) => s.NowPlayingItem);
  await expect.poll(async () => (await session())?.NowPlayingItem.Id.replace(/-/g, '')).toBe(Item.replace(/-/g, ''));
  await must(`/Sessions/${(await session()).Id}/Playing/NextTrack`, { token, method: 'POST' });
  await expect
    .poll(async () => (await session())?.NowPlayingItem.Id.replace(/-/g, ''))
    .toBe(channel.Programs[on + 1].Item.replace(/-/g, ''));
  await expect(page.locator('html.lounge-channel')).toBeAttached();
  await page.goBack();
  await expect(root.locator('.l-guide')).toBeVisible();
  await expect.poll(async () => await session()).toBeFalsy();
  expect(await watched(Item)).toEqual(before);
  expect((await watched(channel.Programs[on + 1].Item)).PlaybackPositionTicks).toBe(0);
});

test('has only the volume and the way back over a channel, and nothing stops it by accident', async ({ lounge }) => {
  await openGuide(lounge);
  const { page, root } = lounge,
    back = page.locator('.osdHeader .l-named-button:visible', { hasText: 'Return to Program Guide (Back)' }),
    paused = () => video(page).evaluate((v) => v.paused);
  await root.locator('.l-program .play').click();
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
  await page.mouse.move(400, 300);
  await page.mouse.move(460, 340);
  await expect(back).toBeVisible();
  await expect.poll(async () => (await controls(page)).sort()).toEqual(['back', 'buttonMute', 'osdVolumeSlider']);
  // Neither a click on the picture nor a key pauses it or moves it.
  const at = await reached(page);
  await page.mouse.click(400, 300);
  for (const key of ['Space', 'k', 'ArrowRight', 'End', '0']) await page.keyboard.press(key);
  // eslint-disable-next-line playwright/no-wait-for-timeout -- Jellyfin waits a moment for a second click before it pauses
  await page.waitForTimeout(700);
  expect(await paused()).toBe(false);
  expect(Math.abs((await reached(page)) - at)).toBeLessThan(10);
  await page.keyboard.press('m');
  await expect.poll(() => video(page).evaluate((v) => v.muted)).toBe(true);
  await page.keyboard.press('m');
  // Something else can pause it. Then there is a button to go on.
  await video(page).evaluate((v) => v.pause());
  await page.mouse.move(400, 300);
  await page.mouse.move(500, 350);
  await page.locator('.btnPause').click();
  await expect.poll(paused).toBe(false);
  await expect(page.locator('.btnPause')).toBeHidden();
  await page.mouse.move(400, 300);
  await page.mouse.move(460, 340);
  await back.click();
  await expect(root.locator('.l-guide')).toBeVisible();
});

test('counts what is played from the library as watched, with all controls, also right after a channel', async ({ lounge }) => {
  await openGuide(lounge);
  const { page, root } = lounge;
  await root.locator('.l-program .play').click();
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
  await expect(page.locator('html.lounge-channel')).toBeAttached();
  await page.goBack();
  await expect(video(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await lounge.openTitle('Aspen');
  await root.locator('.title .acts .play').first().click();
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
  await expect(page.locator('html.lounge-player:not(.lounge-channel)')).toBeAttached();
  expect(await video(page).evaluate((v) => v.currentTime)).toBeLessThan(60);
  await video(page).evaluate((v) => (v.currentTime = 1200));
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(1200);
  await page.goBack();
  await expect(lounge.row('Continue watching').locator('.n')).toHaveText('1');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
  test('has a list of what is on, and fits', async ({ lounge }) => {
    await lounge.open();
    const { root } = lounge;
    await root.locator('.l-tabbar button', { hasText: 'Menu' }).click();
    await lounge.row('TV Channels').click();
    await expect(root.locator('.l-card-row').first()).toBeVisible();
    await root.locator('.l-card-row').last().click();
    await expect(root.locator('.l-card-row').last()).toHaveAttribute('aria-pressed', 'true');
    const wide = await root.locator('.l-program .acts button, .l-times button, .l-card-row').evaluateAll((all) =>
      all.every((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.height >= 40;
      }),
    );
    expect(wide).toBe(true);
    // Over a channel, the way back has its whole name, and there is a button for the sound.
    const { page } = lounge;
    await root.locator('.l-program .play').click();
    await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
    const back = page.locator('.osdHeader .l-named-button:visible', { hasText: 'Return to Program Guide (Back)' });
    // The controls show at first, and a tap brings them back.
    if (!(await back.isVisible())) await page.touchscreen.tap(195, 400);
    await expect(back).toBeVisible();
    expect((await controls(page)).sort()).toEqual(['back', 'buttonMute']);
    expect(await back.evaluate((el) => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});
