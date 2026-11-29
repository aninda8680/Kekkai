# CLOAK-ENV day 1 remediation verification

Date: 2026-11-27. Baseline and current `HEAD`: `78df9af23bd0bfeff2aa80d2fc0dadf56f1bb274`. This report compares that commit with the present, uncommitted working tree and uses [DAY1_AUDIT.md](DAY1_AUDIT.md) as the finding register. It is a targeted verification of the recorded remediations, not a new repository audit. The audit itself included pre-existing working-tree changes, so the Git diff alone cannot establish which edit belongs to which remediation. No application code was changed for this report.

## Verdict

**NO-GO for public beta.** The adjacent admin application still contains a credential-shaped database fallback and unauthenticated data routes (HYGIENE-001, Critical). Three High findings remain partially verified: refresh/device flow atomicity (AUTH-002), shared rate limiting (API-001), and first-writer DEK persistence (CRYPTO-002). Production database, Redis, deployment configuration, and credential-rotation controls have not been verified. Passing mocked unit tests and local builds do not close these gates.

## Finding counts

The initial day 1 register contained 12 findings. CRYPTO-002 and HYGIENE-003 were added during remediation, so the final inventory contains 14. “Before” below means the finding was unresolved when identified, including those two later discoveries. Severity is unchanged.

| Severity | Initial register | Added later | Before: unresolved | Verified fixed | Partial | Open | Blocked |
|---|---:|---:|---:|---:|---:|---:|---:|
| Critical | 1 | 0 | 1 | 0 | 0 | 0 | 1 |
| High | 5 | 1 | 6 | 3 | 3 | 0 | 0 |
| Medium | 4 | 1 | 5 | 1 | 4 | 0 | 0 |
| Low | 1 | 0 | 1 | 1 | 0 | 0 | 0 |
| Informational | 1 | 0 | 1 | 0 | 0 | 0 | 1 |
| **Total** | **12** | **2** | **14** | **5** | **7** | **0** | **2** |

“Verified fixed” means the specific reported source defect was removed and covered by available targeted tests. It does not mean deployment or every related workflow is verified. The earlier audit marks CRYPTO-002 `FIXED`; this final review classifies it **PARTIAL** because the synthetic concurrency test does not exercise PostgreSQL's concurrent update behavior or existing ciphertext. No finding was silently closed on the strength of a mock alone where the database behavior is the central claim.

## Finding disposition

