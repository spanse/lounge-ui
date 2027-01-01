// Finding something: the menu, the four views, sorting, search, the keyboard, and the way back.
import { ADMIN, VIEWER, must, signIn, signedIn } from '../../support/server.js';
import { big } from '../../support/big.js';
import { expect, test } from '../../support/page.js';
import { change, library } from '../../support/library.js';

const ALL = ['Amber (2020)', 'Cobalt (2021)', 'Moss (2022)', 'Slate'];
// Not the copy of the page that is leaving, which is in the wings.
const heading = (lounge) => lounge.root.locator('.bar h1:not(.wings *)');
const sort = (lounge, name) => lounge.root.getByRole('group', { name: 'Sort' }).getByRole('button', { name });
const view = (lounge, name) => lounge.root.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });

test.describe('in the grid', () => {
  test.use({ choices: { view: 'Grid' } });

  test('counts and lists each part of the library', async ({ lounge }) => {
    const { find } = await library();
    await change(find('Cobalt'), { IsFavorite: true });
    await change(find('Moss'), { PlaybackPositionTicks: 100e7 });
    await lounge.open();
    for (const [name, titles] of [
      ['Everything', ALL],
      ['Continue watching', ['Moss (2022)']],
      ['Films', ALL.slice(0, 3)],
      ['Series', ['Slate']],
      ['Favourites', ['Cobalt (2021)']],
    ]) {
      await lounge.row(name).click();
      await expect(heading(lounge)).toHaveText(name);
      await expect(lounge.titles()).toHaveText(titles);
      await expect(lounge.row(name).locator('.n')).toHaveText(String(titles.length));
      await expect(lounge.row(name)).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('opens on what was being watched', async ({ lounge }) => {
    await change((await library()).find('Moss'), { PlaybackPositionTicks: 100e7 });
    await lounge.open();
    await expect(heading(lounge)).toHaveText('Continue watching');
  });

  test('sorts, turns the order round, and remembers it', async ({ lounge, page }) => {
    await lounge.open();
    await expect(lounge.titles()).toHaveText(ALL);
    await sort(lounge, 'A to Z').click();
    await expect(lounge.titles()).toHaveText([...ALL].reverse());
    await sort(lounge, 'Year').click();
    await expect(sort(lounge, 'Year')).toHaveAttribute('aria-pressed', 'true');
    await sort(lounge, 'More ways to sort').click();
    await lounge.root.getByRole('button', { name: 'Length', exact: true }).click();
    await expect(lounge.titles().first()).toHaveText('Moss (2022)');
    await expect(lounge.root.locator('.bar .n')).toHaveText('4 titles, by length');
    await page.reload();
    await expect(lounge.titles().first()).toHaveText('Moss (2022)', { timeout: 30000 });
  });

  test('narrows by library', async ({ lounge }) => {
    await lounge.open();
    const films = lounge.root.getByRole('checkbox', { name: 'Films' });
    await films.click();
    await expect(films).toHaveAttribute('aria-checked', 'true');
    await expect(lounge.titles()).toHaveText(ALL.slice(0, 3));
    await lounge.root.getByRole('button', { name: 'Show all' }).click();
    await expect(lounge.titles()).toHaveText(ALL);
  });

  test('searches as it is typed, and clears with Back', async ({ lounge, page }) => {
    await lounge.open();
    await page.keyboard.press('Control+f');
    await expect(lounge.root.locator('#lounge-search')).toBeFocused();
    await page.keyboard.type('mos');
    await expect(lounge.titles()).toHaveText(['Moss (2022)']);
    await expect(heading(lounge)).toHaveText('Results');
    await lounge.root.locator('#lounge-search').fill('nothing like this');
    await expect(lounge.root.locator('.msg')).toContainText('No films or series match.');
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(lounge.root.locator('#lounge-search')).toHaveValue('');
    await expect(lounge.titles()).toHaveText(ALL);
    await expect(lounge.root.getByRole('button', { name: 'Back', exact: true })).toBeDisabled();
  });

  test('goes back with the browser, with Escape and with its own button', async ({ lounge, page }) => {
    await lounge.open();
    for (const back of [
      () => page.goBack(),
      () => page.keyboard.press('Escape'),
      () => lounge.root.getByRole('button', { name: 'Back', exact: true }).click(),
    ]) {
      await lounge.openTitle('Amber');
      await expect(lounge.root.locator('.leaving')).toHaveCount(0);
      await back();
      await expect(lounge.root.locator('.title')).toHaveCount(0);
      await expect(lounge.titles()).toHaveText(ALL);
      await expect(page.locator('html.lounge-on')).toBeAttached();
    }
  });

  test('opens a collection, and leaves it again', async ({ lounge }) => {
    const { token, user, find } = await library(),
      { Id } = await must(`/Collections?name=Colours&ids=${find('Moss').Id},${find('Amber').Id}`, { token, method: 'POST' });
    try {
      // The server says that it is made a little before it knows what is in it.
      const inside = () => must(`/Items?userId=${user}&parentId=${Id}`, { token });
      await expect.poll(async () => (await inside()).Items.length).toBe(2);
      await lounge.open();
      await lounge.row('Collections').click();
      await expect(lounge.titles()).toHaveText(['Colours']);
      await lounge.root.locator('.tile', { hasText: 'Colours' }).click();
      await expect(heading(lounge)).toHaveText('Colours');
      await expect(lounge.titles()).toHaveCount(2);
      await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(lounge.titles()).toHaveText(['Colours']);
    } finally {
      const { token: again } = await signIn(ADMIN);
      await must('/Items/' + Id, { token: again, method: 'DELETE' });
    }
  });

  test('asks before it leaves for Jellyfin’s settings', async ({ lounge, page }) => {
    await lounge.open();
    const settings = lounge.root.getByRole('button', { name: 'Settings', exact: true }),
      ask = lounge.root.getByRole('alertdialog');
    await settings.click();
    await expect(ask).toContainText('nothing to watch in here');
    await expect(ask.getByRole('button', { name: 'Stay here' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(ask).toHaveCount(0);
    await settings.click();
    await ask.getByRole('button', { name: 'Jellyfin settings' }).click();
    await expect(page).toHaveURL(/#\/mypreferencesmenu/);
    await expect(page.locator('html.lounge-on')).toHaveCount(0);
  });

  test('opens its own settings at once, and goes back to where it was', async ({ lounge }) => {
    await lounge.open();
    await lounge.openTitle('Moss');
    await lounge.root.getByRole('button', { name: 'Settings', exact: true }).click();
    await lounge.root.getByRole('alertdialog').getByRole('button', { name: 'Lounge settings' }).click();
    await expect(lounge.root.locator('.bar h1')).toHaveText('Lounge settings');
    await lounge.root.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
  });
});

test.describe('in a large library', () => {
  test.beforeEach(({ page }) => big(page));
  const letters = (lounge) => lounge.root.getByRole('group', { name: 'Jump to a letter' });
  const current = (lounge) => letters(lounge).locator('[aria-current]');

  for (const name of ['Grid', 'List'])
    test.describe('in ' + name, () => {
      test.use({ choices: { view: name } });
      test('goes to a letter, and shows which one is there', async ({ lounge, page }) => {
        await lounge.open();
        await expect(current(lounge)).toHaveText('A');
        await letters(lounge).getByRole('button', { name: 'R', exact: true }).click();
        await expect(current(lounge)).toHaveText('R');
        const first = lounge
          .titles()
          .filter({ hasText: /^R title/ })
          .first();
        await expect(first).toBeInViewport();
        await expect(
          lounge
            .titles()
            .filter({ hasText: /^A title/ })
            .first(),
        ).not.toBeInViewport();
        await page.mouse.move(600, 400);
        // Going to the letter may not be over yet on a slow computer, and goes on after the wheel then.
        await expect(async () => {
          await page.mouse.wheel(0, -300000);
          await expect(current(lounge)).toHaveText('A', { timeout: 2000 });
        }).toPass({ timeout: 20000 });
        await sort(lounge, 'Year').click();
        await expect(letters(lounge)).toHaveCount(0);
      });
    });

  test('goes along the letters while the mouse is held down', async ({ lounge, page }) => {
    await lounge.open();
    const box = (name) => letters(lounge).getByRole('button', { name, exact: true }).boundingBox();
    const from = await box('C'),
      to = await box('M');
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await expect(lounge.root.locator('.cap h2')).toHaveText(/^C title/);
    await page.mouse.move(from.x - 60, to.y + 5, { steps: 5 });
    await expect(lounge.root.locator('.cap h2')).toHaveText(/^M title/);
    await page.mouse.up();
  });

  test('leaves the letters out that no title begins with', async ({ lounge }) => {
    await lounge.open();
    await expect(letters(lounge).getByRole('button', { name: 'Numbers and symbols' })).toBeDisabled();
    await expect(letters(lounge).getByRole('button', { name: 'Z', exact: true })).toBeEnabled();
  });
});

test('shows the library in four views, and keeps the title', async ({ lounge }) => {
  await lounge.open();
  await expect(lounge.root.locator('.stage .cap h2')).toBeVisible();
  for (const [name, part] of [
    ['Grid', '.scroll .grid .tile'],
    ['List', '.scroll .line'],
    ['Bookshelf', '.l-library .l-desk h2'],
    ['Flow', '.stage .cap h2'],
  ]) {
    await view(lounge, name).click();
    await expect(view(lounge, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(lounge.root.locator(part).first()).toBeVisible();
    // Space between things in a row, which the browser of the desktop app does not know.
    const odd = await lounge.root.evaluate((root) =>
      [...root.querySelectorAll('*')]
        .filter((el) => {
          const c = getComputedStyle(el);
          return /flex/.test(c.display) && [c.columnGap, c.rowGap].some((g) => g !== 'normal' && g !== '0px');
        })
        .map((el) => el.className),
    );
    expect(odd, name).toEqual([]);
  }
});

test.describe('below the case in Bookshelf', () => {
  test.use({ choices: { view: 'Bookshelf' } });
  test('has a line for each thing about the title, and room for what it says', async ({ lounge, page }) => {
    await lounge.open();
    await page.keyboard.press('End');
    await expect(lounge.root.locator('.l-desk h2')).toHaveText('Slate');
    const lines = lounge.root.locator('.l-desk .l-facts p');
    await expect(lines.filter({ hasText: 'Time left' })).toHaveCount(1);
    const seen = await lines.evaluateAll((all) =>
      all.map((p) => {
        const { left, width } = p.getBoundingClientRect(),
          says = p.querySelector('span');
        return { left, whole: width > p.parentElement.clientWidth - 40, cut: says.scrollWidth > says.clientWidth };
      }),
    );
    expect(seen).toEqual(seen.map(() => ({ left: seen[0].left, whole: true, cut: false })));
  });
});

for (const [name, title] of [
  ['Flow', '.cap h2'],
  ['Bookshelf', '.l-desk h2'],
])
  test.describe('with the keyboard in ' + name, () => {
    test.use({ choices: { view: name } });
    test('goes from title to title', async ({ lounge, page }) => {
      await lounge.open();
      const now = lounge.root.locator(title);
      await page.keyboard.press('Home');
      await expect(now).toHaveText(ALL[0]);
      await page.keyboard.press('ArrowRight');
      await expect(now).toHaveText(ALL[1]);
      await page.keyboard.press('End');
      await expect(now).toHaveText(ALL[3]);
      await page.keyboard.press('ArrowLeft');
      await expect(now).toHaveText(ALL[2]);
      await lounge.root.getByRole('button', { name: 'Open', exact: true }).click();
      await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
    });
  });

test.describe('for someone who is no administrator', () => {
  test.use({ storageState: signedIn(VIEWER) });
  test('has Settings, and neither Curator nor Dashboard', async ({ lounge }) => {
    await lounge.open();
    await expect(lounge.root.locator('.foot button')).toHaveText(['Settings']);
  });
});

// Notes each movement as it starts: when, how far, and whether the title was out of sight at its far end.
const watch = (page) =>
  page.evaluate(() => {
    const real = Element.prototype.animate;
    window.moved = [];
    Element.prototype.animate = function (frames, o) {
      const a = real.call(this, frames, o);
      if (!this.matches('.tile, .line, .l-spine, .slide .poster')) return a;
      const at = (time) => {
          a.currentTime = time;
          const r = this.getBoundingClientRect();
          return { x: r.left, y: r.top, bottom: r.bottom };
        },
        end = (o.delay || 0) + o.duration;
      a.pause();
      const from = at(0),
        to = at(end - 0.01);
      a.currentTime = 0;
      a.play();
      const pane = (document.querySelector('#lounge .scroll') || document.querySelector('#lounge .main')).getBoundingClientRect(),
        out = (p) => p.bottom < pane.top - 20 || p.y > pane.bottom + 20;
      window.moved.push({
        from,
        to,
        wait: o.delay || 0,
        began: performance.now(),
        ends: performance.now() + end,
        leaves: out(to),
        comes: out(from),
      });
      return a;
    };
  });
// Once everything is still, every title is where it belongs.
async function settled(lounge) {
  await expect(lounge.root.locator('.main .ghost')).toHaveCount(0);
  await expect
    .poll(() =>
      lounge.root.evaluate((el) =>
        el.getAnimations
          ? el.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSAnimation)).length
          : +window.LoungeMoves.running,
      ),
    )
    .toBe(0);
}

// Grid and List start with the newest title. Bookshelf and Flow stay with the one that was selected.
for (const [name, where, shows] of [
  ['Grid', '.tile .s', '2023'],
  ['List', '.line', '2023'],
  ['Bookshelf', '.l-desk .facts', '1986'],
  ['Flow', '.scrub', '1141'],
])
  test.describe(`sorting in ${name}`, () => {
    test.beforeEach(({ page }) => big(page));

    test.describe('with full animations', () => {
      test.use({ choices: { view: name, motion: 'Full', back: 'none' } });

      for (const browser of ['this browser', 'the one inside Jellyfin Media Player'])
        test(`sends the old titles out before the new ones come in, in ${browser}`, async ({ lounge, page }) => {
          // What came with Chromium 84, one version later.
          if (browser !== 'this browser')
            await page.addInitScript(() => {
              delete Animation.prototype.finished;
              delete Element.prototype.getAnimations;
            });
          await lounge.open();
          await expect(lounge.root.locator('.tile, .line, .l-spine, .slide').first()).toBeVisible();
          await settled(lounge);
          await watch(page);
          await sort(lounge, 'Year').click();
          await expect.poll(() => page.evaluate(() => window.moved.length)).toBeGreaterThan(6);
          await expect.poll(() => page.evaluate(() => window.moved.some((m) => m.comes))).toBe(true);
          const moved = await page.evaluate(() => window.moved),
            out = moved.filter((m) => m.leaves),
            come = moved.filter((m) => m.comes);
          expect(out.length).toBeGreaterThan(2);
          expect(come.length).toBeGreaterThan(2);
          // Nothing comes in, and nothing on the page changes, before everything that leaves is out of sight.
          expect(Math.min(...come.map((m) => m.began))).toBeGreaterThanOrEqual(Math.max(...out.map((m) => m.ends)) - 20);
          // Flow leaves upwards and comes back down. Elsewhere it is whichever edge is nearest.
          const ways = (all, of) => [...new Set(all.map((m) => Math.sign(of(m))))].sort();
          expect(ways(out, (m) => m.to.y - m.from.y)).toEqual(name === 'Flow' ? [-1] : [-1, 1]);
          expect(ways(come, (m) => m.to.y - m.from.y)).toEqual(name === 'Flow' ? [1] : [-1, 1]);
          const aside = out.map((m) => m.to.x - m.from.x);
          expect(Math.max(...aside) - Math.min(...aside)).toBeGreaterThan(['Flow', 'List'].includes(name) ? -1 : 120);
          await settled(lounge);
        });

      test('does the same from one part of the library to another', async ({ lounge, page }) => {
        await lounge.open();
        await expect(lounge.root.locator('.tile, .line, .l-spine, .slide').first()).toBeVisible();
        for (const choose of [
          () => lounge.row('Series').click(),
          () => lounge.root.getByRole('button', { name: /^Comedy/ }).click(),
          () => lounge.root.getByRole('checkbox', { name: 'Films' }).click(),
        ]) {
          await settled(lounge);
          await watch(page);
          await choose();
          await expect.poll(() => page.evaluate(() => window.moved.some((m) => m.comes))).toBe(true);
          const moved = await page.evaluate(() => window.moved),
            out = moved.filter((m) => m.leaves),
            come = moved.filter((m) => m.comes);
          expect(out.length).toBeGreaterThan(2);
          expect(Math.min(...come.map((m) => m.began))).toBeGreaterThanOrEqual(Math.max(...out.map((m) => m.ends)) - 20);
        }
        await settled(lounge);
        await expect(lounge.root.locator('.leaving')).toHaveCount(0);
      });

      test('sends the old titles out for a list with a single title as well', async ({ lounge, page }) => {
        await big(page, { favourites: 1 });
        await lounge.open();
        await expect(lounge.root.locator('.tile, .line, .l-spine, .slide').first()).toBeVisible();
        await settled(lounge);
        await watch(page);
        await lounge.row('Favourites').click();
        await expect(lounge.root.locator('.bar .n')).toHaveText('1 title');
        await expect.poll(() => page.evaluate(() => window.moved.some((m) => m.comes))).toBe(true);
        const moved = await page.evaluate(() => window.moved),
          out = moved.filter((m) => m.leaves);
        expect(out.length).toBeGreaterThan(2);
        expect(moved.find((m) => m.comes).began).toBeGreaterThanOrEqual(Math.max(...out.map((m) => m.ends)) - 20);
        await settled(lounge);
        await expect(lounge.root.locator('.tile, .line, .l-spine, .slide')).toHaveCount(1);
      });

      test('shows a choice in the menu at once, and keeps it when a title is opened meanwhile', async ({ lounge, page }) => {
        await lounge.open();
        await lounge.row('Series').click();
        await expect(heading(lounge)).toHaveText('Series', { timeout: 300 });
        await expect(lounge.row('Series')).toHaveAttribute('aria-pressed', 'true', { timeout: 300 });
        await page.evaluate(() =>
          document.querySelector('#lounge .tile, #lounge .line, #lounge .cap .second, #lounge .l-desk .second').click(),
        );
        await expect(lounge.root.locator('.title .panel')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(lounge.root.locator('.title')).toHaveCount(0);
        await expect(heading(lounge)).toHaveText('Series');
        await expect(lounge.root.locator('.bar .n')).toHaveText('600 titles');
      });

      test('sorts at once while the pictures are still loading', async ({ lounge, page }) => {
        await page.route(/\/Images\//, async (route) => {
          await new Promise((done) => setTimeout(done, 4000));
          await route.fallback();
        });
        await lounge.open();
        await expect(lounge.root.locator('.main .ghost')).toHaveCount(1);
        await watch(page);
        await sort(lounge, 'Year').click();
        await settled(lounge);
        expect(await page.evaluate(() => window.moved.filter((m) => m.leaves).length)).toBe(0);
        await expect(lounge.root.locator(where).first()).toContainText(shows);
      });

      test('ends in the right order after quick changes of mind', async ({ lounge }) => {
        await lounge.open();
        for (const by of ['Year', 'Rating', 'Added', 'Added', 'Year']) await sort(lounge, by).click();
        await settled(lounge);
        await expect(sort(lounge, 'Year')).toHaveAttribute('aria-pressed', 'true');
        await expect(lounge.root.locator(where).first()).toContainText(shows);
      });

      test('gives way when another page is opened meanwhile', async ({ lounge }) => {
        await lounge.open();
        await sort(lounge, 'Year').click();
        await lounge.row('Series').click();
        await settled(lounge);
        await expect(heading(lounge)).toHaveText('Series');
        await expect(lounge.root.locator('.tile, .line, .l-spine.on, .slide').first()).toBeInViewport();
      });
    });

    test.describe('with reduced animations', () => {
      test.use({ choices: { view: name, motion: 'Reduced' } });

      test('does not move anything', async ({ lounge, page }) => {
        await lounge.open();
        await expect(lounge.root.locator('.tile, .line, .l-spine, .slide').first()).toBeVisible();
        await watch(page);
        await sort(lounge, 'Year').click();
        await expect(sort(lounge, 'Year')).toHaveAttribute('aria-pressed', 'true');
        expect(await page.evaluate(() => window.moved)).toEqual([]);
      });
    });
  });

test.describe('sorting in List', () => {
  test.use({ choices: { view: 'List', motion: 'Full', back: 'none' } });

  test('sends the lines out one by one, faster and faster', async ({ lounge, page }) => {
    await big(page);
    await lounge.open();
    await expect(lounge.root.locator('.line').first()).toBeVisible();
    await settled(lounge);
    await watch(page);
    await sort(lounge, 'Year').click();
    await expect.poll(() => page.evaluate(() => window.moved.some((m) => m.comes))).toBe(true);
    const out = (await page.evaluate(() => window.moved)).filter((m) => m.leaves),
      up = out.filter((m) => m.to.y < m.from.y).sort((a, b) => a.from.y - b.from.y),
      gaps = up.slice(1).map((m, n) => m.wait - up[n].wait);
    // Straight up or down, those nearest to the edge first, and each sooner after the one before.
    expect(Math.max(...out.map((m) => Math.abs(m.to.x - m.from.x)))).toBeLessThan(1);
    expect(gaps.length).toBeGreaterThan(1);
    gaps.forEach((gap, n) => expect(gap).toBeGreaterThan(gaps[n + 1] || 0));
  });
});

// The episodes of a large library are counted for a while after Lounge has opened. To a view that is the same as a library
// that is read again: it gets a new list of the same titles.
test.describe('while the episodes are being counted', () => {
  // Opens the series, and gives what lets the count go on.
  async function counting(lounge, page) {
    let count;
    const held = new Promise((done) => (count = done));
    await big(page);
    await page.route(/\/Items\?.*IncludeItemTypes=Episode(&|$)/, async (route) => {
      await held;
      await route.fallback();
    });
    await lounge.open();
    await lounge.row('Series').click();
    await expect(heading(lounge)).toHaveText('Series');
    await settled(lounge);
    return count;
  }

  for (const [who, gpu] of [
    ['the page', false],
    ['the graphics card', true],
  ])
    test.describe(`in Flow, moved by ${who}`, () => {
      test.use({ gpu, choices: { view: 'Flow', motion: 'Full', back: 'none' } });
      test('a row that turns goes on, and so does its slider', async ({ lounge, page }) => {
        const count = await counting(lounge, page),
          counted = lounge.root.locator('.cap').getByText('Not started'),
          title = lounge.root.locator('.cap h2'),
          first = await title.textContent(),
          turn = async (times) => {
            for (let i = 0; i < times; i++) {
              await page.mouse.wheel(0, 100);
              await page.evaluate(() => new Promise((done) => setTimeout(done, 60)));
            }
          };
        await expect.poll(() => page.evaluate(() => !!window.LoungeTank.known)).toBe(true);
        // How far the cards, the slider and the number beside it ever go back.
        await page.evaluate(() => {
          const bar = document.getElementById('lounge-scrub'),
            number = bar.parentNode.querySelector('span'),
            last = {},
            look = () => {
              const at = { bar: +bar.value, number: +number.textContent };
              for (const card of document.querySelectorAll('#lounge .flow .slide'))
                at[card.dataset.id] = -new DOMMatrix(getComputedStyle(card).transform).m41;
              for (const k of Object.keys(at)) if (last[k] - at[k] > 1.5) window.wentBack[k] = last[k] - at[k];
              Object.keys(last).forEach((k) => delete last[k]);
              Object.assign(last, at);
              requestAnimationFrame(look);
            };
          window.wentBack = {};
          look();
        });
        await page.mouse.move(700, 300);
        await turn(12);
        count();
        while (!(await counted.isVisible())) await turn(1);
        await turn(4);
        // The words below the row follow once it comes to rest.
        await expect(title).not.toHaveText(first);
        expect(await page.evaluate(() => window.wentBack)).toEqual({});
      });
    });

  test.describe('in the Bookshelf', () => {
    test.use({ choices: { view: 'Bookshelf', motion: 'Full', back: 'none' } });
    test('the shelves stay where they were scrolled to', async ({ lounge, page }) => {
      const count = await counting(lounge, page),
        top = () => lounge.root.locator('.l-shelves').evaluate((el) => el.scrollTop);
      await page.mouse.move(900, 400);
      await page.mouse.wheel(0, 1200);
      await expect.poll(top).toBe(1200);
      count();
      await expect(lounge.root.locator('.l-desk')).toContainText('Not started');
      expect(await top()).toBe(1200);
      // The keyboard still starts from the case that is out.
      await page.evaluate(() => document.activeElement.blur());
      await page.keyboard.press('ArrowRight');
      await expect.poll(top).toBe(0);
    });
  });
});
