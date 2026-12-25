#!/usr/bin/env node

/**
 * CLOAK-ENV CLI — complete implementation
 *
 * Security design:
 *  - Login uses device-code flow — the CLI process NEVER handles a raw password
 *  - Non-secret config stored at ~/.cloak-env/config.json; tokens use the OS keychain or restricted fallback
 *  - All destructive operations require confirmation unless --yes
 *  - .gitignore checked before writing .env
 *  - Every secret access is audit-logged server-side
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import Table from 'cli-table3';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { execSync, execFileSync, spawn, spawnSync } from 'node:child_process';
import { getAccessToken, getRefreshToken, storeAccessToken, storeRefreshToken, clearCredentials } from './credentials.js';

// ─── Configuration ─────────────────────────────────────────────────────────

let globalConfigCache: GlobalConfig | null = null;
const CONFIG_DIR = path.join(os.homedir(), '.cloak-env');
const GLOBAL_CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
const LOCAL_CONFIG_FILE = '.cloak-env/config.json';

/**
 * Single source of truth for the CLOAK-ENV host.
 * Priority order:
 *  1. --host flag (passed at runtime or via runAuthLogin)
 *  2. CLOAK_ENV_HOST env var
 *  3. GHOST_ENV_HOST env var (deprecated fallback with one-time warning)
 *  4. Per-project .cloak-env/config.json host
 *  5. config.host (saved after cloak-env auth login in ~/.cloak-env/config.json)
 *  6. Default production host
 */
const DEFAULT_HOST = 'https://cloak-env.onrender.com';
const DEFAULT_WEB_URL = 'https://cloak-env.vercel.app';
const LOCAL_HOST = 'http://localhost:4000';
let runtimeHostOverride: string | undefined;
let warnedGhostEnvHost = false;
let warnedGhostEnvToken = false;

function setRuntimeHost(host?: string): void {
  if (host) runtimeHostOverride = host.trim();
}

function getHost(): string {
  if (runtimeHostOverride) return runtimeHostOverride;
  if (process.env.CLOAK_ENV_HOST) return process.env.CLOAK_ENV_HOST.trim();
  if (process.env.GHOST_ENV_HOST) {
    if (!warnedGhostEnvHost) {
      console.warn(chalk.yellow('⚠ Warning: GHOST_ENV_HOST is deprecated. Use CLOAK_ENV_HOST.'));
      warnedGhostEnvHost = true;
    }
    return process.env.GHOST_ENV_HOST.trim();
  }
  const local = loadLocalConfig();
  if (local?.host) return local.host.trim();
  const config = loadGlobalConfig();
  if (config.host) return config.host.trim();
  if (config.apiUrl) return config.apiUrl.trim();  // migrate legacy apiUrl transparently
  return DEFAULT_HOST;
}

/** The URL the CLI calls for API requests. */
function getApiUrl(): string {
  return getHost();
}

/** The web app frontend URL for dashboards, settings, and browser flows. */
function getWebUrl(): string {
  if (process.env.CLOAK_ENV_WEB_URL) return process.env.CLOAK_ENV_WEB_URL.trim().replace(/\/+$/, '');
  const config = loadGlobalConfig();
  if (config.webUrl) return config.webUrl.trim().replace(/\/+$/, '');
  const host = getHost().replace(/\/+$/, '');
  if (host.includes('localhost:4000')) return host.replace('4000', '3000');
  if (host.includes('127.0.0.1:4000')) return host.replace('4000', '3000');
  if (host === DEFAULT_HOST) return DEFAULT_WEB_URL;
  if (host.includes('://api.')) return host.replace('://api.', '://app.');
  return host.replace(/\/api\/?$/, '');
}

interface GlobalConfig {
  host?: string;           // canonical CLOAK-ENV host (replaces apiUrl)
  apiUrl?: string;         // DEPRECATED — kept for backward compat, migrated on read
  webUrl?: string;         // Web frontend URL (dashboard / settings)
  user?: {
    id: string;
    email: string;
    username?: string;
  };
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;      // ms timestamp for auth status without network call
  email?: string;          // DEPRECATED — kept for backward compat (use user.email)
  username?: string;
  lastUpdateCheck?: number;
  latestVersion?: string;
}

interface LocalConfig {
  projectId: string;
  projectName: string;
  environmentId: string;
  environmentName: string;
  host?: string;
  vaultRevision?: number | string;
}

// ─── Config Helpers ────────────────────────────────────────────────────────

function ensureConfigDir(): void {
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
  try { fs.chmodSync(CONFIG_DIR, 0o700); } catch { /* not all OSes support this */ }
}

function loadGlobalConfig(): GlobalConfig {
  if (globalConfigCache) return globalConfigCache;
  ensureConfigDir();
  if (!fs.existsSync(GLOBAL_CONFIG_PATH)) return {};
  try {
    const c = JSON.parse(fs.readFileSync(GLOBAL_CONFIG_PATH, 'utf8'));
    globalConfigCache = c;
    return c;
  } catch { return {}; }
}

function saveGlobalConfig(config: GlobalConfig): void {
  ensureConfigDir();
  const { accessToken: _accessToken, refreshToken: _refreshToken, ...publicConfig } = config;
  fs.writeFileSync(GLOBAL_CONFIG_PATH, JSON.stringify(publicConfig, null, 2), { mode: 0o600 });
  globalConfigCache = config;
}

async function initializeCredentials(): Promise<void> {
  const config = loadGlobalConfig();
  // Migrate older CLI installations only after both credentials are stored securely.
  if (config.accessToken) await storeAccessToken(config.accessToken);
  if (config.refreshToken) await storeRefreshToken(config.refreshToken);
  if (config.accessToken || config.refreshToken) saveGlobalConfig(config);
  config.accessToken = await getAccessToken() ?? undefined;
  config.refreshToken = await getRefreshToken() ?? undefined;
  globalConfigCache = config;
}

function loadLocalConfig(): LocalConfig | null {
  if (!fs.existsSync(LOCAL_CONFIG_FILE)) return null;
  try { return JSON.parse(fs.readFileSync(LOCAL_CONFIG_FILE, 'utf8')); } catch { return null; }
}

function saveLocalConfig(config: LocalConfig): void {
  const dir = path.dirname(LOCAL_CONFIG_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LOCAL_CONFIG_FILE, JSON.stringify(config, null, 2));
}

function getToken(): string | undefined {
  if (process.env.CLOAK_ENV_TOKEN) return process.env.CLOAK_ENV_TOKEN.trim();
  if (process.env.GHOST_ENV_TOKEN) {
    if (!warnedGhostEnvToken) {
      console.warn(chalk.yellow('⚠ Warning: GHOST_ENV_TOKEN is deprecated. Use CLOAK_ENV_TOKEN.'));
      warnedGhostEnvToken = true;
    }
    return process.env.GHOST_ENV_TOKEN.trim();
  }
  const config = loadGlobalConfig();
  return config.accessToken;
}

function requireToken(): string {
  const token = getToken();
  if (!token) {
    console.error(chalk.red('✗ Not logged in. Run: cloak-env auth login'));
    process.exit(1);
  }
  return token;
}

function requireLocalConfig(): LocalConfig {
  const config = loadLocalConfig();
  if (!config) {
    console.error(chalk.red('✗ No project linked. Run: cloak-env init'));
    process.exit(1);
  }
  return config;
}

function getOptionalLocalConfig(): LocalConfig | null {
  const config = loadLocalConfig();
  if (!config) {
    if (getToken()) return null; // allow fallback for service tokens
    console.error(chalk.red('✗ No project linked. Run: cloak-env init'));
    process.exit(1);
  }
  return config;
}

// ─── Environment & Diff Helpers ──────────────────────────────────────────

async function resolveEnvironment(
  token: string,
  local: LocalConfig,
  envOverride?: string
): Promise<{ id: string; name: string; protected: boolean }> {
  const targetName = envOverride || local.environmentName;
  const envRes = await apiFetch(`/api/projects/${local.projectId}/environments`, {}, token);
  if (!envRes.ok) {
    console.error(chalk.red(`✗ Failed to fetch environments for project '${local.projectName}'`));
    process.exit(1);
  }
  const envs: Array<{ id: string; name: string; protected?: boolean }> = await envRes.json();
  const found = envs.find((e) => e.name.toLowerCase() === targetName.toLowerCase() || e.id === targetName);
  if (!found) {
    console.error(chalk.red(`✗ Environment '${targetName}' not found in project '${local.projectName}'.`));
    console.error(chalk.gray(`Available environments: ${envs.map((e) => e.name).join(', ')}`));
    process.exit(1);
  }
  return {
    id: found.id,
    name: found.name,
    protected: found.protected ?? (found.name.toLowerCase() === 'production'),
  };
}

interface SecretDiffItem {
  key: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
}

interface SecretComparison {
  items: SecretDiffItem[];
  added: string[];    // in vault, not local
  removed: string[];  // in local, not in vault
  changed: string[];  // in both, values differ
  unchanged: string[];// in both, values match
}

function compareSecrets(
  local: Record<string, string>,
  remote: Record<string, string>
): SecretComparison {
  const allKeys = Array.from(new Set([...Object.keys(local), ...Object.keys(remote)])).sort();
  const items: SecretDiffItem[] = [];
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  const unchanged: string[] = [];

  for (const key of allKeys) {
    if (!(key in local)) {
      items.push({ key, status: 'added' });
      added.push(key);
    } else if (!(key in remote)) {
      items.push({ key, status: 'removed' });
      removed.push(key);
    } else if (local[key] !== remote[key]) {
      items.push({ key, status: 'changed' });
      changed.push(key);
    } else {
      items.push({ key, status: 'unchanged' });
      unchanged.push(key);
    }
  }

  return { items, added, removed, changed, unchanged };
}

// ─── API Helpers ───────────────────────────────────────────────────────────

let inflightRefresh: Promise<{ ok: boolean; accessToken?: string; clearLocal?: boolean }> | null = null;

