import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject, LeaderboardView } from '../src/session-object';
import { ERROR_TYPES, getScenario } from '../src/content';

/**
 * §14.4 — the leaderboard, and the guardrail that replaces the one rule 4 gave up.
 *
 * Rule 4 used to say the console payload must be incapable of containing scores. It now
 * permits group names, scores and shared-vocabulary error types on a release-gated board,
 * and forbids everything else it forbade before. A narrowing is only worth anything if
 * the narrower line is tested, so that is most of what is below: real answer material is
 * written into storage and the payload is asserted not to carry it.
 *
 * Note what is NOT weakened to accommodate the board. /presenter still returns its nine
 * fields and still fails on the substring 'score' — see guardrails.spec.ts, which is
 * untouched by this feature. The board is a separate endpoint precisely so that test
 * never had to be relaxed.
 */

const BASE = 'https://drill.test';

const call = (method: string, path: string, body?: unknown, token?: string): Promise<Response> =>
  SELF.fetch(`${BASE}${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: {
      'content-type': 'application/json',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
  });

const stub = (sessionId: string): DurableObjectStub<SessionObject> =>
  env.SESSION.get(env.SESSION.idFromString(sessionId));

const seed = async (names: string[]) => {
  const created = await (
    await call('POST', '/sessions', {
      round1Seconds: 480,
      round2Seconds: 360,
      round1ScenarioIds: ['korimako', 'kereru', 'kokako'],
      round2ScenarioId: 'rimu',
      round1CoachBudget: 4,
      round2CoachBudget: 3,
    })
  ).json<{ sessionId: string; presenterToken: string }>();

  const trios: Array<{ trioId: string; trioToken: string; name: string }> = [];
  for (const name of names) {
    const enrolled = await (
      await call('POST', `/sessions/${created.sessionId}/trios`, { name, scenarioId: 'korimako' })
    ).json<{ trioId: string; trioToken: string }>();
    trios.push({ ...enrolled, name });
  }
  await call('POST', `/sessions/${created.sessionId}/start`, undefined, created.presenterToken);
  return { ...created, trios };
};

type Seeded = Awaited<ReturnType<typeof seed>>;

/**
 * Writes one report straight into storage, including the fields the board must never
 * surface — claim ids, ground truths, evidence and flag text. The audit agent is not
 * under test here; what the board does with a real report is.
 */
const writeReport = (
  sessionId: string,
  trioId: string,
  round: 1 | 2,
  opts: { caught?: string[]; falseAccusations?: number; degraded?: boolean } = {},
): Promise<void> => {
  const caught = opts.caught ?? [];
  const falseAccusations = opts.falseAccusations ?? 0;
  return runInDurableObject(stub(sessionId), async (_instance, state) => {
    const trioRound = state.storage.sql
      .exec('SELECT id FROM trio_rounds WHERE trioId = ? AND round = ? LIMIT 1', trioId, round)
      .one();
    state.storage.sql.exec(
      `INSERT OR REPLACE INTO audit_reports
         (id, trioRoundId, workedLine, caught, missed, falseAccusations, unevidenced, unresolved, score, degraded, completedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?)`,
      crypto.randomUUID(),
      String(trioRound['id']),
      'SECRET_WORKED_LINE',
      JSON.stringify(caught.map((errorType, i) => ({ claimId: `SECRET_CLAIM_${i}`, errorType, flagId: `f${i}` }))),
      JSON.stringify([{ claimId: 'SECRET_MISSED', errorType: 'arithmetic_error', groundTruth: 'SECRET_TRUTH' }]),
      JSON.stringify(
        Array.from({ length: falseAccusations }, (_, i) => ({
          flagId: `fa${i}`,
          claim: 'SECRET_FLAG_TEXT',
          claimId: 'SECRET_TRUE_CLAIM',
          groundTruth: 'SECRET_TRUTH',
        })),
      ),
      JSON.stringify([{ flagId: 'u1', claim: 'SECRET_UNEVIDENCED' }]),
      caught.length - falseAccusations,
      opts.degraded === true ? 1 : 0,
      Date.now(),
    );
  });
};

const finishRound = async (s: Seeded, round: 1 | 2) => {
  for (const trio of s.trios) await stub(s.sessionId).submitTrioRound({ trioId: trio.trioId, by: 'timer' });
  await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
  expect(round).toBeGreaterThan(0);
};

const startRound2 = async (s: Seeded) => {
  await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);
};

const board = async (s: Seeded, token = s.presenterToken) => {
  const response = await call('GET', `/sessions/${s.sessionId}/leaderboard`, undefined, token);
  expect(response.status).toBe(200);
  return response.json<LeaderboardView>();
};

const row = (view: LeaderboardView, name: string) => view.rows.find((each) => each.trioName === name)!;

/* ------------------------------------------------------------------------ */

describe('the board is held until release (G3)', () => {
  it('403s while round 1 is still being audited, even though the reports exist', async () => {
    const s = await seed(['A', 'B']);
    for (const trio of s.trios) await stub(s.sessionId).submitTrioRound({ trioId: trio.trioId, by: 'timer' });
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, { caught: ['arithmetic_error'] });

    const response = await call('GET', `/sessions/${s.sessionId}/leaderboard`, undefined, s.presenterToken);
    expect(response.status).toBe(403);
  });

  it('refuses a group token (G7)', async () => {
    const s = await seed(['A']);
    const response = await call(
      'GET',
      `/sessions/${s.sessionId}/leaderboard`,
      undefined,
      s.trios[0]!.trioToken,
    );
    expect(response.status).toBe(403);
  });
});

describe('each round is gated on its own release', () => {
  it('shows round 1 with no round 2 and no total after the first release', async () => {
    const s = await seed(['A', 'B']);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, { caught: ['arithmetic_error', 'unsourced_claim'] });
    await writeReport(s.sessionId, s.trios[1]!.trioId, 1, { caught: ['arithmetic_error'] });
    await finishRound(s, 1);

    const view = await board(s);
    expect(view.round1Released).toBe(true);
    expect(view.round2Released).toBe(false);
    expect(row(view, 'A').round1?.score).toBe(2);
    expect(row(view, 'A').round2).toBeNull();
    // No running total, and no winner: a prize decided at half time is not the prize.
    expect(row(view, 'A').total).toBeNull();
    expect(view.winners).toEqual([]);
  });

  it('adds round 2 and the total once round 2 is released', async () => {
    const s = await seed(['A', 'B']);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, { caught: ['arithmetic_error', 'unsourced_claim'] });
    await writeReport(s.sessionId, s.trios[1]!.trioId, 1, { caught: ['arithmetic_error'] });
    await finishRound(s, 1);
    await startRound2(s);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 2, { caught: ['arithmetic_error'] });
    await writeReport(s.sessionId, s.trios[1]!.trioId, 2, { caught: ['arithmetic_error', 'unsourced_claim'] });
    await finishRound(s, 2);

    const view = await board(s);
    expect(view.round2Released).toBe(true);
    expect(row(view, 'A').total).toBe(3);
    expect(row(view, 'B').total).toBe(3);
    // Highest first; both on 3, so the tie-break decides the order of the winners list.
    expect(view.rows.map((each) => each.total)).toEqual([3, 3]);
  });
});

describe('a score is not always a result', () => {
  it('leaves a round with no report null rather than scoring it zero', async () => {
    const s = await seed(['A', 'B']);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, { caught: ['arithmetic_error'] });
    await finishRound(s, 1);

    const view = await board(s);
    expect(row(view, 'A').round1?.score).toBe(1);
    // B's audit never produced a report. Null, so the screen can draw an em dash: a zero
    // would say it caught nothing, which is a different and unevidenced claim.
    expect(row(view, 'B').round1).toBeNull();
  });

  it('marks a degraded report so a prize is not awarded over a failed audit', async () => {
    const s = await seed(['A']);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, { degraded: true });
    await finishRound(s, 1);

    const entry = row(await board(s), 'A').round1!;
    expect(entry.degraded).toBe(true);
    expect(entry.score).toBe(0);
  });

  it('subtracts false accusations, so a score can be negative', async () => {
    const s = await seed(['A']);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, { caught: ['arithmetic_error'], falseAccusations: 3 });
    await finishRound(s, 1);

    expect(row(await board(s), 'A').round1?.score).toBe(-2);
  });
});

describe('the prize tie-break (§14.4)', () => {
  const twoRounds = async (
    plan: Array<{ name: string; r1: string[]; r2: string[] }>,
  ): Promise<LeaderboardView> => {
    const s = await seed(plan.map((each) => each.name));
    for (const [i, each] of plan.entries()) {
      await writeReport(s.sessionId, s.trios[i]!.trioId, 1, { caught: each.r1 });
    }
    await finishRound(s, 1);
    await startRound2(s);
    for (const [i, each] of plan.entries()) {
      await writeReport(s.sessionId, s.trios[i]!.trioId, 2, { caught: each.r2 });
    }
    await finishRound(s, 2);
    return board(s);
  };

  it('gives it to the highest total outright', async () => {
    const view = await twoRounds([
      { name: 'Ahead', r1: ['arithmetic_error', 'unsourced_claim'], r2: ['arithmetic_error'] },
      { name: 'Behind', r1: ['arithmetic_error'], r2: [] },
    ]);
    expect(view.winners).toEqual(['Ahead']);
    expect(view.rows[0]!.trioName).toBe('Ahead');
  });

  it('breaks a tied total on the most distinct error types caught', async () => {
    const view = await twoRounds([
      // Both total 2. 'Broad' caught two different kinds; 'Narrow' caught the same kind
      // twice, which §14.1 scores the same and the seminar values less.
      { name: 'Broad', r1: ['arithmetic_error'], r2: ['unsourced_claim'] },
      { name: 'Narrow', r1: ['arithmetic_error'], r2: ['arithmetic_error'] },
    ]);
    expect(view.rows.map((each) => each.total)).toEqual([2, 2]);
    expect(view.winners).toEqual(['Broad']);
  });

  it('declares a draw rather than inventing a tie-breaker', async () => {
    const view = await twoRounds([
      { name: 'Even', r1: ['arithmetic_error'], r2: ['unsourced_claim'] },
      { name: 'Steven', r1: ['unsourced_claim'], r2: ['arithmetic_error'] },
    ]);
    // Same total, same breadth. Both names come back and the console says so.
    expect(view.winners).toEqual(['Even', 'Steven']);
  });
});

describe('what the board may not carry — the narrowed rule 4', () => {
  const populated = async (): Promise<Seeded> => {
    const s = await seed(['A', 'B']);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, {
      caught: ['arithmetic_error', 'unsourced_claim'],
      falseAccusations: 2,
    });
    await writeReport(s.sessionId, s.trios[1]!.trioId, 1, { caught: ['manufactured_causation'] });
    await finishRound(s, 1);
    await startRound2(s);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 2, { caught: ['arithmetic_error'], degraded: true });
    await finishRound(s, 2);
    return s;
  };

  it('carries no flag text, evidence, claim id, ground truth or worked line', async () => {
    const serialised = JSON.stringify(await board(await populated()));

    for (const secret of [
      'SECRET_FLAG_TEXT',
      'SECRET_CLAIM_0',
      'SECRET_TRUE_CLAIM',
      'SECRET_MISSED',
      'SECRET_TRUTH',
      'SECRET_UNEVIDENCED',
      'SECRET_WORKED_LINE',
    ]) {
      expect(serialised).not.toContain(secret);
    }
    for (const key of [
      'claimId',
      'claims',
      'groundTruth',
      'flagId',
      'flags',
      'evidence',
      'workedLine',
      'missed',
      'unevidenced',
      'correctedMemo',
      'quotedText',
      'presenterKey',
      'signingSecret',
      'resumeCode',
    ]) {
      expect(serialised).not.toContain(key);
    }
  });

  it('carries no scenario id, so a row never says which memo a group held', async () => {
    const serialised = JSON.stringify(await board(await populated()));
    expect(serialised).not.toContain('scenarioId');
    for (const id of ['korimako', 'kereru', 'kokako', 'rimu']) {
      expect(serialised).not.toContain(id);
    }
  });

  it('carries no ground truth text from any scenario, checked against the real content', async () => {
    const serialised = JSON.stringify(await board(await populated()));
    for (const id of ['korimako', 'kereru', 'kokako', 'rimu']) {
      for (const claim of getScenario(id)!.claims) {
        expect(serialised).not.toContain(claim.groundTruth);
        expect(serialised).not.toContain(claim.quotedText);
      }
    }
  });

  /**
   * The one field that could drift into free text. An error type reaches the board out of
   * a report's own JSON, which a model wrote, so it is filtered against §15's closed
   * vocabulary on the way out rather than trusted.
   */
  it('only ever emits error types from the §15 vocabulary', async () => {
    const view = await board(await populated());
    const emitted = view.rows.flatMap((each) => [
      ...(each.round1?.errorTypes ?? []),
      ...(each.round2?.errorTypes ?? []),
    ]);
    expect(emitted.length).toBeGreaterThan(0);
    for (const errorType of emitted) expect(ERROR_TYPES as readonly string[]).toContain(errorType);
  });

  it('drops an error type a malformed report invented', async () => {
    const s = await seed(['A']);
    await runInDurableObject(stub(s.sessionId), async (_instance, state) => {
      const trioRound = state.storage.sql
        .exec('SELECT id FROM trio_rounds WHERE trioId = ? AND round = 1 LIMIT 1', s.trios[0]!.trioId)
        .one();
      state.storage.sql.exec(
        `INSERT INTO audit_reports
           (id, trioRoundId, workedLine, caught, missed, falseAccusations, unevidenced, unresolved, score, degraded, completedAt)
         VALUES (?, ?, 'x', ?, '[]', '[]', '[]', '[]', 1, 0, ?)`,
        crypto.randomUUID(),
        String(trioRound['id']),
        JSON.stringify([
          { claimId: 'c1', errorType: 'arithmetic_error', flagId: 'f1' },
          { claimId: 'c2', errorType: 'the memo overstates the banking pilot', flagId: 'f2' },
        ]),
        Date.now(),
      );
    });
    await finishRound(s, 1);

    const entry = row(await board(s), 'A').round1!;
    expect(entry.errorTypes).toEqual(['arithmetic_error']);
  });

  it('keeps the scores it reports consistent with the stored reports', async () => {
    const s = await populated();
    const view = await board(s);
    // Round 1: 2 caught − 2 false accusations = 0. Round 2: 1 caught, degraded.
    expect(row(view, 'A').round1?.score).toBe(0);
    expect(row(view, 'A').round2?.score).toBe(1);
    expect(row(view, 'A').total).toBe(1);
    expect(row(view, 'A').round2?.degraded).toBe(true);
  });
});
