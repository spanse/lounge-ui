// The picture of the day behind the page, and its part of the settings.
import { ADMIN, VIEWER, call, signIn } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';
import { stock } from './pictures.js';

test.use({ choices: { back: 'daily', subjects: ['aquarium'] } });
test.beforeAll(stock);

const section = (lounge) => lounge.root.locator('.tuning section.day');
const subject = (lounge, name) => section(lounge).getByRole('button', { name, exact: true });
const title = (lounge) => section(lounge).locator('p').first();
const answer = (more) => ({
  Day: '2026-01-01',
  Ready: true,
  Item: null,
  Error: null,
  KeyRefused: false,
  HasKey: true,
  Themes: [{ Key: 'aquarium', Name: 'Aquariums and reefs' }],
  ...more,
});
const isAsked = (url) => url.pathname.endsWith('/Lounge/Daily');

test('credits the picture, and takes its colours from it', async ({ lounge }) => {
  await lounge.openSettings('Background');
  await expect(title(lounge)).toHaveText(/^Picture aquarium-/);
  await expect(section(lounge).locator('.by')).toHaveText('Ada, CC BY 4.0, Wikimedia Commons');
  await expect(section(lounge).getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  );
  await expect(section(lounge).getByRole('link', { name: 'Wikimedia Commons' })).toHaveAttribute('href', /wiki\/aquarium-/);
  await expect(section(lounge).getByRole('status')).toHaveCount(0);
  // The picture is plain magenta.
  await expect
    .poll(() => lounge.root.locator('.app').evaluate((el) => el.style.getPropertyValue('--glow')))
    .toMatch(/hsl\((29\d|30\d|31\d),/);
});

for (const [kind, subjects, wanted] of [
  ['picture', ['aquarium'], ([r, g, b]) => r > 60 && b > 60 && g < r / 2],
  ['video', ['jellyfish'], ([r, g, b]) => r + g + b > 60],
])
  test.describe('a ' + kind, () => {
    test.use({ choices: { back: 'daily', subjects } });
    test(`shows a ${kind} behind the page`, async ({ lounge, page }) => {
      await lounge.openSettings('Background');
      await expect(section(lounge).locator('.by')).toBeVisible();
      await lounge.root.getByRole('button', { name: 'Show only the background' }).click();
      const middle = async () => {
        const shot = (await page.screenshot({ clip: { x: 440, y: 150, width: 400, height: 200 } })).toString('base64');
        return page.evaluate(async (data) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + data;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = c.height = 1;
          const pen = c.getContext('2d');
          pen.drawImage(img, 0, 0, 1, 1);
          return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
        }, shot);
      };
      await expect.poll(async () => wanted(await middle()), { timeout: 30000 }).toBe(true);
    });
  });

test('shows another, and stays with it', async ({ lounge, page }) => {
  await lounge.openSettings('Background');
  // Until the server has it, the latest one of any subject is shown.
  await expect(title(lounge)).toHaveText(/^Picture aquarium-/);
  const first = await title(lounge).textContent();
  await section(lounge).getByRole('button', { name: 'Show another' }).click();
  // The last one is shown until the next is there.
  await expect(section(lounge).getByRole('status')).toHaveCount(0);
  await expect(title(lounge)).not.toHaveText(first);
  await expect(title(lounge)).toHaveText(/^Picture aquarium-/);
  const second = await title(lounge).textContent();
  await page.reload();
  await lounge.openSettings('Background');
  await expect(title(lounge)).toHaveText(second);
});

test('keeps the chosen subjects for the account', async ({ lounge, page }) => {
  await lounge.openSettings('Background');
  await expect(subject(lounge, 'Aquariums and reefs')).toHaveAttribute('aria-pressed', 'true');
  await subject(lounge, 'Oceans and coasts').click();
  await subject(lounge, 'Aquariums and reefs').click();
  await expect(title(lounge)).toHaveText(/^Picture coast-/);
  await expect(subject(lounge, 'All')).toHaveAttribute('aria-pressed', 'false');
  const kept = async () => {
    const { token, id } = await signIn(ADMIN);
    return (await call('/Lounge/Settings/' + id, { token })).data.Settings.subjects;
  };
  await subject(lounge, 'All').click();
  await expect(subject(lounge, 'All')).toHaveAttribute('aria-pressed', 'true');
  await expect(subject(lounge, 'Oceans and coasts')).toHaveAttribute('aria-pressed', 'false');
  const saved = page.waitForResponse((r) => (r.request().postDataJSON() || {}).subjects?.[0] === 'space');
  await subject(lounge, 'Space').click();
  await expect(title(lounge)).toHaveText(/^Picture space-/);
  await saved;
  expect(await kept()).toEqual(['space']);
});

