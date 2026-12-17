# syntax=docker/dockerfile:1.7

# Multi-stage build producing a standalone Next server.
#
# The `standalone` output traces only the modules actually imported, so the
# runtime image carries neither the full node_modules tree nor the toolchain —
# roughly 200MB rather than 1.5GB, which matters when you are pulling it onto a
# VM over a domestic uplink.

# ── deps ────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app

# libc6-compat is required by sharp's prebuilt binaries on Alpine.
RUN apk add --no-cache libc6-compat

COPY package.json package-lock.json ./
# npm ci needs the lockfile to match package.json exactly; that is the point.
RUN npm ci --omit=dev --ignore-scripts && cp -R node_modules /prod_modules
RUN npm ci --ignore-scripts

# ── build ───────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache libc6-compat

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

# The build reads the database to pre-render city and entity pages, so
# DATABASE_URL must be reachable at build time. Passed as a build arg rather
# than baked into the image.
ARG DATABASE_URL
ARG NEXT_PUBLIC_SITE_URL
ARG SESSION_SECRET
ENV DATABASE_URL=$DATABASE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV SESSION_SECRET=$SESSION_SECRET

RUN npm run build

# ── runtime ─────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache libc6-compat curl \
 && addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=builder /app/public ./public

# Standalone server plus its traced dependencies.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Migrations and the scripts that apply them: the container is what runs them
# on the server, so it has to carry them.
COPY --from=builder --chown=nextjs:nodejs /app/src/db/migrations ./src/db/migrations
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
# The night content pipeline (scripts/pipeline-night.sh) runs from the image too:
# its TypeScript sources and the style guide / rubric its prompts include.
COPY --from=builder --chown=nextjs:nodejs /app/src/pipeline ./src/pipeline
COPY --from=builder --chown=nextjs:nodejs /app/docs/STYLE.md /app/docs/RUBRIC.md ./docs/
COPY --from=deps --chown=nextjs:nodejs /prod_modules ./node_modules_full

# The optimiser writes .next/cache/images at runtime. On the server this path is
# a named volume, and Docker seeds a fresh volume's ownership from the image —
# so the directory must exist here, owned by nextjs, or the volume comes up
# root-owned, nothing is ever cached and every request re-encodes.
RUN mkdir -p .next/cache/images && chown -R nextjs:nodejs .next/cache

USER nextjs
EXPOSE 3000

# Hits a real page, not a synthetic /health — a server that can answer this is
# a server whose database connection works.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
