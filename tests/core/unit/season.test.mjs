// A whole season: how far it has got, and what can be done with it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { reached, marked, Seasons } = run(everything(), 'reached marked Seasons', { h: (type, props) => ({ type, props }) });
const plain = (value) => JSON.parse(JSON.stringify(value));
const season = (UnplayedItemCount, PlayedPercentage) => ({
  Id: 's1',
  Name: 'Season 1',
  UserData: { UnplayedItemCount, PlayedPercentage, Played: !UnplayedItemCount },
});

test('says how far each season has got', () => {
  assert.equal(reached(season(0, 100)), 'Watched');
  assert.equal(reached(season(3, 40)), '3 left');
  assert.equal(reached(season(10, 0)), '10 episodes');
  assert.equal(reached(season(1, 0)), '1 episode');
  // Nothing of it is here, so nothing is left to watch either.
  assert.equal(reached({ ...season(0, 100), LocationType: 'Virtual' }), '');
  assert.equal(reached({}), '');
});

test('counts at once when all of it is marked', () => {
  assert.equal(reached({ UserData: marked(season(3, 40).UserData, true, 5) }), 'Watched');
  assert.equal(reached({ UserData: marked(season(3, 40).UserData, false, 5) }), '5 episodes');
  assert.deepEqual(plain(marked({ Key: 'k' }, true, 5)), { Key: 'k', Played: true, PlayedPercentage: 100, UnplayedItemCount: 0 });
});

// What the menu offers for marking. was: what is kept from before it was marked here.
const offers = (one, was) => {
  const pressed = [],
    s = new Seasons();
  s.props = { onMark: (x, played) => pressed.push('mark ' + played), onPutBack: () => pressed.push('back') };
  const shown = Array.from(s.marks(one, was, (act) => act)).filter(Boolean);
  shown.forEach((row) => row.props.onClick());
  return plain([shown.map((row) => row.props.key), pressed]);
};

test('offers only what would change something', () => {
  assert.deepEqual(offers(season(5, 0)), [['Mark as watched'], ['mark true']]);
  assert.deepEqual(offers(season(0, 100)), [['Mark as not watched'], ['mark false']]);
  assert.deepEqual(offers(season(3, 40)), [
    ['Mark as watched', 'Mark as not watched'],
    ['mark true', 'mark false'],
  ]);
});

test('offers to put back what marking has taken away, and only that', () => {
  assert.deepEqual(offers(season(0, 100), { lost: true }), [
    ['Mark as not watched', 'Put back as it was'],
    ['mark false', 'back'],
  ]);
  assert.deepEqual(offers(season(2, 0), { lost: true })[0], ['Mark as watched', 'Put back as it was']);
  // None of it was ever begun, so marking it as not watched does the same.
  assert.deepEqual(offers(season(0, 100), { lost: false })[0], ['Mark as not watched']);
});

/* a series on a server that keeps what is watched the way Jellyfin does. refuses: whether it has had enough of a request */
const FRESH = { Played: false, PlayCount: 0, PlaybackPositionTicks: 0 };
const MIXED = {
  one: { Played: true, PlayCount: 3, PlaybackPositionTicks: 0, LastPlayedDate: 'in May' },
  two: { Played: false, PlayCount: 1, PlaybackPositionTicks: 40, LastPlayedDate: 'in June' },
  three: FRESH,
};
const series = (states, refuses = () => false) => {
  const server = plain(states),
    asked = [],
    said = [];
  let read = 0;
  const answer = async (what, act) => {
    asked.push(what);
    await new Promise((done) => setTimeout(done, 1));
    if (refuses(what, asked.length)) throw new Error('refused');
    act();
  };
  const client = {
    markPlayed: (user, id, date) =>
      answer('played ' + id, () => {
        const { PlayCount } = server[id];
        server[id] = { Played: true, PlayCount: PlayCount + 1, PlaybackPositionTicks: 0, LastPlayedDate: String(!!date) };
      }),
    markUnplayed: (user, id) => answer('unplayed ' + id, () => (server[id] = { ...FRESH })),
    ajax: ({ url, data }) => {
      const id = url.split('/').slice(-2)[0];
      return answer('put back ' + id, () => Object.assign(server[id], JSON.parse(data)));
    },
  };
  const { Title } = run(
    ['core/page/sounds.js', ...everything()],
    'Title',
    {
      Component: class {
        setState(what) {
          Object.assign(this.state, typeof what === 'function' ? what(this.state) : what);
        }
      },
    },
    client,
  );
  const title = new Title(),
    of = season(0, 0);
  title.props = { t: { id: 't' }, userId: 'u', onError: (text) => said.push(text), onChanged: () => read++ };
  title.state.season = of.Id;
  title.state.eps = Object.entries(plain(states)).map(([Id, UserData]) => ({ Id, UserData }));
  return { title, of, server, asked, said, reads: () => read, shown: () => plain(title.state.eps.map((e) => e.UserData)) };
};
const settled = async (title) => {
  await title.turn;
  await new Promise((done) => setTimeout(done, 5));
};

test('marks only the episodes that are not so yet', async () => {
  const { title, of, server, asked, reads, shown } = series(MIXED);
  await title.markSeason(of, true);
  // The page does not wait for the server.
  assert.ok(shown().every((u) => u.Played && !u.PlaybackPositionTicks));
  await settled(title);
  assert.deepEqual(asked, ['played two', 'played three']);
  assert.deepEqual(plain(server.one), MIXED.one);
  assert.equal(server.two.PlayCount, 2);
  assert.equal(reads(), 1);
});

test('puts back what was watched when, and where each was stopped', async () => {
  for (const played of [true, false]) {
    const { title, of, server, shown } = series(MIXED);
    await title.markSeason(of, played);
    await settled(title);
    assert.ok(Object.values(server).every((u) => u.Played === played));
    title.putBack(of);
    assert.deepEqual(shown(), Object.values(MIXED));
    await settled(title);
    assert.deepEqual(plain(server), MIXED);
    assert.ok(!title.state.was[of.Id]);
  }
});

test('puts back how it was at first after it was marked twice', async () => {
  const { title, of, server } = series(MIXED);
  await title.markSeason(of, true);
  await title.markSeason(of, false);
  title.putBack(of);
  await settled(title);
  assert.deepEqual(plain(server), MIXED);
});

test('puts a season back that is still being marked, and reads it again only after that', async () => {
  const { title, of, server, reads } = series(MIXED);
  await title.markSeason(of, true);
  title.putBack(of);
  assert.equal(reads(), 0);
  await settled(title);
  assert.deepEqual(plain(server), MIXED);
  assert.equal(reads(), 1);
});

test('marks all of a season, or nothing', async () => {
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, n) => ['e' + n, n % 3 ? FRESH : MIXED.two])),
    { title, of, server, asked, said, shown } = series(many, (what) => what === 'played e9');
  await title.markSeason(of, true);
  await settled(title);
  assert.deepEqual(plain(server), many);
  assert.deepEqual(shown(), Object.values(many));
  assert.deepEqual(said, ['Could not save that change.']);
  assert.ok(!title.state.was[of.Id]);
  // It gave up at once.
  assert.ok(asked.filter((what) => what.startsWith('played')).length < 16);
});
