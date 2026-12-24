// Finding something: the menu, the four views, sorting, search, the keyboard, and the way back.
import { ADMIN, VIEWER, must, signIn } from '../../support/server.js';
import { big } from '../../support/big.js';
import { expect, test } from '../../support/page.js';
import { change, library, unwatched } from './library.js';

test.beforeEach(unwatched);
const ALL = ['Amber (2020)', 'Cobalt (2021)', 'Moss (2022)', 'Slate'];
const heading = (lounge) => lounge.root.locator('.bar h1');
const sort = (lounge, name) => lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name });
const view = (lounge, name) => lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });

test.describe('in the grid', () => {
  test.use({ choices: { view: 'Grid' } });

  test('counts and lists each part of the library', async ({ lounge }) => {
    const { find } = await library();
    await change(find('Cobalt'), { IsFavorite: true });
    await change(find('Moss'), { PlaybackPositionTicks: 100e7 });
    await lounge.open();
    for (const [name, titles] of [
      ['Everything', ALL],
      ['Continue watching', ['Moss (2022)']],
      ['Films', ALL.slice(0, 3)],
      ['Series', ['Slate']],
      ['Favourites', ['Cobalt (2021)']],
    ]) {
      await lounge.row(name).click();
      await expect(heading(lounge)).toHaveText(name);
      await expect(lounge.titles()).toHaveText(titles);
      await expect(lounge.row(name).locator('.n')).toHaveText(String(titles.length));
      await expect(lounge.row(name)).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('opens on what was being watched', async ({ lounge }) => {
    await change((await library()).find('Moss'), { PlaybackPositionTicks: 100e7 });
    await lounge.open();
    await expect(heading(lounge)).toHaveText('Continue watching');
  });

  test('sorts, turns the order round, and remembers it', async ({ lounge, page }) => {
    await lounge.open();
    await expect(lounge.titles()).toHaveText(ALL);
    await sort(lounge, 'A to Z').click();
    await expect(lounge.titles()).toHaveText([...ALL].reverse());
    await sort(lounge, 'Year').click();
    await expect(sort(lounge, 'Year')).toHaveAttribute('aria-pressed', 'true');
    await sort(lounge, 'More ways to sort').click();
    await lounge.root.getByRole('button', { name: 'Length', exact: true }).click();
    await expect(lounge.titles().first()).toHaveText('Moss (2022)');
    await expect(lounge.root.locator('.bar .n')).toHaveText('4 titles, by length');
    await page.reload();
    await expect(lounge.titles().first()).toHaveText('Moss (2022)', { timeout: 30000 });
  });

  test('narrows by library', async ({ lounge }) => {
    await lounge.open();
    const films = lounge.root.getByRole('checkbox', { name: 'Films' });
    await films.click();
    await expect(films).toHaveAttribute('aria-checked', 'true');
    await expect(lounge.titles()).toHaveText(ALL.slice(0, 3));
    await lounge.root.getByRole('button', { name: 'Show all' }).click();
    await expect(lounge.titles()).toHaveText(ALL);
  });

  test('searches as it is typed, and clears with Back', async ({ lounge, page }) => {
    await lounge.open();
    await page.keyboard.press('Control+f');
    await expect(lounge.root.locator('#lounge-search')).toBeFocused();
    await page.keyboard.type('mos');
    await expect(lounge.titles()).toHaveText(['Moss (2022)']);
    await expect(heading(lounge)).toHaveText('Results');
    await lounge.root.locator('#lounge-search').fill('nothing like this');
    await expect(lounge.root.locator('.msg')).toContainText('No films or series match.');
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(lounge.root.locator('#lounge-search')).toHaveValue('');
    await expect(lounge.titles()).toHaveText(ALL);
    await expect(lounge.root.getByRole('button', { name: 'Back', exact: true })).toBeDisabled();
  });

  test('goes back with the browser, with Escape and with its own button', async ({ lounge, page }) => {
    await lounge.open();
    for (const back of [
      () => page.goBack(),
      () => page.keyboard.press('Escape'),
      () => lounge.root.getByRole('button', { name: 'Back', exact: true }).click(),
    ]) {
      await lounge.openTitle('Amber');
      await expect(lounge.root.locator('.leaving')).toHaveCount(0);
      await back();
      await expect(lounge.root.locator('.title')).toHaveCount(0);
      await expect(lounge.titles()).toHaveText(ALL);
      await expect(page.locator('html.lounge-on')).toBeAttached();
    }
  });

  test('opens a collection, and leaves it again', async ({ lounge }) => {
    const { token, find } = await library(),
      { Id } = await must(`/Collections?name=Colours&ids=${find('Moss').Id},${find('Amber').Id}`, { token, method: 'POST' });
    try {
      await lounge.open();
      await lounge.row('Collections').click();
      await expect(lounge.titles()).toHaveText(['Colours']);
      await lounge.root.locator('.tile', { hasText: 'Colours' }).click();
      await expect(heading(lounge)).toHaveText('Colours');
      await expect(lounge.titles()).toHaveCount(2);
      await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(lounge.titles()).toHaveText(['Colours']);
    } finally {
      const { token: again } = await signIn(ADMIN);
      await must('/Items/' + Id, { token: again, method: 'DELETE' });
    }
  });

  test('asks before it leaves for Jellyfin’s settings', async ({ lounge, page }) => {
    await lounge.open();
    const settings = lounge.root.getByRole('button', { name: 'Settings', exact: true }),
      ask = lounge.root.getByRole('alertdialog');
    await settings.click();
    await expect(ask).toContainText('nothing to watch in here');
    await expect(ask.getByRole('button', { name: 'Stay here' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(ask).toHaveCount(0);
    await settings.click();
    await ask.getByRole('button', { name: 'Open settings' }).click();
    await expect(page).toHaveURL(/#\/mypreferencesmenu/);
    await expect(page.locator('html.lounge-on')).toHaveCount(0);
  });
});

test.describe('in a large library', () => {
  test.beforeEach(({ page }) => big(page));
  const letters = (lounge) => lounge.root.getByRole('group', { name: 'Jump to a letter' });
  const current = (lounge) => letters(lounge).locator('[aria-current]');

  for (const name of ['Grid', 'List'])
    test.describe('in ' + name, () => {
      test.use({ choices: { view: name } });
      test('goes to a letter, and shows which one is there', async ({ lounge, page }) => {
        await lounge.open();
        await expect(current(lounge)).toHaveText('A');
        await letters(lounge).getByRole('button', { name: 'R', exact: true }).click();
        await expect(current(lounge)).toHaveText('R');
        const first = lounge
          .titles()
          .filter({ hasText: /^R title/ })
          .first();
        await expect(first).toBeInViewport();
        await expect(
          lounge
            .titles()
            .filter({ hasText: /^A title/ })
            .first(),
        ).not.toBeInViewport();
        await page.mouse.move(600, 400);
        await page.mouse.wheel(0, -300000);
        await expect(current(lounge)).toHaveText('A');
        await sort(lounge, 'Year').click();
        await expect(letters(lounge)).toHaveCount(0);
      });
    });

  test('goes along the letters while the mouse is held down', async ({ lounge, page }) => {
    await lounge.open();
    const box = (name) => letters(lounge).getByRole('button', { name, exact: true }).boundingBox();
    const from = await box('C'),
      to = await box('M');
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await expect(lounge.root.locator('.cap h2')).toHaveText(/^C title/);
    await page.mouse.move(from.x - 60, to.y + 5, { steps: 5 });
    await expect(lounge.root.locator('.cap h2')).toHaveText(/^M title/);
    await page.mouse.up();
  });

  test('leaves the letters out that no title begins with', async ({ lounge }) => {
    await lounge.open();
    await expect(letters(lounge).getByRole('button', { name: 'Numbers and symbols' })).toBeDisabled();
    await expect(letters(lounge).getByRole('button', { name: 'Z', exact: true })).toBeEnabled();
  });
});

test('shows the library in four views, and keeps the title', async ({ lounge }) => {
  await lounge.open();
  await expect(lounge.root.locator('.stage .cap h2')).toBeVisible();
  for (const [name, part] of [
    ['Grid', '.scroll .grid .tile'],
    ['List', '.scroll .line'],
    ['Bookshelf', '.l-library .l-desk h2'],
    ['Flow', '.stage .cap h2'],
  ]) {
    await view(lounge, name).click();
    await expect(view(lounge, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(lounge.root.locator(part).first()).toBeVisible();
    // Space between things in a row, which the browser of the desktop app does not know.
    const odd = await lounge.root.evaluate((root) =>
      [...root.querySelectorAll('*')]
        .filter((el) => {
          const c = getComputedStyle(el);
          return /flex/.test(c.display) && [c.columnGap, c.rowGap].some((g) => g !== 'normal' && g !== '0px');
        })
        .map((el) => el.className),
    );
    expect(odd, name).toEqual([]);
  }
});

for (const [name, title] of [
  ['Flow', '.cap h2'],
  ['Bookshelf', '.l-desk h2'],
])
  test.describe('with the keyboard in ' + name, () => {
    test.use({ choices: { view: name } });
    test('goes from title to title', async ({ lounge, page }) => {
      await lounge.open();
      const now = lounge.root.locator(title);
      await page.keyboard.press('Home');
      await expect(now).toHaveText(ALL[0]);
      await page.keyboard.press('ArrowRight');
      await expect(now).toHaveText(ALL[1]);
      await page.keyboard.press('End');
      await expect(now).toHaveText(ALL[3]);
      await page.keyboard.press('ArrowLeft');
      await expect(now).toHaveText(ALL[2]);
      await lounge.root.getByRole('button', { name: 'Open', exact: true }).click();
      await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
    });
  });

test.describe('for someone who is no administrator', () => {
  test.use({ storageState: `.auth/${VIEWER.name}.json` });
  test('has Settings, and neither Curator nor Dashboard', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.root.locator('.foot button')).toHaveText(['Settings']);
  });
});
