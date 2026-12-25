// The Curator page, used as an administrator would.
import { ADMIN, VIEWER, must, signIn, signedIn } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';
import { check, damage, state } from './library.js';

let token;
// All on one server, as making what they need takes a while.
test.describe.configure({ mode: 'default' });
test.beforeAll(async () => {
  ({ token } = await signIn(ADMIN));
  damage();
  await check(token);
});
// Signing in again ends the time of the last token, and every test signs in to begin with.
test.beforeEach(async ({ lounge }) => {
  if (lounge) ({ token } = await signIn(ADMIN));
});
// Nothing stays hidden for the next test.
test.afterEach(async () => {
  for (const f of (await state(token)).Findings.filter((f) => f.Hidden))
    await must('/Lounge/Curator/Hidden?hidden=false&key=' + encodeURIComponent(f.Key), { method: 'POST', token });
});

async function openCurator(lounge) {
  await lounge.open();
  await lounge.root.getByRole('button', { name: 'Curator', exact: true }).click();
  await expect(lounge.root.locator('.finds section').first()).toBeVisible();
}
const kind = (lounge, name) => lounge.root.locator('.kinds .row', { hasText: name });
const row = (lounge, title) => lounge.root.locator('.found', { has: lounge.root.page().locator('.head .t', { hasText: title }) });

test('lists each kind of problem with how many titles have it', async ({ lounge }) => {
  await openCurator(lounge);
  await expect(kind(lounge, 'Missing artwork').locator('.n')).toHaveText('4');
  await expect(kind(lounge, 'Duplicates').locator('.n')).toHaveText('0');
  await kind(lounge, 'On Disk & Not In Library').click();
  await expect(kind(lounge, 'On Disk & Not In Library')).toHaveAttribute('aria-pressed', 'true');
  await expect(lounge.root.locator('.finds h2')).toContainText('Archives not extracted');
  await expect(lounge.root.locator('.bar [role=status]')).toContainText('Checked');
  await kind(lounge, 'Duplicates').click();
  await expect(lounge.root.locator('.finds .none')).toHaveText('No problems found.');
});

test('opens a finding to show where its files are', async ({ lounge }) => {
  await openCurator(lounge);
  await kind(lounge, 'On Disk & Not In Library').click();
  const found = row(lounge, 'Umber');
  await expect(found.locator('.where')).toHaveCount(0);
  await found.locator('.head').click();
  await expect(found.locator('.where').first()).toHaveText('/media/Films/Umber (2019)');
  await found.getByRole('button', { name: 'Copy' }).first().click();
  await expect(lounge.root.locator('.note')).toHaveText('Path copied.');
  await found.locator('.head').click();
  await expect(found.locator('.where')).toHaveCount(0);
});

test('puts a finding away, and brings it back', async ({ lounge, page }) => {
  await openCurator(lounge);
  await kind(lounge, 'Missing artwork').click();
  await row(lounge, 'Cobalt').locator('.head').click();
  await row(lounge, 'Cobalt').getByRole('button', { name: 'Hide' }).click();
  await expect(row(lounge, 'Cobalt')).toHaveCount(0);
  await expect(kind(lounge, 'Hidden').locator('.n')).toHaveText('1');

  // It is kept on the server.
  await page.reload();
  await openCurator(lounge);
  await kind(lounge, 'Hidden').click();
  await row(lounge, 'Cobalt').locator('.head').click();
  await row(lounge, 'Cobalt').getByRole('button', { name: 'Unhide' }).click();
  await expect(lounge.root.locator('.finds .none')).toHaveText('Nothing hidden.');
});

test('finds a title, and copies the list', async ({ lounge, page }) => {
  await openCurator(lounge);
  await kind(lounge, 'Low resolution').click();
  await expect(lounge.root.locator('.found')).toHaveCount(4);
  await lounge.root.getByLabel('Find a title in Curator').fill('cob');
  await expect(lounge.root.locator('.found')).toHaveCount(1);
  await lounge.root.getByRole('button', { name: 'Copy list' }).click();
  await expect(lounge.root.locator('.note')).toHaveText('List copied.');
  await lounge.root.getByLabel('Find a title in Curator').fill('');
  await page.keyboard.press('Control+V');
  await expect(lounge.root.getByLabel('Find a title in Curator')).toHaveValue('Cobalt (2021): 320 x 180');
});

test('comes back from a title to where it was', async ({ lounge }) => {
  await openCurator(lounge);
  await kind(lounge, 'Low resolution').click();
  await row(lounge, 'Moss').locator('.head').click();
  await row(lounge, 'Moss').getByRole('button', { name: 'Open title' }).click();
  await expect(lounge.root.locator('.title h1')).toHaveText(/Moss/);
  await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(kind(lounge, 'Low resolution')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(lounge, 'Moss').locator('.head')).toHaveAttribute('aria-expanded', 'true');
});

test('changes the sources only when they are saved', async ({ lounge }) => {
  await openCurator(lounge);
  const before = (await state(token)).Sources;
  const sources = lounge.root.getByRole('button', { name: 'Sources', exact: true });
  const names = () => lounge.root.locator('.choose').first().locator('.source .use b').allTextContents();
  await sources.click();
  await lounge.root.getByRole('button', { name: 'Move TVmaze up' }).click();
  expect((await names()).slice(0, 2)).toEqual(['TVmaze', 'TMDb']);
  await lounge.root.getByRole('button', { name: 'Cancel' }).click();
  expect((await state(token)).Sources).toEqual(before);

  await sources.click();
  expect((await names()).slice(0, 2)).toEqual(['TMDb', 'TVmaze']);
  await lounge.root.getByRole('button', { name: 'Move TVmaze up' }).click();
  await lounge.root.getByRole('button', { name: 'Save and check again' }).click();
  await expect.poll(async () => (await state(token)).Sources.Shows[0].Name).toBe('TVmaze');
  await expect(lounge.root.locator('.sources')).toHaveCount(0);
});

test('looks like the theme', async ({ lounge }) => {
  await lounge.openSettings();
  await lounge.choose('Brass');
  await openCurator(lounge);
  expect(await lounge.css('.finds section > h2', 'color')).toBe('rgb(236, 210, 150)');
  expect(await lounge.css('.kinds', 'border-radius')).toBe('2px');
});

test.describe('for someone who is not an administrator', () => {
  test.use({ storageState: signedIn(VIEWER) });
  test('is not there', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.root.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    await expect(lounge.root.getByRole('button', { name: 'Curator', exact: true })).toHaveCount(0);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('fits the screen, with buttons big enough for a finger', async ({ lounge }) => {
    await lounge.open();
    await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).click();
    await lounge.root.getByRole('button', { name: 'Curator', exact: true }).click();
    await kind(lounge, 'Low resolution').click();
    await row(lounge, 'Cobalt').locator('.head').click();
    await expect(row(lounge, 'Cobalt').locator('.where').first()).toBeVisible();
    const odd = await lounge.root.locator('.finds *, .main > .bar *').evaluateAll((all) =>
      all
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.right > innerWidth + 1 || (el.matches('button, a') && box.height < 40);
        })
        .map((el) => el.className + ' ' + el.textContent.slice(0, 30)),
    );
    expect(odd).toEqual([]);
  });
});
