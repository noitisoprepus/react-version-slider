import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { detectInstallCommand, detectStartCommand } from './detect.js';

export async function checkPorts(basePort, currentPort) {
  if (basePort === currentPort) {
    throw new Error('Base and current ports must be different.');
  }

  for (const port of [basePort, currentPort]) {
    await new Promise((resolve, reject) => {
      const server = createServer();
      server.once('error', error => reject(new Error(`Port ${port} is unavailable: ${error.message}`, { cause: error })));
      server.listen(port, '127.0.0.1', () => server.close(error => error ? reject(error) : resolve()));
    });
  }
}

export async function installDependencies(cwd, signal) {
  const { command, args } = detectInstallCommand(cwd);
  signal?.throwIfAborted();
  const child = spawn(command, args, { cwd, stdio: 'inherit', detached: process.platform !== 'win32' });
  let stopping;
  const abort = () => {
    stopping = stopServer(child);
    stopping.catch(() => {});
  };
  signal?.addEventListener('abort', abort, { once: true });

  try {
    const [code, exitSignal] = await once(child, 'close');
    await stopping;
    signal?.throwIfAborted();
    if (code !== 0) throw new Error(`${command} ${args.join(' ')} failed in ${cwd} (${exitSignal || code}).`);
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}

function signalServer(child, signal) {
  if (!child.pid) return false;

  try {
    if (process.platform === 'win32') return child.kill(signal);
    return process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}

async function stopServer(child) {
  if (!signalServer(child, 'SIGTERM')) return;

  const deadline = Date.now() + 1000;
  while (signalServer(child, 0) && Date.now() < deadline) await delay(50);
  signalServer(child, 'SIGKILL');

  if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
}

export async function stopServers(servers) {
  await Promise.all(servers.map(async server => {
    server.stopPromise ??= stopServer(server.child);
    try {
      await server.stopPromise;
    } catch (error) {
      delete server.stopPromise;
      throw error;
    }
  }));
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
    await stopServers(servers);
    throw new Error(`Could not start development servers: ${error.message}`, { cause: error });
  }
}

export async function waitForServers(servers, { timeoutMs = 120_000, signal } = {}) {
  const deadline = Date.now() + timeoutMs;
  const pending = new Map(servers.map(server => [server, 'no HTTP response']));

  while (pending.size) {
    signal?.throwIfAborted();
    for (const { child, port } of servers) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`Development server on port ${port} exited before readiness (${child.signalCode || child.exitCode}).`);
      }
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      const details = Array.from(pending, ([{ port }, status]) => `${port} (${status})`).join(', ');
      throw new Error(`Timed out waiting for HTTP 200 from port(s) ${details}.`);
    }

    await Promise.all(Array.from(pending.keys(), async server => {
      const timeout = AbortSignal.timeout(Math.min(1000, remaining));
      try {
        const response = await fetch(`http://127.0.0.1:${server.port}/`, {
          redirect: 'manual',
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        await response.body?.cancel();
        if (response.status === 200) pending.delete(server);
        else pending.set(server, `HTTP ${response.status}`);
      } catch {
        signal?.throwIfAborted();
      }
    }));

    if (pending.size) await delay(Math.max(0, Math.min(100, deadline - Date.now())), undefined, { signal });
  }
}
