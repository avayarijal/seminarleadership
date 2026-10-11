import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { Flag } from '../src/types';
import type { SessionObject } from '../src/session-object';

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

interface Fixture {
  sessionId: string;
  presenterToken: string;
  a: Trio;
  b: Trio;
}

/** A session with two trios. `started` runs round 1 so flags can be written. */
const seed = async (started = true): Promise<Fixture> => {
  const created = await (await call('POST', '/sessions', CREATE_BODY)).json<{
    sessionId: string;
    presenterToken: string;
  }>();

  const enrol = async (name: string): Promise<Trio> =>
    (await call('POST', `/sessions/${created.sessionId}/trios`, { name })).json<Trio>();

  const fixture: Fixture = {
    sessionId: created.sessionId,
    presenterToken: created.presenterToken,
    a: await enrol('Trio A'),
    b: await enrol('Trio B'),
  };

  if (started) {
    const start = await call('POST', `/sessions/${fixture.sessionId}/start`, undefined, fixture.presenterToken);
    expect(start.status).toBe(200);
  }
  return fixture;
};

const createFlag = (trio: Trio, body: unknown): Promise<Response> =>
  call('POST', `/trios/${trio.trioId}/flags`, body, trio.trioToken);

const listFlags = async (trio: Trio): Promise<Flag[]> => {
  const response = await call('GET', `/trios/${trio.trioId}/flags`, undefined, trio.trioToken);
  expect(response.status).toBe(200);
  return (await response.json<{ flags: Flag[] }>()).flags;
};

const objectFor = (sessionId: string): DurableObjectStub<SessionObject> =>
  env.SESSION.get(env.SESSION.idFromString(sessionId));

/* ------------------------------------------------------------------------ */

describe('the flag round trip', () => {
  it('creates, lists, updates and deletes', async () => {
    const { a } = await seed();

    const created = await createFlag(a, {
      claim: 'Revenue grew 40%',
      evidence: 'The fact sheet says 24%.',
      source: 'tap',
    });
    expect(created.status).toBe(201);
    const flag = (await created.json<{ flag: Flag }>()).flag;
    expect(flag).toMatchObject({
      claim: 'Revenue grew 40%',
      evidence: 'The fact sheet says 24%.',
      source: 'tap',
    });
    expect(flag.createdAt).toBe(flag.updatedAt);

    expect(await listFlags(a)).toHaveLength(1);

    const patched = await call(
      'PATCH',
      `/trios/${a.trioId}/flags/${flag.id}`,
      { evidence: 'Fact sheet, table 2: 24%.' },
      a.trioToken,
    );
    expect(patched.status).toBe(200);
    const updated = (await patched.json<{ flag: Flag }>()).flag;
    expect(updated.evidence).toBe('Fact sheet, table 2: 24%.');
    expect(updated.claim).toBe('Revenue grew 40%');
    expect(updated.updatedAt).toBeGreaterThanOrEqual(updated.createdAt);

    const deleted = await call('DELETE', `/trios/${a.trioId}/flags/${flag.id}`, undefined, a.trioToken);
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
    expect(await listFlags(a)).toHaveLength(0);
  });

  it('returns flags in creation order', async () => {
    const { a } = await seed();
    for (const claim of ['first', 'second', 'third', 'fourth']) {
      expect((await createFlag(a, { claim, evidence: '', source: 'typed' })).status).toBe(201);
    }
    expect((await listFlags(a)).map((flag) => flag.claim)).toEqual(['first', 'second', 'third', 'fourth']);
  });

  it('never changes source on update', async () => {
    const { a } = await seed();
    const flag = (await (await createFlag(a, { claim: 'c', evidence: 'e', source: 'tap' })).json<{ flag: Flag }>()).flag;

    await call('PATCH', `/trios/${a.trioId}/flags/${flag.id}`, { claim: 'c2', evidence: 'e2', source: 'typed' }, a.trioToken);
    expect((await listFlags(a))[0]!.source).toBe('tap');
  });
});

