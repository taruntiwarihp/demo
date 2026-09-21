# Server setup — Wandergrid

A runbook for bringing this up on a fresh server. Written to be executed by
Claude Code on that machine, or by a person reading the same steps.

**Read this first, then work top to bottom.** Every step has a verification
command. If a verification fails, stop and fix it before moving on — the later
steps assume the earlier ones actually worked.

---

## Before you start: what is honest about this

The Docker path in this repo **has never been run**. It was written on a
Windows machine whose Docker Desktop backend crashes on startup, so local
development used native Postgres binaries instead. The `Dockerfile`,
`docker-compose.prod.yml`, `docker/nginx.conf` and `scripts/deploy.sh` are
written carefully and are internally consistent, but nothing has executed them.

**Expect to debug on the first run.** That is normal and expected; it is not a
sign something is broken beyond repair. The most likely failure points, in
order:

1. `npm ci` inside the build stage — lockfile/platform mismatch for `sharp`.
2. The build stage needs `DATABASE_URL` reachable, because pages are
   pre-rendered from the database at build time. Postgres must be up *before*
   the app image is built.
3. nginx `proxy_common.conf` include path inside the container.

Everything else — the app, schema, seed, images, CMS, search — is verified
working.

---

## 0. Requirements

- Linux host with Docker Engine and the Compose plugin
- A domain pointed at the host (for TLS)
- ~2 GB RAM free, ~5 GB disk (the image plus 115 MB of media plus Postgres)
- Ports 80 and 443 free

```bash
docker --version && docker compose version
```

---

## 1. Clone

```bash
git clone https://github.com/taruntiwarihp/demo.git wandergrid
cd wandergrid
```

---

## 2. Environment

```bash
cp .env.example .env
openssl rand -base64 48        # paste the output as SESSION_SECRET
```

Edit `.env` and set, at minimum:

