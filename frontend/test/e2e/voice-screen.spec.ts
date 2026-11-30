import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!location.hash) history.replaceState(null, '', '#voice-demo'); }); });

// Real backend throughout; only browser voice APIs are faked where microphone/audio hardware is needed.
test('zero-key mobile screen, all localized chips, exact highlights and disclaimer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByText('Demo Mode', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toBeVisible();
  await expect(page.getByText('2 High', { exact: false })).toBeVisible();
  await expect(page.getByText('3 Review', { exact: false })).toBeVisible();
  await expect(page.getByText('2 In range', { exact: false })).toBeVisible();
  const expected = [['hba1c', 'tsh', 'fasting-glucose'], ['vitamin-d', 'ldl'], ['hemoglobin', 'creatinine'], ['hba1c', 'tsh', 'fasting-glucose', 'vitamin-d', 'ldl']];
  for (const language of ['hinglish', 'hindi', 'english']) {
    await page.getByLabel('Language', { exact: true }).selectOption(language);
    for (let index = 0; index < 4; index += 1) {
      await page.locator('.chip').nth(index).click();
      await expect(page.locator('.spoken-text')).toBeVisible();
      await expect(page.locator('[data-highlighted="true"]')).toHaveCount(expected[index]!.length);
      expect(await page.locator('[data-highlighted="true"]').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-marker-id')))).toEqual(expected[index]);
      await expect(page.locator('.jargon dt').first()).toBeVisible();
      await expect(page.locator('.answer-panel .disclaimer')).toContainText(language === 'hindi' ? 'डॉक्टर' : 'doctor');
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const targets = await page.locator('button, select').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
  expect(targets.every((height) => height >= 48)).toBe(true);
  expect(errors).toEqual([]);
});

test('no-key upload banner, session key switching, and clean live extraction errors', async ({ page }) => {
  await page.route('**/api/reports/extract', (route) => route.fulfill({ status: 503, json: { error: 'AI_UNAVAILABLE', message: 'Live AI is temporarily unavailable. Please try again.' } }));
  await page.goto('/');
  await page.getByRole('button', { name: '+ Upload PDF / Photo Report', exact: true }).click();
  await expect(page.getByText('API key not set', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Enter API Key' }).click();
  await page.getByLabel('GEMINI_API_KEY').fill('test-only-browser-key');
  const checked = page.waitForRequest((request) => request.url().endsWith('/api/config') && request.headers()['x-gemini-api-key'] === 'test-only-browser-key');
  await page.getByRole('button', { name: 'Save & check mode' }).click();
  await checked;
  await expect(page.getByText('Live AI', { exact: false }).first()).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('labwise.gemini-api-key'))).toBe('test-only-browser-key');
  expect(await page.evaluate(() => localStorage.getItem('labwise.gemini-api-key'))).toBeNull();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Upload PDF / Photo Report', exact: true }).click();
  await (await picker).setFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nplaceholder') });
  await expect(page.getByRole('alert')).toContainText('Live AI is temporarily unavailable');
  await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toBeVisible();
  await page.reload();
  await expect(page.locator('.mode-badge')).toContainText('Live AI');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Remove tab key' }).click();
  await expect(page.locator('.mode-badge')).toContainText('Demo Mode');
  expect(await page.evaluate(() => sessionStorage.getItem('labwise.gemini-api-key'))).toBeNull();
});

test('unavailable microphone uses confirmation, never stale biomarker claims', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined });
  });
  await page.goto('/');
  await page.locator('.chip').first().click();
  await expect(page.locator('[data-highlighted="true"]')).toHaveCount(3);
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  await expect(page.locator('.guardrail')).toBeVisible();
  await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  await expect(page.locator('.chip')).toHaveCount(4);
  await page.locator('.chip').nth(2).click();
  await expect(page.locator('[data-highlighted="true"]')).toHaveCount(2);
  await expect(page.locator('.guardrail')).toHaveCount(0);
});

