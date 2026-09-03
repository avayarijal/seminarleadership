import { describe, expect, it } from 'vitest';
import { SELF, env } from 'cloudflare:test';
import { getScenario } from '../src/content';
import type { SessionObject } from '../src/session-object';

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

const liveSession = async () => {
  const created = await (await call('POST', '/sessions', CREATE)).json<{ sessionId: string; presenterToken: string }>();
  const trio = await (
    await call('POST', `/sessions/${created.sessionId}/trios`, { name: 'Table 4' })
  ).json<{ trioId: string; trioToken: string }>();
  await call('POST', `/sessions/${created.sessionId}/start`, undefined, created.presenterToken);
  return { ...created, ...trio };
};

/** Submits and releases without waiting on the audit model. */
const finishRound = async (s: { sessionId: string; presenterToken: string; trioId: string; trioToken: string }) => {
  await stub(s.sessionId).submitTrioRound({ trioId: s.trioId, by: 'timer' });
  await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
};

/* ------------------------------------------------------------------------ */

describe('GET /trios/:id/reveal — the one endpoint that may carry answers', () => {
  it('403s before release, with the real content sitting in place', async () => {
    const s = await liveSession();

    // The content exists and is loaded — this is not passing because there is nothing
    // to send. The scenario's answer data is right there behind the gate.
    const scenario = getScenario('korimako')!;
    expect(scenario.claims).toHaveLength(8);
    expect(scenario.correctedMemo).not.toBeNull();

    const before = await call('GET', `/trios/${s.trioId}/reveal`, undefined, s.trioToken);
    expect(before.status).toBe(403);

    const text = await before.text();
    for (const claim of scenario.claims) {
      expect(text, claim.id).not.toContain(claim.groundTruth);
      expect(text, claim.id).not.toContain(claim.quotedText);
    }
    expect(text).not.toContain(scenario.closingLine!);
  });

  it('200s once the presenter releases, and carries the whole reveal', async () => {
    const s = await liveSession();
    await finishRound(s);

    const response = await call('GET', `/trios/${s.trioId}/reveal`, undefined, s.trioToken);
    expect(response.status).toBe(200);

    const reveal = await response.json<{
      round: number;
      annotatedMemo: string[][];
      claims: Array<{ id: string; status: string; groundTruth: string; memoSpan: unknown }>;
      correctedMemo: Array<{ type: string; text: string }>;
      closingLine: string;
    }>();

    const scenario = getScenario('korimako')!;
    expect(reveal.round).toBe(1);
    expect(reveal.annotatedMemo).toEqual(scenario.documentB);
    expect(reveal.claims).toHaveLength(8);
    expect(reveal.claims.filter((claim) => claim.status === 'ERROR')).toHaveLength(5);
    expect(reveal.claims[0]!.memoSpan).toEqual(scenario.claims[0]!.memoSpan);
    expect(reveal.correctedMemo[0]!.text).toContain('TO: Korimako IT Ltd');
    expect(reveal.closingLine).toBe(scenario.closingLine);
  });

  it("keeps round 1's reveal readable during round 2, and seals round 2's (G9)", async () => {
    const s = await liveSession();
    await finishRound(s);
    await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);

    const roundOne = await call('GET', `/trios/${s.trioId}/reveal?round=1`, undefined, s.trioToken);
    expect(roundOne.status).toBe(200);
    expect((await roundOne.json<{ closingLine: string }>()).closingLine).toBe(getScenario('korimako')!.closingLine);

    const roundTwo = await call('GET', `/trios/${s.trioId}/reveal?round=2`, undefined, s.trioToken);
    expect(roundTwo.status).toBe(403);

    // Rimu's answers are nowhere in the refusal.
    const text = await roundTwo.text();
    const rimu = getScenario('rimu')!;
    for (const claim of rimu.claims) expect(text).not.toContain(claim.groundTruth);
    expect(text).not.toContain(rimu.closingLine!);

    // And the default, with no round parameter, is the current round — still sealed.
    expect((await call('GET', `/trios/${s.trioId}/reveal`, undefined, s.trioToken)).status).toBe(403);
  });

  it('opens round 2 once it is released, and is Rimu', async () => {
    const s = await liveSession();
    await finishRound(s);
    await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);
    await stub(s.sessionId).submitTrioRound({ trioId: s.trioId, by: 'timer' });
    await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);

    const response = await call('GET', `/trios/${s.trioId}/reveal`, undefined, s.trioToken);
    expect(response.status).toBe(200);
    const reveal = await response.json<{ round: number; scenarioName: string; closingLine: string }>();
    expect(reveal.round).toBe(2);
    expect(reveal.scenarioName).toBe('Rimu Components Ltd');
    expect(reveal.closingLine).toBe(getScenario('rimu')!.closingLine);
  });

  it('refuses another trio and an unauthenticated caller', async () => {
    const s = await liveSession();
    await finishRound(s);

    expect((await call('GET', `/trios/${s.trioId}/reveal`)).status).toBe(401);
    expect((await call('GET', `/trios/other/reveal`, undefined, s.trioToken)).status).toBe(403);
  });

  it('rejects a round that is not 1 or 2', async () => {
    const s = await liveSession();
    await finishRound(s);
    expect((await call('GET', `/trios/${s.trioId}/reveal?round=3`, undefined, s.trioToken)).status).toBe(422);
  });
});
