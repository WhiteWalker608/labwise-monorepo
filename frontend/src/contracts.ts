// Type-only sharing keeps the wire contract exact without bundling backend code or pdf-lib.
export type { Answer, Biomarker, Intent, Language, MarkerStatus, Report, Transcription } from '../../backend/src/contracts';
export interface Config { mode: 'demo' | 'live'; hasServerKey: boolean }