async function refreshSessionToken(): Promise<{ ok: boolean; accessToken?: string; clearLocal?: boolean }> {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = (async () => {
    const config = loadGlobalConfig();
    if (!config.refreshToken) return { ok: false, clearLocal: false };

    let refreshRes: Response;
    try {
      refreshRes = await fetch(`${getApiUrl()}/oauth/token/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: config.refreshToken }),
      });
    } catch {
      // Transient network interruption: preserve existing local credentials
      return { ok: false, clearLocal: false };
    }

    if (refreshRes.status === 401 || refreshRes.status === 403) {
      await clearCredentials();
      config.accessToken = undefined;
      config.refreshToken = undefined;
      delete config.expiresAt;
      saveGlobalConfig(config);
      return { ok: false, clearLocal: true };
    }

    if (!refreshRes.ok) {
      // 5xx or transient server error: preserve local credentials
      return { ok: false, clearLocal: false };
    }

    const refreshData = await refreshRes.json().catch(() => null);
    if (!refreshData?.accessToken) {
      return { ok: false, clearLocal: false };
    }

    await storeAccessToken(refreshData.accessToken);
    if (refreshData.refreshToken) await storeRefreshToken(refreshData.refreshToken);
    config.accessToken = refreshData.accessToken;
    if (refreshData.refreshToken) config.refreshToken = refreshData.refreshToken;
    delete config.expiresAt;
    saveGlobalConfig(config);
    return { ok: true, accessToken: refreshData.accessToken };
  })().finally(() => {
    inflightRefresh = null;
  });
  return inflightRefresh;
}

async function apiFetch(
  endpoint: string,
  options: RequestInit = {},
  token?: string
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(options.headers as Record<string, string>),
  };
  let res = await fetch(`${getApiUrl()}${endpoint}`, { ...options, headers });

  // Auto-refresh on 401 (once), unless using a static service token override
  const isStaticToken = !!(process.env.CLOAK_ENV_TOKEN || process.env.GHOST_ENV_TOKEN);
  if (res.status === 401 && token && !isStaticToken) {
    const refreshed = await refreshSessionToken();
    if (refreshed.ok && refreshed.accessToken) {
      headers['Authorization'] = `Bearer ${refreshed.accessToken}`;
      res = await fetch(`${getApiUrl()}${endpoint}`, { ...options, headers });
    }
  }

  return res;
}

// ─── Gitignore Check ───────────────────────────────────────────────────────

function isInGitignore(pattern: string): boolean {
  const gitignorePath = path.join(process.cwd(), '.gitignore');
  if (!fs.existsSync(gitignorePath)) return false;
  const cleanPattern = pattern.replace(/^\//, '').replace(/\/$/, '');
  const content = fs.readFileSync(gitignorePath, 'utf8');
  return content.split('\n').some((line) => {
    const cleanLine = line.trim().replace(/^\//, '').replace(/\/$/, '');
    return cleanLine === cleanPattern;
  });
}

function warnGitignore(file: string): void {
  if (!isInGitignore(file)) {
    console.warn(chalk.yellow(`⚠ Warning: '${file}' is not in .gitignore — run: echo '${file}' >> .gitignore`));
  }
}

// ─── Env File Helpers ──────────────────────────────────────────────────────

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const result: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    result[key] = value;
  }
  return result;
}

function secureFilePermissions(filePath: string): void {
  if (process.platform === 'win32') {
    const username = os.userInfo().username;
    execFileSync('icacls', [filePath, '/inheritance:r', '/grant:r', `${username}:(R,W)`], { stdio: 'ignore' });
  } else {
    fs.chmodSync(filePath, 0o600);
  }
}

function copyToClipboard(text: string): void {
  try {
    if (process.platform === 'win32') {
      execSync('clip', { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
    } else if (process.platform === 'darwin') {
      execSync('pbcopy', { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
    } else {
      try {
        execSync('xclip -selection clipboard', { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
      } catch {
        try {
          execSync('xsel --clipboard --input', { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
        } catch {
          execSync('wl-copy', { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
        }
      }
    }
  } catch {
    // clipboard utility fallback
  }
}

function writeEnvFile(filePath: string, secrets: Record<string, string>): void {
  const lines = Object.entries(secrets).map(([k, v]) => `${k}=${v}`);
  if (!fs.existsSync(filePath)) {
    const fd = fs.openSync(filePath, 'wx', 0o600);
    try {
      secureFilePermissions(filePath);
      fs.writeFileSync(fd, lines.join('\n') + '\n');
    } finally { fs.closeSync(fd); }
  } else {
    secureFilePermissions(filePath);
    fs.writeFileSync(filePath, lines.join('\n') + '\n', { mode: 0o600 });
  }
}

function backupEnvFile(filePath: string): string {
  const backupPath = `${filePath}.bak`;
  secureFilePermissions(filePath);
  const bytes = fs.readFileSync(filePath);
  if (!fs.existsSync(backupPath)) {
    const fd = fs.openSync(backupPath, 'wx', 0o600);
    try {
      secureFilePermissions(backupPath);
      fs.writeFileSync(fd, bytes);
    } finally { fs.closeSync(fd); }
  } else {
    secureFilePermissions(backupPath);
    fs.writeFileSync(backupPath, bytes, { mode: 0o600 });
  }
  return backupPath;
}

async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.on('close', () => resolve(answer));
      rl.close();
    });
  });
}

async function confirm(message: string, defaultNo = true): Promise<boolean> {
  const suffix = defaultNo ? chalk.gray(' [y/N] ') : chalk.gray(' [Y/n] ');
  const answer = await prompt(message + suffix);
  const lower = answer.trim().toLowerCase();
  if (defaultNo) return lower === 'y' || lower === 'yes';
  return lower !== 'n' && lower !== 'no';
}

function parseProjectTarget(input: string): { projectIdOrSlug: string; envName?: string } {
  let trimmed = input.trim();
  trimmed = trimmed.replace(/^["']|["']$/g, '');

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsedUrl = new URL(trimmed);
      const envFromQuery = parsedUrl.searchParams.get('env');
      // Match /dashboard/projects/:idOrSlug or /projects/:idOrSlug
      const match = parsedUrl.pathname.match(/(?:\/dashboard)?\/projects\/([^/?#]+)(?:\/environments\/([^/?#]+))?/i);
      if (match && match[1]) {
        return {
          projectIdOrSlug: decodeURIComponent(match[1]),
          envName: match[2] ? decodeURIComponent(match[2]) : (envFromQuery || undefined),
        };
      }
      // Or pathname like /portfolio
      const cleanPath = parsedUrl.pathname.replace(/^\/|\/$/g, '');
      if (cleanPath && !cleanPath.includes('/')) {
        return { projectIdOrSlug: decodeURIComponent(cleanPath), envName: envFromQuery || undefined };
      }
    } catch {
      // Fallback
    }
  }
  return { projectIdOrSlug: trimmed };
}

async function promptPassword(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return prompt(question);
  }

  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let password = '';
    const onData = (ch: string) => {
      if (ch === '\n' || ch === '\r' || ch === '\u0004') {
        stdin.setRawMode(wasRaw || false);
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(password);
      } else if (ch === '\u0003') { // Ctrl+C
        stdin.setRawMode(wasRaw || false);
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        process.exit(1);
      } else if (ch === '\u0008' || ch === '\x7f') { // Backspace
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        password += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

async function verifyAccountPassword(
  token: string,
  promptText = 'Enter account password to authorize vault sync: '
): Promise<boolean> {
  // Service tokens (CI/CD machine credentials) do not have account passwords
  if (token.startsWith('cloak_svc_') || token.startsWith('cloak-env_svc_')) {
    return true;
  }

  // Allow environment variable for scripts/automation
  let password = process.env.CLOAK_ENV_PASSWORD;
  if (!password) {
    if (!process.stdin.isTTY) {
      console.error(chalk.red('✗ Account password required for this action. Set CLOAK_ENV_PASSWORD or run interactively.'));
      return false;
    }
    password = await promptPassword(chalk.bold(`🔒 Security Check — ${promptText}`));
  }

  if (!password || password.trim() === '') {
    console.error(chalk.red('✗ Password cannot be empty. Operation aborted.'));
    return false;
  }

  const spinner = ora('Verifying account credentials...').start();
  const res = await apiFetch('/api/auth/verify-password', {
    method: 'POST',
    body: JSON.stringify({ password }),
  }, token);
  spinner.stop();

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error(chalk.red(`✗ Authentication failed: ${err.error || 'Incorrect account password'}. Operation aborted.`));
    return false;
  }

  console.log(chalk.green('  ✓ Account password verified'));
  return true;
}

async function confirmActionWithEnv(opts: {
  action: string;
  projectName: string;
  envName: string;
  isProtected: boolean;
  yes?: boolean;
  confirmEnv?: string;
}): Promise<boolean> {
  const { action, projectName, envName, isProtected, yes, confirmEnv } = opts;
  if (isProtected) {
    if (confirmEnv) {
      if (confirmEnv.trim().toLowerCase() === envName.trim().toLowerCase()) return true;
      console.error(chalk.red(`✗ Confirmation failed: --confirm-env '${confirmEnv}' does not match protected environment '${envName}'`));
      return false;
    }
    if (!process.stdin.isTTY) {
      console.error(chalk.red(`✗ Environment '${envName}' is protected. Non-interactive commands require --confirm-env ${envName}`));
      return false;
    }
    console.log(chalk.yellow(`\n⚠  Environment '${envName}' in project '${projectName}' is PROTECTED.`));
    const typed = await prompt(`Type '${chalk.bold(envName)}' to confirm ${action}: `);
    if (typed.trim().toLowerCase() !== envName.trim().toLowerCase()) {
      console.log(chalk.gray('Confirmation mismatch. Operation cancelled.'));
      return false;
    }
    return true;
  }
  if (yes) return true;
  return await confirm(`${action} in ${chalk.bold(projectName)} [${chalk.bold(envName)}]?`);
}

// ─── Program ───────────────────────────────────────────────────────────────

const program = new Command();

const cliPackageVersion = (() => {
  try {
    const pkgPath = new URL('../package.json', import.meta.url);
    return (JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string }).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

program
  .name('cloak-env')
  .description(chalk.bold('CLOAK-ENV') + ' — Secure developer secret vault')
  .version(cliPackageVersion)
  .addHelpText('after', `\nDashboard: ${DEFAULT_WEB_URL}\n`);

// ─── AUTH COMMAND GROUP ────────────────────────────────────────────────────

const authCmd = program.command('auth').description('Manage authentication');

// ─── auth login ────────────────────────────────────────────────────────────

async function runAuthLogin(opts: {
  noBrowser?: boolean;
  api?: string;
  host?: string;
  local?: boolean;
}) {
  // ── Resolve the host for this session ──
  const explicitHost = opts.host || opts.api;
  const sessionHost = explicitHost
    || (opts.local ? LOCAL_HOST : undefined)
    || (!process.env.CLOAK_ENV_HOST && !process.env.GHOST_ENV_HOST ? DEFAULT_HOST : undefined);
  if (sessionHost) {
    setRuntimeHost(sessionHost);
    process.env.CLOAK_ENV_HOST = sessionHost;
  }

  const apiUrl = getApiUrl();

  // ── Step 1: Initiate device-code flow ──
  const spinner = ora({ text: `Connecting to ${chalk.cyan(apiUrl)}...`, color: 'cyan' }).start();

  let initData: {
    device_code: string; user_code: string; verification_uri: string;
    expires_in: number; interval: number;
    deviceCode?: string; userCode?: string; expiresIn?: number;
    verificationUrl?: string;
  };

  try {
    const res = await fetch(`${apiUrl}/oauth/device/code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      spinner.fail('Failed to start authentication flow');
      process.exit(1);
    }
    initData = await res.json();
  } catch {
    spinner.fail(`Cannot reach CLOAK-ENV server at ${apiUrl}. Check your connection or pass --host <url>.`);
    process.exit(1);
  }

  spinner.stop();

  // Normalize between new and legacy response shapes
  const deviceCode     = initData.device_code  || initData.deviceCode!;
  const userCode       = initData.user_code     || initData.userCode!;
  const expiresIn      = initData.expires_in    || initData.expiresIn!;
  const serverInterval = initData.interval || 5;
  // The server knows the correct frontend URL — always use it for the browser
  const browserUrl     = initData.verification_uri || initData.verificationUrl
    || `${getWebUrl()}/login/device`;

  // ── Step 2: Display GitHub-style prompt ──
  console.log('');
  console.log(chalk.bold('CLOAK-ENV Authentication'));
  console.log('');
  console.log('First, copy your one-time code:');
  console.log('');
  console.log('  ' + chalk.bgCyan.black.bold(` ${userCode} `));
  console.log('');

  if (opts.noBrowser) {
    console.log('Open this URL in your browser:');
    console.log('');
    console.log('  ' + chalk.cyan(browserUrl));
    console.log('');
    console.log('Enter the code above when prompted.');
  } else {
    console.log('Opening:');
    console.log('  ' + chalk.cyan(browserUrl));
    console.log('');
    try {
      if (process.platform === 'win32') execSync(`start "" "${browserUrl}"`, { stdio: 'ignore' });
      else if (process.platform === 'darwin') execSync(`open "${browserUrl}"`, { stdio: 'ignore' });
      else execSync(`xdg-open "${browserUrl}"`, { stdio: 'ignore' });
    } catch {
      console.log(chalk.gray('  (Could not open browser automatically — please open the URL above manually)'));
    }
  }

  // ── Step 3: Poll for authorization ──
  const pollSpinner = ora({ text: 'Waiting for authentication...', color: 'cyan' }).start();
  let pollInterval = serverInterval * 1000;
  const deadline = Date.now() + expiresIn * 1000;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, pollInterval));

    let pollRes: Response;
    try {
      pollRes = await fetch(`${apiUrl}/oauth/device/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_code: deviceCode }),
      });
    } catch {
      continue; // Network blip — keep trying until deadline
    }

    if (pollRes.status === 202) continue; // pending

    let pollData: Record<string, unknown>;
    try { pollData = await pollRes.json(); } catch { continue; }

    // slow_down: server wants us to back off
    if (pollData.status === 'slow_down' && typeof pollData.interval === 'number') {
      pollInterval = (pollData.interval as number) * 1000;
      continue;
    }

    if (pollData.status === 'expired') {
      pollSpinner.fail('Authentication request expired.');
      console.log('');
      console.log(chalk.gray(`Run ${chalk.bold('cloak-env auth login')} to try again.`));
      process.exit(1);
    }

    if (pollRes.ok && pollData.status === 'authorized') {
      const accessToken  = (pollData.access_token  || pollData.accessToken)  as string;
      const refreshToken = (pollData.refresh_token || pollData.refreshToken) as string;
      const tokenExpiresIn = (pollData.expires_in || 900) as number;

      // ── Step 4: Fetch user info ──
      pollSpinner.text = 'Fetching account info...';
      let userEmail = '';
      let username = '';
      let userId = '';
      let frontendUrl = '';
      try {
        const meRes = await fetch(`${apiUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (meRes.ok) {
          const me = await meRes.json();
          userEmail = me.email || '';
          username  = me.username || '';
          userId    = me.id    || '';
          if (typeof me.frontendUrl === 'string') {
            frontendUrl = me.frontendUrl.trim().replace(/\/+$/, '');
          }
        }
      } catch { /* non-fatal */ }

      // ── Step 5: Save credentials ──
      const config = loadGlobalConfig();
      const resolvedHost = sessionHost || apiUrl || DEFAULT_HOST;
      const normalizedResolvedHost = resolvedHost.replace(/\/+$/, '');
      if (frontendUrl) {
        config.webUrl = frontendUrl;
      } else if (normalizedResolvedHost === DEFAULT_HOST) {
        config.webUrl = DEFAULT_WEB_URL;
      } else if (config.host && config.host !== resolvedHost) {
        delete config.webUrl;
      }
      config.host         = resolvedHost;
      config.accessToken  = accessToken;
      config.refreshToken = refreshToken;
      delete config.expiresAt; // Access JWT expires; refresh credential is stored separately.
      if (userEmail || username) config.user = { id: userId, email: userEmail, username };
      if (username) config.username = username;
      if (userEmail) config.email = userEmail;  // legacy compat
      if (config.apiUrl && config.host) delete config.apiUrl;  // migrate legacy field
      await storeAccessToken(accessToken);
      await storeRefreshToken(refreshToken);
      saveGlobalConfig(config);

      pollSpinner.succeed(chalk.green('✓ Authentication successful.'));
      console.log('');
      const displayName = username || userEmail;
      if (displayName) console.log(`Logged in as ${chalk.bold(displayName)}`);
      return;
    }

    if (!pollRes.ok) {
      pollSpinner.fail('Authentication failed.');
      const errMsg = typeof pollData.error === 'string' ? pollData.error : '';
      if (errMsg) console.error(chalk.red(`  ${errMsg}`));
      process.exit(1);
    }
  }

  pollSpinner.fail('Authentication request expired.');
  console.log(chalk.gray(`Run ${chalk.bold('cloak-env auth login')} to try again.`));
  process.exit(1);
}

