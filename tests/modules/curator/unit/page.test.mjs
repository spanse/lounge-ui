// What the Curator page makes of the findings, and that it has words for everything the server can find.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { names, read, run } from '../../../support/scripts.mjs';

const HERE = 'modules/curator/';
const plain = (value) => JSON.parse(JSON.stringify(value));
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
// What the page asks of the server, and what it gets back.
const sent = [];
let answer = () => ({});
const reply = async (path, more) => {
  sent.push(plain([path.replace('http://server/', ''), ...more].filter((x) => x !== null && x !== undefined)));
  return answer(path);
};
const { Curator, CuratorOptions, Dialog, Identify, KINDS, UNITS, SKIPPED, COMPARED, IDENTIFY, EDIT, SCAN, REPLACED, sought, ago, isNew } =
  run(
    [
      'core/page/sounds.js',
      'core/page/app/01-icons.js',
      'modules/themes/page/02-theme.js',
      'core/page/app/03-options.js',
      'core/page/app/04-helpers.js',
      'core/page/app/09-pictures.js',
      'core/page/app/10-dialog.js',
      'core/page/app/10-menus.js',
      'core/page/app/12-title.js',
      HERE + 'page/13-curator-identify.js',
      HERE + 'page/13-curator-options.js',
      HERE + 'page/13-curator-words.js',
      HERE + 'page/13-curator.js',
    ],
    'Curator CuratorOptions Dialog Identify KINDS UNITS SKIPPED COMPARED IDENTIFY EDIT SCAN REPLACED sought ago isNew',
    { h, Component },
    {
      getUrl: (path, query) =>
        path +
        Object.entries(query || {})
          .map(([k, v], n) => (n ? '&' : '?') + k + '=' + v)
          .join(''),
      ajax: (r) => reply(r.url, [r.data ? JSON.parse(r.data) : null]),
      getJSON: (url) => reply(url, []),
    },
  );
// The same list as ChecksTests.cs, which has a library for each.
const PROBLEMS = JSON.parse(read('tests/modules/curator/unit/problems.json'));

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
  Since: null,
  Spare: 0,
  Named: null,
  Fetches: false,
  Scans: null,
  Library: 'Films',
  Folders: [],
  Links: [],
  Entries: 0,
  ...more,
});
const LOOKED_FOR = { Audio: ['English'], Subtitles: ['English'], Lines: 720 };
const source = (Name, On = true) => ({ Name, On, Covers: '', Site: 'https://example.org' });
const CHOSEN = {
  Shows: [source('TMDb'), source('TVmaze', false), source('AniList')],
  Films: [source('TMDb')],
  All: false,
  Audio: [{ Code: 'en', Name: 'English' }],
  Subtitles: [
    { Code: 'en', Name: 'English' },
    { Code: 'ja', Name: 'Japanese' },
  ],
  Lines: 720,
};
function draw(findings, state = {}, data = {}) {
  const page = new Curator({ was: {}, titles: new Map(), say: (m) => (page.said = m), onOpen: () => {} });
  page.setState({
    data: {
      At: new Date().toISOString(),
      Findings: findings,
      Notes: [],
      Running: false,
      HiddenGroups: [],
      Settings: CHOSEN,
      ...LOOKED_FOR,
      ...data,
    },
    kind: findings[0]?.Kind,
    ...state,
  });
  const now = () => page.render(page.props, page.state);
  const press = (name) => {
    const [button] = all(now(), (n) => n.type === 'button' && (n.props['aria-label'] === name || text(n) === name));
    assert.ok(button, 'there is a button ' + name);
    return button.props.onClick();
  };
  // The rows that are drawn, by title, and the numbers in the menu that are not 0.
  const rows = () => all(now(), by('found')).map((r) => ({ title: all(r, by('t'))[0].children[0], text: text(r), past: by('past')(r) }));
  const titles = () => rows().map((r) => r.title);
  const menu = () =>
    Object.fromEntries(
      all(now(), by('row'))
        .map((r) => [said(r, 't')[0], Number(said(r, 'n')[0])])
        .filter(([, n]) => n),
    );
  return Object.assign(page, { now, press, rows, titles, menu, body: now() });
}
const newly = () => new Date(Date.now() - 86400000).toISOString();

