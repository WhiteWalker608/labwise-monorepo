import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseMember } from './memberValidation.js';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ApiError } from './contracts.js';
import type { Household, MemberProfile, MemberOverview, ReportHistoryItem, StoredReading, StoredReport } from './householdContracts.js';
import { voiceReportFor } from './householdView.js';
import { hasDemoSource } from './reportSource.js';
import { buildTrends } from './trends.js';
import { DEMO_HOUSEHOLD, DEMO_MEMBERS, DEMO_REPORTS } from './householdSeed.js';

const SCHEMA_VERSION = 1;
const HOUSEHOLD_ID = DEMO_HOUSEHOLD.id;
const SEED_ID = 'fictional-household-v1';

const schema = `
CREATE TABLE IF NOT EXISTS seed_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, demo_as_of TEXT NOT NULL,
  active_member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0), seed_version INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL, relationship TEXT NOT NULL, date_of_birth TEXT NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('female', 'male', 'not_specified')),
  explanation_language TEXT NOT NULL CHECK (explanation_language IN ('hinglish', 'hindi', 'english')),
  conditions TEXT NOT NULL CHECK (json_valid(conditions) AND json_type(conditions) = 'array'),
  diet TEXT, cuisines TEXT NOT NULL CHECK (json_valid(cuisines) AND json_type(cuisines) = 'array'),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0), position INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS members_by_household ON members(household_id, position);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  title TEXT NOT NULL, lab_name TEXT, collection_date TEXT, issue_date TEXT, uploaded_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('processing', 'needs_review', 'ready', 'failed')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0), demo_note TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS reports_by_member ON reports(member_id, uploaded_at);
CREATE TABLE IF NOT EXISTS readings (
  id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, raw_name TEXT NOT NULL, value_text TEXT NOT NULL, value_numeric REAL,
  qualifier TEXT, unit TEXT NOT NULL, ref_range_text TEXT NOT NULL, marker_id TEXT, system_id TEXT,
  range_status TEXT NOT NULL CHECK (range_status IN ('below', 'within', 'above', 'unknown')),
  verification TEXT NOT NULL CHECK (verification IN ('pending', 'confirmed', 'corrected', 'unverified')),
  extraction_confidence TEXT NOT NULL CHECK (extraction_confidence IN ('certain', 'uncertain')),
  source_page INTEGER CHECK (source_page IS NULL OR source_page > 0),
  UNIQUE(report_id, position)
) STRICT;
`;

type HouseholdRow = { id: string; name: string; demo_as_of: string; active_member_id: string | null; revision: number; seed_version: number };
type MemberRow = { id: string; name: string; relationship: string; date_of_birth: string; sex: MemberProfile['sex']; explanation_language: MemberProfile['explanationLanguage']; conditions: string; diet: string | null; cuisines: string; revision: number };
type ReportRow = { id: string; member_id: string; title: string; lab_name: string | null; collection_date: string | null; issue_date: string | null; uploaded_at: string; status: ReportHistoryItem['status']; revision: number; demo_note: string; readings_count: number; outside_count: number; review_count: number };
type ReadingRow = { id: string; raw_name: string; value_text: string; value_numeric: number | null; qualifier: string | null; unit: string; ref_range_text: string; marker_id: string | null; system_id: string | null; range_status: StoredReading['rangeStatus']; verification: StoredReading['verification']; extraction_confidence: StoredReading['extractionConfidence']; source_page: number | null };