describe('evidence may be empty (§8.4)', () => {
  it('stores and returns a flag whose evidence is still being typed', async () => {
    const { a } = await seed();

    const response = await createFlag(a, { claim: 'The 40% figure', evidence: '', source: 'typed' });
    expect(response.status).toBe(201);
    expect((await response.json<{ flag: Flag }>()).flag.evidence).toBe('');

    const listed = await listFlags(a);
    expect(listed).toHaveLength(1);
    expect(listed[0]!.evidence).toBe('');
  });

  it('accepts an update that empties evidence again', async () => {
    const { a } = await seed();
    const flag = (await (await createFlag(a, { claim: 'c', evidence: 'something', source: 'typed' })).json<{
      flag: Flag;
    }>()).flag;

    const patched = await call('PATCH', `/trios/${a.trioId}/flags/${flag.id}`, { evidence: '' }, a.trioToken);
    expect(patched.status).toBe(200);
    expect((await patched.json<{ flag: Flag }>()).flag.evidence).toBe('');
  });

  it('still rejects a create with no evidence key at all', async () => {
    const { a } = await seed();
    expect((await createFlag(a, { claim: 'c', source: 'typed' })).status).toBe(422);
  });
});

describe('validation at the boundary', () => {
  it('rejects a whitespace-only claim', async () => {
    const { a } = await seed();
    for (const claim of ['', '   ', '\n\t ']) {
      const response = await createFlag(a, { claim, evidence: 'e', source: 'typed' });
      expect(response.status, JSON.stringify(claim)).toBe(422);
    }
    expect(await listFlags(a)).toHaveLength(0);
  });

  it('rejects a missing or unknown source', async () => {
    const { a } = await seed();
    expect((await createFlag(a, { claim: 'c', evidence: 'e' })).status).toBe(422);
    expect((await createFlag(a, { claim: 'c', evidence: 'e', source: 'shouted' })).status).toBe(422);
  });

  it('accepts 2000 characters and rejects 2001', async () => {
    const { a } = await seed();

    const at = 'x'.repeat(2000);
    const over = 'x'.repeat(2001);

    expect((await createFlag(a, { claim: at, evidence: at, source: 'typed' })).status).toBe(201);
    expect((await createFlag(a, { claim: over, evidence: 'e', source: 'typed' })).status).toBe(422);
    expect((await createFlag(a, { claim: 'c', evidence: over, source: 'typed' })).status).toBe(422);

    const flag = (await listFlags(a))[0]!;
    const patched = await call('PATCH', `/trios/${a.trioId}/flags/${flag.id}`, { claim: over }, a.trioToken);
    expect(patched.status).toBe(422);
  });

  it('rejects an update carrying neither claim nor evidence', async () => {
    const { a } = await seed();
    const flag = (await (await createFlag(a, { claim: 'c', evidence: 'e', source: 'tap' })).json<{ flag: Flag }>()).flag;

    expect((await call('PATCH', `/trios/${a.trioId}/flags/${flag.id}`, {}, a.trioToken)).status).toBe(422);
    expect((await call('PATCH', `/trios/${a.trioId}/flags/${flag.id}`, { source: 'typed' }, a.trioToken)).status).toBe(422);
  });

  it('rejects non-string fields', async () => {
    const { a } = await seed();
    expect((await createFlag(a, { claim: 42, evidence: 'e', source: 'typed' })).status).toBe(422);
    expect((await createFlag(a, { claim: 'c', evidence: null, source: 'typed' })).status).toBe(422);
  });

  it('leaves the database free of any evidence constraint', async () => {
    const { sessionId, a } = await seed();

    await runInDurableObject(objectFor(sessionId), async (_instance, state) => {
      const trioRound = state.storage.sql
        .exec('SELECT id FROM trio_rounds WHERE trioId = ? LIMIT 1', a.trioId)
        .one();

      // Writing empty evidence straight to storage must not raise.
      expect(() =>
        state.storage.sql.exec(
          'INSERT INTO flags (id, trioRoundId, claim, evidence, source, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          crypto.randomUUID(),
          String(trioRound['id']),
          'direct write',
          '',
          'tap',
          Date.now(),
          Date.now(),
        ),
      ).not.toThrow();

      const sql = String(
        state.storage.sql.exec("SELECT sql FROM sqlite_master WHERE name = 'flags'").one()['sql'],
      );
      expect(sql).not.toMatch(/CHECK\s*\(\s*length/i);
    });
  });
});

describe('phase and submission gates', () => {
  it('refuses every operation before the round starts', async () => {
    const { a } = await seed(false);

    expect((await call('GET', `/trios/${a.trioId}/flags`, undefined, a.trioToken)).status).toBe(409);
    expect((await createFlag(a, { claim: 'c', evidence: 'e', source: 'tap' })).status).toBe(409);
    expect((await call('PATCH', `/trios/${a.trioId}/flags/anything`, { claim: 'c' }, a.trioToken)).status).toBe(409);
    expect((await call('DELETE', `/trios/${a.trioId}/flags/anything`, undefined, a.trioToken)).status).toBe(409);
  });

  it('refuses every WRITE once the trio has submitted', async () => {
    const { a } = await seed();
    const flag = (await (await createFlag(a, { claim: 'c', evidence: 'e', source: 'tap' })).json<{ flag: Flag }>()).flag;

    expect((await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken)).status).toBe(200);

    for (const [method, path, body] of [
      ['POST', `/trios/${a.trioId}/flags`, { claim: 'c2', evidence: 'e', source: 'tap' }],
      ['PATCH', `/trios/${a.trioId}/flags/${flag.id}`, { claim: 'c3' }],
      ['DELETE', `/trios/${a.trioId}/flags/${flag.id}`, undefined],
    ] as Array<[string, string, unknown]>) {
      const response = await call(method, path, body, a.trioToken);
      expect(response.status, `${method} ${path}`).toBe(409);
      expect((await response.json<{ error: { code: string } }>()).error.code).toBe('already_submitted');
    }
  });

  it('still lets a submitted trio read the list it handed in', async () => {
    const { a } = await seed();
    await createFlag(a, { claim: 'first claim', evidence: 'first evidence', source: 'tap' });
    await createFlag(a, { claim: 'second claim', evidence: 'second evidence', source: 'typed' });

    expect((await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken)).status).toBe(200);

    const listed = await listFlags(a);
    expect(listed.map((flag) => flag.claim)).toEqual(['first claim', 'second claim']);
  });

  it('lets a trio read its list after the whole session has moved on', async () => {
    const { sessionId, presenterToken, a, b } = await seed();
    await createFlag(a, { claim: 'kept', evidence: 'kept evidence', source: 'tap' });

    await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken);
    await call('POST', `/trios/${b.trioId}/submit`, undefined, b.trioToken);
    expect((await listFlags(a)).map((flag) => flag.claim)).toEqual(['kept']);

    await call('POST', `/sessions/${sessionId}/release`, undefined, presenterToken);
    expect((await listFlags(a)).map((flag) => flag.claim)).toEqual(['kept']);
  });

  it('refuses every operation once the session is auditing', async () => {
    const { sessionId, a, b } = await seed();
    await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken);
    await call('POST', `/trios/${b.trioId}/submit`, undefined, b.trioToken);

    const response = await createFlag(a, { claim: 'c', evidence: 'e', source: 'tap' });
    expect(response.status).toBe(409);
    expect(sessionId).toBeTruthy();
  });
});

