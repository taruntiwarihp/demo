@AGENTS.md

# FactTrail (repo name: wandergrid)

Live at **https://facttrailfacts.com** (www 301s to the apex; demo.evenstocks.com
answers 410). Roadmap: `docs/FACTTRAIL_2.0_MASTER_PRODUCT_AND_TECHNICAL_ROADMAP.md`.

India destination knowledge platform. Places, food, culture and experiences,
city by city — every factual claim carries a source, a verification date and an
expiry.

This is not a travel blog with a CMS bolted on. It is a structured destination
database that renders pages. That distinction is why search, recommendations,
freshness and assisted drafting can scale past the first twenty cities, and it
should survive every change made here.

**Stack:** Next.js 16 (App Router, RSC) · TypeScript strict · Tailwind v4 ·
Postgres 17 + Drizzle · Docker + nginx on the server.

---

## Hard rules

Every one of these cost real debugging time, and each failed *silently* — the
build passed, the page returned HTTP 200, and the thing was still broken.

1. **`lib/env.ts` is server-only and must stay that way.** It validates
   `DATABASE_URL` and `SESSION_SECRET`, neither of which exists in a browser. A
   client component importing it — even three levels deep — throws
   "Invalid environment configuration" during hydration and takes the page down
   with a bare "This page couldn't load". That is exactly how every category
   page broke: `FilterChips` is `'use client'` and imported `AdSlot`, which
   imported `lib/env`. Client-reachable code reads **`lib/env.public.ts`**. The
   `import 'server-only'` marker now makes a repeat a build failure.

2. **Never hardcode `relative` on a wrapper a caller may want to position.**
   Tailwind emits `.relative` after `.absolute`, so a hardcoded `relative` beats
   a caller's `absolute inset-0`, the wrapper collapses to **height 0**, and the
   image loads perfectly then gets clipped to nothing. `SmartImage` uses
   `size-full` for this reason. Symptom: blank cards, no console errors, and an
   image whose `naturalWidth` is correct.

3. **Count rendered pixels, not loaded images.** Both bugs above passed every
   check that asked "did it load?". A check is only real if it measures
   `getBoundingClientRect()` **and** `naturalWidth`. `npm run verify` plus a
   browser pass over each page type is the bar before claiming something works.

4. **Drizzle drops table qualifiers when the outer select takes a whole table
   object.** `${images.id}` inside a correlated subquery then renders as bare
   `"id"` and binds to the subquery's own table — silently, returning plausible
   rows. Prefer two queries stitched in JS, as the rest of the code does.

5. **Do not hotlink Wikimedia at page scale.** An entity page requests a hero,
   five gallery frames and a related rail at once; Commons rate-limits that
   burst with 429 and Next reports "upstream response is invalid". The first
   visitor and every crawler see broken pictures. Run `npm run images:localize`
   — CC and public-domain licences permit re-hosting provided attribution
   travels with the file, and it does.

6. **`next.config.ts` `remotePatterns` is a real gate.** Commons serves
   originals from `upload.wikimedia.org` and API thumbnails from
   `thumb.wikimedia.org`. Allowing only the first 400s every thumbnail at the
   optimiser while the HTML looks perfect.

7. **Wikimedia serves a fixed ladder of thumbnail widths.** 1920 is on it, 2400
   is not, and an off-ladder width returns HTTP 400. Prefer the API's `thumburl`
   over constructing a URL.

8. **Never commit `.env`, `.env.local`, or anything under `public/media/`.**
   The env files carry the session secret; `public/media/` is ~115 MB of
   re-hosted imagery that is rebuilt by a script, not stored in git.

9. **Never reference an asset that does not exist.** A `favicon.svg` named in
   metadata but absent from `public/` is a 404 on every page request, including
   every crawl, and surfaces nowhere except the console.

10. **On Windows, keep the Postgres log outside `$PGDATA`.** `pg_ctl` holds the
    file open while crash recovery walks the data directory, Windows raises a
    sharing violation, and the database hangs in "starting up" indefinitely.

11. **CLI scripts need `--conditions=react-server`.** `server-only` throws under
    plain Node; that flag resolves it the way Next's bundler does. It is already
    in the npm scripts — do not remove it.

---

## The three rendering rules

Enforced in `lib/queries.ts`, once, so no page can forget one. A public read
written outside that file is a bug.

