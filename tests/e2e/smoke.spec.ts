import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * One page of every type (2.0 roadmap §20). Each must:
 *  - answer 200 with a canonical link,
 *  - log no console errors,
 *  - render every image it shows: real pixels AND a decoded file
 *    (CLAUDE.md hard rule 3: "count rendered pixels, not loaded images"),
 *  - have no serious or critical axe accessibility violations.
 */
const PAGES = [
  '/',
  '/india',
  '/india/rajasthan',
  '/india/rajasthan/jaipur',
  '/india/rajasthan/jaipur/places',
  '/india/rajasthan/jaipur/places/amer-fort',
  '/themes',
  '/search?q=jaipur',
  '/about',
  '/attributions',
];

async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, document.body.scrollHeight);
  });
  // Wait for the images themselves (not "network idle": link prefetches and
  // lazy loads can keep the network busy without anything being wrong).
  // Stay at the bottom while waiting: jumping back to the top too soon leaves
  // the last lazy images untriggered (seen on the long /search page at 390 px).
  await page.waitForFunction(
    () => Array.from(document.images).every((i) => i.complete),
    undefined,
    { timeout: 45_000 },
  );
  await page.evaluate(() => window.scrollTo(0, 0));
}

for (const path of PAGES) {
  test(`page ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    const res = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(res?.status(), `${path} status`).toBe(200);
    if (!path.startsWith('/search')) {
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    }

    await scrollThrough(page);

    const broken = await page.$$eval('img', (imgs) =>
      imgs
        .filter((img) => {
          const style = getComputedStyle(img);
          return style.display !== 'none' && style.visibility !== 'hidden';
        })
        .map((img) => {
          const r = img.getBoundingClientRect();
          return { src: img.currentSrc || img.src, w: r.width, h: r.height, nw: img.naturalWidth };
        })
        .filter((i) => i.w > 0 && (i.h < 1 || i.nw === 0)),
    );
    expect(broken, `${path}: images that occupy space but show nothing`).toEqual([]);

    expect(errors, `${path}: console errors`).toEqual([]);

    const axe = await new AxeBuilder({ page }).analyze();
    const serious = axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id} (${v.nodes.length})`);
    expect(serious, `${path}: serious accessibility issues`).toEqual([]);
  });
}

test('unknown pages 404', async ({ page }) => {
  for (const path of ['/india/rajasthan/nowhere', '/india/rajasthan/jaipur/places/no-such-place']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

test('client error intake accepts a report', async ({ request }) => {
  const res = await request.post('/api/client-error', {
    data: { kind: 'error', message: 'smoke-test report (ignore)', path: '/smoke' },
  });
  expect(res.status()).toBe(204);
});
