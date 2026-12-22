import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { detectInstallCommand, detectStartCommand } from './detect.js';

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

function signalServer(child, signal) {
  if (!child.pid) return;

  try {
    if (process.platform === 'win32') child.kill(signal);
    else process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

export async function startServers(currentDir, baseDir, { currentPort, basePort }) {
  const configs = [[currentDir, currentPort], [baseDir, basePort]].map(([cwd, port]) => ({
    cwd,
    port,
    ...detectStartCommand(cwd, port),
  }));
  const servers = [];

  try {
    for (const { cwd, port, command, args, env } of configs) {
      const child = spawn(command, args, {
        cwd,
        env: { ...process.env, ...env },
        stdio: 'inherit',
        detached: process.platform !== 'win32',
      });
      servers.push({ child, port, cwd });
      await once(child, 'spawn');
    }
    return servers;
  } catch (error) {
    for (const { child } of servers) signalServer(child, 'SIGTERM');
    throw new Error(`Could not start development servers: ${error.message}`, { cause: error });
  }
}