test('shows only the background, with its credit and the arrow keys', async ({ lounge, page }) => {
  await lounge.openSettings('Background');
  await expect(section(lounge).locator('.by')).toBeVisible();
  await lounge.root.getByRole('button', { name: 'Show only the background' }).click();
  const placard = lounge.root.locator('.placard');
  await expect(placard.locator('h2')).toHaveText('Picture of the day');
  await expect(placard.locator('.by')).toHaveText('Ada, CC BY 4.0, Wikimedia Commons');
  const name = placard.locator('p').first(),
    first = await name.textContent();
  await page.keyboard.press('ArrowRight');
  await expect(name).not.toHaveText(first);
  await placard.getByRole('button', { name: 'Previous' }).click();
  await expect(name).toHaveText(first);
  await page.keyboard.press('Escape');
  await expect(placard).toHaveCount(0);
});

test('asks for nothing while something else is behind the page', async ({ lounge, page }) => {
  let asked = 0;
  page.on('request', (r) => isAsked(new URL(r.url())) && asked++);
  await lounge.openSettings('Background');
  await expect.poll(() => asked).toBeGreaterThan(0);
  const saved = page.waitForResponse((r) => r.url().includes('/Lounge/Settings/') && r.request().method() === 'POST');
  await lounge.root.getByRole('group', { name: 'Background', exact: true }).getByRole('button', { name: 'No background' }).click();
  await expect(section(lounge)).toHaveCount(0);
  await saved;
  await page.reload();
  asked = 0;
  await lounge.openSettings('Background');
  expect(asked).toBe(0);
});

test('waits while the server fetches the first one of the day', async ({ lounge, page }) => {
  let done = false;
  await page.route(isAsked, (route) => (done ? route.continue() : route.fulfill({ json: answer({ Ready: false }) })));
  await lounge.openSettings('Background');
  await expect(section(lounge).getByRole('status')).toHaveText('Getting a new one');
  await expect(section(lounge).getByRole('button', { name: 'Show another' })).toBeDisabled();
  done = true;
  await expect(title(lounge)).toHaveText(/^Picture aquarium-/);
  await expect(section(lounge).getByRole('status')).toHaveCount(0);
});

test('says what went wrong', async ({ lounge, page }) => {
  await page.route(isAsked, (route) => route.fulfill({ json: answer({ Ready: false, Error: 'NASA could not be reached.' }) }));
  await lounge.openSettings('Background');
  await expect(section(lounge).getByRole('status')).toHaveText('NASA could not be reached.');
  await expect(section(lounge).getByRole('button', { name: 'Show another' })).toBeEnabled();
  await page.unroute(isAsked);
  await page.route(isAsked, (route) => route.fulfill({ status: 500 }));
  await section(lounge).getByRole('button', { name: 'Show another' }).click();
  await expect(section(lounge).getByRole('status')).toHaveText('The server did not answer.');
  // The page also notes this for whoever looks for the cause.
  await expect.poll(() => lounge.errors.length).toBe(1);
  expect(lounge.errors.pop()).toContain('Lounge could not ask for the picture of the day.');
});

test('tells an administrator about the Pexels key', async ({ lounge, page }) => {
  await lounge.openSettings('Background');
  await expect(section(lounge)).toContainText('Videos need a free Pexels key. Open the plugin’s settings');
  await page.route(isAsked, (route) => route.fulfill({ json: answer({ KeyRefused: true }) }));
  await section(lounge).getByRole('button', { name: 'Show another' }).click();
  await expect(section(lounge)).toContainText('Pexels did not accept the key.');
  await section(lounge).getByRole('button', { name: 'Open the plugin’s settings' }).click();
  await expect(page.locator('#LoungePexelsKey')).toBeVisible();
});

test.describe('for someone else', () => {
  test.use({ storageState: `.auth/${VIEWER.name}.json` });
  test('says nothing about keys', async ({ lounge }) => {
    await lounge.openSettings('Background');
    await expect(title(lounge)).toHaveText(/^Picture aquarium-/);
    await expect(section(lounge)).not.toContainText('Pexels');
  });
});
