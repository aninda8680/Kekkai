# CLOAK-ENV Day 3 Dependency Vulnerability & Lockfile Reproducibility Report

Date: 2026-11-27. Primary context: [DAY2_FINAL_REPORT.md](DAY2_FINAL_REPORT.md) (Sections D, F, J, K) and [DAY1_AUDIT.md](DAY1_AUDIT.md).

---

## 1. Executive Summary

- **Runtime Advisories Reduced (`npm audit --omit=dev`):** **13 total (1 Critical, 9 High, 3 Moderate)** → **3 linked High entries (0 Critical, 3 High, 0 Moderate)**.
- **Critical Next.js Advisory & 6 of 9 High Advisories Resolved:** Upgraded `next` (`16.3.6` → `16.4.6`), `eslint-config-next` (`16.3.6` → `16.4.6`), `prisma` / `@prisma/client` / `@prisma/adapter-pg` (`^7.10.0` → `^7.10.1`), `@neon/config` (`^1.8.3` → `^1.14.8`), and `zod` (`^3.23.8` → `^4.6.7`, the only patched release for `GHSA-mrhx-c7xc-m3w5`); updated transitive `body-parser`, `deepmerge-ts`, `mysql2`, `sharp`, `source-map-js`, `fast-uri`, `ip-address`, and `qs` within semver bounds.
- **Unused Dependencies Removed:** Removed confirmed unused `ioredis` and `rate-limit-redis` from `packages/cli/package.json`, and unused `@neon/env` from root `package.json`.
- **Reproducibility & Compatibility Verified:** Clean `npm ci` and `npm ls --omit=dev --depth=0` exited `0` in an isolated clean directory; `package-lock.json` contains integrity hashes for **957/957** external packages (`0` missing). All workspace builds (`cloak-env-shared`, `@cloak-env/api`, `cloak-env`), `apps/kekkai-web` `tsc --noEmit`, 11/11 API Vitest suites (29/29 tests), and 16/16 Node tests passed.
- **Remaining Blocker (`npm audit --omit=dev --audit-level=high` exits `1`):** 3 linked High entries remain on one `devOptional` chain: `prisma@7.10.1` → `@prisma/config@7.10.1` → `effect@3.20.0` (`GHSA-7589-6fvf-x4pw`, `<=3.22.0`). No stable non-breaking upstream fix exists yet (`npm audit fix --force` proposes a breaking downgrade to `prisma@6.12.0`; `7.11.0-dev.4` / `8.0.0-rc.36` are prereleases).

---

## 2. Advisory Counts Before and After Remediation (`npm audit --omit=dev --json`)

| Severity | Before (Day 2 / Fresh Baseline) | After Day 3 Remediation | Delta |
|---|---:|---:|---|
| **Critical** | 1 (`next`) | **0** | **-1 (100% resolved)** |
| **High** | 9 | **3** (`prisma` → `@prisma/config` → `effect`) | **-6** |
| **Moderate** | 3 | **0** | **-3 (100% resolved)** |
| **Low** | 0 | **0** | 0 |
| **Total** | **13** | **3** | **-10** |

---

## 3. Affected Packages, Dependency Paths, and Version Changes

| Package | Severity | Dependency Path | Previous Version | Updated / Patched Version | Status |
|---|---|---|---|---|---|
| `next` | Critical / High / Mod | `apps/kekkai-web` (direct) | `16.3.6` | `16.4.6` | **Resolved** |
| `eslint-config-next` | — | `apps/kekkai-web` (dev, paired with `next`) | `16.3.6` | `16.4.6` | **Updated** |
| `sharp` | High | `next@16.3.6` (optional) | `0.35.4` | `0.35.5` | **Resolved** |
| `body-parser` | High | `express@4.22.3` → `body-parser` | `1.20.8` | `1.20.9` | **Resolved** |
| `source-map-js` | High | `postcss` → `source-map-js` | `1.2.1` | `1.2.4` | **Resolved** |
| `deepmerge-ts` | High | `prisma` → `@prisma/config@7.10.0` → `deepmerge-ts` | `7.1.5` | `8.0.2` (via `prisma@^7.10.1`) | **Resolved** |
| `mysql2` | High / Mod | `prisma@7.10.0` → `mysql2` | `3.15.3` | `3.24.4` (via `prisma@^7.10.1`) | **Resolved** |
| `zod` | High | `apps/api`, `packages/shared` (direct) & `@neon/config` | `3.25.76` / `4.6.5` | `4.6.7` (also removed unused `@neon/env`, updated `@neon/config` → `1.14.8`) | **Resolved** |
| `fast-uri` | Moderate | `prisma` → `@prisma/dev` → `@prisma/streams-local` → `ajv` → `fast-uri` | `3.1.8` | `3.1.9` | **Resolved** |
| `ip-address` | Moderate | `express-rate-limit@8.7.0` → `ip-address` | `10.7.2` | `10.7.6` | **Resolved** |
| `qs` | Moderate | `express@4.22.3` / `body-parser` / `superagent` → `qs` | `6.16.0` | `6.16.2` | **Resolved** |
| `ioredis`, `rate-limit-redis` | Unused CLI deps | `packages/cli` (zero runtime imports in `packages/cli/src`) | `^6.0.0`, `^6.0.1` | **Removed** | **Cleaned** |
| `effect` / `@prisma/config` / `prisma` | High (`GHSA-7589-6fvf-x4pw`) | `@prisma/client` (`peerOptional` `prisma`) → `@prisma/config@7.10.1` → `effect@3.20.0` | `7.10.0` / `3.20.0` | `prisma@7.10.1` / `effect@3.20.0` | **Remaining (No non-breaking stable fix)** |

