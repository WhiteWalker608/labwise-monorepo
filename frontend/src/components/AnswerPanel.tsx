import { useEffect, useRef } from 'react';
import type { Answer, Report } from '../contracts';
import { captionWords } from '../captions';
import type { Copy } from '../copy';
import type { Playback } from '../voice';
import { Badge } from './ReportCard';
import { Waveform } from './VoiceHero';

export function AnswerPanel({ answer, report, text, playback, heard }: {
  answer: Answer | null; report: Report; text: Copy; playback: Playback; heard: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!answer) return;
    const frame = requestAnimationFrame(() => panel.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start',
    }));
    return () => cancelAnimationFrame(frame);
  }, [answer]);
  const words = captionWords(answer?.spokenText ?? '');
  const highlighted = new Set(answer?.needsConfirmation ? [] : answer?.highlightedMarkerIds ?? []);
  // Never show stale marker claims on confirmation. Before the first answer, show report flags.
  const markers = answer?.needsConfirmation ? [] : report.biomarkers.filter((marker) => answer ? highlighted.has(marker.id) : marker.status !== 'green');
  const speaking = playback.status === 'speaking';
  return <section aria-labelledby="answer-heading" className="answer-section">
    <h2 id="answer-heading" className="eyebrow">03 / {text.answer}</h2>
    <div className="paper answer-panel" ref={panel}>
      {answer ? <>
        <div className="player">
          <button className="primary" onClick={playback.toggle} disabled={playback.status === 'loading'}>{speaking ? text.pause : playback.status === 'paused' ? text.resume : text.play}</button>
          <Waveform active={speaking} />
          <button className="text-button" onClick={playback.replay} disabled={playback.status === 'loading'}>{text.replay}</button>
        </div>
        <p className="small muted" role="status">{playback.status === 'loading' ? text.audioLoading : speaking ? text.speaking : playback.status === 'paused' ? text.paused : playback.status === 'unavailable' ? text.unavailable : text.idle}</p>
        {heard && <p className="heard small muted">“{heard}”</p>}
        <div className={`caption-card ${speaking ? 'is-speaking' : ''}`} aria-labelledby="caption-heading">
          <div className="caption-heading"><h3 id="caption-heading">{text.captions}</h3><span className="caption-indicator" aria-hidden="true">●</span></div>
          <p className="small caption-hint">{speaking ? text.followVoice : text.reread}</p>
          <p className="spoken-text" lang={answer.language === 'hindi' ? 'hi' : 'en-IN'} aria-live="off">{words.map((word, index) => <span key={`${index}-${word.text}`} className={`caption-word ${index < playback.wordIndex ? 'spoken' : ''} ${index === playback.wordIndex ? 'current' : ''}`} data-word-index={index} aria-current={index === playback.wordIndex ? 'true' : undefined}>{word.text}{index < words.length - 1 ? ' ' : ''}</span>)}</p>
          <div className="caption-progress" aria-hidden="true"><span style={{ width: `${Math.round(playback.progress * 100)}%` }} /></div>
        </div>
        {answer.jargonNotes.length > 0 && <div className="jargon"><h3 className="small">{text.meaning}</h3><dl>{answer.jargonNotes.map((note) => <div key={note.term}><dt>{note.term}</dt><dd>{note.meaning}</dd></div>)}</dl></div>}
      </> : <p className="muted">{text.empty}</p>}
      <p className="disclaimer"><span aria-hidden="true">ⓘ</span> {answer?.disclaimer ?? text.disclaimer}</p>
    </div>
    {markers.length > 0 && <div className="marker-section">
      <h3 className="eyebrow">{answer ? text.markers : text.flagged}</h3>
      <div className="marker-grid">{markers.map((marker) => <article key={marker.id} data-marker-id={marker.id} data-highlighted={highlighted.has(marker.id)} className={`paper marker-card ${marker.status} ${highlighted.has(marker.id) ? 'highlighted' : ''}`}>
        <div className="marker-header"><h4>{marker.name}</h4><Badge status={marker.status} /></div>
        <p className="small muted">{marker.plainName}</p>
        <p className="measurement"><strong>{marker.value}</strong> <span>{marker.unit}</span></p>
        <p className="reference small">{text.normal}: <strong>{marker.refRange} {marker.unit}</strong></p>
        <p className="small">{marker.plainMeaning}</p>
        {highlighted.has(marker.id) && <span className="mentioned small">↳ {text.mentioned}</span>}
      </article>)}</div>
    </div>}
    {!!answer?.suggestedDoctorQuestions.length && <div className="paper doctor-questions"><h3>{text.doctor}</h3><ul>{answer.suggestedDoctorQuestions.map((question) => <li key={question}>{question}</li>)}</ul></div>}
  </section>;
}
