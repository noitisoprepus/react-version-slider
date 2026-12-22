import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function readReactPackage(cwd) {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
  } catch (error) {
    throw new Error(`Could not read package.json in ${cwd}: ${error.message}`, { cause: error });
  }

  if (!pkg?.dependencies?.react && !pkg?.devDependencies?.react) {
    throw new Error(`Not a React project: ${cwd} has no react dependency.`);
  }

  return pkg;
}

export function detectPackageManager(cwd, pkg) {
  const lockfiles = {
    npm: ['package-lock.json', 'npm-shrinkwrap.json'],
    yarn: ['yarn.lock'],
    pnpm: ['pnpm-lock.yaml'],
  };

  if (pkg.packageManager) {
    const manager = pkg.packageManager.split('@')[0];
    if (!Object.hasOwn(lockfiles, manager)) {
      throw new Error(`Unsupported package manager: ${pkg.packageManager}`);
    }
    return manager;
  }

  const managers = Object.keys(lockfiles).filter(manager =>
    lockfiles[manager].some(file => existsSync(join(cwd, file))));

  if (managers.length > 1) {
    throw new Error(`Conflicting package manager lockfiles in ${cwd}; specify packageManager in package.json.`);
  }

  return managers[0] || 'npm';
}

export function detectStartCommand(cwd, port) {
  const pkg = readReactPackage(cwd);
  const command = detectPackageManager(cwd, pkg);
  const script = ['dev', 'start'].find(name =>
    /^vite(?:\s+(?:dev|serve))?(?:\s+--.*)?$/.test(pkg.scripts?.[name]?.trim() || ''));

  if (!script) {
    throw new Error(`No supported React development script found in ${cwd}.`);
  }

  const args = ['run', script];
  if (command === 'npm') args.push('--');
  args.push('--port', String(port), '--strictPort');

  return { command, args, env: {} };
}