authCmd
  .command('login')
  .description('Authenticate with CLOAK-ENV (device-code flow — no password in CLI)')
  .option('--no-browser', 'Print the URL instead of opening a browser')
  .option('--host <url>', 'Use a custom CLOAK-ENV host URL')
  .option('--local', 'Use local development server (http://localhost:4000)')
  .action(async (opts) => runAuthLogin(opts));

// ─── auth status ───────────────────────────────────────────────────────────

authCmd
  .command('status')
  .description('Show current authentication state')
  .action(async () => {
    const config = loadGlobalConfig();
    const token = getToken();

    if (!token) {
      console.log('');
      console.log(chalk.yellow('Not logged in.'));
      console.log(`Run ${chalk.bold('cloak-env auth login')} to authenticate.`);
      console.log('');
      return;
    }

    let username = config.user?.username || config.username || '';
    let email = config.user?.email || config.email || '';
    let authError: string | null = null;

    // Verify token with server and refresh if needed
    try {
      const res = await apiFetch('/api/auth/me', {}, token);
      if (res.ok) {
        const me = await res.json();
        if (me.username) username = me.username;
        if (me.email) email = me.email;

        let updated = false;
        if (!config.user || config.user.username !== username || config.user.email !== email) {
          config.user = { id: me.id || config.user?.id || '', email, username };
          updated = true;
        }
        if (me.frontendUrl && config.webUrl !== me.frontendUrl) {
          config.webUrl = me.frontendUrl;
          updated = true;
        }
        if (config.expiresAt) {
          delete config.expiresAt;
          updated = true;
        }
        if (updated) saveGlobalConfig(config);
      } else if (res.status === 401) {
        authError = 'Authentication token is invalid or has been revoked. Run cloak-env auth login to re-authenticate.';
      }
    } catch {
      // Offline / server unreachable — fall back to device cached credentials
    }

    if (authError) {
      console.log('');
      console.log(`  ${chalk.red('✗')} ${chalk.red(authError)}`);
      console.log('');
      return;
    }

    const webUrl = getWebUrl();
    const dashboardUrl = `${webUrl}/dashboard`;
    const profileUrl = `${webUrl}/dashboard/settings`;

    const label = (s: string) => chalk.bold(s.padEnd(12));

    console.log('');
    console.log(chalk.green('✓') + ' ' + chalk.bold('Authenticated with CLOAK-ENV'));
    console.log('');
    console.log(`  ${label('Username:')}${chalk.cyan(username || '(none)')}`);
    console.log(`  ${label('Email:')}${email || '(none)'}`);
    console.log(`  ${label('Dashboard:')}${chalk.underline.blue(dashboardUrl)}`);
    console.log(`  ${label('Profile:')}${chalk.underline.blue(profileUrl)}`);
    console.log('');
  });

// ─── auth logout ───────────────────────────────────────────────────────────

