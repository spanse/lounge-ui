// The Curator page, used as an administrator would.
import { ADMIN, PLUGIN, VIEWER, must, signIn, signedIn } from '../../../support/server.js';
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
  const { Findings, HiddenGroups } = await state(token);
  for (const key of [...Findings.filter((f) => f.Hidden).map((f) => f.Key), ...HiddenGroups.map((g) => 'group:' + g)])
    await must('/Lounge/Curator/Hidden?hidden=false&key=' + encodeURIComponent(key), { method: 'POST', token });
});

async function openCurator(lounge) {
  await lounge.open();
  await lounge.root.getByRole('button', { name: 'Curator', exact: true }).click();
  await expect(lounge.root.locator('.finds section').first()).toBeVisible();
}
const kind = (lounge, name) => lounge.root.locator('.kinds .row', { hasText: name });
const list = (lounge, name) => lounge.root.locator('.finds section', { has: lounge.root.page().locator('h2', { hasText: name }) });
const seek = (lounge) => lounge.root.getByLabel('Find a title or folder in Curator');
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

test('puts a finding away without moving anything, and brings it back', async ({ lounge, page }) => {
  await openCurator(lounge);
  await kind(lounge, 'Missing artwork').click();
  await row(lounge, 'Cobalt').first().locator('.head').click();
  const hide = row(lounge, 'Cobalt').first().locator('.acts button').last(),
    before = await hide.boundingBox();
  await expect(hide).toHaveText('Hide');
  await hide.click();
  // The same press can be undone in the same place.
  await expect(hide).toHaveText('Unhide');
  expect((await hide.boundingBox()).y).toBe(before.y);
  await expect(kind(lounge, 'Hidden').locator('.n')).toHaveText('1');
  await kind(lounge, 'Low resolution').click();
  await kind(lounge, 'Missing artwork').click();
  await expect(row(lounge, 'Amber')).toHaveCount(1);
  await expect(row(lounge, 'Cobalt')).toHaveCount(0);

  // It is kept on the server.
  await page.reload();
  await openCurator(lounge);
  await kind(lounge, 'Hidden').click();
  await row(lounge, 'Cobalt').locator('.head').click();
  await row(lounge, 'Cobalt').getByRole('button', { name: 'Unhide' }).click();
  await kind(lounge, 'Low resolution').click();
  await kind(lounge, 'Hidden').click();
  await expect(lounge.root.locator('.finds .none')).toHaveText('Nothing hidden.');
});

test('puts a whole list away, and brings it back', async ({ lounge }) => {
  await openCurator(lounge);
  await kind(lounge, 'Missing artwork').click();
  await list(lounge, 'No season poster').getByRole('button', { name: 'Hide list' }).click();
  await expect(list(lounge, 'No season poster').getByRole('button', { name: 'Unhide list' })).toBeVisible();
  await kind(lounge, 'Hidden').click();
  await expect(list(lounge, 'Hidden lists')).toContainText('No season poster');
  await expect.poll(async () => (await state(token)).HiddenGroups).toEqual(['artwork-seasons']);
  await kind(lounge, 'Missing artwork').click();
  await expect(list(lounge, 'No season poster')).toHaveCount(0);
  await lounge.root.getByRole('button', { name: 'Show hidden' }).click();
  await list(lounge, 'Hidden lists').getByRole('button', { name: 'Unhide list' }).click();
  await expect.poll(async () => (await state(token)).HiddenGroups).toEqual([]);
});

test('finds a title in every list, and copies what it finds', async ({ lounge, page }) => {
  await openCurator(lounge);
  await kind(lounge, 'Low resolution').click();
  await expect(lounge.root.locator('.found')).toHaveCount(4);
  await seek(lounge).fill('cob');
  await expect(lounge.root.locator('.finds h2')).toHaveText([
    /Not identified/,
    /No poster/,
    /No English subtitles/,
    /Below 720p/,
    /No sound/,
  ]);
  await expect(kind(lounge, 'On Disk & Not In Library').locator('.n')).toHaveText('0');
  await kind(lounge, 'Low resolution').click();
  await expect(lounge.root.locator('.found')).toHaveCount(1);
  await lounge.root.getByRole('button', { name: 'Copy list' }).click();
  await expect(lounge.root.locator('.note')).toHaveText('List copied.');
  await seek(lounge).fill('');
  await page.keyboard.press('Control+V');
  await expect(seek(lounge)).toHaveValue('Below 720p Cobalt (2021): 320 x 180');
});

