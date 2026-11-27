import { useCallback, useEffect, useRef, useState } from 'react';
import type { Answer, Language } from './contracts';

interface SpeechResult { isFinal: boolean; 0: { transcript: string; confidence: number } }
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
export interface Listening { finish(): void; cancel(): void }

export function recognize(language: Language, result: (text: string, confidence?: number) => void, unavailable: () => void): Listening | null {
  const browser = window as SpeechWindow;
  const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  if (!Constructor) { unavailable(); return null; }
  const recognition = new Constructor();
  recognition.lang = language === 'english' ? 'en-IN' : 'hi-IN';
  recognition.continuous = false;
  recognition.interimResults = false;
  let settled = false;
  let timer: ReturnType<typeof setTimeout>;
  const cleanup = () => {
    settled = true; clearTimeout(timer);
    recognition.onresult = null; recognition.onerror = null; recognition.onend = null;
    try { recognition.abort(); } catch { /* already stopped */ }
  };
  const fail = () => { if (settled) return; cleanup(); unavailable(); };
  recognition.onresult = (event) => {
    if (settled) return;
    const final = Array.from(event.results).find((item) => item.isFinal)?.[0];
    if (!final?.transcript.trim()) { fail(); return; }
    cleanup(); result(final.transcript.trim(), final.confidence);
  };
  recognition.onerror = fail;
  recognition.onend = fail;
  timer = setTimeout(fail, 15_000);
  try { recognition.start(); } catch { fail(); return null; }
  return {
    finish: () => { try { recognition.stop(); } catch { fail(); } },
    cancel: cleanup,
  };
}

export interface Recording { stop(): Promise<Blob | null>; cancel(): void }
export async function startRecording(): Promise<Recording | null> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return null;
  let stream: MediaStream | undefined;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    let failed = false;
    let resolveStop: ((blob: Blob | null) => void) | undefined;
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { failed = true; release(); resolveStop?.(null); };
    recorder.onstop = () => {
      release();
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      resolveStop?.(!failed && blob.size >= 800 ? blob : null);
    };
    recorder.start();
    const started = Date.now();
    const cancel = () => {
      failed = true;
      if (recorder.state !== 'inactive') recorder.stop();
      release(); resolveStop?.(null);
    };
    // Privacy backstop even if the UI is interrupted. Normal UI stops and submits at 15 seconds.
    const safetyTimer = setTimeout(cancel, 20_000);
    return {
      stop: () => new Promise((resolve) => {
        clearTimeout(safetyTimer);
        resolveStop = resolve;
        if (Date.now() - started < 600 || recorder.state === 'inactive') { cancel(); resolve(null); return; }
        recorder.stop();
      }),
      cancel: () => { clearTimeout(safetyTimer); cancel(); },
    };
  } catch { stream?.getTracks().forEach((track) => track.stop()); return null; }
}

type PlaybackState = 'idle' | 'speaking' | 'paused' | 'unavailable';
export function usePlayback(answer: Answer | null) {
  const [status, setStatus] = useState<PlaybackState>('idle');
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = useCallback(() => {
    clearTimeout(timer.current);
    if (utterance.current) { utterance.current.onend = null; utterance.current.onerror = null; utterance.current.onstart = null; }
    utterance.current = null;
    window.speechSynthesis?.cancel();
    setStatus('idle');
  }, []);
  const play = useCallback(() => {
    stop();
    if (!answer) return;
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') { setStatus('unavailable'); return; }
    const speech = new SpeechSynthesisUtterance(answer.spokenText);
    const preferred = answer.language === 'english' ? 'en-IN' : 'hi-IN';
    speech.lang = preferred;
    const voices = window.speechSynthesis.getVoices();
    speech.voice = voices.find((voice) => voice.lang.toLowerCase() === preferred.toLowerCase())
      ?? voices.find((voice) => voice.lang.startsWith(preferred.slice(0, 2))) ?? null;
    speech.rate = 1; speech.pitch = 1;
    speech.onstart = () => { clearTimeout(timer.current); setStatus('speaking'); };
    speech.onend = () => { clearTimeout(timer.current); setStatus('idle'); };
    speech.onerror = () => { clearTimeout(timer.current); setStatus('unavailable'); };
    utterance.current = speech;
    // Autoplay may be blocked; keep a visible, user-initiated Play button in that case.
    timer.current = setTimeout(() => { if (!window.speechSynthesis.speaking) setStatus('idle'); }, 2000);
    try { window.speechSynthesis.speak(speech); } catch { setStatus('unavailable'); }
  }, [answer, stop]);
  useEffect(() => { play(); return stop; }, [play, stop]);
  const toggle = () => {
    if (!window.speechSynthesis) { setStatus('unavailable'); return; }
    if (status === 'speaking') { window.speechSynthesis.pause(); setStatus('paused'); }
    else if (status === 'paused') { window.speechSynthesis.resume(); setStatus('speaking'); }
    else play();
  };
  return { status, toggle, replay: play, stop };
}
export type Playback = ReturnType<typeof usePlayback>;
