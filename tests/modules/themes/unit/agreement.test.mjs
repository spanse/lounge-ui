// theme.schema.json is the one list of what a theme can contain. The code, the documentation and the themes have to agree with it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { ROOT, page, read } from './page.mjs';

const HERE = 'modules/themes/';
const RULES = JSON.parse(read(HERE + 'theme.schema.json'));
const code = page();
const sorted = (list) => [...list].map(String).sort();
const same = (found, expected) => assert.deepEqual(sorted(found), sorted(expected));
const rule = (path) =>
  path.split('.').reduce((node, key) => {
    const next = node.properties[key];
    return next.$ref ? RULES.definitions[next.$ref.split('/').pop()] : next;
  }, RULES);
const words = (text, name) => [...text.match(new RegExp(name + ' = \\[(.*?)\\]', 's'))[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

const LISTS = {
  TYPES: 'type',
  SHAPES: 'posters.shape',
  HOVERS: 'posters.hover',
  CORNERS: 'corners',
  TRAILS: 'pointer.trail',
  CLICKS: 'pointer.click',
  LOADERS: 'loading.move',
  BUTTONS: 'buttons',
  MOVEMENTS: 'movement',
  LINES: 'panels.edgeLine',
  VIEWS: 'settings.view',
};
for (const [name, path] of Object.entries(LISTS)) test(`the values of ${path}`, () => same(code[name], rule(path).enum));
for (const name of ['DARK', 'BACKDROP', 'VIVID', 'PALE'])
  test(`the limit of a ${name.toLowerCase()} colour`, () => {
    const { maxLight, minLight } = RULES.definitions[name.toLowerCase()];
    assert.equal(code[name], maxLight ?? minLight);
  });
test('the accent of a theme that gives none', () =>
  assert.equal(
    read(HERE + 'loader/ThemeRules.cs').match(/Usual = "([^"]+)"/)[1],
    code.shades({}, { vivid: () => false, dark: () => false, ink: () => false }).accent,
  ));
test('the types that have an icon', () => same(Object.keys(code.SEALS), ['official', ...rule('type').enum]));
test('the kinds of tone', () => {
  same(code.VOICES, rule('sounds.voice').enum);
  for (const voice of code.VOICES) assert.ok(read('skin/sounds.js').includes(`'${voice}'`), voice);
});
test('the icons', () => same(Object.keys(code.ICONS), rule('icons').propertyNames.enum));
test('the categories', () => same([...code.PLACES, 'shared'], Object.keys(rule('categories').properties)));
test('the steps of Clutter', () =>
  same(
    Array.from({ length: code.ROOM + 1 }, (_, i) => i),
    rule('settings.clutter').enum,
  ));
test('the sounds', () => {
  const text = read('skin/sounds.js'),
    plain = [...text.match(/const PLAIN = {\n(.*?)\n  };/s)[1].matchAll(/^    (\w+):/gm)].map((m) => m[1]);
  same([...plain, ...words(text, 'EXTRA'), 'voice'], Object.keys(rule('sounds').properties));
});
test('the settings a theme can start with', () => {
  const preset = read(HERE + 'loader/02-theme.js').match(/function preset.*?\n}/s)[0];
  same(new Set([...preset.matchAll(/\bs\.(\w+)/g)].map((m) => m[1])), Object.keys(rule('settings').properties));
});
test('the subjects of the picture of the day', () => {
  const found = [...read('plugin/Daily/DailySources.cs').matchAll(/^\s+new\("(\w+)", "/gm)].map((m) => m[1]);
  same(found, rule('settings.pictureOfTheDay').items.enum);
  same(code.SUBJECTS, found);
});

test('the first theme', () => {
  const first = read(HERE + 'loader/Themes.cs').match(/First = "([^"]+)"/)[1];
  assert.equal(code.account.first, first);
  assert.ok(read(HERE + `official/${first}/theme.json`));
});

test('every option is tested with a good and a bad value', () => {
  const deref = (node) => (node.$ref ? deref(RULES.definitions[node.$ref.split('/').pop()]) : node);
  const every = (node, path) => {
    const { properties } = deref(node);
    if (!properties) return [path];
    return Object.entries(properties).flatMap(([k, v]) => every(v, path === 'categories' ? 'categories.*' : path ? path + '.' + k : k));
  };
  const family = (path) => path.replace(/^categories\.\w+/, 'categories.*').replace(/^icons\..*/, 'icons');
  const cases = JSON.parse(read('tests/modules/themes/unit/cases.json'));
  // A stylesheet depends on the type of the theme, so it has tests of its own in the other files.
  const all = [...new Set(every(RULES, ''))].filter((path) => path !== '$schema' && path !== 'style');
  for (const refused of [false, true]) {
    const tested = new Set(cases.filter((c) => c.refused === refused).map((c) => family(c.at || c.path)));
    assert.deepEqual(
      all.filter((path) => !tested.has(path)),
      [],
      refused ? 'no bad value' : 'no good value',
    );
  }
});

test('every value of a look has its styles', () => {
  const css = read(HERE + 'loader/20-theme-options.css');
  // The first value of each list is how the page looks without a class.
  const classes = { shape: 'SHAPES', corners: 'CORNERS', buttons: 'BUTTONS', moves: 'MOVEMENTS' };
  for (const [prefix, list] of Object.entries(classes)) for (const v of code[list].slice(1)) assert.ok(css.includes(`.${prefix}-${v}`), v);
  for (const v of code.HOVERS.filter((v) => v !== 'none')) assert.ok(css.includes('.hover-' + v), v);
  for (const v of code.LINES) assert.ok(css.includes('.edge-' + v), v);
  for (const v of code.MOVES) assert.ok(css.includes('.i-' + v), v);
});

test('nothing about the options of a theme is styled anywhere else', () => {
  for (const file of readdirSync(new URL('skin/styles/', ROOT)))
    assert.equal(
      read('skin/styles/' + file).match(/\.(shape|hover|corners|buttons|moves|edge)-\w+|\.i-\w+|\.l-(card|framed|moored|matt)\b/)?.[0],
      undefined,
      file,
    );
});

test('every option is in the documentation', () => {
  const text = read(HERE + 'README.md') + read(HERE + 'reference.md');
  const marked = [...text.matchAll(/```.*?```|`[^`\n]+`/gs)].join(' ');
  const known = new Set(marked.match(/[\w$#-]+/g));
  const names = (node) => [
    ...Object.entries(node.properties || {}).flatMap(([k, v]) => [k, ...names(v)]),
    ...(node.items ? names(node.items) : []),
    ...(node.anyOf || []).flatMap(names),
    ...[...(node.enum || []), ...(node.propertyNames?.enum || [])].filter((v) => typeof v === 'string'),
  ];
  const all = new Set([RULES, ...Object.values(RULES.definitions)].flatMap(names));
  all.delete('$schema');
  assert.deepEqual(
    [...all].filter((name) => !known.has(name)),
    [],
  );
});

test('the example is the same as the official theme', () => {
  const files = (path) => {
    const base = new URL(HERE + path + '/', ROOT);
    return readdirSync(base, { recursive: true })
      .filter((f) => statSync(new URL(f, base)).isFile())
      .sort()
      .map((f) => [f, readFileSync(new URL(f, base)).toString('base64')]);
  };
  assert.deepEqual(files('examples/deep-space'), files('official/deep-space'));
});
