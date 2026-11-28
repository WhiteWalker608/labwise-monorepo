import type { Answer, Config, Language, Report, Transcription, Household, MemberProfile, ReportHistoryItem, StoredReport, Capabilities, MemberOverview, MemberDraft, MemberTrends } from './contracts';

export function resolveApiUrl(override?: string, location?: Pick<Location, 'hostname' | 'port'>): string {
  if (override?.trim()) return override.trim().replace(/\/+$/, '');
  if (location && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname)
    && ['5174', '8081', '19006'].includes(location.port)) return 'http://localhost:8787';
  return '';
}

// Expo statically replaces this exact dot-notation access during export. Never put a key here.
const baseUrl = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, typeof window === 'undefined' ? undefined : window.location);
const SESSION_KEY = 'labwise.gemini-api-key';
let memoryKey = '';
try { if (typeof sessionStorage !== 'undefined') memoryKey = sessionStorage.getItem(SESSION_KEY) ?? ''; } catch { /* private browsing: memory only */ }

export function getSessionKey(): string { return memoryKey; }
export function setSessionKey(key: string): void {
  memoryKey = key.trim();
  try {
    if (memoryKey) sessionStorage.setItem(SESSION_KEY, memoryKey);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* Storage denied: the key still works for this page in memory. */ }
}

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (memoryKey) headers.set('X-Gemini-Api-Key', memoryKey);
  const controller = new AbortController();
  const budget = path === '/api/reports/extract' ? 140_000 : path === '/api/voice/ask' ? 75_000 : path === '/api/voice/stt' ? 65_000 : path === '/api/voice/tts' ? 50_000 : 20_000;
  const timeout = setTimeout(() => controller.abort(), budget);
  const abort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  init.signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(`${baseUrl}${path}`, { ...init, headers, signal: controller.signal, cache: 'no-store', credentials: 'omit' });
    if (!response.ok) {
      let code = 'REQUEST_FAILED';
      let message = `Request failed (${response.status}). Please try again.`;
      try {
        const body: unknown = await response.json();
        if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') code = body.error;
        if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') message = body.message;
      } catch { /* A proxy can return HTML; don't expose it to the screen. */ }
      throw new ApiError(code, message);
    }
    return response;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('CONNECTION_FAILED', 'Cannot reach Labwise. Check that the backend is running, then try again.');
  } finally { clearTimeout(timeout); init.signal?.removeEventListener('abort', abort); }
}

async function json<T>(path: string, body?: unknown, method: 'POST' | 'PATCH' | 'DELETE' = 'POST'): Promise<T> {
  const response = await request(path, body === undefined ? {} : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  try { return await response.json() as T; }
  catch { throw new ApiError('INVALID_RESPONSE', 'Labwise returned an unreadable response. Please try again.'); }
}

export const api = {
  config: () => json<Config>('/api/config'),
  capabilities: () => json<Capabilities>('/api/capabilities'),
  household: () => json<Household>('/api/household'),
  selectMember: (memberId: string, revision: number) => json<Household>('/api/household/active-member', { memberId, revision }),
  member: (memberId: string) => json<MemberProfile>(`/api/members/${encodeURIComponent(memberId)}`),
  addMember: (draft: MemberDraft) => json<Household>('/api/members', draft),
  updateMember: (memberId: string, revision: number, draft: MemberDraft) => json<Household>(`/api/members/${encodeURIComponent(memberId)}`, { ...draft, revision }, 'PATCH'),
  deleteMember: (memberId: string, revision: number) => json<Household>(`/api/members/${encodeURIComponent(memberId)}`, { revision }, 'DELETE'),
  overview: (memberId: string) => json<MemberOverview>(`/api/members/${encodeURIComponent(memberId)}/overview`),
  trends: (memberId: string) => json<MemberTrends>(`/api/members/${encodeURIComponent(memberId)}/trends`),
  reports: (memberId: string) => json<ReportHistoryItem[]>(`/api/members/${encodeURIComponent(memberId)}/reports`),
  storedReport: (memberId: string, reportId: string) => json<StoredReport>(`/api/members/${encodeURIComponent(memberId)}/reports/${encodeURIComponent(reportId)}`),
  sourceReport: async (memberId: string, reportId: string) => {
    const response = await request(`/api/members/${encodeURIComponent(memberId)}/reports/${encodeURIComponent(reportId)}/source`);
    if (!response.headers.get('content-type')?.includes('application/pdf')) throw new Error('The source did not return a PDF.');
    return response.blob();
  },
  sampleReport: () => json<Report>('/api/sample-report'),
  ask: (report: Report, question: string, language: Language, confidence?: number) =>
    json<Answer>('/api/voice/ask', { report, question, language, ...(confidence === undefined ? {} : { confidence }) }),
  extract: async (file: File): Promise<Report> => {
    const body = new FormData(); body.append('file', file, file.name);
    const response = await request('/api/reports/extract', { method: 'POST', body });
    return response.json();
  },
  transcribe: async (audio: Blob, language: Language): Promise<Transcription> => {
    const body = new FormData();
    const extension = audio.type.includes('wav') ? 'wav' : audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
    body.append('audio', audio, `question.${extension}`); body.append('language', language);
    const response = await request('/api/voice/stt', { method: 'POST', body });
    return response.json();
  },
  speech: async (text: string, signal: AbortSignal): Promise<Blob> => {
    const response = await request('/api/voice/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal,
    });
    const blob = await response.blob();
    if (!response.headers.get('content-type')?.includes('audio/wav') || (await blob.slice(0, 4).text()) !== 'RIFF') {
      throw new ApiError('INVALID_AUDIO', 'Live audio is unavailable. Using browser voice.');
    }
    return blob;
  },
  doctorPdf: async (report: Report, language: Language): Promise<Blob> => {
    const response = await request('/api/doctor-summary', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ report, language }),
    });
    const blob = await response.blob();
    if (!response.headers.get('content-type')?.includes('application/pdf') || (await blob.slice(0, 5).text()) !== '%PDF-') {
      throw new ApiError('INVALID_PDF', 'The summary could not be downloaded. Please try again.');
    }
    return blob;
  },
};

export function downloadPdf(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = 'labwise-doctor-summary.pdf';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
