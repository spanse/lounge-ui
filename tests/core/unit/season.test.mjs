// A whole season: how far it has got, and the tick that marks it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { reached, marked, Seasons } = run(everything(), 'reached marked Seasons', {
  h: (type, props, ...children) => ({ type, props, children }),
});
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

// The tick of a season in the list: what it says, whether it is on, and what pressing it does.
// was: how its episodes were before it was marked here.
const tick = (one, was, basic) => {
  let does = null;
  const list = Seasons({
      seasons: [one],
      season: one.Id,
      was: was ? { [one.Id]: was } : {},
      basic,
      onMark: (x, played) => (does = played ? 'mark' : 'unmark'),
      onPutBack: () => (does = 'put back'),
    }),
    { beside } = list.children[0].props.options[0];
  if (!beside) return null;
  beside.props.onClick();
  return [beside.props['aria-label'], beside.props['aria-pressed'], does];
};

test('has a tick for a whole season, which is on when all of it was watched', () => {
  assert.deepEqual(tick(season(5, 0)), ['Mark as watched: Season 1', 'false', 'mark']);
  assert.deepEqual(tick(season(3, 40)), ['Mark as watched: Season 1', 'false', 'mark']);
  assert.deepEqual(tick(season(0, 100)), ['Mark as not watched: Season 1', 'true', 'unmark']);
});

test('pressing the tick again puts back how it was', () => {
  assert.deepEqual(tick(season(0, 100), {}), ['Put back as it was: Season 1', 'true', 'put back']);
  assert.deepEqual(tick(season(5, 0), {}), ['Put back as it was: Season 1', 'false', 'put back']);
});

test('has no tick for a season that is not here, nor in Ultra Basic', () => {
  assert.equal(tick({ ...season(0, 100), LocationType: 'Virtual' }), null);
  assert.equal(tick(season(5, 0), undefined, true), null);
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
