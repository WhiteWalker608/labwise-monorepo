import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, isRecord, parseLanguage, parseReport } from './contracts.js';
import { answerDemo, sampleReport } from './demoData.js';
import { buildDoctorPdf } from './doctorPdf.js';
import { askGeminiGrounded, extractReportFromFile } from './gemini.js';
import { transcribeAudio } from './stt.js';
import { synthesizeSpeech } from './speech.js';
import { readUpload } from './upload.js';
import { HouseholdStore } from './householdStore.js';
import { capabilitiesForKey } from './capabilities.js';
import { demoSourcePdf } from './reportSource.js';

const MAX_JSON_BYTES = 256 * 1024;
const LIVE_ROUTES = new Set(['/api/reports/extract', '/api/voice/stt', '/api/voice/tts']);

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const bytes = Buffer.from(JSON.stringify(body));
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': bytes.length });
  response.end(bytes);
}

function applyCors(response: ServerResponse): void {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Gemini-Api-Key');
  response.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Language');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
}

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    request.on('data', (chunk: Buffer) => {
      if (tooLarge) return; // Drain without retaining oversized input so a JSON 413 can be sent.
      size += chunk.length;
      if (size > MAX_JSON_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        reject(new ApiError(413, 'BODY_TOO_LARGE', 'JSON body must not exceed 256 KiB'));
      } else chunks.push(chunk);
    });
    request.once('error', () => reject(new ApiError(400, 'INVALID_BODY', 'Could not read request body')));
    request.once('aborted', () => reject(new ApiError(400, 'INVALID_BODY', 'Request body was interrupted')));
    request.once('end', () => {
      if (tooLarge) return;
      if (size === 0) { resolveBody({}); return; }
      if (request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
        reject(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use Content-Type: application/json'));
        return;
      }
      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!isRecord(value)) throw new Error('Not an object');
        resolveBody(value);
      } catch {
        reject(new ApiError(400, 'INVALID_JSON', 'Request body must be a JSON object'));
      }
    });
  });
}

function requestKey(request: IncomingMessage, serverKey: string): string {
  const header = request.headers['x-gemini-api-key'];
  return (typeof header === 'string' ? header.trim() : '') || serverKey.trim();
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(value)) {
    throw new ApiError(400, 'INVALID_ID', 'Provide a valid member or report ID');
  }
  return value;
}

