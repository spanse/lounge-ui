// Playing a film: Lounge asks Jellyfin's own player, and dresses its controls.
import { ADMIN, must, signIn } from '../../support/server.js';
import { expect, test } from '../../support/page.js';
import { change, library, unwatched } from './library.js';

test.use({ choices: { view: 'Grid' } });
test.beforeEach(unwatched);
const player = (page) => page.locator('#videoOsdPage:not(.hide)');
const named = (page, name) => page.locator('.l-named-button', { hasText: name }).first();

async function playing() {
  const { token } = await signIn(ADMIN);
  return (await must('/Sessions', { token }))
    .map((s) => s.NowPlayingItem && { name: s.NowPlayingItem.Name, at: s.PlayState.PositionTicks })
    .find(Boolean);
}

test('plays a film, names the controls, and comes back', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
  await expect(page.locator('html.lounge-player')).toBeAttached();
  await expect.poll(async () => (await playing())?.name).toBe('Moss (2022)');
  for (const name of ['Back', 'Rewind', 'Pause', 'Forward', 'Full screen']) await expect(named(page, name), name).toBeAttached();
  await page.mouse.move(400, 300);
  await page.locator('.btnPause').first().click();
  await expect(named(page, 'Play')).toBeAttached();
  await page.goBack();
  await expect(page.locator('html.lounge-player')).toHaveCount(0);
  await expect(page.locator('.l-named-button')).toHaveCount(0);
  await expect(page.locator('html.lounge-on')).toBeAttached();
  await expect(lounge.root.locator('.title .panel')).toContainText('Moss');
});

test('goes on where a film was stopped', async ({ lounge, page }) => {
  await change((await library()).find('Moss'), { PlaybackPositionTicks: 200e7 });
  await lounge.open();
  await lounge.openTitle('Moss');
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(player(page)).toBeAttached({ timeout: 30000 });
  await expect.poll(async () => (await playing())?.at || 0, { timeout: 30000 }).toBeGreaterThan(195e7);
});

test('says when a film cannot be started', async ({ lounge, page }) => {
  await lounge.open();
  await lounge.openTitle('Moss');
  await page.route('**/Sessions?*', (route) => route.fulfill({ json: [] }));
  await lounge.root.locator('.title .acts .play').first().click();
  await expect(lounge.root.locator('.note')).toContainText('Could not start playback.');
  await expect(lounge.root.locator('.app.busy')).toHaveCount(0);
  lounge.errors.splice(0);
});
