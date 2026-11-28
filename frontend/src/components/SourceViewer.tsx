import { useEffect, useState } from 'react';
import { api } from '../api';
import type { StoredReport } from '../contracts';
import { Modal } from './Modal';

export function SourceViewer({ report, onClose }: { report: StoredReport; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true, objectUrl = '';
    setUrl(''); setError('');
    api.sourceReport(report.memberId, report.id).then((blob) => {
      if (!current) return;
      objectUrl = URL.createObjectURL(blob); setUrl(objectUrl);
    }).catch((error) => { if (current) setError(error instanceof Error ? error.message : 'Could not load the source.'); });
    return () => { current = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [report.memberId, report.id, retry]);
  return <Modal title="Demo source document" onClose={onClose}>
    <p className="notice">Fictional, generated specimen — not a lab-issued report or an extracted upload. These fixed source values do not change when the demo record is edited.</p>
    {error ? <div role="alert"><p className="error-text">{error}</p><button className="secondary" onClick={() => setRetry((value) => value + 1)}>Retry source</button></div>
      : !url ? <p role="status">Opening demo source…</p> : <>
        <div className="source-actions"><a className="secondary link-button" href={url} target="_blank" rel="noopener noreferrer">Open full PDF</a>
          <a className="primary link-button" href={url} download={`${report.id}-demo-source.pdf`}>Download demo source</a></div>
        <p className="small muted">If your browser cannot preview PDFs, use Open full PDF or Download.</p>
        <iframe className="source-frame" title="Fictional demo source PDF" src={`${url}#view=FitH`} />
      </>}
  </Modal>;
}
