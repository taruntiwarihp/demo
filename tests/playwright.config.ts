import { defineConfig } from '@playwright/test';

/**
 * BASE_URL defaults to staging (scripts/staging.sh up). Point it at the live
 * site only for read-only smoke checks: BASE_URL=https://facttrailfacts.com
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3310',
    headless: true,
  },
  projects: [
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
