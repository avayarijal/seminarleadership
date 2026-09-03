import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject } from '../src/session-object';
import { getScenario } from '../src/content';

const BASE = 'https://drill.test';

const post = (path: string, body?: unknown, token?: string): Promise<Response> =>
  SELF.fetch(`${BASE}${path}`, {
    method: 'POST',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: {
      'content-type': 'application/json',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
  });

const get = (path: string, token: string): Promise<Response> =>
  SELF.fetch(`${BASE}${path}`, { headers: { authorization: `Bearer ${token}` } });

const CREATE = {
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: ['korimako'],
  round2ScenarioId: 'rimu',
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};

const stub = (sessionId: string): DurableObjectStub<SessionObject> =>
  env.SESSION.get(env.SESSION.idFromString(sessionId));

interface Trio {
  trioId: string;
  trioToken: string;
}

const session = async (trioCount = 1) => {
  const created = await (await post('/sessions', CREATE)).json<{ sessionId: string; presenterToken: string }>();
  const trios: Trio[] = [];
  for (let i = 0; i < trioCount; i++) {
    trios.push(await (await post(`/sessions/${created.sessionId}/trios`, { name: `Trio ${i + 1}` })).json<Trio>());
  }
  await post(`/sessions/${created.sessionId}/start`, undefined, created.presenterToken);
  return { ...created, trios };
};

/** Replaces fetch inside the object for the duration of `body`. */
const withModel = async <T>(
  sessionId: string,
  respond: (init?: RequestInit) => Response | Promise<Response>,
  body: (instance: SessionObject, state: DurableObjectState) => Promise<T>,
): Promise<T> =>
  runInDurableObject(stub(sessionId), async (instance, state) => {
    const original = globalThis.fetch;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => respond(init)) as typeof fetch;
    try {
      return await body(instance, state);
    } finally {
      globalThis.fetch = original;
    }
  });

/**
 * Installs a model stub at test scope, before the object is touched — the constructor
 * can start generation, so a stub installed inside runInDurableObject would be too late.
 */
const installModel = (respond: (init?: RequestInit) => Response | Promise<Response>): (() => void) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => respond(init)) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
};

const reportsIn = (state: DurableObjectState) =>
  state.storage.sql.exec('SELECT * FROM audit_reports').toArray();

const modelReply = (audit: unknown): Response =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(audit) }] } }] }), {
    status: 200,
  });

const reportRow = (sessionId: string) =>
  runInDurableObject(stub(sessionId), async (_instance, state) =>
    state.storage.sql.exec('SELECT * FROM audit_reports').toArray(),
  );

/* ------------------------------------------------------------------------ */

