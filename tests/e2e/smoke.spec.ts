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
  '/saved',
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

test('save a place, see it on /saved, remove it', async ({ page }) => {
  await page.goto('/india/rajasthan/jaipur/places/amer-fort');
  const save = page.getByRole('button', { name: /^(♡ )?Save$/ });
  await save.click();
  await expect(page.getByRole('button', { name: /Saved/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/saved');
  await expect(page.getByRole('link', { name: 'Amer Fort' })).toBeVisible();
  // The thumbnail must really load (a disallowed quality value 400s).
  const thumb = page.locator('main img').first();
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: /Remove/ }).click();
  await expect(page.getByText('Nothing saved yet.')).toBeVisible();
});

test('fact chip opens when it was checked', async ({ page }) => {
  await page.goto('/india/rajasthan/jaipur/places/amer-fort');
  const chip = page.getByRole('button', { name: /show when this was checked/ }).first();
  await chip.click();
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Checked')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('bottom bar shows on phones only and never covers the footer', async ({ page }, info) => {
  await page.goto('/india/rajasthan/jaipur');
  const bar = page.getByRole('navigation', { name: 'Main' }).last();
  if (info.project.name.startsWith('mobile')) {
    await expect(bar).toBeVisible();
    // `instant`: the site sets smooth scrolling, which would still be moving here.
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(300);
    const footer = await page.getByRole('contentinfo').boundingBox();
    const barBox = await bar.boundingBox();
    const vh = page.viewportSize()!.height;
    // Scrolled to the end, the footer's last pixel sits above the bar.
    expect(footer!.y + footer!.height).toBeLessThanOrEqual(vh - barBox!.height + 2); // sub-pixel rounding
  } else {
    await expect(page.locator('nav[aria-label="Main"].fixed')).toBeHidden();
  }
});

test('city map loads pins and the list stays complete', async ({ page }) => {
  await page.goto('/india/rajasthan/jaipur');
  const list = page.getByRole('list', { name: /Places on the map of Jaipur/ });
  await list.scrollIntoViewIfNeeded();
  const rows = await list.getByRole('listitem').count();
  expect(rows).toBeGreaterThan(1);
  await expect(page.locator('.ft-pin')).toHaveCount(rows, { timeout: 20_000 });
  // The map must really draw: "Loading map…" goes away only on MapLibre's
  // load event, and the attribution must be the map's own (not the footer's).
  await expect(page.getByText('Loading map…')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  // The map must have real size (a 0-px map "loads" but shows nothing).
  const box = await page.locator('.maplibregl-canvas').boundingBox();
  expect(box!.height).toBeGreaterThan(200);
  await expect(page.locator('.ft-pin').first()).toBeVisible();
});

test('map code is not loaded on pages without a map', async ({ page }) => {
  const scripts: string[] = [];
  page.on('response', (r) => r.url().includes('/_next/static/') && scripts.push(r.url()));
  await page.goto('/india/rajasthan/jaipur/places/amer-fort');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1500);
  expect(await page.locator('.maplibregl-map').count()).toBe(0);
  expect(await page.evaluate(() => 'maplibregl' in window)).toBe(false);
});

test('report an error: too short is refused, a real report is thanked', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'writes a row; once per run is enough');
  await page.goto('/india/rajasthan/jaipur/places/amer-fort');
  await page.getByText('Spotted a mistake?').click();
  const box = page.getByLabel('What is wrong?');
  // Bypass the browser's own minlength check to reach the server's.
  await box.evaluate((el) => el.removeAttribute('minlength'));
  await box.fill('short');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('alert').filter({ hasText: '10 characters' })).toBeVisible();
  await box.fill('[smoke-test] the ticket price looks out of date');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('status')).toContainText('Thank you');
});

test('the pipeline admin page and its review queue require a login', async ({ page, request }) => {
  for (const path of ['/admin/pipeline', '/admin/queue']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
    await expect(page.getByText('Content pipeline')).toHaveCount(0);
  }
  // Nothing pipeline-related leaks into a response without a session either.
  const res = await request.get('/admin/pipeline', { maxRedirects: 0 });
  expect([303, 307, 308]).toContain(res.status());
  expect(await res.text()).not.toContain('CLI calls this month');
});
