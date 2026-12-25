// What buttons, sliders and scroll bars look and feel like.
import { big } from '../../support/big.js';
import { expect, test } from '../../support/page.js';

// Playwright hides scroll bars unless told otherwise.
test.use({
  choices: { view: 'Flow' },
  viewport: { width: 1280, height: 720 },
  launchOptions: { executablePath: process.env.CHROMIUM || undefined, ignoreDefaultArgs: ['--hide-scrollbars'] },
});

test('shows every scroll bar at the same size', async ({ page, lounge }) => {
  await big(page);
  await lounge.open();
  // The first thing inside that can be scrolled up and down, and how much room its scroll bar takes.
  const bar = (where) =>
    lounge.root
      .locator(where)
      .first()
      .evaluate((from) => {
        const el = [from, ...from.querySelectorAll('*')].find(
          (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY),
        );
        return el && Math.round(el.offsetWidth - el.clientWidth - 2 * parseFloat(getComputedStyle(el).borderLeftWidth));
      });
  expect(await bar('.side'), 'in the menu').toBe(26);
  await lounge.root.getByRole('button', { name: 'More ways to sort' }).click();
  await expect(lounge.root.locator('.menu')).toBeVisible();
  expect(await bar('.menu'), 'in the sorting list').toBe(26);
  await page.keyboard.press('Escape');
  await lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Grid', exact: true }).click();
  await expect(lounge.root.locator('.scroll .tile').first()).toBeVisible();
  expect(await bar('.main'), 'in the grid').toBe(26);
});

test('has a slider that answers when it is pointed at, held and moved', async ({ page, lounge }) => {
  await big(page);
  await lounge.open();
  const slider = lounge.root.getByRole('slider', { name: 'Jump through titles' });
  await expect(slider).toBeVisible();
  await page.evaluate(() => {
    window.heard = [];
    for (const name of ['tap', 'step']) window.LoungeSounds[name] = () => window.heard.push(name);
  });
  const box = await slider.boundingBox();
  const x = box.x + 27,
    y = box.y + box.height / 2;
  const clip = { x: x - 27, y: y - 24, width: 70, height: 48 };
  const look = async () => (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
  // A slow computer draws it a little later.
  const changed = async (what, was) => {
    await expect.poll(look, { message: what }).not.toBe(was);
    return look();
  };
  await page.mouse.move(x, y - 120);
  await expect(page.locator('#lounge-cover')).toHaveCount(0);
  const nothing = (await page.screenshot({ clip: { ...clip, y: y - 120 } })).toString('base64');
  const alone = await changed('drawn', nothing);
  await page.mouse.move(x, y);
  const pointed = await changed('pointed at', alone);
  await page.mouse.down();
  await changed('held', pointed);
  expect(await page.evaluate(() => window.heard)).toEqual(['tap']);
  await page.mouse.move(x + 200, y, { steps: 5 });
  await expect(slider).not.toHaveValue('0');
  expect(await page.evaluate(() => window.heard.includes('step'))).toBe(true);
  await page.mouse.up();
  expect(await page.evaluate(() => window.heard.filter((name) => name === 'tap').length)).toBeGreaterThan(1);
});

test('shows buttons lighter than what holds information', async ({ lounge }) => {
  await lounge.open();
  const edge = (where) => lounge.css(where, 'box-shadow');
  const button = await edge('.cap .acts .second');
  const holder = await edge('.cap .l-info');
  // The bright upper edge and the shadow under it are what makes something look raised.
  expect(button).toMatch(/rgba\(255, 255, 255, 0\.5\) 0px 1\.5px 0px 0px inset/);
  expect(holder).not.toMatch(/255, 255, 255/);
  expect(await lounge.css('.cap .acts .second', 'background-image')).toContain('gradient');
  expect(await lounge.css('.cap .l-info', 'background-image')).toBe('none');
});
