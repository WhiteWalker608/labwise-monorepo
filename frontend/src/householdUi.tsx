import type { ReportHistoryItem, StoredReading } from './contracts';

export function dateLabel(value: string | null): string {
  return value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)) : 'Date not provided';
}

export const reportState = { ready: 'Reviewed', needs_review: 'Needs review', processing: 'Processing example', failed: 'Failed example' };
export function ReportList({ reports, onOpen }: { reports: ReportHistoryItem[]; onOpen: (id: string) => void }) {
  return <div className="report-list">{reports.map((report) => <button className="paper report-row" key={report.id} onClick={() => onOpen(report.id)}>
    <div className="report-row-heading"><strong>{report.title}</strong><span aria-hidden="true">›</span></div>
    <span className="small muted">{report.labName ?? 'No lab metadata'} · {dateLabel(report.reportDate)}</span>
    <span className="report-row-meta"><span className={`badge ${report.status === 'ready' ? 'green' : 'amber'}`}>{reportState[report.status]}</span><span className="small">{report.readingsCount} readings</span></span>
  </button>)}</div>;
}

export function ReadingRow({ row }: { row: StoredReading }) {
  return <article className="paper reading-row">
    <div className="marker-header"><h3>{row.rawName}</h3><span className={`badge ${row.rangeStatus === 'within' ? 'green' : 'amber'}`}>{({ above: 'Above range', below: 'Below range', within: 'Within range', unknown: 'Range unknown' })[row.rangeStatus]}</span></div>
    <p className="measurement"><strong>{row.qualifier ?? ''}{row.valueText}</strong> <span>{row.unit}</span></p>
    <p className="small muted">Lab range: {row.refRangeText || 'Not provided'}</p>
    <p className="small reading-verification">{row.verification === 'pending' || row.verification === 'unverified' ? 'Unverified · check against the source before use' : 'Reviewed demo reading'}</p>
  </article>;
}

export function NavIcon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    overview: <><path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/></>,
    reports: <><path d="M6 3h9l4 4v14H6Z"/><path d="M14 3v5h5M9 12h7M9 16h7"/></>,
    trends: <><path d="M4 3v17h17"/><path d="m7 15 4-5 4 2 5-7"/></>,
    doctor: <><path d="M7 3H4v6a5 5 0 0 0 10 0V3h-3M9 14v2a5 5 0 0 0 10 0v-2"/><circle cx="19" cy="11" r="3"/></>,
  };
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
