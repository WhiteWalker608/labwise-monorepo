import type { MemberProfile, StoredReading, ReportState } from './householdContracts.js';
import { sampleReport } from './demoData.js';

/** Fictional, fixed-date fixtures. Never populated from personal records or a provider. */
export const DEMO_HOUSEHOLD = {
  id: 'demo-household', name: 'Sharma family demo', demoAsOf: '2026-11-18', seedVersion: 1,
  activeMemberId: 'm-rajesh',
  notice: 'Fictional demo household. These sample records are not medical advice. Everyone using this installation shares this workspace.',
} as const;

export type SeedMember = Omit<MemberProfile, 'ageYears' | 'revision' | 'isDemo'>;
export const DEMO_MEMBERS: SeedMember[] = [
  { id: 'm-rajesh', name: 'Rajesh Sharma', relationship: 'Father', dateOfBirth: '1968-11-02', sex: 'male', explanationLanguage: 'hinglish', conditions: ['Type 2 diabetes'], diet: 'vegetarian', cuisines: ['North Indian'] },
  { id: 'm-sunita', name: 'Sunita Sharma', relationship: 'Mother', dateOfBirth: '1970-01-15', sex: 'female', explanationLanguage: 'hindi', conditions: ['High blood pressure'], diet: 'vegetarian', cuisines: ['North Indian'] },
  { id: 'm-aarav', name: 'Aarav Sharma', relationship: 'Self', dateOfBirth: '2000-04-12', sex: 'male', explanationLanguage: 'english', conditions: [], diet: null, cuisines: [] },
];

export interface SeedReport {
  id: string;
  memberId: string;
  title: string;
  labName: string | null;
  collectionDate: string | null;
  issueDate: string | null;
  uploadedAt: string;
  status: ReportState;
  demoNote: string;
  readings: StoredReading[];
}

const systems: Record<string, string> = {
  hba1c: 'metabolic', tsh: 'thyroid', 'fasting-glucose': 'metabolic',
  'vitamin-d': 'vitamins', ldl: 'lipids', hemoglobin: 'blood-count', creatinine: 'renal',
};

// Explicit fixture verdicts against the printed sample ranges; not the prototype's
// red/amber badges (those remain unchanged in GET /api/sample-report).
const sampleRanges = ['above', 'above', 'above', 'below', 'above', 'within', 'within'] as const;
function rajeshReadings(reportId: string, values?: number[]): StoredReading[] {
  return sampleReport.biomarkers.map((marker, index) => ({
    id: `${reportId}-${marker.id}`, rawName: marker.name,
    valueText: String(values?.[index] ?? marker.value), valueNumeric: values?.[index] ?? marker.value,
    qualifier: null, unit: marker.unit, refRangeText: marker.refRange, markerId: marker.id,
    systemId: systems[marker.id]!, rangeStatus: sampleRanges[index]!,
    verification: 'confirmed', extractionConfidence: 'certain', sourcePage: null,
  }));
}

function history(id: string, date: string, values?: number[]): SeedReport {
  return {
    id, memberId: 'm-rajesh', title: sampleReport.title, labName: sampleReport.labName,
    collectionDate: date, issueDate: date, uploadedAt: `${date}T12:00:00.000Z`,
    status: 'ready', demoNote: 'Fictional reviewed sample report; no uploaded document was extracted.',
    readings: rajeshReadings(id, values),
  };
}

export const DEMO_REPORTS: SeedReport[] = [
  history(sampleReport.id, '2026-11-18'),
  history('rajesh-2026-08', '2026-08-18', [7.7, 7.1, 145, 18, 149, 13.6, 1.0]),
  history('rajesh-2026-05', '2026-05-18', [8.0, 7.5, 152, 20, 156, 13.5, 1.1]),
  {
    id: 'sunita-2026-10', memberId: 'm-sunita', title: 'Kidney & Blood Count Sample', labName: 'Demo Laboratory',
    collectionDate: null, issueDate: '2026-10-14', uploadedAt: '2026-10-15T12:00:00.000Z', status: 'ready',
    demoNote: 'Fictional reviewed report. Only an issue date is available; collection date has not been assumed.',
    readings: [
      { id: 'sunita-2026-10-hemoglobin', rawName: 'Hemoglobin', valueText: '12.6', valueNumeric: 12.6, qualifier: null, unit: 'g/dL', refRangeText: '12.0–15.0', markerId: 'hemoglobin', systemId: 'blood-count', rangeStatus: 'within', verification: 'confirmed', extractionConfidence: 'certain', sourcePage: null },
      { id: 'sunita-2026-10-creatinine', rawName: 'Creatinine', valueText: '0.8', valueNumeric: 0.8, qualifier: null, unit: 'mg/dL', refRangeText: '0.6–1.1', markerId: 'creatinine', systemId: 'renal', rangeStatus: 'within', verification: 'confirmed', extractionConfidence: 'certain', sourcePage: null },
    ],
  },
  {
    id: 'sunita-review-demo', memberId: 'm-sunita', title: 'Readings to Review', labName: 'Demo Laboratory',
    collectionDate: '2026-11-17', issueDate: null, uploadedAt: '2026-11-18T09:00:00.000Z', status: 'needs_review',
    demoNote: 'Fictional unverified reading for the review flow, not a confirmed critical result or diagnosis.',
    readings: [
      { id: 'sunita-review-potassium', rawName: 'Potassium', valueText: '6.8', valueNumeric: 6.8, qualifier: null, unit: 'mmol/L', refRangeText: '3.5–5.1', markerId: 'potassium', systemId: 'renal', rangeStatus: 'above', verification: 'pending', extractionConfidence: 'uncertain', sourcePage: null },
    ],
  },
  ...(['processing', 'failed'] as const).map((status): SeedReport => ({
    id: `rajesh-${status}-demo`, memberId: 'm-rajesh', title: `Demo ${status} example`, labName: null,
    collectionDate: null, issueDate: null, uploadedAt: `2026-11-18T${status === 'processing' ? '10' : '11'}:00:00.000Z`, status,
    demoNote: status === 'processing'
      ? 'Demonstration of a processing screen only. No document or background extraction job is running.'
      : 'Demonstration of a failed-processing screen only. No uploaded document or provider call was attempted.',
    readings: [],
  })),
];
