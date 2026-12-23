// Choosing a theme in Lounge's settings.
import { VIEWER, call, signIn } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';

test('shows every theme with an icon for its type', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(lounge.root.locator('.l-card')).toHaveCount(8);
  for (const name of ['Aquarium', 'Deep Space', 'Default', 'Bad values', 'Brass'])
    await expect(lounge.card(name).getByRole('img', { name: 'Standard', exact: true }), name).toBeVisible();
  await expect(lounge.card('Free').getByRole('img', { name: 'Non-standard' })).toBeVisible();
  await expect(lounge.root.getByText('Standard: checked by Lounge')).toBeVisible();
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
