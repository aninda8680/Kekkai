# CLOAK-ENV Day 3 CLI Authentication & Session Lifecycle Report

Date: 2026-11-29. Primary context: [DAY3_INTEGRATION_REPORT.md](DAY3_INTEGRATION_REPORT.md), [DAY3_CROSS_PLATFORM_REPORT.md](DAY3_CROSS_PLATFORM_REPORT.md), and [DAY2_FINAL_REPORT.md](DAY2_FINAL_REPORT.md). Target findings: `AUTH-001`, `AUTH-002`, `AUTH-003`.

**Environment Note:** Because Docker/PostgreSQL/Redis are unavailable locally (`DAY3_INTEGRATION_REPORT.md`), the CLI lifecycle test ran the **real compiled CLI binary** (`packages/cli/dist/index.js`) over loopback HTTP against an **in-process Express server** mounting the real `oauth.routes.ts`, `auth.routes.ts`, `projects.routes.ts`, `sync.routes.ts`, `middleware/auth.ts`, and `crypto/*` with an isolated in-memory Prisma store and synthetic credentials. `AUTH-002` therefore remains **PARTIAL** until verified against real PostgreSQL.

---

## 1. Confirmed Defects Fixed in CLI (`packages/cli/src/index.ts`)

1. **Single-Flight Refresh Mutex (`refreshSessionToken`):** Added an in-process `inflightRefresh` promise mutex so concurrent `apiFetch()` calls hitting `401` inside a CLI process share one `/oauth/token/refresh` request instead of triggering refresh-token reuse revocation.
2. **Transient Network / 5xx Credential Preservation:** Updated `apiFetch()` / `refreshSessionToken()` so local credentials are cleared **only** on explicit `401`/`403` rejection from `/oauth/token/refresh`, preserving valid credentials during transient network outages (`fetch` failure) or `5xx` responses.
3. **Top-Level Error Message Separation:** Separated `initializeCredentials()` error handling from `program.parseAsync()` command/network errors so network failures no longer emit the misleading `"could not securely access local credentials"` message and never leak tokens.

---

## 2. Authentication Lifecycle & Security Regression Results

| Test Scenario | Result | Verification Scope |
|---|---|---|
| **Device-code initiation & browser approval** | **Passed** | `/oauth/device/code` (`expires_in: 900`), `/api/auth/device/approve` (web session + step-up password), `/oauth/device/token` (`expires_in: 900` CLI JWT + refresh token). |
| **Polling `slow_down`, expiry & replay** | **Passed** | Immediate re-poll -> `slow_down`; expired device code -> `400` (`status: 'expired'`); re-poll of burned code -> `400`. |
| **Access-token expiry & CLI auto-refresh** | **Passed** | Real `cloak-env project list` subprocess with controlled `-10s` expired JWT auto-refreshed via `/oauth/token/refresh`, migrated/rotated tokens in `~/.cloak-env/credentials`, and succeeded. |
| **Concurrent refresh & reuse revocation** | **Passed** | Parallel `/oauth/token/refresh` calls with same token -> `[200, 401]`; reuse immediately revoked `CliDevice` and blocked subsequent `POST /api/sync/pull` (`401`). |
| **Permission & grant revocation** | **Passed** | Removing `DEVELOPER` `EnvironmentMemberGrant` on protected env immediately blocked `POST /api/sync/pull` (`403`, zero plaintext returned). |
| **Network interruption during refresh** | **Passed** | Unreachable loopback `127.0.0.1:1` exited non-zero without wiping local credentials or printing `refresh_token`. |
| **CLI `auth logout`** | **Passed** | Real `cloak-env auth logout` subprocess revoked server session and cleared `access_token` / `refresh_token` from `~/.cloak-env/credentials`. |
| **API Auth Regression Suites (`auth-boundaries`, `refresh-rotation`, `device-issuance-atomicity`, `cli-auth-lifecycle`)** | **4/4 files, 8/8 passed** | Re-verified after final CLI/test edits. |
| **CLI Build & Cross-Platform/Help Tests (`npm run test -w cloak-env`)** | **14/14 passed** | Re-verified after final CLI edits. |

---

## 3. Changed Files

- `packages/cli/src/index.ts`: Added `refreshSessionToken()` single-flight mutex, `401`/`403`-only credential clearing, and separated top-level credential vs command error handling.
- `apps/api/src/__tests__/cli-auth-lifecycle.test.ts`: New end-to-end loopback HTTP integration test driving the compiled CLI against real Express auth/sync/project routes with an isolated in-memory Prisma store.
- `docs/audit/DAY3_CLI_AUTH_REPORT.md`: This report.

---

## 4. Finding Statuses & Remaining Blockers

- **`AUTH-001` (High):** Remains **FIXED** (real CLI subprocess expiry/auto-refresh now verified over loopback HTTP).
- **`AUTH-003` (High):** Remains **FIXED** (immediate device/grant revocation verified on `/api/sync/pull`).
- **`AUTH-002` (High):** Remains **PARTIAL** — real PostgreSQL transaction isolation for concurrent refresh, replay, logout, and atomic device issuance still requires Docker/CI PostgreSQL execution (`DAY3_INTEGRATION_REPORT.md`).
