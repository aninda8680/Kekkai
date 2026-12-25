/**
 * Envelope encryption — AES-256-GCM with Additional Authenticated Data (P0.3)
 *
 * WHY AAD: AES-256-GCM authenticates the ciphertext AND the AAD together.
 * This means a database writer cannot swap ciphertexts between rows — a
 * production secret moved to development will fail to decrypt because the
 * environmentId in the AAD no longer matches the ciphertext's binding.
 *
 * Secret value AAD: `projectId|environmentId|secretId|key|version`
 * DEK wrap AAD:     `projectId|kekVersion`   (handled in kek.ts)
 *
 * MIGRATION NOTE: All existing rows have aad=null → they were encrypted without
 * AAD. Normal API decryption fails closed for these rows. The separate
 * scripts/reencrypt-legacy.ts migration handles them after backup and review.
 */
import crypto from 'node:crypto';

const NONCE_BYTES = 12;
const KEY_BYTES = 32;  // AES-256

export interface EncryptedBlob {
  ciphertext: string; // base64
  nonce: string;      // base64, 12 bytes
  authTag: string;    // base64, 16 bytes
  aad?: string;       // base64 of the AAD bytes (stored for audit, not for decryption)
}

export interface SecretAad {
  projectId: string;
  environmentId: string;
  secretId: string;
  key: string;
  version: number;
}

/** Build the canonical AAD for a secret version. */
export function buildSecretAad(ctx: SecretAad): Buffer {
  if (!ctx || !ctx.projectId || !ctx.environmentId || !ctx.secretId || !ctx.key || ctx.version === undefined) {
    throw new Error('Incomplete SecretAad context provided to buildSecretAad');
  }
  // Canonical form: pipe-delimited to avoid ambiguity collisions
  const s = `${ctx.projectId}|${ctx.environmentId}|${ctx.secretId}|${ctx.key}|${ctx.version}`;
  return Buffer.from(s, 'utf8');
}

/** Generate a fresh random DEK. */
export function generateDek(): Buffer {
  return crypto.randomBytes(KEY_BYTES);
}

function validateDek(dek: Buffer): void {
  if (dek.length !== KEY_BYTES) throw new Error(`DEK must be ${KEY_BYTES} bytes`);
}

/**
 * Encrypt a plaintext value with AES-256-GCM + AAD.
 * aadCtx is strictly mandatory.
 */
export function encryptValue(dek: Buffer, plaintext: string, aadCtx: SecretAad): EncryptedBlob {
  validateDek(dek);
  if (!aadCtx) throw new Error('SecretAad context is mandatory for encryptValue');
  return encrypt(dek, plaintext, buildSecretAad(aadCtx));
}

export function encryptWithAad(dek: Buffer, plaintext: string, aadBytes: Buffer): EncryptedBlob & { aad: string } {
  validateDek(dek);
  return encrypt(dek, plaintext, aadBytes);
}

function encrypt(dek: Buffer, plaintext: string, aadBytes: Buffer): EncryptedBlob & { aad: string } {
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', dek, nonce);

  cipher.setAAD(aadBytes);

  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: ct.toString('base64'),
    nonce: nonce.toString('base64'),
    authTag: tag.toString('base64'),
    aad: aadBytes.toString('base64'),
  };
}

/**
 * Decrypt a blob. Requires the derived AAD that was used at encrypt time.
 * Throws on tamper (wrong AAD, wrong DEK, corrupted ciphertext, corrupted tag).
 * Fallback to stored blob.aad is strictly eliminated.
 */
export function decryptValue(dek: Buffer, blob: EncryptedBlob, aadCtx: SecretAad): string {
  validateDek(dek);
  if (!aadCtx) throw new Error('SecretAad context is mandatory for decryptValue');
  return decrypt(dek, blob, buildSecretAad(aadCtx));
}

export function decryptWithAad(dek: Buffer, blob: EncryptedBlob, aadBytes: Buffer): string {
  validateDek(dek);
  return decrypt(dek, blob, aadBytes);
}

function decrypt(dek: Buffer, blob: EncryptedBlob, aadBytes: Buffer): string {
  const nonce = Buffer.from(blob.nonce, 'base64');
  const tag = Buffer.from(blob.authTag, 'base64');
  const ct = Buffer.from(blob.ciphertext, 'base64');
  if (nonce.length !== NONCE_BYTES || tag.length !== 16) throw new Error('Invalid encrypted blob');

  const decipher = crypto.createDecipheriv('aes-256-gcm', dek, nonce);
  decipher.setAuthTag(tag);
  decipher.setAAD(aadBytes);

  try {
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Decryption failed — ciphertext may have been tampered or AAD mismatch');
  }
}

/**
 * Legacy decryption helper — ONLY for scripts/reencrypt-legacy.ts migration.
 * Attempts decryption without AAD or with raw stored AAD bytes.
 */
export function decryptLegacyValue(dek: Buffer, blob: EncryptedBlob, rawAadBase64?: string | null): string {
  if (dek.length !== KEY_BYTES) throw new Error(`DEK must be ${KEY_BYTES} bytes`);

  const nonce = Buffer.from(blob.nonce, 'base64');
  const tag = Buffer.from(blob.authTag, 'base64');
  const ct = Buffer.from(blob.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', dek, nonce);
  decipher.setAuthTag(tag);
  if (rawAadBase64) {
    decipher.setAAD(Buffer.from(rawAadBase64, 'base64'));
  }

  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}
