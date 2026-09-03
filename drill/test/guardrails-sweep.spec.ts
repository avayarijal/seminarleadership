import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject } from '../src/session-object';
import { getScenario } from '../src/content';

/**
 * §7's acceptance criteria, enforced explicitly rather than assumed.
 *
 * Most of G1–G9 accumulated tests during the build; this file is the sweep, and it
 * carries the cases a build can drift away from. Nothing here weakens an existing test —
 * where a guardrail was already covered, this adds the case that was not.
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

const CREATE = (round1: string[], round2: string) => ({
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: round1,
  round2ScenarioId: round2,
  round1CoachBudget: 4,
  round2CoachBudget: 3,
});

const seed = async (scenarioId: string, trioCount = 1) => {
  const created = await (await call('POST', '/sessions', CREATE([scenarioId], 'rimu'))).json<{
    sessionId: string;
    presenterToken: string;
  }>();
  const trios: Array<{ trioId: string; trioToken: string }> = [];
  for (let i = 0; i < trioCount; i++) {
    trios.push(await (await call('POST', `/sessions/${created.sessionId}/trios`, { name: `Trio ${i + 1}` })).json());
  }
  await call('POST', `/sessions/${created.sessionId}/start`, undefined, created.presenterToken);
  return { ...created, trios };
};

/**
 * Every string in a scenario that a participant must not see before release.
 *
 * Text the trio can already read in its own two documents is excluded: the corrected
 * memo is a rewrite of the same memo, so it shares sub-headings with it — Rimu's
 * "Credit blocking" is a heading in both. A heading the trio is looking at is not a
 * leak, and treating it as one would make this test fail for the wrong reason.
 */
const answerData = (scenarioId: string): string[] => {
  const scenario = getScenario(scenarioId)!;
  const out: string[] = [];
  for (const claim of scenario.claims) {
    out.push(claim.groundTruth);
    if (claim.errorType) out.push(claim.errorType);
  }
  for (const block of scenario.correctedMemo ?? []) {
    if (block.type !== 'table') out.push(block.text);
  }
  if (scenario.closingLine) out.push(scenario.closingLine);

  const visible = [
    ...scenario.documentA.map((block) => (block.type === 'table' ? '' : block.text)),
    ...scenario.documentB.flat(),
  ].join('\n');

  return out.filter((text) => text.length > 12 && !visible.includes(text));
};

const withModel = <T>(sessionId: string, reply: string, body: (instance: SessionObject) => Promise<T>): Promise<T> =>
  runInDurableObject(stub(sessionId), async (instance) => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] } }] }), {
        status: 200,
      })) as typeof fetch;
    try {
      return await body(instance);
    } finally {
      globalThis.fetch = original;
    }
  });

/* -- G1 ------------------------------------------------------------------- */

describe('G1 — no answer data reaches a participant device before release', () => {
  for (const scenarioId of ['korimako', 'rimu']) {
    it(`holds across every participant endpoint, for ${scenarioId}`, async () => {
      const s = await seed(scenarioId, 2);
      const trio = s.trios[0]!;

      // Real content, loaded and present — a pass must mean the gate held, not that
      // there was nothing to leak.
      const forbidden = answerData(scenarioId);
      expect(forbidden.length).toBeGreaterThan(8);

      await call(
        'POST',
        `/trios/${trio.trioId}/flags`,
        { claim: 'the revenue total', evidence: 'It adds up differently.', source: 'typed' },
        trio.trioToken,
      );

      const responses: Array<[string, Response]> = [
        ['state', await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)],
        ['documents', await call('GET', `/trios/${trio.trioId}/documents`, undefined, trio.trioToken)],
        ['flags', await call('GET', `/trios/${trio.trioId}/flags`, undefined, trio.trioToken)],
        ['coach transcript', await call('GET', `/trios/${trio.trioId}/coach`, undefined, trio.trioToken)],
        ['report', await call('GET', `/trios/${trio.trioId}/report`, undefined, trio.trioToken)],
        ['reveal', await call('GET', `/trios/${trio.trioId}/reveal`, undefined, trio.trioToken)],
      ];

      // The coach's own reply, too: the model is given no documents, so its answer
      // cannot carry them, but the endpoint's envelope must not either.
      const coachReply = await withModel(s.sessionId, 'Find the raw figures and do the arithmetic yourself.', (instance) =>
        instance.coach({ trioId: trio.trioId, body: 'How do we check a total?' }),
      );
      expect(coachReply.ok).toBe(true);
      responses.push(['coach reply', new Response(JSON.stringify(coachReply))]);

      for (const [name, response] of responses) {
        const text = await response.text();
        for (const secret of forbidden) {
          expect(text, `${name} leaked "${secret.slice(0, 46)}…"`).not.toContain(secret);
        }
        // Nor the shape of an answer: no claim array, no ground truth, no error type.
        // A flag's own memoSpan is NOT in this list — it is the trio's record of where
        // it tapped, returned to the trio that made it.
        for (const key of ['groundTruth', 'correctedMemo', 'closingLine', 'errorType', '"claims"']) {
          expect(text, `${name} carried ${key}`).not.toContain(key);
        }
      }

      // And the two gated endpoints refused outright, rather than returning an empty body.
      expect(responses.find(([name]) => name === 'report')![1].status).toBe(403);
      expect(responses.find(([name]) => name === 'reveal')![1].status).toBe(403);
    });
  }

  it('never states or implies how many planted errors exist, before release', async () => {
    const s = await seed('korimako');
    const trio = s.trios[0]!;

    const documents = await (await call('GET', `/trios/${trio.trioId}/documents`, undefined, trio.trioToken)).text();
    const state = await (await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)).text();

    for (const text of [documents, state]) {
      expect(text).not.toMatch(/five planted|5 planted|planted error/i);
      expect(text).not.toContain('claimCount');
      expect(text).not.toContain('errorCount');
    }
  });
});