| ID | Severity | Final status | Verification and remaining gate |
|---|---|---|---|
| HYGIENE-001 | Critical | **BLOCKED** | Sibling `../kekkai-admin/src/lib/db.ts` still has a credential-shaped fallback; sibling data routes have no authentication. It is outside this Git repository. Owner must rotate/revoke the credential and establish deployment exposure. |
| AUTH-001 | High | **FIXED** | `apps/api/src/auth/tokens.ts` signs both web and CLI JWTs with a 15-minute expiry and validates issuer, audience, signature, algorithm, and expiry. CLI has a 401 refresh path. Real CLI operation across expiry remains an acceptance test. |
| AUTH-002 | High | **PARTIAL** | `auth.controller.ts` uses a conditional refresh consume and transaction; replay and device-code guards have synthetic tests. Real PostgreSQL concurrency, refresh/replay/logout, and atomic device issuance are unverified. A failed write after device-code burn can strand login. |
| AUTH-003 | High | **FIXED** | `middleware/auth.ts` requires session/device context, rechecks revocation and service-token owner permission, and restricts service tokens to sync pull. Negative JWT, context, and tenant tests pass. In-flight revocation race and database integration remain residual risks. |
| ARCH-001 | High | **FIXED** | Web server actions use the single origin resolver in `app/api-origin.ts`; no fallback or health-probe retry remains. Origin tests pass. Deployment must provide a valid HTTPS `API_URL`; validation occurs on first API use. |
| API-001 | High | **PARTIAL** | Production requires `REDIS_URL` and waits for connectivity before listen; unavailable startup fails. No two-instance shared-limit or live disconnect test exists. Runtime Redis behavior and production provisioning remain unverified. |
| CRYPTO-001 | Medium | **PARTIAL** | Wrapped DEK and envelope validation and conditional rewrap are covered by focused tests. KEK still resides in the API environment/process; external KMS, safe live rotation, and inventory decrypt checks remain unverified. No zero-knowledge property is claimed. |
| CRYPTO-002 | High | **PARTIAL** | `crypto/project-dek.ts` conditionally installs a project DEK and returns the persisted winner; both write paths use it. Mocked concurrent writers, tampering, AAD, and nonce tests pass. PostgreSQL concurrent first writes and pre-existing ciphertext readability remain untested. This corrects the earlier `FIXED` classification. |
| API-002 | Medium | **PARTIAL** | Production requires a separate audit HMAC key and sensitive access rejects a missing actor/key. Direct auth/admin `auditLog.create` calls still produce unchained events; historical key continuity is unverified. |
| HYGIENE-002 | Medium | **PARTIAL** | CLI keychain/file fallback, migration, restricted writes, ignore patterns, and package dry run were reviewed; CLI build and help tests pass. Platform keychain/ACL migration and `.env.bak` handling remain untested end to end. Existing plaintext backups need an owner policy. |
| HYGIENE-003 | Medium | **PARTIAL** | Current marketing component uses placeholders. Credential-shaped text remains in committed history; its provenance and any need for rotation are unknown. |
| AUTH-004 | Medium | **FIXED** | Project lookup returns the same generic shape for unknown and nonmember requests. Synthetic outsider, role, environment-grant, and membership tests pass. Invitation workflow integration is still unverified. |
| API-003 | Low | **FIXED** | Global errors and CORS rejection are generic; 256 KB JSON limit and Helmet headers pass targeted tests. Browser CSP and deployed allow-list remain separate acceptance checks. |
| ARCH-002 | Informational | **BLOCKED** | In-tree admin router is protected, but ownership and deployment status of the sibling admin implementation are unknown. Resolve with HYGIENE-001 and release artifact inventory. |

## Changed-boundary review

The inspected Git diff covers API token issuance, refresh/device controllers, auth/RBAC boundary, DEK and KEK handling, audit and rate-limit middleware, web API origin selection, CLI credential handling, ignore files, Prisma schema, and the KEK rewrap script. New untracked tests and helpers were inspected where they underpin the recorded claims. The single Redis store is shared by the named limiters with separate key prefixes; local synthetic tests establish startup rejection but not distributed counting. Secret reveal and sync pull still await audit writes before plaintext response. The service-token route gate and fresh owner-permission lookup remain in place. No change was found that intentionally removes those controls.

One **test conflict** surfaced: `apps/api/src/__tests__/superadmin.test.ts` creates web JWTs without a `sessionId`, while the remediated `requireAuth` rejects such tokens. That test must create real web sessions and context-bearing tokens before its privileged expectations can be meaningful. Its five database-backed cases could not reach that assertion here because no isolated PostgreSQL server was available. This is a stale regression test, not evidence that the authorization guard should be relaxed.

## Builds, tests, and checks

All runs used synthetic environment values and loopback-only failed connection targets. No production endpoint or customer credential was used.

| Check | Result | Limit |
|---|---|---|
| Focused API Vitest: crypto, KEK rotation, auth, refresh, tenant, project privacy, audit key, API hardening, rate-limit startup | **26/26 passed**, 9 files | Database behavior mocked; unreachable Redis test emits expected connection errors. |
| CLI help/flags Node tests | **10/10 passed** | Does not exercise keychain, credential migration, or 15-minute refresh. |
| Web API origin Node tests | **2/2 passed** | Does not prove deployed `API_URL` or browser CSP. |
| API TypeScript build (`npm run build -w @cloak-env/api`) | **Passed** | No runtime database/Redis initialization. |
| CLI TypeScript build (`npm run build -w cloak-env`) | **Passed** | No package install or platform keychain exercise. |
| Web and shared TypeScript `--noEmit` | **Passed** | Full Next.js production build not run. |
| Database-backed `superadmin.test.ts` | **1 passed, 5 failed for missing isolated DB** at `127.0.0.1:1` | Also contains stale context-free JWT fixtures; update before relying on it. Not a successful suite. |
| `npm audit --offline --omit=dev --json` | **0 cached advisories** | Offline cache is not current vulnerability verification. |
| `npm ls --omit=dev --all` | **Exit 1** | Existing install contains extraneous packages; clean install/reproducibility not established. |
| `git diff --check` | **One whitespace error**: blank EOF line in `apps/kekkai-web/app/actions.ts` | Cosmetic; no security effect. CRLF conversion warnings also emitted. |
| Full root tests, web production build, live PostgreSQL/Redis integration, online dependency advisory review, complete history scan, deployment checks | **Not verified** | Require isolated services, safe CI, or deployment owner evidence. Prior root test attempt in the audit stalled on Redis. |

