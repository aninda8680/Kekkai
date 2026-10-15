# 🛡️ CLOAK-ENV — CLI & Operational Reference

Complete command and architecture reference for **CLOAK-ENV**, organized by lifecycle workflow and functional categories.

---

## 📋 Table of Contents

1. [Workflow Lifecycles](#-workflow-lifecycles)
   - [Project Creator](#1-project-creator-workflow)
   - [Team Member Joining](#2-team-member-joining-workflow)
   - [CI/CD Automation](#3-cicd-automation-workflow)
   - [Member Offboarding](#4-member-offboarding-leaver-workflow)
2. [Role-Based Access Control (RBAC)](#-role-based-access-control-rbac)
3. [Configuration & Host Resolution](#-configuration--host-resolution)
4. [CLI Command Reference](#-cli-command-reference)
   - [1. Authentication & Sessions (`auth`)](#1-authentication--sessions-auth)
   - [2. Project Management (`project`)](#2-project-management-project)
   - [3. Workspace Initialization (`init`)](#3-workspace-initialization-init)
   - [4. Bulk Vault Sync & Zero-Disk (`push`, `pull`, `run`)](#4-bulk-vault-sync--zero-disk-execution-push-pull-run)
   - [5. Drift Checking & Diffing (`status`, `diff`)](#5-drift-checking--diffing-status-diff)
   - [6. Granular Secret Operations (`get`, `set`, `unset`, `restore`, `list`)](#6-granular-secret-operations-get-set-unset-restore-list)
   - [7. Version History & Rollback (`history`, `rollback`)](#7-version-history--rollback-history-rollback)
   - [8. Multi-Environment & Tier Protection (`env`)](#8-multi-environment--tier-protection-env)
   - [9. Team Collaboration & Invites (`team`)](#9-team-collaboration--invites-team)
   - [10. CI / Service Tokens (`token`)](#10-ci--service-tokens-token)
   - [11. Export, Diagnostics & Git Security (`export`, `doctor`, `scan`, `hook`, `audit`)](#11-export-diagnostics--git-security-export-doctor-scan-hook-audit)
5. [Removed & Deprecated Commands](#-removed--deprecated-commands)
6. [Security & Cross-Platform Notes](#-security--cross-platform-notes)

---

## ⚡ Workflow Lifecycles

### 1. Project Creator Workflow
```
[auth login] ──► [project create <name>] ──► [init] ──► [push] ──► [team invite <email>]
```
1. Authenticate via OAuth 2.0 Device Code grant: `cloak-env auth login`
2. Create project with default tiers (`development`, `staging`, `production`): `cloak-env project create my-app`
3. Link local directory: `cloak-env init`
4. Encrypt and upload initial secrets: `cloak-env push`
5. Invite team members: `cloak-env team invite alice@company.com --role DEVELOPER`

### 2. Team Member Joining Workflow
```
Invite Created on Website ──► Accept on Web Dashboard ──► [auth login] ──► [init] ──► [pull] OR [run]
```
1. Admin generates invite on website or via CLI (`cloak-env team invite <email>`).
2. Team member accepts on the website: either via direct shareable link (`https://<WEB_URL>/invite/<token>`) or right from their Web Dashboard incoming invites banner.
3. Member opens terminal: `cloak-env auth login`
4. Links workspace repository: `cloak-env init`
5. Pulls `.env` with encrypted backup (`cloak-env pull`) or executes without disk writes (`cloak-env run -- npm run dev`).

### 3. CI/CD Automation Workflow
```
[token create] ──► Export CLOAK_ENV_TOKEN ──► [cloak-env run -- <cmd>] OR [cloak-env pull]
```
1. Admin generates an environment-scoped service token: `cloak-env token create --name github-ci --env production --read-only`
2. Add token to GitHub Actions / GitLab CI secrets as `CLOAK_ENV_TOKEN`.
3. In CI pipeline step:
   ```bash
   npx cloak-env run -- npm test
   ```

### 4. Member Offboarding (Leaver) Workflow
```
[team remove <email>] ──► Revoke Session ──► Rotate Project Secrets ──► [audit]
```
1. Admin removes user: `cloak-env team remove former-dev@company.com`
2. Revoked user immediately loses API access across all project environments.
3. Review audit trail: `cloak-env audit --user former-dev@company.com`

---

## 🔐 Role-Based Access Control (RBAC)

Permissions are enforced server-side in a unified API middleware layer, independent of the CLI or Web UI:

| Capability | OWNER | ADMIN | DEVELOPER | VIEWER |
|---|:---:|:---:|:---:|:---:|
| **Delete / Rename Project** | ✅ | ❌ | ❌ | ❌ |
| **Transfer Ownership** | ✅ | ❌ | ❌ | ❌ |
| **Manage Members & Invites** | ✅ | ✅ | ❌ | ❌ |
| **Manage CI / Service Tokens** | ✅ | ✅ | ❌ | ❌ |
| **Manage Environments (Protect / Delete)** | ✅ | ✅ | ❌ | ❌ |
| **Read/Write Standard Environments (`dev`, `staging`)** | ✅ | ✅ | ✅ | ❌ |
| **Read/Write Protected Environments (`production`)** | ✅ | ✅ | ⚠️ *(Explicit Grant)* | ❌ |
| **Read Secret Values (`get`, `pull`, `run`, `export`)** | ✅ | ✅ | ✅ *(Scoped)* | ❌ *(Blocked)* |
| **List Key Names (Metadata Only)** | ✅ | ✅ | ✅ | ✅ |
| **View Audit Logs** | ✅ | ✅ | ✅ | ✅ |

> **Note on VIEWER:** VIEWER accounts are metadata-only auditors. They can inspect key names, counts, and audit logs, but the API will return `403 Forbidden` if they attempt to reveal or decrypt any secret value.  
> **Note on Protected Environments:** `production` is protected by default. DEVELOPER accounts must be given an explicit grant by an OWNER/ADMIN to pull or push to protected tiers.

---

## 🌐 Configuration & Host Resolution

### Host Precedence
When connecting to the CLOAK-ENV vault, the active API host URL is resolved in the following strict order of precedence:
1. `--host <url>` CLI flag (highest priority)
2. `CLOAK_ENV_HOST` environment variable
3. `GHOST_ENV_HOST` (deprecated fallback with warning)
4. Per-project `.cloak-env/config.json` (`host` property)
5. Global stored host in `~/.cloak-env/config.json` (defaults to production cloud host)

### Environment Variables
| Variable | Description |
|---|---|
| `CLOAK_ENV_HOST` | Canonical override for the API host URL (e.g. `http://localhost:4000`). |
| `CLOAK_ENV_TOKEN` | Canonical static service token for CI/CD runners (`cloak_svc_...`). |
| `GHOST_ENV_HOST` | *Deprecated.* Backward-compatible fallback for host URL. |
| `GHOST_ENV_TOKEN` | *Deprecated.* Backward-compatible fallback for service token (`cloak-env_svc_...`). |

---

## 💻 CLI Command Reference

### 1. Authentication & Sessions (`auth`)

#### `cloak-env auth login`
Authenticates the CLI using RFC 8628 OAuth 2.0 Device Authorization.
```bash
# Standard browser login
cloak-env auth login

# Headless / SSH server / Docker container
cloak-env auth login --no-browser

# Custom self-hosted instance
cloak-env auth login --host https://api.myvault.internal
```

#### `cloak-env auth status`
Displays the active account email, host URL in use, token validity, and active project/environment link. Always prints full diagnostic details.
```bash
cloak-env auth status
```

#### `cloak-env auth devices`
Lists all authorized CLI devices linked to your account.
```bash
cloak-env auth devices
```

#### `cloak-env auth revoke <deviceId>`
Revokes a specific CLI machine's session token family on the server.
```bash
cloak-env auth revoke cly01a2b3c4d5e6f7g8h9j0k1
```

#### `cloak-env auth logout`
Revokes your refresh token on the server and purges local credentials from `~/.cloak-env/config.json`.
```bash
cloak-env auth logout
```

---

### 2. Project Management (`project`)

#### `cloak-env project create [name]`
Creates a new project container with default environments and master-wrapped Data Encryption Key (DEK).
```bash
cloak-env project create my-backend
```

#### `cloak-env project list`
Lists all projects you own or belong to, with environment summaries and member counts.
```bash
cloak-env project list
```

#### `cloak-env project rename <newName>`
Renames the current linked project. *(OWNER only)*
```bash
cloak-env project rename my-new-backend-name
```

#### `cloak-env project delete`
Permanently deletes the current linked project and all its encrypted environments. Requires typing the project name to confirm. *(OWNER only)*
```bash
cloak-env project delete
```

---

### 3. Workspace Initialization (`init`)

#### `cloak-env init`
Links the current directory to a remote project and sets the default environment in `.cloak-env/config.json`.
- Automatically audits `.gitignore` for `.env` and `.cloak-env`.
- If the user is invited to the project but has not accepted yet, prints:  
  `"You have a pending invite to <project>. Accept it on the dashboard: <WEB_URL>"`
```bash
# Interactive selection of project and environment
cloak-env init

# Force overwrite existing folder linkage
cloak-env init --force
```

---

### 4. Bulk Vault Sync & Zero-Disk Execution (`push`, `pull`, `run`)

#### `cloak-env push`
Encrypts and uploads local `.env` variables to the active environment in the cloud vault.
- **Conflict Detection:** Compares the local vault revision against remote. If another user updated the vault since your last pull, fails with `"Vault changed since your last pull. Run cloak-env diff or pull first"` (bypassable with `--force`).
- **Pruning:** Supports `--prune` to remove keys from the vault that no longer exist in your local file (requires confirmation).
- **Protected Confirmation:** On protected environments (e.g. `production`), interactive prompts require typing the environment name. In CI, pass `--confirm-env <name>`.
```bash
# Push default .env
cloak-env push

# Push custom file to staging
cloak-env push --file .env.staging --env staging

# Prune remote secrets no longer present locally
cloak-env push --prune

# Non-interactive push to protected environment in CI
cloak-env push --env production --confirm-env production
```

#### `cloak-env pull`
Downloads encrypted secrets, decrypts them in memory, and writes to `.env`.
- **Automatic Backup:** Automatically creates `.env.bak` with restricted permissions before overwriting.
- **Local-Only Warning:** Warns if local keys exist that are not in the vault. Use `--merge` to keep them.
```bash
# Standard pull
cloak-env pull

# Preview changes without modifying disk
cloak-env pull --dry-run

# Pull and keep local-only keys
cloak-env pull --merge

# Pull into a custom file
cloak-env pull --file .env.production --env production --confirm-env production
```

#### `cloak-env run -- <command...>`
**Zero-Disk In-Memory Execution:** Fetches secrets directly into the child process memory without ever writing a `.env` file to your storage drive.
```bash
# Run local dev server
cloak-env run -- npm run dev

# Run database migrations in staging
cloak-env run --env staging -- npx prisma migrate deploy
```

---

### 5. Drift Checking & Diffing (`status`, `diff`)

`status` and `diff` share **one unified comparison engine** to guarantee consistent drift calculations:

#### `cloak-env status`
Prints a short operational summary: project linkage, active environment, vault revision, and count of added/removed/changed keys.
```bash
cloak-env status
cloak-env status --env staging
```

#### `cloak-env diff`
Outputs a detailed, line-by-line masked diff showing key names only (`+ KEY`, `- KEY`, `~ KEY`). Secret values are **never printed**.
```bash
cloak-env diff
cloak-env diff --file .env.local --env production
```

---

### 6. Granular Secret Operations (`get`, `set`, `unset`, `restore`, `list`)

#### `cloak-env list`
Prints a formatted table of all active secret keys, their latest version number, and last modified date. Secret values are masked.
```bash
cloak-env list
cloak-env list --env staging
```

#### `cloak-env get <KEY>`
Decrypts and prints a single secret value to stdout.
- `--copy`: Securely copies the secret to your clipboard and **automatically clears clipboard contents after 30 seconds**.
```bash
# Print to stdout
cloak-env get DATABASE_URL

# Copy to clipboard with 30s auto-wipe
cloak-env get STRIPE_SECRET_KEY --copy
```

#### `cloak-env set <KEY>`
Encrypts and saves a secret key. To prevent shell history leaks, values are never accepted via a `--value` flag.
```bash
# Interactive prompt (masked terminal input)
cloak-env set STRIPE_SECRET_KEY

# Multi-line PEM keys or piped input
cat id_rsa | cloak-env set SSL_PRIVATE_KEY --stdin

# Read from file
cloak-env set CERTIFICATE --from-file ./cert.pem
```

#### `cloak-env unset <KEY>`
Soft-deletes a secret key using a tombstone version, ensuring that history and rollback remain intact.
```bash
cloak-env unset OLD_FEATURE_FLAG
cloak-env unset STRIPE_KEY --yes
```

#### `cloak-env restore <KEY>`
Restores a previously soft-deleted secret back into active status.
```bash
cloak-env restore OLD_FEATURE_FLAG
```

---

### 7. Version History & Rollback (`history`, `rollback`)

#### `cloak-env history <KEY>`
Lists all past versions of a key with creation timestamps, creator ID, and encryption key version.
```bash
cloak-env history DATABASE_URL
```

#### `cloak-env rollback <KEY> --version <N>`
Reverts a secret to an older version. Decrypts the historical payload and re-encrypts it with fresh authenticated additional data (AAD) as the latest version.
```bash
cloak-env rollback DATABASE_URL --version 2
```

---

### 8. Multi-Environment & Tier Protection (`env`)

#### `cloak-env env list`
Lists all environments in the linked project along with their secret count and protection status.
```bash
cloak-env env list
```

#### `cloak-env env create <name>`
Creates a new environment tier.
```bash
cloak-env env create preview
```

#### `cloak-env env protect <name>` / `unprotect <name>`
Marks an environment as protected (or unprotects it). Protected environments disable `--yes` and require typing the environment name.
```bash
cloak-env env protect staging
cloak-env env unprotect staging
```

#### `cloak-env env rename <oldName> <newName>`
Renames an environment.
```bash
cloak-env env rename preview testing
```

#### `cloak-env env delete <name>`
Deletes an environment. Protected environments require typed confirmation.
```bash
cloak-env env delete testing
```

#### `cloak-env env clone <sourceEnv> <targetEnv>`
Clones secrets between environments with server-side DEK handling.
```bash
# Standard clone
cloak-env env clone development staging

# Preview without cloning
cloak-env env clone development staging --dry-run

# Only clone keys not already present in the target
cloak-env env clone development staging --only-missing

# Clone specific keys only
cloak-env env clone development staging --keys DATABASE_URL,REDIS_URL
```

#### `cloak-env env example`
Generates a `.env.example` file based on all secret keys present in the vault (with empty values).
```bash
cloak-env env example
```

---

### 9. Team Collaboration & Invites (`team`)

Team invites and member management wrap the **same secure API endpoints used by the Web Dashboard**. All invitations are created and accepted via the website (no emails are sent).

#### `cloak-env team invite <email> --role <ROLE>`
Creates a cryptographic, single-use invite token (stored hashed with SHA-256) valid for 7 days. The invitee can accept it directly on their Web Dashboard or via the generated invite link.
```bash
cloak-env team invite bob@company.com --role DEVELOPER
cloak-env team invite alice@company.com --role ADMIN
```

#### `cloak-env team list`
Displays a unified table showing active project members (with their roles and join dates) and all pending team invites.
```bash
cloak-env team list
```

#### `cloak-env team role <email> <ROLE>`
Updates a member's role (`ADMIN`, `DEVELOPER`, or `VIEWER`).
```bash
cloak-env team role bob@company.com ADMIN
```

#### `cloak-env team remove <email>`
Removes a member from the project.
```bash
cloak-env team remove former-dev@company.com
```

#### `cloak-env team revoke-invite <email>`
Revokes a pending invite before it is accepted.
```bash
cloak-env team revoke-invite bob@company.com
```

---

### 10. CI / Service Tokens (`token`)

Service tokens provide machine authentication for automated runners. Tokens are:
- Scoped to a **single project and single environment**.
- Strictly read-only (`pull` and `run` only).
- Enforced with mandatory expiration (max 90 days).
- Prefixed with `cloak_svc_` and displayed **only once** upon creation.

#### `cloak-env token create`
```bash
# Create service token for production CI
cloak-env token create --name github-actions --env production --expires 30 --read-only
```

#### `cloak-env token list`
Lists all active service tokens for the project, their scoped environment, and last-used timestamp.
```bash
cloak-env token list
```

#### `cloak-env token revoke <tokenId>`
Immediately revokes a service token server-side.
```bash
cloak-env token revoke 550e8400-e29b-41d4-a716-446655440000
```

---

### 11. Export, Diagnostics & Git Security (`export`, `doctor`, `scan`, `hook`, `audit`)

#### `cloak-env export`
Exports secrets in JSON or shell format for custom integrations.
```bash
# Export as JSON
cloak-env export --format json

# Export as shell eval statements
cloak-env export --format shell
```

#### `cloak-env doctor`
Sanity-checks your setup:
- Confirms `.env` and `.cloak-env` in `.gitignore`.
- Verifies project linkage and token validity.
- Tests remote API reachability and prints active host in use.
- Audits Windows NTFS ACL security (`icacls`).
- *(For drift, prompts user to run `cloak-env status`)*
```bash
cloak-env doctor
```

#### `cloak-env scan`
Scans local code files or Git history for plaintext credentials (AWS keys, OpenAI keys, JWTs, Stripe tokens).
```bash
# Scan working directory
cloak-env scan

# Scan full Git commit history
cloak-env scan --history
```

#### `cloak-env hook install`
Installs a Git `pre-commit` hook that runs `cloak-env scan` automatically before each commit, blocking secrets from entering version control.
```bash
cloak-env hook install
```

#### `cloak-env audit`
Streams the audit log for the current project. Never prints secret values.
```bash
# Tail last 50 entries
cloak-env audit

# Filter by key, user, environment, or date
cloak-env audit --key DATABASE_URL --user alice@company.com --since 2026-01-01

# Raw JSON output for ingestion
cloak-env audit --json --limit 100
```

---

## 🚫 Removed & Deprecated Commands

| Command / Flag | Status | Migration |
|---|---|---|
| `cloak-env env switch <name>` | **Removed** | Default environment is set **only** by `cloak-env init`. To target another environment, use `--env <name>` on any command, or re-run `cloak-env init --force`. |
| `cloak-env auth login --local` | **Removed** | Replaced with `--host <url>` or `CLOAK_ENV_HOST`. |
| `cloak-env auth status --verbose` | **Removed** | `cloak-env auth status` always prints full diagnostic details. |
| `cloak-env clone <src> <dst>` | **Moved** | Moved to `cloak-env env clone <src> <dst>`. |
| Aliases `environments`, `environment` | **Removed** | Use `cloak-env env list`. |
| Alias `projects` | **Removed** | Use `cloak-env project list`. |
| `GHOST_ENV_API_URL` | **Removed** | Use `CLOAK_ENV_HOST`. |
| `--env <path>` on `push`/`pull` | *Deprecated* | `--file <path>` is for files; `--env <name>` is for environments. If `--env` contains `.` or `/`, a deprecation warning is issued. |
| `--env-name <name>` on `run` | *Deprecated* | Use `--env <name>`. |

---

## 🛡️ Security & Cross-Platform Notes

1. **Secret Masking:** Secret values and raw invite tokens are **never** logged to stdout, files, audit tables, or error outputs.
2. **Windows NTFS ACLs:** Because POSIX `chmod 0600` has no effect on Windows, CLOAK-ENV automatically invokes `icacls` on Windows systems to strip inherited ACLs and grant exclusive `(R,W)` access to the active user. `cloak-env doctor` verifies this protection.
3. **Clipboard Protection:** Secrets copied with `cloak-env get <KEY> --copy` are automatically wiped from the OS clipboard buffer after 30 seconds via an unreferenced timer.
4. **AAD Cryptographic Binding:** Every secret ciphertext is authenticated using AES-256-GCM Additional Authenticated Data (AAD) bound to `projectId|environmentId|secretId|key|version`. Row-swapping or ciphertext tampering causes immediate GCM authentication failure.
