import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { HouseholdStore } from '../src/householdStore.js';
import { voiceReportFor } from '../src/householdView.js';
import { sampleReport, answerDemo } from '../src/demoData.js';
import { parseReport } from '../src/contracts.js';
import { createApp } from '../src/index.js';

test('overview shows the latest reviewed report and separates review/failure attention', () => {
  const store = new HouseholdStore();
  try {
    const overview = store.getOverview('m-rajesh');
    assert.equal(overview.latestReviewedReport?.id, sampleReport.id);
    assert.equal(overview.reports.length, 5); assert.equal(overview.highlights.length, 3);
    assert.deepEqual(overview.attention.map((report) => report.status), ['failed']);
    assert.deepEqual(parseReport(overview.voiceReport).biomarkers, sampleReport.biomarkers);
    assert.ok(answerDemo(overview.voiceReport!, 'sugar thyroid', 'hinglish').audioUrl);
    const sunita = store.getOverview('m-sunita');
    assert.equal(sunita.latestReviewedReport?.id, 'sunita-2026-10');
    assert.equal(sunita.attention[0]?.status, 'needs_review');
    assert.equal(sunita.highlights.length, 0);
    assert.deepEqual(sunita.voiceReport?.biomarkers.map((row) => row.value), [12.6, 0.8]);
    assert.equal(answerDemo(sunita.voiceReport!, 'sugar thyroid', 'english').needsConfirmation, true);
    assert.equal(sunita.voiceReport?.patient.name, 'Sunita Sharma');
    const empty = store.getOverview('m-aarav');
    assert.equal(empty.voiceReport, null); assert.equal(empty.latestReviewedReport, null);
    assert.deepEqual(empty.highlights, []); assert.deepEqual(empty.reports, []);
  } finally { store.close(); }
});

test('voice projection excludes unverified, unknown, qualified and duplicate readings rather than guessing', () => {
  const store = new HouseholdStore();
  try {
    const member = store.getMember('m-rajesh');
    const report = store.getReport(member.id, sampleReport.id);
    assert.equal(voiceReportFor(store.getMember('m-sunita'), report), null);
    assert.equal(voiceReportFor(member, { ...report, status: 'needs_review' }), null);
    for (const change of [{ verification: 'pending' as const }, { rangeStatus: 'unknown' as const }, { qualifier: '<' }, { valueNumeric: null }]) {
      const copy = structuredClone(report); Object.assign(copy.readings[0]!, change);
      assert.ok(!voiceReportFor(member, copy)!.biomarkers.some((row) => row.id === 'hba1c'));
    }
    const copy = structuredClone(report); copy.readings.push({ ...copy.readings[0]!, id: 'other-row' });
    assert.ok(!voiceReportFor(member, copy)!.biomarkers.some((row) => row.id === 'hba1c'));
    report.readings[0]!.valueNumeric = 5.1; report.readings[0]!.rangeStatus = 'within';
    const changed = voiceReportFor(member, report)!;
    assert.equal(changed.biomarkers[0]!.status, 'green'); assert.match(changed.biomarkers[0]!.plainMeaning, /^Within/);
    assert.equal(answerDemo(changed, 'sugar thyroid', 'hinglish').audioUrl, undefined);
  } finally { store.close(); }
});

test('member overview endpoint is scoped, no-store, and works without keys', async () => {
  const server = createApp(''); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const response = await fetch(`${url}/api/members/m-sunita/overview`);
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).voiceReport.patient.name, 'Sunita Sharma');
    assert.equal((await fetch(`${url}/api/members/missing/overview`)).status, 404);
    assert.equal((await fetch(`${url}/api/members/%2F/overview`)).status, 400);
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});
