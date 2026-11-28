import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, ApiError, setSessionKey } from '../src/api.ts';

test('household client uses member-scoped routes, no-store requests and revision-conditional selection', async (t) => {
  setSessionKey('');
  const calls: { path: string; method: string; body?: unknown }[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).has('X-Gemini-Api-Key'), false);
    assert.equal(init?.cache, 'no-store'); assert.equal(init?.credentials, 'omit');
    calls.push({ path: String(input), method: init?.method ?? 'GET', ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    return Response.json({ ok: true });
  });
  await api.household(); await api.capabilities(); await api.member('m-rajesh'); await api.reports('m-rajesh');
  await api.storedReport('m-rajesh', 'rajesh-sharma-demo'); await api.selectMember('m-sunita', 2);
  assert.deepEqual(calls, [
    { path: '/api/household', method: 'GET' },
    { path: '/api/capabilities', method: 'GET' },
    { path: '/api/members/m-rajesh', method: 'GET' },
    { path: '/api/members/m-rajesh/reports', method: 'GET' },
    { path: '/api/members/m-rajesh/reports/rajesh-sharma-demo', method: 'GET' },
    { path: '/api/household/active-member', method: 'POST', body: { memberId: 'm-sunita', revision: 2 } },
  ]);
});

test('household IDs are path-encoded and conflicts remain structured client errors', async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return Response.json({ error: 'REVISION_CONFLICT', message: 'The household changed. Reload it and try again.' }, { status: 409 });
  });
  await assert.rejects(api.storedReport('wrong/member', 'report?key=wrong'), (error: unknown) => {
    assert.ok(error instanceof ApiError); assert.equal(error.code, 'REVISION_CONFLICT'); return true;
  });
  assert.deepEqual(calls, ['/api/members/wrong%2Fmember/reports/report%3Fkey%3Dwrong']);
});
