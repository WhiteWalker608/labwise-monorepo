import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!location.hash) history.replaceState(null, '', '#voice-demo'); }); });

declare global {
  interface Window {
    captionPlayers: HTMLAudioElement[];
    captionSpeech?: SpeechSynthesisUtterance;
    captionSpeechCalls: string[];
    captionScroll: ScrollIntoViewOptions[];
  }
}

async function observeAudio(page: Page) {
  await page.addInitScript(() => {
    window.captionPlayers = [];
    const Audio = window.Audio;
    window.Audio = class extends Audio { constructor(src?: string) { super(src); window.captionPlayers.push(this); } };
    const scroll = Element.prototype.scrollIntoView;
    window.captionScroll = [];
    Element.prototype.scrollIntoView = function(options) {
      if (options && typeof options === 'object') window.captionScroll.push(options);
      scroll.call(this, options);
    };
  });
}

async function fallbackVoice(page: Page, boundaries: boolean) {
  await page.route('**/demo-audio/*.m4a', (route) => route.abort());
  await page.addInitScript(({ boundaries }) => {
    window.captionSpeechCalls = [];
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      speaking: true, getVoices: () => [{ lang: 'en-IN' }, { lang: 'hi-IN' }],
      speak: (speech: SpeechSynthesisUtterance) => {
        window.captionSpeech = speech; window.captionSpeechCalls.push(speech.text);
        speech.onstart?.(new Event('start') as SpeechSynthesisEvent);
        if (boundaries) speech.onboundary?.({ charIndex: speech.text.indexOf('HbA1c') } as SpeechSynthesisEvent);
      }, cancel() {}, pause() {}, resume() {},
    } });
  }, { boundaries });
}

test('zero-key bundled AAC plays with large auto-scrolled captions, seek/pause/replay and persistent transcript', async ({ page }, testInfo) => {
  await observeAudio(page);
  const calls: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/api/voice/tts')) calls.push(request.url()); });
  await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect(page.getByRole('heading', { name: 'Live captions', exact: true })).toBeVisible();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.captionPlayers.at(-1)?.currentTime ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.captionPlayers.at(-1)?.src)).toContain('/demo-audio/english-sugar-thyroid-');
  await expect.poll(() => page.locator('.answer-panel').evaluate((node) => {
    const headerBottom = document.querySelector('.header-bar')!.getBoundingClientRect().bottom;
    return Math.abs(node.getBoundingClientRect().top - headerBottom - 16);
  })).toBeLessThan(3);
  expect(await page.evaluate(() => window.captionScroll.at(-1)?.behavior)).toBe('auto');
  const style = await page.locator('.spoken-text').evaluate((node) => { const s = getComputedStyle(node); return [parseFloat(s.fontSize), parseFloat(s.lineHeight)]; });
  expect(style[0]).toBeGreaterThanOrEqual(22); expect(style[1]!).toBeGreaterThanOrEqual(style[0]! * 1.5);
  const fullText = await page.locator('.spoken-text').innerText();
  await page.evaluate(() => { const player = window.captionPlayers.at(-1)!; player.currentTime = player.duration * .5; player.dispatchEvent(new Event('timeupdate')); });
  await expect.poll(() => page.locator('.caption-word.current').getAttribute('data-word-index').then(Number)).toBeGreaterThan(5);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = await page.locator('.caption-word.current').getAttribute('data-word-index');
  await page.waitForTimeout(300);
  expect(await page.locator('.caption-word.current').getAttribute('data-word-index')).toBe(paused);
  await page.screenshot({ path: testInfo.outputPath('live-captions-mobile.png') });
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await page.evaluate(() => { const player = window.captionPlayers.at(-1)!; player.currentTime = player.duration; player.dispatchEvent(new Event('ended')); });
  await expect(page.locator('.caption-word.current')).toHaveCount(0);
  await expect(page.locator('.caption-word.spoken')).toHaveCount(await page.locator('.caption-word').count());
  expect(await page.locator('.spoken-text').innerText()).toBe(fullText);
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await expect.poll(() => page.locator('.caption-word.current').getAttribute('data-word-index').then(Number)).toBeLessThan(3);
  expect(calls).toEqual([]);
});