async function runAuthLogout() {
  const config = loadGlobalConfig();
  const token  = config.accessToken || getToken();

  // 1. Attempt server-side revocation (gracefully ignore network errors)
  if (token && config.refreshToken) {
    try {
      await fetch(`${getApiUrl()}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: config.refreshToken }),
      });
    } catch { /* ignore — still clear locally */ }
  }

  // 2. Clear all local credentials and user data
  // Do NOT preserve the host — a stale --local host would break the next login
  await clearCredentials();
  saveGlobalConfig({});

  console.log(chalk.green('✓ Logged out successfully.'));
}

authCmd
  .command('logout')
  .description('Revoke CLI session locally and on the server')
  .action(async () => runAuthLogout());

// ─── auth devices ──────────────────────────────────────────────────────────

authCmd
  .command('devices')
  .description('List registered CLI devices for your account')
  .action(async () => {
    const token = requireToken();
    const res   = await apiFetch('/api/sessions', {}, token);
    if (!res.ok) { console.error(chalk.red('✗ Failed to fetch devices')); process.exit(1); }

    const data = await res.json();
    const cliDevices: any[] = data.cliDevices || [];

    console.log('');
    console.log(chalk.bold('CLOAK-ENV CLI Devices'));
    console.log('');

    if (cliDevices.length === 0) {
      console.log(chalk.gray('No CLI devices registered.'));
      console.log('');
      return;
    }

    cliDevices.forEach((d: any, i: number) => {
      const lastUsed = d.lastUsedAt ? new Date(d.lastUsedAt).toLocaleString() : 'Never';
      const revokedLabel = d.revoked ? chalk.red(' [revoked]') : '';
      console.log(`${chalk.cyan(i + 1)}. ${chalk.bold(d.name || 'Unknown device')}${revokedLabel}`);
      console.log(`   Last used: ${chalk.gray(lastUsed)}`);
      if (d.lastIp) console.log(`   IP: ${chalk.gray(d.lastIp)}`);
      console.log(`   ID: ${chalk.gray(d.id)}`);
      console.log('');
    });

    console.log(chalk.gray('To revoke a device: cloak-env auth revoke <device-id>'));
    console.log('');
  });

// auth revoke
authCmd
  .command('revoke <deviceId>')
  .description('Revoke a specific CLI device by ID')
  .action(async (deviceId: string) => {
    const token = requireToken();
    const res   = await apiFetch(`/api/sessions/cli/${deviceId}`, { method: 'DELETE' }, token);
    if (!res.ok) { console.error(chalk.red('✗ Failed to revoke device')); process.exit(1); }
    console.log(chalk.green(`✓ Device ${deviceId} revoked.`));
  });

// ─── BACKWARD-COMPAT ALIASES (deprecated) ─────────────────────────────────

program
  .command('login', { hidden: true })
  .description('[Deprecated] Use: cloak-env auth login')
  .option('--local',       'Use local development server')
  .option('--api <url>',   'Use a custom API URL')
  .option('--host <url>',  'Use a custom CLOAK-ENV host URL')
  .option('--no-browser',  'Print the URL instead of opening a browser')
  .action(async (opts) => {
    process.stderr.write(chalk.yellow('\n⚠  cloak-env login is deprecated. Use: cloak-env auth login\n\n'));
    await runAuthLogin(opts);
  });

program
  .command('logout', { hidden: true })
  .description('[Deprecated] Use: cloak-env auth logout')
  .action(async () => {
    process.stderr.write(chalk.yellow('\n⚠  cloak-env logout is deprecated. Use: cloak-env auth logout\n\n'));
    await runAuthLogout();
  });

program
  .command('whoami', { hidden: true })
  .description('[Deprecated] Use: cloak-env auth status')
  .action(async () => {
    process.stderr.write(chalk.yellow('\n⚠  cloak-env whoami is deprecated. Use: cloak-env auth status\n\n'));
    const config = loadGlobalConfig();
    if (!config.accessToken) {
      console.error(chalk.red('✗ Not authenticated. Run: cloak-env auth login'));
      process.exit(1);
    }
    const token = requireToken();
    const res = await apiFetch('/api/auth/me', {}, token);
    if (!res.ok) { console.error(chalk.red('✗ Session invalid. Run: cloak-env auth login')); process.exit(1); }
    const { email, id } = await res.json();
    console.log(chalk.bold('User:   ') + email);
    console.log(chalk.bold('ID:     ') + id);
    console.log(chalk.bold('Config: ') + GLOBAL_CONFIG_PATH);
  });



// ─── UNLINK ───────────────────────────────────────────────────────────────

program
  .command('unlink')
  .description('Unlink this directory from its CLOAK-ENV project')
  .action(() => {
    const local = loadLocalConfig();
    if (!local) {
      console.log(chalk.yellow('No project currently linked to this directory.'));
      return;
    }
    try {
      if (fs.existsSync(LOCAL_CONFIG_FILE)) {
        fs.unlinkSync(LOCAL_CONFIG_FILE);
      }
      console.log(chalk.green(`✓ Unlinked this directory from project '${chalk.bold(local.projectName)}'.`));
    } catch (err: any) {
      console.error(chalk.red(`✗ Failed to unlink: ${err.message}`));
      process.exit(1);
    }
  });

// ─── INIT ─────────────────────────────────────────────────────────────────

program
  .command('init [target]')
  .description('Link this directory to a CLOAK-ENV project and environment (accepts project URL, slug, or ID)')
  .option('--project <idOrSlugOrUrl>', 'Specify project by ID, slug, or dashboard URL')
  .option('-e, --env <name>', 'Specify environment name directly (e.g. development, staging, production)')
  .option('--force', 'Relink even if already configured')
  .action(async (targetArg, optsArg) => {
    let rawTarget: string | undefined;
    let opts: any;
    if (typeof targetArg === 'object' && targetArg !== null && !optsArg) {
      opts = targetArg;
      rawTarget = opts.project;
    } else {
      opts = optsArg || {};
      rawTarget = typeof targetArg === 'string' ? targetArg : opts.project;
    }

    const existing = loadLocalConfig();
    if (existing && !opts.force) {
      console.log(chalk.yellow(`Already linked to project '${existing.projectName}' (${existing.environmentName}).`));
      console.log(chalk.gray('Use --force to relink.'));
      return;
    }

    const token = requireToken();
    let project: any = null;
    let targetEnvName: string | undefined = opts.env;

    if (rawTarget) {
      const parsed = parseProjectTarget(rawTarget);
      const targetIdentifier = parsed.projectIdOrSlug;
      if (parsed.envName && !targetEnvName) {
        targetEnvName = parsed.envName;
      }

      const checkRes = await apiFetch(`/api/projects/${targetIdentifier}/check-access`, {}, token);
      if (checkRes.ok) {
        const access = await checkRes.json();
        if (!access.isMember) {
          if (access.hasPendingInvite) {
            console.log(chalk.yellow(`You have a pending invite to ${access.projectName || targetIdentifier}. Accept it on the dashboard: ${access.webUrl}`));
            return;
          }
          console.error(chalk.red(`✗ You are not a member of project '${targetIdentifier}'.`));
          process.exit(1);
        }
        const pRes = await apiFetch(`/api/projects/${targetIdentifier}`, {}, token);
        if (pRes.ok) project = await pRes.json();
      }
    }

    if (!project) {
      // Fetch projects
      const res = await apiFetch('/api/projects', {}, token);
      if (!res.ok) { console.error(chalk.red('Failed to fetch projects')); process.exit(1); }
      const projects = await res.json();

      if (projects.length === 0) {
        console.log(chalk.yellow('No projects accessible yet.'));
        console.log(chalk.gray('Create one with: cloak-env project create'));
        return;
      }

      if (rawTarget) {
        console.log(chalk.yellow(`\n⚠ Project '${rawTarget}' not found or inaccessible.`));
        const cleanRaw = rawTarget.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matched = projects.find((p: any) => {
          const pName = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          const pSlug = p.slug.toLowerCase().replace(/[^a-z0-9]/g, '');
          return pSlug === cleanRaw || pName === cleanRaw || (cleanRaw.length >= 3 && (pSlug.includes(cleanRaw) || cleanRaw.includes(pSlug)));
        });

        if (matched) {
          console.log(chalk.cyan(`  Did you mean ${chalk.bold(matched.name)} (slug: ${matched.slug})?`));
          const useSuggested = await confirm(`Connect to '${matched.name}'?`, false);
          if (useSuggested) {
            project = matched;
          }
        }
      }

      if (!project) {
        console.log(chalk.bold('\nAvailable projects:\n'));
        projects.forEach((p: any, i: number) => console.log(`  ${chalk.cyan(i + 1)}) ${p.name} ${chalk.gray('(' + p.slug + ')')}`));

        const projIdxStr = await prompt('\nSelect project number (or paste URL / type slug / ID): ');
        const trimmedInput = projIdxStr.trim();
        const projIdx = parseInt(trimmedInput, 10) - 1;

        if (!isNaN(projIdx) && projIdx >= 0 && projIdx < projects.length) {
          project = projects[projIdx];
        } else if (trimmedInput) {
          const parsed = parseProjectTarget(trimmedInput);
          const targetId = parsed.projectIdOrSlug;
          if (parsed.envName && !targetEnvName) {
            targetEnvName = parsed.envName;
          }

          // Direct match from already fetched projects list
          project = projects.find((p: any) =>
            p.id === targetId ||
            p.slug.toLowerCase() === targetId.toLowerCase() ||
            p.name.toLowerCase() === targetId.toLowerCase()
          );

          if (!project) {
            const checkRes = await apiFetch(`/api/projects/${targetId}/check-access`, {}, token);
            if (checkRes.ok) {
              const access = await checkRes.json();
              if (!access.isMember) {
                if (access.hasPendingInvite) {
                  console.log(chalk.yellow(`You have a pending invite to ${access.projectName || targetId}. Accept it on the dashboard: ${access.webUrl}`));
                  return;
                }
                console.error(chalk.red(`✗ You are not a member of project '${targetId}'.`));
                process.exit(1);
              }
              const pRes = await apiFetch(`/api/projects/${targetId}`, {}, token);
              if (pRes.ok) project = await pRes.json();
            }
          }
        }

        if (!project) {
          console.error(chalk.red('Invalid selection'));
          process.exit(1);
        }
      }
    }

    // Fetch environments
    const envRes = await apiFetch(`/api/projects/${project.id}/environments`, {}, token);
    const envs = await envRes.json();

    let env: any = null;
    const requestedEnv = targetEnvName || opts.env;
    if (requestedEnv) {
      env = envs.find((e: any) => e.name.toLowerCase() === requestedEnv.toLowerCase() || e.id === requestedEnv);
      if (!env) {
        console.warn(chalk.yellow(`Environment '${requestedEnv}' not found, please select from available:`));
      }
    }

    if (!env) {
      console.log(chalk.bold('\nAvailable environments:\n'));
      envs.forEach((e: any, i: number) => {
        const protLabel = e.protected ? chalk.yellow(' [protected]') : '';
        console.log(`  ${chalk.cyan(i + 1)}) ${e.name}${protLabel} ${chalk.gray('(' + e.secretCount + ' secrets)')}`);
      });

      const envIdxStr = await prompt('\nSelect environment number: ');
      const envIdx = parseInt(envIdxStr, 10) - 1;
      if (envIdx < 0 || envIdx >= envs.length) { console.error(chalk.red('Invalid selection')); process.exit(1); }
      env = envs[envIdx];
    }

    saveLocalConfig({ projectId: project.id, projectName: project.name, environmentId: env.id, environmentName: env.name });

    // Gitignore checks
    warnGitignore('.env');
    warnGitignore('.cloak-env');

    console.log(chalk.green(`\n✓ Linked to ${chalk.bold(project.name)} / ${chalk.bold(env.name)}`));
    console.log(chalk.gray('  Config saved to .cloak-env/config.json'));
  });

// ─── LINK (alias for init) ────────────────────────────────────────────────

program
  .command('link [target]')
  .description('Link this directory to a CLOAK-ENV / Kekkai project and environment (alias for init)')
  .option('--project <idOrSlugOrUrl>', 'Specify project by ID, slug, or dashboard URL')
  .option('-e, --env <name>', 'Specify environment name directly (e.g. development, staging, production)')
  .option('--force', 'Relink even if already configured')
  .action(async (target, opts) => {
    const initCmd = program.commands.find((c) => c.name() === 'init');
    if (initCmd) {
      if (typeof target === 'object' && target !== null && !opts) {
        // @ts-ignore
        await initCmd._actionHandler([target]);
      } else {
        // @ts-ignore
        await initCmd._actionHandler([target, opts]);
      }
    }
  });

// ─── PUSH ─────────────────────────────────────────────────────────────────

program
  .command('push')
  .description('Upload local .env to CLOAK-ENV vault (with diff preview)')
  .option('-f, --file <file>', 'Path to local env file', '.env')
  .option('-e, --env <nameOrFile>', 'Environment name (overrides linked environment)')
  .option('--prune', 'Delete keys in vault that no longer exist locally')
  .option('--force', 'Bypass vault revision conflict check')
  .option('--yes', 'Skip confirmation prompt (ignored for protected environments)')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .option('--password <password>', 'Account password for authorization (or set CLOAK_ENV_PASSWORD)')
  .action(async (opts) => {
    const token = requireToken();
    const local = requireLocalConfig();

    let filePath = opts.file || '.env';
    let envOverride: string | undefined = opts.env;

    if (opts.env && (opts.env.includes('.') || opts.env.includes('/') || opts.env.includes('\\'))) {
      // TODO(remove in next release)
      console.warn(chalk.yellow('⚠ Warning: Passing a file path to --env is deprecated. Use --file <path> for file paths and --env <name> for environment names.'));
      filePath = opts.env;
      envOverride = undefined;
    }

    const targetEnv = await resolveEnvironment(token, local, envOverride);

    warnGitignore(filePath);
    warnGitignore('.cloak-env');

    if (!fs.existsSync(filePath)) {
      console.error(chalk.red(`✗ File not found: ${filePath}`));
      process.exit(1);
    }

    const localSecrets = parseEnvFile(filePath);
    if (Object.keys(localSecrets).length === 0) {
      console.log(chalk.yellow(`No secrets found in ${filePath}.`));
      return;
    }

    // 1. Server-side dry-run diff + revision conflict check (no plaintext pull, no DB mutation)
    const spinner = ora('Computing diff...').start();
    const res = await apiFetch('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({
        environmentId: targetEnv.id,
        secrets: Object.entries(localSecrets).map(([key, value]) => ({ key, value })),
        prune: !!opts.prune,
        dryRun: true,
        ...(!opts.force && local.vaultRevision ? { expectedRevision: local.vaultRevision } : {}),
      }),
    }, token);
    spinner.stop();

    if (res.status === 409) {
      console.error(chalk.red('✗ Vault changed since your last pull. Run `cloak-env diff` or `pull` first'));
      process.exit(1);
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Push failed'}`));
      process.exit(1);
    }

    const dryRunData = await res.json();
    const diff = dryRunData.diff || [];

    // Display diff
    console.log(chalk.bold(`\nComparing ${filePath} against vault (${local.projectName} / ${targetEnv.name})...\n`));
    const keysToPrune: string[] = [];
    for (const { key, status } of diff) {
      if (status === 'added') console.log(`  ${chalk.green('+')} ${chalk.green(key.padEnd(30))} ${chalk.gray('(new)')}`);
      else if (status === 'changed') console.log(`  ${chalk.yellow('~')} ${chalk.yellow(key.padEnd(30))} ${chalk.gray('(changed)')}`);
      else if (status === 'removed') keysToPrune.push(key);
      else console.log(`  ${chalk.gray('=')} ${chalk.gray(key.padEnd(30))} ${chalk.gray('(unchanged, skipped)')}`);
    }

    if (opts.prune && keysToPrune.length > 0) {
      console.log(chalk.bold(`\nThe following ${keysToPrune.length} secret(s) no longer exist in ${filePath} and will be pruned from ${local.projectName} [${targetEnv.name}]:`));
      for (const k of keysToPrune) {
        console.log(`  ${chalk.red('-')} ${chalk.red(k.padEnd(30))} ${chalk.gray('(to be deleted)')}`);
      }
    }

    const toUpload = diff.filter((d: any) => d.status !== 'unchanged' && d.status !== 'removed');
    if (toUpload.length === 0 && (!opts.prune || keysToPrune.length === 0)) {
      console.log(chalk.gray('\nNo changes to push. Vault is up to date.'));
      return;
    }

    console.log('');
    const actionDesc = opts.prune && keysToPrune.length > 0
      ? `Push ${toUpload.length} change(s) and prune ${keysToPrune.length} secret(s)`
      : `Push ${toUpload.length} change(s)`;

    const proceed = await confirmActionWithEnv({
      action: actionDesc,
      projectName: local.projectName,
      envName: targetEnv.name,
      isProtected: targetEnv.protected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Push cancelled.')); return; }

    if (opts.password) {
      process.env.CLOAK_ENV_PASSWORD = opts.password;
    }

    // Step-up authentication: require account password before final addition to vault
    const passwordOk = await verifyAccountPassword(
      token,
      `Enter account password to authorize push to ${targetEnv.name}: `
    );
    if (!passwordOk) {
      process.exit(1);
    }

    const changed = Object.fromEntries(
      toUpload.map((d: any) => [d.key, localSecrets[d.key]])
    );

    const payloadSecrets = opts.prune ? localSecrets : changed;

    const pushRes = await apiFetch('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({
        environmentId: targetEnv.id,
        secrets: Object.entries(payloadSecrets).map(([key, value]) => ({ key, value })),
        prune: !!opts.prune,
        ...(!opts.force && dryRunData.revision ? { expectedRevision: dryRunData.revision } : {}),
      }),
    }, token);

    if (pushRes.status === 409) {
      console.error(chalk.red('✗ Vault changed concurrently during push. Run `cloak-env diff` or `pull` and retry.'));
      process.exit(1);
    }

    if (!pushRes.ok) {
      console.error(chalk.red('✗ Push failed'));
      process.exit(1);
    }

    const pushData = await pushRes.json();
    if (pushData.revision) {
      local.vaultRevision = pushData.revision;
      saveLocalConfig(local);
    }

    console.log('');
    for (const key of Object.keys(changed)) {
      console.log(`  ${chalk.green('✓')} ${key}`);
    }
    if (opts.prune && keysToPrune.length > 0) {
      for (const key of keysToPrune) {
        console.log(`  ${chalk.red('✗')} ${key} (pruned)`);
      }
    }
    console.log(chalk.green(`\n${toUpload.length} secret(s) synchronized.`));
    if (diff.filter((d: any) => d.status === 'unchanged').length > 0) {
      console.log(chalk.gray(`(${diff.filter((d: any) => d.status === 'unchanged').length} unchanged secret(s) skipped)`));
    }
  });

// ─── PULL ─────────────────────────────────────────────────────────────────

