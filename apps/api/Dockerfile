# Multi-stage, rootless Dockerfile for @cloak-env/api
# Build context: repository root (.)

# ── Stage 1: Build stage ─────────────────────────────────────────────
FROM node:22.23.5-alpine3.24 AS builder

WORKDIR /app

# Install native dependencies required for native builds and Prisma
RUN apk upgrade --no-cache && apk add --no-cache python3 make g++ libc6-compat openssl

# Copy monorepo manifests
COPY package.json package-lock.json tsconfig.base.json prisma.config.ts ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/kekkai-web/package.json ./apps/kekkai-web/
COPY packages/cli/package.json ./packages/cli/
COPY prisma ./prisma/

# Install workspace dependencies
RUN npm ci --no-audit --no-fund

# Copy sources
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Generate Prisma Client
RUN npx prisma generate --schema=prisma/schema.prisma

# Build TypeScript packages
RUN npm run build -w cloak-env-shared
RUN npm run build -w @cloak-env/api

# ── Stage 2: Production runner ──────────────────────────────────────
FROM node:22.23.5-alpine3.24 AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

# Install runtime dependencies for Prisma engine and healthcheck
RUN apk upgrade --no-cache && apk add --no-cache openssl libc6-compat wget

# Copy monorepo manifests
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/kekkai-web/package.json ./apps/kekkai-web/
COPY packages/cli/package.json ./packages/cli/

# Install only the API's runtime workspaces. Prisma Client was generated in builder.
# npm is needed for installation only. The runtime starts Node directly.
RUN npm ci --omit=dev --workspace=@cloak-env/api --workspace=cloak-env-shared --include-workspace-root=false --no-audit --no-fund && \
    npm cache clean --force && \
    rm -rf /usr/local/lib/node_modules/npm && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx

# Copy built artifacts from builder stage
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist

# Secure ownership: run under non-privileged 'node' user
RUN chown -R node:node /app

USER node

# Verify the stripped runtime can load its native and generated dependencies.
RUN test ! -e /usr/local/lib/node_modules/npm && \
    ! command -v npm && ! command -v npx && \
    node -e 'require("argon2"); require("@prisma/client");'

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4000/readyz || exit 1

CMD ["node", "apps/api/dist/server.js"]
