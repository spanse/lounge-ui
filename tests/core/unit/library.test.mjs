// What Lounge makes of the server's answers: which titles there are, how far in someone is, and what Play starts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const MINUTE = 60 * 10000000;
// Answers by the start of the path. asked has the path and the query of each question.
let answers = {};
const asked = [];
// What was changed on the server.
const told = [];
// Waits until a favourite is saved.
let saving = async () => {};
// What Jellyfin's own page keeps in the browser.
const kept = {};
const client = {
  getUrl: (path, query) => ({ path, query }),
  ajax: async ({ type, url }) => told.push([type, url.path, ...Object.values(url.query || {})].join(' ')),
  updateFavoriteStatus: () => saving(),
  getJSON: async ({ path, query }) => {
    asked.push({ path, query });
    const found = Object.keys(answers).find((k) => path === k || path + ' ' + ((query || {}).IncludeItemTypes || '') === k);
    if (!found) throw new Error('Nothing answers ' + path);
    return typeof answers[found] === 'function' ? answers[found](query) : answers[found];
  },
};
const {
  App,
  Title,
  entry,
  loadLibrary,
  loadProgress,
  loadEpisodes,
  loadSet,
  loadPlaylist,
  playFrom,
  Queue,
  whatToPlay,
  status,
  ticksLeft,
  progress,
  playText,
  facts,
  info,
  length,
  plural,
  epCode,
} = run(
  ['core/page/sounds.js', ...everything()],
  'App Title entry loadLibrary loadProgress loadEpisodes loadSet loadPlaylist playFrom Queue whatToPlay status ticksLeft progress playText facts info length plural epCode',
  undefined,
  client,
  kept,
);
const plain = (value) => JSON.parse(JSON.stringify(value));
const film = (more) => entry({ Id: 'f', Name: 'Amber', Type: 'Movie', RunTimeTicks: 90 * MINUTE, ...more });
const series = (more) => ({ ...entry({ Id: 's', Name: 'Slate', Type: 'Series' }), ...more });
const episode = (season, number, { played = false, at = 0, last, ...more } = {}) => ({
  Id: `e${season}-${number}`,
  Type: 'Episode',
  SeriesId: 's',
  ParentIndexNumber: season,
  IndexNumber: number,
  RunTimeTicks: 30 * MINUTE,
  UserData: { Played: played, PlaybackPositionTicks: at, LastPlayedDate: last },
  ...more,
});
// Adds up a series that has these episodes.
async function add(...episodes) {
  answers = { 'Items Episode': { Items: episodes } };
  const t = series();
  await loadEpisodes('me', new Map([['s', t]]));
  return t;
}

test('writes lengths and numbers as people do', () => {
  assert.deepEqual(
    [0, 0.2, 45, 60, 61, 135].map((m) => length(m * MINUTE)),
    ['', '1 min', '45 min', '1 h', '1 h 1 min', '2 h 15 min'],
  );
  assert.deepEqual(
    [plural(1, 'title'), plural(2, 'title'), plural(0, 'day'), plural(3, 'day'), plural(2, 'library')],
    ['1 title', '2 titles', '0 days', '3 days', '2 libraries'],
  );
  assert.equal(epCode(episode(2, 5)), 'S2 E5');
  assert.equal(epCode({}), 'S? E?');
});

