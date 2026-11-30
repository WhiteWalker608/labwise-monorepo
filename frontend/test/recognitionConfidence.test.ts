import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recognitionConfidence } from '../src/recognitionConfidence.ts';

test('zero and unusable browser confidences are unavailable, not silence', () => {
  // Chrome/WebKit can leave confidence at its numeric default even for a final transcript.
  for (const value of [0, -0, -0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY,
    undefined, null, '0.9', true, {}, []]) {
    assert.equal(recognitionConfidence(value), undefined, String(value));
  }
});

test('real confidence scores are preserved, including low scores that need confirmation', () => {
  for (const value of [0.01, 0.3, 0.59, 0.6, 0.9, 1]) {
    assert.equal(recognitionConfidence(value), value, String(value));
  }
});
