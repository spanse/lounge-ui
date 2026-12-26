// How loud each number on the volume slider is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { loudness } = run(['core/page/sounds.js', ...everything()], 'loudness', {}, {});

test('makes half of the slider half of the loudness in the desktop app, which cubes the number', () => {
  assert.equal(loudness.evened(0), 0);
  assert.equal(loudness.evened(100), 100);
  assert.equal(loudness.evened(130), 100);
  for (const number of [10, 25, 50, 75]) {
    const loud = Math.pow(loudness.evened(number) / 100, 3) * 100;
    assert.ok(Math.abs(loud - number) < 2, number + ' is ' + loud);
  }
});

test('tells the desktop app once, and only when it is there', () => {
  const page = run(['core/page/sounds.js', ...everything()], 'window loudness', {}, {}),
    told = [];
  page.loudness.app();
  page.window.api = { player: { setVolume: (...all) => told.push(all) } };
  page.loudness.app();
  page.loudness.app();
  page.window.api.player.setVolume(50, 'done');
  assert.deepEqual(told, [[79, 'done']]);
});
