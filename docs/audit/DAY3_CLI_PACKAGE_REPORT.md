# CLOAK-ENV Day 3 CLI Package Distribution Report

Date: 2026-11-29. Primary context: [DAY2_FINAL_REPORT.md](DAY2_FINAL_REPORT.md) (Section K) and [DAY3_DEPENDENCY_REPORT.md](DAY3_DEPENDENCY_REPORT.md). Package: `cloak-env@1.0.1` (`packages/cli`). Not published to npm.

---

## 1. Package Size Comparison

| Metric | Before Optimization | After Optimization | Reduction |
|---|---:|---:|---|
| **Packed Tarball Size** | `39.8 kB` | **`24.1 kB`** | **-39.4%** (`-15.7 kB`) |
| **Unpacked Size** | `243.1 kB` | **`126.8 kB`** | **-47.8%** (`-116.3 kB`) |
| **Tarball File Count** | `9` files | **`5` files** | **-4 files** (`.js.map` / `.d.ts.map` removed) |

---

## 2. Dependency Changes

| Dependency | Action | Reason / Verification |
|---|---|---|
| `ioredis`, `rate-limit-redis` | **Already removed** (Day 3 dependency pass) | Verified zero references in `packages/cli/src`. |
| `dotenv` (`^16.4.5`) | **Removed** | Verified zero imports in `packages/cli/src` and `packages/cli/__tests__`. |
| `cloak-env-shared` (`*`) | **Removed** | Verified zero imports in `packages/cli/src`; keeping an unpublished workspace `*` dependency would break standalone `npm install cloak-env`. |
| `keytar` (`^7.9.0`) | **Retained** | Dynamically imported in `packages/cli/src/credentials.ts` (`await import('keytar')`) for OS keychain storage. |
| `chalk`, `cli-table3`, `commander`, `ora` | **Retained** | Directly imported in `packages/cli/src/index.ts`. |

---

## 3. Package Configuration, Contents, and Modified Files

- **Modified Files:**
  - `packages/cli/package.json`: Added `"main": "dist/index.js"`, `"types": "dist/index.d.ts"`, and `"exports"` (`"."`); retained `"bin"` (`cloak-env`, `kekkai` → `dist/index.js`) and `"engines": { "node": ">=18" }`; made `"clean"` cross-platform (`node -e "require('node:fs').rmSync('dist',{recursive:true,force:true})"`), wired `"test": "node --test __tests__/cli-help-and-flags.test.mjs"`, updated `"prepublishOnly": "npm run clean && npm run build"`, and removed unused `dotenv` and `cloak-env-shared`.
  - `packages/cli/tsconfig.json`: Disabled `"sourceMap": false` and `"declarationMap": false` to exclude 116+ kB of source maps from published `dist/`.
  - `package-lock.json`: Updated via `npm install --package-lock-only --ignore-scripts`.
- **Verified `npm pack --dry-run -w cloak-env` Contents (5 files only):**
  - `dist/credentials.d.ts` (`466 B`)
  - `dist/credentials.js` (`7.1 kB`)
  - `dist/index.d.ts` (`466 B`)
  - `dist/index.js` (`117.9 kB`, verified line 1 shebang `#!/usr/bin/env node`)
  - `package.json` (`911 B`)
  - Confirmed zero `.env*`, `.env.bak*`, tests, `docs/audit`, or development configs are included.

---

## 4. Installation, Build, and Test Results

| Check | Result | Notes |
|---|---|---|
| `npm run clean -w cloak-env && npm run build -w cloak-env` | **Passed** | Clean `tsc` build with zero errors. |
| `npm run test -w cloak-env` | **10/10 passed** | `cli-help-and-flags.test.mjs` executed via new workspace `"test"` script. |
| Isolated tarball install (`npm install ./cloak-env-1.0.1.tgz`) | **Passed (`0` vulnerabilities)** | Installed 64 packages cleanly in an isolated temp directory outside the monorepo. |
| Installed binary smoke (`cloak-env --version`, `cloak-env --help`, `kekkai --version`) | **Passed** | Both `cloak-env` and `kekkai` bin shims executed cleanly. |

---

## 5. Remaining Issues (Non-Blocking for Packaging, Required for Beta)

1. **Cross-Platform Keychain & Token-Refresh E2E (`HYGIENE-002`, `AUTH-001`):** `keytar` native prebuild/fallback (`icacls` on Windows, `chmod 0o600` on macOS/Linux) and live 15-minute access-token expiry/refresh still require E2E verification across Windows, macOS, and Linux (`keytar` emits a `prebuild-install@7.1.3` deprecation warning during install).
2. **CLI Version String Minor Mismatch:** `packages/cli/src/index.ts` reports `1.0.0` on `--version` while `packages/cli/package.json` is `1.0.1` (cosmetic).
3. **Default Production Host:** `DEFAULT_HOST` in `packages/cli/src/index.ts:42` (`https://cloak-env.onrender.com`) must match the final approved production API origin before publishing.
