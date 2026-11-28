import { expect, test, type Page } from '@playwright/test';
import { sampleReport, answerDemo } from '../../../backend/src/demoData';
import { pcmToWav } from '../../../backend/src/wav';
import type { Language } from '../../src/contracts';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!location.hash) history.replaceState(null, '', '#voice-demo'); }); });

const report = structuredClone(sampleReport);
report.id = 'live-test-report'; report.patient.name = 'Nisha Test'; report.biomarkers[0]!.value = 5.1;
const pcm = Buffer.alloc(48_000);
for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(Math.sin(i * 0.1) * 10000), i * 2);
const wav = pcmToWav(pcm);

async function live(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('labwise.gemini-api-key', 'test-only-live-browser'));
  // All paid live endpoints are mocked. Config/sample/PDF still use the real backend.
  await page.route('**/api/reports/extract', (route) => route.fulfill({ json: report }));
  await page.route('**/api/voice/stt', (route) => route.fulfill({ json: { transcript: 'HbA1c aur TSH', confidence: 0.95, needsConfirmation: false } }));
  await page.route('**/api/voice/ask', (route) => {
    const body = route.request().postDataJSON();
    return route.fulfill({ json: answerDemo(body.report, body.question, body.language as Language, body.confidence) });
  });
  await page.route('**/api/voice/tts', (route) => route.fulfill({ contentType: 'audio/wav', body: wav }));
}

async function fakeAudio(page: Page) {
  await page.addInitScript(() => {
    const events: string[] = []; Object.assign(window, { liveAudioEvents: events });
    Object.defineProperty(window, 'Audio', { value: class {
      onplaying?: () => void; onended?: () => void; onerror?: () => void;
      constructor(public src: string) { events.push('audio:' + src); }
      async play() { events.push('play'); this.onplaying?.(); }
      pause() { events.push('pause'); } removeAttribute() {} load() { events.push('released'); }
    } });
    const revoke = URL.revokeObjectURL.bind(URL); URL.revokeObjectURL = (url) => { events.push('revoked'); revoke(url); };
  });
}

async function fakeBrowserVoice(page: Page) {
  await page.addInitScript(() => {
    const calls: string[] = []; Object.assign(window, { browserVoiceCalls: calls });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      speaking: true, getVoices: () => [{ lang: 'hi-IN' }, { lang: 'en-IN' }],
      speak: (speech: { text: string; onstart?: () => void }) => { calls.push(speech.text); speech.onstart?.(); },
      cancel() {}, pause() {}, resume() {},
    } });
  });
}

test('live upload loading, activation, exact report use, HTML audio controls, PDF and sample reset', async ({ page }) => {
  await live(page); await fakeAudio(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/reports/extract', async (route) => { await gate; await route.fulfill({ json: report }); });
  await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('english');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Upload PDF / Photo Report', exact: true }).click();
  await (await picker).setFiles({ name: 'nisha.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nmock') });
  await expect(page.getByRole('button', { name: 'Reading report…' })).toBeDisabled(); release();
  await expect(page.getByRole('heading', { name: /Nisha Test/ })).toBeVisible();
  const asked = page.waitForRequest('**/api/voice/ask'); const spoken = page.waitForRequest('**/api/voice/tts');
  await page.locator('.chip').first().click();
  expect((await asked).postDataJSON().report.biomarkers[0].value).toBe(5.1);
  const tts = await spoken;
  expect(tts.postDataJSON().text).toContain('5.1'); expect(tts.headers()['x-gemini-api-key']).toBe('test-only-live-browser');
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /View \/ Download 1-Page Doctor PDF/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Nisha Test');
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download 1-Page Doctor PDF', exact: true }).click();
  expect((await downloaded).suggestedFilename()).toBe('labwise-doctor-summary.pdf');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Reset to sample report', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toBeVisible();
  await expect(page.locator('.spoken-text')).toHaveCount(0);
  const events = await page.evaluate(() => (window as unknown as { liveAudioEvents: string[] }).liveAudioEvents);
  expect(events.some((event) => event.startsWith('audio:blob:'))).toBe(true); expect(events).toContain('revoked'); expect(events).toContain('released');
});

