// The two panels of Lounge's settings, and the button that sets everything in the first.
import { ADMIN, VIEWER, call, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';

const MINE = { ultra: false, single: false, wait: 900, clutter: 4, motion: 'Reduced' };
const EASY = { ultra: true, single: true, wait: 500, clutter: 1, motion: 'Full' };
const LOOKS = { theme: 'default', view: 'List', back: 'none', sound: 'Off', posters: 'Simple' };

const button = (lounge, name) => lounge.root.getByRole('button', { name, exact: true });
// What the server has of these settings.
const kept = async (who, names) => {
  const { token, id } = await signIn(who),
    { Settings } = (await call('/Lounge/Settings/' + id, { token })).data;
  return Object.fromEntries(Object.keys(names).map((k) => [k, Settings[k]]));
};

test.use({ choices: { ...MINE, ...LOOKS } });

test('divides the settings into what makes Lounge easier to use, and how it looks and sounds', async ({ lounge }) => {
  await lounge.openSettings();
  const names = (panel) => lounge.root.getByRole('region', { name: panel, exact: true }).getByRole('heading', { level: 3 });
  await expect(names('Accessibility')).toHaveText(['Ultra Simple', 'Double Click Protection', 'Spacing', 'Animations']);
  await expect(names('Look & Feel')).toContainText([
    'Theme',
    'Library View',
    'Title Posters',
    'Sounds',
    'Background',
    'Background Detail',
  ]);
});

test('Accessible Defaults sets everything under Accessibility and nothing else, and can be undone', async ({ lounge, page }) => {
  await lounge.openSettings();
  await button(lounge, 'Accessible Defaults').hover();
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => kept(ADMIN, EASY)).toEqual(EASY);
  expect(await kept(ADMIN, LOOKS)).toEqual(LOOKS);
  // The way back is where it was pressed, although Spacing moves the sides of the page a little.
  await expect(button(lounge, 'Undo Accessible Defaults')).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => kept(ADMIN, MINE)).toEqual(MINE);
  await expect(button(lounge, 'Accessible Defaults')).toBeEnabled();
});

test('Accessible Defaults can be used again after one of them is changed', async ({ lounge }) => {
  await lounge.openSettings();
  await button(lounge, 'Accessible Defaults').click();
  await lounge.root.getByRole('group', { name: 'Ultra Simple' }).getByRole('button', { name: 'Off' }).click();
  await button(lounge, 'Accessible Defaults').click();
  await expect.poll(() => kept(ADMIN, EASY)).toEqual(EASY);
});

test.describe('when they are already set', () => {
  test.use({ choices: EASY });
  test('Accessible Defaults has nothing to do', async ({ lounge }) => {
    await lounge.openSettings();
    await expect(button(lounge, 'Accessible Defaults')).toBeDisabled();
  });
});

test('an administrator can set them for someone else', async ({ lounge }) => {
  await lounge.openSettings();
  const people = lounge.root.getByRole('group', { name: 'Change Settings For...' });
  await people.getByText(VIEWER.name).click();
  await expect(lounge.root.locator('.bar h1')).toHaveText('Settings for ' + VIEWER.name);
  await button(lounge, 'Accessible Defaults').click();
  await expect.poll(() => kept(VIEWER, EASY)).toEqual(EASY);
  expect(await kept(ADMIN, MINE)).toEqual(MINE);
  // What was replaced was theirs, so it cannot be put back into one's own.
  await people.getByRole('button', { name: 'Me' }).click();
  await expect(lounge.root.locator('.bar h1')).toHaveText('Lounge settings');
  await expect(button(lounge, 'Undo Accessible Defaults')).toHaveCount(0);
});
