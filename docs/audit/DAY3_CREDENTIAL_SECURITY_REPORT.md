# CLOAK-ENV Day 3 Credential Exposure & Administrative Security Report

Date: 2026-11-27. Primary context: [DAY1_AUDIT.md](DAY1_AUDIT.md), [DAY2_FINAL_REPORT.md](DAY2_FINAL_REPORT.md), and [DAY2_SECURITY_VERIFICATION.md](DAY2_SECURITY_VERIFICATION.md). Target findings: `HYGIENE-001`, `HYGIENE-003`, and `ARCH-002`.

No actual credential values were printed, rotated automatically, or used against production databases. Git history was not rewritten, and `../kekkai-admin` was not modified in this pass.

---

## 1. Sibling Admin Verification (`../kekkai-admin`)

- **Database Connectivity & TLS (`../kekkai-admin/src/lib/db.ts`):**
  - Confirmed no hardcoded database URL fallback remains; `databaseConfig()` requires `process.env.DATABASE_URL` and validates PostgreSQL protocol, host, credentials, port, and database name.
  - Confirmed `rejectUnauthorized: false` is removed; `ssl` is set to `{ rejectUnauthorized: true }` whenever `NODE_ENV === "production"` or the host is non-loopback.
- **Authentication & Authorization (`../kekkai-admin/src/middleware.ts`):**
  - Covers all routes (`matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]`, excluding `/api/auth/login` and `/api/auth/logout`), including `/api/users`, `/api/users/[id]`, `/api/stats`, `/api/projects`, `/api/audit`, and `/api/health`.
  - Missing/weak admin configuration fails closed with `503`; production non-HTTPS requests fail with `403`; unauthenticated API requests return `401` and page requests redirect to `/login`.
- **Sufficiency Assessment of Basic Authentication:**
  - **Not sufficient for public internet exposure.** The middleware relies on a single shared admin username/password (`Basic` header or HMAC-signed session cookie) with **no per-person identity, no MFA, no per-user audit attribution, and no app-layer rate limiting or IP allow-listing**. Additionally, `request.nextUrl.protocol` behind a reverse proxy relies on trusted proxy headers (`X-Forwarded-Proto`), which can be spoofed if the origin is directly reachable.
  - Acceptable **only** for strictly private deployment behind a VPN/VPC/IP-allow-listed reverse proxy with TLS termination, or until retired.
- **Exclusion from Public Beta Artifacts:**
  - Confirmed `../kekkai-admin` is outside the `Kekkai` Git repository, outside root `package.json` workspaces, and **absent** from `compose.deploy.yml`, `apps/api/Dockerfile`, `apps/kekkai-web/Dockerfile`, and `npm pack --dry-run -w cloak-env` (9 files, 39.8 kB, CLI `dist/` + `package.json` only).

---

## 2. Admin Authorization Test Results

| Target | Test | Result | Source |
|---|---|---|---|
| **In-tree API (`/api/admin/users`)** | Anonymous `GET /api/admin/users` (synthetic `supertest`) | **`401`** | Executed in this pass |
| **In-tree API (`/api/admin/users`)** | Authenticated `USER` (non-superadmin) `GET /api/admin/users` | **`403`** | Executed in this pass |
| **Sibling `../kekkai-admin`** | 10 anonymous page/API paths + bad Basic credential | **`401` (10/10)** | Reused from [DAY2_SECURITY_VERIFICATION.md](DAY2_SECURITY_VERIFICATION.md) |
| **Sibling `../kekkai-admin`** | Missing admin config / synthetic unreachable DB | **`503`** | Reused from [DAY2_SECURITY_VERIFICATION.md](DAY2_SECURITY_VERIFICATION.md) |

---

## 3. Secret Scanning & Marketing Replacement Results

`gitleaks` CLI is not installed locally (`.gitleaks.toml` exists and is configured for CI). A non-disclosing regex scan (reporting only filenames and commit hashes, never matched values) was executed across tracked files, `../kekkai-admin/src/`, and Git commit history:

