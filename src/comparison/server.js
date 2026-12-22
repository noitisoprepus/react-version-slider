import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';

export async function startComparison({ basePort, currentPort }) {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
    .replace('__BASE_URL__', `http://localhost:${basePort}/`)
    .replace('__CURRENT_URL__', `http://localhost:${currentPort}/`);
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
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
