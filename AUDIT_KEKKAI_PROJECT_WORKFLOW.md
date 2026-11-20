# Kekkai & CLOAK-ENV &mdash; Developer Onboarding, CLI & Architecture Audit

> **Audit Date:** October 2026  
> **Status:** Verified & Fully Implemented  
> **Scope:** Backend (API), Frontend (Next.js Dashboard), CLI (`cloak-env` & `kekkai`), and Database Linking  

---

## 1. Executive Summary & Flow Architecture

This audit documents the complete implementation of the **developer onboarding and repository connection flow** for Kekkai (CLOAK-ENV).

Kekkai provides an intuitive, repository-driven developer experience for **secret management and `.env` files**:
1. **Create Project Vault (`/dashboard/projects/new`):**
   - Provide a Vault Name with real-time auto-slug generation (`kekkai.vault / [user] / [slug]`).
   - Configure environments (`development`, `staging`, `production`, custom tiers).
   - Enforce environment protection policies on `production`.
   - Add initial collaborators with granular roles (`ADMIN`, `DEVELOPER`, `VIEWER`).
2. **Quick Setup Screen (`/dashboard/projects/[projectId]`):**
   - When 0 secrets are stored, displays the **Quick Setup Guide**.
   - Provides copy-pasteable command blocks for:
     - **Option A:** Create a new project / start from scratch (`cloak-env init`, `echo ... >> .env`, `cloak-env push`, `cloak-env run`).
     - **Option B:** Push an existing `.env` from an existing repository.
     - **Option C:** Teammate / collaborator setup (`cloak-env auth login`, `cloak-env pull`).
     - **Option D:** CI/CD & Service Token automation (CI/CD pipeline workflow).
   - Interactive terminal preview demonstrating successful zero-leak encryption.
   - Shareable invite links for all invited collaborators.
3. **Codebase Linking & Storing `.env`:**
   - CLI links local directory to remote vault (`.cloak-env/config.json`).
   - Enforces `.gitignore` safety to prevent `.env` from ever leaking into source control.
   - Encrypts local `.env` with AES-256-GCM envelope encryption and stores in cloud database.
   - Injects decrypted secrets directly into process memory via `cloak-env run` with zero plaintext on disk.

---

## 2. Command Reference & Developer Workflow Matrix

| Action / Phase | Kekkai / CLOAK-ENV Command | Key Flags & Options | Description |
| :--- | :--- | :--- | :--- |
| **Authenticate** | `cloak-env auth login` (or `kekkai auth login`) | `--host <url>` | Browser-based device code authentication. CLI never touches or stores passwords. |
| **Link Codebase** | `cloak-env init` / `cloak-env link` | `--project <slug>`, `-e <env>`, `--force` | Connects local directory to remote vault and automatically configures `.gitignore`. |
| **Upload Secrets** | `cloak-env push` / `kekkai push` | `-e <env>`, `--file <path>`, `--prune` | Encrypts `.env` (AES-256-GCM) and uploads to remote cloud vault with diff review. |
| **Download Secrets** | `cloak-env pull` / `kekkai pull` | `-e <env>`, `--file <path>`, `--force` | Fetches and decrypts vault secrets into local `.env` with `.gitignore` safeguards. |
| **Inspect Differences** | `cloak-env diff` / `kekkai diff` | `-e <env>`, `--file <path>` | Compares local `.env` with remote vault without modifying either. |
| **Check Sync Status** | `cloak-env status` / `kekkai status` | `-e <env>` | Displays link state, vault revision, and drift between local and vault. |
| **Branch / Environments** | `cloak-env env list` / `cloak-env env create` | `--project <idOrSlug>` | Manages environments (`development`, `staging`, `production`, custom tiers). |
| **Team Access** | `cloak-env team invite <email>` | `--role <role>` | Manages project members, roles (`ADMIN`, `DEVELOPER`, `VIEWER`), and invitations. |
| **Run Application** | `cloak-env run -- <cmd>` | `--env <name>` | Injects decrypted secrets directly into process RAM with zero disk footprints. |

---

## 3. End-to-End Linkage Between Components

