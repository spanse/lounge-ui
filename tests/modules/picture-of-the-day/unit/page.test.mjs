// What the page asks the server for, and what it does with the choices.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, run } from '../../../support/scripts.mjs';

const { Daily, today } = run(
  [
    'core/page/sounds.js',
    'core/page/app/01-icons.js',
    'modules/themes/page/02-theme.js',
    'core/page/app/03-options.js',
    'core/page/app/04-helpers.js',
    'modules/picture-of-the-day/page/13-daily.js',
    'core/page/app/15-memory.js',
  ],
  'Daily today',
);
const plain = (value) => JSON.parse(JSON.stringify(value));

// Stands in for the whole interface. asked counts how often the server would be asked.
function make(skips, state) {
  const app = {
    state: { back: 'daily', themes: [], ...state },
    setState(change, then) {
      Object.assign(this.state, change);
      if (then) then();
    },
  };
  const daily = new Daily(app, skips);
  daily.asked = 0;
  daily.ask = () => daily.asked++;
  return { app, daily };
}

test('stays at the one that was chosen until the day is over', () => {
  assert.deepEqual(plain(make({ day: today(), n: 3 }).app.state.skips), { day: today(), n: 3 });
  for (const old of [undefined, null, { day: '2020-01-01', n: 3 }])
    assert.deepEqual(plain(make(old).app.state.skips), { day: today(), n: 0 });
});

test('starts the new day while Lounge stays open', () => {
  const { app, daily } = make();
  daily.turn();
  assert.equal(daily.asked, 0);
  app.state.skips = { day: '2020-01-01', n: 7 };
  app.state.back = 'film';
  daily.turn();
  assert.equal(daily.asked, 0, 'something else is behind the page');
  app.state.back = 'daily';
  daily.turn();
  assert.equal(daily.asked, 1);
  assert.deepEqual(plain(app.state.skips), { day: today(), n: 0 });
});

test('goes back no further than the first, and on to 50 at most', () => {
  const { app, daily } = make();
  daily.skip(-1);
  assert.equal(app.state.skips.n, 0);
  daily.skip(1);
  daily.skip(1);
  daily.skip(-1);
  assert.equal(app.state.skips.n, 1);
  app.state.skips = { day: today(), n: 50 };
  daily.skip(1);
  assert.equal(app.state.skips.n, 50);
});

test('starts at the first one again when the subjects change', () => {
  const { app, daily } = make({ day: today(), n: 4 });
  daily.toggle('space');
  assert.deepEqual(plain([app.state.themes, app.state.skips.n, daily.asked]), [['space'], 0, 1]);
  daily.toggle('coast');
  assert.deepEqual(plain(app.state.themes), ['space', 'coast']);
  daily.toggle('space');
  assert.deepEqual(plain(app.state.themes), ['coast']);
});

test('has nothing to show while something else is behind the page', () => {
  const { app, daily } = make();
  assert.ok(!daily.item());
  app.state.day = { Item: { Title: 'A' } };
  assert.equal(daily.item().Title, 'A');
  app.state.back = 'art';
  assert.ok(!daily.item());
});

test('the readme lists the subjects of each source', () => {
  const code = read('modules/picture-of-the-day/server/DailySources.cs'),
    found = [...code.matchAll(/^\s+new\("\w+", "([^"]+)", (\[.*?\]), (\[.*?\]), (\[.*?\])\)/gm)].map(([, name, ...words]) =>
      [name, ...words.map((w) => (w === '[]' ? '' : '✓'))].join('|'),
    );
  const rows = read('modules/picture-of-the-day/README.md')
    .split('| Subject | Pexels')[1]
    .split('\n\n')[0]
    .split('\n')
    .slice(2)
    .map((row) =>
      row
        .split('|')
        .slice(1, 5)
        .map((cell) => cell.trim())
        .join('|'),
    );
  assert.equal(found.length, 8);
  assert.deepEqual(rows, found);
});
