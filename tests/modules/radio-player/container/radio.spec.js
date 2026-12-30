// Radio Player: choosing a town, playing its stations, and what it does while the library is used. No other site is contacted: the
// answers of the server are made up here, and so is the sound.
import { ADMIN, VIEWER, call, inContainer, must, scanned, signIn, until } from '../../../support/server.js';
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
// A quiet tone, as a WAV file.
const tone = (seconds) => {
  const rate = 8000,
    size = rate * seconds,
    file = Buffer.alloc(44 + size);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + size, 4);
  file.write('WAVEfmt ', 8);
  [16, 1 | (1 << 16), rate, rate, 1 | (8 << 16)].forEach((v, i) => file.writeUInt32LE(v, 16 + i * 4));
  file.write('data', 36);
  file.writeUInt32LE(size, 40);
  for (let i = 0; i < size; i++) file[44 + i] = 128 + Math.round(4 * Math.sin(i / 3));
  return file;
};
const sound = { status: 200, contentType: 'audio/wav', body: tone(60) };

// direct, relayed: whether a station can be heard that way. Returns what was asked for.
async function onAir(page, { direct = true, relayed = true, stations = STATIONS, places = [TOWN], mine = [] } = {}) {
  const asked = [];
  const answer = (pattern, name, reply) =>
    page.route(pattern, (route) => {
      asked.push(name);
      return route.fulfill(reply);
    });
  await answer('**/Lounge/Radio/Places?*', 'places', { json: places });
  await answer('**/Lounge/Radio/Stations?*', 'stations', { json: stations });
  await answer('**/Lounge/Radio/Library', 'library', { json: { Now: Date.now(), Stations: mine } });
  await answer('**/Lounge/Radio/*/Played', 'played', { status: 204 });
  await answer('**/Lounge/Radio/*/Listen?*', 'relayed', relayed ? sound : { status: 502 });
  await answer('http://radio.example/*', 'direct', direct ? sound : { status: 404 });
  return asked;
}
const open = async (lounge) => {
  await lounge.open();
  await lounge.row('Radio Player').click();
};
const tune = (lounge, name) => lounge.root.locator('.l-radio .l-card-row, .l-radio button.l-station', { hasText: name });
const status = (lounge) => lounge.root.locator('.l-program [role=status]');
const button = (lounge, name) => lounge.root.locator('.l-program .play', { hasText: name });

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
  test.use({ choices: { town: null, stations: 'public' } });
  test('asks for one, and remembers it for the account', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    await expect(lounge.root.getByLabel('Location')).toBeFocused();
    await expect(lounge.root.getByLabel('Location')).toHaveAttribute('placeholder', 'Town, Province');
    await page.keyboard.type('Springfield, Illinois');
    await page.keyboard.press('Enter');
    await lounge.root.getByRole('button', { name: 'Springfield Illinois, United States' }).click();
    await expect(lounge.root.locator('.l-radio .l-guide h2')).toHaveText(['In Springfield', 'Nearby']);
    await expect(lounge.root.locator('.l-card-row .l-station span')).toHaveText(['Sun 95', '96.3 Wave FM', 'Bolt FM']);
    await expect(tune(lounge, 'Bolt FM')).toContainText('56 mi');
    const { token, id: me } = await signIn(ADMIN);
    await until('the town', async () => (await call('/Lounge/Settings/' + me, { token })).data.Settings.town.Name === 'Springfield');
  });

  test('says when there is no such town', async ({ page, lounge }) => {
    await onAir(page, { places: [] });
    await open(lounge);
    await lounge.root.getByLabel('Location').fill('xyzzy');
    await lounge.root.getByRole('button', { name: 'Find', exact: true }).click();
    await expect(lounge.root.locator('.l-town [role=status]')).toHaveText('No town with that name was found.');
  });
});

