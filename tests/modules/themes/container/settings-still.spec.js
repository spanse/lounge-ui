// Nothing on the page of the settings moves by itself.
import { expect, test } from '../../../support/page.js';

// The background can only be chosen where it can be shown.
test.use({ moving: true });

for (const [size, width] of [
  ['a wide window', 1600],
  ['a small window', 1000],
])
  test('nothing in the settings moves when something else is chosen, in ' + size, async ({ lounge, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await lounge.openSettings();
    const buttons = lounge.root.locator('.l-choice, .l-card, .l-undo button'),
      where = () =>
        buttons.evaluateAll((all) =>
          all.map((el) => [el.textContent, el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight].join()),
        );
    const count = await buttons.count(),
      press = (group, name) =>
        lounge.root.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
    const before = await where();
    for (const [group, name] of [
      ['Background', 'Picture of the day'],
      ['Background', 'Artwork from the title'],
      ['Background Detail', 'Simple'],
      ['Library View', 'List'],
      ['Sounds', 'Quiet'],
      ['Animations', 'Full'],
      ['Title Posters', 'Simple'],
    ]) {
      await press(group, name);
      await expect(buttons).toHaveCount(count);
      expect(await where(), name).toEqual(before);
    }
  });

// Choosing "No background" once scrolled the page to its top. The page also gets shorter then, which scrolls it as well.
for (const [size, width, height] of [
  ['a wide window', 1600, 900],
  ['a small window', 1000, 700],
])
  test('the end of the settings stays where it is when the background changes, in ' + size, async ({ lounge, page }) => {
    await page.setViewportSize({ width, height });
    await lounge.openSettings();
    const list = lounge.root.locator('.tuning'),
      group = lounge.root.getByRole('group', { name: 'Background', exact: true }),
      top = () => group.evaluate((el) => Math.round(el.getBoundingClientRect().top)),
      // Every place it is in during the next half a second or so.
      tops = () =>
        group.evaluate(async (el) => {
          const seen = new Set();
          for (let i = 0; i < 30; i++) {
            await new Promise(requestAnimationFrame);
            seen.add(Math.round(el.getBoundingClientRect().top));
          }
          return [...seen];
        });
    for (const name of ['No background', 'Picture of the day', 'No background', 'Artwork from the title']) {
      await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
      const before = await top();
      // Not click(), which scrolls first when the button is behind the bar.
      await group.getByRole('button', { name, exact: true }).dispatchEvent('click');
      await expect(group.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      expect(await tops(), name).toEqual([before]);
    }
    // Room that is kept is not added to with every change.
    const tall = () => list.evaluate((el) => el.scrollHeight),
      was = await tall();
    for (const name of ['No background', 'Artwork from the title', 'No background', 'Artwork from the title'])
      await group.getByRole('button', { name, exact: true }).dispatchEvent('click');
    expect(await tall()).toBe(was);
  });
