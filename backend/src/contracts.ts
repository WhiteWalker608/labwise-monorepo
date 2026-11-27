export type Language = 'hinglish' | 'hindi' | 'english';
export type MarkerStatus = 'red' | 'amber' | 'green';
export type Intent = 'sugar-thyroid' | 'vitamin-cholesterol' | 'hemoglobin-kidney' | 'doctor' | 'overall';

export interface Biomarker {
  id: string;
  name: string;
  plainName: string;
  value: number;
  unit: string;
  refRange: string;
  status: MarkerStatus;
  plainMeaning: string;
}

export interface Report {
  id: string;
  patient: { name: string; age: number; sex: 'male' | 'female' | 'not_specified' };
  labName: string;
  reportDate: string;
  title: string;
  biomarkers: Biomarker[];
}

export interface Answer {
  status: 'ok' | 'needs_confirmation';
  needsConfirmation: boolean;
  language: Language;
  intent: Intent | null;
  spokenText: string;
  /** Public, pre-generated demo asset; present only for an exact language/text match. */
  audioUrl?: string;
  disclaimer: string;
  jargonNotes: { term: string; meaning: string }[];
  highlightedMarkerIds: string[];
  suggestedDoctorQuestions: string[];
  quickTapChips: string[];
}

export interface Transcription {
  transcript: string;
  confidence: number;
  needsConfirmation: boolean;
}

export class ApiError extends Error {
  constructor(public statusCode: number, public code: string, message: string) {
    super(message);
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseLanguage(value: unknown): Language {
  if (value === undefined) return 'hinglish';
  if (value === 'hinglish' || value === 'hindi' || value === 'english') return value;
  throw new ApiError(400, 'INVALID_LANGUAGE', 'Use hinglish, hindi, or english');
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
}

/** Validate all supplied report data; an invalid report must never become the sample silently. */
export function parseReport(value: unknown): Report {
  const invalid = () => new ApiError(400, 'INVALID_REPORT', 'Provide a report matching GET /api/sample-report');
  if (!isRecord(value) || !isRecord(value.patient)) throw invalid();
  const patient = value.patient;
  if (!text(value.id, 100) || !text(value.labName, 120) || !text(value.reportDate, 40) || !text(value.title, 180)
    || !text(patient.name, 120) || typeof patient.age !== 'number' || !Number.isInteger(patient.age)
    || patient.age < 0 || patient.age > 130
    || !['male', 'female', 'not_specified'].includes(String(patient.sex))
    || !Array.isArray(value.biomarkers) || value.biomarkers.length === 0 || value.biomarkers.length > 100) throw invalid();

  const ids = new Set<string>();
  const biomarkers = value.biomarkers.map((marker: unknown): Biomarker => {
    if (!isRecord(marker) || !text(marker.id, 80) || !text(marker.name, 100) || !text(marker.plainName, 120)
      || typeof marker.value !== 'number' || !Number.isFinite(marker.value) || marker.value < 0
      || !text(marker.unit, 30) || !text(marker.refRange, 100) || !text(marker.plainMeaning, 300)
      || !['red', 'amber', 'green'].includes(String(marker.status)) || ids.has(marker.id)) throw invalid();
    ids.add(marker.id);
    return {
      id: marker.id, name: marker.name, plainName: marker.plainName, value: marker.value,
      unit: marker.unit, refRange: marker.refRange, status: marker.status as MarkerStatus, plainMeaning: marker.plainMeaning,
    };
  });
  return {
    id: value.id, patient: { name: patient.name, age: patient.age, sex: patient.sex as Report['patient']['sex'] },
    labName: value.labName, reportDate: value.reportDate, title: value.title, biomarkers,
  };
}
