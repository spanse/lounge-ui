// What the Curator page makes of the findings, and that it has words for everything the server can find.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { names, read, run } from '../../../support/scripts.mjs';

const HERE = 'modules/curator/';
// A drawn page is a tree of plain objects here. A part of the page is drawn as soon as it is used.
const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) });
class Component {
  constructor(props) {
    this.props = props;
  }
  setState(change) {
    Object.assign(this.state, typeof change === 'function' ? change(this.state) : change);
  }
}
const { Curator, Sources, KINDS, UNITS, SKIPPED, COMPARED, ago, isNew } = run(
  [
    'core/page/sounds.js',
    'core/page/app/01-icons.js',
    'modules/themes/page/02-theme.js',
    'core/page/app/03-options.js',
    'core/page/app/04-helpers.js',
    'core/page/app/09-pictures.js',
    HERE + 'page/13-curator.js',
    HERE + 'page/13-curator-sources.js',
    HERE + 'page/13-curator-words.js',
  ],
  'Curator Sources KINDS UNITS SKIPPED COMPARED ago isNew',
  { h, Component },
);
// The same list as ChecksTests.cs, which has a library for each.
const PROBLEMS = JSON.parse(read('tests/modules/curator/unit/problems.json'));
const plain = (value) => JSON.parse(JSON.stringify(value));

const all = (node, want, found = []) => {
  if (Array.isArray(node)) node.forEach((n) => all(n, want, found));
  else if (node && typeof node === 'object') {
    if (want(node)) found.push(node);
    all(node.children, want, found);
  }
  return found;
};
const text = (node) =>
  Array.isArray(node)
    ? node.map(text).join('')
    : node && typeof node === 'object'
      ? text(node.children)
      : node === null || node === undefined || typeof node === 'boolean'
        ? ''
        : String(node);
const by = (name) => (n) =>
  String(n.props?.class || '')
    .split(' ')
    .includes(name);
const said = (node, name) => all(node, by(name)).map(text);

let made = 0;
const finding = (more) => ({
  Key: 'k' + made++,
  Kind: 'artwork',
  Group: 'none',
  Title: 'Amber',
  Detail: '',
  Parts: [],
  Total: 0,
  Have: 0,
  Count: 1,
  Unsure: false,
  Hidden: false,
  Library: 'Films',
  Folders: [],
  Links: [],
  Entries: 0,
  ...more,
});
function draw(findings, state = {}, data = {}) {
  const page = new Curator({ was: {}, titles: new Map(), say: (m) => (page.said = m), onOpen: () => {} });
  page.setState({
    data: { At: new Date().toISOString(), Findings: findings, Notes: [], Running: false, ...data },
    kind: findings[0]?.Kind,
    ...state,
  });
  const now = () => page.render(page.props, page.state);
  return Object.assign(page, { now, body: now() });
}

/* words */
test('there are words for every problem, and for nothing else', () => {
  const worded = plain(KINDS).flatMap(([kind, , , groups]) => Object.keys(groups).map((g) => kind + '-' + g));
  // A kind with one more group than it has words for uses its own name.
  assert.deepEqual([...worded, 'films-'].sort(), [...PROBLEMS].sort());
});

