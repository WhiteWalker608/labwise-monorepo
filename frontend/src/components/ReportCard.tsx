import type { MarkerStatus, Report } from '../contracts';
import type { Copy } from '../copy';

export function Badge({ status, children }: { status: MarkerStatus; children?: React.ReactNode }) {
  return <span className={`badge ${status}`}><span aria-hidden="true">●</span> {children ?? { red: 'Red · High', amber: 'Amber · Review', green: 'Green · In range' }[status]}</span>;
}
export function ReportCard({ report, text, uploading, onUpload, onReset }: {
  report: Report; text: Copy; uploading: boolean; onUpload(): void; onReset?: (() => void) | undefined;
}) {
  const count = (status: MarkerStatus) => report.biomarkers.filter((marker) => marker.status === status).length;
  return <section aria-labelledby="report-heading">
    <h2 id="report-heading" className="eyebrow">01 / {text.report}</h2>
    <div className="paper report-card">
      <span className="report-icon" aria-hidden="true">▤</span>
      <div className="report-details"><h3>{report.patient.name} <span className="muted small">{report.patient.age}{report.patient.sex === 'male' ? 'M' : report.patient.sex === 'female' ? 'F' : ''}</span></h3>
        <p className="small muted">{report.labName} · {report.reportDate}</p>
        <p className="small report-title">{report.title}</p>
        <div className="badges"><Badge status="red">{count('red')} High</Badge><Badge status="amber">{count('amber')} Review</Badge><Badge status="green">{count('green')} In range</Badge></div>
      </div>
    </div>
    <button className="secondary full upload" onClick={onUpload} disabled={uploading}>{uploading ? 'Reading report…' : text.upload}</button>
    {onReset && <button className="text-button full" onClick={onReset}>{text.reset}</button>}
  </section>;
}
