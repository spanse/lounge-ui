// TV Channels: the guide, joining a channel, and what is remembered of it.
import { turnOn } from '../../../support/device.js';
import { data } from '../../../support/library.js';
import { ADMIN, VIEWER, call, inContainer, must, scanned, signIn, until } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';

const LONG = { timeout: 30000 };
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
  // Half of them can be heard in English, and the others only read. demo.sh made both.
  inContainer(
    'sh',
    '-ec',
    `i=0
     for n in ${NAMES.join(' ')}; do
       i=$((i + 1)); [ $((i % 2)) = 1 ] && from=heard || from=read
       mkdir -p "/media/Channels/$n (2001)"; ln -f /media/made/$from.webm "/media/Channels/$n (2001)/$n (2001).webm"
     done`,
  );
  const { token } = await signIn(ADMIN);
  await must(FOLDER + '&collectionType=movies&paths=/media/Channels&refreshLibrary=true', {
    token,
    method: 'POST',
    body: { LibraryOptions: { EnableInternetProviders: false, TypeOptions: [{ Type: 'Movie', MetadataFetchers: [], ImageFetchers: [] }] } },
  });
  await until('the channels', async () => (await guide(ADMIN)).length > 0);
  // Until then, Jellyfin can have two copies of a film in memory, each with its own idea of what was watched.
  await scanned(token);
});
test.afterAll(async () => {
  const { token } = await signIn(ADMIN);
  await must(FOLDER + '&refreshLibrary=true', { token, method: 'DELETE' });
  inContainer('rm', '-rf', '/media/Channels');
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
// The audio and subtitles that a film should start with. Heard: Japanese, English, and then subtitles. Read: Japanese, French subtitles
// and English ones. The films of the other tests have neither.
const tracksFor = (name) => {
  const at = NAMES.indexOf(name.split(' ')[0]);
  return at < 0 ? ',-1' : at % 2 === 0 ? '2,-1' : '1,3';
};
// Each of these signs in by itself, as that ends the sign-in before it.
const session = async () => {
  const { token } = await signIn(ADMIN);
  return (await must('/Sessions', { token })).find((s) => s.NowPlayingItem);
};
// What plays now. Between two programs that is nothing for a moment.
const playing = async () => {
  let now;
  await expect.poll(async () => !!(now = await session()), LONG).toBe(true);
  return now;
};
const tracks = async () => {
  const { PlayState } = await playing();
  return [PlayState.AudioStreamIndex, PlayState.SubtitleStreamIndex ?? -1].join();
};
// Jellyfin can load a film again for its audio. Until that is done, nothing else can be asked of it.
const settled = async (page) => {
  await expect.poll(async () => (await tracks()) === tracksFor((await playing()).NowPlayingItem.Name), LONG).toBe(true);
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
};
const next = async () => {
  const { Id, NowPlayingItem } = await playing(),
    { token } = await signIn(ADMIN);
  await must(`/Sessions/${Id}/Playing/NextTrack`, { token, method: 'POST' });
  await expect.poll(async () => (await playing()).NowPlayingItem.Id, LONG).not.toBe(NowPlayingItem.Id);
};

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

test('is left out of the menu when there is nothing to make channels of', async ({ page, lounge }) => {
  await page.route(/\/Items\?.*IncludeItemTypes=Movie(,|%2C)Series(&|$)/i, (route) =>
    route.fulfill({ json: { Items: [], TotalRecordCount: 0 } }),
  );
  await lounge.open();
  await expect(lounge.row('Radio Player')).toBeVisible();
  await expect(lounge.row('TV Channels')).toHaveCount(0);
  await expect(lounge.root.locator('.side .row.big', { hasText: 'Films' })).toHaveCount(0);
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
  await expect(root.locator('.l-program .acts button')).toHaveCount(2); // and the reminder
  // The name of a channel leads to what is on there now, also from another time.
  await expect(root.locator('.l-line')).toHaveCount(1);
  await later.click();
  await later.click();
  await expect(root.locator('.l-line')).toHaveCount(0);
  const channel = root.locator('.l-channel').last();
  await channel.locator('.l-station').click();
  await expect(channel.locator('.l-cell.l-on')).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('.l-hours span').first()).toHaveText(before);
  await expect(watch).toBeEnabled();
  // It is at what is on now again when it is opened another time.
  await page.keyboard.press('ArrowRight');
  await later.click();
  await expect(root.locator('.l-hours span').first()).not.toHaveText(before);
  await page.keyboard.press('Escape');
  await expect(root.locator('.l-guide')).toHaveCount(0);
  await lounge.row('TV Channels').click();
  await expect(root.locator('.l-hours span').first()).toHaveText(before);
  await expect(channel.locator('.l-cell.l-on')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(root.locator('.l-guide')).toHaveCount(0);
});

test('draws the programs right below their times, with one scroll bar for both', async ({ lounge }) => {
  await openGuide(lounge);
  const seen = await lounge.root.locator('.l-guide').evaluate((guide) => {
    const sides = (el) => {
      const { left, right } = el.getBoundingClientRect();
      return [Math.round(left), Math.round(right)];
    };
    return {
      times: sides(guide.querySelector('.l-hours .l-track')),
      programs: sides(guide.querySelector('.l-lane .l-track')),
      line: sides(guide.querySelector('.l-over .l-track')),
      scrolls: [...guide.querySelectorAll('*')]
        .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY))
        .map((el) => el.className),
    };
  });
  expect(seen).toEqual({ times: seen.times, programs: seen.times, line: seen.times, scrolls: [] });
});

