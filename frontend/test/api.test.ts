import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { api, ApiError, getSessionKey, resolveApiUrl, setSessionKey } from '../src/api.ts';
import { validateReportFile } from '../src/filePicker.ts';

const originalFetch = globalThis.fetch;
after(() => { globalThis.fetch = originalFetch; setSessionKey(''); });

test('API URL uses explicit override, only known localhost dev ports, or same-origin Docker proxy', () => {
  assert.equal(resolveApiUrl('https://api.example.test/'), 'https://api.example.test');
  for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
    for (const port of ['5174', '8081', '19006']) assert.equal(resolveApiUrl('', { hostname, port }), 'http://localhost:8787');
  }
  for (const location of [{ hostname: 'localhost', port: '3000' }, { hostname: 'labwise.example', port: '5174' }, { hostname: '192.168.1.10', port: '8081' }]) {
    assert.equal(resolveApiUrl(undefined, location), '');
  }
  assert.equal(resolveApiUrl(), '');
});

test('key works in memory without storage and is sent only as a header', async () => {
  setSessionKey('  test-placeholder  ');
  assert.equal(getSessionKey(), 'test-placeholder');
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/config');
    assert.equal(new Headers(init?.headers).get('X-Gemini-Api-Key'), 'test-placeholder');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.credentials, 'omit');
    return Response.json({ mode: 'live', hasServerKey: false });
  };
  assert.deepEqual(await api.config(), { mode: 'live', hasServerKey: false });
  setSessionKey('');
  globalThis.fetch = async (_url, init) => {
    assert.equal(new Headers(init?.headers).has('X-Gemini-Api-Key'), false);
    return Response.json({ mode: 'demo', hasServerKey: false });
  };
  assert.equal((await api.config()).mode, 'demo');
});

test('missing key, live provider errors, HTML errors, and network failure become structured errors', async () => {
  for (const code of ['API_KEY_NOT_SET', 'AI_RATE_LIMITED', 'AI_UNAVAILABLE']) {
    globalThis.fetch = async () => Response.json({ error: code, message: 'Test message' }, { status: code === 'API_KEY_NOT_SET' ? 400 : code === 'AI_RATE_LIMITED' ? 429 : 503 });
    await assert.rejects(api.config(), (error) => error instanceof ApiError && error.code === code);
  }
  globalThis.fetch = async () => new Response('<html>Proxy down</html>', { status: 502 });
  await assert.rejects(api.config(), (error) => error instanceof ApiError && error.code === 'REQUEST_FAILED' && !error.message.includes('<html>'));
  globalThis.fetch = async () => { throw new Error('Network failure'); };
  await assert.rejects(api.config(), (error) => error instanceof ApiError && error.code === 'CONNECTION_FAILED');
});

test('live audio validates WAV responses and propagates cancellation to fetch', async () => {
  globalThis.fetch = async () => new Response('not audio', { headers: { 'Content-Type': 'audio/wav' } });
  await assert.rejects(api.speech('Doctor se milein.', new AbortController().signal), { code: 'INVALID_AUDIO' });
  globalThis.fetch = async (_url, init) => {
    assert.deepEqual(JSON.parse(String(init?.body)), { text: 'Doctor se milein.' });
    return new Response('RIFFtest', { headers: { 'Content-Type': 'audio/wav' } });
  };
  assert.equal((await api.speech('Doctor se milein.', new AbortController().signal)).size, 8);
  const abort = new AbortController();
  globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
    abort.abort();
  });
  await assert.rejects(api.speech('Doctor se milein.', abort.signal), { code: 'CONNECTION_FAILED' });
});

test('file validation accepts only nonempty PDF/JPG/PNG under 10 MB', () => {
  assert.equal(validateReportFile(new File(['report'], 'report.pdf', { type: 'application/pdf' })), null);
  assert.equal(validateReportFile(new File(['photo'], 'report.png', { type: 'image/png' })), null);
  assert.match(validateReportFile(new File([], 'empty.pdf', { type: 'application/pdf' }))!, /empty/);
  assert.match(validateReportFile(new File(['file'], 'file.html', { type: 'text/html' }))!, /PDF, JPG, or PNG/);
  assert.match(validateReportFile(new File([new Uint8Array(11 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' }))!, /10 MB/);
});
