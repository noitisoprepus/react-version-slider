import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parseOptions } from '../src/index.js';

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
  assert.equal(spawnSync(process.execPath, ['bin/cli.js', 'v1.2.0']).status, 0);
});
