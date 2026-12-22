import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createWorktree, removeWorktree } from '../src/git.js';
import { prepareCheckouts } from '../src/index.js';
import { checkPorts } from '../src/server.js';

test('checks for occupied and duplicate ports and accepts available ports', async (t) => {
  const first = createServer().listen(0);
  const second = createServer().listen(0);
  t.after(() => {
    first.close();
    second.close();
  });
  await Promise.all([once(first, 'listening'), once(second, 'listening')]);
  const basePort = first.address().port;
  const currentPort = second.address().port;

  await assert.rejects(checkPorts(basePort, basePort), /must be different/);
  await assert.rejects(checkPorts(basePort, currentPort), new RegExp(`Port ${basePort} is unavailable`));
  await new Promise(resolve => first.close(resolve));
  await assert.rejects(checkPorts(basePort, currentPort), new RegExp(`Port ${currentPort} is unavailable`));
  await new Promise(resolve => second.close(resolve));
  await checkPorts(basePort, currentPort);
});

test('prepares the current checkout and fresh base with different local dependency versions', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-install-test-'));
  const react = join(cwd, 'fixture-react');
  const originalEnv = { ...process.env };
  process.env.npm_config_offline = 'true';
  process.env.npm_config_audit = 'false';
  process.env.npm_config_fund = 'false';
  process.env.npm_config_cache = join(cwd, '.npm-cache');
  let base;
  t.after(() => {
    process.env = originalEnv;
    try {
      if (base) removeWorktree(cwd, base);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  const git = (...args) => execFileSync('git', args, { cwd });
  const writeDependency = version => {
    writeFileSync(join(react, 'package.json'), JSON.stringify({ name: 'react', version }));
    writeFileSync(join(react, 'index.js'), `module.exports = '${version}';`);
    rmSync(join(cwd, 'package-lock.json'), { force: true });
    execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd });
  };

  git('init', '-q', '-b', 'main');
  mkdirSync(react);
  writeFileSync(join(cwd, '.gitignore'), 'node_modules/\n.npm-cache/\n.env.local\n');
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { react: 'file:./fixture-react' } }));
  writeDependency('1.0.0');
  git('add', '.gitignore', 'package.json', 'package-lock.json', 'fixture-react');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'Base');
  writeDependency('2.0.0');
  writeFileSync(join(cwd, '.env.local'), 'TEST=fixture');
  base = createWorktree(cwd, 'main');

  await prepareCheckouts(cwd, base);

  for (const [directory, version] of [[cwd, '2.0.0'], [base, '1.0.0']]) {
    const loaded = execFileSync(process.execPath, ['-p', 'require("react")'], { cwd: directory, encoding: 'utf8' });
    assert.equal(loaded.trim(), version);
  }
  assert.equal(readFileSync(join(base, '.env.local'), 'utf8'), 'TEST=fixture');
});