1. Only `published` rows reach the public site.
2. An expired fact does not render — the chip disappears and the entity is
   queued for re-check.
3. An image without `cleared_at` never renders, at any size.

---

## Layout

```
src/
  app/                    routes; every public page is RSC
    admin/                CMS — dashboard, queue, entity editor, media, sources
    api/                  suggest · search · health
  components/             cards, chips, gallery, search, admin primitives
  db/
    schema.ts             20 tables; the content model
    seed-data.ts          launch content, editorial copy
  lib/
    queries.ts            THE read layer — the three rules live here
    facts.ts              fact types, TTLs, freshness
    search.ts             four-stage resolver
    routes.ts             canonical URL construction
    images/               one adapter per provider behind one interface
    env.ts                server-only
    env.public.ts         client-safe
scripts/                  migrate · seed · images:fetch · images:localize · verify · deploy
docker/                   nginx.conf, proxy_common.conf, postgres init
```

---

## Conventions

- **Never build a URL by hand.** `lib/routes.ts` is the only place paths are
  constructed. A second spelling of the same page is what `query_routes` exists
  to prevent.
- **No component hardcodes an accent colour.** Category colour arrives through
  `data-accent` on a wrapper; every accent surface reads `var(--accent-*)`. This
  is why one card component serves every category.
- **Accent text at body size uses `-700`, not `-500`.** The `-500` tier is for
  fills, borders and display type; it does not clear 4.5:1 on the canvas.
- **Facts live apart from the prose that reports them.** `content_blocks` is
  copy; `facts` is a claim with a type, TTL, verification date and computed
  expiry, joined to its `sources`. Copy can be rewritten without losing the
  evidence — do not merge them.
- **Ad slots reserve their exact height** whether or not an ad loads, and
  nothing renders above the fold on an entry page.
- **Adding a fact type** means editing `lib/facts.ts` and the `fact_type` enum,
  nowhere else. The TTL there is a product promise, not a cache setting.
- **AI may draft, summarise and classify. It may not introduce a fact.** No
  price, opening time or ranking without a source. Every published page passes
  a human editor.

---

## Workflow

**Feature** — understand → edit → `npm run typecheck` → `npm run build` →
browser-verify the actual page (hard rule 3) → `npm run verify` → commit.

**Bug** — reproduce in a browser first. Status codes lie: all three of the worst
bugs here returned HTTP 200. Check the console and measure rendered size.

**Before any deploy** — `npm run verify` must pass. It gates on image hosts,
self-hosted files present on disk, hero coverage and fact coverage.

---

## Commands

```bash
npm run dev              # development
npm run build            # production build
npm run typecheck        # tsc --noEmit
npm run verify           # pre-flight — run before deploying
npm run db:migrate       # apply migrations
npm run db:seed          # idempotent
npm run images:fetch     # acquire imagery (--dry, --city, --gallery, --rethumb)
npm run images:localize  # re-host licensed assets into public/media/
```

Local Postgres on the Windows dev box runs from native binaries, not Docker
(Docker Desktop crashes there): `.\scripts\start-all.ps1` / `stop-all.ps1`.
The server uses Docker — see `HANDOVER.md`.

---

## Server operations (since 2026-12-15, roadmap Phase 0)

The VM is shared with **EvenStocks** (paid, live users). FactTrail must never
take its CPU, memory or AI quota.

