import { useCallback, useEffect, useRef, useState } from 'react';
import VoiceDemo from './src/VoiceDemo';
import { api, ApiError, setSessionKey } from './src/api';
import type { Config, Household, Language, MemberOverview, StoredReport } from './src/contracts';
import { themeVariables } from './src/theme';
import { HeaderBar } from './src/components/HeaderBar';
import { ApiKeyBanner, SettingsModal } from './src/components/ApiKeyBanner';
import { DoctorSummaryModal } from './src/components/DoctorSummaryModal';
import { FamilyPage } from './src/components/FamilyPage';
import { SourceViewer } from './src/components/SourceViewer';
import { TrendsPage } from './src/components/TrendsPage';
import { dateLabel, NavIcon, ReadingRow, ReportList, reportState } from './src/householdUi';
import './src/styles.css';
import './src/household.css';

const tabs = ['overview', 'reports', 'trends', 'doctor'] as const;
const readRoute = () => window.location.hash.slice(1) || 'overview';
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Please try again.';

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const isolatedDemo = route === 'voice-demo';
  const familyPage = route === 'family' || route.startsWith('family/');
  const [household, setHousehold] = useState<Household | null>(null);
  const [overview, setOverview] = useState<MemberOverview | null>(null);
  const [report, setReport] = useState<StoredReport | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [language, setLanguage] = useState<Language>('hinglish');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [keyBanner, setKeyBanner] = useState(false);
  const [modal, setModal] = useState<'settings' | 'summary' | 'source' | null>(null);
  const [reload, setReload] = useState(0);
  const bodyRef = useRef<HTMLElement>(null);
  const loadVersion = useRef(0);
  const activeMemberId = household?.activeMemberId;
  const reportId = route.startsWith('reports/') ? route.slice('reports/'.length) : null;
  const tab = tabs.find((name) => route === name || route.startsWith(`${name}/`)) ?? 'overview';

  const navigate = useCallback((next: string) => {
    window.location.hash = next; setRoute(next); setError('');
  }, []);
  useEffect(() => {
    const changed = () => setRoute(readRoute());
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    if (isolatedDemo) return;
    const version = ++loadVersion.current;
    setLoading(true); setError('');
    Promise.all([api.household(), api.config()]).then(([next, mode]) => {
      if (version !== loadVersion.current) return;
      setHousehold(next); setConfig(mode);
      setLanguage(next.members.find((member) => member.id === next.activeMemberId)?.explanationLanguage ?? 'hinglish');
    }).catch((error) => { if (version === loadVersion.current) { setError(errorText(error)); setHousehold(null); } })
      .finally(() => { if (version === loadVersion.current) setLoading(false); });
    return () => { loadVersion.current++; };
  }, [isolatedDemo, reload]);
  useEffect(() => {
    setOverview(null);
    if (isolatedDemo || !activeMemberId) return;
    let current = true;
    api.overview(activeMemberId).then((next) => { if (current) setOverview(next); })
      .catch((error) => { if (current) setError(errorText(error)); });
    return () => { current = false; };
  }, [isolatedDemo, activeMemberId, household?.revision, reload]);
  useEffect(() => {
    setReport(null);
    if (!reportId || !activeMemberId) return;
    let current = true;
    api.storedReport(activeMemberId, reportId).then((next) => { if (current) setReport(next); })
      .catch((error) => { if (current) setError(errorText(error)); });
    return () => { current = false; };
  }, [reportId, activeMemberId, reload]);
  useEffect(() => { setModal(null); bodyRef.current?.scrollTo({ top: 0, behavior: 'instant' }); }, [route, activeMemberId]);

  const selectMember = async (id: string) => {
    if (!household || switching || id === activeMemberId) return;
    setSwitching(true); setError('');
    try {
      const next = await api.selectMember(id, household.revision);
      setHousehold(next); setOverview(null); setReport(null);
      setLanguage(next.members.find((member) => member.id === id)?.explanationLanguage ?? 'hinglish');
      navigate(tab);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'REVISION_CONFLICT') setReload((value) => value + 1);
      setError(errorText(error));
    } finally { setSwitching(false); }
  };
  const addReport = () => {
    if (config?.mode !== 'live') setKeyBanner(true);
    else setError('Live extraction is available in Ask Labwise. Saving uploaded originals into family history is a separate upcoming feature.');
    bodyRef.current?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  if (isolatedDemo) return <VoiceDemo onBack={() => navigate('overview')} />;
  if (route === 'ask' && overview && overview.member.id === activeMemberId && overview.voiceReport) {
    return <VoiceDemo key={activeMemberId} initialReport={overview.voiceReport} initialLanguage={language} onBack={() => { navigate('overview'); setReload((value) => value + 1); }} />;
  }
  const current = overview?.member.id === activeMemberId ? overview : null;
  const member = household?.members.find((member) => member.id === activeMemberId);
  const openReport = (id: string) => navigate(`reports/${id}`);

  return <div className="app" style={themeVariables}>
    <a className="skip-link" href="#record-main" onClick={(event) => { event.preventDefault(); bodyRef.current?.focus(); }}>Skip to family record</a>
    <div className="page-shell household-shell">
      <div className="home-header">
        <HeaderBar config={config} language={language} onLanguage={setLanguage} onSettings={() => setModal('settings')} />
        {household && <div className="family-switcher" role="group" aria-label="Family members">
          {household.members.map((person) => <button key={person.id} className="family-chip" aria-pressed={person.id === activeMemberId} disabled={switching || loading} onClick={() => void selectMember(person.id)}>
            <span className="avatar" aria-hidden="true">{person.name.charAt(0)}</span><span>{person.name.split(' ')[0]}<small>{person.relationship}</small></span>
          </button>)}
          <button className="family-chip manage-family" aria-label="Manage family" onClick={() => navigate('family')}>＋</button>
        </div>}
      </div>
      <main className="household-content" id="record-main" tabIndex={-1} ref={bodyRef}>
        {keyBanner && <ApiKeyBanner onSettings={() => setModal('settings')} onDismiss={() => setKeyBanner(false)} />}
        {error && <div className="notice warning" role="alert"><p>{error}</p><button className="secondary" onClick={() => setReload((value) => value + 1)}>Retry loading</button></div>}
        {loading && <div className="paper loading" role="status">Opening your demo household…</div>}
        {!loading && household && <>
          <p className="demo-context"><span className="demo-dot" aria-hidden="true" />Fictional demo data · {dateLabel(household.demoAsOf)}</p>
          {familyPage && <FamilyPage key={route} household={household} initialEditing={route.startsWith('family/') ? route.slice(7) : undefined}
            onSaved={(next) => {
              setHousehold(next); setOverview(null); setReport(null);
              const selected = next.members.find((person) => person.id === next.activeMemberId);
              if (selected && (selected.id !== activeMemberId || selected.explanationLanguage !== member?.explanationLanguage)) setLanguage(selected.explanationLanguage);
            }} onBack={() => navigate('overview')} />}
          {!familyPage && !activeMemberId && <div className="paper empty-state"><h2>No family member selected</h2><p>Choose a family member above to open their records.</p></div>}
          {!familyPage && member && !current && !error && <div className="paper loading" role="status">Opening {member.name.split(' ')[0]}'s records…</div>}
          {!familyPage && current && <>
            {route === 'ask' && !current.voiceReport ? <section className="paper empty-state"><h2>No reviewed readings to discuss yet</h2><p>Ask only uses this member's reviewed readings. It will not substitute Rajesh's sample.</p><button className="secondary" onClick={() => navigate('overview')}>Back to overview</button></section> : <>
              {tab === 'overview' && <>
                <div className="screen-heading"><h2>{current.member.name.split(' ')[0]}'s health record</h2><button className="profile-entry text-button" aria-label={`Open ${current.member.name}'s profile`} onClick={() => navigate(`family/${current.member.id}`)}>{current.member.relationship} · {current.member.ageYears} years · View profile ›</button></div>
                <button className="primary full add-report" onClick={addReport}>+ Add report</button>
                {current.latestReviewedReport ? <button className="paper latest-card" onClick={() => openReport(current.latestReviewedReport!.id)}>
                  <span className="eyebrow">Latest reviewed report</span><strong>{current.latestReviewedReport.labName ?? 'Lab not provided'}</strong>
                  <span className="small muted">{dateLabel(current.latestReviewedReport.reportDate)} · {current.latestReviewedReport.readingsCount} readings</span>
                  <span className={`range-strip ${current.latestReviewedReport.outsideRangeCount ? 'outside' : ''}`}>{current.latestReviewedReport.outsideRangeCount ? `${current.latestReviewedReport.outsideRangeCount} results outside lab reference ranges` : 'No outside-range flags · review the full report'}</span>
                </button> : <section className="paper empty-state"><h3>A clearer picture starts with a report</h3><p>No reviewed reports for {current.member.name.split(' ')[0]} yet. Nothing has been assumed.</p></section>}
                {!!current.highlights.length && <section><h3 className="section-title">A few results to discuss</h3><div className="reading-list">{current.highlights.map((row) => <ReadingRow key={row.id} row={row} />)}</div></section>}
                {!!current.attention.length && <section><h3 className="section-title">Needs your attention</h3><ReportList reports={current.attention} onOpen={openReport} /></section>}
                <button className="paper doctor-teaser" onClick={() => navigate('doctor')}><strong>Make your next visit count</strong><span className="small muted">Bring a clear, one-page summary to your doctor.</span><span className="teaser-link">Prepare for the visit →</span></button>
              </>}
              {tab === 'reports' && (reportId ? <>
                <button className="text-button back-link" onClick={() => navigate('reports')}>← Report history</button>
                {!report && !error && <p role="status">Opening report…</p>}
                {report && report.memberId === activeMemberId && <>
                  <div className="screen-heading"><h2>{report.title}</h2><p>{report.labName ?? 'Lab not provided'} · {dateLabel(report.reportDate)}</p></div>
                  <p className="badge amber">{reportState[report.status]}</p>
                  <p className="notice report-provenance">{report.demoNote}</p>
                  {report.sourceAvailable ? <button className="secondary full source-button" onClick={() => setModal('source')}>View demo source · 1 page</button>
                    : <p className="small muted section-title">No source document supplied for this processing/failure example.</p>}
                  <div className="reading-list">{report.readings.map((row) => <ReadingRow key={row.id} row={row} />)}</div>
                </>}
              </> : <>
                <div className="screen-heading"><h2>Report history</h2><p className="muted">{current.member.name} · {current.reports.length} reports</p></div>
                <button className="primary full add-report" onClick={addReport}>+ Add report</button>
                {current.reports.length ? <ReportList reports={current.reports} onOpen={openReport} /> : <div className="paper empty-state"><h3>No reports yet</h3><p>This member has an empty demo history. Reports are not borrowed from another family member.</p></div>}
              </>)}
              {tab === 'trends' && <TrendsPage member={current.member} onReport={openReport} />}
              {tab === 'doctor' && <>
                <div className="screen-heading"><h2>Your next doctor visit</h2><p className="muted">A calmer conversation, grounded in the report.</p></div>
                <div className="paper doctor-visit"><h3>1-Page Doctor Summary</h3><p>{current.voiceReport ? `Bring ${current.member.name.split(' ')[0]}'s reviewed demo readings, lab ranges and useful questions.` : 'There are no reviewed readings for this member yet. No summary will be invented.'}</p>
                  {current.voiceReport && <button className="primary full" onClick={() => setModal('summary')}>View doctor summary</button>}
                  <p className="small muted">Generated locally without an API key. PDF text is English-only.</p>
                </div>
              </>}
            </>}
            <p className="household-safety">Demo records, not a diagnosis. Lab ranges are not clinical severity scores. Discuss results with a qualified doctor.</p>
          </>}
        </>}
      </main>
      <button id="app-launcher" className="ask-launcher" aria-label="Ask Labwise" disabled={!current || switching} onClick={() => navigate('ask')}>Ask</button>
      <nav id="app-bottom-nav" className="bottom-nav" aria-label="Main navigation">{tabs.map((name) => <button key={name} aria-current={tab === name ? 'page' : undefined} onClick={() => navigate(name)}><NavIcon name={name} /><span>{name === 'doctor' ? 'Doctor' : name.charAt(0).toUpperCase() + name.slice(1)}</span></button>)}</nav>
    </div>
    {modal === 'settings' && <SettingsModal config={config} onSave={async (key) => { setSessionKey(key); setConfig(await api.config()); setKeyBanner(false); }} onClose={() => setModal(null)} />}
    {modal === 'source' && report?.memberId === activeMemberId && report && <SourceViewer report={report} onClose={() => setModal(null)} />}
    {modal === 'summary' && current?.voiceReport && <DoctorSummaryModal report={current.voiceReport} language={language} onClose={() => setModal(null)} />}
  </div>;
}
