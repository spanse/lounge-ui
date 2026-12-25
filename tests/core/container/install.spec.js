// Installs Lounge from a plugin catalog, as Jellyfin's dashboard does, on a second server of its own.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { ADMIN, CONTAINER, PLUGIN, call, firstStart, must, signIn, signInPage, until } from '../../support/server.js';

const NAME = CONTAINER + '-install';
const PORT = process.env.INSTALL_PORT || 8198;
const AT = 'http://localhost:' + PORT;
const ROOT = new URL('../../../', import.meta.url).pathname;
// Jellyfin sends the catalog to itself, as part of its own page.
const CATALOG = 'http://localhost:8096/web/catalog';
const THEMES = '/config/data/lounge-themes';

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' });
const inside = (...command) => docker('exec', NAME, ...command);
const parts = (version) => version.split('.').map(Number);
const older = (a, b) => parts(a).reduce((found, n, i) => found || n - parts(b)[i], 0) < 0;

let folder, last, next, offerNext, token, id;

const signedIn = async () => ({ token, id } = await signIn(ADMIN, AT));
const lounge = async () =>
  (await must('/Plugins', { token, at: AT })).filter((p) => p.Id.replaceAll('-', '') === PLUGIN.replaceAll('-', ''));
function offer(manifest) {
  writeFileSync(folder + '/manifest.json', JSON.stringify(manifest));
  docker('cp', '--quiet', folder + '/manifest.json', NAME + ':/jellyfin/jellyfin-web/catalog/');
}
async function restart() {
  docker('restart', NAME);
  await until('the restart', async () => (await call('/System/Info/Public', { at: AT })).data.StartupWizardCompleted);
  await until('the sign-in', signedIn);
}
async function install(version) {
  const from = new URLSearchParams({ assemblyGuid: PLUGIN, version, repositoryUrl: CATALOG + '/manifest.json' });
  // Right after a start, the server does not know the catalog yet.
  const ask = async () => (await call('/Packages/Installed/Lounge?' + from, { token, method: 'POST', at: AT })).status < 300;
  await until('the catalog', ask);
  await until('Lounge ' + version, async () => inside('sh', '-c', `cat /config/plugins/Lounge_${version}/meta.json`));
  await restart();
  await expect.poll(async () => (await lounge()).filter((p) => p.Status === 'Active').map((p) => p.Version)).toEqual([version]);
}

test.describe.configure({ mode: 'serial' });
test.use({ storageState: { cookies: [], origins: [] } });

test.beforeAll(async () => {
  test.setTimeout(180000);
  folder = join(mkdtempSync(join(tmpdir(), 'lounge-')), 'catalog');
  mkdirSync(folder);
  // The same zip and catalog as for a release.
  execFileSync('python3', [ROOT + 'scripts/release.py', folder, CATALOG]);
  const manifest = JSON.parse(readFileSync(folder + '/manifest.json', 'utf8'));
  next = manifest[0].versions[0].version;
  const released = manifest[0].versions.find((v) => older(v.version, next));
  last = released.version;
  execFileSync('curl', ['-fsSL', '--retry', '3', '-o', folder + '/last.zip', released.sourceUrl]);
  released.sourceUrl = CATALOG + '/last.zip';
  // The new version is offered later, as Jellyfin updates its plugins by itself whenever it starts.
  offerNext = () => offer(manifest);
  const [{ versions, ...plugin }] = manifest;

  docker('rm', '--force', '--volumes', NAME);
  docker('create', '--name', NAME, '--publish', `127.0.0.1:${PORT}:8096`, 'jellyfin/jellyfin:' + (process.env.JELLYFIN || '12.4'));
  docker('cp', '--quiet', folder, NAME + ':/jellyfin/jellyfin-web/');
  offer([{ ...plugin, versions: versions.filter((v) => v.version !== next) }]);
  docker('start', NAME);
  await firstStart(AT);
  await until('the sign-in', signedIn);
  const body = [{ Name: 'Lounge', Url: CATALOG + '/manifest.json', Enabled: true }];
  await must('/Repositories', { token, method: 'POST', body, at: AT });
});
test.afterAll(() => {
  docker('rm', '--force', '--volumes', NAME);
  rmSync(join(folder, '..'), { recursive: true, force: true });
});

test('installs the last release from the catalog', async () => {
  test.setTimeout(120000);
  await install(last);
  expect((await must('/Lounge/Themes', { token, at: AT })).Folder).toBe(THEMES);
});

test('keeps someone’s own themes and settings through an update', async ({ page }) => {
  test.setTimeout(180000);
  const settings = await must(`/Plugins/${PLUGIN}/Configuration`, { token, at: AT });
  await must(`/Plugins/${PLUGIN}/Configuration`, { token, method: 'POST', body: { ...settings, UserIds: [id] }, at: AT });
  docker('cp', '--quiet', ROOT + 'tests/modules/themes/container/fixtures/brass', `${NAME}:${THEMES}/`);
  await must('/Lounge/Settings/' + id, { token, method: 'POST', body: { theme: 'brass', view: 'Grid' }, at: AT });
  const files = () => inside('sh', '-c', `cd ${THEMES} && find . -type f -exec md5sum {} + | sort`);
  const before = files();
  expect(before).toContain('./brass/theme.json');

  offerNext();
  await install(next);

  expect(files()).toBe(before);
  const { Themes } = await must('/Lounge/Themes', { token, at: AT });
  expect(Themes.map((t) => [t.Id, t.Official])).toEqual([
    ['accessible', true],
    ['aquarium', true],
    ['deep-space', true],
    ['default', true],
    ['brass', false],
  ]);
  expect((await must(`/Plugins/${PLUGIN}/Configuration`, { token, at: AT })).UserIds).toEqual([id]);
  await signInPage(page, ADMIN, AT);
  await expect(page.locator('#lounge .bar').getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#lounge .bar h1')).toHaveCSS('color', 'rgb(255, 243, 214)');
});
