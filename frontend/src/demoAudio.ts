import manifest from '../public/demo-audio/manifest.json' with { type: 'json' };
import type { Language } from './contracts';

/** Local mic-failure prompts use the same verified text as backend confirmations. */
export function demoConfirmation(language: Language) {
  return manifest.find((clip) => clip.language === language && clip.intent === 'confirmation');
}