test('reads every library, and each title once', async () => {
  const one = { Id: 'a', Name: 'Amber', Type: 'Movie' };
  answers = {
    UserViews: {
      Items: [
        { Id: 'films', Name: 'Films', CollectionType: 'movies' },
        { Id: 'more', Name: 'More films', CollectionType: 'movies' },
        { Id: 'empty', Name: 'Empty', CollectionType: 'tvshows' },
        { Id: 'music', Name: 'Music', CollectionType: 'music' },
        { Id: 'books', Name: 'Books', CollectionType: 'books' },
        { Id: 'boxes', Name: 'Collections', CollectionType: 'boxsets' },
        { Id: 'lists', Name: 'Playlists', CollectionType: 'playlists' },
      ],
    },
    'Items Season': {
      Items: [
        { SeriesId: 's', IndexNumber: 0 },
        { SeriesId: 's', IndexNumber: 1 },
        { SeriesId: 's', IndexNumber: 2 },
        { SeriesId: 'gone', IndexNumber: 1 },
      ],
    },
    'Items BoxSet,Playlist': {
      Items: [
        { Id: 'set', Name: 'Colours', Type: 'BoxSet' },
        { Id: 'later', Name: 'For later', Type: 'Playlist', MediaType: 'Video', ChildCount: 3, RunTimeTicks: 95 * MINUTE },
        { Id: 'songs', Name: 'Songs', Type: 'Playlist', MediaType: 'Audio', ChildCount: 1 },
      ],
    },
    'Items Movie,Series': ({ ParentId }) => ({
      Items:
        { films: [one, { Id: 's', Name: 'Slate', Type: 'Series' }, { Id: 'x', Name: 'A folder', Type: 'Folder' }], more: [one] }[
          ParentId
        ] || [],
    }),
  };
  const data = await loadLibrary('me');
  assert.deepEqual([...data.titles.keys()], ['a', 's']);
  assert.deepEqual([...data.titles.get('a').libs], ['films', 'more']);
  assert.equal(data.titles.get('s').seasons, 2, 'specials are not a season');
  assert.deepEqual(plain(data.libs.map((l) => l.Id)), ['films', 'more']);
  // An empty library and one that Lounge does not show are left to Jellyfin.
  assert.deepEqual(plain(data.others.map((l) => l.Id)), ['empty', 'books']);
  assert.deepEqual(plain(data.music), ['music']);
  assert.deepEqual([...data.sets.keys()], ['set']);
  assert.deepEqual([...data.playlists.keys()], ['later', 'songs']);
  assert.equal(facts(data.playlists.get('later')), '3 items  ·  1 h 35 min');
  assert.deepEqual([...data.playlists.values()].map(playText), ['Play all', 'Play all']);
  // Films in a collection are asked for one by one, whatever the server is set to.
  assert.ok(asked.filter((a) => a.query.IncludeItemTypes === 'Movie,Series').every((a) => a.query.CollapseBoxSetItems === false));
});

// The app, as far as it reads a library, and every question about it that waits for an answer.
const reader = (wanted, views = []) => {
  const waiting = [],
    nothing = () => {},
    none = { Items: [] },
    app = Object.assign(Object.create(App.prototype), {
      props: { userId: 'me' },
      state: { data: { titles: new Map(), sets: new Map(), playlists: new Map() }, stamp: 0 },
      done: [],
      readings: 0,
      newest: 0,
      ...{ listen: nothing, loadSets: nothing, countEpisodes: nothing, filter: nothing, say: nothing },
      setState: (change) => Object.assign(app.state, typeof change === 'function' ? change(app.state) : change),
    });
  answers = {
    UserViews: { Items: views },
    'Items Season': none,
    'Items BoxSet,Playlist': none,
    'UserItems/Resume Movie,Episode': none,
    'Shows/NextUp': none,
    [wanted]: () => new Promise((done) => waiting.push(done)),
  };
  return { app, waiting };
};

test('reading it twice at a time shows the later answer, and never what was deleted meanwhile', async () => {
  const { app, waiting } = reader('Items BoxSet,Playlist'),
    names = () => Array.from(app.state.data.playlists.keys()),
    answer = (n, ...ids) => waiting[n]({ Items: ids.map((Id) => ({ Id, Type: 'Playlist', Name: Id })) });
  const first = app.refresh(),
    second = app.refresh();
  await new Promise(setImmediate);
  answer(1, 'Later', 'Tonight');
  await second;
  answer(0, 'Old');
  await first;
  assert.deepEqual(names(), ['Later', 'Tonight']);
  const third = app.refresh();
  app.drop('Tonight');
  const fourth = app.refresh();
  assert.deepEqual(names(), ['Later']);
  await new Promise(setImmediate);
  answer(2, 'Later', 'Tonight');
  await third;
  assert.deepEqual(names(), ['Later']);
  // One with the same name, made again.
  answer(3, 'Later', 'Tonight');
  await fourth;
  assert.deepEqual(names(), ['Later', 'Tonight']);
});

