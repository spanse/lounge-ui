// Playing a film: Lounge asks Jellyfin's own player, and dresses its controls.
import { ADMIN, PLUGIN, must, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';
import { change, library } from '../../support/library.js';

test.use({ choices: { view: 'Grid' } });
const player = (page) => page.locator('#videoOsdPage:not(.hide)');
const named = (page, name) => page.locator('.l-named-button', { hasText: name }).first();

async function playing() {
  const { token } = await signIn(ADMIN);
  return (await must('/Sessions', { token }))
    .map((s) => s.NowPlayingItem && { name: s.NowPlayingItem.Name, at: s.PlayState.PositionTicks })
    .find(Boolean);
}

test('plays a film, names the controls, and comes back', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
  await expect(page.locator('html.lounge-player')).toBeAttached();
  await expect.poll(async () => (await playing())?.name).toBe('Moss (2022)');
  for (const name of ['Back', 'Rewind', 'Pause', 'Forward', 'Full screen']) await expect(named(page, name), name).toBeAttached();
  await page.mouse.move(400, 300);
  await page.locator('.btnPause').first().click();
  await expect(named(page, 'Play')).toBeAttached();
  await page.goBack();
  await expect(page.locator('html.lounge-player')).toHaveCount(0);
  await expect(page.locator('.l-named-button')).toHaveCount(0);
  await expect(page.locator('html.lounge-on')).toBeAttached();
  await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
});

test('moves through a film slower further up the screen, and faster further down', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
  await expect(page.locator('html.lounge-player')).toBeAttached();
  await expect.poll(async () => (await playing())?.name).toBe('Moss (2022)');
  await page.mouse.move(400, 300);
  await named(page, 'Pause').click();
  const bar = page.locator('.osdPositionSlider'),
    value = async () => +(await bar.inputValue());
  await expect(bar).toBeVisible();
  await bar.evaluate((el) => {
    window.told = [];
    ['input', 'change'].forEach((k) => el.addEventListener(k, () => window.told.push(k)));
  });
  const box = await bar.boundingBox(),
    level = box.y + box.height / 2,
    middle = box.x + box.width / 2;
  // Pressed beside the handle, it comes to the pointer.
  await page.mouse.move(middle, level);
  await page.mouse.down();
  expect(await value()).toBeCloseTo(50, 0);
  const went = async (y) => {
    await page.mouse.move(middle, y);
    const from = await value();
    await page.mouse.move(middle + 100, y, { steps: 10 });
    const far = (await value()) - from;
    await page.mouse.move(middle, y, { steps: 10 });
    return far;
  };
  const top = await went(5),
    half = await went(level / 2),
    same = await went(level),
    low = await went(page.viewportSize().height - 3);
  expect(Math.abs(same - (100 * 100) / box.width)).toBeLessThan(1);
  expect(top).toBeGreaterThan(0);
  expect(half).toBeGreaterThan(top * 2);
  expect(same).toBeGreaterThan(half * 2);
  expect(low).toBeGreaterThan(same * 1.8);
  // Only letting go moves the film.
  expect(await page.evaluate(() => window.told.includes('change'))).toBe(false);
  const last = await value();
  await page.mouse.up();
  expect(await page.evaluate(() => window.told.filter((k) => k === 'change').length)).toBe(1);
  await expect
    .poll(() =>
      page.evaluate((last) => {
        const film = document.querySelector('video');
        return Math.abs((100 * film.currentTime) / film.duration - last);
      }, last),
    )
    .toBeLessThan(2);
});