/** Importing does not open a database/port; factory defaults to isolated in-memory data for tests. */
export function createApp(serverKey = process.env.GEMINI_API_KEY ?? '', options: { databasePath?: string } = {}) {
  const household = new HouseholdStore(options.databasePath ?? ':memory:');
  const server = createServer(async (request, response) => {
    applyCors(response);
    try {
      if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
      const path = new URL(request.url ?? '/', 'http://localhost').pathname;
      const effectiveKey = requestKey(request, serverKey);
      if (request.method === 'GET' && path === '/api/config') {
        sendJson(response, 200, { mode: effectiveKey ? 'live' : 'demo', hasServerKey: Boolean(serverKey.trim()) });
        return;
      }
      if (request.method === 'GET' && path === '/api/capabilities') {
        sendJson(response, 200, capabilitiesForKey(Boolean(effectiveKey)));
        return;
      }
      if (request.method === 'GET' && path === '/api/household') {
        sendJson(response, 200, household.getHousehold());
        return;
      }
      if (request.method === 'POST' && path === '/api/household/active-member') {
        const body = await readJson(request);
        const id = identifier(body.memberId);
        if (typeof body.revision !== 'number' || !Number.isSafeInteger(body.revision) || body.revision < 1) {
          throw new ApiError(400, 'INVALID_REVISION', 'Provide the current household revision');
        }
        sendJson(response, 200, household.setActiveMember(id, body.revision));
        return;
      }
      if (request.method === 'POST' && path === '/api/members') {
        sendJson(response, 201, household.addMember(await readJson(request)));
        return;
      }
      const profileRoute = /^\/api\/members\/([^/]+)$/.exec(path);
      if (profileRoute && (request.method === 'PATCH' || request.method === 'DELETE')) {
        const body = await readJson(request);
        if (typeof body.revision !== 'number' || !Number.isSafeInteger(body.revision) || body.revision < 1) {
          throw new ApiError(400, 'INVALID_REVISION', 'Provide the current member revision');
        }
        const id = identifier(profileRoute[1]);
        sendJson(response, 200, request.method === 'PATCH'
          ? household.updateMember(id, body.revision, body) : household.deleteMember(id, body.revision));
        return;
      }
      const overviewRoute = /^\/api\/members\/([^/]+)\/(overview|trends)$/.exec(path);
      if (request.method === 'GET' && overviewRoute) {
        const memberId = identifier(overviewRoute[1]);
        sendJson(response, 200, overviewRoute[2] === 'trends' ? household.getTrends(memberId) : household.getOverview(memberId));
        return;
      }
      const sourceRoute = /^\/api\/members\/([^/]+)\/reports\/([^/]+)\/source$/.exec(path);
      if (request.method === 'GET' && sourceRoute) {
        const memberId = identifier(sourceRoute[1]), reportId = identifier(sourceRoute[2]);
        household.getReport(memberId, reportId); // Enforce ownership/existence before exposing a source.
        const source = demoSourcePdf(memberId, reportId);
        if (!source) throw new ApiError(404, 'SOURCE_NOT_AVAILABLE', 'No source document is supplied for this demo example');
        const bytes = await source;
        response.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': bytes.byteLength,
          'Content-Disposition': `inline; filename="${reportId}-demo-source.pdf"` });
        response.end(Buffer.from(bytes));
        return;
      }
      const memberRoute = /^\/api\/members\/([^/]+)(?:\/reports(?:\/([^/]+))?)?$/.exec(path);
      if (request.method === 'GET' && memberRoute) {
        const memberId = identifier(memberRoute[1]);
        const data = memberRoute[2] ? household.getReport(memberId, identifier(memberRoute[2]))
          : path.endsWith('/reports') ? household.listReports(memberId) : household.getMember(memberId);
        sendJson(response, 200, data);
        return;
      }
      if (request.method === 'GET' && path === '/api/sample-report') {
        sendJson(response, 200, sampleReport);
        return;
      }
      if (request.method === 'POST' && LIVE_ROUTES.has(path)) {
        // Key gate precedes body parsing, preserving the exact zero-key contract.
        if (!effectiveKey) {
          request.resume();
          sendJson(response, 400, { error: 'API_KEY_NOT_SET', message: 'API key not set' });
          return;
        }
        if (path === '/api/voice/tts') {
          const body = await readJson(request);
          if (typeof body.text !== 'string') throw new ApiError(400, 'INVALID_TEXT', 'Provide speech text');
          const audio = await synthesizeSpeech(body.text, effectiveKey);
          response.writeHead(200, { 'Content-Type': audio.mimeType, 'Content-Length': audio.bytes.length });
          response.end(audio.bytes);
        } else {
          const upload = await readUpload(request, path === '/api/reports/extract' ? 'file' : 'audio');
          const result = path === '/api/reports/extract'
            ? await extractReportFromFile(upload.bytes, upload.mimeType, effectiveKey)
            : await transcribeAudio(upload.bytes, upload.mimeType, effectiveKey);
          sendJson(response, 200, result);
        }
        return;
      }
      if (request.method === 'POST' && (path === '/api/voice/ask' || path === '/api/doctor-summary')) {
        const body = await readJson(request);
        const language = parseLanguage(body.language);
        const report = body.report === undefined ? sampleReport : parseReport(body.report);
        if (path === '/api/voice/ask') {
          if (body.question !== undefined && typeof body.question !== 'string') {
            throw new ApiError(400, 'INVALID_QUESTION', 'question must be a string');
          }
          const question = (body.question as string | undefined) ?? '';
          if (question.length > 1000) throw new ApiError(400, 'INVALID_QUESTION', 'question must not exceed 1000 characters');
          if (body.confidence !== undefined && (typeof body.confidence !== 'number' || !Number.isFinite(body.confidence) || body.confidence < 0 || body.confidence > 1)) {
            throw new ApiError(400, 'INVALID_CONFIDENCE', 'confidence must be a number between 0 and 1');
          }
          const lowConfidence = typeof body.confidence === 'number' && body.confidence < 0.6;
          sendJson(response, 200, effectiveKey && !lowConfidence
            ? await askGeminiGrounded(report, question, language, effectiveKey)
            : answerDemo(report, question, language, body.confidence as number | undefined));
        } else {
          // The doctor-facing PDF stays English (built-in offline fonts), regardless of voice locale.
          const bytes = await buildDoctorPdf(report);
          response.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Language': 'en',
            'Content-Disposition': 'attachment; filename="labwise-doctor-summary.pdf"',
            'Content-Length': bytes.length,
          });
          response.end(Buffer.from(bytes));
        }
        return;
      }
      request.resume();
      sendJson(response, 404, { error: 'NOT_FOUND', message: 'Route not found' });
    } catch (error) {
      if (response.destroyed || response.writableEnded) return;
      if (error instanceof ApiError) sendJson(response, error.statusCode, { error: error.code, message: error.message });
      else sendJson(response, 500, { error: 'INTERNAL_ERROR', message: 'Could not complete the request' });
    }
  });
  server.once('close', () => household.close());
  server.once('error', () => household.close());
  server.requestTimeout = 60_000; // Allow mobile file uploads; provider calls have separate bounded deadlines.
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

function start(): void {
  const port = Number(process.env.PORT?.trim() || 8787);
  const host = process.env.HOST?.trim() || '0.0.0.0';
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be an integer between 1 and 65535');
    process.exitCode = 1;
    return;
  }
  let server: ReturnType<typeof createApp>;
  try {
    server = createApp(process.env.GEMINI_API_KEY ?? '', {
      databasePath: process.env.DATABASE_PATH?.trim() || resolve('data/labwise.db'),
    });
  } catch {
    console.error('Could not open the household database. Check DATABASE_PATH, directory permissions, and schema version. Existing data was not reset.');
    process.exitCode = 1;
    return;
  }
  server.once('error', (error: NodeJS.ErrnoException) => {
    console.error(`Backend failed to start (${error.code ?? 'unknown error'})`);
    process.exitCode = 1;
  });
  const frontendUrl = process.env.FRONTEND_URL?.trim();
  server.listen(port, host, () => {
    console.log(`Labwise backend listening at http://${host}:${port}`);
    console.log(process.env.GEMINI_API_KEY?.trim()
      ? 'Live AI ready; server key configured.'
      : 'Demo Mode ready; no API key required.');
    // Compose supplies this so the app URL is visible in `docker compose up` logs.
    if (frontendUrl) console.log(`Open the app at ${frontendUrl} (port ${port} is the backend JSON API).`);
  });
  const shutdown = () => {
    server.close(() => { process.exitCode = 0; });
    server.closeIdleConnections();
    setTimeout(() => server.closeAllConnections(), 5_000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) start();