program
  .command('pull')
  .description('Pull vault secrets into local .env (with diff preview)')
  .option('-f, --file <file>', 'Target .env file', '.env')
  .option('-e, --env <nameOrFile>', 'Environment name (overrides linked environment)')
  .option('--dry-run', 'Show diff without writing')
  .option('--merge', 'Keep local-only keys not present in vault')
  .option('--yes', 'Skip confirmation (ignored for protected environments)')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .action(async (opts) => {
    const token = requireToken();
    const local = getOptionalLocalConfig();

    let filePath = opts.file || '.env';
    let envOverride: string | undefined = opts.env;

    if (opts.env && (opts.env.includes('.') || opts.env.includes('/') || opts.env.includes('\\'))) {
      // TODO(remove in next release)
      console.warn(chalk.yellow('⚠ Warning: Passing a file path to --env is deprecated. Use --file <path> for file paths and --env <name> for environment names.'));
      filePath = opts.env;
      envOverride = undefined;
    }

    warnGitignore(filePath);

    let targetEnvId = local?.environmentId;
    let targetEnvName = local?.environmentName || 'Service Token Environment';
    let targetEnvProtected = false;
    let projectName = local?.projectName || 'Project';

    if (local) {
      const resolved = await resolveEnvironment(token, local, envOverride);
      targetEnvId = resolved.id;
      targetEnvName = resolved.name;
      targetEnvProtected = resolved.protected;
    }

    const spinner = ora('Fetching secrets...').start();
    const body = targetEnvId ? JSON.stringify({ environmentId: targetEnvId }) : '{}';
    const res = await apiFetch('/api/sync/pull', {
      method: 'POST',
      body,
    }, token);
    spinner.stop();

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red('✗ Pull failed: ' + (err.error || 'Unknown error')));
      process.exit(1);
    }

    const resData = await res.json();
    const remote: Record<string, string> = resData.secrets || {};
    const current = parseEnvFile(filePath);

    // Compute diff using shared comparison function
    const comp = compareSecrets(current, remote);
    const changesCount = comp.added.length + comp.removed.length + comp.changed.length;

    console.log(chalk.bold(`\nVault (${projectName} / ${targetEnvName}) vs local ${filePath}:\n`));
    for (const item of comp.items) {
      if (item.status === 'added') console.log(`  ${chalk.green('+')} ${chalk.green(item.key.padEnd(30))} ${chalk.gray('(new from vault)')}`);
      else if (item.status === 'changed') console.log(`  ${chalk.yellow('~')} ${chalk.yellow(item.key.padEnd(30))} ${chalk.gray('(differs)')}`);
      else if (item.status === 'removed') console.log(`  ${chalk.red('-')} ${chalk.red(item.key.padEnd(30))} ${chalk.gray('(local only)')}`);
      else console.log(`  ${chalk.gray('=')} ${chalk.gray(item.key.padEnd(30))} ${chalk.gray('(unchanged)')}`);
    }

    if (opts.dryRun) { console.log(chalk.gray('\n[dry-run] No files written.')); return; }
    if (changesCount === 0) { console.log(chalk.gray('\nAlready up to date.')); return; }

    if (comp.removed.length > 0 && !opts.merge) {
      console.warn(chalk.yellow(`\n⚠ Warning: ${comp.removed.length} local secret(s) do not exist in the vault (${comp.removed.join(', ')}) and will be overwritten. Use --merge to retain them.`));
    }

    console.log('');
    const finalSecrets = opts.merge ? { ...current, ...remote } : remote;
    const proceed = await confirmActionWithEnv({
      action: `Write ${Object.keys(finalSecrets).length} secrets to ${filePath}`,
      projectName,
      envName: targetEnvName,
      isProtected: targetEnvProtected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Pull cancelled.')); return; }

    // Back up existing plaintext after restricting the backup path.
    if (fs.existsSync(filePath)) {
      backupEnvFile(filePath);
    }

    writeEnvFile(filePath, finalSecrets);
    if (local && resData.revision) {
      local.vaultRevision = resData.revision;
      saveLocalConfig(local);
    }
    console.log(chalk.green(`\n✓ ${filePath} written (${Object.keys(finalSecrets).length} secrets${fs.existsSync(`${filePath}.bak`) ? `, backed up to ${filePath}.bak` : ''})`));
  });

// ─── RUN ──────────────────────────────────────────────────────────────────

function resolveRunCommand(cmd: string, env: NodeJS.ProcessEnv): { command: string; useShell: boolean } {
  if (process.platform !== 'win32') {
    return { command: cmd, useShell: false };
  }
  const hasSep = cmd.includes('\\') || cmd.includes('/');
  const hasExt = path.extname(cmd) !== '';
  const pathExts = (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const candidates = hasExt ? [cmd] : pathExts.map((ext) => `${cmd}${ext}`);
  const searchDirs = hasSep
    ? ['']
    : [process.cwd(), ...(env.PATH || env.Path || '').split(';').filter(Boolean)];

  for (const dir of searchDirs) {
    for (const candidate of candidates) {
      const fullPath = dir ? path.join(dir, candidate) : candidate;
      try {
        if (fs.statSync(fullPath).isFile()) {
          const isBatch = /\.(cmd|bat)$/i.test(fullPath);
          return { command: isBatch && !hasSep ? cmd : fullPath, useShell: isBatch };
        }
      } catch {
        // Continue searching PATH
      }
    }
  }
  return { command: cmd, useShell: false };
}

program
  .command('run')
  .description('Run a command with secrets injected (never written to disk)')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('--env-name <name>', '[Deprecated] Use --env <name>')
  .allowExcessArguments(true)
  .argument('<command...>', 'Command to run')
  .action(async (commandArgs, opts) => {
    const token = requireToken();
    const local = getOptionalLocalConfig();

    let envOverride = opts.env;
    if (opts.envName) {
      // TODO(remove in next release)
      console.warn(chalk.yellow('⚠ Warning: --env-name is deprecated. Use --env <name>.'));
      envOverride = envOverride || opts.envName;
    }

    let targetEnvId = local?.environmentId;
    if (local && envOverride) {
      const resolved = await resolveEnvironment(token, local, envOverride);
      targetEnvId = resolved.id;
    }

    const spinner = ora('Fetching secrets...').start();
    const body = targetEnvId ? JSON.stringify({ environmentId: targetEnvId }) : '{}';
    const res = await apiFetch('/api/sync/pull', {
      method: 'POST',
      body,
    }, token);
    spinner.stop();

    if (!res.ok) { console.error(chalk.red('✗ Failed to fetch secrets')); process.exit(1); }

    const { secrets } = await res.json();

    const [cmd, ...args] = commandArgs;
    const childEnv = { ...process.env, ...secrets };  // inject only into child env — never disk
    const { command, useShell } = resolveRunCommand(cmd, childEnv);
    const child = spawn(command, args, {
      stdio: 'inherit',
      env: childEnv,
      shell: useShell,
    });

    child.on('exit', (code, signal) => {
      process.exitCode = code ?? (signal ? 1 : 0);
    });
    child.on('error', (err) => {
      console.error(chalk.red(`✗ Command failed: ${err.message}`));
      process.exitCode = 1;
    });
  });

// ─── STATUS ───────────────────────────────────────────────────────────────

program
  .command('status')
  .description('Show project link, drift, and last sync')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('-f, --file <file>', 'Path to local env file to compare against', '.env')
  .action(async (opts) => {
    const local = loadLocalConfig();
    if (!local) {
      console.log(chalk.red('✗ Not linked. Run: cloak-env init'));
      return;
    }

    const token = requireToken();
    const targetEnv = await resolveEnvironment(token, local, opts.env);
    const filePath = opts.file || '.env';

    console.log(chalk.bold('\nProject:     ') + local.projectName);
    console.log(chalk.bold('Environment: ') + targetEnv.name);
    console.log(chalk.bold('Linked:      ') + chalk.green('✓') + chalk.gray(' (.cloak-env/config.json)'));

    if (!fs.existsSync(filePath)) {
      console.log(chalk.yellow(`\nNo local ${filePath} file found. Run: cloak-env pull`));
      return;
    }

    const spinner = ora('Checking drift...').start();
    const res = await apiFetch('/api/sync/pull', {
      method: 'POST',
      body: JSON.stringify({ environmentId: targetEnv.id }),
    }, token);
    spinner.stop();

    if (!res.ok) { console.log(chalk.yellow('\nCould not reach API.')); return; }

    const { secrets: remote } = await res.json();
    const current = parseEnvFile(filePath);
    const comp = compareSecrets(current, remote);

    console.log(chalk.bold(`\nLocal ${filePath} vs vault (${local.projectName} / ${targetEnv.name}):`));
    if (comp.changed.length) console.log(`  ${chalk.yellow('~')} ${comp.changed.length} changed`);
    if (comp.added.length)   console.log(`  ${chalk.green('+')} ${comp.added.length} new`);
    if (comp.removed.length) console.log(`  ${chalk.red('-')} ${comp.removed.length} removed`);
    if (!comp.changed.length && !comp.added.length && !comp.removed.length) {
      console.log(`  ${chalk.green('=')} In sync`);
    }

    if (comp.changed.length || comp.added.length || comp.removed.length) {
      console.log(chalk.gray('\n  Run `cloak-env diff` for details, or `cloak-env push` / `cloak-env pull` to reconcile.'));
    }
  });

// ─── DIFF ─────────────────────────────────────────────────────────────────

program
  .command('diff')
  .description('Show diff between local .env and vault without pushing or pulling')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('-f, --file <file>', 'Path to local env file to compare against', '.env')
  .action(async (opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);
    const filePath = opts.file || '.env';

    const res = await apiFetch('/api/sync/pull', {
      method: 'POST',
      body: JSON.stringify({ environmentId: targetEnv.id }),
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to fetch vault')); process.exit(1); }

    const { secrets: remote } = await res.json();
    const current = parseEnvFile(filePath);
    const comp = compareSecrets(current, remote);

    console.log(chalk.bold(`\nDiff (vault/${local.projectName} [${targetEnv.name}] vs local ${filePath}):\n`));
    let hasChanges = false;

    for (const item of comp.items) {
      if (item.status === 'added') {
        console.log(`  ${chalk.green('+')} ${chalk.green(item.key.padEnd(30))} ${chalk.gray('(new from vault)')}`);
        hasChanges = true;
      } else if (item.status === 'removed') {
        console.log(`  ${chalk.red('-')} ${chalk.red(item.key.padEnd(30))} ${chalk.gray('(local only)')}`);
        hasChanges = true;
      } else if (item.status === 'changed') {
        console.log(`  ${chalk.yellow('~')} ${chalk.yellow(item.key.padEnd(30))} ${chalk.gray('(differs)')}`);
        hasChanges = true;
      } else {
        console.log(`  ${chalk.gray('=')} ${chalk.gray(item.key.padEnd(30))} ${chalk.gray('(in sync)')}`);
      }
    }

    if (!hasChanges) console.log(chalk.green('  No differences — vault and file are in sync.'));
  });

// ─── GET ──────────────────────────────────────────────────────────────────

program
  .command('get <key>')
  .description('Decrypt and print a single secret value')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('--copy', 'Copy to clipboard instead of printing (auto-clears in 30 seconds)')
  .action(async (key, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const listRes = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets`,
      {}, token
    );
    const secrets: any[] = await listRes.json();
    const found = secrets.find((s) => s.key === key);
    if (!found) { console.error(chalk.red(`✗ Secret '${key}' not found in ${targetEnv.name}`)); process.exit(1); }

    const revealRes = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets/${found.id}/reveal`,
      {}, token
    );
    if (!revealRes.ok) {
      const err = await revealRes.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to decrypt secret'}`));
      process.exit(1);
    }
    const { value } = await revealRes.json();

    if (opts.copy) {
      copyToClipboard(value);
      console.log(chalk.green(`✓ ${key} copied to clipboard (will auto-clear in 30 seconds)`));
      setTimeout(() => {
        copyToClipboard('');
      }, 30000).unref();
    } else {
      console.log(value);
    }
  });

// ─── SET ──────────────────────────────────────────────────────────────────

program
  .command('set <key>')
  .description('Add or update a single secret (supports interactive, --stdin, or --from-file)')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('--stdin', 'Read secret value from standard input')
  .option('--from-file <path>', 'Read secret value from file (e.g. for multi-line PEM keys)')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .option('--password <password>', 'Account password for authorization (or set CLOAK_ENV_PASSWORD)')
  .action(async (key, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    let value = '';
    if (opts.stdin) {
      try {
        value = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
      } catch (err: any) {
        console.error(chalk.red(`✗ Failed to read from stdin: ${err.message}`));
        process.exit(1);
      }
    } else if (opts.fromFile) {
      if (!fs.existsSync(opts.fromFile)) {
        console.error(chalk.red(`✗ File not found: ${opts.fromFile}`));
        process.exit(1);
      }
      value = fs.readFileSync(opts.fromFile, 'utf8').replace(/\r?\n$/, '');
    } else {
      value = await prompt(`Value for ${chalk.bold(key)}: `);
    }

    if (targetEnv.protected) {
      const ok = await confirmActionWithEnv({
        action: `Set secret '${key}'`,
        projectName: local.projectName,
        envName: targetEnv.name,
        isProtected: true,
        confirmEnv: opts.confirmEnv,
      });
      if (!ok) return;

      if (opts.password) {
        process.env.CLOAK_ENV_PASSWORD = opts.password;
      }

      const passwordOk = await verifyAccountPassword(
        token,
        `Enter account password to authorize setting secret in ${targetEnv.name}: `
      );
      if (!passwordOk) {
        process.exit(1);
      }
    }

    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets`,
      { method: 'POST', body: JSON.stringify({ key, value, environmentId: targetEnv.id }) },
      token
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ Failed to set secret: ${err.error || res.statusText}`));
      process.exit(1);
    }
    const data = await res.json();
    console.log(chalk.green(`✓ ${key} set in ${targetEnv.name} (v${data.version})`));
  });

// ─── UNSET ────────────────────────────────────────────────────────────────

