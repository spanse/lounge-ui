// What Lounge's settings say about hardware acceleration, on this device and on someone else's last one.
import { ADMIN, VIEWER, call, signIn } from '../../../support/server.js';
import { expect, test } from '../../../support/page.js';

// There is no GPU here, so the browser is made to say that it has one.
const GPU = 'ANGLE (AMD, AMD Radeon RX 9070 XT (0x00007550) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const withGpu = (page) =>
  page.addInitScript((name) => {
    const { getContext } = HTMLCanvasElement.prototype,
      { getParameter } = WebGL2RenderingContext.prototype;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      return getContext.call(this, kind, options && { ...options, failIfMajorPerformanceCaveat: false });
    };
    WebGL2RenderingContext.prototype.getParameter = function (what) {
      return what === 0x9246 ? name : getParameter.call(this, what);
    };
  }, GPU);
const label = (lounge) => lounge.root.getByRole('status', { name: 'Hardware Acceleration' });
const last = async (who) => {
  const { token, id } = await signIn(who);
  return (await call('/Lounge/Settings/' + id, { token })).data.Device;
};

test.use({ moving: false });

test('says that this device has none, and offers only backgrounds that do not move', async ({ lounge }) => {
  await lounge.openSettings();
  await expect(label(lounge)).toContainText('Not available on this device');
  // The artwork of the title takes the place of the theme's background, and its colours those of the theme's.
  await expect(lounge.root.locator('.app.back-art')).toBeVisible();
  const back = lounge.root.getByRole('group', { name: 'Background', exact: true });
  await expect(back.getByRole('button', { name: 'Picture of the day' })).toBeDisabled();
  await expect(back.getByRole('button', { name: 'No background' })).toBeEnabled();
  await expect.poll(async () => ((await last(ADMIN)) || {}).Accelerated).toBe(false);
});

test.describe('without a background', () => {
  test.use({ choices: { back: 'none' } });
  test('names the GPU of this device, and tells the server', async ({ lounge, page }) => {
    await withGpu(page);
    await lounge.openSettings();
    await expect(label(lounge)).toContainText('Available on this device');
    await expect(label(lounge)).toContainText('WebGL 2 is rendered by the GPU: AMD Radeon RX 9070 XT.');
    await expect.poll(async () => ((await last(ADMIN)) || {}).Renderer).toBe(GPU);
  });
});

test('an administrator sees what the last connected device of someone else has', async ({ browser, lounge }) => {
  const context = await browser.newContext({ storageState: `.auth/${VIEWER.name}.json` }),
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
  await expect(label(lounge)).toContainText('Jellyfin Web on ');
  // Their device can show what this one cannot.
  const back = lounge.root.getByRole('group', { name: 'Background', exact: true });
  await expect(back.getByRole('button', { name: 'Picture of the day' })).toBeEnabled();
});
