# CLOAK-ENV Day 2 Infrastructure & Production Hardening Report

Date: 2026-11-27. Baseline commit: `78df9af23bd0bfeff2aa80d2fc0dadf56f1bb274` (with Day 1 and Day 2 security remediations in the working tree). Primary context: [DAY1_AUDIT.md](DAY1_AUDIT.md), [DAY1_FINAL_REPORT.md](DAY1_FINAL_REPORT.md), and [DAY2_SECURITY_VERIFICATION.md](DAY2_SECURITY_VERIFICATION.md).

## 1. Verdict

**NO-GO for public beta.**

While significant backend and infrastructure hardening was implemented and verified via unit/mocked tests and TypeScript builds, unresolved Critical and High release gates remain:
1. **HYGIENE-001 (Critical / PARTIAL):** Owner rotation/revocation of the previously exposed `../kekkai-admin` database credential and deployment/proxy boundary verification remain pending.
2. **AUTH-002, CRYPTO-002, API-001 (High / PARTIAL):** Real PostgreSQL and Redis integration tests (migration apply, concurrent refresh/DEK writes, two-instance shared rate limits, and live Redis disconnect) could not run because `com.docker.service` is stopped and no local PostgreSQL/Redis server is running.
3. **Dependency Vulnerabilities:** `npm audit --omit=dev` reports **13 vulnerabilities (3 moderate, 9 high, 1 critical)**, including a critical advisory on `next` (`< 16.3.8`) in `apps/kekkai-web`.
4. **Web Production Build:** Full `next build` for `apps/kekkai-web` remains unverified due to `next/font/google` network restrictions in this environment.

---

## 2. Infrastructure Readiness Assessment