/** Calendar-date arithmetic, not elapsed milliseconds or browser-local time. */
export function ageOn(dateOfBirth: string, asOf: string): number {
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`))
    && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
  if (!validDate(dateOfBirth) || !validDate(asOf) || dateOfBirth > asOf) throw new Error('Invalid stored birth date');
  const years = Number(asOf.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return years - (asOf.slice(5) < dateOfBirth.slice(5) ? 1 : 0);
}

function memberDto(row: MemberRow, asOf: string): MemberProfile {
  return {
    id: row.id, name: row.name, relationship: row.relationship, dateOfBirth: row.date_of_birth,
    ageYears: ageOn(row.date_of_birth, asOf), sex: row.sex, explanationLanguage: row.explanation_language,
    conditions: JSON.parse(row.conditions), diet: row.diet, cuisines: JSON.parse(row.cuisines), revision: row.revision, isDemo: true,
  };
}

function reportDto(row: ReportRow): ReportHistoryItem {
  return {
    id: row.id, memberId: row.member_id, title: row.title, labName: row.lab_name,
    collectionDate: row.collection_date, issueDate: row.issue_date,
    reportDate: row.collection_date ?? row.issue_date,
    dateBasis: row.collection_date ? 'collection' : row.issue_date ? 'issue' : 'none', uploadedAt: row.uploaded_at,
    status: row.status, revision: row.revision, readingsCount: row.readings_count,
    outsideRangeCount: row.outside_count, needsReviewCount: row.review_count, isDemo: true, demoNote: row.demo_note,
  };
}

const reportSelect = `SELECT r.*,
  (SELECT COUNT(*) FROM readings WHERE report_id = r.id) AS readings_count,
  (SELECT COUNT(*) FROM readings WHERE report_id = r.id AND range_status IN ('above', 'below')) AS outside_count,
  (SELECT COUNT(*) FROM readings WHERE report_id = r.id AND verification IN ('pending', 'unverified')) AS review_count
  FROM reports r`;

/** One installation-local demo workspace. No login, provider calls, or secret storage. */
export class HouseholdStore {
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(path = ':memory:') {
    const filename = path === ':memory:' ? path : resolve(path);
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    try {
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
      this.transaction(() => {
        const version = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
        if (version > SCHEMA_VERSION) throw new Error('Database schema is newer than this app; use the matching app version');
        if (version === 0) {
          this.db.exec(schema);
          this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
        }
        if (!this.db.prepare('SELECT id FROM seed_history WHERE id = ?').get(SEED_ID)) this.seed();
      });
      this.householdRow(); // A partial/corrupt store must fail, not silently recreate a household.
    } catch (error) { this.db.close(); throw error; }
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = work(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  private seed(): void {
    this.db.prepare('INSERT INTO households (id, name, demo_as_of, seed_version) VALUES (?, ?, ?, ?)')
      .run(HOUSEHOLD_ID, DEMO_HOUSEHOLD.name, DEMO_HOUSEHOLD.demoAsOf, DEMO_HOUSEHOLD.seedVersion);
    const memberInsert = this.db.prepare(`INSERT INTO members
      (id, household_id, name, relationship, date_of_birth, sex, explanation_language, conditions, diet, cuisines, position)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const [position, member] of DEMO_MEMBERS.entries()) {
      memberInsert.run(member.id, HOUSEHOLD_ID, member.name, member.relationship, member.dateOfBirth, member.sex,
        member.explanationLanguage, JSON.stringify(member.conditions), member.diet, JSON.stringify(member.cuisines), position);
    }
    this.db.prepare('UPDATE households SET active_member_id = ? WHERE id = ?').run(DEMO_HOUSEHOLD.activeMemberId, HOUSEHOLD_ID);
    const reportInsert = this.db.prepare(`INSERT INTO reports
      (id, member_id, title, lab_name, collection_date, issue_date, uploaded_at, status, demo_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const readingInsert = this.db.prepare(`INSERT INTO readings
      (id, report_id, position, raw_name, value_text, value_numeric, qualifier, unit, ref_range_text,
       marker_id, system_id, range_status, verification, extraction_confidence, source_page)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const report of DEMO_REPORTS) {
      reportInsert.run(report.id, report.memberId, report.title, report.labName, report.collectionDate, report.issueDate,
        report.uploadedAt, report.status, report.demoNote);
      for (const [position, reading] of report.readings.entries()) {
        readingInsert.run(reading.id, report.id, position, reading.rawName, reading.valueText, reading.valueNumeric,
          reading.qualifier, reading.unit, reading.refRangeText, reading.markerId, reading.systemId,
          reading.rangeStatus, reading.verification, reading.extractionConfidence, reading.sourcePage);
      }
    }
    this.db.prepare('INSERT INTO seed_history (id, applied_at) VALUES (?, ?)').run(SEED_ID, new Date().toISOString());
  }

  private householdRow(): HouseholdRow {
    const row = this.db.prepare('SELECT * FROM households WHERE id = ?').get(HOUSEHOLD_ID) as HouseholdRow | undefined;
    if (!row) throw new Error('Demo household is missing; the database was not silently reset');
    return row;
  }

  getHousehold(): Household {
    const row = this.householdRow();
    const members = this.db.prepare('SELECT * FROM members WHERE household_id = ? ORDER BY position, id').all(HOUSEHOLD_ID) as MemberRow[];
    return {
      id: row.id, name: row.name, dataMode: 'demo', notice: DEMO_HOUSEHOLD.notice, demoAsOf: row.demo_as_of,
      seedVersion: row.seed_version, revision: row.revision, activeMemberId: row.active_member_id,
      members: members.map((member) => memberDto(member, row.demo_as_of)),
    };
  }

  getMember(id: string): MemberProfile {
    const row = this.db.prepare('SELECT * FROM members WHERE id = ? AND household_id = ?').get(id, HOUSEHOLD_ID) as MemberRow | undefined;
    if (!row) throw new ApiError(404, 'MEMBER_NOT_FOUND', 'Member not found in this demo household');
    return memberDto(row, this.householdRow().demo_as_of);
  }

  setActiveMember(id: string, revision: number): Household {
    return this.transaction(() => {
      this.getMember(id);
      const row = this.householdRow();
      if (row.revision !== revision) throw new ApiError(409, 'REVISION_CONFLICT', 'The household changed. Reload it and try again.');
      if (row.active_member_id !== id) {
        this.db.prepare('UPDATE households SET active_member_id = ?, revision = revision + 1 WHERE id = ?').run(id, HOUSEHOLD_ID);
      }
      return this.getHousehold();
    });
  }

  listReports(memberId: string): ReportHistoryItem[] {
    this.getMember(memberId);
    const rows = this.db.prepare(`${reportSelect} WHERE r.member_id = ?
      ORDER BY COALESCE(r.collection_date, r.issue_date) DESC, r.uploaded_at DESC, r.id`)
      .all(memberId) as ReportRow[];
    return rows.map(reportDto);
  }

  getReport(memberId: string, reportId: string): StoredReport {
    this.getMember(memberId);
    const row = this.db.prepare(`${reportSelect} WHERE r.member_id = ? AND r.id = ?`).get(memberId, reportId) as ReportRow | undefined;
    if (!row) throw new ApiError(404, 'REPORT_NOT_FOUND', 'Report not found for this member');
    const readings = this.db.prepare('SELECT * FROM readings WHERE report_id = ? ORDER BY position').all(reportId) as ReadingRow[];
    return {
      ...reportDto(row), sourceAvailable: hasDemoSource(memberId, reportId),
      readings: readings.map((reading) => ({
        id: reading.id, rawName: reading.raw_name, valueText: reading.value_text, valueNumeric: reading.value_numeric,
        qualifier: reading.qualifier, unit: reading.unit, refRangeText: reading.ref_range_text,
        markerId: reading.marker_id, systemId: reading.system_id, rangeStatus: reading.range_status,
        verification: reading.verification, extractionConfidence: reading.extraction_confidence, sourcePage: hasDemoSource(memberId, reportId) ? 1 : reading.source_page,
      })),
    };
  }

  addMember(input: unknown): Household {
    return this.transaction(() => {
      const household = this.householdRow();
      const draft = parseMember(input, household.demo_as_of);
      const members = this.db.prepare('SELECT COUNT(*) AS count, COALESCE(MAX(position), -1) + 1 AS position FROM members WHERE household_id = ?').get(HOUSEHOLD_ID) as { count: number; position: number };
      if (members.count >= 12) throw new ApiError(400, 'MEMBER_LIMIT', 'This demo household supports up to 12 members');
      const id = `m-${randomUUID()}`;
      this.db.prepare(`INSERT INTO members (id, household_id, name, relationship, date_of_birth, sex,
        explanation_language, conditions, diet, cuisines, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, HOUSEHOLD_ID, draft.name, draft.relationship, draft.dateOfBirth, draft.sex, draft.explanationLanguage,
          JSON.stringify(draft.conditions), draft.diet, JSON.stringify(draft.cuisines), members.position);
      this.db.prepare('UPDATE households SET active_member_id = COALESCE(active_member_id, ?), revision = revision + 1 WHERE id = ?').run(id, HOUSEHOLD_ID);
      return this.getHousehold();
    });
  }

  updateMember(id: string, revision: number, input: unknown): Household {
    return this.transaction(() => {
      const current = this.getMember(id);
      if (current.revision !== revision) throw new ApiError(409, 'REVISION_CONFLICT', 'This profile changed. Reload it before saving.');
      const draft = parseMember(input, this.householdRow().demo_as_of);
      this.db.prepare(`UPDATE members SET name = ?, relationship = ?, date_of_birth = ?, sex = ?, explanation_language = ?,
        conditions = ?, diet = ?, cuisines = ?, revision = revision + 1 WHERE id = ? AND household_id = ?`)
        .run(draft.name, draft.relationship, draft.dateOfBirth, draft.sex, draft.explanationLanguage,
          JSON.stringify(draft.conditions), draft.diet, JSON.stringify(draft.cuisines), id, HOUSEHOLD_ID);
      this.db.prepare('UPDATE households SET revision = revision + 1 WHERE id = ?').run(HOUSEHOLD_ID);
      return this.getHousehold();
    });
  }

  deleteMember(id: string, revision: number): Household {
    return this.transaction(() => {
      const current = this.getMember(id);
      if (current.revision !== revision) throw new ApiError(409, 'REVISION_CONFLICT', 'This profile changed. Reload it before deleting.');
      const wasActive = this.householdRow().active_member_id === id;
      this.db.prepare('DELETE FROM members WHERE id = ? AND household_id = ?').run(id, HOUSEHOLD_ID);
      if (wasActive) {
        const next = this.db.prepare('SELECT id FROM members WHERE household_id = ? ORDER BY position, id LIMIT 1').get(HOUSEHOLD_ID) as { id: string } | undefined;
        this.db.prepare('UPDATE households SET active_member_id = ? WHERE id = ?').run(next?.id ?? null, HOUSEHOLD_ID);
      }
      this.db.prepare('UPDATE households SET revision = revision + 1 WHERE id = ?').run(HOUSEHOLD_ID);
      return this.getHousehold();
    });
  }

  getTrends(memberId: string) {
    return buildTrends(memberId, this.listReports(memberId).map((report) => this.getReport(memberId, report.id)));
  }

  getOverview(memberId: string): MemberOverview {
    const member = this.getMember(memberId);
    const reports = this.listReports(memberId);
    const latestReviewedReport = reports.find((report) => report.status === 'ready') ?? null;
    const latest = latestReviewedReport ? this.getReport(memberId, latestReviewedReport.id) : null;
    return {
      member, reports, latestReviewedReport,
      highlights: latest?.readings.filter((row) => ['confirmed', 'corrected'].includes(row.verification)
        && ['above', 'below'].includes(row.rangeStatus)).slice(0, 3) ?? [],
      attention: reports.filter((report) => report.status === 'needs_review' || report.status === 'failed'),
      voiceReport: voiceReportFor(member, latest),
      voiceNote: 'Only reviewed numeric demo readings with a known lab range are included. Missing or uncertain readings are never borrowed from another family member. This is not medical advice.',
    };
  }

  close(): void { if (!this.closed) { this.db.close(); this.closed = true; } }
}