describe('evidence is required on a deliberate submit, never on the timer', () => {
  /** Reads submittedAt straight from storage, so the assertion cannot be fooled by a route. */
  const submittedAtFor = async (sessionId: string, trioId: string): Promise<number | null> =>
    runInDurableObject(objectFor(sessionId), async (_instance, state) => {
      const row = state.storage.sql
        .exec(
          `SELECT r.submittedAt AS submittedAt FROM trio_rounds r
             JOIN sessions s ON s.round = r.round
            WHERE r.trioId = ? LIMIT 1`,
          trioId,
        )
        .one();
      const value = row['submittedAt'];
      return value === null ? null : Number(value);
    });

  /**
   * This used to be a 422 `flags_missing_evidence` (§10.4). It is now allowed, and the
   * warning lives on the device instead — the refusal arrived at the one moment a group
   * could not act on it, and it enforced a rule the marking enforces by itself.
   */
  it('lets a manual submit through while a flag has no evidence', async () => {
    const { sessionId, a } = await seed();
    await createFlag(a, { claim: 'has evidence', evidence: 'here it is', source: 'tap' });
    await createFlag(a, { claim: 'still typing', evidence: '', source: 'typed' });

    const response = await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken);
    expect(response.status).toBe(200);
    expect(await submittedAtFor(sessionId, a.trioId)).toBeGreaterThan(0);
  });

  it('lets whitespace-only evidence through too, and keeps it as it stands', async () => {
    const { a } = await seed();
    await createFlag(a, { claim: 'spaces', evidence: '   ', source: 'typed' });
    await createFlag(a, { claim: 'newline', evidence: '\n\t', source: 'typed' });

    expect((await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken)).status).toBe(200);
    // Stored verbatim: the audit agent decides what an empty box is worth, not the API.
    expect((await listFlags(a)).map((flag) => flag.evidence)).toEqual(['   ', '\n\t']);
  });

  /**
   * This was "lets the timer submit the very same state", and it read the manual path's
   * 422 against the timer path's acceptance. With the 422 gone there is no contrast left
   * to draw — and the alarm assertion would have gone on passing against the other
   * groups in the seed, which is worse than failing. What is still worth holding is that
   * a deliberate submit captures a half-written flag exactly as it stands.
   */
  it('captures a half-written flag exactly as it stands on a deliberate submit', async () => {
    const { sessionId, a } = await seed();
    await createFlag(a, { claim: 'has evidence', evidence: 'here it is', source: 'tap' });
    await createFlag(a, { claim: 'still typing', evidence: '', source: 'typed' });

    expect((await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken)).status).toBe(200);
    expect(await submittedAtFor(sessionId, a.trioId)).toBeGreaterThan(0);

    const kept = await listFlags(a);
    expect(kept.map((flag) => flag.evidence)).toEqual(['here it is', '']);
  });

  it('lets a direct timer submit through, empty evidence and all', async () => {
    const { sessionId, a } = await seed();
    await createFlag(a, { claim: 'still typing', evidence: '', source: 'typed' });

    // onAlarm writes its own UPDATE, so this calls the method directly: the
    // by === 'timer' branch is the contract, and it must not be gated on evidence.
    await runInDurableObject(objectFor(sessionId), async (instance) => {
      const result = await instance.submitTrioRound({ trioId: a.trioId, by: 'timer' });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.submittedBy).toBe('timer');
        expect(result.value.submittedAt).toBeGreaterThan(0);
      }
    });
  });

  it('accepts a manual submit once every flag carries evidence', async () => {
    const { sessionId, a } = await seed();
    await createFlag(a, { claim: 'one', evidence: 'evidence one', source: 'tap' });
    await createFlag(a, { claim: 'two', evidence: 'evidence two', source: 'typed' });

    const response = await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken);
    expect(response.status).toBe(200);
    expect(await response.json<{ submittedBy: string }>()).toMatchObject({ submittedBy: 'trio' });
    expect(await submittedAtFor(sessionId, a.trioId)).toBeGreaterThan(0);
  });

  it('accepts a manual submit with no flags at all', async () => {
    const { a } = await seed();
    expect((await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken)).status).toBe(200);
  });
});

