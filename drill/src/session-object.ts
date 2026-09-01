import { DurableObject } from 'cloudflare:workers';
import { SCHEMA } from './schema';
import { err, ok, wrongPhase, type Result } from './errors';
import { newId, newJoinCode, newPresenterKey, newResumeCode, newSigningSecret } from './ids';
import { mintToken } from './tokens';
import type { Phase, Round, SessionRow, SubmittedBy, TrioRow } from './types';

/* -- Method inputs and outputs -------------------------------------------- */

export interface CreateSessionInput {
  round1Seconds: number;
  round2Seconds: number;
  round1ScenarioIds: string[];
  round2ScenarioId: string;
  /** Per §7 G4 a round issues a fresh budget; nothing carries over. No defaults in code. */
  round1CoachBudget: number;
  round2CoachBudget: number;
}

export interface CreatedSession {
  sessionId: string;
  joinCode: string;
  /** Returned once and never retrievable (§10.1). */
  presenterKey: string;
  presenterToken: string;
}

export interface EnrolledTrio {
  trioId: string;
  trioToken: string;
  resumeCode: string;
  name: string;
  /** Set only when enrolling into a running round; null when enrolling in the lobby. */
  scenarioId: string | null;
}

export interface ResumedTrio {
  trioId: string;
  trioToken: string;
  name: string;
  resumeCode: string;
}

export interface Assignment {
  trioId: string;
  trioName: string;
  scenarioId: string;
}

export interface RoundStarted {
  phase: 'live';
  round: Round;
  startedAt: number;
  endsAt: number;
  expectedTrioCount: number;
  assignments: Assignment[];
}

export interface SubmissionOutcome {
  trioRoundId: string;
  submittedAt: number;
  submittedBy: SubmittedBy;
  /** True when the round was already submitted and this call changed nothing. */
  alreadySubmitted: boolean;
  phase: Phase;
  submittedCount: number;
  /** Trios enrolled. Never used to decide whether the round is over. */
  expectedTrioCount: number;
}

export interface AlarmOutcome {
  phase: Phase;
  round: Round;
  autoSubmitted: number;
}

export interface ReportsReleased {
  reportsReleasedAt: number;
  round: Round;
}

/** §10.2. Answer-free by construction. */
export interface PublicState {
  sessionId: string;
  phase: Phase;
  round: Round;
  endsAt: number | null;
  submittedCount: number;
  expectedTrioCount: number;
  lateJoinOpen: boolean;
  reportsReleasedAt: number | null;
}

/**
 * §10.1 and G2. This is the only payload projected in front of the participants whose
 * work it describes, so it is assembled field by field from named locals. There is no
 * row spread anywhere in its construction and no field on it that could carry flag
 * text, a score, a claim id or a ground truth.
 */
export interface PresenterState {
  phase: Phase;
  round: Round;
  endsAt: number | null;
  trioNames: string[];
  submittedCount: number;
  expectedTrioCount: number;
  lateJoinOpen: boolean;
}

/* -- Helpers -------------------------------------------------------------- */

/** Fisher-Yates over crypto randomness. Returns a new array. */
const shuffle = <T>(items: readonly T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    const j = (random[0] as number) % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
};

const normaliseName = (name: string): string => name.trim().replace(/\s+/g, ' ');

/**
 * One Durable Object per session (§6). Session lifecycle and phase transitions (§9)
 * live here as internal methods; Phase 2c maps §10's routes onto them. Every method
 * is safe to call twice and returns a typed Result rather than throwing.
 */
