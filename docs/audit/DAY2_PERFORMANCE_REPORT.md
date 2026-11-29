# CLOAK-ENV Day 2 Performance & Scalability Optimization Report

Date: 2026-11-27. Primary context: [DAY1_FINAL_REPORT.md](DAY1_FINAL_REPORT.md), [DAY2_SECURITY_VERIFICATION.md](DAY2_SECURITY_VERIFICATION.md), and [DAY2_INFRASTRUCTURE_REPORT.md](DAY2_INFRASTRUCTURE_REPORT.md).

**Environment Limitation:** `com.docker.service` is stopped and no local PostgreSQL or Redis server is running in this environment. All latency, throughput, memory, and query-count benchmarks below were measured **in-process using an instrumented synthetic Prisma mock** and synthetic credentials. Network RTT, PostgreSQL query planner execution, and live Redis multi-instance latency are **estimated** and must be re-measured in staging/CI with real PostgreSQL 15/16 and Redis 7.

---

## 1. Identified Performance Bottlenecks

1. **Sequential 5-Query RBAC Fan-Out (`apps/api/src/middleware/rbac.ts`):** `canAccessEnvironmentSecrets()` issued up to 5 sequential queries (`environment.findUnique` → `project.findFirst` → `environment.findUnique` → `projectMember.findFirst` → `environmentMemberGrant.findUnique`) for a `DEVELOPER` accessing a protected environment, and `getProjectMembership()` fetched all `Project` columns including `wrappedDek`.
2. **Redundant Environment & Payload Queries (`secrets.controller.ts`, `sync.controller.ts`, `projects.controller.ts`):**
   - `listSecrets`, `syncPush`, and `syncPull` each performed extra `environment.findFirst` / `getProjectIdFromEnvironment` lookups even though `canAccessEnvironmentSecrets()` already resolves `projectId`.
   - `syncPush` executed 2N sequential `create` queries for new secrets, N sequential `update` queries for pruned secrets, and a redundant post-transaction `secret.findMany` that re-fetched all encrypted `ciphertext`/`nonce`/`authTag`/`aad` rows solely to compute `revision`.
   - `getProjects` fetched `wrappedDek` and `kekVersion` for every project and counted soft-deleted secrets.
3. **Duplicate RSC Requests in Web Dashboard (`apps/kekkai-web/app/actions.ts`):** `DashboardLayout` and `DashboardPage` both invoked `getProjects()` within the same React Server Component render pass, causing duplicate `GET /api/projects` calls per page load.
4. **CLI `push` Extra Roundtrip (Unchanged / Remaining Opportunity):** `packages/cli/src/index.ts` (`push`) calls `POST /api/sync/pull` (which decrypts all secrets and writes a `SYNC_PULL` audit row) before calling `POST /api/sync/push` twice (diff + apply). Left unchanged to preserve CLI UX semantics pending CLI integration tests.

---

## 2. Implemented Optimizations and Modified Files

| File | Optimization | Security Invariant Preserved |
|---|---|---|
| `apps/api/src/middleware/rbac.ts` | Collapsed `canAccessEnvironmentSecrets()` into **1 nested `environment.findUnique` query** (with fallback for partial unit-test mocks); returns `projectId`; switched `getProjectMembership()` to `select` (omits `wrappedDek`). | Fresh DB check on every request; zero caching of permissions or grants; immediate revocation preserved. |
| `apps/api/src/controllers/secrets.controller.ts` | Removed redundant `getProjectIdFromEnvironment` / `environment.findFirst` in `listSecrets` using `access.projectId`; switched `secret.findMany` to `select` (omits `createdById`, `deletedAt`, `environmentId`). | `VIEWER` metadata-only restriction and audit logging preserved. |
| `apps/api/src/controllers/sync.controller.ts` | Removed redundant `getProjectIdFromEnvironment` in `syncPush`/`syncPull`; batched new secrets via `createMany` (2 queries instead of 2N) and prunes via `updateMany` (1 query instead of N); computed `revision` in-memory from loaded + mutated state (eliminating the post-tx `findMany` of ciphertexts); switched `syncPull` to `select`. | `writeAuditLogTransactional` before decryption/disclosure preserved; AAD binding and DEK zeroing preserved. |
| `apps/api/src/controllers/projects.controller.ts` | Switched `getProjects()` to `select` (omits `wrappedDek`, `kekVersion`) and filtered `_count.secrets` to `deletedAt: null`. | Membership scoping preserved. |
| `apps/kekkai-web/app/actions.ts` | Wrapped `getCurrentUser` and `getProjects` in React `cache()` for **per-RSC-request deduplication only**. | No cross-request caching; session/permission revocation takes effect immediately on next request. |
| `apps/api/src/__tests__/tenant-boundaries.test.ts` | Updated mock `project.findFirst` to read `select.members ?? include.members` filter without altering any test assertions. | All tenant/grant revocation assertions intact. |

