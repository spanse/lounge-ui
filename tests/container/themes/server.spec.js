// What the server answers about themes.
import { expect, test } from '@playwright/test';
import { ADMIN, VIEWER, call, inContainer, signIn } from '../server.js';

let token, themes;
test.beforeAll(async () => {
  ({ token } = await signIn(ADMIN));
  themes = Object.fromEntries((await call('/Lounge/Themes', { token })).data.Themes.map((t) => [t.Id, t]));
});

test('lists the official themes first, then the server’s own', () => {
  expect(Object.keys(themes)).toEqual(['aquarium', 'deep-space', 'default', 'bad', 'brass', 'broken', 'free', 'white']);
  expect(Object.values(themes).map((t) => t.Own)).toEqual([false, false, false, true, true, true, true, true]);
});

test('finds nothing wrong with the official themes', () => {
  for (const id of ['aquarium', 'deep-space', 'default']) expect(themes[id].Problems, id).toEqual([]);
});

test('puts the starter theme in the folder it makes', () => {
  expect(inContainer('cat', '/config/data/lounge-themes/_starter/theme.json')).toContain('"type": "standard"');
});

test('lists every mistake of a standard theme', () => {
  const where = themes.bad.Problems.map((line) => line.split(':')[0]).sort();
  expect(where).toEqual(
    [
      'settings.background',
      'settings.sounds',
      'colours.accent',
      'colours.shade',
      'colours.titles',
      'colours.headings',
      'panels.opacity',
      'panels.edge',
      'bookcase.shelves',
      'bookcase.back',
      'corners',
      'preview',
      'style',
    ].sort(),
  );
});

test('lists nothing for a non-standard theme', () => expect(themes.free.Problems).toEqual([]));

test('says on which line a theme cannot be read', () => {
  expect(themes.broken.Theme).toBeFalsy();
  expect(themes.broken.Problems).toEqual([expect.stringContaining('line 3')]);
});

test('notices a change without a restart', async () => {
  const file = '/config/data/lounge-themes/brass/extra.txt';
  try {
    inContainer('sh', '-c', 'echo 1 > ' + file);
    const { data } = await call('/Lounge/Themes/brass', { token });
    expect(data.Version).not.toBe(themes.brass.Version);
  } finally {
    inContainer('rm', '-f', file);
  }
});

test('lists themes only for someone who is signed in', async () => {
  expect((await call('/Lounge/Themes')).status).toBe(401);
  expect((await call('/Lounge/Themes/default')).status).toBe(401);
});

test('answers 404 for a theme that is not there', async () => {
  for (const id of ['gone', '_starter', '_hidden', '..%2Fbrass'])
    expect((await call('/Lounge/Themes/' + id, { token })).status, id).toBe(404);
});

test('sends files that a browser can keep, and that cannot run anything', async () => {
  const { status, headers } = await call('/Lounge/Themes/brass/films.svg');
  expect(status).toBe(200);
  expect(headers.get('content-type')).toBe('image/svg+xml');
  expect(headers.get('cache-control')).toContain('immutable');
  expect(headers.get('x-content-type-options')).toBe('nosniff');
  expect(headers.get('content-security-policy')).toContain("default-src 'none'");
});

test('sends nothing from outside a theme', async () => {
  for (const name of ['theme.json', '..%2Fwhite%2Fwhite.svg', '..%5Cwhite%5Cwhite.svg', '%2Fetc%2Fpasswd', 'gone.svg'])
    expect((await call('/Lounge/Themes/brass/' + name)).status, name).toBeGreaterThanOrEqual(400);
});

test('lets nobody but an administrator change another account’s theme', async () => {
  const admin = await signIn(ADMIN),
    viewer = await signIn(VIEWER);
  const body = { theme: 'brass' };
  expect((await call('/Lounge/Settings/' + admin.id, { token: viewer.token, method: 'POST', body })).status).toBe(403);
  expect((await call('/Lounge/Settings/' + viewer.id, { token: admin.token, method: 'POST', body })).status).toBe(200);
});
