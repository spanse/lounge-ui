// Gives every worker a demo server. A new Jellyfin with accounts and a library is prepared once, without Lounge, and kept in
// .server. Each worker gets a copy of that, to which Lounge is added. So what is kept does not depend on the version of Lounge.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { ADMIN, NO_SOURCES, PLUGIN, VIEWER, call, firstStart, must, scanned, signIn, signedIn, until, worker } from './server.js';

const KEPT = '.server',
  CREDENTIALS = 'jellyfin_credentials',
  root = new URL('../../', import.meta.url).pathname;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' });
const copy = (from, to) => docker('cp', '--quiet', '--archive', from, to);
const up = (n) => until('demo server ' + n, async () => (await call('/System/Info/Public', { at: worker(n).url })).data.Version);
const kept = () => existsSync(join(KEPT, 'accounts.json'));

export default async function ({ workers, projects }) {
  const all = Array.from({ length: workers }, (_, i) => i),
    there = docker('ps', '--format', '{{.Names}}').split('\n'),
    missing = all.filter((n) => !there.includes(worker(n).name) || (n === 0 && !kept()));
  if (!kept()) await prepare();
  mkdirSync('.auth', { recursive: true });
  missing.forEach(make);
  if (missing.length) docker('start', ...missing.map((n) => worker(n).name));
  await Promise.all(missing.map(addLounge));
  // The test themes are copied each time, so a change to them needs no new server.
  const themes = testThemes();
  for (const n of all) docker('cp', '--quiet', themes + '/.', worker(n).name + ':/config/data/lounge-themes/');
  rmSync(themes, { recursive: true });
  await visit(all, projects[0].use.launchOptions);
}

/** The first accounts and the library, in the server that demo.sh has started. It is not needed after this. */
async function prepare() {
  const { name, url: at } = worker(0),
    inside = (command) => docker('exec', name, 'sh', '-ec', command);
  await until('the demo server. Is it running? See demo.sh', async () => (await call('/System/Info/Public', { at })).data.Version);
  await firstStart(at);
  // As the browser that the tests use. Jellyfin finds what someone plays by the device that signed in.
  const enter = async (who) => {
    const device = 'browser-' + who.name;
    return { ...(await signIn(who, at, { client: 'Jellyfin Web', name: 'Chrome', id: device })), name: who.name, device };
  };
  const admin = await enter(ADMIN),
    { token } = admin;
  const post = (path, body) => must(path, { method: 'POST', body, token, at });
  await post('/Users/New', { Name: VIEWER.name, Password: VIEWER.password });
  const viewer = await enter(VIEWER);

  const offline = (types) => ({
    LibraryOptions: {
      EnableInternetProviders: false,
      TypeOptions: types.map((Type) => ({ Type, MetadataFetchers: [], ImageFetchers: [] })),
    },
  });
  await until('the films', async () => inside('ls /media/made/done'));
  const library = (name, kind) => `/Library/VirtualFolders?name=${name}&collectionType=${kind}&paths=/media/${name}`;
  await post(library('Films', 'movies') + '&refreshLibrary=false', offline(['Movie']));
  await post(library('Shows', 'tvshows') + '&refreshLibrary=true', offline(['Series', 'Season', 'Episode']));
  await until('the library', async () => {
    const counts = (await call('/Items/Counts', { token, at })).data;
    return counts.MovieCount === 3 && counts.EpisodeCount === 2;
  });
  await scanned(token, at);
  // The first collection adds a library for them, and Jellyfin looks through everything again. What a test makes meanwhile can get lost.
  const first = await post('/Collections?name=First');
  await scanned(token, at);
  await must('/Items/' + first.Id, { method: 'DELETE', token, at });

  const { Id } = await must('/System/Info/Public', { at });
  // Its database is only whole while it does not run.
  docker('stop', name);
  rmSync(KEPT, { recursive: true, force: true });
  mkdirSync(KEPT);
  for (const what of ['config', 'media']) copy(`${name}:/${what}`, KEPT);
  docker('rm', '--volumes', name);
  // Written last: what is kept is whole when this is there.
  writeFileSync(join(KEPT, 'accounts.json'), JSON.stringify({ server: Id, accounts: [admin, viewer] }));
}