test('what is marked or rated while it is being read stays so', async () => {
  const { app, waiting } = reader('Items Movie,Series', [{ Id: 'films', Name: 'Films', CollectionType: 'movies' }]),
    amber = () => app.state.data.titles.get('a'),
    marks = () => plain([amber().saved, amber().watched, amber().mine || 0]),
    // The server answers with how it was before whatever is done meanwhile.
    read = async (UserData, meanwhile = () => {}) => {
      const done = app.refresh();
      await new Promise(setImmediate);
      await meanwhile();
      waiting.pop()({ Items: [{ Id: 'a', Name: 'Amber', Type: 'Movie', UserData }] });
      await done;
    };
  app.recount = () => {};
  await read({ IsFavorite: false, Played: false });
  assert.deepEqual(marks(), [false, false, 0]);
  await read({ IsFavorite: false, Played: false }, async () => {
    await app.mark(amber(), 'saved', async () => {});
    await app.mark(amber(), 'watched', async () => {});
    await app.rate(amber(), 8);
  });
  assert.deepEqual(marks(), [true, true, 8]);
  assert.deepEqual(told.splice(0), ['POST UserItems/a/UserData me']);
  // What could not be saved is taken back.
  await read({ IsFavorite: true, Played: true, Rating: 8 }, () => app.mark(amber(), 'saved', () => Promise.reject(new Error('No line'))));
  assert.deepEqual(marks(), [true, true, 8]);
  // What was changed elsewhere since then is shown.
  await read({ IsFavorite: false, Played: true, Rating: 3 });
  assert.deepEqual(marks(), [false, true, 3]);
});

test('an episode that is read again while it becomes a favourite is one as well', async () => {
  const loved = [],
    nothing = () => {},
    was = episode(1, 1),
    now = episode(1, 1),
    page = Object.assign(Object.create(Title.prototype), {
      props: { userId: 'me', say: nothing, onError: nothing, onLoved: (e) => loved.push(e) },
      state: { eps: [was] },
      forceUpdate: nothing,
    });
  saving = async () => (page.state.eps = [now]);
  await page.saveEpisode(was);
  assert.equal(now.UserData.IsFavorite, true);
  assert.equal(loved.pop(), now);
});

test('leaves out what a collection has that is not in the library', async () => {
  answers = { Items: { Items: [{ Id: 'b' }, { Id: 'gone' }, { Id: 'a' }] } };
  const set = {},
    titles = new Map([
      ['a', { id: 'a' }],
      ['b', { id: 'b', poster: 'x' }],
    ]);
  await loadSet('me', { titles }, set);
  assert.deepEqual(plain([set.members, set.count, set.collage.length]), [['b', 'a'], 2, 1]);
});

test('shows the posters of what a playlist has, and those of a series once', async () => {
  answers = {
    'Playlists/p/Items': { Items: [{ Id: 'e1', SeriesId: 's' }, { Id: 'e2', SeriesId: 's' }, { Id: 'a' }, { Id: 'video' }, { Id: 'b' }] },
  };
  const list = { id: 'p', count: 5 },
    titles = new Map(['s', 'a'].map((id) => [id, { id, poster: 'x' }])).set('b', { id: 'b' });
  await loadPlaylist('me', { titles }, list);
  assert.deepEqual(plain(list.collage.map((t) => t.id)), ['s', 'a']);
});

test('plays a playlist from any place in it, and no more than fits in an address', () => {
  const items = Array.from({ length: 500 }, (_, n) => ({ Id: 'i' + n, UserData: { PlaybackPositionTicks: n } }));
  const { id, at } = playFrom(items, 7);
  assert.equal(at, 7);
  assert.deepEqual([id.split(',')[0], id.split(',').length], ['i7', 200]);
  assert.throws(() => playFrom([], 0), /empty/);
});

test('moves what is in a playlist past what was removed', async () => {
  answers = {
    'Playlists/p/Items': { Items: ['a', 'b', 'c', 'a'].map((Id) => ({ Id, PlaylistItemId: Id })) },
    'Playlists/p/Users/me': { CanEdit: true },
  };
  const queue = new Queue({ id: 'p' }, 'me');
  await queue.read();
  const [a, b, c] = queue.items,
    names = () =>
      queue
        .live()
        .map((i) => i.Id)
        .join('');
  assert.equal(queue.can, true);
  assert.equal(new Set(queue.items.map((i) => i.key)).size, 4, 'two copies of a film are two rows');
  assert.equal(queue.goal(a, 'up'), -1);
  await queue.move(c, 'first');
  assert.equal(names(), 'caba');
  await queue.remove(b, true);
  assert.equal(names(), 'caa');
  assert.deepEqual([queue.items.length, queue.count(), queue.goal(b, 'up')], [4, 3, -1]);
  // Past b, which is no longer there.
  await queue.move(c, 'last');
  assert.equal(names(), 'aac');
  await queue.remove(b, false);
  assert.equal(queue.count(), 4);
  assert.deepEqual(told.slice(0, 4), [
    'POST Playlists/p/Items/c/Move/0',
    'DELETE Playlists/p/Items b',
    'POST Playlists/p/Items/c/Move/2',
    'POST Playlists/p/Items b me ' + queue.live().indexOf(b),
  ]);
  // Jellyfin takes out both copies, so the one that stays is put in again.
  told.length = 0;
  await queue.remove(a, true);
  assert.deepEqual(told, ['DELETE Playlists/p/Items a', 'POST Playlists/p/Items a me ' + queue.live().findIndex((i) => i.Id === 'a')]);
});

