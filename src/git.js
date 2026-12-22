import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';

const createdWorktrees = new Set();

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function resolveBaseRef(cwd, baseRef) {
  try {
    if (git(cwd, ['rev-parse', '--is-inside-work-tree']) !== 'true') {
      throw new Error('Not a Git working tree.');
    }
  } catch {
    throw new Error('Current directory is not a Git working tree.');
  }

  try {
    return git(cwd, ['rev-parse', '--verify', '--end-of-options', `${baseRef}^{commit}`]);
  } catch {
    throw new Error(`Base ref does not exist or does not reference a commit: ${baseRef}`);
  }
}

export function createWorktree(cwd, baseRef) {
  const commit = resolveBaseRef(cwd, baseRef);
  const path = mkdtempSync(join(tmpdir(), 'react-version-slider-'));

  try {
    git(cwd, ['worktree', 'add', '--detach', path, commit]);
    createdWorktrees.add(path);
    return path;
  } catch (error) {
    rmSync(path, { recursive: true, force: true });
    throw new Error(`Could not create base worktree: ${error.stderr || error.message}`, { cause: error });
  }
}

export function getBaseAppPath(cwd, worktree) {
  const root = realpathSync(worktree);
  const app = realpathSync(join(root, git(cwd, ['rev-parse', '--show-prefix'])));
  if (app !== root && !app.startsWith(root + sep)) {
    throw new Error('Base app resolves outside the temporary worktree.');
  }
  return app;
}

export function removeWorktree(cwd, path) {
  if (!createdWorktrees.has(path)) return;

  git(cwd, ['worktree', 'remove', '--force', path]);
  createdWorktrees.delete(path);
}

export function copyIgnoredEnvFiles(cwd, baseDir) {
  const files = git(cwd, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', '.env', '.env.*'])
    .split('\0').filter(file => /^\.env(?:\.[^/]+)?$/.test(file));

  for (const file of files) {
    const source = join(cwd, file);
    if (!lstatSync(source).isFile()) continue;
    try {
      copyFileSync(source, join(baseDir, file), constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}
