import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject } from '../src/session-object';
import { allScenarios } from '../src/content';

const BASE = 'https://drill.test';

const api = (path: string, init: RequestInit = {}): Promise<Response> => SELF.fetch(`${BASE}${path}`, init);

const withToken = (token: string, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` },
});

const jsonBody = (body: unknown): RequestInit => ({
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json' },
});

const CREATE_BODY = {
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: ['korimako', 'kereru', 'kokako'],
  round2ScenarioId: 'rimu',
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};

interface Created {
  sessionId: string;
  joinCode: string;
  presenterKey: string;
  presenterToken: string;
}

const createSession = async (over: Partial<typeof CREATE_BODY> = {}): Promise<Created> => {
  const response = await api('/sessions', { method: 'POST', ...jsonBody({ ...CREATE_BODY, ...over }) });
  expect(response.status).toBe(201);
  return response.json<Created>();
};

const enrol = async (
  sessionId: string,
  name: string,
  scenarioId: string | null = 'korimako',
): Promise<{ trioId: string; trioToken: string; resumeCode: string }> => {
  const response = await api(`/sessions/${sessionId}/trios`, { method: 'POST', ...jsonBody({ name, scenarioId }) });
  expect(response.status).toBe(201);
  return response.json();
};

const objectFor = (sessionId: string): DurableObjectStub<SessionObject> =>
  env.SESSION.get(env.SESSION.idFromString(sessionId));

/* ------------------------------------------------------------------------ */

describe('POST /sessions', () => {
  it('creates a session addressed by its join code', async () => {
    const created = await createSession();

    expect(created.joinCode).toHaveLength(5);
    expect(created.presenterKey).toHaveLength(32);
    // The session id is the object id, so it round-trips through idFromString.
    expect(created.sessionId).toBe(env.SESSION.idFromName(created.joinCode).toString());
  });

  it('returns only the four documented fields', async () => {
    const response = await api('/sessions', { method: 'POST', ...jsonBody(CREATE_BODY) });
    expect(Object.keys(await response.json<Created>()).sort()).toEqual(
      ['joinCode', 'presenterKey', 'presenterToken', 'sessionId'].sort(),
    );
  });

  it('rejects a malformed JSON body with 422, not 500', async () => {
    const response = await api('/sessions', {
      method: 'POST',
      body: '{not json',
      headers: { 'content-type': 'application/json' },
    });
    expect(response.status).toBe(422);
    expect((await response.json<{ error: { code: string } }>()).error.code).toBe('malformed_body');
  });

  it('rejects a body missing the round lengths and budgets', async () => {
    const response = await api('/sessions', { method: 'POST', ...jsonBody({ round1Seconds: 480 }) });
    expect(response.status).toBe(422);
  });
});

describe('GET /sessions/by-code/:joinCode', () => {
  it('returns five fields and nothing else, case-insensitively', async () => {
    const created = await createSession();
    const response = await api(`/sessions/by-code/${created.joinCode.toLowerCase()}`);
    const body = await response.json<Record<string, unknown>>();

    expect(response.status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(['phase', 'round', 'round1Seconds', 'scenarios', 'sessionId']);
    expect(body['sessionId']).toBe(created.sessionId);
  });

  /**
   * §10.2 — the welcome brief on /join states the round length before the round exists,
   * so it has to come from here. It is the session's own value, not a constant: a
   * rehearsal created at 90 seconds must say 90.
   */
  it('carries round1Seconds as created', async () => {
    const created = await createSession({ round1Seconds: 90 });
    const body = await (await api(`/sessions/by-code/${created.joinCode}`)).json<Record<string, unknown>>();

    expect(body['round1Seconds']).toBe(90);
  });

  /**
   * §11. This endpoint used to assert it named no scenario at all, because scenarios were
   * dealt and nobody chose. Groups now pick their own memo, so the names are here on
   * purpose — and the guarantee that replaces the old one is narrower and has to be
   * tested rather than dropped: the payload may describe a memo's SUBJECT and may not
   * touch its CONTENTS.
   */
  it('offers the session pool, in its own order, with a pick count on each', async () => {
    const created = await createSession({ round1ScenarioIds: ['kokako', 'korimako'] });
    const body = await (await api(`/sessions/by-code/${created.joinCode}`)).json<{
      scenarios: Array<Record<string, unknown>>;
    }>();

    // The session's pool, not the content registry's four, and in the pool's order.
    expect(body.scenarios.map((each) => each['id'])).toEqual(['kokako', 'korimako']);
    for (const scenario of body.scenarios) {
      expect(Object.keys(scenario).sort()).toEqual(['blurb', 'chosenCount', 'id', 'industry', 'name']);
      expect(scenario['chosenCount']).toBe(0);
    }

    await enrol(created.sessionId, 'Table 4', 'kokako');
    const after = await (await api(`/sessions/by-code/${created.joinCode}`)).json<{
      scenarios: Array<Record<string, unknown>>;
    }>();
    expect(after.scenarios.find((each) => each['id'] === 'kokako')?.['chosenCount']).toBe(1);
    expect(after.scenarios.find((each) => each['id'] === 'korimako')?.['chosenCount']).toBe(0);
  });

  it('carries no claim, ground truth or error type with those names (G1)', async () => {
    const created = await createSession();
    const serialised = JSON.stringify(
      await (await api(`/sessions/by-code/${created.joinCode}`)).json<unknown>(),
    );

    for (const key of ['claims', 'claimId', 'groundTruth', 'errorType', 'correctedMemo', 'quotedText', 'documentA', 'documentB']) {
      expect(serialised).not.toContain(key);
    }
    // And no actual answer text, checked against the real content rather than a guess.
    for (const scenario of allScenarios()) {
      for (const claim of scenario.claims) {
        expect(serialised).not.toContain(claim.groundTruth);
        expect(serialised).not.toContain(claim.quotedText);
      }
    }
  });

  it('404s an unknown join code', async () => {
    expect((await api('/sessions/by-code/QQQQQ')).status).toBe(404);
  });
});

describe('the happy path, over HTTP', () => {
  it('runs a full two-round session', async () => {
    const created = await createSession();
    const presenter = withToken(created.presenterToken);

    const trios = [
      await enrol(created.sessionId, 'Kōwhai'),
      await enrol(created.sessionId, 'Miro'),
      await enrol(created.sessionId, 'Rātā'),
    ];

    // Lobby: the console can already count them.
    const lobby = await (await api(`/sessions/${created.sessionId}/presenter`, presenter)).json<{
      phase: string;
      expectedTrioCount: number;
      trioNames: string[];
    }>();
    expect(lobby).toMatchObject({ phase: 'lobby', expectedTrioCount: 3 });
    expect(lobby.trioNames).toEqual(['Kōwhai', 'Miro', 'Rātā']);

    // Start round 1.
    const startResponse = await api(`/sessions/${created.sessionId}/start`, { method: 'POST', ...presenter });
    const started = await startResponse.json<{ phase: string; round: number; endsAt: number; assignments: unknown[] }>();
    expect(startResponse.status).toBe(200);
    expect(started).toMatchObject({ phase: 'live', round: 1 });
    expect(started.assignments).toHaveLength(3);

    // A trio can read its own state.
    const trioState = await (
      await api(`/trios/${trios[0]!.trioId}/state`, withToken(trios[0]!.trioToken))
    ).json<Record<string, unknown>>();
    expect(trioState).toMatchObject({ name: 'Kōwhai', phase: 'live', round: 1, coachRemaining: 4, flagCount: 0 });
    expect(trioState['scenarioId']).toBeTruthy();

    // Two trios submit over HTTP.
    for (const trio of trios.slice(0, 2)) {
      const response = await api(`/trios/${trio.trioId}/submit`, { method: 'POST', ...withToken(trio.trioToken) });
      expect(response.status).toBe(200);
      expect(await response.json<{ submittedBy: string }>()).toMatchObject({ submittedBy: 'trio' });
    }

    // Resubmitting is a 409 at the boundary, per §10.3.
    const again = await api(`/trios/${trios[0]!.trioId}/submit`, { method: 'POST', ...withToken(trios[0]!.trioToken) });
    expect(again.status).toBe(409);

    // The clock runs out. The alarm is a server event, not an HTTP call.
    await runInDurableObject(objectFor(created.sessionId), async (instance) => {
      const outcome = await instance.onAlarm();
      expect(outcome.autoSubmitted).toBe(1);
    });

    const auditing = await (await api(`/sessions/${created.sessionId}/presenter`, presenter)).json<{
      phase: string;
      submittedCount: number;
    }>();
    expect(auditing).toMatchObject({ phase: 'auditing', submittedCount: 3 });

    // Release round 1.
    const release1 = await api(`/sessions/${created.sessionId}/release`, { method: 'POST', ...presenter });
    expect(release1.status).toBe(200);
    expect(await release1.json<{ round: number }>()).toMatchObject({ round: 1 });

    // Round 2.
    const nextRound = await api(`/sessions/${created.sessionId}/next-round`, { method: 'POST', ...presenter });
    expect(nextRound.status).toBe(200);
    const round2 = await nextRound.json<Record<string, unknown>>();
    expect(round2).toMatchObject({ phase: 'live', round: 2 });
    expect(Object.keys(round2).sort()).toEqual(['endsAt', 'phase', 'round']);

    // Everyone submits round 2.
    for (const trio of trios) {
      const response = await api(`/trios/${trio.trioId}/submit`, { method: 'POST', ...withToken(trio.trioToken) });
      expect(response.status).toBe(200);
    }

    const afterRound2 = await (await api(`/sessions/${created.sessionId}/presenter`, presenter)).json<{ phase: string }>();
    expect(afterRound2.phase).toBe('auditing');

    const release2 = await api(`/sessions/${created.sessionId}/release`, { method: 'POST', ...presenter });
    expect(await release2.json<{ round: number }>()).toMatchObject({ round: 2 });

    // The session ends at released with round 2. There is no phase after it.
    const final = await (await api(`/sessions/${created.sessionId}/presenter`, presenter)).json<{
      phase: string;
      round: number;
    }>();
    expect(final).toMatchObject({ phase: 'released', round: 2 });
  });
});

describe('presenter controls', () => {
  it('updates durations in the lobby and refuses once live', async () => {
    const created = await createSession();
    const presenter = withToken(created.presenterToken);

    const patched = await api(`/sessions/${created.sessionId}`, {
      method: 'PATCH',
      ...withToken(created.presenterToken, jsonBody({ round1Seconds: 600 })),
    });
    expect(patched.status).toBe(200);
    expect(await patched.json<{ round1Seconds: number }>()).toMatchObject({ round1Seconds: 600, round2Seconds: 360 });

    await enrol(created.sessionId, 'Kahikatea');
    await api(`/sessions/${created.sessionId}/start`, { method: 'POST', ...presenter });

    const tooLate = await api(`/sessions/${created.sessionId}`, {
      method: 'PATCH',
      ...withToken(created.presenterToken, jsonBody({ round1Seconds: 60 })),
    });
    expect(tooLate.status).toBe(409);
  });

  it('opens late joining only while live', async () => {
    const created = await createSession();
    const presenter = withToken(created.presenterToken);

    const tooEarly = await api(`/sessions/${created.sessionId}/late-join`, {
      method: 'PATCH',
      ...withToken(created.presenterToken, jsonBody({ open: true })),
    });
    expect(tooEarly.status).toBe(409);

    await enrol(created.sessionId, 'Tōtara');
    await api(`/sessions/${created.sessionId}/start`, { method: 'POST', ...presenter });

    const opened = await api(`/sessions/${created.sessionId}/late-join`, {
      method: 'PATCH',
      ...withToken(created.presenterToken, jsonBody({ open: true })),
    });
    expect(opened.status).toBe(200);
    expect(await opened.json<{ lateJoinOpen: boolean }>()).toEqual({ lateJoinOpen: true });

    const late = await api(`/sessions/${created.sessionId}/trios`, { method: 'POST', ...jsonBody({ name: 'Late' }) });
    expect(late.status).toBe(201);
  });

  it('rejects a non-boolean late-join body with 422', async () => {
    const created = await createSession();
    const response = await api(`/sessions/${created.sessionId}/late-join`, {
      method: 'PATCH',
      ...withToken(created.presenterToken, jsonBody({ open: 'yes' })),
    });
    expect(response.status).toBe(422);
  });
});

describe('unimplemented routes', () => {
  it('returns 501 naming the phase, never a crash and never fake data', async () => {
    const created = await createSession();
    const trio = await enrol(created.sessionId, 'Kauri');
    const presenter = withToken(created.presenterToken);
    const auth = withToken(trio.trioToken);

    const cases: Array<[string, RequestInit, string]> = [
    ];

    for (const [path, init, phase] of cases) {
      const response = await api(path, init);
      const body = await response.json<{ error: { code: string; message: string } }>();
      expect(response.status, path).toBe(501);
      expect(body.error.code).toBe('not_implemented');
      expect(body.error.message).toContain(phase);
      expect(Object.keys(body)).toEqual(['error']);
    }

    // The coach is implemented as of Phase 8; it no longer 501s. It answers 409 here
    // because this trio's round has not started.
    const post = await api(`/trios/${trio.trioId}/coach`, { method: 'POST', ...withToken(trio.trioToken, jsonBody({ body: 'hi' })) });
    expect(post.status).not.toBe(501);

    // Flag routes are implemented as of Phase 2d; they are no longer 501.
    const patchFlag = await api(`/trios/${trio.trioId}/flags/abc`, { method: 'PATCH', ...auth });
    expect(patchFlag.status).not.toBe(501);
  });
});

describe('unknown routes', () => {
  it('404s an unknown API path rather than crashing', async () => {
    // Under /sessions or /trios a wrong URL is a real 404, not a client route.
    for (const path of ['/sessions/xyz/nope', '/trios']) {
      const response = await api(path);
      expect(response.status, path).toBe(404);
    }
  });

  it('hands any other path to the client bundle', async () => {
    // Since Phase 6a these are participant routes (/waiting, /locked, …), answered with
    // the bundle shell so the phase guard can decide what to render.
    for (const path of ['/', '/nope', '/waiting']) {
      const response = await api(path);
      expect([200, 503], path).toContain(response.status);
      expect(response.status, path).not.toBe(404);
    }
  });
});
