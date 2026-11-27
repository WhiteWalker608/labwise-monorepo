import type { IncomingMessage } from 'node:http';
import { ApiError, isRecord } from './contracts.js';

export const FILE_LIMIT = 10 * 1024 * 1024;
export const AUDIO_LIMIT = 8_000_000;

export function readBytes(request: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let exceeded = false;
    request.on('data', (chunk: Buffer) => {
      if (exceeded) return;
      size += chunk.length;
      if (size > limit) {
        exceeded = true; chunks.length = 0;
        reject(new ApiError(413, 'BODY_TOO_LARGE', `Request body must not exceed ${limit} bytes`));
      } else chunks.push(chunk);
    });
    request.once('error', () => reject(new ApiError(400, 'INVALID_BODY', 'Could not read request body')));
    request.once('aborted', () => reject(new ApiError(400, 'INVALID_BODY', 'Request body was interrupted')));
    request.once('end', () => { if (!exceeded) resolve(Buffer.concat(chunks)); });
  });
}

export function decodeBase64(data: unknown): Buffer {
  const invalid = () => new ApiError(400, 'INVALID_BASE64', 'Provide standard base64 file data');
  // Avoid repeated regex groups: V8 can exhaust its stack on a valid 10 MiB file.
  if (typeof data !== 'string' || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(data)) throw invalid();
  const bytes = Buffer.from(data, 'base64');
  if (bytes.toString('base64') !== data) throw invalid();
  return bytes;
}

/** Accept multipart file/audio or {data: base64, mimeType}; never persist uploads. */
export async function readUpload(request: IncomingMessage, field: 'file' | 'audio') {
  const limit = field === 'file' ? FILE_LIMIT : AUDIO_LIMIT;
  const body = await readBytes(request, Math.ceil(limit * 4 / 3) + 64 * 1024);
  const contentType = request.headers['content-type'] ?? '';
  let bytes: Buffer;
  let mimeType: string;
  if (contentType.startsWith('multipart/form-data')) {
    let form: FormData;
    try { form = await new Request('http://localhost/upload', { method: 'POST', headers: { 'Content-Type': contentType }, body: new Uint8Array(body) }).formData(); }
    catch { throw new ApiError(400, 'INVALID_UPLOAD', 'Provide a valid multipart upload'); }
    const file = form.get(field);
    if (!file || typeof file === 'string' || form.getAll(field).length !== 1) throw new ApiError(400, 'INVALID_UPLOAD', `Provide exactly one ${field}`);
    bytes = Buffer.from(await file.arrayBuffer()); mimeType = file.type;
  } else if (contentType.split(';')[0]?.trim() === 'application/json') {
    let value: unknown;
    try { value = JSON.parse(body.toString('utf8')); } catch { throw new ApiError(400, 'INVALID_JSON', 'Provide a JSON upload'); }
    if (!isRecord(value) || typeof value.mimeType !== 'string') throw new ApiError(400, 'INVALID_UPLOAD', 'Provide data and mimeType');
    bytes = decodeBase64(value.data); mimeType = value.mimeType;
  } else throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use multipart/form-data or application/json');
  if (bytes.length > limit) throw new ApiError(413, 'FILE_TOO_LARGE', 'Please choose a smaller file');
  return { bytes, mimeType: mimeType.split(';')[0]!.trim().toLowerCase() };
}