---

## 4. Modified Files

- `package.json`: Updated `prisma` and `@prisma/client` to `^7.10.1`; updated `@neon/config` to `^1.14.8`; removed unused `@neon/env`.
- `apps/api/package.json`: Updated `@prisma/adapter-pg`, `@prisma/client`, and `prisma` to `^7.10.1`; updated `zod` to `^4.6.7`.
- `packages/shared/package.json`: Updated `zod` to `^4.6.7`.
- `apps/kekkai-web/package.json`: Updated `next` and `eslint-config-next` from `16.3.6` to `16.4.6`.
- `packages/cli/package.json`: Removed unused `ioredis` and `rate-limit-redis`.
- `package-lock.json`: Regenerated deterministically without `--force`; **957/957** external packages carry `integrity` hashes (`0` missing).
- `docs/audit/DAY1_AUDIT.md`: Recorded Day 3 dependency remediation evidence.
- `docs/audit/DAY3_DEPENDENCY_REPORT.md`: This report.

---

## 5. Installation, Test, and Build Results

| Check | Result | Notes |
|---|---|---|
| Isolated clean `npm ci --ignore-scripts` | **Passed (`exit 0`)** | Ran in clean temporary copy of manifests + `package-lock.json` (`859` packages installed). Note: in-place `npm ci` in `Kekkai` hit Windows `EPERM` on `node_modules/@next/.swc-win32-x64-msvc-*` because an existing `npm run dev` (`next dev`) process had the `.node` binary locked; `npm install` + `npx prisma generate` restored the workspace tree cleanly. |
| Isolated clean `npm ci --omit=dev --ignore-scripts` | **Passed (`exit 0`)** | `380` packages installed; `packages/cli` no longer installs `ioredis`/`rate-limit-redis`; `prisma` + `effect` are still installed due to `@prisma/client`'s `peerOptional` relationship. |
| `npm ls --omit=dev --depth=0` (clean & workspace) | **Passed (`exit 0`)** | Workspace tree reports 6 leftover extraneous optional wasm packages from the interrupted `npm ci`; clean isolated `npm ci` has zero missing/invalid entries (same 6 optional `@emnapi/*` / `@img/sharp-wasm32` / `@napi-rs/wasm-runtime` / `@tybys/wasm-util` entries flagged by npm's workspace optional-dep resolution). |
| `npx prisma generate --schema=prisma/schema.prisma` | **Passed** | Generated Prisma Client `v7.10.1`. |
| `cloak-env-shared` (`tsc`), `@cloak-env/api` (`tsc`), `cloak-env` (`tsc`) | **Passed** | Zero TypeScript errors after `zod@4.6.7` and Prisma `7.10.1`. |
| `apps/kekkai-web` (`tsc --noEmit`) | **Passed** | Zero TypeScript errors after `next@16.4.6`. |
| Focused API Vitest (11 files, synthetic/mocked DB) | **29/29 passed** | All auth, RBAC, crypto, KEK rotation, audit-key, hardening, rate-limit startup, and infra-hardening suites passed. |
| CLI, Web Origin, Deploy Preflight (`node --test`) | **16/16 passed** | `cli-help-and-flags.test.mjs` (10/10), `api-origin.test.mjs` (2/2), `validate-deploy-config.test.mjs` (4/4). |
| `npm audit --omit=dev --audit-level=high` | **Exited 1 (3 High)** | Only `prisma@7.10.1` → `@prisma/config@7.10.1` → `effect@3.20.0` remains. |

---

## 6. Remaining Advisories and Blockers

1. **Remaining Advisory (`effect <= 3.22.0` via `@prisma/config@7.10.1` ← `prisma@7.10.1`):**
   - `GHSA-7589-6fvf-x4pw` (High, ReDoS in `Schema.TemplateLiteral` compiled regex).
   - `@prisma/config@7.10.1` hard-pins `"effect": "3.20.0"`. Prisma `7.10.1` is the latest stable 7.x release; `7.11.0-dev.4` and `8.0.0-rc.36` are prereleases, and `prisma@6.12.0` is a breaking downgrade that removes `@prisma/config` required by `prisma.config.ts`.
   - **Impact & Blocker:** While the Express API runtime does not execute `@prisma/config` or `effect`, `npm audit --omit=dev --audit-level=high` exits `1` (meaning the strict CI `audit` job in `.github/workflows/ci.yml` will fail until Prisma publishes a stable 7.x/8.x release with `effect >= 3.22.1` or an approved `overrides` / Prisma 8 stable upgrade is tested and accepted).
2. **In-Place `npm ci` Windows File Lock:** Stop the running `npm run dev` (`next dev` / `ts-node-dev`) processes before running `npm ci` directly in `d:\MYSELF\New folder (2)\Kekkai`.
3. **Full `next build`:** Still requires CI/online font access or self-hosted fonts for `next/font/google` (unchanged scope).
