import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';

let server;
let origin;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('provider discovery exposes configuration status without credentials', async () => {
  const response = await fetch(`${origin}/api/providers`);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(payload.providers.map(({ id }) => id), ['openai', 'stability', 'replicate']);
  assert.ok(payload.providers.every(({ configured }) => typeof configured === 'boolean'));
  assert.equal(JSON.stringify(payload).includes('sk-'), false);
});

test('invalid edit requests are rejected before reaching a provider', async () => {
  const response = await fetch(`${origin}/api/edit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'unknown', prompt: 'Edit this image', image: { mimeType: 'image/png', data: 'AA==' } })
  });
  const payload = await response.json();
  assert.equal(response.status, 400);
  assert.match(payload.error, /image content does not match/i);
});

test('unsupported providers are rejected after image validation', async () => {
  const response = await fetch(`${origin}/api/edit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'unlisted-provider',
      prompt: 'A small test edit',
      image: { mimeType: 'image/png', data: 'iVBORw0KGgo=' }
    })
  });
  const payload = await response.json();
  assert.equal(response.status, 400);
  assert.match(payload.error, /supported provider/i);
});

test('missing static paths return a JSON 404', async () => {
  const response = await fetch(`${origin}/not-a-file`);
  assert.equal(response.status, 404);
});