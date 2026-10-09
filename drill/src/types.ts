/**
 * Types for the rows defined in ./schema.ts, which mirror specification §8.
 *
 * These describe storage. Row shapes use the storage encoding — integer epoch
 * milliseconds for timestamps, 0/1 for booleans, JSON text for arrays and objects —
 * and are named `*Row`. The decoded shapes carry the same field names with real
 * types, and are what the rest of the Worker will pass around.
 *
 * Scenario and Claim (§8, §8.1, §8.2) are deliberately absent: scenario content is
 * server-owned, is not stored in the Durable Object, and arrives in Phase 3.
 */

/* -- Unions from §8 and §9 ------------------------------------------------ */

/** A session ends at 'released' with round 2; nothing transitions past it. */
export type Phase = 'lobby' | 'live' | 'auditing' | 'released';
export type Round = 1 | 2;
export type SubmittedBy = 'trio' | 'timer';
export type FlagSource = 'tap' | 'typed';
export type CoachRole = 'trio' | 'coach';

/** Epoch milliseconds. */
export type Timestamp = number;

/** SQLite has no boolean type; these columns hold 0 or 1. */
export type SqlBool = 0 | 1;

/* -- sessions ------------------------------------------------------------- */

export interface SessionRow {
  singleton: 1;
  id: string;
  joinCode: string;
  presenterKey: string;
  /** HMAC key for token signing. Never leaves the object. */
  signingSecret: string;
  phase: Phase;
  round: Round;
  round1Seconds: number;
  round2Seconds: number;
  round1CoachBudget: number;
  round2CoachBudget: number;
  /** JSON string[] — see Session.round1ScenarioIds. */
  round1ScenarioIds: string;
  round2ScenarioId: string;
  startedAt: Timestamp | null;
  endsAt: Timestamp | null;
  expectedTrioCount: number;
  lateJoinOpen: SqlBool;
  reportsReleasedAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface Session extends Omit<SessionRow, 'singleton' | 'round1ScenarioIds' | 'lateJoinOpen'> {
  round1ScenarioIds: string[];
  lateJoinOpen: boolean;
}

/* -- trios ----------------------------------------------------------------- */

export interface TrioRow {
  id: string;
  sessionId: string;
  name: string;
  resumeCode: string;
  /** The round-1 scenario picked at enrolment (§11). Null when the pick never arrived. */
  chosenScenarioId: string | null;
  createdAt: Timestamp;
}

export type Trio = TrioRow;

/* -- trio_rounds ---------------------------------------------------------- */

export interface TrioRoundRow {
  id: string;
  trioId: string;
  round: Round;
  scenarioId: string;
  coachRemaining: number;
  submittedAt: Timestamp | null;
  submittedBy: SubmittedBy | null;
  /** 1 between submission and the report being stored. */
  auditOwed: SqlBool;
}

export type TrioRound = TrioRoundRow;

/* -- flags ---------------------------------------------------------------- */

export interface FlagRow {
  id: string;
  trioRoundId: string;
  claim: string;
  /** May be empty in storage while a group is still typing (D10, D9). */
  evidence: string;
  source: FlagSource;
  /** Both null, or both set. Enforced by a CHECK constraint. */
  memoSpanPara: number | null;
  memoSpanSentence: number | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** Where in Document B a flag was tapped. Null when the flag was typed by hand. */
export interface MemoSpan {
  para: number;
  sentence: number;
}

export interface Flag extends Omit<FlagRow, 'memoSpanPara' | 'memoSpanSentence'> {
  memoSpan: MemoSpan | null;
}

/* -- coach_messages ------------------------------------------------------- */

export interface CoachMessageRow {
  id: string;
  trioRoundId: string;
  role: CoachRole;
  body: string;
  failed: SqlBool;
  createdAt: Timestamp;
}

export interface CoachMessage extends Omit<CoachMessageRow, 'failed'> {
  failed: boolean;
}

/* -- audit_reports -------------------------------------------------------- */

export interface CaughtEntry {
  claimId: string;
  errorType: string;
  flagId: string;
}

export interface MissedEntry {
  claimId: string;
  errorType: string;
  groundTruth: string;
}

export interface FalseAccusationEntry {
  flagId: string;
  claim: string;
  claimId: string;
  groundTruth: string;
}

export interface UnevidencedEntry {
  flagId: string;
  claim: string;
}

export type UnresolvedEntry = UnevidencedEntry;

export interface AuditReportRow {
  id: string;
  trioRoundId: string;
  workedLine: string;
  /** JSON CaughtEntry[]. */
  caught: string;
  /** JSON MissedEntry[]. */
  missed: string;
  /** JSON FalseAccusationEntry[]. */
  falseAccusations: string;
  /** JSON UnevidencedEntry[]. */
  unevidenced: string;
  /** JSON UnresolvedEntry[]. */
  unresolved: string;
  score: number;
  degraded: SqlBool;
  completedAt: Timestamp;
}

export interface AuditReport
  extends Omit<
    AuditReportRow,
    'caught' | 'missed' | 'falseAccusations' | 'unevidenced' | 'unresolved' | 'degraded'
  > {
  caught: CaughtEntry[];
  missed: MissedEntry[];
  falseAccusations: FalseAccusationEntry[];
  unevidenced: UnevidencedEntry[];
  unresolved: UnresolvedEntry[];
  degraded: boolean;
}
