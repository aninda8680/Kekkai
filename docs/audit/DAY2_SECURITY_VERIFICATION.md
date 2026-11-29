# CLOAK-ENV day 2 security verification

Date: 2026-11-27. Source context: [DAY1_AUDIT.md](DAY1_AUDIT.md) and [DAY1_FINAL_REPORT.md](DAY1_FINAL_REPORT.md). Audited commit remains `78df9af23bd0bfeff2aa80d2fc0dadf56f1bb274`; the worktree contains earlier uncommitted remediation. This pass covered the remaining Critical and High findings and their directly affected sibling admin app. No production system, customer credential, or separate Git repository was modified. The sibling app is within the writable parent workspace but outside the `Kekkai` Git repository.

## Release verdict

**NO-GO.** HYGIENE-001 remains Critical/PARTIAL because the embedded database credential needs owner rotation and deployment exposure review. AUTH-002, CRYPTO-002, and API-001 remain High/PARTIAL because real PostgreSQL and Redis integration could not be run. ARCH-002 is PARTIAL pending deployment inventory and governance of the separate admin app. The source changes and local HTTP checks do not substitute for those release gates.

## Finding results

| Finding | Day 2 status | Evidence and next gate |
|---|---|---|
| HYGIENE-001 (Critical) | **PARTIAL** | Removed the hardcoded DB URL fallback and `rejectUnauthorized: false` from `../kekkai-admin/src/lib/db.ts`; remote DB connections now require certificate verification. Added admin credential middleware for pages and API routes, and sanitized failures. Ten anonymous page/API requests returned 401; bad Basic credential returned 401; missing admin config returned 503. Six authenticated API routes returned 503 with a synthetic unreachable DB. Owner still must rotate/revoke the previously exposed DB credential, review exposure, and verify deployment TLS/proxy boundaries. |
| ARCH-002 (Informational) | **PARTIAL** | The sibling app is now source-protected and its production build passes, but it remains outside the `Kekkai` Git and npm workspaces. Owner must establish whether it ships in beta and govern or retire it. Shared admin credentials lack per-person audit attribution. |
| AUTH-002 (High) | **PARTIAL** | `deviceCodePoll` now commits code consumption, refresh-token creation, CLI-device creation, and issuance audit row together; a failed transaction returns generic 503 and leaves the approved code retryable. New synthetic failure/retry/replay test passes. Existing conditional refresh and replay tests pass. Real PostgreSQL concurrent refresh, replay, logout, atomic issuance and rollback have no result. |
| CRYPTO-002 (High) | **PARTIAL** | The shared conditional project-DEK installer and crypto boundary tests still pass. No source change was needed without new evidence. Real concurrent first-write API calls, persisted-winner decryption, and existing ciphertext inventory checks remain untested. This preserves the corrected PARTIAL status from the final day 1 report. |
| API-001 (High) | **PARTIAL** | Missing/unreachable Redis startup tests pass. The code still requires Redis before listen and uses Redis-backed stores in production. No two-instance distributed-limit or runtime disconnect test ran against Redis. |

Previously verified source fixes (AUTH-001, AUTH-003, ARCH-001, AUTH-004, API-003) remain recorded in the day 1 reports; no new evidence downgraded them. Medium findings retain their prior statuses and risks.

## Changed files

| Path | Change |
|---|---|
| `apps/api/src/controllers/auth.controller.ts` | Moved device-code burn, credential rows, and issuance audit row into one Prisma transaction; generic 503 on transaction failure. API response fields and token format remain compatible. |
| `apps/api/src/__tests__/device-issuance-atomicity.test.ts` | New synthetic rollback, retry, and replay regression test. |
| `apps/api/src/__tests__/superadmin.test.ts` | Creates real web-session fixtures and context-bearing JWTs; keeps the production auth guard intact. |
| `apps/api/src/__tests__/device-auth.test.ts` | Updates directly affected device-approval fixtures to use valid web sessions. |
| `../kekkai-admin/src/lib/db.ts` | Removed embedded DB fallback, requires validated database URL, verifies remote TLS, and fails on query errors without exposing database messages or fabricating data. |
| `../kekkai-admin/src/middleware.ts` | New Basic admin credential gate for dashboard pages and API routes; missing config fails closed; HTTP is rejected in production based on the request protocol. |
| `../kekkai-admin/src/app/api/{users,users/[id],stats,projects,audit,health}/route.ts` | Generic error responses, no fake project fallback, and health returns 503 when DB is unavailable. |
| `../kekkai-admin/.env.example` | Safe, intentionally invalid credential placeholders. |
| `docs/audit/DAY1_AUDIT.md` | Added day 2 status and evidence for the five targeted findings; corrected CRYPTO-002's overconfident day 1 status. |
| `docs/audit/DAY2_SECURITY_VERIFICATION.md` | This report. |

No Prisma schema/migration, crypto primitive, Redis middleware, package dependency, or production deployment configuration was changed on day 2. The sibling `.env.local` was not read for values, changed, or copied; a prior embedded credential still requires owner response.

