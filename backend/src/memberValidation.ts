import { ApiError, isRecord, parseLanguage } from './contracts.js';
import type { MemberDraft } from './householdContracts.js';

const invalid = (message: string) => new ApiError(400, 'INVALID_MEMBER', message);
function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw invalid(`${field} must contain 1–${max} readable characters`);
  }
  return value.trim();
}
function items(value: unknown, field: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max) throw invalid(`${field} must be a list of at most ${max} items`);
  const result = value.map((value) => text(value, field, 80));
  return [...new Map(result.map((value) => [value.toLocaleLowerCase('en'), value])).values()];
}
export function parseMember(value: unknown, asOf: string): MemberDraft {
  if (!isRecord(value)) throw invalid('Provide a demo member profile');
  const name = text(value.name, 'Name', 80), relationship = text(value.relationship, 'Relationship', 40);
  const birth = value.dateOfBirth;
  if (typeof birth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birth)
    || !Number.isFinite(Date.parse(`${birth}T00:00:00Z`)) || new Date(`${birth}T00:00:00Z`).toISOString().slice(0, 10) !== birth
    || birth > asOf) {
    throw invalid(`Use a valid birth date on or before the demo date ${asOf}, within the last 130 years`);
  }
  const age = Number(asOf.slice(0, 4)) - Number(birth.slice(0, 4)) - (asOf.slice(5) < birth.slice(5) ? 1 : 0);
  if (age > 130) throw invalid('Age must be at most 130 at the demo date');
  if (!['female', 'male', 'not_specified'].includes(String(value.sex))) throw invalid('Choose female, male, or not_specified');
  const language = parseLanguage(value.explanationLanguage);
  return {
    name, relationship, dateOfBirth: birth, sex: value.sex as MemberDraft['sex'], explanationLanguage: language,
    conditions: items(value.conditions, 'Conditions', 12), diet: value.diet === null ? null : text(value.diet, 'Diet', 80),
    cuisines: items(value.cuisines, 'Cuisines', 8),
  };
}
