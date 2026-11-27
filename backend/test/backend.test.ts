import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { createApp } from '../src/index.js';
import { answerDemo, quickTapChips, sampleReport } from '../src/demoData.js';
import { buildDoctorPdf } from '../src/doctorPdf.js';
import { parseReport, type Language } from '../src/contracts.js';

const languages: Language[] = ['hinglish', 'hindi', 'english'];
const server = createApp('');
let base: string;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});

async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  assert.deepEqual(doc.getPage(0).getSize(), { width: 595.28, height: 841.89 });
  const contents = doc.getPage(0).node.Contents();
  assert.ok(contents instanceof PDFArray);
  let commands = '';
  for (const ref of contents.asArray()) {
    const stream = doc.context.lookup(ref, PDFRawStream);
    commands += Buffer.from(decodePDFRawStream(stream).decode()).toString();
  }
  return [...commands.matchAll(/<([0-9a-f]+)>\s*Tj/gi)].map((match) => Buffer.from(match[1]!, 'hex').toString('latin1')).join('\n');
}

test('config is zero-key by default and reports effective header mode without leaking the key', async () => {
  const response = await fetch(`${base}/api/config`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { mode: 'demo', hasServerKey: false });
  const keyed = await fetch(`${base}/api/config`, { headers: { 'X-Gemini-Api-Key': 'test-only-placeholder' } });
  assert.deepEqual(await keyed.json(), { mode: 'live', hasServerKey: false });
  const empty = await fetch(`${base}/api/config`, { headers: { 'X-Gemini-Api-Key': ' ' } });
  assert.deepEqual(await empty.json(), { mode: 'demo', hasServerKey: false });
});

test('server key enables effective mode and clean live stubs', async () => {
  const keyed = createApp('test-only-server-placeholder');
  keyed.listen(0, '127.0.0.1');
  await once(keyed, 'listening');
  const url = `http://127.0.0.1:${(keyed.address() as AddressInfo).port}`;
  try {
    assert.deepEqual(await (await fetch(`${url}/api/config`)).json(), { mode: 'live', hasServerKey: true });
    const response = await fetch(`${url}/api/voice/tts`, { method: 'POST' });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).error, 'LIVE_NOT_IMPLEMENTED');
  } finally { await new Promise<void>((resolve) => keyed.close(() => resolve())); }
});

