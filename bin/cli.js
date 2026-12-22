#!/usr/bin/env node

import { parseOptions } from '../src/index.js';

try {
  parseOptions(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  console.error('Usage: react-version-slider <base-branch> [options]');
  process.exitCode = 1;
}
