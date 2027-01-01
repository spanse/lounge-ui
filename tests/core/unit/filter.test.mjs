// What the filter lets through, what it offers, and what it leaves of the rest.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { App, passes, choicesIn } = run(everything(), 'App passes choicesIn');
const plain = (value) => JSON.parse(JSON.stringify(value));
const title = (t, more) => ({ id: t, t, sort: t.toLowerCase(), genres: [], libs: new Set(['films']), film: true, order: null, ...more });
const titles = [
  title('Amber', { y: 2020, genres: ['Drama'], quality: '4K', cert: 'PG-13', watched: true }),
  title('Cobalt', { y: 2021, genres: ['Comedy'], quality: 'HD', cert: 'R' }),
  title('Moss', { y: 1994, genres: ['Drama'], quality: 'HD', cert: 'G', order: 0 }),
  title('Old', { y: 1931, genres: ['Drama'], quality: 'SD' }),
  title('Slate', { film: false, y: 2023, genres: ['Mystery'], libs: new Set(['shows']), quality: '4K', cert: 'TV-14', eps: { left: 2 } }),
  title('Done', { film: false, y: 2019, genres: ['Mystery'], libs: new Set(['shows']), quality: 'HD', cert: 'TV-14', eps: { left: 0 } }),
];
// The app in this state. What it would list next is in its changes.
function app(state) {
  const changes = [],
    a = Object.assign(Object.create(App.prototype), {
      state: {
        data: { titles: new Map(titles.map((t) => [t.id, t])), sets: new Map(), playlists: new Map() },
        mode: 'advanced',
        kind: 'all',
        genre: null,
        picks: [],
        filters: {},
        only: null,
        q: '',
        sort: 'A to Z',
        flip: false,
        ...state,
      },
      filter: (change) => changes.push(plain(change)),
      changes,
    });
  return a;
}
const listed = (state) => Array.from(app(state).list(), (t) => t.t);

test('any choice of a group will do, but every group has to agree', () => {
  assert.deepEqual(listed({ filters: { seen: ['Unwatched'] } }), ['Cobalt', 'Moss', 'Old', 'Slate']);
  assert.deepEqual(listed({ filters: { seen: ['Watched'] } }), ['Amber', 'Done']);
  assert.deepEqual(listed({ filters: { quality: ['4K', 'SD'] } }), ['Amber', 'Old', 'Slate']);
  assert.deepEqual(listed({ filters: { quality: ['4K'], seen: ['Unwatched'] } }), ['Slate']);
  assert.deepEqual(listed({ filters: { decade: ['1990s', 'Older'] } }), ['Moss', 'Old']);
  assert.deepEqual(listed({ filters: { age: ['R', 'G'] }, genre: 'Drama' }), ['Moss']);
  assert.ok(passes(titles[0], {}));
});

test('has no say in a search, in a collection, or in a mode that does not have it', () => {
  const filters = { seen: ['Watched'] };
  assert.deepEqual(listed({ filters, q: 'o' }).length, 4);
  assert.deepEqual(listed({ filters, only: { name: 'Two', ids: ['Moss', 'Cobalt'] } }), ['Moss', 'Cobalt']);
  for (const mode of ['basic', 'normal']) assert.equal(listed({ filters, mode }).length, titles.length, mode);
});

test('is kept for when its mode is chosen again, whatever else is narrowed meanwhile', () => {
  const a = app({ mode: 'normal', filters: { seen: ['Watched'] } });
  a.pick(['films']);
  assert.ok(!('filters' in a.changes[0]));
  // The list is only made again when something in it can be different.
  assert.equal(a.chosen().filters, a.chosen().filters);
});

test('goes by the episodes that are left, once they are counted', () => {
  const series = (more) => title('S', { film: false, ...more }),
    unwatched = (t) => passes(t, { seen: ['Unwatched'] });
  assert.ok(unwatched(series({ watched: false })));
  assert.ok(!unwatched(series({ watched: true })));
  assert.ok(!unwatched(series({ watched: false, eps: { left: 0 } })), 'only a special is left');
});

test('offers what the library has, in an order that people expect', () => {
  assert.deepEqual(plain(choicesIn('decade', titles, {})), ['2020s', '2010s', '1990s', 'Older']);
  assert.deepEqual(plain(choicesIn('quality', titles, {})), ['4K', 'HD', 'SD']);
  // As the server puts them, and by the number in the name for those that it does not know.
  const ages = { G: 0, 'PG-13': 13, 'TV-14': 14, R: 17 },
    more = titles.concat(title('A', { cert: 'FSK-6' }), title('B', { cert: 'Unknown' }));
  assert.deepEqual(plain(choicesIn('age', more, ages)), ['G', 'FSK-6', 'PG-13', 'TV-14', 'R', 'Unknown']);
});