| Key | Value |
|---|---|
| `POSTGRES_USER` | pick one, not `postgres` |
| `POSTGRES_PASSWORD` | a real password |
| `POSTGRES_DB` | `wandergrid` |
| `SESSION_SECRET` | the 48-byte value you just generated |
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` — no trailing slash |
| `WIKIMEDIA_USER_AGENT` | `Wandergrid/1.0 (https://yourdomain.com; you@example.com)` |

Optional, add whenever you have them:
`PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY`, `NEXT_PUBLIC_ADSENSE_CLIENT`
(plus `NEXT_PUBLIC_ADS_ENABLED=1` to actually serve ads).

**Verify** — the deploy script refuses a placeholder secret, so check now:

```bash
grep -q "change-me-to-a-long-random-string" .env && echo "STILL A PLACEHOLDER — fix it" || echo "secret set"
```

> `NEXT_PUBLIC_SITE_URL` is baked into the build (sitemap, canonicals,
> JSON-LD). Changing it later means rebuilding, not just restarting.

---

## 3. Database first

The app image is built by pre-rendering pages from the database, so Postgres
has to exist before the build.

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d postgres redis
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec postgres pg_isready
```

**Verify** the extensions were created by the init script:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dx"
```

You want `pg_trgm` and `unaccent` in that list. Without them the search
resolver's typo stage fails at runtime, not at build.

---

## 4. Schema and content

Run these with Node on the host if it is installed, or inside a throwaway
container if not.

**With Node on the host:**

```bash
npm ci
export DATABASE_URL="postgres://USER:PASSWORD@localhost:5433/wandergrid"
npm run db:migrate
npm run db:seed
```

**Without Node on the host:**

```bash
docker run --rm -v "$PWD":/app -w /app --network host node:22-alpine sh -c \
  "npm ci && DATABASE_URL='postgres://USER:PASSWORD@localhost:5433/wandergrid' npm run db:migrate && \
   DATABASE_URL='postgres://USER:PASSWORD@localhost:5433/wandergrid' npm run db:seed"
```

**Verify** — 20 tables, 32 published entities, 128 facts:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
  "SELECT 'tables: '||count(*) FROM pg_tables WHERE schemaname='public'
   UNION ALL SELECT 'entities: '||count(*) FROM entities WHERE state='published'
   UNION ALL SELECT 'facts: '||count(*) FROM facts;"
```

The seed creates two CMS accounts:

- `admin@wandergrid.local` / `wandergrid-admin`
- `editor@wandergrid.local` / `wandergrid-editor`

**Change both passwords before the site is public.** The seed uses
`onConflictDoNothing`, so it will never reset a password you have changed.

---

## 5. Imagery

`public/media/` is gitignored — 115 MB of re-hosted photographs does not belong
in the repository. Rebuild it on the server. This is not optional: without it
every page renders placeholders.

```bash
npm run images:fetch -- --gallery   # ~10 min, polite pacing against Wikimedia
npm run images:localize             # downloads ~115 MB into public/media/
```

**Verify:**

```bash
npm run verify
```

This must print `PASS — nothing blocking`. It checks that every cleared image
is on an allowlisted host, that every self-hosted file is present on disk, that
every published city and entity has a renderable hero, and that no published
entity has zero live facts.

> If `images:fetch` reports many "no usable candidate", that is expected for
> small named restaurants — it falls back to the signature dish, then to the
> city. It should still end with full hero coverage.

---

## 6. TLS

```bash
mkdir -p docker/certs
# Certbot, or copy existing certificates in:
#   docker/certs/fullchain.pem
#   docker/certs/privkey.pem
ls -l docker/certs/
```

nginx will not start without both files. For a first smoke test without a
domain you can self-sign:

```bash
openssl req -x509 -nodes -newkey rsa:2048 -days 7 \
  -keyout docker/certs/privkey.pem -out docker/certs/fullchain.pem \
  -subj "/CN=localhost"
```

---

## 7. Build and start

```bash
./scripts/deploy.sh
```

The script builds first (so a build failure never takes a running site down),
applies migrations, starts the app behind nginx, then smoke-tests six real
URLs and exits non-zero if any fail.

If it fails at the build stage, run the build alone to see the full output:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml build app
```

**Verify:**

```bash
curl -fsS https://yourdomain.com/api/health          # {"status":"ok","db":"up",...}
curl -o /dev/null -s -w "%{http_code}\n" https://yourdomain.com/
curl -o /dev/null -s -w "%{http_code}\n" https://yourdomain.com/india/rajasthan/jaipur/places/amer-fort
curl -s https://yourdomain.com/sitemap.xml | head -5
```

---

## 8. Verify it in a browser, not just with curl

This matters more than it sounds. Three separate bugs in this project returned
HTTP 200 on every page while the page was visibly broken. Open the site and
check:

- [ ] Home hero shows a photograph, not a gradient
- [ ] **Card images are visible** on `/india/rajasthan/jaipur/food` — not blank
      white boxes above the text
- [ ] An entry page (`/india/rajasthan/jaipur/places/amer-fort`) shows the
      gallery mosaic and the sources sidebar
- [ ] Browser console is clean — no 404s, no "Invalid environment configuration"
- [ ] Filter chips on a category page change the visible count
- [ ] Search: type "jaipur food" and "amer fort" — both resolve
- [ ] `/admin` loads and you can sign in
- [ ] On a phone: no horizontal scrolling anywhere

If card images are blank, that is hard rule 2 in `CLAUDE.md` — a wrapper
collapsing to zero height. If a category page shows "This page couldn't load",
that is hard rule 1 — `lib/env.ts` reaching a client component.

---

## 9. After it is live

```bash
# Change the CMS passwords — do this first.
# Then clear the pending images an editor has approved:
#   https://yourdomain.com/admin/media
```

Other things worth doing early:

- Submit the sitemap in Google Search Console
- Set `NEXT_PUBLIC_ADS_ENABLED=1` and the AdSense client once approved, then
  rebuild (it is a `NEXT_PUBLIC_` value, so it is baked in)
- Add `PEXELS_API_KEY` and `UNSPLASH_ACCESS_KEY`, then re-run
  `images:fetch` — food and restaurant photography is the weakest coverage and
  those two providers are where it improves

---

## Routine operations

```bash
# Deploy an update
git pull && ./scripts/deploy.sh

# Logs
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f app

# Database shell
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

# Backup (do this before any migration)
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > backup-$(date +%F).sql.gz

# Add a city's imagery later
npm run images:fetch -- --city udaipur --gallery && npm run images:localize
```

**Never run `docker compose down -v`.** The `-v` destroys the Postgres volume
and every published page with it. Use `restart` or
`up -d --force-recreate <service>`.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Build fails collecting page data | Postgres unreachable from the build stage | Start postgres first (step 3); check `DATABASE_URL` build arg |
| "This page couldn't load" on category pages | `lib/env.ts` reached a client component | Hard rule 1 in `CLAUDE.md` |
| Cards show blank white image areas | Wrapper collapsed to height 0 | Hard rule 2 in `CLAUDE.md` |
| Every page logs a 404 in the console | An icon named in metadata is missing from `public/` | Hard rule 9 |
| Images broken after a fresh clone | `public/media/` is gitignored | `npm run images:localize` |
| Images 400 at `/_next/image` | Host missing from `remotePatterns` | Hard rule 6; `npm run verify` catches it |
| nginx will not start | Missing `docker/certs/*.pem` | Step 6 |
| Search returns fallbacks for everything | `pg_trgm` missing | Step 3 |

---

## What this repo does not contain

- `.env` — you create it (step 2)
- `public/media/` — you rebuild it (step 5)
- TLS certificates — you provide them (step 6)
- Automated tests — none exist yet
