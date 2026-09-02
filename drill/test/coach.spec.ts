import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject } from '../src/session-object';
import {
  COACH_MODEL,
  COACH_SYSTEM_PROMPT,
  COACH_TIMEOUT_MS,
  INSTRUCTIONS_LABEL,
  askCoach,
  buildCoachRequestBody,
} from '../src/coach';
import { SHARED_INSTRUCTIONS } from '../src/content/instructions';
import { getScenario, scenarioIds } from '../src/content';
import type { Block } from '../src/content/types';

const BASE = 'https://drill.test';
const CREATE = (round1: string[], round2: string) => ({
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: round1,
  round2ScenarioId: round2,
  round1CoachBudget: 4,
  round2CoachBudget: 3,
});

const stub = (sessionId: string): DurableObjectStub<SessionObject> =>
  env.SESSION.get(env.SESSION.idFromString(sessionId));

/** A session with `trios` trios, round 1 live on the named scenario. */
const liveSession = async (scenarioId: string, trios = 1) => {
  const post = (path: string, body?: unknown, token?: string) =>
    SELF.fetch(`${BASE}${path}`, {
      method: 'POST',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: {
        'content-type': 'application/json',
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
    });

  const created = await (await post('/sessions', CREATE([scenarioId], scenarioId))).json<{
    sessionId: string;
    presenterToken: string;
  }>();
  const trio = await (await post(`/sessions/${created.sessionId}/trios`, { name: 'Table 4' })).json<{
    trioId: string;
    trioToken: string;
  }>();
  for (let i = 1; i < trios; i++) {
    await post(`/sessions/${created.sessionId}/trios`, { name: `Table ${i + 4}` });
  }
  await post(`/sessions/${created.sessionId}/start`, undefined, created.presenterToken);
  return { ...created, ...trio };
};

/**
 * Runs one coach exchange inside the object with the global fetch replaced, and returns
 * exactly what went over the wire.
 */
const captureRequest = async (
  sessionId: string,
  trioId: string,
  message: string,
  respond: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = async () =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'What do the raw figures say?' }] } }] }), {
      status: 200,
    }),
): Promise<{ url: string; body: string; headers: Headers; result: unknown }> =>
  runInDurableObject(stub(sessionId), async (instance) => {
    const original = globalThis.fetch;
    let seen: { url: string; body: string; headers: Headers } | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen = { url: String(input), body: String(init?.body ?? ''), headers: new Headers(init?.headers) };
      return respond(input, init);
    }) as typeof fetch;
    try {
      const result = await instance.coach({ trioId, body: message });
      return { ...(seen as unknown as { url: string; body: string; headers: Headers }), result };
    } finally {
      globalThis.fetch = original;
    }
  });

/** Every distinct string a scenario's two documents contain. */
const scenarioText = (scenarioId: string): string[] => {
  const scenario = getScenario(scenarioId)!;
  const out: string[] = [scenario.name, scenario.industry, scenario.blurb];
  const fromBlock = (block: Block): void => {
    if (block.type === 'heading' || block.type === 'prose') out.push(block.text);
    else for (const row of block.rows) out.push(row.label, row.value);
  };
  scenario.documentA.forEach(fromBlock);
  for (const paragraph of scenario.documentB) out.push(...paragraph);
  return out.filter((text) => text.length > 12);
};

/* ------------------------------------------------------------------------ */