```
┌────────────────────────────────────────────────────────────────────────┐
│                        KEKKAI ARCHITECTURE                             │
└────────────────────────────────────────────────────────────────────────┘

 [1. WEB FRONTEND] (Next.js - apps/kekkai-web)
    │
    ├──> /dashboard/projects/new
    │      └─ Vault creation form:
    │         - Name & live auto-generated slug
    │         - Environment tiers & protected production toggle
    │         - Collaborator invitations with role selection
    │
    ├──> actions.ts (createProject, updateProject, deleteProject, environment actions)
    │      └─ POST /api/projects (with name, slug, environments)
    │      └─ POST /api/projects/:id/invites (for each collaborator)
    │
    ├──> /dashboard/projects/[projectId]/layout.tsx
    │      └─ ProjectNav: top meta bar, CLI link copy widget, active route tabs:
    │         - Overview & Secrets: /dashboard/projects/[projectId]
    │         - Environments: /dashboard/projects/[projectId]/environments
    │         - Members & Access: /dashboard/projects/[projectId]/settings/members
    │         - Service Tokens: /dashboard/projects/[projectId]/settings/tokens
    │         - Audit Trail: /dashboard/projects/[projectId]/audit
    │         - Settings: /dashboard/projects/[projectId]/settings
    │
    └──> /dashboard/projects/[projectId]
           └─ QuickSetupGuide.tsx (Quick Setup Guide):
              - Tab 1: Create new / start from scratch
              - Tab 2: Push existing codebase with .env
              - Tab 3: Collaborator / Clone & pull
              - Tab 4: CI/CD & Service Tokens
              - 1-click copy-all and per-line copy
              - Pending collaborator shareable invite links
              - Live terminal simulation preview
              - Collapsible reference on populated vaults

 [2. BACKEND API] (Express + TypeScript - apps/api)
    │
    ├──> routes/projects.routes.ts
    │      ├─ POST /api/projects (create project with envs & optional slug)
    │      ├─ GET  /api/projects/:projectId/check-access (CLI link helper)
    │      ├─ GET  /api/projects/:projectId (slug + UUID resolution)
    │      ├─ PATCH /api/projects/:projectId (rename project / update slug)
    │      ├─ DELETE /api/projects/:projectId (delete project & associated data)
    │      ├─ POST /api/projects/:projectId/environments (create env tier)
    │      ├─ PATCH /api/projects/:projectId/environments/:envId (toggle protected)
    │      ├─ DELETE /api/projects/:projectId/environments/:envId (delete tier)
    │      ├─ POST /api/projects/:projectId/environments/:envId/clone (clone tier)
    │      └─ POST /api/projects/:projectId/invites (collaborator invites)
    │
    └──> controllers/projects.controller.ts
           ├─ CreateProjectSchema: optional slug with auto-slug generation
           ├─ getProject: resolves both slug and UUID via membership.projectId
           └─ checkProjectAccess: returns isMember, role, slug, and webUrl

 [3. CLI] (Commander - packages/cli)
    │
    ├──> package.json bin:
    │      ├─ "cloak-env": "dist/index.js"
    │      └─ "kekkai": "dist/index.js" (alias)
    │
    └──> src/index.ts:
           ├─ cloak-env init --project <slug> [-e <env>] [--force]
           ├─ cloak-env link --project <slug> [-e <env>] (first-class alias)
           ├─ cloak-env push (diff preview + AES-256-GCM encryption + audit log)
           ├─ cloak-env pull (safe download + .gitignore verification)
           └─ cloak-env run -- <cmd> (runtime secret injection)

 [4. DATABASE & AUDIT LOG] (Neon Postgres / Prisma)
    │
    ├─ Project & Environment records
    ├─ Encrypted Secret & SecretVersion (AES-256-GCM with wrapped DEKs)
    ├─ Invite records (SHA-256 hashed tokens)
    └─ AuditLog: append-only cryptographically chained audit log (HMAC SHA-256)
```

---

## 4. Key Files Modified and Created