test('live MediaRecorder → WAV STT → grounded question → real HTMLAudioElement', async ({ page, context }) => {
  await live(page); await context.grantPermissions(['microphone']);
  await page.addInitScript(() => {
    const audio = window.Audio; const played: string[] = [];
    Object.assign(window, { realAudioPlayed: played });
    window.Audio = class extends audio {
      constructor(src?: string) { super(src); this.addEventListener('playing', () => played.push(this.src)); }
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  await expect(page.getByRole('button', { name: 'Finish recording' })).toBeVisible();
  await page.waitForTimeout(900);
  const transcript = page.waitForRequest('**/api/voice/stt'); const asked = page.waitForRequest('**/api/voice/ask');
  await page.getByRole('button', { name: 'Finish recording' }).click();
  expect((await transcript).postDataBuffer()?.includes(Buffer.from('audio/wav'))).toBe(true);
  expect((await asked).postDataJSON()).toMatchObject({ question: 'HbA1c aur TSH', confidence: 0.95, language: 'hinglish' });
  await expect(page.locator('[data-highlighted="true"]')).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => (window as unknown as { realAudioPlayed: string[] }).realAudioPlayed.length)).toBeGreaterThan(0);
});

test('Live Mode falls back to Web Speech recognition when MediaRecorder is unavailable', async ({ page }) => {
  await live(page); await fakeAudio(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'MediaRecorder', { value: undefined });
    Object.defineProperty(window, 'SpeechRecognition', { value: class {
      onresult?: (event: unknown) => void;
      start() { setTimeout(() => this.onresult?.({ results: [{ isFinal: true, 0: { transcript: 'TSH', confidence: 0.9 } }] }), 10); }
      stop() {} abort() {}
    } });
  });
  let sttCalls = 0; page.on('request', (request) => { if (request.url().endsWith('/api/voice/stt')) sttCalls++; });
  await page.goto('/'); const asked = page.waitForRequest('**/api/voice/ask');
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  expect((await asked).postDataJSON().question).toBe('TSH');
  await expect(page.locator('.spoken-text')).toContainText('6.8'); expect(sttCalls).toBe(0);
});

for (const status of [429, 503]) {
  test(`live TTS HTTP ${status} falls back to browser voice with full disclaimer`, async ({ page }) => {
    await live(page); await fakeBrowserVoice(page);
    await page.route('**/api/voice/tts', (route) => route.fulfill({ status, json: { error: 'AI_UNAVAILABLE', message: 'Try later' } }));
    await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('hindi');
    await page.locator('.chip').first().click();
    await expect(page.getByText('बोल रहे हैं', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { browserVoiceCalls: string[] }).browserVoiceCalls[0])).toContain('डॉक्टर');
    await expect(page.locator('.answer-panel .disclaimer')).toContainText('डॉक्टर');
  });
}

test('silent live STT confirms without asking a question or showing marker claims', async ({ page, context }) => {
  await live(page); await fakeAudio(page); await context.grantPermissions(['microphone']);
  await page.route('**/api/voice/stt', (route) => route.fulfill({ json: { transcript: '', confidence: 0, needsConfirmation: true } }));
  let asks = 0; page.on('request', (request) => { if (request.url().endsWith('/api/voice/ask')) asks++; });
  await page.goto('/'); await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  await expect(page.getByRole('button', { name: 'Finish recording' })).toBeVisible();
  await page.waitForTimeout(900); await page.getByRole('button', { name: 'Finish recording' }).click();
  await expect(page.locator('.guardrail')).toBeVisible(); await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  expect(asks).toBe(0);
});

test('HTML audio playback rejection falls back to browser speech', async ({ page }) => {
  await live(page); await fakeBrowserVoice(page);
  await page.addInitScript(() => Object.defineProperty(window, 'Audio', { value: class {
    async play() { throw new Error('Autoplay blocked'); }
    pause() {} removeAttribute() {} load() {}
  } }));
  await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click(); await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { browserVoiceCalls: string[] }).browserVoiceCalls[0])).toContain('please consult your doctor');
});

test('late live TTS cannot play after language change, and zero-key demo never requests Gemini audio', async ({ page }) => {
  await live(page); await fakeAudio(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/voice/tts', async (route) => { await gate; await route.fulfill({ contentType: 'audio/wav', body: wav }).catch(() => {}); });
  await page.goto('/'); const pending = page.waitForRequest('**/api/voice/tts');
  await page.locator('.chip').first().click(); await pending;
  await page.getByLabel('Language', { exact: true }).selectOption('english'); release();
  await expect(page.locator('.spoken-text')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Remove tab key' }).click();
  await expect(page.locator('.mode-badge')).toContainText('Demo Mode');
  let ttsCalls = 0; page.on('request', (request) => { if (request.url().endsWith('/api/voice/tts')) ttsCalls++; });
  await page.locator('.chip').first().click(); await expect(page.locator('.spoken-text')).toBeVisible();
  expect(ttsCalls).toBe(0);
  const events = await page.evaluate(() => (window as unknown as { liveAudioEvents: string[] }).liveAudioEvents);
  expect(events.some((event) => event.startsWith('audio:blob:'))).toBe(false);
  expect(events.some((event) => event.startsWith('audio:/demo-audio/'))).toBe(true);
});
