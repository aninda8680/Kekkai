require('dotenv').config({ path: 'apps/api/.env' });
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    console.log('Adding role column to User table...');
    await pool.query('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT \'USER\';');
    console.log('Successfully updated schema.');
    const res = await pool.query('SELECT id, email, username, role FROM "User";');
    console.log('Current users:', res.rows);
  } catch (err) {
    console.error('Migration failed:', err);
  } finally {
    await pool.end();
  }
}

main();
