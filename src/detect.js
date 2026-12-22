import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const lockfiles = {
  npm: ['package-lock.json', 'npm-shrinkwrap.json'],
  yarn: ['yarn.lock'],
  pnpm: ['pnpm-lock.yaml'],
};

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

export function detectInstallCommand(cwd) {
  const command = detectPackageManager(cwd, readReactPackage(cwd));
  const hasLockfile = lockfiles[command].some(file => existsSync(join(cwd, file)));
  const args = ['install'];

  if (hasLockfile) {
    if (command === 'npm') args[0] = 'ci';
    else args.push('--frozen-lockfile');
  }

  return { command, args };
}

export function detectStartCommand(cwd, port) {
  const pkg = readReactPackage(cwd);
  const command = detectPackageManager(cwd, pkg);
  const scripts = ['dev', 'start'];
  const vite = scripts.find(name =>
    /^vite(?:\s+(?:dev|serve))?(?:\s+--.*)?$/.test(pkg.scripts?.[name]?.trim() || ''));
  const cra = scripts.find(name =>
    /^react-scripts\s+start(?:\s|$)/.test(pkg.scripts?.[name]?.trim() || ''));
  const next = scripts.find(name =>
    /^next\s+dev(?:\s|$)/.test(pkg.scripts?.[name]?.trim() || ''));
  const script = vite || cra || next;

  if (!script) {
    throw new Error(`No supported React development script found in ${cwd}.`);
  }

  const args = ['run', script];
  const env = {};
  if (vite || !cra) {
    if (command === 'npm') args.push('--');
    args.push('--port', String(port), vite ? '--host' : '--hostname', '127.0.0.1');
    if (vite) args.push('--strictPort');
  } else {
    env.HOST = '127.0.0.1';
    env.PORT = String(port);
    env.BROWSER = 'none';
  }

  return { command, args, env };
}
