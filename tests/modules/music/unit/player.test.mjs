// The queue: what comes next, and whether Jellyfin's player knows.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { everything, run } from '../../../support/scripts.mjs';

const told = [];
const asked = []; // what was sent to the server
let answer = () => ({});
let saving = () => {}; // what happens while a favourite is saved
let session = {};
const { music, time, placeKey, AddTo, SaveQueue, Music, Heart, letAppBe } = run(
  ['core/page/sounds.js', ...everything()],
  'music time placeKey AddTo SaveQueue Music Heart letAppBe:(to)=>(app=to)',
  { h: (tag, props, ...inside) => ({ tag, props, inside }) },
  {
    getUrl: (path, query) => path + (query ? '?' + new URLSearchParams(query) : ''),
    getCurrentUserId: () => 'me',
    deviceId: () => 'here',
    getSessions: async () => [{ DeviceId: 'here', ...session }],
    getJSON: async (url) => answer(url),
    ajax: async (request) => {
      asked.push(request);
      return answer(request.url);
    },
    updateFavoriteStatus: async () => saving(),
    _sdk: { webSocket: { subscriptions: new Map(['Play', 'Playstate', 'GeneralCommand'].map((k) => [k, [(m) => told.push(m)]])) } },
  },
);
const names = () => music.list.map((i) => i.Id).join('');
const songs = (ids) => [...ids].map((Id) => ({ Id, Name: Id }));

beforeEach(() => {
  clearTimeout(music.timer);
  Object.assign(music, { at: 1, status: 'on', repeat: 'RepeatNone', order: null, goal: null });
  music.list = songs('abcd');
  music.theirs = { ids: [...'abcd'], at: 1 };
  told.length = 0;
  answer = () => ({});
});

test('knows what comes next, also at the end', () => {
  assert.equal(music.follower(), 2);
  music.at = 3;
  assert.equal(music.follower(), -1);
  music.repeat = 'RepeatAll';
  assert.equal(music.follower(), 0);
});

test('sees when the player would go on with something else', () => {
  assert.ok(music.agreed());
  music.remove(2);
  assert.ok(!music.agreed());
  assert.equal(names(), 'abd');
  music.list = songs('ab');
  assert.ok(!music.agreed(), 'the player still has more');
});

test('moves only what is still to come, and keeps the place when a song before it goes', () => {
  music.move(3, -1);
  assert.equal(names(), 'abdc');
  music.move(2, -1);
  assert.equal(names(), 'abdc');
  music.remove(1);
  assert.equal(names(), 'abdc', 'what plays stays');
  music.remove(0);
  assert.deepEqual([names(), music.at], ['bdc', 0]);
});

test('puts songs next or last', () => {
  music.add(songs('x'), true);
  music.add(songs('y'));
  assert.equal(names(), 'abxcdy');
});

test('shuffles what is to come, and brings its own order back with what was added', () => {
  music.shuffle();
  assert.equal(names().slice(0, 2), 'ab');
  music.add(songs('x'), true);
  music.shuffle();
  assert.deepEqual([names(), music.at], ['abcdx', 1]);
});

test('corrects the player when it went on with a song that is not next', () => {
  music.remove(2);
  music.found('c', 'on');
  assert.equal(told[0].Data.PlayCommand, 'PlayNow');
  assert.deepEqual([[...told[0].Data.ItemIds].join(''), told[0].Data.StartIndex], ['abd', 2]);
  // Until that one is heard, what the old one still does is passed over.
  music.found('c', 'on');
  assert.equal(music.now().Id, 'd');
  music.found('d', 'on');
  assert.equal(music.status, 'on');
});

test('gives the player only a part of a long queue', async () => {
  music.list = Array.from({ length: 1000 }, (_, n) => ({ Id: 'i' + n }));
  await music.jump(500);
  const { ItemIds, StartIndex } = told[0].Data;
  assert.equal(ItemIds.length, 200);
  assert.equal(ItemIds[StartIndex], 'i500');
  clearTimeout(music.timer);
});

test('writes times as players do, and tells pages apart', () => {
  assert.deepEqual(
    [0, 59, 61, 3725].map((s) => time(s * 1e7)),
    ['0:00', '0:59', '1:01', '1:02:05'],
  );
  assert.notEqual(placeKey({ k: 'album', id: 'a' }), placeKey({ k: 'album', id: 'b' }));
});

test('gives the player no song twice, as it would leave that out and start the wrong one', async () => {
  music.list = songs('abcbda');
  const gives = async (n) => {
    told.length = 0;
    await music.jump(n);
    clearTimeout(music.timer);
    const { ItemIds, StartIndex } = told[0].Data;
    return [[...ItemIds].join(''), StartIndex];
  };
  assert.deepEqual(await gives(0), ['abc', 0]);
  assert.deepEqual(await gives(1), ['abc', 1]);
  assert.deepEqual(await gives(3), ['cbda', 1]);
  // Where that ends, the queue here is what counts.
  music.theirs.at = 3;
  music.list = songs('abcbdac');
  music.at = 5;
  assert.ok(!music.agreed());
});

test('waits for the second copy, and does not take the end of the first for it', async (t) => {
  t.mock.method(music, 'sound', () => null);
  music.list = songs('abbc');
  music.heard = { at: 390e7, since: 0 };
  await music.jump(2);
  clearTimeout(music.timer);
  music.heard = { at: 390e7, since: 0 };
  music.found('b', 'paused');
  music.found('b', 'on');
  assert.equal(music.status, 'wait');
  music.heard = { at: 1e7, since: 0 };
  music.found('b', 'on');
  assert.equal(music.status, 'on');
});

