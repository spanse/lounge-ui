// What the server finds in a real library, and to whom it says so.
import { expect, test } from '@playwright/test';
import { ADMIN, CONTAINER, NO_SOURCES, PLUGIN, VIEWER, call, inContainer, must, signIn, until } from '../../../support/server.js';
import { execFileSync } from 'node:child_process';
import { check, damage, state } from './library.js';

let token;

// All on one server, as making what they need takes a while.
test.describe.configure({ mode: 'default' });
test.beforeAll(damage);
// Signing in again ends the time of the last token.
test.beforeEach(async () => {
  ({ token } = await signIn(ADMIN));
});

const PATHS = [
  ['GET', ''],
  ['GET', '/New'],
  ['GET', '/Entries?key=a'],
  ['GET', '/Choices'],
  ['POST', '/Check'],
  ['POST', '/Fetch?key=a'],
  ['POST', '/Scan?key=a'],
  ['POST', '/Settings', { Shows: 'TMDb', Films: 'TMDb', Audio: 'en', Subtitles: 'en' }],
  ['POST', '/Hidden?key=a&hidden=true'],
  ['POST', '/Picked?id=00000000000000000000000000000001'],
  ['POST', '/Key', { Name: 'Trakt', First: 'a', Second: '' }],
];
for (const [method, path, body] of PATHS)
  test(`answers ${method} ${path || '/'} only for an administrator`, async () => {
    const viewer = await signIn(VIEWER);
    expect((await call('/Lounge/Curator' + path, { method, body })).status).toBe(401);
    expect((await call('/Lounge/Curator' + path, { method, body, token: viewer.token })).status).toBe(403);
  });

test('finds what is wrong with the library', async () => {
  const { Findings, Notes } = await check(token);
  expect(Notes).toEqual([]);
  const found = {};
  for (const f of Findings) (found[`${f.Kind}-${f.Group}`] ||= []).push(f.Title.split(' ')[0]);
  const all = ['Amber', 'Cobalt', 'Moss', 'Slate'];
  expect(found).toEqual({
    'artwork-none': all,
    'artwork-seasons': ['Slate'],
    'match-none': all,
    'other-parts': ['Umber'],
    'other-silent': all,
    'quality-small': all,
    'subtitles-none': all,
    'unseen-packed': ['Umber'],
  });
});

test('sends the files of one finding when asked', async () => {
  const { Findings } = await check(token);
  const packed = Findings.find((f) => f.Group === 'packed');
  expect(packed).toMatchObject({ Count: 1, Entries: 1, Library: 'Films', Detail: '120 MB' });
  const files = await must('/Lounge/Curator/Entries?key=' + encodeURIComponent(packed.Key), { token });
  expect(files).toEqual([{ Name: 'Umber (2019)', Path: '/media/Films/Umber (2019)' }]);
  expect((await call('/Lounge/Curator/Entries?key=nothing', { token })).status).toBe(404);
});

test('changes nothing in the library', async () => {
  const files = () => inContainer('sh', '-c', 'find /media -type f -exec stat -c "%n %s %Y" {} + | sort');
  const before = files();
  await check(token);
  expect(files()).toBe(before);
});

test('checks again by itself after a library scan', async () => {
  const { At } = await check(token);
  await must('/Library/Refresh', { method: 'POST', token });
  await until('a check after the scan', async () => {
    const now = await state(token);
    return now.At !== At && !now.Running && !now.Scanning;
  });
});

test('keeps the order of the sources and what to look for, without names it does not know', async () => {
  const path = `/Plugins/${PLUGIN}/Configuration`,
    before = await must(path, { token });
  await check(token);
  try {
    await must('/Lounge/Curator/Settings', {
      method: 'POST',
      token,
      body: {
        Shows: '-Kitsu,-Nonsense,' + NO_SOURCES.ShowSources,
        Films: NO_SOURCES.FilmSources,
        All: true,
        Audio: 'fr,nonsense',
        Subtitles: 'ja,en',
        Lines: 480,
      },
    });
    expect(await must(path, { token })).toMatchObject({
      ShowSources: '-Kitsu,-TMDb,-TVmaze,-AniList,-MyAnimeList,-AniDB,-TheTVDB,-OMDb,-Trakt',
      CompareAllSources: true,
      AudioLanguages: 'fr',
      SubtitleLanguages: 'ja,en',
      LowResolution: 480,
    });
    await until('the check', async () => !(await state(token)).Running);
    expect(await state(token)).toMatchObject({ Audio: ['French'], Subtitles: ['Japanese', 'English'], Lines: 480 });
  } finally {
    await must(path, { method: 'POST', token, body: before });
    await check(token);
  }
});

