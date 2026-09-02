import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject } from '../src/session-object';

const BASE = 'https://drill.test';
const api = (path: string, init: RequestInit = {}): Promise<Response> => SELF.fetch(`${BASE}${path}`, init);

const auth = (token: string): RequestInit => ({ headers: { authorization: `Bearer ${token}` } });

const CREATE_BODY = {
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: ['korimako', 'kereru', 'kokako'],
  round2ScenarioId: 'rimu',
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};

interface Fixture {
  sessionId: string;
  presenterToken: string;
  trioA: { trioId: string; trioToken: string };
  trioB: { trioId: string; trioToken: string };
}

const seed = async (): Promise<Fixture> => {
  const created = await (
    await api('/sessions', {
      method: 'POST',
      body: JSON.stringify(CREATE_BODY),
      headers: { 'content-type': 'application/json' },
    })
  ).json<{ sessionId: string; presenterToken: string }>();

  const enrol = async (name: string) =>
    (
      await api(`/sessions/${created.sessionId}/trios`, {
        method: 'POST',
        body: JSON.stringify({ name }),
        headers: { 'content-type': 'application/json' },
      })
    ).json<{ trioId: string; trioToken: string }>();

  return {
    sessionId: created.sessionId,
    presenterToken: created.presenterToken,
    trioA: await enrol('Trio A'),
    trioB: await enrol('Trio B'),
  };
};

/** Every route that only a presenter may reach. */
const presenterRoutes = (sessionId: string): Array<[string, string, unknown]> => [
  ['GET', `/sessions/${sessionId}/presenter`, undefined],
  ['PATCH', `/sessions/${sessionId}`, { round1Seconds: 300 }],
  ['POST', `/sessions/${sessionId}/start`, undefined],
  ['PATCH', `/sessions/${sessionId}/late-join`, { open: true }],
  ['POST', `/sessions/${sessionId}/release`, undefined],
  ['POST', `/sessions/${sessionId}/next-round`, undefined],
];

/** Every route that only a trio may reach. */
const trioRoutes = (trioId: string): Array<[string, string, unknown]> => [
  ['GET', `/trios/${trioId}/state`, undefined],
  ['POST', `/trios/${trioId}/submit`, undefined],
];

const call = (method: string, path: string, body: unknown, token?: string): Promise<Response> =>
  api(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: {
      'content-type': 'application/json',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
  });

describe('G7 — token separation across the HTTP boundary', () => {
  it('rejects a trio token on every presenter route', async () => {
    const fixture = await seed();
    for (const [method, path, body] of presenterRoutes(fixture.sessionId)) {
      const response = await call(method, path, body, fixture.trioA.trioToken);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect((await response.json<{ error: { code: string } }>()).error.code).toBe('forbidden');
    }
  });

  it('rejects a presenter token on every trio route', async () => {
    const fixture = await seed();
    for (const [method, path, body] of trioRoutes(fixture.trioA.trioId)) {
      const response = await call(method, path, body, fixture.presenterToken);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect((await response.json<{ error: { code: string } }>()).error.code).toBe('forbidden');
    }
  });

  it('rejects every protected route with no token at all', async () => {
    const fixture = await seed();
    const routes = [...presenterRoutes(fixture.sessionId), ...trioRoutes(fixture.trioA.trioId)];
    for (const [method, path, body] of routes) {
      const response = await call(method, path, body);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect((await response.json<{ error: { code: string } }>()).error.code).toBe('unauthenticated');
    }
  });
});

