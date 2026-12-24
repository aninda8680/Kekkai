# Multi-stage, rootless Dockerfile for cloak-env-web (Next.js 16)
# Build context: repository root (.)

# ── Stage 1: Build stage ─────────────────────────────────────────────
FROM node:22.23.5-alpine3.24 AS builder

WORKDIR /app

RUN apk add --no-cache libc6-compat

# Copy monorepo manifests
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/kekkai-web/package.json ./apps/kekkai-web/
COPY packages/cli/package.json ./packages/cli/

# Install workspace dependencies
RUN npm ci --workspace=cloak-env-web --include-workspace-root=false --no-audit --no-fund

# Copy web app source
COPY apps/kekkai-web ./apps/kekkai-web

# Build Next.js with standalone output
ENV NEXT_TELEMETRY_DISABLED=1
RUN API_URL=https://api.build.invalid npm run build -w cloak-env-web

# ── Stage 2: Production runner ──────────────────────────────────────
FROM node:22.23.5-alpine3.24 AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NEXT_TELEMETRY_DISABLED=1

RUN apk add --no-cache wget

# Copy Next.js standalone bundle and static assets
COPY --from=builder /app/apps/kekkai-web/.next/standalone ./
COPY --from=builder /app/apps/kekkai-web/.next/static ./apps/kekkai-web/.next/static
COPY --from=builder /app/apps/kekkai-web/public ./apps/kekkai-web/public

RUN mkdir -p /app/apps/kekkai-web/.next/cache && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/ || exit 1

CMD ["node", "apps/kekkai-web/server.js"]