program
  .command('unset <key>')
  .description('Remove a single secret (soft-delete with tombstone for history/rollback)')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('--yes', 'Skip confirmation')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .action(async (key, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const proceed = await confirmActionWithEnv({
      action: `Delete '${key}'`,
      projectName: local.projectName,
      envName: targetEnv.name,
      isProtected: targetEnv.protected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Cancelled.')); return; }

    const listRes = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets`, {}, token
    );
    const secrets: any[] = await listRes.json();
    const found = secrets.find((s) => s.key === key);
    if (!found) { console.error(chalk.red(`✗ Secret '${key}' not found in ${targetEnv.name}`)); process.exit(1); }

    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets/${found.id}`,
      { method: 'DELETE' }, token
    );
    if (!res.ok) { console.error(chalk.red('✗ Failed to delete secret')); process.exit(1); }
    console.log(chalk.green(`✓ ${key} deleted from ${targetEnv.name} (soft-deleted, can be restored with cloak-env restore ${key})`));
  });

// ─── RESTORE ──────────────────────────────────────────────────────────────

program
  .command('restore <key>')
  .description('Restore a soft-deleted secret')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('--yes', 'Skip confirmation')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .action(async (key, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const proceed = await confirmActionWithEnv({
      action: `Restore '${key}'`,
      projectName: local.projectName,
      envName: targetEnv.name,
      isProtected: targetEnv.protected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Cancelled.')); return; }

    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets/${encodeURIComponent(key)}/restore`,
      { method: 'POST' },
      token
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ Failed to restore secret: ${err.error || res.statusText}`));
      process.exit(1);
    }
    console.log(chalk.green(`✓ ${key} restored in ${targetEnv.name}`));
  });

// ─── LIST ─────────────────────────────────────────────────────────────────

program
  .command('list')
  .description('List secret keys (no values) for the current environment')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .action(async (opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets`, {}, token
    );
    const secrets: any[] = await res.json();

    if (secrets.length === 0) { console.log(chalk.gray(`No secrets in ${targetEnv.name}. Run: cloak-env push`)); return; }

    const table = new Table({ head: [chalk.bold('KEY'), chalk.bold('VERSION'), chalk.bold('UPDATED')] });
    for (const s of secrets) {
      table.push([s.key, `v${s.latestVersion}`, new Date(s.updatedAt).toLocaleDateString()]);
    }
    console.log(chalk.bold(`\n${local.projectName} / ${targetEnv.name} (${secrets.length} secrets)\n`));
    console.log(table.toString());
    console.log(chalk.gray('\nValues are not shown here. Use: cloak-env get KEY'));
  });

// ─── HISTORY ──────────────────────────────────────────────────────────────

program
  .command('history <key>')
  .description('Show version history for a secret (no values by default)')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .action(async (key, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const listRes = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets`, {}, token
    );
    const secrets: any[] = await listRes.json();
    const found = secrets.find((s) => s.key === key);
    if (!found) { console.error(chalk.red(`✗ Secret '${key}' not found in ${targetEnv.name}`)); process.exit(1); }

    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets/${found.id}/history`,
      {}, token
    );
    const versions: any[] = await res.json();

    console.log(chalk.bold(`\nHistory for ${key} (${local.projectName} / ${targetEnv.name}):\n`));
    const table = new Table({ head: [chalk.bold('VERSION'), chalk.bold('DATE')] });
    for (const v of versions) {
      table.push([`v${v.version}`, new Date(v.createdAt).toLocaleString()]);
    }
    console.log(table.toString());
    console.log(chalk.gray('\nTo roll back: cloak-env rollback ' + key + ' --version N'));
  });

// ─── ROLLBACK ─────────────────────────────────────────────────────────────

program
  .command('rollback <key>')
  .description('Restore a secret to a previous version')
  .requiredOption('--version <n>', 'Version number to restore', parseInt)
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('--yes', 'Skip confirmation')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .action(async (key, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const proceed = await confirmActionWithEnv({
      action: `Roll back '${key}' to v${opts.version}`,
      projectName: local.projectName,
      envName: targetEnv.name,
      isProtected: targetEnv.protected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Cancelled.')); return; }

    const listRes = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets`, {}, token
    );
    const secrets: any[] = await listRes.json();
    const found = secrets.find((s) => s.key === key);
    if (!found) { console.error(chalk.red(`✗ Secret '${key}' not found in ${targetEnv.name}`)); process.exit(1); }

    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${targetEnv.id}/secrets/${found.id}/rollback`,
      { method: 'POST', body: JSON.stringify({ version: opts.version }) }, token
    );
    if (!res.ok) { console.error(chalk.red('✗ Rollback failed')); process.exit(1); }
    const data = await res.json();
    console.log(chalk.green(`✓ ${key} rolled back to v${opts.version} in ${targetEnv.name} (new version: v${data.newVersion})`));
  });

// ─── PROJECTS ─────────────────────────────────────────────────────────────

const projectCmd = program
  .command('project')
  .description('Manage projects');

projectCmd
  .command('list', { isDefault: true })
  .description('List all projects you can access')
  .action(async () => {
    const token = requireToken();
    const res = await apiFetch('/api/projects', {}, token);
    const projects: any[] = await res.json();

    if (projects.length === 0) { console.log(chalk.gray('No projects yet. Create one with: cloak-env project create')); return; }

    const table = new Table({ head: [chalk.bold('NAME'), chalk.bold('SLUG'), chalk.bold('ENVIRONMENTS')] });
    for (const p of projects) table.push([p.name, p.slug, p.environments.length]);
    console.log(table.toString());
  });

projectCmd
  .command('create [name]')
  .description('Create a new project')
  .action(async (nameArg) => {
    const token = requireToken();
    const name = nameArg || await prompt('Project name: ');
    const defaultSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const slugPromptText = defaultSlug ? `Slug (lowercase, hyphens) [${defaultSlug}]: ` : 'Slug (lowercase, hyphens): ';
    const slugInput = await prompt(slugPromptText);
    const slug = slugInput.trim() || defaultSlug;

    const res = await apiFetch('/api/projects', { method: 'POST', body: JSON.stringify({ name, slug }) }, token);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ Failed to create project: ${err.error || res.statusText}`));
      process.exit(1);
    }
    const p = await res.json();
    console.log(chalk.green(`✓ Project '${p.name}' created with ${p.environments.length} environments.`));
    console.log(chalk.gray('  Link this folder with: cloak-env init'));
  });

projectCmd
  .command('rename [oldSlugOrId] <newName>')
  .description('Rename a project')
  .action(async (oldOrNew, maybeNew) => {
    const token = requireToken();
    const local = loadLocalConfig();
    let projectId = local?.projectId;
    let newName = oldOrNew;

    if (maybeNew) {
      projectId = oldOrNew;
      newName = maybeNew;
    }

    if (!projectId) {
      console.error(chalk.red('✗ Specify a project ID/slug or run inside a linked project'));
      process.exit(1);
    }

    const res = await apiFetch(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: newName }),
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ Failed to rename project: ${err.error || res.statusText}`));
      process.exit(1);
    }
    console.log(chalk.green(`✓ Project renamed to '${newName}'.`));
  });

projectCmd
  .command('delete [nameOrId]')
  .description('Delete a project (permanently removes all secrets and environments)')
  .action(async (nameOrId) => {
    const token = requireToken();
    const local = loadLocalConfig();
    const targetId = nameOrId || local?.projectId;
    const targetName = nameOrId || local?.projectName || targetId;

    if (!targetId) {
      console.error(chalk.red('✗ Specify a project ID/slug or run inside a linked project'));
      process.exit(1);
    }

    console.log(chalk.red.bold(`\n⚠  WARNING: Deleting project '${targetName}' will permanently remove all secrets and environments.`));
    const typed = await prompt(`Type '${chalk.bold(targetName)}' to confirm deletion: `);
    if (typed.trim() !== targetName.trim()) {
      console.log(chalk.gray('Project name did not match. Deletion cancelled.'));
      return;
    }

    const res = await apiFetch(`/api/projects/${targetId}`, { method: 'DELETE' }, token);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ Failed to delete project: ${err.error || res.statusText}`));
      process.exit(1);
    }

    if (local && (local.projectId === targetId || local.projectName === targetName)) {
      try {
        if (fs.existsSync(LOCAL_CONFIG_FILE)) {
          fs.unlinkSync(LOCAL_CONFIG_FILE);
        }
      } catch {}
    }

    console.log(chalk.green(`✓ Project '${targetName}' deleted.`));
  });

// ─── ENV ──────────────────────────────────────────────────────────────────

const envCmd = program
  .command('env')
  .description('Manage environments');

envCmd
  .command('list', { isDefault: true })
  .description('List environments in the current project')
  .action(async () => {
    const token = requireToken();
    const local = requireLocalConfig();
    const res = await apiFetch(`/api/projects/${local.projectId}/environments`, {}, token);
    const envs: any[] = await res.json();
    const table = new Table({ head: [chalk.bold('NAME'), chalk.bold('PROTECTED'), chalk.bold('SECRETS')] });
    for (const e of envs) {
      table.push([
        e.name,
        e.protected ? chalk.yellow('protected') : chalk.gray('no'),
        e.secretCount,
      ]);
    }
    console.log(table.toString());
  });

envCmd
  .command('create <name>')
  .description('Create a new environment')
  .option('--protected', 'Mark environment as protected')
  .action(async (name, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const isProtected = opts.protected !== undefined ? opts.protected : (name.toLowerCase() === 'production');
    const res = await apiFetch(`/api/projects/${local.projectId}/environments`, {
      method: 'POST', body: JSON.stringify({ name, protected: isProtected }),
    }, token);
    if (!res.ok) { console.error(chalk.red('✗ Failed to create environment')); process.exit(1); }
    console.log(chalk.green(`✓ Environment '${name}' created${isProtected ? ' (protected)' : ''}.`));
  });

envCmd
  .command('switch [name]', { hidden: true })
  .description('[Removed] Switch active environment')
  .action(() => {
    console.error(chalk.red('Removed. Use `--env <name>` or re-run `cloak-env init --force`.'));
    process.exit(1);
  });

envCmd
  .command('protect <name>')
  .description('Mark an environment as protected')
  .action(async (name) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, name);

    const res = await apiFetch(`/api/projects/${local.projectId}/environments/${targetEnv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ protected: true }),
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to update environment')); process.exit(1); }
    console.log(chalk.green(`✓ Environment '${targetEnv.name}' is now protected.`));
  });

envCmd
  .command('unprotect <name>')
  .description('Remove protection from an environment')
  .action(async (name) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, name);

    const res = await apiFetch(`/api/projects/${local.projectId}/environments/${targetEnv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ protected: false }),
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to update environment')); process.exit(1); }
    console.log(chalk.green(`✓ Environment '${targetEnv.name}' is no longer protected.`));
  });