describe('memoSpan anchors a flag to the sentence it came from', () => {
  it('stores the span of a tapped flag and returns it', async () => {
    const { a } = await seed();

    const response = await createFlag(a, {
      claim: 'Headcount has grown 35% since 2024',
      evidence: '',
      source: 'tap',
      memoSpan: { para: 1, sentence: 1 },
    });
    expect(response.status).toBe(201);
    expect((await response.json<{ flag: Flag }>()).flag.memoSpan).toEqual({ para: 1, sentence: 1 });
    expect((await listFlags(a))[0]!.memoSpan).toEqual({ para: 1, sentence: 1 });
  });

  it('stores null for a flag typed by hand', async () => {
    const { a } = await seed();
    const response = await createFlag(a, { claim: 'Something looks off', evidence: '', source: 'typed' });

    expect(response.status).toBe(201);
    expect((await response.json<{ flag: Flag }>()).flag.memoSpan).toBeNull();
  });

  it('keeps the span when the claim is edited', async () => {
    const { a } = await seed();
    const created = (await (
      await createFlag(a, {
        claim: 'Headcount has grown 35% since 2024',
        evidence: '',
        source: 'tap',
        memoSpan: { para: 1, sentence: 1 },
      })
    ).json<{ flag: Flag }>()).flag;

    const patched = await call(
      'PATCH',
      `/trios/${a.trioId}/flags/${created.id}`,
      { claim: 'the 35% figure looks invented', evidence: '20 to 27 is exactly 35%.' },
      a.trioToken,
    );
    expect(patched.status).toBe(200);
    expect((await patched.json<{ flag: Flag }>()).flag.memoSpan).toEqual({ para: 1, sentence: 1 });
  });

  it('ignores a memoSpan sent on an update, like source', async () => {
    const { a } = await seed();
    const created = (await (
      await createFlag(a, { claim: 'c', evidence: 'e', source: 'tap', memoSpan: { para: 1, sentence: 1 } })
    ).json<{ flag: Flag }>()).flag;

    await call(
      'PATCH',
      `/trios/${a.trioId}/flags/${created.id}`,
      { claim: 'c2', memoSpan: { para: 0, sentence: 0 } },
      a.trioToken,
    );
    expect((await listFlags(a))[0]!.memoSpan).toEqual({ para: 1, sentence: 1 });
  });

  it('refuses a span that points outside the memo', async () => {
    const { a } = await seed();

    for (const memoSpan of [
      { para: 99, sentence: 0 },
      { para: 0, sentence: 99 },
      { para: -1, sentence: 0 },
      { para: 1.5, sentence: 0 },
    ]) {
      const response = await createFlag(a, { claim: 'c', evidence: '', source: 'tap', memoSpan });
      expect(response.status, JSON.stringify(memoSpan)).toBe(422);
    }
    expect(await listFlags(a)).toHaveLength(0);
  });

  it('refuses a malformed span shape', async () => {
    const { a } = await seed();
    for (const memoSpan of ['1,1', [1, 1], { para: '1', sentence: 1 }, { para: 1 }]) {
      const response = await createFlag(a, { claim: 'c', evidence: '', source: 'tap', memoSpan });
      expect(response.status, JSON.stringify(memoSpan)).toBe(422);
    }
  });
});