test.describe('with all movement', () => {
  test.use({ choices: { view: 'Grid', motion: 'Full' } });
  test('slides to another time in one movement, in which nothing changes its size', async ({ lounge }) => {
    await openGuide(lounge);
    const { page, root } = lounge;
    const hours = await root.locator('.l-hours span').count();
    // Looks at every frame while the buttons are pressed.
    const during = async (...names) => {
      await page.evaluate(() => {
        const guide = document.querySelector('#lounge .l-guide'),
          seen = (window.slid = { places: [], widths: {}, over: 0 });
        const look = () => {
          if (window.slid !== seen) return;
          seen.places.push(Math.round(new DOMMatrix(getComputedStyle(guide.querySelector('.l-lane .l-track')).transform).m41));
          // A scroll bar at the bottom would come and go.
          seen.over = Math.max(seen.over, guide.scrollWidth - guide.clientWidth);
          guide.querySelectorAll('.l-channel').forEach((row) =>
            row.querySelectorAll('.l-cell').forEach((cell) => {
              const key = row.dataset.key + cell.getAttribute('aria-label');
              (seen.widths[key] = seen.widths[key] || new Set()).add(cell.offsetWidth);
            }),
          );
          requestAnimationFrame(look);
        };
        look();
      });
      for (const name of names) {
        await root.getByRole('button', { name, exact: true }).click();
        // eslint-disable-next-line playwright/no-wait-for-timeout -- the next one comes halfway
        await page.waitForTimeout(names.length > 1 ? 150 : 0);
      }
      // eslint-disable-next-line playwright/no-wait-for-timeout -- for as long as it moves, and a little more
      await page.waitForTimeout(1200);
      return page.evaluate(() => {
        const { places, widths, over } = window.slid;
        window.slid = null;
        return { places, over, sizes: Math.max(...Object.values(widths).map((w) => w.size)) };
      });
    };
    // It is put where it was, and goes back from there: that is one way and then the other.
    const ways = (places) =>
      places
        .slice(1)
        .map((x, i) => Math.sign(x - places[i]))
        .filter(Boolean)
        .filter((x, i, all) => x !== all[i - 1]);
    const once = await during('Later');
    // A slow machine draws few of the places on the way: there is at least one between the first and the last.
    expect(new Set(once.places).size).toBeGreaterThan(2);
    expect(once.places.at(-1)).toBe(0);
    expect({ sizes: once.sizes, over: once.over }).toEqual({ sizes: 1, over: 0 });
    // Pressed again on the way, it goes on from where it is.
    const often = await during('Later', 'Later', 'Now');
    expect(often.places.at(-1)).toBe(0);
    expect({ sizes: often.sizes, over: often.over }).toEqual({ sizes: 1, over: 0 });
    expect(ways(once.places)).toHaveLength(2);
    // Only what can be seen is left.
    await expect(root.locator('.l-hours span')).toHaveCount(hours);
  });
});