envCmd
  .command('rename <oldName> <newName>')
  .description('Rename an environment')
  .action(async (oldName, newName) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, oldName);

    const res = await apiFetch(`/api/projects/${local.projectId}/environments/${targetEnv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: newName }),
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to rename environment')); process.exit(1); }
    console.log(chalk.green(`✓ Environment '${oldName}' renamed to '${newName}'.`));
  });

envCmd
  .command('delete <name>')
  .description('Delete an environment')
  .option('--yes', 'Skip confirmation')
  .option('--confirm-env <name>', 'Confirm protected environment name')
  .action(async (name, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, name);

    const proceed = await confirmActionWithEnv({
      action: `Delete environment '${targetEnv.name}'`,
      projectName: local.projectName,
      envName: targetEnv.name,
      isProtected: targetEnv.protected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Cancelled.')); return; }

    const res = await apiFetch(`/api/projects/${local.projectId}/environments/${targetEnv.id}`, {
      method: 'DELETE',
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to delete environment')); process.exit(1); }
    console.log(chalk.green(`✓ Environment '${targetEnv.name}' deleted.`));
  });

envCmd
  .command('clone <sourceEnv> <targetEnv>')
  .description('Copy secrets from one environment to another')
  .option('--dry-run', 'Preview changes without cloning')
  .option('--only-missing', 'Only clone keys that do not already exist in target')
  .option('--keys <keyList>', 'Comma-separated list of keys to clone')
  .option('--yes', 'Skip confirmation')
  .option('--confirm-env <name>', 'Confirm protected target environment name')
  .action(async (sourceEnv, targetEnv, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();

    const envsRes = await apiFetch(`/api/projects/${local.projectId}/environments`, {}, token);
    const envs: any[] = await envsRes.json();
    const src = envs.find((e) => e.name.toLowerCase() === sourceEnv.toLowerCase());
    const tgt = envs.find((e) => e.name.toLowerCase() === targetEnv.toLowerCase());
    if (!src) { console.error(chalk.red(`✗ Source environment '${sourceEnv}' not found`)); process.exit(1); }
    if (!tgt) { console.error(chalk.red(`✗ Target environment '${targetEnv}' not found`)); process.exit(1); }

    const keyFilter = opts.keys ? opts.keys.split(',').map((k: string) => k.trim()) : undefined;

    if (opts.dryRun) {
      console.log(chalk.bold(`\n[dry-run] Cloning from '${src.name}' → '${tgt.name}':`));
      console.log(chalk.gray(`Filter: only-missing=${!!opts.onlyMissing}, keys=${keyFilter ? keyFilter.join(', ') : 'all'}`));
      return;
    }

    const isTargetProtected = tgt.protected ?? (tgt.name.toLowerCase() === 'production');
    const proceed = await confirmActionWithEnv({
      action: `Clone secrets from '${src.name}' into '${tgt.name}'`,
      projectName: local.projectName,
      envName: tgt.name,
      isProtected: isTargetProtected,
      yes: opts.yes,
      confirmEnv: opts.confirmEnv,
    });
    if (!proceed) { console.log(chalk.gray('Cancelled.')); return; }

    const spinner = ora('Cloning...').start();
    const res = await apiFetch(
      `/api/projects/${local.projectId}/environments/${src.id}/clone`,
      {
        method: 'POST',
        body: JSON.stringify({
          targetEnvId: tgt.id,
          onlyMissing: !!opts.onlyMissing,
          keys: keyFilter,
        }),
      },
      token
    );
    spinner.stop();

    if (!res.ok) { console.error(chalk.red('✗ Clone failed')); process.exit(1); }
    const data = await res.json();
    console.log(chalk.green(`✓ ${data.cloned} secret(s) cloned from ${src.name} → ${tgt.name}`));
  });

envCmd
  .command('example')
  .description('Generate a .env.example file with empty values based on vault keys')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .option('-f, --file <file>', 'Output file path', '.env.example')
  .action(async (opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const res = await apiFetch('/api/sync/pull', {
      method: 'POST',
      body: JSON.stringify({ environmentId: targetEnv.id }),
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to fetch vault')); process.exit(1); }
    const { secrets } = await res.json();
    const keys = Object.keys(secrets).sort();

    const content = keys.map((k) => `${k}=`).join('\n') + '\n';
    fs.writeFileSync(opts.file, content);
    console.log(chalk.green(`✓ Generated ${opts.file} with ${keys.length} keys from ${targetEnv.name}.`));
  });

// ─── TEAM COMMAND GROUP ───────────────────────────────────────────────────

const teamCmd = program
  .command('team')
  .description('Manage team members and invites');

teamCmd
  .command('invite <email>')
  .description('Invite a team member')
  .requiredOption('--role <role>', 'Role: ADMIN | DEVELOPER | VIEWER')
  .option('--env <names>', 'Comma-separated environment names (optional per-environment access)')
  .action(async (email, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();

    let environmentIds: string[] | undefined;
    if (opts.env) {
      const envNames = opts.env.split(',').map((s: string) => s.trim().toLowerCase());
      const envRes = await apiFetch(`/api/projects/${local.projectId}/environments`, {}, token);
      if (!envRes.ok) { console.error(chalk.red('✗ Failed to fetch environments')); process.exit(1); }
      const envs: Array<{ id: string; name: string }> = await envRes.json();
      environmentIds = envNames.map((name: string) => {
        const found = envs.find((e) => e.name.toLowerCase() === name || e.id === name);
        if (!found) {
          console.error(chalk.red(`✗ Environment '${name}' not found`));
          process.exit(1);
        }
        return found.id;
      });
    }

    const res = await apiFetch(`/api/projects/${local.projectId}/invites`, {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), role: opts.role.toUpperCase(), environmentIds }),
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to send invite'}`));
      process.exit(1);
    }

    console.log(chalk.green(`Invite sent. ${email} must accept it on the dashboard.`));
  });

teamCmd
  .command('list', { isDefault: true })
  .description('List project members and pending invites')
  .action(async () => {
    const token = requireToken();
    const local = requireLocalConfig();

    const [membersRes, invitesRes] = await Promise.all([
      apiFetch(`/api/projects/${local.projectId}/members`, {}, token),
      apiFetch(`/api/projects/${local.projectId}/invites`, {}, token),
    ]);

    if (!membersRes.ok || !invitesRes.ok) {
      console.error(chalk.red('✗ Failed to fetch team data'));
      process.exit(1);
    }

    const members: any[] = await membersRes.json();
    const invites: any[] = await invitesRes.json();

    console.log(chalk.bold(`\nTeam: ${local.projectName}\n`));
    const table = new Table({
      head: [chalk.bold('TYPE'), chalk.bold('USER / EMAIL'), chalk.bold('ROLE'), chalk.bold('STATUS / ACCESS'), chalk.bold('DATE')],
    });

    for (const m of members) {
      table.push([
        chalk.cyan('MEMBER'),
        `${m.user?.username ? m.user.username + ' ' : ''}<${m.user?.email || '?'}>`,
        m.role,
        chalk.green('active'),
        m.createdAt ? new Date(m.createdAt).toLocaleDateString() : '-',
      ]);
    }

    for (const inv of invites) {
      const expires = new Date(inv.expiresAt).toLocaleDateString();
      const envAccess = inv.environmentIds?.length ? `${inv.environmentIds.length} env(s)` : 'all';
      table.push([
        chalk.yellow('INVITE'),
        inv.email,
        inv.role,
        chalk.gray(`pending (expires ${expires}, envs: ${envAccess})`),
        new Date(inv.createdAt).toLocaleDateString(),
      ]);
    }

    console.log(table.toString());
    console.log('');
  });

teamCmd
  .command('remove <email>')
  .description('Remove a member from the project')
  .option('--yes', 'Skip confirmation')
  .action(async (email, opts) => {
    const token = requireToken();
    const local = requireLocalConfig();

    const membersRes = await apiFetch(`/api/projects/${local.projectId}/members`, {}, token);
    if (!membersRes.ok) { console.error(chalk.red('✗ Failed to fetch members')); process.exit(1); }
    const members: any[] = await membersRes.json();

    const found = members.find((m) => m.user?.email.toLowerCase() === email.trim().toLowerCase());
    if (!found) {
      console.error(chalk.red(`✗ Member '${email}' not found in ${local.projectName}`));
      process.exit(1);
    }

    const proceed = opts.yes || await confirm(`Remove ${email} from ${local.projectName}?`);
    if (!proceed) { console.log(chalk.gray('Cancelled.')); return; }

    const res = await apiFetch(`/api/projects/${local.projectId}/members/${found.userId}`, {
      method: 'DELETE',
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to remove member'}`));
      process.exit(1);
    }

    console.log(chalk.green(`✓ ${email} removed from ${local.projectName}`));
  });

teamCmd
  .command('role <email> <role>')
  .description('Update the role of a project member (OWNER | ADMIN | DEVELOPER | VIEWER)')
  .action(async (email, role) => {
    const token = requireToken();
    const local = requireLocalConfig();

    const membersRes = await apiFetch(`/api/projects/${local.projectId}/members`, {}, token);
    if (!membersRes.ok) { console.error(chalk.red('✗ Failed to fetch members')); process.exit(1); }
    const members: any[] = await membersRes.json();

    const found = members.find((m) => m.user?.email.toLowerCase() === email.trim().toLowerCase());
    if (!found) {
      console.error(chalk.red(`✗ Member '${email}' not found in ${local.projectName}`));
      process.exit(1);
    }

    const res = await apiFetch(`/api/projects/${local.projectId}/members/${found.userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: role.toUpperCase() }),
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to update role'}`));
      process.exit(1);
    }

    console.log(chalk.green(`✓ Updated role for ${email} to ${role.toUpperCase()}`));
  });

teamCmd
  .command('revoke-invite <email>')
  .description('Revoke a pending team invite')
  .action(async (email) => {
    const token = requireToken();
    const local = requireLocalConfig();

    const invitesRes = await apiFetch(`/api/projects/${local.projectId}/invites`, {}, token);
    if (!invitesRes.ok) { console.error(chalk.red('✗ Failed to fetch invites')); process.exit(1); }
    const invites: any[] = await invitesRes.json();

    const found = invites.find((inv) => inv.email.toLowerCase() === email.trim().toLowerCase());
    if (!found) {
      console.error(chalk.red(`✗ Pending invite for '${email}' not found`));
      process.exit(1);
    }

    const res = await apiFetch(`/api/projects/${local.projectId}/invites/${found.id}`, {
      method: 'DELETE',
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to revoke invite'}`));
      process.exit(1);
    }

    console.log(chalk.green(`✓ Invite for ${email} revoked`));
  });

teamCmd
  .command('accept <token>', { hidden: true })
  .description('[Headless] Accept a project invite via raw token')
  .action(async (inviteToken) => {
    const token = requireToken();
    const res = await apiFetch(`/api/invites/${inviteToken}/accept`, {
      method: 'POST',
    }, token);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to accept invite'}`));
      process.exit(1);
    }
    console.log(chalk.green('✓ Invite accepted. You are now a member of the project.'));
  });

// ─── TOKEN COMMAND GROUP ──────────────────────────────────────────────────

const tokenCmd = program
  .command('token')
  .description('Manage CI / service tokens');

tokenCmd
  .command('create')
  .description('Create a service token scoped to a project and environment')
  .requiredOption('--name <name>', 'Token name')
  .requiredOption('-e, --env <env>', 'Environment name')
  .option('--expires <days>', 'Expiration in days (max 90)', '30')
  .option('--read-only', 'Read-only access (pull only)', true)
  .action(async (opts) => {
    const token = requireToken();
    const local = requireLocalConfig();
    const targetEnv = await resolveEnvironment(token, local, opts.env);

    const res = await apiFetch(`/api/projects/${local.projectId}/tokens`, {
      method: 'POST',
      body: JSON.stringify({
        name: opts.name,
        environmentId: targetEnv.id,
        ttlDays: parseInt(opts.expires, 10),
        readOnly: !!opts.readOnly,
      }),
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to create token'}`));
      process.exit(1);
    }

    const data = await res.json();
    console.log('');
    console.log(chalk.green.bold('✓ Service Token Created:'));
    console.log('');
    console.log(`  ${chalk.cyan.bold(data.token)}`);
    console.log('');
    console.log(chalk.yellow('⚠  Store this token securely — it will NOT be shown again.'));
    console.log(chalk.gray(`   Project:     ${local.projectName}`));
    console.log(chalk.gray(`   Environment: ${targetEnv.name}`));
    console.log(chalk.gray(`   Expires:     ${new Date(data.expiresAt).toLocaleString()}`));
    console.log('');
  });

tokenCmd
  .command('list', { isDefault: true })
  .description('List active service tokens for current project')
  .action(async () => {
    const token = requireToken();
    const local = requireLocalConfig();

    const res = await apiFetch(`/api/projects/${local.projectId}/tokens`, {}, token);
    if (!res.ok) { console.error(chalk.red('✗ Failed to list tokens')); process.exit(1); }
    const tokens: any[] = await res.json();

    if (tokens.length === 0) {
      console.log(chalk.gray('No service tokens. Create one with: cloak-env token create --name <name> --env <env>'));
      return;
    }

    const table = new Table({
      head: [chalk.bold('ID'), chalk.bold('NAME'), chalk.bold('ENV'), chalk.bold('SCOPES'), chalk.bold('EXPIRES'), chalk.bold('LAST USED')],
    });

    for (const t of tokens) {
      table.push([
        t.id.slice(0, 8),
        t.name,
        t.environmentName || t.environment?.name || '-',
        (t.scopes || []).join(', '),
        new Date(t.expiresAt).toLocaleDateString(),
        t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleDateString() : 'Never',
      ]);
    }

    console.log(chalk.bold(`\nService Tokens: ${local.projectName}\n`));
    console.log(table.toString());
    console.log('');
  });

tokenCmd
  .command('revoke <tokenId>')
  .description('Revoke a service token by ID')
  .action(async (tokenId) => {
    const token = requireToken();
    const local = requireLocalConfig();

    const res = await apiFetch(`/api/projects/${local.projectId}/tokens/${tokenId}`, {
      method: 'DELETE',
    }, token);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error(chalk.red(`✗ ${err.error || 'Failed to revoke token'}`));
      process.exit(1);
    }

    console.log(chalk.green(`✓ Token ${tokenId} revoked.`));
  });

// ─── EXPORT ───────────────────────────────────────────────────────────────

program
  .command('export')
  .description('Export secrets in json or shell format')
  .requiredOption('--format <format>', 'Export format: json | shell')
  .option('-e, --env <name>', 'Environment name (overrides linked environment)')
  .action(async (opts) => {
    const token = requireToken();
    const local = getOptionalLocalConfig();
    let targetEnvId = local?.environmentId;

    if (local) {
      const resolved = await resolveEnvironment(token, local, opts.env);
      targetEnvId = resolved.id;
    }

    const res = await apiFetch('/api/sync/pull', {
      method: 'POST',
      body: targetEnvId ? JSON.stringify({ environmentId: targetEnvId }) : '{}',
    }, token);

    if (!res.ok) { console.error(chalk.red('✗ Failed to fetch secrets')); process.exit(1); }
    const { secrets } = await res.json();

    const fmt = opts.format.toLowerCase();
    if (fmt === 'json') {
      console.log(JSON.stringify(secrets, null, 2));
    } else if (fmt === 'shell') {
      for (const [k, v] of Object.entries(secrets)) {
        console.log(`export ${k}="${(v as string).replace(/"/g, '\\"')}"`);
      }
    } else {
      console.error(chalk.red("✗ Unsupported format. Use '--format json' or '--format shell' (for dotenv use 'cloak-env pull')"));
      process.exit(1);
    }
  });

