// Who may see and change an account's settings.
import { expect, test } from '@playwright/test';
import { ADMIN, VIEWER, call, signIn } from '../../support/server.js';

test('lets nobody but an administrator change another account’s settings', async () => {
  const admin = await signIn(ADMIN),
    viewer = await signIn(VIEWER);
  const body = { theme: 'brass' };
  expect((await call('/Lounge/Settings/' + admin.id, { token: viewer.token, method: 'POST', body })).status).toBe(403);
  expect((await call('/Lounge/Settings/' + viewer.id, { token: admin.token, method: 'POST', body })).status).toBe(200);
});
