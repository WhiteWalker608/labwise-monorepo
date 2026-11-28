import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/index.js';
import { HouseholdStore } from '../src/householdStore.js';
import { buildTrends } from '../src/trends.js';

test('reviewed history uses correct report dates, order and exact units without inventing clinical interpretation', () => {
  const store = new HouseholdStore();
  try {
    const trends = store.getTrends('m-rajesh');
    assert.equal(trends.series.length, 7); assert.equal(trends.excludedReadings, 0);
    const sugar = trends.series.find((series) => series.markerId === 'hba1c')!;
    assert.equal(sugar.unit, '%'); assert.deepEqual(sugar.points.map((point) => point.value), [8, 7.7, 7.4]);
    assert.deepEqual(sugar.points.map((point) => point.date), ['2026-05-18', '2026-08-18', '2026-11-18']);
    assert.ok(sugar.points.every((point) => point.rangeStatus === 'above'));
    const sunita = store.getTrends('m-sunita');
    assert.equal(sunita.excludedReadings, 1); assert.equal(sunita.series.length, 2);
    assert.equal(sunita.series[0]!.points[0]!.dateBasis, 'issue');
    assert.ok(sunita.series.every((series) => series.markerId !== 'potassium'));
    assert.deepEqual(store.getTrends('m-aarav').series, []);
  } finally { store.close(); }
});

test('qualified, undated, unverified, unmapped and ambiguous readings are excluded, not coerced to zero', () => {
  const store = new HouseholdStore();
  try {
    const report = store.getReport('m-rajesh', 'rajesh-sharma-demo');
    const row = report.readings[0]!;
    for (const modification of [{ qualifier: '<' }, { verification: 'unverified' as const }, { valueNumeric: null }, { valueNumeric: Number.NaN }, { valueNumeric: 1e308 }, { markerId: null }, { unit: '' }]) {
      const data = structuredClone(report); data.readings = [{ ...row, ...modification }];
      const result = buildTrends('m-rajesh', [data]); assert.deepEqual(result.series, []); assert.equal(result.excludedReadings, 1);
    }
    for (const date of [null, '2026-02-30', 'not a date']) {
      const result = buildTrends('m-rajesh', [{ ...report, reportDate: date }]);
      assert.deepEqual(result.series, []); assert.equal(result.excludedReadings, 7);
    }
    const duplicate = buildTrends('m-rajesh', [{ ...report, readings: [row, { ...row, id: 'duplicate', valueNumeric: 8.4 }] }]);
    assert.equal(duplicate.excludedReadings, 2); assert.deepEqual(duplicate.series, []);
    const qualifiedPending = buildTrends('m-rajesh', [{ ...report, status: 'needs_review' }]);
    assert.deepEqual(qualifiedPending.series, []);
  } finally { store.close(); }
});

test('different units stay in separate series; other-member rows cannot leak into trends', () => {
  const store = new HouseholdStore();
  try {
    const report = store.getReport('m-rajesh', 'rajesh-sharma-demo');
    const glucose = report.readings.find((row) => row.markerId === 'fasting-glucose')!;
    const second = { ...report, id: 'other-report', readings: [{ ...glucose, unit: 'mmol/L', valueNumeric: 7.7, valueText: '7.7' }] };
    const result = buildTrends('m-rajesh', [{ ...report, readings: [glucose] }, second, { ...report, memberId: 'm-sunita' }]);
    assert.equal(result.series.length, 2);
    assert.deepEqual(result.series.map((series) => series.unit).sort(), ['mg/dL', 'mmol/L']);
    assert.ok(result.series.every((series) => series.points.length === 1));
  } finally { store.close(); }
});

test('HTTP trends is a scoped zero-key no-store projection', async () => {
  const server = createApp(''); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const response = await fetch(`${base}/api/members/m-rajesh/trends`);
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).series.length, 7);
    assert.equal((await fetch(`${base}/api/members/missing/trends`)).status, 404);
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});