### 1. Backend API (`apps/api`)
- **[projects.controller.ts](file:///d:/MYSELF/Kekkai/apps/api/src/controllers/projects.controller.ts):**
  - Updated `CreateProjectSchema` to make `slug` optional, automatically generating lowercase hyphenated slugs if omitted.
  - Added support for custom `environments` array during project creation, automatically marking `production` as protected.
  - Updated `getProject` to look up by `membership.projectId`, allowing lookup by either project UUID or project slug.
  - Implemented `checkProjectAccess` returning `{ isMember, role, projectId, projectName, projectSlug, hasPendingInvite, webUrl }`.
- **[projects.routes.ts](file:///d:/MYSELF/Kekkai/apps/api/src/routes/projects.routes.ts):**
  - Registered `router.get('/:projectId/check-access', checkProjectAccess)`.

### 2. CLI Package (`packages/cli`)
- **[package.json](file:///d:/MYSELF/Kekkai/packages/cli/package.json):**
  - Added `"kekkai": "dist/index.js"` to `"bin"` alongside `"cloak-env"`.
- **[src/index.ts](file:///d:/MYSELF/Kekkai/packages/cli/src/index.ts):**
  - Added `-e, --env <name>` flag to `init` command for non-interactive linking.
  - Added `program.command('link')` as an alias for `init`.
  - Linked `check-access` API call to project slug resolution.

### 3. Web Frontend (`apps/kekkai-web`)
- **[actions.ts](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/actions.ts):**
  - Enhanced `createProject` to accept `{ name, slug, environments, collaborators }`, automatically creating the project and dispatching member invitations.
  - Added project management actions: `updateProject`, `deleteProject`.
  - Added environment tier actions: `createEnvironment`, `updateEnvironment`, `deleteEnvironment`, `cloneEnvironment`.
- **[projects/new/page.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/new/page.tsx):**
  - Rebuilt project creation UI:
    - Project vault name with live computed slug indicator.
    - Description field.
    - Environment selection (`development`, `staging`, `production`) + custom tier adder.
    - Protected production checkbox.
    - Collaborator invitations with role selector (`DEVELOPER`, `ADMIN`, `VIEWER`).
    - Informative callouts explaining the subsequent CLI quick setup.
- **[components/ProjectNav.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/components/ProjectNav.tsx):**
  - Project subnavigation component rendering breadcrumbs, vault metadata, 1-click CLI link command, and 6 active route tabs:
    - `Overview & Secrets`: `/dashboard/projects/[projectId]`
    - `Environments`: `/dashboard/projects/[projectId]/environments`
    - `Members & Access`: `/dashboard/projects/[projectId]/settings/members`
    - `Service Tokens`: `/dashboard/projects/[projectId]/settings/tokens`
    - `Audit Trail`: `/dashboard/projects/[projectId]/audit`
    - `Settings`: `/dashboard/projects/[projectId]/settings`
- **[projects/[projectId]/layout.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/layout.tsx):**
  - Shared project shell layout that loads vault metadata, active environment count, and member count, wrapping all child routes with `ProjectNav`.
- **[projects/[projectId]/page.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/page.tsx):**
  - Uses `QuickSetupGuide` as the primary view when `totalSecrets === 0`.
  - Displays environment secret count cards and quick CLI commands when populated, plus a collapsible Quick Setup reference panel.
- **[projects/[projectId]/environments/page.tsx & EnvironmentsClient.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/environments/page.tsx):**
  - Dedicated Environments page with tier cards, creation modal, protected tier toggles, secret cloning between tiers, and deletion guards.
- **[projects/[projectId]/settings/page.tsx & ProjectSettingsClient.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/settings/page.tsx):**
  - Dedicated Vault Settings page: rename vault, edit slug, view technical UUIDs, terminal helpers, and Danger Zone with typed confirmation for vault deletion.
- **[projects/[projectId]/settings/members/page.tsx & MembersClient.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/settings/members/page.tsx):**
  - Dedicated Team & Access page: collaborator management, pending email invites, role modifications (`ADMIN`, `DEVELOPER`, `VIEWER`), and per-environment access policies.
- **[projects/[projectId]/settings/tokens/page.tsx & TokensClient.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/settings/tokens/page.tsx):**
  - Dedicated Service Tokens page: read-only machine tokens scoped to specific environments for CI/CD automation pipelines.
- **[projects/[projectId]/audit/page.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/app/dashboard/projects/[projectId]/audit/page.tsx):**
  - Dedicated Cryptographic Audit Trail page: project-scoped immutable event ledger with HMAC-SHA256 integrity verification badges, pagination, and CLI live tail commands.
- **[components/QuickSetupGuide.tsx](file:///d:/MYSELF/Kekkai/apps/kekkai-web/components/QuickSetupGuide.tsx):**
  - Built Quick Setup Component:
    - Quick link command bar with binary toggle (`cloak-env`, `kekkai`, `npx`).
    - 4 tabbed command workflows: Start from Scratch, Push Existing, Collaborator Onboarding, CI/CD Actions.
    - 1-click full-block and single-line copy buttons.
    - Pending collaborator cards with shareable invitation links.
    - Terminal live sync simulation window.

---

## 5. Verification & Test Suite Results

1. **CLI Package Compilation:**
   ```bash
   npm run build -w cloak-env
   # Result: Exit code 0 (TypeScript compile successful)
   ```
2. **Backend API Compilation:**
   ```bash
   npm run build -w @cloak-env/api
   # Result: Exit code 0 (TypeScript compile successful)
   ```
3. **Web Frontend Production Build:**
   ```bash
   npm run build -w cloak-env-web
   # Result: Exit code 0 (Turbopack + Next.js build successful)
   # All 19 routes compiled into static/dynamic server endpoints.
   ```
4. **Monorepo Whole-Workspace Build:**
   ```bash
   npm run build
   # Result: Exit code 0 across all 4 packages (@cloak-env/api, cloak-env-web, cloak-env, cloak-env-shared)
   ```
5. **CLI Help & Alias Verification:**
   ```bash
   node packages/cli/dist/index.js --help
   # Confirmed 'init' and 'link' commands registered with --project and --env flags.
   ```

---

## 6. How to Run the Flow Locally

1. **Start the API and Web App:**
   ```bash
   npm run dev
   # API: http://localhost:4000
   # Web: http://localhost:3000
   ```
2. **Create Project Vault:**
   - Navigate to `http://localhost:3000/dashboard/projects/new`.
   - Enter project name (e.g., `my-service`), customize slug, add collaborators.
   - Click **Create Project Vault**.
3. **Follow Quick Setup on the Dashboard:**
   - The page displays the Quick Setup Guide.
   - In your local project terminal:
     ```bash
     cloak-env auth login
     cloak-env init --project my-service
     echo "DATABASE_URL=postgresql://localhost:5432/db" >> .env
     cloak-env push
     ```
   - Refresh or view dashboard: project immediately displays active secrets, environments, and audit logs.
