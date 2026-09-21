# Wandergrid

India destination knowledge platform. Places, food, culture and experiences,
city by city — where every factual claim carries a source, a verification date
and an expiry.

The product argument is in one sentence: this is not a travel blog with a CMS
bolted on, it is a structured destination database that renders pages. That is
what makes search, recommendations, freshness and assisted drafting scale past
the first twenty cities.

---

## What exists today

| | |
|---|---|
| Public pages | 84 pre-rendered — home, India, 6 states, 8 cities, 20 category pages, 32 entries, 11 themes |
| Content | 32 entries, 128 sourced facts, 76 nearby-graph edges |
| Photography | 155 licensed images, self-hosted, each with creator, licence and attribution stored. Every city and entry has a hero. |
| CMS | Dashboard, approval queue, entry editor, media clearing, source registry, search log |
| Search | Four-stage resolver that learns routes as it runs |

---

## Running it locally

### 1. Database

Either Docker:

```bash
docker compose up -d postgres redis
```

…or any Postgres 16+ reachable on the URL in `.env.local`. The only
requirements are the `pg_trgm` and `unaccent` extensions, which
`docker/postgres-init/01-extensions.sql` creates for you.

> **On this machine specifically:** Docker Desktop's backend was crashing on
> startup (its Model Runner service), so local Postgres runs from the official
> Windows binaries instead, with its data directory beside the project. Nothing
> about the app changes — only where the database process comes from. The
> server deploy uses Docker as normal.
>
> ```powershell
> .\scripts\start-all.ps1   # Postgres + app
> .\scripts\stop-all.ps1    # both
> ```
>
> The Postgres log lives in `.pglogs/`, deliberately outside the data
> directory — see the last note at the end of this file. To move to Docker
> later, start the container and re-run `db:migrate` and `db:seed` — the schema
> and seed are the source of truth, not the data directory.

### 2. Configure

```bash
cp .env.example .env.local
```

`DATABASE_URL` and `SESSION_SECRET` are the only two that must be set to run.
Image-provider keys are optional — Wikimedia and Openverse need none.

### 3. Schema and content

```bash
npm install
npm run db:migrate
npm run db:seed
```

### 4. Photography

```bash
npm run images:fetch -- --gallery   # find and attach imagery
npm run images:localize             # re-host what we are licensed to re-host
```

The first searches the configured providers, stores a complete rights record
for each asset, and attaches heroes and galleries. Wikimedia and Pexels assets
are cleared automatically because their licences are machine-verifiable;
Unsplash and Openverse assets wait for an editor in the media library.

The second is not optional in practice. Hotlinking Wikimedia does not survive a
real page: an entity page requests a hero, five gallery frames and a related
rail at once, Commons rate-limits that burst with a 429, and Next's optimiser
reports it as "upstream response is invalid" — so the first visitor and every
crawler see broken pictures. CC and public-domain licences permit re-hosting
as long as attribution travels with the file, which it does, so those assets
are copied into `public/media/` and served from our own origin. Unsplash is
excluded by provider terms and keeps hotlinking; that exclusion is enforced in
the script, not left to memory.

`public/media/` is gitignored and currently about 115 MB. After a fresh clone,
re-run `npm run images:localize` to repopulate it.

### 5. Run

```bash
npm run dev
```

- Site — http://localhost:3000
- CMS — http://localhost:3000/admin
  (`admin@wandergrid.local` / `wandergrid-admin`, created by the seed)

---

## Deploying

The Docker setup is the same artifact locally and on the server; only the
overlay changes.

```bash
# on the server, from the project root
cp .env.example .env         # fill it in — the deploy refuses a placeholder secret
openssl rand -base64 48      # SESSION_SECRET
./scripts/deploy.sh
```

`deploy.sh` builds before it stops anything, applies migrations, brings the app
up behind nginx and then smoke-tests six real URLs. A failed check exits
non-zero rather than leaving a broken site running quietly.

TLS certificates go in `docker/certs/` as `fullchain.pem` and `privkey.pem`.

---

## How the pieces fit

### The content model

Facts live apart from the prose that reports them. A `content_blocks` row is
copy; a `facts` row is a claim with a type, a TTL, a verification date and a
computed expiry, joined to the `sources` that support it. That separation is
what lets the copy be rewritten without losing the evidence.

Three rules are enforced in `lib/queries.ts` rather than left to convention,
so no page can forget one:

1. Only `published` rows reach the public site.
2. An expired fact does not render — the chip simply disappears.
3. An image without `cleared_at` never renders, at any size.

### Fact expiry

Each fact type carries its own shelf life (`lib/facts.ts`), and the chip prints
it. A price is trusted for 90 days, opening hours 180, how long a visit takes
730. When a claim lapses it leaves the page and the entry appears in the CMS
re-check queue. Re-verifying is one click and resets the clock; it is audited
separately from an edit, so "we checked and nothing changed" and "we changed
it" stay distinct events.

