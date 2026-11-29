# CLOAK-ENV Day 3 Cross-Platform CLI & Credential Security Report

Date: 2026-11-29. Primary context: [DAY2_FINAL_REPORT.md](DAY2_FINAL_REPORT.md) and [DAY3_CLI_PACKAGE_REPORT.md](DAY3_CLI_PACKAGE_REPORT.md). Target finding: `HYGIENE-002`.

All local tests used isolated temporary `HOME`/`USERPROFILE` directories and synthetic credentials; no production credentials or user `~/.cloak-env` files were accessed or modified, and no tokens were printed.

---

## 1. OS Compatibility Matrix

| Platform | Node.js Versions | Local Verification Status | Credential Backend & Permissions |
|---|---|---|---|
| **Windows (`win32`)** | Node `24.13.0` (local); `18`/`20`/`22` in CI | **Locally verified** (`14/14` CLI tests passed) | `keytar@7.9.0` native module was unavailable under Node 24 ABI; CLI fell back to `~/.cloak-env/credentials` with NTFS ACLs (`icacls /inheritance:r /grant:r <user>:F`, excluding `Everyone` and `BUILTIN\Users`). |
| **macOS (`darwin`)** | Node `18`, `20`, `22` | **Pending CI** (`cli-matrix` in `.github/workflows/ci.yml`) | Uses `os.homedir()` + `chmod 0o700` dir / `0o600` file fallback or macOS Keychain via `keytar`; **not claimed verified on Windows alone**. |
| **Linux (`linux`)** | Node `18`, `20`, `22` | **Pending CI** (`cli-matrix` in `.github/workflows/ci.yml`) | Uses `os.homedir()` + `chmod 0o700` dir / `0o600` file fallback or `libsecret` (`libsecret-1-dev` installed in CI) via `keytar`; **not claimed verified on Windows alone**. |

---

## 2. Credential Security & Subprocess Verification

| Control | Implementation | Verification Result (Windows Node 24) |
|---|---|---|
| **OS-independent paths** | `path.join(os.homedir(), '.cloak-env')` in `credentials.ts` and `index.ts` | **Passed** with isolated `HOME`/`USERPROFILE` temp directories. |
| **`keytar` & fallback behavior** | Dynamic `import('keytar')`; falls back to atomic restricted file with stderr warning | **Verified fallback:** `keytar` unavailable on local Node 24; fallback applied `icacls` ACLs without exposing tokens. |
| **Atomic write & fail-closed permissions** | `fs.openSync(temp, 'wx', 0o600)` → `secureCredentialPath(temp)` → `fs.renameSync(temp, CRED_FILE)`; unlinks `temp` on error | **Passed:** failed write/permission target rejected cleanly with zero leftover `.tmp` files. |
| **Legacy `config.json` migration** | Reads `accessToken`/`refreshToken`, stores via `credentials.ts`, strips from `config.json` (`mode: 0o600`) | **Passed:** tokens migrated and stripped while preserving non-secret `host`. |
| **Logout / credential deletion** | `clearCredentials()` deletes keychain entries + `fileDelete()` | **Passed:** `getAccessToken()` and `getRefreshToken()` return `null` after clear. |
| **Plaintext `.env.bak` handling** | `backupEnvFile()` (`index.ts:403-418`) secures both `.env` and `.env.bak` (`icacls` / `0o600`) before writing; `.gitignore` and `.dockerignore` ignore `*.env.bak*`; existing user backups are not auto-deleted | **Reviewed:** user is notified on `pull`; periodic local cleanup of `.env.bak` remains a user/owner operational policy. |
| **Subprocess execution (`run`)** | `spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, ...secrets } })` without `shell: true`; fixed exit handler to propagate non-zero `1` on signal termination | **Passed:** argument quoting (`"arg with spaces"`, `"special&chars=1"`), env injection, and exit code `42` verified. Note: on Windows without `shell: true`, `.cmd`/`.bat` shims require explicit executable or `.cmd` resolution. |

---

## 3. Modified Files

- `packages/cli/src/index.ts`: Updated `run` child exit handler (`code ?? (signal ? 1 : 0)`) so signal-terminated child processes do not exit `0`.
- `packages/cli/package.json`: Updated `"clean"` to remove `dist` and `tsconfig.tsbuildinfo` (fixing stale `--composite` builds), and wired `__tests__/cli-cross-platform.test.mjs` into `"test"`.
- `packages/cli/__tests__/cli-cross-platform.test.mjs`: Added 4 cross-platform tests covering isolated config dir & ACL/mode restrictions, fail-closed permission/write errors, legacy `config.json` token migration, and `spawn` quoting/env/exit-code propagation.
- `.github/workflows/ci.yml`: Added `cli-matrix` job (`ubuntu-latest`, `macos-latest`, `windows-latest` × Node `18`, `20`, `22`, with `libsecret-1-dev` on Linux) and added `cli-matrix` to `release-gate`.
- `docs/audit/DAY1_AUDIT.md`: Updated `HYGIENE-002` with verified Windows results and pending CI matrix.
- `docs/audit/DAY3_CROSS_PLATFORM_REPORT.md`: This report.

---

## 4. Test Results & Unverified Environments

- **Executed Locally (Windows 11 / Node `24.13.0`):** `npm run clean -w cloak-env && npm run build -w cloak-env && npm run test -w cloak-env` → **14/14 passed** (4 new cross-platform tests + 10 existing CLI help/flags tests).
- **Pending / Unverified:**
  1. **macOS and Linux CI runs** (`cli-matrix` across Node `18`, `20`, `22`) have not executed yet in GitHub Actions.
  2. **OS Keychain (`keytar`) live storage** on Windows Credential Manager, macOS Keychain, and Linux `libsecret` was not exercised locally because `keytar@7.9.0` did not load under Node 24 ABI.
  3. **End-to-end `cloak-env pull` `.env.bak` creation** against a live API was not executed (code-inspected only; existing user `.env.bak` files require owner retention/cleanup policy).