export class SessionObject extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(SCHEMA);
    });
  }

  /* -- storage helpers ---------------------------------------------------- */

  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }

  private readSession(): SessionRow | null {
    const rows = this.sql.exec('SELECT * FROM sessions LIMIT 1').toArray();
    return (rows[0] as SessionRow | undefined) ?? null;
  }

  private requireSession(): Result<SessionRow> {
    const session = this.readSession();
    if (!session) return err('not_found', 'No session exists in this object.', 404);
    return ok(session);
  }

  private trios(): TrioRow[] {
    // Enrolment order. Two trios can share a millisecond, so createdAt alone is not a
    // total order; rowid is SQLite's insertion order and breaks the tie deterministically.
    return this.sql
      .exec('SELECT * FROM trios ORDER BY createdAt ASC, rowid ASC')
      .toArray() as unknown as TrioRow[];
  }

  private submittedCount(round: Round): number {
    const row = this.sql
      .exec('SELECT count(*) AS n FROM trio_rounds WHERE round = ? AND submittedAt IS NOT NULL', round)
      .one();
    return Number(row['n']);
  }

  /**
   * The gate on "has everyone submitted". It counts unsubmitted rows for the round
   * rather than comparing a tally against sessions.expectedTrioCount: the rows are
   * the work, the counter is only a display, and a disagreement between the two must
   * not be able to end a round early or hold one open.
   */
  private outstandingCount(round: Round): number {
    const row = this.sql
      .exec('SELECT count(*) AS n FROM trio_rounds WHERE round = ? AND submittedAt IS NULL', round)
      .one();
    return Number(row['n']);
  }

  private createTrioRound(trioId: string, round: Round, scenarioId: string, coachBudget: number): string {
    const id = newId();
    this.sql.exec(
      `INSERT INTO trio_rounds (id, trioId, round, scenarioId, coachRemaining, submittedAt, submittedBy)
       VALUES (?, ?, ?, ?, ?, NULL, NULL)`,
      id,
      trioId,
      round,
      scenarioId,
      coachBudget,
    );
    return id;
  }

  /**
   * §11: a trio admitted late is dealt the scenario currently held by the fewest trios.
   * Ties break on the order in round1ScenarioIds, so the same lobby state always deals
   * the same scenario.
   */
  private thinnestScenario(scenarioIds: string[], round: Round): string {
    const counts = new Map<string, number>(scenarioIds.map((id) => [id, 0]));
    const rows = this.sql
      .exec('SELECT scenarioId, count(*) AS n FROM trio_rounds WHERE round = ? GROUP BY scenarioId', round)
      .toArray();
    for (const row of rows) {
      const scenarioId = String(row['scenarioId']);
      if (counts.has(scenarioId)) counts.set(scenarioId, Number(row['n']));
    }
    let chosen = scenarioIds[0] as string;
    let lowest = Number.POSITIVE_INFINITY;
    for (const scenarioId of scenarioIds) {
      const count = counts.get(scenarioId) ?? 0;
      if (count < lowest) {
        lowest = count;
        chosen = scenarioId;
      }
    }
    return chosen;
  }

  private startLiveRound(session: SessionRow, round: Round, seconds: number): { startedAt: number; endsAt: number } {
    const startedAt = Date.now();
    const endsAt = startedAt + seconds * 1000;
    this.sql.exec(
      `UPDATE sessions SET phase = 'live', round = ?, startedAt = ?, endsAt = ?, reportsReleasedAt = NULL
       WHERE id = ?`,
      round,
      startedAt,
      endsAt,
      session.id,
    );
    void this.ctx.storage.setAlarm(endsAt);
    return { startedAt, endsAt };
  }

  /* -- 1. createSession --------------------------------------------------- */

  async createSession(input: CreateSessionInput): Promise<Result<CreatedSession>> {
    if (this.readSession()) {
      return err('already_exists', 'This object already holds a session.', 409);
    }
    if (input.round1ScenarioIds.length === 0) {
      return err('no_scenarios', 'round1ScenarioIds must not be empty.', 422);
    }

    const id = newId();
    const joinCode = newJoinCode();
    const presenterKey = newPresenterKey();
    const signingSecret = newSigningSecret();

    this.sql.exec(
      `INSERT INTO sessions (
         singleton, id, joinCode, presenterKey, signingSecret, phase, round,
         round1Seconds, round2Seconds, round1CoachBudget, round2CoachBudget,
         round1ScenarioIds, round2ScenarioId, startedAt, endsAt,
         expectedTrioCount, lateJoinOpen, reportsReleasedAt, createdAt
       ) VALUES (1, ?, ?, ?, ?, 'lobby', 1, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0, NULL, ?)`,
      id,
      joinCode,
      presenterKey,
      signingSecret,
      input.round1Seconds,
      input.round2Seconds,
      input.round1CoachBudget,
      input.round2CoachBudget,
      JSON.stringify(input.round1ScenarioIds),
      input.round2ScenarioId,
      Date.now(),
    );

    const presenterToken = await mintToken(signingSecret, { role: 'presenter', sessionId: id });
    return ok({ sessionId: id, joinCode, presenterKey, presenterToken });
  }

  /* -- 2. enrolTrio ------------------------------------------------------- */

  async enrolTrio(input: { name: string }): Promise<Result<EnrolledTrio>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    if (session.phase !== 'lobby' && !(session.phase === 'live' && session.lateJoinOpen === 1)) {
      return session.phase === 'live'
        ? err('enrolment_closed', 'Late joining is closed.', 409)
        : wrongPhase("'lobby', or 'live' with late joining open", session.phase);
    }

    const name = normaliseName(input.name);
    if (name === '') return err('invalid_name', 'A trio needs a name.', 422);

    const clash = this.sql
      .exec('SELECT id FROM trios WHERE lower(name) = lower(?) LIMIT 1', name)
      .toArray();
    if (clash.length > 0) return err('duplicate_name', `'${name}' is taken.`, 422);

    let resumeCode = newResumeCode();
    for (let attempt = 0; attempt < 8; attempt++) {
      const taken = this.sql.exec('SELECT id FROM trios WHERE resumeCode = ? LIMIT 1', resumeCode).toArray();
      if (taken.length === 0) break;
      resumeCode = newResumeCode();
    }

    const trioId = newId();
    this.sql.exec(
      'INSERT INTO trios (id, sessionId, name, resumeCode, createdAt) VALUES (?, ?, ?, ?, ?)',
      trioId,
      session.id,
      name,
      resumeCode,
      Date.now(),
    );

    // Enrolling into a running round: the trio needs a TrioRound now, or it has
    // nothing to work in and cannot be counted as outstanding by the alarm.
    let scenarioId: string | null = null;
    if (session.phase === 'live') {
      const budget = session.round === 1 ? session.round1CoachBudget : session.round2CoachBudget;
      scenarioId =
        session.round === 1
          ? this.thinnestScenario(JSON.parse(session.round1ScenarioIds) as string[], 1)
          : session.round2ScenarioId;
      this.createTrioRound(trioId, session.round, scenarioId, budget);
    }

    this.sql.exec('UPDATE sessions SET expectedTrioCount = expectedTrioCount + 1 WHERE id = ?', session.id);

    const trioToken = await mintToken(session.signingSecret, { role: 'trio', sessionId: session.id, trioId });
    return ok({ trioId, trioToken, resumeCode, name, scenarioId });
  }

  /* -- 3. resumeTrio ------------------------------------------------------ */

  async resumeTrio(input: { resumeCode: string }): Promise<Result<ResumedTrio>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    const rows = this.sql
      .exec('SELECT * FROM trios WHERE upper(resumeCode) = upper(?) LIMIT 1', input.resumeCode.trim())
      .toArray();
    const trio = rows[0] as TrioRow | undefined;
    if (!trio) return err('not_found', 'No trio has that resume code.', 404);

    const trioToken = await mintToken(session.signingSecret, {
      role: 'trio',
      sessionId: session.id,
      trioId: trio.id,
    });
    return ok({ trioId: trio.id, trioToken, name: trio.name, resumeCode: trio.resumeCode });
  }

  /* -- 4. startRound1 ----------------------------------------------------- */

  async startRound1(): Promise<Result<RoundStarted>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    if (session.phase !== 'lobby') return wrongPhase("'lobby'", session.phase);

    const trios = this.trios();
    if (trios.length === 0) return err('no_trios', 'No trios are enrolled.', 409);

    const scenarioIds = JSON.parse(session.round1ScenarioIds) as string[];
    if (scenarioIds.length === 0) return err('no_scenarios', 'This session has no round-1 scenarios.', 409);

    // §11: deal round-robin over a shuffled order, so the spread is even by
    // construction rather than by luck.
    const order = shuffle(scenarioIds);
    const assignments: Assignment[] = [];
    trios.forEach((trio, index) => {
      const scenarioId = order[index % order.length] as string;
      this.createTrioRound(trio.id, 1, scenarioId, session.round1CoachBudget);
      assignments.push({ trioId: trio.id, trioName: trio.name, scenarioId });
    });

    const { startedAt, endsAt } = this.startLiveRound(session, 1, session.round1Seconds);
    this.sql.exec('UPDATE sessions SET expectedTrioCount = ? WHERE id = ?', trios.length, session.id);

    return ok({
      phase: 'live',
      round: 1,
      startedAt,
      endsAt,
      expectedTrioCount: trios.length,
      assignments,
    });
  }

  /* -- 5. submitTrioRound ------------------------------------------------- */

  async submitTrioRound(input: { trioId: string; by: SubmittedBy }): Promise<Result<SubmissionOutcome>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    if (session.phase !== 'live') return wrongPhase("'live'", session.phase);

    const rows = this.sql
      .exec('SELECT * FROM trio_rounds WHERE trioId = ? AND round = ? LIMIT 1', input.trioId, session.round)
      .toArray();
    const trioRound = rows[0] as { id: string; submittedAt: number | null; submittedBy: SubmittedBy | null } | undefined;
    if (!trioRound) return err('not_found', 'That trio has no round in progress.', 404);

    // Idempotent: an already-submitted round keeps its original time and author.
    const alreadySubmitted = trioRound.submittedAt !== null;
    const submittedAt = alreadySubmitted ? (trioRound.submittedAt as number) : Date.now();
    const submittedBy = alreadySubmitted ? (trioRound.submittedBy as SubmittedBy) : input.by;

    if (!alreadySubmitted) {
      this.sql.exec(
        'UPDATE trio_rounds SET submittedAt = ?, submittedBy = ? WHERE id = ?',
        submittedAt,
        submittedBy,
        trioRound.id,
      );
    }

    const outstanding = this.outstandingCount(session.round);
    let phase: Phase = session.phase;

    if (outstanding === 0) {
      phase = 'auditing';
      this.sql.exec("UPDATE sessions SET phase = 'auditing' WHERE id = ?", session.id);
      await this.ctx.storage.deleteAlarm();
    }

    return ok({
      trioRoundId: trioRound.id,
      submittedAt,
      submittedBy,
      alreadySubmitted,
      phase,
      submittedCount: this.submittedCount(session.round),
      expectedTrioCount: session.expectedTrioCount,
    });
  }

  /* -- 6. onAlarm --------------------------------------------------------- */

  /**
   * Timer expiry is a session-level event (§9). Idempotent: an alarm that arrives
   * after the phase already moved on does nothing at all.
   */
  async onAlarm(): Promise<AlarmOutcome> {
    const session = this.readSession();
    if (!session) return { phase: 'lobby', round: 1, autoSubmitted: 0 };
    if (session.phase !== 'live') {
      return { phase: session.phase, round: session.round, autoSubmitted: 0 };
    }

    const outstanding = this.sql
      .exec('SELECT trioId FROM trio_rounds WHERE round = ? AND submittedAt IS NULL', session.round)
      .toArray();

    const now = Date.now();
    for (const row of outstanding) {
      this.sql.exec(
        "UPDATE trio_rounds SET submittedAt = ?, submittedBy = 'timer' WHERE trioId = ? AND round = ? AND submittedAt IS NULL",
        now,
        String(row['trioId']),
        session.round,
      );
    }

    this.sql.exec("UPDATE sessions SET phase = 'auditing' WHERE id = ?", session.id);
    await this.ctx.storage.deleteAlarm();

    return { phase: 'auditing', round: session.round, autoSubmitted: outstanding.length };
  }

  override async alarm(): Promise<void> {
    await this.onAlarm();
  }

  /* -- 7. releaseReports -------------------------------------------------- */

  async releaseReports(): Promise<Result<ReportsReleased>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    if (session.phase !== 'auditing') return wrongPhase("'auditing'", session.phase);

    const reportsReleasedAt = Date.now();
    this.sql.exec(
      "UPDATE sessions SET phase = 'released', reportsReleasedAt = ? WHERE id = ?",
      reportsReleasedAt,
      session.id,
    );
    return ok({ reportsReleasedAt, round: session.round });
  }

  /* -- 8. startRound2 ----------------------------------------------------- */

  async startRound2(): Promise<Result<RoundStarted>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    if (session.phase !== 'released') return wrongPhase("'released'", session.phase);
    if (session.round !== 1) return err('wrong_phase', 'Round 2 has already started.', 409);

    // Every enrolled trio gets a round-2 round, including any that never submitted
    // in round 1 or were admitted late and never active (§9).
    const trios = this.trios();
    const assignments: Assignment[] = [];
    for (const trio of trios) {
      this.createTrioRound(trio.id, 2, session.round2ScenarioId, session.round2CoachBudget);
      assignments.push({ trioId: trio.id, trioName: trio.name, scenarioId: session.round2ScenarioId });
    }

    // startLiveRound clears reportsReleasedAt: round 1's release must not read as
    // round 2's (§9).
    const { startedAt, endsAt } = this.startLiveRound(session, 2, session.round2Seconds);
    this.sql.exec('UPDATE sessions SET expectedTrioCount = ? WHERE id = ?', trios.length, session.id);

    return ok({
      phase: 'live',
      round: 2,
      startedAt,
      endsAt,
      expectedTrioCount: trios.length,
      assignments,
    });
  }

  /* -- 9. read models ----------------------------------------------------- */

  async getPublicState(): Promise<Result<PublicState>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    return ok({
      sessionId: session.id,
      phase: session.phase,
      round: session.round,
      endsAt: session.endsAt,
      submittedCount: this.submittedCount(session.round),
      expectedTrioCount: session.expectedTrioCount,
      lateJoinOpen: session.lateJoinOpen === 1,
      reportsReleasedAt: session.reportsReleasedAt,
    });
  }

  /**
   * G2. Assembled from named locals only. Nothing here reads flags, audit_reports or
   * coach_messages, so no answer material can reach the projector by construction.
   */
  async getPresenterState(): Promise<Result<PresenterState>> {
    const found = this.requireSession();
    if (!found.ok) return found;
    const session = found.value;

    const trioNames = this.sql
      .exec('SELECT name FROM trios ORDER BY createdAt ASC, rowid ASC')
      .toArray()
      .map((row) => String(row['name']));

    const phase: Phase = session.phase;
    const round: Round = session.round;
    const endsAt: number | null = session.endsAt;
    const submittedCount: number = this.submittedCount(session.round);
    const expectedTrioCount: number = session.expectedTrioCount;
    const lateJoinOpen: boolean = session.lateJoinOpen === 1;

    return ok({ phase, round, endsAt, trioNames, submittedCount, expectedTrioCount, lateJoinOpen });
  }

  /* -- fetch: still 501 (Phase 2c wires routes) --------------------------- */

  override async fetch(_request: Request): Promise<Response> {
    return new Response('Not Implemented', { status: 501 });
  }
}
