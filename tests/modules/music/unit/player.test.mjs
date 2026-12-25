// The queue: what comes next, and whether Jellyfin's player knows.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { everything, run } from '../../../support/scripts.mjs';

const told = [];
const { music, time, placeKey } = run(
  ['core/page/sounds.js', ...everything()],
  'music time placeKey',
  {},
  {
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
