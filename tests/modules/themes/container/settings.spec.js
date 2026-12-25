// Choosing a theme in Lounge's settings.
import { ADMIN, PLUGIN, VIEWER, call, signIn, signedIn } from '../../../support/server.js';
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
  await expect(lounge.root.getByText('Official comes with Lounge')).toBeVisible();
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
  test.use({ storageState: signedIn(VIEWER) });
  test('shows the themes, and not their mistakes', async ({ lounge }) => {
    await lounge.openSettings();
    await expect(lounge.card('Brass')).toBeVisible();
    await expect(lounge.root.getByText('something to correct')).toHaveCount(0);
    await expect(lounge.root.getByRole('group', { name: 'Background', exact: true })).toBeVisible();
    await expect(lounge.root.getByRole('group', { name: 'Change Settings For...' })).toHaveCount(0);
  });
});

test('remembers the theme on another visit', async ({ lounge, page }) => {
  await lounge.openSettings();
  const kept = page.waitForResponse((r) => /\/Lounge\/Settings\/(?!Device)/.test(r.url()) && r.request().method() === 'POST');
  await lounge.choose('Brass');
  await kept;
  await page.reload();
  await expect(lounge.root.locator('.bar h1')).toBeVisible();
  await expect(lounge.root.locator('.corners-square').or(page.locator('#lounge.corners-square')).first()).toBeAttached();
});

test('starts with the theme an administrator has chosen for someone', async ({ browser, lounge }) => {
  const { token, id } = await signIn(VIEWER);
  await call('/Lounge/Settings/' + id, { token, method: 'POST', body: { theme: 'brass' } });
  const context = await browser.newContext({ storageState: signedIn(VIEWER) }),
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
  await lounge.root.getByRole('group', { name: 'Change Settings For...' }).getByText(VIEWER.name).click();
  await expect(lounge.root.getByText('Settings for ' + VIEWER.name)).toBeVisible();
  await expect(lounge.root.locator('.l-card.busy, .l-card:disabled:not(:has-text("broken"))')).toHaveCount(0);
  await lounge.choose('Brass');
  const viewer = await signIn(VIEWER),
    admin = await signIn(ADMIN);
  const theme = async ({ token, id }) => (await call('/Lounge/Settings/' + id, { token })).data.Settings.theme;
  await expect.poll(() => theme(viewer)).toBe('brass');
  expect(await theme(admin)).toBe('default');
  await lounge.root.getByRole('button', { name: 'Me', exact: true }).click();
  await expect(lounge.root.locator('.bar h1')).toHaveText('Lounge settings');
  await expect(lounge.card('Default')).toHaveAttribute('aria-pressed', 'true');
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

test('takes back what was changed in a theme, and brings it back after a mistake', async ({ lounge }) => {
  await lounge.openSettings();
  const kept = async () => {
    const { token, id } = await signIn(ADMIN);
    return (await call('/Lounge/Settings/' + id, { token })).data.Settings.back;
  };
  const undo = lounge.root.getByRole('button', { name: 'Revert To Defaults' }),
    redo = lounge.root.getByRole('button', { name: 'Bring My Changes Back' });
  // The tests start with the sounds off, which the theme has on.
  await expect(undo).toBeEnabled();
  await lounge.root.getByRole('button', { name: 'No background' }).click();
  await expect.poll(kept).toBe('none');
  await undo.click();
  await expect.poll(kept).toBe('film');
  await redo.click();
  await expect.poll(kept).toBe('none');
  await expect(undo).toBeEnabled();
});

// The background can only be chosen where it can be shown.
test.describe('with every background to choose from', () => {
  test.use({ moving: true });
  for (const [size, width] of [
    ['a wide window', 1600],
    ['a small window', 1000],
  ])
    test('nothing in the settings moves when something else is chosen, in ' + size, async ({ lounge, page }) => {
      await page.setViewportSize({ width, height: 900 });
      await lounge.openSettings();
      const buttons = lounge.root.locator('.l-choice, .l-card, .l-undo button'),
        where = () =>
          buttons.evaluateAll((all) =>
            all.map((el) => [el.textContent, el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight].join()),
          );
      const count = await buttons.count(),
        press = (group, name) =>
          lounge.root.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
      const before = await where();
      for (const [group, name] of [
        ['Background', 'Picture of the day'],
        ['Background', 'Artwork from the title'],
        ['Background Detail', 'Simple'],
        ['Library View', 'List'],
        ['Sounds', 'Quiet'],
        ['Animations', 'Full'],
        ['Title Posters', 'Simple'],
      ]) {
        await press(group, name);
        await expect(buttons).toHaveCount(count);
        expect(await where(), name).toEqual(before);
      }
    });

  // Choosing "No background" once scrolled the page to its top. The page also gets shorter then, which scrolls it as well.
  for (const [size, width, height] of [
    ['a wide window', 1600, 900],
    ['a small window', 1000, 700],
  ])
    test('the end of the settings stays where it is when the background changes, in ' + size, async ({ lounge, page }) => {
      await page.setViewportSize({ width, height });
      await lounge.openSettings();
      const list = lounge.root.locator('.tuning'),
        group = lounge.root.getByRole('group', { name: 'Background', exact: true }),
        top = () => group.evaluate((el) => Math.round(el.getBoundingClientRect().top)),
        // Every place it is in during the next half a second or so.
        tops = () =>
          group.evaluate(async (el) => {
            const seen = new Set();
            for (let i = 0; i < 30; i++) {
              await new Promise(requestAnimationFrame);
              seen.add(Math.round(el.getBoundingClientRect().top));
            }
            return [...seen];
          });
      for (const name of ['No background', 'Picture of the day', 'No background', 'Artwork from the title']) {
        await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
        const before = await top();
        // Not click(), which scrolls first when the button is behind the bar.
        await group.getByRole('button', { name, exact: true }).dispatchEvent('click');
        await expect(group.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
        expect(await tops(), name).toEqual([before]);
      }
      // Room that is kept is not added to with every change.
      const tall = () => list.evaluate((el) => el.scrollHeight),
        was = await tall();
      for (const name of ['No background', 'Artwork from the title', 'No background', 'Artwork from the title'])
        await group.getByRole('button', { name, exact: true }).dispatchEvent('click');
      expect(await tall()).toBe(was);
    });
});

test('says what every choice does, on buttons that are large enough', async ({ lounge }) => {
  await lounge.openSettings();
  const small = await lounge.root
    .locator('.tuning button')
    .evaluateAll((all) =>
      all
        .filter((el) => el.offsetWidth < 40 || el.offsetHeight < 40 || parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => el.textContent),
    );
  expect(small).toEqual([]);
  await expect(lounge.root.getByText('Reduce background video resolution or set to a still picture')).toBeVisible();
  await expect(lounge.root.getByRole('button', { name: 'Reduced', exact: true })).toHaveAccessibleDescription(/fast responses/);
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