test('a final transcript with the browser confidence sentinel still answers the matched demo question', async ({ page }) => {
  // Chrome can report confidence 0 for a perfectly good final transcript. It must not be
  // forwarded as measured low confidence, or the spoken demo flow collapses to confirmation.
  await page.addInitScript(() => {
    class Recognition {
      lang = ''; continuous = false; interimResults = false;
      onresult?: (event: unknown) => void;
      start() { setTimeout(() => this.onresult?.({ results: [{ isFinal: true, 0: { transcript: 'क्या मेरा हीमोग्लोबिन और किडनी नॉर्मल है', confidence: 0 } }] }), 20); }
      stop() {} abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition });
  });
  await page.goto('/');
  const request = page.waitForRequest((request) => request.url().endsWith('/api/voice/ask'));
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  const body = (await request).postDataJSON();
  expect(body).toMatchObject({ question: 'क्या मेरा हीमोग्लोबिन और किडनी नॉर्मल है', language: 'hinglish' });
  expect(body).not.toHaveProperty('confidence');
  await expect(page.locator('.spoken-text')).toContainText('13.8 g/dL');
  await expect(page.locator('.spoken-text')).toContainText('0.9 mg/dL');
  await expect(page.locator('[data-marker-id="hemoglobin"]')).toHaveAttribute('data-highlighted', 'true');
  await expect(page.locator('[data-marker-id="creatinine"]')).toHaveAttribute('data-highlighted', 'true');
  await expect(page.locator('.guardrail')).toHaveCount(0);
  await expect(page.locator('.heard')).toContainText('क्या मेरा हीमोग्लोबिन और किडनी नॉर्मल है');
});

test('recognized unmatched speech and low confidence go through the backend guardrail', async ({ page }) => {
  await page.addInitScript(() => {
    class Recognition {
      lang = ''; continuous = false; interimResults = false;
      onresult?: (event: unknown) => void;
      start() { setTimeout(() => this.onresult?.({ results: [{ isFinal: true, 0: { transcript: 'random weather question', confidence: 0.3 } }] }), 20); }
      stop() {} abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition });
  });
  await page.goto('/');
  const request = page.waitForRequest((request) => request.url().endsWith('/api/voice/ask'));
  await page.getByRole('button', { name: /Boliye — ask by voice/ }).click();
  expect((await request).postDataJSON()).toMatchObject({ question: 'random weather question', confidence: 0.3, language: 'hinglish' });
  await expect(page.locator('.guardrail')).toBeVisible();
  await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  await expect(page.locator('.spoken-text')).not.toContainText('7.4');
});

test('browser fallback uses preferred Indian voice, pause, resume, replay and cancels on locale changes', async ({ page }) => {
  await page.route('**/demo-audio/*.m4a', (route) => route.abort());
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { speechCalls: calls });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { text: string; constructor(text: string) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      speaking: true,
      getVoices: () => [{ name: 'Hindi', lang: 'hi-IN' }, { name: 'Indian English', lang: 'en-IN' }],
      speak: (speech: { text: string; voice: { lang: string }; onstart(): void }) => { calls.push(`speak:${speech.voice.lang}:${speech.text}`); setTimeout(() => speech.onstart?.(), 0); },
      cancel: () => calls.push('cancel'), pause: () => calls.push('pause'), resume: () => calls.push('resume'),
    } });
  });
  await page.goto('/');
  await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  const calls = await page.evaluate(() => (window as unknown as { speechCalls: string[] }).speechCalls);
  expect(calls.some((call) => call.startsWith('speak:en-IN:') && call.includes('please consult your doctor'))).toBe(true);
  expect(calls).toContain('pause'); expect(calls).toContain('resume');
  await page.getByLabel('Language', { exact: true }).selectOption('hindi');
  await expect(page.locator('.spoken-text')).toHaveCount(0);
  await page.locator('.chip').first().click();
  await expect(page.getByText('बोल रहे हैं', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { speechCalls: string[] }).speechCalls.some((call) => call.startsWith('speak:hi-IN:')))).toBe(true);
});

test('doctor modal includes seven readings and downloads a real PDF', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.getByRole('button', { name: /View \/ Download 1-Page Doctor PDF/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.summary-reading')).toHaveCount(7);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download 1-Page Doctor PDF', exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('labwise-doctor-summary.pdf');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /View \/ Download 1-Page Doctor PDF/ })).toBeFocused();
});

test('PWA manifest and shell cache install without persisting API responses', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');
  const manifest = await (await page.request.get('/manifest.json')).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512']);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.locator('.chip').first().click();
  await expect(page.locator('.spoken-text')).toBeVisible();
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    return (await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((request) => request.url)))).flat();
  });
  expect(cached.some((url) => url.endsWith('/index.html'))).toBe(true);
  expect(cached.some((url) => url.includes('/api/') || url.includes('doctor-summary') || url.includes('gemini-api-key'))).toBe(false);
});
