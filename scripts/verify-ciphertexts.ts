/**
 * Verification script for database ciphertexts.
 * Iterates all SecretVersion rows and verifies decryption with derived AAD.
 *
 * Usage:
 *   npx tsx scripts/verify-ciphertexts.ts
 *
 * CRITICAL SECURITY INVARIANT:
 *   Never logs, prints, or outputs decrypted secret values.
 */
import path from 'node:path';
import dotenv from 'dotenv';

// Ensure environment variables from apps/api/.env are loaded before any application modules
dotenv.config({ path: path.resolve(__dirname, '../apps/api/.env') });

interface FailureRecord {
  versionId: string;
  secretId: string;
  key: string;
  version: number;
  error: string;
}

async function verifyAllCiphertexts(): Promise<void> {
  const { default: prisma } = await import('../apps/api/src/db/prisma');
  const { unwrapDek } = await import('../apps/api/src/crypto/kek');
  const { decryptValue } = await import('../apps/api/src/crypto/envelope');
  console.log('[verify] Starting database ciphertext verification...');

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

  console.log(`[verify] Found ${versions.length} SecretVersion rows to verify.`);

  const dekCache = new Map<string, Buffer>();
  let successCount = 0;
  const failures: FailureRecord[] = [];

  for (const v of versions) {
    const project = v.secret?.environment?.project;
    if (!project || !project.wrappedDek) {
      failures.push({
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
        failures.push({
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
      successCount++;
    } catch (err: any) {
      failures.push({
        versionId: v.id,
        secretId: v.secretId,
        key: v.secret.key,
        version: v.version,
        error: err?.message ?? 'Decryption failed',
      });
    }
  }

  console.log('\n================ Verification Report ================');
  console.log(`Total rows examined : ${versions.length}`);
  console.log(`Valid ciphertexts   : ${successCount}`);
  console.log(`Failed ciphertexts  : ${failures.length}`);

  if (failures.length > 0) {
    console.error('\nFailures detected (metadata only; secret values never printed):');
    for (const f of failures) {
      console.error(` - versionId: ${f.versionId} (secretId: ${f.secretId}, key: ${f.key}, v${f.version}): ${f.error}`);
    }
    await prisma.$disconnect();
    process.exit(1);
  } else {
    console.log('\nAll ciphertexts successfully verified against derived AAD!');
    await prisma.$disconnect();
    process.exit(0);
  }
}

verifyAllCiphertexts().catch(async (err) => {
  console.error('[verify] Fatal error during verification:', err?.message);
  await prisma.$disconnect();
  process.exit(1);
});
