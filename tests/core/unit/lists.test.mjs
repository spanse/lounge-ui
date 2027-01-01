// Which titles are listed, and in what order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { App, extend, sorter, letterOf, PARTS } = run(everything(), 'App extend sorter letterOf PARTS');
const title = (t, more) => ({ id: t, t, sort: t.toLowerCase(), genres: [], libs: new Set(), film: true, order: null, ...more });
const sorted = (list, name, flip) => [...list].sort(sorter(name, flip)).map((x) => x.t);

test('is one class in several files, and no two have the same method', () => {
  for (const name of ['render', 'side', 'bar', 'prefs', 'flow', 'handBar', 'back', 'list', 'dress'])
    assert.equal(typeof App.prototype[name], 'function', name);
  assert.throws(() => extend(App, class { back() {} }), /two methods with the name back/); // prettier-ignore
});

test('sorts names as people read them', () => {
  const list = ['Part 10', 'part 2', 'Élan', 'Eden', 'Zed'].map((t) => title(t));
  assert.deepEqual(sorted(list, 'A to Z', false), ['Eden', 'Élan', 'part 2', 'Part 10', 'Zed']);
  assert.deepEqual(sorted(list, 'A to Z', true), ['Zed', 'Part 10', 'part 2', 'Élan', 'Eden']);
});

test('puts the best and the newest first, and what has no value last either way', () => {
  const list = [title('Low', { r: 4, y: 2001 }), title('None'), title('High', { r: 9, y: 1999 }), title('Same', { r: 4, y: 2020 })];
  assert.deepEqual(sorted(list, 'Rating', false), ['High', 'Low', 'Same', 'None']);
  assert.deepEqual(sorted(list, 'Rating', true), ['Low', 'Same', 'High', 'None']);
  assert.deepEqual(sorted(list, 'Year', false), ['Same', 'Low', 'High', 'None']);
  // Something short is wanted first, so this one starts at the other end.
  const left = [title('Long', { ticks: 90 }), title('Seen', { watched: true, ticks: 50 }), title('Short', { ticks: 20 })];
  assert.deepEqual(sorted(left, 'Time left', false), ['Short', 'Long', 'Seen']);
});

test('counts a series as new when it gets an episode', () => {
  const list = [
    title('Film', { added: '2026-02-01', fresh: '' }),
    title('Old series', { added: '2020-01-01', fresh: '2026-03-01' }),
    title('New series', { added: '2026-01-01', fresh: '2026-01-01' }),
  ];
  assert.deepEqual(sorted(list, 'Added', false), ['Old series', 'Film', 'New series']);
});

test('finds the letter of a name', () => {
  assert.deepEqual(
    ['Amber', 'Élan', '12 Days', '…and more', 'Ærø'].map((t) => letterOf(title(t))),
    ['A', 'E', '#', '#', '#'],
  );
});

// The list as it is with this state.
function listed(state) {
  const titles = [
    title('Amber', { y: 2020, genres: ['Drama'], libs: new Set(['films']), order: 1 }),
    title('Cobalt', { y: 2021, genres: ['Comedy'], libs: new Set(['films', 'more']), saved: true }),
    title('Slate', { film: false, y: 2023, genres: ['Drama'], libs: new Set(['shows']), order: 0 }),
  ];
  const s = {
    data: {
      titles: new Map(titles.map((t) => [t.id, t])),
      sets: new Map([['set', { ...title('Colours'), id: 'set', set: true }]]),
      playlists: new Map([['later', { ...title('Later'), id: 'later', set: true }]]),
    },
    kind: 'all',
    genre: null,
    picks: [],
    filters: {},
    only: null,
    q: '',
    sort: 'A to Z',
    flip: false,
    ...state,
  };
  return [...App.prototype.list.call(Object.assign(Object.create(App.prototype), { state: s }))].map((t) => t.t);
}

test('lists each part of the library', () => {
  assert.deepEqual(listed({}), ['Amber', 'Cobalt', 'Slate']);
  assert.deepEqual(listed({ kind: 'film' }), ['Amber', 'Cobalt']);
  assert.deepEqual(listed({ kind: 'series' }), ['Slate']);
  assert.deepEqual(listed({ kind: 'saved' }), ['Cobalt']);
  assert.deepEqual(listed({ kind: 'sets' }), ['Colours']);
  assert.deepEqual(listed({ kind: 'lists' }), ['Later']);
  assert.deepEqual(listed({ q: 'lat' }), ['Later', 'Slate'], 'playlists are found too');
  // What was watched last is first, whatever the rest is sorted by.
  assert.deepEqual(listed({ kind: 'resume', sort: 'Year' }), ['Slate', 'Amber']);
  assert.deepEqual(
    Object.keys(PARTS)
      .filter((k) => !['all', 'film', 'series', 'saved', 'sets', 'lists', 'resume'].includes(k))
      .filter((k) => listed({ kind: k }).length),
    [],
  );
});

test('narrows by genre and library together', () => {
  assert.deepEqual(listed({ genre: 'Drama' }), ['Amber', 'Slate']);
  assert.deepEqual(listed({ genre: 'Drama', picks: ['films'] }), ['Amber']);
  assert.deepEqual(listed({ picks: ['more', 'shows'] }), ['Cobalt', 'Slate']);
});

test('passes over what was chosen in Ultra Basic, which has no buttons for it', () => {
  const chosen = { genre: 'Comedy', picks: ['more'], sort: 'Year', flip: false };
  assert.deepEqual(listed(chosen), ['Cobalt']);
  for (const mode of ['normal', 'advanced']) assert.deepEqual(listed({ ...chosen, mode }), ['Cobalt'], mode);
  assert.deepEqual(listed({ ...chosen, mode: 'basic' }), ['Amber', 'Cobalt', 'Slate']);
  assert.deepEqual(listed({ ...chosen, mode: 'basic', kind: 'resume' }), ['Slate', 'Amber'], 'the last one watched is still first');
});

test('searches names, genres and years, everywhere', () => {
  assert.deepEqual(listed({ q: ' AMB ' }), ['Amber']);
  assert.deepEqual(listed({ q: 'drama 2023' }), ['Slate']);
  assert.deepEqual(listed({ q: 'col' }), ['Colours'], 'collections are found too');
  assert.deepEqual(listed({ q: 'slate', kind: 'film', picks: ['films'] }), ['Slate'], 'whatever is being browsed');
  assert.deepEqual(listed({ q: 'nothing' }), []);
});

test('keeps the order of a collection, without what is gone', () => {
  assert.deepEqual(listed({ only: { ids: ['Slate', 'gone', 'Amber'] } }), ['Slate', 'Amber']);
});
