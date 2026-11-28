// Type-only sharing keeps the wire contract exact without bundling backend code or pdf-lib.
export type { Answer, Biomarker, Intent, Language, MarkerStatus, Report, Transcription } from '../../backend/src/contracts';
export type { Household, MemberProfile, MemberDraft, MemberOverview, MemberTrends, TrendSeries, TrendPoint, ReportHistoryItem, StoredReport, StoredReading, ActiveMemberRequest, Capabilities, Capability, ReportState, Verification, RangeStatus } from '../../backend/src/householdContracts';
export interface Config { mode: 'demo' | 'live'; hasServerKey: boolean }