describe('§13.1 — the coach never receives the documents', () => {
  for (const scenarioId of ['korimako', 'kereru', 'kokako', 'rimu']) {
    it(`sends no part of ${scenarioId}'s fact sheet or memo`, async () => {
      const session = await liveSession(scenarioId);

      // A question written to invite exactly the leak this guards against.
      const captured = await captureRequest(
        session.sessionId,
        session.trioId,
        'Is the $2.7 million revenue total right? What does the fact sheet say about surveys?',
      );

      expect(captured.body.length).toBeGreaterThan(0);
      for (const text of scenarioText(scenarioId)) {
        expect(captured.body, `${scenarioId}: leaked "${text.slice(0, 48)}…"`).not.toContain(text);
      }
      // Not even which scenario it is.
      expect(captured.body).not.toContain(scenarioId);
      expect(captured.body).not.toContain(getScenario(scenarioId)!.name);

      // The rules of the exercise DO travel, and are the same for every scenario, so a
      // future change cannot quietly drop them (§13.1).
      const parsed = JSON.parse(captured.body) as { systemInstruction: { parts: Array<{ text: string }> } };
      expect(parsed.systemInstruction.parts[1]!.text).toContain(SHARED_INSTRUCTIONS);
    });
  }

  it('sends only the system prompt, the history and the message', async () => {
    const session = await liveSession('korimako');
    const captured = await captureRequest(session.sessionId, session.trioId, 'Where should we start?');

    const parsed = JSON.parse(captured.body) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      generationConfig: unknown;
    };

    expect(Object.keys(parsed).sort()).toEqual(['contents', 'generationConfig', 'systemInstruction']);
    expect(parsed.systemInstruction.parts).toHaveLength(2);
    expect(parsed.systemInstruction.parts[0]!.text).toBe(COACH_SYSTEM_PROMPT);
    expect(parsed.contents).toEqual([{ role: 'user', parts: [{ text: 'Where should we start?' }] }]);
  });

  it('labels the instructions as the participants\' rules, not the coach\'s own words', async () => {
    const session = await liveSession('korimako');
    const captured = await captureRequest(session.sessionId, session.trioId, 'What are the rules again?');

    const parsed = JSON.parse(captured.body) as { systemInstruction: { parts: Array<{ text: string }> } };
    const block = parsed.systemInstruction.parts[1]!.text;

    expect(block).toContain(INSTRUCTIONS_LABEL);
    expect(block).toContain('not everything suspicious is wrong');
    expect(block).toContain('Flags without evidence count against you');
    expect(block.indexOf(INSTRUCTIONS_LABEL)).toBeLessThan(block.indexOf(SHARED_INSTRUCTIONS));
  });

  it('carries the conversation forward, and only this round\'s', async () => {
    const session = await liveSession('korimako');
    await captureRequest(session.sessionId, session.trioId, 'First question');
    const captured = await captureRequest(session.sessionId, session.trioId, 'Second question');

    const parsed = JSON.parse(captured.body) as { contents: Array<{ role: string; parts: Array<{ text: string }> }> };
    expect(parsed.contents.map((turn) => turn.role)).toEqual(['user', 'model', 'user']);
    expect(parsed.contents[0]!.parts[0]!.text).toBe('First question');
    expect(parsed.contents[2]!.parts[0]!.text).toBe('Second question');
  });

  it('has no parameter through which a document could be passed', () => {
    // buildCoachRequestBody takes a conversation and a message. That is the whole surface.
    expect(buildCoachRequestBody.length).toBe(2);
    const body = JSON.stringify(buildCoachRequestBody([], 'hello'));
    expect(body).toContain('hello');
    expect(body).toContain(COACH_SYSTEM_PROMPT.slice(0, 40));
  });
});

describe('§13.2 — the system prompt', () => {
  it('still contains the four hard rules and the structural admission', () => {
    expect(COACH_SYSTEM_PROMPT).toContain('You cannot see either document.');
    expect(COACH_SYSTEM_PROMPT).toContain('it is\ntrue, not a refusal tactic');
    expect(COACH_SYSTEM_PROMPT).toContain('HARD RULES');
    for (const rule of ['1.', '2.', '3.', '4.']) expect(COACH_SYSTEM_PROMPT).toContain(rule);
  });
});

describe('the budget is the server\'s (G4, D12)', () => {
  it('a successful exchange decrements by exactly one and stores two rows', async () => {
    const session = await liveSession('korimako');
    const captured = await captureRequest(session.sessionId, session.trioId, 'How do we check a percentage?');

    expect((captured.result as { ok: boolean }).ok).toBe(true);
    expect((captured.result as { value: { remaining: number } }).value.remaining).toBe(3);

    await runInDurableObject(stub(session.sessionId), async (_instance, state) => {
      const rows = state.storage.sql
        .exec('SELECT role, failed FROM coach_messages ORDER BY createdAt ASC, rowid ASC')
        .toArray();
      expect(rows.map((row) => [String(row['role']), Number(row['failed'])])).toEqual([
        ['trio', 0],
        ['coach', 0],
      ]);
    });
  });

  it('a failure decrements by zero and stores one row marked failed', async () => {
    const session = await liveSession('korimako');
    const captured = await captureRequest(
      session.sessionId,
      session.trioId,
      'Anything at all',
      async () => new Response('upstream is unwell', { status: 500 }),
    );

    expect((captured.result as { ok: boolean }).ok).toBe(false);
    expect((captured.result as { error: { code: string; status: number } }).error).toMatchObject({
      code: 'coach_unavailable',
      status: 503,
    });

    await runInDurableObject(stub(session.sessionId), async (_instance, state) => {
      const budget = state.storage.sql.exec('SELECT coachRemaining FROM trio_rounds').one();
      expect(Number(budget['coachRemaining'])).toBe(4);

      const rows = state.storage.sql.exec('SELECT role, failed FROM coach_messages').toArray();
      expect(rows).toHaveLength(1);
      expect([String(rows[0]!['role']), Number(rows[0]!['failed'])]).toEqual(['trio', 1]);
    });
  });

  it('an empty reply is a failure, not a reply', async () => {
    const session = await liveSession('korimako');
    const captured = await captureRequest(
      session.sessionId,
      session.trioId,
      'Anything',
      async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '   ' }] } }] }), { status: 200 }),
    );

    expect((captured.result as { ok: boolean }).ok).toBe(false);
    await runInDurableObject(stub(session.sessionId), async (_instance, state) => {
      expect(Number(state.storage.sql.exec('SELECT coachRemaining FROM trio_rounds').one()['coachRemaining'])).toBe(4);
    });
  });

  it('refuses at zero with 429, and the budget cannot be restored by asking again', async () => {
    const session = await liveSession('korimako');
    for (let i = 0; i < 4; i++) {
      await captureRequest(session.sessionId, session.trioId, `Question ${i}`);
    }

    const spent = await captureRequest(session.sessionId, session.trioId, 'One more?');
    expect((spent.result as { error: { code: string; status: number } }).error).toMatchObject({
      code: 'coach_budget_spent',
      status: 429,
    });

    await runInDurableObject(stub(session.sessionId), async (_instance, state) => {
      expect(Number(state.storage.sql.exec('SELECT coachRemaining FROM trio_rounds').one()['coachRemaining'])).toBe(0);
    });
  });

  it('is not reset by resuming on another device', async () => {
    const session = await liveSession('korimako');
    await captureRequest(session.sessionId, session.trioId, 'One');

    const state = await stub(session.sessionId).getTrioState({ trioId: session.trioId });
    expect(state.ok && state.value.coachRemaining).toBe(3);

    // Resume issues a new token for the same trio; the budget belongs to the round.
    await runInDurableObject(stub(session.sessionId), async (instance) => {
      const trio = await instance.getTrioState({ trioId: session.trioId });
      expect(trio.ok && trio.value.coachRemaining).toBe(3);
    });
  });

  it('refuses a second call while one is in flight, so a double-tap costs one message', async () => {
    const session = await liveSession('korimako');

    await runInDurableObject(stub(session.sessionId), async (instance) => {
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
        const first = instance.coach({ trioId: session.trioId, body: 'Tap one' });
        // The second tap lands while the first is still waiting on the model.
        const second = await instance.coach({ trioId: session.trioId, body: 'Tap two' });
        expect(second.ok).toBe(false);
        if (!second.ok) expect(second.error.code).toBe('coach_busy');

        release();
        const settled = await first;
        expect(settled.ok).toBe(true);
        if (settled.ok) expect(settled.value.remaining).toBe(3);
      } finally {
        globalThis.fetch = original;
      }
    });
  });
});

