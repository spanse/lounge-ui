// Choosing a theme in Lounge's settings.
import { ADMIN, PLUGIN, VIEWER, call, signIn } from '../../../support/server.js';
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

test('tells administrators which themes to correct, and the plugin’s page says what', async ({ lounge, page }) => {
  await lounge.openSettings();
  await expect(lounge.root.getByText('Some themes have something to correct: Bad values, broken.')).toBeVisible();
  await lounge.root.getByRole('button', { name: 'Open the plugin’s settings' }).click();
  const wrong = page.locator('#LoungeWrong');
  await expect(wrong.getByText('corners: must be one of round, soft, square.')).toBeVisible();
  await expect(wrong).toContainText('Bad values, in the folder bad:');
  await expect(wrong).not.toContainText('Free');
});

test.describe('for someone who is not an administrator', () => {
  test.use({ storageState: `.auth/${VIEWER.name}.json` });
  test('shows the themes, and not their mistakes', async ({ lounge }) => {
    await lounge.openSettings();
    await expect(lounge.card('Brass')).toBeVisible();
    await expect(lounge.root.getByText('something to correct')).toHaveCount(0);
    await expect(lounge.root.locator('.l-leaves button')).toHaveText(['Theme', 'Background', 'Layout', 'Effects']);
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
  await lounge.openSettings('Accounts');
  await lounge.root.getByRole('group', { name: 'Whose settings' }).getByText(VIEWER.name).click();
  await expect(lounge.root.getByText('Settings for ' + VIEWER.name)).toBeVisible();
  await lounge.leaf('Theme');
  await expect(lounge.root.locator('.l-card.busy, .l-card:disabled:not(:has-text("broken"))')).toHaveCount(0);
  await lounge.choose('Brass');
  const viewer = await signIn(VIEWER),
    admin = await signIn(ADMIN);
  const theme = async ({ token, id }) => (await call('/Lounge/Settings/' + id, { token })).data.Settings.theme;
  await expect.poll(() => theme(viewer)).toBe('brass');
  expect(await theme(admin)).toBe('default');
  await lounge.root.getByRole('button', { name: 'Back to mine' }).click();
  await expect(lounge.root.locator('.bar h1')).toHaveText('Lounge settings');
  await expect(lounge.card('Default')).toHaveAttribute('aria-pressed', 'true');
});

test('keeps what someone changed in a theme for when they return to it', async ({ lounge }) => {
  await lounge.openSettings('Background');
  const back = (name) => lounge.root.getByRole('group', { name: 'Background' }).getByRole('button', { name, exact: true });
  await back('No background').click();
  await lounge.leaf('Theme');
  await lounge.choose('Brass');
  await lounge.leaf('Background');
  await expect(back('No background')).toHaveAttribute('aria-pressed', 'false');
  await lounge.leaf('Theme');
  await lounge.choose('Default');
  await lounge.leaf('Background');
  await expect(back('No background')).toHaveAttribute('aria-pressed', 'true');
});

test('takes back what was changed in a theme, and brings it back after a mistake', async ({ lounge }) => {
  await lounge.openSettings();
  const kept = async () => {
    const { token, id } = await signIn(ADMIN);
    return (await call('/Lounge/Settings/' + id, { token })).data.Settings.back;
  };
  const undo = lounge.root.getByRole('button', { name: 'Undo my changes' }),
    redo = lounge.root.getByRole('button', { name: 'Bring my changes back' });
  // The tests start with the sounds off, which the theme has on.
  await expect(undo).toBeEnabled();
  await lounge.leaf('Background');
  await lounge.root.getByRole('button', { name: 'No background' }).click();
  await expect.poll(kept).toBe('none');
  await lounge.leaf('Theme');
  await undo.click();
  await expect.poll(kept).toBe('film');
  await redo.click();
  await expect.poll(kept).toBe('none');
  await expect(undo).toBeEnabled();
});

test.describe('with full animations', () => {
  test.use({ choices: { motion: 'Full' } });
  test('goes between the pages of the settings without the panel changing its size', async ({ lounge }) => {
    await lounge.openSettings('Layout');
    const panel = lounge.root.locator('.tuning .list'),
      at = () => panel.evaluate((el) => [el.offsetWidth, el.offsetTop, el.parentNode.scrollTop].join());
    await expect(lounge.root.getByRole('group', { name: 'View', exact: true })).toBeVisible();
    const before = await at();
    // Faster than the pages can follow: the last one that was chosen is the one that stays.
    for (const name of ['Effects', 'Layout', 'Background', 'Layout', 'Effects', 'Theme', 'Effects']) await lounge.leaf(name);
    await expect(lounge.root.getByRole('group', { name: 'Sounds' })).toBeVisible();
    await expect(lounge.root.locator('.l-leaf')).toHaveCSS('opacity', '1');
    expect(await at()).toBe(before);
  });
});

test('says what every choice does, on buttons that are large enough', async ({ lounge }) => {
  await lounge.openSettings();
  for (const name of ['Background', 'Layout', 'Effects', 'Accounts']) {
    await lounge.leaf(name);
    const small = await lounge.root
      .locator('.tuning button')
      .evaluateAll((all) =>
        all.filter((el) => el.offsetWidth < 40 || el.offsetHeight < 40 || parseFloat(getComputedStyle(el).fontSize) < 16),
      );
    expect(small, name).toEqual([]);
  }
  await lounge.leaf('Layout');
  await expect(lounge.root.getByRole('button', { name: 'Grid', exact: true })).toHaveAccessibleDescription(/many at once/);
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

test('the plugin’s page keeps what is chosen there', async ({ lounge, page }) => {
  const path = `/Plugins/${PLUGIN}/Configuration`,
    { token } = await signIn(ADMIN),
    before = (await call(path, { token })).data;
  await lounge.open();
  await page.evaluate(() => (location.hash = '#/configurationpage?name=Lounge'));
  const save = page.locator('#LoungeForm button[type=submit]'),
    browsers = page.getByLabel('Web browsers, on any device');
  await expect(save).toBeEnabled();
  // It is in sight without scrolling.
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(browsers).toBeChecked();
  await expect(page.locator('#LoungeUsers input:checked')).toHaveCount(2);
  try {
    await page.locator('#LoungeForm label', { hasText: 'Web browsers' }).click();
    await page.locator('#LoungeTheme').selectOption('Aquarium');
    await save.click();
    await expect.poll(async () => (await call(path, { token })).data).toEqual({ ...before, DesktopAppOnly: true, Theme: 'aquarium' });
  } finally {
    await call(path, { token, method: 'POST', body: before });
  }
});

test('the plugin’s page cannot be saved when it could not be loaded', async ({ lounge, page }) => {
  await lounge.open();
  await page.route('**/Lounge/Themes', (route) => route.fulfill({ status: 500 }));
  await page.evaluate(() => (location.hash = '#/configurationpage?name=Lounge'));
  await expect(page.locator('#LoungeFailed')).toBeVisible();
  await expect(page.locator('#LoungeForm button[type=submit]')).toBeDisabled();
  expect(lounge.errors.splice(0)).toEqual([expect.stringContaining('could not load its settings')]);
});
