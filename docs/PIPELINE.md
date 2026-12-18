# Content pipeline (roadmap Phase 3)

Collects sources for an entry, extracts claims with their exact quote,
verifies them in code, drafts copy from verified facts only, gates it (G1–G9)
and puts the draft in **/admin/queue** for an editor. **Nothing it writes is
ever published by itself**: approving a draft in the queue (editor role, audit
row) is the only way its copy reaches the site.

## Stages

| Stage | Who | What |
|---|---|---|
| collect | code | Wikidata item (checked: its coordinates must be within 3 km of ours, otherwise searched by name), Wikipedia + Wikivoyage text (CC BY-SA, **research only**), official URLs already in `sources` and the item's official website, if robots.txt allows. Never Google, Tripadvisor, Zomato, Booking. Wikidata claims (coordinates, inception, heritage status, website) become candidates here. |
| extract | Claude CLI, Sonnet | Claims with a verbatim quote, strict JSON, zod-validated. Two entries per call. **Skipped when no official page could be fetched**: claims from research-only text stay low confidence and never reach the writer, so the call would buy nothing (`PIPELINE_EXTRACT_RESEARCH_ONLY=1` sends them anyway, e.g. to hunt conflicts). |
| verify | code | Quote must be in the document, numbers in the value must be in the quote, coordinates inside the city, same key + different value (against any stored fact, expired ones included) = **conflict, held for a person**. Confidence per §9.2 from source tiers and independent publishers. |
| write | Claude CLI, Sonnet | Answer + blocks + FAQs from the fact list only (`docs/STYLE.md`). Skipped when fewer than 4 facts at medium or better (the page could not pass G6). |
| gate | code | G1 grounding, G2 source reliability, G3 open conflicts, G4 licences + copied wording, G5 similarity, G6 entity minimum, G7 technical (auto-fixed). |
| judge | Claude CLI, Sonnet (separate prompt, `docs/RUBRIC.md`) | G8 usefulness, G9 editorial, and contradictions (feed G3). |
| rewrite | Claude CLI | At most 2, for G1, G5, G8, G9 failures. G2/G3/G4/G6 are data problems and go straight to the queue. |
| queue | code | Draft → `editor_review` (all critical gates passed) or `gate_failed` (cannot be approved). Live copy untouched. |

Tables: `content_jobs` (idempotency key = target + stage + input hash; 3
attempts with 10/20/40-minute backoff, then `dead`), `raw_documents`,
`fact_candidates`, `page_versions`, `content_scores`, `fact_conflicts`,
`pipeline_runs`, `llm_calls`. `sources` gained `tier`, `status`,
`last_checked_at`; `fact_sources` gained `quote`, `retrieved_at`; `facts`
gained `corroboration_count`. A `low`-confidence fact never renders
(`lib/queries.ts`); today there are none, so the site is unchanged.

## Where the model call runs

The Claude CLI and its credentials are on the **host**; the runner is in the
**app image** (Node 22, `--experimental-strip-types`, 0.5 CPU / 768 MB). They
talk through files: the runner writes `logs/pipeline-work/req/<id>.json`,
`scripts/pipeline-call.sh` makes one `claude -p --model sonnet` per file
(tools, MCP and session files off; empty working directory) and writes
`res/<id>.json`; the next runner step stores it.

Every call is logged twice: `logs/pipeline-cli.jsonl` (host) and the
`llm_calls` table (shown on /admin/pipeline as "CLI calls this month"). Raw
CLI calls appear in no Anthropic usage report, so these are the only counts.

## Safety

- **Kill switch**: `touch PIPELINE_STOP` in the repo (or `PIPELINE_DISABLED=1`).
  Checked before the run and before every call.
- **Caps**: `PIPELINE_MAX_CALLS` (default 12) and `PIPELINE_MAX_ITEMS`
  (default 4) per run. Hitting the cap ends the run as `stopped_cap`; unsent
  work stays queued for the next night.
- **Plan allowance**: read from the OAuth usage endpoint before the run and
  before each call (no tokens). FactTrail stops at 50 % of the five-hour
  window or 70 % of the week (`PIPELINE_USAGE_STOP`, `PIPELINE_WEEK_STOP`) so
  EvenStocks keeps priority. If the reading fails, it does not run.
  A CLI reply that mentions a usage limit also stops the run.
- **Credentials**: `~/.claude/.credentials.json` must parse and hold both
  tokens; nothing probes the CLI with a model call.
- **Hours**: refuses to start in Indian market hours (03:45–10:00 UTC, Mon–Fri).
- One run at a time (`flock`).

## Install (owner)

1. Merge, build and deploy the image as usual (it must carry `src/pipeline`
   and the two docs; the Dockerfile copies them).