## Remaining security risks and manual actions

1. **Immediate credential response:** owner of `../kekkai-admin` and its database must determine whether the embedded connection string was live, revoke/rotate it, review access logs and deployment exposure, remove the fallback, enforce verified TLS, and protect every admin data route. Removing the current literal does not undo historical disclosure.
2. Determine whether the committed marketing example ever matched a live credential. Rotate it if it did; review relevant history and published bundles without copying the value into tickets or reports.
3. Inventory beta deployments and release artifacts. Confirm whether the sibling admin app is reachable and retire or govern it; verify the in-tree admin route's intended audience.
4. Configure production `API_URL` (HTTPS), `REDIS_URL`, `JWT_SECRET`, `MASTER_KEK`/key ring, and `AUDIT_HMAC_KEY` through approved secret injection. Verify startup, TLS, CORS allow-list, and failure behavior in a staging deployment. `DEPLOYED_API_URL` alone is no longer sufficient for the web app.
5. Preserve old KEKs and historical audit verification material while planning rotation. Verify audit-chain continuity before and after any key change. Do not perform a destructive key migration or discard old keys on this report's evidence.
6. Decide retention/deletion policy for CLI `.env.bak` plaintext files and check OS keychain/ACL behavior on supported platforms. Existing local backups and previously exposed credentials need separate treatment.

## Day 2 backend and infrastructure tasks

| Priority | Task and measurable completion |
|---|---|
| P0 | Resolve HYGIENE-001 and ARCH-002 with owner/deployment evidence; rotate the affected DB credential; anonymous sibling admin route tests return 401/403 or the surface is absent from beta. |
| P0 | Provision disposable PostgreSQL with the exact beta schema. Test concurrent refresh use/replay, logout, device-code issuance failure recovery, membership/role revocation, superadmin access with valid web sessions, and first-write DEK races across concurrent requests. Verify every resulting ciphertext decrypts with its persisted project DEK. |
| P0 | Provision disposable Redis and run two API instances. Prove shared counters, limits on auth/device/secret routes, startup rejection without Redis, and fail-closed response on disconnect. |
| P0 | Run a clean CI build/test matrix for API, CLI, shared package, and web using synthetic values; fix stale superadmin fixtures; include CLI access expiry/refresh and restricted-environment negative tests. |
| P1 | Unify direct auth/admin audit events with the chained writer or formally separate them from the integrity guarantee; verify historical chains and key-version migration before rollout. |
| P1 | Verify KEK rotation on a copied isolated data set with backup, conditional rewrap, full unwrap/decrypt sampling, and rollback while old keys are retained. Decide whether external KMS is a beta requirement; document backend-compromise limits. |
| P1 | Perform a fresh dependency advisory check and clean install/lockfile integrity check in CI; review full Git history and release bundles for credential exposure; record credential disposition. |
| P1 | Test CLI keychain, restricted file fallback, migration, logout, plaintext backup retention, and package contents on each supported OS. Verify production `API_URL`, audit key, Redis and TLS configuration in staging. |

Public beta may be reconsidered only after the Critical and High findings are verified fixed, required credentials are rotated, and the essential DB, Redis, authorization, audit, and deployment controls above have passing evidence. Current status is **NO-GO**.
