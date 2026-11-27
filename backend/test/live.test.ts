import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { createApp } from '../src/index.js';
import { extractReportFromFile, askGeminiGrounded } from '../src/gemini.js';
import { transcribeAudio } from '../src/stt.js';
import { synthesizeSpeech } from '../src/speech.js';
import { pcmToWav, wavInfo } from '../src/wav.js';
import { decodeBase64, FILE_LIMIT } from '../src/upload.js';
import { answerDemo, sampleReport } from '../src/demoData.js';
import { ApiError, type Language } from '../src/contracts.js';

const nativeFetch = globalThis.fetch;
const key = 'test-only-live-key';
const pdf = Buffer.from('%PDF-1.7\nmock input');
const tone = Buffer.alloc(48_000);
for (let i = 0; i < tone.length / 2; i++) tone.writeInt16LE(Math.round(Math.sin(i * 0.1) * 10000), i * 2);
const wav = pcmToWav(tone);
function providerJson(value: unknown) {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] });
}
function providerAudio(bytes = tone, mimeType = 'audio/L16;codec=pcm;rate=24000') {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { data: bytes.toString('base64'), mimeType } }] } }] });
}
function mockProvider(t: TestContext, handler: (body: any, url: string, headers: Headers) => Response | Promise<Response>) {
  return t.mock.method(globalThis, 'fetch', (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('http://127.0.0.1:')) return nativeFetch(input, init);
    assert.ok(url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/'));
    assert.ok(!url.includes(key), 'credential must not enter URL');
    assert.ok(init?.signal, 'every provider request has a deadline');
    return handler(JSON.parse(String(init?.body)), url, new Headers(init?.headers));
  });
}
async function app(t: TestContext, serverKey = '') {
  const server = createApp(serverKey); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return (path: string, body?: unknown, apiKey = key) => nativeFetch(base + path, {
    method: body === undefined ? 'GET' : 'POST', headers: { ...(apiKey ? { 'X-Gemini-Api-Key': apiKey } : {}), ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
  });
}
function template(language: Language = 'english') {
  return {
    needsConfirmation: false, intent: 'sugar-thyroid',
    spokenText: { english: 'Let’s look together: {{hba1c}}; {{tsh}}.', hinglish: 'Aaiye saath dekhein: {{hba1c}}; {{tsh}}.', hindi: 'आइए साथ देखें: {{hba1c}}; {{tsh}}।' }[language],
    highlightedMarkerIds: ['hba1c', 'tsh'],
    jargonNotes: [{ term: 'HbA1c', meaning: 'Average blood sugar over three months' }, { term: 'TSH', meaning: 'Thyroid signal' }],
    suggestedDoctorQuestions: ['Which readings need attention?', 'When should I repeat these tests?'],
  };
}

for (const mime of ['application/pdf', 'image/jpeg', 'image/png']) {
  test(`extracts ${mime}, validates all fields and derives flags from printed ranges`, async (t) => {
    const report = structuredClone(sampleReport); report.patient.name = 'Nisha Test'; report.biomarkers[0]!.value = 5.1;
    const bytes = mime === 'application/pdf' ? pdf : mime === 'image/jpeg' ? Buffer.from([255, 216, 255, 0]) : Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    mockProvider(t, (body, _, headers) => {
      assert.equal(headers.get('x-goog-api-key'), key);
      assert.deepEqual(body.contents[0].parts[0].inlineData, { mimeType: mime, data: bytes.toString('base64') });
      assert.equal(body.generationConfig.responseMimeType, 'application/json');
      return providerJson({ needsConfirmation: false, report });
    });
    const result = await extractReportFromFile(bytes, mime, key);
    assert.equal(result.patient.name, 'Nisha Test'); assert.match(result.id, /^report-/);
    assert.equal(result.biomarkers[0]!.value, 5.1); assert.equal(result.biomarkers[0]!.status, 'green');
    assert.equal(result.biomarkers[1]!.status, 'amber', 'model red badge is not trusted as a clinical severity');
    assert.equal(result.biomarkers[5]!.status, 'green');
  });
}

test('extraction rejects guessed/malformed/incomplete/unreadable reports and unsupported ranges', async (t) => {
  let next: unknown;
  mockProvider(t, () => providerJson(next));
  const invalidReports = [null, {}, { ...sampleReport, patient: { ...sampleReport.patient, age: null } },
    { ...sampleReport, biomarkers: [{ ...sampleReport.biomarkers[0], value: '7.4' }] },
    { ...sampleReport, biomarkers: [sampleReport.biomarkers[0], sampleReport.biomarkers[0]] },
    { ...sampleReport, biomarkers: [{ ...sampleReport.biomarkers[0], refRange: 'not shown' }] }];
  for (const report of invalidReports) {
    next = { needsConfirmation: false, report };
    await assert.rejects(extractReportFromFile(pdf, 'application/pdf', key), { code: 'REPORT_NEEDS_REVIEW' });
  }
  next = { needsConfirmation: true, report: sampleReport };
  await assert.rejects(extractReportFromFile(pdf, 'application/pdf', key), { statusCode: 422 });
  await assert.rejects(extractReportFromFile(pdf, 'image/png', key), { statusCode: 415 });
  await assert.rejects(extractReportFromFile(Buffer.concat([pdf, Buffer.alloc(11 * 1024 * 1024)]), 'application/pdf', key), { statusCode: 413 });
});

test('text model 404 walks fallback chain; auth failure is sanitized without retries', async (t) => {
  const urls: string[] = [];
  mockProvider(t, (_, url) => { urls.push(url); return urls.length === 1 ? new Response('missing', { status: 404 }) : providerJson({ needsConfirmation: false, report: sampleReport }); });
  await extractReportFromFile(pdf, 'application/pdf', key);
  assert.equal(urls.length, 2); assert.notEqual(urls[0], urls[1]);
  t.mock.restoreAll();
  const calls = mockProvider(t, () => new Response(`private-patient ${key}`, { status: 403 }));
  await assert.rejects(extractReportFromFile(pdf, 'application/pdf', key), (error: unknown) => {
    assert.ok(error instanceof ApiError); assert.equal(error.code, 'AI_REQUEST_REJECTED'); assert.doesNotMatch(error.message, /private-patient|test-only-live-key/); return true;
  });
  assert.equal(calls.mock.callCount(), 1);
});

for (const language of ['hindi', 'hinglish', 'english'] as Language[]) {
  test(`${language}: grounded Q&A inserts exact active values and ends with mandatory disclaimer`, async (t) => {
    const report = structuredClone(sampleReport); report.biomarkers[0]!.value = 5.1;
    mockProvider(t, (body) => {
      assert.equal(JSON.parse(body.contents[0].parts[0].text).report.biomarkers[0].value, 5.1);
      assert.match(body.systemInstruction.parts[0].text, new RegExp(language));
      return providerJson(template(language));
    });
    const answer = await askGeminiGrounded(report, 'Sugar and thyroid?', language, key);
    assert.equal(answer.needsConfirmation, false); assert.match(answer.spokenText, /HbA1c: 5\.1 %/); assert.match(answer.spokenText, /TSH: 6\.8 µIU\/mL/);
    assert.doesNotMatch(answer.spokenText, /7\.4/); assert.ok(answer.spokenText.endsWith(answer.disclaimer));
    assert.ok(answer.spokenText.split(/\s+/u).length <= 48); assert.deepEqual(answer.highlightedMarkerIds, ['hba1c', 'tsh']);
    assert.equal(answer.jargonNotes.length, 2); assert.equal(answer.suggestedDoctorQuestions.length, 2);
  });
}

test('Q&A rejects invented values, unknown IDs, unmapped slots, unsafe text and malformed provider output', async (t) => {
  let next: unknown;
  mockProvider(t, () => providerJson(next));
  for (const change of [
    { needsConfirmation: true }, { highlightedMarkerIds: ['missing'] }, { highlightedMarkerIds: ['hba1c', 'hba1c'] },
    { spokenText: 'HbA1c 99%. {{hba1c}}; {{tsh}}' }, { spokenText: '{{hba1c}} {{missing}}' },
    { spokenText: 'Take medicine for {{hba1c}}; {{tsh}}' }, { spokenText: `${'word '.repeat(50)}{{hba1c}} {{tsh}}` },
    { jargonNotes: [{ term: 'Missing marker', meaning: 'Invented' }] },
    { jargonNotes: [{ term: 'HbA1c', meaning: 'Your sugar is 99' }] },
    { suggestedDoctorQuestions: ['Take medicine now', 'Other?'] }, { intent: 'weather' },
  ]) {
    next = { ...template(), ...change };
    const answer = await askGeminiGrounded(sampleReport, 'sugar', 'english', key);
    assert.equal(answer.needsConfirmation, true, JSON.stringify(change)); assert.deepEqual(answer.highlightedMarkerIds, []);
    assert.ok(answer.spokenText.endsWith(answer.disclaimer));
  }
  next = null;
  assert.equal((await askGeminiGrounded(sampleReport, 'sugar', 'hindi', key)).needsConfirmation, true);
});

test('unclear or unsafe input short circuits; unrelated provider classification confirms', async (t) => {
  const mock = mockProvider(t, () => providerJson({ ...template(), needsConfirmation: true }));
  for (const q of ['', '???', '[noise]', 'what medicine for thyroid?', 'दवा']) {
    assert.equal((await askGeminiGrounded(sampleReport, q, 'hinglish', key)).needsConfirmation, true);
  }
  assert.equal(mock.mock.callCount(), 0);
  assert.equal((await askGeminiGrounded(sampleReport, 'weather tomorrow', 'english', key)).needsConfirmation, true);
});

test('STT preserves Latin lab names, and rejects empty, short and silent WAV without Gemini', async (t) => {
  const mock = mockProvider(t, (body) => {
    assert.match(body.systemInstruction.parts[0].text, /HbA1c, TSH, LDL/);
    assert.equal(body.contents[0].parts[0].inlineData.mimeType, 'audio/wav');
    return providerJson({ transcript: 'Mera hb a1c aur t s h aur l d l kaisa hai?', confidence: 0.95, needsConfirmation: false });
  });
  for (const audio of [Buffer.alloc(0), pcmToWav(tone.subarray(0, 1000)), pcmToWav(Buffer.alloc(48_000))]) {
    assert.deepEqual(await transcribeAudio(audio, 'audio/wav', key), { transcript: '', confidence: 0, needsConfirmation: true });
  }
  assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(await transcribeAudio(wav, 'audio/wav', key), { transcript: 'Mera HbA1c aur TSH aur LDL kaisa hai?', confidence: 0.95, needsConfirmation: false });
});

test('STT handles compressed audio uncertainty, bad output, size/type and duration limits', async (t) => {
  let next: unknown;
  mockProvider(t, () => providerJson(next));
  for (const body of [null, { transcript: '', confidence: 1, needsConfirmation: false }, { transcript: 'TSH', confidence: 0.2, needsConfirmation: false }, { transcript: '[silence]', confidence: 1, needsConfirmation: false }, { transcript: 'TSH', confidence: 1, needsConfirmation: true }]) {
    next = body; assert.equal((await transcribeAudio(Buffer.alloc(1000), 'audio/webm', key)).needsConfirmation, true);
  }
  await assert.rejects(transcribeAudio(wav, 'image/png', key), { statusCode: 415 });
  await assert.rejects(transcribeAudio(Buffer.alloc(8_000_001), 'audio/webm', key), { statusCode: 413 });
  await assert.rejects(transcribeAudio(Buffer.alloc(1000), 'audio/wav', key), { code: 'INVALID_AUDIO' });
  await assert.rejects(transcribeAudio(pcmToWav(Buffer.concat(Array(21).fill(tone))), 'audio/wav', key), { code: 'AUDIO_TOO_LONG' });
});

test('TTS wraps PCM into WAV and caches/coalesces within, but not across, keys', async (t) => {
  const calls = mockProvider(t, (body, _, headers) => {
    assert.equal(body.contents[0].parts[0].text, 'यह जानकारी है; डॉक्टर से मिलें।');
    assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, process.env.TTS_VOICE || 'Kore');
    assert.ok(headers.get('x-goog-api-key')); return providerAudio();
  });
  const [first, second] = await Promise.all([synthesizeSpeech('यह जानकारी है; डॉक्टर से मिलें।', 'cache-a'), synthesizeSpeech('यह जानकारी है; डॉक्टर से मिलें।', 'cache-a')]);
  assert.equal(first.mimeType, 'audio/wav'); assert.equal(first.bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(first.bytes.readUInt32LE(24), 24000); assert.equal(first.bytes.readUInt32LE(40), tone.length);
  assert.deepEqual(first.bytes.subarray(44), tone); assert.deepEqual(first, second); assert.equal(wavInfo(first.bytes)?.seconds, 1);
  await synthesizeSpeech('यह जानकारी है; डॉक्टर से मिलें।', 'cache-a'); assert.equal(calls.mock.callCount(), 1);
  await synthesizeSpeech('यह जानकारी है; डॉक्टर से मिलें।', 'cache-b'); assert.equal(calls.mock.callCount(), 2);
});

for (const status of [429, 503]) {
  test(`TTS retries ${status} once and returns sanitized error when exhausted`, async (t) => {
    let count = 0;
    mockProvider(t, () => ++count === 1 ? new Response('temporary', { status }) : providerAudio(wav, 'audio/wav'));
    assert.deepEqual((await synthesizeSpeech('Doctor se milein.', `retry-${status}`)).bytes, wav); assert.equal(count, 2);
    t.mock.restoreAll();
    const failed = mockProvider(t, () => new Response(`private ${key}`, { status }));
    await assert.rejects(synthesizeSpeech('Doctor se milein.', `failed-${status}`), { statusCode: status });
    assert.equal(failed.mock.callCount(), 2);
  });
}

test('generation can disable short retries and own the 65-second rate-limit policy', async (t) => {
  const calls = mockProvider(t, () => new Response('limited', { status: 429 }));
  await assert.rejects(synthesizeSpeech('Doctor se milein.', 'generation-rate-limit', { retryTransient: false }), { statusCode: 429, code: 'AI_RATE_LIMITED' });
  assert.equal(calls.mock.callCount(), 1, 'no hidden short retry during paced asset generation');
});

test('TTS rejects invalid/too long audio and text without truncating the disclaimer', async (t) => {
  let output = providerAudio(Buffer.alloc(4), 'text/plain');
  const mock = mockProvider(t, () => output);
  await assert.rejects(synthesizeSpeech('x '.repeat(49), 'limits'), { code: 'INVALID_TEXT' });
  assert.equal(mock.mock.callCount(), 0);
  await assert.rejects(synthesizeSpeech('Doctor se milein.', 'limits'), { code: 'INVALID_AUDIO' });
  output = providerAudio(Buffer.concat(Array(25).fill(tone)));
  await assert.rejects(synthesizeSpeech('Doctor se milein.', 'duration'), { code: 'INVALID_AUDIO' });
  output = providerAudio(Buffer.alloc(48_000));
  await assert.rejects(synthesizeSpeech('Doctor se milein.', 'silent'), { code: 'INVALID_AUDIO' });
});

test('TTS cache expires, evicts oldest entries, and never retains failed synthesis', async (t) => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  let broken = false;
  const calls = mockProvider(t, () => broken ? Response.json({ candidates: [] }) : providerAudio());
  await synthesizeSpeech('Doctor se milein.', 'expiry-test');
  await synthesizeSpeech('Doctor se milein.', 'expiry-test'); assert.equal(calls.mock.callCount(), 1);
  now += 10 * 60_000 + 1;
  await synthesizeSpeech('Doctor se milein.', 'expiry-test'); assert.equal(calls.mock.callCount(), 2);
  for (let i = 0; i < 24; i++) await synthesizeSpeech('Doctor se milein.', `eviction-${i}`);
  await synthesizeSpeech('Doctor se milein.', 'expiry-test'); assert.equal(calls.mock.callCount(), 27);
  broken = true;
  await assert.rejects(synthesizeSpeech('Doctor se milein.', 'not-cached'), { code: 'INVALID_AUDIO' });
  broken = false;
  await synthesizeSpeech('Doctor se milein.', 'not-cached'); assert.equal(calls.mock.callCount(), 29);
});

