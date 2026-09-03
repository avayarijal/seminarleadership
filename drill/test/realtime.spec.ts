import { describe, expect, it } from 'vitest';
import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject } from '../src/session-object';
import { ALL_EVENT_TYPES, SESSION_EVENT_TYPES, TRIO_EVENT_TYPES } from '../src/events';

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

interface Trio {
  trioId: string;
  trioToken: string;
}

const session = async (trioCount = 1) => {
  const created = await (await call('POST', '/sessions', CREATE)).json<{ sessionId: string; presenterToken: string }>();
  const trios: Trio[] = [];
  for (let i = 0; i < trioCount; i++) {
    trios.push(await (await call('POST', `/sessions/${created.sessionId}/trios`, { name: `Trio ${i + 1}` })).json<Trio>());
  }
  return { ...created, trios };
};

/** Opens a socket and records everything it receives. */
const socket = async (token: string): Promise<{ events: Array<Record<string, unknown>>; close(): void }> => {
  const response = await SELF.fetch(`${BASE}/socket?token=${encodeURIComponent(token)}`, {
    headers: { upgrade: 'websocket' },
  });
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  const events: Array<Record<string, unknown>> = [];
  ws.accept();
  ws.addEventListener('message', (event) => {
    events.push(JSON.parse(String(event.data)) as Record<string, unknown>);
  });
  return { events, close: () => ws.close() };
};

const settle = () => scheduler.wait(50);

/* ------------------------------------------------------------------------ */

describe('subscribing (§10.5, G7)', () => {
  it('refuses a socket with no token, a junk token, and a non-upgrade request', async () => {
    expect((await SELF.fetch(`${BASE}/socket`, { headers: { upgrade: 'websocket' } })).status).toBe(401);
    expect(
      (await SELF.fetch(`${BASE}/socket?token=rubbish`, { headers: { upgrade: 'websocket' } })).status,
    ).toBe(401);
    expect((await SELF.fetch(`${BASE}/socket?token=x`)).status).toBe(426);
  });

  it("will not let a trio subscribe to another trio's channel", async () => {
    const s = await session(2);
    const [a, b] = s.trios as [Trio, Trio];

    const socketA = await socket(a.trioToken);
    await call('POST', `/sessions/${s.sessionId}/start`, undefined, s.presenterToken);
    await settle();

    // B's flag is a trio event on B's channel. A must not see it.
    await call('POST', `/trios/${b.trioId}/flags`, { claim: "B's claim", evidence: 'B evidence', source: 'typed' }, b.trioToken);
    await settle();

    expect(socketA.events.filter((event) => event['type'] === 'flags_changed')).toHaveLength(0);
    const text = JSON.stringify(socketA.events);
    expect(text).not.toContain("B's claim");
    expect(text).not.toContain('B evidence');

    // A's own flag does reach A.
    await call('POST', `/trios/${a.trioId}/flags`, { claim: "A's claim", evidence: 'A evidence', source: 'typed' }, a.trioToken);
    await settle();
    expect(socketA.events.some((event) => event['type'] === 'flags_changed')).toBe(true);

    socketA.close();
  });

  it('gives a presenter the session channel and no trio events at all', async () => {
    const s = await session(1);
    const trio = s.trios[0]!;

    const console_ = await socket(s.presenterToken);
    await call('POST', `/sessions/${s.sessionId}/start`, undefined, s.presenterToken);
    await settle();

    await call('POST', `/trios/${trio.trioId}/flags`, { claim: 'secret claim', evidence: 'secret evidence', source: 'typed' }, trio.trioToken);
    await settle();

    const types = console_.events.map((event) => String(event['type']));
    expect(types).toContain('phase_changed');
    for (const trioType of TRIO_EVENT_TYPES) expect(types).not.toContain(trioType);

    const text = JSON.stringify(console_.events);
    expect(text).not.toContain('secret claim');
    expect(text).not.toContain('secret evidence');

    console_.close();
  });
});

describe('coalescing at 0:00 (§10.5)', () => {
  it('emits exactly one submission_count_changed for nine outstanding trios', async () => {
    const s = await session(9);
    const console_ = await socket(s.presenterToken);
    await call('POST', `/sessions/${s.sessionId}/start`, undefined, s.presenterToken);
    await settle();
    console_.events.length = 0;

    await runInDurableObject(stub(s.sessionId), async (instance) => {
      const outcome = await instance.onAlarm();
      expect(outcome.autoSubmitted).toBe(9);
    });
    await settle();

    const counts = console_.events.filter((event) => event['type'] === 'submission_count_changed');
    expect(counts).toHaveLength(1);
    // And it carries the settled value, not an intermediate one.
    expect(counts[0]).toMatchObject({ submittedCount: 9, expectedTrioCount: 9 });

    // The phase change is likewise one event, not nine.
    expect(console_.events.filter((event) => event['type'] === 'phase_changed')).toHaveLength(1);

    console_.close();
  });

  it('still emits one for a deliberate submit', async () => {
    const s = await session(3);
    const console_ = await socket(s.presenterToken);
    await call('POST', `/sessions/${s.sessionId}/start`, undefined, s.presenterToken);
    await settle();
    console_.events.length = 0;

    await call('POST', `/trios/${s.trios[0]!.trioId}/submit`, undefined, s.trios[0]!.trioToken);
    await settle();

    const counts = console_.events.filter((event) => event['type'] === 'submission_count_changed');
    expect(counts).toHaveLength(1);
    expect(counts[0]).toMatchObject({ submittedCount: 1, expectedTrioCount: 3 });

    // A second trio submits: a second event, not a coalesced silence.
    await call('POST', `/trios/${s.trios[1]!.trioId}/submit`, undefined, s.trios[1]!.trioToken);
    await settle();
    expect(console_.events.filter((event) => event['type'] === 'submission_count_changed')).toHaveLength(2);

    console_.close();
  });
});

describe('the event list is closed', () => {
  it('sends only the seven events §10.5 names', async () => {
    const s = await session(2);
    const trio = s.trios[0]!;
    const trioSocket = await socket(trio.trioToken);

    await call('POST', `/sessions/${s.sessionId}/start`, undefined, s.presenterToken);
    await call('POST', `/trios/${trio.trioId}/flags`, { claim: 'a claim', evidence: 'evidence here', source: 'typed' }, trio.trioToken);
    await call('POST', `/trios/${trio.trioId}/submit`, undefined, trio.trioToken);
    await call('POST', `/trios/${s.trios[1]!.trioId}/submit`, undefined, s.trios[1]!.trioToken);
    await call('POST', `/sessions/${s.sessionId}/release`, undefined, s.presenterToken);
    await call('POST', `/sessions/${s.sessionId}/next-round`, undefined, s.presenterToken);
    await settle();

    const seen = new Set(trioSocket.events.map((event) => String(event['type'])));
    for (const type of seen) expect(ALL_EVENT_TYPES, `unexpected event '${type}'`).toContain(type);
    expect(seen.has('reports_released')).toBe(true);
    expect(seen.has('round_started')).toBe(true);

    trioSocket.close();
  });

  it('names only the seven event types, with nothing report-shaped among them', () => {
    // §10.5: "There is deliberately no event announcing a report is ready."
    expect(ALL_EVENT_TYPES).toHaveLength(7);
    expect(SESSION_EVENT_TYPES).toHaveLength(5);
    expect(TRIO_EVENT_TYPES).toHaveLength(2);
    for (const type of ALL_EVENT_TYPES) {
      expect(type).not.toMatch(/report_available|report_ready|audit_complete|report_generated/i);
    }
  });
});