test.describe('with a town', () => {
  test.use({ choices: { town: TOWN, view: 'Grid', stations: 'public' } });

  test('plays a station directly, and stops it', async ({ page, lounge }) => {
    const asked = await onAir(page);
    await open(lounge);
    await tune(lounge, 'Wave').click();
    await expect(status(lounge)).toHaveText('Playing now');
    await expect(lounge.root.locator('.l-program h2')).toHaveText('96.3 Wave FM');
    await expect(tune(lounge, 'Wave')).toHaveAttribute('aria-pressed', 'true');
    await expect(lounge.row('Radio Player')).toContainText('Playing');
    await expect.poll(() => asked).toContain('played');
    expect(asked).not.toContain('relayed');
    await button(lounge, 'Stop').click();
    await expect(status(lounge)).toHaveText('Live');
    await expect(lounge.row('Radio Player')).not.toContainText('Playing');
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
    await expect(lounge.row('Radio Player')).toContainText('Playing');
    await lounge.openTitle('Moss');
    await lounge.root.locator('.title .play').first().click();
    await expect(lounge.row('Radio Player')).not.toContainText('Playing');
    await expect(page.locator('.videoPlayerContainer video')).toBeAttached({ timeout: 30000 });
  });

  test('changes the town, or keeps it, and Back leaves', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    await expect(tune(lounge, 'Sun 95')).toBeVisible();
    await lounge.root.getByRole('button', { name: 'Set Location' }).click();
    await expect(lounge.root.locator('.l-town')).toBeVisible();
    await lounge.root.getByRole('button', { name: 'Keep Springfield' }).click();
    await expect(tune(lounge, 'Sun 95')).toBeVisible();
    await lounge.root.locator('.l-back').click();
    await expect(lounge.root.locator('.l-radio')).toHaveCount(0);
  });

  test('keeps a station as a favourite, and lets it go again', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    await tune(lounge, 'Bolt FM').click();
    const heart = lounge.root.getByRole('button', { name: 'Favourite', exact: true });
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await expect(lounge.root.locator('.l-radio .l-guide h2')).toHaveText(['Favourites', 'In Springfield', 'Nearby']);
    const { token, id: me } = await signIn(ADMIN),
      kept = async () => (await call('/Lounge/Settings/' + me, { token })).data.Settings.tuned.map((s) => s.Name).join();
    await until('the favourite', async () => (await kept()) === 'Bolt FM');
    await heart.click();
    await expect(lounge.root.locator('.l-radio .l-guide h2')).toHaveText(['In Springfield', 'Nearby']);
    await until('no favourite', async () => (await kept()) === '');
  });

  test('nothing moves when a station is chosen', async ({ page, lounge }) => {
    await onAir(page);
    await open(lounge);
    const places = () =>
      lounge.root
        .locator('.l-program .play, .l-program h2, .l-card-row')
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
      await lounge.row('Radio Player').click();
      await expect(lounge.root.locator('.l-top-bar h1')).toHaveText('Radio Player');
      await tune(lounge, 'Wave').click();
      await expect(status(lounge)).toHaveText('Playing now');
      const wide = await lounge.root
        .locator('.l-radio, .l-radio *')
        .evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().right)));
      expect(wide).toBeLessThanOrEqual(390);
    });
  });
});

test.describe('without a music library', () => {
  test.use({ choices: { stations: 'library' } });
  test('is only in the menu when it has internet radio', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.row('TV Channels')).toBeVisible();
    await expect(lounge.row('Radio Player')).toHaveCount(0);
    await lounge.openSettings();
    await lounge.root.getByRole('group', { name: 'Radio Player' }).getByRole('button', { name: 'Mix' }).click();
    await expect(lounge.row('Radio Player')).toBeVisible();
  });
});

test.describe('with a station from the library', () => {
  test('goes on with the next song of the library when one ends', async ({ page, lounge }) => {
    const Now = Date.now(),
      song = (Id, Name, Start) => ({ Id, Name, Artist: 'Ada', Album: '', Start, End: Start + 60000, Picture: null }),
      On = [song('a', 'First', Now), song('b', 'Second', Now + 60000)];
    await onAir(page, { mine: [{ Key: 'mix', Name: 'Lounge Mix', About: 'All', Dial: null, Songs: 9, On }] });
    await page.route('**/Lounge/Radio/Library/Songs?*', (route) =>
      route.fulfill({ json: { Now, Songs: [song('a', 'First', Now), song('b', 'Second', Now + 60000)] } }),
    );
    // The file of the first ends after two seconds.
    await page.route('**/Audio/a/stream?*', (route) => route.fulfill({ ...sound, body: tone(2) }));
    await page.route('**/Audio/b/stream?*', (route) => route.fulfill(sound));
    await open(lounge);
    await expect(lounge.root.locator('.l-cell').first()).toContainText('FirstAda');
    await expect(lounge.root.locator('.l-program')).toContainText('Next: Second \u00b7 Ada');
    await tune(lounge, 'Lounge Mix').click();
    const now = lounge.root.locator('.l-program h2');
    await expect(now).toContainText('First');
    await expect(now).toContainText('Second');
    await expect(status(lounge)).toHaveText('Playing now');
  });
});

