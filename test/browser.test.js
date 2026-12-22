import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { startComparison } from '../src/comparison/server.js';

test('isolates cookies and synchronizes routes, clicks and continuous scrolling', {
  skip: !process.env.SLIDER_BROWSER && 'Set SLIDER_BROWSER to a Chromium executable and make playwright available via NODE_PATH',
}, async t => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ executablePath: process.env.SLIDER_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const apps = ['base', 'current'].map(label => createServer(async (req, res) => {
    if (label === 'base' && req.url === '/') await delayed;
    if (req.url === '/cookies') return res.end(req.headers.cookie || '');
    res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'version=' + label });
    res.end(`<head></head><body style="margin-left:65%">
      <button data-testid="dup" onclick="document.title='wrong'">A</button>
      ${label === 'current' ? '<button data-testid="dup">B</button>' : ''}
      <button id="ok" onclick="document.body.dataset.clicked='yes'">OK</button>
    </body>`);
  }).listen(0, '127.0.0.1'));
  t.after(() => apps.forEach(app => app.close()));
  await Promise.all(apps.map(app => once(app, 'listening')));
  const comparison = await startComparison({ basePort: apps[0].address().port, currentPort: apps[1].address().port });
  t.after(() => comparison.close());
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('denied'); } });
  });
  await page.goto(comparison.url, { waitUntil: 'domcontentloaded' });
  const current = await (await page.locator('#current').elementHandle()).contentFrame();
  const base = await (await page.locator('#base').elementHandle()).contentFrame();
  await current.waitForFunction(() => !history.pushState.toString().includes('[native code]'));
  await current.evaluate(() => history.pushState(null, '', '/latest'));
  release();
  await base.waitForURL('**/latest');
  assert.equal(new URL(current.url()).pathname, '/latest');
  for (const [frame, label] of [[current, 'current'], [base, 'base']]) {
    assert.equal(await frame.evaluate(async () => (await fetch('/cookies')).text()), 'version=' + label);
  }
  await current.getByText('B', { exact: true }).click();
  await current.locator('#ok').click();
  await base.waitForFunction(() => document.body.dataset.clicked === 'yes');
  assert.equal(await base.title(), '');
  for (const frame of [current, base]) {
    await frame.evaluate(() => { document.body.style.height = '3000px'; });
  }
  await base.evaluate(() => {
    window.positions = [];
    window.addEventListener('scroll', () => positions.push(scrollY));
  });
  await current.evaluate(async () => {
    for (let step = 1; step <= 12; step++) {
      await new Promise(requestAnimationFrame);
      window.scrollTo(0, step * 50);
    }
  });
  await base.waitForFunction(() => positions.at(-1) === 600);
  assert.ok(await base.evaluate(() => positions.some(y => y > 0 && y < 600)));
  await base.evaluate(() => window.scrollTo(0, 0));
  await current.waitForFunction(() => scrollY === 0);
  await current.evaluate(() => { location.hash = 'section'; });
  await base.waitForURL('**/latest#section');
  await base.evaluate(() => { location.href = '/next'; });
  await current.waitForURL('**/next');
});
