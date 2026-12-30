// Who sees Lounge and where, and that standard Jellyfin is there whenever Lounge is not.
import { ADMIN, PLUGIN, URL, VIEWER, call, must, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';

const on = (page) => page.locator('html.lounge-on');
const standard = (page) => page.locator('#indexPage:not(.hide), .homePage:not(.hide)').first();

// Changes the plugin's settings for one test.
async function withSettings(change, run) {
  const path = `/Plugins/${PLUGIN}/Configuration`;
  const { token } = await signIn(ADMIN),
    before = await must(path, { token });
  await must(path, { token, method: 'POST', body: { ...before, ...change(before) } });
  try {
    await run();
  } finally {
    const again = await signIn(ADMIN);
    await must(path, { token: again.token, method: 'POST', body: before });
  }
}

test('is on Jellyfin’s home page and nowhere else', async ({ lounge, page }) => {
  await lounge.open();
  await expect(on(page)).toBeAttached();
  await page.evaluate(() => (location.hash = '#/dashboard'));
  await expect(on(page)).toHaveCount(0);
  await expect(lounge.root).toBeHidden();
  await page.evaluate(() => (location.hash = '#/home'));
  await expect(on(page)).toBeAttached();
  // The Favourites tab of Jellyfin's own home page is left alone.
  await page.evaluate(() => (location.hash = '#/home?tab=1'));
  await expect(on(page)).toHaveCount(0);
});

test('leaves nothing moving that cannot be seen', async ({ lounge, page }) => {
  // Such a movement makes the browser draw the whole page again for every frame, for as long as it is open.
  await page.addInitScript(() => {
    const real = Element.prototype.animate;
    window.moving = [];
    Element.prototype.animate = function (...how) {
      const made = real.apply(this, how);
      window.moving.push(made);
      return made;
    };
  });
  await lounge.open();
  await expect(page.locator('#lounge-cover')).toHaveCount(0);
  expect(await page.evaluate(() => window.moving.length), 'movements since the start').toBeGreaterThan(0);
  const unseen = () => window.moving.filter((a) => a.playState === 'running' && !a.effect.target.isConnected).length;
  await expect.poll(() => page.evaluate(unseen)).toBe(0);
});

test('reads the library again only after something has changed', async ({ lounge, page }) => {
  const asked = [];
  page.on('request', (r) => /\/(Items|UserViews|UserItems\/Resume|Shows\/NextUp)\?/.test(r.url()) && asked.push(r.url()));
  await lounge.open();
  await lounge.row('Films').click();
  const visit = async (meanwhile = () => {}) => {
    await page.evaluate(() => (location.hash = '#/mypreferencesmenu'));
    await expect(on(page)).toHaveCount(0);
    await meanwhile();
    asked.length = 0;
    // The settings are asked for at every return, after which the library would have been as well.
    const back = page.waitForResponse((r) => /\/Lounge\/Settings\/(?!Device)/.test(r.url()));
    await page.evaluate(() => (location.hash = '#/home'));
    await (await back).finished();
    await expect(on(page)).toBeAttached();
  };
  await expect(async () => {
    await visit();
    expect(asked).toEqual([]);
  }).toPass();
  const { token, id } = await signIn(ADMIN),
    moss = (await call(`/Items?userId=${id}&recursive=true&includeItemTypes=Movie&searchTerm=Moss`, { token })).data.Items[0].Id,
    favourite = (method) => call(`/UserFavoriteItems/${moss}?userId=${id}`, { token, method }),
    count = lounge.root.locator('.side .row', { hasText: 'Favourites' }).first();
  await expect(count).toContainText('0');
  try {
    await visit(() => favourite('POST'));
    await expect(count).toContainText('1');
  } finally {
    await favourite('DELETE');
  }
});

test('is shown only to the accounts that were chosen', async ({ lounge }) => {
  const viewer = await signIn(VIEWER);
  await withSettings(
    ({ UserIds }) => ({ UserIds: UserIds.filter((id) => id.replace(/-/g, '') === viewer.id.replace(/-/g, '')) }),
    async () => {
      const { token } = await signIn(ADMIN);
      expect((await call('/Lounge/Me', { token })).data).toMatchObject({ Enabled: false });
      await lounge.stayAway();
    },
  );
});

test('can be left to the desktop app only', async ({ lounge }) => {
  await withSettings(
    () => ({ DesktopAppOnly: true }),
    async () => {
      await lounge.stayAway();
    },
  );
});

test('leaves televisions to Jellyfin', async ({ page, lounge }) => {
  await page.addInitScript(() => localStorage.setItem('layout', 'tv'));
  await lounge.stayAway();
  await expect(page.locator('html.layout-tv')).toBeAttached();
});

for (const [name, file] of [
  ['its script', 'lounge.js'],
  ['its styles', 'lounge.css'],
])
  test(`shows standard Jellyfin when ${name} cannot be loaded`, async ({ page, lounge }) => {
    await page.route(`**/Lounge/files/${file}?*`, (route) => route.abort());
    await page.goto('/web/#/home');
    await expect(standard(page)).toBeVisible({ timeout: 30000 });
    await expect.poll(() => lounge.errors.length, { timeout: 30000 }).toBeGreaterThan(0);
    expect(lounge.errors.splice(0).join()).toContain('Lounge stopped, so standard Jellyfin is showing.');
    await expect(on(page)).toHaveCount(0);
    await expect(page.locator('#lounge-cover')).toHaveCount(0);
  });

test('works without WebGL', async ({ page, lounge }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
      return /webgl/.test(kind) ? null : real.call(this, kind, ...more);
    };
  });
  await lounge.open();
  await expect(lounge.root.locator('.cap h2')).toBeVisible();
  lounge.errors.splice(0);
});

