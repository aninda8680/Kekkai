# CLOAK-ENV (Kekkai) — System Design & Architecture Document

This document provides a concise, technically precise description of the system architecture, security invariants, component interactions, and data flows of the **CLOAK-ENV** secret management platform, based strictly on the verified codebase.

---

## 1. System Design

### 1.1 Purpose & Core Components
CLOAK-ENV is a zero-trust developer secret vault and environment synchronization platform. Its primary goal is to eliminate plaintext `.env` file sharing by storing secrets envelope-encrypted at rest and decrypting them exclusively inside authorized developer terminal processes or CI/CD pipelines.

The system is organized as an npm monorepo (`cloak-env-monorepo`) comprising four primary internal software packages and two external stateful dependencies:

- **Web Frontend (`apps/kekkai-web`):** Next.js 16 (App Router) + React 19 web application. Serves as a metadata-only control plane for project management, environment configuration, team role assignments, service token issuance, active session/device revocation, audit log inspection, and CLI device login approval.
- **Backend API (`apps/api`):** Node.js + Express + TypeScript REST API. Implements authentication, RFC 8628 OAuth device-code grant, RBAC, AES-256-GCM envelope encryption/decryption, fail-closed transactional audit logging with cryptographic hash chaining, and Redis-backed rate limiting.
- **CLI Binary (`packages/cli`):** Node.js command-line interface (`cloak-env`) built on Commander. Interacts with the backend to push/pull secrets, inject decrypted secrets into running processes in memory without disk writes (`cloak-env run`), perform drift detection, and securely store tokens in OS keychains.
- **Shared Library (`packages/shared`):** Shared TypeScript types and Zod schemas (`User`, `Project`, `Environment`, `SecretMetadata`, `Register`, `Login`, `AuthResponse`).
- **Database (PostgreSQL via Prisma ORM):** Persistent relational store for users, projects, environments, secret metadata, ciphertext versions, tokens, and audit trails.
- **Cache / Distributed Rate Limiter (Redis):** Distributed token-bucket rate limiter via `rate-limit-redis` (Upstash-compatible), falling back to in-memory limiting in local development.

---

### 1.2 System-Wide Security Invariants (Enforced by Construction)

1. **Web UI Zero-Plaintext Rule:**
   - The web frontend has **no capability** to reveal or receive decrypted secret values.
   - `apps/kekkai-web/app/actions.ts` contains no endpoints or fetch calls that request secret values.
   - At the API layer, all endpoints that return decrypted values (`/reveal`, `/api/sync/pull`, `/api/sync/push`) enforce the `requireCliToken` middleware. Web access tokens (`tokenType: 'web'`) are rejected with `403 Forbidden`.
2. **Two-Tier Envelope Encryption with Additional Authenticated Data (AAD):**
   - **Key Encryption Key (KEK):** A 256-bit master key (`MASTER_KEK`, 64 hex characters) stored as an environment variable outside the database.
   - **Data Encryption Key (DEK):** A unique 256-bit AES key generated per project. Wrapped with AES-256-GCM using `MASTER_KEK` and bound to `projectId|kekVersion` via AAD.
   - **Secret Ciphertexts:** Encrypted with the project DEK using AES-256-GCM (12-byte nonce, 16-byte authentication tag). Bound to context via AAD: `projectId|environmentId|secretId|key|version`. Any attempt to swap ciphertexts across rows or projects invalidates the GCM auth tag and aborts decryption.
3. **Fail-Closed Transactional Audit Logging:**
   - On secret retrieval (`/reveal`), the audit log entry is written **transactionally before** decryption occurs. If the audit database write fails, the request immediately terminates with `500 Internal Server Error`, and no plaintext is decrypted or returned.
   - Audit logs implement cryptographic hash chaining (`prevHash` + `rowHash = SHA256(prevHash|action|resourceKey|now)`), producing a tamper-evident audit ledger.
   - Secret values are **never** logged, printed, or saved into audit payloads.
4. **Console Redaction:**
   - An in-process logger interceptor (`installRedactingLogger()`) wraps `console.log`, `warn`, `error`, and `info` to strip Bearer tokens, base64 strings ≥32 characters, hex strings ≥40 characters, and JWT patterns before output reaches stdout/stderr.

---

## 2. Architecture Diagrams

### 2.1 High-Level Architecture

