# CLOAK-ENV (KEKKAI) — COMPLETE TECHNICAL DOCUMENTATION & REVERSE ENGINEERING AUDIT

> **Document Type:** Reverse Engineering, System Architecture, Codebase Audit & Technical Reference  
> **Target Project:** CLOAK-ENV (Kekkai) Secret Management Platform  
> **Monorepo Root:** `d:\MYSELF\Kekkai`  
> **Source Verification Status:** 100% Codebase-Derived (Zero Assumptions, Source-Verified)  
> **Security Baseline:** Cryptographic Envelope Encryption (AES-256-GCM), Fail-Closed Chained Audit Logging, Zero-Plaintext Web UI  

---

## TABLE OF CONTENTS

1. [Project Overview](#1-project-overview)
2. [Problem Being Solved](#2-problem-being-solved)
3. [Actual Technology Stack](#3-actual-technology-stack)
4. [Repository Structure & Directory Responsibilities](#4-repository-structure--directory-responsibilities)
5. [Complete System Architecture](#5-complete-system-architecture)
6. [Frontend Deep Dive (`apps/kekkai-web`)](#6-frontend-deep-dive)
7. [Backend Deep Dive (`apps/api`)](#7-backend-deep-dive)
8. [CLI Architecture (`packages/cli`)](#8-cli-architecture)
9. [Complete CLI Command Reference](#9-complete-cli-command-reference)
10. [API Endpoint Reference](#10-api-endpoint-reference)
11. [Authentication & Authorization Flow](#11-authentication--authorization-flow)
12. [Encryption & Security Architecture](#12-encryption--security-architecture)
13. [Database Architecture & Entity-Relationship (ER) Diagram](#13-database-architecture--entity-relationship-er-diagram)
14. [Complete Data-Flow Diagrams](#14-complete-data-flow-diagrams)
15. [Real-World Developer Usage Tutorial](#15-real-world-developer-usage-tutorial)
16. [Frontend-to-Backend Communication](#16-frontend-to-backend-communication)
17. [CLI-to-Backend Communication](#17-cli-to-backend-communication)
18. [Error Handling & Edge Cases](#18-error-handling--edge-cases)
19. [Local Development Setup](#19-local-development-setup)
20. [Production Deployment](#20-production-deployment)
21. [Important Source-File Index](#21-important-source-file-index)
22. [Implemented vs. Incomplete Features (Technical Audit)](#22-implemented-vs-incomplete-features-technical-audit)
23. [Security & Architectural Observations](#23-security--architectural-observations)
24. [Glossary of Technical Terms](#24-glossary-of-technical-terms)

---

## 1. PROJECT OVERVIEW

**CLOAK-ENV (also known as Kekkai)** is a developer-centric, self-hosted secret management platform and environment vault. It is built as an npm monorepo with four internal packages:
- **`@cloak-env/api` (`apps/api`):** Core Express.js REST API server managing envelope encryption, authorization, and audit trails.
- **`cloak-env-web` (`apps/kekkai-web`):** Next.js 16 App Router control plane providing metadata-only project management and device authorization.
- **`cloak-env` (`packages/cli`):** Interactive Command-Line Interface providing binaries `cloak-env` and alias `kekkai`.
- **`cloak-env-shared` (`packages/shared`):** Canonical Zod schemas and TypeScript domain contracts.

The platform is designed around a strict security thesis: **The browser is an untrusted environment for decrypted credentials.** In CLOAK-ENV, the web dashboard acts purely as an administrative control plane (metadata only: key names, version counts, member access, audit trails, device approvals). Plaintext secret values are **never returned to the browser**; they can only be decrypted and injected into processes within an authenticated developer shell or CI/CD runner.

---

## 2. PROBLEM BEING SOLVED

### The Traditional Workflow Breakdown
1. **Plaintext Leaks in Git:** Developers accidentally commit `.env` files, API tokens, and database connection strings to source control.
2. **Insecure Out-of-Band Sharing:** Teams copy-paste sensitive production passwords and private keys over Slack, Discord, email, or unencrypted text files.
3. **Configuration Drift:** When a secret changes in staging or production, local `.env` files on developer laptops become outdated, causing debugging overhead.
4. **Lack of Auditability:** Standard `.env` files provide no access logs. If a token is compromised, there is no way to determine who accessed it, when, or from what IP address.
5. **Disk Exposure:** Traditional secret tools dump plaintext `.env` files to developer hard drives, where any local process or compromised dependency can read them.

### The CLOAK-ENV Solution
- **Zero Disk Footprint (`cloak-env run`):** Decrypted secrets are pulled over TLS and injected directly into the spawned child process's RAM (`process.env`). No `.env` file is touched or saved to disk.
- **Cryptographic Envelope Encryption:** Secrets are encrypted with project-specific Data Encryption Keys (DEKs) using AES-256-GCM. DEKs are wrapped with a master Key Encryption Key (KEK).
- **Tamper-Evident Binding via AAD:** Every ciphertext version is cryptographically bound to its project, environment, secret ID, key name, and version number using Additional Authenticated Data (AAD). Ciphertexts cannot be transplanted across environments or database rows.
- **Immutable Audit Ledger:** Plaintext decryption triggers a transactional database write that cryptographically chains log entries using HMAC-SHA256 hashes (`pg_advisory_xact_lock` prevents chain forking). If the audit log fails to record, decryption fails closed.

---

## 3. ACTUAL TECHNOLOGY STACK

Based directly on `package.json`, `apps/api/package.json`, `apps/kekkai-web/package.json`, `packages/cli/package.json`, and `packages/shared/package.json`:

| Layer | Technology | Exact Version in Codebase | Role / Responsibility |
|---|---|---|---|
| **Monorepo Orchestration** | npm Workspaces | npm >= 9 (Node >= 18) | Manages workspace dependencies across `apps/*` and `packages/*` |
| **Backend Runtime** | Node.js + TypeScript | TS 5.4.5, Node >= 18 | API execution environment |
| **Backend Framework** | Express.js | `^4.19.2` | REST API routing and middleware pipeline |
| **Database ORM** | Prisma ORM | `^7.10.0` | PostgreSQL schema modeling, migrations, client generation |
| **Primary Database** | PostgreSQL | 15 (Docker) / Neon Serverless | Relational storage for users, projects, encrypted secrets, audit logs |
| **Password Hashing** | Argon2 | `^0.40.1` (`argon2id`) | Password hashing and verification |
| **Cryptographic Primitives** | Node.js `node:crypto` | Native Built-in | AES-256-GCM, HMAC-SHA256, SHA-256, crypto random bytes |
| **Token System** | JSON Web Tokens (`jsonwebtoken`) | `^9.0.2` | Short-lived access tokens (15m web, persistent CLI) |
| **Cache & Rate Limiting** | Redis (`redis` + `rate-limit-redis`) | Redis `^6.2.1`, `rate-limit-redis ^6.0.1` | Distributed rate-limiting buckets (Upstash-compatible) |
| **HTTP Security** | Helmet, CORS, Cookie-Parser | Helmet `^7.1.0`, CORS `^2.8.5` | Security headers, strict CORS origin checks, secure cookie parsing |
| **Frontend Framework** | Next.js (App Router) | `16.3.6` | Server-rendered React dashboard, Server Actions |
| **Frontend UI Library** | React | `19.2.8` | Client and Server Components |
| **Frontend Styling** | Tailwind CSS (PostCSS) | `@tailwindcss/postcss ^4`, `tailwindcss ^4` | Neo-brutalist custom styling with pixel corners and theme variables |
| **Frontend Animation & Icons** | Framer Motion, Lucide React, cmdk | `framer-motion ^13.4.4`, `lucide-react ^1.48.0`, `cmdk ^1.1.1` | Command palette (Cmd+K), interactive UI transitions, brutalist icons |
| **CLI Framework** | Commander.js | `^12.1.0` | CLI argument parsing, subcommands, help generation |
| **CLI Terminal UX** | Chalk, Ora, CLI-Table3 | `chalk ^5.6.2`, `ora ^8.2.0`, `cli-table3 ^0.6.5` | Colors, spinners, formatted ASCII tables |
| **CLI Secure Storage** | Keytar (with File Fallback) | `keytar ^7.9.0` | OS Keychain integration (Windows Credential Manager / macOS Keychain / Secret Service) |
| **Schema Validation** | Zod | `^3.23.8` | Runtime payload validation across frontend, backend, CLI, and shared contracts |
| **Testing Framework** | Vitest | `^1.6.0` | Integration and unit testing for authorization, crypto, audit chain |

---

## 4. REPOSITORY STRUCTURE & DIRECTORY RESPONSIBILITIES

```text
d:\MYSELF\Kekkai/
├── apps/
│   ├── api/                               # Express.js REST API backend
│   │   ├── dist/                          # Compiled TypeScript output
│   │   ├── src/
│   │   │   ├── __tests__/                 # Vitest security & integration test suite
│   │   │   ├── auth/                      # JWT and opaque token derivation
│   │   │   ├── controllers/               # HTTP request handlers & business logic
│   │   │   ├── crypto/                    # AES-256-GCM envelope, KEK provider, Argon2
│   │   │   ├── db/                        # PrismaClient database connection singleton
│   │   │   ├── middleware/                # Auth, RBAC, Rate Limiting, Audit, Redact Logger
│   │   │   ├── routes/                    # Express Router declarations
│   │   │   ├── services/                  # Email dispatch, team invite business rules
│   │   │   └── server.ts                  # Server initialization, boot validation, graceful exit
│   │   ├── Dockerfile                     # API container build instructions
│   │   ├── package.json                   # @cloak-env/api dependencies & scripts
│   │   ├── tsconfig.json                  # TypeScript compiler options
│   │   └── vitest.config.ts               # Test suite configuration
│   └── kekkai-web/                        # Next.js 16 Web Dashboard
│       ├── app/                           # Next.js App Router (pages, layouts, actions)
│       │   ├── actions.ts                 # Server actions acting as frontend API client
│       │   ├── cli/                       # CLI authorization redirect routes
│       │   ├── dashboard/                 # Authenticated dashboard views (projects, audit, settings)
│       │   ├── full-site/                 # Consolidated marketing showcase
│       │   ├── invite/                    # Token-based team invite acceptance flow
│       │   ├── login/                     # Password login & device-code approval (/login/device)
│       │   ├── register/                  # Account registration page
│       │   ├── globals.css                # Tailwind CSS v4 variables & brutalist theme rules
│       │   ├── layout.tsx                 # Root layout with font definitions and metadata
│       │   └── page.tsx                   # Marketing landing page & live interactive terminal
│       ├── components/                    # Reusable UI widgets (Nav, QuickSetup, CommandPalette)
│       ├── public/                        # Static SVG and web assets
│       ├── Dockerfile                     # Next.js standalone container definition
│       ├── next.config.ts                 # Standalone output & CSP security headers
│       └── package.json                   # cloak-env-web dependencies
├── packages/
│   ├── cli/                               # Developer Command-Line Interface
│   │   ├── __tests__/                     # CLI flag and command contract tests
│   │   ├── dist/                          # Compiled CLI binary executable
│   │   ├── src/
│   │   │   ├── credentials.ts             # OS keychain (Keytar) & ~/.cloak-env/credentials fallback
│   │   │   └── index.ts                   # Complete Commander application (2,720 lines)
│   │   ├── package.json                   # CLI package defining binaries: cloak-env & kekkai
│   │   └── tsconfig.json                  # CLI TypeScript configuration
│   └── shared/                            # Shared domain types & schemas
│       ├── src/
│       │   └── index.ts                   # Zod schemas (User, Project, Env, SecretMetadata)
│       ├── package.json                   # cloak-env-shared manifest
│       └── tsconfig.json                  # Shared library build settings
├── prisma/
│   ├── migrations/                        # Historical SQL migrations
│   │   ├── 0_init/                        # Base schema migration
│   │   ├── 20261015000000_add_team_invites/ # Invite table & status enum migration
│   │   └── 20261021120000_audit_integrity/  # Hash chaining & unique constraint migration
│   └── schema.prisma                      # Canonical PostgreSQL database schema
├── scripts/                               # Maintenance & cryptographic audit scripts
│   ├── re-wrap-kek.ts                     # Zero-downtime KEK rotation & DEK re-wrapping
│   ├── reencrypt-legacy.ts                # Migration script adding derived AAD to legacy rows
│   ├── verify-audit-chain.ts              # Mathematical audit log hash-chain verification
│   └── verify-ciphertexts.ts              # Cryptographic integrity checker for all stored secrets
├── docker-compose.yml                     # Local PostgreSQL (5432) & Redis (6379) services
├── package.json                           # Root monorepo workspace manifest
└── tsconfig.base.json                     # Shared TypeScript compiler baseline
```

---

## 5. COMPLETE SYSTEM ARCHITECTURE

### 5.1 Simple Architectural Explanation
Imagine CLOAK-ENV as a **bank deposit vault**:
1. **The Web Dashboard is the Front Desk:** You can view your account balance, see who has keys to the room, approve new keyholders, and look at the visitor log. However, the front desk **never holds any cash**.
2. **The Terminal CLI is the Armored Transport:** The only place where cash is delivered and counted is inside the armored truck (your local shell). The truck contacts the central vault over an encrypted radio channel (TLS).
3. **The Backend is the Vault Gatekeeper:** It checks credentials, enforces permissions, and records every single opening in an indelible, numbered ledger (Audit Log) before unlocking any vault door.
4. **The Database is the Safe Room:** It contains rows of locked lockboxes. Even if a burglar breaks into the database, every box requires a project-specific key (DEK), which itself is locked under a master vault key (KEK).

### 5.2 Technical Architecture
The system uses a **split-plane architecture**:
- **Control Plane (Web Dashboard):** Connects to `apps/api` via Next.js Server Actions using cookie-authenticated sessions. It performs administrative operations and requests **only metadata**.
- **Data Plane (CLI & CI Tokens):** Connects to `apps/api` via Bearer tokens over HTTPS. Requests invoke cryptographic operations (unwrap DEK, decrypt secret values, inject into process memory).
- **Security Barrier (`requireCliToken`):** Any attempt by a web session token to access plaintext values (`/reveal`, `/api/sync/pull`, `/api/sync/push`) is intercepted by middleware and rejected with `403 Forbidden`.

```mermaid
flowchart TD
    subgraph Clients["Client Layer"]
        Browser["Web Browser (User)<br/>localhost:3000"]
        Terminal["Developer Terminal<br/>cloak-env / kekkai CLI"]
        CI["CI/CD Pipeline<br/>(GitHub Actions / GitLab)"]
    end

    subgraph WebApp["Frontend Control Plane (Next.js 16)"]
        ServerActions["Next.js Server Actions<br/>apps/kekkai-web/app/actions.ts"]
    end

    subgraph BackendAPI["Backend Core API (Express.js :4000)"]
        RedactLog["Redacting Logger & Boot Validator"]
        RateLimiter["Rate Limiter (Redis / Memory)"]
        AuthMiddleware["Auth Middleware (JWT / ServiceToken)"]
        RBAC["RBAC & Protected Env Gates"]
        
        subgraph Controllers["Controllers"]
            AuthController["Auth & OAuth Device Controller"]
            ProjectsController["Projects & Envs Controller"]
            SyncController["Sync Controller (Push / Pull)"]
            SecretsController["Secrets Controller (Reveal / History)"]
            AuditController["Audit Log Controller"]
            InvitesController["Invites & Team Controller"]
            TokensController["Service Tokens Controller"]
        end

        subgraph CryptoEngine["Cryptographic Core"]
            KekModule["KEK Key Ring & KMS Provider<br/>(wrapDek / unwrapDek)"]
            EnvelopeModule["Envelope AES-256-GCM Engine<br/>(encryptValue / decryptValue + AAD)"]
            AuditChain["Transactional HMAC-SHA256<br/>Audit Hash Chaining Engine"]
        end
    end

    subgraph Storage["State & Persistence Layer"]
        Postgres[(PostgreSQL Database<br/>Neon / Docker :5432)]
        Redis[(Redis Cache & Rate Limiting<br/>Docker / Upstash :6379)]
        OSKeychain[("OS Secure Keychain<br/>(keytar: Credential Manager / Keychain)")]
    end

    Browser -->|HTTPS / Strict Cookie| ServerActions
    ServerActions -->|Server-to-Server REST / Bearer JWT| AuthMiddleware
    Terminal -->|OAuth Device Flow & REST / Bearer JWT| RateLimiter
    CI -->|REST / Bearer Service Token (cloak_svc_)| RateLimiter
    
    Terminal -.->|Store & Retrieve Tokens| OSKeychain

    RateLimiter --> RedactLog
    RedactLog --> AuthMiddleware
    AuthMiddleware --> RBAC
    RBAC --> Controllers

    Controllers --> CryptoEngine
    CryptoEngine -->|pg_advisory_xact_lock & Chained Rows| Postgres
    Controllers -->|Prisma ORM Queries| Postgres
    RateLimiter -->|Slotted Buckets| Redis
```

---

## 6. FRONTEND DEEP DIVE

### 6.1 Architecture & Security Gating
The web application (`apps/kekkai-web`) is a Next.js 16 App Router application utilizing React 19 Server Components and Server Actions (`app/actions.ts`).

**Fundamental Security Policy:**
The frontend code deliberately contains **no function or endpoint that requests decrypted secrets**.
In `apps/kekkai-web/app/actions.ts`, functions exist for `getSecretsMetadata()`, `getSecretHistory()`, `getProjects()`, and `getEnvironments()`. There is no `getSecretValue()` or `revealSecret()` function. In the UI (`apps/kekkai-web/app/dashboard/projects/[projectId]/environments/[envId]/secrets/page.tsx`), secret values are rendered as animated masked dots (`••••••••••••••••••`). The only interactive action provided for a secret is a "Copy CLI command" button (`cloak-env get KEY_NAME`), directing developers to decrypt safely within their local shell.

### 6.2 Application Routing Map

| URL Path | Type | File Path | Description |
|---|---|---|---|
| `/` | Server Component | `app/page.tsx` | Marketing landing page with interactive terminal simulator (`HeroTerminal.tsx`). |
| `/login` | Client Component | `app/login/page.tsx` | Password-based authentication for web dashboard access. |
| `/login/device` | Client Component | `app/login/device/page.tsx` | RFC 8628 Device Code authorization page with step-up password confirmation. |
| `/register` | Client Component | `app/register/page.tsx` | User registration with email, username, and password confirmation. |
| `/invite/[token]` | Server/Client | `app/invite/[token]/page.tsx` | Public preview and authenticated acceptance/decline page for team invitations. |
| `/dashboard` | Server Component | `app/dashboard/page.tsx` | Project vault overview, pending invites banner, quick project creator. |
| `/dashboard/projects/new` | Client Component | `app/dashboard/projects/new/page.tsx` | Vault creation wizard: name, auto-slug, environments, collaborator invites. |
| `/dashboard/projects/[projectId]` | Server Component | `app/dashboard/projects/[projectId]/page.tsx` | Project overview; displays `QuickSetupGuide.tsx` if 0 secrets exist, or environment cards if populated. |
| `/dashboard/projects/[projectId]/environments` | Server/Client | `.../environments/page.tsx` | Manage environment tiers (create, clone, toggle protection, delete). |
| `/dashboard/projects/[projectId]/environments/[envId]/secrets` | Server Component | `.../secrets/page.tsx` | **Metadata-only secrets table:** key names, versions, timestamps, CLI copy button. |
| `/dashboard/projects/[projectId]/environments/[envId]/secrets/[secretId]/history` | Server Component | `.../history/page.tsx` | Version timeline for an individual secret (versions, timestamps, actors). |
| `/dashboard/projects/[projectId]/settings` | Server/Client | `.../settings/page.tsx` | Vault rename and permanent vault deletion dialog. |
| `/dashboard/projects/[projectId]/settings/members` | Server/Client | `.../members/page.tsx` | Team roster, invite issuance, role adjustments (`ADMIN`, `DEVELOPER`, `VIEWER`), member removal. |
| `/dashboard/projects/[projectId]/settings/tokens` | Server/Client | `.../tokens/page.tsx` | CI/CD Service Token generation (one-time display modal) and token revocation. |
| `/dashboard/projects/[projectId]/audit` | Server Component | `.../audit/page.tsx` | Project-scoped cryptographic audit log stream. |
| `/dashboard/audit` | Server Component | `app/dashboard/audit/page.tsx` | Global audit log viewer with hash chain verification markers. |
| `/dashboard/settings` | Server/Client | `app/dashboard/settings/page.tsx` | User profile updates (30-day username lock) and active web/CLI sessions management. |
| `/dashboard/cli` | Server Component | `app/dashboard/cli/page.tsx` | CLI installation, setup, and command cheat sheet. |

---

## 7. BACKEND DEEP DIVE

### 7.1 Server Initialization & Boot Pipeline
In `apps/api/src/server.ts`, the boot sequence follows an exact, fail-fast order:

1. **Install Redacting Logger (`installRedactingLogger()`):** Patches `console.log`, `console.error`, `console.warn`, and `console.info` with regex filters that scrub Bearer tokens, base64 strings ≥32 characters, hex strings ≥40 characters, and JWT patterns.
2. **Strict Zod Environment Validation (`EnvSchema`):** Evaluates `process.env`. If any variable (`DATABASE_URL`, `JWT_SECRET`, `MASTER_KEK` / `MASTER_KEKS`) is missing or invalid, the process prints an error to `stderr` (without exposing values) and terminates with `process.exit(1)`.
3. **Validate Master KEK (`kek.ts`):** Verifies that the active KEK is exactly 32 bytes (64 hex characters) and initializes the cryptographic provider.
4. **Middleware Pipeline:** Mounts Helmet (with HSTS and strict CSP), CORS (strict allowlist, credentials enabled), Express JSON parser (`limit: '256kb'`), and Cookie Parser.
5. **Reverse Proxy Trust:** In production, executes `app.set('trust proxy', 1)` to ensure correct client IP detection behind Render, Railway, or AWS load balancers.
6. **Route Registration:** Mounts route modules for auth, oauth, projects, sync, audit, sessions, invites, and service tokens.
7. **Global Error Handler:** Catches all unhandled exceptions. In production, sanitizes responses to `{ error: "Internal server error" }` to prevent stack trace leakage.
8. **Graceful Shutdown:** Intercepts `SIGTERM` and `SIGINT`, stops accepting HTTP connections, disconnects the Prisma connection pool, and exits.

---

## 8. CLI ARCHITECTURE

### 8.1 Binary Registration & Identity
Configured in `packages/cli/package.json`:
- **Package Name:** `cloak-env`
- **Registered Executables:**
  - `cloak-env`: Main binary (`dist/index.js`)
  - `kekkai`: First-class binary alias (`dist/index.js`)

### 8.2 Credential Storage Architecture (`credentials.ts`)
The CLI stores authentication tokens using a two-tier priority model:

```mermaid
flowchart TD
    TokenIn[CLI Receives Tokens<br/>accessToken + refreshToken] --> CheckKeytar{Is Keytar available<br/>on host OS?}
    
    CheckKeytar -->|Yes: Native OS Keychain| StoreKeychain[Store in OS Credential Manager<br/>Service: 'cloak-env-cli'<br/>Account: 'access_token' & 'refresh_token']
    
    CheckKeytar -->|No: Headless / Linux Fallback| StoreFile[Write to ~/.cloak-env/credentials<br/>Enforce Restricted Permissions]
    
    StoreFile --> PlatformCheck{Host OS Platform?}
    PlatformCheck -->|Windows| WinIcacls[Execute icacls:<br/>Grant current user Full Control<br/>Deny Everyone]
    PlatformCheck -->|macOS / Linux| UnixChmod[Execute fs.chmodSync<br/>Mode: 0600]
```

Non-sensitive configuration (host URL, project ID, environment name, vault revision) is saved in `~/.cloak-env/config.json` and `.cloak-env/config.json`. These configuration files **never contain access or refresh tokens**.

---

## 9. COMPLETE CLI COMMAND REFERENCE

### Command Summary Index
- `cloak-env auth login`
- `cloak-env auth status`
- `cloak-env auth logout`
- `cloak-env auth devices`
- `cloak-env auth revoke <deviceId>`
- `cloak-env init [target]` / `cloak-env link [target]`
- `cloak-env unlink`
- `cloak-env push`
- `cloak-env pull`
- `cloak-env run -- <command...>`
- `cloak-env status`
- `cloak-env diff`
- `cloak-env get <key>`
- `cloak-env set <key>`
- `cloak-env unset <key>`
- `cloak-env restore <key>`
- `cloak-env list`
- `cloak-env history <key>`
- `cloak-env rollback <key>`
- `cloak-env export`
- `cloak-env project list`
- `cloak-env project create [name]`
- `cloak-env project rename [oldSlug] <newName>`
- `cloak-env project delete [nameOrId]`
- `cloak-env env list`
- `cloak-env env create <name>`
- `cloak-env env protect <name>`
- `cloak-env env unprotect <name>`
- `cloak-env env rename <oldName> <newName>`
- `cloak-env env delete <name>`
- `cloak-env env clone <sourceEnv> <targetEnv>`
- `cloak-env env example`
- `cloak-env team list`
- `cloak-env team invite <email>`
- `cloak-env team role <email> <role>`
- `cloak-env team remove <email>`
- `cloak-env team revoke-invite <email>`
- `cloak-env token list`
- `cloak-env token create`
- `cloak-env token revoke <tokenId>`
- `cloak-env audit`
- `cloak-env doctor`
- `cloak-env scan`
- `cloak-env hook install`

---

### Command Specifications

#### 1. `cloak-env auth login`
- **Syntax:** `cloak-env auth login [options]`
- **Options:**
  - `--no-browser`: Prints the verification URL to stdout instead of attempting to open the system browser.
  - `--host <url>`: Overrides the target API host URL for this session.
- **Internal Behavior:**
  1. Calls `POST /oauth/device/code` to receive `device_code` (held only in memory) and `user_code` (`XXXX-XXXX`).
  2. Opens the browser to `/login/device`.
  3. Polls `POST /oauth/device/token` every 5 seconds. Backs off if server responds with `slow_down`.
  4. Upon approval, receives `access_token` and opaque `refresh_token`.
  5. Queries `GET /api/auth/me` to retrieve user metadata.
  6. Stores tokens in OS keychain or `~/.cloak-env/credentials`.
- **Database Effect:** Creates a `DeviceCode` record, updates it to approved upon browser step-up authentication, and creates a `CliDevice` record linked to the user.

#### 2. `cloak-env init [target]` / `cloak-env link [target]`
- **Syntax:** `cloak-env init [target] [options]` (or `cloak-env link [target] [options]`)
- **Arguments:**
  - `[target]`: Optional project ID, project slug, or dashboard URL (e.g. `https://cloak-env.onrender.com/dashboard/projects/my-vault`).
- **Options:**
  - `--project <idOrSlugOrUrl>`: Explicit project specifier.
  - `-e, --env <name>`: Environment name (e.g. `development`, `staging`, `production`).
  - `--force`: Overwrites existing local configuration.
- **Internal Behavior:**
  1. Resolves project and checks membership via `GET /api/projects/:projectId/check-access`.
  2. Fetches environment options via `GET /api/projects/:projectId/environments`.
  3. Prompts interactively if options are not supplied.
  4. Saves configuration to `.cloak-env/config.json`.
  5. Inspects `.gitignore` and warns if `.env` or `.cloak-env` are unignored.

#### 3. `cloak-env push`
- **Syntax:** `cloak-env push [options]`
- **Options:**
  - `-f, --file <file>`: Path to source env file (default: `.env`).
  - `-e, --env <name>`: Target environment (overrides linked default).
  - `--prune`: Deletes secrets from the remote vault that do not exist in the local file.
  - `--force`: Bypasses vault revision conflict check.
  - `--yes`: Skips confirmation prompts (ignored for protected environments).
  - `--confirm-env <name>`: Required non-interactive confirmation for protected environments.
  - `--password <password>`: Account password for step-up auth (or set `CLOAK_ENV_PASSWORD`).
- **Internal Behavior:**
  1. Parses the local `.env` file into key/value pairs.
  2. Queries `POST /api/sync/pull` to obtain current vault state and revision.
  3. Verifies revision: if another developer pushed changes, halts and requests a pull first.
  4. Submits diff check via `POST /api/sync/push`.
  5. Displays colorized diff preview (`+ added`, `~ changed`, `= unchanged`, `- pruned`).
  6. Requires confirmation (if protected environment, user must type environment name).
  7. Prompts for password to perform step-up authentication via `POST /api/auth/verify-password`.
  8. Sends final payload to `POST /api/sync/push`. Updates `vaultRevision` in `.cloak-env/config.json`.
- **Database Effect:** Creates new `SecretVersion` rows with fresh AES-256-GCM ciphertexts and AAD bindings. Emits a `SYNC_PUSH` audit log entry.

#### 4. `cloak-env pull`
- **Syntax:** `cloak-env pull [options]`
- **Options:**
  - `-f, --file <file>`: Target file path (default: `.env`).
  - `-e, --env <name>`: Environment name override.
  - `--dry-run`: Displays diff preview without writing to disk.
  - `--merge`: Retains local-only keys that do not exist in the remote vault.
  - `--yes`: Skips confirmation prompts.
  - `--confirm-env <name>`: Confirmation for protected environments.
- **Internal Behavior:**
  1. Requests secrets via `POST /api/sync/pull` (using CLI token or service token).
  2. Parses local `.env` file if present.
  3. Compares keys and values using `compareSecrets()`.
  4. If writing, creates a local backup copy at `.env.bak` and restricts permissions (`0600` or `icacls`).
  5. Writes decrypted secrets to the destination file.
  6. Updates `vaultRevision` in `.cloak-env/config.json`.

#### 5. `cloak-env run -- <command...>`
- **Syntax:** `cloak-env run [options] -- <command...>`
- **Arguments:**
  - `<command...>`: The target command and arguments to execute (e.g. `npm run dev`, `node server.js`).
- **Options:**
  - `-e, --env <name>`: Environment override.
- **Internal Behavior:**
  1. Calls `POST /api/sync/pull` to decrypt all secrets for the target environment.
  2. Spawns the child process via Node.js `child_process.spawn`.
  3. Injects decrypted secrets directly into `process.env` in memory (`env: { ...process.env, ...secrets }`).
  4. Inherits `stdio` (`stdin`, `stdout`, `stderr`).
  5. **No secret values are ever written to disk.**
  6. Forwards exit code from child process upon termination.

#### 6. `cloak-env get <key>`
- **Syntax:** `cloak-env get <key> [options]`
- **Options:**
  - `-e, --env <name>`: Environment name.
  - `--copy`: Copies the decrypted secret value directly to system clipboard and sets a timer to clear the clipboard after 30 seconds.
- **Internal Behavior:**
  1. Lists secret metadata via `GET /api/projects/:projectId/environments/:envId/secrets`.
  2. Calls `GET /api/projects/:projectId/environments/:envId/secrets/:id/reveal`.
  3. Server logs `SECRET_ACCESSED` audit row in a transaction before decrypting.
  4. Prints decrypted value to stdout or copies to clipboard.

#### 7. `cloak-env set <key>`
- **Syntax:** `cloak-env set <key> [options]`
- **Options:**
  - `-e, --env <name>`: Target environment.
  - `--stdin`: Reads secret value from standard input (prevents shell history leaks).
  - `--from-file <path>`: Reads secret value from a file on disk (ideal for multi-line SSL certificates/keys).
  - `--confirm-env <name>`: Confirmation for protected environments.
  - `--password <password>`: Password for step-up verification.
- **Security Design:** The CLI deliberately does **not** provide a `--value` flag. Accepting secret values as command-line arguments leaks credentials into bash/zsh history and process lists (`ps aux`).

#### 8. `cloak-env unset <key>`
- **Syntax:** `cloak-env unset <key> [options]`
- **Options:**
  - `-e, --env <name>`: Target environment.
  - `--yes`: Skips confirmation.
  - `--confirm-env <name>`: Protected environment confirmation.
- **Behavior:** Soft-deletes the secret by setting `deletedAt = new Date()`. The secret is immediately excluded from pulls and runs, but history is preserved for rollback/restoration.

#### 9. `cloak-env restore <key>`
- **Syntax:** `cloak-env restore <key> [options]`
- **Behavior:** Restores a soft-deleted secret by clearing `deletedAt = null` via `POST /api/projects/:projectId/environments/:envId/secrets/:key/restore`.

#### 10. `cloak-env status`
- **Syntax:** `cloak-env status [options]`
- **Behavior:** Evaluates drift between local `.env` and the remote vault. Compares local keys/values against remote secrets without updating files.

#### 11. `cloak-env diff`
- **Syntax:** `cloak-env diff [options]`
- **Behavior:** Detailed color-coded key-by-key comparison between local `.env` and the cloud vault.

#### 12. `cloak-env list`
- **Syntax:** `cloak-env list [options]`
- **Behavior:** Formats an ASCII table of secret keys, current version numbers, and modification dates. Does not show values.

#### 13. `cloak-env history <key>`
- **Syntax:** `cloak-env history <key> [options]`
- **Behavior:** Displays historical version numbers, creation timestamps, and author IDs for a specific key.

#### 14. `cloak-env rollback <key> --version <n>`
- **Syntax:** `cloak-env rollback <key> --version <n> [options]`
- **Required Options:**
  - `--version <n>`: The historical version number to restore.
- **Internal Behavior:** Calls `POST /api/projects/:projectId/environments/:envId/secrets/:id/rollback`. Server decrypts version `n` using its historical AAD, re-encrypts the plaintext with a new version number (`latestVersion + 1`) and fresh AAD, and saves it as the active version.

#### 15. `cloak-env export --format <json|shell>`
- **Syntax:** `cloak-env export --format <format> [options]`
- **Required Options:**
  - `--format <format>`: Output format (`json` or `shell`).
- **Behavior:** Fetches decrypted secrets and outputs either valid JSON or shell export statements (`export KEY="value"`).

#### 16. `cloak-env doctor`
- **Syntax:** `cloak-env doctor`
- **Behavior:** Diagnostics command checking:
  1. `.gitignore` rules for `.env` and `.cloak-env`.
  2. Local project linkage.
  3. CLI authentication status.
  4. API reachability (`/health`).
  5. Windows NTFS ACLs / Unix permission flags.

#### 17. `cloak-env scan`
- **Syntax:** `cloak-env scan [options]`
- **Options:**
  - `--history`: Scans git commit log (`git log -p -n 50`).
- **Behavior:** Scans working files or git history for unencrypted API tokens (AWS keys, OpenAI tokens, GitHub PATs, JWTs, generic secret assignments).

#### 18. `cloak-env hook install`
- **Syntax:** `cloak-env hook install`
- **Behavior:** Writes an executable Git pre-commit hook script to `.git/hooks/pre-commit` that runs `npx cloak-env scan` before every commit.

---

## 10. API ENDPOINT REFERENCE

Every endpoint verified against route files and controllers:

| HTTP Method | Route Endpoint | Purpose | Auth Required | Token Type Allowed | RBAC / Permission | Controller Source File |
|---|---|---|---|---|---|---|
| `POST` | `/api/auth/register` | Register new user account | No | None | Public | `controllers/auth.controller.ts` |
| `POST` | `/api/auth/login` | Authenticate with email/password | No | None | Public | `controllers/auth.controller.ts` |
| `POST` | `/api/auth/refresh` | Refresh access token via cookie/body | No | None (Token payload) | Valid Refresh Token | `controllers/auth.controller.ts` |
| `POST` | `/api/auth/logout` | Revoke session and refresh family | Yes | Web / CLI | Authenticated | `controllers/auth.controller.ts` |
| `GET` | `/api/auth/me` | Get current user profile & settings | Yes | Web / CLI | Authenticated | `controllers/auth.controller.ts` |
| `PATCH` | `/api/auth/profile` | Update username (30-day throttle) | Yes | Web / CLI | Authenticated | `controllers/auth.controller.ts` |
| `POST` | `/api/auth/change-password` | Update password & revoke all sessions | Yes | Web / CLI | Authenticated | `controllers/auth.controller.ts` |
| `POST` | `/api/auth/verify-password` | Step-up authentication verification | Yes | Web / CLI | Authenticated | `controllers/auth.controller.ts` |
| `GET` | `/api/auth/verify-email` | Verify email address via token | No | None | Token query parameter | `controllers/auth.controller.ts` |
| `POST` | `/oauth/device/code` | Initiate RFC 8628 Device Code flow | No | None | Public | `controllers/auth.controller.ts` |
| `POST` | `/oauth/device/token` | Poll for device token approval | No | None | Valid device_code | `controllers/auth.controller.ts` |
| `POST` | `/oauth/device/approve` | Authorize device with step-up pass | Yes | Web only | Authenticated Web User | `controllers/auth.controller.ts` |
| `POST` | `/oauth/token/refresh` | CLI token refresh endpoint | No | None | Valid refresh_token | `controllers/auth.controller.ts` |
| `GET` | `/api/projects` | List projects accessible to user | Yes | Web / CLI | Project Member | `controllers/projects.controller.ts` |
| `POST` | `/api/projects` | Create project vault with environments| Yes | Web / CLI | Authenticated User | `controllers/projects.controller.ts` |
| `GET` | `/api/projects/:projectId` | Get project details, envs, members | Yes | Web / CLI | Project Member | `controllers/projects.controller.ts` |
| `GET` | `/api/projects/:projectId/check-access`| Verify project membership & slug | Yes | Web / CLI | Authenticated User | `controllers/projects.controller.ts` |
| `PATCH` | `/api/projects/:projectId` | Rename project vault / update slug | Yes | Web / CLI | OWNER only | `controllers/projects.controller.ts` |
| `DELETE` | `/api/projects/:projectId` | Delete project vault and all secrets | Yes | Web / CLI | OWNER only | `controllers/projects.controller.ts` |
| `GET` | `/api/projects/:projectId/environments`| List environments with secret counts | Yes | Web / CLI | Project Member | `controllers/environments.controller.ts` |
| `POST` | `/api/projects/:projectId/environments`| Create environment tier | Yes | Web / CLI | OWNER / ADMIN / DEVELOPER | `controllers/environments.controller.ts` |
| `PATCH` | `/api/projects/:projectId/environments/:envId`| Rename env or toggle protection | Yes | Web / CLI | OWNER / ADMIN | `controllers/environments.controller.ts` |
| `DELETE` | `/api/projects/:projectId/environments/:envId`| Delete environment | Yes | Web / CLI | OWNER / ADMIN | `controllers/environments.controller.ts` |
| `POST` | `/api/projects/:projectId/environments/:envId/clone`| Clone secrets between environments | Yes | Web / CLI | Read source, Write target | `controllers/environments.controller.ts` |
| `GET` | `/api/projects/:projectId/environments/:envId/secrets`| List secret metadata (keys, versions)| Yes | Web / CLI | Member (read_metadata) | `controllers/secrets.controller.ts` |
| `POST` | `/api/projects/:projectId/environments/:envId/secrets`| Upsert individual secret | Yes | Web / CLI | OWNER / ADMIN / DEVELOPER | `controllers/secrets.controller.ts` |
| `DELETE`| `/api/projects/:projectId/environments/:envId/secrets/:id`| Soft-delete secret | Yes | Web / CLI | OWNER / ADMIN / DEVELOPER | `controllers/secrets.controller.ts` |
| `GET` | `/api/projects/:projectId/environments/:envId/secrets/:id/reveal`| **Decrypt secret value** | Yes | **CLI only (`requireCliToken`)** | Member (read_values) | `controllers/secrets.controller.ts` |
| `GET` | `/api/projects/:projectId/environments/:envId/secrets/:id/history`| Get version history for secret | Yes | Web / CLI | Member (read_metadata) | `controllers/secrets.controller.ts` |
| `POST` | `/api/projects/:projectId/environments/:envId/secrets/:id/rollback`| Roll back secret to old version | Yes | Web / CLI | OWNER / ADMIN / DEVELOPER | `controllers/secrets.controller.ts` |
| `POST` | `/api/projects/:projectId/environments/:envId/secrets/:key/restore`| Restore soft-deleted secret | Yes | Web / CLI | OWNER / ADMIN / DEVELOPER | `controllers/secrets.controller.ts` |
| `POST` | `/api/sync/push` | Bulk upload secrets with diff | Yes | **CLI only (`requireCliToken`)** | Write role + Env grant | `controllers/sync.controller.ts` |
| `POST` | `/api/sync/pull` | **Bulk download & decrypt secrets** | Yes | **CLI or Service Token** | Read role or Token Scope | `controllers/sync.controller.ts` |
| `GET` | `/api/audit` | Paginated audit log retrieval | Yes | Web / CLI | Project Member / Admin | `controllers/audit.controller.ts` |
| `GET` | `/api/sessions` | List active web sessions & CLI devices| Yes | Web / CLI | Current User | `controllers/sessions.controller.ts` |
| `DELETE`| `/api/sessions/web/:sessionId` | Revoke web browser session | Yes | Web / CLI | Session Owner | `controllers/sessions.controller.ts` |
| `DELETE`| `/api/sessions/cli/:deviceId` | Revoke CLI device | Yes | Web / CLI | Device Owner | `controllers/sessions.controller.ts` |
| `POST` | `/api/projects/:projectId/invites` | Create or update collaborator invite | Yes | Web / CLI | OWNER / ADMIN | `controllers/invites.controller.ts` |
| `GET` | `/api/projects/:projectId/invites` | List pending project invites | Yes | Web / CLI | OWNER / ADMIN | `controllers/invites.controller.ts` |
| `POST` | `/api/projects/:projectId/invites/:inviteId/resend`| Resend invite with fresh token | Yes | Web / CLI | OWNER / ADMIN | `controllers/invites.controller.ts` |
| `DELETE`| `/api/projects/:projectId/invites/:inviteId`| Revoke pending invite | Yes | Web / CLI | OWNER / ADMIN | `controllers/invites.controller.ts` |
| `GET` | `/api/invites/:token` | Preview invitation details | No | None | Public | `controllers/invites.controller.ts` |
| `POST` | `/api/invites/:token/accept` | Accept project invitation | Yes | Web / CLI | Authenticated User | `controllers/invites.controller.ts` |
| `POST` | `/api/invites/:token/decline` | Decline project invitation | Optional | Any | Public / Authenticated | `controllers/invites.controller.ts` |
| `GET` | `/api/invites/my/pending` | List pending invites for logged-in user| Yes | Web / CLI | Authenticated User | `controllers/invites.controller.ts` |
| `POST` | `/api/invites/my/:inviteId/accept` | Accept invite from user dashboard | Yes | Web / CLI | Authenticated Recipient | `controllers/invites.controller.ts` |
| `POST` | `/api/invites/my/:inviteId/decline` | Decline invite from user dashboard | Yes | Web / CLI | Authenticated Recipient | `controllers/invites.controller.ts` |
| `GET` | `/api/projects/:projectId/members` | List project members and roles | Yes | Web / CLI | Project Member | `controllers/invites.controller.ts` |
| `PATCH` | `/api/projects/:projectId/members/:userId`| Update member role | Yes | Web / CLI | OWNER / ADMIN | `controllers/invites.controller.ts` |
| `DELETE`| `/api/projects/:projectId/members/:userId`| Remove member from project | Yes | Web / CLI | OWNER / ADMIN | `controllers/invites.controller.ts` |
| `GET` | `/api/projects/:projectId/tokens` | List CI/CD Service Tokens | Yes | Web / CLI | OWNER / ADMIN | `controllers/tokens.controller.ts` |
| `POST` | `/api/projects/:projectId/tokens` | Generate CI/CD Service Token | Yes | Web / CLI | OWNER / ADMIN | `controllers/tokens.controller.ts` |
| `DELETE`| `/api/projects/:projectId/tokens/:tokenId`| Revoke CI/CD Service Token | Yes | Web / CLI | OWNER / ADMIN | `controllers/tokens.controller.ts` |
| `GET` | `/health` / `/healthz` | System health check | No | None | Public | `server.ts` |
| `GET` | `/readyz` | PostgreSQL readiness check (`SELECT 1`)| No | None | Public | `server.ts` |

---

## 11. AUTHENTICATION & AUTHORIZATION FLOW

### 11.1 Token Models & Token Types
The system uses three distinct token mechanisms:
1. **Web Access Token:** Short-lived JWT (`expiresIn: '15m'`). Payload includes `{ userId, tokenType: 'web', sessionId }`. Bound to a `WebSession` record in the database.
2. **CLI Device Access Token:** Long-lived JWT (`tokenType: 'cli'`). Payload includes `{ userId, tokenType: 'cli', deviceId }`. Bound to a `CliDevice` record. Immediately revokable in database.
3. **Service Token (Machine-to-Machine CI/CD):** Cryptographically random string with prefix `cloak_svc_` (`tokenHash` stored as SHA-256 in DB). Valid for a maximum of 90 days. Scoped strictly to one project and one environment. Allowed **only** on `POST /api/sync/pull`.

### 11.2 Role-Based Access Control (RBAC) Matrix

| Permission / Action | OWNER | ADMIN | DEVELOPER | VIEWER | Service Token |
|---|:---:|:---:|:---:|:---:|:---:|
| **Delete Project** | Yes | No | No | No | No |
| **Rename Project / Slug** | Yes | No | No | No | No |
| **Manage Environments** | Yes | Yes | No | No | No |
| **Manage Team & Invites** | Yes | Yes | No | No | No |
| **Manage Service Tokens** | Yes | Yes | No | No | No |
| **Read Secret Metadata** | Yes | Yes | Yes | Yes | No |
| **Write Secrets (Non-Protected)**| Yes | Yes | Yes | No | No |
| **Write Secrets (Protected Env)**| Yes | Yes | Grant Required | No | No |
| **Read Plaintext (Non-Protected)**| Yes | Yes | Yes | No | Yes (Scoped) |
| **Read Plaintext (Protected Env)**| Yes | Yes | Grant Required | No | Yes (Scoped) |
| **View Audit Trail** | Yes | Yes | Yes (Project) | Yes (Project) | No |

---

## 12. ENCRYPTION & SECURITY ARCHITECTURE

### 12.1 Cryptographic Primitives & Specifications
- **Symmetric Cipher:** AES-256-GCM (`node:crypto` cipher `aes-256-gcm`).
- **Data Key Length:** 256 bits (32 bytes).
- **Initialization Vector (Nonce):** 96 bits (12 bytes), generated via `crypto.randomBytes(12)` per encryption. **A nonce is never reused with the same key.**
- **Authentication Tag:** 128 bits (16 bytes) generated by GCM mode.
- **Master Key Length:** 256 bits (64 hex characters), provided via `MASTER_KEK` or `MASTER_KEKS` key ring.

### 12.2 Two-Tier Envelope Encryption Hierarchy

```mermaid
flowchart TD
    subgraph Tier1["Tier 1: Master Key Encryption Key (KEK)"]
        MK["MASTER_KEK / MASTER_KEKS<br/>(256-bit Hex in process.env)"]
    end

    subgraph Tier2["Tier 2: Project Data Encryption Key (DEK)"]
        WrapOp["AES-256-GCM Wrap / Unwrap<br/>AAD: projectId|kekVersion"]
        WrappedDEK["Project.wrappedDek<br/>(Stored in PostgreSQL Project row)"]
        PlainDEK["Project DEK in Memory<br/>(Buffer 32 bytes — zeroed after use)"]
    end

    subgraph Tier3["Tier 3: Secret Version Encryption"]
        SecOp["AES-256-GCM Encrypt / Decrypt<br/>AAD: projectId|environmentId|secretId|key|version"]
        CiphertextRow["SecretVersion Row<br/>• ciphertext (base64)<br/>• nonce (12B base64)<br/>• authTag (16B base64)<br/>• aad (stored for audit)"]
    end

    MK --> WrapOp
    WrapOp <--> WrappedDEK
    WrapOp <--> PlainDEK
    PlainDEK --> SecOp
    SecOp <--> CiphertextRow
```

### 12.3 Additional Authenticated Data (AAD) Construction
AAD cryptographically binds ciphertext to database context:
1. **DEK Wrap AAD:**
   $$\text{AAD}_{\text{DEK}} = \text{Buffer.from}(\texttt{projectId} \parallel \texttt{"|"} \parallel \texttt{kekVersion})$$
   *Security Effect:* A wrapped DEK copied from Project A to Project B cannot be unwrapped in Project B.
2. **Secret Value AAD:**
   $$\text{AAD}_{\text{Secret}} = \text{Buffer.from}(\texttt{projectId} \parallel \texttt{"|"} \parallel \texttt{environmentId} \parallel \texttt{"|"} \parallel \texttt{secretId} \parallel \texttt{"|"} \parallel \texttt{key} \parallel \texttt{"|"} \parallel \texttt{version})$$
   *Security Effect:* A ciphertext moved to a different environment, different secret key, or rolled back to an old version fails authentication (`Unsupported state or unable to authenticate data`) and will not decrypt.

### 12.4 In-Memory Zeroization
In `apps/api/src/controllers/sync.controller.ts` and `secrets.controller.ts`, every function handling plaintext DEKs wraps operations in a `try ... finally` block:
```typescript
const dek = await getOrCreateDek(projectId);
try {
  // Encrypt or Decrypt operations
} finally {
  dek.fill(0); // Overwrite buffer bytes with zeroes immediately
}
```

### 12.5 Fail-Closed Transactional Audit Logging & Hash Chaining
Audit entries implement cryptographic hash chaining:
1. **Serialization:** Handled via PostgreSQL advisory transaction lock: `SELECT pg_advisory_xact_lock(hashtext(chainScope))`. This prevents race conditions and chain forking during concurrent requests.
2. **Hash Computation:**
   $$\text{rowHash} = \text{HMAC-SHA256}_{K}(\text{prevHash} \parallel \text{chainScope} \parallel \text{actorRef} \parallel \text{timestamp} \parallel \text{action} \parallel \text{resourceType} \parallel \text{resourceId} \parallel \text{resourceKey} \parallel \text{truncatedIp} \parallel \text{userAgent} \parallel \text{metadataHash})$$
   where $K$ is `AUDIT_HMAC_KEY` (or `MASTER_KEK`).
3. **Fail-Closed Guarantee:** In `/reveal` and `/sync/pull`, the audit record is written inside a transaction **before** decryption occurs. If the database write fails, the request immediately terminates with HTTP 500 without returning secrets.

---

## 13. DATABASE ARCHITECTURE & ENTITY-RELATIONSHIP (ER) DIAGRAM

```mermaid
erDiagram
    User ||--o{ Project : "owns (ProjectOwner)"
    User ||--o{ ProjectMember : "memberships"
    User ||--o{ RefreshToken : "tokens"
    User ||--o{ WebSession : "sessions"
    User ||--o{ DeviceCode : "requestedCodes"
    User ||--o{ ServiceToken : "createdServiceTokens"
    User ||--o{ Invite : "invitesSent"
    User ||--o{ Invite : "invitesAccepted"

    Project ||--o{ Environment : "contains"
    Project ||--o{ ProjectMember : "hasMembers"
    Project ||--o{ ServiceToken : "scopedTokens"
    Project ||--o{ Invite : "projectInvites"

    ProjectMember ||--o{ EnvironmentMemberGrant : "hasGrants"

    Environment ||--o{ Secret : "contains"
    Environment ||--o{ ServiceToken : "scopedTo"
    Environment ||--o{ EnvironmentMemberGrant : "grantedTo"

    Secret ||--o{ SecretVersion : "historicalVersions"

    DeviceCode ||--o| CliDevice : "DeviceCodeToCliDevice"

    User {
        string id PK
        string email UK
        string username UK
        datetime usernameChangedAt
        string passwordHash
        boolean emailVerified
        string emailVerifyToken UK
        datetime emailVerifyExpires
        string totpSecret
        boolean totpEnabled
        string[] recoveryCodes
        int failedLoginAttempts
        datetime lockedUntil
        string actorRef UK
        datetime createdAt
        datetime updatedAt
    }

    RefreshToken {
        string id PK
        string tokenHash UK
        string userId FK
        string familyId
        boolean used
        string tokenType
        datetime expiresAt
        datetime createdAt
    }

    WebSession {
        string id PK
        string userId FK
        string sessionToken UK
        string ipAddress
        string userAgent
        datetime lastUsedAt
        datetime expiresAt
        datetime createdAt
    }

    DeviceCode {
        string id PK
        string deviceCodeHash UK
        string userCode UK
        string userId FK
        boolean approved
        int badAttempts
        boolean burned
        datetime expiresAt
        string requestIp
        string requestDevice
        string requestOs
        datetime stepUpVerifiedAt
        string stepUpType
        datetime lastPolledAt
        datetime createdAt
    }

    CliDevice {
        string id PK
        string userId FK
        string name
        string deviceCodeId UK,FK
        string tokenHash UK
        string familyId
        datetime lastUsedAt
        string lastIp
        boolean revoked
        datetime createdAt
    }

    ServiceToken {
        string id PK
        string name
        string tokenHash UK
        string userId FK
        string projectId FK
        string environmentId FK
        string[] scopes
        datetime expiresAt
        datetime lastUsedAt
        string lastIp
        boolean revoked
        datetime createdAt
    }

    Project {
        string id PK
        string name
        string slug UK
        string ownerId FK
        string wrappedDek
        string kekVersion
        datetime createdAt
        datetime updatedAt
    }

    ProjectMember {
        string id PK
        string projectId FK
        string userId FK
        string role
        datetime createdAt
    }

    Invite {
        string id PK
        string projectId FK
        string email
        string role
        string[] environmentIds
        string tokenHash UK
        string invitedById FK
        string status
        datetime expiresAt
        datetime acceptedAt
        string acceptedById FK
        datetime createdAt
        datetime updatedAt
    }

    Environment {
        string id PK
        string projectId FK
        string name
        boolean protected
    }

    EnvironmentMemberGrant {
        string id PK
        string memberId FK
        string environmentId FK
        boolean canPull
        datetime grantedAt
        string grantedById
    }

    Secret {
        string id PK
        string environmentId FK
        string key
        datetime deletedAt
        string createdById
        string updatedById
        datetime createdAt
        datetime updatedAt
    }

    SecretVersion {
        string id PK
        string secretId FK
        int version
        string ciphertext
        string nonce
        string authTag
        string aad
        string kekVersion
        string createdById
        datetime createdAt
    }

    AuditLog {
        string id PK
        string userId
        string actorRef
        string chainScope
        int hashVersion
        string keyVersion
        string action
        string resourceType
        string resourceId
        string resourceKey
        string projectId
        string environmentId
        string ipAddress
        string userAgent
        string metadata
        string prevHash
        string rowHash
        datetime createdAt
    }
```

---

## 14. COMPLETE DATA-FLOW DIAGRAMS

### 14.1 OAuth 2.0 Device Code Authorization Flow (`cloak-env auth login`)

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant CLI as Terminal (cloak-env)
    participant API as Backend (/oauth)
    participant DB as PostgreSQL
    participant Browser as Web Browser (/login/device)

    Dev->>CLI: cloak-env auth login
    CLI->>API: POST /oauth/device/code
    API->>DB: INSERT INTO DeviceCode (deviceCodeHash, userCode, expiresAt)
    API-->>CLI: { device_code, user_code: "ABCD-EFGH", verification_uri }
    
    CLI->>Dev: Print code "ABCD-EFGH" and launch browser
    CLI->>Browser: Open https://host/login/device

    loop Every 5 seconds (RFC 8628 Polling)
        CLI->>API: POST /oauth/device/token { device_code }
        API->>DB: SELECT FROM DeviceCode WHERE deviceCodeHash
        API-->>CLI: 202 Accepted { status: "pending" }
    end

    Dev->>Browser: Enter code "ABCD-EFGH" + Password
    Browser->>API: POST /oauth/device/approve { userCode, password }
    API->>API: Verify Password via Argon2 (Step-up auth)
    API->>DB: UPDATE DeviceCode SET approved=true, userId=user.id
    API-->>Browser: 200 OK { status: "approved" }

    CLI->>API: POST /oauth/device/token { device_code }
    API->>DB: UPDATE DeviceCode SET burned=true WHERE burned=false
    API->>DB: INSERT INTO RefreshToken & CliDevice
    API->>DB: INSERT INTO AuditLog ("CLI_LOGIN_COMPLETED")
    API-->>CLI: 200 OK { access_token (JWT), refresh_token }
    CLI->>CLI: Store tokens in OS Keychain (Keytar / credentials file)
    CLI->>Dev: ✓ Authentication successful. Logged in as user.
```

### 14.2 Secret Push Synchronization Flow (`cloak-env push`)

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant CLI as Terminal (cloak-env)
    participant API as Backend (/api/sync)
    participant KEK as Crypto Engine (KEK/DEK)
    participant DB as PostgreSQL

    Dev->>CLI: cloak-env push --env production
    CLI->>CLI: Read local .env & resolve project from .cloak-env/config.json
    CLI->>API: POST /api/sync/pull (fetch current vault revision)
    API-->>CLI: { secrets, revision: "12.34" }
    CLI->>CLI: Check conflict (local revision vs remote revision)
    
    CLI->>API: POST /api/sync/push (dry-run diff calculation)
    API-->>CLI: { diff: [{ key: "DATABASE_URL", status: "changed" }] }
    CLI->>Dev: Display colorized diff preview
    
    CLI->>Dev: Prompt: Type 'production' to confirm
    Dev->>CLI: "production"
    CLI->>Dev: Prompt: Enter account password (Step-up auth)
    Dev->>CLI: ********
    CLI->>API: POST /api/auth/verify-password { password }
    API-->>CLI: 200 OK { ok: true }

    CLI->>API: POST /api/sync/push { environmentId, secrets, prune: false }
    API->>DB: SELECT wrappedDek FROM Project
    API->>KEK: unwrapDek(wrappedDek, projectId, kekVersion)
    KEK-->>API: Buffer(DEK) [32 bytes]
    
    loop For Each Changed Secret
        API->>KEK: encryptValue(dek, value, AAD(proj|env|sec|key|ver))
        KEK-->>API: { ciphertext, nonce, authTag, aad }
        API->>DB: INSERT INTO SecretVersion & UPDATE Secret
    end

    API->>KEK: dek.fill(0) (Memory Zeroization)
    API->>DB: Transactional INSERT INTO AuditLog ("SYNC_PUSH")
    API-->>CLI: 200 OK { diff, revision: "12.35" }
    CLI->>CLI: Update .cloak-env/config.json with new revision
    CLI->>Dev: ✓ Secrets synchronized successfully.
```

### 14.3 Secret Injection Runtime Flow (`cloak-env run`)

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant CLI as Terminal (cloak-env)
    participant API as Backend (/api/sync/pull)
    participant DB as PostgreSQL
    participant Proc as Spawner (Node child_process)

    Dev->>CLI: cloak-env run -- npm run dev
    CLI->>CLI: Read .cloak-env/config.json & OS Keychain Bearer Token
    CLI->>API: POST /api/sync/pull { environmentId }
    API->>API: Enforce RBAC / Service Token Scope
    API->>DB: Write Transactional AuditLog ("SYNC_PULL", keyCount)
    Note over API,DB: If Audit write fails -> HTTP 500 (Fail-closed)
    
    API->>DB: SELECT Secret & SecretVersion (ciphertexts)
    API->>API: unwrapDek() -> decryptValue() with derived AAD
    API->>API: dek.fill(0)
    API-->>CLI: 200 OK { secrets: { DB_HOST: "10.0.0.1", DB_PASS: "secret" } }
    
    CLI->>Proc: spawn("npm", ["run", "dev"], { env: { ...process.env, ...secrets } })
    Note over CLI,Proc: Secrets exist in RAM only. Zero disk write.
    Proc->>Dev: Process starts running with injected environment
```

---

## 15. REAL-WORLD DEVELOPER USAGE TUTORIAL

This practical tutorial walks through setting up and using CLOAK-ENV from scratch using a sample application called `my-app`.

### Step 1: Install the CLI
Install the binary globally using npm:
```bash
npm install -g cloak-env
```
Verify the installation:
```bash
cloak-env --version
# Output: 1.0.0
```

### Step 2: Authenticate with the Cloud Vault
Authenticate your terminal using the browser-based device-code flow:
```bash
cloak-env auth login
```
Terminal output:
```text
CLOAK-ENV Authentication

First, copy your one-time code:

   7F2K-9QMB 

Opening:
  https://cloak-env.onrender.com/login/device

Waiting for authentication...
```
1. The browser opens automatically to the device authorization page.
2. Enter the code `7F2K-9QMB`.
3. Enter your account password to confirm step-up authorization.
4. Return to your terminal:
```text
  ✓ Account password verified
  ✓ Authentication successful.

Logged in as alex@example.com
```

### Step 3: Initialize and Link the Project
Navigate to your application directory:
```bash
cd my-app
```
Link your local directory to a vault:
```bash
cloak-env init
```
Interactive terminal output:
```text
Available projects:

  1) E-Commerce API (ecommerce-api)
  2) My Application (my-app)

Select project number (or paste URL / type slug / ID): 2

Available environments:

  1) development (0 secrets)
  2) staging (0 secrets)
  3) production [protected] (0 secrets)

Select environment number: 1

✓ Linked to My Application / development
  Config saved to .cloak-env/config.json
```
The CLI automatically inspects `.gitignore` and warns you if `.env` or `.cloak-env` are unignored.

### Step 4: Push Local Secrets to the Vault
Assume you have an existing local `.env` file:
```bash
cat <<EOF > .env
DATABASE_URL=postgresql://user:secret@localhost:5432/mydb
STRIPE_SECRET_KEY=sk_test_1234567890abcdef
PORT=8080
EOF
```
Push these secrets to your `development` environment:
```bash
cloak-env push
```
Terminal output:
```text
Comparing .env against vault (My Application / development)...

  + DATABASE_URL                   (new)
  + STRIPE_SECRET_KEY              (new)
  + PORT                           (new)

Push 3 change(s) in My Application [development]? [Y/n] y
  ✓ Account password verified

  ✓ DATABASE_URL
  ✓ STRIPE_SECRET_KEY
  ✓ PORT

3 secret(s) synchronized.
```

### Step 5: Onboarding a Teammate
When another team member clones the repository:
```bash
git clone git@github.com:my-org/my-app.git
cd my-app
```
The repository contains `.cloak-env/config.json` (linked to `my-app` / `development`), but **no `.env` file**.
The teammate authenticates and runs:
```bash
cloak-env auth login
cloak-env pull
```
Terminal output:
```text
Fetching secrets...

Vault (My Application / development) vs local .env:

  + DATABASE_URL                   (new from vault)
  + STRIPE_SECRET_KEY              (new from vault)
  + PORT                           (new from vault)

Write 3 secrets to .env? [Y/n] y

✓ .env written (3 secrets, backed up to .env.bak)
```

### Step 6: Running the Application Without Plaintext Disk Files
Instead of writing secrets to disk, developers can inject secrets directly into application memory:
```bash
rm .env  # Delete local plaintext file completely
cloak-env run -- npm run dev
```
Terminal output:
```text
Fetching secrets...
[my-app] Server running on port 8080
[my-app] Connected to database: postgresql://user:secret@localhost:5432/mydb
```
No `.env` file exists on disk. Secrets exist only inside the running Node.js process memory.

---

## 16. FRONTEND-TO-BACKEND COMMUNICATION

All frontend network calls originate in `apps/kekkai-web/app/actions.ts` via Server Actions:

| Frontend UI Action | Server Action Function | HTTP Method | Target Backend API Route |
|---|---|---|---|
| User Login | `login(formData)` | `POST` | `/api/auth/login` |
| User Registration | `registerUser(formData)` | `POST` | `/api/auth/register` |
| User Logout | `logout()` | `POST` | `/api/auth/logout` |
| Update Profile | `updateProfile(username)` | `PATCH` | `/api/auth/profile` |
| Change Password | `changePassword(curr, new)` | `POST` | `/api/auth/change-password` |
| Load Vaults Grid | `getProjects()` | `GET` | `/api/projects` |
| Create Vault | `createProject(payload)` | `POST` | `/api/projects` |
| Load Project Details | `getProject(projectId)` | `GET` | `/api/projects/:projectId` |
| Rename Project | `updateProject(projectId, data)`| `PATCH` | `/api/projects/:projectId` |
| Delete Project | `deleteProject(projectId)` | `DELETE` | `/api/projects/:projectId` |
| List Environments | `getEnvironments(projectId)` | `GET` | `/api/projects/:projectId/environments` |
| Create Environment | `createEnvironment(id, name)` | `POST` | `/api/projects/:projectId/environments` |
| Update Environment | `updateEnvironment(pId, eId, d)`| `PATCH` | `/api/projects/:projectId/environments/:envId` |
| Delete Environment | `deleteEnvironment(pId, eId)` | `DELETE` | `/api/projects/:projectId/environments/:envId` |
| Clone Environment | `cloneEnvironment(pId, eId, d)` | `POST` | `/api/projects/:projectId/environments/:envId/clone` |
| Load Secrets Table | `getSecretsMetadata(pId, eId)` | `GET` | `/api/projects/:projectId/environments/:envId/secrets` |
| Load Secret History | `getSecretHistory(pId, eId, sId)`| `GET` | `/api/projects/:projectId/environments/:envId/secrets/:secretId/history` |
| Approve Device Code | `approveDeviceCode(code, pass)` | `POST` | `/api/auth/device/approve` |
| View Sessions & Devices | `getSessions()` | `GET` | `/api/sessions` |
| Revoke Web Session | `revokeWebSession(sessionId)` | `DELETE` | `/api/sessions/web/:sessionId` |
| Revoke CLI Device | `revokeCliDevice(deviceId)` | `DELETE` | `/api/sessions/cli/:deviceId` |
| List Service Tokens | `getServiceTokens(projectId)` | `GET` | `/api/projects/:projectId/tokens` |
| Create Service Token | `createServiceToken(...)` | `POST` | `/api/projects/:projectId/tokens` |
| Revoke Service Token | `revokeServiceToken(pId, tId)` | `DELETE` | `/api/projects/:projectId/tokens/:tokenId` |
| List Team Members | `getProjectMembers(projectId)` | `GET` | `/api/projects/:projectId/members` |
| Update Member Role | `updateProjectMemberRole(...)` | `PATCH` | `/api/projects/:projectId/members/:userId` |
| Remove Member | `removeProjectMember(pId, uId)` | `DELETE` | `/api/projects/:projectId/members/:userId` |
| Send Team Invite | `createProjectInvite(...)` | `POST` | `/api/projects/:projectId/invites` |
| Accept Invite | `acceptInvite(token)` | `POST` | `/api/invites/:token/accept` |
| Load Audit Logs | `getAuditLogs(pId, page, lim)` | `GET` | `/api/audit` |

---

## 17. CLI-TO-BACKEND COMMUNICATION

All CLI commands call backend APIs via the internal `apiFetch()` helper:

| CLI Command | Internal Function | HTTP Method | Target API Endpoint | Backend Controller | Database Operations |
|---|---|---|---|---|---|
| `auth login` | `runAuthLogin()` | `POST` | `/oauth/device/code` | `auth.controller.ts` | Creates `DeviceCode` |
| `auth login` (poll) | `runAuthLogin()` | `POST` | `/oauth/device/token` | `auth.controller.ts` | Burns code, creates `CliDevice` & `RefreshToken` |
| `auth status` | `runAuthStatus()` | `GET` | `/api/auth/me` | `auth.controller.ts` | Reads `User` record |
| `auth logout` | `runAuthLogout()` | `POST` | `/api/auth/logout` | `auth.controller.ts` | Marks `RefreshToken` & `CliDevice` revoked |
| `auth devices` | `runAuthDevices()` | `GET` | `/api/sessions` | `sessions.controller.ts` | Reads `CliDevice` rows |
| `auth revoke <id>` | `runAuthRevoke()` | `DELETE` | `/api/sessions/devices/:id` | `sessions.controller.ts` | Marks `CliDevice` revoked |
| `init` / `link` | `init action` | `GET` | `/api/projects/:id/check-access` | `projects.controller.ts` | Checks `ProjectMember` & `Invite` |
| `push` | `push action` | `POST` | `/api/sync/push` | `sync.controller.ts` | Unwraps DEK, encrypts secrets, inserts `SecretVersion` rows |
| `pull` / `run` | `pull action` | `POST` | `/api/sync/pull` | `sync.controller.ts` | Unwraps DEK, decrypts values, logs audit row |
| `get <key>` | `get action` | `GET` | `.../secrets/:id/reveal` | `secrets.controller.ts` | Decrypts single secret, logs audit row |
| `set <key>` | `set action` | `POST` | `.../secrets` | `secrets.controller.ts` | Upserts `Secret` & creates new `SecretVersion` |
| `unset <key>` | `unset action` | `DELETE` | `.../secrets/:id` | `secrets.controller.ts` | Sets `deletedAt = now()` |
| `restore <key>` | `restore action` | `POST` | `.../secrets/:key/restore` | `secrets.controller.ts` | Sets `deletedAt = null` |
| `history <key>` | `history action` | `GET` | `.../secrets/:id/history` | `secrets.controller.ts` | Reads `SecretVersion` metadata |
| `rollback <key>` | `rollback action`| `POST` | `.../secrets/:id/rollback` | `secrets.controller.ts` | Decrypts target version, creates new version |
| `env clone` | `env clone action`| `POST` | `.../environments/:id/clone` | `environments.controller.ts` | Decrypts source secrets, re-encrypts in target |

---

## 18. ERROR HANDLING & EDGE CASES

| Scenario / Edge Case | How It Is Handled In Source Code | Source File Reference |
|---|---|---|
| **Expired Access Token (CLI)** | `apiFetch()` catches HTTP 401 and automatically calls `/oauth/token/refresh` with stored refresh token, updates config, and retries the request once. | `packages/cli/src/index.ts:272-302` |
| **Refresh Token Reuse (Theft)** | Server detects `used === true` on refresh token; revokes the entire `familyId` immediately and returns 401. | `apps/api/src/controllers/auth.controller.ts:242-260` |
| **Tampered Ciphertext** | GCM authentication tag verification fails; Node.js crypto throws. Decryption halts and returns 500. Plaintext is never emitted. | `apps/api/src/crypto/envelope.ts:94-98` |
| **Ciphertext Row Transplant** | Ciphertext moved to another row fails AAD verification (`projectId|envId|secretId|key|version`). Decryption fails. | `apps/api/src/crypto/envelope.ts:82-98` |
| **Audit Logging Failure** | `/reveal` and `/sync/pull` execute audit writes **before** decrypting. If the audit transaction throws, HTTP 500 is returned and secrets are not decrypted. | `apps/api/src/controllers/sync.controller.ts:278-290` |
| **Account Brute-Force** | Tracks `failedLoginAttempts`. After 5 failures, locks account for 15 minutes (`lockedUntil`). Constant-time password verification prevents timing enumeration. | `apps/api/src/controllers/auth.controller.ts:164-184` |
| **Device Code Brute-Force** | Limits bad user-code attempts to 5 (`badAttempts >= 5`); permanently burns code (`burned = true`). | `apps/api/src/controllers/auth.controller.ts:515-520` |
| **Device Code Polling Race** | Uses atomic DB guard (`updateMany WHERE id = id AND burned = false`). If count is 0, duplicate issuance is blocked. | `apps/api/src/controllers/auth.controller.ts:415-423` |
| **Protected Environment Push** | Rejects push unless user interactively confirms by typing environment name (or passes `--confirm-env`) and completes password verification. | `packages/cli/src/index.ts:509-538`, `1241-1263` |
| **Un-ignored `.env` in Git** | CLI verifies `.gitignore` before writing files or completing `init`. Emits visible warning banner if unignored. | `packages/cli/src/index.ts:307-323` |
| **Vault Revision Conflict** | CLI `push` pulls latest revision. If local revision does not match remote revision, push aborts unless `--force` is passed. | `packages/cli/src/index.ts:1178-1191` |

---

## 19. LOCAL DEVELOPMENT SETUP

### Prerequisites
- Node.js >= 18.0.0
- npm >= 9.0.0
- Docker Desktop (for PostgreSQL 15 & Redis 7)

### Step-by-Step Setup Instructions

```bash
# 1. Clone the repository
git clone <repo-url>
cd Kekkai

# 2. Install monorepo dependencies across all workspaces
npm install

# 3. Start local PostgreSQL and Redis containers
docker-compose up -d

# 4. Configure Backend Environment
# Create apps/api/.env with:
# DATABASE_URL="postgresql://postgres:password@localhost:5432/cloak-env?schema=public"
# JWT_SECRET="your-super-secret-jwt-signing-key-min-32-chars"
# MASTER_KEK="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
# REDIS_URL="redis://localhost:6379"
# PORT=4000
# NODE_ENV=development
# FRONTEND_URL="http://localhost:3000"

# 5. Run Prisma database migrations & client generation
npx prisma generate
npx prisma db push

# 6. Build packages (shared library and CLI binary)
npm run build -w cloak-env-shared
npm run build -w cloak-env

# 7. Start both Backend API and Web Dashboard concurrently
npm run dev
```

The services will become available at:
- **Web Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:4000`
- **API Health Check:** `http://localhost:4000/health`

---

## 20. PRODUCTION DEPLOYMENT

### Production Architecture (PaaS / Docker)
- **Frontend (`apps/kekkai-web`):** Next.js App Router deployed in `standalone` output mode (`next.config.ts: output: 'standalone'`). Runs on Node.js.
- **Backend (`apps/api`):** Deployed on Render, Railway, or AWS ECS as a containerized Node.js service using `apps/api/Dockerfile`.
- **Database:** Managed PostgreSQL (e.g. Neon Serverless Postgres). Pooled connection string passed to `DATABASE_URL`.
- **Cache:** Upstash Serverless Redis or managed Redis cluster passed to `REDIS_URL`.
- **Trust Proxy Configuration:** Because the API runs behind a reverse proxy/CDN, `app.set('trust proxy', 1)` is active in production to ensure accurate client IP detection for rate limiting and audit logging.

### Required Production Environment Variables
| Variable Name | Component | Description |
|---|---|---|
| `DATABASE_URL` | Backend API | PostgreSQL connection string with SSL enabled |
| `JWT_SECRET` | Backend API | Cryptographic secret for signing access tokens (min 32 characters) |
| `MASTER_KEK` | Backend API | 64-hex-character AES-256 master key for wrapping project DEKs |
| `MASTER_KEKS` | Backend API | Optional JSON key ring for multi-version KEK rotation |
| `ACTIVE_KEK_VERSION`| Backend API | Active KEK version identifier (default: `v1`) |
| `AUDIT_HMAC_KEY` | Backend API | Secret key used for calculating HMAC-SHA256 audit row hashes |
| `REDIS_URL` | Backend API | Connection string to Redis instance for distributed rate limiting |
| `FRONTEND_URL` | Backend API | Canonical URL of the Next.js web dashboard (used in OAuth links) |
| `ALLOWED_ORIGINS` | Backend API | Comma-separated list of allowed CORS browser origins |
| `NODE_ENV` | Both | Set to `production` |
| `API_URL` | Frontend | URL of backend API for server-side Server Action fetches |

---

## 21. IMPORTANT SOURCE-FILE INDEX

| File Path | Primary Responsibility | Key Functions / Classes | Connected Components |
|---|---|---|---|
| `apps/api/src/server.ts` | API entry point, boot validation, route mounting | `EnvSchema`, `gracefulShutdown()` | Mounts all API routes, initializes DB connection |
| `apps/api/src/crypto/kek.ts` | KEK key ring provider & DEK wrapping | `wrapDek()`, `unwrapDek()`, `EnvKmsProvider` | Used by `sync.controller.ts`, `secrets.controller.ts` |
| `apps/api/src/crypto/envelope.ts` | AES-256-GCM envelope encryption with derived AAD | `encryptValue()`, `decryptValue()`, `buildSecretAad()`| Core encryption engine for secret payloads |
| `apps/api/src/auth/tokens.ts` | JWT generation & opaque token hashing | `generateAccessToken()`, `generateOpaqueRefreshToken()`| Used by `auth.controller.ts`, `auth.ts` middleware |
| `apps/api/src/middleware/auth.ts` | Authentication middleware & CLI token gating | `requireAuth()`, `requireCliToken()`, `handleServiceToken()`| Intercepts all protected API routes |
| `apps/api/src/middleware/rbac.ts` | Role hierarchy & protected environment checks | `canAccessEnvironmentSecrets()`, `getProjectMembership()`| Enforces access rules in controllers |
| `apps/api/src/middleware/audit.ts` | HMAC-SHA256 chained audit logger | `writeAuditLogTransactional()`, `computeAuditRowHash()`| Invoked during secret access and mutations |
| `apps/api/src/controllers/sync.controller.ts` | CLI bulk push and pull operations | `syncPush()`, `syncPull()` | Invoked by `cloak-env push`, `pull`, `run` |
| `apps/api/src/controllers/secrets.controller.ts` | Single secret reveal, upsert, history, rollback | `revealSecret()`, `upsertSecret()`, `rollbackSecret()` | Invoked by `cloak-env get`, `set`, `rollback` |
| `apps/api/src/controllers/auth.controller.ts` | Login, register, RFC 8628 Device Code engine | `deviceCodeInitiate()`, `deviceCodePoll()`, `deviceCodeApprove()`| Powers web login and CLI authentication |
| `apps/kekkai-web/app/actions.ts` | Next.js Server Actions acting as frontend API client | `login()`, `createProject()`, `getSecretsMetadata()` | Bridges web UI to backend API |
| `packages/cli/src/index.ts` | Complete Commander CLI application | `runAuthLogin()`, `compareSecrets()`, `apiFetch()` | Executable CLI binary (`cloak-env` / `kekkai`) |
| `packages/cli/src/credentials.ts` | Secure token storage in OS keychain / file | `storeAccessToken()`, `getAccessToken()`, `getKeytar()`| Manages local token persistence |
| `packages/shared/src/index.ts` | Shared domain contracts & Zod schemas | `UserSchema`, `ProjectSchema`, `SecretMetadataSchema`| Shared between API, CLI, and Web apps |

---

## 22. IMPLEMENTED VS. INCOMPLETE FEATURES (TECHNICAL AUDIT)

### 1. Fully Implemented Features
- **AES-256-GCM Envelope Encryption:** Project DEKs wrapped with Master KEK (`kek.ts`, `envelope.ts`).
- **Derived AAD Cryptographic Binding:** Every secret ciphertext is bound to `projectId|environmentId|secretId|key|version` (`envelope.ts`).
- **RFC 8628 Device-Code Flow:** Headless CLI login with browser-based step-up approval (`auth.controller.ts`, `login/device/page.tsx`).
- **CLI In-Memory Secret Injection (`cloak-env run`):** Spawns child process with secrets injected into RAM; zero disk footprint.
- **Fail-Closed Transactional Audit Chaining:** Secret reveals are audited before decryption; HMAC-SHA256 hash chaining with `pg_advisory_xact_lock` (`audit.ts`).
- **OS Keychain Credential Storage:** Keytar integration with fallback to `0600` / `icacls`-restricted file (`credentials.ts`).
- **Protected Environment Controls:** DEVELOPER role restricted on protected environments without explicit grant (`rbac.ts`).
- **Console Log Redaction:** In-process regex scrubbing of tokens and base64 strings (`redactLogger.ts`).
- **Service Tokens for CI/CD:** Read-only, environment-scoped tokens with maximum 90-day expiry (`tokens.controller.ts`).
- **Secret Versioning & Rollback:** Historical secret versions preserved and restorable (`secrets.controller.ts`).

### 2. Partially Implemented Features
- **Email Verification Gating:** `register` creates verification tokens, and `GET /api/auth/verify-email` verifies them, but `createProject` in `projects.controller.ts` does not check `user.emailVerified`. Unverified users can create projects.
- **Service Token Scopes:** `ServiceToken` schema defines `scopes: String[]` and `tokens.controller.ts` supports `scopes: ['pull', 'push']`, but `auth.ts: handleServiceToken()` strictly restricts all service tokens to `POST /api/sync/pull`. Service tokens cannot push.
- **Mailer Dispatch:** In `services/mailer.ts`, outbound email transport is disabled. Team invites log verification links to `console.log` rather than dispatching via SMTP or Resend/SendGrid.

### 3. Planned / Documented But Not Implemented
- **Multi-Factor Authentication (TOTP / MFA):** `User` model contains `totpSecret`, `totpEnabled`, and `recoveryCodes`, but there are no endpoints for QR code generation, TOTP enrollment, or TOTP verification.
- **Audit Log Deletion Endpoint:** The frontend component `DeleteAuditLogsButton.tsx` and Server Action `deleteAuditLogs()` call `DELETE /api/audit`, but `apps/api/src/routes/audit.routes.ts` does not register a `DELETE` route, and `audit.controller.ts` has no deletion handler. Calling this action returns HTTP 404.

### 4. Broken / Mismatched Contracts
- **Frontend Environment Clone Schema Mismatch:** In `apps/kekkai-web/app/actions.ts`, `cloneEnvironment()` sends `{ name: targetName }`. However, `apps/api/src/controllers/environments.controller.ts` requires `{ targetEnvId: z.string().uuid() }`. Triggering environment cloning from the web UI fails validation. (The CLI command `cloak-env env clone` resolves the UUID first and works correctly.)

---

## 23. SECURITY & ARCHITECTURAL OBSERVATIONS

1. **True Zero-Plaintext UI:** The separation between the web control plane and the CLI data plane is strictly enforced. The web client has no capability to reveal secrets, which protects against XSS credential harvesting.
2. **Key Rotation Readiness:** The inclusion of `scripts/re-wrap-kek.ts` and the `MASTER_KEKS` key ring allows rotating master keys without re-encrypting underlying secret payloads.
3. **Audit Ledger Immutability:** Because `DELETE /api/audit` was omitted on the backend, the audit log remains an immutable append-only ledger, preserving compliance integrity.
4. **Step-Up Authentication on Sensitive Actions:** Requiring password confirmation for CLI login approval and protected environment pushes mitigates unauthorized access from unattended sessions.

---

## 24. GLOSSARY OF TECHNICAL TERMS

- **AAD (Additional Authenticated Data):** Plaintext context fed into an authenticated cipher (like AES-256-GCM) that is integrity-checked alongside the ciphertext without being encrypted itself.
- **DEK (Data Encryption Key):** A unique cryptographic key generated per project used to encrypt and decrypt that project's secret values.
- **KEK (Key Encryption Key):** A master encryption key managed outside the database used to wrap (encrypt) and unwrap Data Encryption Keys.
- **Envelope Encryption:** A two-tier key hierarchy where data is encrypted with a data key (DEK), and the data key is encrypted with a master key (KEK).
- **Fail-Closed:** A security principle where a system defaults to denying access or halting execution if an error, failure, or unexpected state occurs.
- **Hash Chaining:** A tamper-evident data structure where each entry contains a cryptographic hash of the previous entry, making historical modification mathematically detectable.
- **Step-Up Authentication:** Requiring a user who is already authenticated to re-enter their password or credential before executing a high-risk operation.
- **Tombstone:** A soft-deletion pattern where a record is flagged as deleted (`deletedAt`) to retain history and enable rollback without exposing the data to active queries.

