// What Lounge's settings say about hardware acceleration, on this device and on someone else's last one.
import { ADMIN, VIEWER, call, signIn, signedIn } from '../../../support/server.js';
import { GPU, expect, test, withGpu } from '../../../support/page.js';

const label = (lounge) => lounge.root.getByRole('status', { name: 'Hardware Acceleration' });
const badge = (lounge) => lounge.root.locator('.l-badge');
const last = async (who) => {
  const { token, id } = await signIn(who);
  return (await call('/Lounge/Settings/' + id, { token })).data.Device;
};

test.use({ moving: false });

test('says that this device has none, and offers only backgrounds that do not move', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(label(lounge)).toContainText('Not available on this device');
  // In short at the top of the page, where it is seen without scrolling.
  await expect(badge(lounge)).toHaveText('Hardware Acceleration: Not available');
  await expect(badge(lounge)).toBeInViewport({ ratio: 1 });
  // The artwork of the title takes the place of the theme's background, and its colours those of the theme's.
  await expect(lounge.root.locator('.app.back-art')).toBeVisible();
  const back = lounge.root.getByRole('group', { name: 'Background', exact: true });
  await expect(back.getByRole('button', { name: 'Picture of the day' })).toBeDisabled();
  await expect(back.getByRole('button', { name: 'No background' })).toBeEnabled();
  await expect.poll(async () => ((await last(ADMIN)) || {}).Accelerated).toBe(false);
});

test.describe('with a theme that has videos', () => {
  test.use({ choices: { theme: 'aquarium', motion: 'Reduced', clips: false } });
  // The videos that the page asks for.
  const videos = (page) => {
    const all = [];
    page.on('request', (r) => /\/themes\/.*\.webm/i.test(r.url()) && all.push(r.url()));
    return all;
  };
  test('shows its still picture without hardware acceleration, and fetches no video', async ({ lounge, page }) => {
    const asked = videos(page);
    await lounge.openSettings();
    await expect(lounge.root.locator('.app.l-still .scene canvas.l-whole').last()).toBeVisible();
    const back = lounge.root.getByRole('group', { name: 'Background', exact: true });
    await expect(back.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(back.getByRole('button').first()).toBeEnabled();
    await expect(back.getByRole('button', { name: 'Picture of the day' })).toBeDisabled();
    await back.getByRole('button', { name: 'Artwork from the title' }).click();
    await expect(lounge.root.locator('.app.back-art')).toBeVisible();
    await back.getByRole('button').first().click();
    await expect(lounge.root.locator('.app.l-still .scene canvas.l-whole').last()).toBeVisible();
    expect(asked).toEqual([]);
  });
  test.describe('and hardware acceleration', () => {
    test.use({ moving: true });
    test('fetches the video that the chosen detail needs', async ({ lounge, page }) => {
      const { id } = await signIn(ADMIN),
        asked = videos(page);
      await page.addInitScript((key) => {
        if (sessionStorage.getItem('chosen')) return;
        sessionStorage.setItem('chosen', '1');
        localStorage.setItem(key, '{"detail":"Still"}');
      }, 'lounge-' + id);
      const still = page.waitForRequest(/aquarium\/pictures\/everything\.jpg/);
      await lounge.openSettings();
      await still;
      expect(asked).toEqual([]);
      const detail = lounge.root.getByRole('group', { name: 'Background Detail' });
      await detail.getByRole('button', { name: 'Simple' }).click();
      await expect.poll(() => asked.some((url) => url.includes('everything-small.webm'))).toBe(true);
    });
  });
});

test.describe('without a background', () => {
  test.use({ choices: { back: 'none' }, gpu: true });
  test('names the GPU of this device, and tells the server', async ({ lounge }) => {
    await lounge.openSettings();
    await expect(label(lounge)).toContainText('Available on this device');
    await expect(badge(lounge)).toHaveText('Hardware Acceleration: Available');
    await expect(label(lounge)).toContainText('WebGL 2 is rendered by the GPU: AMD Radeon RX 9070 XT.');
    await expect.poll(async () => ((await last(ADMIN)) || {}).Renderer).toBe(GPU);
  });
});

test.describe('where finding out holds up the page', () => {
  test.use({ choices: { back: 'none' }, gpu: true });
  test('the settings stay open', async ({ lounge, page }) => {
    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        const until = performance.now() + (kind === 'webgl2' ? 1500 : 0);
        while (performance.now() < until) Math.random();
        return getContext.call(this, kind, ...options);
      };
    });
    await lounge.openSettings();
    await expect(lounge.root.locator('.bar h1')).toHaveText('Lounge settings');
    // Back still leaves them.
    await page.goBack();
    await expect(lounge.root.locator('.l-card')).toHaveCount(0);
    await expect(page.locator('html.lounge-on')).toBeAttached();
  });
});

test('an administrator sees what the last connected device of someone else has', async ({ browser, lounge }) => {
  const context = await browser.newContext({ storageState: signedIn(VIEWER) }),
    page = await context.newPage();
  await withGpu(page);
  await page.goto('/web/#/home');
  await expect.poll(async () => ((await last(VIEWER)) || {}).Accelerated, { timeout: 30000 }).toBe(true);
  await context.close();
  await lounge.openSettings();
  await expect(label(lounge)).toContainText('Not available on this device');
  await lounge.root.getByRole('group', { name: 'Change Settings For...' }).getByText(VIEWER.name).click();
  await expect(label(lounge)).toContainText('Available on the last connected device of ' + VIEWER.name);
  await expect(label(lounge)).toContainText('AMD Radeon RX 9070 XT');
  await expect(badge(lounge)).toHaveText('Hardware Acceleration: Available');
  await expect(label(lounge)).toContainText('Jellyfin Web on ');
  // Their device can show what this one cannot.
  const back = lounge.root.getByRole('group', { name: 'Background', exact: true });
  await expect(back.getByRole('button', { name: 'Picture of the day' })).toBeEnabled();
});
