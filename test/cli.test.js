import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseOptions } from '../src/index.js';
import { checkPorts } from '../src/server.js';

function waitForComparisonURL(child) {
  return new Promise((resolve, reject) => {
    let output = '';
    let errors = '';
    const timer = setTimeout(() => reject(new Error(`CLI did not start: ${output}\n${errors}`)), 15000);
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/Comparison URL: (http:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.stderr.on('data', chunk => { errors += chunk; });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`CLI exited ${code}: ${errors}`)); });
  });
}

test('reads the base ref and default options', () => {
  assert.deepEqual(parseOptions(['main']), {
    baseRef: 'main',
    basePort: 5174,
    currentPort: 5173,
    open: true,
  });
});

test('reads custom ports and suppresses browser opening', () => {
  assert.deepEqual(parseOptions(['origin/main', '--base-port', '3000', '--current-port=3001', '--no-open']), {
    baseRef: 'origin/main',
    basePort: 3000,
    currentPort: 3001,
    open: false,
  });
});

test('rejects missing refs, extra arguments, unknown flags and invalid ports', () => {
  for (const args of [[], ['main', 'extra'], ['main', '--unknown'], ['main', '--base-port']]) {
    assert.throws(() => parseOptions(args));
  }

  for (const port of ['0', '65536', '1.5', 'abc', '-1', '']) {
    assert.throws(() => parseOptions(['v1.2.0', `--current-port=${port}`]), /--current-port/);
  }
});

