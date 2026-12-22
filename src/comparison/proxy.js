import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const injectorPath = '/__react-version-slider__/injector.js';
const scripts = new Map([
  [injectorPath, readFileSync(new URL('./injector.js', import.meta.url))],
  ['/__react-version-slider__/bridge.js', readFileSync(new URL('../sync/bridge.js', import.meta.url))],
  ['/__react-version-slider__/route.js', readFileSync(new URL('../sync/route.js', import.meta.url))],
  ['/__react-version-slider__/scroll.js', readFileSync(new URL('../sync/scroll.js', import.meta.url))],
  ['/__react-version-slider__/interaction.js', readFileSync(new URL('../sync/interaction.js', import.meta.url))],
]);
const decompress = { br: createBrotliDecompress, gzip: createGunzip, deflate: createInflate };

async function* injectHead(source, script) {
  let prefix = Buffer.alloc(0);
  let injected = false;
  for await (const chunk of source) {
    if (!prefix) {
      yield chunk;
      continue;
    }
    prefix = Buffer.concat([prefix, chunk]);
    const index = prefix.toString('latin1').search(/<\/head\s*>/i);
    if (index !== -1) {
      yield prefix.subarray(0, index);
      yield script;
      yield prefix.subarray(index);
      injected = true;
    } else if (prefix.length >= 65536) {
      yield prefix;
    } else {
      continue;
    }
    prefix = null;
  }
  if (prefix) yield prefix;
  if (!injected) yield script;
}

export function validRequest(req, hostname) {
  const host = `${hostname}:${req.socket.localPort}`;
  if (req.headers.host !== host) return false;
  if (!req.headers.upgrade && ['GET', 'HEAD'].includes(req.method)) return true;
  return req.headers.origin === undefined || req.headers.origin === `http://${host}`;
}

export async function startProxy(port, parentOrigin, hostname) {
  const script = `<script type="module" src="${injectorPath}?parent=${encodeURIComponent(parentOrigin)}"></script>`;
  const sockets = new Set();
  const server = createServer((req, res) => {
    if (!validRequest(req, hostname)) return res.writeHead(403).end();
    const scriptPath = req.url.split('?')[0];
    if (scripts.has(scriptPath)) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }).end(scripts.get(scriptPath));
      return;
    }

    const fail = error => {
      if (res.headersSent) res.destroy(error);
      else res.writeHead(502, { 'Content-Type': 'text/plain' }).end(`Development server error: ${error.message}`);
    };
    const upstream = request({
      hostname: '127.0.0.1',
      port,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, 'accept-encoding': 'identity' },
    }, async response => {
      const headers = { ...response.headers };
      if (headers.location) {
        try {
          const location = new URL(headers.location);
          if (location.port === String(port) && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
            headers.location = location.pathname + location.search + location.hash;
          }
        } catch {}
      }

      const encoding = headers['content-encoding'];
      const isHtml = headers['content-type']?.includes('text/html') && req.method !== 'HEAD' && response.statusCode !== 304;
      if (!isHtml || (encoding && encoding !== 'identity' && !Object.hasOwn(decompress, encoding))) {
        res.writeHead(response.statusCode, headers);
        response.on('error', fail);
        response.pipe(res);
        return;
      }

      try {
        delete headers['content-length'];
        delete headers['content-encoding'];
        delete headers.etag;
        headers['cache-control'] = 'no-store';
        const decoders = Object.hasOwn(decompress, encoding) ? [decompress[encoding]()] : [];
        res.writeHead(response.statusCode, headers);
        await pipeline(response, ...decoders, source => injectHead(source, script), res);
      } catch (error) {
        fail(error);
      }
    });
    upstream.on('error', fail);
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
    req.pipe(upstream);
  });

  server.on('upgrade', (req, socket, head) => {
    if (!validRequest(req, hostname)) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    const upstream = connect(port, '127.0.0.1', () => {
      const headers = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${headers.join('\r\n')}\r\n\r\n`);
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
    socket.on('close', () => upstream.destroy());
    upstream.on('close', () => socket.destroy());
  });

  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://${hostname}:${server.address().port}/`,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      for (const socket of sockets) socket.destroy();
    }),
  };
}