test('provider transport failures and incomplete candidates never produce invented readings', async (t) => {
  const timeout = mockProvider(t, () => { throw new DOMException('private timeout', 'TimeoutError'); });
  await assert.rejects(askGeminiGrounded(sampleReport, 'sugar', 'english', key), { code: 'AI_TIMEOUT', statusCode: 504 });
  assert.equal(timeout.mock.callCount(), 4);
  t.mock.restoreAll();
  mockProvider(t, () => Response.json({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: JSON.stringify(template()) }] } }] }));
  assert.equal((await askGeminiGrounded(sampleReport, 'sugar', 'english', key)).needsConfirmation, true);
});

test('HTTP live flow accepts multipart/base64, honors header over server key, streams WAV and preserves PDF', async (t) => {
  const keys: string[] = [];
  mockProvider(t, (body, _, headers) => {
    keys.push(headers.get('x-goog-api-key')!);
    if (body.generationConfig.responseModalities) return providerAudio();
    if (body.generationConfig.responseSchema.properties.transcript) return providerJson({ transcript: 'HbA1c aur TSH', confidence: 0.9, needsConfirmation: false });
    if (body.generationConfig.responseSchema.properties.report) return providerJson({ needsConfirmation: false, report: sampleReport });
    return providerJson(template());
  });
  const request = await app(t, 'test-only-server');
  const file = new FormData(); file.append('file', new Blob([pdf], { type: 'application/pdf' }), 'test.pdf');
  let response = await request('/api/reports/extract', file); assert.equal(response.status, 200);
  const report = await response.json(); assert.match(report.id, /^report-/);
  response = await request('/api/reports/extract', { data: pdf.toString('base64'), mimeType: 'application/pdf' }, ''); assert.equal(response.status, 200);
  const recording = new FormData(); recording.append('audio', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
  response = await request('/api/voice/stt', recording); assert.equal((await response.json()).transcript, 'HbA1c aur TSH');
  response = await request('/api/voice/ask', { report, question: 'sugar and thyroid', language: 'english' });
  const answer = await response.json(); assert.equal(answer.needsConfirmation, false);
  response = await request('/api/voice/tts', { text: answer.spokenText });
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('content-type'), 'audio/wav');
  assert.equal(Buffer.from(await response.arrayBuffer()).toString('ascii', 0, 4), 'RIFF');
  response = await request('/api/doctor-summary', { report }); assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  assert.deepEqual(keys, [key, 'test-only-server', key, key, key]);
});

