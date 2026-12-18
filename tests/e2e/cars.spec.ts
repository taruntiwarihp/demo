import { test, expect } from '@playwright/test';

/**
 * Phase 6 cars. Until 10 models are published the whole section is noindex
 * and out of the sitemap; a draft model, brand or comparison is never public.
 */
test('/cars answers, noindex, and is not in the sitemap', async ({ page, request }) => {
  const res = await page.goto('/cars');
  expect(res?.status()).toBe(200);
  const robots = await page.locator('meta[name="robots"]').getAttribute('content');
  expect(robots ?? '').toMatch(/noindex/);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('/cars');
});

test('draft car pages are never public', async ({ request }) => {
  for (const path of ['/cars/tata', '/cars/tata/nexon-ev', '/cars/compare/mg-windsor-ev-vs-tata-nexon-ev']) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(404);
  }
});

test('MCP car_specs returns no models while none are published', async ({ request }) => {
  const r = await request.post('/mcp', {
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'car_specs', arguments: { model: 'Nexon EV' } } },
  });
  expect(r.status()).toBe(200);
  const body = await r.json();
  expect(body.result.structuredContent.models).toEqual([]);
});
