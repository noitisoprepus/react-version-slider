import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readReactPackage } from '../src/detect.js';

test('recognizes React package metadata and rejects missing, malformed and non-React packages', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'version-slider-detect-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pkgFile = join(cwd, 'package.json');

  assert.throws(() => readReactPackage(cwd), /Could not read package.json/);
  writeFileSync(pkgFile, '{');
  assert.throws(() => readReactPackage(cwd), /Could not read package.json/);
  writeFileSync(pkgFile, JSON.stringify({ dependencies: { vue: '^3.0.0' } }));
  assert.throws(() => readReactPackage(cwd), /Not a React project/);

  for (const dependencyType of ['dependencies', 'devDependencies']) {
    const pkg = { [dependencyType]: { react: '^19.0.0' } };
    writeFileSync(pkgFile, JSON.stringify(pkg));
    assert.deepEqual(readReactPackage(cwd), pkg);
  }
});
