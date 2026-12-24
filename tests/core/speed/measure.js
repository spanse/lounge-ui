// What a test needs to see how much work the page does.
import { expect, test as base } from '../../support/page.js';
import { big } from '../../support/big.js';

export const test = base.extend({
  // Everything moves as it does for someone who has changed no settings. Without a graphics card, the moving background would
  // hide how much work the page itself does, so it is only on where it is the subject.
  choices: { motion: 'Full', view: 'Flow', back: 'none' },
  // Whether the library is made up. Playwright keeps nothing between visits then, and nothing in it can be played.
  large: [true, { option: true }],
  meter: async ({ page, lounge, large }, use) => {
    await page.addInitScript(count);
    if (large) await big(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const meter = new Meter(page, lounge, cdp);
    await use(meter);
    console.log(meter.lines.join('\n'));
  },
});
export { expect };

// How long the sum in slower() takes on the computer that the limits were set on.
const USUAL = 45;
let factor = 0;

// Runs in the page before anything else. Counts what the graphics card is asked to do, and what holds up a frame.
function count() {
  const seen = (window.seen = { draws: 0, uploads: 0, textures: 0, frames: 0, work: 0, slowest: 0, long: [], moved: {}, gaps: [] });
  const gl = WebGL2RenderingContext.prototype,
    also = (name, then) => {
      const real = gl[name];
      gl[name] = function (...all) {
        then();
        return real.apply(this, all);
      };
    };
  also('drawArrays', () => seen.draws++);
  also('drawArraysInstanced', () => seen.draws++);
  also('texImage2D', () => seen.uploads++);
  also('createTexture', () => seen.textures++);
  also('deleteTexture', () => seen.textures--);
  const real = window.requestAnimationFrame;
  window.requestAnimationFrame = (work) =>
    real((now) => {
      const began = performance.now();
      seen.frames++;
      try {
        work(now);
      } finally {
        const took = performance.now() - began;
        seen.work += took;
        seen.slowest = Math.max(seen.slowest, took);
      }
    });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => seen.long.push(e.duration))).observe({ type: 'longtask', buffered: true });
  // What moves, and by which properties.
  window.watchMoves = () => {
    let last = 0;
    const look = (now) => {
      if (last) seen.gaps.push(now - last);
      last = now;
      for (const a of document.getAnimations())
        if (a.effect && a.effect.target && a.effect.target.closest('#lounge'))
          for (const k of a.effect.getKeyframes())
            for (const p of Object.keys(k))
              if (!['offset', 'computedOffset', 'easing', 'composite'].includes(p)) seen.moved[p] = a.effect.target.getAttribute('class');
      real(look);
    };
    real(look);
  };
}

class Meter {
  constructor(page, lounge, cdp) {
    Object.assign(this, { page, lounge, cdp, lines: [] });
  }
  /** Opens Lounge, and waits until it has nothing left to do. */
  async open() {
    await this.lounge.open();
    await expect(this.lounge.root.locator('.cap h2, .scroll .tile, .scroll .line, .l-desk h2').first()).toBeVisible();
    await this.rest();
    await this.slower();
  }
  async rest() {
    await this.page.waitForLoadState('networkidle');
    await expect.poll(async () => (await this.during(() => this.wait(300))).script, { timeout: 20000 }).toBeLessThan(30);
  }
  wait(ms) {
    return this.page.evaluate((ms) => new Promise((done) => setTimeout(done, ms)), ms);
  }
  /** How much slower this computer is than the one the limits were set on. Never less than 1. */
  async slower() {
    if (!factor) {
      const took = await this.page.evaluate(() => {
        const once = () => {
          const began = performance.now(),
            all = new Map();
          for (let i = 0; i < 2e5; i++) all.set('k' + (i % 5000), (all.get('k' + ((i * 7) % 5000)) || 0) + i);
          return performance.now() - began;
        };
        return [once(), once(), once(), once(), once()].sort((a, b) => a - b)[2];
      });
      factor = Math.max(1, took / USUAL);
      this.lines.push(`    this computer: ${took.toFixed(0)} ms for the sum, limits in ms are multiplied by ${factor.toFixed(2)}`);
    }
    return factor;
  }
  /** Fails if a number is above its limit, and lists it either way. */
  limit(what, value, most, unit = '') {
    this.lines.push(`    ${what}: ${+value.toFixed(2)} of ${+most.toFixed(2)} ${unit}`.trimEnd());
    expect.soft(value, what).toBeLessThanOrEqual(most);
  }
  /** The same for a time, which depends on the computer. */
  async time(what, value, most) {
    this.limit(what, value, most * (await this.slower()), 'ms');
  }
  async now() {
    const { metrics } = await this.cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const seen = await this.page.evaluate(() => ({ ...window.seen, long: window.seen.long.slice() }));
    return { ...m, ...seen };
  }
  /** What the page does while something happens. Times are in milliseconds. */
  async during(act) {
    await this.page.evaluate(() => {
      window.seen.long.length = 0;
      window.seen.slowest = 0;
      window.seen.gaps.length = 0;
    });
    const a = await this.now();
    await act();
    const b = await this.now(),
      ms = (k) => Math.round((b[k] - a[k]) * 1000),
      n = (k) => b[k] - a[k];
    return {
      time: ms('Timestamp'),
      busy: ms('TaskDuration'),
      script: ms('ScriptDuration'),
      layout: ms('LayoutDuration'),
      style: ms('RecalcStyleDuration'),
      layouts: n('LayoutCount'),
      styles: n('RecalcStyleCount'),
      frames: n('frames'),
      work: Math.round(n('work')),
      slowest: Math.round(b.slowest),
      longest: Math.round(Math.max(0, ...b.long)),
      long: b.long.length,
      draws: n('draws'),
      uploads: n('uploads'),
      gaps: b.gaps,
      own: ms('ScriptDuration') + ms('LayoutDuration') + ms('RecalcStyleDuration'),
    };
  }
  /** What the page still holds on to, once that stays the same and everything unused was thrown away. */
  async kept(before) {
    for (let i = 0; i < 3; i++) await this.cdp.send('HeapProfiler.collectGarbage');
    const { JSHeapUsedSize, Nodes, JSEventListeners, textures } = await this.now();
    if (Nodes !== before) {
      await this.wait(1000);
      return this.kept(Nodes);
    }
    return { heap: Math.round(JSHeapUsedSize / 1e5) / 10, nodes: Nodes, listeners: JSEventListeners, textures };
  }
}
