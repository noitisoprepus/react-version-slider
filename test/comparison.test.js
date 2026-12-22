import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startComparison } from '../src/comparison/server.js';

test('hosts the comparison page on a separate local port with both app URLs', async (t) => {
  const comparison = await startComparison({ basePort: 5174, currentPort: 5173 });
  t.after(() => comparison.close());

  const response = await fetch(comparison.url);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /id="base"[^>]*src="http:\/\/localhost:5174\/"/);
  assert.match(html, /id="current"[^>]*src="http:\/\/localhost:5173\/"/);
  assert.match(html, /role="slider"/);
  const slider = await fetch(new URL('/slider.js', comparison.url));
  assert.equal(slider.status, 200);
  assert.match(slider.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(new URL('/missing', comparison.url))).status, 404);
});
