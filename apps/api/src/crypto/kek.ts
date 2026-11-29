/**
 * KEK (Key Encryption Key) module — SEC-A05 multi-version key ring and KMS abstraction.
 *
 * AAD for DEK wrap: `projectId|kekVersion` — a wrapped DEK for project A
 * cannot be unwrapped and used as the DEK for project B.
 *
 * Supports:
 *  1. Multi-version key ring via `MASTER_KEKS` (JSON map of version -> 64-hex string)
 *  2. Fallback to `MASTER_KEK` as version 'v1'
 *  3. Dynamic active version selection via `ACTIVE_KEK_VERSION`
 *  4. Pluggable `KmsProvider` interface for AWS KMS, GCP Cloud KMS, or HashiCorp Vault
 *  5. Explicit DEK unwrap per-project kekVersion and automatic key ring fallback
 */
import crypto from 'node:crypto';

const NONCE_BYTES = 12;

export interface KmsProvider {
  wrapKey(plainKey: Buffer, aad: Buffer, version?: string): Promise<{ ciphertext: string; version: string }>;
  unwrapKey(ciphertext: string, aad: Buffer, version?: string): Promise<Buffer>;
  getActiveVersion(): string;
  hasVersion(version: string): boolean;
  getAllVersions(): string[];
}

export class EnvKmsProvider implements KmsProvider {
  private keyRing: Map<string, Buffer> = new Map();
  private activeVersion: string = 'v1';

  constructor() {
    this.initFromEnv();
  }

  public initFromEnv(): void {
    const nextKeyRing = new Map<string, Buffer>();

    const rawKeksJson = process.env.MASTER_KEKS;
    if (rawKeksJson) {
      try {
        const parsed = JSON.parse(rawKeksJson) as Record<string, string>;
        for (const [ver, hex] of Object.entries(parsed)) {
          if (typeof hex !== 'string' || hex.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(hex)) {
            throw new Error(`[CLOAK-ENV BOOT] Key for version '${ver}' in MASTER_KEKS must be exactly 64 hex characters`);
          }
          const buf = Buffer.from(hex, 'hex');
          if (buf.length !== 32) {
            throw new Error(`[CLOAK-ENV BOOT] Key for version '${ver}' in MASTER_KEKS decoded to wrong byte length`);
          }
          nextKeyRing.set(ver, buf);
        }
      } catch (err: any) {
        throw new Error(`[CLOAK-ENV BOOT] Failed to parse MASTER_KEKS key ring: ${err.message}`);
      }
    }

    // Fallback or augment with MASTER_KEK
    const singleRaw = process.env.MASTER_KEK;
    if (singleRaw) {
      if (singleRaw.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(singleRaw)) {
        throw new Error('[CLOAK-ENV BOOT] MASTER_KEK must be exactly 64 hex characters (32 bytes)');
      }
      const singleBuf = Buffer.from(singleRaw, 'hex');
      if (singleBuf.length !== 32) {
        throw new Error('[CLOAK-ENV BOOT] MASTER_KEK decoded to wrong byte length');
      }
      if (!nextKeyRing.has('v1')) {
        nextKeyRing.set('v1', singleBuf);
      }
    }

    if (nextKeyRing.size === 0) {
      throw new Error('[CLOAK-ENV BOOT] No master key configured. Set MASTER_KEK or MASTER_KEKS.');
    }

    const envActive = process.env.ACTIVE_KEK_VERSION;
    if (envActive) {
      if (!nextKeyRing.has(envActive)) {
        throw new Error(`[CLOAK-ENV BOOT] ACTIVE_KEK_VERSION '${envActive}' not found in key ring`);
      }
      this.activeVersion = envActive;
    } else {
      const versions = Array.from(nextKeyRing.keys());
      this.activeVersion = versions[versions.length - 1];
    }
    this.keyRing = nextKeyRing;
  }

  public getActiveVersion(): string {
    return this.activeVersion;
  }

  public hasVersion(version: string): boolean {
    return this.keyRing.has(version);
  }

  public getAllVersions(): string[] {
    return Array.from(this.keyRing.keys());
  }

  public getKey(version: string): Buffer {
    const key = this.keyRing.get(version);
    if (!key) {
      throw new Error(`Master KEK version '${version}' is not available in the active key ring`);
    }
    return key;
  }

