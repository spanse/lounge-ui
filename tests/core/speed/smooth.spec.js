// Movement without stutter: how much the page has to do for each step, what it moves, and how often a frame is late.
import { devices } from '@playwright/test';
import { expect, test } from './measure.js';

// These the graphics card can do by itself, or they only paint. Anything else makes the browser work out the page again.
const LIGHT = ['transform', 'opacity', 'visibility', 'color', 'backgroundColor', 'boxShadow', 'clipPath', 'filter'];
const view = (lounge, name) => lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });

// own: script, layout and styles in ms, for the whole movement. layouts: how often the page is worked out.
async function smooth(meter, name, act, { own, layouts, hold = 100 }) {
  const did = await meter.during(act),
    slow = did.gaps.filter((g) => g > 34).length;
  await meter.time(name + ', work', did.own, own);
  await meter.time(name + ', longest hold-up', did.longest, hold);
  meter.limit(name + ', layouts', did.layouts, layouts);
  // GitHub's computers draw the page with a processor that is busy with everything else, so there this is only listed.
  const most = process.env.CI ? 1 : 0.12 * (await meter.slower());
  meter.limit(name + ', share of late frames', slow / Math.max(1, did.gaps.length), most);
}

test.beforeEach(async ({ meter, page }) => {
  await meter.open();
  await page.evaluate(() => window.watchMoves());
});
test.afterEach(async ({ page }) => {
  const moved = await page.evaluate(() => window.seen.moved);
  expect(Object.keys(moved).length, 'something moved').toBeGreaterThan(0);
  expect(
    Object.entries(moved).filter(([p]) => !LIGHT.includes(p)),
    'moves the page around it',
  ).toEqual([]);
});

test('Flow turns', async ({ meter, page, lounge }) => {
  const before = await lounge.root.locator('.cap h2').textContent();
  await page.mouse.move(700, 300);
  await smooth(
    meter,
    'turning',
    async () => {
      for (let i = 0; i < 20; i++) {
        await page.mouse.wheel(0, 100);
        await meter.wait(60);
      }
      await meter.wait(1200);
    },
    { own: 450, layouts: 60 },
  );
  await expect(lounge.root.locator('.cap h2')).not.toHaveText(before);
});

test.describe('with hardware acceleration', () => {
  test.use({ gpu: true });
  test('the compositor turns Flow, always onwards', async ({ meter, page, lounge }) => {
    const title = lounge.root.locator('.cap h2'),
      turn = async (times, way) => {
        for (let i = 0; i < times; i++) {
          await page.mouse.wheel(0, way * 100);
          await meter.wait(60);
        }
        await meter.wait(1500);
      };
    await page.mouse.move(700, 300);
    await expect.poll(() => page.evaluate(() => !!window.LoungeTank.known)).toBe(true);
    // The first turn shows that this computer keeps up. After that the page leaves the movement to the compositor.
    await turn(10, 1);
    await page.evaluate(() => {
      const cards = () =>
        Array.from(document.querySelectorAll('#lounge .flow .slide')).filter((c) => getComputedStyle(c).transform !== 'none');
      window.trail = { back: 0, planned: 0, frames: 0, order: true };
      let last = new Map();
      const look = () => {
        const now = new Map(cards().map((c) => [c.dataset.id, new DOMMatrix(getComputedStyle(c).transform).m41]));
        for (const [id, x] of now) if (last.has(id)) window.trail.back = Math.max(window.trail.back, x - last.get(id));
        const xs = [...now.values()];
        if (xs.some((x, i) => i && x <= xs[i - 1])) window.trail.order = false;
        window.trail.frames++;
        if (
          cards()[0]
            .getAnimations()
            .some((a) => !a.animationName)
        )
          window.trail.planned++;
        last = now;
        setTimeout(look, 8);
      };
      look();
    });
    const before = await title.textContent(),
      did = await meter.during(() => turn(12, 1)),
      trail = await page.evaluate(() => ({ ...window.trail }));
    meter.limit('frames that the page moved itself', did.frames, 6);
    meter.limit('pixels that a card ever went back', trail.back, 1.5);
    expect(trail.order, 'the cards keep their order').toBe(true);
    expect(trail.planned, 'the compositor had the cards').toBeGreaterThan(20);
    await expect(title).not.toHaveText(before);
    // At rest the cards are where their titles say, with nothing left of the way.
    const rest = await lounge.root.locator('.flow').evaluate((row) => {
      const at = Array.from(row.children, (c) => Math.abs(new DOMMatrix(getComputedStyle(c).transform).m41)),
        n = at.indexOf(Math.min(...at));
      return {
        off: at[n],
        name: row.children[n].getAttribute('aria-label'),
        left: row.children[n].getAnimations().filter((a) => !a.animationName).length,
      };
    });
    expect(rest).toEqual({ off: 0, name: await title.textContent(), left: 0 });
  });
});

