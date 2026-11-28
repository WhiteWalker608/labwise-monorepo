import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, getSessionKey, setSessionKey } from './api';
import type { Answer, Config, Language, Report } from './contracts';
import { copy } from './copy';
import { demoConfirmation } from './demoAudio';
import { themeVariables } from './theme';
import { recognize, startRecording, usePlayback, type Listening, type Recording } from './voice';
import { pickReportFile, validateReportFile } from './filePicker';
import { HeaderBar } from './components/HeaderBar';
import { ApiKeyBanner, SettingsModal } from './components/ApiKeyBanner';
import { ReportCard } from './components/ReportCard';
import { VoiceHero, type MicState } from './components/VoiceHero';
import { AnswerPanel } from './components/AnswerPanel';
import { DoctorSummaryModal } from './components/DoctorSummaryModal';
import './styles.css';

export default function VoiceDemo({ initialReport, initialLanguage = 'hinglish', onBack }: {
  initialReport?: Report; initialLanguage?: Language; onBack?: () => void;
}) {
  const [config, setConfig] = useState<Config | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const sample = useRef<Report | null>(null);
  const [customReport, setCustomReport] = useState(false);
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [heard, setHeard] = useState('');
  const [guardrail, setGuardrail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [keyBanner, setKeyBanner] = useState(false);
  const [modal, setModal] = useState<'settings' | 'summary' | null>(null);
  const [mic, setMic] = useState<MicState>('idle');
  const listening = useRef<Listening | null>(null);
  const recorder = useRef<Recording | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const operation = useRef(0);
  const loadVersion = useRef(0);
  const text = copy[language];
  const playback = usePlayback(answer, config?.mode === 'live');

  const releaseMic = useCallback(() => {
    clearTimeout(timer.current);
    listening.current?.cancel(); listening.current = null;
    recorder.current?.cancel(); recorder.current = null;
  }, []);
  const cancel = useCallback(() => {
    operation.current += 1; releaseMic(); setMic('idle'); setBusy(false); setUploading(false); playback.stop();
  }, [releaseMic, playback.stop]);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const keyAtStart = getSessionKey();
    setLoading(true); setError('');
    try {
      const [nextConfig, nextSample] = await Promise.all([api.config(), initialReport ? Promise.resolve(initialReport) : api.sampleReport()]);
      if (version !== loadVersion.current) return;
      if (keyAtStart === getSessionKey()) setConfig(nextConfig);
      sample.current = nextSample; setReport(nextSample); setCustomReport(false);
    } catch (error) {
      if (version === loadVersion.current) setError(error instanceof Error ? error.message : 'Could not load the report.');
    } finally { if (version === loadVersion.current) setLoading(false); }
  }, [initialReport]);
  useEffect(() => {
    void load();
    return () => { loadVersion.current += 1; operation.current += 1; releaseMic(); };
  }, [load, releaseMic]);
  useEffect(() => {
    document.documentElement.lang = language === 'hindi' ? 'hi' : 'en-IN';
  }, [language]);
  useEffect(() => {
    const hidden = () => { if (document.hidden) cancel(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, [cancel]);

  const handleError = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'API_KEY_NOT_SET') {
      setKeyBanner(true); setConfig({ mode: 'demo', hasServerKey: false }); return;
    }
    setError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
  };
  const confirm = () => {
    releaseMic(); setMic('idle'); setBusy(false); setHeard(''); setGuardrail(text.micMissing);
    const clip = demoConfirmation(language);
    setAnswer({
      status: 'needs_confirmation', needsConfirmation: true, language, intent: null,
      spokenText: clip?.spokenText ?? `${text.retry} ${text.disclaimer}`, disclaimer: text.disclaimer,
      ...(config?.mode === 'demo' && clip ? { audioUrl: clip.audioUrl } : {}),
      jargonNotes: [], highlightedMarkerIds: [], suggestedDoctorQuestions: [], quickTapChips: text.chips,
    });
  };
  const ask = async (question: string, confidence?: number) => {
    if (!report) return;
    cancel();
    const version = ++operation.current;
    setBusy(true); setAnswer(null); setGuardrail(''); setError(''); setHeard(question);
    try {
      const next = await api.ask(report, question, language, confidence);
      if (version !== operation.current) return;
      setAnswer(next);
      if (next.needsConfirmation) setGuardrail(text.retry);
    } catch (error) { if (version === operation.current) handleError(error); }
    finally { if (version === operation.current) setBusy(false); }
  };
  const finishRecording = async () => {
    clearTimeout(timer.current);
    const active = recorder.current;
    if (!active) return;
    recorder.current = null; setMic('idle'); setBusy(true);
    const version = operation.current;
    try {
      const audio = await active.stop();
      if (version !== operation.current) return;
      if (!audio) { confirm(); return; }
      const result = await api.transcribe(audio, language);
      if (version !== operation.current) return;
      if (result.needsConfirmation || !result.transcript?.trim()) { confirm(); return; }
      await ask(result.transcript, result.confidence);
    } catch (error) { if (version === operation.current) { confirm(); handleError(error); } }
    finally { if (version === operation.current) setBusy(false); }
  };
  const toggleMic = async () => {
    if (mic === 'recording') { await finishRecording(); return; }
    if (mic === 'listening') { listening.current?.finish(); return; }
    if (!config) return;
    cancel(); setGuardrail(''); setAnswer(null); setHeard(''); setError('');
    const version = operation.current;
    const browserRecognition = () => {
      setMic('listening');
      listening.current = recognize(language, (question, confidence) => {
        if (version === operation.current) void ask(question, confidence);
      }, () => { if (version === operation.current) confirm(); });
    };
    if (config.mode === 'demo') browserRecognition();
    else {
      setMic('preparing');
      const recording = await startRecording();
      if (version !== operation.current) { recording?.cancel(); return; }
      if (!recording) { browserRecognition(); return; }
      recorder.current = recording; setMic('recording');
      timer.current = setTimeout(() => void finishRecording(), 15_000);
    }
  };
  const changeLanguage = (next: Language) => {
    cancel(); setLanguage(next); setAnswer(null); setGuardrail(''); setHeard(''); setError('');
  };
  const openSettings = () => { cancel(); setModal('settings'); };
  const saveKey = async (key: string) => {
    cancel(); setAnswer(null); setGuardrail(''); setHeard(''); setSessionKey(key); setConfig(null);
    const checked = await api.config();
    setConfig(checked); setKeyBanner(false); setError('');
  };
  const upload = async () => {
    if (config?.mode !== 'live') { setKeyBanner(true); return; }
    cancel();
    const version = operation.current;
    const file = await pickReportFile();
    if (!file || version !== operation.current) return;
    const validation = validateReportFile(file);
    if (validation) { setError(validation); return; }
    setUploading(true); setError('');
    try {
      const next = await api.extract(file);
      if (version !== operation.current) return;
      setReport(next); setCustomReport(true); setAnswer(null); setGuardrail(''); setHeard('');
    } catch (error) { if (version === operation.current) handleError(error); }
    finally { if (version === operation.current) setUploading(false); }
  };

  return <div className="app" style={themeVariables}>
    <a className="skip-link" href="#main" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to report</a>
    <div className="page-shell">
      {onBack && <button className="voice-back text-button" onClick={() => { cancel(); onBack(); }}>← Back to family record</button>}
      <HeaderBar config={config} language={language} onLanguage={changeLanguage} onSettings={openSettings} />
      <main id="main" tabIndex={-1}>
        <p className="intro">Your report. A simpler conversation.</p>
        {keyBanner && <ApiKeyBanner onSettings={openSettings} onDismiss={() => setKeyBanner(false)} />}
        {error && <div className="notice warning" role="alert"><p>{error}</p><button className="text-button" onClick={() => setError('')}>Dismiss</button></div>}
        {loading && <div className="paper loading" role="status">Opening your sample report…</div>}
        {!loading && !report && <div className="paper loading"><p>Your report could not be loaded. No readings have been assumed.</p><button className="primary" onClick={() => void load()}>Retry connection</button></div>}
        {report && <>
          <ReportCard report={report} text={text} uploading={uploading} onUpload={() => void upload()} onReset={customReport ? () => {
            cancel(); setReport(sample.current); setCustomReport(false); setAnswer(null); setGuardrail(''); setHeard(''); setError('');
          } : undefined} />
          {config?.mode === 'live' && <p className="small muted live-note">Live AI: uploads, recorded speech, and the active report are sent to Gemini to answer your questions. Check extracted readings against your original report.</p>}
          {!config && <button className="secondary full" onClick={() => void api.config().then(setConfig).catch(handleError)}>Retry mode check</button>}
          <VoiceHero text={text} mic={mic} busy={busy || uploading || !config} guardrail={guardrail} chips={answer?.quickTapChips ?? text.chips} onMic={() => void toggleMic()} onAsk={(question) => void ask(question)} onOverall={() => void ask(language === 'hindi' ? 'पूरी रिपोर्ट का सारांश' : 'overall summary')} />
          <AnswerPanel answer={answer} report={report} text={text} playback={playback} heard={heard} />
          <button className="primary full summary-cta" onClick={() => { cancel(); setModal('summary'); }}>{text.summary} <span aria-hidden="true">↗</span></button>
        </>}
        <footer><strong>Made for understanding. Not self-diagnosis.</strong><p>Sample badges are report labels, not clinical severity scores. Microphone recognition may use your browser’s speech service. Quick-tap questions need no microphone.</p></footer>
      </main>
    </div>
    {modal === 'settings' && <SettingsModal config={config} onSave={saveKey} onClose={() => setModal(null)} />}
    {modal === 'summary' && report && <DoctorSummaryModal report={report} language={language} onClose={() => setModal(null)} />}
  </div>;
}