test('zero-key HTTP paths never call Gemini and preserve demo answers byte-for-byte', async (t) => {
  const provider = mockProvider(t, () => { throw new Error('Zero-key code must not call provider'); });
  const request = await app(t);
  assert.deepEqual(await (await request('/api/config', undefined, '')).json(), { mode: 'demo', hasServerKey: false });
  for (const path of ['/api/reports/extract', '/api/voice/stt', '/api/voice/tts']) {
    const result = await request(path, {}, ''); assert.equal(result.status, 400);
    assert.deepEqual(await result.json(), { error: 'API_KEY_NOT_SET', message: 'API key not set' });
  }
  for (const language of ['hindi', 'hinglish', 'english'] as Language[]) {
    assert.deepEqual(await (await request('/api/voice/ask', { question: 'sugar', language }, '')).json(), answerDemo(sampleReport, 'sugar', language));
  }
  assert.equal(provider.mock.callCount(), 0);
});

test('maximum-size base64 file decodes without regex stack exhaustion or permissive padding', () => {
  const bytes = Buffer.alloc(FILE_LIMIT, 42);
  assert.deepEqual(decodeBase64(bytes.toString('base64')), bytes);
  for (const value of ['Zg=', 'Zg===', 'Zh==', 'Z===', 'Zg==\\n', 'data:application/pdf;base64,Zg==']) {
    assert.throws(() => decodeBase64(value), { code: 'INVALID_BASE64' });
  }
});

test('HTTP upload validation rejects malformed/oversized data before any provider call', async (t) => {
  const provider = mockProvider(t, () => { throw new Error('Invalid uploads must not be sent'); });
  const request = await app(t);
  for (const [body, code] of [
    [{ data: '??', mimeType: 'application/pdf' }, 400],
    [{ data: pdf.toString('base64'), mimeType: 'text/plain' }, 415],
    [{ data: 'x'.repeat(14_100_000), mimeType: 'application/pdf' }, 413],
  ] as const) assert.equal((await request('/api/reports/extract', body)).status, code);
  const form = new FormData(); form.append('file', new Blob([pdf]), 'a.pdf'); form.append('file', new Blob([pdf]), 'b.pdf');
  assert.equal((await request('/api/reports/extract', form)).status, 400);
  assert.equal(provider.mock.callCount(), 0);
});
