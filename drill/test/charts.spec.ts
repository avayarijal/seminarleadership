import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject, AggregateView, ComparisonView } from '../src/session-object';
import { errorTypesIn, getScenario, sharedErrorTypes } from '../src/content';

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

/** A session dealing all three round-1 packs, so bars must pool across scenarios. */
const seed = async (trioCount: number) => {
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

  const trios: Array<{ trioId: string; trioToken: string }> = [];
  for (let i = 0; i < trioCount; i++) {
    trios.push(
      await (await call('POST', `/sessions/${created.sessionId}/trios`, { name: `Trio ${i + 1}` })).json(),
    );
  }
  await call('POST', `/sessions/${created.sessionId}/start`, undefined, created.presenterToken);
  return { ...created, trios };
};

/**
 * Writes a report directly. The audit agent is Phase 9's business; these tests are about
 * what the chart does with reports that exist.
 */
const writeReport = (
  sessionId: string,
  trioId: string,
  round: 1 | 2,
  caught: string[],
  falseAccusations: Array<{ claimId: string }> = [],
): Promise<void> =>
  runInDurableObject(stub(sessionId), async (_instance, state) => {
    const trioRound = state.storage.sql
      .exec('SELECT id, scenarioId FROM trio_rounds WHERE trioId = ? AND round = ? LIMIT 1', trioId, round)
      .one();
    state.storage.sql.exec(
      `INSERT OR REPLACE INTO audit_reports
         (id, trioRoundId, workedLine, caught, missed, falseAccusations, unevidenced, unresolved, score, degraded, completedAt)
       VALUES (?, ?, 'x', ?, '[]', ?, '[]', '[]', ?, 0, ?)`,
      crypto.randomUUID(),
      String(trioRound['id']),
      JSON.stringify(caught.map((errorType, index) => ({ claimId: `c${index}`, errorType, flagId: `f${index}` }))),
      JSON.stringify(falseAccusations.map((each) => ({ ...each, flagId: 'f', claim: 'c', groundTruth: 'g' }))),
      caught.length - falseAccusations.length,
      Date.now(),
    );
  });

const submitAll = async (s: Awaited<ReturnType<typeof seed>>, round: 1 | 2) => {
  for (const trio of s.trios) await stub(s.sessionId).submitTrioRound({ trioId: trio.trioId, by: 'timer' });
  await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
  expect(round).toBeGreaterThan(0);
};

const aggregate = async (s: { sessionId: string; presenterToken: string }, round: 1 | 2) => {
  const response = await call('GET', `/sessions/${s.sessionId}/aggregate?round=${round}`, undefined, s.presenterToken);
  expect(response.status).toBe(200);
  return response.json<AggregateView>();
};

/* ------------------------------------------------------------------------ */

describe('the aggregate is held until release', () => {
  it('403s before the round is released, and 200s after', async () => {
    const s = await seed(3);
    const before = await call('GET', `/sessions/${s.sessionId}/aggregate?round=1`, undefined, s.presenterToken);
    expect(before.status).toBe(403);

    await submitAll(s, 1);
    expect((await call('GET', `/sessions/${s.sessionId}/aggregate?round=1`, undefined, s.presenterToken)).status).toBe(200);
  });

  it('refuses a trio token and an unauthenticated caller', async () => {
    const s = await seed(1);
    await submitAll(s, 1);
    expect((await call('GET', `/sessions/${s.sessionId}/aggregate?round=1`)).status).toBe(401);
    expect(
      (await call('GET', `/sessions/${s.sessionId}/aggregate?round=1`, undefined, s.trios[0]!.trioToken)).status,
    ).toBe(403);
  });

  it('rejects a round that is not 1 or 2', async () => {
    const s = await seed(1);
    await submitAll(s, 1);
    expect((await call('GET', `/sessions/${s.sessionId}/aggregate?round=9`, undefined, s.presenterToken)).status).toBe(422);
  });
});

