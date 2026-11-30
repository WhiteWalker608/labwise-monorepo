#!/usr/bin/env node
/**
 * Pre-flight check for the spoken Demo Mode flow used in the demo video.
 *
 * Runs the real app in the browser (default: the Docker stack on :3000) and fakes only
 * the browser microphone. Chrome's Web Speech implementation can return confidence 0
 * for a perfectly good final transcript; these checks reproduce that sentinel and fail
 * if it collapses into the confirmation guardrail.
 *
 * Read-only: it asks the fixed demo questions and never changes the household.
 *
 * Usage (Playwright is a frontend dev dependency):
 *   cd frontend
 *   node scripts/verify-spoken-demo.mjs [http://localhost:3000]
 */
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/+$/, '');
const questions = {
  hinglish: [
    'Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai?',
    'Vitamin D aur cholesterol ke baare mein batao',
    'Kya mera hemoglobin aur kidney normal hai?',
    'Doctor se kya sawaal poochne chahiye?',
  ],
  hindi: [
    'मेरी शुगर और थायरॉइड रिपोर्ट कैसी है? क्या चिंता की बात है?',
    'विटामिन डी और कोलेस्ट्रॉल के बारे में बताओ',
    'क्या मेरा हीमोग्लोबिन और किडनी सामान्य है?',
    'डॉक्टर से क्या सवाल पूछने चाहिए?',
  ],
  english: [
    'How are my sugar and thyroid results? Should I be concerned?',
    'Tell me about vitamin D and cholesterol',
    'Are my hemoglobin and kidney results normal?',
    'What questions should I ask my doctor?',
  ],
};
// Spoken answers intentionally name the report readings; counts are the highlighted cards.
const expected = [
  { markers: 3, readings: ['7.4', '138', '6.8'] },
  { markers: 2, readings: ['16', '142'] },
  { markers: 2, readings: ['13.8', '0.9'] },
  { markers: 5, readings: [] },
];

const fakeRecognition = (transcript) => `
  class FakeRecognition {
    constructor() { this.lang = ''; this.continuous = false; this.interimResults = false; }
    start() {
      setTimeout(() => {
        const result = { isFinal: true, 0: { transcript: ${JSON.stringify(transcript)}, confidence: 0 } };
        result[0].length = 1;
        this.onresult?.({ results: [result] });
      }, 120);
    }
    stop() {}
    abort() {}
  }
  Object.defineProperty(window, 'SpeechRecognition', { value: FakeRecognition });
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition });
`;

const failures = [];
const note = (ok, label, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures.push(label);
};

/** Opens the isolated voice demo, selects a language, speaks, and returns the rendered answer. */
async function speak(browser, { language, transcript, route = '#voice-demo', viaAsk = false }) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript({ content: fakeRecognition(transcript) });
  if (viaAsk) {
    await page.goto(base);
    await page.getByRole('button', { name: 'Ask Labwise' }).click();
  } else {
    await page.goto(`${base}/${route}`);
  }
  await page.getByRole('heading', { name: /Rajesh Sharma/ }).waitFor({ timeout: 20_000 });
  if (language) await page.getByLabel('Language', { exact: true }).selectOption(language);
  await page.locator('.mode-badge').filter({ hasText: 'Demo Mode' }).waitFor({ timeout: 10_000 });
  const audio = page.waitForResponse((response) => response.url().includes('/demo-audio/') && response.ok(), { timeout: 6_000 }).catch(() => null);
  await page.locator('.mic').click();
  await page.locator('.spoken-text').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(400);
  const result = {
    text: await page.locator('.spoken-text').innerText(),
    heard: await page.locator('.heard').innerText(),
    guardrails: await page.locator('.guardrail').count(),
    markers: await page.locator('[data-highlighted="true"]').count(),
    audio: Boolean(await audio),
    pageErrors,
  };
  await page.close();
  return result;
}

const browser = await chromium.launch();
try {
  for (const [language, list] of Object.entries(questions)) {
    for (const [index, question] of list.entries()) {
      const want = expected[index];
      const answer = await speak(browser, { language, transcript: question });
      const readingsOk = want.readings.every((reading) => answer.text.includes(reading));
      note(answer.guardrails === 0 && answer.markers === want.markers && readingsOk && answer.audio,
        `${language} chip ${index + 1}: answered with report readings + demo audio`,
        `guard=${answer.guardrails} markers=${answer.markers}/${want.markers} audio=${answer.audio}`);
      assert.equal(answer.heard, `“${question}”`);
      assert.deepEqual(answer.pageErrors, []);
    }
  }

  // Hindi speech is often transcribed into Devanagari even when the UI language is Hinglish.
  {
    const transcript = 'क्या मेरा हीमोग्लोबिन और किडनी नॉर्मल है';
    const answer = await speak(browser, { language: 'hinglish', transcript });
    note(answer.guardrails === 0 && answer.markers === 2 && answer.text.includes('13.8'),
      'natural Hindi wording with confidence 0 still answers', `markers=${answer.markers}`);
  }

  // The safety guardrail must remain: an unmatched question never claims readings.
  {
    const answer = await speak(browser, { language: 'english', transcript: 'weather tomorrow in delhi' });
    note(answer.guardrails === 1 && answer.markers === 0, 'unmatched speech keeps the confirmation guardrail',
      `guard=${answer.guardrails} markers=${answer.markers}`);
  }

  // The path recorded in the demo: Overview -> Ask -> speak.
  {
    const transcript = questions.hindi[0];
    const answer = await speak(browser, { language: 'hindi', transcript, viaAsk: true });
    note(answer.guardrails === 0 && answer.markers === 3 && answer.text.includes('7.4'),
      'Overview -> Ask -> speak -> spoken reply', `markers=${answer.markers}`);
  }
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\n${failures.length} spoken demo check(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\nAll spoken Demo Mode checks passed against', base);
}
