import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { startComparison } from '../src/comparison/server.js';

test('hosts the comparison page with two independent injection proxies', async (t) => {
  const apps = ['base', 'current'].map(label => createServer((req, res) => {
    if (req.url === '/asset.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(`export default '${label}';`);
    } else if (req.url === '/redirect') {
      res.writeHead(302, { Location: `http://localhost:${req.socket.localPort}/next` }).end();
    } else {
      const html = `<html><head><title>${label}</title></head><body>${req.url}</body></html>`;
      const body = gzipSync(html);
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip', 'Content-Length': body.length, 'Content-Security-Policy': "script-src 'self'" }).end(body);
    }
  }).listen(0));
  await Promise.all(apps.map(app => once(app, 'listening')));
  const comparison = await startComparison({ basePort: apps[0].address().port, currentPort: apps[1].address().port });
  t.after(async () => {
    await comparison.close();
    for (const app of apps) app.close();
  });

  const response = await fetch(comparison.url);
  assert.equal(response.status, 200);
  const html = await response.text();
  const base = html.match(/id="base"[^>]*src="([^"]+)"/)[1];
  const current = html.match(/id="current"[^>]*src="([^"]+)"/)[1];
  assert.notEqual(new URL(base).hostname, new URL(current).hostname);
  assert.notEqual(new URL(base).port, new URL(current).port);
  assert.notEqual(new URL(base).port, String(apps[0].address().port));
  assert.notEqual(new URL(current).port, String(apps[1].address().port));
  assert.match(html, /role="slider"/);
  const slider = await fetch(new URL('/slider.js', comparison.url));
  assert.equal(slider.status, 200);
  assert.match(slider.headers.get('content-type'), /javascript/);
  assert.match(await (await fetch(new URL('/bridge.js', comparison.url))).text(), /connectParent/);
  assert.equal((await fetch(new URL('/missing', comparison.url))).status, 404);

  for (const [url, label] of [[base, 'base'], [current, 'current']]) {
    for (const path of ['/', '/next?value=1']) {
      const page = await fetch(new URL(path, url));
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('content-security-policy'), "script-src 'self'");
      const body = await page.text();
      assert.ok(body.includes(`<title>${label}</title>`));
      assert.ok(body.includes(`<body>${path}</body>`));
      const injected = body.match(/<script type="module" src="([^"]+)"/)[1];
      const scriptUrl = new URL(injected, url);
      assert.equal(scriptUrl.searchParams.get('parent'), new URL(comparison.url).origin);
      assert.match(await (await fetch(scriptUrl)).text(), /syncRoute/);
      assert.match(await (await fetch(new URL('./bridge.js', scriptUrl))).text(), /connectFrame/);
      assert.match(await (await fetch(new URL('./route.js', scriptUrl))).text(), /syncRoute/);
      assert.match(await (await fetch(new URL('./scroll.js', scriptUrl))).text(), /syncScroll/);
      assert.match(await (await fetch(new URL('./interaction.js', scriptUrl))).text(), /syncInteractions/);
    }
    assert.equal(await (await fetch(new URL('/asset.js', url))).text(), `export default '${label}';`);
    const redirect = await fetch(new URL('/redirect', url), { redirect: 'manual' });
    assert.equal(redirect.headers.get('location'), '/next');
  }
});

test('forwards a WebSocket upgrade to the app without intercepting its messages', async (t) => {
  const app = createServer((req, res) => res.end()).listen(0);
  app.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.write(Buffer.concat([Buffer.from([0x81, 5]), Buffer.from('hello')]));
  });
  await once(app, 'listening');
  const comparison = await startComparison({ basePort: app.address().port, currentPort: app.address().port });
  t.after(async () => {
    await comparison.close();
    app.close();
  });
  const html = await (await fetch(comparison.url)).text();
  const url = new URL(html.match(/id="base"[^>]*src="([^"]+)"/)[1]);
  url.protocol = 'ws:';
  const ws = new WebSocket(url);
  const [message] = await once(ws, 'message');
  assert.equal(message.data, 'hello');
  const closed = once(ws, 'close');
  await comparison.close();
  await closed;
});

test('checks comparison and proxy hosts and rejects foreign writes and upgrades', async t => {
  const app = createServer((req, res) => res.end()).listen(0, '127.0.0.1');
  await once(app, 'listening');
  const port = app.address().port;
  const comparison = await startComparison({ basePort: port, currentPort: port });
  t.after(async () => {
    await comparison.close();
    app.close();
  });
  const html = await (await fetch(comparison.url)).text();
  const base = html.match(/id="base"[^>]*src="([^"]+)"/)[1];

  async function status(url, headers) {
    const req = request(url, { headers });
    req.end();
    const [response] = await once(req, 'response');
    response.resume();
    return response.statusCode;
  }

  for (const url of [comparison.url, base]) {
    const origin = 'http://unrelated.example';
    assert.equal(await status(url, { host: 'unrelated.example' }), 403);
    assert.equal((await fetch(url, { method: 'POST', headers: { origin } })).status, 403);
    assert.equal((await fetch(url, { method: 'POST', headers: { origin: new URL(url).origin } })).status, 200);
  }
  const upgrade = { connection: 'Upgrade', upgrade: 'websocket' };
  assert.equal(await status(base, { ...upgrade, origin: 'http://unrelated.example' }), 403);
  assert.equal(await status(base, { ...upgrade, host: 'unrelated.example' }), 403);
});

test('streams the injected head before the upstream body finishes', async t => {
  let upstream;
  const app = createServer((req, res) => {
    upstream = res;
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.write('<head><title>早</title></he');
    setImmediate(() => res.write('ad><body>'));
  }).listen(0, '127.0.0.1');
  await once(app, 'listening');
  const port = app.address().port;
  const comparison = await startComparison({ basePort: port, currentPort: port });
  t.after(async () => {
    upstream?.end();
    await comparison.close();
    app.close();
  });
  const html = await (await fetch(comparison.url)).text();
  const url = html.match(/id="base"[^>]*src="([^"]+)"/)[1];
  const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
  let body = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    body += chunk;
    if (body.endsWith('<body>')) upstream.end('done</body>');
  }
  assert.match(body, /<title>早<\/title><script .*<\/script><\/head><body>done<\/body>/);
});
