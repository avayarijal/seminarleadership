/**
 * Migration policy.
 *
 * Schema is applied with CREATE TABLE IF NOT EXISTS and there is no ALTER path. This is
 * deliberate. A session lives about thirty minutes and is created fresh for each run, so
 * a schema change is handled by creating a new session, never by migrating an existing
 * one. Objects created before a schema change are abandoned, not upgraded.
 */

/**
 * SQLite schema for one session.
 *
 * Every statement is CREATE ... IF NOT EXISTS, so applying this to an object that
 * already has it is a no-op. It is applied once per Durable Object instantiation,
 * inside blockConcurrencyWhile, before any other work can observe storage.
 *
 * Conventions:
 * - Column names mirror the field names in specification §8 exactly, so a row maps
 *   one-to-one onto the types in ./types.ts with no renaming layer.
 * - Timestamps are integer epoch milliseconds.
 * - Booleans are integers constrained to 0 or 1.
 * - Fields typed as arrays or objects in §8 are stored as JSON text; they are read
 *   and written whole and never queried into.
 */
export const SCHEMA = `
-- One Durable Object holds exactly one session, so this table holds exactly one row.
-- The 'singleton' column enforces that: it can only ever hold 1, and it is unique.
CREATE TABLE IF NOT EXISTS sessions (
  singleton           INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (singleton = 1),
  id                  TEXT    NOT NULL PRIMARY KEY,
  joinCode            TEXT    NOT NULL,
  presenterKey        TEXT    NOT NULL,
  signingSecret       TEXT    NOT NULL,          -- HMAC key; tokens are signed, never stored
  -- A session ends at 'released' with round 2. There is no terminal phase beyond it.
  phase               TEXT    NOT NULL CHECK (phase IN ('lobby', 'live', 'auditing', 'released')),
  round               INTEGER NOT NULL CHECK (round IN (1, 2)),
  round1Seconds       INTEGER NOT NULL,
  round2Seconds       INTEGER NOT NULL,
  round1CoachBudget   INTEGER NOT NULL,
  round2CoachBudget   INTEGER NOT NULL,
  round1ScenarioIds   TEXT    NOT NULL,           -- JSON string[]
  round2ScenarioId    TEXT    NOT NULL,
  startedAt           INTEGER,                    -- of the current round
  endsAt              INTEGER,                    -- of the current round
  expectedTrioCount   INTEGER NOT NULL,
  lateJoinOpen        INTEGER NOT NULL CHECK (lateJoinOpen IN (0, 1)),
  reportsReleasedAt   INTEGER,                    -- of the current round; cleared when round 2 starts
  createdAt           INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS trios (
  id          TEXT    NOT NULL PRIMARY KEY,
  sessionId   TEXT    NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  resumeCode  TEXT    NOT NULL UNIQUE,
  -- The round-1 scenario this group picked at enrolment (§11). Nullable on purpose:
  -- a device that could not reach the lookup still joins, and start round 1 deals it
  -- the thinnest scenario instead. Round 2 ignores this — everyone gets round2ScenarioId.
  chosenScenarioId  TEXT,
  createdAt   INTEGER NOT NULL
);

-- One per group per round: the working unit.
CREATE TABLE IF NOT EXISTS trio_rounds (
  id              TEXT    NOT NULL PRIMARY KEY,
  trioId          TEXT    NOT NULL REFERENCES trios(id) ON DELETE CASCADE,
  round           INTEGER NOT NULL CHECK (round IN (1, 2)),
  scenarioId      TEXT    NOT NULL,
  coachRemaining  INTEGER NOT NULL CHECK (coachRemaining >= 0),
  submittedAt     INTEGER,
  submittedBy     TEXT    CHECK (submittedBy IS NULL OR submittedBy IN ('trio', 'timer')),
  -- Set when the round is submitted, cleared when its report is stored. Generation is
  -- fire-and-forget, so an object evicted in between would otherwise lose the work
  -- silently; on construction anything still owed is queued again.
  auditOwed       INTEGER NOT NULL DEFAULT 0 CHECK (auditOwed IN (0, 1)),
  UNIQUE (trioId, round)
);

CREATE TABLE IF NOT EXISTS flags (
  id           TEXT    NOT NULL PRIMARY KEY,
  trioRoundId  TEXT    NOT NULL REFERENCES trio_rounds(id) ON DELETE CASCADE,
  claim        TEXT    NOT NULL,
  -- Deliberately unconstrained: flags autosave as a group types (D10) and the timer
  -- submits whatever exists (D9), so a half-written flag must be storable. Empty
  -- evidence is a 422 at the API boundary, not a database error.
  evidence     TEXT    NOT NULL,
  source       TEXT    NOT NULL CHECK (source IN ('tap', 'typed')),
  -- Where in Document B this flag was tapped. Null for a flag typed by hand.
  -- Set at creation and never changed, like source: it records how the flag began,
  -- so a group editing the claim text keeps the sentence marked.
  -- This is a client convenience, not marking data. The audit agent matches on
  -- substance (§14.1) and must not read these to decide what a flag refers to — a
  -- group may tap one sentence and write about another.
  memoSpanPara      INTEGER,
  memoSpanSentence  INTEGER,
  createdAt    INTEGER NOT NULL,
  updatedAt    INTEGER NOT NULL,
  CHECK ((memoSpanPara IS NULL) = (memoSpanSentence IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_flags_trioRound ON flags (trioRoundId);

CREATE TABLE IF NOT EXISTS coach_messages (
  id           TEXT    NOT NULL PRIMARY KEY,
  trioRoundId  TEXT    NOT NULL REFERENCES trio_rounds(id) ON DELETE CASCADE,
  role         TEXT    NOT NULL CHECK (role IN ('trio', 'coach')),
  body         TEXT    NOT NULL,
  failed       INTEGER NOT NULL DEFAULT 0 CHECK (failed IN (0, 1)),
  createdAt    INTEGER NOT NULL
);
-- Transcripts are always read for one group round, in order.
CREATE INDEX IF NOT EXISTS idx_coach_messages_trioRound ON coach_messages (trioRoundId, createdAt);

-- At most one report per group round; the UNIQUE constraint is also the lookup path.
CREATE TABLE IF NOT EXISTS audit_reports (
  id                TEXT    NOT NULL PRIMARY KEY,
  trioRoundId       TEXT    NOT NULL UNIQUE REFERENCES trio_rounds(id) ON DELETE CASCADE,
  workedLine        TEXT    NOT NULL,
  caught            TEXT    NOT NULL,             -- JSON [{claimId, errorType, flagId}]
  missed            TEXT    NOT NULL,             -- JSON [{claimId, errorType, groundTruth}]
  falseAccusations  TEXT    NOT NULL,             -- JSON [{flagId, claim, claimId, groundTruth}]
  unevidenced       TEXT    NOT NULL,             -- JSON [{flagId, claim}]
  unresolved        TEXT    NOT NULL,             -- JSON [{flagId, claim}]
  score             INTEGER NOT NULL,
  degraded          INTEGER NOT NULL CHECK (degraded IN (0, 1)),
  completedAt       INTEGER NOT NULL
);
`;
