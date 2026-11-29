# CLOAK-ENV Day 3 CLI Synchronization Optimization Report

Date: 2026-11-29. Primary context: [DAY2_PERFORMANCE_REPORT.md](DAY2_PERFORMANCE_REPORT.md) and [DAY2_FINAL_REPORT.md](DAY2_FINAL_REPORT.md) (Section K).

---

## 1. Baseline vs. Optimized Request Counts

| CLI Workflow | Baseline Requests (Before) | Optimized Requests (After) | Improvement & Security Impact |
|---|---|---|---|
| **`cloak-env push` (with changes)** | `5` total (`GET /environments`, `POST /sync/pull`, `POST /sync/push` [pre-confirm write!], `POST /auth/verify-password`, `POST /sync/push`) | **`4` total** (`GET /environments`, `POST /sync/push` [`dryRun: true`], `POST /auth/verify-password`, `POST /sync/push`) | **-1 sync request (`POST /sync/pull` eliminated)**; **0 plaintext secrets downloaded**; **0 pre-confirmation DB mutations**. |
| **`cloak-env push` (no changes)** | `3` total (`GET /environments`, `POST /sync/pull`, `POST /sync/push` [write attempt]) | **`2` total** (`GET /environments`, `POST /sync/push` [`dryRun: true`]) | **-1 sync request**; **0 plaintext secrets downloaded**; exits cleanly after dry-run diff. |
| **`cloak-env pull`** | `2` total (`GET /environments`, `POST /sync/pull`) | `2` total (unchanged) | Optimal; plaintext is required to write `.env`. |
| **`cloak-env diff`** | `2` total (`GET /environments`, `POST /sync/pull`) | `2` total (unchanged) | Single pull needed to compare remote values against local `.env` without modifying vault. |
| **`cloak-env run`** | `1`–`2` total (`GET /environments` only if `--env`, `POST /sync/pull`) | `1`–`2` total (unchanged) | Optimal; injects directly into child env with zero disk writes. |

---

## 2. Implemented Changes and Defects Fixed

1. **`apps/api/src/controllers/sync.controller.ts` (`PushSchema`, `syncPush`):**
   - Added optional `dryRun: z.boolean().optional()` and `expectedRevision: z.string().optional()`.
   - **Optimistic Concurrency / Conflict Guard:** Computes `currentRevision` from active secrets and returns **`409 Conflict`** if `expectedRevision !== currentRevision`, preventing concurrent pushes from silently overwriting newer versions.
   - **Dry-Run Diff Mode:** When `dryRun: true`, computes `added`, `changed`, `unchanged`, and `removed` (when `prune: true`) without mutating the database or writing a `SYNC_PUSH` mutation audit row, while still enforcing `canAccessEnvironmentSecrets(..., 'write')`.
2. **`packages/cli/src/index.ts` (`push`):**
   - Removed the redundant `POST /api/sync/pull` pre-pull (eliminating unnecessary plaintext decryption and `SYNC_PULL` audit noise) and removed the accidental pre-confirmation `POST /api/sync/push` write.
   - Now runs `POST /api/sync/push` with `dryRun: true` and `expectedRevision` first, displays diff/prune preview, prompts confirmation + step-up password, and only then commits `POST /api/sync/push` with `expectedRevision: dryRunData.revision`.
   - **Confirmed `--prune` Bug Fixed:** Previously, `push --prune` sent only `changed` keys (`toUpload`) in the final `POST /api/sync/push`, causing `syncPush` to soft-delete **all unchanged secrets** in the vault. When `opts.prune` is set, the commit push now sends `localSecrets` so unchanged secrets remain active (`syncPush` skips creating new versions for unchanged values).
3. **`apps/api/src/__tests__/cli-sync-optimization.test.ts`:**
   - Added end-to-end loopback HTTP test driving `packages/cli/dist/index.js` against real Express `sync`, `auth`, and `projects` routes (isolated in-memory Prisma store, synthetic keys).

---

## 3. Verification & Regression Results

| Check | Result | Scope / Notes |
|---|---|---|
| `cli-sync-optimization.test.ts` | **Passed (`1/1`)** | Verified `0` `/sync/pull` calls on `push`, `1` `dryRun` + `1` commit push on changes, `1` `dryRun` only on no-op push, `--prune` preserves unchanged keys and soft-deletes removed keys, failed password leaves `0` DB mutations/`SYNC_PUSH` audits and retries cleanly, stale `expectedRevision` returns `409`, and `VIEWER` gets `403`. |
| `crypto-boundaries.test.ts` & `tenant-boundaries.test.ts` | **Passed (`6/6`)** | Re-verified encryption and tenant/grant isolation. |
| `npm run test -w cloak-env` | **Passed (`14/14`)** | CLI help/flags and cross-platform suites. |
| `@cloak-env/api` & `cloak-env` `tsc` builds | **Passed** | Zero TypeScript errors. |

---

## 4. Remaining Limitations

- All sync optimization tests ran against an in-memory Prisma store over loopback HTTP (`DAY3_INTEGRATION_REPORT.md`); real PostgreSQL transaction behavior under concurrent `expectedRevision` pushes remains pending Docker/CI PostgreSQL execution.
- `cloak-env diff` still uses `POST /api/sync/pull` (single request, no double-pull) and was left unchanged to preserve local diff formatting without altering protocol semantics.
