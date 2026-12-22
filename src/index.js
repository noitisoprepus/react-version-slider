import { parseArgs } from 'node:util';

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
