require('dotenv').config({ path: 'apps/api/.env' });
const { Pool } = require('pg');

const emailOrUsername = process.argv[2];
const role = (process.argv[3] || 'SUPERADMIN').toUpperCase();

if (!emailOrUsername) {
  console.log('Usage: node scripts/set-user-role.js <email|username> [SUPERADMIN|USER]');
  process.exit(1);
}

if (!['SUPERADMIN', 'USER'].includes(role)) {
  console.error('Role must be either SUPERADMIN or USER');
  process.exit(1);
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query(
      'UPDATE "User" SET "role" = $1 WHERE LOWER("email") = LOWER($2) OR LOWER("username") = LOWER($2) RETURNING id, email, username, role;',
      [role, emailOrUsername]
    );

    if (res.rows.length === 0) {
      console.error(`User "${emailOrUsername}" not found.`);
      process.exit(1);
    }

    console.log(`Successfully updated user role:`, res.rows[0]);
  } catch (err) {
    console.error('Failed to update user role:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
