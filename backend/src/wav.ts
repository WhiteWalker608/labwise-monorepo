import { ApiError } from './contracts.js';

export function pcmToWav(pcm: Buffer, sampleRate = 24_000): Buffer {
  if (!pcm.length || pcm.length % 2 || !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 48000) {
    throw new ApiError(502, 'INVALID_AUDIO', 'Gemini returned invalid PCM audio');
  }
  const header = Buffer.alloc(44);
  header.write('RIFF'); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Read actual RIFF chunks rather than assuming every WAV has a 44-byte header. */
export function wavInfo(bytes: Buffer): { seconds: number; rms: number } | null {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return null;
  let channels = 0, rate = 0;
  let data: Buffer | undefined;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const name = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > bytes.length) return null;
    if (name === 'fmt ') {
      if (size < 16 || bytes.readUInt16LE(start) !== 1 || bytes.readUInt16LE(start + 14) !== 16) return null;
      channels = bytes.readUInt16LE(start + 2); rate = bytes.readUInt32LE(start + 4);
    }
    if (name === 'data') data = bytes.subarray(start, start + size);
    offset = start + size + (size % 2);
  }
  if (!data || !data.length || data.length % 2 || channels < 1 || channels > 2 || rate < 8000 || rate > 48000) return null;
  let energy = 0;
  for (let index = 0; index < data.length; index += 2) energy += (data.readInt16LE(index) / 32768) ** 2;
  return { seconds: data.length / (2 * channels * rate), rms: Math.sqrt(energy / (data.length / 2)) };
}
