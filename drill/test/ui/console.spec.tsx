import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from '../../src/client/console/App';
import { Chart } from '../../src/client/console/screens/Chart';
import { ConsoleApi, type PresenterState } from '../../src/client/console/lib/api';
import { allTriosIn, credentialsFromUrl, formatRemaining, isUrgent } from '../../src/client/console/lib/entry';
import { REHEARSAL, SEMINAR } from '../../src/client/console/lib/presets';

const presenter = (over: Partial<PresenterState> = {}): PresenterState => ({
  joinCode: 'QMRT4',
  phase: 'lobby',
  round: 1,
  startedAt: null,
  endsAt: null,
  trioNames: [],
  submittedCount: 0,
  expectedTrioCount: 0,
  lateJoinOpen: false,
  ...over,
});

interface Call {
  method: string;
  path: string;
  body: unknown;
}

const consoleApi = (
  handler: (call: Call) => { status: number; body: unknown },
): { api: ConsoleApi; calls: Call[] } => {
  const calls: Call[] = [];
  const api = new ConsoleApi({
    fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = {
        method: init?.method ?? 'GET',
        path: String(input),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const { status, body } = handler(call);
      return new Response(body === undefined ? '' : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch,
  });
  return { api, calls };
};

/** A console wired to a fixed presenter payload, already authenticated. */
const mounted = (state: PresenterState, extra?: (call: Call) => { status: number; body: unknown } | null) => {
  const { api, calls } = consoleApi((call) => {
    const custom = extra?.(call);
    if (custom) return custom;
    if (call.path.endsWith('/presenter-token')) return { status: 200, body: { presenterToken: 'tok.sig' } };
    if (call.path.endsWith('/presenter')) return { status: 200, body: state };
    return { status: 200, body: {} };
  });
  render(<App api={api} search="?s=abc123&k=thekey" />);
  return { calls };
};

const SEARCH = '?s=abc123&k=thekey';

describe('console authentication (§10.1)', () => {
  it('exchanges the key in the URL for a token', async () => {
    const { calls } = mounted(presenter());
    await screen.findByText('Lobby');

    const exchange = calls.find((call) => call.path.endsWith('/presenter-token'));
    expect(exchange?.body).toEqual({ presenterKey: 'thekey' });
    // Everything after it is authenticated and only ever a presenter path.
    expect(calls.every((call) => !call.path.includes('/trios/'))).toBe(true);
  });

  it('refuses a wrong presenter key plainly, without crashing', async () => {
    const { api } = consoleApi((call) => {
      if (call.path.endsWith('/presenter-token')) {
        return { status: 403, body: { error: { code: 'forbidden', message: 'That token is not scoped.' } } };
      }
      return { status: 200, body: presenter() };
    });

    render(<App api={api} search={SEARCH} />);
    expect(await screen.findByText('Console unavailable')).toBeTruthy();
    expect(screen.getByText(/This key does not match this session/)).toBeTruthy();
    expect(screen.queryByText('Lobby')).toBeNull();
  });

  it('refuses a URL with no key at all', async () => {
    const { api } = consoleApi(() => ({ status: 200, body: presenter() }));
    render(<App api={api} search="?s=abc123" />);

    expect(await screen.findByText('Console unavailable')).toBeTruthy();
    expect(screen.getByText(/This console link is incomplete/)).toBeTruthy();
  });
});

describe('/console/lobby', () => {
  it('shows the join code at projection size', async () => {
    const { container } = render(<div />);
    mounted(presenter({ joinCode: 'QMRT4' }));

    await screen.findByText('Lobby');
    const code = document.querySelector('[data-join-code]') as HTMLElement;
    expect(code.textContent).toBe('QMRT4');
    expect(code.style.fontSize).toContain('clamp');
    expect(container).toBeTruthy();
  });

  it('disables Start with zero trios and enables it with one', async () => {
    mounted(presenter({ expectedTrioCount: 0 }));
    await screen.findByText('Lobby');
    expect(screen.getByRole('button', { name: 'Start round' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Waiting for the first trio to join.')).toBeTruthy();
  });

  it('enables Start once a trio is enrolled', async () => {
    mounted(presenter({ expectedTrioCount: 1, trioNames: ['Table 4'] }));
    await screen.findByText('Lobby');

    expect(screen.getByRole('button', { name: 'Start round' })).toHaveProperty('disabled', false);
    expect(screen.getByText('Table 4')).toBeTruthy();
  });
});

describe('/console/live', () => {
  it('carries no builder-facing labels on the projected screen', async () => {
    mounted(presenter({ phase: 'live', submittedCount: 1, expectedTrioCount: 3, endsAt: Date.now() + 300_000 }));

    await screen.findByText(/of 3 submitted/);
    expect(screen.queryByText(/Projection-safe/)).toBeNull();
    expect(screen.queryByText(/Phase \d/)).toBeNull();
  });

  it('shows the count and holds Release back until everyone is in', async () => {
    mounted(presenter({ phase: 'live', submittedCount: 2, expectedTrioCount: 3, endsAt: Date.now() + 300_000, startedAt: Date.now() }));

    await screen.findByText(/of 3 submitted/);
    expect(screen.queryByRole('button', { name: 'Release reports' })).toBeNull();
    expect(screen.getByText(/Reports are held until every trio is in/)).toBeTruthy();
  });

  it('offers Release once submitted equals expected', async () => {
    mounted(presenter({ phase: 'auditing', submittedCount: 3, expectedTrioCount: 3 }));

    expect(await screen.findByRole('button', { name: 'Release reports' })).toBeTruthy();
    expect(screen.getByText('All 3 trios are in.')).toBeTruthy();
  });

  it('offers Start round 2 after release in round 1', async () => {
    mounted(presenter({ phase: 'released', round: 1, submittedCount: 3, expectedTrioCount: 3 }));

    expect(await screen.findByRole('button', { name: 'Start round 2' })).toBeTruthy();
    expect(screen.getByText('Round 1 reports released.')).toBeTruthy();
  });

  it('does not offer Start round 2 after release in round 2', async () => {
    mounted(presenter({ phase: 'released', round: 2, submittedCount: 3, expectedTrioCount: 3 }));

    await screen.findByText('Round 2 reports released.');
    expect(screen.queryByRole('button', { name: 'Start round 2' })).toBeNull();
    expect(screen.getByText(/the room is yours/)).toBeTruthy();
  });
});

describe('/console/chart', () => {
  const withAggregate = (aggregate: unknown, comparison?: unknown, round: 1 | 2 = 1) =>
    mounted(presenter({ phase: 'released', round, submittedCount: 3, expectedTrioCount: 3 }), (call) => {
      if (call.path.includes('/aggregate')) return { status: 200, body: aggregate };
      if (call.path.includes('/comparison')) {
        return comparison ? { status: 200, body: comparison } : { status: 403, body: { error: { code: 'forbidden', message: 'no' } } };
      }
      return null;
    });

  it('draws one bar per error type, most-caught first', async () => {
    withAggregate({
      round: 1,
      trioCount: 3,
      reportsCounted: 3,
      bars: [
        { errorType: 'arithmetic_error', caughtCount: 3, outOf: 3 },
        { errorType: 'unsourced_claim', caughtCount: 1, outOf: 3 },
      ],
      trueClaimFlags: [],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));
    expect(await screen.findByText('arithmetic error')).toBeTruthy();
    expect(screen.getByText('3/3')).toBeTruthy();
    expect(screen.getByText('1/3')).toBeTruthy();

    const body = document.body.textContent ?? '';
    expect(body.indexOf('arithmetic error')).toBeLessThan(body.indexOf('unsourced claim'));
    // Nothing about build phases on a projected screen.
    expect(screen.queryByText(/Phase 9/)).toBeNull();
  });

  it('says so when a report is missing rather than dividing by the room', async () => {
    withAggregate({
      round: 1,
      trioCount: 3,
      reportsCounted: 2,
      bars: [{ errorType: 'arithmetic_error', caughtCount: 1, outOf: 2 }],
      trueClaimFlags: [],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));
    expect(await screen.findByText(/2 of 3 reports counted/)).toBeTruthy();
    expect(screen.getByText('1/2')).toBeTruthy();
  });

  it('re-reads the counts when an event arrives, and says it did', async () => {
    let counted = 2;
    const { rerender } = render(<div />);
    const api = new ConsoleApi({
      fetchImpl: (async (input: RequestInfo | URL) => {
        const path = String(input);
        if (path.includes('/aggregate')) {
          return new Response(
            JSON.stringify({
              round: 1,
              trioCount: 3,
              reportsCounted: counted,
              bars: [{ errorType: 'arithmetic_error', caughtCount: counted, outOf: counted }],
              trueClaimFlags: [],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ error: { code: 'forbidden', message: 'no' } }), { status: 403 });
      }) as unknown as typeof fetch,
    });

    rerender(<Chart api={api} sessionId="abc" round={1} comparisonAvailable={false} revision={0} />);
    expect(await screen.findByText('2 of 3 reports counted. The bars are out of 2.')).toBeTruthy();
    expect(screen.queryByText(/a report arrived after this chart opened/)).toBeNull();

    // A late report lands; the socket bumps the revision.
    counted = 3;
    rerender(<Chart api={api} sessionId="abc" round={1} comparisonAvailable={false} revision={1} />);

    expect(await screen.findByText(/a report arrived after this chart opened/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('3/3')).toBeTruthy());
    expect(screen.queryByText(/reports counted/)).toBeNull();
  });

  it('shows the comparison with its warning, and no total score', async () => {
    withAggregate(
      { round: 2, trioCount: 3, reportsCounted: 3, bars: [], trueClaimFlags: [] },
      {
        sharedTypes: ['arithmetic_error', 'manufactured_causation', 'unsourced_claim'],
        round1: [
          { errorType: 'arithmetic_error', caughtCount: 3, outOf: 3 },
          { errorType: 'manufactured_causation', caughtCount: 0, outOf: 3 },
          { errorType: 'unsourced_claim', caughtCount: 2, outOf: 3 },
        ],
        round2: [
          { errorType: 'arithmetic_error', caughtCount: 2, outOf: 3 },
          { errorType: 'manufactured_causation', caughtCount: 1, outOf: 3 },
          { errorType: 'unsourced_claim', caughtCount: 1, outOf: 3 },
        ],
      },
      // The comparison is the closing exhibit: it only exists once round 2 is out.
      2,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));
    expect(await screen.findByText('Round 1 against round 2')).toBeTruthy();
    expect(screen.getByText(/total scores across the two rounds are not comparable/)).toBeTruthy();
    expect(screen.getAllByText('manufactured causation').length).toBeGreaterThan(0);
    // §14.3: no "3.1 of 5 versus 1.8 of 5" anywhere.
    expect(document.body.textContent).not.toMatch(/\d\.\d of \d/);
  });
});

describe('the console countdown (G5)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('derives from endsAt and goes urgent in the final fifth', async () => {
    const startedAt = 1_000_000;
    const endsAt = startedAt + 480_000;
    vi.setSystemTime(startedAt);

    mounted(presenter({ phase: 'live', startedAt, endsAt, submittedCount: 0, expectedTrioCount: 3 }));

    // Wait on something that does not move: vi.waitFor advances fake timers, so the
    // clock can legitimately tick between mounting and asserting.
    await vi.waitFor(() => expect(screen.getByText(/of 3 submitted/)).toBeTruthy());

    // The property under test is that the rendered clock IS a view of endsAt — so it
    // must equal what the pure function says for the time that is actually on the clock.
    expect(screen.getByText(formatRemaining(endsAt, Date.now()))).toBeTruthy();
    expect(document.querySelector('[data-urgent="true"]')).toBeNull();

    vi.setSystemTime(endsAt - 60_000);
    act(() => void vi.advanceTimersByTime(250));
    expect(screen.getByText('1:00')).toBeTruthy();
    expect(document.querySelector('[data-urgent="true"]')).toBeTruthy();
  });
});

describe('the round-length presets (follow-up 1)', () => {
  it('PATCHes both lengths in one call and fills the fields', async () => {
    const calls: Call[] = [];
    const api = new ConsoleApi({
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const call: Call = {
          method: init?.method ?? 'GET',
          path: String(input),
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        };
        calls.push(call);
        if (call.path.endsWith('/presenter-token')) {
          return new Response(JSON.stringify({ presenterToken: 'tok.sig' }), { status: 200 });
        }
        if (call.method === 'PATCH') {
          const patched = call.body as { round1Seconds: number; round2Seconds: number };
          return new Response(JSON.stringify({ sessionId: 'abc123', phase: 'lobby', round: 1, ...patched }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify(presenter({ expectedTrioCount: 1, trioNames: ['Table 4'] })), {
          status: 200,
        });
      }) as unknown as typeof fetch,
    });

    render(<App api={api} search={SEARCH} />);
    await screen.findByText('Lobby');

    fireEvent.click(screen.getByRole('button', { name: 'Rehearsal — 90s and 60s' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));

    const patch = calls.filter((call) => call.method === 'PATCH');
    expect(patch).toHaveLength(1);
    expect(patch[0]?.body).toEqual({ round1Seconds: 90, round2Seconds: 60 });
    expect((screen.getByLabelText('Round 1 (seconds)') as HTMLInputElement).value).toBe('90');
    expect((screen.getByLabelText('Round 2 (seconds)') as HTMLInputElement).value).toBe('60');

    fireEvent.click(screen.getByRole('button', { name: 'Seminar — 8:00 and 6:00' }));
    await waitFor(() => expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(2));
    expect(calls.filter((call) => call.method === 'PATCH')[1]?.body).toEqual({
      round1Seconds: 480,
      round2Seconds: 360,
    });
  });

  it('offers presets only on the lobby, where lengths are editable', async () => {
    mounted(presenter({ phase: 'live', submittedCount: 0, expectedTrioCount: 3, endsAt: Date.now() + 300_000 }));

    await screen.findByText(/of 3 submitted/);
    expect(screen.queryByRole('button', { name: 'Rehearsal — 90s and 60s' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Seminar — 8:00 and 6:00' })).toBeNull();
  });

  it('labels the seminar preset in minutes, as the run sheet reads', () => {
    expect(SEMINAR).toEqual({ round1Seconds: 480, round2Seconds: 360 });
    expect(REHEARSAL).toEqual({ round1Seconds: 90, round2Seconds: 60 });
  });
});

describe('the console helpers', () => {
  it('reads the session and key out of the URL', () => {
    expect(credentialsFromUrl('?s=abc&k=key')).toEqual({ sessionId: 'abc', presenterKey: 'key' });
    expect(credentialsFromUrl('?s=abc')).toBeNull();
    expect(credentialsFromUrl('?k=key')).toBeNull();
    expect(credentialsFromUrl('')).toBeNull();
  });

  it('decides "everyone is in" from the server counts, never a hardcoded 9', () => {
    expect(allTriosIn(3, 3)).toBe(true);
    expect(allTriosIn(2, 3)).toBe(false);
    expect(allTriosIn(0, 0)).toBe(false);
    expect(allTriosIn(10, 9)).toBe(true);
  });

  it('formats and flags the clock the same way the participant does', () => {
    expect(formatRemaining(1_480_000, 1_000_000)).toBe('8:00');
    expect(isUrgent(1_000_000, 1_480_000, 1_384_000)).toBe(true);
    expect(isUrgent(1_000_000, 1_480_000, 1_100_000)).toBe(false);
  });
});
