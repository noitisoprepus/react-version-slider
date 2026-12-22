import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createWorktree, removeWorktree } from '../src/git.js';
import { parseOptions, prepareCheckouts } from '../src/index.js';
import { checkPorts, startServers, stopServers, waitForServers } from '../src/server.js';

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

test('starts both development scripts in their own app directories with default and custom ports', async (t) => {
  const current = mkdtempSync(join(tmpdir(), 'version-slider-current-'));
  const base = mkdtempSync(join(tmpdir(), 'version-slider-base-'));
  t.after(() => {
    rmSync(current, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  });

  for (const cwd of [current, base]) {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { react: '*' }, scripts: { dev: 'vite' } }));
    mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
    writeFileSync(join(cwd, 'node_modules', '.bin', 'vite'), `#!/usr/bin/env node
const http = require('node:http');
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
http.createServer((req, res) => res.end(JSON.stringify({ cwd: process.cwd(), port }))).listen(port);
`, { mode: 0o755 });
  }

  const customSockets = [createServer().listen(0), createServer().listen(0)];
  await Promise.all(customSockets.map(socket => once(socket, 'listening')));
  const customPorts = customSockets.map(socket => socket.address().port);
  await Promise.all(customSockets.map(socket => new Promise(resolve => socket.close(resolve))));

  for (const options of [parseOptions(['main']), parseOptions(['main', '--current-port', String(customPorts[0]), '--base-port', String(customPorts[1])])]) {
    await checkPorts(options.basePort, options.currentPort);
    const servers = await startServers(current, base, options);
    try {
      await waitForServers(servers, { timeoutMs: 3000 });
      for (const { cwd, port, child } of servers) {
        let response;
        for (let attempt = 0; attempt < 100; attempt++) {
          if (child.exitCode !== null) throw new Error(`Fixture server exited: ${child.exitCode}`);
          response = await fetch(`http://127.0.0.1:${port}`).catch(() => undefined);
          if (response) break;
          await delay(25);
        }
        assert.ok(response, `Fixture did not start on ${port}`);
        assert.deepEqual(await response.json(), { cwd, port });
      }
    } finally {
      await stopServers(servers);
    }
    await stopServers(servers);
    await checkPorts(options.basePort, options.currentPort);
  }
});

test('cleans up a partial launch when the second package manager cannot start', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'version-slider-start-failure-'));
  const current = join(root, 'current');
  const base = join(root, 'base');
  const bin = join(root, 'bin');
  const oldPath = process.env.PATH;
  t.after(() => {
    process.env.PATH = oldPath;
    rmSync(root, { recursive: true, force: true });
  });
  for (const cwd of [current, base, bin]) mkdirSync(cwd);
  for (const [cwd, manager] of [[current, 'npm'], [base, 'yarn']]) {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ dependencies: { react: '*' }, scripts: { dev: 'vite' }, packageManager: `${manager}@1.0.0` }));
  }
  writeFileSync(join(bin, 'npm'), `#!${process.execPath}
const http = require('node:http');
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
http.createServer((req, res) => res.end()).listen(port);
`, { mode: 0o755 });
  process.env.PATH = bin;

  const options = parseOptions(['main']);
  await checkPorts(options.basePort, options.currentPort);
  await assert.rejects(startServers(current, base, options), /Could not start development servers.*yarn/);
  await checkPorts(options.basePort, options.currentPort);
});

test('waits for both HTTP 200 responses and reports timeout or early exit', async (t) => {
  let status = 503;
  const first = createHttpServer((req, res) => res.writeHead(200).end()).listen(0);
  const second = createHttpServer((req, res) => res.writeHead(status).end()).listen(0);
  t.after(() => {
    first.close();
    second.close();
  });
  await Promise.all([once(first, 'listening'), once(second, 'listening')]);
  const child = { exitCode: null, signalCode: null };
  const servers = [first, second].map(server => ({ child, port: server.address().port }));

  await assert.rejects(waitForServers(servers, { timeoutMs: 200 }), /Timed out.*HTTP 503/);
  const ready = waitForServers(servers, { timeoutMs: 2000 });
  await delay(150);
  status = 200;
  await ready;

  child.exitCode = 1;
  await assert.rejects(waitForServers(servers), /exited before readiness \(1\)/);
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