| Scope | Result | Findings (Filenames / Commits Only) |
|---|---|---|
| `../kekkai-admin/src/` | **Clean (`0` hits)** | Hardcoded DB URI fallback no longer present. |
| `apps/kekkai-web/components/marketing/DiskMemory.tsx` (working tree) | **Clean** | Replaced with safe placeholder `postgres://<user>:<password>@<host>/<database>` (line 33). |
| Tracked non-test files (`Kekkai`) | **2 hits** | `.github/workflows/ci.yml` (synthetic CI test Postgres URI); `CLOAK_ENV_COMPLETE_TECHNICAL_DOCUMENTATION.md` (documentation URI — owner must verify whether example or real). |
| Git history (`git log --all -G`) | **3 commits** | `78df9af` (`About.md`, `CLOAK_ENV_COMPLETE_TECHNICAL_DOCUMENTATION.md`, `Markdown/local.md`, `apps/kekkai-web/components/marketing/DiskMemory.tsx`); `d8e72c8` and `76060da` (`.github/workflows/ci.yml`, `About.md`, `Markdown/local.md`). |
| Release artifacts (`npm pack --dry-run -w cloak-env`, `.dockerignore`) | **Clean** | CLI tarball contains 9 `dist/` + `package.json` files; `.dockerignore` excludes `.env*`, `*.env.bak*`, `docs/audit`, `.git`, `scratch`. |

---

## 4. Finding Statuses (Cannot Be Marked FIXED Without Owner Rotation)

| Finding | Severity | Status | Rationale |
|---|---|---|---|
| **HYGIENE-001** | Critical | **PARTIAL** | Source fallback/TLS bypass removed and routes gated, but **previously exposed DB credential in `../kekkai-admin/src/lib/db.ts` still requires owner rotation/revocation** and exposure audit. |
| **HYGIENE-003** | Medium | **PARTIAL** | Current `DiskMemory.tsx` uses safe placeholders, but the historical URI remains in committed `78df9af` (and documentation files `About.md`, `CLOAK_ENV_COMPLETE_TECHNICAL_DOCUMENTATION.md`, `Markdown/local.md` match DB URI patterns in history). Owner must confirm provenance and rotate if any matched a live credential. |
| **ARCH-002** | Informational | **PARTIAL** | Sibling app is excluded from `compose.deploy.yml` and workspaces, and in-tree `/api/admin` enforces `requireAuth` + `requireSuperadmin` (401/403 verified). Owner must formally retire `../kekkai-admin` or govern it under private deployment controls. |

---

## 5. Required Owner Actions & Safe Admin Retirement / Private Deployment Procedure

1. **Immediate Credential Rotation (Owner Required):**
   - Revoke and rotate the PostgreSQL credential previously embedded in `../kekkai-admin/src/lib/db.ts`.
   - Inspect PostgreSQL connection/audit logs for unauthorized access using that credential.
   - Review `apps/kekkai-web/components/marketing/DiskMemory.tsx` (in commit `78df9af`) and `About.md`, `CLOAK_ENV_COMPLETE_TECHNICAL_DOCUMENTATION.md`, `Markdown/local.md`; rotate any credential if it ever matched a live database.
   - Run CI `gitleaks` (`gitleaks detect --config .gitleaks.toml`) on a runner with `gitleaks` installed.
2. **Option A — Retire `../kekkai-admin` (Recommended for Public Beta):**
   - Stop any running `kekkai-admin` server/container, remove DNS/proxy routes and deployment targets for it, revoke its dedicated DB user/env secrets, and use the in-tree `/api/admin` endpoints (protected by per-user JWT, `requireSuperadmin`, and `hashVersion: 2` chained audit logs) + `apps/kekkai-web/app/admin`.
3. **Option B — Private Deployment of `../kekkai-admin` (Only If Explicitly Required):**
   - Bind to loopback/private VPC interface only (never `0.0.0.0` public).
   - Require VPN/Tailscale/Zero-Trust tunnel or reverse-proxy IP allow-list + mTLS/SSO in front of the app; strip untrusted `X-Forwarded-Proto` at the proxy.
   - Provision a dedicated least-privilege PostgreSQL role (`sslmode=verify-full`) and unique strong admin credentials via secret manager.
