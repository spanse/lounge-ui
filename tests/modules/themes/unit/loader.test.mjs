// What the page makes of a theme.json.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { folders, page, read, theme } from './page.mjs';

const { tailor, isFile, bright, contrast, PLACES, USUAL, changed, resumed, credited } = page();
const LEAST = { name: 'A', settings: { background: 'theme', sounds: 'Normal' } };
const CASES = JSON.parse(read('tests/modules/themes/unit/cases.json'));
const seen = (given) => JSON.stringify(tailor('a', '1', given));
function put(path, value, more) {
  const given = structuredClone({ ...LEAST, ...more }),
    keys = path.split('.'),
    last = keys.pop();
  keys.reduce((at, k) => (at[k] ??= {}), given)[last] = value;
  return given;
}
const looks = (more) => tailor('a', '1', { ...LEAST, ...more });

// The same cases as ThemeRulesTests.cs: what the server lists as a problem is what the page does not use.
for (const { name, path, value, refused, with: more } of CASES)
  test(name, () => {
    const given = put(path, value, more),
      without = structuredClone(given),
      keys = path.split('.');
    delete keys.slice(0, -1).reduce((at, k) => at[k], without)[keys.at(-1)];
    assert.equal(seen(given) === seen(without), refused, 'the page ' + (refused ? 'used' : 'ignored') + ' it');
  });

