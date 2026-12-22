import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { copyIgnoredEnvFiles } from './git.js';
import { installDependencies } from './server.js';

export function parseOptions(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      'base-port': { type: 'string', default: '5174' },
      'current-port': { type: 'string', default: '5173' },
      'no-open': { type: 'boolean', default: false },
    },
  });

  if (positionals.length !== 1 || !positionals[0]) {
    throw new Error('Exactly one base branch, ref, or tag is required.');
  }

  for (const flag of ['base-port', 'current-port']) {
    const port = values[flag];
    if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      throw new Error(`--${flag} must be a port number between 1 and 65535.`);
    }
  }

  return {
    baseRef: positionals[0],
    basePort: Number(values['base-port']),
    currentPort: Number(values['current-port']),
    open: !values['no-open'],
  };
}

export async function prepareCheckouts(currentDir, baseDir, signal) {
  copyIgnoredEnvFiles(currentDir, baseDir);

  const installed = ['node_modules/react', '.pnp.cjs', '.pnp.js'].some(path => existsSync(join(currentDir, path)));
  if (!installed) await installDependencies(currentDir, signal);
  await installDependencies(baseDir, signal);
}