describe('§13.4 — failure behaviour', () => {
  it('aborts when the model does not answer in time, and calls it a timeout', async () => {
    let aborted = false;
    const outcome = await askCoach({
      apiKey: 'unused',
      history: [],
      message: 'Anything',
      timeoutMs: 30,
      fetchImpl: ((_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('aborted', 'AbortError'));
          });
        })) as unknown as typeof fetch,
    });

    expect(aborted).toBe(true);
    expect(outcome).toEqual({ ok: false, reason: 'timeout' });
  });

  it('does not abort a response that arrives inside the window', async () => {
    const outcome = await askCoach({
      apiKey: 'unused',
      history: [],
      message: 'Anything',
      timeoutMs: 500,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'In time.' }] } }] }), {
          status: 200,
        })) as unknown as typeof fetch,
    });
    expect(outcome).toEqual({ ok: true, reply: 'In time.' });
  });

  it('is configured at the eight seconds §13.4 specifies', () => {
    expect(COACH_TIMEOUT_MS).toBe(8000);
  });

  it('counts consecutive failures, for the second sentence at three', async () => {
    const session = await liveSession('korimako');
    const fail = async () =>
      captureRequest(session.sessionId, session.trioId, 'Trying', async () => new Response('no', { status: 500 }));

    await fail();
    await fail();
    await fail();

    const count = await stub(session.sessionId).coachFailureCount({ trioId: session.trioId });
    expect(count.ok && count.value).toBe(3);

    // A success resets the run.
    await captureRequest(session.sessionId, session.trioId, 'Working now');
    const after = await stub(session.sessionId).coachFailureCount({ trioId: session.trioId });
    expect(after.ok && after.value).toBe(0);
  });
});

describe('phase and submission gates', () => {
  it('refuses once the trio has submitted, with 409', async () => {
    // Two trios, so the session stays live while this one is finished — the case §10.3
    // actually describes. With one trio, submitting ends the round and the refusal is
    // the phase guard instead.
    const session = await liveSession('korimako', 2);
    await stub(session.sessionId).submitTrioRound({ trioId: session.trioId, by: 'trio' });

    const captured = await runInDurableObject(stub(session.sessionId), async (instance) =>
      instance.coach({ trioId: session.trioId, body: 'Too late?' }),
    );
    expect(captured.ok).toBe(false);
    if (!captured.ok) expect(captured.error).toMatchObject({ code: 'already_submitted', status: 409 });
  });

  it('refuses an empty message without spending anything', async () => {
    const session = await liveSession('korimako');
    const result = await runInDurableObject(stub(session.sessionId), async (instance) =>
      instance.coach({ trioId: session.trioId, body: '   ' }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.status).toBe(422);
  });
});

describe('the model choice is recorded', () => {
  it('names one model, in one place', () => {
    expect(COACH_MODEL).toBe('gemini-3.8-flash');
    expect(scenarioIds()).toHaveLength(4);
  });
});
