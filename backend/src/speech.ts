import { createHash } from 'node:crypto';
import { ApiError, isRecord } from './contracts.js';
import { generate, parts } from './geminiClient.js';
import { decodeBase64 } from './upload.js';
import { pcmToWav, wavInfo } from './wav.js';

export interface Synthesis { mimeType: 'audio/wav'; bytes: Buffer }
const cache = new Map<string, { at: number; value: Synthesis }>();
const pending = new Map<string, Promise<Synthesis>>();
const TTL = 10 * 60_000;

export async function synthesizeSpeech(text: string, apiKey: string, options: { retryTransient?: boolean } = {}): Promise<Synthesis> {
  if (!apiKey.trim()) throw new ApiError(400, 'API_KEY_NOT_SET', 'API key not set');
  // Reject, never truncate: truncation could remove the mandatory spoken disclaimer.
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 600 || trimmed.split(/\s+/u).length > 48) {
    throw new ApiError(400, 'INVALID_TEXT', 'Speech text must contain 1–48 words and at most 600 characters');
  }
  const model = process.env.TTS_MODEL?.trim() || 'gemini-3.8-flash-lite-tts';
  const voice = process.env.TTS_VOICE?.trim() || 'Kore';
  // Isolate users/keys; only a hash is retained, not credentials or plaintext cache keys.
  const key = createHash('sha256').update(JSON.stringify([apiKey, model, voice, trimmed])).digest('hex');
  for (const [id, hit] of cache) if (Date.now() - hit.at >= TTL) cache.delete(id);
  const cached = cache.get(key);
  if (cached) return cached.value;
  const existing = pending.get(key);
  if (existing) return existing;
  const work = (async (): Promise<Synthesis> => {
    const payload = await generate(apiKey, {
      contents: [{ parts: [{ text: trimmed }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
    }, [model], 20_000, 42_000, options.retryTransient ?? true);
    const inline = parts(payload).map((part) => part.inlineData ?? part.inline_data).find(isRecord);
    const invalid = () => new ApiError(502, 'INVALID_AUDIO', 'Gemini returned unusable audio. Use the displayed answer or browser voice.');
    if (!inline || typeof inline.data !== 'string' || inline.data.length > 4_000_000) throw invalid();
    const mime = inline.mimeType ?? inline.mime_type;
    if (typeof mime !== 'string') throw invalid();
    let bytes: Buffer;
    try { bytes = decodeBase64(inline.data); } catch { throw invalid(); }
    const type = mime.split(';')[0]!.toLowerCase();
    if (['audio/l16', 'audio/pcm'].includes(type)) {
      const rate = Number(mime.match(/rate=(\d+)/iu)?.[1] ?? 24000);
      if (/channels=(?!1(?:;|$))|bits=(?!16(?:;|$))/iu.test(mime)) throw invalid();
      // Gemini emits signed 16-bit little-endian mono PCM, despite its audio/L16 label.
      bytes = pcmToWav(bytes, rate);
    } else if (!['audio/wav', 'audio/x-wav', 'audio/wave'].includes(type)) throw invalid();
    const info = wavInfo(bytes);
    if (!info || info.seconds >= 25 || info.rms < 0.001) throw invalid();
    const value: Synthesis = { bytes, mimeType: 'audio/wav' };
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), value });
    return value;
  })();
  pending.set(key, work);
  try { return await work; } finally { pending.delete(key); }
}
