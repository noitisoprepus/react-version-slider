import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyIgnoredEnvFiles, createWorktree, getBaseAppPath, removeWorktree, resolveBaseRef } from '../src/git.js';

test('resolves local branches, remote refs and tags and rejects invalid repositories or refs', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-git-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

  assert.throws(() => resolveBaseRef(cwd, 'main'), /not a Git working tree/);

  git('init', '-q', '-b', 'main');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'Initial');
  const commit = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', commit);
  git('tag', 'v1.2.0');

  for (const ref of ['main', 'origin/main', 'v1.2.0', commit]) {
    assert.equal(resolveBaseRef(cwd, ref), commit);
  }

  assert.throws(() => resolveBaseRef(cwd, 'missing'), /Base ref does not exist/);
  assert.throws(() => resolveBaseRef(cwd, '--help'), /Base ref does not exist/);
});

test('creates a detached worktree from the checked-out branch without touching dirty changes', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-git-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

  git('init', '-q', '-b', 'main');
  writeFileSync(join(cwd, 'app.txt'), 'base');
  git('add', 'app.txt');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'Base');
  writeFileSync(join(cwd, 'app.txt'), 'dirty');
  writeFileSync(join(cwd, 'untracked.txt'), 'untracked');
  const status = git('status', '--porcelain');

  const worktree = createWorktree(cwd, 'main');
  t.after(() => rmSync(worktree, { recursive: true, force: true }));

  assert.equal(readFileSync(join(worktree, 'app.txt'), 'utf8'), 'base');
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: worktree, encoding: 'utf8' }).trim(), git('rev-parse', 'HEAD'));
  assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: worktree, encoding: 'utf8' }).trim(), '');
  assert.equal(readFileSync(join(cwd, 'app.txt'), 'utf8'), 'dirty');
  assert.equal(readFileSync(join(cwd, 'untracked.txt'), 'utf8'), 'untracked');
  assert.equal(git('status', '--porcelain'), status);
  assert.equal(git('branch', '--show-current'), 'main');
});

test('removes only its own temporary worktree, including generated files, and can retry cleanup', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-git-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

  git('init', '-q', '-b', 'main');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'Base');
  writeFileSync(join(cwd, 'original.txt'), 'keep');
  const status = git('status', '--porcelain');
  const before = git('worktree', 'list', '--porcelain');
  const worktree = createWorktree(cwd, 'main');
  t.after(() => rmSync(worktree, { recursive: true, force: true }));
  writeFileSync(join(worktree, 'generated.txt'), 'temporary');

  removeWorktree(cwd, worktree);
  removeWorktree(cwd, worktree);
  removeWorktree(cwd, cwd);

  assert.equal(existsSync(worktree), false);
  assert.equal(git('worktree', 'list', '--porcelain'), before);
  assert.equal(git('status', '--porcelain'), status);
  assert.equal(readFileSync(join(cwd, 'original.txt'), 'utf8'), 'keep');
});

test('copies only ignored app environment files without overwriting existing base files', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-git-test-'));
  const base = mkdtempSync(join(tmpdir(), 'version-slider-env-test-'));
  t.after(() => {
    rmSync(cwd, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  writeFileSync(join(cwd, '.gitignore'), '.env\n.env.local\n.env.tracked\n');
  writeFileSync(join(cwd, '.env'), 'current');
  writeFileSync(join(cwd, '.env.local'), 'local');
  writeFileSync(join(cwd, '.env.tracked'), 'tracked');
  writeFileSync(join(cwd, '.env.other'), 'not ignored');
  git('add', '-f', '.env.tracked');
  writeFileSync(join(base, '.env'), 'base');

  copyIgnoredEnvFiles(cwd, base);

  assert.equal(readFileSync(join(base, '.env'), 'utf8'), 'base');
  assert.equal(readFileSync(join(base, '.env.local'), 'utf8'), 'local');
  assert.equal(existsSync(join(base, '.env.tracked')), false);
  assert.equal(existsSync(join(base, '.env.other')), false);
});

test('rejects a base app symlink outside the worktree', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-path-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd });
  const app = join(cwd, 'app');
  const base = join(cwd, 'base');
  mkdirSync(app);
  mkdirSync(base);
  symlinkSync(app, join(base, 'app'), 'junction');
  assert.throws(() => getBaseAppPath(app, base), /outside the temporary worktree/);
});
