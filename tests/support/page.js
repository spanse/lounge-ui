// Opens Lounge and chooses themes, as someone at the screen would.
import { expect, test as base } from '@playwright/test';
import { ADMIN, VIEWER, call, signIn } from './server.js';

export const test = base.extend({
  // What the account has chosen before the test, on top of the usual.
  choices: [{}, { option: true }],
  // Every test starts with the default theme, and fails if the page reports an error.
  lounge: async ({ page, choices }, use) => {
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
        ...choices,
      };
      await call('/Lounge/Settings/' + id, { token, method: 'POST', body: usual });
    }
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.text().startsWith('Lounge') && errors.push(m.text()));
    await use(new Lounge(page, errors));
    expect(errors, 'reported by the page').toEqual([]);
  },
});
export { expect };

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
  // Through the entry that Lounge adds to Jellyfin's own settings.
  async openSettings() {
    await this.open();
    await this.page.evaluate(() => (location.hash = '#/mypreferencesmenu'));
    await this.page
      .locator('a:visible', { hasText: /Lounge\s*$/ })
      .last()
      .click();
    await expect(this.root.locator('.l-card b').first()).toBeVisible();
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
