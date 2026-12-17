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