test('puts what was being watched first, and then what is next', async () => {
  const titles = new Map([
    ['f', film()],
    ['s', series()],
    ['other', film({ Id: 'other', UserData: { PlaybackPositionTicks: 5 } })],
  ]);
  answers = {
    'UserItems/Resume Movie,Episode': {
      Items: [{ ...episode(1, 2, { at: MINUTE }) }, { Id: 'f', Type: 'Movie', RunTimeTicks: 9, UserData: { PlaybackPositionTicks: 4 } }],
    },
    'Shows/NextUp': { Items: [episode(1, 3), { ...episode(1, 1), SeriesId: 'gone' }] },
  };
  await loadProgress('me', titles);
  assert.equal(titles.get('s').order, 0);
  assert.equal(titles.get('s').next.Id, 'e1-2', 'the one that was begun, not the one after it');
  assert.equal(titles.get('f').order, 1);
  assert.equal(titles.get('f').at, 4);
  // Something finished elsewhere is not in progress any more.
  assert.equal(titles.get('other').order, null);
  assert.equal(titles.get('other').at, 0);
});

test('looks as far back for what is next as Jellyfin is set to', async () => {
  answers = { 'UserItems/Resume Movie,Episode': { Items: [] }, 'Shows/NextUp': { Items: [] } };
  const query = async () => {
      await loadProgress('me', new Map());
      return asked.filter((a) => a.path === 'Shows/NextUp').pop().query;
    },
    days = async () => Math.floor((Date.now() - new Date((await query()).NextUpDateCutoff)) / 86400000);
  assert.equal(await days(), 365, 'a year, when nobody chose');
  assert.equal((await query()).EnableRewatching, false);
  Object.assign(kept, { 'me-maxDaysForNextUp': '30', 'me-enableRewatchingInNextUp': 'true', 'other-maxDaysForNextUp': '7' });
  assert.equal(await days(), 30);
  assert.equal((await query()).EnableRewatching, true);
  kept['me-maxDaysForNextUp'] = '0';
  assert.equal(await days(), 0);
  Object.keys(kept).forEach((k) => delete kept[k]);
});

test('goes on with a series that was left a long time ago', async () => {
  // Jellyfin no longer lists what is next of it, but its episodes still tell.
  const t = await add(episode(1, 1, { played: true, last: '2020-01-01' }), episode(1, 2, { at: 10 * MINUTE }), episode(1, 3));
  assert.equal(t.next, null);
  assert.equal(playText(t), 'Resume, 20 min left');
  assert.deepEqual(plain(await whatToPlay(t, 'me')), { id: 'e1-2', at: 10 * MINUTE });
});

test('knows how sharp a title is, and a series by most of its episodes', async () => {
  const of = (Width, Height) => film({ Width, Height }).quality;
  assert.deepEqual(
    [of(3840, 1600), of(2880, 2160), of(1920, 800), of(1280, 720), of(960, 720), of(720, 576), of()],
    ['4K', '4K', 'HD', 'HD', 'HD', 'SD', null],
  );
  const wide = (season, number, Width) => episode(season, number, { Width, Height: 100 }),
    t = await add(wide(1, 1, 720), wide(1, 2, 1920), wide(1, 3, 1920), wide(1, 4), wide(0, 1, 3840));
  assert.equal(t.quality, 'HD', 'specials do not count');
  assert.equal((await add(wide(1, 1, 720), wide(1, 2, 3840))).quality, '4K', 'the better one of two');
  assert.equal((await add(episode(1, 1))).quality, null);
});

test('keeps the episodes that are favourites, also a special', async () => {
  const dear = (e) => ({ ...e, UserData: { ...e.UserData, IsFavorite: true } }),
    t = await add(episode(1, 1), dear(episode(1, 2)), dear(episode(0, 1)));
  assert.deepEqual([...t.loved].map((e) => e.Id).sort(), ['e0-1', 'e1-2']);
  assert.equal((await add(episode(1, 1))).loved.length, 0);
});

test('adds up a series that was not begun', async () => {
  const t = await add(episode(1, 2), episode(1, 1), episode(0, 1, { played: true }));
  assert.deepEqual(plain([t.eps.total, t.eps.left, t.eps.begun, t.eps.now]), [2, 2, false, null]);
  assert.equal(status(t), 'Not started');
  assert.equal(ticksLeft(t), 60 * MINUTE);
});

