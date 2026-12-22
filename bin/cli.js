#!/usr/bin/env node

import { once } from 'node:events';
import { parseOptions, startComparisonSession } from '../src/index.js';

const controller = new AbortController();
const stop = signal => {
  if (controller.signal.aborted) return;
  process.exitCode = signal === 'SIGINT' ? 130 : 143;
  controller.abort(new Error(signal));
};
const onInterrupt = () => stop('SIGINT');
const onTerminate = () => stop('SIGTERM');
process.on('SIGINT', onInterrupt);
process.on('SIGTERM', onTerminate);

let options;
let session;

try {
  options = parseOptions(process.argv.slice(2));
  session = await startComparisonSession(process.cwd(), options, controller.signal);
  console.log(`Comparison URL: ${session.url}`);

  if (!controller.signal.aborted) {
    await Promise.race([
      once(controller.signal, 'abort'),
      ...session.servers.map(async ({ child, port }) => {
        const [code, signal] = child.exitCode !== null || child.signalCode !== null
          ? [child.exitCode, child.signalCode] : await once(child, 'exit');
        if (code !== 0 || signal) throw new Error(`Development server on port ${port} exited (${signal || code}).`);
      }),
    ]);
  }
} catch (error) {
  if (!controller.signal.aborted || error instanceof AggregateError) {
    console.error(error.message);
    if (!options) console.error('Usage: react-version-slider <base-branch> [options]');
    process.exitCode = 1;
  }
} finally {
  try {
    await session?.close();
  } catch (error) {
    console.error(`Cleanup failed: ${error.message}`);
    process.exitCode = 1;
  }
  process.off('SIGINT', onInterrupt);
  process.off('SIGTERM', onTerminate);
}
