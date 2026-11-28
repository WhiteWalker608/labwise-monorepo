import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ApiError } from '../src/contracts.js';
import { sampleReport } from '../src/demoData.js';
import { createApp } from '../src/index.js';
import { ageOn, HouseholdStore } from '../src/householdStore.js';

function expectApiError(code: string, status: number) {
  return (error: unknown) => error instanceof ApiError && error.code === code && error.statusCode === status;
}

function temporaryDatabase() {
  const dir = mkdtempSync(join(tmpdir(), 'labwise-household-test-'));
  return { path: join(dir, 'nested', 'demo.db'), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

async function listen(server: ReturnType<typeof createApp>) {
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
async function close(server: ReturnType<typeof createApp>) {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

test('fresh household seeds three fictional members and seven scoped reports without changing the voice sample', () => {
  const store = new HouseholdStore();
  try {
    const household = store.getHousehold();
    assert.equal(household.dataMode, 'demo'); assert.match(household.notice, /Fictional/);
    assert.match(household.notice, /shares this workspace/);
    assert.equal(household.demoAsOf, '2026-11-18'); assert.equal(household.seedVersion, 1);
    assert.equal(household.activeMemberId, 'm-rajesh'); assert.equal(household.revision, 1);
    assert.equal(household.members.length, 3);
    assert.deepEqual(household.members.map((member) => [member.name, member.ageYears, member.isDemo]), [
      ['Rajesh Sharma', 58, true], ['Sunita Sharma', 56, true], ['Aarav Sharma', 26, true],
    ]);
    assert.deepEqual(household.members.map((member) => store.listReports(member.id).length), [5, 2, 0]);
    const latest = store.getReport('m-rajesh', sampleReport.id);
    assert.equal(latest.status, 'ready'); assert.equal(latest.reportDate, '2026-11-18');
    assert.equal(latest.readingsCount, 7); assert.equal(latest.outsideRangeCount, 5); assert.equal(latest.needsReviewCount, 0);
    assert.equal(latest.sourceAvailable, false);
    assert.deepEqual(latest.readings.map((row) => [row.markerId, row.valueNumeric, row.unit, row.refRangeText]),
      sampleReport.biomarkers.map((marker) => [marker.id, marker.value, marker.unit, marker.refRange]));
    assert.deepEqual(latest.readings.map((row) => row.rangeStatus), ['above', 'above', 'above', 'below', 'above', 'within', 'within']);
    assert.ok(latest.readings.every((row) => row.sourcePage === null));
  } finally { store.close(); }
});

test('report dates/order, empty history and unverified/processing/failure states are honest', () => {
  const store = new HouseholdStore();
  try {
    const history = store.listReports('m-rajesh');
    assert.deepEqual(history.filter((report) => report.status === 'ready').map((report) => report.reportDate), ['2026-11-18', '2026-08-18', '2026-05-18']);
    assert.deepEqual(store.listReports('m-aarav'), []);
    const issueOnly = store.getReport('m-sunita', 'sunita-2026-10');
    assert.equal(issueOnly.dateBasis, 'issue'); assert.equal(issueOnly.reportDate, '2026-10-14'); assert.equal(issueOnly.collectionDate, null);
    const review = store.getReport('m-sunita', 'sunita-review-demo');
    assert.equal(review.needsReviewCount, 1); assert.equal(review.readings[0]!.verification, 'pending');
    assert.equal(review.readings[0]!.extractionConfidence, 'uncertain'); assert.match(review.demoNote, /not a confirmed critical/);
    for (const state of ['processing', 'failed']) {
      const example = store.getReport('m-rajesh', `rajesh-${state}-demo`);
      assert.equal(example.status, state); assert.equal(example.reportDate, null); assert.equal(example.dateBasis, 'none');
      assert.equal(example.labName, null); assert.deepEqual(example.readings, []); assert.equal(example.sourceAvailable, false);
      assert.match(example.demoNote, /Demonstration/);
    }
  } finally { store.close(); }
});

test('member/report scope is enforced and unknown identifiers never become a sample', () => {
  const store = new HouseholdStore();
  try {
    assert.throws(() => store.getMember('missing'), expectApiError('MEMBER_NOT_FOUND', 404));
    assert.throws(() => store.listReports("' OR 1=1 --"), expectApiError('MEMBER_NOT_FOUND', 404));
    assert.throws(() => store.getReport('m-sunita', sampleReport.id), expectApiError('REPORT_NOT_FOUND', 404));
    assert.throws(() => store.getReport('m-rajesh', 'missing'), expectApiError('REPORT_NOT_FOUND', 404));
    assert.throws(() => store.getReport('missing', sampleReport.id), expectApiError('MEMBER_NOT_FOUND', 404));
    store.setActiveMember('m-aarav', 1);
    assert.deepEqual(store.listReports('m-aarav'), [], 'do not substitute another member\'s readings');
  } finally { store.close(); }
});

test('active selection is revision-conditional, no-op safe and atomic on failure', () => {
  const store = new HouseholdStore();
  try {
    assert.equal(store.setActiveMember('m-rajesh', 1).revision, 1);
    const changed = store.setActiveMember('m-sunita', 1);
    assert.equal(changed.revision, 2); assert.equal(changed.activeMemberId, 'm-sunita');
    assert.throws(() => store.setActiveMember('m-aarav', 1), expectApiError('REVISION_CONFLICT', 409));
    assert.throws(() => store.setActiveMember('missing', 2), expectApiError('MEMBER_NOT_FOUND', 404));
    assert.equal(store.getHousehold().activeMemberId, 'm-sunita'); assert.equal(store.getHousehold().revision, 2);
    assert.equal(store.setActiveMember('m-aarav', 2).revision, 3);
  } finally { store.close(); }
});

test('age derivation handles birthdays, leap dates and invalid dates deterministically', () => {
  assert.equal(ageOn('1968-11-02', '2026-11-01'), 57);
  assert.equal(ageOn('1968-11-02', '2026-11-02'), 58);
  assert.equal(ageOn('2000-02-29', '2024-02-29'), 24);
  assert.equal(ageOn('2000-02-29', '2023-02-28'), 22);
  assert.equal(ageOn('2000-02-29', '2023-03-01'), 23);
  for (const birth of ['2026-02-30', 'bad', '2027-01-01']) assert.throws(() => ageOn(birth, '2026-11-18'));
  assert.throws(() => ageOn('2000-01-01', '2026-13-01'));
});

test('restart persists selection, edits and deliberate deletions; the seed ledger prevents silent reseeding', () => {
  const temp = temporaryDatabase();
  try {
    const first = new HouseholdStore(temp.path);
    first.setActiveMember('m-sunita', 1); first.close(); first.close();
    // Simulate future profile/review/deletion features at the persistence seam.
    const db = new DatabaseSync(temp.path);
    db.exec('PRAGMA foreign_keys = ON');
    db.prepare('UPDATE members SET name = ? WHERE id = ?').run('Edited demo name', 'm-sunita');
    db.prepare('UPDATE readings SET value_text = ?, value_numeric = ? WHERE id = ?').run('7.2', 7.2, `${sampleReport.id}-hba1c`);
    db.prepare('DELETE FROM reports WHERE id = ?').run('rajesh-failed-demo');
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM seed_history').get() as { n: number }).n, 1);
    db.close();
    for (let cycle = 0; cycle < 3; cycle++) {
      const reopened = new HouseholdStore(temp.path);
      assert.equal(reopened.getHousehold().activeMemberId, 'm-sunita'); assert.equal(reopened.getHousehold().revision, 2);
      assert.equal(reopened.getMember('m-sunita').name, 'Edited demo name');
      assert.equal(reopened.getReport('m-rajesh', sampleReport.id).readings[0]!.valueText, '7.2');
      assert.equal(reopened.listReports('m-rajesh').length, 4);
      assert.equal(reopened.getHousehold().members.length, 3);
      reopened.close();
    }
  } finally { temp.cleanup(); }
});

test('two connections see one seed and reject stale revisions', () => {
  const temp = temporaryDatabase();
  const one = new HouseholdStore(temp.path), two = new HouseholdStore(temp.path);
  try {
    one.setActiveMember('m-sunita', 1);
    assert.equal(two.getHousehold().activeMemberId, 'm-sunita');
    assert.throws(() => two.setActiveMember('m-aarav', 1), expectApiError('REVISION_CONFLICT', 409));
    assert.equal(two.getHousehold().members.length, 3);
    assert.equal(two.listReports('m-rajesh').length, 5);
  } finally { one.close(); two.close(); temp.cleanup(); }
});

test('a newer schema fails closed and is not downgraded or erased', () => {
  const temp = temporaryDatabase();
  try {
    const store = new HouseholdStore(temp.path); store.close();
    const db = new DatabaseSync(temp.path); db.exec('PRAGMA user_version = 999'); db.close();
    assert.throws(() => new HouseholdStore(temp.path), /newer than this app/);
    const untouched = new DatabaseSync(temp.path);
    assert.equal((untouched.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 999);
    assert.equal((untouched.prepare('SELECT COUNT(*) AS n FROM members').get() as { n: number }).n, 3);
    untouched.close();
  } finally { temp.cleanup(); }
});

test('seed failures roll back new schema/data instead of leaving a partially seeded database', () => {
  const temp = temporaryDatabase();
  try {
    const initial = new HouseholdStore(temp.path); initial.close();
    const db = new DatabaseSync(temp.path);
    // Force a conflicting seed while preserving the existing rows.
    db.exec('DELETE FROM seed_history; PRAGMA user_version = 0'); db.close();
    assert.throws(() => new HouseholdStore(temp.path), /UNIQUE constraint/);
    const unchanged = new DatabaseSync(temp.path);
    assert.equal((unchanged.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 0);
    assert.equal((unchanged.prepare('SELECT COUNT(*) AS n FROM seed_history').get() as { n: number }).n, 0);
    assert.equal((unchanged.prepare('SELECT COUNT(*) AS n FROM members').get() as { n: number }).n, 3);
    unchanged.close();
  } finally { temp.cleanup(); }
});

test('a missing household with an existing seed marker fails rather than recreating demo data', () => {
  const temp = temporaryDatabase();
  try {
    const initial = new HouseholdStore(temp.path); initial.close();
    const db = new DatabaseSync(temp.path);
    db.exec('PRAGMA foreign_keys = ON; DELETE FROM households'); db.close();
    assert.throws(() => new HouseholdStore(temp.path), /not silently reset/);
    const unchanged = new DatabaseSync(temp.path);
    assert.equal((unchanged.prepare('SELECT COUNT(*) AS n FROM households').get() as { n: number }).n, 0);
    unchanged.close();
  } finally { temp.cleanup(); }
});

test('zero-key household, history and capabilities HTTP routes work without auth or provider calls', async (t) => {
  const server = createApp(''); const base = await listen(server);
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    assert.ok(String(input).startsWith(`${base}/`), 'no provider/network request outside the local API');
    return originalFetch(input, init);
  });
  try {
    const response = await fetch(`${base}/api/household`);
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const household = await response.json();
    assert.equal(household.members.length, 3); assert.equal(household.activeMemberId, 'm-rajesh');
    assert.equal((await (await fetch(`${base}/api/members/m-rajesh`)).json()).ageYears, 58);
    assert.equal((await (await fetch(`${base}/api/members/m-rajesh/reports`)).json()).length, 5);
    assert.deepEqual(await (await fetch(`${base}/api/members/m-aarav/reports`)).json(), []);
    const report = await (await fetch(`${base}/api/members/m-rajesh/reports/${sampleReport.id}`)).json();
    assert.equal(report.readings.length, 7); assert.equal(report.isDemo, true);
    const capabilities = await (await fetch(`${base}/api/capabilities`)).json();
    assert.equal(capabilities.dataMode, 'demo');
    for (const name of ['household', 'reportHistory', 'demoAnswers', 'doctorSummary']) {
      assert.deepEqual(capabilities.features[name], { available: true, requiresKey: false, reason: null, message: null });
    }
    for (const name of ['extractReport', 'transcribeAudio', 'liveAnswers', 'synthesizeSpeech']) {
      assert.deepEqual(capabilities.features[name], { available: false, requiresKey: true, reason: 'API_KEY_NOT_SET', message: 'API key not set' });
    }
    for (const endpoint of ['/api/reports/extract', '/api/voice/stt', '/api/voice/tts']) {
      const error = await fetch(`${base}${endpoint}`, { method: 'POST', body: 'not even valid JSON' });
      assert.equal(error.status, 400);
      assert.deepEqual(await error.json(), { error: 'API_KEY_NOT_SET', message: 'API key not set' });
    }
    assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { mode: 'demo', hasServerKey: false });
    assert.deepEqual(await (await fetch(`${base}/api/sample-report`)).json(), sampleReport);
  } finally { await close(server); }
});

test('HTTP active selection persists through a fresh server with conflict and validation errors', async () => {
  const temp = temporaryDatabase();
  let server = createApp('', { databasePath: temp.path });
  let base = await listen(server);
  const select = (body: unknown) => fetch(`${base}/api/household/active-member`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  try {
    for (const body of [{}, { memberId: 'm-sunita' }, { memberId: 'm-sunita', revision: 0 }, { memberId: 'm-sunita', revision: 1.5 }, { memberId: '../escape', revision: 1 }]) {
      assert.equal((await select(body)).status, 400);
    }
    assert.equal((await select({ memberId: 'missing', revision: 1 })).status, 404);
    const changed = await select({ memberId: 'm-sunita', revision: 1 });
    assert.equal(changed.status, 200); assert.equal((await changed.json()).revision, 2);
    const conflict = await select({ memberId: 'm-aarav', revision: 1 });
    assert.equal(conflict.status, 409); assert.equal((await conflict.json()).error, 'REVISION_CONFLICT');
    await close(server);
    server = createApp('', { databasePath: temp.path }); base = await listen(server);
    const restored = await (await fetch(`${base}/api/household`)).json();
    assert.equal(restored.activeMemberId, 'm-sunita'); assert.equal(restored.revision, 2);
    assert.equal(restored.members.length, 3);
  } finally { await close(server); temp.cleanup(); }
});

test('HTTP IDs and cross-member reports fail cleanly without exposing another member\'s data', async () => {
  const server = createApp(''); const base = await listen(server);
  try {
    for (const path of ['/api/members/missing', '/api/members/missing/reports', `/api/members/m-sunita/reports/${sampleReport.id}`, '/api/members/m-rajesh/reports/missing']) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 404); assert.equal((await response.json()).readings, undefined);
    }
    for (const id of ['%ZZ', '%2F', 'a'.repeat(101), '%27OR%201%3D1']) assert.equal((await fetch(`${base}/api/members/${id}`)).status, 400);
    assert.equal((await fetch(`${base}/api/household`)).status, 200);
  } finally { await close(server); }
});

test('capabilities respect header/server key availability without persisting or echoing credentials', async () => {
  for (const serverKey of ['', 'test-only-household-server-key']) {
    const server = createApp(serverKey); const base = await listen(server);
    try {
      const noHeader = await (await fetch(`${base}/api/capabilities`)).json();
      assert.equal(noHeader.features.extractReport.available, Boolean(serverKey));
      const withHeader = await fetch(`${base}/api/capabilities`, { headers: { 'X-Gemini-Api-Key': 'test-only-household-header-key' } });
      const text = await withHeader.text(); assert.doesNotMatch(text, /test-only/);
      assert.equal(JSON.parse(text).features.extractReport.available, true);
      const household = await (await fetch(`${base}/api/household`)).text(); assert.doesNotMatch(household, /test-only/);
    } finally { await close(server); }
  }
});