test('has a volume slider that is easy to take, and as loud as it says', async ({ lounge, page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
  await expect(page.locator('html.lounge-player')).toBeAttached();
  await page.mouse.move(400, 300);
  await named(page, 'Pause').click();
  const slider = page.locator('.osdVolumeSlider'),
    real = () =>
      page.evaluate(() => {
        // What the browser plays at, not what Jellyfin is told.
        const bare = document.createElement('iframe');
        document.body.appendChild(bare);
        const { get } = Object.getOwnPropertyDescriptor(bare.contentWindow.HTMLMediaElement.prototype, 'volume'),
          loud = get.call(document.querySelector('video.htmlvideoplayer'));
        bare.remove();
        return loud;
      });
  await expect(slider).toBeVisible();
  const box = await slider.boundingBox(),
    mute = await page.locator('.buttonMute').boundingBox(),
    middle = box.y + box.height / 2;
  expect(box.height).toBeGreaterThanOrEqual(mute.height);
  // Every edge of it answers, and what is shown there takes nothing from the pointer.
  for (const [x, y] of [
    [box.x + 1, middle],
    [box.x + box.width - 1, middle],
    [box.x + box.width / 2, box.y + 1],
    [box.x + box.width / 2, box.y + box.height - 1],
  ]) {
    await page.mouse.move(x, y);
    expect(await slider.evaluate((el) => el.matches(':hover')), `at ${x}, ${y}`).toBe(true);
  }
  await expect(page.locator('.osdVolumeSliderContainer .sliderBubble')).toHaveCSS('pointer-events', 'none');
  // The handle grows under the pointer, but not past what answers to it.
  for (const [bar, wide, high] of [
    [slider, 34, 34],
    [page.locator('.osdPositionSlider'), 46, 34],
  ]) {
    await bar.hover();
    const { scale, side, height } = await bar.evaluate((el) => {
      const rule = [...document.styleSheets]
        .flatMap((s) => [...s.cssRules])
        .find((r) => r.selectorText === '.lounge-player .mdl-slider:hover::-webkit-slider-thumb');
      return {
        scale: +/scale\(([\d.]+)\)/.exec(rule.style.transform)[1],
        side: parseFloat(getComputedStyle(el).paddingLeft),
        height: el.offsetHeight,
      };
    });
    expect(scale).toBeGreaterThan(1.1);
    expect(high * scale).toBeLessThan(height);
    expect((wide * (scale - 1)) / 2).toBeLessThan(side);
  }
  // Half of the slider is half of the loudness, however it is moved.
  await page.mouse.click(box.x + box.width / 2, middle);
  await expect(slider).toHaveValue('50');
  await expect.poll(real).toBeCloseTo(0.5, 2);
  await page.mouse.click(box.x + 1, middle);
  await expect.poll(real).toBe(0);
  await page.mouse.click(box.x + box.width - 1, middle);
  await expect.poll(real).toBe(1);
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 100);
  await expect(slider).toHaveValue('98');
  await expect.poll(real).toBeCloseTo(0.98, 2);
});

test('goes on where a film was stopped', async ({ lounge, page }) => {
  await change((await library()).find('Moss'), { PlaybackPositionTicks: 200e7 });
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
  await expect.poll(async () => (await playing())?.at || 0, { timeout: 30000 }).toBeGreaterThan(195e7);
});

test('says when a film cannot be started', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await page.route('**/Sessions/*/Playing?*', (route) => route.fulfill({ status: 500 }));
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(lounge.root.locator('.note')).toContainText('Could not start playback.');
  await expect(lounge.root.locator('.app.busy')).toHaveCount(0);
  lounge.errors.splice(0);
});

// What the app does with the command to play: it starts and stops again without ever showing the player, or nothing at all.
const instead = (page, reports) =>
  page.route('**/Sessions/*/Playing?*', async (route) => {
    const request = route.request(),
      headers = { ...(await request.allHeaders()), 'content-type': 'application/json' },
      ItemId = new URL(request.url()).searchParams.get('ItemIds');
    for (const what of reports)
      await page.request.post('/Sessions/Playing' + what, { headers, data: { ItemId, PlaySessionId: 'short', PositionTicks: 300e7 } });
    await route.fulfill({ status: 204 });
  });

// Jellyfin hears that it should play something, and does nothing.
const deaf = (page) =>
  page.evaluate(() => {
    const takes = window.ApiClient._sdk.webSocket.subscriptions;
    takes.set('Play', [() => {}]);
  });

