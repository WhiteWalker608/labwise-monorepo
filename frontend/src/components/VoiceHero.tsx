import type { Copy } from '../copy';
export type MicState = 'idle' | 'preparing' | 'listening' | 'recording';

export function Waveform({ active }: { active: boolean }) {
  return <span className={`waveform ${active ? 'active' : ''}`} aria-hidden="true">{[10, 22, 14, 28, 18, 24, 10].map((height, index) => <i key={index} style={{ height, animationDelay: `${index * 90}ms` }} />)}</span>;
}
export function VoiceHero({ text, mic, busy, guardrail, chips, onMic, onAsk, onOverall }: {
  text: Copy; mic: MicState; busy: boolean; guardrail: string; chips: string[];
  onMic(): void; onAsk(question: string): void; onOverall(): void;
}) {
  const active = mic === 'listening' || mic === 'recording';
  return <section className="voice-hero" aria-labelledby="voice-heading">
    <h2 id="voice-heading" className="eyebrow">02 / {text.ask}</h2>
    <div className="mic-stage">
      <button className={`mic ${active ? 'listening' : ''}`} aria-label={active ? 'Finish recording' : `${text.boli} — ask by voice`} aria-pressed={active} onClick={onMic} disabled={busy || mic === 'preparing'}>
        {active ? <Waveform active /> : <svg width="28" height="32" viewBox="0 0 24 28" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="8" y="1" width="8" height="16" rx="4"/><path d="M4 12v2a8 8 0 0 0 16 0v-2M12 22v5M7 27h10"/></svg>}
        <span>{text.boli}</span>
      </button>
      <p className="mic-caption" role="status">{busy ? text.thinking : mic === 'preparing' ? text.ready : active ? text.listening : text.prompt}</p>
    </div>
    {guardrail && <div className="notice warning guardrail" role="alert"><strong>{text.guard}</strong><p>{guardrail}</p></div>}
    <p className="small muted">{text.chipsLabel}</p>
    <div className="chips">{chips.map((question, index) => <button key={question} className="chip" disabled={busy || mic !== 'idle'} onClick={() => onAsk(question)}><span className="chip-number" aria-hidden="true">0{index + 1}</span><span>{question}</span><span aria-hidden="true">↗</span></button>)}</div>
    <button className="text-button full" disabled={busy || mic !== 'idle'} onClick={onOverall}>{text.overall} <span aria-hidden="true">→</span></button>
  </section>;
}