test('CLI invocation reports errors with usage and a failing exit code', () => {
  const result = spawnSync(process.execPath, ['bin/cli.js'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /base branch, ref, or tag is required/);
  assert.match(result.stderr, /Usage:/);
  const nonRepo = spawnSync(process.execPath, [fileURLToPath(new URL('../bin/cli.js', import.meta.url)), 'main'], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(nonRepo.status, 1);
  assert.match(nonRepo.stderr, /not a Git working tree/);
});

test('CLI starts both versions of a dirty checkout and hosts the comparison', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-cli-test-'));
  const env = { ...process.env, npm_config_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_cache: join(cwd, '.npm-cache') };
  const bin = join(cwd, '.test-bin');
  const marker = join(bin, 'opened.json');
  mkdirSync(bin);
  env.PATH = bin + delimiter + env.PATH;
  env.VERSION_SLIDER_TEST_OPENED = marker;
  writeFileSync(join(bin, process.platform === 'darwin' ? 'open' : 'xdg-open'), `#!${process.execPath}
const fs = require('node:fs');
fetch(process.argv[2]).then(response => fs.writeFileSync(process.env.VERSION_SLIDER_TEST_OPENED, JSON.stringify({url: process.argv[2], status: response.status})));
`, { mode: 0o755 });
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  let child;
  t.after(async () => {
    if (child?.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await exited;
    }
    rmSync(cwd, { recursive: true, force: true });
  });

  git('init', '-q', '-b', 'main');
  for (const name of ['react', 'vite']) {
    const dir = join(cwd, `fixture-${name}`);
    mkdirSync(dir);
    const pkg = { name, version: '1.0.0' };
    if (name === 'vite') pkg.bin = { vite: 'index.cjs' };
    writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
  }
  writeFileSync(join(cwd, 'fixture-vite', 'index.cjs'), `#!/usr/bin/env node
const http = require('node:http');
const fs = require('node:fs');
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
const content = fs.readFileSync('app.txt', 'utf8');
if (process.env.VERSION_SLIDER_TEST_FAIL_BASE && content === 'base content') process.exit(7);
const server = http.createServer((req, res) => {
  if (req.url === '/exit' && content === 'current content') {
    res.end('exiting');
    server.close(() => process.exit(0));
  } else {
    res.writeHead(200, {'Content-Type':'text/html'}).end('<html><head></head><body>' + content + '</body></html>');
  }
}).listen(port);
`, { mode: 0o755 });
  writeFileSync(join(cwd, 'preinstall.cjs'), `
if (process.env.VERSION_SLIDER_TEST_INSTALL_PORT) {
  const http = require('node:http');
  const fs = require('node:fs');
  http.createServer((req, res) => res.end('installing')).listen(Number(process.env.VERSION_SLIDER_TEST_INSTALL_PORT), () => {
    fs.writeFileSync(process.env.VERSION_SLIDER_TEST_INSTALL_MARKER, 'ready');
  });
}
`);
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { dev: 'vite', preinstall: 'node preinstall.cjs' }, dependencies: { react: 'file:./fixture-react' }, devDependencies: { vite: 'file:./fixture-vite' } }));
  writeFileSync(join(cwd, '.gitignore'), 'node_modules/\n.npm-cache/\n.test-bin/\n');
  writeFileSync(join(cwd, 'app.txt'), 'base content');
  execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd, env });
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'Base');
  writeFileSync(join(cwd, 'app.txt'), 'current content');
  writeFileSync(join(cwd, 'untracked.txt'), 'keep');
  const status = git('status', '--porcelain');
  const worktrees = git('worktree', 'list', '--porcelain');

  const sockets = [createServer().listen(0), createServer().listen(0), createServer().listen(0)];
  await Promise.all(sockets.map(socket => once(socket, 'listening')));
  const [currentPort, basePort, installPort] = sockets.map(socket => socket.address().port);
  await Promise.all(sockets.map(socket => new Promise(resolve => socket.close(resolve))));
  const cliArgs = [fileURLToPath(new URL('../bin/cli.js', import.meta.url)), 'main', '--current-port', String(currentPort), '--base-port', String(basePort)];
  const assertClean = async url => {
    assert.equal(git('worktree', 'list', '--porcelain'), worktrees);
    assert.equal(git('status', '--porcelain'), status);
    await checkPorts(basePort, currentPort);
    if (url) await assert.rejects(fetch(url));
  };
  child = spawn(process.execPath, [...cliArgs, '--no-open'], { cwd, env });

  const url = await waitForComparisonURL(child);

  const html = await (await fetch(url)).text();
  for (const [id, port, content] of [['current', currentPort, 'current content'], ['base', basePort, 'base content']]) {
    assert.match(await (await fetch(`http://localhost:${port}/`)).text(), new RegExp(content));
    const frame = html.match(new RegExp(`id="${id}"[^>]*src="([^"]+)"`))[1];
    const body = await (await fetch(frame)).text();
    assert.match(body, new RegExp(content));
    assert.match(body, /__react-version-slider__\/injector.js/);
  }
  assert.equal(git('status', '--porcelain'), status);
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  assert.deepEqual(await exited, [143, null]);
  await assertClean(url);
  assert.equal(existsSync(marker), false);

  child = spawn(process.execPath, cliArgs, { cwd, env });
  const openedURL = await waitForComparisonURL(child);
  for (let attempt = 0; attempt < 100 && !existsSync(marker); attempt++) await delay(25);
  assert.deepEqual(JSON.parse(readFileSync(marker, 'utf8')), { url: openedURL, status: 200 });
  assert.equal((await fetch(openedURL)).status, 200);
  const openedExit = once(child, 'exit');
  child.kill('SIGINT');
  assert.deepEqual(await openedExit, [130, null]);
  await assertClean(openedURL);

  child = spawn(process.execPath, [...cliArgs, '--no-open'], { cwd, env });
  const normalURL = await waitForComparisonURL(child);
  const normalExit = once(child, 'exit');
  assert.equal(await (await fetch(`http://localhost:${currentPort}/exit`)).text(), 'exiting');
  assert.deepEqual(await normalExit, [0, null]);
  await assertClean(normalURL);

  child = spawn(process.execPath, [...cliArgs, '--no-open'], { cwd, env: { ...env, VERSION_SLIDER_TEST_FAIL_BASE: '1' } });
  const failedExit = once(child, 'exit');
  await assert.rejects(waitForComparisonURL(child), /exited before readiness \(7\)/);
  assert.deepEqual(await failedExit, [1, null]);
  await assertClean();

  const installMarker = join(bin, 'installing');
  child = spawn(process.execPath, [...cliArgs, '--no-open'], { cwd, env: { ...env, VERSION_SLIDER_TEST_INSTALL_PORT: String(installPort), VERSION_SLIDER_TEST_INSTALL_MARKER: installMarker } });
  child.stdout.resume();
  child.stderr.resume();
  const installExit = once(child, 'exit');
  for (let attempt = 0; attempt < 200 && !existsSync(installMarker); attempt++) await delay(25);
  assert.equal(existsSync(installMarker), true);
  child.kill('SIGINT');
  assert.deepEqual(await installExit, [130, null]);
  await assertClean();
  await checkPorts(installPort, currentPort);
});