/* -- G2 ------------------------------------------------------------------- */

describe('G2 — the presenter payload is exactly nine fields', () => {
  it('has this field set and no other, so a third addition must be deliberate', async () => {
    const s = await seed('korimako', 2);
    const payload = await (
      await call('GET', `/sessions/${s.sessionId}/presenter`, undefined, s.presenterToken)
    ).json<Record<string, unknown>>();

    // It has grown twice already — joinCode in Phase 7, startedAt in Phase 6b. Each was
    // argued for at the time. This list is the record of what was agreed.
    expect(Object.keys(payload).sort()).toEqual([
      'endsAt',
      'expectedTrioCount',
      'joinCode',
      'lateJoinOpen',
      'phase',
      'round',
      'startedAt',
      'submittedCount',
      'trioNames',
    ]);
  });
});

/* -- G3 ------------------------------------------------------------------- */

describe('G3 — reports are held, never trickled', () => {
  it('holds a finished report until the presenter releases', async () => {
    const s = await seed('korimako', 2);
    const [early, late] = s.trios as [{ trioId: string; trioToken: string }, { trioId: string; trioToken: string }];

    await withModel(s.sessionId, 'x', async (instance) => {
      await instance.submitTrioRound({ trioId: early.trioId, by: 'trio' });
      await instance.awaitPendingAudits();
    });

    // The report exists server-side...
    const stored = await runInDurableObject(stub(s.sessionId), async (_instance, state) =>
      state.storage.sql.exec('SELECT count(*) AS n FROM audit_reports').one(),
    );
    expect(Number(stored['n'])).toBe(1);

    // ...and the trio that finished first still cannot read it.
    expect((await call('GET', `/trios/${early.trioId}/report`, undefined, early.trioToken)).status).toBe(403);

    await withModel(s.sessionId, 'x', async (instance) => {
      await instance.submitTrioRound({ trioId: late.trioId, by: 'trio' });
      await instance.awaitPendingAudits();
    });
    // Still held: everyone being in is not release. Only the presenter releases.
    expect((await call('GET', `/trios/${early.trioId}/report`, undefined, early.trioToken)).status).toBe(403);

    await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
    expect((await call('GET', `/trios/${early.trioId}/report`, undefined, early.trioToken)).status).toBe(200);
  });
});

/* -- G4 ------------------------------------------------------------------- */