describe('bars pool across the three round-1 scenarios', () => {
  it('counts a catch of the same type from different memos into one bar', async () => {
    const s = await seed(3);
    await submitAll(s, 1);

    // Whatever each trio was dealt, all three packs carry arithmetic_error.
    for (const trio of s.trios) await writeReport(s.sessionId, trio.trioId, 1, ['arithmetic_error']);

    const view = await aggregate(s, 1);
    const bar = view.bars.find((each) => each.errorType === 'arithmetic_error')!;
    expect(bar.caughtCount).toBe(3);
    expect(bar.outOf).toBe(3);

    // And the trios really were on more than one scenario, or this proves nothing.
    const scenarios = await runInDurableObject(stub(s.sessionId), async (_instance, state) =>
      state.storage.sql.exec('SELECT DISTINCT scenarioId FROM trio_rounds WHERE round = 1').toArray().length,
    );
    expect(scenarios).toBeGreaterThan(1);
  });

  it('counts outOf only for trios whose own memo carried that type', async () => {
    const s = await seed(3);
    await submitAll(s, 1);
    for (const trio of s.trios) await writeReport(s.sessionId, trio.trioId, 1, []);

    const view = await aggregate(s, 1);
    for (const bar of view.bars) {
      // Round 1 packs share all five types, so every counted trio could catch each one.
      expect(bar.outOf).toBe(3);
      expect(bar.caughtCount).toBe(0);
    }
    expect(view.bars).toHaveLength(5);
  });

  it('orders bars most-caught first', async () => {
    const s = await seed(3);
    await submitAll(s, 1);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, ['arithmetic_error', 'unsourced_claim']);
    await writeReport(s.sessionId, s.trios[1]!.trioId, 1, ['arithmetic_error', 'unsourced_claim']);
    await writeReport(s.sessionId, s.trios[2]!.trioId, 1, ['arithmetic_error']);

    const view = await aggregate(s, 1);
    const counts = view.bars.map((bar) => bar.caughtCount);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(view.bars[0]!.errorType).toBe('arithmetic_error');
    expect(view.bars[0]!.caughtCount).toBe(3);
    expect(view.bars[1]!.errorType).toBe('unsourced_claim');
  });

  it('counts a type once per trio even if two flags caught it', async () => {
    const s = await seed(1);
    await submitAll(s, 1);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, ['arithmetic_error', 'arithmetic_error']);

    const view = await aggregate(s, 1);
    expect(view.bars.find((bar) => bar.errorType === 'arithmetic_error')!.caughtCount).toBe(1);
  });
});

describe('a missing report is visible, not silent', () => {
  it('lowers reportsCounted and every denominator together', async () => {
    const s = await seed(3);
    await submitAll(s, 1);
    // Only two of the three trios have a report.
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, ['arithmetic_error']);
    await writeReport(s.sessionId, s.trios[1]!.trioId, 1, []);

    const view = await aggregate(s, 1);
    expect(view.trioCount).toBe(3);
    expect(view.reportsCounted).toBe(2);
    // The missing trio is in neither half of any bar — no bar divides by three.
    for (const bar of view.bars) expect(bar.outOf).toBe(2);
    expect(view.bars.find((bar) => bar.errorType === 'arithmetic_error')!.caughtCount).toBe(1);
  });

  it('reports zero counted when no report exists yet', async () => {
    const s = await seed(2);
    await submitAll(s, 1);
    const view = await aggregate(s, 1);

    expect(view.trioCount).toBe(2);
    expect(view.reportsCounted).toBe(0);
    expect(view.bars).toEqual([]);
  });
});

