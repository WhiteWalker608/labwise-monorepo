import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captionWords, wordAtBoundary, wordAtProgress } from '../src/captions.ts';
import { demoConfirmation } from '../src/demoAudio.ts';

test('captions preserve Hindi combining marks, lab readings and UTF-16 boundary offsets', () => {
  const text = 'आपकी रिपोर्ट में HbA1c: 7.4 %; डॉक्टर से मिलें।';
  const words = captionWords(text);
  assert.equal(words.map((word) => word.text).join(' '), text);
  assert.equal(wordAtBoundary(text, text.indexOf('HbA1c')), 3);
  assert.equal(wordAtBoundary(text, text.indexOf('डॉक्टर')), 6);
  assert.equal(wordAtBoundary(text, -1), -1);
  assert.equal(wordAtBoundary(text, text.length), words.length);
});

test('audio progress drives monotonic estimated words; seeking backwards and end are supported', () => {
  const text = 'One two three four five six';
  const indices = [0, 2, 4, 6, 8, 10].map((time) => wordAtProgress(text, time, 10));
  assert.equal(indices[0], 0); assert.equal(indices.at(-1), captionWords(text).length);
  assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
  assert.ok(wordAtProgress(text, 2, 10) < wordAtProgress(text, 8, 10));
  assert.equal(wordAtProgress(text, 0, NaN), -1);
  assert.equal(wordAtProgress('', 2, 10), -1);
});

test('local microphone guardrails have warm clips with the same spoken doctor disclaimer', () => {
  for (const language of ['english', 'hinglish', 'hindi'] as const) {
    const clip = demoConfirmation(language)!;
    assert.equal(clip.intent, 'confirmation'); assert.equal(clip.language, language);
    assert.match(clip.audioUrl, /confirmation.*\.m4a$/);
    assert.match(clip.spokenText, language === 'hindi' ? /डॉक्टर/ : /doctor/);
  }
});
