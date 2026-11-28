import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!location.hash) history.replaceState(null, '', '#voice-demo'); }); });

test('Live Mode records real MediaRecorder WAV, stops the mic, and handles STT failure', async ({ page, context }) => {
  await page.route('**/api/voice/stt', (route) => route.fulfill({ status: 503, json: { error: 'AI_UNAVAILABLE', message: 'Live AI is temporarily unavailable. Please try again.' } }));
  await page.route('**/api/voice/tts', (route) => route.fulfill({ status: 429, json: { error: 'AI_RATE_LIMITED', message: 'Rate limited' } }));
  await context.grantPermissions(['microphone']);
  await page.addInitScript(() => {
    sessionStorage.setItem('labwise.gemini-api-key', 'test-only-recorder-key');
    const observations = { bytes: 0, tracks: [] as MediaStreamTrack[] };
    Object.assign(window, { recordingObservations: observations });
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      observations.tracks = stream.getTracks();
      return stream;
    };
    const fetch = window.fetch.bind(window);
    window.fetch = (url, init) => {
      if (String(url).endsWith('/api/voice/stt') && init?.body instanceof FormData) {
        observations.bytes = (init.body.get('audio') as Blob).size;
      }
      return fetch(url, init);
    };
  });
  await page.goto('/');
  await expect(page.locator('.mode-badge')).toContainText('Live AI');
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  await expect(page.getByRole('button', { name: 'Finish recording' })).toBeVisible();
  // Capture >600ms of Chromium's synthetic audio to exercise the actual MediaRecorder, not hardware.
  await page.waitForTimeout(900);
  const upload = page.waitForRequest((request) => request.url().endsWith('/api/voice/stt'));
  await page.getByRole('button', { name: 'Finish recording' }).click();
  const request = await upload;
  expect(request.headers()['x-gemini-api-key']).toBe('test-only-recorder-key');
  expect(request.headers()['content-type']).toContain('multipart/form-data');
  expect(request.postDataBuffer()?.includes(Buffer.from('audio/wav'))).toBe(true);
  const recording = await page.evaluate(() => {
    const observed = (window as unknown as { recordingObservations: { bytes: number; tracks: MediaStreamTrack[] } }).recordingObservations;
    return { bytes: observed.bytes, stopped: observed.tracks.every((track) => track.readyState === 'ended') };
  });
  expect(recording.bytes).toBeGreaterThan(800);
  expect(recording.stopped).toBe(true);
  await expect(page.locator('.guardrail')).toBeVisible();
  await expect(page.getByRole('alert').first()).toContainText('Live AI is temporarily unavailable');
  await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Boliye — ask by voice/ })).toHaveAttribute('aria-pressed', 'false');
});

test('silent recognition and a late answer after language change never claim stale values', async ({ page }) => {
  await page.addInitScript(() => {
    class SilentRecognition {
      onend?: () => void;
      start() { setTimeout(() => this.onend?.(), 10); }
      stop() {} abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: SilentRecognition });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  await expect(page.locator('.guardrail')).toBeVisible();
  await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/voice/ask', async (route) => {
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  const pending = page.waitForRequest('**/api/voice/ask');
  await page.locator('.chip').first().click();
  await pending;
  await page.getByLabel('Language', { exact: true }).selectOption('hindi');
  release();
  await page.waitForResponse('**/api/voice/ask');
  await expect(page.locator('.spoken-text')).toHaveCount(0);
  await expect(page.locator('[data-highlighted="true"]')).toHaveCount(0);
});

test('unavailable bundled audio and speech synthesis keep the full answer and visible disclaimer', async ({ page }) => {
  await page.route('**/demo-audio/*.m4a', (route) => route.abort());
  await page.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }));
  await page.goto('/');
  await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect(page.getByText('Audio is unavailable. The full answer is below.')).toBeVisible();
  await expect(page.locator('.spoken-text')).toContainText('7.4');
  await expect(page.locator('.answer-panel .disclaimer')).toContainText('consult your doctor');
  await expect(page.locator('[data-highlighted="true"]')).toHaveCount(3);
});

test('backend connection errors are recoverable and never invent a report', async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Cannot reach Labwise');
  await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toHaveCount(0);
  await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  await page.unroute('**/api/**');
  await page.getByRole('button', { name: 'Retry connection' }).click();
  await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toBeVisible();
  await expect(page.locator('.mode-badge')).toContainText('Demo Mode');
});

test('mobile and desktop layouts have no horizontal overflow and retain 48px controls', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect(page.locator('[data-highlighted="true"]')).toHaveCount(3);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const sizes = await page.locator('button, select').evaluateAll((elements) => elements.map((element) => {
      const bounds = element.getBoundingClientRect(); return { width: bounds.width, height: bounds.height };
    }));
    expect(sizes.every((size) => size.width >= 48 && size.height >= 48)).toBe(true);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath('mobile-390.png'), fullPage: true });
  }
});
