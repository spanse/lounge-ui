// What is remembered for an account, on this device and on the server.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ROOT, everything, run } from '../../support/scripts.mjs';

const { SHARED, DRESS, USUAL, KEPT, fitting, packed, local, sortOf } = run(
  ['core/page/sounds.js', ...everything()],
  'SHARED DRESS USUAL KEPT fitting packed local sortOf',
);
const plain = (value) => JSON.parse(JSON.stringify(value));

test('takes only values that Lounge knows', () => {
  assert.deepEqual(plain(fitting({ back: 'art', view: 'Grid', clutter: 3 })), { back: 'art', clutter: 3, view: 'Grid' });
  assert.deepEqual(
    plain(fitting({ back: 'x', themes: 'space', sound: 1, motion: true, posters: null, clutter: 9, view: 'Wall', clips: 'on', speech: 0 })),
    {},
  );
  assert.deepEqual(Object.keys(plain(fitting(USUAL))).sort(), Object.keys(DRESS).sort(), 'every setting has a usual value that fits');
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