## Infrastructure and real integration results

The repository has `docker-compose.yml` with PostgreSQL 15 and Redis 7, and Prisma migrations under `prisma/migrations/`. Those services were **not started**. Docker CLI and Docker Desktop are installed, but `docker info` could not connect to `npipe:////./pipe/docker_engine`; `com.docker.service` was stopped and `Start-Service` failed with service access error. Starting Docker Desktop did not create a usable daemon. Neither `127.0.0.1:5432` nor `127.0.0.1:6379` was listening. No local PostgreSQL or Redis server executable was found. The existing compose file uses fixed ports and persistent volumes, so it was not invoked against unknown local state.

| Required real check | Result |
|---|---|
| Apply actual Prisma migrations to disposable PostgreSQL | **Not run: no isolated PostgreSQL**. |
| Concurrent refresh consume/replay/logout and device issuance rollback | **Not run: no isolated PostgreSQL**. |
| Concurrent project DEK first writes and decrypt every resulting value | **Not run: no isolated PostgreSQL**. |
| Existing ciphertext compatibility on an approved copied data set | **Not run: no approved isolated data set**. No production data accessed. |
| Two API instances sharing Redis, limits and disconnect behavior | **Not run: no isolated Redis**. |
| Anonymous requests to sibling admin routes | **Passed locally:** ten page/API paths returned 401 in the development server with synthetic config; bad Basic credential returned 401. Production HTTP without a forwarded HTTPS indication returned 403. |

`NODE_ENV=test` deliberately skips the rate limiter, so any eventual two-instance Redis test must launch the API with production-equivalent limiter behavior and synthetic configuration. It must bind only to loopback/disposable ports and use a unique database/container namespace; never inherit an existing `.env` database or Redis URL. The test services should be torn down after verification.

## Regression tests and builds

All executed tests used synthetic keys/users and loopback-only failed endpoints. No printed credential value entered this report.

| Check | Result | Limit |
|---|---|---|
| Focused API Vitest across 10 files (crypto, KEK rotation, auth, refresh, device issuance, tenant, project privacy, audit key, hardening, Redis startup) | **27/27 passed** | Database behavior mocked; the Redis startup failure uses unreachable loopback `127.0.0.1:1`. |
| CLI help/flags Node tests | **10/10 passed** | No CLI expiry/keychain integration. |
| Web API origin Node tests | **2/2 passed** | No deployed API origin check. |
| API, CLI, shared package TypeScript production builds | **Passed** | No runtime infrastructure exercised. |
| Web TypeScript `--noEmit` | **Passed** | No production bundle. |
| Web `next build` with synthetic environment | **Failed** because `next/font/google` could not fetch Geist and Geist Mono in this network-restricted environment. This is a build verification blocker, not evidence of an auth/crypto regression. |
| Sibling admin `tsc --noEmit` and `next build` with synthetic environment | **Passed**. Its static pages and API middleware were bundled. |
| Sibling admin local HTTP checks | **10/10 anonymous paths returned 401**; bad Basic credential 401; missing config 503; six authorized routes returned 503 with synthetic unreachable DB. No real database was contacted. |
| Database-backed admin/device/full API suites | **Not run** against real DB. The prior superadmin attempt failed for missing PostgreSQL; its stale session fixtures have now been corrected but remain unexecuted. |

## Manual owner actions and residual risks

1. **Immediate:** determine whether the sibling admin database credential was live or deployed; revoke/rotate it and inspect access logs/history. The fallback has been removed from source, but historical exposure is not cured by deletion. Set a unique strong admin credential through an approved secret provider.
2. Provide an isolated Docker-capable or managed local test environment with disposable PostgreSQL/Redis and synthetic credentials. Apply the actual migrations there; run concurrent auth, DEK, distributed-limit, and disconnect tests. Do not point tests at existing production or customer services.
3. Establish the beta deployment inventory. Show that the sibling admin app is either absent or protected. Verify anonymous 401/403 responses in staging and ensure the app is reachable only through trusted HTTPS termination. A direct HTTP client can spoof `X-Forwarded-Proto: https`; the application middleware cannot itself prove a trusted reverse proxy. Restrict direct origin access and rate-limit authentication attempts at the network/proxy layer. The shared Basic credential provides no per-person attribution; decide whether that is acceptable for the admin deployment.
4. Re-run the web production build in CI with approved font access or locally bundled font assets; preserve the current CSP/auth behavior. No font-related application change was made here.
5. Before release, complete the remaining day 1 manual gates: audit-chain/key continuity, KEK rotation and rollback, CLI keychain/backup behavior, current dependency advisory review, and credential-history disposition.

**Release acceptance:** HYGIENE-001 must be resolved with credential response and protected/removed sibling routes; AUTH-002, CRYPTO-002, and API-001 must each have passing real infrastructure-backed evidence; the web production build and deployment checks must pass. Until then, public beta remains **NO-GO**.
