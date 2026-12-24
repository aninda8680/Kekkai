// Run before Docker Compose with the same protected env file. Never print values.
const failures = [];
const env = process.env;

function requireValue(name) {
  const value = env[name]?.trim();
  if (!value) failures.push(`${name} is required`);
  return value || '';
}

function parseUrl(name, protocols) {
  const raw = requireValue(name);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!protocols.includes(url.protocol) || !url.hostname) throw new Error();
    return url;
  } catch {
    failures.push(`${name} has an invalid scheme or host`);
    return null;
  }
}

function isLoopback(hostname) {
  return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname.toLowerCase());
}

function checkOrigin(name) {
  const url = parseUrl(name, ['https:']);
  if (url && (url.username || url.password || url.pathname !== '/' || url.search || url.hash)) {
    failures.push(`${name} must be a bare HTTPS origin`);
  }
  if (url && isLoopback(url.hostname)) failures.push(`${name} cannot target loopback`);
  return url?.origin;
}

const deployEnv = requireValue('DEPLOY_ENV');
if (deployEnv && !['staging', 'production'].includes(deployEnv)) failures.push('DEPLOY_ENV must be staging or production');
if (requireValue('DEPLOY_PROJECT') !== `cloak-env-${deployEnv}`) failures.push('DEPLOY_PROJECT must match DEPLOY_ENV');

for (const name of ['API_IMAGE', 'WEB_IMAGE']) {
  if (!/^\S+@sha256:[a-f0-9]{64}$/.test(requireValue(name))) failures.push(`${name} must use an immutable sha256 image digest`);
}

const db = parseUrl('DATABASE_URL', ['postgres:', 'postgresql:']);
if (db) {
  if (isLoopback(db.hostname)) failures.push('DATABASE_URL cannot target loopback');
  if (!db.username || !db.password || db.pathname.length < 2 || db.searchParams.get('sslmode') !== 'verify-full' ||
      db.searchParams.has('ssl') || db.searchParams.has('host')) {
    failures.push('DATABASE_URL requires credentials, database, sslmode=verify-full, and no TLS/host override');
  }
  if (db.hostname !== requireValue('EXPECTED_DB_HOST')) failures.push('DATABASE_URL host does not match EXPECTED_DB_HOST');
}

const redis = parseUrl('REDIS_URL', ['rediss:']);
if (redis) {
  if (isLoopback(redis.hostname)) failures.push('REDIS_URL cannot target loopback');
  if (!redis.password) failures.push('REDIS_URL requires authentication');
  if (redis.hostname !== requireValue('EXPECTED_REDIS_HOST')) failures.push('REDIS_URL host does not match EXPECTED_REDIS_HOST');
}

checkOrigin('API_URL');
const smtp = parseUrl('SMTP_URL', ['smtp:', 'smtps:']);
if (smtp && (!smtp.username || !smtp.password || (smtp.pathname && smtp.pathname !== '/') || smtp.search || smtp.hash)) {
  failures.push('SMTP_URL requires credentials and no path, query or fragment');
}
if (!/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(requireValue('EMAIL_FROM'))) {
  failures.push('EMAIL_FROM must be a sender email address');
}
const frontendOrigin = checkOrigin('FRONTEND_URL');
const allowed = requireValue('ALLOWED_ORIGINS').split(',').map((item) => item.trim()).filter(Boolean);
if (!allowed.length || allowed.some((item) => {
  try { const url = new URL(item.trim()); return url.origin !== item.trim() || url.protocol !== 'https:'; }
  catch { return true; }
})) failures.push('ALLOWED_ORIGINS must contain only bare HTTPS origins');
if (frontendOrigin && !allowed.includes(frontendOrigin)) failures.push('ALLOWED_ORIGINS must include FRONTEND_URL');

const jwtSecret = requireValue('JWT_SECRET');
if (jwtSecret.length < 32) failures.push('JWT_SECRET must be at least 32 characters');
const kek = env.MASTER_KEK?.trim() || '';
const ring = env.MASTER_KEKS?.trim() || '';
let keyValues = [];
if (Boolean(kek) === Boolean(ring)) failures.push('Set exactly one of MASTER_KEK or MASTER_KEKS');
if (kek && !/^[a-f0-9]{64}$/i.test(kek)) failures.push('MASTER_KEK must be 64 hex characters');
if (kek) keyValues = [kek];
if (ring) {
  try {
    const parsed = JSON.parse(ring);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object' ||
        !Object.keys(parsed).length || Object.values(parsed).some((value) => typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) ||
        !parsed[requireValue('ACTIVE_KEK_VERSION')]) throw new Error();
    keyValues = Object.values(parsed);
  } catch { failures.push('MASTER_KEKS or ACTIVE_KEK_VERSION is invalid'); }
}
const auditKey = requireValue('AUDIT_HMAC_KEY');
if (auditKey.length < 32 || auditKey === jwtSecret || keyValues.includes(auditKey)) failures.push('AUDIT_HMAC_KEY must be distinct and at least 32 characters');
if (keyValues.includes(jwtSecret)) failures.push('JWT_SECRET must be distinct from every KEK');
requireValue('AUDIT_HMAC_KEY_VERSION');

const ports = ['API_LOOPBACK_PORT', 'WEB_LOOPBACK_PORT'].map((name) => {
  const raw = requireValue(name);
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1024 || port > 65535) failures.push(`${name} must be an unprivileged host port`);
  return port;
});
if (ports[0] === ports[1]) failures.push('API_LOOPBACK_PORT and WEB_LOOPBACK_PORT must differ');
const poolMax = Number(env.DB_POOL_MAX || '10');
if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 50) failures.push('DB_POOL_MAX must be between 1 and 50');

if (failures.length) {
  for (const failure of [...new Set(failures)]) process.stderr.write(`Invalid deployment config: ${failure}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Deployment configuration validated without printing values\n');
}