---

## 3. Before-and-After Benchmark Results (Measured In-Process, Synthetic Mock)

Measured with `scratch/perf-bench.ts` using synthetic keys/payloads (50 secrets per environment, 10 projects). Because DB calls are mocked in-process, `avgMs` reflects JS/crypto/serialization CPU time; in production, reducing DB roundtrips from 5→1 or 63→39 yields an additional ~0.5–2 ms saved per eliminated DB roundtrip.

| Operation | Baseline Queries/Op | Optimized Queries/Op | Query Reduction | Baseline Avg (ms) | Optimized Avg (ms) | Baseline Heap Δ | Optimized Heap Δ |
|---|---:|---:|---:|---:|---:|---:|---:|
| `rbac.canAccessEnvironmentSecrets` (DEVELOPER, protected) | 5.00 | **1.00** | **-80.0%** | 0.011 | **0.003** | +1,280 KB | +498 KB |
| `secrets.listSecrets` (50 secrets) | 10.99 | **5.99** | **-45.5%** | 0.076 | 0.083 | +1,939 KB | +1,506 KB |
| `sync.syncPull` (50 secrets) | 12.00 | **7.00** | **-41.7%** | 0.672 | 0.761 | +1,318 KB | +159 KB |
| `sync.syncPush` (50 secrets: 25 same, 15 changed, 10 new) | 63.00 | **39.00** | **-38.1%** | 1.231 | **1.040** | +3,118 KB | +2,719 KB |
| `projects.getProjects` (10 projects) | 1.00 | 1.00 | 0% (narrower `select`) | 0.041 | **0.026** | -6,486 KB | -6,238 KB |

*Note:* In `listSecrets` and `syncPull`, 4 of the remaining queries per operation are the mandatory `hashVersion: 2` HMAC audit chain (`pg_advisory_xact_lock`, `user.findUnique(actorRef)`, `auditLog.findFirst`, `auditLog.create`). Those are retained intentionally to preserve tamper-evident audit-before-disclosure.

---

## 4. Database and Redis Efficiency Assessment

- **PostgreSQL & Prisma:**
  - `Secret(environmentId, deletedAt)` index (synced via `20261127000000_sync_schema_fields`), `AuditLog(chainScope, createdAt DESC)`, `AuditLog(projectId, createdAt DESC)`, `RefreshToken(familyId)`, and `CliDevice(familyId)` cover all hot-path queries.
  - `pg.Pool` is bounded (`max: 10` default, `idleTimeoutMillis: 30s`, `connectionTimeoutMillis: 5s`, `statement_timeout: 15s`).
  - **Audit & SecretVersion Growth:** `AuditLog` is append-only (~500–800 bytes/row with indexes) and `SecretVersion` retains full history (~400 bytes–4 KB/row depending on secret size). Advisory lock `pg_advisory_xact_lock(hashtext(chainScope))` serializes audit writes per scope (`project:<id>` or `global`), which is fast for per-project writes; `global` scope writes (login/refresh/admin) serialize on one lock.
- **Redis (`apps/api/src/middleware/rateLimiter.ts`):**
  - Single shared `node-redis` client across all 7 limiters (`auth`, `reveal`, `sync`, `serviceToken`, `general`, `deviceApprove`, `invite`), with distinct key prefixes.
  - All rate-limit keys use a 15-minute `windowMs` (`PEXPIRE`), preventing unbounded key growth.
  - `disableOfflineQueue: true` prevents unbounded Node.js heap growth during Redis disconnects.
  - Zero plaintext secrets or authorization decisions are cached in Redis.

---

## 5. Infrastructure Sizing & Cost Estimates (Public Beta)

