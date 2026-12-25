import { test } from 'node:test';
import assert from 'node:assert';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliEntry = path.resolve(__dirname, '../dist/index.js');

function runCli(args) {
  try {
    return {
      stdout: execSync(`node "${cliEntry}" ${args}`, { encoding: 'utf8' }),
      code: 0,
    };
  } catch (err) {
    return {
      stdout: err.stdout ? err.stdout.toString() : '',
      stderr: err.stderr ? err.stderr.toString() : err.message,
      code: err.status ?? 1,
    };
  }
}

test('1. Main help does not list removed commands or flags', () => {
  const { stdout } = runCli('--help');
  assert.ok(!stdout.includes('env switch'), 'Should not mention env switch');
  assert.ok(!stdout.match(/\bclone\b.*<sourceEnv>/), 'Top level clone should be removed');
  assert.ok(stdout.includes('env clone') || stdout.includes('env'), 'env subcommands should exist');
  assert.ok(stdout.includes('restore'), 'restore should be listed');
  assert.ok(stdout.includes('team'), 'team should be listed');
  assert.ok(stdout.includes('token'), 'token should be listed');
  assert.ok(stdout.includes('export'), 'export should be listed');
});

test('2. auth help lists --local and --host, and does not list removed --verbose', () => {
  const loginHelp = runCli('auth login --help').stdout;
  assert.ok(loginHelp.includes('--local'), '--local should be listed');
  assert.ok(loginHelp.includes('--host'), '--host should be listed');

  const statusHelp = runCli('auth status --help').stdout;
  assert.ok(!statusHelp.includes('--verbose'), '--verbose should not be listed');
});

test('3. env help lists new commands and has no aliases or env switch', () => {
  const envHelp = runCli('env --help').stdout;
  assert.ok(!envHelp.includes('switch'), 'env help should not include switch');
  assert.ok(envHelp.includes('protect'), 'env help should include protect');
  assert.ok(envHelp.includes('unprotect'), 'env help should include unprotect');
  assert.ok(envHelp.includes('clone'), 'env help should include clone');
  assert.ok(envHelp.includes('example'), 'env help should include example');
  assert.ok(envHelp.includes('rename'), 'env help should include rename');
  assert.ok(envHelp.includes('delete'), 'env help should include delete');
});

test('4. Running env switch outputs clear removal message with exit code 1', () => {
  const res = runCli('env switch staging');
  const out = res.stdout + res.stderr;
  assert.strictEqual(res.code, 1);
  assert.ok(out.includes('Removed. Use `--env <name>` or re-run `cloak-env init --force`.'));
});

test('5. push and pull help list --file and --env correctly', () => {
  const pushHelp = runCli('push --help').stdout;
  assert.ok(pushHelp.includes('--file'), 'push should have --file');
  assert.ok(pushHelp.includes('--env'), 'push should have --env');
  assert.ok(pushHelp.includes('--prune'), 'push should have --prune');
  assert.ok(pushHelp.includes('--confirm-env'), 'push should have --confirm-env');

  const pullHelp = runCli('pull --help').stdout;
  assert.ok(pullHelp.includes('--file'), 'pull should have --file');
  assert.ok(pullHelp.includes('--env'), 'pull should have --env');
  assert.ok(pullHelp.includes('--merge'), 'pull should have --merge');
  assert.ok(pullHelp.includes('--confirm-env'), 'pull should have --confirm-env');
});

test('6. set help has --stdin and --from-file but NO --value', () => {
  const setHelp = runCli('set --help').stdout;
  assert.ok(setHelp.includes('--stdin'), 'set should have --stdin');
  assert.ok(setHelp.includes('--from-file'), 'set should have --from-file');
  assert.ok(!setHelp.includes('--value'), 'set should NOT have --value flag');
});

test('7. get help has --copy', () => {
  const getHelp = runCli('get --help').stdout;
  assert.ok(getHelp.includes('--copy'), 'get should have --copy flag');
});

test('8. team help lists all team subcommands', () => {
  const teamHelp = runCli('team --help').stdout;
  assert.ok(teamHelp.includes('invite'), 'team invite');
  assert.ok(teamHelp.includes('list'), 'team list');
  assert.ok(teamHelp.includes('remove'), 'team remove');
  assert.ok(teamHelp.includes('role'), 'team role');
  assert.ok(teamHelp.includes('revoke-invite'), 'team revoke-invite');
});

test('9. token help lists token subcommands', () => {
  const tokenHelp = runCli('token --help').stdout;
  assert.ok(tokenHelp.includes('create'), 'token create');
  assert.ok(tokenHelp.includes('list'), 'token list');
  assert.ok(tokenHelp.includes('revoke'), 'token revoke');
});

test('10. audit help lists filtering flags', () => {
  const auditHelp = runCli('audit --help').stdout;
  assert.ok(auditHelp.includes('--key'), 'audit --key');
  assert.ok(auditHelp.includes('--user'), 'audit --user');
  assert.ok(auditHelp.includes('--env'), 'audit --env');
  assert.ok(auditHelp.includes('--since'), 'audit --since');
  assert.ok(auditHelp.includes('--json'), 'audit --json');
});

test('11. update command is listed in help', () => {
  const mainHelp = runCli('--help').stdout;
  assert.ok(mainHelp.includes('update'), 'main help should list update');
  assert.ok(mainHelp.includes('https://cloak-env.vercel.app'), 'main help should include frontend dashboard URL');
  const updateHelp = runCli('update --help').stdout;
  assert.ok(updateHelp.includes('Update cloak-env CLI'), 'update --help should describe update');
});
