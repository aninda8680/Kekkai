# Master KEK Lifecycle & Key Rotation Runbook

## 1. Architectural Overview

CLOAK-ENV uses a **two-tier envelope encryption** hierarchy:
1. **Tier 1 — Master Key Encryption Key (KEK):** A 256-bit AES key managed by the infrastructure/runtime (or an external KMS like AWS KMS / GCP Cloud KMS / HashiCorp Vault).
2. **Tier 2 — Project Data Encryption Key (DEK):** A unique, cryptographically random 256-bit key minted per project (`generateDek()`).
3. **Secret Plaintext:** Individual secret values are encrypted with AES-256-GCM using the project DEK and authenticated data (AAD) binding `projectId|environmentId|secretId|key|version`.

The DEK is wrapped by the active Master KEK using AES-256-GCM with AAD bound to `projectId|kekVersion`:
$$\text{WrappedDEK} = \text{AES-256-GCM-Encrypt}_{KEK}(\text{DEK}, \text{AAD}=\text{projectId}|\text{kekVersion})$$

---

## 2. Key Ring Configuration

The application supports a multi-version cryptographic key ring defined via environment variables:

```bash
# Multi-version Key Ring (JSON map of version -> 64 hex characters)
MASTER_KEKS='{"v1":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef","v2":"fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"}'

# Active version used for wrapping new projects and secrets
ACTIVE_KEK_VERSION="v2"

# Single-key backward compatibility fallback
MASTER_KEK="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
```

### Invariants:
1. Every key in `MASTER_KEKS` must be exactly 64 hexadecimal characters (32 bytes / 256 bits).
2. `ACTIVE_KEK_VERSION` must identify an existing key in the key ring.
3. If only `MASTER_KEK` is defined, it is automatically treated as version `'v1'`.

---

## 3. Zero-Downtime Rotation Runbook

To rotate the Master KEK without application downtime or service disruption:

### Step 1: Generate New Master Key
Generate a cryptographically secure 256-bit key:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Step 2: Update Environment Variables (Expand Phase)
Update the deployment environment (e.g. Render, Railway, AWS ECS, Kubernetes) to include BOTH the old key and the new key in `MASTER_KEKS`, setting `ACTIVE_KEK_VERSION` to the new version:

```bash
MASTER_KEKS='{
  "v1": "<existing-v1-key>",
  "v2": "<newly-generated-v2-key>"
}'
ACTIVE_KEK_VERSION="v2"
```

Deploy or restart the service. The API boot process verifies all keys at startup.
- Existing projects wrapped with `v1` continue to be unwrapped transparently using `v1`.
- Any newly created projects are automatically wrapped with `v2`.

### Step 3: Re-wrap Existing Project DEKs (Migration Phase)
Run the automated re-wrap script to re-encrypt all project DEKs under the new KEK version:
```bash
npm run kek:rewrap
```

This operation:
- Unwraps each project DEK using its recorded historical `kekVersion` (e.g. `v1`).
- Re-wraps the DEK using the active `kekVersion` (e.g. `v2`) with new AAD `projectId|v2`.
- Updates `Project.wrappedDek` and `Project.kekVersion` in PostgreSQL.
- Immediately zeroes out the plaintext DEK buffer (`dek.fill(0)`).
- **Does NOT require decrypting or rewriting individual secret values**, making it exceptionally fast ($O(\text{projects})$ rather than $O(\text{secrets})$).

### Step 4: Verify Ciphertext Integrity
Confirm that all projects and secrets remain 100% decipherable:
```bash
npm run crypto:verify
```

### Step 5: Decommission Old KEK (Contract Phase)
After the database backup retention window has elapsed (e.g., 30 days of PITR logs), remove the retired `v1` key from `MASTER_KEKS`:
```bash
MASTER_KEKS='{
  "v2": "<v2-key>"
}'
ACTIVE_KEK_VERSION="v2"
```

---

## 4. In-Memory DEK Zeroing & Heap Hygiene

Plaintext DEK buffers reside in process memory only for the minimum necessary duration during encryption/decryption:
- Call sites in `sync.controller.ts`, `secrets.controller.ts`, and `environments.controller.ts` wrap all cryptographic operations in `try ... finally { dek.fill(0); }`.
- When execution finishes or an error is thrown, the underlying mutable memory buffer is wiped with zeroes before garbage collection can defer deallocation.

---

## 5. External KMS Provider Architecture

For enterprise deployments requiring Hardware Security Modules (HSM) or cloud KMS:
1. Implement the `KmsProvider` interface defined in `apps/api/src/crypto/kek.ts`:
```typescript
export interface KmsProvider {
  wrapKey(plainKey: Buffer, aad: Buffer, version?: string): Promise<{ ciphertext: string; version: string }>;
  unwrapKey(ciphertext: string, aad: Buffer, version?: string): Promise<Buffer>;
  getActiveVersion(): string;
  hasVersion(version: string): boolean;
  getAllVersions(): string[];
}
```
2. Plug your implementation (e.g., `AwsKmsProvider` using `@aws-sdk/client-kms`) into `kek.ts`.
3. Application controllers and envelope crypto code require zero changes.
