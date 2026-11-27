import { useState } from 'react';
import type { Language, Report } from '../contracts';
import { api, downloadPdf } from '../api';
import { copy, questions } from '../copy';
import { Modal } from './Modal';
import { Badge } from './ReportCard';

export function DoctorSummaryModal({ report, language, onClose }: { report: Report; language: Language; onClose(): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const order = { red: 0, amber: 1, green: 2 };
  const markers = [...report.biomarkers].sort((a, b) => order[a.status] - order[b.status]);
  const download = async () => {
    setBusy(true); setError('');
    try { downloadPdf(await api.doctorPdf(report, language)); }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not download the PDF. Please try again.'); }
    finally { setBusy(false); }
  };
  return <Modal title="1-Page Doctor Summary" onClose={onClose}>
    <div className="summary-sheet" lang="en">
      <div className="summary-title"><strong>labwise.</strong><span className="small muted">For your next appointment</span></div>
      <h3>{report.patient.name} · {report.patient.age} years · {report.patient.sex.replaceAll('_', ' ')}</h3>
      <p className="small muted">{report.labName} · {report.reportDate}</p><p className="small">{report.title}</p>
      <p className="small">{markers.filter((marker) => marker.status !== 'green').length} flagged readings · All {markers.length} readings included</p>
      <div className="summary-readings">{markers.map((marker) => <div key={marker.id} className="summary-reading">
        <div><strong>{marker.name}</strong><p className="small muted">Reference: {marker.refRange} {marker.unit}</p></div>
        <div><strong className="tabular">{marker.value} {marker.unit}</strong><Badge status={marker.status} /></div>
      </div>)}</div>
      <h3>Questions to ask your doctor</h3><ol>{questions.english.map((question) => <li key={question}>{question}</li>)}</ol>
      <p className="disclaimer">{copy.english.disclaimer}</p>
      <p className="small muted">Report badges are not diagnoses. The clinician PDF is in English and works without an API key.</p>
    </div>
    {error && <p role="alert" className="error-text">{error}</p>}
    <button className="primary full" onClick={() => void download()} disabled={busy}>{busy ? 'Preparing PDF…' : 'Download 1-Page Doctor PDF'}</button>
  </Modal>;
}