// With real music, and the answers of the real server.
test.describe('the library', () => {
  test.describe.configure({ mode: 'default' });
  const FOLDER = '/Library/VirtualFolders?name=Music',
    made = async (who) => must('/Lounge/Radio/Library', { token: (await signIn(who)).token }).then((r) => r.Stations);
  let list;
  test.beforeAll(async () => {
    test.setTimeout(180000);
    // Two kinds of music, by five artists each. Together an hour of each.
    inContainer(
      'sh',
      '-ec',
      `ff="/usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -nostdin -y"
       $ff -f lavfi -i sine=frequency=300:duration=175 -ac 1 -c:a libmp3lame -b:a 32k /tmp/tone.mp3
       for kind in Rock:1984 Jazz:1996; do
         genre=\${kind%:*}
         for i in $(seq 1 22); do
           artist="$genre Band $((i % 5))"; mkdir -p "/media/Music/$artist/$genre"
           $ff -i /tmp/tone.mp3 -c copy -metadata title="$genre $i" -metadata artist="$artist" -metadata album="$genre" -metadata genre="$genre" -metadata date=\${kind#*:} "/media/Music/$artist/$genre/$i.mp3"
         done
       done`,
    );
    const { token, id: UserId } = await signIn(ADMIN);
    const types = ['MusicArtist', 'MusicAlbum', 'Audio'];
    await must(FOLDER + '&collectionType=music&paths=/media/Music&refreshLibrary=true', {
      token,
      method: 'POST',
      body: {
        LibraryOptions: {
          EnableInternetProviders: false,
          TypeOptions: types.map((Type) => ({ Type, MetadataFetchers: [], ImageFetchers: [] })),
        },
      },
    });
    await until('the music', async () => (await call('/Items/Counts', { token })).data.SongCount === 44);
    await scanned(token);
    const { Items } = await must('/Items?recursive=true&includeItemTypes=Audio&limit=5', { token });
    list = (
      await must('/Playlists', {
        token,
        method: 'POST',
        body: { Name: 'Five', Ids: Items.map((i) => i.Id), UserId, MediaType: 'Audio', IsPublic: false },
      })
    ).Id;
  });
  test.afterAll(async () => {
    const { token } = await signIn(ADMIN);
    await must('/Items/' + list, { token, method: 'DELETE' });
    await must(FOLDER + '&refreshLibrary=true', { token, method: 'DELETE' });
    inContainer('rm', '-rf', '/media/Music');
    await until('the library', async () => (await call('/Items/Counts', { token })).data.SongCount === 0);
  });

  test('has stations of what there is a lot of, and everyone hears the same', async () => {
    const mine = await made(ADMIN);
    expect(mine.map((s) => s.Name)).toEqual(['Lounge Mix', 'Jazz & Blues', 'Rock', 'Five']);
    const on = async (who, key) =>
      (await must('/Lounge/Radio/Library/Songs?key=' + key, { token: (await signIn(who)).token })).Songs.map((s) => [s.Id, s.Start]);
    // One that ends between the two questions is only in the first.
    const [a, b] = [await on(ADMIN, 'mix'), await on(VIEWER, 'mix')];
    expect(b[0]).toEqual(a.find(([id]) => id === b[0][0]));
    // What others keep to themselves stays with them.
    expect((await made(VIEWER)).map((s) => s.Name)).not.toContain('Five');
    const { token } = await signIn(ADMIN);
    expect((await call('/Lounge/Radio/Library/Songs?key=nothing', { token })).status).toBe(404);
    expect((await call('/Lounge/Radio/Library')).status).toBe(401);
  });

  test.describe('played', () => {
    test.use({ choices: { stations: 'mix', town: TOWN } });
    const song = (lounge) => lounge.root.locator('.l-program h2');
    for (const way of ['as it is', 'made for the app'])
      test('plays ' + way + ', skips, and asks no other site', async ({ page, lounge }) => {
        const asked = [];
        page.on('request', (r) => /Radio\/(Stations|Places)|stream\.mp3/.test(r.url()) && asked.push(r.url()));
        if (way !== 'as it is') await page.route('**/Audio/*/stream?*', (route) => route.fulfill({ status: 404 }));
        await open(lounge);
        await expect(lounge.root.locator('.l-station')).toHaveCount(4);
        await expect(lounge.root.locator('.l-change')).toHaveCount(0);
        await tune(lounge, 'Rock').click();
        await expect(status(lounge)).toHaveText('Playing now', { timeout: 30000 });
        await expect(song(lounge)).toContainText('Rock ');
        const first = await song(lounge).textContent();
        await lounge.root.locator('.l-skip').click();
        await expect(song(lounge)).not.toHaveText(first);
        await expect(status(lounge)).toHaveText('Playing now', { timeout: 30000 });
        expect(asked.length > 0).toBe(way !== 'as it is');
        const { token } = await signIn(ADMIN),
          { Items } = await must('/Items?recursive=true&includeItemTypes=Audio&enableUserData=true', { token });
        expect(Items.filter((i) => i.UserData.PlayCount || i.UserData.Played)).toEqual([]);
      });
  });

  test.describe('in the guide', () => {
    test.use({ choices: { stations: 'library' } });
    test('songs are chosen as programs are, and only what is on now can be heard', async ({ page, lounge }) => {
      await open(lounge);
      const chosen = lounge.root.locator('.l-program'),
        times = lounge.root.getByRole('group', { name: 'Time' });
      await expect(chosen).toContainText('On now');
      await expect(chosen).toContainText('Lounge Mix');
      await expect(lounge.root.locator('.l-channel').first().locator('.l-cell.l-on')).toHaveCount(1);
      await page.keyboard.press('ArrowDown');
      await expect(chosen).toContainText('Jazz & Blues');
      await expect(chosen.locator('h2')).toContainText('Jazz ');
      await page.keyboard.press('ArrowRight');
      await expect(chosen.locator('.play')).toContainText('Starts at');
      await expect(chosen.locator('.play')).toBeDisabled();
      await expect(times.getByRole('button', { name: 'Earlier' })).toBeDisabled();
      for (let i = 0; i < 6 && (await times.getByRole('button', { name: 'Later' }).isEnabled()); i++)
        await times.getByRole('button', { name: 'Later' }).click();
      await expect(times.getByRole('button', { name: 'Later' })).toBeDisabled();
      // There are songs up to the end.
      await expect(lounge.root.locator('.l-channel').first().locator('.l-cell').last()).toBeVisible();
      await tune(lounge, 'Rock').click();
      await expect(times.getByRole('button', { name: 'Now' })).toHaveAttribute('aria-pressed', 'true');
      await expect(status(lounge)).toHaveText('Playing now', { timeout: 30000 });
      await expect(tune(lounge, 'Rock')).toHaveAttribute('aria-pressed', 'true');
    });

    test('a station also plays when its song has ended since the guide last went on', async ({ page, lounge }) => {
      await open(lounge);
      await expect(tune(lounge, 'Rock')).toBeEnabled();
      // The guide goes on every ten seconds, and a song takes three minutes.
      await page.evaluate(() => {
        const { now } = Date;
        Date.now = () => now() + 180000;
      });
      await tune(lounge, 'Rock').click();
      await expect(status(lounge)).toHaveText('Playing now', { timeout: 30000 });
    });
  });

  test.describe('and the town', () => {
    test.use({ choices: { town: TOWN } });
    test('have a page each, until one is chosen in the settings', async ({ page, lounge }) => {
      await page.route('**/Lounge/Radio/Stations?*', (route) => route.fulfill({ json: STATIONS }));
      await open(lounge);
      const heads = lounge.root.locator('.l-radio .l-guide h2');
      const names = lounge.root.locator('.l-channel .l-station span');
      const which = lounge.root.getByRole('group', { name: 'Which radio' });
      await expect(names).toHaveText(['Lounge Mix', 'Jazz & Blues', 'Rock', 'Five']);
      await which.getByRole('button', { name: 'Internet radio' }).click();
      await expect(heads).toHaveText(['In Springfield', 'Nearby']);
      // It is remembered on this device.
      await page.reload();
      await lounge.row('Radio Player').click();
      await expect(heads).toHaveText(['In Springfield', 'Nearby']);
      await which.getByRole('button', { name: 'Your stations' }).click();
      await expect(names).toHaveText(['Lounge Mix', 'Jazz & Blues', 'Rock', 'Five']);
      await lounge.openSettings();
      await lounge.root.getByRole('group', { name: 'Radio Player' }).getByRole('button', { name: 'Internet radio' }).click();
      await lounge.row('Radio Player').click();
      await expect(which).toHaveCount(0);
      await expect(heads).toHaveText(['In Springfield', 'Nearby']);
    });
  });
});
