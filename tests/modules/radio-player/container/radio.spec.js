// RadioPlayer: choosing a town, playing its stations, and what it does while the library is used. No other site is contacted: the
// answers of the server are made up here, and so is the sound.
import { ADMIN, VIEWER, call, signIn, until } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';

const TOWN = { Name: 'Springfield', Region: 'Illinois', Country: 'United States', Code: 'US', Lat: 39.8, Lon: -89.64 };
const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const station = (n, Name, more) => ({
  Name,
  About: null,
  Dial: null,
  Away: null,
  Feeds: [{ Id: id(n), Url: `http://radio.example/${n}`, Hls: false }],
  ...more,
});
const STATIONS = [
  station(1, 'Sun 95', { About: 'WXYZ 95.1', Dial: '95.1' }),
  station(2, '96.3 Wave FM', { About: 'WXYW 96.3', Dial: '96.3' }),
  station(3, 'Bolt FM', { Dial: '107.5', Away: 90 }),
];
// A minute of a quiet tone, as a WAV file.
const SOUND = (() => {
  const rate = 8000,
    size = rate * 60,
    file = Buffer.alloc(44 + size);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + size, 4);
  file.write('WAVEfmt ', 8);
  [16, 1 | (1 << 16), rate, rate, 1 | (8 << 16)].forEach((v, i) => file.writeUInt32LE(v, 16 + i * 4));
  file.write('data', 36);
  file.writeUInt32LE(size, 40);
  for (let i = 0; i < size; i++) file[44 + i] = 128 + Math.round(4 * Math.sin(i / 3));
  return file;
})();
const sound = { status: 200, contentType: 'audio/wav', body: SOUND };

// direct, relayed: whether a station can be heard that way. Returns what was asked for.
async function onAir(page, { direct = true, relayed = true, stations = STATIONS, places = [TOWN] } = {}) {
  const asked = [];
  const answer = (pattern, name, reply) =>
    page.route(pattern, (route) => {
      asked.push(name);
      return route.fulfill(reply);
    });
  await answer('**/Lounge/Radio/Places?*', 'places', { json: places });
  await answer('**/Lounge/Radio/Stations?*', 'stations', { json: stations });
  await answer('**/Lounge/Radio/*/Played', 'played', { status: 204 });
  await answer('**/Lounge/Radio/*/Listen?*', 'relayed', relayed ? sound : { status: 502 });
  await answer('http://radio.example/*', 'direct', direct ? sound : { status: 404 });
  return asked;
}
const open = async (lounge) => {
  await lounge.open();
  await lounge.row('RadioPlayer').click();
};
const tune = (lounge, name) => lounge.root.locator('.l-stations .l-tune', { hasText: name });
const status = (lounge) => lounge.root.locator('.l-tuner [role=status]');
const button = (lounge, name) => lounge.root.locator('.l-tuner .play', { hasText: name });

test('answers only those who are signed in, and only sensible questions', async () => {
  const { token } = await signIn(VIEWER);
  for (const path of ['Places?name=springfield', 'Stations?name=a&code=CA&lat=1&lon=1', id(1) + '/Listen'])
    expect((await call('/Lounge/Radio/' + path)).status, path).toBe(401);
  for (const path of [
    'Places',
    'Places?name=a',
    'Stations?code=CA&lat=1&lon=1',
    'Stations?name=a&code=CAN&lat=1&lon=1',
    'Stations?name=a&code=CA&lat=91&lon=1',
  ])
    expect((await call('/Lounge/Radio/' + path, { token })).status, path).toBe(400);
});

test.describe('without a town', () => {
  test.use({ choices: { town: null } });
  test('asks for one, and remembers it for the account', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    await expect(lounge.root.getByLabel('Town or city')).toBeFocused();
    await page.keyboard.type('springfield');
    await page.keyboard.press('Enter');
    await lounge.root.getByRole('button', { name: 'Springfield Illinois, United States' }).click();
    await expect(lounge.root.locator('.l-stations h2')).toHaveText(['In Springfield', 'Nearby']);
    await expect(lounge.root.locator('.l-stations .l-tune b')).toHaveText(['Sun 95', '96.3 Wave FM', 'Bolt FM']);
    await expect(tune(lounge, 'Bolt FM')).toContainText('56 mi');
    const { token, id: me } = await signIn(ADMIN);
    await until('the town', async () => (await call('/Lounge/Settings/' + me, { token })).data.Settings.town.Name === 'Springfield');
  });

  test('says when there is no such town', async ({ page, lounge }) => {
    await onAir(page, { places: [] });
    await open(lounge);
    await lounge.root.getByLabel('Town or city').fill('xyzzy');
    await lounge.root.getByRole('button', { name: 'Find', exact: true }).click();
    await expect(lounge.root.locator('.l-town [role=status]')).toHaveText('No town with that name was found.');
  });
});