```text
 ┌────────────────────────────────┐         ┌────────────────────────────────┐
 │     Browser (Developer)        │         │      Terminal / CI Pipeline    │
 │     https://localhost:3000     │         │      cloak-env CLI / Agent     │
 └───────────────┬────────────────┘         └───────────────┬────────────────┘
                 │ HTTPS (Next.js Actions)                  │ HTTPS (CLI Bearer / Service Token)
                 ▼                                          │
 ┌────────────────────────────────┐                         │
 │     apps/kekkai-web            │                         │
 │  (Next.js App Router / SSR)    │                         │
 │  • Metadata-only views         │                         │
 │  • Device approval flow        │                         │
 └───────────────┬────────────────┘                         │
                 │ Server-to-Server API Calls               │
                 └───────────────────┐     ┌────────────────┘
                                     ▼     ▼
               ┌──────────────────────────────────────────────┐
               │              apps/api (Express)              │
               │ ──────────────────────────────────────────── │
               │ • Redacting Logger & Boot Zod Validator      │
               │ • Rate Limiter (Redis / Upstash / Memory)    │
               │ • Auth & OAuth RFC 8628 Device Flow Engine   │
               │ • RBAC & Protected Environment Gates         │
               │ • Envelope Encryption Engine (AES-256-GCM)   │
               │ • Fail-Closed Tamper-Evident Audit Service   │
               └──────────────┬────────────────┬──────────────┘
                              │                │
            Prisma ORM (Pool) │                │ Redis / Upstash (TCP)
                              ▼                ▼
               ┌─────────────────────┐  ┌─────────────────────┐
               │     PostgreSQL      │  │     Redis Cache     │
               │  (Local / Neon DB)  │  │  • Rate Limiting    │
               │  • Users & Keys     │  │  • Slotted Buckets  │
               │  • Wrapped DEKs     │  └─────────────────────┘
               │  • Ciphertexts & AAD│
               │  • Chained Audit Log│
               └─────────────────────┘
```

---

### 2.2 CLI Authentication Flow (RFC 8628 OAuth 2.0 Device Code Grant)

```text
 Terminal (CLI)                      Backend API (/oauth)                 Browser (/login/device)
       │                                       │                                     │
       │ 1. POST /oauth/device/code            │                                     │
       ├──────────────────────────────────────►│                                     │
       │    Returns: user_code (XXXX-XXXX),    │                                     │
       │    device_code, verification_uri      │                                     │
       │◄──────────────────────────────────────┤                                     │
       │                                       │                                     │
       │ 2. Opens browser automatically        │                                     │
       │    (or user navigates manually)       │                                     │
       ├───────────────────────────────────────┼────────────────────────────────────►│
       │                                       │                                     │
       │ 3. Loops POST /oauth/device/token     │                                     │
       │    (Interval: 5s, handles slow_down)  │                                     │
       ├──────────────────────────────────────►│                                     │
       │    Status: 202 "pending"              │                                     │
       │◄──────────────────────────────────────┤                                     │
       │                                       │ 4. User inputs user_code +          │
       │                                       │    step-up password validation      │
       │                                       │    POST /oauth/device/approve       │
       │                                       │◄────────────────────────────────────┤
       │                                       │    Status: 200 "approved"           │
       │                                       │────────────────────────────────────►│
       │ 5. Next poll iteration:               │                                     │
       │    POST /oauth/device/token           │                                     │
       ├──────────────────────────────────────►│                                     │
       │                                       │ [Atomically marks code burned=true] │
       │    Status: 200 "authorized"          │ [Generates 15m JWT + 30d refresh]   │
       │    Returns access_token +             │ [Registers CliDevice record]        │
       │    opaque refresh_token               │                                     │
       │◄──────────────────────────────────────┤                                     │
       │                                       │                                     │
       │ 6. Stores token in OS Keychain        │                                     │
       │    (Keytar / fallback credentials)    │                                     │
       ▼                                       ▼                                     ▼
```

---

### 2.3 Secret Push & Pull Data Flow