test('the smallest theme is complete', () => {
  const t = tailor('a', '1', LEAST);
  assert.equal(t.type, 'standard');
  assert.equal(t.classes, 'shape-rounded hover-lift corners-round buttons-plain moves-plain');
  assert.equal(t.vars['--fill'], '0.3');
  assert.equal(t.frost, 0.5);
  assert.equal(t.vars['--titles'], null);
  assert.equal(t.vars['--shelf'], '#6d452b');
  for (const place of PLACES) assert.match(t.parts[place].colours.accent, /^#[0-9a-f]{6}$/);
});

test('nothing in a file can stop the page', () => {
  const odd = [null, undefined, 1, 'text', [], {}, true, [[]], { a: { b: 1 } }];
  const groups = [
    'settings',
    'colours',
    'panels',
    'bookcase',
    'posters',
    'pointer',
    'slider',
    'loading',
    'icons',
    'fonts',
    'sounds',
    'clips',
    'categories',
    'background',
    'style',
    'type',
    'name',
    'corners',
  ];
  for (const value of odd) {
    assert.ok(tailor('a', '1', value).name);
    for (const group of groups) assert.ok(tailor('a', '1', { ...LEAST, [group]: value }), group);
    for (const part of ['shared', 'films']) assert.ok(tailor('a', '1', { ...LEAST, categories: { [part]: value } }));
    for (const key of ['colours', 'background', 'light', 'icon'])
      assert.ok(tailor('a', '1', { ...LEAST, categories: { films: { [key]: value } } }), key);
  }
});

test('a standard theme cannot make text hard to read, whatever its colours', () => {
  const levels = ['00', '40', '80', 'c0', 'ff'];
  for (const r of levels)
    for (const g of levels)
      for (const b of levels) {
        const c = '#' + r + g + b,
          all = Object.fromEntries('accent accent2 light ink deep shade shadow floor titles headings'.split(' ').map((k) => [k, c]));
        const t = looks({ colours: all, bookcase: { shelves: c, trim: c, back: c }, categories: { films: { colours: all } } });
        const { accent, ink, deep } = t.parts.films.colours;
        assert.ok(contrast(accent, ink) >= 4.5, c + ': the text on the accent');
        assert.ok(contrast('#ffffff', deep) >= 4.5, c + ': white text on the darkest shade');
        assert.ok(contrast('#ffffff', t.vars['--floor']) >= 4.5, c + ': white text on the page');
        if (t.vars['--titles']) assert.ok(contrast(t.vars['--titles'], '#0a0c16') >= 4.5, c + ': titles on a panel');
      }
});

test('a category takes from shared, and then from the theme', () => {
  const t = looks({
    colours: { accent: '#ffb040' },
    categories: { shared: { light: { waves: 2 } }, films: { colours: { accent: '#40ffb0' }, light: { waves: 1 } } },
  });
  assert.equal(t.parts.series.colours.accent, '#ffb040');
  assert.equal(t.parts.films.colours.accent, '#40ffb0');
  assert.equal(t.parts.series.light.waves, 2);
  assert.equal(t.parts.films.light.waves, 1);
});

test('headings take the colour of the titles unless they have their own', () => {
  assert.equal(looks({ colours: { titles: '#ffe0a0' } }).vars['--headings'], '#ffe0a0');
  assert.equal(looks({ colours: { titles: '#ffe0a0', headings: '#a0e0ff' } }).vars['--headings'], '#a0e0ff');
});

test('a line around the panels needs a colour', () => {
  assert.match(looks({ panels: { edge: '#c8963a' } }).classes, /edge-single/);
  assert.match(looks({ panels: { edge: '#c8963a', edgeLine: 'double' } }).classes, /edge-double/);
  assert.doesNotMatch(looks({ panels: { edgeLine: 'double' } }).classes, /edge-/);
});

test('only a non-standard theme has a stylesheet', () => {
  assert.equal(looks({ style: 'a.css' }).files.style, null);
  assert.equal(looks({ style: 'a.css', type: 'standard' }).files.style, null);
  assert.equal(looks({ style: 'a.css', type: 'Non-Standard' }).files.style, null);
  assert.equal(looks({ style: 'a.css', type: 'non-standard' }).files.style, 'http://server/Lounge/Themes/a/a.css?1');
});

test('a non-standard theme can use any colour', () => {
  const colours = { accent: '#101010', ink: '#111111', shade: '#ffffff', titles: '#200000' };
  const t = looks({ type: 'non-standard', colours, categories: { shared: { light: { top: '#ffffff' } } } });
  assert.equal(t.standard, false);
  assert.equal(t.parts.films.colours.accent, '#101010');
  assert.equal(t.parts.films.colours.ink, '#111111');
  assert.equal(t.vars['--shade'], '255,255,255');
  assert.equal(t.vars['--titles'], '#200000');
  assert.equal(t.parts.films.light.top, '#ffffff');
});

test('a non-standard theme still cannot break the page with values that are not colours', () => {
  const t = looks({ type: 'non-standard', colours: { accent: 'red', shade: 'url(x)' }, panels: { opacity: 'x' } });
  assert.match(t.parts.films.colours.accent, /^#[0-9a-f]{6}$/);
  assert.equal(t.vars['--shade'], '10,12,22');
  assert.equal(t.vars['--fill'], '0.3');
});

test('file names stay inside the theme', () => {
  for (const good of ['a.png', 'in/a b.png', 'in/deeper/a.PNG']) assert.ok(isFile(good, /\.png$/i), good);
  for (const bad of [
    '../a.png',
    'in/../../a.png',
    '/a.png',
    'http://x/a.png',
    '//x/a.png',
    'a.png?b',
    'a.png#b',
    'in\\a.png',
    'a',
    '',
    null,
    3,
  ])
    assert.ok(!isFile(bad, /\.png$/i), String(bad));
  assert.equal(tailor('my theme', '1', { preview: 'in/a b.png' }).preview, 'http://server/Lounge/Themes/my%20theme/in/a%20b.png?1');
});

test('a file is only used where its kind fits', () => {
  const t = looks({
    type: 'non-standard',
    preview: 'a.webm',
    style: 'a.png',
    icons: { play: 'a.png' },
    fonts: { text: ['a.ttf', 'a.png'] },
    sounds: { tap: 'a.webm' },
    clips: { play: { video: 'a.ogg' } },
    categories: { films: { icon: 'a.mp4', background: { video: 'a.gif', picture: 'a.css' } } },
  });
  assert.equal(t.preview, null);
  assert.equal(t.files.style, null);
  assert.equal(t.files.buttons.length, 0);
  assert.equal(t.files.text.files.length, 1);
  assert.equal(t.clips.play, null);
  assert.equal(t.parts.films.icon, null);
  assert.equal(t.parts.films.film, null);
});

test('a very long name is cut', () => assert.equal(looks({ name: 'x'.repeat(5000) }).name.length, 200));

test('the choices a theme starts with', () => {
  const all = {
    background: 'artwork',
    pictureOfTheDay: ['space'],
    sounds: 'Quiet',
    animations: 'Reduced',
    posters: 'Simple',
    clutter: 0,
    view: 'Grid',
    clips: false,
    speech: false,
  };
  assert.deepEqual(JSON.parse(JSON.stringify(looks({ settings: all }).settings)), {
    back: 'art',
    themes: ['space'],
    sound: 'Quiet',
    motion: 'Reduced',
    posters: 'Simple',
    clutter: 0,
    view: 'Grid',
    clips: false,
    speech: false,
  });
  // What a theme leaves out stays as the person had it.
  assert.deepEqual(Object.keys(looks({}).settings), ['back', 'sound']);
});

// What stays and what changes when someone moves from one theme to another.
const plain = (v) => JSON.parse(JSON.stringify(v));
const film = looks({ settings: { background: 'theme', sounds: 'Normal' } }),
  quiet = looks({ settings: { background: 'none', sounds: 'Off', view: 'Grid' } });

test('another theme brings its own choices, and leaves the rest alone', () => {
  const { now } = plain(changed(film, quiet, 'quiet', { ...USUAL, theme: 'film', looks: {}, clutter: 4, motion: 'Reduced', view: 'List' }));
  assert.equal(now.back, 'none');
  assert.equal(now.sound, 'Off');
  assert.equal(now.view, 'Grid');
  assert.equal(now.clutter, 4);
  assert.equal(now.motion, 'Reduced');
});

test('what someone changed in a theme comes back with it', () => {
  const first = plain(changed(film, quiet, 'quiet', { ...USUAL, theme: 'film', looks: {}, back: 'art', sound: 'Quiet' }));
  const second = plain(changed(quiet, film, 'film', { ...first.now, theme: 'quiet', looks: first.looks }));
  assert.equal(second.now.back, 'art');
  assert.equal(second.now.sound, 'Quiet');
  assert.deepEqual(Object.keys(second.looks).sort(), ['film', 'quiet']);
});

test('an account gets what it has kept, then what the theme says, then the usual', () => {
  const { now, looks: kept } = plain(resumed(quiet, { sound: 'Normal', view: 'Nonsense' }));
  assert.equal(now.sound, 'Normal');
  assert.equal(now.back, 'none');
  assert.equal(now.view, 'Grid');
  assert.equal(now.clutter, USUAL.clutter);
  assert.deepEqual(kept, {});
});

test('names who made a background, and nothing that is missing', () => {
  const credit = (given, video) =>
    credited(
      looks({ categories: { films: { background: { [video ? 'video' : 'picture']: video ? 'a.webm' : 'a.jpg', credit: given } } } }).parts
        .films.film,
      true,
    );
  assert.equal(credit({ title: 'Reef', place: 'Lisbon', by: 'Ana', licence: 'CC BY 4.0' }, true), 'Reef. Lisbon. Video: Ana, CC BY 4.0. ');
  assert.equal(credit({ by: 'Ana' }), 'Picture: Ana. ');
  assert.equal(credit({ title: 5, by: ['x'] }), '');
});

test('a sound keeps its chance and whether it is a voice', () => {
  const { tap, open, step } = looks({
    sounds: { tap: { file: 'a.ogg', chance: 0.2, speech: true }, open: ['a.ogg', 'a.txt', [[1, 2, 0, 1, 0.1]], 7], step: { chance: 1 } },
  }).sounds;
  assert.deepEqual(plain(tap), { file: 'http://server/Lounge/Themes/a/a.ogg?1', chance: 0.2, speech: true });
  assert.equal(open.length, 2);
  assert.equal(step, undefined);
});

for (const id of folders('modules/themes/official'))
  test('official theme ' + id + ' keeps every value it gives', () => {
    const given = theme('modules/themes/official/' + id),
      t = tailor(id, '1', given);
    assert.equal(t.standard, true);
    for (const place of PLACES) {
      const own = given.categories?.[place]?.colours?.accent;
      if (own) assert.equal(t.parts[place].colours.accent, own, place);
      for (const k of ['top', 'mid', 'low']) assert.ok(bright(t.parts[place].light[k]) <= 0.5, place + ' ' + k);
    }
  });
