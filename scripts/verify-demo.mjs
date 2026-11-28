#!/usr/bin/env node
/** Read-only acceptance probe. Run against a locally running, zero-key Compose stack. */
import assert from 'node:assert/strict';
import { lstat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { PDFDocument } = require('../backend/node_modules/pdf-lib');
const root = fileURLToPath(new URL('../', import.meta.url));
const base = process.argv[2] ?? 'http://localhost:3000';
const url = new URL(base);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a local verification URL');
assert.equal(Boolean(url.username || url.password || url.search || url.hash), false, 'Do not supply credentials or query secrets');
assert.equal(Boolean(process.env.GEMINI_API_KEY), false, 'Shell API key must be empty/unset');
assert.equal(Boolean(await lstat(`${root}.env`).catch((error) => { if (error.code === 'ENOENT') return null; throw error; })), false, 'Root .env must be absent');

const request = (path, body, extra = {}) => fetch(new URL(path, base), {
  signal: AbortSignal.timeout(15_000), cache: 'no-store',
  ...(body !== undefined ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), ...extra,
});
async function json(path, body) {
  const response = await request(path, body); assert.ok(response.ok, `${path}: HTTP ${response.status}`);
  assert.equal(response.headers.get('cache-control'), 'no-store'); return response.json();
}
async function pdf(path, body, fictionalSource = false) {
  const response = await request(path, body); assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), '%PDF-');
  const document = await PDFDocument.load(bytes); assert.equal(document.getPageCount(), 1);
  if (fictionalSource) assert.match(document.getTitle(), /Fictional source/);
}

const home = await request('/'); assert.equal(home.status, 200);
assert.match(await home.text(), /manifest\.json/);
assert.equal((await request('/manifest.json')).status, 200);
assert.deepEqual(await json('/api/config'), { mode: 'demo', hasServerKey: false });
const capability = await json('/api/capabilities');
for (const name of ['extractReport', 'transcribeAudio', 'liveAnswers', 'synthesizeSpeech']) {
  assert.equal(capability.features[name].available, false); assert.equal(capability.features[name].reason, 'API_KEY_NOT_SET');
}
const sample = await json('/api/sample-report');
assert.deepEqual(sample.biomarkers.map((row) => row.value), [7.4, 6.8, 138, 16, 142, 13.8, .9]);
const household = await json('/api/household'); assert.equal(household.dataMode, 'demo');
let reportCount = 0, sourceCount = 0;
for (const member of household.members) {
  const scope = `/api/members/${encodeURIComponent(member.id)}`;
  const reports = await json(`${scope}/reports`), overview = await json(`${scope}/overview`), trends = await json(`${scope}/trends`);
  assert.equal(overview.member.id, member.id); assert.equal(trends.memberId, member.id);
  const ids = new Set(reports.map((report) => report.id));
  for (const series of trends.series) for (const point of series.points) assert.ok(ids.has(point.reportId), 'No cross-member trend points');
  if (!reports.length) { assert.equal(overview.voiceReport, null); assert.deepEqual(trends.series, []); }
  if (overview.voiceReport) assert.ok(overview.voiceReport.patient.name === member.name, 'Voice projection belongs to the selected member');
  for (const item of reports) {
    const report = await json(`${scope}/reports/${encodeURIComponent(item.id)}`); reportCount++;
    assert.equal(report.memberId, member.id);
    if (report.sourceAvailable) { await pdf(`${scope}/reports/${encodeURIComponent(item.id)}/source`, undefined, true); sourceCount++; }
  }
}
for (const language of ['hinglish', 'hindi', 'english']) {
  const answer = await json('/api/voice/ask', { report: sample, question: 'sugar thyroid', language });
  assert.equal(answer.needsConfirmation, false); assert.ok(answer.audioUrl?.startsWith('/demo-audio/'));
  const audio = await request(answer.audioUrl); assert.equal(audio.status, 200); assert.match(audio.headers.get('content-type'), /audio\/mp4/);
  assert.equal(Buffer.from(await audio.arrayBuffer()).subarray(4,8).toString(), 'ftyp');
  const range = await request(answer.audioUrl, undefined, { headers: { Range: 'bytes=0-31' } });
  assert.equal(range.status, 206); assert.equal((await range.arrayBuffer()).byteLength, 32);
}
assert.equal((await json('/api/voice/ask', { question: 'noise unrelated question', language: 'english' })).needsConfirmation, true);
for (const path of ['/api/reports/extract', '/api/voice/stt', '/api/voice/tts']) {
  const response = await request(path, {}); assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'API_KEY_NOT_SET', message: 'API key not set' });
}
await pdf('/api/doctor-summary', { report: sample, language: 'english' });
console.log(`PASS zero-key PWA/API proxy: ${household.members.length} member(s), ${reportCount} reports, ${sourceCount} immutable source PDFs`);
console.log('PASS scoped overview/trends, three-language warm AAC + byte ranges, guarded Q&A, missing-key errors, one-page doctor PDF');
console.log('No profiles, selections or reports were changed; no key, .env or provider request was used.');