/** A copy of what is kept, with Lounge, and the accounts as a browser remembers them. */
function make(n) {
  const { name, port, url } = worker(n),
    { server, accounts } = JSON.parse(readFileSync(join(KEPT, 'accounts.json'), 'utf8')),
    [version] = /(?<=<Version>).*(?=<)/.exec(readFileSync(join(root, 'core/server/Jellyfin.Plugin.Lounge.csproj'), 'utf8'));
  docker('create', '--name', name, '--publish', `127.0.0.1:${port}:8096`, 'jellyfin/jellyfin:' + (process.env.JELLYFIN || '12.4'));
  for (const what of ['config', 'media']) copy(join(KEPT, what), name + ':/');
  const plugins = mkdtempSync(join(tmpdir(), 'lounge-'));
  cpSync(join(root, 'dist/Lounge_' + version), join(plugins, 'plugins/Lounge_' + version), { recursive: true });
  docker('cp', '--quiet', join(plugins, 'plugins'), name + ':/config/');
  rmSync(plugins, { recursive: true });
  for (const { name: who, token, id, device } of accounts) {
    const Servers = [{ Id: server, Name: 'Lounge tests', ManualAddress: url, manualAddressOnly: true, LastConnectionMode: 2 }];
    Object.assign(Servers[0], { AccessToken: token, UserId: id, DateLastAccessed: Date.now() });
    const localStorage = [
      { name: 'enableAutoLogin', value: 'true' },
      { name: '_deviceId2', value: device },
      { name: CREDENTIALS, value: JSON.stringify({ Servers }) },
    ];
    writeFileSync(signedIn({ name: who }, n), JSON.stringify({ cookies: [], origins: [{ origin: url, localStorage }] }));
  }
}

async function addLounge(n) {
  const at = worker(n).url,
    { accounts } = JSON.parse(readFileSync(join(KEPT, 'accounts.json'), 'utf8')),
    { token } = accounts[0],
    path = `/Plugins/${PLUGIN}/Configuration`;
  await up(n);
  await until('Lounge', async () => (await call(path, { token, at })).status === 200);
  const body = { ...(await must(path, { token, at })), UserIds: accounts.map((a) => a.id), Theme: 'default', ...NO_SOURCES };
  await must(path, { method: 'POST', body, token, at });
  // Asked for once before anything is copied there, as Lounge only fills a themes folder that it makes itself.
  await must('/Lounge/Themes', { token, at });
}

/** The test themes, with the films, pictures, sounds and fonts that the theme "full" names. */
function testThemes() {
  const themes = mkdtempSync(join(tmpdir(), 'lounge-')),
    made = join(themes, 'full/made');
  cpSync(join(root, 'tests/modules/themes/container/fixtures'), themes, { recursive: true });
  cpSync(join(KEPT, 'media/made'), made, { recursive: true, filter: (file) => !/(heard|read)\.webm$/.test(file) });
  for (const name of ['headings', 'text']) cpSync(join(root, 'core/page/fonts/jost-latin-wght-normal.woff2'), join(made, name + '.woff2'));
  return themes;
}

/** Opens Lounge once for each account, so that the tests start in a browser that has seen it before. */
async function visit(all, launchOptions) {
  const browser = await chromium.launch(launchOptions),
    first = worker(0).url;
  await Promise.all(
    [ADMIN, VIEWER].map(async (who) => {
      const context = await browser.newContext({ storageState: signedIn(who, 0) }),
        page = await context.newPage();
      await page.goto(first + '/web/');
      await page.locator('#lounge .bar').waitFor({ timeout: 60000 });
      const state = JSON.stringify(await context.storageState());
      for (const n of all) writeFileSync(signedIn(who, n), state.replaceAll(first, worker(n).url));
    }),
  );
  await browser.close();
}
