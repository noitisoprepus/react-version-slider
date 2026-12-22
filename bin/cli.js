#!/usr/bin/env node

import { once } from 'node:events';
import { spawn } from 'node:child_process';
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

function openBrowser(url) {
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd.exe' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/d', '/c', 'start', '', url] : [url];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.once('error', error => console.error(`Could not open the comparison browser: ${error.message}`));
  child.once('exit', code => { if (code) console.error(`Browser opener exited with code ${code}. Open ${url} manually.`); });
  child.unref();
}

try {
  options = parseOptions(process.argv.slice(2));
  session = await startComparisonSession(process.cwd(), options, controller.signal);
  console.log(`Comparison URL: ${session.url}`);
  if (options.open && !controller.signal.aborted) openBrowser(session.url);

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
