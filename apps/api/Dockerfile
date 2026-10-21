# Multi-stage, rootless Dockerfile for @cloak-env/api
# Build context: repository root (.)

# ── Stage 1: Build stage ─────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Install native dependencies required for native builds and Prisma
RUN apk add --no-cache python3 make g++ libc6-compat openssl

# Copy monorepo manifests
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY prisma ./prisma/

# Install workspace dependencies
RUN npm ci

# Copy sources
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Generate Prisma Client
RUN npx prisma generate --schema=prisma/schema.prisma

# Build TypeScript packages
RUN npm run build -w cloak-env-shared
RUN npm run build -w @cloak-env/api

# ── Stage 2: Production runner ──────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

# Install runtime dependencies for Prisma engine and healthcheck
RUN apk add --no-cache openssl libc6-compat wget

# Copy monorepo manifests
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY prisma ./prisma/

# Install production dependencies only and generate client
RUN npm ci --omit=dev --ignore-scripts && \
    npx prisma generate --schema=prisma/schema.prisma && \
    npm cache clean --force

# Copy built artifacts from builder stage
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist

# Secure ownership: run under non-privileged 'node' user
RUN chown -R node:node /app

USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4000/health || exit 1

CMD ["node", "apps/api/dist/server.js"]