test('counts what every choice would list, with everything else as it is', () => {
  const tally = (state, k) => {
    const a = app(state);
    return a.tally(a.chosen(), k).map(({ v, n, on }) => v + ' ' + n + (on ? ' on' : ''));
  };
  assert.deepEqual(plain(tally({}, 'seen')), ['Unwatched 4', 'Watched 2']);
  assert.deepEqual(plain(tally({ filters: { quality: ['4K'] } }, 'quality')), ['4K 2 on', 'HD 3', 'SD 1'], 'its own group does not count');
  assert.deepEqual(plain(tally({ filters: { quality: ['4K'] } }, 'seen')), ['Unwatched 1', 'Watched 1']);
  assert.deepEqual(plain(tally({ kind: 'film', genre: 'Drama' }, 'quality')), ['4K 1', 'HD 1', 'SD 1']);
  // From the collections, a choice leads back to the titles.
  assert.deepEqual(plain(tally({ kind: 'sets' }, 'seen')), ['Unwatched 4', 'Watched 2']);
});

test('one press puts a choice on, and another takes it off', () => {
  const press = (filters, k, v) => {
    const a = app({ filters });
    a.sift(k, v);
    return a.changes[0].filters;
  };
  assert.deepEqual(press({}, 'seen', 'Unwatched'), { seen: ['Unwatched'] });
  assert.deepEqual(press({ seen: ['Unwatched'] }, 'seen', 'Watched'), { seen: ['Watched'] }, 'never both');
  assert.deepEqual(press({ seen: ['Watched'] }, 'seen', 'Watched'), {});
  assert.deepEqual(press({ quality: ['4K'] }, 'quality', 'HD'), { quality: ['4K', 'HD'] });
  assert.deepEqual(press({ quality: ['4K', 'HD'], seen: ['Watched'] }, 'quality', '4K'), { quality: ['HD'], seen: ['Watched'] });
});

test('leaves a genre, or a part of the library, that has nothing left', () => {
  const after = (state, change) => {
    const a = app(state);
    a.narrow(change);
    const { kind, genre } = a.changes[0];
    return [kind, genre];
  };
  assert.deepEqual(after({ kind: 'film', genre: 'Drama' }, { filters: { quality: ['4K'] } }), ['film', 'Drama']);
  assert.deepEqual(after({ kind: 'film', genre: 'Comedy' }, { filters: { quality: ['4K'] } }), ['film', null]);
  assert.deepEqual(after({ kind: 'film', genre: 'Drama' }, { picks: ['shows'] }), ['all', null]);
  assert.deepEqual(after({ kind: 'resume' }, { filters: { quality: ['SD'] } }), ['all', null]);
});

test('says how many titles there are without it', () => {
  const said = (state) => {
    const a = app(state);
    return a.counted(a.chosen(), a.list().length);
  };
  assert.equal(said({}), '6 titles');
  assert.equal(said({ filters: { quality: ['4K'] } }), '2 of 6 titles');
  assert.equal(said({ filters: { quality: ['4K'] }, kind: 'film' }), '1 of 4 titles');
  assert.equal(said({ filters: { quality: ['4K'] }, q: 'moss' }), '1 title');
});

test('lists the favourites among the episodes by the names of their series', () => {
  const e = (Id, Played) => ({ Id, UserData: { Played } }),
    a = (state) => {
      const one = app(state);
      one.state.data.titles = new Map(
        [
          title('Slate', { film: false, loved: [e('s1', true), e('s2', false)], genres: ['Mystery'] }),
          title('Aurora', { film: false, loved: [e('a1', false)] }),
          title('Film'),
        ].map((t) => [t.id, t]),
      );
      return one.favourites(one.chosen()).map((x) => x.Id).join(); // prettier-ignore
    };
  assert.equal(a({}), 'a1,s1,s2');
  assert.equal(a({ filters: { seen: ['Watched'] } }), 's1', 'by the episode, not by its series');
  assert.equal(a({ genre: 'Mystery' }), 's1,s2');
  assert.equal(a({ picks: ['shows'] }), '');
});
