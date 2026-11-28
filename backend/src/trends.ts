import type { MemberTrends, StoredReport, TrendSeries } from './householdContracts.js';

const calendarDate = (date: string | null): date is string => Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date)
  && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date);

/** No interpolation, unit conversion, reference-range inference or clinical advice. */
export function buildTrends(memberId: string, reports: StoredReport[]): MemberTrends {
  const series = new Map<string, TrendSeries>();
  let excludedReadings = 0;
  for (const report of reports) {
    if (report.memberId !== memberId) continue;
    const date = report.reportDate;
    const verified = report.readings.filter((row) => ['confirmed', 'corrected'].includes(row.verification));
    for (const row of report.readings) {
      const duplicate = row.markerId && verified.filter((other) => other.markerId === row.markerId && other.unit === row.unit).length > 1;
      if (report.status !== 'ready' || !calendarDate(date) || report.dateBasis === 'none'
        || !['confirmed', 'corrected'].includes(row.verification) || !row.markerId
        || row.valueNumeric === null || !Number.isFinite(row.valueNumeric) || Math.abs(row.valueNumeric) > 1e12 || row.qualifier
        || !row.unit.trim() || /^(unknown|not provided|n\/a)$/i.test(row.unit.trim()) || duplicate) {
        excludedReadings++; continue;
      }
      const id = `${encodeURIComponent(row.markerId)}:${encodeURIComponent(row.unit)}`;
      if (!series.has(id)) series.set(id, { id, markerId: row.markerId, name: row.rawName, unit: row.unit, points: [] });
      series.get(id)!.points.push({
        reportId: report.id, date, dateBasis: report.dateBasis, value: row.valueNumeric,
        valueText: row.valueText, rangeStatus: row.rangeStatus, refRangeText: row.refRangeText,
      });
    }
  }
  const result = [...series.values()].sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
  for (const group of result) group.points.sort((a, b) => a.date.localeCompare(b.date) || a.reportId.localeCompare(b.reportId));
  return {
    memberId, series: result, excludedReadings,
    notice: 'Reviewed demo readings only. Dates use collection, otherwise issue date. Units are kept separate; no conversions, predictions or diagnosis. Unverified, qualified, undated, unusable and ambiguous readings are excluded.',
  };
}