test('names every language, by a name that says all', async () => {
  const all = (await must('/Lounge/Curator/Choices', { token })).Languages;
  expect(all.length).toBeGreaterThan(100);
  expect(all.map((t) => t.Name)).toEqual(expect.arrayContaining(['English', 'Japanese', 'Spanish']));
  expect(new Set(all.map((t) => t.Code)).size).toBe(all.length);
  expect(all.filter((t) => !t.Name || /[,;(]/.test(t.Name))).toEqual([]);
});

test('has Jellyfin read the files of one series again', async () => {
  const { Findings } = await check(token),
    slate = Findings.find((f) => f.Title.startsWith('Slate') && f.Group === 'silent'),
    folder = '/media/Shows/Slate (2023)/Season 01';
  const again = async (count) => {
    await must('/Lounge/Curator/Scan?key=' + encodeURIComponent(slate.Key), { method: 'POST', token });
    await until('the files to be read', async () => {
      const now = await state(token);
      return !now.Running && now.Findings.find((f) => f.Key === slate.Key).Count === count;
    });
  };
  expect(slate).toMatchObject({ Scans: 'files', Count: 2 });
  try {
    inContainer('sh', '-ec', `cd "${folder}"; cp "$(ls | head -1)" "Slate S01E09.webm"`);
    await again(3);
  } finally {
    inContainer('rm', '-f', folder + '/Slate S01E09.webm');
    await again(2);
  }
  expect((await call('/Lounge/Curator/Scan?key=nothing', { method: 'POST', token })).status).toBe(404);
});

test('has Jellyfin look up what a whole list needs, and then checks again', async () => {
  const { At, Findings } = await check(token);
  expect(Findings.filter((f) => f.Fetches).map((f) => f.Kind)).toEqual(Array(5).fill('artwork'));
  await must('/Lounge/Curator/Fetch?key=group:artwork-none', { method: 'POST', token });
  expect(await state(token)).toMatchObject({ Running: true });
  await until('the next check', async () => {
    const now = await state(token);
    return now.At !== At && !now.Running;
  });
  expect((await call('/Lounge/Curator/Fetch?key=group:quality-small', { method: 'POST', token })).status).toBe(404);
});

test('counts what is new only until it has been looked at', async () => {
  const fresh = async () => (await must('/Lounge/Curator/New', { token })).Count;
  await check(token);
  expect(await fresh()).toBe(0);
  inContainer('sh', '-c', 'mkdir -p "/media/Films/Ochre (2018)" && touch "/media/Films/Ochre (2018)/ochre.mkv.part"');
  try {
    await must('/Lounge/Curator/Check', { method: 'POST', token });
    await until('something new', async () => (await fresh()) === 1);
    expect((await state(token)).Findings.find((f) => f.Title.startsWith('Ochre')).Since).toBeTruthy();
    expect(await fresh()).toBe(0);
  } finally {
    inContainer('rm', '-r', '/media/Films/Ochre (2018)');
    await check(token);
  }
});

test('does not keep a key for a source it does not know', async () => {
  const answer = await must('/Lounge/Curator/Key', { method: 'POST', token, body: { Name: 'Nonsense', First: 'secret', Second: '' } });
  expect(answer).toEqual({ Works: false });
  expect((await must(`/Plugins/${PLUGIN}/Configuration`, { token })).SourceKeys).toEqual([]);
});

// The unit tests have a stand-in for it. This asks the one in this Jellyfin, which works with or without the internet.
test('can still use the TMDb client inside Jellyfin', async () => {
  let id;
  ({ token, id } = await signIn(ADMIN));
  const path = `/Plugins/${PLUGIN}/Configuration`,
    settings = await must(path, { token });
  const since = new Date().toISOString();
  const { Items } = await must(`/Items?userId=${id}&recursive=true&includeItemTypes=Movie,Series&fields=ProviderIds`, { token });
  const film = await must(`/Items/${Items.find((i) => i.Name.startsWith('Amber')).Id}?userId=${id}`, { token }),
    show = await must(`/Items/${Items.find((i) => i.Name.startsWith('Slate')).Id}?userId=${id}`, { token }),
    name = (item, ids) => must('/Items/' + item.Id, { method: 'POST', token, body: { ...item, ProviderIds: ids } });
  try {
    await must(path, {
      method: 'POST',
      token,
      body: { ...settings, ShowSources: NO_SOURCES.ShowSources.replace('-TMDb', 'TMDb'), FilmSources: 'TMDb,-Wikidata,-AniList' },
    });
    await name(film, { Tmdb: '11' });
    await name(show, { Imdb: 'tt0944947' });
    await check(token);
    const log = execFileSync('docker', ['logs', '--since', since, CONTAINER], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    expect(log).toContain('Curator checked the library');
    expect(log).not.toContain("could not find Jellyfin's TMDb client");
    // A method that is gone or has changed is named in the reason.
    const reasons = [...log.matchAll(/could not look up (.*)/g)]
      .map((m) => m[1])
      .filter((r) => /Async|definition|convert|argument|parameter/i.test(r));
    expect(reasons).toEqual([]);
  } finally {
    await name(film, {});
    await name(show, {});
    await must(path, { method: 'POST', token, body: settings });
    await check(token);
  }
});
