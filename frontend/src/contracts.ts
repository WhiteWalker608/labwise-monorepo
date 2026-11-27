// Type-only sharing keeps the wire contract exact without bundling backend code or pdf-lib.
export type { Answer, Biomarker, Intent, Language, MarkerStatus, Report } from '../../backend/src/contracts';
export interface Config { mode: 'demo' | 'live'; hasServerKey: boolean }
// Live payloads are provisional until Commit 5; the current backend explicitly returns 501.
export interface Transcription { transcript?: string; confidence?: number; needsConfirmation?: boolean }