**Explicit Activity Assumptions:**
- Average user: 2 projects, 3 environments/project, 25 secrets/environment (5 versions avg), 10 CLI pulls/day, 2 CLI pushes/day, 5 dashboard views/day, 20 audit rows/user/day.
- Peak concurrency: 5–10% of daily active users within a 1-minute burst window.

| Tier | 100 Users (Estimated) | 1,000 Users (Estimated) | 10,000 Users (Estimated) |
|---|---|---|---|
| **API (`@cloak-env/api`)** | 1× 512 MB RAM / 0.25–0.5 vCPU (2× for HA) | 2× 512 MB RAM / 0.5 vCPU | 3–4× 1 GB RAM / 1 vCPU |
| **Web (`cloak-env-web`)** | 1× 512 MB RAM / 0.25–0.5 vCPU | 1–2× 512 MB RAM / 0.5 vCPU | 2× 1 GB RAM / 1 vCPU |
| **PostgreSQL 15/16** | 1 vCPU, 1 GB RAM, 10 GB SSD (~30 MB data/mo) | 1–2 vCPU, 2 GB RAM, 20 GB SSD (~300 MB data/mo) | 2–4 vCPU, 4–8 GB RAM, 50 GB SSD (~3 GB data/mo) + PgBouncer |
| **Redis 7** | 128–256 MB RAM (<5 MB active keys) | 256 MB RAM (<20 MB active keys) | 512 MB–1 GB RAM (<100 MB active keys) |
| **Est. Monthly Cost (PaaS / Managed)** | **~\$15–\$35/mo** (e.g. Railway/Render + Neon/Supabase + Upstash) | **~\$50–\$110/mo** | **~\$180–\$400/mo** |

*Recommendation:* Keep the current modular monolith (Express API + Next.js standalone + Managed Postgres + Managed Redis). Avoid Kubernetes, microservices, or external KMS until post-beta scale (>5,000–10,000 active users) or compliance requires them.

---

## 6. Scalability Limitations & Remaining Risks

1. **Global Audit Scope Serialization:** All `global` chainScope events (logins, CLI refreshes, admin actions) serialize on a single `pg_advisory_xact_lock(hashtext('global'))` lock. Under heavy concurrent auth bursts (>100–200 logins/sec), this lock becomes a contention point. *Mitigation (post-beta):* shard global audit scope (e.g., `global:<bucket>`) if auth RPS exceeds ~100/s.
2. **Per-Request DB Revocation Check:** `requireAuth` queries `WebSession` or `CliDevice` on every authenticated request to guarantee immediate revocation. At >1,000–2,000 req/s, a read replica or PgBouncer transaction pooling is recommended.
3. **CLI `push` Double-Pull:** `packages/cli/src/index.ts` performs a full `sync/pull` before `sync/push`, doubling bandwidth and audit rows on push.
4. **Unverified Live DB/Redis:** All benchmarks used in-process mocks; real PostgreSQL query plans and Redis latency remain unmeasured until Docker/CI services are available.

---

## 7. Security Regression Test Results

Executed after the final optimization edit with synthetic credentials:
- **Focused API Security & Hardening Vitest (11 files, 29/29 tests):** **Passed** (`tenant-boundaries`, `auth-boundaries`, `refresh-rotation`, `device-issuance-atomicity`, `project-access-privacy`, `crypto-boundaries`, `m1-5-kek-rotation`, `api-audit-key`, `api-hardening`, `rate-limit-startup`, `infra-hardening`).
- **`@cloak-env/api` production build (`tsc`):** **Passed**.
- **`apps/kekkai-web` TypeScript (`tsc --noEmit`):** **Passed**.

---

## 8. Recommended Public Beta Infrastructure Configuration

- **Compute:** 2× `@cloak-env/api` containers (512 MB RAM, `DB_POOL_MAX=10` each) + 1–2× `cloak-env-web` standalone containers (512 MB RAM) behind managed TLS termination.
- **Database:** Managed PostgreSQL 15/16 (1 vCPU, 1–2 GB RAM, 20 GB SSD, `sslmode=verify-full`, daily snapshots + PITR).
- **Cache/Rate Limit:** Managed Redis 7 (256 MB RAM, `rediss://`, `allkeys-lru` / `volatile-ttl`).
- **Monitoring:** Scrape `/healthz` (liveness) and `/readyz` (DB + Redis readiness) every 15–30s; ship structured JSON stdout/stderr logs to a log aggregator with retention alerts on 5xx spikes.
