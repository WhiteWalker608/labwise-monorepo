import { ApiError, isRecord } from './contracts.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const textModels = () => [...new Set([
  process.env.GEMINI_MODEL?.trim() || 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-3.5-flash',
])];

/** Bounded retries/fallbacks; credentials go in headers, never URLs or logs. */
export async function generate(apiKey: string, body: unknown, models: string[], timeoutMs: number, budgetMs: number, retryPrimary = true): Promise<unknown> {
  if (!apiKey.trim()) throw new ApiError(400, 'API_KEY_NOT_SET', 'API key not set');
  const deadline = Date.now() + budgetMs;
  let last = new ApiError(503, 'AI_UNAVAILABLE', 'Live AI is temporarily unavailable. Please try again.');
  const attempts = retryPrimary ? [models[0]!, ...models] : models; // Generation jobs can own their slower retry policy.
  for (let index = 0; index < attempts.length; index++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    let response: Response;
    try {
      response = await fetch(`${BASE}/${encodeURIComponent(attempts[index]!)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body), signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
      });
    } catch { last = new ApiError(504, 'AI_TIMEOUT', 'Live AI timed out. Please try again.'); continue; }
    if (response.ok) {
      try { return await response.json(); }
      catch { throw new ApiError(502, 'AI_INVALID_RESPONSE', 'Live AI returned an unreadable response. Please try again.'); }
    }
    // Do not forward provider errors (which can echo patient data or credentials).
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403 || response.status === 400) {
      throw new ApiError(400, 'AI_REQUEST_REJECTED', 'Gemini rejected the request. Check your API key and model access in Settings.');
    }
    if (![404, 429, 503].includes(response.status)) throw new ApiError(502, 'AI_UNAVAILABLE', 'Live AI could not complete this request.');
    last = response.status === 429
      ? new ApiError(429, 'AI_RATE_LIMITED', 'Gemini is rate limited. Please try again shortly.')
      : new ApiError(503, 'AI_UNAVAILABLE', 'The Gemini model is unavailable. Please try again.');
    if (index === 0 && retryPrimary) {
      if (response.status === 404) index++; // A missing model will not benefit from a retry.
      else await new Promise((resolve) => setTimeout(resolve, 900));
    }
  }
  throw last;
}

export function parts(payload: unknown): Record<string, unknown>[] {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) return [];
  const candidate: unknown = payload.candidates[0];
  if (!isRecord(candidate) || (candidate.finishReason !== undefined && candidate.finishReason !== 'STOP')
    || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) return [];
  return candidate.content.parts.filter(isRecord).filter((part) => part.thought !== true);
}

export function generatedJson(payload: unknown): unknown {
  const text = parts(payload).map((part) => typeof part.text === 'string' ? part.text : '').join('');
  try { return JSON.parse(text.replace(/^\s*```(?:json)?\s*/u, '').replace(/\s*```\s*$/u, '')); }
  catch { throw new ApiError(502, 'AI_INVALID_RESPONSE', 'Live AI returned incomplete data. Please try again.'); }
}

export const stringSchema = { type: 'STRING' };
export const stringListSchema = { type: 'ARRAY', items: stringSchema };
export function objectSchema(properties: Record<string, unknown>) {
  return { type: 'OBJECT', properties, required: Object.keys(properties) };
}