test('finds the episode someone is on', async () => {
  const between = await add(episode(1, 1, { played: true, last: '2026-01-01' }), episode(1, 2), episode(2, 1));
  assert.equal(between.eps.now.Id, 'e1-2');
  assert.equal(between.eps.left, 2);
  assert.equal(between.seen, '2026-01-01');
  assert.equal(status(between), 'In progress');
  assert.deepEqual(plain(info(between, ['Status', 'Current', 'Time left'])), [
    ['Status', 'In progress'],
    ['Current', 'S1 E2', ''],
    ['Time left', '1 h', '2 episodes'],
  ]);
  const begun = await add(episode(1, 1, { played: true }), episode(1, 2), episode(2, 1, { at: 10 * MINUTE }));
  assert.equal(begun.eps.now.Id, 'e2-1', 'one that was stopped halfway comes before one that was skipped');
  assert.equal(ticksLeft(begun), 50 * MINUTE);
  // Skipped at first, and carried on from a later one.
  const skipped = await add(episode(1, 1), episode(1, 2, { played: true }), episode(1, 3));
  assert.equal(skipped.eps.now.Id, 'e1-3');
});

test('knows when a series is finished', async () => {
  const t = await add(episode(1, 1, { played: true }), episode(1, 2, { played: true }), episode(1, 3, { LocationType: 'Virtual' }));
  assert.equal(t.eps.total, 2, 'an episode that is not there does not count');
  assert.equal(status(t), 'Finished');
  assert.equal(ticksLeft(t), null);
  assert.equal(t.eps.now, null);
  // A series of specials only is counted by those.
  assert.equal((await add(episode(0, 1), episode(0, 2))).eps.left, 2);
});

test('knows how far into a film someone is', () => {
  assert.equal(status(film()), 'Not started');
  assert.equal(status(film({ UserData: { Played: true } })), 'Finished');
  const t = film({ UserData: { PlaybackPositionTicks: 30 * MINUTE, Played: true } });
  assert.equal(status(t), 'In progress', 'watching it again');
  assert.equal(ticksLeft(t), 60 * MINUTE);
  assert.equal(Math.round(progress(t).pct), 33);
  assert.deepEqual(plain(info(t, ['Current'])), [['Current', '30 min in', '']]);
  assert.equal(progress(film()), null);
});

test('says on Play what it starts', () => {
  assert.equal(playText(film()), 'Play');
  assert.equal(playText(film({ UserData: { PlaybackPositionTicks: 30 * MINUTE } })), 'Resume, 1 h left');
  assert.equal(playText(series({ next: episode(1, 2) })), 'Play S1 E2');
  assert.equal(playText(series({ next: episode(1, 2, { at: 10 * MINUTE }) })), 'Resume, 20 min left');
  assert.equal(playText({ set: true }), 'Play all');
});

test('starts what Play says', async () => {
  assert.deepEqual(plain(await whatToPlay(film({ UserData: { PlaybackPositionTicks: 7 } }), 'me')), { id: 'f', at: 7 });
  assert.deepEqual(plain(await whatToPlay(series({ next: episode(1, 2, { at: 5 }) }), 'me')), { id: 'e1-2', at: 5 });
  assert.deepEqual(plain(await whatToPlay({ set: true, members: ['a', 'b'] }, 'me')), { id: 'a,b', at: 0 });
  answers = { 'Shows/s/Episodes': { Items: [episode(0, 1), episode(1, 1, { LocationType: 'Virtual' }), episode(1, 2)] } };
  assert.equal((await whatToPlay(series(), 'me')).id, 'e1-2', 'the first one that is there, and no special');
  answers = { 'Shows/s/Episodes': { Items: [] } };
  await assert.rejects(whatToPlay(series(), 'me'), /no episodes yet/);
});

test('describes a title in one line', () => {
  const t = film({ ProductionYear: 2020, Genres: ['Drama', 'Comedy', 'Crime'], OfficialRating: 'PG', CommunityRating: 7.25 });
  assert.equal(facts(t), '2020  ·  Drama, Comedy  ·  1 h 30 min  ·  PG  ·  Rated 7.3');
  assert.match(facts(t, 'Crime'), /Crime, Drama/, 'the genre being browsed comes first');
  assert.equal(facts(series({ seasons: 1 })), '1 season');
  assert.equal(facts({ set: true, count: 3 }), '3 titles');
  assert.equal(facts({ set: true, count: null }), '');
});