describe('generation runs after submit', () => {
  it('produces a report from the model\'s categorisation', async () => {
    const s = await session();
    const trio = s.trios[0]!;

    await post(`/trios/${trio.trioId}/flags`, { claim: 'the $2.7m total', evidence: 'Adds to 2,460,000.', source: 'typed' }, trio.trioToken);

    await withModel(
      s.sessionId,
      () =>
        modelReply({
          workedLine: 'You recomputed the revenue total from the raw lines.',
          flags: [{ flagId: 'ignored', outcome: 'caught', claimId: 'k2' }],
        }),
      async (instance) => {
        await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
        await instance.awaitPendingAudits();
      },
    );

    const rows = await reportRow(s.sessionId);
    expect(rows).toHaveLength(1);
    expect(String(rows[0]!['workedLine'])).toContain('recomputed');
    // The model named a flagId that was not submitted; it is discarded, and the trio's
    // real flag defaults to unresolved.
    expect(Number(rows[0]!['score'])).toBe(0);
    expect(JSON.parse(String(rows[0]!['missed']))).toHaveLength(5);
  });

  it('submit returns without waiting for the model', async () => {
    const s = await session(2);
    const trio = s.trios[0]!;

    const started = Date.now();
    await withModel(
      s.sessionId,
      () => modelReply({ workedLine: 'x', flags: [] }),
      async (instance) => {
        const result = await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
        expect(result.ok).toBe(true);
      },
    );
    // Not a latency benchmark — just that submit does not block on a model round trip.
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('failure produces a degraded report', () => {
  it('retries once, then stores the deterministic fallback', async () => {
    const s = await session();
    const trio = s.trios[0]!;
    await post(`/trios/${trio.trioId}/flags`, { claim: 'something', evidence: 'anything', source: 'typed' }, trio.trioToken);

    let attempts = 0;
    await withModel(
      s.sessionId,
      () => {
        attempts += 1;
        return new Response('upstream is unwell', { status: 500 });
      },
      async (instance) => {
        await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
        await instance.awaitPendingAudits();
      },
    );

    expect(attempts).toBe(2); // one try, one retry
    const rows = await reportRow(s.sessionId);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!['degraded'])).toBe(1);
    expect(Number(rows[0]!['score'])).toBe(0);
    expect(String(rows[0]!['workedLine'])).toContain('1 flag');

    const missed = JSON.parse(String(rows[0]!['missed'])) as Array<{ claimId: string }>;
    const errors = getScenario('korimako')!.claims.filter((claim) => claim.status === 'ERROR');
    expect(missed.map((entry) => entry.claimId)).toEqual(errors.map((claim) => claim.id));
  });
});

describe('reports are held until release (G3)', () => {
  it('403s before release even when generation has finished', async () => {
    const s = await session();
    const trio = s.trios[0]!;

    await withModel(
      s.sessionId,
      () => modelReply({ workedLine: 'Done.', flags: [] }),
      async (instance) => {
        await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
        await instance.awaitPendingAudits();
      },
    );
    expect(await reportRow(s.sessionId)).toHaveLength(1);

    const held = await get(`/trios/${trio.trioId}/report`, trio.trioToken);
    expect(held.status).toBe(403);

    await post(`/sessions/${s.sessionId}/release`, undefined, s.presenterToken);

    const released = await get(`/trios/${trio.trioId}/report`, trio.trioToken);
    expect(released.status).toBe(200);
    const report = await released.json<{ workedLine: string; score: number; missed: unknown[] }>();
    expect(report.workedLine).toBe('Done.');
    expect(report.score).toBe(0);
    expect(report.missed).toHaveLength(5);
  });

  it('202s when the report is not there yet', async () => {
    const s = await session();
    const trio = s.trios[0]!;

    // Submitted, but nothing was ever stored — the object was evicted mid-generation,
    // say. The endpoint must say "being prepared", not 404, and must ask again.
    const response = await withModel(
      s.sessionId,
      () => new Response('unavailable', { status: 503 }),
      async (_instance, state) => {
        state.storage.sql.exec("UPDATE trio_rounds SET submittedAt = 1, submittedBy = 'trio'");
        state.storage.sql.exec("UPDATE sessions SET phase = 'released', reportsReleasedAt = 2");
        return get(`/trios/${trio.trioId}/report`, trio.trioToken);
      },
    );

    expect(response.status).toBe(202);
    expect((await response.json<{ message: string }>()).message).toBe('Your report is being prepared.');
  });
});

describe('an owed audit survives the object being lost', () => {
  it('restarts generation when the object is constructed again', async () => {
    const s = await session();
    const trio = s.trios[0]!;
    await post(`/trios/${trio.trioId}/flags`, { claim: 'the total', evidence: 'It adds to 2,460,000.', source: 'typed' }, trio.trioToken);

    // The model never answers, so generation is still in flight when the object dies —
    // the eviction this guards against. A fast failure would have written a degraded
    // report before the abort landed.
    const hang = installModel(() => new Promise<Response>(() => {}));
    try {
      await runInDurableObject(stub(s.sessionId), async (instance) => {
        await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
      });
    } finally {
      hang();
    }

    // The owed marker is committed by the submit that set it — a separate read proves
    // it, and is why an abort after this point is recoverable.
    await runInDurableObject(stub(s.sessionId), async (_instance, state) => {
      expect(Number(state.storage.sql.exec('SELECT auditOwed FROM trio_rounds').one()['auditOwed'])).toBe(1);
    });
    expect(await reportRow(s.sessionId)).toHaveLength(0);

    // Kill the instance. The queue lives in memory and goes with it.
    await runInDurableObject(stub(s.sessionId), async (_instance, state) => {
      state.abort('test: simulating eviction');
    }).catch(() => {
      // abort() rejects the call that requested it; that is the point of it.
    });

    // A new instance is constructed on the next access, and its constructor is what
    // notices the owed audit — so the stub has to be in place before we touch it.
    const restore = installModel(() => modelReply({ workedLine: 'Recovered.', flags: [] }));
    try {
      await runInDurableObject(stub(s.sessionId), async (instance) => {
        await instance.awaitPendingAudits();
      });
    } finally {
      restore();
    }

    const rows = await reportRow(s.sessionId);
    expect(rows).toHaveLength(1);
    expect(String(rows[0]!['workedLine'])).toBe('Recovered.');
    expect(Number(rows[0]!['degraded'])).toBe(0);
    expect(Number(rows[0]!['auditOwed'] ?? 0)).toBe(0);
  });

  it('clears the owed marker once the report is stored', async () => {
    const s = await session();
    const trio = s.trios[0]!;

    await withModel(
      s.sessionId,
      () => modelReply({ workedLine: 'Done.', flags: [] }),
      async (instance) => {
        await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
        await instance.awaitPendingAudits();
      },
    );

    await runInDurableObject(stub(s.sessionId), async (_instance, state) => {
      expect(Number(state.storage.sql.exec('SELECT auditOwed FROM trio_rounds').one()['auditOwed'])).toBe(0);
    });
  });
});

describe('the timer burst', () => {
  it('produces a report for all nine trios submitted at once', async () => {
    const s = await session(9);
    for (const trio of s.trios) {
      await post(
        `/trios/${trio.trioId}/flags`,
        { claim: 'the total', evidence: 'It adds to 2,460,000.', source: 'typed' },
        trio.trioToken,
      );
    }

    let calls = 0;
    let peak = 0;
    let inFlight = 0;

    await runInDurableObject(stub(s.sessionId), async (instance) => {
      const original = globalThis.fetch;
      globalThis.fetch = (async () => {
        calls += 1;
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await scheduler.wait(5);
        inFlight -= 1;
        return modelReply({
          workedLine: 'You checked the total.',
          flags: [],
        });
      }) as typeof fetch;

      try {
        // The alarm submits every outstanding trio at once.
        const outcome = await instance.onAlarm();
        expect(outcome.autoSubmitted).toBe(9);
        await instance.awaitPendingAudits();
      } finally {
        globalThis.fetch = original;
      }
    });

    const rows = await reportRow(s.sessionId);
    expect(rows).toHaveLength(9);
    expect(calls).toBe(9);
    // Three at a time, never nine at once, so one session cannot burst the API.
    expect(peak).toBeLessThanOrEqual(3);

    const trioRoundIds = new Set(rows.map((row) => String(row['trioRoundId'])));
    expect(trioRoundIds.size).toBe(9);
  });
});