```text
 [Developer Workstation]               [CLOAK-ENV API]                   [PostgreSQL Vault]
            │                                 │                                   │
 === PUSH: cloak-env push ===                 │                                   │
            │                                 │                                   │
 1. Reads local .env file                     │                                   │
 2. POST /api/sync/push                       │                                   │
    Payload: { envId, secrets: [{K, V}] }     │                                   │
    (CLI Bearer Token over TLS)               │                                   │
    ─────────────────────────────────────────►│                                   │
                                              │ 3. Verify RBAC write role         │
                                              │ 4. Fetch wrapped DEK for project  │
                                              │◄──────────────────────────────────┤
                                              │ 5. Unwrap DEK with MASTER_KEK     │
                                              │ 6. For each secret:               │
                                              │    - If exists: decrypt & diff    │
                                              │    - If new/changed:              │
                                              │      Encrypt via AES-256-GCM      │
                                              │      with AAD(proj|env|sec|K|v)   │
                                              │ 7. Write SecretVersion rows       │
                                              │    Write AUDIT_LOG entry          │
                                              │──────────────────────────────────►│
    Returns: { diff: [...], results: [...] }  │                                   │
    ◄─────────────────────────────────────────┤                                   │
                                              │                                   │
 === PULL: cloak-env pull / run ===           │                                   │
                                              │                                   │
 1. POST /api/sync/pull                       │                                   │
    Payload: { environmentId }                │                                   │
    (CLI Token or Service Token over TLS)     │                                   │
    ─────────────────────────────────────────►│                                   │
                                              │ 2. Verify RBAC / Service Scope    │
                                              │ 3. Fetch encrypted SecretVersions │
                                              │◄──────────────────────────────────┤
                                              │ 4. Unwrap project DEK             │
                                              │ 5. Decrypt all values with AAD    │
                                              │ 6. Write AUDIT_LOG entry (count)  │
                                              │──────────────────────────────────►│
    Returns: { secrets: { KEY: "value" } }    │                                   │
    ◄─────────────────────────────────────────┤                                   │
 7. Injects secrets into memory               │                                   │
    (cloak-env run) OR writes to .env         │                                   │
    (cloak-env pull)                          │                                   │
```

---

### 2.4 Cryptographic Envelope Architecture

```text
 MASTER_KEK (Environment Variable, 256-bit Hex)
       │
       │ AES-256-GCM Unwrap (AAD: `projectId|v1`)
       ▼
 Project DEK (In-Memory Buffer, 32 bytes)
       │
       │ AES-256-GCM Encrypt / Decrypt
       │ (AAD: `projectId|environmentId|secretId|key|version`)
       ▼
 Secret Plaintext <───────────────────► Secret Ciphertext + Nonce (12B) + AuthTag (16B)
 (In Memory / TLS Only)                (Stored in PostgreSQL `SecretVersion` Table)
```

---

## 3. Project Structure