describe('the presenter-key exchange (§10.1)', () => {
  it('turns the key from the console URL into a working presenter token', async () => {
    const created = await (
      await call('POST', '/sessions', CREATE_BODY)
    ).json<{ sessionId: string; presenterKey: string }>();

    const exchanged = await call('POST', `/sessions/${created.sessionId}/presenter-token`, {
      presenterKey: created.presenterKey,
    });
    expect(exchanged.status).toBe(200);
    const { presenterToken } = await exchanged.json<{ presenterToken: string }>();

    const state = await call('GET', `/sessions/${created.sessionId}/presenter`, undefined, presenterToken);
    expect(state.status).toBe(200);
    expect((await state.json<{ joinCode: string }>()).joinCode).toHaveLength(5);
  });

  it('refuses a wrong key with 403 and issues nothing', async () => {
    const created = await (
      await call('POST', '/sessions', CREATE_BODY)
    ).json<{ sessionId: string; presenterKey: string }>();

    const response = await call('POST', `/sessions/${created.sessionId}/presenter-token`, {
      presenterKey: 'x'.repeat(32),
    });
    expect(response.status).toBe(403);
    const body = await response.json<{ error: { code: string }; presenterToken?: string }>();
    expect(body.error.code).toBe('forbidden');
    expect(body.presenterToken).toBeUndefined();
  });

  it('refuses a key of the wrong length without leaking that fact', async () => {
    const created = await (
      await call('POST', '/sessions', CREATE_BODY)
    ).json<{ sessionId: string; presenterKey: string }>();

    for (const presenterKey of ['', 'short', created.presenterKey + 'x']) {
      const response = await call('POST', `/sessions/${created.sessionId}/presenter-token`, { presenterKey });
      expect(response.status, presenterKey).toBe(403);
    }
  });

  it('does not accept a trio token in place of the key', async () => {
    const fixture = await seed();
    const response = await call('POST', `/sessions/${fixture.sessionId}/presenter-token`, {
      presenterKey: fixture.trioA.trioToken,
    });
    expect(response.status).toBe(403);
  });
});

describe('trio scoping', () => {
  it("will not let trio A read trio B's state", async () => {
    const fixture = await seed();
    const response = await call('GET', `/trios/${fixture.trioB.trioId}/state`, undefined, fixture.trioA.trioToken);

    expect(response.status).toBe(403);
    expect((await response.json<{ error: { code: string } }>()).error.code).toBe('forbidden');
  });

  it("will not let trio A submit for trio B", async () => {
    const fixture = await seed();
    await call('POST', `/sessions/${fixture.sessionId}/start`, undefined, fixture.presenterToken);

    const response = await call('POST', `/trios/${fixture.trioB.trioId}/submit`, undefined, fixture.trioA.trioToken);
    expect(response.status).toBe(403);
  });

  it("will not let a trio from another session act here", async () => {
    const one = await seed();
    const two = await seed();

    const response = await call('GET', `/trios/${two.trioA.trioId}/state`, undefined, one.trioA.trioToken);
    expect(response.status).toBe(403);
  });
});

describe('bad tokens', () => {
  it('rejects forged, truncated and nonsense tokens with 401', async () => {
    const fixture = await seed();
    const [payload, signature] = fixture.trioA.trioToken.split('.') as [string, string];

    const tampered = `${payload}.${signature.slice(0, -2)}XY`;
    const truncated = fixture.trioA.trioToken.slice(0, 12);

    const bad = [tampered, truncated, 'nonsense', 'a.b', '', `${payload}.`];
    for (const token of bad) {
      const response = await call('GET', `/trios/${fixture.trioA.trioId}/state`, undefined, token);
      expect([401], `token '${token}'`).toContain(response.status);
    }
  });

  it('rejects a presenter token whose signature was replaced', async () => {
    const fixture = await seed();
    const [payload] = fixture.presenterToken.split('.') as [string, string];
    const [, otherSignature] = fixture.trioA.trioToken.split('.') as [string, string];

    const response = await call('GET', `/sessions/${fixture.sessionId}/presenter`, undefined, `${payload}.${otherSignature}`);
    expect(response.status).toBe(401);
  });

  it('does not leak an internal message on a bad token', async () => {
    const fixture = await seed();
    const response = await call('GET', `/trios/${fixture.trioA.trioId}/state`, undefined, 'rubbish');
    const text = await response.text();

    expect(text).not.toMatch(/sql|sqlite|stack|at Object|TypeError/i);
  });
});

