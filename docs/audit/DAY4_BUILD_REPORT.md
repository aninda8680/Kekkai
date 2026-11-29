# CLOAK-ENV Day 4 Web Production Build & CLI Version Report

Date: 2026-11-29. Primary context: [DAY3_FINAL_REPORT.md](DAY3_FINAL_REPORT.md) (Sections 5, 8, 10).

---

## 1. Root Cause

1. **Next.js Production Build Blocker (`apps/kekkai-web/app/layout.tsx`):** `layout.tsx` imported `Geist` and `Geist_Mono` from `next/font/google`, which downloads font files from Google Fonts at `next build` time. In network-restricted or offline build environments, `next build` failed.
2. **CLI Version Mismatch (`packages/cli/src/index.ts:611`):** Commander's `.version('1.0.0')` was hardcoded and drifted from `packages/cli/package.json` (`1.0.1`).

---

## 2. Implemented Fixes & Modified Files

| File | Change |
|---|---|
| `apps/kekkai-web/package.json` | Added `geist` (`1.9.2`, SIL Open Font License) to `dependencies`. |
| `package-lock.json` | Updated lockfile with `geist@1.9.2` and its integrity hash. |
| `apps/kekkai-web/app/layout.tsx` | Replaced `next/font/google` (`Geist`, `Geist_Mono`) with `geist/font/sans` (`GeistSans`) and `geist/font/mono` (`GeistMono`), preserving the exact `--font-geist-sans` and `--font-geist-mono` CSS variables, weights, layout, and `globals.css` theme. |
| `packages/cli/src/index.ts` | Replaced hardcoded `.version('1.0.0')` with `cliPackageVersion` read dynamically from `../package.json`. |
| `docs/audit/DAY4_BUILD_REPORT.md` | This report. |

---

## 3. Build, Bundle Hygiene, and Regression Test Results

| Check | Result | Notes |
|---|---|---|
| `npm run build -w cloak-env-web` (`NODE_ENV=production`, synthetic `API_URL=https://api.example.test`) | **Passed (`exit 0`)** | Next.js `16.4.6` (Turbopack) compiled in `11.1s`, TypeScript passed in `16.0s`, generated `21/21` static pages in `616ms` with zero external font requests. |
| Standalone & Static Bundle Hygiene | **Passed** | `39` static files under `apps/kekkai-web/.next/static`: `0` matches for secrets or `docs/audit` references; `.next/standalone/apps/kekkai-web/server.js` present; `docs/audit` absent from `.next/standalone`. |
| `apps/kekkai-web` (`tsc --noEmit`) | **Passed (`exit 0`)** | Zero TypeScript errors. |
| `apps/kekkai-web/app/api-origin.test.mjs` | **2/2 passed** | Production HTTPS origin pinning and dev fallback verified. |
| `npm run clean -w cloak-env && npm run build -w cloak-env` | **Passed** | `node packages/cli/dist/index.js --version` outputs **`1.0.1`**, matching `packages/cli/package.json`. |
| `npm run test -w cloak-env` | **14/14 passed** | CLI help/flags and cross-platform suites pass. |
| Docker image builds (`apps/api/Dockerfile`, `apps/kekkai-web/Dockerfile`) | **Not run (Blocked)** | Docker engine remains unavailable locally (`com.docker.service` `Stopped`, per `DAY3_INTEGRATION_REPORT.md`); not retried. |

---

## 4. Remaining Blockers

- **Docker Container Builds & Trivy Scans:** `apps/api/Dockerfile` and `apps/kekkai-web/Dockerfile` remain unbuilt locally because `com.docker.service` is stopped (must run in CI or a Docker-capable runner).
- **Other Release Blockers (Unchanged from `DAY3_FINAL_REPORT.md`):** `HYGIENE-001` (owner DB credential rotation), real PostgreSQL/Redis integration (`AUTH-002`, `CRYPTO-002`, `API-001`, `CRYPTO-001`, `API-002`), and the 3 linked High `prisma`/`@prisma/config`/`effect` advisories.
