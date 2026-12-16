# FACTTRAIL_2.0_MASTER_PRODUCT_AND_TECHNICAL_ROADMAP

**Status:** a proposal for owner approval. Nothing here is built yet.
**Prepared:** 2026-12-15.
**Scope:** strategy, product, UI/UX, AI, data, SEO, infrastructure and roadmap.

**How to read this document:**
- **[EXISTS]** is implemented and live today, checked against the code and the live
  database on 2026-12-15.
- **[CHANGE]** is a modification to something that exists.
- **[NEW]** has not been built.
- **[ASSUMPTION]** is a judgement not backed by a cited source.
- **[REC]** is a recommendation.

This document replaces the earlier "FactTrail goes global" plan. It keeps that plan's
good parts: sourced facts, noindex until a page passes, nightly batches, and India URLs
kept unchanged. It changes these:
- Fewer countries first.
- Hard quality gates instead of one score.
- No "make it sound human" scoring.
- AI work moved off the shared EvenStocks subscription.
- A redesign before mass content.
- A real reliability baseline: backups, staging, tests and resource limits.

**Restrictions honoured:**
- This is planning only.
- No production change, deploy, migration, commit or push.
- Nothing working is removed.
- No invented facts, ratings or prices.
- Licences are respected.
- FactTrail and EvenStocks are isolated.
- India URLs stay compatible.
- No low-quality page is indexed.

---

## 1. Executive summary

**What FactTrail is today.** It is a small, well-engineered India travel site at
facttrailfacts.com: 8 cities, 32 entries, 128 sourced facts and 156 licensed images.
Its one real asset is its architecture. Every claim is a typed fact with a source, a
verification date and an expiry, and the page hides any fact that has expired. Almost no
travel site works this way.

