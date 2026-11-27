/**
 * Generation only: never run during npm build, Docker startup, or ordinary tests.
 * Node 22 + backend npm ci + ffmpeg/ffprobe required. From repository root:
 * node --import ./backend/node_modules/tsx/dist/loader.mjs scripts/generate-demo-audio.mts --list
 * node --import ./backend/node_modules/tsx/dist/loader.mjs scripts/generate-demo-audio.mts --output /tmp/labwise-demo-audio
 * Add --verify-existing to audit the saved manifest without reading any .env/calling Gemini.
 * Resume validates exact text, file hash, size and AAC duration before skipping a clip.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, unlink, stat, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { answerDemo, quickTapChips, sampleReport } from '../backend/src/demoData.js';
import { synthesizeSpeech } from '../backend/src/speech.js';
import { wavInfo } from '../backend/src/wav.js';
import { ApiError, type Language } from '../backend/src/contracts.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entries = (['hinglish', 'hindi', 'english'] as Language[]).flatMap((language) =>
  ['', ...quickTapChips(language), 'overall'].map((question) => {
    const answer = answerDemo(sampleReport, question, language);
    const intent = answer.intent ?? 'confirmation';
    const fingerprint = createHash('sha256').update(`${language}\n${answer.spokenText}`).digest('hex').slice(0, 16);
    return { key: `${language}-${intent}-${fingerprint}`, language, intent, spokenText: answer.spokenText };
  }));
type Entry = typeof entries[number];
type Clip = Entry & { audioUrl: string; duration: number; bytes: number; sha256: string };
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function probe(path: string): number {
  const result = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name', '-of', 'json', path], { encoding: 'utf8' }));
  const duration = Number(result.format?.duration);
  if (result.streams?.[0]?.codec_name !== 'aac' || !Number.isFinite(duration) || duration <= 0 || duration > 25) throw new Error('INVALID_AAC');
  return duration;
}

async function main() {
  if (process.argv.includes('--list')) { console.log(JSON.stringify(entries, null, 2)); return; }
  const index = process.argv.indexOf('--output');
  if (index < 0 || !process.argv[index + 1]) throw new Error('OUTPUT_REQUIRED');
  const output = resolve(process.argv[index + 1]!);
  if (output === root || output.startsWith(`${root}/`)) throw new Error('USE_EXTERNAL_OUTPUT_FOR_REVIEW');
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
  await mkdir(output, { recursive: true });
  const manifestPath = join(output, 'manifest.json');
  const saved: Clip[] = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : [];
  if (!Array.isArray(saved) || new Set(saved.map((entry) => entry.key)).size !== saved.length) throw new Error('INVALID_MANIFEST');
  const manifest: Clip[] = [];
  for (const entry of entries) {
    const previous = saved.find((item) => item.key === entry.key);
    const file = join(output, `${entry.key}.m4a`);
    if (!previous) {
      if (existsSync(file)) throw new Error('UNVERIFIED_ORPHAN_AUDIO');
      continue;
    }
    const bytes = await readFile(file);
    if (previous.spokenText !== entry.spokenText || previous.language !== entry.language || previous.intent !== entry.intent
      || previous.audioUrl !== `/demo-audio/${entry.key}.m4a` || previous.sha256 !== hash(bytes)
      || previous.bytes !== bytes.length || bytes.length > 200_000 || Math.abs(probe(file) - previous.duration) > 0.01) throw new Error('EXISTING_AUDIO_MISMATCH');
    manifest.push(previous);
    console.log(`Verified/skipping ${entry.language}/${entry.intent}`);
  }
  if (saved.length !== manifest.length) throw new Error('MANIFEST_HAS_STALE_ENTRIES');
  const missing = entries.filter((entry) => !manifest.some((clip) => clip.key === entry.key));
  console.log(`Resume: ${manifest.length} verified, ${missing.length} remaining`);
  if (process.argv.includes('--verify-existing')) return;
  if (missing.length) {
    await unlink(join(output, 'COMPLETE')).catch(() => {});
    // Key read only here, in memory: never copied, logged, exported, or passed to ffmpeg.
    const env = parseEnv(await readFile(resolve(root, '../labwise-backend/.env'), 'utf8'));
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new Error('GENERATION_KEY_NOT_SET');
    if (env.TTS_MODEL?.trim() && !process.env.TTS_MODEL) process.env.TTS_MODEL = env.TTS_MODEL.trim();
    if (env.TTS_VOICE?.trim() && !process.env.TTS_VOICE) process.env.TTS_VOICE = env.TTS_VOICE.trim();
    let lastRequestFinished = 0;
    for (const entry of missing) {
      await wait(Math.max(0, 8000 - (Date.now() - lastRequestFinished)));
      console.log(`Generating ${manifest.length + 1}/${entries.length}: ${entry.language}/${entry.intent}`);
      let speech;
      try { speech = await synthesizeSpeech(entry.spokenText, apiKey, { retryTransient: false }); }
      catch (error) {
        if (!(error instanceof ApiError) || error.statusCode !== 429) throw error;
        console.log('HTTP 429 AI_RATE_LIMITED: waiting 65 seconds before the single allowed retry.');
        await wait(65_000);
        try { speech = await synthesizeSpeech(entry.spokenText, apiKey, { retryTransient: false }); }
        catch (retryError) {
          if (retryError instanceof ApiError && retryError.statusCode === 429) {
            throw new ApiError(429, 'AI_RATE_LIMITED_AFTER_65S', 'Rate limit persists after the allowed backoff; quota type is unconfirmed');
          }
          throw retryError;
        }
      }
      lastRequestFinished = Date.now();
      const info = wavInfo(speech.bytes);
      if (!info || info.seconds >= 25) throw new Error('INVALID_GENERATED_DURATION');
      const temporary = join(output, `${entry.key}.wav`);
      const filename = `${entry.key}.m4a`;
      const destination = join(output, filename);
      await writeFile(temporary, speech.bytes);
      try {
        execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', temporary,
          '-map_metadata', '-1', '-vn', '-c:a', 'aac', '-b:a', '48k', '-ac', '1', '-ar', '24000', '-movflags', '+faststart', destination], { stdio: 'pipe' });
        const duration = probe(destination);
        const size = (await stat(destination)).size;
        if (size > 200_000) throw new Error('COMPRESSED_AUDIO_TOO_LARGE');
        manifest.push({ ...entry, audioUrl: `/demo-audio/${filename}`, duration, bytes: size, sha256: hash(await readFile(destination)) });
        await writeFile(`${manifestPath}.tmp`, JSON.stringify(manifest, null, 2) + '\n');
        await rename(`${manifestPath}.tmp`, manifestPath);
        console.log(`Saved ${filename}: ${duration.toFixed(2)}s, ${size} bytes`);
      } finally { await unlink(temporary).catch(() => {}); }
    }
  }
  await writeFile(join(output, 'COMPLETE'), `${manifest.length} recordings\n`);
  console.log(`COMPLETE: ${manifest.length} exact-response recordings in ${output}. No key or .env was copied.`);
}

main().catch((error: unknown) => {
  // Never print environment contents, subprocess stderr, provider bodies, or stacks.
  const status = error instanceof ApiError ? `HTTP ${error.statusCode}, ${error.code}` : 'GENERATION_VALIDATION_FAILED';
  console.error(`QUESTION_FOR_ARCHITECT: Demo TTS generation stopped (${status}). No further requests will be made.`);
  process.exitCode = 1;
});
