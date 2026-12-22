import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { startProxy } from './proxy.js';

export async function startComparison({ basePort, currentPort }) {
  const template = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  let html;
  const slider = readFileSync(new URL('./slider.js', import.meta.url));

  const server = createServer((req, res) => {
    if (req.url === '/slider.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(slider);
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
  const url = `http://127.0.0.1:${server.address().port}/`;
  const proxies = [];
  let closed;
  const close = () => closed ??= Promise.all([
    new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
    ...proxies.map(proxy => proxy.close()),
  ]);

  try {
    for (const port of [basePort, currentPort]) proxies.push(await startProxy(port, new URL(url).origin));
    html = template.replace('__BASE_URL__', proxies[0].url).replace('__CURRENT_URL__', proxies[1].url);
  } catch (error) {
    await close();
    throw error;
  }

  return { url, close };
}