test('shows what was chosen for a few seconds in the preview, without counting it', async ({ lounge }) => {
  await openGuide(lounge);
  const { root, page } = lounge,
    moving = root.locator('.l-still-picture video:not(.wait)'),
    item = (await guide(ADMIN))[0].Programs.find((p) => p.End > Date.now()).Item,
    before = await watched(item),
    encoders = () =>
      Number(inContainer('sh', '-c', 'cat /proc/[0-9]*/cmdline 2>/dev/null | tr "\\0" " " | grep -o "webm [-]live 1" | wc -l'));
  await root.locator('.l-station').first().click();
  await expect(moving).toBeVisible(LONG);
  expect(await moving.evaluate((v) => v.muted)).toBe(true);
  await expect.poll(() => moving.evaluate((v) => v.currentTime), LONG).toBeGreaterThan(1);
  expect(await session()).toBeUndefined();
  expect(await watched(item)).toEqual(before);
  // The server stops making it once something else is chosen.
  await page.keyboard.press('ArrowRight');
  await expect(root.locator('.l-still-picture video')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect.poll(encoders, LONG).toBe(0);
  const { token } = await signIn(VIEWER);
  expect((await call('/Lounge/Channels/Preview/' + item.replace(/^./, (c) => (c === '0' ? '1' : '0')), { token })).status).toBe(404);
});

test('joins what is on where it is now, goes on to what follows, and forgets it', async ({ lounge }) => {
  await openGuide(lounge);
  const { page, root } = lounge,
    channel = (await guide(ADMIN)).find((c) => c.Key === 'films'),
    now = Date.now(),
    on = channel.Programs.findIndex((p) => p.Start <= now && p.End > now),
    { Item, Start } = channel.Programs[on],
    before = await watched(Item);
  await root.locator('[data-key=films] .l-on .l-says').click();
  await root.locator('.l-program .play').click();
  await expect.poll(() => reached(page), LONG).toBeGreaterThan((now - Start) / 1000 - 15);
  expect(await video(page).evaluate((v) => v.currentTime)).toBeLessThan((Date.now() - Start) / 1000 + 15);
  await expect.poll(async () => (await session())?.NowPlayingItem.Id.replace(/-/g, '')).toBe(Item.replace(/-/g, ''));
  await settled(page);
  await next();
  await expect
    .poll(async () => (await session())?.NowPlayingItem.Id.replace(/-/g, ''))
    .toBe(channel.Programs[on + 1].Item.replace(/-/g, ''));
  await expect(page.locator('html.lounge-channel')).toBeAttached();
  await settled(page);
  await page.goBack();
  await expect(root.locator('.l-guide')).toBeVisible();
  await expect.poll(async () => await session()).toBeFalsy();
  expect(await watched(Item)).toEqual(before);
  expect((await watched(channel.Programs[on + 1].Item)).PlaybackPositionTicks).toBe(0);
});

test.describe('in Advanced', () => {
  test.use({ choices: { view: 'Grid', mode: 'advanced' } });
  test('plays on this device, also when another one was chosen for films', async ({ lounge }) => {
    const tv = await turnOn(),
      { page, root } = lounge;
    await lounge.open();
    await root.getByRole('button', { name: 'Play on', exact: true }).click();
    await root.locator('.pop button', { hasText: 'Living Room TV' }).click();
    await lounge.row('TV Channels').click();
    await root.locator('[data-key=films] .l-on .l-says').click();
    await root.locator('.l-program .play').click();
    await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
    expect(tv.told).toEqual([]);
    await tv.off();
  });
});

// The order in which it reaches the server is not certain: the player says that it stopped at about the time that something else starts.
for (const [name, after] of [
  ['something from the library', '/Lounge/Channels/Leave'],
  ['another channel', '/Lounge/Channels/mix/Join'],
])
  test(`forgets a channel also when it says that it stopped only after ${name} was chosen`, async () => {
    const { token } = await signIn(ADMIN),
      post = (path, body) => must(path, { token, method: 'POST', body }),
      { Ids } = await post('/Lounge/Channels/films/Join'),
      at = (ItemId, seconds) => ({ ItemId, MediaSourceId: ItemId.replace(/-/g, ''), PositionTicks: seconds * 1e7, CanSeek: true }),
      item = Ids[0],
      state = async () => {
        const { PlaybackPositionTicks, PlayCount, Played, LastPlayedDate } = await must('/UserItems/' + item + '/UserData', { token });
        return { PlaybackPositionTicks, PlayCount, Played, LastPlayedDate };
      },
      before = await state();
    await post('/Sessions/Playing', at(item, 1500));
    await post('/Sessions/Playing/Progress', at(item, 1510));
    await post(after);
    await post('/Sessions/Playing/Stopped', at(item, 1520));
    expect(await state()).toEqual(before);
    // What is played after that counts.
    await post('/Lounge/Channels/Leave');
    await post('/Sessions/Playing', at(item, 0));
    await post('/Sessions/Playing/Stopped', at(item, 1200));
    expect((await state()).PlaybackPositionTicks).toBe(1200 * 1e7);
    await post('/UserItems/' + item + '/UserData', { PlaybackPositionTicks: 0, PlayCount: 0, Played: false });
  });

// The player sends each of these by itself, so any of them can come first.
test('forgets a channel that was left as soon as it started, in whichever order that is heard', async () => {
  const { token } = await signIn(ADMIN),
    post = (path, body) => must(path, { token, method: 'POST', body }),
    at = (ItemId, seconds) => ({ ItemId, MediaSourceId: ItemId.replace(/-/g, ''), PositionTicks: seconds * 1e7, CanSeek: true }),
    state = async (item) => {
      const { PlaybackPositionTicks, PlayCount, Played, LastPlayedDate } = await must('/UserItems/' + item + '/UserData', { token });
      return { PlaybackPositionTicks, PlayCount, Played, LastPlayedDate };
    };
  for (const late of ['/Sessions/Playing', '/Sessions/Playing/Progress'])
    for (const left of [false, true]) {
      const { Ids } = await post('/Lounge/Channels/films/Join'),
        item = Ids[0],
        before = await state(item);
      if (late.endsWith('Progress')) await post('/Sessions/Playing', at(item, 1500));
      if (left) await post('/Lounge/Channels/Leave');
      await post('/Sessions/Playing/Stopped', at(item, 1520));
      expect(await state(item)).toEqual(before);
      if (late.endsWith('Progress') || !left) await post(late, at(item, 1510));
      expect(await state(item)).toEqual(before);
      await post('/Sessions/Playing/Stopped', at(item, 1520));
      expect(await state(item)).toEqual(before);
    }
  await post('/Lounge/Channels/Leave');
});

test('counts the same film on another device', async () => {
  const { token } = await signIn(ADMIN),
    device = { client: 'Lounge tests', name: 'second', id: 'second' },
    { AccessToken } = await must('/Users/AuthenticateByName', {
      method: 'POST',
      body: { Username: ADMIN.name, Pw: ADMIN.password },
      device,
    }),
    { Ids } = await must('/Lounge/Channels/films/Join', { token, method: 'POST' }),
    says = (what, seconds, on) =>
      must('/Sessions/Playing' + what, {
        ...on,
        method: 'POST',
        body: { ItemId: Ids[0], MediaSourceId: Ids[0].replace(/-/g, ''), PositionTicks: seconds * 1e7, CanSeek: true },
      }),
    other = { token: AccessToken, device },
    reached = async () => (await must(`/UserItems/${Ids[0]}/UserData`, { token })).PlaybackPositionTicks / 1e7;
  await says('', 1500, { token });
  await says('', 0, other);
  await says('/Progress', 1510, { token });
  await says('/Stopped', 1200, other);
  expect(await reached()).toBe(1200);
  await says('/Stopped', 1520, { token });
  expect(await reached()).toBe(1200);
  await must('/Lounge/Channels/Leave', { token, method: 'POST' });
  await must(`/UserItems/${Ids[0]}/UserData`, { token, method: 'POST', body: { PlaybackPositionTicks: 0, PlayCount: 0, Played: false } });
});

test('stays away when it is left while the audio or subtitles are being put right', async ({ lounge }) => {
  test.slow();
  await openGuide(lounge);
  const { page, root } = lounge;
  const asked = new Set();
  let again = false;
  await page.route('**/PlaybackInfo*', async (route) => {
    const { pathname } = new URL(route.request().url());
    // The first is for the program itself, and the next for its other audio.
    if (asked.has(pathname)) {
      again = true;
      await new Promise((done) => setTimeout(done, 3000));
    }
    asked.add(pathname);
    await route.continue();
  });
  await root.locator('[data-key=films] .l-on .l-says').click();
  await root.locator('.l-program .play').click();
  // Not every program needs other audio.
  for (let i = 0; i < 8 && !again; i++) {
    if (i) await next();
    await expect.poll(async () => again || (await tracks()) === tracksFor((await playing()).NowPlayingItem.Name), LONG).toBe(true);
  }
  expect(again).toBe(true);
  await page.goBack();
  await expect(root.locator('.l-guide')).toBeVisible();
  // eslint-disable-next-line playwright/no-wait-for-timeout -- it should not come back
  await page.waitForTimeout(6000);
  await expect(root.locator('.l-guide')).toBeVisible();
  await expect(video(page)).toHaveCount(0);
  await expect(page.locator('.mdlSpinnerActive')).toHaveCount(0);
  expect(await session()).toBeFalsy();
});

test('has only audio, subtitles, the volume and the way back over a channel, and nothing stops it by accident', async ({ lounge }) => {
  await openGuide(lounge);
  const { page, root } = lounge,
    back = page.locator('.osdHeader .l-named-button:visible', { hasText: 'Return to Program Guide (Back)' }),
    paused = () => video(page).evaluate((v) => v.paused);
  await root.locator('.l-program .play').click();
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
  await page.mouse.move(400, 300);
  await page.mouse.move(460, 340);
  await expect(back).toBeVisible();
  await expect
    .poll(async () => (await controls(page)).sort())
    .toEqual(['back', 'btnAudio', 'btnSubtitles', 'buttonMute', 'osdVolumeSlider']);
  // Nothing in the volume slider is in front of it, such as the line that it moves along.
  expect(
    await page.locator('.osdVolumeSlider').evaluate((el) => {
      const { left, top, width, height } = el.getBoundingClientRect(),
        others = new Set();
      for (let x = 2; x < width; x += 4)
        for (let y = 1; y < height; y += 2) {
          const there = document.elementFromPoint(left + x, top + y);
          if (there !== el) others.add(there.className);
        }
      return [...others];
    }),
  ).toEqual([]);
  await settled(page);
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

test('says when a channel keeps stopping, and can pause it for a moment', async ({ lounge }) => {
  test.slow();
  await openGuide(lounge);
  const { page, root } = lounge,
    popup = page.locator('.l-tv-note'),
    paused = () => video(page).evaluate((v) => v.paused);
  await root.locator('.l-program .play').click();
  await settled(page);
  await expect(popup).toHaveCount(0);
  // As if nothing more came in.
  await video(page).evaluate((v) => (v.playbackRate = 0));
  await expect(popup).toContainText('This channel keeps stopping', LONG);
  await expect(popup.getByRole('button')).toHaveText(['Pause for 30 seconds to smooth out playback', 'Lower quality', 'Close']);
  await popup.getByRole('button', { name: 'Pause for 30 seconds' }).click();
  await expect(popup).toContainText('Paused for');
  await expect.poll(paused).toBe(true);
  // It goes on by itself.
  await expect(popup).toHaveCount(0, { timeout: 40000 });
  await expect.poll(paused).toBe(false);
  await page.goBack();
  await expect(root.locator('.l-guide')).toBeVisible();
});

// The menu that is open is right above its button, and grows out of it.
async function opensFrom(page, button) {
  const menu = page.locator('.actionSheet.l-upward');
  await expect(menu).toBeVisible();
  await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const from = await button.boundingBox(),
    to = await menu.boundingBox();
  expect(Math.abs(to.y + to.height + 10 - from.y)).toBeLessThan(2);
  // In the middle of it, unless the edge of the screen is in the way.
  const { width } = page.viewportSize(),
    x = Math.max(10, Math.min(width - to.width - 10, from.x + from.width / 2 - to.width / 2));
  expect(Math.abs(to.x - x)).toBeLessThan(2);
  expect(to.width).toBeLessThan(420);
  expect(to.y).toBeGreaterThanOrEqual(0);
}

test('opens the menus for subtitles out of their button', async ({ lounge }) => {
  await openGuide(lounge);
  const { page, root } = lounge;
  await root.locator('.l-program .play').click();
  await settled(page);
  const wake = async () => {
      await page.mouse.move(400, 300);
      await page.mouse.move(460, 340);
    },
    off = page.locator('.actionSheet [data-id="-1"]'),
    subtitles = page.locator('#videoOsdPage .btnSubtitles');
  await wake();
  await subtitles.click();
  await opensFrom(page, subtitles);
  // The menu for a second language opens from there too. It takes subtitles that are on.
  await page.locator('.actionSheet button', { hasText: 'English' }).first().click();
  await expect(page.locator('.actionSheet')).toHaveCount(0);
  await wake();
  await subtitles.click();
  await page.locator('.actionSheet [data-id="secondarysubtitle"]').click();
  await expect(page.locator('.actionSheet')).toContainText('Secondary Subtitles');
  await opensFrom(page, subtitles);
  await off.click();
  await expect(page.locator('.actionSheet')).toHaveCount(0);
});

test('can lower the quality of a channel that keeps stopping, with Jellyfin’s own menu, until it is Auto again', async ({ lounge }) => {
  test.slow();
  await openGuide(lounge);
  const { page, root } = lounge,
    popup = page.locator('.l-tv-note'),
    quality = page.locator('#videoOsdPage .btnVideoOsdSettings'),
    entries = page.locator('.actionSheet [data-id]'),
    seen = () => page.evaluate(() => window.optionsSeen);
  // Options may never be seen on the way to its menu for quality.
  await page.evaluate(() => {
    const look = () => {
      const entry = document.querySelector('.actionSheet [data-id="quality"]');
      if (entry && getComputedStyle(entry).visibility !== 'hidden') window.optionsSeen = true;
      // The button stays for as long as its menu is open, also while the quality is still Auto.
      const button = document.querySelector('#videoOsdPage .btnVideoOsdSettings');
      if (document.querySelector('.actionSheet.opened [data-id="0"]')) {
        window.menuFrames = (window.menuFrames || 0) + 1;
        if (!button.offsetWidth) window.buttonGone = true;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await root.locator('.l-program .play').click();
  await settled(page);
  await expect(quality).toBeHidden();
  await video(page).evaluate((v) => (v.playbackRate = 0));
  await expect(popup).toBeVisible(LONG);
  // All of it fits on a phone on its side.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 740, height: 360 });
  const box = await popup.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(360);
  await page.setViewportSize(size);
  // Jellyfin loads Options when it is first needed, which takes a while on a slow connection.
  let late = 0;
  await page.route(/\.js(\?|$)/, async (route) => {
    late++;
    await new Promise((done) => setTimeout(done, 4000));
    await route.continue();
  });
  await popup.getByRole('button', { name: 'Lower quality' }).click();
  await expect(entries.filter({ hasText: '420 kbps' })).toBeVisible();
  await page.waitForFunction(() => window.menuFrames > 40);
  expect(await page.evaluate(() => window.buttonGone)).toBe(undefined);
  expect(late).toBeGreaterThan(0);
  await page.unroute(/\.js(\?|$)/);
  await opensFrom(page, quality);
  // It stays there when a phone is turned.
  for (const turned of [{ width: 740, height: 360 }, { width: 390, height: 780 }, size]) {
    await page.setViewportSize(turned);
    await expect(() => opensFrom(page, quality)).toPass({ timeout: 5000 });
  }
  const asked = page.waitForRequest((r) => /PlaybackInfo/.test(r.url()) && r.method() === 'POST');
  await entries.filter({ hasText: '420 kbps' }).click();
  expect((await asked).postDataJSON().MaxStreamingBitrate).toBe(420000);
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
  // It is there for as long as the quality is lowered.
  await page.mouse.move(400, 300);
  await page.mouse.move(460, 340);
  await expect(quality).toBeVisible();
  await expect(quality).toContainText('Quality');
  await quality.click();
  await entries.filter({ hasText: 'Auto' }).click();
  await expect(quality).toBeHidden();
  expect(await seen()).toBe(undefined);
  await expect.poll(() => reached(page), LONG).toBeGreaterThan(0);
  await page.goBack();
  await expect(root.locator('.l-guide')).toBeVisible();
});

test('has no Quality for an account that may not have videos converted, whatever this device remembers', async ({ lounge }) => {
  const { page, root } = lounge;
  await page.addInitScript(() => {
    for (const near of [true, false]) {
      localStorage.setItem('enableautobitratebitrate-Video-' + near, 'false');
      localStorage.setItem('maxbitrate-Video-' + near, '4000000');
    }
  });
  await page.route(/\/Users\/(Me|[0-9a-f]{32})(\?|$)/i, async (route) => {
    const response = await route.fetch(),
      me = await response.json();
    me.Policy.EnableVideoPlaybackTranscoding = false;
    await route.fulfill({ response, json: me });
  });
  await openGuide(lounge);
  await root.locator('.l-program .play').click();
  await settled(page);
  await page.mouse.move(400, 300);
  await page.mouse.move(460, 340);
  await expect(page.locator('#videoOsdPage .btnSubtitles')).toBeVisible();
  await expect(page.locator('#videoOsdPage .btnVideoOsdSettings')).toBeHidden();
});

test('tells someone 5 minutes before a program starts, on the page and on the desktop', async ({ lounge }) => {
  const { root, page } = lounge,
    note = page.locator('.l-tv-note');
  await page.addInitScript(() => {
    window.told = [];
    window.Notification = class {
      constructor(title) {
        window.told.push(title);
      }
    };
    window.Notification.permission = 'granted';
  });
  await openGuide(lounge);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const remind = root.locator('.l-remind');
  await expect(remind).toHaveText('Notify me 5 minutes before');
  await remind.click();
  await expect(remind).toHaveText('You will be notified');
  await remind.click();
  await expect(remind).toHaveText('Notify me 5 minutes before');
  await remind.click();
  await expect(note).toHaveCount(0);
  // As if it was 4 minutes before it starts.
  const name = await root.locator('.l-program h2').textContent();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('lounge-reminders-')),
      [one] = JSON.parse(localStorage.getItem(key)),
      real = Date.now;
    const gap = one.start - 4 * 60000 - real();
    Date.now = () => real() + gap;
  });
  await expect(note).toContainText(name + ' starts in 4 minutes', LONG);
  expect(await page.evaluate(() => window.told)).toEqual([name + ' starts in 4 minutes']);
  await note.getByRole('button', { name: 'Close' }).click();
  await expect(note).toHaveCount(0);
});

test('starts every program in English, or with English subtitles when it is not spoken', async ({ lounge }) => {
  test.slow();
  await openGuide(lounge);
  const { page, root } = lounge,
    wanted = async () => tracksFor((await playing()).NowPlayingItem.Name);
  await root.locator('[data-key=films] .l-on .l-says').click();
  await root.locator('.l-program .play').click();
  const seen = new Set();
  for (let i = 0; i < 8 && seen.size < 2; i++) {
    if (i) await next();
    await settled(page);
    if ((await tracks()) !== ',-1') seen.add(await tracks());
  }
  expect([...seen].sort()).toEqual(['1,3', '2,-1']);
  // Something else can be chosen, and stays.
  const other = (await wanted()) === '1,3' ? '1,-1' : '2,3';
  await page.mouse.move(400, 300);
  await page.mouse.move(460, 340);
  await page.locator('.btnSubtitles').click();
  await page
    .locator('.actionSheet button', { hasText: other === '1,-1' ? 'Off' : 'English' })
    .first()
    .click();
  await expect.poll(tracks, LONG).toBe(other);
  // eslint-disable-next-line playwright/no-wait-for-timeout -- it should not be put back
  await page.waitForTimeout(3000);
  expect(await tracks()).toBe(other);
  await page.goBack();
  await expect(root.locator('.l-guide')).toBeVisible();
});

test('counts what is played from the library as watched, with all controls, also right after a channel', async ({ lounge }) => {
  // Both are made ready for this browser first.
  test.slow();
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
    // The controls show at first, and a tap brings them back. They go again after a few seconds.
    await expect(async () => {
      if (!(await back.isVisible())) await page.touchscreen.tap(195, 400);
      await expect(back).toBeVisible({ timeout: 1000 });
      expect((await controls(page)).sort()).toEqual(['back', 'btnAudio', 'btnSubtitles', 'buttonMute']);
      const fits = (el) => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth;
      expect(await back.evaluate(fits, null, { timeout: 1000 })).toBe(true);
    }).toPass(LONG);
    const subtitles = page.locator('#videoOsdPage .btnSubtitles');
    await expect(async () => {
      if (!(await back.isVisible())) await page.touchscreen.tap(195, 400);
      await subtitles.click({ timeout: 1000 });
    }).toPass(LONG);
    await opensFrom(page, subtitles);
  });
});