/* words */
test('there are words for every problem, and for nothing else', () => {
  const worded = plain(KINDS).flatMap(([kind, , , groups]) => Object.keys(groups).map((g) => kind + '-' + g));
  assert.deepEqual(worded.sort(), [...PROBLEMS].sort());
});

test('the server and the page have the same kinds', () => {
  const server = [...read(HERE + 'server/Findings.cs').matchAll(/const string \w+ = "(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(plain(KINDS.map((k) => k[0])).sort(), server.sort());
});

test('what is said about some groups is about groups that exist', () => {
  for (const name of [...Object.keys(UNITS), ...Object.keys(REPLACED)]) assert.ok(PROBLEMS.includes(name), name);
  for (const [group, kinds] of Object.entries(SKIPPED)) {
    assert.ok(PROBLEMS.includes('unchecked-' + group), group);
    for (const kind of kinds)
      assert.ok(
        KINDS.some((k) => k[0] === kind),
        kind,
      );
  }
  const covers = (rule) => PROBLEMS.filter((p) => rule.test(p)).length;
  assert.deepEqual([COMPARED, IDENTIFY].map(covers), [9, 13]);
  assert.ok(covers(EDIT) > 10 && covers(SCAN) > 30);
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
    const groups = plain(KINDS).find((k) => k[0] === kind)[3],
      words = groups[group][0].replace(/\{.*/, '');
    assert.ok(heading.startsWith(words), heading);
    assert.doesNotMatch(text(page.body), /undefined|null|NaN|\[object|[{}]/);
  });

test('says what was fetched in vain', () => {
  const page = draw([
    finding({ Key: 'a', Title: 'Amber', Tried: newly() }),
    finding({ Key: 'b', Title: 'Cobalt' }),
    finding({ Key: 'c', Title: 'Moss', Tried: newly(), Solved: true }),
  ]);
  assert.deepEqual(
    page.rows().map((r) => /Nothing found/.test(r.text)),
    [true, false, false],
  );
});

test('counts a title once in the menu, however many problems it has', () => {
  const page = draw([finding({ ItemId: 'a' }), finding({ ItemId: 'a', Group: 'frame' }), finding({ ItemId: 'b' })]);
  assert.deepEqual(page.menu(), { 'Missing artwork': 2 });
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

test('names the languages and the size that were looked for', () => {
  const l = [
    finding({ Kind: 'audio', Group: 'none' }),
    finding({ Kind: 'subtitles', Group: 'stranded' }),
    finding({ Kind: 'quality', Group: 'small' }),
  ];
  const seen = (more) => {
    const page = draw(l, { find: 'amber', everywhere: true }, more);
    return [Object.keys(page.menu()), all(page.now(), (n) => n.type === 'h2').map((n) => text(n.children[0]))];
  };
  assert.deepEqual(plain(seen({})), [
    ['No English audio', 'No English subtitles', 'Low resolution'],
    ['No English track', 'No English audio or subtitles', 'Below 720p'],
  ]);
  assert.deepEqual(plain(seen({ Audio: ['French', 'German', 'Dutch'], Subtitles: ['French'], Lines: 1080 })), [
    ['Missing audio language', 'No French subtitles', 'Low resolution'],
    ['No French, German or Dutch track', 'No French, German or Dutch audio and no French subtitles', 'Below 1080p'],
  ]);
});

/* hiding */
test('keeps hidden findings in a list of their own', () => {
  const page = draw([finding({ Title: 'Amber' }), finding({ Title: 'Cobalt', Hidden: true })]);
  assert.deepEqual(page.titles(), ['Amber']);
  assert.deepEqual(page.menu(), { 'Missing artwork': 1, Hidden: 1 });
  page.press('Hidden1');
  assert.deepEqual(page.titles(), ['Cobalt']);
});

test('leaves what is hidden in its place until another list is opened, so it can be put back', async () => {
  const l = [finding({ Title: 'Amber' }), finding({ Title: 'Cobalt' }), finding({ Kind: 'quality', Group: 'small', Title: 'Slate' })];
  const page = draw(l, { wide: l[0].Key });
  sent.length = 0;
  await page.press('Hide');
  assert.deepEqual(plain(sent), [[`Lounge/Curator/Hidden?key=${l[0].Key}&hidden=true`]]);
  assert.deepEqual(page.titles(), ['Amber', 'Cobalt']);
  assert.ok(page.rows()[0].past);
  assert.deepEqual(page.menu(), { 'Missing artwork': 1, 'Low resolution': 1, Hidden: 1 });
  await page.press('Unhide');
  assert.ok(!page.rows()[0].past);
  await page.press('Hide');
  page.press('Low resolution1');
  page.press('Missing artwork1');
  assert.deepEqual(page.titles(), ['Cobalt']);
});

test('puts back what could not be hidden', async () => {
  const f = finding();
  const page = draw([f], { wide: f.Key });
  answer = () => Promise.reject(new Error('offline'));
  await page.press('Hide');
  answer = () => ({});
  assert.ok(!page.rows()[0].past);
  assert.match(page.said, /Could not save/);
});

test('hides a whole list, and shows it again from the hidden ones', async () => {
  const page = draw([
    finding({ Title: 'Amber' }),
    finding({ Title: 'Cobalt', Group: 'frame' }),
    finding({ Title: 'Slate', Group: 'frame' }),
  ]);
  sent.length = 0;
  await all(page.now(), (n) => n.type === 'button' && text(n) === 'Hide list')[1].props.onClick();
  assert.deepEqual(plain(sent), [['Lounge/Curator/Hidden?key=group:artwork-frame&hidden=true']]);
  // It is still there, to be put back.
  assert.deepEqual(page.titles(), ['Amber', 'Cobalt', 'Slate']);
  assert.deepEqual(page.menu(), { 'Missing artwork': 1, Hidden: 1 });
  page.press('Hidden1');
  assert.match(said(page.now(), 'finds')[0], /Hidden lists1Video frame used as the posterMissing artwork2 titles/);
  page.press('Missing artwork1');
  assert.deepEqual(page.titles(), ['Amber']);
  assert.match(said(page.now(), 'skipped')[0], /1 list of this kind is hidden\./);
  page.press('Show hidden');
  await page.press('Unhide list');
  assert.deepEqual(page.menu(), { 'Missing artwork': 3 });
});

/* searching */
test('searches every list at once, and then only the one that is chosen', () => {
  const l = [
    finding({ Title: 'Amber' }),
    finding({ Title: 'Cobalt Road' }),
    finding({ Kind: 'quality', Group: 'small', Title: 'Cobalt Road' }),
    finding({ Kind: 'unseen', Group: 'files', Title: 'Loose', Folders: ['D:\\Films\\Cobalt'] }),
  ];
  const page = draw(l);
  page.search(' cobalt ');
  assert.deepEqual(page.titles().sort(), ['Cobalt Road', 'Cobalt Road', 'Loose']);
  assert.deepEqual(page.menu(), { 'On Disk & Not In Library': 1, 'Missing artwork': 1, 'Low resolution': 1 });
  assert.equal(all(page.now(), (n) => by('row')(n) && by('on')(n)).length, 0);
  page.press('Low resolution1');
  page.search('cobalt r');
  assert.deepEqual(page.titles(), ['Cobalt Road']);
  page.press('Search all lists');
  assert.equal(page.titles().length, 2);
  page.search('');
  assert.equal(page.state.kind, 'quality');
  assert.equal(page.titles().length, 1);
  page.search('zzz');
  assert.match(text(page.now()), /Nothing matches "zzz"\./);
});

test('does not find what is hidden, and does not take every season for a match', () => {
  const parts = [{ Label: 'Season 1', Text: 'Episode 2' }];
  const page = draw([
    finding({ Kind: 'episodes', Group: 'some', Title: 'Amber', Parts: parts }),
    finding({ Title: 'Season of Ash', Hidden: true }),
  ]);
  page.search('season');
  assert.deepEqual(page.titles(), []);
  assert.deepEqual(page.menu(), { Hidden: 1 });
  page.press('Hidden1');
  assert.deepEqual(page.titles(), ['Season of Ash']);
});

/* what is new and what is solved */
test('opens at what is new, or else at the first list with something in it', () => {
  const page = draw([]);
  const first = (...l) => page.first({ Findings: l, HiddenGroups: ['artwork-frame'] });
  assert.equal(first(), 'episodes');
  assert.equal(first(finding(), finding({ Kind: 'match', Group: 'none' })), 'match');
  assert.equal(first(finding({ Since: newly() })), 'new');
  assert.equal(first(finding({ Since: newly(), Hidden: true }), finding({ Kind: 'quality', Group: 'cam' })), 'quality');
  assert.equal(first(finding({ Since: newly(), Group: 'frame' }), finding()), 'artwork');
});

test('has what is new in one list, each with the kind of problem', () => {
  const l = [
    finding({ Title: 'Amber', Since: newly() }),
    finding({ Kind: 'quality', Group: 'small', Title: 'Cobalt', Since: newly() }),
    finding(),
  ];
  const page = draw(l, { kind: 'new' });
  assert.deepEqual(page.titles(), ['Amber', 'Cobalt']);
  assert.deepEqual(all(page.now(), (n) => n.type === 'h2').map(text), ['No poster1Missing artwork', 'Below 720p1Low resolution']);
  assert.match(text(page.now()), /2 titles\. Found in the last 7 days\./);
  assert.match(text(draw([finding()], { kind: 'new' }).now()), /Nothing new in the last 7 days\./);
});

test('leaves what is solved in its place until another list is opened', () => {
  const l = [finding({ Title: 'Amber' }), finding({ Title: 'Cobalt' }), finding({ Kind: 'quality', Group: 'small' })];
  const page = draw(l);
  const check = (Findings, more) => page.setState((s) => page.take({ ...s.data, At: 'later' + made++, Findings, ...more }, s));
  check([l[1]]);
  assert.deepEqual(page.titles(), ['Amber', 'Cobalt']);
  assert.match(page.rows()[0].text, /Solved/);
  assert.deepEqual(page.menu(), { 'Missing artwork': 1 });
  // What comes in between, without another check, leaves it as it is.
  page.setState((s) => page.take({ ...s.data, Findings: null }, s));
  page.setState((s) => page.take({ ...s.data, Findings: [l[1]] }, s));
  assert.equal(page.rows().length, 2);
  page.press('Low resolution0');
  page.press('Missing artwork1');
  assert.deepEqual(page.titles(), ['Cobalt']);
  // With other options it was not solved, only not looked for.
  page.chosen = true;
  check([]);
  assert.deepEqual(page.titles(), []);
});

test('leaves out what it has no words for', () => {
  const page = draw([]);
  page.setState((s) =>
    page.take({ ...s.data, At: 'later', Findings: [finding({ Kind: 'later' }), finding({ Group: 'later' }), finding()] }, s),
  );
  assert.equal(page.state.data.Findings.length, 1);
});

/* what can be done */
test('offers what helps with a finding, and nothing else', () => {
  const buttons = (more) => {
    const f = finding({ ItemId: 'a', Named: { Type: 'Movie', Name: 'Amber', Year: 1999 }, Scans: 'files', ...more });
    return all(all(draw([f], { wide: f.Key }).now(), by('more'))[0], (n) => n.type === 'button').map(text);
  };
  assert.deepEqual(buttons({ Fetches: true }), ['Open title', 'Edit details', 'Fetch artwork', 'Hide']);
  assert.deepEqual(buttons({ Kind: 'match', Group: 'none' }), ['Open title', 'Identify', 'Edit details', 'Scan files', 'Hide']);
  assert.deepEqual(buttons({ Kind: 'unseen', Group: 'files', ItemId: null, Scans: 'library' }), ['Scan library', 'Hide']);
  assert.deepEqual(buttons({ Kind: 'unseen', Group: 'files', ItemId: null, Scans: null }), ['Hide']);
  assert.deepEqual(buttons({ Solved: true }), ['Open title']);
});

test('fetches what a whole list needs, but asks first', async () => {
  const l = [finding({ Fetches: true }), finding({ Fetches: true, ItemId: 'b' }), finding({ Kind: 'quality', Group: 'small' })];
  const page = draw(l);
  sent.length = 0;
  page.press('Fetch all');
  assert.deepEqual(sent, []);
  const [question] = all(page.now(), (n) => n.type === Dialog);
  assert.equal(question.props.name, 'Fetch artwork for 2 titles?');
  assert.match(text(question), /Only what is missing is filled in\./);
  await page.press('Fetch');
  assert.deepEqual(sent[0], ['Lounge/Curator/Fetch?key=group:artwork-none']);
  assert.equal(all(page.now(), (n) => n.type === Dialog).length, 0);
});

test('copies a list with its headings', () => {
  const page = draw([
    finding({ Title: 'Amber', Detail: 'Nothing found' }),
    finding({ Title: 'Cobalt', Group: 'frame', Parts: [{ Label: 'S01E02', Text: 'x' }] }),
  ]);
  assert.equal(page.lines(page.listed(page.state)), 'No poster\nAmber: Nothing found\n\nVideo frame used as the poster\nCobalt: S01E02 x');
});

test('says what could be freed, the most first', () => {
  const copies = (Title, Spare) => finding({ Kind: 'duplicates', Group: 'films', Title, Spare, ItemId: Title });
  const page = draw([copies('Amber', 1e9), copies('Cobalt', 5e9)]);
  assert.deepEqual(page.titles(), ['Cobalt', 'Amber']);
  assert.match(text(page.now()), /2 titles\. Keeping only the largest file of each would free 6\.0 GB\./);
});

test('draws a long list in parts', () => {
  const page = draw(Array.from({ length: 130 }, (_, n) => finding({ Title: 'Amber ' + n, ItemId: 'i' + n })));
  assert.equal(page.rows().length, 100);
  assert.match(said(page.now(), 'skipped')[0], /the first 100 of 130\./);
  page.press('Show all');
  assert.equal(page.rows().length, 130);
  // Less of each where every list is shown.
  page.show('artwork');
  page.search('amber');
  assert.equal(page.rows().length, 20);
  page.press('Show all');
  assert.equal(page.rows().length, 130);
});

/* what the page says */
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
  assert.equal(status({ Changed: true }), 'Checked just now. The library has changed since');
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

/* finding another match */
test('looks for a name, or for the title that a link is about', () => {
  const look = (text, type = 'Movie') => plain(sought(text, type));
  assert.deepEqual(look(' Cobalt Road '), { Name: 'Cobalt Road' });
  assert.deepEqual(look('https://www.themoviedb.org/movie/603-cobalt-road?language=en'), { ProviderIds: { Tmdb: '603' } });
  assert.deepEqual(look('https://www.themoviedb.org/tv/1399-amber', 'Series'), { ProviderIds: { Tmdb: '1399' } });
  assert.deepEqual(look('https://www.imdb.com/title/tt0133093/'), { ProviderIds: { Imdb: 'tt0133093' } });
  assert.deepEqual(look('tt0133093', 'Series'), { ProviderIds: { Imdb: 'tt0133093' } });
  assert.equal(look('https://www.themoviedb.org/tv/1399-amber'), null);
});

test('offers the matches of the server, and uses the one that is chosen', async () => {
  const found = [
    { Name: 'Cobalt Road', ProductionYear: 1999, ProviderIds: { Tmdb: '603' }, ImageUrl: 'https://image.tmdb.org/t/p/original/a.jpg' },
    { Name: 'Cobalt Road', ProductionYear: 2011, ProviderIds: { Tmdb: '604' } },
  ];
  // Nothing is found with the year, as that is of a release here.
  answer = (path) => (path.endsWith('/Movie') && sent.at(-1)[1].SearchInfo.Year ? [] : found);
  sent.length = 0;
  let used, closed;
  const f = finding({ ItemId: 'a', Title: 'cobalt.road.2004', Named: { Type: 'Movie', Name: 'Cobalt Road', Year: 2004 } });
  const box = new Identify({ f, say: () => {}, onUsed: (_, name) => (used = name), onClose: () => (closed = true) });
  const now = () => box.render(box.props, box.state);
  await box.search();
  assert.deepEqual(sent, [
    ['Items/RemoteSearch/Movie', { SearchInfo: { Name: 'Cobalt Road', Year: 2004 }, ItemId: 'a' }],
    ['Items/RemoteSearch/Movie', { SearchInfo: { Name: 'Cobalt Road' }, ItemId: 'a' }],
  ]);
  const matches = all(now(), by('match'));
  assert.deepEqual(
    matches.map((m) => said(m, 't')[0]),
    ['Cobalt Road1999', 'Cobalt Road2011'],
  );
  const picture = all(matches[0], (n) => n.type === 'img')[0].props,
    target = { style: {} };
  assert.equal(picture.src, 'https://image.tmdb.org/t/p/w185/a.jpg');
  picture.onError({ target });
  assert.equal(target.style.display, 'none');
  assert.ok(all(now(), by('play'))[0].props.disabled);
  matches[1].props.onClick();
  await all(now(), by('play'))[0].props.onClick();
  assert.deepEqual(sent.slice(-2), [['Items/RemoteSearch/Apply/a?replaceAllImages=true', found[1]], ['Lounge/Curator/Picked?id=a']]);
  assert.deepEqual([used, closed], ['Cobalt Road (2011)', true]);
  answer = () => ({});
});

test('says when nothing can be found, and when the server cannot look', async () => {
  const f = finding({ ItemId: 'a', Named: { Type: 'Series', Name: 'Amber', Year: null } });
  const box = new Identify({ f });
  const said = async (name, give) => {
    answer = give;
    box.setState({ name });
    await box.search();
    answer = () => ({});
    return text(box.render(box.props, box.state));
  };
  assert.match(await said('Amber', () => []), /Nothing found\./);
  assert.match(await said('https://www.themoviedb.org/movie/603', () => []), /That link is to a film\./);
  assert.match(await said('Amber', () => Promise.reject(new Error('offline'))), /Could not look for a match\./);
});

/* options */
test('saves the options the way the server reads them', async () => {
  let saved;
  const panel = new CuratorOptions({ now: CHOSEN, onSave: (o) => (saved = o), onClose: () => {} });
  const now = () => panel.render(panel.props, panel.state);
  const press = (name) => all(now(), (n) => n.type === 'button' && (n.props['aria-label'] === name || text(n) === name))[0].props.onClick();
  assert.deepEqual(said(now(), 'rank'), ['1', '', '2', '1']);
  press('Move AniList up');
  press('Move AniList up');
  press('All together');
  press('Below 1080p');
  press('Remove English from subtitles');
  // The languages in the library come first in the menu, and say how many files have them. One that is chosen already does not.
  panel.setState({
    known: [
      { Code: 'en', Name: 'English', Audio: 9, Subtitles: 4 },
      { Code: 'de', Name: 'German', Audio: 1, Subtitles: 0 },
      { Code: 'nl', Name: 'Dutch', Audio: 0, Subtitles: 0 },
    ],
    shelves: [
      { Id: 'a', Name: 'Anime', On: true },
      { Id: 'b', Name: 'Shows', On: true },
    ],
  });
  const [audio] = all(now(), (n) => n.props?.name === 'Add a language for audio');
  let shut = 0;
  const offered = audio.children[0](() => shut++);
  assert.deepEqual(plain(all(offered, (n) => n.type === 'button').map(text)), ['German1 file', 'Dutch']);
  all(offered, (n) => n.type === 'button')[0].props.onClick();
  press('Anime');
  press('Save and check again');
  assert.equal(shut, 1);
  assert.deepEqual(plain(saved), {
    Shows: 'AniList,TMDb,-TVmaze',
    Films: 'TMDb',
    All: true,
    Audio: 'en,de',
    Subtitles: 'ja',
    Lines: 1080,
    Unchecked: ['a'],
  });
  // With none at all there would be nothing to check.
  const [last] = all(now(), (n) => n.type === 'button' && text(n) === 'Shows');
  assert.ok(last.props.disabled);
});

test('leaves the libraries as they are when they could not be loaded', () => {
  let saved;
  const panel = new CuratorOptions({ now: CHOSEN, onSave: (o) => (saved = o) });
  const [button] = all(panel.render(panel.props, panel.state), (n) => n.type === 'button' && text(n) === 'Save and check again');
  button.props.onClick();
  assert.equal(saved.Unchecked, null);
});

test('keeps at least one language', () => {
  const panel = new CuratorOptions({ now: CHOSEN });
  const button = (name) => all(panel.render(panel.props, panel.state), (n) => n.props?.['aria-label'] === name)[0].props;
  assert.ok(button('Remove English from audio').disabled);
  assert.ok(!button('Remove English from subtitles').disabled);
});

test('does not use a source that has no key yet', () => {
  const now = {
    ...CHOSEN,
    Shows: [{ Name: 'Trakt', On: true, Asks: ['Client ID'], HasKey: false, Covers: 'Episodes', Site: '' }],
    Films: [],
  };
  const panel = new CuratorOptions({ now });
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