```text
d:\MYSELF\Kekkai/
├── apps/
│   ├── api/                               # Express.js REST API server
│   │   ├── src/
│   │   │   ├── __tests__/                 # Vitest integration & security tests
│   │   │   │   ├── device-auth.test.ts    # Tests for OAuth device code lifecycle
│   │   │   │   └── security.test.ts       # Tests for RBAC, IDOR, token replay, canary leak
│   │   │   ├── auth/                      # Token generation & verification helpers
│   │   │   │   └── tokens.ts              # JWT signing, opaque token hashing, family IDs
│   │   │   ├── controllers/               # HTTP request handlers
│   │   │   │   ├── audit.controller.ts    # Paginated audit log querying & deletion
│   │   │   │   ├── auth.controller.ts     # Login, register, refresh, device code flow
│   │   │   │   ├── environments.controller.ts # Environment CRUD and cloning
│   │   │   │   ├── projects.controller.ts # Project CRUD and team invitations
│   │   │   │   ├── secrets.controller.ts  # Upsert, delete, reveal, rollback secrets
│   │   │   │   ├── sessions.controller.ts # List and revoke web sessions and CLI devices
│   │   │   │   ├── sync.controller.ts     # CLI bulk push and pull operations
│   │   │   │   └── tokens.controller.ts   # Service token creation and revocation
│   │   │   ├── crypto/                    # Cryptographic primitives
│   │   │   │   ├── envelope.ts            # AES-256-GCM encrypt/decrypt with AAD
│   │   │   │   ├── kek.ts                 # Master KEK unwrap/wrap for project DEKs
│   │   │   │   └── password.ts            # Argon2 password hashing and verification
│   │   │   ├── db/
│   │   │   │   └── prisma.ts              # Instantiated PrismaClient singleton
│   │   │   ├── middleware/                # Express middleware pipeline
│   │   │   │   ├── audit.ts               # Transactional & fire-and-forget audit logger
│   │   │   │   ├── auth.ts                # JWT, service token auth, requireCliToken gate
│   │   │   │   ├── rateLimiter.ts         # Redis & in-memory bucket rate limiters
│   │   │   │   ├── rbac.ts                # Role hierarchy & protected environment checks
│   │   │   │   └── redactLogger.ts        # Console stdout/stderr secret scrubbing
│   │   │   └── server.ts                  # Boot orchestration, Zod env check, route mounting
│   │   ├── package.json
│   │   └── vitest.config.ts
│   └── kekkai-web/                        # Next.js 16 Web Dashboard (Control Plane)
│       ├── app/                           # App Router directory
│       │   ├── actions.ts                 # Server actions (API client with local/remote fallback)
│       │   ├── cli/authorize/             # Legacy redirect to /login/device
│       │   ├── dashboard/                 # Protected dashboard views
│       │   │   ├── audit/                 # Audit log viewer with hash chain verification
│       │   │   ├── cli/                   # CLI setup guides and quickstart
│       │   │   ├── profile/               # User profile & account security settings
│       │   │   ├── projects/              # Projects, environments, secret metadata, history
│       │   │   └── settings/              # Sessions & CLI devices management, tokens
│       │   ├── login/                     # User login & device approval (/login/device)
│       │   ├── register/                  # Account registration page
│       │   ├── globals.css                # Global styles and Tailwind utilities
│       │   └── layout.tsx                 # Root layout with font and metadata configuration
│       ├── components/                    # Reusable UI components
│       │   ├── CommandPalette.tsx         # Cmd+K searchable command modal (cmdk)
│       │   ├── ThemeToggle.tsx            # Theme selector
│       │   └── TypedConfirmationModal.tsx # Destructive action confirmation dialog
│       ├── next.config.ts                 # CSP headers, HSTS, security headers configuration
│       └── package.json
├── packages/
│   ├── cli/                               # Standalone CLI binary (cloak-env)
│   │   ├── src/
│   │   │   ├── credentials.ts             # Keytar OS keychain integration + file fallback
│   │   │   └── index.ts                   # Complete CLI command suite (Commander)
│   │   └── package.json
│   └── shared/                            # Shared type definitions and schemas
│       ├── src/
│       │   └── index.ts                   # Zod schemas for User, Project, Env, Secret
│       └── package.json
├── prisma/
│   ├── migrations/                        # Historical SQL migrations
│   └── schema.prisma                      # Database schema (PostgreSQL)
├── .github/
│   └── workflows/
│       └── ci.yml                         # CI: Gitleaks -> Audit -> Typecheck -> Test -> Trivy
├── docker-compose.yml                     # Local PostgreSQL (5432) & Redis (6379)
├── package.json                           # Root monorepo configuration (npm workspaces)
└── tsconfig.base.json                     # Shared TypeScript base configuration
```

---

## 4. Core Components & Detailed Specifications

### 4.1 API Route Matrix & Access Control

