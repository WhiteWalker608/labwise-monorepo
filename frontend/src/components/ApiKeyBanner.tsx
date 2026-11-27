import { useState } from 'react';
import type { Config } from '../contracts';
import { getSessionKey } from '../api';
import { Modal } from './Modal';

export function ApiKeyBanner({ onSettings, onDismiss }: { onSettings(): void; onDismiss(): void }) {
  return <aside className="notice warning" role="alert">
    <strong>API key not set</strong><p>Demo Mode still works. Add an optional key to enable live actions.</p>
    <div className="button-row"><button className="primary" onClick={onSettings}>Enter API Key</button>
      <button className="secondary" onClick={onDismiss}>Continue Demo</button></div>
  </aside>;
}

export function SettingsModal({ config, onSave, onClose }: {
  config: Config | null; onSave(key: string): Promise<void>; onClose(): void;
}) {
  const [key, setKey] = useState(getSessionKey);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async (value: string) => {
    setSaving(true); setError('');
    try { await onSave(value); onClose(); }
    catch { setError('Could not check the key configuration. Check the backend connection and try again.'); }
    finally { setSaving(false); }
  };
  return <Modal title="Settings" onClose={onClose}>
    <p>No key is needed for the sample report, voice answers, or doctor PDF.</p>
    <form onSubmit={(event) => { event.preventDefault(); void save(key); }}>
      <label htmlFor="api-key">GEMINI_API_KEY <span className="muted">(optional)</span></label>
      <input id="api-key" type="password" value={key} onChange={(event) => setKey(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Paste your key" aria-describedby="key-help" />
      <p id="key-help" className="small muted">Kept only in this tab’s session storage or memory. Sent to the backend as X-Gemini-Api-Key, never in a URL or public build variable. Closing the tab clears the session.</p>
      {config?.hasServerKey && <p className="notice">A server key is configured. Removing the tab key will still leave Live AI enabled.</p>}
      <p className="small muted">Live extraction and transcription are not connected until Commit 5. A Live AI badge indicates key availability, not a validated key.</p>
      {error && <p role="alert" className="error-text">{error}</p>}
      <div className="button-row"><button className="primary" type="submit" disabled={saving}>{saving ? 'Checking…' : 'Save & check mode'}</button>
        <button className="secondary" type="button" disabled={saving} onClick={() => { setKey(''); void save(''); }}>Remove tab key</button></div>
    </form>
  </Modal>;
}