- **Compose = three files**:
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml`.
  Hard limits there: app 1 CPU / 1.5 GB, postgres 1 CPU / 1 GB, redis 0.25 / 320 MB.
- **One environment** (owner, 2026-12-17): no staging copy, no parallel
  worktrees. Every change ships with **`scripts/release.sh`**: unit tests →
  build `wandergrid-app:next` (buildx; compose v5 cannot build this image) →
  `scripts/migrate-live.sh next` (pg_dump + migrations, 5 s lock timeout) →
  switch (`latest`→`prev`, `next`→`latest`, recreate app) → Playwright smoke
  against the live app → automatic rollback to `prev` on failure → image
  prewarm. Refuses during Indian market hours unless `FORCE=1`. A one-off data
  step goes in `AFTER_MIGRATE='…'`. **Migrations must stay additive** so the
  previous image runs on the migrated DB and a rollback needs no restore.
  The owner approved going live after each phase without asking (2026-12-17).
- **Pages render on first request** (ISR), not at build: `src/lib/prerender.ts`.
  `PRERENDER_ALL=1` at build restores full pre-rendering. The build still
  reads the DB for the few static pages (home, /india, sitemap).
- **Tests**: `cd tests && npx vitest run` (unit; needs the repo-root
  `node_modules`) and `npx playwright test` (default `BASE_URL` is the live
  app on 127.0.0.1:3300). Every test request sends `x-ft-smoke: 1`, so the
  tests' searches and error reports are not stored. Playwright is pinned to
  1.60.0 to reuse the browsers already in `~/.cache/ms-playwright`.
  `tests/` is excluded from the app tsconfig and from the Docker context.
- **Backups**: `scripts/backup.sh` nightly 20:30 UTC → `gdrive:facttrail-backups/`
  (verified dump, 14 days + weekly, media weekly). `scripts/restore-drill.sh`
  on the 1st of each month. Logs in `logs/`.
- **Monitoring**: `scripts/healthcheck.sh` every 5 min (site, app, containers,
  disk ≥ 85 %). Alerts go to the admin only, once per state change, through
  EvenStocks' fail-closed `_notify_whatsapp.sh`. Browser errors are logged by
  `/api/client-error`: `docker logs wandergrid-app 2>&1 | grep '\[client-error\]'`.
- **AI jobs** (from Phase 3) never use the EvenStocks Claude subscription
  without the owner's decision (roadmap §23), and never run on a short timer.
  The owner chose the Claude CLI with Sonnet (2026-12-16). The content
  pipeline is `scripts/pipeline-night.sh` (one run a night at 22:00 UTC, line
  in `scripts/pipeline.cron`, installed in the crontab 2026-12-17): runner in the app image,
  `claude -p` on the host via `scripts/pipeline-call.sh`, every call logged
  in `llm_calls` + `logs/pipeline-cli.jsonl`, kill switch `PIPELINE_STOP`.
  **It never publishes**: drafts wait in /admin/queue for an editor. Prompts
  live in `src/pipeline/prompts/`, rules in `docs/STYLE.md` / `docs/RUBRIC.md`.
  Full notes: `docs/PIPELINE.md`. Pipeline code under `src/pipeline/` is
  imported with explicit `.ts` extensions (it also runs under
  `node --experimental-strip-types`), so use `import type` for types there.

## World gazetteer (roadmap Phase 2)

- `scripts/import-geo.sh --db <name> [--dry-run]` loads GeoNames (countries,
  admin1 regions, cities15000; CC BY 4.0) and OurAirports codes. Idempotent,
  one transaction, aborts if any published row would change. `--db` has no
  default on purpose. Live DB only with the owner's OK, after a dry run.
- Imported rows are **stubs**: `draft`, never in a listing, the sitemap or the
  published search stage. Their "place card" pages (`/{country}`,
  `/{country}/{region}`, `/{country}/{region}/{city}`, plus the not-found
  fallback of `/india/[state]` and `/india/[state]/[city]`) render gazetteer
  columns only and are `noindex, follow`.
- A new top-level route must be added to `RESERVED_SLUGS` in `lib/routes.ts`.
- The `[country]` routes and `/world` are `force-dynamic`: ISR would write a
  cache file for each of ~38k pages a crawler touches.
- Search stage 1b looks up `geo_names` (exact, normalised); 2b is a trigram
  fallback that is never promoted into `query_routes`.

## Phase 4 wave 0 (India, 2026-12-17)

`data/india-wave0.json` (40 target cities) → `scripts/discover-places.ts`
(Wikidata places as `research` drafts) → `images:fetch -- --wave0` → the night
pipeline (owner research policy `PIPELINE_RESEARCH_FACTS=1`) → /admin/queue →
/admin/cities publishes a new city once `src/lib/city-publish.ts` passes.
Details and what is left: `docs/PIPELINE.md`, last section.

## Phase 4 wave 1 (UAE, Thailand, Singapore, Vietnam, 2026-12-18)

`data/wave1.json` (14 cities) → `discover-places.ts --file data/wave1.json` →
`images:fetch -- --wave1` → the same night pipeline (India first, about 2 : 1;
research text and Wikidata only abroad, no rupee amounts) → the same queue and
city rule. Guide URLs abroad are `/{country}/{region}/{city}/…`, built by
`lib/routes.ts` with the country as the LAST argument (India is the default,
so India URLs never change). Every guide read in `lib/queries.ts` takes a
country (default India): a region or city slug is unique only inside its
country. Country pages stay noindex until `lib/country-publish.ts` passes.
Details: `docs/PIPELINE.md`, wave 1 section.

## Phase 5: Ask, Compare, Plan, MCP, llms.txt (2026-12-18)

**No model call at request time.** Every Phase 5 feature is plain code over
the published corpus: `getPublishedCorpus()` in `lib/queries.ts` (published
cities and entities, live facts, their sources; 5 min in memory). The modules
are pure and unit-tested against `tests/unit/fixtures/corpus-2026-12-18.json`
(refresh: `npx tsx --conditions=react-server scripts/dump-corpus.ts <file>`).

- **Ask** (`/ask`, `/api/ask`, the "Ask about …" panel on city and entity
  pages): `lib/ask/intent.ts` reads the question with the search gazetteer
  (`lib/search-match.ts`) and keyword maps; `lib/ask/answer.ts` writes it from
  templates. A fact enters an answer only through `factLine()`, which attaches
  its footnote; `checkGrounded()` replaces any answer that fails with the
  coverage message. Logged to `ask_log` (no personal data; smoke cookie skips).
  Rate limit 20/min per IP (`lib/rate-limit.ts`, in memory).
- **Compare** (`/compare/{a}-vs-{b}`, `lib/compare.ts`): one URL per pair
  (alphabetical; the reverse 308s). Indexed and in the sitemap only with 10+
  rows of facts on both sides; otherwise noindex. Never names a winner.
- **Plan** (`/plan`, `lib/planner.ts`): haversine grouping, closed days from
  the hours facts, "~X km from the previous stop", never travel times. All
  state in the URL (`d, days, i, pace, start, o`); Save is localStorage.
- **MCP** (`/mcp`, `lib/mcp.ts`): minimal JSON-RPC over streamable HTTP, no
  SDK, no session, read-only, 60/min per IP. Tools: find_place, place_facts,
  best_time_to_visit, compare, nearby. Every result carries the URL to cite.
- **`/llms.txt`** (`lib/llms.ts`): coverage, key URLs, how to cite, MCP.
- Region best seasons (`states.best_season`) have no source row: answers cite
  them as an editor note on the region page, never as a sourced fact.

## Phase 6: Cars, India EVs (2026-12-18)

- Pages `/cars`, `/cars/{brand}`, `/cars/{brand}/{model}`, `/cars/compare/{a}-vs-{b}` (2–4, no winner),
  all through `lib/routes.ts`. Only PUBLISHED models show; a draft is a 404. The whole section is
  noindex, out of the sitemap and nav until 10 models are published (`CARS_INDEX_MIN_MODELS`).
- Specs only from the manufacturer's own pages (or Bharat NCAP). Never CarDekho, CarWale or any
  aggregator (`BLOCKED_CAR_HOSTS`). Wikidata (CC0) for identity only.
- Review in `/admin/cars`: approve/reject each spec; Publish needs a cycle-tagged range, a battery
  size and 4 live specs (`lib/cars-publish.ts`). Ask answers EV questions and MCP `car_specs`
  returns models only from published car facts.
- Pipeline detail: docs/PIPELINE.md, Phase 6.

## State of play

Local is complete and verified: 84 pre-rendered pages, 8 cities, 32 entries,
128 sourced facts, 155 self-hosted licensed images, CMS working end to end,
four-stage search resolving in ~2 ms, zero broken images and zero console
errors across 44 routes.

Known gaps, stated plainly:

- **8 of the 20 launch cities.** Target is 20 cities / 200–300 places /
  60–100 food entries.
- **Privacy / Terms / Contact / Disclosure pages do not exist** — the footer
  links were removed (they 404ed); they return with the owner's contact details.
- **`fact_sources` is empty** for hand-entered facts — they reach their
  sources through `entity_sources`. The pipeline fills it (with the quote)
  only for facts it promotes on approval; computed confidence applies to
  those, and hand-entered facts keep the confidence an editor set.
- **Seed Wikidata ids were wrong** (all five). Fixed 2026-12-17 with
  `scripts/discover-places.ts --verify-ids`; the collector still refuses an id
  whose coordinates are over 3 km from ours, searches by name, and now writes
  the verified id back.
- **No Pexels/Unsplash keys.** Wikimedia covers monuments well and food poorly;
  those adapters are written and waiting on credentials.
