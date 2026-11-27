import type { Answer, Report } from '../contracts';
import type { Copy } from '../copy';
import type { Playback } from '../voice';
import { Badge } from './ReportCard';
import { Waveform } from './VoiceHero';

export function AnswerPanel({ answer, report, text, playback, heard }: {
  answer: Answer | null; report: Report; text: Copy; playback: Playback; heard: string;
}) {
  const highlighted = new Set(answer?.needsConfirmation ? [] : answer?.highlightedMarkerIds ?? []);
  // Never show stale marker claims on confirmation. Before the first answer, show report flags.
  const markers = answer?.needsConfirmation ? [] : report.biomarkers.filter((marker) => answer ? highlighted.has(marker.id) : marker.status !== 'green');
  const speaking = playback.status === 'speaking';
  return <section aria-labelledby="answer-heading" className="answer-section">
    <h2 id="answer-heading" className="eyebrow">03 / {text.answer}</h2>
    <div className="paper answer-panel">
      {answer ? <>
        <div className="player">
          <button className="primary" onClick={playback.toggle} disabled={playback.status === 'loading'}>{speaking ? text.pause : playback.status === 'paused' ? text.resume : text.play}</button>
          <Waveform active={speaking} />
          <button className="text-button" onClick={playback.replay} disabled={playback.status === 'loading'}>{text.replay}</button>
        </div>
        <p className="small muted" role="status">{playback.status === 'loading' ? text.audioLoading : speaking ? text.speaking : playback.status === 'paused' ? text.paused : playback.status === 'unavailable' ? text.unavailable : text.idle}</p>
        {heard && <p className="heard small muted">“{heard}”</p>}
        <p className="spoken-text" lang={answer.language === 'hindi' ? 'hi' : 'en-IN'}>{answer.spokenText}</p>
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
