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
  // World gazetteer (roadmap Phase 2): /world and one place card of each kind.
  '/world',
  '/thailand',
  '/united-arab-emirates/dubai',
  '/thailand/bangkok/bangkok',
  '/india/kerala',
  '/india/rajasthan/ajmer',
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
    // A lazy image inside a hidden block (the phone-only carousel on desktop) never loads, and shows nothing.
    () => Array.from(document.images).every((i) => i.complete || i.getBoundingClientRect().width === 0),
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

test('a fact shows when it was checked', async ({ page }, info) => {
  await page.goto('/india/rajasthan/jaipur/places/amer-fort');
  if (info.project.name.startsWith('mobile')) {
    // Phones: a fact chip opens a popover with its check date and source.
    await page.getByRole('button', { name: /show source and check date/ }).first().click();
    const panel = page.locator(':popover-open');
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  } else {
    // Desktop: the Verified facts card prints the check date beside each fact.
    await expect(page.locator('aside').getByText(/^Checked /).first()).toBeVisible();
  }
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

test('city map loads pins and the list stays complete', async ({ page }, info) => {
  await page.goto('/india/rajasthan/jaipur');
  if (!info.project.name.startsWith('mobile')) {
    // Desktop (2026-12-19 redesign): a mini map in the rail, one pin per place.
    const rail = page.getByRole('region', { name: /Places we cover in Jaipur/ });
    await rail.scrollIntoViewIfNeeded();
    await expect.poll(() => rail.locator('.ft-pin').count(), { timeout: 20_000 }).toBeGreaterThan(1);
    await expect(rail.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    const railBox = await rail.locator('.maplibregl-canvas').boundingBox();
    expect(railBox!.height).toBeGreaterThan(200);
    return;
  }
  const list = page.getByRole('list', { name: /Places on the map of Jaipur/ });
  await list.scrollIntoViewIfNeeded();
  const rows = await list.getByRole('listitem').count();
  expect(rows).toBeGreaterThan(1);
  await expect(page.locator('.ft-pin')).toHaveCount(rows, { timeout: 20_000 });
  // The map must really draw: "Loading map…" goes away only on MapLibre's
  // load event, and the attribution must be the map's own (not the footer's).
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  // The map must have real size (a 0-px map "loads" but shows nothing).
  const box = await page.locator('.maplibregl-canvas').boundingBox();
  expect(box!.height).toBeGreaterThan(200);
  await expect(page.locator('.ft-pin').first()).toBeVisible();
});

test('map code is not loaded on pages without a map', async ({ page }) => {
  const scripts: string[] = [];
  page.on('response', (r) => r.url().includes('/_next/static/') && scripts.push(r.url()));
  // Entry pages now carry a map of nearby places (2026-12-19 redesign); About has none.
  await page.goto('/about');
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

/* ── world gazetteer (roadmap Phase 2) ─────────────────────────────────────── */

const STUBS = [
  '/thailand',
  '/united-arab-emirates/dubai',
  '/thailand/bangkok/bangkok',
  '/india/kerala',
  '/india/rajasthan/ajmer',
  '/world',
];

function sitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim());
}

test('place cards are noindex and absent from the sitemap', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  const xml = await (await request.get('/sitemap.xml')).text();
  const paths = sitemapLocs(xml).map((u) => new URL(u).pathname);
  for (const path of STUBS) {
    const html = await (await request.get(path)).text();
    expect(html, `${path} robots`).toMatch(/<meta name="robots" content="noindex, follow"/);
    expect(paths, `${path} in sitemap`).not.toContain(path);
  }
});

/**
 * India URLs unchanged: every URL in the sitemap answers 200, carries exactly
 * the same canonical, and is not noindex. SITEMAP_URL points the list at
 * another site's sitemap — the live one, to prove nothing live changed:
 *   SITEMAP_URL=https://facttrailfacts.com/sitemap.xml npx playwright test -g "sitemap URLs"
 */
test('sitemap URLs: 200, same canonical, indexable', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  test.setTimeout(240_000);
  const source = process.env.SITEMAP_URL ?? '/sitemap.xml';
  const xml = await (await request.get(source)).text();
  const urls = sitemapLocs(xml);
  expect(urls.length).toBeGreaterThan(50);
  const bad: string[] = [];
  for (const url of urls) {
    const path = new URL(url).pathname;
    const res = await request.get(path);
    const html = await res.text();
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    if (res.status() !== 200) bad.push(`${path}: HTTP ${res.status()}`);
    // URL() normalises "https://host" and "https://host/" to the same href.
    else if (!canonical || new URL(canonical).href !== new URL(url).href) bad.push(`${path}: canonical ${canonical} != ${url}`);
    else if (/<meta name="robots" content="noindex/.test(html)) bad.push(`${path}: noindex`);
  }
  expect(bad).toEqual([]);
});

test('/world: list and map, small payload', async ({ page, request }) => {
  const html = await (await request.get('/world')).text();
  expect(html.length, '/world HTML bytes').toBeLessThan(300_000);
  await page.goto('/world');
  await expect(page.getByRole('heading', { name: 'Full guides' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Jaipur/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Thailand' }).first()).toBeVisible();
  const map = page.getByRole('region', { name: 'Map of the world' });
  await map.scrollIntoViewIfNeeded();
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  const box = await page.locator('.maplibregl-canvas').boundingBox();
  expect(box!.height).toBeGreaterThan(200);
  expect(box!.width).toBeGreaterThan(300);
});

test('search: world places resolve, covered content keeps priority', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  const cases: [string, string][] = [
    ['bombay', '/india/maharashtra/mumbai'],
    ['jaipur', '/india/rajasthan/jaipur'],
    ['münchen', '/germany/bavaria/munich'],
    ['munchen', '/germany/bavaria/munich'],
    ['bkk', '/thailand/bangkok/bangkok'],
    ['dubai', '/united-arab-emirates/dubai/dubai'],
    ['hanoi', '/vietnam/hanoi/hanoi'],
    ['things to do in hanoi', '/vietnam/hanoi/hanoi'],
    ['saigon', '/vietnam/ho-chi-minh-city-hcmc/ho-chi-minh-city'],
    ['thailand', '/thailand'],
    ['uae', '/united-arab-emirates'],
    ['jaisalmer', '/india/rajasthan/jaisalmer'],
    ['bangkock', '/thailand/bangkok/bangkok'],
  ];
  const wrong: string[] = [];
  for (const [q, want] of cases) {
    const r = await (await request.get(`/api/search?q=${encodeURIComponent(q)}`)).json();
    if (r.destination !== want) wrong.push(`${q}: ${r.destination} (stage ${r.stage} ${r.stageLabel})`);
  }
  expect(wrong).toEqual([]);
});

test('autocomplete offers world places after covered ones', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  const r = await (await request.get('/api/suggest?q=bangk')).json();
  expect(r.places.map((p: { path: string }) => p.path)).toContain('/thailand/bangkok/bangkok');
  const j = await (await request.get('/api/suggest?q=jaip')).json();
  expect(j.places[0].path).toBe('/india/rajasthan/jaipur');
});

test('a place card shows imported facts with their source, and a map', async ({ page }) => {
  await page.goto('/thailand/bangkok/bangkok');
  await expect(page.getByRole('heading', { level: 1, name: 'Bangkok' })).toBeVisible();
  await expect(page.getByText('Capital of Thailand')).toBeVisible();
  await expect(page.getByText(/Asia\/Bangkok/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'GeoNames' })).toHaveAttribute('href', /geonames\.org\/1609350/);
  await expect(page.getByRole('heading', { name: 'Full guides nearest to here' })).toBeVisible();
  await page.getByRole('region', { name: 'Map of Bangkok' }).scrollIntoViewIfNeeded();
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
});

test('unknown world places and reserved slugs 404', async ({ page }) => {
  for (const path of ['/atlantis', '/thailand/nowhere', '/thailand/bangkok/nowhere', '/india/nowhere-state']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

test('the pipeline admin page and its review queue require a login', async ({ page, request }) => {
  for (const path of ['/admin/pipeline', '/admin/queue', '/admin/cities']) {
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

test('wave 0 drafts stay out of the public site', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  // A target city that is not live yet: a noindex place card, never in the sitemap.
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('/india/uttar-pradesh/agra');
  const agra = await request.get('/india/uttar-pradesh/agra');
  expect(agra.status()).toBe(200);
  expect(await agra.text()).toMatch(/<meta name="robots" content="noindex/);
  // A discovered (draft) place has no public page.
  const draft = await request.get('/india/uttar-pradesh/agra/places/taj-mahal');
  expect(draft.status()).toBe(404);
});

/**
 * Phase 4 wave 1 (UAE, Thailand, Singapore, Vietnam). Discovered places are
 * drafts: no guide URL of theirs answers, search never sends anyone there, the
 * city stays a noindex place card and the country stays out of the sitemap.
 */
const WAVE1_DRAFTS = [
  '/thailand/bangkok/bangkok/places/grand-palace',
  '/united-arab-emirates/dubai/dubai/places/burj-khalifa',
  '/singapore/singapore/singapore/places/gardens-by-the-bay',
  '/vietnam/hanoi/hanoi/places/hoan-kiem-lake',
];

test('a draft entry outside India is never public', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'request-only; once per run');
  for (const path of WAVE1_DRAFTS) {
    // A draft abroad is a noindex preview (owner 2026-12-18) or a 404: never an indexable page.
    const r = await request.get(path);
    expect([200, 404], path).toContain(r.status());
    if (r.status() === 200) expect(await r.text(), path).toMatch(/<meta name="robots" content="noindex, follow"/);
    // Its category listing does not exist while the city is a draft.
    expect((await request.get(path.replace(/\/[^/]+$/, ''))).status(), path).toBe(404);
  }
  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const p of ['/thailand', '/united-arab-emirates', '/singapore', '/vietnam']) {
    expect(sitemapLocs(sitemap).map((u) => new URL(u).pathname).some((x) => x === p || x.startsWith(`${p}/`)), p).toBe(false);
  }
  for (const p of ['/thailand', '/thailand/bangkok/bangkok', '/united-arab-emirates/dubai/dubai', '/vietnam/hanoi/hanoi']) {
    const res = await request.get(p);
    expect(res.status(), p).toBe(200);
    const html = await res.text();
    expect(html, `${p} robots`).toMatch(/<meta name="robots" content="noindex, follow"/);
  }
  // Search: the place name never resolves to a draft's page.
  for (const q of ['grand palace', 'burj khalifa', 'gardens by the bay']) {
    const r = await (await request.get(`/api/search?q=${encodeURIComponent(q)}`)).json();
    expect(JSON.stringify(r), q).not.toMatch(/\/places\/(grand-palace|burj-khalifa|gardens-by-the-bay)/);
  }
  const s = await (await request.get('/api/suggest?q=burj')).json();
  expect(JSON.stringify(s)).not.toContain('burj-khalifa');
});

test('an India guide page is unchanged by wave 1', async ({ page }) => {
  const res = await page.goto('/india/rajasthan/jaipur');
  expect(res?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/india\/rajasthan\/jaipur$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jaipur');
  // Breadcrumb: India › Rajasthan, linking to the same URLs as before.
  await expect(page.locator('nav a[href="/india"]').first()).toHaveText('India');
  await expect(page.locator('nav a[href="/india/rajasthan"]').first()).toBeVisible();
  // The local-currency strip is for cities outside India only; rupee filters stay.
  await expect(page.getByText('Local currency')).toHaveCount(0);
  for (const href of await page.locator('a[href^="/india/rajasthan/jaipur/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
    expect(href).toMatch(/^\/india\/rajasthan\/jaipur\/(places|food|culture|experiences)(\/[a-z0-9-]+)?$/);
  }
});
