/**
 * Web Speech implementations can leave confidence at their default zero even for
 * a final, non-empty transcript. Treat that sentinel (or an unusable score) as
 * unavailable, not proof of silence. Text still goes through backend intent and
 * report-grounding guards. Preserve positive low scores for user confirmation.
 *
 * Browser-only: never apply this to Gemini STT or server-supplied confidence.
 */
export function recognitionConfidence(score: unknown): number | undefined {
  return typeof score === 'number' && Number.isFinite(score) && score > 0 && score <= 1
    ? score : undefined;
}
