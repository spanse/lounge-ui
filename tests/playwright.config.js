import { defineConfig } from '@playwright/test';
import { ADMIN, URL, signedIn } from './support/server.js';

// Container tests that need much of the processor, which draws everything here: the moving background, and a library of 2,000
// titles that fly about. Or that play films of an hour. Fewer of these can run at once.
const HEAVY = [
  'channels/container/channels',
  'core/container/browse',
  'themes/container/{acceleration,files,look,settings-still}',
  'picture-of-the-day/container/page',
].map((f) => `**/${f}.spec.js`);
// Packing the files of Jellyfin's page for every test is a third of what the server does.
const use = { extraHTTPHeaders: { 'Accept-Encoding': 'identity' } };

export default defineConfig({
  projects: [
    { name: 'light', testMatch: '**/container/*.spec.js', testIgnore: HEAVY, use },
    { name: 'heavy', testMatch: HEAVY, workers: 2, use },
    { name: 'speed', testMatch: '**/speed/*.spec.js', workers: 2, timeout: 120000 },
  ],
  globalSetup: './support/setup.js',
  // Each has a demo server of its own: an account's theme is kept there, so two tests at once would change it for each other.
  fullyParallel: true,
  workers: +(process.env.WORKERS || 1),
  timeout: 60000,
  expect: { timeout: 15000 },
  forbidOnly: !!process.env.CI,
  // A test that only passes the second time is reported as flaky, and has to be looked at.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: URL,
    storageState: signedIn(ADMIN),
    viewport: { width: 1280, height: 760 },
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    launchOptions: {
      // Another Chromium than Playwright's own, if there is one.
      executablePath: process.env.CHROMIUM || undefined,
      // Draws WebGL without a graphics card.
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
});