test('says when the library cannot be reached, and reads it again', async ({ page, lounge }) => {
  await page.route('**/UserViews?*', (route) => route.abort());
  await page.goto('/web/#/home');
  await expect(lounge.root.getByText('Could not reach your library.')).toBeVisible({ timeout: 30000 });
  await page.unroute('**/UserViews?*');
  await lounge.root.locator('.main').getByRole('button').first().click();
  await expect(lounge.root.locator('.cap h2')).toBeVisible();
  expect(lounge.errors.splice(0).join()).toContain('Lounge could not load the library.');
});

test('adds one script to Jellyfin’s page, and says who may see it', async () => {
  const { data, headers } = await call('/web/');
  expect(data.match(/Lounge\/files\/start\.js/g)).toHaveLength(1);
  expect(headers.get('cache-control')).toBe('no-cache');
  expect((await call('/Lounge/Me')).status).toBe(401);
  expect((await call('/Lounge/files/none.js')).status).toBe(404);
});

test('sends its script compressed, once and as the browser takes it', async () => {
  const get = async (taken) => {
    const answer = await fetch(URL + '/Lounge/files/lounge.js', { headers: { 'accept-encoding': taken } });
    expect(answer.headers.get('content-type')).toContain('javascript');
    expect(answer.headers.get('vary')).toMatch(/accept-encoding/i);
    return { way: answer.headers.get('content-encoding'), size: Number(answer.headers.get('content-length')), text: await answer.text() };
  };
  const whole = await get('identity');
  expect(whole).toMatchObject({ way: null, size: Buffer.byteLength(whole.text) });
  for (const way of ['br', 'gzip']) {
    const sent = await get(way);
    // Jellyfin leaves what is compressed already alone. What it compresses itself has no length.
    expect(sent.way).toBe(way);
    expect(sent.text === whole.text, way).toBe(true);
    expect(sent.size).toBeGreaterThan(0);
    expect(sent.size).toBeLessThan(whole.size / 3);
  }
});
