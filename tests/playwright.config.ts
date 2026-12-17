import { defineConfig } from '@playwright/test';

/**
 * One environment: the tests run against the live app (scripts/release.sh
 * points BASE_URL at 127.0.0.1:3300). Every request to the site carries the
 * cookie ft_smoke=1, so searches and error reports made by the tests are not
 * stored. (A custom header would also reach the map-tile server and break its
 * CORS preflight.)
 */
const base = process.env.BASE_URL ?? 'http://127.0.0.1:3300';
const host = new URL(base).hostname;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: base,
    storageState: {
      cookies: [{ name: 'ft_smoke', value: '1', domain: host, path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }],
      origins: [],
    },
    headless: true,
  },
  projects: [
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