| Route Pattern | Method | Auth / Token Guard | Rate Limiter | Description |
|---|---|---|---|---|
| `/health`, `/healthz` | GET | Public | None | Liveness probe for CLI and health checkers |
| `/readyz` | GET | Public | None | Readiness probe; verifies database connectivity |
| `/api/auth/register` | POST | Public | `authLimiter` (10/15m) | Register user account with Argon2 hash |
| `/api/auth/login` | POST | Public | `authLimiter` (10/15m) | Password authentication; returns JWT + refresh cookie |
| `/api/auth/refresh` | POST | Cookie | `authLimiter` (10/15m) | Rotates refresh token and issues new 15m JWT |
| `/api/auth/logout` | POST | Public | `authLimiter` (10/15m) | Revokes refresh token family and clears cookies |
| `/api/auth/me` | GET | Bearer (`web`/`cli`) | `authLimiter` | Retrieves authenticated user identity |
| `/oauth/device/code` | POST | Public | `authLimiter` (10/15m) | Initiates device flow; generates `user_code` and hashed code |
| `/oauth/device/token` | POST | Public | Server-throttled | Poll endpoint; enforces minimum interval (`slow_down`) |
| `/oauth/device/approve`| POST | Bearer (`web`) | `deviceApproveLimiter` | Step-up password verification; approves pending device code |
| `/oauth/token/refresh` | POST | JSON body | None | CLI token rotation endpoint (no cookies required) |
| `/api/projects` | GET | Bearer (`web`/`cli`) | `generalLimiter` (300/15m) | Lists projects where caller is owner or member |
| `/api/projects` | POST | Bearer (`web`/`cli`) | `generalLimiter` | Creates project + default dev/staging/prod environments |
| `/api/projects/:id` | GET | Bearer (`web`/`cli`) | `generalLimiter` | Project details, environments, and member roles |
| `/api/projects/:id/members`| POST | Bearer (`OWNER`/`ADMIN`) | `generalLimiter` | Invites team member by email with assigned role |
| `/api/projects/:id/environments` | GET | Bearer (Member) | `generalLimiter` | Lists environments and secret counts |
| `/api/projects/:id/environments` | POST | Bearer (Write) | `generalLimiter` | Creates new custom environment |
| `/api/projects/:id/environments/:envId/clone` | POST | Bearer (Write) | `generalLimiter` | Copies encrypted secrets from source to target env |
| `/api/projects/:id/environments/:envId/secrets` | GET | Bearer (Member) | `generalLimiter` | **Metadata only:** Lists secret keys, versions, dates |
| `/api/projects/:id/environments/:envId/secrets` | POST | Bearer (Write) | `generalLimiter` | Upserts secret key; appends new encrypted `SecretVersion` |
| `/api/projects/:id/environments/:envId/secrets/:id` | DELETE | Bearer (Write) | `generalLimiter` | Deletes secret record and all associated versions |
| `/api/projects/:id/environments/:envId/secrets/:id/reveal` | GET | Bearer (`cli`/`service`) | `revealLimiter` (30/15m) | **CLI only:** Fail-closed transactional audit + decrypt |
| `/api/projects/:id/environments/:envId/secrets/:id/history` | GET | Bearer (Member) | `generalLimiter` | Returns version numbers, creator IDs, and timestamps |
| `/api/projects/:id/environments/:envId/secrets/:id/rollback` | POST | Bearer (Write) | `generalLimiter` | Re-encrypts selected older version as the newest version |
| `/api/sync/push` | POST | Bearer (`cli` only) | `syncLimiter` (200/15m) | Bulk pushes secrets; server computes diff & writes versions |
| `/api/sync/pull` | POST | Bearer (`cli`/`service`) | `syncLimiter` (200/15m) | Bulk decrypts and returns environment secrets over TLS |
| `/api/audit` | GET | Bearer (Member) | `generalLimiter` | Paginated audit logs filtered by project, user, or action |
| `/api/audit` | DELETE | Bearer (Member) | `generalLimiter` | Clears project or user audit logs |
| `/api/sessions` | GET | Bearer (`web`/`cli`) | `generalLimiter` | Lists active `WebSession` and `CliDevice` records |
| `/api/sessions/web/:id` | DELETE | Bearer (`web`/`cli`) | `generalLimiter` | Terminates active web session |
| `/api/sessions/cli/:id` | DELETE | Bearer (`web`/`cli`) | `generalLimiter` | Revokes registered CLI device and its token family |
| `/api/projects/:id/tokens` | GET | Bearer (`OWNER`/`ADMIN`) | `generalLimiter` | Lists active service tokens (read-only CI tokens) |
| `/api/projects/:id/tokens` | POST | Bearer (`OWNER`/`ADMIN`) | `generalLimiter` | Generates service token (`cloak-env_svc_...`, max 90d) |
| `/api/projects/:id/tokens/:tokenId` | DELETE | Bearer (`OWNER`/`ADMIN`) | `generalLimiter` | Revokes service token immediately |

---

### 4.2 Database Schema Architecture (Prisma / PostgreSQL)

The schema defined in `prisma/schema.prisma` implements 13 relational models:

```text
 ┌──────────────┐       1:N      ┌──────────────────┐
 │     User     ├───────────────►│   RefreshToken   │ (tokenHash, familyId, used)
 └──────┬───────┘                └──────────────────┘
        │
        ├───────────────► 1:N ─── ┌──────────────────┐
        │                         │    WebSession    │ (sessionToken, ip, expiresAt)
        │                         └──────────────────┘
        ├───────────────► 1:N ─── ┌──────────────────┐
        │                         │    DeviceCode    │ (deviceCodeHash, userCode, burned)
        │                         └────────┬─────────┘
        │                                  │ 1:1
        │                                  ▼
        ├───────────────► 1:N ─── ┌──────────────────┐
        │                         │    CliDevice     │ (tokenHash, familyId, revoked)
        │                         └──────────────────┘
        ├───────────────► 1:N ─── ┌──────────────────┐
        │                         │   ServiceToken   │ (tokenHash, scopes: ['pull'], max 90d)
        │                         └──────────────────┘
        ├───────────────► 1:N ─── ┌──────────────────┐
        │ (Owner)                 │     Project      │ (slug, wrappedDek, kekVersion)
        │                         └────────┬─────────┘
        ├───────────────► 1:N ───          │
        │                         ┌────────┴─────────┐
        │                         │ 1:N              │ 1:N
        ▼                         ▼                  ▼
 ┌──────────────┐         ┌──────────────┐    ┌──────────────┐
 │ProjectMember │         │ Environment  │    │ ServiceToken │
 └──────┬───────┘         └──────┬───────┘    └──────────────┘
        │                        │
        │ 1:N                    │ 1:N
        ▼                        ▼
 ┌──────────────────────┐ ┌──────────────┐
 │EnvironmentMemberGrant│ │    Secret    │ (key, environmentId)
 └──────────────────────┘ └──────┬───────┘
                                 │ 1:N
                                 ▼
                          ┌──────────────┐
                          │SecretVersion │ (version, ciphertext, nonce, authTag, aad)
                          └──────────────┘
                                 ▲
 ┌──────────────┐                │ Reference
 │   AuditLog   ├────────────────┘ (action, prevHash, rowHash, metadata)
 └──────────────┘
```

#### Model Roles & Field Highlights:
- **`User`:** Identity root. Stores `passwordHash` (Argon2), `failedLoginAttempts`, `lockedUntil` (lockout after 5 failures), `totpSecret` (null if disabled), `emailVerified`, and verification tokens.
- **`RefreshToken`:** Stores SHA-256 hash of random 40-byte refresh tokens. Groups tokens into `familyId`. If a token with `used == true` is presented, the entire family is revoked.
- **`WebSession`:** Active cookie session tracker for the dashboard.
- **`DeviceCode`:** Stores SHA-256 hash of device codes (`deviceCodeHash`), the 8-character `userCode` (`XXXX-XXXX`), bad attempt counters, and the `burned` flag to prevent replay.
- **`CliDevice`:** Registered developer machines with associated token hashes, IP addresses, and refresh families. Revoking a device invalidates its token family.
- **`ServiceToken`:** Machine-to-machine tokens for CI/CD runners (`cloak-env_svc_...`). Scoped strictly to one `projectId` and `environmentId` with `scopes: ['pull']` and mandatory expiration (`expiresAt <= 90 days`).
- **`Project`:** Stores project metadata and `wrappedDek` (the AES-256-GCM wrapped DEK under `MASTER_KEK`).
- **`ProjectMember` & `EnvironmentMemberGrant`:** RBAC mappings. `EnvironmentMemberGrant` specifies explicit pull access for `DEVELOPER` roles on protected environments (`protected == true`).
- **`Secret` & `SecretVersion`:** `Secret` acts as the metadata key anchor. `SecretVersion` stores version increments (`version: Int`), `ciphertext`, `nonce` (12 bytes), `authTag` (16 bytes), and `aad` context.
- **`AuditLog`:** Append-only ledger recording all security and secret events. Stores actor ID, IP, user-agent, action type, resource key (never the value), and cryptographic hash chain fields (`prevHash`, `rowHash`).

---

### 4.3 Authentication, Authorization & Token Lifecycles

1. **Access Tokens:**
   - Stateless JWTs signed with `JWT_SECRET` (minimum 32 characters).
   - Lifetime: 15 minutes.
   - Claims: `{ userId: string, tokenType: 'web' | 'cli' }`.
   - Never accepted from client request bodies; always verified from headers or cookies.
2. **Refresh Tokens:**
   - Opaque cryptographically random 40-byte hex strings.
   - Lifetime: 7 days (web session cookie) / 30 days (CLI device).
   - Only the SHA-256 hash is persisted in the database.
   - **Rotation:** Every refresh operation invalidates the current token and issues a new pair. Replay of an old token revokes all tokens sharing the `familyId`.
