import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import manifest from '../src/demoAudioManifest.json' with { type: 'json' };
import { answerDemo, quickTapChips, sampleReport } from '../src/demoData.js';
import type { Language } from '../src/contracts.js';

const publicPath = (path: string) => new URL(`../../frontend/public${path}`, import.meta.url);

test('all 18 canonical demo responses have exact-text, locale-matched bundled audio', () => {
  assert.equal(manifest.length, 18);
  assert.equal(new Set(manifest.map((clip) => clip.audioUrl)).size, 18);
  for (const language of ['hinglish', 'hindi', 'english'] as Language[]) {
    for (const question of ['', ...quickTapChips(language), 'overall']) {
      const answer = answerDemo(sampleReport, question, language);
      const clip = manifest.find((clip) => clip.language === language && clip.intent === (answer.intent ?? 'confirmation'))!;
      assert.ok(clip); assert.equal(answer.audioUrl, clip.audioUrl); assert.equal(answer.spokenText, clip.spokenText);
      assert.ok(answer.spokenText.endsWith(answer.disclaimer));
      const hash = createHash('sha256').update(`${language}\n${answer.spokenText}`).digest('hex').slice(0, 16);
      assert.ok(clip.key.endsWith(hash));
    }
  }
});

test('public AAC assets and frontend confirmation manifest match backend byte-for-byte', () => {
  const frontendManifest = JSON.parse(readFileSync(publicPath('/demo-audio/manifest.json'), 'utf8'));
  assert.deepEqual(frontendManifest, manifest);
  let bytes = 0;
  for (const clip of manifest) {
    assert.match(clip.audioUrl, /^\/demo-audio\/[a-z0-9-]+\.m4a$/);
    const audio = readFileSync(publicPath(clip.audioUrl));
    assert.equal(audio.toString('ascii', 4, 8), 'ftyp');
    assert.equal(createHash('sha256').update(audio).digest('hex'), clip.sha256);
    assert.equal(audio.length, clip.bytes); assert.ok(audio.length < 200_000);
    assert.ok(clip.duration > 0 && clip.duration < 25); bytes += audio.length;
  }
  assert.ok(bytes < 2_000_000, 'all eighteen clips fit under two megabytes');
});

test('changed values, units or counts never reuse a stale sample reading recording', () => {
  const changed = structuredClone(sampleReport);
  changed.biomarkers[0]!.value = 5.1;
  assert.equal(answerDemo(changed, 'sugar', 'english').audioUrl, undefined);
  changed.biomarkers[1]!.status = 'green';
  assert.equal(answerDemo(changed, 'overall', 'hindi').audioUrl, undefined);
  const changedUnit = structuredClone(sampleReport); changedUnit.biomarkers[0]!.unit = 'different';
  assert.equal(answerDemo(changedUnit, 'sugar', 'hinglish').audioUrl, undefined);
  // Generic doctor/confirmation text contains no readings and remains safe to reuse.
  assert.ok(answerDemo(changed, 'doctor', 'english').audioUrl);
  assert.ok(answerDemo(changed, '', 'hindi').audioUrl);
});
