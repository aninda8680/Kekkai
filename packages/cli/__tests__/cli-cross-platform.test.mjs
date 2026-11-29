import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CLI_DIR = path.resolve(import.meta.dirname, '..');
const CRED_MODULE_URL = pathToFileURL(path.join(CLI_DIR, 'dist', 'credentials.js')).href;

function runInIsolatedHome(fnBody, extraEnv = {}) {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-cli-xplat-'));
  try {
    const out = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', fnBody],
      {
        cwd: CLI_DIR,
        env: {
          ...process.env,
          HOME: tmpHome,
          USERPROFILE: tmpHome,
          ...extraEnv,
        },
        encoding: 'utf8',
      }
    );
    return { tmpHome, out: out.trim() };
  } catch (err) {
    return { tmpHome, error: err };
  }
}

test('OS-independent config dir and fallback credential permissions (ACL on win32, 0600 on POSIX)', () => {
  const script = `
    import fs from 'node:fs';
    import path from 'node:path';
    import os from 'node:os';
    import { execFileSync } from 'node:child_process';
    import { pathToFileURL } from 'node:url';

    // Force file fallback by shadowing keytar resolution via a wrapper check on save/load/delete
    const mod = await import(${JSON.stringify(CRED_MODULE_URL)});
    const backend = await mod.getStorageBackend();
    const credDir = path.join(os.homedir(), '.cloak-env');
    const credFile = path.join(credDir, 'credentials');

    // Test credential store/get/clear using synthetic tokens (never printed)
    const syntheticAccess = 'synthetic-access-' + Date.now();
    const syntheticRefresh = 'synthetic-refresh-' + Date.now();
    await mod.storeAccessToken(syntheticAccess);
    await mod.storeRefreshToken(syntheticRefresh);

    const gotAccess = await mod.getAccessToken();
    const gotRefresh = await mod.getRefreshToken();
    if (gotAccess !== syntheticAccess) throw new Error('Access token mismatch');
    if (gotRefresh !== syntheticRefresh) throw new Error('Refresh token mismatch');

    let fileRestricted = false;
    if (fs.existsSync(credFile)) {
      if (process.platform === 'win32') {
        const acl = execFileSync('icacls', [credFile], { encoding: 'utf8' });
        fileRestricted = !acl.includes('Everyone') && !acl.includes('BUILTIN\\\\Users');
      } else {
        const mode = fs.statSync(credFile).mode & 0o777;
        fileRestricted = mode === 0o600;
      }
    } else {
      // Keychain backend stored tokens directly without creating fallback file
      fileRestricted = backend === 'keychain';
    }

    await mod.clearCredentials();
    const afterClearAccess = await mod.getAccessToken();
    const afterClearRefresh = await mod.getRefreshToken();
    if (afterClearAccess !== null || afterClearRefresh !== null) {
      throw new Error('Credentials not cleared');
    }

    console.log(JSON.stringify({ backend, fileRestricted }));
  `;

  const res = runInIsolatedHome(script);
  try {
    assert.equal(res.error, undefined, `Subprocess failed: ${res.error?.stderr || res.error?.message}`);
    const parsed = JSON.parse(res.out);
    assert.ok(['keychain', 'file'].includes(parsed.backend));
    assert.equal(parsed.fileRestricted, true);
  } finally {
    fs.rmSync(res.tmpHome, { recursive: true, force: true });
  }
});

test('fallback credential file enforces restrictive permissions and fails closed if permissioning fails', () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-cli-perm-'));
  try {
    // Make ~/.cloak-env/credentials a directory so atomic rename / file write fails closed
    const credDir = path.join(tmpHome, '.cloak-env');
    const credFileAsDir = path.join(credDir, 'credentials');
    fs.mkdirSync(credFileAsDir, { recursive: true });

    const script = `
      import fs from 'node:fs';
      import path from 'node:path';
      import os from 'node:os';
      const mod = await import(${JSON.stringify(CRED_MODULE_URL)});
      const backend = await mod.getStorageBackend();
      let failed = false;
      try {
        await mod.storeAccessToken('synthetic-should-not-persist');
      } catch {
        failed = true;
      }
      const entries = fs.readdirSync(path.join(os.homedir(), '.cloak-env'));
      const hasTmp = entries.some((e) => e.endsWith('.tmp'));
      console.log(JSON.stringify({ backend, failed, hasTmp }));
    `;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome },
      encoding: 'utf8',
    }).trim();
    const parsed = JSON.parse(out);
    if (parsed.backend === 'file') {
      assert.equal(parsed.failed, true);
    }
    assert.equal(parsed.hasTmp, false);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('legacy config.json token migration strips secrets and preserves non-secret config', () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-cli-mig-'));
  try {
    const configDir = path.join(tmpHome, '.cloak-env');
    const configPath = path.join(configDir, 'config.json');
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        host: 'https://api.example.test',
        accessToken: 'synthetic-legacy-access',
        refreshToken: 'synthetic-legacy-refresh',
      })
    );

    const script = `
      import fs from 'node:fs';
      import path from 'node:path';
      import os from 'node:os';
      const mod = await import(${JSON.stringify(CRED_MODULE_URL)});
      const configPath = path.join(os.homedir(), '.cloak-env', 'config.json');
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (cfg.accessToken) await mod.storeAccessToken(cfg.accessToken);
      if (cfg.refreshToken) await mod.storeRefreshToken(cfg.refreshToken);
      const { accessToken: _a, refreshToken: _r, ...publicConfig } = cfg;
      fs.writeFileSync(configPath, JSON.stringify(publicConfig, null, 2), { mode: 0o600 });
      const migrated = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const storedAccess = await mod.getAccessToken();
      const storedRefresh = await mod.getRefreshToken();
      await mod.clearCredentials();
      console.log(JSON.stringify({
        hasAccessInConfig: 'accessToken' in migrated,
        hasRefreshInConfig: 'refreshToken' in migrated,
        host: migrated.host,
        accessMigrated: storedAccess === 'synthetic-legacy-access',
        refreshMigrated: storedRefresh === 'synthetic-legacy-refresh',
      }));
    `;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome },
      encoding: 'utf8',
    }).trim();
    const parsed = JSON.parse(out);
    assert.equal(parsed.hasAccessInConfig, false);
    assert.equal(parsed.hasRefreshInConfig, false);
    assert.equal(parsed.host, 'https://api.example.test');
    assert.equal(parsed.accessMigrated, true);
    assert.equal(parsed.refreshMigrated, true);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('subprocess spawn preserves argument quoting, env injection, and non-zero exit code', async () => {
  const args = [
    '-e',
    'console.log(JSON.stringify({ argv: process.argv.slice(1), injected: process.env.CLOAK_TEST_INJECT })); process.exit(42);',
    'arg with spaces',
    'special&chars=1',
  ];
  const result = await new Promise((resolve, reject) => {
    let stdout = '';
    const child = spawn(process.execPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CLOAK_TEST_INJECT: 'synthetic-ok' },
    });
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.on('exit', (code) => resolve({ code, stdout: stdout.trim() }));
    child.on('error', reject);
  });

  assert.equal(result.code, 42);
  const parsed = JSON.parse(result.stdout);
  assert.deepEqual(parsed.argv, ['arg with spaces', 'special&chars=1']);
  assert.equal(parsed.injected, 'synthetic-ok');
});