test('stays on the page when a film stops as soon as it starts', async ({ lounge, page }) => {
  await change((await library()).find('Moss'), { PlaybackPositionTicks: 300e7 });
  await lounge.open();
  await lounge.openTitle('Moss');
  await deaf(page);
  await instead(page, ['', '/Stopped']);
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(lounge.root.locator('.note')).toHaveText(
    'This stopped as soon as it started. Choose Restart under More... to play it from the beginning.',
  );
  await expect(lounge.root.locator('.app.busy')).toHaveCount(0);
  await lounge.root.getByRole('button', { name: 'More...' }).first().click();
  await expect(lounge.root.getByRole('button', { name: /Restart|Play from the start/ }).first()).toBeVisible();
  expect(new URL(page.url()).hash).toMatch(/^#\/home/);
});

test('stays in Lounge when the app does not react', async ({ lounge, page }) => {
  test.setTimeout(60000);
  await lounge.open();
  await lounge.openTitle('Moss');
  await deaf(page);
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(lounge.root.locator('.note')).toHaveText('This did not start. Please try again.', { timeout: 30000 });
  await expect(lounge.root.locator('.app.busy')).toHaveCount(0);
  await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
  expect(new URL(page.url()).hash).toMatch(/^#\/home/);
});

// The page's connection to the server, as it is after a phone has slept: it looks open but nothing arrives, or it is gone
// and Jellyfin waits before it makes another.
async function connection(page) {
  const now = { state: 'fine' },
    open = new Set();
  await page.routeWebSocket(/\/socket/, (ws) => {
    if (now.state === 'gone') return ws.close();
    open.add(ws);
    const server = ws.connectToServer();
    server.onMessage((message) => now.state === 'fine' && ws.send(message));
  });
  return {
    turn: async (state) => {
      now.state = state;
      if (state !== 'gone') return;
      await Promise.all([...open].map((ws) => ws.close()));
      await expect.poll(() => page.evaluate(() => window.ApiClient._sdk.webSocket.socketStatus)).toBe('disconnected');
    },
  };
}

for (const state of ['silent', 'gone'])
  test(`plays a film although the connection to the server is ${state}`, async ({ lounge, page }) => {
    const line = await connection(page);
    let sent = 0;
    page.on('request', (r) => /PlaybackInfo/.test(r.url()) && sent++);
    await change((await library()).find('Moss'), { PlaybackPositionTicks: 300e7 });
    await lounge.open();
    await lounge.openTitle('Moss');
    await line.turn(state);
    await lounge.root.locator('.title .acts .play').first().click();
    await expect(player(page)).toBeAttached({ timeout: 20000 });
    await expect.poll(async () => (await playing())?.name).toBe('Moss (2022)');
    await expect.poll(async () => (await playing())?.at).toBeGreaterThanOrEqual(300e7);
    // Once only.
    await expect.poll(async () => (await playing())?.at, { timeout: 20000 }).toBeGreaterThan(303e7);
    expect(sent).toBe(1);
  });

test('shuffles a series although the connection to the server is gone', async ({ lounge, page }) => {
  const line = await connection(page);
  await lounge.open();
  await lounge.openTitle('Slate');
  await line.turn('gone');
  await lounge.root.getByRole('button', { name: 'More...' }).first().click();
  await lounge.root.getByRole('button', { name: 'Shuffle' }).first().click();
  await expect(player(page)).toBeAttached({ timeout: 20000 });
});

test.describe('in the Android app', () => {
  const path = `/Plugins/${PLUGIN}/Configuration`,
    taken = (page) => page.evaluate(() => window.ExoPlayer.canPlayItem({}, {})),
    choice = (lounge, name) => lounge.root.getByRole('group', { name: 'Player', exact: true }).getByRole('button', { name });
  let before;
  test.beforeEach(async ({ page }) => {
    before = await must(path, { token: (await signIn(ADMIN)).token });
    await page.addInitScript(() => {
      window.NativePlayer = { isEnabled: () => true };
      window.ExoPlayer = { canPlayItem: () => true };
    });
  });
  test.afterEach(async () => {
    const { token } = await signIn(ADMIN);
    await must(path, { token, method: 'POST', body: before });
  });

  test('uses the web player, unless this phone chose the native one', async ({ lounge, page }) => {
    await lounge.open();
    expect(await taken(page)).toBe(false);
    await lounge.openSettings();
    await choice(lounge, 'Native player').click();
    expect(await taken(page)).toBe(true);
    await lounge.open();
    await page.reload();
    await expect(lounge.titles().first()).toBeVisible();
    expect(await taken(page)).toBe(true);
  });

  test('uses the player that the administrator chose, unless this phone chose another', async ({ lounge, page }) => {
    await page.goto('/web/#/configurationpage?name=Lounge');
    await page.locator('#LoungeUsers input').first().waitFor();
    await expect(page.locator('#LoungePlayer')).toHaveValue('web');
    await page.locator('#LoungePlayer').selectOption('Native player');
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/Configuration'));
    await page.locator('#LoungeForm button[type=submit]').click();
    await saved;
    await lounge.open();
    await page.reload();
    await lounge.openSettings();
    expect(await taken(page)).toBe(true);
    await expect(choice(lounge, 'Native player')).toHaveAttribute('aria-pressed', 'true');
    await choice(lounge, 'Web player').click();
    expect(await taken(page)).toBe(false);
  });
});

// Makes the server slow to answer this, until it is let go.
async function slow(page, what) {
  let release, reached;
  const free = new Promise((done) => (release = done)),
    asked = new Promise((done) => (reached = done));
  await page.route(what, async (route) => {
    reached();
    await free;
    await route.continue().catch(() => {});
  });
  return { release, asked };
}

for (const [when, what] of [
  ['before the server has answered', '**/PlaybackInfo*'],
  ['before the first picture', '**/Videos/**'],
])
  for (const motion of ['Full', 'Reduced'])
    test.describe(`with ${motion.toLowerCase()} animations`, () => {
      test.use({ choices: { view: 'Grid', motion } });
      test(`goes back from a film that is loading, ${when}`, async ({ lounge, page }) => {
        const left = [];
        page.on('framenavigated', () => left.push(new URL(page.url()).hash));
        await lounge.open();
        await lounge.openTitle('Moss');
        const { release, asked } = await slow(page, what);
        await lounge.root.locator('.title .acts .play').first().click();
        await asked;
        await expect(lounge.root.locator('.app.busy')).toHaveCount(1);
        await lounge.root.locator('.l-back.on').last().click();
        await expect(lounge.root.locator('.app.busy, .iris')).toHaveCount(0);
        await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
        release();
        // It neither starts later nor leaves anything behind.
        await expect
          .poll(async () => [await page.locator('.videoPlayerContainer').count(), await playing()], { timeout: 20000 })
          .toEqual([0, undefined]);
        await expect(page.locator('html.lounge-on')).toBeAttached();
        await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
        expect(left.filter((hash) => /video|details/.test(hash))).toEqual([]);
        // And the next one plays.
        await lounge.root.locator('.title .acts .play').first().click();
        await expect(player(page)).toBeAttached({ timeout: 30000 });
        await expect.poll(async () => (await playing())?.name).toBe('Moss (2022)');
      });
    });

test('waits for a film that takes long to load', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  const { release, asked } = await slow(page, '**/PlaybackInfo*');
  await lounge.root.locator('.title .acts .play').first().click();
  await asked;
  // Lounge looks every two seconds at what became of it.
  for (let i = 0; i < 6; i++) await page.waitForRequest(/\/Sessions\?/);
  expect(new URL(page.url()).hash).toMatch(/^#\/home/);
  await expect(lounge.root.locator('.app.busy')).toHaveCount(1);
  release();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
});

test('goes back with the button of an Android phone', async ({ lounge, page }) => {
  // What the app has in its page. It closes when Back is pressed on the home page.
  await page.addInitScript(() => {
    window.exits = 0;
    window.NavigationHelper = { goBack: () => window.exits++ };
  });
  const press = () => page.evaluate(() => window.NavigationHelper.goBack());
  await lounge.open();
  await lounge.openTitle('Moss');
  const { release, asked } = await slow(page, '**/PlaybackInfo*');
  await lounge.root.locator('.title .acts .play').first().click();
  await asked;
  await press();
  await expect(lounge.root.locator('.app.busy')).toHaveCount(0);
  await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
  release();
  await press();
  await expect(lounge.root.locator('.title')).toHaveCount(0);
  expect(await page.evaluate(() => window.exits)).toBe(0);
  await press();
  expect(await page.evaluate(() => window.exits)).toBe(1);
});