describe("one trio cannot reach another trio's flags", () => {
  it("404s trio A on trio B's flagId, and leaves B's flag intact", async () => {
    const { a, b } = await seed();

    const bFlag = (await (await createFlag(b, { claim: "B's claim", evidence: "B's evidence", source: 'tap' })).json<{
      flag: Flag;
    }>()).flag;

    for (const [method, body] of [
      ['PATCH', { claim: 'stolen' }],
      ['DELETE', undefined],
    ] as Array<[string, unknown]>) {
      const response = await call(method, `/trios/${a.trioId}/flags/${bFlag.id}`, body, a.trioToken);
      expect(response.status, method).toBe(404);
      expect((await response.json<{ error: { code: string } }>()).error.code).toBe('not_found');
    }

    const bFlags = await listFlags(b);
    expect(bFlags).toHaveLength(1);
    expect(bFlags[0]).toMatchObject({ claim: "B's claim", evidence: "B's evidence" });

    // A's own list never saw it.
    expect(await listFlags(a)).toHaveLength(0);
  });

  it('gives the same 404 for an id that does not exist anywhere', async () => {
    const { a } = await seed();
    const response = await call('DELETE', `/trios/${a.trioId}/flags/${crypto.randomUUID()}`, undefined, a.trioToken);
    expect(response.status).toBe(404);
  });
});

describe('rounds do not share flags', () => {
  it('starts round 2 with an empty list and leaves round 1 untouched', async () => {
    const { sessionId, presenterToken, a, b } = await seed();

    await createFlag(a, { claim: 'round one claim', evidence: 'round one evidence', source: 'tap' });
    expect(await listFlags(a)).toHaveLength(1);

    await call('POST', `/trios/${a.trioId}/submit`, undefined, a.trioToken);
    await call('POST', `/trios/${b.trioId}/submit`, undefined, b.trioToken);
    await call('POST', `/sessions/${sessionId}/release`, undefined, presenterToken);
    await call('POST', `/sessions/${sessionId}/next-round`, undefined, presenterToken);

    // Round 2 is a fresh sheet.
    expect(await listFlags(a)).toHaveLength(0);

    await createFlag(a, { claim: 'round two claim', evidence: '', source: 'typed' });
    const round2 = await listFlags(a);
    expect(round2).toHaveLength(1);
    expect(round2[0]!.claim).toBe('round two claim');

    // Round 1's flag is still in storage, attached to its own round.
    await runInDurableObject(objectFor(sessionId), async (_instance, state) => {
      const rows = state.storage.sql
        .exec(
          `SELECT f.claim AS claim, r.round AS round FROM flags f
             JOIN trio_rounds r ON r.id = f.trioRoundId
            WHERE r.trioId = ? ORDER BY r.round`,
          a.trioId,
        )
        .toArray();
      expect(rows.map((row) => [Number(row['round']), String(row['claim'])])).toEqual([
        [1, 'round one claim'],
        [2, 'round two claim'],
      ]);
    });
  });
});
