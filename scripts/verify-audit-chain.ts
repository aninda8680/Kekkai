/**
 * Automated Verification Script for Audit Hash Chain Integrity.
 *
 * Verifies:
 *  1. Linear Continuity: row[i].prevHash === row[i-1].rowHash for all rows in chainScope.
 *  2. Genesis Anchor: row[0].prevHash === GENESIS_HASH (0000...0000).
 *  3. HMAC Integrity: row.rowHash === computeAuditRowHash(...) using AUDIT_HMAC_KEY.
 *  4. Fork Detection: No two rows within the same chainScope share the same prevHash.
 *
 * Usage:
 *   npx tsx scripts/verify-audit-chain.ts
 */
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../apps/api/.env') });

interface ChainAnomaly {
  chainScope: string;
  rowId: string;
  type: 'BREAK' | 'FORK' | 'TAMPER' | 'GENESIS_MISMATCH';
  details: string;
}

async function verifyAuditChains(): Promise<void> {
  const { default: prisma } = await import('../apps/api/src/db/prisma');
  const { GENESIS_HASH, computeAuditRowHash } = await import('../apps/api/src/middleware/audit');
  console.log('[audit:verify] Starting audit log hash chain verification...');

  const hmacKey = process.env.AUDIT_HMAC_KEY || process.env.MASTER_KEK || 'default-audit-hmac-key';

  const rows = await prisma.auditLog.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  console.log(`[audit:verify] Loaded ${rows.length} total audit log entries across all scopes.`);

  // Group by chainScope
  const chains = new Map<string, typeof rows>();
  for (const r of rows) {
    const scope = r.chainScope || 'global';
    if (!chains.has(scope)) chains.set(scope, []);
    chains.get(scope)!.push(r);
  }

  console.log(`[audit:verify] Found ${chains.size} distinct chain scopes.\n`);

  let verifiedScopes = 0;
  let verifiedRows = 0;
  const anomalies: ChainAnomaly[] = [];

  for (const [scope, chainRows] of chains.entries()) {
    // Skip legacy migration scopes (they are frozen legacy rows with scope = legacy:<id>)
    if (scope.startsWith('legacy:')) {
      continue;
    }

    // Only hashVersion >= 2 entries form cryptographic tamper-evident chains
    const v2Rows = chainRows.filter((r) => r.hashVersion >= 2);
    if (v2Rows.length === 0) {
      continue;
    }

    const seenPrevHashes = new Set<string>();
    let expectedPrevHash = GENESIS_HASH;

    for (let i = 0; i < v2Rows.length; i++) {
      const row = v2Rows[i];
      verifiedRows++;

      // 1. Check for forks (duplicate prevHash within same scope)
      if (row.prevHash && seenPrevHashes.has(row.prevHash)) {
        anomalies.push({
          chainScope: scope,
          rowId: row.id,
          type: 'FORK',
          details: `Detected chain fork at row ${row.id}: prevHash '${row.prevHash}' was already linked by an earlier row`,
        });
      }
      if (row.prevHash) seenPrevHashes.add(row.prevHash);

      // 2. Check linear continuity
      if (i === 0 && row.hashVersion === 2) {
        if (row.prevHash !== GENESIS_HASH) {
          anomalies.push({
            chainScope: scope,
            rowId: row.id,
            type: 'GENESIS_MISMATCH',
            details: `First entry in chain does not anchor to genesis hash: got '${row.prevHash}'`,
          });
        }
      } else if (i > 0) {
        if (row.prevHash !== expectedPrevHash) {
          anomalies.push({
            chainScope: scope,
            rowId: row.id,
            type: 'BREAK',
            details: `Chain break at row ${row.id}: expected prevHash '${expectedPrevHash}', found '${row.prevHash}'`,
          });
        }
      }

      // 3. Cryptographic HMAC validation (for hashVersion 2)
      if (row.hashVersion === 2 && row.rowHash) {
        const metadataHash = row.metadata
          ? crypto.createHash('sha256').update(row.metadata).digest('hex')
          : '';

        const candidateKeys = Array.from(new Set([process.env.AUDIT_HMAC_KEY, process.env.MASTER_KEK].filter(Boolean))) as string[];
        let matched = false;
        for (const key of candidateKeys) {
          const recomputed = computeAuditRowHash(
            row.prevHash ?? GENESIS_HASH,
            scope,
            row.actorRef ?? 'unknown',
            row.createdAt.toISOString(),
            row.action,
            row.resourceType,
            row.resourceId,
            row.resourceKey,
            row.ipAddress,
            row.userAgent,
            metadataHash,
            key
          );
          if (recomputed === row.rowHash) {
            matched = true;
            break;
          }
        }

        if (!matched) {
          anomalies.push({
            chainScope: scope,
            rowId: row.id,
            type: 'TAMPER',
            details: `HMAC signature mismatch at row ${row.id} (${row.action}): stored '${row.rowHash}'`,
          });
        }
      }

      expectedPrevHash = row.rowHash ?? '';
    }

    verifiedScopes++;
  }

  console.log('================ Audit Chain Verification Report ================');
  console.log(`Total Scopes Checked : ${verifiedScopes}`);
  console.log(`Total Rows Verified  : ${verifiedRows}`);
  console.log(`Anomalies Detected   : ${anomalies.length}`);

  if (anomalies.length > 0) {
    console.error('\nFAILURES DETECTED:');
    for (const a of anomalies) {
      console.error(` [${a.type}] scope="${a.chainScope}" rowId="${a.rowId}": ${a.details}`);
    }
    await prisma.$disconnect();
    process.exit(1);
  } else {
    console.log('\nAll active audit log hash chains verified intact, linear, and untampered!');
    await prisma.$disconnect();
    process.exit(0);
  }
}

verifyAuditChains().catch((err) => {
  console.error('[audit:verify] Fatal error during chain verification:', err?.message);
  process.exit(1);
});
