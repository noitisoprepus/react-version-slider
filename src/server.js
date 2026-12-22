import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { detectInstallCommand } from './detect.js';

export async function checkPorts(basePort, currentPort) {
  if (basePort === currentPort) {
    throw new Error('Base and current ports must be different.');
  }

  for (const port of [basePort, currentPort]) {
    await new Promise((resolve, reject) => {
      const server = createServer();
      server.once('error', error => reject(new Error(`Port ${port} is unavailable: ${error.message}`, { cause: error })));
      server.listen(port, () => server.close(error => error ? reject(error) : resolve()));
    });
  }
}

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
