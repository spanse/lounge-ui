// What is remembered for an account, on this device and on the server.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ROOT, everything, run } from '../../support/scripts.mjs';

const { SHARED, DRESS, USUAL, KEPT, fitting, habits, packed, local } = run(
  ['core/page/sounds.js', ...everything()],
  'SHARED DRESS USUAL KEPT fitting habits packed local',
);
// The same with a server that answers, and what the browser has kept.
const memory = (server, kept = {}) =>
  run(['core/page/sounds.js', ...everything()], 'account saved', {}, { getCurrentUserId: () => 'ada', ...server }, kept);
const plain = (value) => JSON.parse(JSON.stringify(value));

test('takes only values that Lounge knows', () => {
  assert.deepEqual(plain(fitting({ back: 'art', view: 'Grid', clutter: 3 })), { back: 'art', clutter: 3, view: 'Grid' });
  assert.deepEqual(
    plain(fitting({ back: 'x', themes: 'space', sound: 1, motion: true, posters: null, clutter: 9, view: 'Wall', clips: 'on', speech: 0 })),
    {},
  );
  assert.deepEqual(Object.keys(plain(fitting(USUAL))).sort(), Object.keys(DRESS).sort(), 'every setting has a usual value that fits');
});

test('leaves out double clicks until told otherwise, and ignores a time out of bounds', () => {
  const usual = { mode: 'normal', single: true, wait: 200, town: null, stations: 'mix', tuned: [] };
  assert.deepEqual(plain(habits({})), usual);
  assert.deepEqual(plain(habits({ single: false, wait: 1000, mode: 'basic' })), { ...usual, single: false, wait: 1000, mode: 'basic' });
  assert.deepEqual(plain(habits({ single: 0, wait: 60000, mode: 'Advanced' })), usual);
  assert.deepEqual(plain(habits({ wait: 100 })), usual);
  assert.equal(habits({ stations: 'library' }).stations, 'library');
  assert.equal(habits({ stations: 'all' }).stations, 'mix');
  for (const k of ['mode', 'single', 'wait', 'town', 'stations', 'tuned']) assert.ok(!(k in DRESS), k + ' does not change with the theme');
});

test('gives the subjects the name they have on the server', () => {
  assert.deepEqual(plain(packed({ themes: ['space'], theme: 'default', q: 'private' })), { theme: 'default', subjects: ['space'] });
  assert.deepEqual(plain(local({ theme: 'default', subjects: ['space'], view: 'List' })), {
    theme: 'default',
    view: 'List',
    subjects: ['space'],
  });
});

test('agrees with the server on what is kept there', () => {
  const code = readFileSync(new URL('core/server/People.cs', ROOT), 'utf8'),
    known = [...code.match(/_known = .*?\{(.*?)\};/s)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const names = SHARED.map((k) => (k === 'themes' ? 'subjects' : k));
  assert.deepEqual([...known].sort(), [...names, 'phone-view', 'phone-clutter'].sort());
  for (const k of SHARED) assert.ok(KEPT.includes(k), k + ' is also kept on the device');
});

test('sends several changes at once, and one account at a time', async () => {
  const sent = [],
    { account } = memory({ ajax: async ({ url, data }) => (sent.push([url, JSON.parse(data)]), { Stamp: 1 }) });
  account.put('ada', { view: 'Grid' });
  account.put('ada', { view: 'List', clutter: 1 });
  assert.deepEqual(sent, []);
  account.put('bob', { sound: 'Off' });
  await account.flush();
  assert.deepEqual(sent, [
    ['http://server/Lounge/Settings/ada', { view: 'List', clutter: 1 }],
    ['http://server/Lounge/Settings/bob', { sound: 'Off' }],
  ]);
});

test('knows whether the settings also changed elsewhere', async () => {
  let Stamp = 5;
  const { account } = memory({ ajax: async () => ({ Stamp }) });
  const change = (id) => (account.put(id, { view: 'Grid' }), account.flush());
  account.stamp = 4;
  await change('ada');
  assert.equal(account.stamp, 5, 'its own change');
  Stamp = 9;
  await change('ada');
  assert.equal(account.stamp, 5, 'there were others in between');
  Stamp = 6;
  await change('bob');
  assert.equal(account.stamp, 5, 'someone else’s settings');
});

test('says when a change was not saved, and still sends the next', async () => {
  let broken = true;
  const failed = [],
    { account } = memory({ ajax: async () => (broken ? Promise.reject(new Error('gone')) : { Stamp: 1 }) });
  account.put('ada', { view: 'Grid' }, (e) => failed.push(e.message));
  await account.flush();
  assert.deepEqual(failed, ['gone']);
  broken = false;
  account.put('ada', { view: 'List' }, (e) => failed.push(e.message));
  await account.flush();
  assert.deepEqual([failed.length, account.stamp], [1, 1]);
});

test('takes over what the server has, and keeps what belongs to the device', () => {
  const kept = { 'lounge-ada': JSON.stringify({ sort: 'Year', view: 'Grid', theme: 'default' }) },
    { account, saved } = memory({}, kept);
  account.take('ada', { Stamp: 3, Settings: { view: 'List', subjects: ['space'] } });
  assert.equal(account.stamp, 3);
  assert.deepEqual(plain(saved.read('ada')), { sort: 'Year', view: 'List', theme: 'default', subjects: ['space'] });
  kept['lounge-ada'] = '{ damaged';
  assert.deepEqual(plain(saved.read('ada')), {});
});

test('does not take a habit for chosen when the server does not have it', () => {
  const { account, saved } = memory({}, { 'lounge-ada': JSON.stringify({ sort: 'Year', single: false, wait: 500 }) });
  account.take('ada', { Stamp: 1, Settings: { theme: 'default' } });
  assert.deepEqual(plain(saved.read('ada')), { sort: 'Year', theme: 'default' });
  account.take('ada', { Stamp: 2, Settings: { theme: 'default', single: false } });
  assert.deepEqual(plain(saved.read('ada')), { sort: 'Year', theme: 'default', single: false });
});

test('takes Ultra Simple, from before there were modes, for Ultra Basic', () => {
  const kept = { 'lounge-ada': JSON.stringify({ sort: 'Year', ultra: true }), 'lounge-bob': JSON.stringify({ ultra: false }) },
    { account, saved } = memory({}, kept);
  assert.deepEqual(plain(saved.read('ada')), { mode: 'basic', sort: 'Year' });
  assert.deepEqual(plain(saved.read('bob')), {});
  // The server still has it, until another mode is chosen.
  account.take('bob', { Stamp: 1, Settings: { theme: 'default', ultra: true } });
  assert.deepEqual(plain(saved.read('bob')), { theme: 'default', mode: 'basic' });
  account.take('bob', { Stamp: 2, Settings: { theme: 'default', ultra: true, mode: 'advanced' } });
  assert.deepEqual(plain(saved.read('bob')), { theme: 'default', mode: 'advanced' });
  account.take('bob', { Stamp: 3, Settings: { theme: 'default', ultra: false } });
  assert.deepEqual(plain(saved.read('bob')), { theme: 'default' });
});

test('gives the server its first copy from the device', () => {
  const { account } = memory({}, { 'lounge-ada': JSON.stringify({ sort: 'Year', view: 'Grid', theme: 'default' }) });
  account.take('ada', { Stamp: 0, Settings: null });
  clearTimeout(account.timer);
  assert.deepEqual(plain(account.waiting), { id: 'ada', values: { view: 'Grid', theme: 'default' } });
});
