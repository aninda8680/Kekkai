/**
 * Zero-Downtime KEK Re-wrap Script (SEC-A05)
 *
 * Idempotently unwraps project DEKs with their historical KEK version and re-wraps
 * them under the target active KEK version without decrypting underlying secrets.
 *
 * Usage:
 *   npx tsx scripts/re-wrap-kek.ts
 *   TARGET_KEK_VERSION=v2 npx tsx scripts/re-wrap-kek.ts
 */
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../apps/api/.env') });

async function rewrapKeks() {
  const { default: prisma } = await import('../apps/api/src/db/prisma');
  const {
    getActiveKekVersion,
    unwrapDek,
    wrapDek,
    defaultKmsProvider,
  } = await import('../apps/api/src/crypto/kek');

  const targetVersion = process.env.TARGET_KEK_VERSION || getActiveKekVersion();
  console.log(`[kek:rewrap] Starting KEK re-wrap migration towards target version '${targetVersion}'...`);

  if (!defaultKmsProvider.hasVersion(targetVersion)) {
    console.error(`[kek:rewrap] Target KEK version '${targetVersion}' not found in active key ring!`);
    process.exit(1);
  }

  const projects = await prisma.project.findMany({
    select: {
      id: true,
      name: true,
      wrappedDek: true,
      kekVersion: true,
    },
  });

  console.log(`[kek:rewrap] Found ${projects.length} total projects.`);

  let rewrapped = 0;
  let alreadyUpToDate = 0;
  let skippedNoDek = 0;
  let failed = 0;

  for (const project of projects) {
    if (!project.wrappedDek) {
      skippedNoDek++;
      continue;
    }

    if (project.kekVersion === targetVersion) {
      alreadyUpToDate++;
      continue;
    }

    const currentVersion = project.kekVersion || 'v1';
    let dek: Buffer | null = null;
    try {
      dek = unwrapDek(project.wrappedDek, project.id, currentVersion);
      const newWrappedDek = wrapDek(dek, project.id, targetVersion);

      const updated = await prisma.project.updateMany({
        where: { id: project.id, wrappedDek: project.wrappedDek, kekVersion: currentVersion },
        data: {
          wrappedDek: newWrappedDek,
          kekVersion: targetVersion,
        },
      });
      if (updated.count !== 1) throw new Error('Project KEK state changed during re-wrap');

      rewrapped++;
      console.log(`[kek:rewrap] Successfully re-wrapped project '${project.name}' (${project.id}) from ${currentVersion} -> ${targetVersion}`);
    } catch (err: any) {
      failed++;
      console.error(`[kek:rewrap] Failed to re-wrap project (${project.id}); state left unchanged by this attempt`);
    } finally {
      if (dek) {
        dek.fill(0); // Best-effort in-memory zeroing
      }
    }
  }

  console.log('\n================ KEK Re-wrap Summary ================');
  console.log(`Target KEK Version     : ${targetVersion}`);
  console.log(`Projects Re-wrapped    : ${rewrapped}`);
  console.log(`Already Up to Date     : ${alreadyUpToDate}`);
  console.log(`Skipped (No DEK yet)   : ${skippedNoDek}`);
  console.log(`Failures               : ${failed}`);

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

rewrapKeks().catch((err) => {
  console.error('[kek:rewrap] Fatal error:', err);
  process.exit(1);
});
