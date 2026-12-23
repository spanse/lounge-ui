// Sets up a new demo server once: the first account, a second one, the library, and the test themes.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { ADMIN, CONTAINER, URL, VIEWER, call, inContainer, signIn } from './server.js';

const PLUGIN = '13288c0c-e04d-4fd3-b412-9c322320db18';

async function until(what, ready, seconds = 90) {
  for (let i = 0; i < seconds; i++) {
    if (await ready().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Waited too long for ' + what + '.');
}
async function must(path, options) {
  const answer = await call(path, options);
  if (answer.status >= 300) throw new Error((options?.method || 'GET') + ' ' + path + ': ' + answer.status);
  return answer.data;
}

export default async function (config) {
  await until('the demo server. Is it running? See demo.sh', async () => (await call('/System/Info/Public')).data.Version);
  const { StartupWizardCompleted } = await must('/System/Info/Public');
  if (!StartupWizardCompleted) await prepare();
  // The test themes are copied each time, so a change to them needs no new server.
  execFileSync('docker', [
    'cp',
    '--quiet',
    new globalThis.URL('../modules/themes/container/fixtures/', import.meta.url).pathname + '.',
    CONTAINER + ':/config/data/lounge-themes/',
  ]);
  makeFiles();
  mkdirSync('.auth', { recursive: true });
  const browser = await chromium.launch(config.projects[0].use.launchOptions);
  for (const who of [ADMIN, VIEWER]) {
    const page = await browser.newPage();
    await page.goto(URL + '/web/');
    const byHand = page.locator('.btnManual'),
      name = page.locator('#txtManualName');
    await byHand.or(name).first().waitFor({ state: 'attached' });
    await page.waitForTimeout(1000);
    if (await byHand.isVisible()) await byHand.click();
    await name.fill(who.name);
    await page.locator('#txtManualPassword').fill(who.password);
    await page.keyboard.press('Enter');
    await page.locator('#lounge .bar').waitFor({ timeout: 60000 });
    await page.context().storageState({ path: `.auth/${who.name}.json` });
    await page.close();
  }
  await browser.close();
}

// The files that the theme "full" names. They are made here, so that no film or sound has to be kept with the tests.
function makeFiles() {
  const made = '/config/data/lounge-themes/full/made';
  if (inContainer('sh', '-c', `[ -f ${made}/done ] && echo yes || true`)) return;
  const ffmpeg = `/usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -y -f lavfi -i`,
    video = (name, colour, seconds) => `${ffmpeg} color=${colour}:s=320x180:d=${seconds} -c:v libvpx-vp9 -deadline realtime ${name}.webm`,
    picture = (name, size, colour) => `${ffmpeg} color=${colour}:s=${size} -frames:v 1 ${name}.png`,
    sound = (name, pitch) => `${ffmpeg} sine=frequency=${pitch}:duration=0.2 -ac 1 -c:a libvorbis ${name}.ogg`;
  const jobs = [
    video('films', 'red', 2),
    video('intro', 'blue', 4),
    video('play', 'green', 1),
    video('change', 'yellow', 1),
    picture('picture', '320x180', 'navy'),
    picture('frame', '200x300', 'gold'),
    picture('pointer', '32x32', 'white'),
    picture('button', '32x32', 'aqua'),
    sound('tap', 500),
    sound('hello', 700),
  ];
  inContainer('sh', '-ec', `mkdir -p ${made}; cd ${made}; ${jobs.join('; ')}`);
  const font = new globalThis.URL('../../skin/fonts/jost-latin-wght-normal.woff2', import.meta.url).pathname;
  for (const name of ['headings', 'text']) execFileSync('docker', ['cp', '--quiet', font, `${CONTAINER}:${made}/${name}.woff2`]);
  inContainer('touch', made + '/done');
}

async function prepare() {
  const post = (path, body, token) => must(path, { method: 'POST', body, token });
  await until('the first account', async () => (await call('/Startup/User')).status === 200);
  await post('/Startup/Configuration', {
    ServerName: 'Lounge tests',
    UICulture: 'en-US',
    MetadataCountryCode: 'US',
    PreferredMetadataLanguage: 'en',
  });
  await post('/Startup/User', { Name: ADMIN.name, Password: ADMIN.password });
  await post('/Startup/Complete');
  const { token, id } = await signIn(ADMIN);
  const viewer = await post('/Users/New', { Name: VIEWER.name, Password: VIEWER.password }, token);

  const settings = await must(`/Plugins/${PLUGIN}/Configuration`, { token });
  await post(
    `/Plugins/${PLUGIN}/Configuration`,
    { ...settings, UserIds: [id, viewer.Id], Theme: 'default', ShowSources: '', FilmSources: '' },
    token,
  );
  // Asked for once before anything is copied there, as Lounge only fills a themes folder that it makes itself.
  await must('/Lounge/Themes', { token });

  const offline = (types) => ({
    LibraryOptions: {
      EnableInternetProviders: false,
      TypeOptions: types.map((Type) => ({ Type, MetadataFetchers: [], ImageFetchers: [] })),
    },
  });
  await until('the films', async () => inContainer('sh', '-c', 'ls /media/Shows/*/*/*E02.webm'));
  const library = (name, kind) => `/Library/VirtualFolders?name=${name}&collectionType=${kind}&paths=/media/${name}`;
  await post(library('Films', 'movies') + '&refreshLibrary=false', offline(['Movie']), token);
  await post(library('Shows', 'tvshows') + '&refreshLibrary=true', offline(['Series', 'Season', 'Episode']), token);
  await until('the library', async () => {
    const counts = (await call('/Items/Counts', { token })).data;
    return counts.MovieCount === 3 && counts.EpisodeCount === 2;
  });
}