test.describe('with a town', () => {
  test.use({ choices: { town: TOWN, view: 'Grid' } });

  test('plays a station directly, and stops it', async ({ page, lounge }) => {
    const asked = await onAir(page);
    await open(lounge);
    await tune(lounge, 'Wave').click();
    await expect(status(lounge)).toHaveText('Playing now');
    await expect(lounge.root.locator('.l-tuner h2')).toHaveText('96.3 Wave FM');
    await expect(tune(lounge, 'Wave')).toHaveAttribute('aria-pressed', 'true');
    await expect(lounge.row('RadioPlayer')).toContainText('Playing');
    await expect.poll(() => asked).toContain('played');
    expect(asked).not.toContain('relayed');
    await button(lounge, 'Stop').click();
    await expect(status(lounge)).toHaveText('Not playing');
    await expect(lounge.row('RadioPlayer')).not.toContainText('Playing');
  });

  test('plays through the server what the app cannot', async ({ page, lounge }) => {
    const asked = await onAir(page, { direct: false });
    await open(lounge);
    await tune(lounge, 'Sun 95').click();
    await expect(status(lounge)).toHaveText('Playing now');
    expect(asked).toContain('relayed');
  });

  test('says when a station cannot be played, and tries it again', async ({ page, lounge }) => {
    await onAir(page, { direct: false, relayed: false });
    await open(lounge);
    await tune(lounge, 'Sun 95').click();
    await expect(status(lounge)).toHaveText('This station cannot be played right now');
    await onAir(page);
    await button(lounge, 'Try again').click();
    await expect(status(lounge)).toHaveText('Playing now');
  });

  test('goes on while the library is looked at, and makes way for a film', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    await tune(lounge, 'Sun 95').click();
    await expect(status(lounge)).toHaveText('Playing now');
    await lounge.row('Films').click();
    await expect(lounge.titles().first()).toBeVisible();
    await expect(lounge.row('RadioPlayer')).toContainText('Playing');
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .play').first().click();
    await expect(lounge.row('RadioPlayer')).not.toContainText('Playing');
    await expect(page.locator('.videoPlayerContainer video')).toBeAttached({ timeout: 30000 });
  });

  test('changes the town, or keeps it, and Back leaves', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    await expect(tune(lounge, 'Sun 95')).toBeVisible();
    await lounge.root.getByRole('button', { name: 'Change town' }).click();
    await expect(lounge.root.locator('.l-town')).toBeVisible();
    await lounge.root.getByRole('button', { name: 'Keep Springfield' }).click();
    await expect(tune(lounge, 'Sun 95')).toBeVisible();
    await lounge.root.locator('.l-back').click();
    await expect(lounge.root.locator('.l-radio')).toHaveCount(0);
  });

  test('nothing moves when a station is chosen', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    const places = () =>
      lounge.root
        .locator('.l-tuner .play, .l-tuner h2, .l-tune')
        .evaluateAll((all) => all.map((el) => [el.offsetTop, el.offsetLeft, el.offsetWidth]));
    await expect(tune(lounge, 'Sun 95')).toBeVisible();
    const before = await places();
    await tune(lounge, 'Bolt FM').click();
    await expect(status(lounge)).toHaveText('Playing now');
    expect(await places()).toEqual(before);
  });

  test.describe('on a phone', () => {
    test.use({
      viewport: { width: 390, height: 780 },
      hasTouch: true,
      isMobile: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    });
    test('fits, and plays', async ({ page, lounge }) => {
      await onAir(page);
      await lounge.open();
      await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).click();
      await lounge.row('RadioPlayer').click();
      await expect(lounge.root.locator('.l-top-bar h1')).toHaveText('RadioPlayer');
      await tune(lounge, 'Wave').click();
      await expect(status(lounge)).toHaveText('Playing now');
      const wide = await lounge.root
        .locator('.l-radio, .l-radio *')
        .evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().right)));
      expect(wide).toBeLessThanOrEqual(390);
    });
  });
});