2. Apply the migration (`scripts/migrate-live.sh`), as for any release.
3. Try one entry by hand, with caps, outside market hours:
   `PIPELINE_ENTITIES=1 PIPELINE_MAX_ITEMS=1 PIPELINE_MAX_CALLS=6 scripts/pipeline-night.sh`
   then open /admin/pipeline and /admin/queue.
4. Install the nightly line from `scripts/pipeline.cron` with `crontab -e`
   (22:00 UTC = 03:30 IST).
5. To stop: remove the line, or `touch /home/Tarun/dev/wandergrid/PIPELINE_STOP`.

Cost per call: ~30k tokens of CLI overhead before any work, plus the request
(an extract call for two entries sends ~10k tokens of documents).

## Tests

- `cd tests && npx vitest run` — gates with planted problems (fake number,
  conflict, copied CC BY-SA text, bad licence, coordinates outside the city),
  verify, confidence, the call cap and kill switch (stub CLI), robots.txt.
- `scripts/pipeline-selftest.sh` — in the image, against a throwaway copy of
  the live DB (dropped after), in a rolled-back transaction: re-running each
  stage adds nothing; reply schemas.
- `scripts/release.sh` runs both, then Playwright against the live app (incl.
  /admin/pipeline requires a login).

## Phase 4 wave 0: India content (2026-12-17)

**Targets.** `data/india-wave0.json`: the 8 live cities and 32 more, matched to
the GeoNames rows by `geonamesId`. Darjeeling and Manali (Himachal) are not in
cities15000 and are skipped (the only "Manali" there is a Chennai suburb).