  public async wrapKey(plainKey: Buffer, aad: Buffer, version?: string): Promise<{ ciphertext: string; version: string }> {
    if (plainKey.length !== 32 || aad.length === 0) throw new Error('Invalid DEK or wrap context');
    const ver = version || this.activeVersion;
    const kek = this.getKey(ver);
    const nonce = crypto.randomBytes(NONCE_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', kek, nonce);
    cipher.setAAD(aad);
    const ct = Buffer.concat([cipher.update(plainKey), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      ciphertext: Buffer.concat([nonce, ct, tag]).toString('base64'),
      version: ver,
    };
  }

  public async unwrapKey(ciphertext: string, aad: Buffer, version?: string): Promise<Buffer> {
    const blob = Buffer.from(ciphertext, 'base64');
    if (blob.length !== 60 || aad.length === 0) throw new Error('Invalid wrapped DEK or context');

    const nonce = blob.subarray(0, 12);
    const tag = blob.subarray(blob.length - 16);
    const ct = blob.subarray(12, blob.length - 16);

    const tryVersions = version ? [version] : [this.activeVersion, ...Array.from(this.keyRing.keys())];
    const uniqueVersions = Array.from(new Set(tryVersions));

    for (const ver of uniqueVersions) {
      if (!this.keyRing.has(ver)) continue;
      const kek = this.keyRing.get(ver)!;
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', kek, nonce);
        decipher.setAuthTag(tag);
        decipher.setAAD(aad);
        return Buffer.concat([decipher.update(ct), decipher.final()]);
      } catch { /* try another configured version */ }
    }

    throw new Error('DEK unwrap failed');
  }
}

export const defaultKmsProvider = new EnvKmsProvider();

export function getActiveKekVersion(): string {
  return defaultKmsProvider.getActiveVersion();
}

export const KEK_VERSION = getActiveKekVersion();

/** Build canonical AAD for DEK wrapping: projectId|kekVersion */
export function buildDekAad(projectId: string, kekVersion?: string): Buffer {
  const version = kekVersion || getActiveKekVersion();
  return Buffer.from(`${projectId}|${version}`, 'utf8');
}

/**
 * Wrap a DEK with AES-256-GCM + AAD (projectId|kekVersion).
 * Returns base64 string: nonce(12) || ciphertext(32) || authTag(16)
 */
export function wrapDek(dek: Buffer, projectId: string, targetVersion?: string): string {
  if (dek.length !== 32 || !projectId) throw new Error('Invalid DEK or project context');
  const ver = targetVersion || getActiveKekVersion();
  const kek = defaultKmsProvider.getKey(ver);
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', kek, nonce);
  cipher.setAAD(buildDekAad(projectId, ver));
  const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([nonce, ct, tag]).toString('base64');
}

/**
 * Unwrap a DEK. Requires projectId used at wrap time.
 * If kekVersion is provided, unwraps with that specific version;
 * otherwise tries active version then key ring fallback.
 */
export function unwrapDek(wrapped: string, projectId: string, kekVersion?: string): Buffer {
  if (!projectId) throw new Error('Invalid project context');
  const blob = Buffer.from(wrapped, 'base64');
  if (blob.length !== 60) throw new Error('Invalid wrapped DEK');

  const nonce = blob.subarray(0, 12);
  const tag = blob.subarray(blob.length - 16);
  const ct = blob.subarray(12, blob.length - 16);

  const versionsToTry = kekVersion
    ? [kekVersion]
    : [getActiveKekVersion(), ...defaultKmsProvider.getAllVersions()];
  const uniqueVersions = Array.from(new Set(versionsToTry));

  for (const ver of uniqueVersions) {
    if (!defaultKmsProvider.hasVersion(ver)) continue;
    const kek = defaultKmsProvider.getKey(ver);
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', kek, nonce);
      decipher.setAuthTag(tag);
      decipher.setAAD(buildDekAad(projectId, ver));
      return Buffer.concat([decipher.update(ct), decipher.final()]);
    } catch {
      // continue to next version in keyring
    }
  }

  throw new Error('DEK unwrap failed — KEK mismatch, tamper, or wrong projectId');
}

export function validateKek(): void {
  defaultKmsProvider.initFromEnv();
}

validateKek();