describe('trueClaimFlagCount', () => {
  it('counts how many false accusations the room made', async () => {
    const s = await seed(3);
    await submitAll(s, 1);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, [], [{ claimId: 'k1' }]);
    await writeReport(s.sessionId, s.trios[1]!.trioId, 1, [], [{ claimId: 'k1' }]);
    await writeReport(s.sessionId, s.trios[2]!.trioId, 1, [], []);

    expect((await aggregate(s, 1)).trueClaimFlagCount).toBe(2);
  });

  /**
   * The breakdown used to ship as [{claimId, scenarioId, count}]. The chart only ever
   * summed it, and claim identifiers stay forbidden on a projected screen even under the
   * narrowed rule 4 (§7 G2), so the ids are no longer in the payload at all.
   */
  it('carries no claim id to the console', async () => {
    const s = await seed(1);
    await submitAll(s, 1);
    await writeReport(s.sessionId, s.trios[0]!.trioId, 1, [], [{ claimId: 'k1' }]);

    const serialised = JSON.stringify(await aggregate(s, 1));
    expect(serialised).not.toContain('k1');
    expect(serialised).not.toContain('claimId');
    expect(serialised).not.toContain('scenarioId');
  });
});

describe('the comparison (§14.3)', () => {
  const finishBothRounds = async () => {
    const s = await seed(3);
    await submitAll(s, 1);
    for (const trio of s.trios) await writeReport(s.sessionId, trio.trioId, 1, ['arithmetic_error', 'unsourced_claim']);

    await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);
    for (const trio of s.trios) await stub(s.sessionId).submitTrioRound({ trioId: trio.trioId, by: 'timer' });
    await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
    for (const trio of s.trios) await writeReport(s.sessionId, trio.trioId, 2, ['arithmetic_error']);
    return s;
  };

  it('403s until round 2 is released', async () => {
    const s = await seed(2);
    expect((await call('GET', `/sessions/${s.sessionId}/comparison`, undefined, s.presenterToken)).status).toBe(403);

    await submitAll(s, 1);
    // Round 1 released is not enough.
    expect((await call('GET', `/sessions/${s.sessionId}/comparison`, undefined, s.presenterToken)).status).toBe(403);
  });

  it('covers exactly the error types every scenario carries, derived from content', async () => {
    const s = await finishBothRounds();
    const response = await call('GET', `/sessions/${s.sessionId}/comparison`, undefined, s.presenterToken);
    expect(response.status).toBe(200);
    const comparison = await response.json<ComparisonView>();

    // Derived, not hardcoded — and it agrees with what §14.3 names.
    expect(comparison.sharedTypes).toEqual(sharedErrorTypes());
    expect(comparison.sharedTypes).toEqual(['arithmetic_error', 'manufactured_causation', 'unsourced_claim']);

    // Each shared type really is in all four packs, and the round-1-only types are not.
    for (const type of comparison.sharedTypes) {
      for (const id of ['korimako', 'kereru', 'kokako', 'rimu']) {
        expect(errorTypesIn(getScenario(id)!), `${id}/${type}`).toContain(type);
      }
    }
    expect(comparison.sharedTypes).not.toContain('evidence_inflation');
    expect(comparison.sharedTypes).not.toContain('wrong_population');

    expect(comparison.round1.map((bar) => bar.errorType)).toEqual(comparison.sharedTypes);
    expect(comparison.round2.map((bar) => bar.errorType)).toEqual(comparison.sharedTypes);
  });

  it('puts the two rounds side by side without a total', async () => {
    const s = await finishBothRounds();
    const comparison = await (
      await call('GET', `/sessions/${s.sessionId}/comparison`, undefined, s.presenterToken)
    ).json<ComparisonView>();

    expect(comparison.round1.find((bar) => bar.errorType === 'arithmetic_error')).toMatchObject({
      caughtCount: 3,
      outOf: 3,
    });
    expect(comparison.round2.find((bar) => bar.errorType === 'arithmetic_error')).toMatchObject({
      caughtCount: 3,
      outOf: 3,
    });
    expect(comparison.round1.find((bar) => bar.errorType === 'unsourced_claim')!.caughtCount).toBe(3);
    expect(comparison.round2.find((bar) => bar.errorType === 'unsourced_claim')!.caughtCount).toBe(0);

    // No aggregate score anywhere: §14.3 forbids "3.1 of 5 versus 1.8 of 5".
    expect(Object.keys(comparison).sort()).toEqual(['round1', 'round2', 'sharedTypes']);
  });
});
