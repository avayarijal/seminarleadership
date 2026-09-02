import { describe, expect, it } from 'vitest';
import { SELF } from 'cloudflare:test';
import { getScenario, scenarioIds } from '../src/content';
import { ERROR_TYPES } from '../src/content/types';

const BASE = 'https://drill.test';
const api = (path: string, init: RequestInit = {}): Promise<Response> => SELF.fetch(`${BASE}${path}`, init);

const CREATE_BODY = {
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: ['korimako', 'kereru', 'kokako'],
  round2ScenarioId: 'rimu',
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};

const call = (method: string, path: string, body?: unknown, token?: string): Promise<Response> =>
  api(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: {
      'content-type': 'application/json',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
  });

interface Trio {
  trioId: string;
  trioToken: string;
}

const seed = async (started = true) => {
  const created = await (await call('POST', '/sessions', CREATE_BODY)).json<{
    sessionId: string;
    presenterToken: string;
  }>();

  const trios: Trio[] = [];
  for (const name of ['Trio A', 'Trio B', 'Trio C']) {
    trios.push(await (await call('POST', `/sessions/${created.sessionId}/trios`, { name })).json<Trio>());
  }
  if (started) {
    expect((await call('POST', `/sessions/${created.sessionId}/start`, undefined, created.presenterToken)).status).toBe(200);
  }
  return { ...created, trios };
};

const documentsFor = async (trio: Trio): Promise<Response> =>
  call('GET', `/trios/${trio.trioId}/documents`, undefined, trio.trioToken);

/* ------------------------------------------------------------------------ */

describe('GET /trios/:id/documents', () => {
  it('returns exactly documentA, documentB and instructions', async () => {
    const { trios } = await seed();
    const response = await documentsFor(trios[0]!);
    const body = await response.json<Record<string, unknown>>();

    expect(response.status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(['documentA', 'documentB', 'instructions']);
    expect(Array.isArray(body['documentA'])).toBe(true);
    expect(Array.isArray(body['documentB'])).toBe(true);
    expect(String(body['instructions'])).toContain('not everything suspicious is wrong');
  });

  it('returns the documents of the scenario that trio was dealt', async () => {
    const { sessionId, presenterToken, trios } = await seed(false);
    const started = await (
      await call('POST', `/sessions/${sessionId}/start`, undefined, presenterToken)
    ).json<{ assignments: Array<{ trioName: string; scenarioId: string; scenarioName: string }> }>();

    // The assignments now carry a real name, not null.
    for (const assignment of started.assignments) {
      expect(assignment.scenarioName).toBe(getScenario(assignment.scenarioId)!.name);
    }

    for (const trio of trios) {
      const state = await (
        await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)
      ).json<{ scenarioId: string; scenarioName: string }>();

      const scenario = getScenario(state.scenarioId)!;
      expect(state.scenarioName).toBe(scenario.name);

      const body = await (await documentsFor(trio)).json<{ documentB: string[][] }>();
      expect(body.documentB).toEqual(scenario.documentB);
    }
  });

  it('is 409 before the round starts', async () => {
    const { trios } = await seed(false);
    const response = await documentsFor(trios[0]!);

    expect(response.status).toBe(409);
    expect((await response.json<{ error: { code: string } }>()).error.code).toBe('round_not_started');
  });

  it('is 401 without a token and 403 with another trio\'s', async () => {
    const { trios } = await seed();
    expect((await call('GET', `/trios/${trios[0]!.trioId}/documents`)).status).toBe(401);
    expect(
      (await call('GET', `/trios/${trios[1]!.trioId}/documents`, undefined, trios[0]!.trioToken)).status,
    ).toBe(403);
  });

  it('gives a round-2 trio the Rimu documents, not its round-1 scenario', async () => {
    const { sessionId, presenterToken, trios } = await seed();

    const round1 = await (await documentsFor(trios[0]!)).json<{ documentB: string[][] }>();
    const round1State = await (
      await call('GET', `/trios/${trios[0]!.trioId}/state`, undefined, trios[0]!.trioToken)
    ).json<{ scenarioId: string }>();
    expect(round1State.scenarioId).not.toBe('rimu');

    for (const trio of trios) await call('POST', `/trios/${trio.trioId}/submit`, undefined, trio.trioToken);
    await call('POST', `/sessions/${sessionId}/release`, undefined, presenterToken);
    await call('POST', `/sessions/${sessionId}/next-round`, undefined, presenterToken);

    const rimu = getScenario('rimu')!;
    const round2 = await (await documentsFor(trios[0]!)).json<{ documentB: string[][]; documentA: unknown[] }>();

    expect(round2.documentB).toEqual(rimu.documentB);
    expect(round2.documentA).toEqual(rimu.documentA);
    expect(round2.documentB).not.toEqual(round1.documentB);

    const state = await (
      await call('GET', `/trios/${trios[0]!.trioId}/state`, undefined, trios[0]!.trioToken)
    ).json<{ scenarioId: string; scenarioName: string }>();
    expect(state).toMatchObject({ scenarioId: 'rimu', scenarioName: 'Rimu Components Ltd' });
  });
});

describe('G1 — the documents payload carries no answer data', () => {
  it('contains no groundTruth, no errorType and no claims key, for every scenario', async () => {
    const { sessionId, presenterToken, trios } = await seed();

    const check = async (trio: Trio, scenarioId: string): Promise<void> => {
      const text = await (await documentsFor(trio)).text();
      const scenario = getScenario(scenarioId)!;

      for (const claim of scenario.claims) {
        expect(text, `${scenarioId}/${claim.id} groundTruth`).not.toContain(claim.groundTruth);
        expect(text, `${scenarioId}/${claim.id} id`).not.toContain(`"${claim.id}"`);
        // matchHints are deliberately NOT checked: they quote the memo's own wording,
        // including the planted figures, so they belong in documentB by definition.
        // What must never appear is the key that says which of them is wrong.
      }
      for (const errorType of ERROR_TYPES) {
        expect(text, `${scenarioId} ${errorType}`).not.toContain(errorType);
      }
      for (const key of ['claims', 'groundTruth', 'errorType', 'memoSpan', 'matchHints', 'correctedMemo', 'difficulty', 'status']) {
        expect(text, `${scenarioId} key ${key}`).not.toContain(key);
      }
    };

    for (const trio of trios) {
      const state = await (
        await call('GET', `/trios/${trio.trioId}/state`, undefined, trio.trioToken)
      ).json<{ scenarioId: string }>();
      await check(trio, state.scenarioId);
    }

    // And again for Rimu in round 2, so every one of the four is covered.
    for (const trio of trios) await call('POST', `/trios/${trio.trioId}/submit`, undefined, trio.trioToken);
    await call('POST', `/sessions/${sessionId}/release`, undefined, presenterToken);
    await call('POST', `/sessions/${sessionId}/next-round`, undefined, presenterToken);
    await check(trios[0]!, 'rimu');

    expect(scenarioIds()).toHaveLength(4);
  });
});
