/** Shared, types-only household API. No runtime dependency on sibling repositories. */
import type { Language, Report } from './contracts.js';

export type ReportState = 'processing' | 'needs_review' | 'ready' | 'failed';
export type Verification = 'pending' | 'confirmed' | 'corrected' | 'unverified';
export type RangeStatus = 'below' | 'within' | 'above' | 'unknown';

export interface MemberProfile {
  id: string;
  name: string;
  relationship: string;
  dateOfBirth: string;
  /** Derived by the server at the explicit demo date, not by the browser. */
  ageYears: number;
  sex: 'female' | 'male' | 'not_specified';
  explanationLanguage: Language;
  conditions: string[];
  diet: string | null;
  cuisines: string[];
  revision: number;
  isDemo: true;
}

export type MemberDraft = Pick<MemberProfile, 'name' | 'relationship' | 'dateOfBirth' | 'sex' | 'explanationLanguage' | 'conditions' | 'diet' | 'cuisines'>;

export interface Household {
  id: string;
  name: string;
  dataMode: 'demo';
  notice: string;
  demoAsOf: string;
  seedVersion: number;
  /** Compare this revision when changing the active member. */
  revision: number;
  activeMemberId: string | null;
  members: MemberProfile[];
}

export interface ReportHistoryItem {
  id: string;
  memberId: string;
  title: string;
  labName: string | null;
  collectionDate: string | null;
  issueDate: string | null;
  /** Collection date, otherwise issue date; never the upload date. */
  reportDate: string | null;
  dateBasis: 'collection' | 'issue' | 'none';
  uploadedAt: string;
  status: ReportState;
  revision: number;
  readingsCount: number;
  outsideRangeCount: number;
  needsReviewCount: number;
  isDemo: true;
  /** An honest explanation for staged processing/failure demo examples. */
  demoNote: string;
}

export interface StoredReading {
  id: string;
  rawName: string;
  valueText: string;
  valueNumeric: number | null;
  qualifier: string | null;
  unit: string;
  refRangeText: string;
  markerId: string | null;
  systemId: string | null;
  /** A range relationship, never a diagnosis or a clinical severity score. */
  rangeStatus: RangeStatus;
  verification: Verification;
  extractionConfidence: 'certain' | 'uncertain';
  /** Page in an explicitly supplied demo source; null if no source exists. */
  sourcePage: number | null;
}

export interface StoredReport extends ReportHistoryItem {
  sourceAvailable: boolean;
  readings: StoredReading[];
}

export interface MemberOverview {
  member: MemberProfile;
  reports: ReportHistoryItem[];
  latestReviewedReport: ReportHistoryItem | null;
  highlights: StoredReading[];
  attention: ReportHistoryItem[];
  voiceReport: Report | null;
  voiceNote: string;
}

export interface TrendPoint {
  reportId: string;
  date: string;
  dateBasis: 'collection' | 'issue';
  value: number;
  valueText: string;
  rangeStatus: RangeStatus;
  refRangeText: string;
}
export interface TrendSeries {
  id: string;
  markerId: string;
  name: string;
  unit: string;
  points: TrendPoint[];
}
export interface MemberTrends {
  memberId: string;
  series: TrendSeries[];
  excludedReadings: number;
  notice: string;
}

export interface ActiveMemberRequest {
  memberId: string;
  revision: number;
}

export interface Capability {
  available: boolean;
  requiresKey: boolean;
  reason: 'API_KEY_NOT_SET' | null;
  message: string | null;
}

export interface Capabilities {
  dataMode: 'demo';
  /** Key presence enables attempting a provider call; it does not validate the key. */
  features: Record<'household' | 'reportHistory' | 'demoAnswers' | 'doctorSummary'
    | 'extractReport' | 'transcribeAudio' | 'liveAnswers' | 'synthesizeSpeech', Capability>;
}
