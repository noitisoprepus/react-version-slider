import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { startProxy, validRequest } from './proxy.js';

export async function startComparison({ basePort, currentPort }) {
  const template = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  let html;
  const scripts = new Map([
    ['/slider.js', readFileSync(new URL('./slider.js', import.meta.url))],
    ['/bridge.js', readFileSync(new URL('../sync/bridge.js', import.meta.url))],
  ]);

  const domain = `${randomUUID()}.localhost`;
  const server = createServer((req, res) => {
    if (!validRequest(req, `slider.${domain}`)) return res.writeHead(403).end();
    if (scripts.has(req.url)) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(scripts.get(req.url));
      return;
    }
    if (req.url !== '/') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(html ? 200 : 503, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://slider.${domain}:${server.address().port}/`;
  const proxies = [];
  let closed;
  const close = () => closed ??= Promise.all([
    new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
    ...proxies.map(proxy => proxy.close()),
  ]);

  try {
    const origin = new URL(url).origin;
    proxies.push(await startProxy(basePort, origin, `base.${domain}`));
    proxies.push(await startProxy(currentPort, origin, `current.${domain}`));
    html = template.replace('__BASE_URL__', proxies[0].url).replace('__CURRENT_URL__', proxies[1].url);
  } catch (error) {
    await close();
    throw error;
  }

  return { url, close };
}