test('goes on to the second of two copies of a song', () => {
  music.list = songs('abbc');
  music.theirs = { ids: [...'abbc'], at: 1 };
  const ends = () => {
    let held = false;
    music.ended({ stopImmediatePropagation: () => (held = true) });
    return held;
  };
  assert.equal(ends(), false, 'the player goes on by itself');
  assert.deepEqual([music.at, music.theirs.at], [2, 2]);
  music.found('b', 'on');
  assert.equal(music.at, 2);
  assert.equal(ends(), false);
  music.found('c', 'on');
  assert.equal(music.at, 3);
  assert.equal(told.length, 0);
});

test('tells copies apart by the place in the queue of a player that is not on the page', () => {
  music.list = songs('abbb');
  music.theirs = { ids: [...'abbb'], at: 1 };
  music.copy = null;
  music.found('b', 'on', 'one');
  music.found('b', 'on', 'one');
  assert.equal(music.at, 1);
  music.found('b', 'on', 'two');
  assert.equal(music.at, 2);
  // Not known for a moment.
  music.found('b', 'on');
  music.found('b', 'on', 'two');
  assert.equal(music.at, 2);
});

test('takes over the part of a long queue that plays', async () => {
  const NowPlayingQueue = Array.from({ length: 700 }, (_, n) => ({ Id: 'i' + (n === 650 ? 600 : n), PlaylistItemId: 'p' + n }));
  answer = (url) => ({
    // One of them is gone.
    Items: songs(decodeURIComponent(/Ids=([^&]*)/.exec(url)[1]).split(',')).filter((i) => i.Id !== 'i590'),
  });
  for (const [place, at] of [
    [600, 19],
    [650, 20],
    [3, 3],
  ]) {
    session = { NowPlayingQueue, PlaylistItemId: 'p' + place };
    await music.adopt(NowPlayingQueue[place].Id, 'on');
    assert.deepEqual([music.now().Id, music.at, music.theirs.at], [NowPlayingQueue[place].Id, at, at]);
  }
  assert.equal(music.list.length, 200);
  session = { NowPlayingQueue: [] };
  await music.adopt('alone', 'on');
  assert.deepEqual([music.list.length, music.now().Id], [1, 'alone']);
});

test('saves all of a long queue, in order', async () => {
  const ids = Array.from({ length: 450 }, (_, n) => 'i' + n);
  music.list = songs(ids);
  const make = async (list, name = '') => {
    asked.length = 0;
    const said = [],
      adder = new AddTo();
    adder.props = { ...SaveQueue({}).inside[0](() => {}).props, onDone: (m) => said.push(m), onError: (m) => said.push(m) };
    adder.state.name = name;
    await adder.add(list);
    return said;
  };
  assert.deepEqual(await make({ Id: 'l', Name: 'Mine' }), ['Added to Mine.']);
  const parts = asked.map((r) => new URL(r.url, 'http://server').searchParams.get('ids').split(','));
  assert.deepEqual(
    parts.map((p) => p.length),
    [100, 100, 100, 100, 50],
  );
  assert.deepEqual(parts.flat(), ids);
  assert.deepEqual(await make(null, 'New'), ['Added to New.']);
  assert.equal(asked.length, 1);
  assert.deepEqual(JSON.parse(asked[0].data).Ids, ids);
  // When it breaks off, it says how far it came.
  answer = () => {
    if (asked.length > 2) throw new Error('gone');
  };
  assert.deepEqual(await make({ Id: 'l', Name: 'Mine' }), ['Only the first 200 were added to Mine.']);
});

// Presses the heart of something. meanwhile: what is in its place by the time that this is saved.
const love = async (item, meanwhile = item) => {
  const heart = Object.assign(new Heart(), { props: { item }, forceUpdate: () => {} });
  saving = () => (heart.props = { item: meanwhile });
  await heart.render({ item, say: assert.fail }).props.onClick();
};

test('reads its pages again after a favourite was changed', async () => {
  const tunes = new Map([['saved', { data: {}, old: false }]]);
  letAppBe({ tunes });
  await love({ Id: 'a', UserData: { IsFavorite: true } });
  letAppBe(null);
  assert.equal(tunes.get('saved').old, true);
});

test('a song that is read again while it becomes a favourite is one as well', async () => {
  const again = { Id: 'a' },
    another = { Id: 'b' };
  letAppBe({ tunes: new Map() });
  await love({ Id: 'a' }, again);
  await love({ Id: 'a' }, another);
  letAppBe(null);
  assert.deepEqual(
    [again, another].map((i) => !!(i.UserData || {}).IsFavorite),
    [true, false],
  );
});

test('has the letters as soon as there are albums', () => {
  const list = Array.from({ length: 30 }, (_, n) => ({ t: 'Album ' + n, sort: 'album ' + n, item: { Id: 'a' + n, Name: 'Album ' + n } }));
  const props = { place: { k: 'albums' }, was: new Map([['albums', { data: { list }, top: 0, shown: 60 }]]), library: {} },
    page = new Music(props);
  page.props = props;
  const [, pane, letters] = page.render(props);
  assert.match(pane.props.class, /l-lettered/);
  assert.equal(letters.props.list.length, 30);
});
