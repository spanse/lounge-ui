// Choosing a theme in Lounge's settings.
import { ADMIN, VIEWER, call, signIn } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';

test('shows every theme with an icon for its type', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(lounge.root.locator('.l-card')).toHaveCount(10);
  for (const [type, names] of [
    ['Official', ['Accessible (Minimal)', 'Aquarium', 'Deep Space', 'Default']],
    ['Standard', ['Bad values', 'Brass', 'Full']],
    ['Non-standard', ['Free']],
  ])
    for (const name of names) {
      await expect(lounge.card(name).getByRole('img', { name: type, exact: true }), name).toBeVisible();
      await expect(lounge.card(name).locator('.l-seal'), name).toHaveCount(1);
    }
  await expect(lounge.root.getByText('Official: comes with Lounge')).toBeVisible();
});

test('cannot choose a theme that cannot be read', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(lounge.card('broken')).toBeDisabled();
});

test('tells administrators what to correct', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(lounge.root.getByText('corners: must be one of round, soft, square.')).toBeVisible();
  await expect(lounge.root.getByText('The theme free has')).toHaveCount(0);
});

test.describe('for someone who is not an administrator', () => {
  test.use({ storageState: `.auth/${VIEWER.name}.json` });
  test('shows the themes, and not their mistakes', async ({ lounge }) => {
    await lounge.openSettings();
    await expect(lounge.card('Brass')).toBeVisible();
    await expect(lounge.root.getByText('something to correct')).toHaveCount(0);
  });
});

test('remembers the theme on another visit', async ({ lounge, page }) => {
  await lounge.openSettings();
  const kept = page.waitForResponse((r) => r.url().includes('/Lounge/Settings/') && r.request().method() === 'POST');
  await lounge.choose('Brass');
  await kept;
  await page.reload();
  await expect(lounge.root.locator('.bar h1')).toBeVisible();
  await expect(lounge.root.locator('.corners-square').or(page.locator('#lounge.corners-square')).first()).toBeAttached();
});

test('starts with the theme an administrator has chosen for someone', async ({ browser, lounge }) => {
  const { token, id } = await signIn(VIEWER);
  await call('/Lounge/Settings/' + id, { token, method: 'POST', body: { theme: 'brass' } });
  const context = await browser.newContext({ storageState: `.auth/${VIEWER.name}.json` }),
    page = await context.newPage();
  await page.goto('/web/#/home');
  await expect(page.locator('#lounge .corners-square').first()).toBeAttached({ timeout: 30000 });
  await context.close();
  await lounge.open();
});

test('keeps a very long name inside its card', async ({ lounge }) => {
  await lounge.openSettings();
  const card = await lounge.card('White with a name').boundingBox(),
    name = await lounge.card('White with a name').locator('b').boundingBox();
  expect(name.x).toBeGreaterThan(card.x);
  expect(name.x + name.width).toBeLessThan(card.x + card.width);
  await lounge.choose('White with a name');
  const check = await lounge.card('White with a name').locator('svg').last().boundingBox();
  expect(check.x + check.width).toBeLessThan(card.x + card.width);
});

test('an administrator can choose a theme for someone else', async ({ lounge }) => {
  await lounge.openSettings();
  await lounge.root.getByRole('group', { name: 'Whose settings' }).getByText(VIEWER.name).click();
  await expect(lounge.root.getByText('Settings for ' + VIEWER.name)).toBeVisible();
  await expect(lounge.root.locator('.l-card.busy, .l-card:disabled:not(:has-text("broken"))')).toHaveCount(0);
  await lounge.choose('Brass');
  const viewer = await signIn(VIEWER),
    admin = await signIn(ADMIN);
  const theme = async ({ token, id }) => (await call('/Lounge/Settings/' + id, { token })).data.Settings.theme;
  await expect.poll(() => theme(viewer)).toBe('brass');
  expect(await theme(admin)).toBe('default');
});

test('keeps what someone changed in a theme for when they return to it', async ({ lounge }) => {
  await lounge.openSettings();
  const back = (name) => lounge.root.getByRole('group', { name: 'Background' }).getByRole('button', { name, exact: true });
  await back('No background').click();
  await lounge.choose('Brass');
  await expect(back('No background')).toHaveAttribute('aria-pressed', 'false');
  await lounge.choose('Default');
  await expect(back('No background')).toHaveAttribute('aria-pressed', 'true');
});

test('starts with the choices a theme makes', async ({ lounge }) => {
  await lounge.openSettings();
  await lounge.choose('Full');
  await lounge.root.locator('.side .row', { hasText: 'Films' }).first().click();
  await expect(lounge.root.locator('.bar').getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test.describe('when the chosen theme is gone', () => {
  test.use({ choices: { theme: 'gone' } });
  test('uses the server’s choice, and says so', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.root.locator('.shape-rounded').first()).toBeAttached();
    expect(lounge.errors.splice(0)).toEqual([expect.stringContaining('could not open the theme "gone"')]);
  });
});

test('the plugin’s page in the dashboard lists every theme that can be read', async ({ lounge, page }) => {
  await lounge.open();
  await page.evaluate(() => (location.hash = '#/configurationpage?name=Lounge'));
  const list = page.locator('#LoungeTheme');
  await expect(list.locator('option')).toHaveCount(9);
  await expect(list).toHaveValue('default');
  await expect(page.locator('#LoungeThemeFolder')).toHaveText('/config/data/lounge-themes');
});
