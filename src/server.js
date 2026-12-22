import { spawn } from 'node:child_process';
import { detectInstallCommand } from './detect.js';

export function installDependencies(cwd, signal) {
  const { command, args } = detectInstallCommand(cwd);

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', signal });
    child.once('error', reject);
    child.once('close', (code, exitSignal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} failed in ${cwd} (${exitSignal || code}).`));
    });
  });
}
