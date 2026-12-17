import { defineConfig } from '@playwright/test';

/**
 * One environment: the tests run against the live app (scripts/release.sh
 * points BASE_URL at 127.0.0.1:3300). Every request carries x-ft-smoke: 1, so
 * searches and error reports made by the tests are not stored.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3300',
    extraHTTPHeaders: { 'x-ft-smoke': '1' },
    headless: true,
  },
  projects: [
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