describe('G4 — the coach budget is server-authoritative', () => {
  it('cannot be reset by resuming, reloading, a second device, or a request in flight', async () => {
    const s = await seed('korimako');
    const trio = s.trios[0]!;

    await withModel(s.sessionId, 'Reply', async (instance) => {
      const first = await instance.coach({ trioId: trio.trioId, body: 'One' });
      expect(first.ok && first.value.remaining).toBe(3);
    });

    const remaining = async (token: string): Promise<number | null> =>
      (await (await call('GET', `/trios/${trio.trioId}/state`, undefined, token)).json<{ coachRemaining: number | null }>())
        .coachRemaining;

    // 1. A reload: same token, fresh request.
    expect(await remaining(trio.trioToken)).toBe(3);

    // 2. A resume on another device: a new token for the same trio.
    const resumed = await (
      await call('POST', `/sessions/${s.sessionId}/trios/resume`, {
        resumeCode: (await (await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)).json<{ resumeCode: string }>())
          .resumeCode,
      })
    ).json<{ trioToken: string }>();
    expect(await remaining(resumed.trioToken)).toBe(3);

    // 3. A second device holding the original token sees the same number.
    expect(await remaining(trio.trioToken)).toBe(3);

    // 4. A request in flight: the second is refused rather than spending a second message.
    await runInDurableObject(stub(s.sessionId), async (instance) => {
      const original = globalThis.fetch;
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      globalThis.fetch = (async () => {
        await held;
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Reply' }] } }] }), {
          status: 200,
        });
      }) as typeof fetch;
      try {
        const inFlight = instance.coach({ trioId: trio.trioId, body: 'Two' });
        const second = await instance.coach({ trioId: trio.trioId, body: 'Two again' });
        expect(second.ok).toBe(false);
        release();
        const settled = await inFlight;
        expect(settled.ok && settled.value.remaining).toBe(2);
      } finally {
        globalThis.fetch = original;
      }
    });

    expect(await remaining(trio.trioToken)).toBe(2);
  });

  it('issues round 2 a new budget rather than carrying round 1 over', async () => {
    const s = await seed('korimako');
    const trio = s.trios[0]!;

    await withModel(s.sessionId, 'Reply', async (instance) => {
      await instance.coach({ trioId: trio.trioId, body: 'One' });
      await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
      await instance.awaitPendingAudits();
    });
    await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
    await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);

    const state = await (
      await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)
    ).json<{ round: number; coachRemaining: number }>();
    expect(state.round).toBe(2);
    // 3, not 4 and not 3-plus-the-unused-one.
    expect(state.coachRemaining).toBe(3);
  });
});

/* -- G6 ------------------------------------------------------------------- */

describe('G6 — failed coach calls are free', () => {
  it('spends nothing on a timeout, an API error, or an empty reply', async () => {
    for (const failure of [
      () => new Response('upstream', { status: 500 }),
      () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '  ' }] } }] }), { status: 200 }),
    ]) {
      const s = await seed('korimako');
      const trio = s.trios[0]!;

      await runInDurableObject(stub(s.sessionId), async (instance) => {
        const original = globalThis.fetch;
        globalThis.fetch = (async () => failure()) as typeof fetch;
        try {
          const result = await instance.coach({ trioId: trio.trioId, body: 'Anything' });
          expect(result.ok).toBe(false);
        } finally {
          globalThis.fetch = original;
        }
      });

      const state = await (
        await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)
      ).json<{ coachRemaining: number }>();
      expect(state.coachRemaining).toBe(4);
    }
  });
});

/* -- G9 ------------------------------------------------------------------- */

describe('G9 — round 1 answers stay available in round 2, round 2 stays sealed', () => {
  it('opens round 1 and seals round 2, on both the report and the reveal', async () => {
    const s = await seed('korimako');
    const trio = s.trios[0]!;

    await withModel(s.sessionId, 'Round one.', async (instance) => {
      await instance.submitTrioRound({ trioId: trio.trioId, by: 'trio' });
      await instance.awaitPendingAudits();
    });
    await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
    await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);

    // Round 1 remains readable while round 2 is being worked.
    expect((await call('GET', `/trios/${trio.trioId}/report?round=1`, undefined, trio.trioToken)).status).toBe(200);
    const revealOne = await call('GET', `/trios/${trio.trioId}/reveal?round=1`, undefined, trio.trioToken);
    expect(revealOne.status).toBe(200);
    expect((await revealOne.json<{ closingLine: string }>()).closingLine).toBe(getScenario('korimako')!.closingLine);

    // Round 2 is sealed, and nothing about Rimu leaks through the refusal.
    const revealTwo = await call('GET', `/trios/${trio.trioId}/reveal?round=2`, undefined, trio.trioToken);
    expect(revealTwo.status).toBe(403);
    const refusal = await revealTwo.text();
    for (const secret of answerData('rimu')) expect(refusal).not.toContain(secret);

    expect((await call('GET', `/trios/${trio.trioId}/report?round=2`, undefined, trio.trioToken)).status).toBe(403);

    // Nor through the round-2 documents, which a trio does hold while working.
    const documents = await (await call('GET', `/trios/${trio.trioId}/documents`, undefined, trio.trioToken)).text();
    for (const secret of answerData('rimu')) expect(documents).not.toContain(secret);
  });
});