test('CORS allows JSON and optional key headers, including preflight', async () => {
  const response = await fetch(`${base}/api/voice/ask`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Headers': 'content-type,x-gemini-api-key' } });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.match(response.headers.get('access-control-allow-headers')!, /X-Gemini-Api-Key/);
});

test('sample report contains the exact seven requested values and badges', async () => {
  const response = await fetch(`${base}/api/sample-report`);
  assert.equal(response.status, 200);
  const report = parseReport(await response.json());
  assert.deepEqual(report.patient, { name: 'Rajesh Sharma', age: 58, sex: 'male' });
  assert.deepEqual(report.biomarkers.map(({ id, value, status }) => [id, value, status]), [
    ['hba1c', 7.4, 'red'], ['tsh', 6.8, 'red'], ['fasting-glucose', 138, 'amber'],
    ['vitamin-d', 16, 'amber'], ['ldl', 142, 'amber'], ['hemoglobin', 13.8, 'green'], ['creatinine', 0.9, 'green'],
  ]);
});

for (const language of languages) {
  test(`${language}: all four chips and overall summary are short, grounded, and carry disclaimers`, async () => {
    const summary = { english: 'overall summary', hinglish: 'poori report', hindi: 'पूरी रिपोर्ट का सारांश' }[language];
    const expected = [
      ['hba1c', 'fasting-glucose', 'tsh'], ['vitamin-d', 'ldl'], ['hemoglobin', 'creatinine'],
      ['hba1c', 'tsh', 'fasting-glucose', 'vitamin-d', 'ldl'], ['hba1c', 'tsh', 'fasting-glucose', 'vitamin-d', 'ldl'],
    ];
    for (const [index, question] of [...quickTapChips(language), summary].entries()) {
      const response = await post('/api/voice/ask', { report: sampleReport, question, language });
      assert.equal(response.status, 200);
      const answer = await response.json();
      assert.equal(answer.status, 'ok', question);
      assert.equal(answer.needsConfirmation, false);
      assert.equal(answer.language, language);
      assert.deepEqual(answer.highlightedMarkerIds, expected[index]);
      assert.equal(answer.jargonNotes.length, expected[index]!.length);
      assert.equal(answer.suggestedDoctorQuestions.length, 3);
      assert.equal(answer.quickTapChips.length, 4);
      assert.ok(answer.spokenText.endsWith(answer.disclaimer));
      assert.ok(answer.spokenText.split(/\s+/u).length <= 48, answer.spokenText);
      if (language === 'hindi') assert.match(answer.spokenText, /डॉक्टर/);
      if (index < 3) {
        for (const id of expected[index]!) {
          const marker = sampleReport.biomarkers.find((item) => item.id === id)!;
          assert.ok(answer.spokenText.includes(`${marker.value} ${marker.unit}`));
        }
      }
    }
  });

  test(`${language}: empty, unmatched, noisy, ambiguous and low-confidence questions require confirmation`, async () => {
    for (const body of [
      {}, { question: '' }, { question: '   ' }, { question: 'umm uh ???' }, { question: 'weather tomorrow' },
      { question: '[noise] sugar' }, { question: 'मेरी आवाज़ में शोर है' }, { question: 'sugar and kidney' },
      { question: 'sugar', confidence: 0.2 }, { question: 'what dose for thyroid?' }, { question: 'thyroid medicine' },
      { question: 'thumbnail sugarcane kidneybeans' },
    ]) {
      const response = await post('/api/voice/ask', { ...body, language });
      assert.equal(response.status, 200);
      const answer = await response.json();
      assert.equal(answer.needsConfirmation, true, JSON.stringify(body));
      assert.equal(answer.status, 'needs_confirmation');
      assert.deepEqual(answer.highlightedMarkerIds, []);
      assert.deepEqual(answer.jargonNotes, []);
      assert.deepEqual(answer.suggestedDoctorQuestions, []);
      assert.equal(answer.quickTapChips.length, 4);
      assert.ok(answer.spokenText.endsWith(answer.disclaimer));
      assert.doesNotMatch(answer.spokenText, /7\.4|6\.8|138|142/);
    }
  });
}

test('marker aliases work with punctuation, case and Devanagari combining marks', () => {
  for (const question of ['HbA1c?', 'HB A1C', 'diabetes', 'TSH!', 'थायरॉइड', 'थायराइड', 'शुगर', 'ग्लूकोज़']) {
    assert.equal(answerDemo(sampleReport, question, 'english').intent, 'sugar-thyroid', question);
  }
  for (const question of ['LDL', 'vit D', 'विटामिन डी', 'कोलेस्ट्रॉल']) {
    assert.equal(answerDemo(sampleReport, question, 'hindi').intent, 'vitamin-cholesterol', question);
  }
  for (const question of ['haemoglobin', 'creatinine', 'kidneys', 'किडनी', 'हीमोग्लोबिन']) {
    assert.equal(answerDemo(sampleReport, question, 'hinglish').intent, 'hemoglobin-kidney', question);
  }
});

test('provided report values are authoritative; missing markers never fall back to sample values', async () => {
  const changed = structuredClone(sampleReport);
  changed.biomarkers.find((item) => item.id === 'hba1c')!.value = 5.1;
  const answer = await (await post('/api/voice/ask', { report: changed, question: 'sugar', language: 'english' })).json();
  assert.equal(answer.needsConfirmation, false);
  assert.match(answer.spokenText, /5\.1/);
  assert.doesNotMatch(answer.spokenText, /7\.4/);
  changed.biomarkers = changed.biomarkers.filter((item) => item.id !== 'tsh');
  const missing = await (await post('/api/voice/ask', { report: changed, question: 'thyroid' })).json();
  assert.equal(missing.needsConfirmation, true);
  assert.deepEqual(missing.highlightedMarkerIds, []);
});

test('unrecognized marker IDs use only their supplied plain names in overall jargon notes', () => {
  const report = structuredClone(sampleReport);
  report.biomarkers = [{ ...sampleReport.biomarkers[0]!, id: 'constructor', name: 'Other marker', plainName: 'Provided description' }];
  const answer = answerDemo(report, 'overall', 'english');
  assert.deepEqual(answer.jargonNotes, [{ term: 'Other marker', meaning: 'Provided description' }]);
});

test('live-only routes return exact missing-key errors or explicit keyed stubs', async () => {
  for (const path of ['/api/reports/extract', '/api/voice/stt', '/api/voice/tts']) {
    const response = await post(path, {});
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'API_KEY_NOT_SET', message: 'API key not set' });
    const keyed = await post(path, {}, { 'X-Gemini-Api-Key': 'test-only-placeholder' });
    assert.equal(keyed.status, 501);
    assert.deepEqual(await keyed.json(), { error: 'LIVE_NOT_IMPLEMENTED', message: 'Live AI will be available in Commit 5' });
  }
});

