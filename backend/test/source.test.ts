import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { DEMO_REPORTS } from '../src/householdSeed.js';
import { demoSourcePdf, hasDemoSource } from '../src/reportSource.js';
import { HouseholdStore } from '../src/householdStore.js';
import { createApp } from '../src/index.js';

test('all five reading fixtures have a genuine one-page PDF, explicitly labelled fictional', async () => {
  for (const report of DEMO_REPORTS) {
    assert.equal(hasDemoSource(report.memberId, report.id), Boolean(report.readings.length));
    const work = demoSourcePdf(report.memberId, report.id);
    if (!report.readings.length) { assert.equal(work, null); continue; }
    const bytes = await work!;
    assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), '%PDF-');
    const document = await PDFDocument.load(bytes);
    assert.equal(document.getPageCount(), 1); assert.match(document.getTitle()!, /Fictional source/);
    assert.equal(document.getAuthor(), 'Labwise demo');
    assert.equal(document.getCreationDate()!.toISOString(), '2026-11-18T00:00:00.000Z');
    assert.deepEqual(await demoSourcePdf(report.memberId, report.id), bytes);
  }
  assert.equal(demoSourcePdf('m-aarav', 'rajesh-sharma-demo'), null);
  assert.equal(demoSourcePdf('m-rajesh', '../secret'), null);
});

test('source bytes remain unchanged when current demo readings/profile are corrected', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'labwise-source-')); const file = join(dir, 'demo.db');
  try {
    const store = new HouseholdStore(file);
    const before = await demoSourcePdf('m-rajesh', 'rajesh-sharma-demo');
    const profile = store.getMember('m-rajesh'); store.updateMember(profile.id, profile.revision, { ...profile, name: 'Edited Profile' });
    const db = new DatabaseSync(file);
    db.prepare('UPDATE readings SET value_text = ?, value_numeric = ? WHERE id = ?').run('7.2', 7.2, 'rajesh-sharma-demo-hba1c'); db.close();
    assert.equal(store.getReport('m-rajesh', 'rajesh-sharma-demo').readings[0]!.valueNumeric, 7.2);
    assert.deepEqual(await demoSourcePdf('m-rajesh', 'rajesh-sharma-demo'), before);
    assert.ok(store.getReport('m-rajesh', 'rajesh-sharma-demo').readings.every((row) => row.sourcePage === 1)); store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('source HTTP endpoint enforces member/report existence and returns a downloadable PDF without keys', async () => {
  const server = createApp(''); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const response = await fetch(`${base}/api/members/m-rajesh/reports/rajesh-sharma-demo/source`);
    assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.match(response.headers.get('content-disposition')!, /inline; filename="rajesh-sharma-demo-demo-source.pdf"/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await PDFDocument.load(await response.arrayBuffer())).getPageCount(), 1);
    for (const path of ['m-sunita/reports/rajesh-sharma-demo', 'm-rajesh/reports/missing', 'missing/reports/rajesh-sharma-demo']) {
      assert.equal((await fetch(`${base}/api/members/${path}/source`)).status, 404);
    }
    const unavailable = await fetch(`${base}/api/members/m-rajesh/reports/rajesh-processing-demo/source`);
    assert.equal(unavailable.status, 404); assert.equal((await unavailable.json()).error, 'SOURCE_NOT_AVAILABLE');
    await fetch(`${base}/api/members/m-rajesh`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: 1 }) });
    assert.equal((await fetch(`${base}/api/members/m-rajesh/reports/rajesh-sharma-demo/source`)).status, 404);
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});
