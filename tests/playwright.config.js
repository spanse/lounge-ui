import { defineConfig } from '@playwright/test';
import { ADMIN, URL, signedIn } from './support/server.js';

export default defineConfig({
  projects: [
    // Packing the files of Jellyfin's page for every test is a third of what the server does.
    { name: 'container', testMatch: '**/container/*.spec.js', use: { extraHTTPHeaders: { 'Accept-Encoding': 'identity' } } },
    // Measures instead of only checking, so nothing else should run at the same time.
    { name: 'speed', testMatch: '**/speed/*.spec.js', timeout: 120000 },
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
