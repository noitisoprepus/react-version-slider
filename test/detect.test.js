import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectInstallCommand, detectPackageManager, detectStartCommand, readReactPackage } from '../src/detect.js';

test('recognizes React package metadata and rejects missing, malformed and non-React packages', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pkgFile = join(cwd, 'package.json');

  assert.throws(() => readReactPackage(cwd), /Could not read package.json/);
  writeFileSync(pkgFile, '{');
  assert.throws(() => readReactPackage(cwd), /Could not read package.json/);
  writeFileSync(pkgFile, JSON.stringify({ dependencies: { vue: '^3.0.0' } }));
  assert.throws(() => readReactPackage(cwd), /Not a React project/);

  for (const dependencyType of ['dependencies', 'devDependencies']) {
    const pkg = { [dependencyType]: { react: '^19.0.0' } };
    writeFileSync(pkgFile, JSON.stringify(pkg));
    assert.deepEqual(readReactPackage(cwd), pkg);
  }
});

test('detects Vite development scripts and passes the requested port', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pkgFile = join(cwd, 'package.json');

  for (const [manager, script, body] of [
    ['npm', 'dev', 'vite'],
    ['yarn', 'start', 'vite --host'],
    ['pnpm', 'dev', 'vite serve'],
  ]) {
    writeFileSync(pkgFile, JSON.stringify({
      dependencies: { react: '*' },
      scripts: { [script]: body },
      packageManager: `${manager}@1.0.0`,
    }));
    const args = ['run', script, ...(manager === 'npm' ? ['--'] : []), '--port', '3001', '--host', '127.0.0.1', '--strictPort'];
    assert.deepEqual(detectStartCommand(cwd, 3001), { command: manager, args, env: {} });
  }

  writeFileSync(pkgFile, JSON.stringify({ dependencies: { react: '*' }, scripts: { dev: 'vite build', start: 'vite preview' } }));
  assert.throws(() => detectStartCommand(cwd, 3001), /No supported React development script/);
});

test('detects CRA development scripts and configures PORT without opening an extra browser', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pkgFile = join(cwd, 'package.json');

  for (const manager of ['npm', 'yarn', 'pnpm']) {
    writeFileSync(pkgFile, JSON.stringify({
      dependencies: { react: '*', 'react-scripts': '*' },
      scripts: { start: 'react-scripts start', build: 'react-scripts build' },
      packageManager: `${manager}@1.0.0`,
    }));
    assert.deepEqual(detectStartCommand(cwd, 3000), {
      command: manager,
      args: ['run', 'start'],
      env: { HOST: '127.0.0.1', PORT: '3000', BROWSER: 'none' },
    });
  }
});

test('detects Next.js development commands and rejects production-only scripts', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pkgFile = join(cwd, 'package.json');

  for (const manager of ['npm', 'yarn', 'pnpm']) {
    writeFileSync(pkgFile, JSON.stringify({
      dependencies: { react: '*', next: '*' },
      scripts: { dev: 'next dev --turbopack', start: 'next start' },
      packageManager: `${manager}@1.0.0`,
    }));
    const args = ['run', 'dev', ...(manager === 'npm' ? ['--'] : []), '--port', '5174', '--hostname', '127.0.0.1'];
    assert.deepEqual(detectStartCommand(cwd, 5174), { command: manager, args, env: {} });
  }

  writeFileSync(pkgFile, JSON.stringify({ dependencies: { react: '*', next: '*' }, scripts: { start: 'next start' } }));
  assert.throws(() => detectStartCommand(cwd, 5174), /No supported React development script/);
});

test('detects npm, yarn and pnpm by packageManager or lockfile', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  assert.equal(detectPackageManager(cwd, {}), 'npm');
  for (const [manager, lockfile] of Object.entries({ npm: 'package-lock.json', yarn: 'yarn.lock', pnpm: 'pnpm-lock.yaml' })) {
    assert.equal(detectPackageManager(cwd, { packageManager: `${manager}@1.0.0` }), manager);
    writeFileSync(join(cwd, lockfile), '');
    assert.equal(detectPackageManager(cwd, {}), manager);
    rmSync(join(cwd, lockfile));
  }

  writeFileSync(join(cwd, 'npm-shrinkwrap.json'), '');
  writeFileSync(join(cwd, 'package-lock.json'), '');
  assert.equal(detectPackageManager(cwd, {}), 'npm');
  writeFileSync(join(cwd, 'yarn.lock'), '');
  assert.throws(() => detectPackageManager(cwd, {}), /Conflicting package manager lockfiles/);
  assert.equal(detectPackageManager(cwd, { packageManager: 'yarn@4.0.0' }), 'yarn');
  assert.throws(() => detectPackageManager(cwd, { packageManager: 'bun@1.0.0' }), /Unsupported package manager/);
});

test('uses locked dependency installation commands when a lockfile exists', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  for (const [manager, lockfile, args] of [
    ['npm', 'package-lock.json', ['ci']],
    ['yarn', 'yarn.lock', ['install', '--frozen-lockfile']],
    ['pnpm', 'pnpm-lock.yaml', ['install', '--frozen-lockfile']],
  ]) {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ dependencies: { react: '*' }, packageManager: `${manager}@1.0.0` }));
    assert.deepEqual(detectInstallCommand(cwd), { command: manager, args: ['install'] });
    writeFileSync(join(cwd, lockfile), '');
    assert.deepEqual(detectInstallCommand(cwd), { command: manager, args });
    rmSync(join(cwd, lockfile));
  }
});