test('opens at what is new, and says how much that is on its button', async ({ lounge, page }) => {
  const button = lounge.root.getByRole('button', { name: 'Curator', exact: true });
  await page.route('**/Lounge/Curator/New', (r) => r.fulfill({ json: { Count: 3 } }));
  await lounge.open();
  await expect(button.locator('.l-fresh')).toHaveText('3');
  await button.click();
  await expect(kind(lounge, 'New')).toHaveAttribute('aria-pressed', 'true');
  await expect(lounge.root.locator('.l-fresh')).toHaveCount(0);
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

test('changes the options only when they are saved', async ({ lounge }) => {
  await openCurator(lounge);
  const before = (await state(token)).Settings;
  const options = lounge.root.getByRole('button', { name: 'Options', exact: true });
  const names = () => lounge.root.locator('.source .use b').allTextContents();
  const change = async () => {
    await options.click();
    expect((await names()).slice(0, 2)).toEqual(['TMDb', 'TVmaze']);
    await lounge.root.getByRole('button', { name: 'Move TVmaze up' }).click();
    expect((await names()).slice(0, 2)).toEqual(['TVmaze', 'TMDb']);
    await lounge.root.getByRole('button', { name: 'Add a language for audio' }).click();
    await lounge.root.getByLabel('Find a language').fill('fren');
    await lounge.root.getByRole('button', { name: 'French', exact: true }).click();
    await lounge.root.getByRole('button', { name: 'Remove English from audio' }).click();
  };
  await change();
  await lounge.root.getByRole('button', { name: 'Cancel' }).click();
  expect((await state(token)).Settings).toEqual(before);

  const path = `/Plugins/${PLUGIN}/Configuration`,
    settings = await must(path, { token });
  try {
    await change();
    await lounge.root.getByRole('button', { name: 'Save and check again' }).click();
    await expect(lounge.root.locator('.sources')).toHaveCount(0);
    await expect(kind(lounge, 'No French audio')).toBeVisible({ timeout: 30000 });
    const { Settings } = await state(token);
    expect([Settings.Shows[0].Name, Settings.Audio]).toEqual(['TVmaze', [{ Code: 'fr', Name: 'French' }]]);
  } finally {
    await must(path, { method: 'POST', token, body: settings });
    await check(token);
  }
});

test('identifies a title with one of the matches', async ({ lounge, page }) => {
  // The search asks other sites, so it is answered here. What is chosen goes to Jellyfin.
  const asked = [];
  await page.route('**/Items/RemoteSearch/Movie', (r) => {
    asked.push(r.request().postDataJSON().SearchInfo);
    r.fulfill({
      json: [
        { Name: 'Cobalt', ProductionYear: 1999, ProviderIds: { Tmdb: '11' }, Overview: 'About a mine.' },
        { Name: 'Cobalt Road', ProductionYear: 2021, ProviderIds: { Tmdb: '12' } },
      ],
    });
  });
  const film = (await must('/Items?recursive=true&includeItemTypes=Movie', { token })).Items.find((i) => i.Name.startsWith('Cobalt')),
    { id } = await signIn(ADMIN),
    item = () => must(`/Items/${film.Id}?userId=${id}`, { token }),
    before = await item();
  await openCurator(lounge);
  await kind(lounge, 'Unidentified & Misidentified').click();
  await row(lounge, 'Cobalt').locator('.head').click();
  await row(lounge, 'Cobalt').getByRole('button', { name: 'Identify' }).click();
  const box = lounge.root.getByRole('dialog', { name: /^Identify Cobalt/ });
  await expect(box.getByRole('radio')).toHaveCount(2);
  expect(asked).toEqual([{ Name: 'Cobalt', Year: 2021 }]);
  await expect(box.getByRole('button', { name: 'Use this match' })).toBeDisabled();
  // Escape closes only this.
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await row(lounge, 'Cobalt').getByRole('button', { name: 'Identify' }).click();
  await box.getByLabel(/^Name of the film/).fill('https://www.themoviedb.org/movie/12-cobalt-road');
  await page.keyboard.press('Enter');
  await expect.poll(() => asked.at(-1)).toEqual({ ProviderIds: { Tmdb: '12' }, Year: 2021 });
  try {
    await box.getByRole('radio', { name: /Cobalt Road/ }).click();
    await box.getByRole('button', { name: 'Use this match' }).click();
    await expect(box).toHaveCount(0, { timeout: 60000 });
    await expect(row(lounge, 'Cobalt').first()).toContainText('Now Cobalt Road (2021)');
    expect((await item()).ProviderIds.Tmdb).toBe('12');
  } finally {
    await must('/Items/' + film.Id, { method: 'POST', token, body: { ...before, ProviderIds: {} } });
    await check(token);
  }
});

test('asks before it fetches for a whole list', async ({ lounge, page }) => {
  await openCurator(lounge);
  await kind(lounge, 'Missing artwork').click();
  const all = list(lounge, 'No poster').getByRole('button', { name: 'Fetch all' });
  await all.click();
  const question = lounge.root.getByRole('alertdialog', { name: 'Fetch artwork for 4 titles?' });
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(all).toBeFocused();
  await all.click();
  const asked = page.waitForRequest((r) => r.url().includes('/Lounge/Curator/Fetch'));
  await question.getByRole('button', { name: 'Fetch', exact: true }).click();
  expect(new globalThis.URL((await asked).url()).searchParams.get('key')).toBe('group:artwork-none');
  await expect(lounge.root.locator('.bar [role=status]')).toContainText('Checked', { timeout: 60000 });
});

test('looks like the theme', async ({ lounge }) => {
  await lounge.openSettings();
  await lounge.choose('Brass');
  await openCurator(lounge);
  expect(await lounge.css('.finds h2', 'color')).toBe('rgb(236, 210, 150)');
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
    const odd = () =>
      lounge.root.locator('.finds *, .main > .bar *, .l-box, .l-box *').evaluateAll((all) =>
        all
          .filter((el) => {
            const box = el.getBoundingClientRect(),
              row = el.closest('.found'),
              edge = row ? row.getBoundingClientRect().right : innerWidth;
            return box.right > edge + 1 || (el.matches('button, a') && box.height && box.height < 40);
          })
          .map((el) => el.className + ' ' + el.textContent.slice(0, 30)),
      );
    await kind(lounge, 'Low resolution').click();
    await row(lounge, 'Cobalt').locator('.head').click();
    await expect(row(lounge, 'Cobalt').locator('.where').first()).toBeVisible();
    expect(await odd()).toEqual([]);
    await kind(lounge, 'Unidentified & Misidentified').click();
    await row(lounge, 'Cobalt').locator('.head').click();
    await row(lounge, 'Cobalt').getByRole('button', { name: 'Identify' }).click();
    await expect(lounge.root.getByRole('dialog')).toBeVisible();
    expect(await odd()).toEqual([]);
    await lounge.root.getByRole('button', { name: 'Cancel' }).click();
    await lounge.root.getByRole('button', { name: 'Options', exact: true }).click();
    await expect(lounge.root.locator('.sources')).toBeInViewport();
    expect(await odd()).toEqual([]);
  });

  test('comes back from a title to where the list was scrolled to', async ({ lounge }) => {
    await lounge.open();
    await lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).click();
    await lounge.root.getByRole('button', { name: 'Curator', exact: true }).click();
    await kind(lounge, 'Low resolution').click();
    await row(lounge, 'Slate').locator('.head').click();
    const open = row(lounge, 'Slate').getByRole('button', { name: 'Open title' }),
      top = () => lounge.root.locator('.curator').evaluate((el) => el.scrollTop);
    await open.scrollIntoViewIfNeeded();
    const before = await top();
    expect(before).toBeGreaterThan(0);
    await open.click();
    await expect(lounge.root.locator('.title')).toBeVisible();
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await expect.poll(top).toBe(before);
  });
});