| Domain | Implemented Controls | Tested / Verified (Synthetic) | Unverified / Blocked |
|---|---|---|---|
| **Database (PostgreSQL + Prisma)** | Added non-destructive migration `20261127000000_sync_schema_fields` for `User.role`, `User.usernameChangedAt`, `Secret.deletedAt`, and `Secret_environmentId_deletedAt_idx` (missing from `0_init`). Bounded `pg.Pool` (`max` 1–50 default 10, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`, `statement_timeout: 15_000`), idle pool error handler, `closeDb()` shutdown drain, verified TLS for remote production DBs, and removed `--accept-data-loss` from `package.json`. | API TypeScript build; `EnvSchema` validation rejects `sslmode=disable` / `sslmode=no-verify` on remote production DBs. | Live `prisma migrate deploy`, real PostgreSQL connection pooling under load, backup/restore drill, and concurrent transaction isolation (`AUTH-002`, `CRYPTO-002`). |
| **Redis & Rate Limiting** | Enabled `disableOfflineQueue: true` to prevent unbounded in-memory command queuing during outages and fail closed promptly; bounded startup/runtime `reconnectStrategy` (`connectTimeout: 3000`); added `pingRateLimitStore()` and `closeRateLimitStore()` for `/readyz` and shutdown. | `rate-limit-startup.test.ts` (2/2 passed in 938ms — missing `REDIS_URL` and unreachable `127.0.0.1:1` reject readiness fast). | Two-instance shared counter consistency and live mid-request Redis disconnect (`API-001`). |
| **Production Config & Headers** | `EnvSchema` validates `DATABASE_URL`, `JWT_SECRET` (≥32), `MASTER_KEK`/`MASTER_KEKS`, numeric `PORT`, `REDIS_URL` (`redis:`/`rediss:`), `ALLOWED_ORIGINS` (explicit HTTPS origins, no `*`), `AUDIT_HMAC_KEY` (≥32, distinct from `MASTER_KEK`). Helmet CSP/HSTS, `trust proxy` (1), and CORS allow-list preserved. | `api-hardening.test.ts` (3/3 passed), `api-origin.test.mjs` (2/2 passed). | Live reverse-proxy TLS termination, `X-Forwarded-Proto` trust boundary, and browser CSP check. |
| **Monitoring & Reliability** | Upgraded `redactLogger.ts` to recursively redact objects, `Error`s, sensitive keys, and DB/Redis URL credentials; added structured JSON `logEvent()`; `/readyz` checks both DB and Redis (2s timeout); HTTP timeouts (`keepAliveTimeout: 65s`, `headersTimeout: 66s`, `requestTimeout: 30s`); `urlencoded` 64 KB cap; `gracefulShutdown` drains HTTP, DB pool, and Redis. | `infra-hardening.test.ts` verifies recursive object/Error/URL redaction; `api-hardening.test.ts` verifies generic 500/413 responses. | Live SIGTERM drain under active traffic and log shipping to external sink. |
| **Audit Chain & KEK / KMS** | Migrated all 10 remaining direct `auditLog.create` calls in `auth.controller.ts` (7) and `admin.controller.ts` (3) to the HMAC-chained `hashVersion: 2` writer (`writeAuditLog`, `writeAuditLogTransactional`, `writeAuditEventForUser`, `writeAuditEventForUserAsync`). Added `AUDIT_HMAC_KEY_VERSION` support. | `infra-hardening.test.ts`, `api-audit-key.test.ts`, `device-issuance-atomicity.test.ts`, `m1-5-kek-rotation.test.ts` (6/6), `crypto-boundaries.test.ts` (4/4). | Live `scripts/verify-audit-chain.ts`, `scripts/re-wrap-kek.ts`, and `scripts/verify-ciphertexts.ts` against an isolated PostgreSQL copy. |

---

## 3. Changes and Affected Files

| File | Change Summary |
|---|---|
| `prisma/migrations/20261127000000_sync_schema_fields/migration.sql` | New additive, non-destructive migration syncing `User.role`, `User.usernameChangedAt`, `Secret.deletedAt`, and `Secret_environmentId_deletedAt_idx` with `prisma/schema.prisma`. |
| `apps/api/src/db/prisma.ts` | Configured bounded `pg.Pool` (`max`, `idleTimeoutMillis`, `connectionTimeoutMillis`, `statement_timeout`), idle error handler, verified TLS for remote production DBs, and `closeDb()`. |
| `package.json` | Removed `--accept-data-loss` from `dev:all` (uses `prisma migrate deploy`) and added `db:migrate:deploy` script. |
| `apps/api/src/middleware/rateLimiter.ts` | Added `disableOfflineQueue: true`, bounded startup/runtime `reconnectStrategy`, `pingRateLimitStore()`, and `closeRateLimitStore()`. |
| `apps/api/src/middleware/redactLogger.ts` | Added recursive object/Error/URL redaction, sensitive-key scrubbing, and structured JSON `logEvent()`. |
| `apps/api/src/server.ts` | Strengthened `EnvSchema` (numeric `PORT`, remote DB TLS check, `REDIS_URL` scheme, HTTPS `ALLOWED_ORIGINS` without `*`), added `urlencoded` 64 KB limit, Redis check in `/readyz`, HTTP timeouts, structured startup/error logs, and DB/Redis cleanup in `gracefulShutdown`. |
| `apps/api/src/middleware/audit.ts` | Added `writeAuditEventForUser`, `writeAuditEventForUserAsync`, and `AUDIT_HMAC_KEY_VERSION` support. |
| `apps/api/src/controllers/auth.controller.ts` | Migrated all 7 direct `prisma.auditLog.create` calls to chained audit writers. |
| `apps/api/src/controllers/admin.controller.ts` | Migrated all 3 direct `prisma.auditLog.create` calls to `writeAuditLogTransactional`. |
| `apps/api/src/__tests__/device-issuance-atomicity.test.ts` | Updated mock DB and synthetic `AUDIT_HMAC_KEY` to exercise chained audit writes during device issuance. |
| `apps/api/src/__tests__/infra-hardening.test.ts` | New regression tests for recursive log redaction and chained `writeAuditEventForUser` HMAC verification. |
| `docs/audit/DAY1_AUDIT.md` | Updated Day 2 status for `API-002` and infrastructure notes. |
| `docs/audit/DAY2_INFRASTRUCTURE_REPORT.md` | This report. |

---

## 4. Audit Finding Disposition Updates

- **API-002 (Medium):** Updated from `PARTIAL` to **PARTIAL (source unified; DB verification pending)**. All direct `prisma.auditLog.create` calls in `auth.controller.ts` and `admin.controller.ts` now route through the `hashVersion: 2` HMAC-chained writer. Remaining gate: run `scripts/verify-audit-chain.ts` against an isolated database with historical `MASTER_KEK` and `AUDIT_HMAC_KEY` continuity.
- **API-001 (High):** Remains **PARTIAL**. Hardened `disableOfflineQueue: true`, bounded reconnects, `/readyz` Redis ping, and graceful shutdown; two-instance distributed limit and live disconnect remain blocked on unavailable Redis.
- **CRYPTO-001 (Medium):** Remains **PARTIAL**. KEK rotation unit/synthetic tests pass (6/6 in `m1-5-kek-rotation.test.ts`); external KMS evaluation documented below.
- **HYGIENE-001 (Critical), AUTH-002 (High), CRYPTO-002 (High), ARCH-002 (Informational):** Unchanged from `DAY2_SECURITY_VERIFICATION.md` (**PARTIAL**).

### External KMS Evaluation (CRYPTO-001)
`EnvKmsProvider` implements `KmsProvider`, but `wrapDek`/`unwrapDek` in `apps/api/src/crypto/kek.ts` are synchronous and bound to `defaultKmsProvider`. Integrating AWS KMS, GCP Cloud KMS, or HashiCorp Vault without mandatory paid infrastructure during beta is **not required** if host/env secret injection is tightly controlled and `EnvKmsProvider` is documented as server-side encryption. To support external KMS post-beta without breaking existing ciphertexts:
1. Convert `wrapDek`/`unwrapDek` and callers (`project-dek.ts`, `re-wrap-kek.ts`) to `async`.
2. Add an `AwsKmsProvider` / `GcpKmsProvider` behind `KMS_PROVIDER=env|aws|gcp` while keeping `EnvKmsProvider` as the default.
3. Preserve `kekVersion` on `Project` and `SecretVersion` so envelope decryption remains unchanged.

---

## 5. Test, Build, and Dependency Verification Results

All checks ran using synthetic credentials and isolated mocks. No production database, Redis instance, or customer credential was accessed.

| Check | Result | Notes / Limits |
|---|---|---|
| Focused API Vitest (11 files) | **29/29 passed** (2.03s) | Includes `m1-5-kek-rotation.test.ts` (6/6), `crypto-boundaries.test.ts` (4/4), `rate-limit-startup.test.ts` (2/2), `infra-hardening.test.ts` (2/2), `device-issuance-atomicity.test.ts` (1/1), `refresh-rotation.test.ts` (2/2), `auth-boundaries.test.ts` (4/4), `api-hardening.test.ts` (3/3), `api-audit-key.test.ts` (2/2), `tenant-boundaries.test.ts` (2/2), `project-access-privacy.test.ts` (1/1). DB mocked. |
| Workspace builds (`cloak-env-shared`, `@cloak-env/api`, `cloak-env`) | **Passed** | `tsc` compiled cleanly with zero errors. |
| Web TypeScript (`apps/kekkai-web` `tsc --noEmit`) | **Passed** | Full `next build` not run (blocked by `next/font/google` network restriction). |
| Web API origin tests (`api-origin.test.mjs`) | **2/2 passed** | Synthetic origin validation only. |
| Direct `auditLog.create` scan | **Passed** | Only `apps/api/src/middleware/audit.ts:139` remains. |
| Lockfile integrity (`package-lock.json`) | **1009/1009** external packages have `integrity` hashes | `npm ls --omit=dev --depth=0` still reports pre-existing extraneous packages in local `node_modules`; clean `npm ci` in CI required. |
| `npm audit --omit=dev` | **13 vulnerabilities** (3 moderate, 9 high, 1 critical) | Critical: `next` (`< 16.3.8`). High: `@prisma/config`, `body-parser`, `deepmerge-ts`, `effect`, `mysql2`, `sharp`, `source-map-js`, `zod`. |
| Live PostgreSQL & Redis integration | **Not run** | `com.docker.service` stopped; no local Postgres/Redis running. |

---

## 6. Required Production Environment Configuration

### API (`@cloak-env/api`)
- `NODE_ENV=production`
- `PORT=4000` (numeric)
- `DATABASE_URL=postgresql://<user>:<pass>@<host>:5432/<db>?sslmode=verify-full` (remote host must not disable TLS)
- `DB_POOL_MAX=10` (optional, bounded 1–50)
- `REDIS_URL=rediss://:<pass>@<host>:6379` (required; `rediss://` for managed Redis)
- `JWT_SECRET=<random >= 32 chars>`
- `MASTER_KEK=<64 hex chars>` or `MASTER_KEKS={"v1":"<64 hex>"}` + `ACTIVE_KEK_VERSION=v1`
- `AUDIT_HMAC_KEY=<random >= 32 chars, distinct from MASTER_KEK>`
- `AUDIT_HMAC_KEY_VERSION=v1` (optional)
- `ALLOWED_ORIGINS=https://app.example.com` (explicit HTTPS origins, comma-separated, never `*`)
- `FRONTEND_URL=https://app.example.com`

### Web (`cloak-env-web`)
- `NODE_ENV=production`
- `API_URL=https://api.example.com` (explicit HTTPS origin)

---

## 7. Backup and Recovery Procedures (PostgreSQL + KEKs)

1. **Pre-migration / Pre-rotation Backup:**
   - Snapshot PostgreSQL (`pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" > backup.dump`) and verify restore onto an isolated disposable database (`pg_restore --clean --if-exists -d "$ISOLATED_DB_URL" backup.dump`).
   - Back up the active `MASTER_KEK` / `MASTER_KEKS` and `AUDIT_HMAC_KEY` in the deployment secret manager with version tags. **Never discard historical KEKs or audit HMAC keys before verifying all rows.**
2. **Zero-Downtime KEK Rotation:**
   - Add the new key version to `MASTER_KEKS` (e.g. `{"v1":"...","v2":"..."}`) while keeping `ACTIVE_KEK_VERSION=v1`; deploy.
   - Run `TARGET_KEK_VERSION=v2 npm run kek:rewrap`.
   - Run `npx tsx scripts/verify-ciphertexts.ts` to confirm 100% DEK unwrap and ciphertext decryption.
   - Switch `ACTIVE_KEK_VERSION=v2`, redeploy, and only then retire `v1` after confirming zero `kekVersion='v1'` projects remain.
3. **Rollback:**
   - If rewrap fails mid-run, conditional `updateMany` leaves untouched rows on `v1`; restore `backup.dump` only with both `v1` and `v2` keys present.

---

## 8. Estimated Infrastructure Requirements (Public Beta)

- **API Service (`@cloak-env/api`):** 2× stateless instances behind TLS-terminating load balancer (512 MB RAM, 0.5 vCPU each; `DB_POOL_MAX=10` per instance = 20 max DB connections).
- **Web Service (`cloak-env-web`):** 1–2× instances (512 MB RAM, 0.5 vCPU each).
- **PostgreSQL 15/16 (Managed):** 1 vCPU, 1–2 GB RAM, 20 GB SSD, automated daily snapshots + PITR, TLS enforced, least-privilege runtime `app_user` role (no `UPDATE`/`DELETE`/`TRUNCATE` on `"AuditLog"`).
- **Redis 7 (Managed):** 256 MB RAM, TLS (`rediss://`), `maxmemory-policy allkeys-lru` or `volatile-ttl` (rate-limit keys carry 15-minute TTL).

---

## 9. Manual Deployment Actions (Pre-Beta Checklist)

1. **Rotate Exposed Credential (HYGIENE-001):** Revoke/rotate the database credential previously embedded in `../kekkai-admin/src/lib/db.ts`, audit access logs, and retire or restrict `kekkai-admin` behind a trusted HTTPS proxy.
2. **Upgrade Vulnerable Dependencies:** Upgrade `next` to `>= 16.3.8` in `apps/kekkai-web`, address high-severity advisories via `npm audit fix` in a clean branch, and verify with `npm ci` + `npm audit --omit=dev`.
3. **Run Isolated Postgres & Redis CI/Staging Gate:** Provision disposable PostgreSQL + Redis, run `npm run db:migrate:deploy`, execute the full Vitest suite (including `superadmin.test.ts`, concurrent refresh/DEK tests, and two-instance Redis rate-limit + disconnect tests), and run `scripts/verify-audit-chain.ts` and `scripts/verify-ciphertexts.ts`.
4. **Verify Web Production Build & Staging Smoke:** Run `npm run build -w cloak-env-web` in CI with font access, verify `/healthz` and `/readyz` in staging, and test CLI login + 15-minute token refresh end-to-end.