// ─── AUDIT ────────────────────────────────────────────────────────────────

program
  .command('audit')
  .description('Tail recent audit log entries for the current project')
  .option('-e, --env <name>', 'Filter by environment name')
  .option('--key <key>', 'Filter by secret key')
  .option('--user <user>', 'Filter by user email')
  .option('--since <since>', 'Filter entries since date (e.g. 2026-01-01)')
  .option('--limit <n>', 'Number of entries', '50')
  .option('--json', 'Output raw JSON')
  .action(async (opts) => {
    const token = requireToken();
    const local = requireLocalConfig();

    let environmentId: string | undefined;
    if (opts.env) {
      const resolved = await resolveEnvironment(token, local, opts.env);
      environmentId = resolved.id;
    }

    const queryParams = new URLSearchParams({
      projectId: local.projectId,
      limit: opts.limit,
    });
    if (environmentId) queryParams.set('environmentId', environmentId);
    if (opts.key) queryParams.set('key', opts.key);
    if (opts.user) queryParams.set('user', opts.user);
    if (opts.since) queryParams.set('since', opts.since);

    const res = await apiFetch(`/api/audit?${queryParams.toString()}`, {}, token);
    if (!res.ok) { console.error(chalk.red('✗ Failed to fetch audit logs')); process.exit(1); }
    const { logs } = await res.json();

    if (opts.json) {
      console.log(JSON.stringify(logs || [], null, 2));
      return;
    }

    if (!logs?.length) { console.log(chalk.gray('No audit logs matching query.')); return; }

    console.log(chalk.bold(`\nAudit log: ${local.projectName}${opts.env ? ' / ' + opts.env : ''}\n`));
    const table = new Table({
      head: [chalk.bold('TIME'), chalk.bold('USER'), chalk.bold('ACTION'), chalk.bold('KEY')],
    });
    for (const log of logs) {
      table.push([
        new Date(log.createdAt).toLocaleString(),
        log.user?.email || '?',
        log.action,
        log.resourceKey || chalk.gray('-'),
      ]);
    }
    console.log(table.toString());
  });

// ─── DOCTOR ───────────────────────────────────────────────────────────────

program
  .command('doctor')
  .description('Sanity-check the local CLOAK-ENV setup and print actionable fixes')
  .action(async () => {
    console.log(chalk.bold('\ncloak-env doctor\n'));
    let issues = 0;

    // 1. gitignore checks
    if (!isInGitignore('.env')) {
      console.log(chalk.red('✗ .env is not in .gitignore'));
      console.log(chalk.gray('  Fix: echo ".env" >> .gitignore\n'));
      issues++;
    } else console.log(chalk.green('✓ .env is in .gitignore'));

    if (!isInGitignore('.cloak-env')) {
      console.log(chalk.red('✗ .cloak-env/ is not in .gitignore'));
      console.log(chalk.gray('  Fix: echo ".cloak-env" >> .gitignore\n'));
      issues++;
    } else console.log(chalk.green('✓ .cloak-env is in .gitignore'));

    // 2. Local config
    const local = loadLocalConfig();
    if (!local) {
      console.log(chalk.red('✗ No project linked'));
      console.log(chalk.gray('  Fix: cloak-env init\n'));
      issues++;
    } else {
      console.log(chalk.green(`✓ Linked to ${local.projectName} / ${local.environmentName}`));
    }

    // 3. Token check
    const token = getToken();
    if (!token) {
      console.log(chalk.red('✗ Not logged in'));
      console.log(chalk.gray('  Fix: cloak-env auth login\n'));
      issues++;
    } else {
      console.log(chalk.green('✓ CLI token present'));
    }

    // 4. Host in use & reachability
    const host = getHost();
    const webUrl = getWebUrl();
    console.log(chalk.bold('Host in use:  ') + chalk.cyan(host));
    console.log(chalk.bold('Dashboard:    ') + chalk.cyan(webUrl));
    try {
      const res = await fetch(`${host}/health`);
      if (res.ok) console.log(chalk.green(`✓ API reachable (${host})`));
      else { console.log(chalk.red(`✗ API returned ${res.status}`)); issues++; }
    } catch {
      console.log(chalk.red(`✗ Cannot reach API at ${host}`));
      console.log(chalk.gray('  Check your network connection or CLOAK_ENV_HOST env var\n'));
      issues++;
    }

    // 5. Windows permission check
    if (process.platform === 'win32') {
      console.log(chalk.yellow('⚠ Note: Windows does not enforce POSIX 0600 file permissions. CLOAK-ENV automatically applies NTFS ACL restrictions via icacls.'));
    }

    // 6. Drift reminder
    console.log(chalk.gray('ℹ To check secret drift against the vault, run: cloak-env status'));

    console.log('');
    if (issues === 0) console.log(chalk.green.bold('All setup checks passed. 🎉'));
    else console.log(chalk.red(`${issues} issue(s) found. See fixes above.`));
  });

// ─── SCAN ─────────────────────────────────────────────────────────────────

program
  .command('scan')
  .description('Scan working directory or git history for likely-secret values not tracked in CLOAK-ENV')
  .option('--history', 'Scan git commit history')
  .action(async (opts) => {
    const SECRET_PATTERNS = [
      { pattern: /(?:AKIA|ASIA)[0-9A-Z]{16}/g, label: 'AWS Access Key' },
      { pattern: /sk-[A-Za-z0-9]{48}/g, label: 'OpenAI API Key' },
      { pattern: /ghp_[A-Za-z0-9]{36}/g, label: 'GitHub PAT' },
      { pattern: /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g, label: 'JWT Token' },
      { pattern: /(?:password|secret|api[_-]?key|token)\s*[:=]\s*[^\s"']{8,}/gi, label: 'Possible secret assignment' },
    ];

    console.log(chalk.bold('\nScanning for un-vaulted secrets...\n'));
    let found = 0;

    if (opts.history) {
      try {
        const logOutput = execSync('git log -p -n 50', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
        for (const { pattern, label } of SECRET_PATTERNS) {
          const matches = logOutput.match(pattern);
          if (matches) {
            console.log(chalk.yellow(`  ${label}`) + chalk.gray(' → Found in git history'));
            found += matches.length;
          }
        }
      } catch {
        console.log(chalk.gray('  (Could not read git history)'));
      }
    }

    const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.next', 'build']);

    function scanDir(dir: string) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { scanDir(full); continue; }
        if (entry.name === '.env') continue;
        try {
          const content = fs.readFileSync(full, 'utf8');
          for (const { pattern, label } of SECRET_PATTERNS) {
            const matches = content.match(pattern);
            if (matches) {
              console.log(chalk.yellow(`  ${label}`) + chalk.gray(` → ${full}`));
              found += matches.length;
            }
          }
        } catch { /* skip */ }
      }
    }

    scanDir(process.cwd());
    if (found === 0) console.log(chalk.green('✓ No obvious un-vaulted secrets found.'));
    else {
      console.log('');
      console.log(chalk.yellow(`${found} potential secret(s) found. Consider: cloak-env push`));
    }
  });

// ─── HOOK ─────────────────────────────────────────────────────────────────

const hookCmd = program
  .command('hook')
  .description('Manage Git hooks');

hookCmd
  .command('install')
  .description('Install a pre-commit Git hook that scans for secrets')
  .action(() => {
    const gitDir = path.join(process.cwd(), '.git');
    if (!fs.existsSync(gitDir)) {
      console.error(chalk.red('✗ Not a git repository (no .git directory found)'));
      process.exit(1);
    }
    const hooksDir = path.join(gitDir, 'hooks');
    if (!fs.existsSync(hooksDir)) fs.mkdirSync(hooksDir, { recursive: true });
    const hookPath = path.join(hooksDir, 'pre-commit');
    const hookScript = '#!/bin/sh\n# CLOAK-ENV pre-commit secret scan\nnpx cloak-env scan\n';
    fs.writeFileSync(hookPath, hookScript, { mode: 0o755 });
    try { fs.chmodSync(hookPath, 0o755); } catch {}
    console.log(chalk.green('✓ Pre-commit hook installed at .git/hooks/pre-commit'));
  });

// ─── UPDATE ───────────────────────────────────────────────────────────────

const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const NPM_REGISTRY_LATEST_URL = 'https://registry.npmjs.org/cloak-env/latest';

function isNewerVersion(current: string, latest: string): boolean {
  const parse = (v: string) => v.replace(/^v/, '').split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const [cMaj = 0, cMin = 0, cPat = 0] = parse(current);
  const [lMaj = 0, lMin = 0, lPat = 0] = parse(latest);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

async function fetchLatestCliVersion(timeoutMs = 1500): Promise<string | null> {
  try {
    const res = await fetch(NPM_REGISTRY_LATEST_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: string };
    return typeof data.version === 'string' ? data.version.trim() : null;
  } catch {
    return null;
  }
}

async function refreshLatestVersionIfStale(): Promise<void> {
  const config = loadGlobalConfig();
  if (config.lastUpdateCheck && Date.now() - config.lastUpdateCheck < UPDATE_CHECK_INTERVAL_MS) {
    return;
  }
  const latest = await fetchLatestCliVersion(1500);
  if (!latest) return;
  const updated = loadGlobalConfig();
  updated.lastUpdateCheck = Date.now();
  updated.latestVersion = latest;
  saveGlobalConfig(updated);
}

function printUpdateNoticeIfAvailable(): void {
  const config = loadGlobalConfig();
  if (!config.latestVersion || !isNewerVersion(cliPackageVersion, config.latestVersion)) return;
  process.stderr.write(
    `\n${chalk.yellow(`Update available: ${cliPackageVersion} → ${config.latestVersion}.`)} Run: ${chalk.cyan('cloak-env update')}\n`
  );
}

program
  .command('update')
  .description('Update cloak-env CLI to the latest version from npm')
  .action(async () => {
    const spinner = ora({ text: 'Checking for updates...', color: 'cyan' }).start();
    const latest = await fetchLatestCliVersion(5000);
    if (!latest) {
      spinner.fail('Could not reach npm registry to check for updates.');
      process.exit(1);
    }

    const config = loadGlobalConfig();
    config.lastUpdateCheck = Date.now();
    config.latestVersion = latest;
    saveGlobalConfig(config);

    if (!isNewerVersion(cliPackageVersion, latest)) {
      spinner.succeed(chalk.green(`Already on the latest version (${cliPackageVersion}).`));
      return;
    }

    spinner.text = `Updating cloak-env (${cliPackageVersion} → ${latest})...`;
    spinner.stop();

    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const result = spawnSync(npmCmd, ['install', '-g', `cloak-env@${latest}`], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    if (result.status !== 0) {
      console.error(chalk.red(`✗ Update failed. Try running manually: npm install -g cloak-env@${latest}`));
      process.exit(result.status ?? 1);
    }

    console.log(chalk.green(`✓ Updated cloak-env to ${latest}.`));
  });

const cliArgs = process.argv.slice(2);
const helpOnly = cliArgs.length === 0 || cliArgs.includes('--help') || cliArgs.includes('-h') || cliArgs.includes('--version') || cliArgs.includes('-V');
const removedCommand = cliArgs[0] === 'env' && cliArgs[1] === 'switch';
const skipUpdateCheck = helpOnly || removedCommand || cliArgs[0] === 'update' || Boolean(process.env.CI) || Boolean(process.env.CLOAK_ENV_NO_UPDATE_CHECK);
(async () => {
  if (!helpOnly && !removedCommand) {
    try {
      await initializeCredentials();
    } catch {
      process.stderr.write('CLOAK-ENV CLI could not securely access local credentials.\n');
      process.exitCode = 1;
      return;
    }
  }
  const updateCheckPromise = !skipUpdateCheck ? refreshLatestVersionIfStale() : Promise.resolve();
  try {
    await program.parseAsync();
  } catch (err: any) {
    const msg = err?.code || err?.cause?.code || 'Request or command failed';
    process.stderr.write(`CLOAK-ENV CLI error: ${msg}\n`);
    process.exitCode = 1;
  }
  if (!skipUpdateCheck) {
    await Promise.race([updateCheckPromise, new Promise((resolve) => setTimeout(resolve, 800))]);
    printUpdateNoticeIfAvailable();
  }
})();

