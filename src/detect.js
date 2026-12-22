import { readFileSync } from 'node:fs';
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
