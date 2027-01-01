// Music: the pages about it, what plays it, the queue, and what else uses it. A small library is made for it, with real files.
import { ADMIN, call, inContainer, must, scanned, signIn, until } from '../../../support/server.js';
import { change } from '../../../support/library.js';
import { expect, test } from '../../../support/page.js';

const FOLDER = '/Library/VirtualFolders?name=Music';
test.describe.configure({ mode: 'default' });
test.use({ choices: { view: 'Grid' } });

let list;
test.beforeAll(async () => {
  test.setTimeout(180000);
  // Four artists with two albums each, of four songs. Ada's first song has words.
  inContainer(
    'sh',
    '-ec',
    `ff="/usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -nostdin -y"
     $ff -f lavfi -i sine=frequency=300:duration=40 -af volume=0.05 -ac 1 -c:a libmp3lame -b:a 32k /tmp/music.mp3
     n=0
     for a in Ada Bob Cyd Dee; do for b in One Two; do
       n=$((n + 1)); d="/media/Music/$a/$a $b"; mkdir -p "$d"
       $ff -f lavfi -i "gradients=s=300x300:seed=$n:n=3" -frames:v 1 "$d/cover.jpg"
       for i in 1 2 3 4; do
         $ff -i /tmp/music.mp3 -c copy -metadata title="$a $b $i" -metadata artist=$a -metadata album_artist=$a -metadata album="$a $b" -metadata genre=$([ $a = Dee ] && echo Jazz || echo Rock) -metadata date=$((1980 + n)) -metadata track=$i "$d/$i.mp3"
       done
     done; done
     printf '[00:00.00]The first line\\n[00:20.00]The second line\\n' > "/media/Music/Ada/Ada One/1.lrc"`,
  );
  const { token, id: UserId } = await signIn(ADMIN);
  await must(FOLDER + '&collectionType=music&paths=/media/Music&refreshLibrary=true', {
    token,
    method: 'POST',
    body: {
      LibraryOptions: {
        EnableInternetProviders: false,
        TypeOptions: ['MusicArtist', 'MusicAlbum', 'Audio'].map((Type) => ({ Type, MetadataFetchers: [], ImageFetchers: [] })),
      },
    },
  });
  await until('the music', async () => (await call('/Items/Counts', { token })).data.SongCount === 32);
  await scanned(token);
  const { Items } = await must('/Items?recursive=true&includeItemTypes=Audio&searchTerm=Bob One', { token });
  list = (
    await must('/Playlists', {
      token,
      method: 'POST',
      body: { Name: 'Some songs', Ids: Items.map((i) => i.Id), UserId, MediaType: 'Audio', IsPublic: false },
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

const open = async (lounge, tab) => {
  await lounge.open();
  await lounge.row('Music').click();
  if (tab) await lounge.root.getByRole('group', { name: 'Music', exact: true }).getByRole('button', { name: tab }).click();
};
const tile = (lounge, name) => lounge.root.locator('.l-music .tile', { hasText: name });
const deck = (lounge) => lounge.root.locator('.l-deck');
const playing = (lounge) => deck(lounge).locator('.l-what b');
const song = (lounge, name) => lounge.root.locator('.l-song', { hasText: name });
const press = (lounge, name) => deck(lounge).getByRole('button', { name, exact: true }).click();
const rows = (lounge) => lounge.root.locator('.l-queue-rows .l-song b');
const titled = (lounge) => rows(lounge).evaluateAll((all) => all.map((el) => el.textContent));
const hears = async (lounge, name) => {
  await expect(playing(lounge)).toHaveText(name, { timeout: 20000 });
  await expect(deck(lounge).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(deck(lounge).locator('.l-waits')).toHaveCount(0, { timeout: 20000 });
};
const queue = async (lounge) => {
  await deck(lounge).locator('.l-what').click();
  await expect(lounge.root.locator('.l-playing')).toBeVisible();
};
// Moves the sound to just before its end.
const nearEnd = (page) =>
  page.evaluate(() => {
    const a = document.querySelector('audio.mediaPlayerAudio');
    a.currentTime = a.duration - 1;
  });

test('lists albums, artists, songs, genres and playlists, and leads from one to the other', async ({ lounge }) => {
  await open(lounge, 'Albums');
  await expect(lounge.root.locator('.l-music .tile .t')).toHaveText([
    'Ada One',
    'Ada Two',
    'Bob One',
    'Bob Two',
    'Cyd One',
    'Cyd Two',
    'Dee One',
    'Dee Two',
  ]);
  await tile(lounge, 'Ada One').click();
  await expect(lounge.root.locator('.l-hero h1')).toHaveText('Ada One');
  await expect(lounge.root.locator('.l-song b')).toHaveText(['Ada One 1', 'Ada One 2', 'Ada One 3', 'Ada One 4']);
  await lounge.root.locator('.l-hero .link', { hasText: 'Ada' }).click();
  await expect(lounge.root.locator('.l-hero h1')).toHaveText('Ada');
  await expect(lounge.root.locator('.l-music .tile .t').first()).toHaveText('Ada Two');
  await lounge.root.locator('.l-back').click();
  await expect(lounge.root.locator('.l-hero h1')).toHaveText('Ada One');
  await lounge.root.locator('.l-back').click();
  await expect(lounge.root.locator('.l-music .tile')).toHaveCount(8);
  const tab = (name) => lounge.root.getByRole('group', { name: 'Music', exact: true }).getByRole('button', { name }).click();
  await tab('Artists');
  await expect(lounge.root.locator('.l-music .tile .t')).toHaveText(['Ada', 'Bob', 'Cyd', 'Dee']);
  await tab('Songs');
  await expect(lounge.root.locator('.l-song')).toHaveCount(32);
  await tab('Genres');
  await lounge.root.locator('.l-genres button', { hasText: 'Jazz' }).click();
  await expect(lounge.root.locator('.l-music .tile .t')).toHaveText(['Dee One', 'Dee Two']);
  await lounge.root.locator('.l-back').click();
  await tab('Playlists');
  await tile(lounge, 'Some songs').click();
  await expect(lounge.root.locator('.l-item .t')).toHaveCount(4);
  await lounge.root.locator('.l-back').click();
  await expect(tile(lounge, 'Some songs')).toBeVisible();
});

test('sorts albums, and remembers how', async ({ lounge, page }) => {
  await open(lounge, 'Albums');
  await lounge.root.getByRole('button', { name: 'Sort: A to Z' }).click();
  await lounge.root.getByRole('group', { name: /^Sort/ }).getByRole('button', { name: 'Year' }).click();
  await expect(lounge.root.locator('.l-music .tile .t').first()).toHaveText('Dee Two');
  await lounge.root.getByRole('button', { name: 'Reverse the order' }).click();
  await expect(lounge.root.locator('.l-music .tile .t').first()).toHaveText('Ada One');
  await page.reload();
  await lounge.row('Music').click();
  await lounge.root.getByRole('button', { name: 'Albums', exact: true }).click();
  await expect(lounge.root.getByRole('button', { name: 'Sort: Year' })).toBeVisible();
  await expect(lounge.root.locator('.l-music .tile .t').first()).toHaveText('Ada One');
});

test('plays an album from any song, with the buttons of the bar, and counts it', async ({ lounge, page }) => {
  await open(lounge, 'Albums');
  await tile(lounge, 'Ada One').click();
  await song(lounge, 'Ada One 2').locator('.l-song-go').click();
  await hears(lounge, 'Ada One 2');
  await expect(page.locator('.nowPlayingBar')).toBeHidden();
  await expect(lounge.row('Music')).toContainText('Playing');
  await press(lounge, 'Next song');
  await hears(lounge, 'Ada One 3');
  await press(lounge, 'Previous song');
  await hears(lounge, 'Ada One 2');
  await press(lounge, 'Previous song');
  await hears(lounge, 'Ada One 1');
  await press(lounge, 'Pause');
  await expect(deck(lounge).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('audio.mediaPlayerAudio').paused)).toBe(true);
  await press(lounge, 'Play');
  await hears(lounge, 'Ada One 1');
  // It goes on by itself, also while something else is looked at.
  await lounge.row('Films').click();
  await nearEnd(page);
  await hears(lounge, 'Ada One 2');
  const { token } = await signIn(ADMIN);
  await until(
    'the count',
    async () =>
      (await must('/Items?recursive=true&includeItemTypes=Audio&searchTerm=Ada One 1&enableUserData=true', { token })).Items[0].UserData
        .PlayCount > 0,
  );
  await press(lounge, 'Stop the music');
  await expect(deck(lounge)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (document.querySelector('audio.mediaPlayerAudio') || { paused: true }).paused)).toBe(true);
});

test('changes the queue, and plays what it says', async ({ lounge, page }) => {
  await open(lounge, 'Albums');
  await tile(lounge, 'Bob One').click();
  await lounge.root.locator('.l-hero .play').click();
  await hears(lounge, 'Bob One 1');
  await lounge.root.locator('.l-back').click();
  await tile(lounge, 'Cyd Two').click();
  await lounge.root.getByRole('button', { name: 'More for Cyd Two 4' }).click();
  const more = lounge.root.locator('.pop').getByRole('button');
  await expect(more).toHaveText(['Play next', 'Add to queue', 'Instant mix', 'Add to playlist', 'Go to the album', 'Go to the artist']);
  await more.filter({ hasText: 'Play next' }).click();
  await queue(lounge);
  await expect(rows(lounge)).toHaveText(['Bob One 1', 'Cyd Two 4', 'Bob One 2', 'Bob One 3', 'Bob One 4']);
  await lounge.root.getByRole('button', { name: 'Remove: Bob One 2' }).click();
  await lounge.root.getByRole('button', { name: 'Move up: Bob One 4' }).click();
  await expect(rows(lounge)).toHaveText(['Bob One 1', 'Cyd Two 4', 'Bob One 4', 'Bob One 3']);
  for (const next of ['Cyd Two 4', 'Bob One 4', 'Bob One 3']) {
    await nearEnd(page);
    await hears(lounge, next);
  }
  // After the last one it is quiet.
  await nearEnd(page);
  await expect(deck(lounge)).toHaveCount(0, { timeout: 15000 });
});

test('plays a song as often in a row as it is in the queue', async ({ lounge, page }) => {
  await open(lounge, 'Albums');
  await tile(lounge, 'Bob Two').click();
  await song(lounge, 'Bob Two 1').locator('.l-song-go').click();
  await hears(lounge, 'Bob Two 1');
  for (let n = 0; n < 2; n++) {
    await lounge.root.getByRole('button', { name: 'More for Bob Two 1' }).click();
    await lounge.root.locator('.pop').getByRole('button', { name: 'Play next' }).click();
  }
  await queue(lounge);
  await expect(rows(lounge)).toHaveText(['Bob Two 1', 'Bob Two 1', 'Bob Two 1', 'Bob Two 2', 'Bob Two 3', 'Bob Two 4']);
  const all = lounge.root.locator('.l-queue-rows .l-song');
  // The first time Jellyfin's player is given the new queue, and after that it goes on by itself.
  for (const [n, name] of [
    [1, 'Bob Two 1'],
    [2, 'Bob Two 1'],
    [3, 'Bob Two 2'],
  ]) {
    await nearEnd(page);
    await expect(all.nth(n)).toHaveClass(/\bon\b/, { timeout: 15000 });
    await hears(lounge, name);
    await expect.poll(() => page.evaluate(() => document.querySelector('audio.mediaPlayerAudio').currentTime)).toBeLessThan(15);
    await expect(all.nth(n)).toHaveClass(/\bon\b/);
  }
});

test('repeats, and shuffles what is still to come', async ({ lounge, page }) => {
  await open(lounge, 'Songs');
  await song(lounge, 'Ada One 1').locator('.l-song-go').click();
  await hears(lounge, 'Ada One 1');
  await queue(lounge);
  const before = await titled(lounge);
  await press(lounge, 'Shuffle');
  const after = await titled(lounge);
  expect(after[0]).toBe('Ada One 1');
  expect(after).not.toEqual(before);
  expect(after.slice().sort()).toEqual(before.slice().sort());
  await nearEnd(page);
  await hears(lounge, after[1]);
  await press(lounge, 'Shuffle');
  await expect(rows(lounge)).toHaveText(before);
  await press(lounge, 'Repeat: off');
  await press(lounge, 'Repeat: the queue');
  await nearEnd(page);
  await expect.poll(() => page.evaluate(() => document.querySelector('audio.mediaPlayerAudio').currentTime)).toBeLessThan(10);
  await hears(lounge, after[1]);
});

test('makes way for the radio and for a film', async ({ lounge, page }) => {
  await open(lounge, 'Overview');
  await lounge.root.getByRole('button', { name: 'Shuffle all music' }).click();
  await expect(deck(lounge).locator('.l-waits')).toHaveCount(0, { timeout: 20000 });
  await lounge.row('Radio Player').click();
  await lounge.root.locator('.l-radio button.l-station').first().click();
  await expect(deck(lounge).getByRole('button', { name: 'Stop the radio' })).toBeVisible();
  await expect(lounge.root.locator('.l-program [role=status]')).toHaveText('Playing now', { timeout: 30000 });
  await lounge.row('Music').click();
  await lounge.root.getByRole('button', { name: 'Shuffle all music' }).click();
  await expect(deck(lounge).getByRole('button', { name: 'Stop the music' })).toBeVisible();
  await expect(lounge.row('Radio Player')).not.toContainText('Playing');
  await expect(deck(lounge).locator('.l-waits')).toHaveCount(0, { timeout: 20000 });
  await lounge.row('Films').click();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .play').first().click();
  await expect(page.locator('.videoPlayerContainer video')).toBeAttached({ timeout: 30000 });
  await page.goBack();
  await expect(lounge.row('Music')).toBeVisible({ timeout: 20000 });
  await expect(deck(lounge)).toHaveCount(0);
});

test('is found by a search, and has favourites and words', async ({ lounge }) => {
  await lounge.open();
  await lounge.root.locator('#lounge-search').fill('ada one');
  const found = lounge.root.getByRole('group', { name: 'Search in' });
  await expect(found.getByRole('button', { name: 'Music 5' })).toBeVisible();
  await expect(tile(lounge, 'Ada One')).toBeVisible();
  await tile(lounge, 'Ada One').click();
  const heart = lounge.root.locator('.l-song').first().locator('.l-heart');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await song(lounge, 'Ada One 1').locator('.l-song-go').click();
  await hears(lounge, 'Ada One 1');
  await queue(lounge);
  await lounge.root.getByRole('button', { name: 'Lyrics' }).click();
  await expect(lounge.root.locator('.l-sung')).toHaveText('The first line');
  await lounge.root.locator('.l-back').click();
  await lounge.root.locator('.l-back').click();
  await expect(found).toBeVisible();
  await lounge.root.locator('#lounge-search').fill('');
  await lounge.row('Music').click();
  await lounge.root.getByRole('button', { name: 'Favourites', exact: true }).last().click();
  await expect(lounge.root.locator('.l-song b')).toHaveText(['Ada One 1']);
});

test('keeps a favourite when the page is read again while it is being saved', async ({ lounge, page }) => {
  const { token } = await signIn(ADMIN),
    found = (await must('/Items?recursive=true&includeItemTypes=Audio&searchTerm=Dee Two', { token })).Items,
    [second, third] = ['Dee Two 2', 'Dee Two 3'].map((name) => found.find((i) => i.Name === name)),
    heart = ({ Name }) => song(lounge, Name).locator('.l-heart'),
    neither = () => Promise.all([second, third].map((one) => change(one, { IsFavorite: false }))),
    // Only in the first seconds after it was opened, Lounge reads everything again as soon as it hears of a change.
    later = () =>
      page.evaluate(() => {
        const now = performance.now.bind(performance);
        performance.now = () => now() + 5000;
      });
  let save, tell;
  const held = new Promise((done) => (save = done)),
    told = new Promise((done) => (tell = done));
  page.on('websocket', (line) => line.on('framereceived', ({ payload }) => String(payload).includes(third.Id) && tell()));
  await page.route('**/*FavoriteItems/**', async (route) => {
    await held;
    await route.fallback();
  });
  await neither();
  await open(lounge, 'Albums');
  await tile(lounge, 'Dee Two').click();
  await heart(second).click();
  await expect(heart(second)).toHaveAttribute('aria-pressed', 'true');
  // Another song becomes one somewhere else. Lounge hears of that, and reads everything again when it is next opened.
  await later();
  await change(third, { IsFavorite: true });
  await told;
  await page.evaluate(() => (location.hash = '#/search'));
  await expect(page.locator('html.lounge-on')).toHaveCount(0);
  await page.goBack();
  await expect(heart(third)).toHaveAttribute('aria-pressed', 'true');
  await later();
  save();
  await expect(heart(second)).toHaveAttribute('aria-pressed', 'true');
  await neither();
});

test('adds to a playlist with music, and plays it', async ({ lounge }) => {
  await open(lounge, 'Albums');
  await lounge.root.locator('.tile', { hasText: 'Dee One' }).click();
  await lounge.root.getByRole('button', { name: 'More for Dee One 3' }).click();
  await lounge.root.locator('.pop').getByRole('button', { name: 'Add to playlist' }).click();
  await lounge.root.locator('.pop').getByRole('button', { name: 'Some songs' }).click();
  await expect(lounge.root.locator('.note')).toHaveText('Added to Some songs.');
  await lounge.row('Playlists').click();
  await lounge.root.locator('.scroll .tile', { hasText: 'Some songs' }).click();
  await expect(lounge.root.locator('.l-item .t')).toHaveText(['Bob One 1', 'Bob One 2', 'Bob One 3', 'Bob One 4', 'Dee One 3']);
  await lounge.root.getByRole('button', { name: /^Play Dee One 3/ }).click();
  await hears(lounge, 'Dee One 3');
  await lounge.root.locator('.l-item').first().getByRole('button', { name: 'Open the album Bob One' }).click();
  await expect(lounge.root.locator('.l-hero h1')).toHaveText('Bob One');
});

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  });
  test('fits, and plays', async ({ lounge }) => {
    await lounge.open();
    await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).click();
    await lounge.row('Music').click();
    await lounge.root.getByRole('button', { name: 'Albums', exact: true }).click();
    await tile(lounge, 'Ada One').click();
    await song(lounge, 'Ada One 2').locator('.l-song-go').click();
    await expect(playing(lounge)).toHaveText('Ada One 2');
    const wide = () =>
      lounge.root
        .locator('.l-music .l-hero *, .l-music .l-song *, .l-deck *, .l-playing *')
        .evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().right)));
    expect(await wide()).toBeLessThanOrEqual(390);
    await queue(lounge);
    await expect(lounge.root.locator('.l-hears .l-buttons button')).toHaveCount(5);
    expect(await wide()).toBeLessThanOrEqual(390);
  });
});