test('goes from view to view', async ({ meter, lounge }) => {
  for (const name of ['Grid', 'List', 'Bookshelf', 'Flow']) {
    await smooth(
      meter,
      name,
      async () => {
        await view(lounge, name).click();
        await expect(view(lounge, name)).toHaveAttribute('aria-pressed', 'true');
        await meter.wait(1200);
      },
      { own: 350, layouts: 45 },
    );
  }
});

test.describe('in the grid', () => {
  test.use({ choices: { motion: 'Full', view: 'Grid', back: 'none' } });

  test('scrolls', async ({ meter, page, lounge }) => {
    const pane = lounge.root.locator('.scroll');
    await page.mouse.move(700, 400);
    await smooth(
      meter,
      'scrolling',
      async () => {
        for (let i = 0; i < 40; i++) {
          await page.mouse.wheel(0, 400);
          await meter.wait(40);
        }
        await meter.wait(400);
      },
      { own: 600, layouts: 150 },
    );
    expect(await pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(8000);
    // Titles are added as they are needed, never all of them.
    meter.limit('titles drawn', await lounge.root.locator('.tile').count(), 700);
  });

  test('jumps to the last letter', async ({ meter, lounge }) => {
    await smooth(
      meter,
      'jumping',
      async () => {
        await lounge.root.getByRole('group', { name: 'Jump to a letter' }).getByRole('button', { name: 'Z', exact: true }).click();
        await expect(lounge.titles().last()).toBeAttached();
        await meter.wait(1500);
      },
      // Every title before the letter is drawn as well, so this is the one thing that holds up the page for longer.
      { own: 800, layouts: 45, hold: 1000 },
    );
  });

  test('opens a title, and goes back', async ({ meter, page, lounge }) => {
    await smooth(
      meter,
      'opening',
      async () => {
        await lounge.root.locator('.tile').nth(3).click();
        await expect(lounge.root.locator('.title .panel')).toBeVisible();
        await meter.wait(1200);
      },
      { own: 300, layouts: 45 },
    );
    await smooth(
      meter,
      'back',
      async () => {
        await page.keyboard.press('Escape');
        await expect(lounge.root.locator('.title')).toHaveCount(0);
        await meter.wait(1000);
      },
      { own: 300, layouts: 35 },
    );
  });

  test('sorts and searches', async ({ meter, page, lounge }) => {
    await smooth(
      meter,
      'sorting',
      async () => {
        await lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'Year' }).click();
        await meter.wait(1200);
      },
      { own: 300, layouts: 35 },
    );
    await page.keyboard.press('Control+f');
    await smooth(
      meter,
      'typing 9 letters',
      async () => {
        await page.keyboard.type('number 77', { delay: 60 });
        await meter.wait(500);
      },
      { own: 500, layouts: 70 },
    );
  });
});

for (const name of ['List', 'Bookshelf', 'Flow'])
  test.describe('in ' + name, () => {
    test.use({ choices: { motion: 'Full', view: name, back: 'none' } });

    test('sorts in ' + name, async ({ meter, lounge }) => {
      await smooth(
        meter,
        'sorting',
        async () => {
          await lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'Year' }).click();
          await meter.wait(1200);
        },
        { own: 300, layouts: 35 },
      );
    });
  });

test.describe('on a phone, four times slower than this computer', () => {
  const { userAgent, viewport, isMobile, hasTouch } = devices['Pixel 5'];
  test.use({ userAgent, viewport, isMobile, hasTouch, choices: { motion: 'Full', 'phone-view': 'Grid', back: 'none' } });

  test('goes from page to page', async ({ meter, lounge }) => {
    await meter.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const steps = {
      'another part': () => lounge.root.locator('.l-tabbar button', { hasText: 'Films' }).tap(),
      opening: () => lounge.root.locator('.tile').nth(1).tap(),
      back: () => lounge.root.getByRole('button', { name: 'Back', exact: true }).tap(),
      menu: () => lounge.root.locator('.l-tabbar button', { hasText: 'Menu' }).tap(),
    };
    for (const [name, step] of Object.entries(steps))
      await smooth(
        meter,
        name,
        async () => {
          await step();
          await meter.wait(1500);
        },
        { own: 900, layouts: 60, hold: 450 },
      );
  });
});
