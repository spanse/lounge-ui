// Opens Lounge and chooses themes, as someone at the screen would.
import { expect, test as base } from '@playwright/test';
import { unwatched } from './library.js';
import { ADMIN, VIEWER, call, signIn } from './server.js';

export const test = base.extend({
  // What the account has chosen before the test, on top of the usual.
  choices: [{}, { option: true }],
  // Whether the moving background is shown. Without a graphics card it keeps the processor busy, and everything else waits
  // for it. So only the tests that are about it, or about what is in front of it, have it.
  moving: [false, { option: true }],
  // Whether the browser says that a GPU renders WebGL 2.
  gpu: [false, { option: true }],
  // Every test starts with the default theme and nothing watched, and fails if the page reports an error.
  lounge: async ({ page, choices, moving, gpu }, use) => {
    for (const who of [ADMIN, VIEWER]) {
      const { token, id } = await signIn(who);
      const usual = {
        theme: 'default',
        looks: {},
        view: 'Flow',
        back: 'film',
        sound: 'Off',
        motion: 'Reduced',
        clips: true,
        subjects: [],
        mode: 'normal',
        // Lounge starts with this on. The tests click faster than people do.
        single: false,
        wait: 500,
        stations: 'mix',
        tuned: [],
        ...choices,
      };
      await call('/Lounge/Settings/' + id, { token, method: 'POST', body: usual });
    }
    await unwatched();
    // There is no graphics card here, and Lounge would leave its moving background out.
    if (moving) await page.addInitScript(() => (window.LoungeTankAnyway = true));
    if (gpu) await withGpu(page);
    const errors = [];
    // This one comes from Jellyfin's own page, when it is left while it is still being made.
    page.on('pageerror', (e) => /scrollHandler is not a function/.test(e.message) || errors.push(e.message));
    page.on('console', (m) => m.text().startsWith('Lounge') && errors.push(m.text()));
    await use(new Lounge(page, errors));
    const said = errors.slice();
    // What the page still asks for when a test ends is no mistake.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    expect(said, 'reported by the page').toEqual([]);
  },
});
export { expect };

// The page of a title always has a scroll bar on a computer, but the browser of the tests hides it. So its width is taken away.
export const withBar = (page) => page.addStyleTag({ content: '#lounge .title { border-right: 26px solid transparent; }' });

// The page only hears of it when it draws the next time, and puts some things in place by that.
export const resize = async (page, width, height = 800) => {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};

// What each view shows of a title.
export const VIEWS = { Flow: '.slide .poster', List: '.line', Bookshelf: '.l-case', Grid: '.tile' };
// What a button has over it or under it, of all that is on a page with a list. Everything has a space of its own, so that is nothing.
export const inTheWay = (button) =>
  button.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
      rest = '.bar button, .bar h1, .l-top-bar, .l-tabbar, .poster, .arrow, .tile, .line, .l-heads, .l-case, .l-desk h2, .cap h2, .msg';
    return Array.from(el.closest('#lounge').querySelectorAll(rest))
      .filter((one) => {
        const b = one.getBoundingClientRect();
        return b.width > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
      })
      .map((one) => one.className + ' ' + one.textContent.slice(0, 20))
      .concat(el.contains(on) ? [] : ['covered by ' + (on && on.className)]);
  });

// There is no GPU here, so the browser is made to say that it has one.
export const GPU = 'ANGLE (AMD, AMD Radeon RX 9070 XT (0x00007550) Direct3D11 vs_5_0 ps_5_0, D3D11)';
export const withGpu = (page) =>
  page.addInitScript((name) => {
    const { getContext } = HTMLCanvasElement.prototype,
      { getParameter } = WebGL2RenderingContext.prototype;
    // A worker would still get the real name, so Lounge is left to ask on the page.
    delete window.OffscreenCanvas;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      return getContext.call(this, kind, options && { ...options, failIfMajorPerformanceCaveat: false });
    };
    WebGL2RenderingContext.prototype.getParameter = function (what) {
      return what === 0x9246 ? name : getParameter.call(this, what);
    };
  }, GPU);

class Lounge {
  constructor(page, errors) {
    this.page = page;
    this.errors = errors;
    this.root = page.locator('#lounge');
  }
  async open() {
    await this.page.goto('/web/#/home');
    await expect(this.root.locator('.bar h1, .l-phone').first()).toBeAttached({ timeout: 30000 });
  }
  // Opens the home page where Lounge should not be shown, once the server has said who may see it.
  async stayAway() {
    const asked = this.page.waitForResponse((r) => r.url().endsWith('/Lounge/Me'));
    await this.page.goto('/web/#/home');
    await (await asked).finished();
    await expect(this.page.locator('.homePage:not(.hide)').first()).toBeAttached({ timeout: 30000 });
    await this.page.evaluate(() => new Promise((done) => requestIdleCallback(done)));
    expect(await this.page.evaluate(() => window.LoungeHere())).toBe(false);
    await expect(this.page.locator('html.lounge-on, #lounge, #lounge-cover, script[src*="lounge.js"]')).toHaveCount(0);
  }
  // Through the entry that Lounge adds to Jellyfin's own settings.
  async openSettings() {
    await this.open();
    await this.page.evaluate(() => (location.hash = '#/mypreferencesmenu'));
    await this.page
      .locator('a:visible', { hasText: /Lounge\s*$/ })
      .last()
      .click();
    await expect(this.root.locator('.l-card b').first()).toBeVisible();
    // What can be chosen depends on the answer.
    await expect(this.root.getByRole('status', { name: 'Hardware Acceleration' })).not.toContainText('Checking', { timeout: 30000 });
  }
  // Four minutes without input, after which only the background is shown.
  async leaveAlone() {
    await this.page.evaluate(() => {
      const now = Date.now.bind(Date);
      Date.now = () => now() + 241000;
    });
    await expect(this.root.locator('.placard')).toBeVisible();
  }
  // A row of the menu on the left, such as Films or a genre.
  row(name) {
    return this.root.locator('.side .row', { hasText: name }).first();
  }
  // Every title that is listed, in the Grid and List views.
  titles() {
    return this.root.locator('.scroll .tile .t, .scroll .line .t');
  }
  // Opens a title's own page from the list.
  async openTitle(name) {
    await this.root.locator('.tile, .line', { hasText: name }).first().click();
    await expect(this.root.locator('.title .panel h1, .title .panel .l-title, .title .panel').first()).toContainText(name);
  }
  card(name) {
    return this.root.locator('.l-card', { hasText: name });
  }
  async choose(name) {
    await this.card(name).click();
    await expect(this.card(name)).toHaveAttribute('aria-pressed', 'true');
    await expect(this.root.locator('.l-card.busy')).toHaveCount(0);
  }
  css(selector, property) {
    return this.root
      .locator(selector)
      .first()
      .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);
  }
}
