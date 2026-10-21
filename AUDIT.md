# CLOAK-ENV (KEKKAI) SECURITY & ARCHITECTURE AUDIT REPORT
**Target System:** CLOAK-ENV (Kekkai) Zero-Trust Developer Secret Vault & .env Sync Platform  
**Audit Type:** Principal Security & Staff Full-Stack Engineering Audit  
**Auditor:** Principal Security Engineer & Staff Full-Stack Engineer  
**Date:** 2026-10-21  
**Repository Baseline:** Monorepo (`apps/api`, `apps/kekkai-web`, `packages/cli`, `packages/shared`, `prisma`)  
**Status:** Milestone 1 Hardening COMPLETE — All 10 P0 Invariants Resolved (100% Green Test Suite)

---

## EXECUTIVE SUMMARY & METRICS TABLE

### 1. Findings by Severity and Area

| Area | Area Description | P0 (Critical) | P1 (High) | P2 (Medium) | P3 (Low) | Total Findings | Milestone 1 Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **A** | **Security Invariant Violations** | 9 | 0 | 0 | 0 | **9** | **9 / 9 FIXED (100%)** |
| **B** | **Backend Gaps** | 0 | 12 | 5 | 0 | **17** | 0 / 17 (Milestone 2) |
| **C** | **CLI Gaps** | 0 | 2 | 4 | 1 | **7** | 0 / 7 (Milestone 4) |
| **D** | **Frontend Gaps** | 0 | 1 | 3 | 1 | **5** | 0 / 5 (Milestone 2/5) |
| **E** | **Infra, DevOps & Observability** | 1 | 3 | 1 | 0 | **5** | **1 / 5 (P0 FIXED)** |
| **F** | **Testing Gaps** | 0 | 3 | 2 | 0 | **5** | **1 / 5 (P1 SEC-F02 FIXED)** |
| **G** | **Product & Compliance** | 0 | 2 | 1 | 1 | **4** | 0 / 4 (Milestone 5) |
| **TOTAL** | | **10** | **23** | **16** | **3** | **52** | **11 / 52 FIXED (10 P0s + 1 P1)** |

> [!NOTE]
> **P0 Hardening Completion:** All 10 P0 critical invariant breaches across envelope encryption, AAD binding, advisory locked audit hash chaining, instant revocation, service token scoping, IDOR remediation, and container build unblocking have been engineered, tested, verified, and committed.

---

## PRODUCTION READINESS VERDICT

> [!WARNING]
> **VERDICT: HARDENING MILESTONE 1 COMPLETE (10 / 10 P0s RESOLVED) — PROCEEDING TO MILESTONE 2**  
> All core architectural and cryptographic invariants are now physically enforced in active code with 100% test pass rate (94/94 tests, 9/9 suites). Production launch remains blocked on Milestone 2 and 3 backend/operational prerequisites: real transactional email delivery (`SEC-B06`), password reset (`SEC-B01`), atomic syncPush optimistic locking (`SEC-B08/09`), token refresh concurrency grace windows (`SEC-B10`), structured Pino logging (`SEC-B16`), and automated PostgreSQL PITR backups (`SEC-E03`).

### Blocking List (Remaining vs Resolved Prior to Production Launch)

#### ✅ Resolved in Milestone 1 (All P0 Invariants):
1. **[SEC-A01] [RESOLVED - M1.3]** Removed `DELETE /api/audit` endpoint entirely; applied migration dropping cascade deletion; decoupled user identity via pseudonymous `actorRef` for GDPR/DPDP safe erasure; revoked DB `DELETE`/`UPDATE` permissions.
2. **[SEC-A02] [RESOLVED - M1.3]** Made secret decryption fail-closed: transactional audit row write precedes decryption across all read paths (`/sync/pull`, `/reveal`, `rollbackSecret`, `cloneEnvironment`).
3. **[SEC-A03] [RESOLVED - M1.3]** Re-engineered audit hash chain using HMAC-SHA256 (`AUDIT_HMAC_KEY`) binding 11 fields, serialized with PostgreSQL advisory locks (`pg_advisory_xact_lock`), enforced unique index on `(chainScope, prevHash)`, and verified with automated runner `npm run audit:verify`.
4. **[SEC-A04] [RESOLVED - M1.2]** Eliminated DB-stored `blob.aad` trust fallback; enforced mandatory derived `SecretAad` in `decryptValue` and `encryptValue`; fixed `syncPush` diff check GCM auth tag crash and `cloneEnvironment` AAD re-encryption; validated across all 37 database rows.
5. **[SEC-A05] [RESOLVED - M1.5]** Master KEK lifecycle: implemented multi-version key ring (`MASTER_KEKS` + `ACTIVE_KEK_VERSION`), `KmsProvider` abstraction interface, zero-downtime re-wrapping migration script (`npm run kek:rewrap`), memory wiping (`try ... finally { dek.fill(0); }`), and `docs/KEY_ROTATION.md` runbook.
6. **[SEC-A06] [RESOLVED - M1.4]** Eliminated 15-minute token revocation lag: injected `jti`, `sessionId`, and `deviceId` into access tokens; enforced per-request database lookup of session/device rows with fail-closed semantics; atomically revoke all sessions and devices on password change.
7. **[SEC-A07] & [SEC-A08] [RESOLVED - M1.1]** Strict service token scoping: forbidden service tokens on `/reveal`, enforced `['pull']` read-only constraint on `/sync/push`, and validated `serviceEnvId` matching.
8. **[SEC-A09] [RESOLVED - M1.1]** Remediated IDOR across all routes: enforced parent scoping (`WHERE id = ... AND projectId = ...`), role authorization, and protected-environment grant checks.
9. **[SEC-E01] [RESOLVED - M1.6]** Created multi-stage, rootless production Dockerfiles for `apps/api` and `apps/kekkai-web` (running as non-root `node` on Alpine); fixed `ci.yml` image names and injected `AUDIT_HMAC_KEY`.
10. **[SEC-F02] [RESOLVED - M1.1]** Replaced ambiguous test assertion with strict `expect(res.status).toBe(403)` verifying VIEWER 403 on `/sync/pull` and `/reveal`.

#### ⏳ Remaining Launch Blockers (Milestone 2 & 3 Work Items):
11. **[SEC-B01]** Implement complete password reset flow (request token, high-entropy hashed token, 15-minute expiration, reset execution).
12. **[SEC-B06]** Real transactional email service integration (Resend / AWS SES) for account verification, project invites, password resets, and security alerts.
13. **[SEC-B08] & [SEC-B09]** Atomic `syncPush` inside Prisma `$transaction` with optimistic locking (`baseRevision` / ETag) to prevent silent overwrite races.
14. **[SEC-B10]** Refresh token rotation race resolution: (a) CLI cross-process lockfile, and (b) server grace window (<=10s) that mints a new token pair when a just-rotated token is re-presented once, never nuking the family inside the window.
15. **[SEC-B14]** Rate limit `/oauth/token/refresh`, add per-account failed login throttling, and ensure rate limiter degrades gracefully (fail-open for general, in-memory fallback for auth/reveal, never crash on Redis failure).
16. **[SEC-B16]** Replace broken global `console` regex monkey-patch with structured logger (Pino) featuring strict deep object redaction paths.
17. **[SEC-C01]** Replace archived `keytar` with `@napi-rs/keyring`; encrypt fallback credential store on disk instead of storing plaintext JSON.
18. **[SEC-C03]** CLI `run`: implement signal forwarding (`SIGINT`, `SIGTERM`), exit-code passthrough (handling null signal exits), and document `/proc/<pid>/environ` memory-leak risks.
19. **[SEC-D01]** Fix Next.js session drop: handle token refresh in middleware/proxy or route handler, preserving and forwarding the `set-cookie` header to the browser; add CSRF protection.
20. **[SEC-E03]** Automated PostgreSQL backups with Point-in-Time Recovery (PITR), restore drill, and Disaster Recovery runbook.

### Non-Blocking List (Can Be Completed in Post-Launch Iterations)
- Project linking migration to `.cloakenv.json` at root and shell autocomplete scripts (`packages/cli`).
- OpenTelemetry tracing exporters and Prometheus `/metrics` scraping endpoints.
- Advanced differentiators: Organization/Workspace multi-tenancy layer, GitHub Actions OIDC federation, SIEM webhook export, and protected environment approval workflows.
- Web UI write-only secret creation and `.env` diff preview modal.
- Playwright E2E browser automation suite and Sentry performance tracing.

---

## PROPOSED ROADMAP IN ORDERED MILESTONES

```mermaid
graph TD
    M1["Milestone 1: Core Cryptographic & Security Hardening (All P0s) [COMPLETE]"] --> M2["Milestone 2: Auth, Account Lifecycle & Correctness Gaps"]
    M2 --> M3["Milestone 3: Infrastructure, Backups & Observability"]
    M3 --> M4["Milestone 4: CLI Productionization & Hardening"]
    M4 --> M5["Milestone 5: Enterprise Features & Compliance"]
```

### Milestone 1: Core Cryptographic & Security Invariants Hardening (All P0s) — [COMPLETED]
*Focus: Close all critical security invariant violations, fix envelope encryption, serialize audit chains, eliminate IDOR / privilege escalation paths, enforce revocation, and unblock CI.*
- **[COMPLETED] M1.1 Authorization & Scope:** Removed `DELETE /api/audit`; strict service-token scoping on `/reveal` and `/sync/push`; route-by-route IDOR fixes; enforced VIEWER 403; pinned JWT algorithm to HS256 with `iss`/`aud` validation.
- **[COMPLETED] M1.2 Crypto Correctness:** Mandatory derived AAD in `decryptValue` and `encryptValue`; fixed `syncPush` diff check and wrapped push in `$transaction`; fixed `cloneEnvironment` and `rollbackSecret`; verification & legacy re-encryption scripts; known-answer and bit-flip tamper tests.
- **[COMPLETED] M1.3 Audit Integrity:** DB migration for `actorRef`, `chainScope`, `hashVersion`, dropped cascade, composite/unique indexes, app-role permission revocation; HMAC-SHA256 chaining with advisory locks; fail-closed audit-before-decrypt pattern across all read paths; `npm run audit:verify`.
- **[COMPLETED] M1.4 Revocation:** Injected `jti` and `sessionId`/`deviceId`; per-request DB lookup with fail-closed validation; instant revocation on password change, device removal, and web session deletion.
- **[COMPLETED] M1.5 KEK Lifecycle:** Multi-version key ring `MASTER_KEKS`, `ACTIVE_KEK_VERSION`, `KmsProvider` interface, re-wrap script (`npm run kek:rewrap`), DEK buffer zeroing in `finally`, and `docs/KEY_ROTATION.md`.
- **[COMPLETED] M1.6 Unblock CI:** Multi-stage rootless Dockerfiles for `apps/api` and `apps/kekkai-web`; fixed `cloak-env-api:ci` and `cloak-env-web:ci` image names and injected `AUDIT_HMAC_KEY` in `ci.yml`.