test('the server and the page have the same kinds', () => {
  const server = [...read(HERE + 'server/Findings.cs').matchAll(/const string \w+ = "(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(plain(KINDS.map((k) => k[0])).sort(), server.sort());
});

test('what is said about some groups is about groups that exist', () => {
  for (const name of Object.keys(UNITS)) assert.ok(PROBLEMS.includes(name), name);
  for (const [group, kinds] of Object.entries(SKIPPED)) {
    assert.ok(PROBLEMS.includes('unchecked-' + group), group);
    for (const kind of kinds)
      assert.ok(
        KINDS.some((k) => k[0] === kind),
        kind,
      );
  }
  assert.equal(PROBLEMS.filter((p) => COMPARED.test(p)).length, 7);
});

test('no two headings of a kind are the same', () => {
  for (const [, name, , groups] of KINDS) {
    const headings = Object.values(groups).map((g) => g[0]);
    assert.equal(new Set(headings).size, headings.length, name);
  }
});

/* the page */
for (const problem of PROBLEMS)
  test('draws ' + problem, () => {
    const [kind, group] = problem.split('-');
    const parts = [{ Label: 'Season 1', Text: 'Episode 2' }];
    const page = draw([finding({ Kind: kind, Group: group, Count: 2, Total: 9, Have: 7, Parts: parts })]);
    assert.deepEqual(said(page.body, 'parts'), ['Season 1Episode 2']);
    const heading = all(page.body, (n) => n.type === 'h2').map(text)[0];
    const words = plain(KINDS).find((k) => k[0] === kind)[3][group];
    if (words) assert.ok(heading.startsWith(words[0]), heading);
    assert.doesNotMatch(text(page.body), /undefined|null|NaN|\[object/);
  });

test('counts a title once in the menu, however many problems it has', () => {
  const page = draw([finding({ ItemId: 'a' }), finding({ ItemId: 'a', Group: 'frame' }), finding({ ItemId: 'b' })]);
  const row = all(page.body, by('row')).find((r) => text(r).startsWith('Missing artwork'));
  assert.equal(text(row), 'Missing artwork2');
});

test('says how much of a series is there', () => {
  const page = draw([finding({ Kind: 'episodes', Group: 'some', Title: 'Slate', Count: 3, Have: 9, Total: 12 })]);
  assert.deepEqual(said(page.body, 'tally'), ['3 missingHave 9 of 12']);
  assert.equal(all(page.body, by('part-of'))[0].children[0].props.style.width, '75%');
  assert.match(text(page.body), /3 episodes missing from 1 series\./);
});

test('shows a few parts, and all of them once opened', () => {
  const f = finding({ Kind: 'episodes', Group: 'some', Parts: Array.from({ length: 12 }, (_, i) => ({ Label: 'Season ' + (i + 1) })) });
  const page = draw([f]);
  assert.equal(all(page.body, by('part')).length, 9);
  assert.deepEqual(said(page.body, 'rest'), ['+4 more']);
  page.setState({ wide: f.Key });
  assert.equal(all(page.now(), by('part')).length, 12);
});

test('keeps hidden findings in a list of their own', () => {
  const page = draw([finding({ Title: 'Amber' }), finding({ Title: 'Cobalt', Hidden: true })]);
  assert.deepEqual(said(page.body, 'head').length, 1);
  assert.equal(text(all(page.body, by('row')).at(-1)), 'Hidden1');
  page.setState({ kind: 'hidden' });
  assert.match(text(all(page.now(), by('finds'))), /Cobalt/);
  assert.doesNotMatch(text(all(page.now(), by('finds'))), /Amber/);
});

test('finds a title by part of its name', () => {
  const l = [finding({ Title: 'Amber' }), finding({ Title: 'Cobalt Road' })];
  assert.equal(said(draw(l, { find: ' cobalt ' }).body, 'head').length, 1);
  assert.match(text(draw(l, { find: 'zzz' }).body), /No title here matches "zzz"\./);
});

test('says when a list may be incomplete, but only where that matters', () => {
  const data = { Notes: ['TMDb could not be reached.'] };
  assert.match(
    text(draw([finding({ Kind: 'episodes', Group: 'some' })], {}, data).body),
    /may be incomplete\. TMDb could not be reached\./,
  );
  assert.doesNotMatch(text(draw([finding()], {}, data).body), /incomplete/);
});

test('says how many titles a list says nothing about', () => {
  const page = draw([finding({ Kind: 'episodes', Group: 'some' }), finding({ Kind: 'unchecked', Group: 'shows', ItemId: 'x' })]);
  assert.deepEqual(said(page.body, 'skipped'), ['1 title could not be checked. Show it']);
});

test('says what the server is doing', () => {
  const status = (data) => draw([], {}, data).status();
  assert.equal(status({ Running: true, Step: 'Comparing', Total: 0 }), 'Comparing');
  assert.equal(status({ Running: true, Step: 'Looking up', Done: 3, Total: 1200 }), `Looking up, 3 of ${(1200).toLocaleString()}`);
  assert.equal(status({ Scanning: true }), 'Waiting for the library scan to finish');
  assert.equal(status({ Error: 'Check failed.' }), 'Check failed.');
  assert.equal(status({}), 'Checked just now');
  assert.match(text(draw([], {}, { At: null }).body), /First check in progress/);
  assert.match(text(draw([], { kind: 'episodes' }).body), /No problems found\./);
});

test('writes how long ago', () => {
  const at = (minutes) => ago(new Date(Date.now() - minutes * 60000));
  assert.deepEqual([0, 1, 59, 60, 1440, 4320].map(at), [
    'just now',
    '1 minute ago',
    '59 minutes ago',
    '1 hour ago',
    '1 day ago',
    '3 days ago',
  ]);
  assert.ok(isNew({ Since: new Date(Date.now() - 6 * 86400000) }));
  assert.ok(!isNew({ Since: new Date(Date.now() - 8 * 86400000) }));
  assert.ok(!isNew({ Since: null }));
});

/* sources */
test('puts the sources in order, and saves them the way the server reads them', () => {
  const source = (Name, On = true) => ({ Name, On, Covers: '', Site: 'https://example.org' });
  let saved;
  const panel = new Sources({
    now: { Shows: [source('TMDb'), source('TVmaze', false), source('AniList')], Films: [source('TMDb')], All: false },
    onSave: (q) => (saved = q),
    onClose: () => {},
  });
  const now = () => panel.render(panel.props, panel.state);
  const press = (name) => all(now(), (n) => n.type === 'button' && (n.props['aria-label'] === name || text(n) === name))[0].props.onClick();
  assert.deepEqual(said(now(), 'rank'), ['1', '', '2', '1']);
  press('Move AniList up');
  press('Move AniList up');
  press('All together');
  press('Save and check again');
  assert.deepEqual(plain(saved), { shows: 'AniList,TMDb,-TVmaze', films: 'TMDb', all: true });
});

test('does not use a source that has no key yet', () => {
  const now = {
    Shows: [{ Name: 'Trakt', On: true, Asks: ['Client ID'], HasKey: false, Covers: 'Episodes', Site: '' }],
    Films: [],
    All: false,
  };
  const panel = new Sources({ now });
  const drawn = panel.render(panel.props, panel.state);
  assert.match(text(drawn), /Needs a key/);
  assert.match(text(drawn), /Not checked while no source is on\./);
});

/* where things are */
test('Curator is styled in its own folder', () => {
  const own = /\.(curator|kinds|finds|found|tally|part|part-of|sources|source|choose|refs|seek|unsure|compared)\b(?!-)/;
  for (const file of names('core/page/styles/')) {
    const css = read('core/page/styles/' + file).replace(/\/\*.*?\*\//gs, '');
    // A list of everything that scrolls, or that can be clicked, may name it among others.
    for (const [, rule] of css.matchAll(/([^{}]+)\{/g)) assert.ok(!rule.split(',').every((s) => own.test(s)), file + ': ' + rule.trim());
  }
});

test('every source is in the readme', () => {
  const readme = read(HERE + 'README.md');
  const sources = [...read(HERE + 'server/Sources.cs').matchAll(/public const string \w+ = "(\w+)"/g)].map((m) => m[1]);
  assert.equal(sources.length, 10);
  for (const name of sources) assert.ok(readme.includes(name), name);
});
