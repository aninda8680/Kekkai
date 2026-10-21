/**
 * Migration script to re-encrypt legacy database ciphertexts.
 * Finds any rows that fail derived AAD decryption, attempts legacy decryption
 * (unauthenticated or with stored AAD), re-encrypts with canonical derived AAD,
 * and updates the row.
 *
 * Usage:
 *   npx tsx scripts/reencrypt-legacy.ts
 *
 * CRITICAL SECURITY INVARIANT:
 *   Never logs, prints, or outputs decrypted secret values.
 */
import path from 'node:path';
import dotenv from 'dotenv';

// Ensure environment variables from apps/api/.env are loaded before any application modules
dotenv.config({ path: path.resolve(__dirname, '../apps/api/.env') });

interface UnrecoverableRecord {
  versionId: string;
  secretId: string;
  key: string;
  version: number;
  error: string;
}

async function reencryptLegacyCiphertexts(): Promise<void> {
  const { default: prisma } = await import('../apps/api/src/db/prisma');
  const { unwrapDek } = await import('../apps/api/src/crypto/kek');
  const { decryptValue, encryptValue, decryptLegacyValue } = await import('../apps/api/src/crypto/envelope');
  console.log('[reencrypt] Starting legacy ciphertext re-encryption migration...');

  const versions = await prisma.secretVersion.findMany({
    include: {
      secret: {
        include: {
          environment: {
            include: {
              project: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`[reencrypt] Scanning ${versions.length} SecretVersion rows...`);

  const dekCache = new Map<string, Buffer>();
  let alreadyValidCount = 0;
  let reencryptedCount = 0;
  const unrecoverable: UnrecoverableRecord[] = [];

  for (const v of versions) {
    const project = v.secret?.environment?.project;
    if (!project || !project.wrappedDek) {
      unrecoverable.push({
        versionId: v.id,
        secretId: v.secretId,
        key: v.secret?.key ?? 'UNKNOWN',
        version: v.version,
        error: 'Project wrappedDek missing or project not found',
      });
      continue;
    }

    let dek = dekCache.get(project.id);
    if (!dek) {
      try {
        dek = unwrapDek(project.wrappedDek, project.id);
        dekCache.set(project.id, dek);
      } catch (err: any) {
        unrecoverable.push({
          versionId: v.id,
          secretId: v.secretId,
          key: v.secret?.key ?? 'UNKNOWN',
          version: v.version,
          error: `Failed to unwrap DEK: ${err?.message ?? 'unknown'}`,
        });
        continue;
      }
    }

    const aadCtx = {
      projectId: project.id,
      environmentId: v.secret.environmentId,
      secretId: v.secretId,
      key: v.secret.key,
      version: v.version,
    };

    // 1. Check if already decryptable with derived AAD
    try {
      decryptValue(
        dek,
        {
          ciphertext: v.ciphertext,
          nonce: v.nonce,
          authTag: v.authTag,
        },
        aadCtx
      );
      alreadyValidCount++;
      continue;
    } catch {
      // Needs re-encryption or corrupted
    }

    // 2. Attempt legacy decryption (without derived AAD or with raw stored aad)
    let plaintext: string;
    try {
      plaintext = decryptLegacyValue(
        dek,
        {
          ciphertext: v.ciphertext,
          nonce: v.nonce,
          authTag: v.authTag,
        },
        v.aad
      );
    } catch (legacyErr: any) {
      unrecoverable.push({
        versionId: v.id,
        secretId: v.secretId,
        key: v.secret.key,
        version: v.version,
        error: `Legacy decryption also failed: ${legacyErr?.message ?? 'tampered or invalid key'}`,
      });
      continue;
    }

    // 3. Re-encrypt with canonical derived AAD
    try {
      const reEncrypted = encryptValue(dek, plaintext, aadCtx);

      await prisma.secretVersion.update({
        where: { id: v.id },
        data: {
          ciphertext: reEncrypted.ciphertext,
          nonce: reEncrypted.nonce,
          authTag: reEncrypted.authTag,
          aad: reEncrypted.aad,
        },
      });
      reencryptedCount++;
    } catch (updateErr: any) {
      unrecoverable.push({
        versionId: v.id,
        secretId: v.secretId,
        key: v.secret.key,
        version: v.version,
        error: `Failed to update re-encrypted ciphertext: ${updateErr?.message}`,
      });
    }
  }

  console.log('\n================ Re-encryption Report ================');
  console.log(`Total rows scanned    : ${versions.length}`);
  console.log(`Already valid rows    : ${alreadyValidCount}`);
  console.log(`Re-encrypted rows     : ${reencryptedCount}`);
  console.log(`Unrecoverable rows    : ${unrecoverable.length}`);

  if (unrecoverable.length > 0) {
    console.error('\nUnrecoverable rows (metadata only; secret values never printed):');
    for (const u of unrecoverable) {
      console.error(` - versionId: ${u.versionId} (secretId: ${u.secretId}, key: ${u.key}, v${u.version}): ${u.error}`);
    }
    await prisma.$disconnect();
    process.exit(1);
  } else {
    console.log('\nMigration complete — all rows now adhere to derived AAD format!');
    await prisma.$disconnect();
    process.exit(0);
  }
}

reencryptLegacyCiphertexts().catch(async (err) => {
  console.error('[reencrypt] Fatal error during migration:', err?.message);
  await prisma.$disconnect();
  process.exit(1);
});
