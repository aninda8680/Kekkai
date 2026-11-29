/**
 * CLI credential storage — P0.8.
 *
 * Priority:
 *  1. OS keychain (Windows Credential Manager / macOS Keychain / libsecret via `keytar`)
 *  2. File fallback (~/.cloak-env/credentials) with enforced permissions + warning
 *
 * Non-secret data (API URL, active projectId/envId) stays in ~/.cloak-env/config.json always.
 * The config.json file never contains tokens or refresh tokens.
 *
 * `cloak-env doctor` reports which backend is active.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';

const CONFIG_DIR = path.join(os.homedir(), '.cloak-env');
const CRED_FILE = path.join(CONFIG_DIR, 'credentials');
const SERVICE_NAME = 'cloak-env-cli';
const ACCOUNT_ACCESS = 'access_token';
const ACCOUNT_REFRESH = 'refresh_token';

export type StorageBackend = 'keychain' | 'file' | 'none';

let _keytar: any = null;
let _keytarTested = false;
let _backend: StorageBackend = 'none';

async function getKeytar(): Promise<any> {
  if (_keytarTested) return _keytar;
  _keytarTested = true;
  try {
    _keytar = await import('keytar');
    _backend = 'keychain';
    return _keytar;
  } catch {
    _keytar = null;
    _backend = 'file';
    return null;
  }
}

export async function getStorageBackend(): Promise<StorageBackend> {
  await getKeytar();
  return _backend;
}

// ─── OS Keychain ──────────────────────────────────────────────────────────

async function keychainGet(account: string): Promise<string | null> {
  const keytar = await getKeytar();
  if (!keytar) return null;
  try {
    return await keytar.getPassword(SERVICE_NAME, account);
  } catch { return null; }
}

async function keychainSet(account: string, value: string): Promise<boolean> {
  const keytar = await getKeytar();
  if (!keytar) return false;
  try {
    await keytar.setPassword(SERVICE_NAME, account, value);
    return true;
  } catch { return false; }
}

async function keychainDelete(account: string): Promise<boolean> {
  const keytar = await getKeytar();
  if (!keytar) return false;
  try {
    await keytar.deletePassword(SERVICE_NAME, account);
    return true;
  } catch { return false; }
}

// ─── File Fallback ────────────────────────────────────────────────────────

function ensureCredDir(): void {
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') fs.chmodSync(CONFIG_DIR, 0o700);
}

function loadCredFile(): Record<string, string> {
  if (!fs.existsSync(CRED_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(CRED_FILE, 'utf8')); } catch { return {}; }
}

function saveCredFile(data: Record<string, string>): void {
  ensureCredDir();
  const temp = `${CRED_FILE}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    try {
      secureCredentialPath(temp);
      fs.writeFileSync(fd, JSON.stringify(data, null, 2));
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, CRED_FILE);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* file may not exist */ }
    throw error;
  }
}

function secureCredentialPath(filePath: string): void {
    if (process.platform === 'win32') {
      const username = os.userInfo().username;
      execFileSync('icacls', [filePath, '/inheritance:r', '/grant:r', `${username}:F`], { stdio: 'ignore' });
    } else {
      fs.chmodSync(filePath, 0o600);
    }
}

function fileGet(key: string): string | null {
  const data = loadCredFile();
  return data[key] ?? null;
}

function fileSet(key: string, value: string): void {
  const data = loadCredFile();
  data[key] = value;
  saveCredFile(data);
}

function fileDelete(key: string): void {
  const data = loadCredFile();
  delete data[key];
  saveCredFile(data);
}

// ─── Public API ───────────────────────────────────────────────────────────

export async function storeAccessToken(token: string): Promise<void> {
  const ok = await keychainSet(ACCOUNT_ACCESS, token);
  if (ok) {
    if (fs.existsSync(CRED_FILE)) fileDelete(ACCOUNT_ACCESS);
  } else {
    warnFileStorage();
    fileSet(ACCOUNT_ACCESS, token);
  }
}

export async function getAccessToken(): Promise<string | null> {
  const chainToken = await keychainGet(ACCOUNT_ACCESS);
  if (chainToken) return chainToken;
  return fileGet(ACCOUNT_ACCESS);
}

export async function storeRefreshToken(token: string): Promise<void> {
  const ok = await keychainSet(ACCOUNT_REFRESH, token);
  if (ok) {
    if (fs.existsSync(CRED_FILE)) fileDelete(ACCOUNT_REFRESH);
  } else {
    warnFileStorage();
    fileSet(ACCOUNT_REFRESH, token);
  }
}

export async function getRefreshToken(): Promise<string | null> {
  const chainToken = await keychainGet(ACCOUNT_REFRESH);
  if (chainToken) return chainToken;
  return fileGet(ACCOUNT_REFRESH);
}

export async function clearCredentials(): Promise<void> {
  await keychainDelete(ACCOUNT_ACCESS);
  await keychainDelete(ACCOUNT_REFRESH);
  if ((await keychainGet(ACCOUNT_ACCESS)) || (await keychainGet(ACCOUNT_REFRESH))) {
    throw new Error('Could not clear OS keychain credentials');
  }
  fileDelete(ACCOUNT_ACCESS);
  fileDelete(ACCOUNT_REFRESH);
}

let _warned = false;
function warnFileStorage(): void {
  if (_warned) return;
  _warned = true;
  const platform = process.platform;
  const hint = platform === 'win32'
    ? 'Install keytar to use Windows Credential Manager: npm i -g keytar'
    : platform === 'darwin'
    ? 'Install keytar to use macOS Keychain: npm i -g keytar'
    : 'Install keytar + libsecret for OS keyring: sudo apt install libsecret-1-dev && npm i -g keytar';

  process.stderr.write(
    `\n⚠  CLOAK-ENV: keytar not available — storing credentials in ${CRED_FILE}\n` +
    `   Restricted file permissions applied, but OS keychain is more secure.\n` +
    `   ${hint}\n\n`
  );
}
