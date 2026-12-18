import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Phase 5: Ask, Compare, Plan, the contextual panel, /mcp and /llms.txt.
 * Each page at 390 and 1440 (the two projects): HTTP 200, no console errors,
 * no image that takes space but shows nothing, no serious axe issue.
 */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function checkPage(page: Page, errors: string[], path: string) {
  await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete), undefined, { timeout: 30_000 });
  const broken = await page.$$eval('img', (imgs) =>
    imgs
      .map((img) => ({ src: img.currentSrc || img.src, r: img.getBoundingClientRect(), nw: img.naturalWidth }))
      .filter((i) => i.r.width > 0 && (i.r.height < 1 || i.nw === 0))
      .map((i) => i.src),
  );
  expect(broken, `${path}: blank images`).toEqual([]);
  expect(errors, `${path}: console errors`).toEqual([]);
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length})`);
  expect(serious, `${path}: serious accessibility issues`).toEqual([]);
}

test('/ask: empty state, then an answer with footnotes and sources', async ({ page }) => {
  const errors = watch(page);
  expect((await page.goto('/ask'))?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Ask FactTrail', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What FactTrail can answer' })).toBeVisible();
  await checkPage(page, errors, '/ask');

  await page.getByLabel('Your question').fill('When is Amer Fort open?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await page.waitForURL(/\/ask\?q=/);
  const answer = page.getByRole('region', { name: 'Answer' });
  await expect(answer.getByText('Hours at Amer Fort: 8:00–17:30.')).toBeVisible();
  await expect(answer.getByRole('link', { name: 'Source 1' })).toBeVisible();
  await expect(answer.locator('summary', { hasText: /Sources \(\d+\)/ })).toBeVisible();
  await checkPage(page, errors, '/ask?q=When is Amer Fort open?');
});

test('/ask: a list answer with a map, and a coverage answer', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/ask?q=forts%20near%20Jaipur');
  await expect(page.getByText('FactTrail lists 2 forts in and near Jaipur.')).toBeVisible();
  const map = page.getByRole('region', { name: 'Map of the places in this answer' });
  await map.scrollIntoViewIfNeeded();
  await expect(map.getByText('Loading map…')).toBeHidden({ timeout: 20_000 });
  await checkPage(page, errors, '/ask forts');

  await page.goto('/ask?q=hotels%20in%20goa');
  await expect(page.getByText('FactTrail does not list hotels or places to stay.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('/compare: picker and a city pair', async ({ page }) => {
  const errors = watch(page);
  expect((await page.goto('/compare'))?.status()).toBe(200);
  await checkPage(page, errors, '/compare');
  await page.getByLabel('First').selectOption('udaipur');
  await page.getByLabel('Second').selectOption('jaipur');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.waitForURL(/\/compare\/jaipur-vs-udaipur$/);
  await expect(page.getByRole('heading', { name: 'Jaipur vs Udaipur', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Comparison table' })).toBeVisible();
  await expect(page.getByText('Not verified yet').first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/winner|is better/i);
  await checkPage(page, errors, '/compare/jaipur-vs-udaipur');
});

test('/compare: reversed pair redirects to the one URL; unknown pair 404s', async ({ request }) => {
  const r = await request.get('/compare/udaipur-vs-jaipur', { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  expect(r.headers().location).toMatch(/\/compare\/jaipur-vs-udaipur$/);
  expect((await request.get('/compare/jaipur-vs-atlantis')).status()).toBe(404);
});

test('/plan: build a plan, reorder by link, share state in the URL', async ({ page }) => {
  const errors = watch(page);
  expect((await page.goto('/plan'))?.status()).toBe(200);
  await checkPage(page, errors, '/plan');
  await page.getByLabel('Destination').selectOption('jaipur');
  await page.locator('select[name="days"]').selectOption('2');
  await page.getByRole('button', { name: 'Build the plan' }).click();
  await page.waitForURL(/\/plan\?d=jaipur&days=2/);
  await expect(page.getByRole('heading', { name: '2-day plan for Jaipur', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Day 1/ })).toBeVisible();
  await expect(page.getByText(/from the previous stop/).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/\bminutes by\b|\bdrive\b|₹/);
  const first = await page.locator('#day-1 ol > li').first().locator('a').first().innerText();
  await page.locator('#day-1 ol > li').first().getByRole('link', { name: /later/ }).click();
  await page.waitForURL(/&o=/);
  await expect(page.locator('#day-1 ol > li').nth(1).locator('a').first()).toHaveText(first);
  const map = page.getByRole('region', { name: 'Map of day 1' });
  await map.scrollIntoViewIfNeeded();
  await expect(map.getByText('Loading map…')).toBeHidden({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');
  await checkPage(page, errors, '/plan?d=jaipur');
});

test('contextual panel on an entity page answers about that place', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/india/rajasthan/jaipur/places/amer-fort');
  await page.getByRole('button', { name: 'Ask about Amer Fort' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ask about Amer Fort' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Your question').fill('When is it open?');
  await dialog.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dialog.getByText('Hours at Amer Fort: 8:00–17:30.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test('/mcp speaks JSON-RPC; /llms.txt is plain text', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  const init = await request.post('/mcp', {
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } },
  });
  expect(init.status()).toBe(200);
  expect((await init.json()).result.serverInfo.name).toBe('facttrail');
  const call = await request.post('/mcp', {
    data: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'place_facts', arguments: { place: 'Amer Fort' } } },
  });
  const body = await call.json();
  expect(body.result.structuredContent.url).toMatch(/\/india\/rajasthan\/jaipur\/places\/amer-fort$/);
  expect((await request.get('/mcp')).status()).toBe(405);
  const llms = await request.get('/llms.txt');
  expect(llms.headers()['content-type']).toMatch(/text\/plain/);
  expect(await llms.text()).toContain('/mcp');
});