describe('G2 — the projected payload over HTTP', () => {
  it('contains no flag text, score, claim id or ground truth', async () => {
    const fixture = await seed();
    await call('POST', `/sessions/${fixture.sessionId}/start`, undefined, fixture.presenterToken);

    // Plant real answer-shaped data first, so the assertion has something to catch.
    const stub: DurableObjectStub<SessionObject> = env.SESSION.get(env.SESSION.idFromString(fixture.sessionId));
    await runInDurableObject(stub, async (_instance, state) => {
      const trioRound = state.storage.sql
        .exec('SELECT id FROM trio_rounds WHERE trioId = ? LIMIT 1', fixture.trioA.trioId)
        .one();
      const trioRoundId = String(trioRound['id']);

      state.storage.sql.exec(
        'INSERT INTO flags (id, trioRoundId, claim, evidence, source, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        trioRoundId,
        'PLANTED_CLAIM_TEXT',
        'PLANTED_EVIDENCE_TEXT',
        'typed',
        Date.now(),
        Date.now(),
      );
      state.storage.sql.exec(
        `INSERT INTO audit_reports (id, trioRoundId, workedLine, caught, missed, falseAccusations, unevidenced,
           unresolved, score, degraded, completedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        trioRoundId,
        'PLANTED_WORKED_LINE',
        JSON.stringify([{ claimId: 'PLANTED_CLAIM_ID', errorType: 'PLANTED_ERROR_TYPE', flagId: 'x' }]),
        JSON.stringify([{ claimId: 'c2', errorType: 'e', groundTruth: 'PLANTED_GROUND_TRUTH' }]),
        '[]',
        '[]',
        '[]',
        99,
        0,
        Date.now(),
      );
    });

    const response = await call('GET', `/sessions/${fixture.sessionId}/presenter`, undefined, fixture.presenterToken);
    const text = await response.text();

    expect(response.status).toBe(200);
    for (const planted of [
      'PLANTED_CLAIM_TEXT',
      'PLANTED_EVIDENCE_TEXT',
      'PLANTED_WORKED_LINE',
      'PLANTED_CLAIM_ID',
      'PLANTED_ERROR_TYPE',
      'PLANTED_GROUND_TRUTH',
    ]) {
      expect(text, planted).not.toContain(planted);
    }
    for (const key of ['flag', 'claim', 'score', 'groundTruth', 'errorType', 'presenterKey', 'signingSecret']) {
      expect(text, key).not.toContain(key);
    }
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(
      ['endsAt', 'expectedTrioCount', 'joinCode', 'lateJoinOpen', 'phase', 'round', 'startedAt', 'submittedCount', 'trioNames'].sort(),
    );
  });

  it('does not leak flag text through the trio state either', async () => {
    const fixture = await seed();
    await call('POST', `/sessions/${fixture.sessionId}/start`, undefined, fixture.presenterToken);

    const stub: DurableObjectStub<SessionObject> = env.SESSION.get(env.SESSION.idFromString(fixture.sessionId));
    await runInDurableObject(stub, async (_instance, state) => {
      const trioRound = state.storage.sql
        .exec('SELECT id FROM trio_rounds WHERE trioId = ? LIMIT 1', fixture.trioA.trioId)
        .one();
      state.storage.sql.exec(
        'INSERT INTO flags (id, trioRoundId, claim, evidence, source, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        String(trioRound['id']),
        'PLANTED_CLAIM_TEXT',
        'PLANTED_EVIDENCE_TEXT',
        'tap',
        Date.now(),
        Date.now(),
      );
    });

    const text = await (
      await call('GET', `/trios/${fixture.trioA.trioId}/state`, undefined, fixture.trioA.trioToken)
    ).text();

    expect(text).not.toContain('PLANTED_CLAIM_TEXT');
    expect(text).not.toContain('PLANTED_EVIDENCE_TEXT');
    expect(JSON.parse(text).flagCount).toBe(1);
  });
});
