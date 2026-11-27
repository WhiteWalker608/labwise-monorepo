/** Whitespace words with UTF-16 offsets compatible with speechSynthesis boundary events. */
export function captionWords(text: string) {
  return [...text.matchAll(/\S+/gu)].map((match) => ({ text: match[0], start: match.index,
    // Approximate pacing only: Gemini audio has no word-alignment timestamps.
    weight: Math.max(1, Math.min(4, match[0].replace(/[^\p{L}\p{N}]/gu, '').length / 4)) }));
}

export function wordAtProgress(text: string, currentTime: number, duration: number): number {
  const words = captionWords(text);
  if (!words.length || !Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return -1;
  if (currentTime >= duration) return words.length;
  const target = Math.max(0, currentTime / duration) * words.reduce((sum, word) => sum + word.weight, 0);
  let passed = 0;
  for (const [index, word] of words.entries()) { passed += word.weight; if (target < passed) return index; }
  return words.length - 1;
}

export function wordAtBoundary(text: string, charIndex: number): number {
  if (!Number.isFinite(charIndex) || charIndex < 0) return -1;
  const words = captionWords(text);
  if (charIndex >= text.length) return words.length;
  for (let index = words.length - 1; index >= 0; index--) if (words[index]!.start <= charIndex) return index;
  return -1;
}
