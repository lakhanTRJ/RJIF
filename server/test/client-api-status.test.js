import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../client/src/api.js';

test('client API retains HTTP status for expired and forbidden sessions and keeps CSRF requests intact', async () => {
  const previous = globalThis.fetch;
  try {
    for (const status of [401, 403]) {
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ error: 'Account access required' }), { status });
      await assert.rejects(
        api('/ops/session'),
        (e) => e.status === status && e.message === 'Account access required',
      );
    }
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ csrfToken: 'synthetic-csrf-token' }), { status: 200 });
    await api('/ops/session');
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return new Response('{}', { status: 200 });
    };
    await api('/ops/rm/participants/1/notes', {
      method: 'POST',
      body: JSON.stringify({ body: 'Synthetic note' }),
    });
    assert.equal(request.url, '/api/ops/rm/participants/1/notes');
    assert.equal(request.options.credentials, 'include');
    assert.equal(request.options.cache, 'no-store');
    assert.equal(request.options.headers['X-CSRF-Token'], 'synthetic-csrf-token');
  } finally {
    globalThis.fetch = previous;
  }
});