**What changed in the market during 2026.**
- Google's AI Mode now plans trips in a "Canvas", tracks fares, books hotels and books
  restaurants by agent ([Google, 2026](https://blog.google/products/search/agentic-plans-booking-travel-canvas-ai-mode/);
  [TechCrunch, 27 Aug 2026](https://techcrunch.com/2026/08/27/googles-ai-mode-can-now-track-flight-prices-help-book-hotels-and-more/)).
- ChatGPT hosts Booking.com, Expedia and Tripadvisor apps
  ([Skift, Oct 2025](https://skift.com/2025/10/06/expedia-booking-chatgpt-apps-openai/)).
- Tripadvisor told investors that AI Overviews are cutting its "flyby" search traffic.
  It expects less than 10 % of Experiences bookings to come from free search by the end
  of 2026 ([Skift, Feb 2026](https://skift.com/2026/02/12/tripadvisor-sees-traffic-decline-from-ai-overviews-considers-strategic-alternatives-again/)).
- Generic "top 10 things to do in X" pages are now answered inside the search results
  page.

**So FactTrail 2.0 should not be "another travel blog with more cities".** It should
become **the most trustworthy structured source of place facts**. That one asset serves
three outlets:
1. People, through fast, beautiful, map-first pages and tools (compare, plan, ask).
2. AI engines, through clean citable facts, structured data, `llms.txt` and an MCP
   server, so that ChatGPT, Claude and Gemini cite FactTrail.
3. Partners, later, through a data API and affiliate links that never influence
   rankings.

**Positioning [REC]:** *"FactTrail — Explore the world. Every fact checked."* The
reviewer's line, "Discover what matters", works as the homepage hero subline.

**Biggest changes from the earlier plan:**

| Area | Earlier plan | 2.0 recommendation |
|---|---|---|
| First launch | ~10 countries, 300 cities | **India deep + 6 short-haul countries where Indians travel; ~120 excellent cities in 90 days**; all 27k cities searchable but noindex |
| Quality | One judge score ≥ 80 | **9 independent hard gates**; a critical failure can never be outweighed |
| "Human-sounding" | Scored | **Removed.** Optimise for accuracy, usefulness and originality; disclose AI assistance honestly |
| AI compute | Shared Claude CLI subscription | **Anthropic API with Batch (50 % off), own budget cap**; EvenStocks' subscription is untouched |
| Order | Content first, design never | **Design system and page templates before mass content** (content poured into a weak template has to be redone) |
| Reliability | None | Backups + restore drill, a staging copy, tests, Docker CPU/RAM limits, monitoring — before any scale |
| AI features | Article writer only | Article pipeline **plus** Ask, Compare and Trip Planner, all answering only from the database |
| Cars | Phase 4 | **Later (Phase 6), and narrow**: India EVs first, specs and charging only |

---

## 2. Existing product assessment

### 2.1 Facts [EXISTS] (checked 2026-12-15)

| Area | Current state |
|---|---|
| Domain | facttrailfacts.com (apex and `www` both 200 → duplicate hosts). demo.evenstocks.com answers 410 on purpose |
| Repo | `/home/Tarun/dev/wandergrid`, remote `github.com/taruntiwarihp/demo`. **The rebrand to FactTrail is uncommitted** (18 modified files) |
| Stack | Next.js 16.3 (App Router, RSC), React 19.3, TypeScript strict, Tailwind v4, Drizzle 0.45, Postgres 17, Redis 7, sharp, zod, jose |
| Data | 1 country, 6 states, 8 cities (Jaipur, Udaipur, Jodhpur, Delhi, Mumbai, Varanasi, Panaji, Bengaluru); 32 published entities (places 16, food 14, culture 2); 128 facts; 64 sources; 66 FAQs; 67 copy blocks; 44 relations; 11 themes; 156 images |
| Schema | 20 tables (`src/db/schema.ts`): geography (`countries→states→cities`), `entities` (one table for every kind, with `attrs` jsonb), `facts` + `fact_sources` + `sources`, `images` + `entity_images`, `content_blocks`, `faqs`, `entity_relations`, `themes`, `query_routes`, `search_log`, `source_registry`, `users`, `audit_log` |
| Editorial states | `draft, research, ai_draft, editor_review, approved, published, needs_recheck, archived` (the pipeline states already exist) |
| Fact TTLs | price 90 d, hours 180 d, diet / signature / crowd / season / access / contact 365 d, duration / transit 730 d (`src/lib/facts.ts`) |
| Render rules | In `src/lib/queries.ts` only: (1) only published rows; (2) expired facts hidden and the entity queued for re-check; (3) no image without `cleared_at` |
| URLs | `/india/{state}/{city}/{category}/{slug}`, built only in `src/lib/routes.ts` |
| Search | Four stages (`src/lib/search.ts`): learned routes → gazetteer/aliases → trigram typos → full text → coverage fallback; ~2 ms; logs every query; promotes what works |
| SEO | `sitemap.ts`, `robots.ts`, JSON-LD (Organization, WebSite + SearchAction, BreadcrumbList, Restaurant/attraction types, FAQ), per-entity meta, a 40–60 word "answer" block |
| Admin | Dashboard, entity editor, fact editor (add / edit / re-verify / delete), review queue, media clearing + focal point, source registry, search log; scrypt + JWT, 4 roles |
| Images | Wikimedia + Openverse adapters; Pexels/Unsplash written but have no keys. Self-hosted (`images:localize`), compressed, licence + attribution on `/attributions` |
| Build/deploy | Pages pre-rendered from the database **at build time**. Compose v5 cannot build the image (host network) → `docker buildx --allow network.host`. One environment. ~5 min image prewarm |
| Missing | Backups, cron/timers, automated tests, staging, monitoring, resource limits, analytics, AI pipeline, user accounts |

### 2.2 Shared server [EXISTS]

- **Host:** a GCP VM with 4 vCPU, 15 GB RAM and 37 GB free disk (82 % used).
- **EvenStocks runs here too:** about 21 containers, including its prod Postgres, which
  used 191 % CPU at the time of the check.
- **FactTrail's containers have no CPU or memory limits.** A heavy FactTrail build or
  batch job can slow EvenStocks, which is a paid product with live users. **This is the
  top infrastructure risk.**

### 2.3 Strengths to keep

1. Facts kept apart from prose, with TTL expiry (unique; hard for others to copy).
2. A single read layer that enforces the publishing rules.
3. A single URL builder.
4. A licence-clean image pipeline.
5. A fast learned search.
6. The pipeline states already in the schema.

### 2.4 Weaknesses to fix

1. No safety net: backups, tests, staging and resource limits are all missing.
2. Build-time rendering cannot scale beyond a few hundred pages.
3. Duplicate `www` host.
4. India-only URLs and copy.
5. The UI is a good template but not yet a premium product.
6. No analytics, so success cannot be measured.

---

## 3. Market and competitor research (researched 2026-12-15)

Sources are linked inline. Where sources disagreed or were secondary, that is stated.

### 3.1 Travel and discovery

| Product | What it does now | Gap FactTrail can use |
|---|---|---|
| **Google AI Mode / Maps** | Canvas itinerary builder, flight tracking, hotel booking, agentic restaurant and event booking ([Google](https://blog.google/products-and-platforms/products/search/book-travel-ai-mode/); [SEJ](https://www.searchenginejournal.com/google-extends-ai-travel-planning-and-agentic-booking-in-search/)) | Answers are synthesised; the sources behind a claim and its freshness are opaque. FactTrail shows the source and the date for every fact |
| **Tripadvisor** | Losing search traffic to AI Overviews; pivoting to app, membership and AI partners (Viator inside Gemini) ([Skift](https://skift.com/2026/02/12/tripadvisor-sees-traffic-decline-from-ai-overviews-considers-strategic-alternatives-again/); [Travelers Today](https://www.travelerstoday.com/articles/60777/20260807/tripadvisors-hotel-search-falls-21-percent-while-viator-keeps-growing.htm)) | Review volume is its moat; we must not compete on reviews. We compete on verified practical facts (hours, tickets, seasons, access) |
| **Lonely Planet** | Digital-first app plus an AI assistant over its editorial archive (OpenAI model, not fine-tuned); bookable experiences; paid tiers planned ([PhocusWire](https://www.phocuswire.com/news/technology/lonely-planet-launches-travel-app-expands-digital-platform-strategy); [LP model card](https://www.lonelyplanet.com/legal/model-card)) | Same pattern we propose (assistant over our own database), proving it is viable. Our edge: per-fact sources and expiry |
| **Atlas Obscura** | Growing and profitable; its reader survey says discovery, not price, drives choices ([press](https://press.atlasobscura.com/building-on-momentum-whats-ahead-for-atlas-obscura/); [survey](https://press.atlasobscura.com/atlas-obscura-travelers-choose-the-overlooked-over-the-obvious/), n=689) | Supports a "discovery" brand voice: curated collections and lesser-known places |
| **Culture Trip** | Not covered: no 2026 information found | — |
| **Mindtrip / Layla / Wanderlog** | AI planners; Mindtrip claims an 11M-place database and shared trips; Layla links bookings ($49/yr); Wanderlog is a collaborative planner with maps ($40/yr Pro) ([Jotform review](https://www.jotform.com/ai/best-ai-trip-planner/); [Lindy](https://www.lindy.ai/blog/ai-travel-assistant)) — reviews partly vendor-written | Planners are crowded. We should not build a full booking planner. We should build a **fact-grounded** planner (opening days, seasons, distances from real coordinates) as a feature of the content |
| **ChatGPT apps** | Booking.com and Expedia (Oct 2025), Tripadvisor (Nov 2025); open app submissions (Dec 2025); hands-on tests in July 2026 found the apps often not triggering ([Skift](https://skift.com/2026/07/06/chatgpt-apps-claude-connectors-travel-hands-on-test/)) | Distribution inside AI assistants is open to small publishers. **A FactTrail MCP server / ChatGPT app is a cheap, distinctive channel**; EvenStocks already runs an MCP server, so the pattern is known in-house |
| **Perplexity** | Hotel booking via Selfbook + Tripadvisor since Mar 2025 ([Skift](https://skift.com/2025/03/27/perplexity-now-handles-hotel-bookings-what-our-tests-show/)); no 2026 update found | Cites sources heavily, which rewards a citable fact site |
| **Airbnb Experiences / GetYourGuide / Viator** | Marketplaces that pay affiliates: GetYourGuide ~7–10 %, Viator ~4–8 %, figures vary by network ([Viator partner page](https://partnerresources.viator.com/); [Travelpayouts GYG](https://travelpayouts.com/en/offers/getyourguide-affiliate-program)) | A monetisation route that needs no traffic minimum; label it clearly |

### 3.2 AI search traffic

- **AI referrals are still small but growing.** A study of 41 UK travel sites found only
  0.37 % of their traffic came from AI assistants in 2026; Google sends about 65 times
  more ([ABTA](https://www.abta.com/industry-zone/partner-insights/how-much-traffic-do-llms-send-travel-websites-2026)).
  AI-sourced visits to US travel sites rose 119 % year on year in July 2026 (Adobe, via
  [Hospitality Net](https://www.hospitalitynet.org/opinion/4134776/the-ai-guest-is-still-rare)).
- **ChatGPT sends most AI referrals:** about 75 %, then Gemini about 12 %, Perplexity
  about 7 % and Claude about 3 % ([SE Ranking](https://seranking.com/blog/ai-traffic-research-study/)).
- **Travel answers cite the web more often than most topics:** 22.6 % of ChatGPT travel
  answers included web citations, against a 6.8 % average
  ([Similarweb](https://aisearch.similarweb.com/blog/ai-referral-traffic-by-industry/)).
- **Implication [REC]:** Google organic search is still the main channel. AI visibility
  is a cheap second channel, worth building because travel answers cite sources often.

### 3.3 Search quality rules that shape the plan

- **Scaled content.** Google's scaled-content-abuse policy targets mass low-value pages
  however they are made, AI or not
  ([TechCrunch](https://techcrunch.com/2024/03/05/google-takes-aim-at-seo-optimized-junk-pages-and-spam-with-new-search-update)).
  Case studies of the August 2026 spam update show high-AI sites losing rankings
  ([GSQI](https://gsqi.com/marketing-blog/august-2026-google-spam-update-case-studies/)).
  That is anecdotal, but the direction is clear.
- **Review of AI content.** Google's guidance now says it is critical to manually review
  and fact-check AI-generated content before publishing, and warns against invented
  author profiles ([Search Engine Land](https://searchengineland.com/google-search-now-says-its-critical-to-manually-factcheck-and-review-all-ai-generated-content-for-accuracy-and-trustworthiness-493070);
  [Google: using gen-AI content](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)).
  **This directly affects the owner's choice of auto-publish** (see §23).
- **Optimising for AI features.** Google published a guide in May 2026: unique, useful
  content is the main factor, and normal SEO still applies
  ([Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)).
- **FAQ markup.** FAQ rich results no longer show in Google; the markup stays valid but
  earns no special display
  ([SEJ](https://www.searchenginejournal.com/google-drops-faq-rich-results-from-search/574429/)).
  Several lesser-used types were dropped in 2025–26
  ([Google](https://developers.google.com/search/blog/2025/11/update-on-our-efforts)).
  **So FAQs stay for users and AI engines, not for rich results.**

### 3.4 Automobile

- **Global players:** KBB and Autotrader have an AI shopping assistant (undated source,
  [GOBankingRates](https://www.gobankingrates.com/saving-money/car/ai-tools-score-better-deal-cars/)).
  CarGurus UK launched AI car shopping in July 2026
  ([CarGurus](https://www.cargurus.co.uk/about/press/discover-launch)). No 2026 AI
  assistant was found for Carwow or Edmunds.
- **India:** CarDekho and CarWale dominate comparison. Cars24 launched "CarGPT" in
  English, Hindi and Hinglish ([NewsBytes](https://www.newsbytesapp.com/news/science/cars24-launches-32-ai-systems-including-cargpt-shopping-assistant/story)).
  A Google/Kantar study, as reported, says 93 % of Indian car shoppers use AI-enabled
  platforms while researching
  ([NewsBytes](https://www.newsbytesapp.com/news/auto/ai-now-central-to-car-buying-in-india-study-finds/tldr)).
- **Implication [REC]:** general car research is a crowded, well-funded market. A new
  entrant cannot win "car reviews". A narrow, fact-first niche could work: **EV specs,
  real range figures and charging access by city**, which links naturally to places.
  Phase 6, after travel traction.

### 3.5 Where Indian travellers go (expansion order)

- **UAE and Saudi Arabia** were India's two largest outbound destinations in
  January–August 2026, with 33.5 % of departures together.
- **Singapore's share rose** from 6.6 % to 7.2 %. **Vietnam and other Southeast Asian
  markets** grew strongly (VIDEC for WTM,
  [TradeArabia](https://tradearabia.com/News/490067/Asian-destinations-gain-ground-as-Indian-outbound-travel-market-diversifies-VIDEC)).
- **Thailand** had 2.13 M Indian arrivals in 2024 (+32 %), and is expected to regain
  first place by 2028.

### 3.6 Licences checked

| Source | Licence / terms | Consequence |
|---|---|---|
| GeoNames | CC BY 4.0 [ASSUMPTION: standard, check at import] | Credit on `/attributions` |
| Wikidata | CC0 | Free use |
| Wikipedia / Wikivoyage text | CC BY-SA 4.0 | **Never copy text** (share-alike would apply to our pages). Use as research input only, write our own sentences, cite the URL |
| OpenStreetMap | ODbL; a public produced work needs a visible "© OpenStreetMap contributors"; a public **derivative database** must itself be ODbL ([OSMF FAQ](https://osmfoundation.org/wiki/Licence_and_Legal_FAQ); [produced-work guideline](https://wiki.openstreetmap.org/wiki/Open_Data_License/Produced_Work_-_Guideline)) | Keep OSM-derived rows in their own tables, flagged `odbl`; never sell them in the API under other terms; credit on every map and page that uses them |
| Overpass API (public) | ~10,000 requests and ~1 GB a day per IP; commercial bulk use should self-host or use extracts ([Overpass manual](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html); [OSM wiki](https://wiki.openstreetmap.org/wiki/Overpass_API)) | **Use Geofabrik country extracts processed locally** (osmium), not the public Overpass, for bulk work |
| Wikimedia Commons | Per-file CC / PD | Existing pipeline already handles it |
| Unsplash API | **Requires hotlinking** the image URLs it returns, a download-event trigger, and photographer credit ([Unsplash](https://help.unsplash.com/api-guidelines/guideline-hotlinking-images)) | Conflicts with our self-host rule. **Prefer Pexels**; use Unsplash only in a hotlink mode, or not at all |
| Open Charge Map | API key required; per-location licences (CC BY 4.0 per OCM terms, BY-SA per some reusers); attribution shown to users; describes itself as non-commercial ([OCM terms](https://beta.openchargemap.org/about/terms)) | Ask OCM about commercial use before Phase 6; else use OSM `amenity=charging_station` |
| fueleconomy.gov | US government data; catalog points to the EPA data licence ([data.gov](https://catalog.data.gov/dataset/www-fueleconomy-gov)) | US EV and efficiency data is fine with credit; confirm the licence page |
| Google Maps / Places, Tripadvisor, Zomato, Booking text and reviews | Proprietary terms | **Never scraped or stored** |

---

## 4. Product vision and positioning

**Vision [REC]:** FactTrail is a map-first discovery product. Every place, dish, event
and car spec it shows is a checked fact with a visible source and date, so people can
explore freely and trust what they read. AI assistants can cite it the same way.

**Positioning against the field:**

| | Google AI Mode | Tripadvisor | Lonely Planet | Mindtrip | **FactTrail** |
|---|---|---|---|---|---|
| Visible source per fact | No | No | No | No | **Yes** |
| Fact expiry / freshness shown | No | No | No | No | **Yes** |
| Reviews | Yes | Core | Some | Yes | **No (by design)** |
| Booking | Yes | Yes | Some | Yes | Affiliate links only |
| AI planner | Yes | Some | Yes | Core | Grounded, light |
| Citable by other AIs (MCP / API) | — | Via partners | No | No | **Yes** |

**Information architecture decision [REC]:** **one integrated, place-first experience,
with Cars as a separate section under the same brand.**
- Travel and Lifestyle share the same spine (a place) and the same intent ("what is in
  this city"). Splitting them would duplicate city pages.
- Cars are not place-first (the spine is a model), so they get their own hub. Cars
  connect to places only through country availability and city charging/dealers.

```mermaid
flowchart TD
  W[World /world] --> C[Country /country]
  C --> S[Region /country/state]
  S --> CI[City /country/state/city]
  CI --> T1[Travel: places · culture · experiences · stays]
  CI --> T2[Lifestyle: food · cafes · nightlife · events · wellness · shopping]
  T1 --> E[Entity page]
  T2 --> E
  CI --> IT[Itineraries]
  CI --> CMP[Compare]
  H[Home] --> W
  H --> ASK[Ask FactTrail]
  H --> CARS[Cars /cars]
  CARS --> B[Brand] --> M[Model] --> CC[Country availability /country/cars]
  CI -. charging & dealers .-> CC
```

---

## 5. Recommended product architecture

```mermaid
flowchart LR
  subgraph Sources
    GN[GeoNames]:::open
    WD[Wikidata]:::open
    OSM[Geofabrik OSM extracts]:::open
    WV[Wikivoyage / Wikipedia — research only]:::open
    OFF[Official sites — cite]:::open
    IMG[Commons / Pexels]:::open
  end
  subgraph Pipeline[Content pipeline — NEW, nightly, own limits]
    COL[Collect — code] --> EXT[Extract facts — Haiku/Sonnet]
    EXT --> VER[Verify & corroborate — code + Sonnet]
    VER --> WR[Write — Sonnet]
    WR --> CHK[Hard gates — code]
    CHK --> JU[Judge — Opus]
    JU -->|fail| RW[Rewrite — Sonnet] --> CHK
    JU -->|pass| PUB[Publish — code]
    JU -->|fail ×2| Q[Editor queue — EXISTS, extended]
  end
  Sources --> COL
  PUB --> DB[(Postgres — EXISTS + new tables)]
  DB --> RL[queries.ts read layer — EXISTS]
  RL --> WEB[Next.js pages — ISR — CHANGE]
  RL --> API[Ask / Compare / Plan API — NEW]
  RL --> MCP[MCP server + llms.txt — NEW]
  WEB --> CF[Cloudflare]
  classDef open fill:#eef
```

- **Existing, kept:** the read layer, `routes.ts`, the facts/sources model, the image
  pipeline, the search stages, the admin pages.
- **Modified:** pages move from build-time rendering to ISR; the schema is extended;
  search gains a world gazetteer; sitemaps are split.
- **New:** the pipeline, verification, quality gates, the world import, map, Ask /
  Compare / Plan, the MCP server, analytics, backups, staging, tests and the Cars
  section.

---

## 6. Travel and Lifestyle strategy

**Categories:** keep `places, food, culture, experiences, shopping` and add `cafes,
nightlife, events, stays, wellness`. Groups:
- **Travel:** places, culture, experiences, stays.
- **Lifestyle:** food, cafes, nightlife, events, wellness, shopping.

**Page types and the minimum to publish (a hard gate). A section is rendered only when
its data exists.**

| Page | Minimum to be indexable |
|---|---|
| Country | ≥ 8 sourced facts (capital, currency, languages, time zone, visa page link to the official source, plug/voltage, driving side, best seasons) + ≥ 3 indexable cities |
| City guide | Intro, best months (sourced), ≥ 3 neighbourhoods, ≥ 8 indexable entities across ≥ 2 categories, hero image |
| City × category | ≥ 5 indexable entities in that category |
| Entity | ≥ 4 facts from ≥ 2 independent sources, of which ≥ 1 is tier 1–3; coordinates inside the city boundary; hero image |
| Collection / Top-N | Ranked by a stated, sourced attribute (UNESCO status, distance, opening days, free entry), never "best" by opinion |
| Itinerary | Built from indexable entities; travel times only where routing data exists; opening days respected |
| Event | An official source + dates; auto-archived the day after it ends |
| Stays (areas) | ≥ 3 neighbourhoods with sourced characteristics; no hotel prices |

**Not built [REC]:** hotel or flight prices, availability, user reviews, star ratings,
"best restaurant" lists by opinion, travel news.

---

## 7. Automobile intelligence strategy (Phase 6)

- **Why later:** a crowded, funded market (§3.4); no traffic proof yet; it needs a
  different data model.
- **Narrow MVP [REC]:** **"EVs in India"**, then the UAE.
  - A brand page and a model page with specs from the manufacturer's official spec sheet
    (each spec a fact with source and date).
  - Variants on sale in a country, with the ex-showroom price range as a fact with a
    30-day TTL.
  - Battery, claimed range (labelled with its test cycle: ARAI, WLTP, EPA), charging
    speeds, safety rating with the source (Bharat NCAP / Global NCAP), and warranty.
- **Charging by city:** OSM `amenity=charging_station` (ODbL, credited). Open Charge
  Map only after its commercial-use terms are confirmed.
- **Compare:** 2–4 models from facts only; differences are highlighted, and no
  "winner" is declared.
- **Never:** test-drive "reviews", owner ratings, ownership-cost estimates without
  sourced inputs, or leads sold without consent.
- **Tables [NEW]:** `car_brands`, `car_models`, `car_variants`,
  `car_market_availability (variant, country, price_min, price_max, currency,
  fact_id)`. Specs live as `facts` with new types (`range_km`, `battery_kwh`,
  `charge_dc_kw`, `safety_rating`, `price_range`), so freshness and sources work
  unchanged.

---

## 8. AI and multi-agent architecture

### 8.1 Use the fewest agents [REC]

Code does everything code can do. The reviewer's 8 agents become **4 model roles and 4
code stages**:

| Reviewer's agent | Decision | Why |
|---|---|---|
| Research agent | **Code** (collector) | The sources are known datasets and APIs; no open-ended browsing is needed |
| Source collection agent | **Code** | Same |
| Fact extraction | **Model** (Haiku 5.5 for structured sources, Sonnet 5.5 for prose) | Needs reading; strict JSON output with a supporting quote |
| Verification | **Code + model** | Code: corroboration count, tiers, geo bounds, conflicts. Sonnet only to judge whether two quotes say the same thing |
| Content writer | **Model** (Sonnet 5.5) | Prose from facts |
| Quality judge | **Model** (Opus 5.5) | A different, stronger model than the writer |
| SEO/GEO agent | **Code** | Titles, meta, schema and links come from templates and data; a model adds risk, not value |
| Publishing controller | **Code** | Deterministic gates |

### 8.2 Models and cost [REC]

Model list and prices are from Anthropic's current price table, per 1M tokens
(input / output):
- Haiku 5.5: $0.10 / $0.50
- Sonnet 5.5: $2 / $10
- Opus 5.5: $4 / $20
- The Batch API is 50 % cheaper for non-urgent work, and prompt caching cuts repeated
  system prompts.

| Job | Model | Mode | Rough cost per page [ASSUMPTION: ~10k input / 2k output per call] |
|---|---|---|---|
| Extract (structured sources) | Haiku 5.5 | Batch | < $0.001 |
| Extract (prose) | Sonnet 5.5 | Batch | ~$0.02 |
| Write | Sonnet 5.5 | Batch | ~$0.02 |
| Judge | Opus 5.5 | Batch | ~$0.03 |
| Rewrite (≈ 30 % of pages) | Sonnet 5.5 | Batch | ~$0.01 averaged |
| **Total** | | | **≈ $0.06–0.10 per published page** → ~$15–25 for the 90-day target of ~250 indexable pages, ~$600 for 6,000 pages |

**Why the API and not the shared Claude CLI subscription:**
1. The subscription is shared with EvenStocks. FactTrail's batches would take
   EvenStocks' quota, and a CLI call costs ~30k tokens of overhead before any work
   (EvenStocks hard rule 7).
2. Consumer subscriptions are meant for personal use, not for powering a public product
   [ASSUMPTION: confirm against the current plan terms].
3. The API gives a separate budget, a hard monthly spend cap, per-call usage logs and
   Batch pricing.

**This is an owner decision (§23).**

**User-facing features (Ask / Compare / Plan) must use the API, never the
subscription.**
- **Ask:** Haiku 5.5 routes and answers (~$0.001 per question). Sonnet 5.5 handles
  compare and plan (~$0.03–0.05 per request).
- **Limits:** caps per IP and per day, plus a monthly spend ceiling.
- **Cache:** identical normalised questions are cached for 7 days in Redis.

### 8.3 AI user features

All four answer **only from the FactTrail database**. Retrieval is plain SQL and full
text. The model may phrase, compare and order; it may not add a fact. Every claim in an
answer carries a footnote to the fact's source.

1. **Ask FactTrail (assistant), MVP: Phase 5.**
   - Flow: question → Haiku turns it into a typed intent (place, category, month,
     filters) → SQL fetch → Sonnet or Haiku writes the answer with fact IDs → code
     renders footnotes and cards.
   - Example: "Where should I travel in December?" → cities whose `best_months`
     contains 12, plus season facts.
   - **Coverage honesty:** if the database lacks the data, the answer says what it
     *does* cover and links there. No model-memory answers.
2. **Compare, MVP: Phase 5.**
   - City vs city, neighbourhood vs neighbourhood, attraction vs attraction, and (Phase
     6) car vs car.
   - A table of shared fact types; gaps show "not verified yet". The model writes a
     3-line neutral summary of the differences and never picks a winner.
   - Pages like `/compare/tokyo-vs-singapore` are generated **only for pairs people
     search for** (from the search log) and are indexed only when ≥ 10 rows hold facts
     on both sides.
3. **Trip Planner, Phase 5 (light).**
   - Inputs: destination, 1–5 days, interests and pace.
   - Output: days built from entities, grouped by distance (haversine on stored
     coordinates), respecting opening days.
   - Travel times are shown **only** when a routing engine is added (later; an
     OSRM/Valhalla self-host is expensive in RAM, so not now). Until then: "~3 km
     apart".
   - Users can drag to reorder, save to `localStorage`, and share by URL (state encoded
     in the URL, no account). **No prices or availability.**
4. **Personalised discovery, later (P2).**
   - "Recently viewed" and "Saved" in `localStorage` first.
   - Accounts only if saves are used.
   - No tracking-based personalisation.

### 8.4 Pipeline mechanics [NEW]

- **Job table:** `content_jobs(id, target_type, target_id, stage, status, attempts,
  next_run_at, last_error, idempotency_key)`. Every stage is **idempotent**, with the
  key = target + stage + input hash.
- **Failures:** retries with exponential backoff, at most 3. After that the job goes to
  `status='dead'`, shown on `/admin/pipeline`.
- **Budget:**
  - Cap per run (pages and dollars).
  - Monthly cap through the API workspace spend limit.
  - The run stops cleanly when a cap is hit.
- **Isolation:**
  - Runs in its own container with `cpus: 0.5`, `mem_limit: 768m`.
  - Runs at night in IST, outside Indian market hours and outside the EvenStocks backup
    window.
  - `nice`/`ionice` on the host.

---

## 9. Content intelligence and fact verification

### 9.1 Source hierarchy [NEW] (a `tier` column on `sources`)

1. Government and official authorities (tourism ministries, ASI, UNESCO, transport
   authorities, Bharat NCAP)
2. Official tourism boards and venue websites
3. Official manufacturer websites
4. Licensed open datasets (Wikidata, GeoNames, OSM)
5. Reputable research and press publications
6. Other reliable secondary sources

### 9.2 Fact model additions [CHANGE]

- `sources`: `tier`, `licence`, `retrieved_at`, `content_hash`, `last_checked_at`,
  `status (ok / changed / gone)`.
- `fact_sources`: `quote` (the exact supporting text), `retrieved_at`.
- `facts`: `corroboration_count` (computed), `confidence` (computed, replacing manual):
  - **high** = tier 1–2, OR two independent sources at tier ≤ 4.
  - **medium** = one source at tier 3–4.
  - **low** = everything else, which **never renders publicly**.
- `fact_conflicts` [NEW]: two sources disagree on the same fact type and entity → the
  fact is held and the entity goes to the queue. Never auto-resolved by a model.
- **Change detection:** a weekly job re-fetches tier 1–3 source URLs. A changed
  `content_hash` sets `needs_recheck` on the dependent facts. A 404 lowers confidence.
- **Geo validation:** entity coordinates must fall inside the city's area (GeoNames
  point + radius by population tier, or an OSM boundary when available) and the country
  polygon (Natural Earth).
- **Versions:** `page_versions` keeps every copy version with model, prompt version,
  score and editor. Rollback from the admin.
- **AI disclosure:** a page footer says "Written with AI assistance from the sources
  listed; facts last checked on {date}." **No invented author personas.** Editor names
  appear only when a real person reviewed the page.
- **Duplicates:** pg_trgm similarity against same-type pages (threshold 0.35), plus a
  shingle check of the answer block against all pages.

### 9.3 Publishing quality gates [NEW]

Every gate must pass independently. **A failed critical gate blocks publishing whatever
the score.**

| # | Gate | Check | Critical? |
|---|---|---|---|
| G1 | Grounding | Every number, date, time, price and proper noun in the prose maps to a fact on the page (code) | **Yes** |
| G2 | Source reliability | Every rendered fact has confidence ≥ medium; key facts (hours, tickets, dates) are high | **Yes** |
| G3 | Consistency | No open `fact_conflicts`; prose does not contradict facts (Opus check) | **Yes** |
| G4 | Licensing | Every source and image has an allowed licence; attribution present; no CC BY-SA text copied (n-gram overlap against the research text < 8 %) | **Yes** |
| G5 | Uniqueness | Similarity < 0.35 to same-type pages | **Yes** |
| G6 | Completeness | The page-type minimum in §6 | **Yes** |
| G7 | Technical SEO | Single H1, valid JSON-LD, canonical set, meta lengths, alt text, breadcrumbs | No (auto-fixed) |
| G8 | Usefulness | Opus rubric: answers the main questions for this page type with specifics, ≥ 4/5 | No (→ rewrite) |
| G9 | Editorial quality | Opus rubric: clear, specific, no filler or stock phrases, correct local terms, ≥ 4/5 | No (→ rewrite) |

- **Outcome:** all critical gates pass and G8, G9 ≥ 4 → eligible to publish under the
  owner's chosen review mode (§23).
- **Failures:** a critical failure sends the page to the queue with its reason. A G8 or
  G9 failure gets at most 2 rewrites, then the queue.
- **Not measured:** "AI detection" or "sounds human". The style guide exists for
  readability, not to evade detection.

---

## 10. UI/UX redesign strategy

**Principles:**
- **Map and photography first.**
- **Facts are first-class UI:** chips, tables and source drawers, never buried.
- **Calm and editorial, not busy:** no gradients, glass, 3D or bouncing motion.
- **Fast:** pages are server-rendered; maps and the assistant load lazily.

**Inspiration (qualities, not layouts):**
- Airbnb: the confidence of photo and map split views.
- Linear and Stripe: typographic hierarchy and restraint.
- Apple: one idea per section.
- Notion: calm density in tables.

**Navigation [REC]:**
- **Desktop top bar:** `FactTrail` · Explore · Travel · Lifestyle · Cars · Ask, then a
  search field and ♡ Saved on the right.
- **Mobile:** top bar with logo + search icon; bottom bar with Explore · Search · Ask ·
  Saved (4 items). Travel, Lifestyle and Cars live inside Explore.
- **Place picker:** a "Country / City" selector inside the search sheet, not as a fifth
  navigation item.
- **Before Cars launches:** the Cars item is hidden; nothing appears in the navigation
  without content behind it.

---

## 11. Page-by-page UI specifications

Breakpoints: mobile < 640, tablet 640–1023, desktop ≥ 1024, wide ≥ 1440 (12-column grid,
1280 max content width, 24 px gutters).

### 11.1 Home

```
┌──────────────────────────────────────────────────────────────┐
│ Nav                                                          │
├──────────────────────────────────────────────────────────────┤
│ HERO (70vh, one full-bleed photo, rotates weekly, credited)  │
│   "Where will curiosity take you?"  (display serif, 56/64)   │
│   [ Explore a city, discover an experience, or ask anything… ]│
│   chips: December escapes · Street food · Heritage · EVs*    │
├──────────────────────────────────────────────────────────────┤
│ Mini world map (static SVG; becomes interactive on click)    │
│  + "12 countries · 140 cities verified" live counter         │
├──────────────────────────────────────────────────────────────┤
│ "Good in {current month}" – 6 city cards from best_months    │
├──────────────────────────────────────────────────────────────┤
│ Collections rail (editorial, 3-up)                           │
├──────────────────────────────────────────────────────────────┤
│ Two-column: Travel picks │ Lifestyle picks (4 cards each)    │
├──────────────────────────────────────────────────────────────┤
│ "Ask FactTrail" teaser: 3 example questions → /ask          │
├──────────────────────────────────────────────────────────────┤
│ "How we check facts" strip (3 steps, links to /about)        │
└──────────────────────────────────────────────────────────────┘
```

- **Search behaviour:** the hero search is the global search.
  - Typing shows a suggestion panel: places, entities, "Ask: {query}".
  - Enter goes to the resolver's destination.
- **Mobile:** the hero shrinks to 56vh; chips scroll sideways; the map becomes a
  "Browse the map" button that opens the full-screen map.
- **Not shown:** "Trending" until analytics data exists. Collections are editorial.

### 11.2 Explore / world map (`/world`) [NEW]

- **Desktop:** a split view. Left list panel (400 px) and right map.
  - The list shows the countries in the current view, or cities when zoomed in.
  - Filter chips: Travel · Food · Culture · Nightlife · Events, plus "Good in
    {month}".
  - Moving the map updates the list ("Search this area" button, not automatic).
- **Tablet:** the map is full width and the list is a 360 px drawer.
- **Mobile:** the map is full screen and the list is a **bottom sheet** with 3 snap
  points (peek 96 px / half / full).
- **Map:**
  - MapLibre GL + OpenFreeMap vector tiles; country fills from Natural Earth.
  - Countries with content are tinted with the brand colour.
  - City clusters cluster on the client (supercluster). Only tier 1–2 cities and
    indexable entities are sent (gzipped GeoJSON, < 300 KB).
- **Clicking a marker** opens an info panel: photo, name, 3 fact chips, "Open guide".
- **Performance:** the map bundle loads only on this route; the page shell renders first.

### 11.3 Country page (`/{country}`)

1. **Hero:** photo, country name, a one-line answer.
2. **"Know before you go" facts grid** (2×4 cards): capital, currency, languages, time
   zone, plug/voltage, driving side, emergency number, visa link (official source).
   Each card has a source dot that opens a drawer.
3. **Map of regions and top cities.**
4. **Top cities** (cards with a "good in" month badge).
5. **Regions list.**
6. **Collections.**
7. **Sources and last-checked block.**

Sections with no data are not rendered.

### 11.4 City page (`/{country}/{state}/{city}`)

1. **Editorial hero:** full-bleed photo, breadcrumb, city name, a 40–60 word answer.
2. **Quick facts strip:** best months (as a 12-month bar), time zone, nearest airport
   (sourced), local language, a currency converter (static, labelled "rate as of
   {date}" from a free official source, or omitted).
3. **Sticky in-page tabs:** Overview · See · Eat · Neighbourhoods · Itineraries · Events
   · Practical. On mobile these become a horizontal scroll chip bar.
4. **Content sections:**
   - **See / Eat:** card grids, 3-up desktop / 2-up tablet / 1-up mobile, with fact
     chips (hours, ticket, duration) on each card.
   - **Neighbourhoods:** a small map with outlined areas (when the polygon exists) and
     short cards.
   - **Itineraries:** 1/2/3-day cards → planner.
   - **Nearby destinations.**
   - **FAQ:** an accordion of 4–6 questions.
   - **Sources & verification:** counts, the newest and oldest check dates, a link to
     the full list.
5. **Desktop right rail:** a sticky mini-map of the visible cards (hover highlights the
   pin).

### 11.5 Entity / place page

```
Breadcrumb
Title (serif) · type badge · city
[ Gallery: 1 large + 4 small (desktop) / swipe carousel (mobile) ]
┌───────────── main (8 col) ─────────────┬──── rail (4 col) ─────┐
│ Answer block (40–60 words)             │ VERIFIED FACTS card    │
│ Sections (history, what to see, tips)  │  🕐 Hours ·  🎟 Ticket   │
│ Map (static image → interactive)       │  ⏱ Duration · ♿ Access │
│ Nearby (rail)                          │  each: source · checked │
│ Related experiences                    │  date · "report error"  │
│ FAQ                                    │ [Add to trip] [♡ Save]  │
│ Sources (numbered)                     │ Ask about this place ▸  │
└────────────────────────────────────────┴───────────────────────┘
```

- **Mobile:** the facts card moves directly under the title as a 2-column chip grid.
  "Add to trip / Save" becomes a sticky bottom action bar.
- **"Report an error"** opens a small form (no account). It creates an
  `editor_review` item. This is a trust signal and free quality control.
- **"Ask about this place"** opens the assistant panel, scoped to this entity.

### 11.6 Ask FactTrail (`/ask`) [NEW]

- **Layout:** one centred 720 px column; not a chat-app clone.
  - **Empty state:** a headline, 6 suggested prompt cards in 2 columns, and "What
    FactTrail can answer" (coverage list).
  - **Answer:** a short text answer with superscript footnotes, then **rich blocks**
    chosen by code: place cards, a compare table, a mini map with pins, an itinerary
    outline.
  - **Below the answer:** "Sources (n)" drawer; 3 follow-up chips; Save · Share (a
    link to a stored answer snapshot).
- **Contextual panel:** a right drawer on desktop, a full-height sheet on mobile, opened
  from entity, city and compare pages. The question is prefilled with that context.
- **Streaming:** the text streams; cards appear when the data is ready. Skeletons, not
  spinners.

### 11.7 Compare (`/compare/{a}-vs-{b}`) [NEW]

- **Two-column header:** photo + name for each side.
- **Grouped table:** Basics · When to go · Getting around · Costs (only sourced) · Food ·
  Sights.
  - Differences are highlighted with a subtle background.
  - "Not verified yet" is shown in grey.
  - Each cell has a source tooltip.
- **Mobile:** sticky column headers, horizontal swipe between groups.
- **Below the table:** a 3-line neutral summary, then "Plan a trip to A / B".

### 11.8 Trip planner (`/plan`) [NEW]

- **Step 1 (single screen):** destination, days (1–5), interests (chips), pace (relaxed
  / standard / packed).
- **Result:** day tabs.
  - **Desktop:** the left list of stops (drag to reorder), the right map with numbered
    pins and straight lines. Each stop shows hours for that weekday, duration, "~2.4
    km from previous".
  - **Mobile:** a list-first view with a "Map" toggle.
- **Actions:** Share link · Print / PDF (browser print stylesheet) · Save.

### 11.9 Search results (`/search`) [CHANGE]

- **Tabs:** All · Places · Food · Cities · Cars.
- **Left filter rail:** country, category, "open on {day}", free entry, good in
  {month}.
- **Results list + "Show map" toggle.**
- **Empty or low-confidence result:** "Did you mean…" + "Ask FactTrail".

### 11.10 Cars [NEW, Phase 6]

- **`/cars` hub:** filter bar (country, body type, powertrain EV/hybrid/ICE, price range
  from facts, range ≥ km), result cards with 4 spec chips.
- **Model page:** hero image (manufacturer press kit only with permission, otherwise
  Commons) and a **spec table grouped** by Battery & range · Charging · Performance ·
  Safety · Dimensions · Warranty. Each row has a source and date. "Available in" country
  chips with price ranges.
- **Compare:** up to 4 models, sticky header row, "show differences only" toggle.

### 11.11 Admin [CHANGE]

- **`/admin/pipeline` [NEW]:**
  - Funnel by stage, last run, spend this month vs cap.
  - Gate failure reasons (bar chart).
  - Dead jobs (retry button), conflicts queue, sample-review queue.
- **`/admin/queue` [CHANGE]:** gate results, judge notes, a side-by-side diff of
  versions, approve / reject / edit.
- **`/admin/metrics` [NEW]:** the KPIs in §21.

---

## 12. Design system recommendations [NEW]

Evolve the current tokens; do not throw them away. The fact-chip palettes and the
`data-accent` category colours stay.

| Token group | Spec |
|---|---|
| Type | Display: **Newsreader** or **Fraunces** (serif, OFL licence, self-hosted, `font-display: swap`). UI and body: **Inter** (OFL). Scale: 12/14/16/18/22/28/36/48/56 with 1.5 body line-height and 1.15 display |
| Colour | Canvas: warm off-white `paper`; text: near-black `ink`; one brand colour: deep teal (also the "verified" signal). Category accents: existing. States: success, warning (fact due for re-check), danger (conflict). All text ≥ 4.5:1 (existing rule: `-700` at body size). Dark mode: Phase 2, using the same tokens |
| Spacing | 4-px base; scale 4/8/12/16/24/32/48/64/96 |
| Radius | 6 (inputs, chips), 12 (cards), 20 (sheets). **No pill-shaped big cards** |
| Elevation | 2 levels only (card hover, overlays); hairline borders preferred |
| Images | 3:2 cards, 16:9 heroes, focal point from the admin (exists). Credit line on hover/tap. Blur-up placeholders |
| Cards | Place card: image, type badge, name, 1-line answer, ≤ 3 fact chips. Hover: image zoom 1.03 over 200 ms; no lift |
| Fact chip | Icon + label + value; tap/hover shows source, checked date and confidence. Expired facts never render (rule exists) |
| Buttons | Primary (teal solid), secondary (outline), ghost; 40 px desktop / 44 px touch targets |
| Inputs & search | 48 px search with leading icon, `/` keyboard shortcut, results panel with keyboard navigation |
| Filters | Chips (multi-select), a drawer on mobile with an "Apply (n)" count |
| Tables | Zebra-free, sticky header, numeric right-aligned, source icon per cell |
| Map | Muted base style; brand pins; numbered itinerary pins; attribution always visible |
| Modals / drawers | Right drawer (desktop), bottom sheet (mobile), focus trap, Esc closes |
| Badges | Type, "Verified {date}", "Due for re-check", "AI-assisted" |
| Loading | Skeletons sized like the real content (no layout shift) |
| Empty states | Say what we cover plus one action |
| Errors | Friendly copy, retry, report link |
| Motion | 150–250 ms ease-out on opacity and transform only; respects `prefers-reduced-motion` |
| Accessibility | WCAG 2.2 AA, visible focus rings, map content also available as a list, alt text gate (G7) |
| Performance budgets | LCP < 2.5 s (p75 mobile), INP < 200 ms, CLS < 0.1; JS < 120 KB gzipped on content pages; map and assistant code split |

Deliverable: a `/design` route listing every component and state (a living style
guide), plus Playwright screenshot tests for each component.

---

## 13. Global expansion strategy

**Challenge to the earlier plan:** 300 cities in 10 countries, including the US, UK,
France, Italy and Japan, puts a new domain against Google AI Mode, Tripadvisor, Lonely
Planet and national giants in the hardest search results there are. **[REC] Go where
FactTrail has an audience and an edge first.**

**Recommended order:**

| Wave | Countries | Why |
|---|---|---|
| 0 (now → day 45) | **India deep**: ~40 cities, 6 → 15 states | Existing base, Indian audience, owner's market, many official sources (ASI, state tourism) |
| 1 (day 45 → 90) | **UAE, Thailand, Singapore, Vietnam** | The largest and fastest-growing Indian outbound markets (§3.5); English sources are strong; short trips suit itineraries |
| 2 (month 4–6) | Indonesia (Bali), Sri Lanka, Nepal, Malaysia, Saudi Arabia | Same audience, lower competition |
| 3 (month 6+) | Japan, UK, France, Italy, USA | Only when waves 0–2 show organic growth; these need a stronger domain |

The earlier list (India, UAE, Thailand, Singapore, Japan, UK, USA, France, Italy,
Indonesia) is **reordered**, not dropped.

**City tiers:**
- **T1:** capitals and top tourism cities. Full guide.
- **T2:** notable cities. Guide once demand appears.
- **T3:** every other GeoNames city above 15k population. A searchable stub,
  **noindex**.

Demand signals that promote a city from T3 to T2:
- Our own search log ("no coverage" queries).
- Search Console impressions on stubs.
- Assistant questions.

**Localisation:**
- Currency shown in the local currency with an INR helper (stated date).
- Metric units with an imperial toggle for the US and UK.
- Local names alongside English (GeoNames alternate names, `lang` attribute).
- 24-hour times in local time with the time zone shown.
- Date format by locale.

**Regulations:**
- Visa information is **link-only to official sources** (rules change too fast to
  restate).
- Alcohol and nightlife content respects local law (e.g. UAE licensing notes as sourced
  facts).
- Consent banner only if non-essential cookies are introduced (the recommended
  analytics is cookie-less).

**Language:**
- English only until Wave 2.
- Then Hindi for India pages if Search Console shows Hindi queries [ASSUMPTION].
- `hreflang` only when real translations exist; never machine-translate the whole site
  and index it.

---

## 14. Search and discovery architecture

**[CHANGE] Extend the existing 4-stage resolver; no new search engine.**

1. **Stage 0–1:** learned routes + gazetteer, extended with the world gazetteer (~27k
   cities, alternate names, ISO codes, airport codes from OurAirports, public domain).
   Ranked by tier and population.
2. **Stage 2:** trigram (pg_trgm) with `unaccent` (München = Munchen).
3. **Stage 3:** Postgres full text with weighted fields (name > aliases > answer >
   blurb), one `tsvector` per entity, language-aware.
4. **[NEW] Stage 3b, natural-language queries.**
   - Applies to queries with ≥ 4 words or question words ("best beaches in Thailand",
     "vegetarian food Singapore", "historical places near Jaipur").
   - Haiku 5.5 turns the query into a typed filter `{place, radius_km, category,
     type_key, attrs, month}`.
   - SQL runs the filter; the result is cached in `query_routes`.
   - This is the same "model reads the query, database picks the answer" pattern
     EvenStocks uses in production.
5. **Stage 4:** coverage fallback + "Ask FactTrail".

- **Location awareness:** "near me" asks for browser location only on tap; nothing is
  stored.
- **"Near X":** the earthdistance / cube Postgres extensions (or PostGIS if polygon
  work grows).
- **Semantic / vector search: not now.**
  - Add **pgvector inside the existing Postgres** only if the search log shows > 10 % of
    queries unresolved after stage 3b.
  - No separate vector database.
- **Analytics:** the existing `search_log`, plus `clicked_result` and `result_rank`.
  - KPI: search success = a click within 30 s.
  - A "no result" report feeds the expansion queue.

---

## 15. SEO and GEO strategy

**Technical:**
- **Hosts:** one host (`www` → apex 301); canonical on every page.
- **Index control:** the noindex flag drives both the meta tag and sitemap inclusion.
- **Sitemaps:** a sitemap index split per country and per type (`cities`, `entities`,
  `collections`), with `lastmod` = the newest fact check.
- **URLs:** trailing-slash policy fixed. `?filter` parameters are noindex + canonical to
  the clean URL.
- **India URLs:** unchanged (`/india/...` remains valid because `india` becomes the
  country slug).
- **Crawl budget:** T3 stubs are noindex and excluded from the sitemap. Internal links
  to stubs are kept minimal; no links to empty filter combinations.
- **Internal linking:**
  - Breadcrumbs, parent ↔ child, nearby (geo), same type in other cities ("other
    forts"), and collections.
  - Generated from data, capped at about 30 links per page.
- **Structured data (only what is true and eligible):**
  - `Organization`, `WebSite`, `BreadcrumbList`, `TouristDestination` / `City` /
    `Country` (Place), `TouristAttraction`, `Restaurant` (no aggregate rating),
    `Event` (only with official dates), `ItemList` for collections, `ImageObject` with
    licence/creator, `Car` / `Product` with **no ratings**.
  - `FAQPage` is kept for meaning only (no rich result since 2026, §3.3).
  - Never `Review`, `AggregateRating` or `HowTo`.
- **Tools:**
  - Google Search Console + **Bing Webmaster Tools** (Bing feeds ChatGPT search).
  - IndexNow on publish (Bing, Yandex).
  - Core Web Vitals from Cloudflare Web Analytics and CrUX.
- **Images:**
  - AVIF/WebP via the Next optimiser.
  - Prewarm after deploy (exists).
  - Descriptive alt text (gate G7).
  - Image sitemap entries for heroes.

**GEO (AI visibility):**
- **Answer block:** a 40–60 word, self-contained "answer" at the top of every page
  (exists — keep it).
- **Facts as plain HTML:** facts rendered as text, not only in JSON-LD, so crawlers and
  AI engines can read them.
- **`llms.txt`:** with a coverage summary and a link to the fact API.
- **FactTrail MCP server + ChatGPT app (Phase 5):**
  - Read-only tools: `find_place`, `place_facts`, `best_time_to_visit`, `compare`,
    `nearby`.
  - Every response carries the page URL to cite.
  - The pattern is proven in-house: EvenStocks runs one with OAuth and per-user keys.
- **Freshness:** "Facts checked on {date}" is visible on the page and is the
  `dateModified` value.

**Distribution:**
- Share cards (Open Graph images generated per city, entity and compare page).
- Shareable itinerary links.
- A monthly "Good in {month}" collection posted to social media.
- An email newsletter only after 1,000 monthly returning visitors [REC].
- Instagram and Telegram tooling already exists for EvenStocks and can be adapted
  later.

**No ranking promises.** Success is measured in §21.

---

## 16. Monetisation strategy

Ranked for a small team with low traffic. Nothing is allowed to change rankings or which
facts are shown.

| # | Option | When | Notes |
|---|---|---|---|
| 1 | **Experience affiliate** (GetYourGuide ~7–10 %, Viator ~4–8 %; verify current terms) | Phase 4 | "Book a tour" box on entity pages, labelled "Affiliate link"; placement fixed by template, never by commission |
| 2 | **Hotel affiliate** (Booking.com or Agoda via a network such as Travelpayouts) | Phase 4 | On "stays" pages only; no prices shown by us |
| 3 | Display ads (AdSense first) | After ~25k sessions/month [ASSUMPTION] | Ad slots already reserve height (exists); keep CLS 0 |
| 4 | Sponsored collections by tourism boards | Phase 7 | Clearly labelled; separate from organic rankings; never alters facts |
| 5 | **Fact API / MCP for businesses** (B2B destination data) | Phase 7 | Only for non-ODbL data, or pass ODbL through as ODbL |
| 6 | Premium planner (offline PDF, unlimited saves) | Only if planner use is strong | Low priority |
| 7 | Car leads to dealers | Phase 6+, opt-in only | Consent required; no lead resale |

---

## 17. Infrastructure and security

**P0 — before any growth:**

| Item | Recommendation |
|---|---|
| **Resource isolation** | Compose limits: app `cpus 1.0 / mem 1g`, postgres `cpus 1.0 / mem 1g` (`shared_buffers 256MB`), redis `mem 128m`, pipeline `cpus 0.5 / mem 768m`. Builds run with `nice -n 15`, outside EvenStocks' busy hours. A max image cache size |
| **Backups** | Nightly `pg_dump -Fc` → Google Drive (existing rclone remote), 14 daily + 8 weekly; `public/media` synced weekly; a log and a WhatsApp/email alert on failure (EvenStocks rule: a skipped upload is a failure). **Monthly restore drill** into a scratch database with a row-count check |
| **Staging** | A second compose project `facttrail-staging` on `127.0.0.1:3301` with database `facttrail_staging` (a nightly copy of prod data), behind basic auth at `staging.facttrailfacts.com`, `noindex`. Every change ships to staging first |
| **ISR** | Pages are rendered on demand and cached (`revalidate` 1 day); the publish action calls `revalidatePath`. The build no longer needs the database (removes the host-network build hack) |
| **Tests** | Vitest: `queries.ts` rules, `routes.ts`, gates, `facts.ts` TTL. Playwright: one smoke test per page type at 390/1440, measuring rendered image size (hard rule 3), plus axe accessibility checks. Run in a GitHub Action + before deploy |
| **Monitoring** | Uptime check every 5 min (free external pinger) on `/` and `/api/health`; daily 5xx count from nginx logs; client errors posted to `/api/client-error` → table (the pattern EvenStocks uses); a disk alert at 85 % |
| **Security** | Admin behind Cloudflare Access or an IP allowlist + rate-limited login; CSP and security headers; zod on every input; parameterised SQL only (Drizzle); secrets only in `.env` (never committed, rule exists); `npm audit --omit=dev` = 0 gate; Dependabot |
| **Rate limits** | Ask/Plan/Compare: 20 requests per IP per hour anonymously, Cloudflare bot protection; a monthly API spend cap set in the Anthropic console |

**P1:**
- **Disk:** images on local disk until ~10 GB, then **Cloudflare R2** (no egress fees;
  storage cost is low [ASSUMPTION: check current R2 pricing]). The disk is 82 % full
  today, so set a hard cap of 8 GB on FactTrail media.
- **Jobs:** a systemd timer + a Node worker reading `content_jobs` (Postgres
  `FOR UPDATE SKIP LOCKED`). No new queue product.
- **Indexes:**
  - GIN trigram on names and aliases.
  - GIN on `tsvector`.
  - B-tree on `(state, indexable)`, `next_recheck_at` and `(city_id, category)`
    (some exist).
  - A spatial index once geo queries grow.

**P2:**
- Move FactTrail to its own small VM if pipeline or traffic load conflicts with
  EvenStocks [ASSUMPTION: an e2-medium-class VM is a modest monthly cost].

---

## 18. Phased implementation roadmap

Complexity: S (< 1 week), M (1–2 weeks), L (2–4 weeks). Priority: P0 (must) → P3
(later).

```mermaid
flowchart LR
  P0[P0 Safety & hygiene] --> P1[P1 Design system & templates]
  P0 --> P2[P2 World data, map, search]
  P1 --> P4
  P2 --> P3[P3 Verified content pipeline]
  P3 --> P4[P4 Travel & Lifestyle waves 0–1]
  P4 --> P5[P5 Ask · Compare · Plan · MCP]
  P4 --> P6[P6 Cars: India EVs]
  P5 --> P7[P7 Expansion, monetisation, growth]
  P6 --> P7
```

Phases 1 and 2 can run in parallel.

### Phase 0 — Safety, hygiene, rebrand (S · P0)

- **Objectives:** a safe base. Nothing in FactTrail can hurt EvenStocks or lose data.
- **Features and work:**
  - Commit the rebrand.
  - `www` → apex 301.
  - Docker resource limits.
  - Nightly backup + restore drill.
  - Staging stack.
  - ISR (remove build-time database dependency).
  - Vitest + Playwright smoke + axe.
  - Uptime and error logging.
  - Cloudflare Web Analytics.
  - GSC + Bing verification.
  - Update `CLAUDE.md`.
- **Database:** none. Backups only.
- **Risks:** ISR changes caching behaviour. Mitigate by testing on staging first.
- **Testing:**
  - Every existing URL returns 200 with an unchanged canonical.
  - A restore drill passes.
  - Limits are visible in `docker stats`.
- **Done when:** all of the above have been verified on prod by the owner.

### Phase 1 — Product identity and design system (M · P0, parallel with Phase 2)

- **Objectives:** a premium, consistent UI before scaling content.
- **Work:**
  - Tokens, fonts and components per §12.
  - `/design` style guide.
  - Redesigned home, city, entity, category and search pages per §11, still on the
    current 8 cities.
  - New navigation and mobile bottom bar.
  - Report-an-error form.
  - Source drawer.
  - AI-disclosure footer.
- **Database:** `error_reports` [NEW].
- **Risks:**
  - Breaking hard rules 1–3 (server-only env imports, `relative` clipping, rendered
    pixels).
  - Mitigation: the Playwright pixel checks.
- **Testing:**
  - Screenshots at 390/768/1440 in light mode.
  - Lighthouse mobile ≥ 90 performance, 100 accessibility on the 5 templates.
  - CWV budgets met.
- **Done when:** the owner approves on staging; prod is deployed and the old URLs are
  unchanged.

### Phase 2 — World geography, map, search (M · P0)

- **Database:**
  - Geography columns (§B of the earlier plan): `iso2/iso3`, `currency`, `languages`,
    `population`, `geonames_id`, `wikidata_id`, `timezone`, `tier`, `indexable`.
  - `source_type` enum + `geonames`.
  - The `unaccent` extension.
- **Backend:**
  - `scripts/import-geo.ts` (idempotent; matches existing India rows by GeoNames ID).
  - `[country]` route generalisation.
  - Reserved slugs.
  - Sitemap index.
  - Gazetteer stage.
- **Frontend:**
  - `/world` map + list.
  - Country page.
  - Place picker in the search sheet.
- **Risks:**
  - Slug clashes.
  - Map bundle size.
  - The import touching existing rows (dry run on staging).
- **Testing:**
  - Counts match the GeoNames files.
  - "bombay", "münchen" and "bkk" resolve correctly.
  - India URLs are unchanged.
  - All new stubs are noindex.
- **Done when:** the world is browsable and searchable, and the sitemap contains only
  indexable pages.

### Phase 3 — Verified content pipeline (L · P0)

- **Database:**
  - `raw_documents`, `content_jobs`, `page_versions`, `content_scores`,
    `fact_conflicts`.
  - Source `tier/licence/hash/status`.
  - `fact_sources.quote`.
  - Computed confidence.
  - OSM tables flagged `odbl`.
- **Backend:**
  - Collectors (GeoNames, Wikidata SPARQL, Geofabrik extracts via osmium, Wikivoyage
    and Wikipedia text for research only, official URLs).
  - Extract / verify / write / judge / rewrite / publish.
  - Gates G1–G9.
  - Budget and spend caps.
  - Dead-letter handling.
- **AI:**
  - Prompts versioned in the repo.
  - `docs/STYLE.md` and `docs/RUBRIC.md`.
  - Batch API.
- **UI:** `/admin/pipeline`, the extended queue with diffs.
- **Risks:**
  - Hallucinated facts (G1/G3).
  - Licence leaks (G4).
  - Cost (caps).
  - Load (limits, night runs).
- **Testing:**
  - Planted fake numbers, conflicts and copied CC BY-SA text are each caught.
  - A 3-city dry run.
  - **Calibration:** the owner rates 20 pages; the judge agrees on ≥ 17.
- **Done when:** 20 pages pass all gates and the owner's review, and cost per page is
  measured.

### Phase 4 — Travel and Lifestyle, waves 0–1 (L · P0/P1)

- **Work:**
  - New categories.
  - Collections, itineraries (static), events.
  - Neighbourhoods.
  - Affiliate boxes (experiences, stays).
- **Content:** India ~40 cities, then UAE, Thailand, Singapore and Vietnam: **~120 cities
  and ~2,000 entities by day 90 [target]**.
- **Risks:**
  - Indexing too fast. Release about 100 pages a week; watch Search Console coverage.
- **Testing:** per wave, Rich Results tests, IndexNow responses, gate-failure share,
  CWV.
- **Done when:** waves 0–1 are live and the metrics are being tracked.

### Phase 5 — Ask, Compare, Plan, MCP (M–L · P1)

- **Database:** `ask_log` (question, intent, fact IDs used, latency, cost; no personal
  data), `shared_snapshots`.
- **Backend:** intent parser (Haiku), answer composer, footnote renderer, compare
  builder, planner (haversine), MCP server + OAuth, `llms.txt`.
- **Frontend:** `/ask`, the contextual panel, `/compare/*`, `/plan`.
- **Risks:**
  - Ungrounded answers. Mitigated by a code check that every claim has a fact ID; if
    not, the answer is replaced with a coverage message.
  - Abuse and cost. Mitigated by rate limits and caps.
- **Testing:**
  - 100 real questions from the search log.
  - Groundedness 100 %.
  - Refusals with a link to coverage.
  - p95 latency < 4 s.
- **Done when:** a public beta with a feedback button is live.

### Phase 6 — Cars: India EVs (L · P2)

- **Database:** the car tables and fact types from §7.
- **Data:** official spec sheets, Bharat NCAP, OSM charging stations.
- **UI:** §11.10.
- **Risks:**
  - Spec errors (G1–G3).
  - Market-variant confusion. Mitigated by keying specs by variant and market.
- **Done when:** ~40 EV models are live with compare and charging by city.

### Phase 7 — Expansion, monetisation, growth (ongoing · P2/P3)

- Wave 2–3 countries.
- Hindi pilot.
- Newsletter.
- Display ads.
- Tourism-board collections.
- Data API.
- Optional accounts.

### MVP vs later

- **MVP (Phases 0–4, 90 days):**
  - Safety baseline.
  - Redesign.
  - World stubs + map + search.
  - Pipeline with gates.
  - ~120 excellent cities.
  - Affiliate boxes.
- **Phase 5 (next):** Ask / Compare / Plan / MCP.
- **Later:** Cars, accounts, multilingual, ads, API, routing engine.

---

## 19. Database and architecture changes (summary)

| Table / object | Status | Change |
|---|---|---|
| `countries`, `states`, `cities` | CHANGE | ISO, currency, languages, population, GeoNames/Wikidata IDs, timezone, tier, `indexable`, continent |
| `entities` | CHANGE | `indexable`, `tsvector` column, new categories in the enum |
| `facts` | CHANGE | Computed `confidence`, `corroboration_count`, new fact types (visa_link, plug, driving_side, emergency, best_months, ticket, range_km…) |
| `sources` | CHANGE | `tier`, `licence`, `retrieved_at`, `content_hash`, `status`, `last_checked_at` |
| `fact_sources` | CHANGE | `quote`, `retrieved_at` |
| `fact_conflicts` | NEW | Disagreeing sources held for review |
| `raw_documents` | NEW | Fetched text, licence, hash |
| `content_jobs` | NEW | Stage machine with idempotency + dead letters |
| `page_versions`, `content_scores` | NEW | Every version, every gate result |
| `osm_pois` | NEW | ODbL-flagged derived data, kept separate |
| `error_reports` | NEW | Public "report an error" |
| `ask_log`, `shared_snapshots` | NEW | Assistant analytics (no personal data), shared answers and trips |
| `events_analytics` | NEW | First-party product events (search click, save, share) |
| `car_*` | NEW (Phase 6) | Brands, models, variants, market availability |
| Extensions | NEW | `pg_trgm` (likely exists), `unaccent`, `cube` + `earthdistance`; pgvector only if proven |

All migrations: staging first, then a `pg_dump` before production, applied one file at a
time with `SET lock_timeout='5s'` (a lesson from EvenStocks).

---

## 20. Testing and acceptance criteria

| Layer | Tooling | Must pass |
|---|---|---|
| Unit | Vitest | The 3 render rules, URL builder, TTL/expiry, confidence calculation, gates G1–G7 |
| Pipeline | Fixture runs | Planted errors are caught (fake number, conflict, copied BY-SA text, bad licence, coordinates outside the city) |
| UI | Playwright | Every template at 390/768/1440; rendered image size > 0 and `naturalWidth` > 0; no console errors; axe: 0 serious issues |
| Performance | Lighthouse CI + CrUX | Mobile LCP < 2.5 s, INP < 200 ms, CLS < 0.1 |
| SEO | Custom checker | One canonical, valid JSON-LD, sitemap = indexable set, no noindex page in the sitemap, `www` 301 |
| Assistant | 100-question eval from real logs | 100 % of claims footnoted to facts; 0 invented facts; coverage fallback works |
| Ops | Drills | Monthly restore; limits enforced; spend cap stops the run |

**Global definition of done:**
- Verified on staging, then on prod.
- The owner has seen it.
- Metrics are wired.
- Documentation is updated.

---

## 21. KPIs and success metrics

| KPI | Definition | 90-day target [ASSUMPTION — baselines are ~0 today] |
|---|---|---|
| Indexable pages | Pages passing all gates | 2,000+ |
| Gate pass rate | First-pass / after-rewrite | ≥ 60 % / ≥ 85 % |
| Multi-source facts | Facts with ≥ 2 independent sources | ≥ 50 % |
| Fact freshness | Rendered facts checked within their TTL | 100 % (rule-enforced) |
| Cost per published page | API dollars / indexable pages | ≤ $0.15 |
| Organic clicks | Search Console | Upward trend; first 1,000 clicks/month |
| AI referrals | Sessions from chatgpt.com, perplexity.ai, gemini, claude | Tracked; first 100/month |
| Search success | Searches followed by a result click within 30 s | ≥ 70 % |
| Engagement | Median engaged time on entity pages | ≥ 45 s |
| Return visitors | 28-day returning share | Tracked |
| Saves / shares | Saves and itinerary shares per 1,000 sessions | Tracked from Phase 5 |
| Error reports resolved | Within 7 days | ≥ 90 % |
| Revenue per 1,000 sessions | Affiliate + ads | Tracked from Phase 4 |
| Infrastructure impact | EvenStocks p95 latency during pipeline runs | No change |

**Analytics architecture [REC]:**
- Cloudflare Web Analytics (free, cookie-less).
- First-party `events_analytics` for product events.
- Search Console + Bing APIs pulled weekly.
- One owner dashboard at `/admin/metrics`.
- No third-party trackers; no consent banner needed.

---

## 22. Risks and mitigation

| Risk | Impact | Mitigation |
|---|---|---|
| Google treats the site as scaled AI content | Severe | Noindex until all gates pass; slow weekly releases; sources visible; human review mode (§23); no T3 stubs indexed |
| FactTrail load degrades EvenStocks | Severe | Docker limits, night runs, own API budget; move to its own VM if needed |
| Data loss | Severe | Nightly backups + monthly restore drill |
| Licence breach (BY-SA, ODbL, Unsplash) | High | Gate G4, separate ODbL tables, no Unsplash self-hosting, attribution page |
| Hallucinated facts in prose or Ask | High | G1/G3, fact-ID footnotes required, a code check replaces ungrounded answers |
| Cost overrun | Medium | Batch API, per-run and monthly caps |
| Disk full (82 % now) | Medium | 8 GB media cap; R2 when exceeded; alert at 85 % |
| Big-country competition | Medium | Wave order (§13) |
| Owner time for reviews | Medium | Sampling-based review after calibration; the queue sorted by risk |
| Cars data errors | Medium | Specs keyed by variant and market; official sources only |

---

## 23. Decisions requiring owner approval

**Decided by the owner on 2026-12-16:**
- **Item 1, review mode:** option (b). The owner reviews the first 200 pages, then a 10 % sample plus every high-risk page.
- **Item 2, AI compute:** the **Claude CLI with Sonnet**, on the existing subscription, not the API. Batches run at night in small chunks and pause when the plan's allowance is low, so EvenStocks keeps priority. The Batch API costs in §8.2 therefore do not apply. Opus judging also moves to the CLI.
- **Item 3, country order:** India first, then the UAE, Thailand, Singapore and Vietnam.
- **Item 10, spend cap:** not needed, because no API is used.


1. **Review mode for AI pages.** Google says AI content should be manually fact-checked
   (§3.3).
   - **(a)** A person reviews every page before indexing (safest, slow).
   - **(b) [REC]** A person reviews **every page for the first 200**. After that, all
     critical gates + a reviewed **10 % random sample** + 100 % of high-risk types
     (events, prices, safety).
   - **(c)** Auto-publish on gates only (the earlier choice; highest risk).
2. **AI compute.**
   - **[REC]** The Anthropic API with Batch and its own spend cap (~$25 for the 90-day
     MVP content, plus Ask usage).
   - Alternative: the shared Claude CLI subscription (affects EvenStocks; terms risk).
3. **Country order:** India deep → UAE, Thailand, Singapore, Vietnam first (instead of
   Japan, UK, USA, France, Italy).
4. **Information architecture:** one place-first product + a separate Cars section; Cars
   delayed to Phase 6 and narrowed to India EVs.
5. **Brand line:** "Explore the world. Every fact checked." (hero: "Where will curiosity
   take you?")
6. **Fonts:** Newsreader or Fraunces (display) + Inter.
7. **Image providers:** add a Pexels key (recommended); skip Unsplash (it requires
   hotlinking).
8. **Staging subdomain and basic auth:** `staging.facttrailfacts.com`.
9. **Affiliate partners:** GetYourGuide and/or Viator; Booking or Agoda; accounts in the
   owner's name.
10. **Monthly AI spend cap:** e.g. $50.
11. **Later:** whether FactTrail moves to its own VM.

---

## 24. Final recommended MVP scope (90 days)

**In:**
- Phase 0 safety baseline.
- Design system + 5 redesigned templates.
- World gazetteer, map and search (all countries searchable, stubs noindex).
- The verified pipeline with gates G1–G9 and calibration.
- India (~40 cities) + UAE, Thailand, Singapore, Vietnam: ~120 cities, ~2,000 entities.
- Collections and static itineraries.
- Affiliate boxes.
- Analytics and the metrics dashboard.

**Out (until the MVP shows traction):**
- Ask / Compare / Plan (start in Phase 5, right after).
- Cars, accounts, multilingual, ads, API, routing, reviews, prices, news.

---

### Top 10 highest-impact improvements

1. Backups + restore drill + Docker limits (protects both products).
2. ISR instead of build-time rendering (unblocks scale and the build hack).
3. Hard quality gates G1–G6 with noindex-until-pass.
4. Source tiers, corroboration and conflict holds (turns "sourced" into "verified").
5. Design system and redesigned templates before mass content.
6. A map-first explore experience with a mobile bottom sheet.
7. Expansion order where FactTrail has an audience (India → short-haul Asia).
8. Ask FactTrail answering only from facts, with footnotes.
9. An MCP server + `llms.txt` so AI assistants can cite FactTrail.
10. A visible "checked on" date and a "report an error" button on every page.

### Top 10 features NOT to build yet

1. User reviews or star ratings.
2. Hotel or flight price search and booking.
3. A self-hosted routing engine (RAM-heavy).
4. A vector database (pgvector only if the search log proves the need).
5. Machine-translated multilingual site.
6. Indexable pages for all 27k cities.
7. A full car-review section or auto news.
8. User accounts and social features.
9. Display ads before meaningful traffic.
10. Personalisation based on tracking.

### First 30 days

- **Week 1:**
  - Commit the rebrand, `www` 301, Docker limits.
  - Nightly backup + first restore drill.
  - Staging stack.
  - Search Console + Bing + Cloudflare analytics.
- **Week 2:**
  - ISR migration on staging → prod.
  - Vitest + Playwright smoke + axe in CI.
  - Uptime and error logging.
- **Weeks 2–4:**
  - Design tokens, fonts, components, `/design`.
  - Redesigned home, city and entity pages on the existing 8 cities.
- **Weeks 3–4:**
  - GeoNames/Wikidata import on staging.
  - `[country]` routes.
  - Reserved slugs.
  - Sitemap index.
  - Gazetteer stage.
- **Decisions needed by day 7:** the §23 items 1, 2, 3 and 10.

### First 90 days

- **Days 31–45:**
  - `/world` map and country pages live.
  - Pipeline tables, collectors (Geofabrik extracts, Wikidata, official sources).
  - Extract, verify, write, judge and gates.
  - Admin pipeline page.
  - 3-city dry run + owner calibration (20 pages).
- **Days 46–60:**
  - Wave 0: India to ~40 cities (released about 100 pages a week).
  - Collections and static itineraries.
  - Report-an-error.
  - Affiliate boxes.
- **Days 61–90:**
  - Wave 1: UAE, Thailand, Singapore, Vietnam.
  - Metrics dashboard.
  - First Search Console review.
  - Start Phase 5 (Ask + MCP) design.

### Final product vision (one paragraph)

FactTrail is the place on the web, and inside AI assistants, where travellers find out
what is actually true about a destination right now. It offers a beautiful, map-first way
to explore countries, cities, food and experiences. Every fact on it carries its source
and the date it was checked, and an assistant answers only from those facts. It starts
with India and the places Indians love to visit, grows city by city only when a page is
genuinely excellent, and earns trust first and money second.