### Search

Four stages, each falling through only on failure, with the stage that answered
reported back:

1. **Gazetteer** — in-memory city aliases, neighbourhoods and a category
   lexicon. Target ~85% of traffic; it is a dictionary lookup and it is why
   search feels instant.
2. **Trigram** — typos, via `pg_trgm`. "jaipour" → Jaipur.
3. **Full-text** — paraphrases that still share vocabulary with the corpus.
4. **Fallback** — never a dead end. Sends the reader to the nearest real
   surface and says that it is a fallback.

Anything stages 2–4 resolve is promoted into `query_routes`, so the second
person to type it gets an instant answer. `/admin/search` shows which stage is
carrying traffic and what is still falling through — that list is the content
roadmap in raw form.

### Images

`lib/images/` holds one adapter per provider behind a single interface whose
return type is rights-complete by construction: there is no way to return a
candidate without a licence and an attribution string.

Provider order is a policy decision, not an implementation detail — Wikimedia
(best for monuments, no key), Pexels (food and streets), Unsplash (premium
city work), Openverse (last, every result needs a manual check).

Two provider terms are encoded in the adapters rather than left to a caller to
remember: Unsplash assets are never re-hosted and their download endpoint fires
on selection, and every Wikimedia file has its licence checked individually
because Commons holds CC0 and non-free files side by side.

### Ads

Slots reserve their exact height whether or not an ad loads, because an ad unit
that expands after paint is the largest single source of layout shift on a
content site. Nothing renders above the fold on an entry page. With no client
ID configured the slot renders as a labelled reservation, so the layout you
test locally is the layout that ships.

---

## Commands

```bash
npm run verify         # pre-flight: image hosts, reachability, coverage
npm run dev            # development server
npm run build          # production build
npm run typecheck      # tsc --noEmit
npm run db:migrate     # apply migrations
npm run db:seed        # idempotent — safe to re-run
npm run images:fetch   # acquire imagery for anything missing it
npm run images:localize # re-host licensed assets into public/media/
                       #   -- --dry        show what it would pick
                       #   -- --city jaipur
                       #   -- --gallery    fill galleries too
                       #   -- --rethumb    rewrite Commons URLs to CDN thumbnails
```

---

## Things worth knowing before you change something

- **Never build a URL by hand.** `lib/routes.ts` is the only place paths are
  constructed; a second spelling of the same page is exactly what
  `query_routes` exists to prevent.
- **No component hardcodes an accent colour.** Category colour arrives through
  `data-accent` on a wrapper and every accent surface reads `var(--accent-*)`.
  This is why one card component serves every category.
- **Accent text at body size uses `-700`, not `-500`.** The `-500` tier is for
  fills, borders and display type; it does not clear 4.5:1 on the canvas.
- **`lib/env.ts` is server-only, and must stay that way.** It validates
  `DATABASE_URL` and `SESSION_SECRET`, neither of which exists in the browser.
  A client component that imports it — even transitively — throws
  "Invalid environment configuration" during hydration and takes the whole page
  down with a bare "This page couldn't load". That is precisely how every
  category page broke: `FilterChips` is a client component and it imported
  `AdSlot`, which imported `lib/env`. Client-reachable code reads
  `lib/env.public.ts` instead, and the `import 'server-only'` marker now turns
  a repeat of this into a build failure rather than a runtime one.
- **Drizzle omits table qualifiers when the outer select takes a whole table
  object.** A `${table.id}` inside a correlated subquery then renders as bare
  `"id"` and binds to the wrong table — silently, with a plausible result.
  Prefer two queries stitched in JS, which is what the rest of the code does.
- **Do not hotlink Wikimedia at page scale.** It rate-limits a burst of a
  dozen requests and the failure surfaces as Next's "upstream response is
  invalid", which looks like a config bug. Run `images:localize`.
- **`next.config.ts` `remotePatterns` is a real gate.** Commons serves
  originals from `upload.wikimedia.org` and API thumbnails from
  `thumb.wikimedia.org`; allowing only the first 400s every thumbnail at the
  optimiser while the HTML looks perfect. `npm run verify` checks stored image
  hosts against that allowlist for exactly this reason.
- **Keep the Postgres log outside `$PGDATA` on Windows.** With it inside,
  `pg_ctl` holds the file open while crash recovery walks the data directory,
  Windows raises a sharing violation, and the database hangs in "starting up"
  indefinitely. `scripts/start-local-db.ps1` puts it in `.pglogs/`.
- **Tailwind's automatic content detection missed `src/app/admin` here.**
  `globals.css` declares `@source` explicitly; leave it there.
- **Wikimedia serves a fixed ladder of thumbnail widths.** 1920 is on it, 2400
  is not, and an off-ladder width returns HTTP 400. Prefer the API's `thumburl`
  over building a URL.