test('Q&A stays explicitly deterministic at this milestone even with a header key', async () => {
  const response = await post('/api/voice/ask', { question: 'sugar' }, { 'X-Gemini-Api-Key': 'test-only-placeholder' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).intent, 'sugar-thyroid');
});

test('invalid JSON, report, language, question and confidence are clean client errors', async () => {
  for (const body of [
    null, [], { language: 'french' }, { question: 42 }, { question: 'x'.repeat(1001) }, { confidence: '0.1' },
    { confidence: -1 }, { confidence: 2 }, { report: null }, { report: {} },
    { report: { ...sampleReport, biomarkers: [sampleReport.biomarkers[0], sampleReport.biomarkers[0]] } },
    { report: { ...sampleReport, biomarkers: [{ ...sampleReport.biomarkers[0], value: '7.4' }] } },
  ]) {
    const response = await post('/api/voice/ask', body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(typeof (await response.json()).error, 'string');
  }
  const malformed = await fetch(`${base}/api/voice/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(malformed.status, 400);
  const wrongType = await fetch(`${base}/api/voice/ask`, { method: 'POST', body: '{"question":"sugar"}' });
  assert.equal(wrongType.status, 415);
  const tooLarge = await post('/api/voice/ask', { question: 'x'.repeat(300_000) });
  assert.equal(tooLarge.status, 413);
  assert.equal((await tooLarge.json()).error, 'BODY_TOO_LARGE');
  assert.equal((await fetch(`${base}/unknown`)).status, 404);
  assert.equal((await fetch(`${base}/api/config`)).status, 200, 'server survives invalid input');
});

test('offline doctor PDF is one A4 page with patient, all readings, questions and disclaimer', async () => {
  for (const language of languages) {
    const response = await post('/api/doctor-summary', { report: sampleReport, language });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('content-language'), 'en');
    assert.match(response.headers.get('content-disposition')!, /attachment.*\.pdf/);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal(Number(response.headers.get('content-length')), bytes.length);
    const text = await pdfText(bytes);
    for (const snippet of ['Rajesh Sharma', '58 years', 'Thyrocare', '18 Nov', '7.4 %', '6.8 uIU/mL', '138 mg/dL', '16 ng/mL', '142 mg/dL', '13.8 g/dL', '0.9 mg/dL', 'When should I repeat', 'not a diagnosis', 'Page 1 of 1']) {
      assert.ok(text.includes(snippet), snippet);
    }
  }
});

test('PDF without body uses sample and PDF data reflects a supplied report, not fixed sample values', async () => {
  const response = await fetch(`${base}/api/doctor-summary`, { method: 'POST' });
  assert.equal(response.status, 200);
  await response.arrayBuffer();
  const changed = structuredClone(sampleReport);
  changed.patient.name = 'Test Patient';
  changed.biomarkers[0]!.value = 5.1;
  const text = await pdfText(await buildDoctorPdf(changed));
  assert.match(text, /Test Patient/);
  assert.match(text, /5\.1 %/);
  assert.doesNotMatch(text, /Rajesh Sharma|7\.4 %/);
});

test('PDF layout limits and unsupported scripts fail explicitly, never omit clinical data', async () => {
  const changed = structuredClone(sampleReport);
  changed.biomarkers = Array.from({ length: 12 }, (_, index) => ({ ...sampleReport.biomarkers[0]!, id: `test-${index}` }));
  assert.match(await pdfText(await buildDoctorPdf(changed)), /Page 1 of 1/);
  changed.biomarkers.push({ ...sampleReport.biomarkers[0]!, id: 'overflow' });
  const oversized = await post('/api/doctor-summary', { report: changed });
  assert.equal(oversized.status, 422);
  assert.equal((await oversized.json()).error, 'PDF_LAYOUT_LIMIT');
  changed.biomarkers = sampleReport.biomarkers;
  changed.patient.name = 'राजेश शर्मा';
  const unsupported = await post('/api/doctor-summary', { report: changed });
  assert.equal(unsupported.status, 422);
  assert.equal((await unsupported.json()).error, 'PDF_UNSUPPORTED_TEXT');
});