test('all three locales play matching public clips and local mic guardrail uses its warm recording', async ({ page }) => {
  await observeAudio(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined });
  });
  await page.goto('/');
  for (const language of ['hinglish', 'hindi', 'english']) {
    await page.getByLabel('Language', { exact: true }).selectOption(language);
    await page.locator('.chip').nth(1).click();
    await expect.poll(() => page.evaluate(() => window.captionPlayers.at(-1)?.currentTime ?? 0)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.captionPlayers.at(-1)?.src)).toContain(`/demo-audio/${language}-vitamin-cholesterol-`);
    await page.getByRole('button', { name: language === 'hindi' ? /बोलिए — ask by voice/ : /Boliye — ask by voice/ }).click();
    await expect(page.locator('.guardrail')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.captionPlayers.at(-1)?.src ?? '')).toContain(`/demo-audio/${language}-confirmation-`);
    await expect(page.locator('[data-marker-id]')).toHaveCount(0);
  }
});

test('browser fallback uses speech boundary offsets for highlighted words', async ({ page }) => {
  await fallbackVoice(page, true);
  await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect(page.locator('.caption-word.current')).toContainText('HbA1c');
  await page.evaluate(() => {
    const speech = window.captionSpeech!;
    speech.onboundary?.({ charIndex: speech.text.indexOf('TSH') } as SpeechSynthesisEvent);
  });
  await expect(page.locator('.caption-word.current')).toContainText('TSH');
  await page.evaluate(() => window.captionSpeech!.onend?.(new Event('end') as SpeechSynthesisEvent));
  await expect(page.locator('.caption-word.current')).toHaveCount(0);
  await expect(page.locator('.spoken-text')).toContainText('please consult your doctor');
});

test('browser speech without boundaries uses an estimated clock that freezes on pause and resets on language change', async ({ page }) => {
  await fallbackVoice(page, false);
  await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect.poll(() => page.locator('.caption-word.current').getAttribute('data-word-index').then(Number)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const word = await page.locator('.caption-word.current').getAttribute('data-word-index');
  await page.waitForTimeout(400);
  expect(await page.locator('.caption-word.current').getAttribute('data-word-index')).toBe(word);
  await page.getByLabel('Language', { exact: true }).selectOption('hindi');
  await expect(page.locator('.caption-word')).toHaveCount(0);
});

test('normal motion scrolls smoothly; autoplay denial waits for Play instead of substituting browser voice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeAudio(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Audio', { value: class {
      duration = 10; currentTime = 0; onplaying?: () => void;
      private first = true;
      async play() {
        if (this.first) { this.first = false; throw new DOMException('Blocked', 'NotAllowedError'); }
        this.onplaying?.();
      }
      pause() {} removeAttribute() {} load() {}
    } });
    window.captionSpeechCalls = [];
    Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak() { window.captionSpeechCalls.push('unwanted fallback'); } } });
  });
  await page.goto('/'); await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect(page.getByRole('button', { name: 'Play answer', exact: true })).toBeEnabled();
  await expect.poll(() => page.evaluate(() => window.captionScroll.at(-1)?.behavior)).toBe('smooth');
  await page.getByRole('button', { name: 'Play answer', exact: true }).click();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.captionSpeechCalls)).toEqual([]);
});

test('public audio serves correct MIME/byte ranges, is cached, and missing clips return 404', async ({ page }) => {
  await page.goto('/');
  const manifest = await (await page.request.get('/demo-audio/manifest.json')).json();
  expect(manifest).toHaveLength(18);
  const response = await page.request.get(manifest[0].audioUrl);
  expect(response.status()).toBe(200); expect(response.headers()['content-type']).toBe('audio/mp4');
  expect((await response.body()).subarray(4, 8).toString()).toBe('ftyp');
  const range = await page.request.get(manifest[0].audioUrl, { headers: { Range: 'bytes=0-31' } });
  expect(range.status()).toBe(206); expect((await range.body()).length).toBe(32);
  expect((await page.request.get('/demo-audio/missing.m4a')).status()).toBe(404);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((request) => request.url)))).flat());
  expect(cached.filter((url) => url.endsWith('.m4a'))).toHaveLength(18);
  expect(cached.some((url) => url.includes('/api/'))).toBe(false);
});
