// Where programs stand in the guide, and what is said about them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../../support/scripts.mjs';

const { lane, programAt, programAfter, programName, programMore, startOfHalf, spanFor, lagOf, reminders } = run(
  ['core/page/sounds.js', ...everything().filter((p) => !p.includes('17-start'))],
  'lane programAt programAfter programName programMore startOfHalf spanFor lagOf reminders',
);
const plain = (value) => JSON.parse(JSON.stringify(value));
const M = 60000,
  at = new Date(2026, 0, 5, 20, 0).getTime();
const film = { Start: at - 30 * M, End: at + 60 * M, Item: 'a', Name: 'Amber', Year: 2020 },
  episode = { Start: at + 60 * M, End: at + 180 * M, Item: 'b', Name: 'Pilot', Series: 'Slate', Season: 1, Number: 2 },
  hidden = { Start: at + 180 * M, End: at + 240 * M },
  channel = { Programs: [film, episode, hidden] };

test('gives each program the width of its time', () => {
  const seen = plain(lane(channel, at, 120 * M)).map(({ p, ...place }) => place);
  assert.deepEqual(seen, [
    { left: 0, wide: 50, begun: true, goes: false },
    { left: 50, wide: 50, begun: false, goes: true },
  ]);
});

test('knows what is on, and what follows', () => {
  assert.equal(programAt(channel, at).Name, 'Amber');
  assert.equal(programAt(channel, at + 60 * M).Name, 'Pilot', 'the next one starts as the last one ends');
  assert.equal(programAt(channel, at + 240 * M), undefined);
  assert.equal(programAfter(channel, film).Name, 'Pilot');
  assert.equal(programAfter(channel, hidden), undefined);
});

test('names films, episodes and what an account may not see', () => {
  assert.deepEqual([programName(film), programMore(film)], ['Amber', 2020]);
  assert.deepEqual([programName(episode), programMore(episode)], ['Slate', 'S1 E2  \u00b7  Pilot']);
  assert.deepEqual([programName(hidden), programMore(hidden)], ['Not available to you', '']);
});

test('starts the guide at the last half hour', () => {
  assert.equal(startOfHalf(at + 29 * M), at);
  assert.equal(startOfHalf(at + 30 * M), at + 30 * M);
  assert.ok(spanFor(600) < spanFor(1000) && spanFor(1000) < spanFor(1600));
});

test('sees when a film falls behind the clock', () => {
  const said = (at, position, id = 'a') => ({ at, position, id });
  assert.equal(lagOf(said(100, 50), said(110, 60)), 0);
  assert.equal(lagOf(said(100, 50), said(110, 53)), 7);
  // The first time, another program, and someone who went back.
  assert.equal(lagOf(null, said(110, 53)), 0);
  assert.equal(lagOf(said(100, 50), said(110, 1, 'b')), 0);
  assert.equal(lagOf(said(100, 50), said(110, 20)), 0);
});

test('reminds 5 minutes before the start by the clock of the server, and forgets what has ended', () => {
  const one = (start, ahead = 0) => ({ start: at + start * M, end: at + (start + 60) * M, ahead });
  const { due, kept } = plain(reminders.sort([one(6), one(5), one(-30), one(-61), one(7, 2 * M)], at));
  assert.deepEqual(due, plain([one(5), one(-30), one(7, 2 * M)]));
  assert.deepEqual(kept, plain([one(6)]));
});