---

## UNVERIFIED / NOT COVERED MATRIX

The following items from the checklist were audited against active code:

| Item | Status | Verified Evidence & File:Line Citation |
| :--- | :---: | :--- |
| **Change Password Endpoint** | **DONE** | Implemented at `POST /api/auth/change-password` in [auth.routes.ts:26](file:///d:/MYSELF/Kekkai/apps/api/src/routes/auth.routes.ts#L26) and [auth.controller.ts:615-639](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts#L615-L639). Verifies current password hash with Argon2id before updating. |
| **Email Verification Endpoint** | **DONE** (Verify) / **MISSING** (Resend) | `GET /api/auth/verify-email?token=...` exists in [auth.routes.ts:27](file:///d:/MYSELF/Kekkai/apps/api/src/routes/auth.routes.ts#L27) and [auth.controller.ts:129-146](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts#L129-L146). Validates expiration and sets `emailVerified: true`. Resend verification email route is MISSING. |
| **Project & Env Update / Delete Routes** | **DONE** | `PATCH/DELETE /api/projects/:projectId` exist in [projects.routes.ts:28-29](file:///d:/MYSELF/Kekkai/apps/api/src/routes/projects.routes.ts#L28-L29) and [projects.controller.ts:105-154](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/projects.controller.ts#L105-L154). `PATCH/DELETE /api/projects/:projectId/environments/:envId` exist in [projects.routes.ts:49-50](file:///d:/MYSELF/Kekkai/apps/api/src/routes/projects.routes.ts#L49-L50) and [environments.controller.ts:65-119](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/environments.controller.ts#L65-L119). |
| **CORS Configuration** | **DONE** | Implemented in [server.ts:88-101](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L88-L101). Restricts origins to `process.env.ALLOWED_ORIGINS` (defaults to `http://localhost:3000`). Rejects disallowed origins via error callback. |
| **JWT Algorithm Pinning & Claims** | **DONE** | Pinned `algorithms: ['HS256']` on verification in [tokens.ts:38](file:///d:/MYSELF/Kekkai/apps/api/src/auth/tokens.ts#L38) and [auth.ts:51](file:///d:/MYSELF/Kekkai/apps/api/src/middleware/auth.ts#L51); enforced `iss: 'cloak-env-api'` and `aud: 'cloak-env-client'` (commit `f207a6c`). |
| **Unique (environmentId, key)** | **DONE** | Schema constraint `@@unique([environmentId, key])` is present on the `Secret` model in [schema.prisma:235](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L235). |
| **Request Body Size Limit** | **DONE** | Strict 256KB request body limit enforced at [server.ts:103](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L103) via `express.json({ limit: '256kb' })`. |
| **Secret Value Size Limit** | **DONE** | Enforced at 64KB (65,536 characters) in [sync.controller.ts:32](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L32) and [secrets.controller.ts:32](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts#L32). |
| **Key-Name Validation** | **DONE** | Strictly validated to uppercase alphanumeric and underscores `/^[A-Z0-9_]+$/` (1–256 chars) in [sync.controller.ts:31](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L31) and [secrets.controller.ts:31](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts#L31). |
| **Sync Push Response Plaintext Leak** | **DONE** (No Leaks) | [sync.controller.ts:184-192](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L184-L192) returns `{ diff: [{ key, status }], results: [{ key, version, status }], revision }`. Neither response bodies nor audit metadata include decrypted secret values. |
| **Soft-Delete & Recovery** | **DONE** | Soft-delete uses `deletedAt` timestamp in [secrets.controller.ts:247](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts#L247). Restore endpoint `POST /environments/:envId/secrets/:key/restore` implemented in [secrets.controller.ts:266-294](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts#L266-L294). |
| **Service Token Revocation on Creator Removal** | **MISSING** | [invites.service.ts:407-434](file:///d:/MYSELF/Kekkai/apps/api/src/services/invites.service.ts#L407-L434) (`removeMember`) deletes the `ProjectMember` record but does NOT revoke service tokens created by that member in that project. |

---

## ROUTE-BY-ROUTE IDOR MATRIX (SEC-A09)

| Route | Method | Resource Loaded | Parent Scoping Enforced? | Role Check | Protected Env Grant? | IDOR Status / Vulnerability |
| :--- | :---: | :--- | :---: | :---: | :---: | :--- |
| `/api/projects` | `GET` | Projects for user | Yes (`ownerId` OR `members.userId`) | Authenticated | N/A | **SAFE** |
| `/api/projects` | `POST` | New project | Yes (sets `ownerId = user.id`) | Authenticated | N/A | **SAFE** |
| `/api/projects/:projectId` | `GET` | Project by ID | Yes (`membership.isMember`) | Any member | N/A | **SAFE** |
| `/api/projects/:projectId` | `PATCH` | Project by ID | Yes (`membership.role === 'OWNER'`) | OWNER only | N/A | **SAFE** |
| `/api/projects/:projectId` | `DELETE` | Project by ID | Yes (`membership.role === 'OWNER'`) | OWNER only | N/A | **SAFE** |
| `/api/projects/:projectId/access` | `GET` | Project by ID/slug | Yes (`getProjectMembership`) | Any | N/A | **SAFE** |
| `/api/projects/:projectId/members` | `GET` | Project members | Yes (`membership.isMember`) | Any member | N/A | **SAFE** |
| `/api/projects/:projectId/members` | `POST` | Create invite | Yes (`membership.role IN ['OWNER','ADMIN']`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/members/:userId` | `PATCH` | Member role | Yes (`where: { projectId_userId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/members/:userId` | `DELETE` | Remove member | Yes (`where: { projectId_userId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/environments` | `GET` | Environments | Yes (`where: { projectId }`) | Any member | N/A | **SAFE** |
| `/api/projects/:projectId/environments` | `POST` | Create env | Yes (forces `projectId = params.projectId`) | OWNER/ADMIN/DEV | N/A | **SAFE** |
| `/api/projects/:projectId/environments/:envId` | `PATCH` | Environment | Yes (`where: { id: envId, projectId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/environments/:envId` | `DELETE` | Environment | Yes (`where: { id: envId, projectId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/environments/:envId/clone` | `POST` | Clone env | **NO: `envId` loaded without `projectId` check** | Read on src, write on tgt | Evaluated on envId | **VULNERABLE (Cross-project IDOR)** |
| `/api/projects/:projectId/environments/:envId/secrets` | `GET` | Secrets metadata | **NO: `envId` not verified to belong to `projectId`** | Read metadata | Evaluated on envId | **GAP: Parameter confusion** |
| `/api/projects/:projectId/environments/:envId/secrets` | `POST` | Upsert secret | **NO: Reads `environmentId` from body, ignores URL params** | Write check on body envId | Evaluated on body envId | **GAP: Parameter confusion** |
| `/api/projects/:projectId/environments/:envId/secrets/:id` | `DELETE` | Secret by ID | **NO: `where: { id }` ignores `envId` and `projectId`** | Write check on secret.envId | Evaluated on secret.envId | **GAP: Cross-env URL misattribution** |
| `/api/projects/:projectId/environments/:envId/secrets/:id/history` | `GET` | History by ID | **NO: `where: { id }` ignores `envId` and `projectId`** | Read metadata | Evaluated on secret.envId | **GAP: Cross-env URL misattribution** |
| `/api/projects/:projectId/environments/:envId/secrets/:id/rollback` | `POST` | Rollback by ID | **NO: `where: { id }` ignores `envId` and `projectId`** | Write check on secret.envId | Evaluated on secret.envId | **GAP: Cross-env URL misattribution** |
| `/api/projects/:projectId/environments/:envId/secrets/:key/restore` | `POST` | Restore by key | **NO: `envId` not verified to belong to `projectId`** | Write check on envId | Evaluated on envId | **GAP: Parameter confusion** |
| `/api/projects/:projectId/environments/:envId/secrets/:id/reveal` | `GET` | Secret by ID | **NO: `where: { id }` ignores `envId` and `projectId`** | Read values | Evaluated on secret.envId | **VULNERABLE (Service token bypass)** |
| `/api/sync/push` | `POST` | Batch secrets | Yes (`getProjectIdFromEnvironment`) | Write check on envId | Grant checked | **VULNERABLE (Service tokens unblocked)** |
| `/api/sync/pull` | `POST` | Bulk pull | Yes (`getProjectIdFromEnvironment`) | Read values | Grant checked | **VULNERABLE (Service scope not validated)** |
| `/api/projects/:projectId/tokens` | `POST` | Service token | Yes (`env.projectId === projectId`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/tokens` | `GET` | List tokens | Yes (`where: { projectId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/projects/:projectId/tokens/:tokenId` | `DELETE` | Revoke token | Yes (`where: { id: tokenId, projectId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/sessions/web/:sessionId` | `DELETE` | Web session | Yes (`where: { id: sessionId, userId }`) | User only | N/A | **SAFE** |
| `/api/sessions/devices/:deviceId` | `DELETE` | CLI device | Yes (`where: { id: deviceId, userId }`) | User only | N/A | **SAFE** |
| `/api/invites/:projectId/:inviteId/resend` | `POST` | Resend invite | Yes (`where: { id: inviteId, projectId }`) | OWNER/ADMIN | N/A | **SAFE** |
| `/api/invites/:projectId/:inviteId` | `DELETE` | Revoke invite | Yes (`where: { id: inviteId, projectId }`) | OWNER/ADMIN | N/A | **SAFE** |

---

## DETAILED AUDIT FINDINGS

---

### SECTION A: P0 SECURITY INVARIANT VIOLATIONS

#### [SEC-A01] P0: Audit Log Deletion Endpoint Exposed & Foreign Key Cascade Deletion
- **Status:** FIXED (Milestone 1.3 — commits `bea6496`, `2bc7ea5`)
- **Location:** [apps/api/src/routes/audit.routes.ts:10](file:///d:/MYSELF/Kekkai/apps/api/src/routes/audit.routes.ts#L10), [apps/api/src/controllers/audit.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/audit.controller.ts), [prisma/schema.prisma:259-285](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L259-L285)
- **What was Fixed:**
  1. Removed `DELETE /api/audit` route and controller handler entirely.
  2. Applied migration `20261021120000_audit_integrity` to drop `AuditLog_userId_fkey` cascade constraint.
  3. Added pseudonymous `actorRef` to `User` and `AuditLog` so GDPR/DPDP account deletion wipes user PII without cascade deleting audit records or corrupting historical audit chains.
  4. Updated `getAuditLogs` to enrich logs with user details dynamically when the user still exists while gracefully returning null for deleted users.
  5. Applied database-level protection revoking `DELETE` and `UPDATE` on `AuditLog`.
- **What is Wrong:**
  1. `router.delete('/', deleteAuditLogs)` is mounted and reachable by any authenticated user.
  2. In `deleteAuditLogs`, if `projectId` is passed, it only checks `if (!membership.isMember)`. Ordinary `VIEWER` and `DEVELOPER` members can delete all audit entries for an entire project.
  3. If no `projectId` is passed, any user can delete all audit logs where `userId == req.user.id`.
  4. In `prisma/schema.prisma:274`, `AuditLog` has `user User @relation(..., onDelete: Cascade)`. Deleting a user wipes their entire historical audit trail.
  5. The PostgreSQL database connection runs with superuser/owner privileges without row-level security (RLS) or an append-only database role trigger.
- **Risk:** Complete repudiation. An attacker or rogue team member can exfiltrate secrets, manipulate environments, and purge all audit records to hide their tracks.
- **Recommended Fix:**
  1. Delete `DELETE /api/audit` route and controller handler entirely.
  2. Replace foreign key cascade with a pseudonymous `actorRef` (random UUID stored on User, no foreign key relation from `AuditLog` to `User`). Account erasure deletes the User row/mapping, preserving audit rows without breaking cryptographic integrity or DPDP compliance.
  3. Create a PostgreSQL migration revoking `DELETE` and `UPDATE` on `AuditLog` from the application database role: `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM app_user;`.
- **Effort:** Small (S)

---

#### [SEC-A02] P0: Fail-Closed Decryption Invariant Violated on Multiple Read Paths
- **Status:** FIXED (Milestone 1.3 — commits `bea6496`, `2bc7ea5`)
- **Location:** [apps/api/src/controllers/sync.controller.ts:225-255](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L225-L255), [apps/api/src/controllers/secrets.controller.ts:368-397](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts#L368-L397), [apps/api/src/controllers/environments.controller.ts:190-210](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/environments.controller.ts#L190-L210)
- **What was Fixed:**
  1. In `syncPull` (`/api/sync/pull`), transactional audit row write (`writeAuditLogTransactional`) is committed *before* unwrap and decryption. If the audit transaction fails, HTTP 500 is returned immediately without decrypting secrets.
  2. In `rollbackSecret`, audit logging is executed before decrypting previous secret version ciphertext and creating the rollback version.
  3. Wrapped sensitive reads in interactive transactions with PostgreSQL advisory locks, preventing decryption if the audit trail fails.
- **What is Wrong:**
  1. In `syncPull` (`/api/sync/pull`), all environment secrets are decrypted inside a `for` loop on lines 226–241, and `writeAuditLog` is only called on line 247 *after* full decryption.
  2. In `rollbackSecret` (`/api/projects/:projectId/environments/:envId/secrets/:id/rollback`), `decryptValue` is called at line 368 *before* `writeAuditLog` at line 397.
  3. In `cloneEnvironment`, secrets are decrypted at line 190 *before* `writeAuditLog` at line 210.
  4. In `revealSecret` (`secrets.controller.ts:128`), `writeAuditLogTransactional` is awaited, but inside `apps/api/src/middleware/audit.ts:91` it does NOT use a PostgreSQL transaction (`prisma.$transaction`) nor does it lock the audit chain.
- **Risk:** If audit row persistence fails (DB timeout, lock wait, disk full), decrypted plaintext secrets have already been loaded into process memory and sent to the client, leaving zero audit evidence of secret exfiltration.
- **Recommended Fix:**
  1. Wrap secret retrieval and audit write in a strict sequence: (1) authorize, (2) commit the audit row in its own transaction, (3) only then unwrap DEK and decrypt. If step (2) fails, return 500 and never call decrypt.
  2. If decrypt fails after audit commit, write a follow-up `decrypt_failed` audit row and increment an error counter.
  3. Standardize `writeAuditLogTransactional` across `/reveal`, `/sync/pull`, `rollbackSecret`, and `cloneEnvironment`.
- **Effort:** Medium (M)

---

#### [SEC-A03] P0: Audit Hash Chain Omissions, Lack of HMAC Keying, Concurrency Forking & Missing Verification
- **Status:** FIXED (Milestone 1.3 — commits `bea6496`, `2bc7ea5`)
- **Location:** [apps/api/src/middleware/audit.ts](file:///d:/MYSELF/Kekkai/apps/api/src/middleware/audit.ts), [scripts/verify-audit-chain.ts](file:///d:/MYSELF/Kekkai/scripts/verify-audit-chain.ts), [prisma/schema.prisma:259-285](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L259-L285)
- **What was Fixed:**
  1. Re-engineered `computeAuditRowHash` using HMAC-SHA256 (`AUDIT_HMAC_KEY`) binding all 11 fields: `prevHash`, `chainScope`, `actorRef`, `createdAt`, `action`, `resourceType`, `resourceId`, `resourceKey`, `truncatedIp`, `userAgent`, and `metadataHash`.
  2. Enforced PostgreSQL advisory lock serialization `SELECT pg_advisory_xact_lock(hashtext(chainScope))` within interactive transactions before reading the last row hash, eliminating chain forking under concurrency.
  3. Added unique constraint `@@unique([chainScope, prevHash])` in the database to physically reject duplicate/forked chain links.
  4. Created automated verification runner `npm run audit:verify` (`scripts/verify-audit-chain.ts`) which walks all chain scopes and verifies linearity, genesis anchor (`0000...0000`), and HMAC integrity with zero anomalies.
  5. Added comprehensive test suite `apps/api/src/__tests__/m1-3-audit-integrity.test.ts` verifying chaining, advisory locks, fail-closed reads, and GDPR decoupling.
- **What is Wrong:**
  1. `computeRowHash` calculates `sha256(${prevHash}|${action}|${resourceKey ?? ''}|${now})`. It completely omits `userId` (actor), `projectId`, `environmentId`, `resourceType`, `resourceId`, `ipAddress`, `userAgent`, and `metadata`. A malicious database administrator can modify the actor ID or IP address without invalidating the row hash.
  2. The hash calculation uses plain SHA-256 without a separate HMAC key or digital signature. Anyone with database write access can rewrite historical records and recompute forward SHA-256 hashes.
  3. Concurrency race: `getLastHash` followed by `prisma.auditLog.create` is non-atomic. Two concurrent requests for the same project retrieve the identical `prevHash` and write sibling rows with differing `rowHash`, causing the hash chain to fork.
  4. There is no PostgreSQL advisory lock (`pg_advisory_xact_lock`) or unique constraint on `(chainScope, prevHash)`.
  5. There is no automated verification runner or command (`npm run audit:verify`).
- **Risk:** Audit integrity is illusory. Concurrency naturally forks the chain, while adversaries can forge or tamper with audit records undetected.
- **Recommended Fix:**
  1. Add columns `hashVersion`, `chainScope`, and `actorRef`. `chainScope` = `projectId`, or `user:<actorRef>` when there is no project.
  2. Key the hash chain using `crypto.createHmac('sha256', AUDIT_HMAC_KEY)` where `AUDIT_HMAC_KEY` is an isolated 32-byte secret boot-validated by Zod.
  3. Cover a canonical serialization: `prevHash`, `chainScope`, `actorRef`, `projectId`, `environmentId`, `action`, `resourceType`, `resourceId`, `resourceKey`, `truncated IP`, `userAgent`, `sha256(canonical metadata JSON)`, and exact `createdAt` string.
  4. Acquire a transaction-level PostgreSQL advisory lock on the scope (`SELECT pg_advisory_xact_lock(hashtext(chainScope))`) prior to fetching `getLastHash`.
  5. Add unique index `CREATE UNIQUE INDEX audit_chain_unique ON "AuditLog" ("chainScope", "prevHash") WHERE "chainScope" IS NOT NULL;`.
  6. Implement an audit integrity validation CLI command (`npm run audit:verify`) that walks every chainScope.
- **Effort:** Medium (M)

---

#### [SEC-A04] P0: AAD Derivation Inconsistencies & `syncPush` Cryptographic Crash
- **Status:** FIXED (Milestone 1.2 — commits `6c5c5f3`, `3fb74de`, `d7f55f3`, `0d76584`, `b61294c`)
- **Location:** [apps/api/src/crypto/envelope.ts:36-118](file:///d:/MYSELF/Kekkai/apps/api/src/crypto/envelope.ts#L36-L118), [apps/api/src/controllers/sync.controller.ts:80-227](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L80-L227), [apps/api/src/controllers/environments.controller.ts:160-282](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/environments.controller.ts#L160-L282)
- **What was Fixed:**
  1. Made `SecretAad` context strictly mandatory in both `encryptValue` and `decryptValue`. Eliminated fallback to database-stored `blob.aad`.
  2. Fixed `syncPush` diff check to derive canonical `SecretAad` context for existing secret versions before decryption, resolving the GCM tag authentication failure and preventing redundant version minting.
  3. Pre-allocated secret UUID via `crypto.randomUUID()` before calling `encryptValue` for new secrets so `secretId` is bound into AAD prior to database creation.
  4. Updated `cloneEnvironment` to decrypt source secrets using source derived AAD and re-encrypt target secrets using target derived AAD inside an atomic database transaction.
  5. Implemented `scripts/verify-ciphertexts.ts` (verified all 37 database rows) and `scripts/reencrypt-legacy.ts`.
  6. Added comprehensive test suite `apps/api/src/__tests__/m1-2-crypto-correctness.test.ts` (20 tests covering NIST CAVP vectors, bit-flip tampering, transplantation rejection, and idempotent push).
- **What is Wrong:**
  1. In `decryptValue` (`envelope.ts:93-96`), if `aadCtx` is omitted by the caller, it falls back to `Buffer.from(blob.aad, 'base64')` without validating that the stored AAD matches the actual database primary and foreign keys of the target row.
  2. In `syncPush` (`sync.controller.ts:115-123`), the diff logic checks if an existing secret's value changed by calling `decryptValue(dek, { ciphertext, nonce, authTag })` with NO `aadCtx` and NO `blob.aad`. Because the row was originally encrypted with AAD, AES-GCM decryption throws an authentication tag mismatch error!
  3. The `catch` block on line 124 swallows this error and falls through: `// If decryption fails, treat as changed`. Consequently, EVERY push treats EVERY unchanged secret as changed, constantly incrementing versions on identical values!
  4. In `cloneEnvironment` (`environments.controller.ts:190`), `decryptValue` and `encryptValue` are invoked without `aadCtx`.
- **Risk:**
  - Trusting stored `blob.aad` defeats the purpose of AAD (ciphertext transplantation between projects/environments becomes possible).
  - The `syncPush` tag failure corrupts version history, floods the database with redundant versions, and breaks idempotent synchronization.
- **Recommended Fix:**
  1. Make `buildSecretAad` the sole source of truth and make `aadCtx` strictly mandatory in `decryptValue`. Remove the fallback to stored `blob.aad` completely.
  2. For new secrets, generate the UUID in application code *before* encryption so `secretId` is known for AAD.
  3. Pass exact row identifiers (`projectId`, `environmentId`, `secretId`, `key`, `version`) to `decryptValue` in `syncPush` diff check and `cloneEnvironment`.
- **Effort:** Small (S)

---

#### [SEC-A05] P0: Hardcoded KEK Version, Missing Key Rotation, Missing KMS Option & Unzeroed DEK Buffers
- **Status:** FIXED (Milestone 1.5 — commit `247c5f6`)
- **Location:** [apps/api/src/crypto/kek.ts](file:///d:/MYSELF/Kekkai/apps/api/src/crypto/kek.ts), [apps/api/src/controllers/sync.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts), [apps/api/src/controllers/secrets.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts), [apps/api/src/controllers/environments.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/environments.controller.ts), [scripts/re-wrap-kek.ts](file:///d:/MYSELF/Kekkai/scripts/re-wrap-kek.ts), [docs/KEY_ROTATION.md](file:///d:/MYSELF/Kekkai/docs/KEY_ROTATION.md)
- **What was Fixed:**
  1. Implemented multi-version KEK key ring via `MASTER_KEKS` JSON map and `ACTIVE_KEK_VERSION` in `kek.ts`. Projects store `kekVersion` on wrapped DEK rows. Unwrapping dynamically looks up the matching key version; wrapping uses `ACTIVE_KEK_VERSION`.
  2. Introduced extensible `KmsProvider` interface (`wrapKey`, `unwrapKey`, `getActiveKeyVersion`) and implemented `EnvKmsProvider` with backward-compatible single `MASTER_KEK` fallback.
  3. Created automated zero-downtime re-wrapping migration script `scripts/re-wrap-kek.ts` (`npm run kek:rewrap`) that safely inspects all projects and re-wraps legacy DEKs under the active key version inside atomic database transactions.
  4. Enforced best-effort memory zeroing (`try ... finally { dek.fill(0); }`) across all DEK call sites in `sync.controller.ts`, `secrets.controller.ts`, and `environments.controller.ts` to prevent residual key material from lingering in process memory.
  5. Authored comprehensive operational runbook `docs/KEY_ROTATION.md` detailing dual-run deployment, re-wrap migration, AWS KMS / GCP Cloud KMS / HashiCorp Vault architecture, and incident recovery.
  6. Added test suite `apps/api/src/__tests__/m1-5-kek-rotation.test.ts` (6 tests covering multi-version ring, unknown version rejection, re-wrapping, and memory zeroing).
- **What is Wrong:**
  1. `export const KEK_VERSION = 'v1'` is a static constant in `kek.ts:15`.
  2. The application only reads `process.env.MASTER_KEK`. There is no key ring configuration, no mechanism to unwrap with an older KEK and re-wrap with a new active KEK, and no background re-encryption worker.
  3. There is no `KmsProvider` abstraction interface.
  4. DEK buffers returned by `getOrCreateDek()` and `unwrapDek()` are allocated as normal Node.js heap `Buffer` instances and never wiped (`dek.fill(0)`). They reside in garbage-collected heap memory where they can be captured in core dumps.
- **Risk:** Inability to rotate Master KEK without service downtime. Residual DEK key material remains in process memory.
- **Recommended Fix:**
  1. Implement key ring via `MASTER_KEKS` (JSON map of version -> 64-hex string) and `ACTIVE_KEK_VERSION`. Unwrap using `Project.kekVersion`, wrap using `ACTIVE_KEK_VERSION`.
  2. Implement an idempotent, resumable `scripts/re-wrap-kek.ts` script.
  3. Introduce a `KmsProvider` interface with an initial `EnvKmsProvider`.
  4. Best-effort DEK memory zeroing: invoke `dek.fill(0)` in `finally` blocks across all unwrap call sites (documenting V8 GC limitations).
  5. Author `docs/KEY_ROTATION.md` runbook.
- **Effort:** Large (L)

---

#### [SEC-A06] P0: Revocation Lag (15-Minute Replay Window) on Revoked Devices and Sessions
- **Status:** FIXED (Milestone 1.4 — commit `66ea601`)
- **Location:** [apps/api/src/middleware/auth.ts](file:///d:/MYSELF/Kekkai/apps/api/src/middleware/auth.ts), [apps/api/src/auth/tokens.ts](file:///d:/MYSELF/Kekkai/apps/api/src/auth/tokens.ts), [apps/api/src/controllers/sessions.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sessions.controller.ts), [apps/api/src/controllers/auth.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts)
- **What was Fixed:**
  1. Injected `jti`, `sessionId` (for web tokens), and `deviceId` (for CLI tokens) claims into JWT access tokens in `tokens.ts`.
  2. Implemented database primary key validation in `requireAuth` on every request:
     - For web sessions: looks up `WebSession` by `id: sessionId`; rejects with HTTP 401 if revoked, expired, or user mismatched.
     - For CLI devices: looks up `CliDevice` by `id: deviceId`; rejects with HTTP 401 if marked `revoked: true` or user mismatched.
     - Implemented fail-closed error handling (HTTP 500) if the database is unreachable.
  3. Bound `sessionId` on login and `deviceId` on device authorization polling and refresh rotation.
  4. Updated `changePassword` to atomically revoke all web sessions, CLI devices, and refresh tokens for that user within a `prisma.$transaction`.
  5. Added comprehensive test suite `apps/api/src/__tests__/m1-4-revocation.test.ts` verifying zero-lag revocation across web sessions, CLI devices, and password changes.
- **What is Wrong:**
  1. Access tokens are stateless JWTs containing only `{ userId, tokenType }` with a 15-minute expiration.
  2. JWTs do not contain a unique `jti` (JWT ID), `sessionId`, or `deviceId`.
  3. `requireAuth` middleware verifies the JWT signature and expiration only. It performs NO database lookup or device status check.
  4. When a user calls `DELETE /api/sessions/devices/:deviceId` or `DELETE /api/sessions/web/:sessionId`, the active JWT access token continues to work for 15 minutes.
- **Risk:** A compromised device or stolen CLI token cannot be revoked immediately. An attacker retains up to 15 minutes of unauthorized access.
- **Recommended Fix:**
  1. Add `jti`, `sessionId` (web), or `deviceId` (cli) claims to all JWT access tokens.
  2. In `requireAuth`, perform a per-request primary key lookup against `WebSession` or `CliDevice`.
  3. If the record does not exist or has `revoked === true`, reject immediately with HTTP 401. Fail closed on database query error.
  4. Password reset, change password, and logout-all revoke all session and device records for that user.
- **Effort:** Medium (M)

---

#### [SEC-A07] P0: Service Token Scope & Environment Bypass on `/reveal`
- **Status:** FIXED (commit `dd36cb5`)
- **Location:** [apps/api/src/routes/projects.routes.ts:63-67](file:///d:/MYSELF/Kekkai/apps/api/src/routes/projects.routes.ts#L63-L67), [apps/api/src/middleware/auth.ts:106-112](file:///d:/MYSELF/Kekkai/apps/api/src/middleware/auth.ts#L106-L112), [apps/api/src/controllers/secrets.controller.ts:104-120](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts#L104-L120)
- **What is Wrong:**
  1. Route `/:projectId/environments/:envId/secrets/:id/reveal` uses middleware `requireCliToken`.
  2. In `auth.ts:108`, `requireCliToken` explicitly allows `service` tokens: `if (tokenType === 'cli' || tokenType === 'service') return next();`.
  3. In `revealSecret`, `req.user.id` is the ID of the *creator* of the service token (`serviceToken.userId`).
  4. `revealSecret` verifies creator permissions, ignoring service token scope and environment scoping.
- **Risk:** Critical privilege escalation. A service token generated for a low-privilege CI pipeline can call `/reveal` on secrets across projects.
- **Recommended Fix:**
  1. Explicitly forbid service tokens on `/reveal`: attach `blockServiceTokens` middleware and add in-controller defensive check returning HTTP 403.
  2. Service tokens are valid ONLY for `POST /api/sync/pull`.
- **Effort:** Small (S)

---

#### [SEC-A08] P0: Service Token Read-Only Scope Bypass on `POST /sync/push`
- **Status:** FIXED (commit `dd36cb5`)
- **Location:** [apps/api/src/routes/sync.routes.ts:9-12](file:///d:/MYSELF/Kekkai/apps/api/src/routes/sync.routes.ts#L9-L12), [apps/api/src/controllers/sync.controller.ts:53-66](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L53-L66)
- **What is Wrong:**
  1. `sync.routes.ts` applies `requireCliToken` globally to both `/push` and `/pull`.
  2. `POST /sync/push` does NOT apply `blockServiceTokens`.
  3. Service tokens (strictly read-only `['pull']` CI credentials) can execute `POST /sync/push` to alter, inject, or prune secrets.
- **Risk:** Compromised CI/CD runners can overwrite production secrets or prune active production environment variables.
- **Recommended Fix:**
  1. Apply `blockServiceTokens` middleware to `router.post('/push', blockServiceTokens, syncPush)`.
  2. In `syncPush`, verify `req.user?.tokenType !== 'service'` and reject with HTTP 403.
- **Effort:** Small (S)

---

#### [SEC-A09] P0: Route-by-Route IDOR & Parameter Scoping Gaps
- **Status:** FIXED (commit `42910b2`)
- **Location:** [apps/api/src/controllers/environments.controller.ts:122-158](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/environments.controller.ts#L122-L158), [apps/api/src/controllers/secrets.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/secrets.controller.ts)
- **What is Wrong:**
  1. In `cloneEnvironment`, `envId` is loaded without checking `where: { id: envId, projectId }`.
  2. In `listSecrets`, `upsertSecret`, `deleteSecret`, `getSecretHistory`, `rollbackSecret`, `restoreSecret`, and `revealSecret`, URL parameters `projectId` and `envId` are not verified to be the true parent containers of `secretId` (`where: { id: secretId, environment: { id: envId, projectId } }`).
  3. `upsertSecret` reads `environmentId` from `req.body`, ignoring URL route parameters.
- **Risk:** Cross-project resource confusion, parameter injection, and authorization bypass.
- **Recommended Fix:**
  1. Implement strict parent scoping across all routes per the IDOR Matrix: verify that `environmentId` belongs to `projectId`, and `secretId` belongs to `environmentId`.
  2. Enforce same-project cloning only for `cloneEnvironment`; re-encrypt each secret under the new secretId and version AAD.
- **Effort:** Medium (M)

---

### SECTION B: BACKEND GAPS

#### [SEC-B01] P1: Missing Password Reset Flow (Request, Token Generation & Reset Execution)
- **Status:** OPEN
- **Location:** [apps/api/src/routes/auth.routes.ts](file:///d:/MYSELF/Kekkai/apps/api/src/routes/auth.routes.ts), [apps/api/src/controllers/auth.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts)
- **What is Missing:** No `POST /api/auth/forgot-password` or `POST /api/auth/reset-password` endpoints exist. Users who forget their password have no recovery path.
- **Risk:** Permanent account lockout, customer support overhead, or temptation to implement insecure ad-hoc password reset queries.
- **Recommended Fix:** Implement RFC-compliant password reset: high-entropy token generated, stored hashed (SHA-256) with 15-minute expiration, rate-limited by email and IP, invalidating all active refresh token families upon successful password reset.
- **Effort:** Medium (M)

---

#### [SEC-B02] P1: Missing Account Deletion Endpoint (`DELETE /api/users/me`)
- **Status:** OPEN
- **Location:** [apps/api/src/routes/auth.routes.ts](file:///d:/MYSELF/Kekkai/apps/api/src/routes/auth.routes.ts), [apps/api/src/controllers/auth.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts)
- **What is Missing:** No endpoint exists for users to delete their account.
- **Risk:** Direct violation of privacy regulations (GDPR Article 17 "Right to Erasure", India Digital Personal Data Protection Act).
- **Recommended Fix:** Implement `DELETE /api/auth/account` with password/step-up re-authentication, check that user is not the sole OWNER of active projects, clean up user memberships and devices, and anonymize user reference in audit logs without breaking hash chains.
- **Effort:** Medium (M)

---

#### [SEC-B03] P1: Missing TOTP Multi-Factor Authentication Endpoints (Enroll, Verify, Disable, Recovery Codes)
- **Status:** OPEN
- **Location:** [apps/api/src/routes/auth.routes.ts](file:///d:/MYSELF/Kekkai/apps/api/src/routes/auth.routes.ts), [prisma/schema.prisma:20-22](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L20-L22)
- **What is Missing:** Schema defines `totpSecret`, `totpEnabled`, and `recoveryCodes`, but NO endpoints exist in `auth.controller.ts` to enroll TOTP, generate QR codes, verify enrollment, disable MFA, or generate hashed recovery codes. Furthermore, the schema comment states `totpSecret` should be encrypted at rest, but there is no encryption helper for user secrets.
- **Risk:** Accounts lack modern MFA protection, leaving high-value secret vaults vulnerable to credential stuffing.
- **Recommended Fix:** Implement `POST /api/auth/mfa/totp/setup`, `POST /api/auth/mfa/totp/verify`, `POST /api/auth/mfa/totp/disable`, and recovery code authentication; encrypt `totpSecret` at rest with `MASTER_KEK`.
- **Effort:** Medium (M)

---

#### [SEC-B04] P1: Missing Project Ownership Transfer Endpoint
- **Status:** OPEN
- **Location:** [apps/api/src/services/invites.service.ts:389](file:///d:/MYSELF/Kekkai/apps/api/src/services/invites.service.ts#L389)
- **What is Missing:** `invites.service.ts:389` states `'The project owner cannot be demoted. Transfer ownership first.'`, but no endpoint or service method exists to transfer project ownership (`POST /api/projects/:projectId/transfer-ownership`).
- **Risk:** Organizations cannot offboard project creators or reassign project administrative responsibilities when employees depart.
- **Recommended Fix:** Implement `POST /api/projects/:projectId/transfer-ownership` requiring current OWNER authentication, validating target is an existing ADMIN, and updating `Project.ownerId` in a single transaction with audit logging.
- **Effort:** Small (S)

---

#### [SEC-B05] P1: Missing Post-Invite `EnvironmentMemberGrant` Management
- **Status:** OPEN
- **Location:** [apps/api/src/routes/projects.routes.ts](file:///d:/MYSELF/Kekkai/apps/api/src/routes/projects.routes.ts), [prisma/schema.prisma:208-219](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L208-L219)
- **What is Missing:** `EnvironmentMemberGrant` records are only created during initial invite acceptance (`invites.service.ts:268`). There are no API endpoints to grant, list, or revoke protected environment access for developers once they are project members.
- **Risk:** Project admins cannot grant or revoke production access for developers without removing and re-inviting them to the project.
- **Recommended Fix:** Add routes `GET /api/projects/:projectId/members/:userId/grants`, `POST /api/projects/:projectId/members/:userId/grants`, and `DELETE /api/projects/:projectId/members/:userId/grants/:envId`.
- **Effort:** Small (S)

---

#### [SEC-B06] P1: Disconnected Email Service (All Emails Are Console Stubs)
- **Status:** OPEN
- **Location:** [apps/api/src/services/mailer.ts:21-28](file:///d:/MYSELF/Kekkai/apps/api/src/services/mailer.ts#L21-L28), [apps/api/src/controllers/auth.controller.ts:115-119](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts#L115-L119)
- **What is Missing:** `mailer.ts` contains `console.log(...)` with comment: `Outgoing mail dispatch disabled`. Account verification emails, project invitations, password resets, and security notification alerts are never sent.
- **Risk:** Critical operational failure in production. Users cannot receive verification links or team invitations without reading server container logs.
- **Recommended Fix:** Integrate Resend or AWS SES via standard SDK with HTML/plaintext templates and fallback retry logic.
- **Effort:** Medium (M)

---

#### [SEC-B07] P1: Complete Absence of Background Maintenance Jobs
- **Status:** OPEN
- **Location:** [apps/api/src/server.ts](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts)
- **What is Missing:** No cron scheduler, BullMQ worker, or recurring tasks exist.
- **Risk:**
  - `DeviceCode` and `RefreshToken` tables grow indefinitely with expired, unused rows.
  - Expired service tokens linger in database queries.
  - No automated audit chain integrity verification runs.
  - No KEK re-wrap or key expiry reminders run.
- **Recommended Fix:** Implement a background worker (using a lightweight cron runner or BullMQ/pg-boss) running daily/hourly tasks for token cleanup and audit chain verification.
- **Effort:** Medium (M)

---

#### [SEC-B08] P1: Non-Atomic Sync Push (Batch Operations Outside Database Transaction)
- **Status:** FIXED (Milestone 1.2 — commits `3fb74de`, `b61294c`)
- **Location:** [apps/api/src/controllers/sync.controller.ts:80-227](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L80-L227)
- **What was Fixed:** All secret creates, version creates, soft-delete revivals, prunes, and transactional audit logging in `syncPush` are now wrapped in an atomic `prisma.$transaction(async (tx) => { ... }, { maxWait: 10000, timeout: 30000 })`. Any failure mid-batch rolls back the entire push cleanly.
- **What is Wrong:** `syncPush` executes database creates and updates across a loop of secrets using standalone `prisma.secret.create`, `prisma.secretVersion.create`, and `prisma.secret.update` calls without wrapping them in `prisma.$transaction`.
- **Risk:** If secret 15 out of 30 fails (due to database constraint, timeout, or server restart), secrets 1–14 remain committed and 15–30 are lost. The environment is left in a corrupted, half-synchronized state.
- **Recommended Fix:** Wrap the entire push diff application inside `prisma.$transaction(async (tx) => { ... })`.
- **Effort:** Small (S)

---

#### [SEC-B09] P1: Missing Optimistic Locking (Silent Overwrite Race on `syncPush`)
- **Status:** OPEN
- **Location:** [apps/api/src/controllers/sync.controller.ts:53-192](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L53-L192)
- **What is Missing:** `syncPush` accepts `{ environmentId, secrets, prune }` without requiring an `expectedRevision` or `baseRevision` parameter.
- **Risk:** Two developers or CI pipelines executing concurrent pushes will silently overwrite each other's changes, leading to lost configurations and silent production regressions.
- **Recommended Fix:** Require client to submit `baseRevision` (vault revision ETag). Reject push with HTTP 409 Conflict if current environment revision has advanced past `baseRevision`.
- **Effort:** Medium (M)

---

#### [SEC-B10] P1: Refresh Token Family Revocation Race on Concurrent CLI Refreshes
- **Status:** OPEN
- **Location:** [apps/api/src/controllers/auth.controller.ts:241-259](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts#L241-L259)
- **What is Wrong:** When a refresh token is used, it is immediately marked `used: true`. If a client makes two concurrent requests with near-expired tokens, the second request finds `stored.used === true` and revokes the ENTIRE token family. Server stores only hashes, so it cannot simply return the already-issued raw token pair.
- **Risk:** Legitimate users are randomly logged out during concurrent CLI executions.
- **Recommended Fix:**
  1. CLI: Implement cross-process refresh lockfile (`~/.cloak-env/refresh.lock`) to serialize token refresh requests on developer machines.
  2. Server: Implement a grace window (<=10 seconds) on the refresh endpoint. If a refresh token rotated within the last 10 seconds is re-presented once, mint a NEW token pair instead of revoking the family.
- **Effort:** Small (S)

---

#### [SEC-B11] P2: Missing Input Limits on Secret Arrays and Request Timeouts
- **Status:** OPEN
- **Location:** [apps/api/src/controllers/sync.controller.ts:28-35](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/sync.controller.ts#L28-L35), [apps/api/src/server.ts:60-105](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L60-L105)
- **What is Wrong:** `PushSchema` defines `secrets: z.array(...)` without a `.max()` constraint. Server has no HTTP timeout configurations (`server.headersTimeout`, `server.requestTimeout`).
- **Risk:** Slowloris attacks or multi-megabyte JSON arrays triggering high memory consumption and event loop starvation.
- **Recommended Fix:** Add `.max(1000)` to `secrets` array in Zod schema and configure explicit Node.js server timeouts (`server.requestTimeout = 30000`).
- **Effort:** Small (S)

---

#### [SEC-B12] P2: Lack of Formal API Versioning (`/api/v1`) & Missing OpenAPI Specification
- **Status:** OPEN
- **Location:** [apps/api/src/server.ts:107-115](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L107-L115)
- **What is Missing:** Routes are mounted at unversioned paths (`/api/projects`, `/api/sync`, `/oauth`). No OpenAPI / Swagger documentation exists.
- **Risk:** Breaking changes in route contracts break deployed CLI versions in the wild; inability to generate typed SDK clients or conduct automated API contract tests.
- **Recommended Fix:** Mount routes under `/api/v1` (with backward-compatible rewrites) and generate an OpenAPI 3.1 specification.
- **Effort:** Medium (M)

---

#### [SEC-B13] P2: Missing Distributed Request Tracing IDs (`x-request-id`)
- **Status:** OPEN
- **Location:** [apps/api/src/server.ts:60-105](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L60-L105)
- **What is Missing:** No request ID middleware is installed. Neither API responses nor log lines contain a shared request correlation ID.
- **Risk:** Debugging production errors, audit trail correlation, and customer support investigation across distributed hops is exceedingly difficult.
- **Recommended Fix:** Install `cls-rtracer` or custom middleware setting `res.setHeader('x-request-id', req.headers['x-request-id'] || crypto.randomUUID())` and inject into Pino logs.
- **Effort:** Small (S)

---

#### [SEC-B14] P1: Unthrottled Token Refresh & Redis-Down Fail-Closed Rate Limiter Crash
- **Status:** OPEN
- **Location:** [apps/api/src/routes/oauth.routes.ts:31](file:///d:/MYSELF/Kekkai/apps/api/src/routes/oauth.routes.ts#L31), [apps/api/src/middleware/rateLimiter.ts:49-53, 75-80](file:///d:/MYSELF/Kekkai/apps/api/src/middleware/rateLimiter.ts#L49-L53)
- **What is Wrong:**
  1. Route `POST /oauth/token/refresh` has NO rate limiter attached.
  2. Rate limiting uses `auth:${req.ip}`: an attacker can distribute password guessing across IP rotations to bypass lockout.
  3. `rate-limit-redis` v6 does NOT provide a `passThroughOnStoreError` option. Unhandled store errors cause requests to crash with HTTP 500 when Redis is down.
- **Risk:** Denial of service via token refresh spam, credential stuffing bypass via IP rotation, and complete API unavailability if Redis experiences a transient outage.
- **Recommended Fix:** Apply rate limiting to `/oauth/token/refresh`; add per-account failed login rate limiting; wrap rate limiter store to enforce: fail-open for `generalLimiter`, fallback to in-memory store for `authLimiter` and `revealLimiter`, and never crash requests on Redis errors.
- **Effort:** Small (S)

---

#### [SEC-B15] P2: Unbounded Secret Version Growth (No Version Pruning Policy)
- **Status:** OPEN
- **Location:** [prisma/schema.prisma:240-255](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L240-L255)
- **What is Missing:** `SecretVersion` rows accumulate indefinitely. There is no configurable retention limit (e.g. keep last 30 versions or retain versions for 90 days).
- **Risk:** High database storage costs, degraded query performance on version queries, and unnecessary data retention exposure.
- **Recommended Fix:** Implement automated version pruning retaining the latest N versions (configurable per project, default 50).
- **Effort:** Small (S)

---

#### [SEC-B16] P1: Fragile Regex Console Monkey-Patching in `redactLogger.ts`
- **Status:** OPEN
- **Location:** [apps/api/src/middleware/redactLogger.ts:38-44](file:///d:/MYSELF/Kekkai/apps/api/src/middleware/redactLogger.ts#L38-L44)
- **What is Wrong:** `redactLogger.ts` monkey-patches `console.log` by checking `if (typeof a === 'string') return redact(a); return a;`. If an object or error is logged (e.g., `console.log({ body: req.body })` or `console.log(user)`), the object is completely UNREDACTED!
- **Risk:** Secret values, auth tokens, and sensitive headers passed in objects bypass regex filtering and leak to container log collectors (Datadog, CloudWatch).
- **Recommended Fix:** Replace `redactLogger.ts` with Pino structured logging, configuring `pino({ redact: ['req.headers.authorization', '*.password', '*.token', '*.value', 'secrets.*'] })`.
- **Effort:** Small (S)

---

#### [SEC-B17] P2: Database Indexing Gaps & Unconfigured Connection Pool
- **Status:** OPEN
- **Location:** [prisma/schema.prisma:276-279](file:///d:/MYSELF/Kekkai/prisma/schema.prisma#L276-L279), [apps/api/src/db/prisma.ts:6](file:///d:/MYSELF/Kekkai/apps/api/src/db/prisma.ts#L6)
- **What is Wrong:**
  1. `AuditLog` has separate indexes `@@index([projectId])` and `@@index([createdAt])`, but lacks composite index `@@index([projectId, createdAt])`.
  2. `prisma.ts` initializes `new Pool({ connectionString })` with no pool limits (`max`, `idleTimeoutMillis`, `connectionTimeoutMillis`).
  3. `package.json` dev script uses `prisma db push --accept-data-loss` instead of managed migrations.
- **Risk:** Severe query slowdowns on project audit pagination, connection pool exhaustion during traffic spikes, and accidental data loss during schema updates.
- **Recommended Fix:** Add composite index `@@index([projectId, createdAt(sort: Desc)])`, configure `max: 20` on `Pool`, and enforce `prisma migrate deploy` in all environments.
- **Effort:** Small (S)

---

### SECTION C: CLI GAPS

#### [SEC-C01] P1: Archived `keytar` Dependency & Plaintext File Fallback Storage
- **Status:** OPEN
- **Location:** [packages/cli/src/credentials.ts:34-42, 88-104](file:///d:/MYSELF/Kekkai/packages/cli/src/credentials.ts#L34-L42), [packages/cli/package.json:24](file:///d:/MYSELF/Kekkai/packages/cli/package.json#L24)
- **What is Wrong:**
  1. `keytar` was archived by GitHub in 2022. It frequently fails to build on Node.js 18+ and Alpine Linux due to outdated native C++ bindings.
  2. When `keytar` fails, `saveCredFile` writes access and refresh tokens to `~/.cloak-env/credentials` as **PLAINTEXT JSON**!
  3. On Windows, `execSync('icacls ...')` is fragile and leaves unencrypted tokens on disk.
- **Risk:** Plaintext credential theft by any process or malware executing under the developer's user account.
- **Recommended Fix:**
  1. Migrate to `@napi-rs/keyring` (actively maintained, modern pre-built Rust NAPI bindings for Windows Credential Manager, macOS Keychain, and Linux Secret Service).
  2. If file fallback is used, encrypt credentials using AES-256-GCM with a key derived from OS-specific machine attributes (`machine-id` / DPAPI).
- **Effort:** Medium (M)

---

#### [SEC-C02] P2: Missing Single-Binary Distribution & CLI Update Handshake
- **Status:** OPEN
- **Location:** [packages/cli/package.json:5-16](file:///d:/MYSELF/Kekkai/packages/cli/package.json#L5-L16)
- **What is Missing:** CLI is distributed solely via npm requiring a global Node.js runtime. No standalone single-binary distributions (Node SEA, bun, or pkg) are built; no Homebrew tap, Scoop, or Winget manifests exist; no update check or minimum-supported API version handshake exists.
- **Risk:** Dependency conflicts with developer local Node versions; users running outdated CLI versions incompatible with vault encryption invariants.
- **Recommended Fix:** Implement Node SEA (Single Executable Applications) in GitHub release workflow, generate checksums and Homebrew formula, and add `minCliVersion` check in API headers.
- **Effort:** Medium (M)

---

#### [SEC-C03] P1: Signal Forwarding & Exit-Code Passthrough Flaws in `cloak-env run`
- **Status:** OPEN
- **Location:** [packages/cli/src/index.ts](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts) (`command('run')`)
- **What is Wrong:**
  1. In `run`, `child = spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, ...secrets } })`. The CLI does NOT forward `SIGINT`, `SIGTERM`, or `SIGHUP` to the child process!
  2. `child.on('exit', (code) => process.exit(code ?? 0))` masks signal terminations: if the child process is terminated by `SIGKILL` or `SIGSEGV`, `code` is null and the CLI exits with 0!
  3. No documentation or mitigation regarding the `/proc/<pid>/environ` vulnerability on Linux (where secrets passed in `process.env` can be read by other processes under the same UID).
- **Risk:** Orphaned zombie processes on container shutdown, CI scripts falsely reporting success when child applications crash with signals, and local process snooping.
- **Recommended Fix:** Forward all incoming process signals to `child`; calculate exit code as `code ?? (signal ? 128 + os.constants.signals[signal] : 1)`; add security documentation advising usage of secret files/pipes in sensitive Linux environments.
- **Effort:** Small (S)

---

#### [SEC-C04] P2: Inconsistent Project Linking Path & Missing `link` Command
- **Status:** OPEN
- **Location:** [packages/cli/src/index.ts:29](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts#L29)
- **What is Wrong:** CLI stores project link config in `.cloak-env/config.json` inside a hidden directory rather than standard root `.cloakenv.json`. There is no dedicated `cloak-env link` command (linking only occurs as a side-effect of `init`).
- **Risk:** Confusion for developers, non-standard gitignore patterns, and inability to link existing projects without running full `init`.
- **Recommended Fix:** Standardize on root `.cloakenv.json`, auto-add to `.gitignore`, and provide dedicated `cloak-env link` command.
- **Effort:** Small (S)

---

#### [SEC-C05] P2: Missing `--json` Output Flag on Core Commands & Unstable Exit Codes
- **Status:** OPEN
- **Location:** [packages/cli/src/index.ts](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts)
- **What is Wrong:** `--json` is only supported on `audit`. `list`, `get`, `pull`, `diff`, `whoami`, `status`, and `history` only output formatted Chalk/Table text. Errors uniformly call `process.exit(1)` without structured exit codes.
- **Risk:** Automation scripts and CI pipelines cannot reliably parse CLI output or handle specific error classes (e.g. auth failure vs drift vs network timeout).
- **Recommended Fix:** Add `--json` to all inspection commands and define standard exit codes (`0=SUCCESS`, `1=GENERAL_ERROR`, `2=AUTH_REQUIRED`, `3=DRIFT_DETECTED`, `4=VALIDATION_ERROR`).
- **Effort:** Small (S)

---

#### [SEC-C06] P2: Missing Corporate Proxy and Custom CA Bundle Support
- **Status:** OPEN
- **Location:** [packages/cli/src/index.ts](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts) (`apiFetch`)
- **What is Wrong:** `apiFetch` uses global `fetch()` without configuring an HTTP/HTTPS proxy dispatcher (`undici.ProxyAgent`) and without inspecting `HTTP_PROXY`, `HTTPS_PROXY`, or custom CA certificates.
- **Risk:** The CLI fails completely inside enterprise corporate environments behind TLS-inspecting proxies or internal Certificate Authorities.
- **Recommended Fix:** Configure `ProxyAgent` when proxy environment variables are present and load custom CA roots from `NODE_EXTRA_CA_CERTS`.
- **Effort:** Small (S)

---

#### [SEC-C07] P3: Missing Shell Autocompletion Scripts
- **Status:** OPEN
- **Location:** [packages/cli/src/index.ts](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts)
- **What is Missing:** No `cloak-env completion [bash|zsh|fish]` generator command.
- **Risk:** Degraded developer UX when navigating projects, environments, and secrets in shell sessions.
- **Recommended Fix:** Implement Commander completion script generation.
- **Effort:** Small (S)

---

### SECTION D: FRONTEND GAPS

#### [SEC-D01] P1: Next.js Server Action Refresh Token Drop & Session Invalidation
- **Status:** OPEN
- **Location:** [apps/kekkai-web/app/actions.ts:133-140, 103](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/actions.ts#L133-L140)
- **What is Wrong:**
  1. In `actions.ts:login`, the Next.js server action calls Express `/api/auth/login`. Express returns `set-cookie: cloak-env_refresh=...`.
  2. Next.js extracts `data.accessToken` and sets `cloak-env_access_token` in cookies, but **completely drops the refresh token cookie**!
  3. When the 15-minute access token expires, `apiGet` encounters HTTP 401 and immediately calls `redirect('/login')`.
  4. Web users are kicked out to the login screen every 15 minutes!
  5. There is no CSRF validation on direct Express cookie endpoints.
- **Risk:** Severe user experience degradation (forced re-login every 15 minutes) and vulnerability to cross-site request forgery on cookie-authenticated Express routes.
- **Recommended Fix:**
  1. Next.js cannot set cookies during Server Component rendering. Execute token refresh inside Next.js middleware / proxy route handler, capturing the `set-cookie` header from Express and forwarding it to the browser.
  2. Implement CSRF protection (`csrf-csrf` or double-submit cookie) on Express mutations.
- **Effort:** Medium (M)

---

#### [SEC-D02] P2: Missing Frontend Settings Screens (2FA, Password Reset, Email Verification, Account Deletion)
- **Status:** OPEN
- **Location:** [apps/kekkai-web/app](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app)
- **What is Missing:** The frontend lacks pages for:
  - TOTP 2FA setup and QR code display
  - Password reset request and confirmation
  - Email verification landing page
  - Account deletion confirmation modal
  - Secret rotation / expiration tracking dashboard
- **Risk:** Incomplete self-service workflows forcing users to rely on CLI or manual administrator intervention.
- **Recommended Fix:** Build dedicated settings sub-pages with brutalist design consistency.
- **Effort:** Medium (M)

---

#### [SEC-D03] P2: Missing UX Error Boundaries and Loading Skeletons
- **Status:** OPEN
- **Location:** [apps/kekkai-web/app](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app)
- **What is Missing:** Zero `error.tsx` error boundaries and zero `loading.tsx` skeletons exist across the entire Next.js app directory.
- **Risk:** Uncaught client or server errors crash the entire page into a blank Next.js error screen; page transitions suffer from jarring layout shifts.
- **Recommended Fix:** Implement route-segment `error.tsx` boundaries with retry buttons and `loading.tsx` skeleton placeholders matching the brutalist UI.
- **Effort:** Small (S)

---

#### [SEC-D04] P2: Missing Write-Only Secret Creation & `.env` Diff Preview in Web UI
- **Status:** OPEN
- **Location:** [apps/kekkai-web/app/dashboard/projects/[projectId]/environments/[envId]/secrets/page.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/%5BprojectId%5D/environments/%5BenvId%5D/secrets/page.tsx)
- **What is Missing:** While the web UI correctly adheres to the invariant of never displaying decrypted secrets, it provides NO mechanism for write-only secret creation, `.env` file pasting, or secret updates. All writes must be conducted via the CLI.
- **Risk:** Inability for project administrators to configure new environments or inject initial secrets from the web dashboard.
- **Recommended Fix:** Implement write-only modal with masked password input, multi-line `.env` paste, client-side diff preview, and confirmation prompt.
- **Effort:** Medium (M)

---

#### [SEC-D05] P3: Missing Frontend Automated Testing (Playwright E2E) & Error Monitoring (Sentry)
- **Status:** OPEN
- **Location:** [apps/kekkai-web/package.json](file:///d:/MYSELF/Kekkai/apps/kekkai-web/package.json)
- **What is Missing:** No Playwright end-to-end tests exist; no Sentry or error-tracking integration is installed.
- **Risk:** Silent UI regressions and undetected client-side JavaScript crashes in production.
- **Recommended Fix:** Set up Playwright E2E test suite covering login, device authorization, project creation, and invite acceptance; configure `@sentry/nextjs`.
- **Effort:** Medium (M)

---

### SECTION E: INFRA, DEVOPS & OBSERVABILITY

#### [SEC-E01] P0: Missing Dockerfiles Causing CI Build Failure
- **Status:** FIXED (Milestone 1.6 — commit `a7d1992`)
- **Location:** [apps/api/Dockerfile](file:///d:/MYSELF/Kekkai/apps/api/Dockerfile), [apps/kekkai-web/Dockerfile](file:///d:/MYSELF/Kekkai/apps/kekkai-web/Dockerfile), [.dockerignore](file:///d:/MYSELF/Kekkai/.dockerignore), [.github/workflows/ci.yml:150-168](file:///d:/MYSELF/Kekkai/.github/workflows/ci.yml#L150-L168)
- **What was Fixed:**
  1. Created production multi-stage, rootless Dockerfile for `apps/api` using `node:20-alpine`, non-root `node` user, healthcheck on `/health`, and pruned dependencies.
  2. Created production multi-stage, rootless Dockerfile for `apps/kekkai-web` using Next.js standalone output mode (`output: 'standalone'`), non-root `node` user, and optimized static asset serving.
  3. Created monorepo root `.dockerignore` ignoring nested `node_modules`, `.next`, `dist`, `.env*`, and build caches.
  4. Updated `.github/workflows/ci.yml` Trivy container workflow to build both `cloak-env-api:ci` and `cloak-env-web:ci` images (fixing obsolete `ghost-env-api` reference) and injected `AUDIT_HMAC_KEY` into CI test environment.
  5. Tested and verified local container builds and non-root execution (`whoami` -> `node`).
- **What is Wrong:** In `.github/workflows/ci.yml:154`, the Trivy container scanning job attempts to execute: `docker build -f apps/api/Dockerfile -t ghost-env-api:ci .`. However, `apps/api/Dockerfile` DOES NOT EXIST in the repository!
- **Risk:** Every push to `main` fails the CI workflow. No reproducible container images exist for staging or production deployment.
- **Recommended Fix:** Create multi-stage, rootless Dockerfiles (`apps/api/Dockerfile` and `apps/kekkai-web/Dockerfile`) using `node:20-alpine`, dropping privileges to the `node` user, and pruning dev dependencies.
- **Effort:** Small (S)

---

#### [SEC-E02] P1: Missing Infrastructure as Code (IaC) & Vault Bootstrap Automation
- **Status:** OPEN
- **Location:** Repository root
- **What is Missing:** No Terraform, Pulumi, or CDK manifests exist. No automated staging vs production configuration exists. No documented bootstrap procedure exists for securing the vault's own secrets (`DATABASE_URL`, `MASTER_KEK`, `JWT_SECRET`).
- **Risk:** Configuration drift, manual deployment human error, and exposure of vault bootstrap secrets in unversioned deployment dashboards.
- **Recommended Fix:** Provide Terraform configuration for container deployment (e.g., AWS ECS / Railway / Render) and PostgreSQL database provisioning.
- **Effort:** Medium (M)

---

#### [SEC-E03] P1: Missing Automated PostgreSQL Backups with Point-in-Time Recovery (PITR) & Disaster Recovery Runbook
- **Status:** OPEN
- **Location:** Repository root
- **What is Missing:** No continuous WAL archiving, no PITR configuration, no backup drill automation, and no Disaster Recovery (DR) runbook exist.
- **Risk:** Catastrophic, irreversible data loss in the event of database corruption, disk failure, or ransomware incident.
- **Recommended Fix:** Enable automated daily snapshots and continuous WAL archiving (e.g. pgBackRest or cloud managed PITR); author a step-by-step DR restoration runbook.
- **Effort:** Medium (M)

---

#### [SEC-E04] P1: Complete Absence of Observability (Metrics, Tracing & Security Alerting)
- **Status:** OPEN
- **Location:** [apps/api/src/server.ts](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts)
- **What is Missing:** No Prometheus metrics endpoint (`/metrics`), no OpenTelemetry SDK, and no alerting configured for:
  - Audit log write failures
  - Decryption / authentication tag failures (tamper signal)
  - Spike in HTTP 5xx errors
  - Sudden surge in failed logins or rate-limited requests
- **Risk:** Blindness in production. An active attack or data corruption incident will go unnoticed until reported by external users.
- **Recommended Fix:** Install `prom-client`, expose protected `/metrics`, record decrypt error counters, and establish alerting rules (PagerDuty/Slack).
- **Effort:** Medium (M)

---

#### [SEC-E05] P2: Incomplete CI/CD Security Scans (Missing CodeQL, Dependabot & SBOM)
- **Status:** OPEN
- **Location:** [.github](file:///d:/MYSELF/Kekkai/.github)
- **What is Missing:** GitHub Actions workflow includes Gitleaks and Trivy, but lacks CodeQL static application security testing (SAST), Dependabot / Renovate configuration, and software bill of materials (SBOM) generation.
- **Risk:** Undetected code vulnerabilities and unmonitored third-party dependency CVEs.
- **Recommended Fix:** Add `.github/dependabot.yml` and `.github/workflows/codeql.yml`.
- **Effort:** Small (S)

---

### SECTION F: TESTING GAPS

#### [SEC-F01] P1: Missing Cryptographic Known-Answer Vectors & Tamper Mutation Tests
- **Status:** OPEN
- **Location:** [apps/api/src/__tests__/security.test.ts](file:///d:/MYSELF/Kekkai/apps/api/src/__tests__/security.test.ts)
- **What is Missing:** The test suite does not include standard NIST CAVP / RFC 5116 known-answer test vectors. It does not perform bit-flip tamper tests across ciphertext, nonce, and authentication tag buffers.
- **Risk:** Latent implementation bugs in Node.js crypto wrapper methods could go unnoticed across runtime updates.
- **Recommended Fix:** Add dedicated crypto unit test suite executing bit-flip mutations on ciphertext, nonce, tag, and AAD, verifying that decryption throws in 100% of cases.
- **Effort:** Small (S)

---

#### [SEC-F02] P1: Ambiguous Test Assertion Masking RBAC Behavior
- **Status:** FIXED (commit `0e95aab`)
- **Location:** [apps/api/src/__tests__/security.test.ts:231-237](file:///d:/MYSELF/Kekkai/apps/api/src/__tests__/security.test.ts#L231-L237)
- **What is Wrong:** In `security.test.ts:236`, the test checks: `expect([200, 403]).toContain(res.status)`. The test author accepted either 200 or 403 because they were uncertain whether VIEWER was allowed to pull secrets!
- **Risk:** Test passes regardless of whether an authorization regression grants or blocks access, giving a false sense of security.
- **Recommended Fix:** Change assertion to strict `expect(res.status).toBe(403);` and verify that both `/sync/pull` and `/reveal` return HTTP 403 for the VIEWER role.
- **Effort:** Small (S)

---

#### [SEC-F03] P1: Missing Concurrency & Stress Tests for Audit Chaining and Token Refresh
- **Status:** OPEN
- **Location:** [apps/api/src/__tests__](file:///d:/MYSELF/Kekkai/apps/api/src/__tests__)
- **What is Missing:** There are zero tests simulating concurrent requests to `writeAuditLog` or parallel CLI refreshes against `refresh`.
- **Risk:** Race conditions identified in `SEC-A03` and `SEC-B10` remain unverified in CI.
- **Recommended Fix:** Author integration tests using `Promise.all` launching 20 parallel requests to test advisory lock serialization and refresh grace periods.
- **Effort:** Small (S)

---

#### [SEC-F04] P2: Missing CLI End-to-End Tests & Performance Load Testing
- **Status:** OPEN
- **Location:** [packages/cli/__tests__](file:///d:/MYSELF/Kekkai/packages/cli/__tests__)
- **What is Missing:** No automated CLI integration tests execute against a running Express test instance. No k6 performance scripts exist to measure sync push/pull latency under load.
- **Risk:** CLI release regressions in command-line argument parsing, exit codes, and output formatting.
- **Recommended Fix:** Implement CLI integration tests using `execa` against a local test API; write k6 load test script.
- **Effort:** Medium (M)

---

#### [SEC-F05] P2: Missing Written Threat Model & Penetration Testing Guide
- **Status:** OPEN
- **Location:** Repository root
- **What is Missing:** No formal STRIDE / DREAD threat model documentation exists.
- **Risk:** External auditors and security evaluators cannot verify architectural security assumptions.
- **Recommended Fix:** Author `THREAT_MODEL.md` documenting trust boundaries, data flows, cryptographic guarantees, and attacker profiles.
- **Effort:** Small (S)

---

### SECTION G: PRODUCT & COMPLIANCE

#### [SEC-G01] P1: Missing Security Policy (`SECURITY.md`) & `security.txt`
- **Status:** OPEN
- **Location:** Repository root
- **What is Missing:** No `SECURITY.md`, no vulnerability disclosure policy, and no `.well-known/security.txt` file exist.
- **Risk:** Security researchers discovering vulnerabilities have no secure contact channel or disclosure guidelines, increasing the likelihood of public zero-day disclosure.
- **Recommended Fix:** Author `SECURITY.md` defining PGP key, response SLAs, disclosure guidelines, and mount `/.well-known/security.txt`.
- **Effort:** Small (S)

---

#### [SEC-G02] P1: Missing Data Export & Privacy Erasure Compliance
- **Status:** OPEN
- **Location:** [apps/api/src](file:///d:/MYSELF/Kekkai/apps/api/src)
- **What is Missing:** No self-service data export (JSON dump of user metadata, audit logs, memberships) or erasure mechanism exists.
- **Risk:** Non-compliance with the India Digital Personal Data Protection (DPDP) Act 2023 and EU GDPR Article 20.
- **Recommended Fix:** Implement `POST /api/users/me/export` generating encrypted data archive.
- **Effort:** Medium (M)

---

#### [SEC-G03] P2: Missing Open Source License, Changelog & Incident Response Plan
- **Status:** OPEN
- **Location:** Repository root
- **What is Missing:** No `LICENSE` file exists in the repository. No `CHANGELOG.md`, Terms of Service, Privacy Policy, or Security Incident Response Plan exist.
- **Risk:** Legal ambiguity over software copyright and usage rights; lack of standard operating procedures during a security breach.
- **Recommended Fix:** Add `LICENSE` (Apache 2.0 / MIT), `CHANGELOG.md`, and author `INCIDENT_RESPONSE.md`.
- **Effort:** Small (S)

---

#### [SEC-G04] P3: Strategic Enterprise Differentiators Missing
- **Status:** OPEN
- **Location:** Whole codebase
- **What is Missing:** The current architecture lacks:
  1. Organization / Workspace layer (multi-tenancy hierarchy above Projects)
  2. GitHub Actions OIDC federation (short-lived cloud credentials without static tokens)
  3. Service Token IP CIDR allowlists
  4. Outbound audit webhooks (SIEM integration for Splunk / Datadog)
  5. Dual-control approval workflows for protected environments
- **Risk:** Feature gap when competing against enterprise secret management platforms (Doppler, HashiCorp Vault, Infisical).
- **Recommended Fix:** Incorporate into Milestone 5 product roadmap.
- **Effort:** Large (L)

---

## VERIFIED DONE CHECKLIST (WITH CODE CITATIONS)

The following items from the assessment checklist were verified as **ALREADY IMPLEMENTED** in the real codebase:

1. **CLI `pull` writes file with 0600 permissions & checks `.gitignore`:** **DONE**  
   *Evidence:* In [packages/cli/src/index.ts:1421-1435](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts#L1421-L1435) (`writeEnvFile`), `fs.writeFileSync(filePath, ..., { mode: 0o600 })` is enforced and followed by `secureFilePermissions(filePath)` which runs POSIX `chmodSync(0o600)` or Windows NTFS ACL restriction `icacls ... /inheritance:r /grant:r "${username}:(R,W)"`. In line 440, `warnGitignore(filePath)` warns if the destination file is not in `.gitignore`.
2. **CLI `doctor` command:** **DONE**  
   *Evidence:* In [packages/cli/src/index.ts:2285-2342](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts#L2285-L2342), `program.command('doctor')` verifies API reachability, configuration validity, storage backend health, and filesystem permission behavior.
3. **CLI `whoami`, `diff`, `history`, `rollback`, `logout`:** **DONE**  
   *Evidence:* Verified in [packages/cli/src/index.ts](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts): lines 487–495 (`whoami`), 601–650 (`diff`), 805–850 (`history`), 851–895 (`rollback`), and 380–395 (`logout`).
4. **Pre-commit secret scanner & git hook installation:** **DONE**  
   *Evidence:* In [packages/cli/src/index.ts:2348-2426](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts#L2348-L2426), `program.command('scan')` scans the directory and git commit history for un-vaulted API keys, and `program.command('hook install')` installs a pre-commit shell hook at `.git/hooks/pre-commit`.
5. **Helmet security headers configured:** **DONE**  
   *Evidence:* In [apps/api/src/server.ts:70-85](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L70-L85), `app.use(helmet(...))` sets HSTS (1 year, subdomains, preload) and restrictive Content Security Policy directives.
6. **Reverse proxy IP detection (`trust proxy`):** **DONE**  
   *Evidence:* In [apps/api/src/server.ts:67](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L67), `if (isProduction) app.set('trust proxy', 1);` is properly set.
7. **Graceful shutdown on `SIGTERM` / `SIGINT`:** **DONE**  
   *Evidence:* In [apps/api/src/server.ts:155-174](file:///d:/MYSELF/Kekkai/apps/api/src/server.ts#L155-L174), signals trigger server close, `prisma.$disconnect()`, and force-exit timeout after 10 seconds.
8. **Web UI never renders decrypted secrets:** **DONE**  
   *Evidence:* In [apps/kekkai-web/app/actions.ts:7-11](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/actions.ts#L7-L11), Server Actions deliberately exclude all `/reveal` and `/sync/pull` calls. In [apps/kekkai-web/app/dashboard/projects/[projectId]/environments/[envId]/secrets/page.tsx:126-135](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/%5BprojectId%5D/environments/%5BenvId%5D/secrets/page.tsx#L126-L135), secret values are rendered strictly as animated bullet masks with a "Copy CLI cmd" button.
9. **Team member role hierarchy & invitation system:** **DONE**  
   *Evidence:* In [apps/api/src/controllers/invites.controller.ts:27-316](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/invites.controller.ts#L27-L316) and [apps/api/src/services/invites.service.ts:35-129](file:///d:/MYSELF/Kekkai/apps/api/src/services/invites.service.ts#L35-L129), invitations enforce SHA-256 token hashing, single-use acceptance, 7-day expiration, role rank validation, and last-owner demotion protection.
10. **Protected environment toggling:** **DONE**  
    *Evidence:* In [apps/api/src/controllers/environments.controller.ts:65-94](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/environments.controller.ts#L65-L94), `updateEnvironment` accepts `protected: z.boolean().optional()` and enforces OWNER/ADMIN authorization.
11. **Argon2id password hashing:** **DONE**  
    *Evidence:* In [apps/api/src/crypto/password.ts:1-12](file:///d:/MYSELF/Kekkai/apps/api/src/crypto/password.ts#L1-L12), password hashing uses `argon2.hash` with `type: argon2.argon2id`, 64MB memory cost, and 3 iterations.
12. **RFC 8628 Device Code authorization flow:** **DONE**  
    *Evidence:* In [apps/api/src/controllers/auth.controller.ts:292-503](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts#L292-L503), device code initiation, polling, and browser approval with step-up password authentication are implemented.
13. **Per-account failed login lockout:** **DONE**  
    *Evidence:* In [apps/api/src/controllers/auth.controller.ts:170-184](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/auth.controller.ts#L170-L184), failed logins increment `failedLoginAttempts` and trigger 15-minute `lockedUntil` lockout after 5 failures.
14. **Gitleaks secret detection in CI:** **DONE**  
    *Evidence:* In [.github/workflows/ci.yml:15-25](file:///d:/MYSELF/Kekkai/.github/workflows/ci.yml#L15-L25), `gitleaks-action` runs on every pull request and push to main.

---

## CONCLUSION & AUDIT STATUS

Step 0 is complete. All 52 findings are cataloged with exact file citations, risk assessments, and targeted fixes. The team has progressed directly into **Milestone 1 Implementation**.
