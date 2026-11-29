/**
 * Redacting logger middleware.
 *
 * Patches console.log/error/warn/info to strip:
 *   - Authorization headers and Bearer tokens
 *   - Base64-shaped strings ≥32 chars (secret/ciphertext shape)
 *   - Strings matching common secret patterns (hex 40+ chars, etc.)
 *
 * Install this BEFORE any other middleware so all log output is scrubbed.
 * A test that fails CI if a secret-shaped string appears in stdout during
 * the test suite should import and call installRedactingLogger() before tests.
 */

const REDACTED = '[REDACTED]';

// Patterns that should never appear in logs
const SECRET_PATTERNS: RegExp[] = [
  // Bearer tokens in headers
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  // Base64 blobs ≥32 chars (ciphertext, wrapped DEK shapes)
  /[A-Za-z0-9+/]{32,}={0,2}/g,
  // Long hex strings ≥40 chars (SHA-256 hashes, opaque tokens)
  /[0-9a-f]{40,}/gi,
  // JWT-shaped strings
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  // PostgreSQL / Redis URLs with embedded credentials
  /(postgres(?:ql)?|rediss?):\/\/[^:\s]+:[^@\s]+@/gi,
];

const SENSITIVE_KEY_RE = /^(password|passwordhash|token|accesstoken|refreshtoken|secret|authorization|cookie|kek|dek|wrappeddek|ciphertext|jwt|sessiontoken|totpsecret|recoverycodes|audithmackey|master_kek|jwt_secret)$/i;

function redactString(value: string): string {
  let result = value;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, REDACTED);
  }
  return result;
}

function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= 4) return '[Truncated]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY_RE.test(k) ? REDACTED : redact(v, depth + 1, seen);
  }
  return out;
}

function wrapLogger(original: (...args: unknown[]) => void) {
  return (...args: unknown[]) => {
    const cleaned = args.map((a) => redact(a));
    original.apply(console, cleaned);
  };
}

let installed = false;

export function installRedactingLogger(): void {
  if (installed) return;
  installed = true;
  console.log = wrapLogger(console.log.bind(console));
  console.error = wrapLogger(console.error.bind(console));
  console.warn = wrapLogger(console.warn.bind(console));
  console.info = wrapLogger(console.info.bind(console));
}

export function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? (redact(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}

export { redact };
