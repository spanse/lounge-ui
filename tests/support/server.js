// Talks to the demo server the way Jellyfin's own page does.
import { execFileSync } from 'node:child_process';

// Every worker has a server of its own, as a test may change what another one looks at. Playwright numbers them.
const nth = +(process.env.TEST_PARALLEL_INDEX || 0);
export const worker = (n) => {
  const port = +(process.env.PORT || 8199) + n;
  return { port, url: 'http://localhost:' + port, name: (process.env.CONTAINER || 'lounge-tests') + (n ? '-' + n : '') };
};
export const { url: URL, name: CONTAINER } = worker(nth);
export const PLUGIN = '13288c0c-e04d-4fd3-b412-9c322320db18';
// Curator looks nothing up, so that no test depends on another site.
export const NO_SOURCES = {
  ShowSources: '-TMDb,-TVmaze,-AniList,-Kitsu,-MyAnimeList,-AniDB,-TheTVDB,-OMDb,-Trakt',
  FilmSources: '-TMDb,-Wikidata,-AniList',
  CompareAllSources: false,
};
export const ADMIN = { name: 'admin', password: 'lounge-tests' };
export const VIEWER = { name: 'viewer', password: 'lounge-tests' };
/** Where the browser finds an account that is signed in. */
export const signedIn = (who, n = nth) => `.auth/${n}-${who.name}.json`;

const DEVICE = { client: 'Lounge tests', name: 'tests', id: 'tests' };
export async function call(path, { token, method = 'GET', body, at = URL, device = DEVICE } = {}) {
  const who =
    `MediaBrowser Client="${device.client}", Device="${device.name}", DeviceId="${device.id}", Version="1"` +
    (token ? `, Token="${token}"` : '');
  const answer = await fetch(at + path, {
    method,
    headers: { Authorization: who, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await answer.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* not every answer is JSON */
  }
  return { status: answer.status, headers: answer.headers, data };
}

// Signing in is slow on purpose, and every test does it a few times.
const known = new Map();
export async function signIn(who, at = URL, device = DEVICE) {
  const key = [who.name, at, device.id].join(),
    { token, id } = known.get(key) || {};
  // Asked as another device, the server would take that one's name for it.
  if (token && (await call('/Users/Me', { token, at, device })).status === 200) return { token, id };
  known.set(key, await signInAgain(who, at, device));
  return known.get(key);
}
async function signInAgain({ name, password }, at, device) {
  const { status, data } = await call('/Users/AuthenticateByName', { method: 'POST', body: { Username: name, Pw: password }, at, device });
  if (status !== 200) throw new Error('Could not sign in as ' + name + ': ' + status);
  return { token: data.AccessToken, id: data.User.Id };
}

export async function until(what, ready, seconds = 90) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    if (await ready().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Waited too long for ' + what + '.');
}
export async function must(path, options) {
  const answer = await call(path, options);
  if (answer.status >= 300) throw new Error((options?.method || 'GET') + ' ' + path + ': ' + answer.status);
  return answer.data;
}

/** Waits until Jellyfin has finished looking through its libraries. */
export const scanned = (token, at = URL) =>
  until('the end of the scan', async () =>
    (await must('/ScheduledTasks', { token, at })).every((task) => task.Key !== 'RefreshLibrary' || task.State === 'Idle'),
  );

/** Goes through Jellyfin's first questions, with ADMIN as the first account. */
export async function firstStart(at = URL) {
  const post = (path, body) => must(path, { method: 'POST', body, at });
  await until('the first account', async () => (await call('/Startup/User', { at })).status === 200);
  await post('/Startup/Configuration', {
    ServerName: 'Lounge tests',
    UICulture: 'en-US',
    MetadataCountryCode: 'US',
    PreferredMetadataLanguage: 'en',
  });
  await post('/Startup/User', { Name: ADMIN.name, Password: ADMIN.password });
  await post('/Startup/Complete');
}

/** Signs in on Jellyfin's own page, and waits for Lounge. */
export async function signInPage(page, who, at = URL) {
  await page.goto(at + '/web/');
  const byHand = page.locator('.btnManual'),
    name = page.locator('#txtManualName');
  await byHand.or(name).first().waitFor({ state: 'attached' });
  await page.waitForTimeout(1000);
  if (await byHand.isVisible()) await byHand.click();
  await name.fill(who.name);
  await page.locator('#txtManualPassword').fill(who.password);
  await page.keyboard.press('Enter');
  await page.locator('#lounge .bar').waitFor({ timeout: 60000 });
}

export const inContainer = (...command) => execFileSync('docker', ['exec', CONTAINER, ...command], { encoding: 'utf8' });
