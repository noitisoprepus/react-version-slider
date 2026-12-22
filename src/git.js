import { execFileSync } from 'node:child_process';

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
