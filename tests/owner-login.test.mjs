import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import worker from '../src/worker.js';

const base = 'https://reylex.fixture.invalid';
const publicPath = pathname => new URL('../public' + pathname, import.meta.url);
const assets = { fetch(request) {
  const file = publicPath(new URL(request.url).pathname);
  return existsSync(file) ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
} };
const get = path => worker.fetch(new Request(base + path), { ASSETS: assets });

test('owner login uses the corporate palette and preserves accessible form controls', async () => {
  const response = await get('/owner-login.html');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const html = await response.text();
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(html, /name="viewport" content="width=device-width,initial-scale=1"/);
  assert.match(html, /href="\/styles\.css"/);
  assert.match(html, /var\(--acid\)/);
  assert.match(html, /@media \(max-width:/);
  assert.match(html, /:focus-visible/);
  for (const id of ['email', 'password']) {
    assert.match(html, new RegExp('<label for="' + id + '">[^<]+</label>'));
    assert.match(html, new RegExp('<input id="' + id + '" type="' + id + '"[^>]+required>'));
  }
  assert.match(html, /<form id="form">/);
  assert.match(html, /<button id="submit" type="submit">/);
  assert.match(html, /<div id="message" role="alert">/);
  for (const path of ['/', '/styles.css', '/owner-login.js']) assert.equal((await get(path)).status, 200);
  const protectedPage = await get('/owner-hq.html');
  assert.equal(protectedPage.status, 302);
  assert.equal(protectedPage.headers.get('Location'), base + '/owner-login.html');
});

test('the rendered login still submits native credentials, shows errors, and opens Owner HQ', async () => {
  const email = 'fixture@reylex.invalid', password = 'fixture-only-pass';
  const messages = [];
  let onSubmit, requested, redirected;
  let response = { ok: false, json: async () => ({ error: 'Fixture invalid credentials' }) };
  const nodes = {
    '#form': { addEventListener(name, handler) { assert.equal(name, 'submit'); onSubmit = handler; } },
    '#submit': { disabled: false },
    '#message': { set textContent(value) { messages.push(value); } },
    '#email': { value: email },
    '#password': { value: password },
  };
  runInNewContext(await (await get('/owner-login.js')).text(), {
    document: { querySelector: selector => nodes[selector] },
    location: { replace(path) { redirected = path; } },
    async fetch(path, options) {
      requested = {path, method: options.method, credentials: options.credentials, body: JSON.parse(options.body)};
      assert.equal(nodes['#submit'].disabled, true);
      return response;
    },
  });
  let prevented = false;
  const event = { preventDefault() { prevented = true; } };
  await onSubmit(event);
  assert.equal(prevented, true);
  assert.deepEqual(requested, {
    path: '/api/auth/login', method: 'POST', credentials: 'same-origin', body: { email, password },
  });
  assert.deepEqual(messages, ['Signing in…', 'Fixture invalid credentials']);
  assert.equal(nodes['#submit'].disabled, false);
  response = { ok: true, json: async () => ({ ok: true }) };
  await onSubmit(event);
  assert.equal(redirected, '/owner-hq.html');
});
