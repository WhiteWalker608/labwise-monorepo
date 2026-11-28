import type { Biomarker, Report } from './contracts.js';
import { sampleReport } from './demoData.js';
import type { MemberProfile, StoredReport } from './householdContracts.js';

/** Legacy voice/PDF contract projection. Never substitutes another person's report. */
export function voiceReportFor(member: MemberProfile, source: StoredReport | null): Report | null {
  if (!source || source.memberId !== member.id || source.status !== 'ready') return null;
  const eligible = source.readings.filter((row) => ['confirmed', 'corrected'].includes(row.verification)
    && row.valueNumeric !== null && Number.isFinite(row.valueNumeric) && row.valueNumeric >= 0
    && !row.qualifier && row.unit && row.refRangeText && row.rangeStatus !== 'unknown');
  const biomarkers = eligible.flatMap((row): Biomarker[] => {
    const id = row.markerId ?? row.id;
    if (eligible.filter((candidate) => (candidate.markerId ?? candidate.id) === id).length !== 1) return [];
    const original = sampleReport.biomarkers.find((marker) => marker.id === id);
    const canonical = source.id === sampleReport.id && original?.value === row.valueNumeric
      && original.unit === row.unit && original.refRange === row.refRangeText && original.name === row.rawName;
    return [{
      id, name: row.rawName, plainName: original?.plainName ?? row.rawName, value: row.valueNumeric!,
      unit: row.unit, refRange: row.refRangeText,
      status: canonical ? original.status : row.rangeStatus === 'within' ? 'green' : 'amber',
      plainMeaning: canonical ? original.plainMeaning : `${row.rangeStatus === 'within' ? 'Within' : row.rangeStatus === 'below' ? 'Below' : 'Above'} the printed lab reference range. This is a fictional demo reading, not a diagnosis.`,
    }];
  });
  if (!biomarkers.length) return null;
  return {
    id: source.id, patient: { name: member.name, age: member.ageYears, sex: member.sex },
    labName: source.labName ?? 'Lab not provided', reportDate: source.reportDate ?? 'Date not provided',
    title: source.title, biomarkers,
  };
}
