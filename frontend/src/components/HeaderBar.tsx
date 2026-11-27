import type { Config, Language } from '../contracts';

export function HeaderBar({ config, language, onLanguage, onSettings }: {
  config: Config | null; language: Language; onLanguage(language: Language): void; onSettings(): void;
}) {
  return <header className="header-bar">
    <div className="brand-row"><h1>labwise<span>.</span></h1>
      <span className={`mode-badge ${config?.mode === 'live' ? 'live' : ''}`} role="status">
        <span aria-hidden="true">●</span> {config ? config.mode === 'demo' ? 'Demo Mode' : 'Live AI' : 'Checking mode…'}
      </span>
    </div>
    <div className="header-actions">
      <label className="sr-only" htmlFor="language">Language</label>
      <select id="language" value={language} onChange={(event) => onLanguage(event.target.value as Language)}>
        <option value="hinglish">Hinglish</option><option value="hindi">हिन्दी</option><option value="english">English</option>
      </select>
      <button className="icon-button" onClick={onSettings} aria-label="Settings" title="Settings">⚙</button>
    </div>
  </header>;
}