**Discovery** (`scripts/discover-places.ts`, code, no model). One Wikidata
Query Service request per city (`wikibase:around`, radius from population or
the file), classes in `src/pipeline/discover.ts` `CLASS_MAP` (forts, palaces,
stepwells, ghats, gardens, lakes, markets, beaches, temples, mosques, churches,
gurdwaras, museums …). An English Wikipedia article is required, demolished
items are left out, items in fewer than 2 wikis are too thin. Ranked by
sitelinks, top 12 per city, one per name and per spot (`samePlace`). New rows
are `research` entries with coordinates, the Wikidata id, a Wikidata source
(tier 4) and `attrs.discovery` (sitelinks, the item's own Commons image).
Idempotent: the same Wikidata id anywhere, the same name in the city or the
same spot is skipped; a published row is never changed.
`--verify-ids` checks every stored Wikidata id (coordinates within 3 km, or a
name search) and fixes wrong ones; on 2026-12-17 all five seeded ids were
wrong (Amer Fort, Hawa Mahal, Jantar Mantar, Humayun's Tomb, Qutb Minar).
The collector now writes a verified replacement id back too.

**Images.** `npm run images:fetch -- --wave0` (heroes for target cities and
their draft places; the item's own Wikidata image first, through the same
Commons licence gate), then `images:localize` (stops at `FT_MEDIA_CAP_MB`,
default 8192) and `images:shrink`. `public/media` is baked into the image, so
new media goes live with the next release.

**Research policy (owner, 2026-12-17; `PIPELINE_RESEARCH_FACTS=1`).** Official
sites mostly block us, so a claim quoted verbatim from Wikipedia or Wikivoyage
may stand at **medium** confidence. Never high: it never carries a price or
opening hours (G2 wants those high, and the writer list now leaves out a key
fact below high). G6 accepts a tier 4 (open data) source as the best one and
says so in its notes; the editor sees it on the review card. Without the flag
everything behaves as before.

**Night run.** `pickTargets` (runner.ts): never-written entries first, fair
across cities (rank 1 of every city before rank 2 of any), drafts before
rewrites of live pages, and an entry already started in this cycle is skipped.
Batch size per stage: `PIPELINE_BATCH` or `PIPELINE_BATCH_EXTRACT / _WRITE /
_JUDGE`. The cron line (`scripts/pipeline.cron`) runs 9 entries, 3 per call, at
most 12 calls. `PIPELINE_DRY_RUN=1 scripts/pipeline-night.sh` runs every guard
and prints what a run would start, without a run row, a job or a model call.

**Review.** /admin/queue lists drafts oldest first, filters by city and by
"ready / failed a gate", and counts "reviewed of the first 200". Approving a
new place does not publish it unless its city is live: it waits as `approved`.

**City pages.** A target city stays a noindex place card until it is published
from /admin/cities. The rule is `src/lib/city-publish.ts` (checked again on the
server): an editor-approved intro of 40–160 words that passes G10, no
unsourced best months, at least 8 approved or live places with a photo across
at least 2 categories, and a city photo. Publishing also publishes the region
if it is not live, and the city's approved places. The sitemap lists a place
only under a live city.

**Not done in this pass.**
- AI-written city intros. The intro is written (or pasted) and approved by an
  editor on /admin/cities. The next step is a `city` target in the pipeline:
  writer input = the city's gazetteer columns + its approved places' facts,
  the same gates (G1, G4, G10) and judge, then this same approval.
- Neighbourhoods (roadmap §6 asks for 3) are not checked: no source yet.
- Cities with fewer than 8 discovered places (e.g. Rishikesh, Jaisalmer,
  Bikaner, Pushkar, Mount Abu, Aurangabad) need food or culture entries from
  another source before they can be published.

## Phase 4 wave 1: UAE, Thailand, Singapore, Vietnam (2026-12-18)

**Targets.** `data/wave1.json`: 14 cities in the owner's order (Dubai, Abu
Dhabi, Sharjah; Bangkok, Phuket, Chiang Mai, Pattaya, Krabi; Singapore; Hanoi,
Ho Chi Minh City, Da Nang, Hoi An, Ha Long), matched by `geonamesId`. All 14
are in cities15000; none was skipped.

**Discovery.** `npx tsx --conditions=react-server scripts/discover-places.ts --file data/wave1.json [--dry]`.
Same code as wave 0. The file's `"wave": 1` adds `WAVE1_EXTRA_CLASSES`
(pagodas, old towns, observation towers, bridges, fountains, aquariums, theme
parks, bays, islands, caves, malls) AFTER the India list, leaves out shipwrecks
and office buildings, skips the city's own island ("Singapore Island") and
keeps at most 4 entries of one type per city. India discovery is unchanged.
First run: 145 `research` drafts; a second run creates none.

**Images.** `npm run images:fetch -- --wave1`, then `images:localize` and
`images:shrink`, as for wave 0. Searches name the country instead of India.

**Facts: research and Wikidata only.** Outside India the collector fetches no
official site (`officialFetchAllowed` in `stages.ts`): Wikipedia and
Wikivoyage text (research only, never copied) plus Wikidata claims, under the
same `PIPELINE_RESEARCH_FACTS=1` policy. So no price or opening hours reach a
wave 1 page (they need high confidence). G1 also fails any rupee amount (₹,
Rs, INR, "rupees") on a page outside India.

**Night run.** `pickTargets` keeps its tiers and its fairness across cities,
and inside each tier interleaves India and the rest about 2 : 1
(`PIPELINE_INDIA_RATIO`, default 2): India, India, abroad … With the cron's 9
entries that is 6 India and 3 abroad while India has drafts left. The cron line
and its caps are unchanged.

**URLs.** A published city or entry outside India lives at
`/{country}/{region}/{city}` and `/{country}/{region}/{city}/{category}/{slug}`
(`lib/routes.ts`: the country is the last argument, India the default, so every
India URL is unchanged). The India pages and the `[country]` routes render the
same components (`src/components/guide/`). A draft city stays a noindex place
card. A country page lists its published cities but stays noindex and out of
the sitemap until `lib/country-publish.ts` passes: 8 sourced facts and 3
published cities. Only 4 of the 8 facts have a source today (GeoNames:
capital, currency, languages, time zone), so no wave 1 country can be indexed
yet. Plug and voltage, driving side, best seasons and the visa link need a
sourced store first.

**Admin.** /admin/cities lists waves 0 and 1 with a country filter; /admin/queue
filters by country and city. The city publish rule (`lib/city-publish.ts`) is
the same in every country.

## Phase 6: Cars, India EVs (2026-12-18)

- Stages `car_collect` (code: the model's official page + its same-site spec page; robots.txt, 4 s per host,
  aggregators never read) → `car_extract` (one CLI call, prompt `car-extract-v1`, batch of 3 models) →
  `car_verify` (code: quote on the page, numbers in the quote, units, sane ranges, range test cycle
  MIDC/ARAI/WLTP in the quote, NCAP programme + year, ex-showroom ₹ only; conflicts held) → `car_queue`.
- Drafts live in `car_documents` / `car_spec_candidates`. The pipeline never writes `facts`: an editor's
  Approve in /admin/cars copies a claim into `facts` (car_model_id set) with its source and quote.
- Caps: travel first. Cars start only when travel has nothing left, and use at most
  `PIPELINE_CARS_MAX_CALLS` (3) of the night's calls on `PIPELINE_CARS_MAX_ITEMS` (3) models.
- Manual run: `PIPELINE_SCOPE=cars PIPELINE_CARS=<ids> PIPELINE_MAX_CALLS=1 scripts/pipeline-night.sh`.
- Catalogue: `data/cars-india-ev.json` (identity only) → `scripts/seed-cars.sh` (drafts, idempotent).
