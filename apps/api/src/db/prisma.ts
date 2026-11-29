import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = `${process.env.DATABASE_URL || ''}`;
const isProduction = process.env.NODE_ENV === 'production';

function isLoopbackDatabase(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

const poolMax = Math.max(1, Math.min(50, Number(process.env.DB_POOL_MAX) || 10));
const useVerifiedTls = isProduction && connectionString && !isLoopbackDatabase(connectionString);

const pool = new Pool({
  connectionString,
  max: poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 15_000,
  ...(useVerifiedTls ? { ssl: { rejectUnauthorized: true } } : {}),
});

pool.on('error', (err) => {
  console.error('[db] Unexpected idle PostgreSQL pool error:', err.message);
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

export async function closeDb(): Promise<void> {
  await prisma.$disconnect();
  await pool.end();
}

export default prisma;
