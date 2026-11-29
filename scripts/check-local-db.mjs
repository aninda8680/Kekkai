import 'dotenv/config';

const { DATABASE_URL, DEV_DB_USER, DEV_DB_PASSWORD, DEV_DB_NAME } = process.env;
let safe = Boolean(DATABASE_URL && DEV_DB_USER && DEV_DB_PASSWORD && DEV_DB_NAME);
if (safe) {
  try {
    const url = new URL(DATABASE_URL);
    safe = ['postgres:', 'postgresql:'].includes(url.protocol) &&
      ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname.toLowerCase()) &&
      (!url.port || url.port === '5432') &&
      decodeURIComponent(url.username) === DEV_DB_USER &&
      decodeURIComponent(url.password) === DEV_DB_PASSWORD &&
      decodeURIComponent(url.pathname.slice(1)) === DEV_DB_NAME;
  } catch { safe = false; }
}

if (!safe) {
  process.stderr.write('Refusing local migration: DATABASE_URL must match the configured loopback development database\n');
  process.exitCode = 1;
} else {
  process.stdout.write('Local database target validated without printing values\n');
}
