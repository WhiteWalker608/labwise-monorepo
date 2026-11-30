import { useCallback, useEffect, useRef, useState } from 'react';
import type { Answer, Language } from './contracts';
import { api } from './api';
import { recordingToWav } from './audio';
import { captionWords, wordAtBoundary, wordAtProgress } from './captions';
import { recognitionConfidence } from './recognitionConfidence';

interface SpeechResult { isFinal: boolean; 0: { transcript: string; confidence?: number } }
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
    cleanup(); result(final.transcript.trim(), recognitionConfidence(final.confidence));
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
      if (failed || blob.size < 800) resolveStop?.(null);
      else void recordingToWav(blob).then((wav) => resolveStop?.(failed ? null : wav)).catch(() => resolveStop?.(null));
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

type PlaybackState = 'idle' | 'loading' | 'speaking' | 'paused' | 'unavailable';
export function usePlayback(answer: Answer | null, live = false) {
  const [status, setStatus] = useState<PlaybackState>('idle');
  const [wordIndex, setWordIndex] = useState(-1);
  const [progress, setProgress] = useState(0);
  const state = useRef<PlaybackState>('idle');
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const epoch = useRef(0);
  const elapsed = useRef(0);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clock = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const setState = useCallback((next: PlaybackState) => { state.current = next; setStatus(next); }, []);
  const disposeAudio = useCallback(() => {
    if (audio.current) {
      audio.current.onended = null; audio.current.onerror = null; audio.current.onplaying = null;
      audio.current.ontimeupdate = null; audio.current.onloadedmetadata = null; audio.current.onseeked = null;
      audio.current.pause(); audio.current.removeAttribute('src'); audio.current.load(); audio.current = null;
    }
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);
  const stop = useCallback(() => {
    epoch.current++; pending.current?.abort(); pending.current = null; disposeAudio();
    clearTimeout(timer.current); clearInterval(clock.current);
    if (utterance.current) {
      utterance.current.onend = null; utterance.current.onerror = null;
      utterance.current.onstart = null; utterance.current.onboundary = null;
    }
    utterance.current = null; elapsed.current = 0;
    window.speechSynthesis?.cancel();
    setState('idle'); setWordIndex(-1); setProgress(0);
  }, [disposeAudio, setState]);
  const play = useCallback(async () => {
    stop();
    if (!answer) return;
    const version = epoch.current;
    const words = captionWords(answer.spokenText);
    const complete = () => {
      if (version !== epoch.current) return;
      clearTimeout(timer.current); clearInterval(clock.current);
      setState('idle'); setWordIndex(words.length); setProgress(1);
    };
    let fellBack = false;
    const browserVoice = () => {
      if (version !== epoch.current || fellBack) return;
      fellBack = true; disposeAudio(); clearTimeout(timer.current); clearInterval(clock.current);
      setWordIndex(-1); setProgress(0);
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') { setState('unavailable'); return; }
      const speech = new SpeechSynthesisUtterance(answer.spokenText);
      const preferred = answer.language === 'english' ? 'en-IN' : 'hi-IN';
      speech.lang = preferred;
      const voices = window.speechSynthesis.getVoices();
      speech.voice = voices.find((voice) => voice.lang.toLowerCase() === preferred.toLowerCase())
        ?? voices.find((voice) => voice.lang.startsWith(preferred.slice(0, 2))) ?? null;
      speech.rate = 1; speech.pitch = 1;
      let lastBoundary = -Infinity;
      const estimateSeconds = Math.max(1, words.length / 2.2);
      speech.onstart = () => {
        if (version !== epoch.current) return;
        clearTimeout(timer.current); setState('speaking'); setWordIndex(0);
        elapsed.current = 0; started.current = performance.now();
        clock.current = setInterval(() => {
          if (version !== epoch.current || state.current !== 'speaking') return;
          const seconds = (elapsed.current + performance.now() - started.current) / 1000;
          // Prefer real boundary events; estimate only when the browser does not provide them.
          if (seconds - lastBoundary > 1.5) {
            setWordIndex(Math.min(words.length - 1, wordAtProgress(answer.spokenText, seconds, estimateSeconds)));
            setProgress(Math.min(.98, seconds / estimateSeconds));
          }
        }, 120);
      };
      speech.onboundary = (event) => {
        if (version !== epoch.current || state.current !== 'speaking') return;
        const index = wordAtBoundary(answer.spokenText, event.charIndex);
        if (index < 0) return;
        lastBoundary = (elapsed.current + performance.now() - started.current) / 1000;
        setWordIndex(index); setProgress(Math.min(.98, index / Math.max(1, words.length)));
      };
      speech.onend = complete;
      speech.onerror = () => {
        if (version !== epoch.current) return;
        clearTimeout(timer.current); clearInterval(clock.current); setState('unavailable');
      };
      utterance.current = speech; setState('idle');
      timer.current = setTimeout(() => { if (version === epoch.current && !window.speechSynthesis.speaking) setState('idle'); }, 2000);
      try { window.speechSynthesis.speak(speech); } catch { setState('unavailable'); }
    };
    const bundled = !live && answer.audioUrl && /^\/demo-audio\/[a-z0-9-]+\.(m4a|mp3)$/u.test(answer.audioUrl) ? answer.audioUrl : null;
    if (!live && !bundled) { browserVoice(); return; }
    setState('loading');
    const controller = new AbortController(); pending.current = controller;
    try {
      let source = bundled;
      if (live) {
        const blob = await api.speech(answer.spokenText, controller.signal);
        if (version !== epoch.current) return;
        url.current = URL.createObjectURL(blob); source = url.current;
      }
      const player = new Audio(source!); audio.current = player;
      const update = () => {
        if (version !== epoch.current || !Number.isFinite(player.duration) || player.duration <= 0) return;
        setWordIndex(wordAtProgress(answer.spokenText, player.currentTime, player.duration));
        setProgress(Math.max(0, Math.min(1, player.currentTime / player.duration)));
      };
      player.ontimeupdate = update; player.onloadedmetadata = update; player.onseeked = update;
      player.onplaying = () => {
        if (version !== epoch.current) return;
        clearTimeout(timer.current); clearInterval(clock.current); setState('speaking'); update();
        clock.current = setInterval(() => { if (state.current === 'speaking') update(); }, 120);
      };
      player.onended = complete;
      player.onerror = browserVoice;
      // A missing/never-loading static asset must not leave the user stuck at "Preparing audio".
      timer.current = setTimeout(browserVoice, 10_000);
      try { await player.play(); }
      catch (error) {
        if (version !== epoch.current) return;
        if (bundled && error instanceof DOMException && error.name === 'NotAllowedError') {
          // Autoplay permission is not a load failure: let the user's Play gesture start the clip.
          clearTimeout(timer.current); setState('idle');
        } else browserVoice();
      }
    } catch { browserVoice(); }
    finally { if (version === epoch.current) pending.current = null; }
  }, [answer, live, stop, disposeAudio, setState]);
  useEffect(() => { void play(); return stop; }, [play, stop]);
  const toggle = () => {
    if (audio.current && status === 'speaking') { audio.current.pause(); setState('paused'); }
    else if (audio.current && (status === 'paused' || status === 'idle')) {
      void audio.current.play().catch(() => { void play(); });
    } else if (status === 'speaking' && window.speechSynthesis) {
      elapsed.current += performance.now() - started.current;
      window.speechSynthesis.pause(); setState('paused');
    } else if (status === 'paused' && window.speechSynthesis) {
      started.current = performance.now(); window.speechSynthesis.resume(); setState('speaking');
    } else void play();
  };
  return { status, wordIndex, progress, toggle, replay: () => { void play(); }, stop };
}
export type Playback = ReturnType<typeof usePlayback>;