3. **Role-Based Access Control (RBAC):**
   - **`OWNER`:** Full management over project, environments, team invitations, service tokens, and secrets.
   - **`ADMIN`:** Equivalent to Owner except cannot delete the project.
   - **`DEVELOPER`:** Can read metadata and write/pull secrets in standard environments. Access to protected environments requires an explicit `EnvironmentMemberGrant`.
   - **`VIEWER`:** Metadata-only access. Blocked from receiving secret plaintexts or calling `/reveal` or `/sync/pull`.

---

### 4.4 Background Processing, Real-Time & Caching Status

To strictly reflect the codebase:
- **Background Processing / Job Queues:** None implemented. No background queue workers (e.g., BullMQ, Celery, RabbitMQ) exist. Non-critical audit events utilize asynchronous, fire-and-forget Node.js promises (`writeAuditLog()`).
- **Real-Time Communication:** None implemented. No WebSockets or Server-Sent Events (SSE) exist. The CLI OAuth device login flow uses HTTP polling with server-enforced exponential backoff (`slow_down` status and dynamic retry intervals).
- **Caching:** Redis is used specifically as an external store for `rate-limit-redis`. In-memory caching is limited to a 10-second URL health check in Next.js Server Actions (`HEALTH_CACHE_TTL_MS = 10000`).

---

## 5. Technical Summary

### 5.1 Technology Stack

| Category | Technology | Usage in Codebase |
|---|---|---|
| **Runtime & Language** | Node.js (>=18), TypeScript 5.4 | Monorepo-wide execution runtime and type system |
| **API Framework** | Express 4.19 | Backend HTTP routing, middleware pipeline, error handling |
| **Frontend Framework**| Next.js 16 (App Router), React 19 | Server Actions, SSR, dashboard user interface |
| **Styling & UI** | Tailwind CSS v4, Lucide React, Framer Motion | Brutalist-inspired UI styling and micro-animations |
| **Command Palette** | cmdk 1.1 | Keyboard-driven (`Cmd+K`) dashboard navigation |
| **Database** | PostgreSQL 15 / Neon DB | Persistent relational database |
| **ORM** | Prisma 7.10 (`@prisma/client`) | Database schema migrations, type-safe queries |
| **Cache & Limiter** | Redis 7, `rate-limit-redis`, `redis` v6 | Distributed rate limiting across API endpoints |
| **Cryptography** | Node.js `crypto`, Argon2 | AES-256-GCM envelope encryption, Argon2 password hashing |
| **Token System** | `jsonwebtoken` 9.0 | 15-minute signed JWT access tokens |
| **CLI Engine** | Commander 12, Chalk 5, Ora 8, cli-table3 | Terminal command parsing, spinners, tables |
| **Credential Store** | `keytar` 7.9 | OS native credential manager (Keychain, libsecret, WinCred) |
| **Validation** | Zod 3.23 | Request payload validation, boot environment parsing |
| **Testing** | Vitest 1.6, Supertest 7.3 | Integration test suite, security invariant validation |
| **Security Scanning** | Gitleaks, Trivy, npm audit | CI pipeline secret detection and container vulnerability scan |

---

### 5.2 Architectural Decisions Evident in the Code

1. **Separation of Control Plane & Data Plane:**
   The Web Dashboard is strictly a control plane. Decrypted values are never transferred to the browser, eliminating cross-site scripting (XSS) or browser extension exfiltration risks.
2. **Context-Bound Ciphertexts via AAD:**
   Binding the AES-256-GCM authentication tag to `projectId|environmentId|secretId|key|version` guarantees that ciphertext cannot be copied between database rows, projects, or environments by an attacker with direct SQL access.
3. **Fail-Closed Audit Invariant:**
   Secret decryption is conditioned on a successful database write to the immutable audit log. If database audit logging fails, the system refuses to decrypt the secret.
4. **Decoupled Key Hierarchy:**
   The Master KEK is never stored in the database. DEKs are unwrapped transiently in memory, ensuring that a database dump alone contains only wrapped keys and ciphertext with zero plaintext exposure.
5. **Memory-Only CLI Process Execution (`cloak-env run`):**
   Secrets pulled for application execution are loaded directly into the child process's environment variables in RAM, bypassing the local filesystem entirely and avoiding accidental git commits.
