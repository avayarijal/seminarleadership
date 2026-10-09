import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from '../../src/client/console/App';
import { Chart, CHART_REFRESH_MS } from '../../src/client/console/screens/Chart';
import { ConsoleApi, type PresenterState } from '../../src/client/console/lib/api';
import {
  allTriosIn,
  consoleEntryFromUrl,
  consoleUrl,
  credentialsFromUrl,
  formatRemaining,
  isLocalOrigin,
  isUrgent,
  participantJoinUrl,
} from '../../src/client/console/lib/entry';
import { REHEARSAL, SEMINAR } from '../../src/client/console/lib/presets';
import { joinCodeFromUrl } from '../../src/client/participant/lib/entry';
import { encode } from 'uqr';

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

  it('disables Start with zero groups and enables it with one', async () => {
    mounted(presenter({ expectedTrioCount: 0 }));
    await screen.findByText('Lobby');
    expect(screen.getByRole('button', { name: 'Start round' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Waiting for the first group to join.')).toBeTruthy();
  });

  it('enables Start once a group is enrolled', async () => {
    mounted(presenter({ expectedTrioCount: 1, trioNames: ['Table 4'] }));
    await screen.findByText('Lobby');

    expect(screen.getByRole('button', { name: 'Start round' })).toHaveProperty('disabled', false);
    expect(screen.getByText('Table 4')).toBeTruthy();
  });
});

describe('the lobby join link (Phase 16 Part A)', () => {
  it('offers the same URL the QR encodes, selectable, beside the code', async () => {
    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    const qr = document.querySelector('[data-join-qr]') as SVGElement;
    const link = document.querySelector('[data-join-url]') as HTMLTextAreaElement;

    // The property that matters: one source, three renderings. A link that drifted from
    // the QR would send half a room to a session the other half is not in.
    expect(link.value).toBe(qr.getAttribute('data-qr-url'));
    expect(link.value).toBe(`${globalThis.location.origin}/join?c=QMRT4`);
    expect(link.readOnly).toBe(true);

    // All three routes in are on screen together; none replaces another.
    expect((document.querySelector('[data-join-code]') as HTMLElement).textContent).toBe('QMRT4');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('resolves to the join screen with the code already filled', async () => {
    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    const link = (document.querySelector('[data-join-url]') as HTMLTextAreaElement).value;
    const parsed = new URL(link);

    expect(parsed.pathname).toBe('/join');
    // The participant bundle reads ?c= and fills the field (participant/lib/entry).
    expect(joinCodeFromUrl(parsed.search)).toBe('QMRT4');
  });

  it('falls back to copying by hand where there is no clipboard', async () => {
    const navigatorWithout = { ...globalThis.navigator, clipboard: undefined };
    vi.spyOn(globalThis, 'navigator', 'get').mockReturnValue(navigatorWithout as Navigator);

    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    // The same sentence the handover screen gives, because it is the same control.
    expect(await screen.findByText(/select the link above and copy it by hand/)).toBeTruthy();
    // And the link itself is still there to select, which is the actual fallback.
    expect((document.querySelector('[data-join-url]') as HTMLTextAreaElement).value).toContain('QMRT4');

    vi.restoreAllMocks();
  });

  it('is also an anchor, opening a participant view without a copy and paste', async () => {
    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    const anchor = document.querySelector('[data-join-url-link]') as HTMLAnchorElement;
    const field = document.querySelector('[data-join-url]') as HTMLTextAreaElement;
    const qr = document.querySelector('[data-join-qr]') as SVGElement;

    // The one assertion this whole control exists to keep: three renderings, one value.
    // A room split across two of them is a room that cannot be started.
    expect(anchor.getAttribute('href')).toBe(field.value);
    expect(anchor.getAttribute('href')).toBe(qr.getAttribute('data-qr-url'));
    expect(anchor.getAttribute('href')).toBe(`${globalThis.location.origin}/join?c=QMRT4`);

    expect(anchor.getAttribute('target')).toBe('_blank');
    // Without this, the opened participant tab holds a window.opener back to the console.
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');

    // Still copyable: the button is how the address actually reaches participants.
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('warns on a localhost console, where the link works only for the presenter', async () => {
    // jsdom serves this suite from http://localhost:3000 — the exact situation.
    expect(isLocalOrigin(globalThis.location.origin)).toBe(true);

    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    expect(document.querySelector('[data-local-origin-warning]')).toBeTruthy();
    expect(screen.getByText(/Nobody else can open them/)).toBeTruthy();
  });

  it('says nothing about origins once the console is served from the deployed URL', async () => {
    vi.stubGlobal('location', {
      origin: 'https://verification-drill.example.workers.dev',
      search: SEARCH,
    });

    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    expect(document.querySelector('[data-local-origin-warning]')).toBeNull();
    expect(
      (document.querySelector('[data-join-url-link]') as HTMLAnchorElement).getAttribute('href'),
    ).toBe('https://verification-drill.example.workers.dev/join?c=QMRT4');

    vi.unstubAllGlobals();
  });

  it('says Copied when the clipboard takes it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(globalThis, 'navigator', 'get').mockReturnValue({
      ...globalThis.navigator,
      clipboard: { writeText },
    } as unknown as Navigator);

    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(`${globalThis.location.origin}/join?c=QMRT4`);

    vi.restoreAllMocks();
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
    expect(screen.getByText(/Reports are held until every group is in/)).toBeTruthy();
  });

  it('offers Release once submitted equals expected', async () => {
    mounted(presenter({ phase: 'auditing', submittedCount: 3, expectedTrioCount: 3 }));

    expect(await screen.findByRole('button', { name: 'Release reports' })).toBeTruthy();
    expect(screen.getByText('All 3 groups are in.')).toBeTruthy();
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
      trueClaimFlagCount: 0,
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
      trueClaimFlagCount: 0,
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
              trueClaimFlagCount: 0,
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
    expect(screen.getByText(/the two rounds do not measure improvement against each other/)).toBeTruthy();
    expect(screen.getAllByText('manufactured causation').length).toBeGreaterThan(0);
    // §14.3: no "3.1 of 5 versus 1.8 of 5" anywhere.
    expect(document.body.textContent).not.toMatch(/\d\.\d of \d/);
  });
});

/**
 * The debrief spread — the bars, the board and the comparison as panels across a
 * projector rather than down one reading column.
 *
 * What is worth holding here is not the pixels but the two claims the layout makes: the
 * bars and the board are on screen together, and the comparison reads across a row
 * rather than down two stacks. Both are about what a presenter can point at without
 * scrolling in front of the class.
 */
describe('/console/chart — the layout of the spread', () => {
  const COMPARISON = {
    sharedTypes: ['arithmetic_error', 'manufactured_causation', 'unsourced_claim'],
    round1: [
      { errorType: 'arithmetic_error', caughtCount: 2, outOf: 2 },
      { errorType: 'manufactured_causation', caughtCount: 0, outOf: 2 },
      { errorType: 'unsourced_claim', caughtCount: 0, outOf: 2 },
    ],
    round2: [
      { errorType: 'arithmetic_error', caughtCount: 1, outOf: 2 },
      { errorType: 'manufactured_causation', caughtCount: 0, outOf: 2 },
      { errorType: 'unsourced_claim', caughtCount: 1, outOf: 2 },
    ],
  };

  const BOARD_VIEW = {
    round1Released: true,
    round2Released: true,
    rows: [
      {
        trioName: 'aassdd',
        round1: { score: 1, degraded: false, errorTypes: ['arithmetic_error'] },
        round2: { score: 2, degraded: false, errorTypes: ['derived_figure_error', 'unsourced_claim'] },
        total: 3,
      },
    ],
    winners: ['aassdd'],
  };

  const openChart = (round: 1 | 2, comparison: unknown) => {
    mounted(presenter({ phase: 'released', round, submittedCount: 2, expectedTrioCount: 2 }), (call) => {
      if (call.path.includes('/aggregate')) {
        return {
          status: 200,
          body: {
            round,
            trioCount: 2,
            reportsCounted: 2,
            bars: [{ errorType: 'arithmetic_error', caughtCount: 1, outOf: 2 }],
            trueClaimFlagCount: 0,
          },
        };
      }
      if (call.path.includes('/leaderboard')) return { status: 200, body: BOARD_VIEW };
      if (call.path.includes('/comparison')) {
        return comparison
          ? { status: 200, body: comparison }
          : { status: 403, body: { error: { code: 'forbidden', message: 'no' } } };
      }
      return null;
    });
  };

  it('puts the bars and the board on screen together, in their own panels', async () => {
    openChart(2, COMPARISON);
    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));

    await screen.findByText('What the room caught');
    // Both exhibits, both present, neither nested inside the other.
    const chart = screen.getByText('What the room caught').closest('section');
    const board = screen.getByText('The board').closest('section');
    expect(chart).toBeTruthy();
    expect(board).toBeTruthy();
    expect(chart).not.toBe(board);
    expect(chart?.contains(board as Node)).toBe(false);
  });

  it('gives the comparison the full width of the spread, below the other two', async () => {
    openChart(2, COMPARISON);
    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));

    await screen.findByText('Round 1 against round 2');
    const full = document.querySelectorAll('.console-spread-full');
    expect(full.length).toBe(1);
    expect(full[0]?.textContent).toContain('Round 1 against round 2');
  });

  it('reads the comparison across a row: one error type, both rounds', async () => {
    openChart(2, COMPARISON);
    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));

    await screen.findByText('Round 1 against round 2');
    const row = screen
      .getByText('Round 1 against round 2')
      .closest('section')
      ?.querySelector('tbody tr');
    expect(row).toBeTruthy();
    // The error type names the row; the two counts sit in it, in round order.
    expect(row?.textContent).toContain('arithmetic error');
    expect(row?.textContent).toContain('2/2');
    expect(row?.textContent).toContain('1/2');
  });

  it('shows two panels and no comparison at the first debrief', async () => {
    openChart(1, null);
    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));

    await screen.findByText('The board');
    expect(screen.queryByText('Round 1 against round 2')).toBeNull();
    expect(document.querySelectorAll('.console-spread-full').length).toBe(0);
  });

  it('keeps the trap line with the bars — the other half of the marking scheme', async () => {
    openChart(2, COMPARISON);
    fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));

    const chart = (await screen.findByText('What the room caught')).closest('section');
    expect(chart?.textContent).toContain('No group flagged a claim that was correct.');
  });
});

/**
 * The chart refreshes itself while it is on the wall.
 *
 * The bug this covers: a group submits, the presenter releases, the console opens the
 * chart, and the audit lands a few seconds later. §10.5 has no event for a report
 * arriving — deliberately, so no participant device can be told early (G3) — so
 * `revision` never moves, and the projected screen said "0 of 1 reports counted" for
 * the rest of the debrief while the group was holding its report.
 */
describe('the chart refreshes itself', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** One group, one round. `state` is read at request time, so a test can move it. */
  const chartApi = (state: { counted: number; score: number | null }, onAggregate?: () => void) =>
    new ConsoleApi({
      fetchImpl: (async (input: RequestInfo | URL) => {
        const path = String(input);
        const reply = (body: unknown) =>
          new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

        if (path.includes('/aggregate')) {
          onAggregate?.();
          return reply({
            round: 1,
            trioCount: 1,
            reportsCounted: state.counted,
            bars: state.counted === 0 ? [] : [{ errorType: 'arithmetic_error', caughtCount: 1, outOf: 1 }],
            trueClaimFlagCount: 0,
          });
        }
        if (path.includes('/leaderboard')) {
          return reply({
            round1Released: true,
            round2Released: false,
            rows: [
              {
                trioName: 'Table 4',
                round1:
                  state.score === null
                    ? null
                    : { score: state.score, degraded: false, errorTypes: ['arithmetic_error'] },
                round2: null,
                total: null,
              },
            ],
            winners: [],
          });
        }
        return new Response(JSON.stringify({ error: { code: 'forbidden', message: 'no' } }), { status: 403 });
      }) as unknown as typeof fetch,
    });

  it('picks up a report that lands after the chart is already up', async () => {
    const state = { counted: 0, score: null as number | null };
    render(<Chart api={chartApi(state)} sessionId="abc" round={1} comparisonAvailable={false} revision={0} />);

    await vi.waitFor(() => expect(screen.getByText(/0 of 1 reports counted/)).toBeTruthy());
    // The board shows the same absence: an em dash, and nothing caught.
    expect(screen.getByText('Nothing caught')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();

    // The audit finishes. Nothing announces it and `revision` does not move.
    state.counted = 1;
    state.score = 2;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHART_REFRESH_MS);
    });

    await vi.waitFor(() => expect(screen.getByText('1/1')).toBeTruthy());
    expect(screen.queryByText(/reports counted/)).toBeNull();
    expect(screen.getByText(/a report arrived after this chart opened/)).toBeTruthy();
    // And the board caught up with it.
    expect(screen.queryByText('Nothing caught')).toBeNull();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.getByText('Caught: arithmetic error')).toBeTruthy();
  });

  it('stops asking once every report is counted', async () => {
    let aggregateCalls = 0;
    const state = { counted: 1, score: 2 as number | null };
    render(
      <Chart
        api={chartApi(state, () => {
          aggregateCalls += 1;
        })}
        sessionId="abc"
        round={1}
        comparisonAvailable={false}
        revision={0}
      />,
    );

    await vi.waitFor(() => expect(screen.getByText('1/1')).toBeTruthy());
    const settled = aggregateCalls;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHART_REFRESH_MS * 5);
    });
    expect(aggregateCalls).toBe(settled);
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
    expect(SEMINAR.round1Seconds).toBe(480);
    expect(SEMINAR.round2Seconds).toBe(360);
    expect(REHEARSAL.round1Seconds).toBe(90);
    expect(REHEARSAL.round2Seconds).toBe(60);
    // Setup fills all four of its fields from a preset, so the budgets travel with them.
    expect(SEMINAR.round1CoachBudget).toBe(4);
    expect(SEMINAR.round2CoachBudget).toBe(3);
    expect(REHEARSAL.round1CoachBudget).toBe(4);
    expect(REHEARSAL.round2CoachBudget).toBe(3);
  });
});

describe('the console helpers', () => {
  it('knows which origins only this machine can reach', () => {
    expect(isLocalOrigin('http://localhost:8787')).toBe(true);
    expect(isLocalOrigin('http://localhost')).toBe(true);
    expect(isLocalOrigin('http://127.0.0.1:8787')).toBe(true);
    expect(isLocalOrigin('https://verification-drill.example.workers.dev')).toBe(false);
    // Not local, and not a warning either: an origin we could not parse is one we have
    // nothing useful to say about, and a false alarm teaches the team to ignore it.
    expect(isLocalOrigin('')).toBe(false);
    expect(isLocalOrigin('not a url')).toBe(false);
  });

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

/* -- Phase 15 ------------------------------------------------------------- */

/**
 * A console with nothing in its URL. The API answers POST /sessions and nothing else
 * until a session exists.
 */
const setupConsole = (created?: Partial<{ sessionId: string; joinCode: string; presenterKey: string; presenterToken: string }>) => {
  const session = {
    sessionId: 'sess-1',
    joinCode: 'QMRT4',
    presenterKey: 'k'.repeat(32),
    presenterToken: 'tok.sig',
    ...created,
  };
  const { api, calls } = consoleApi((call) => {
    if (call.method === 'POST' && call.path.endsWith('/sessions')) return { status: 201, body: session };
    if (call.path.endsWith('/presenter-token')) return { status: 200, body: { presenterToken: 'tok.sig' } };
    if (call.path.endsWith('/presenter')) {
      return { status: 200, body: presenter({ joinCode: session.joinCode, expectedTrioCount: 0 }) };
    }
    return { status: 200, body: {} };
  });
  render(<App api={api} search="" />);
  return { calls, session };
};

describe('/console setup (§10.1)', () => {
  it('shows setup, not a refusal, when the URL carries no session', async () => {
    setupConsole();
    expect(await screen.findByText('New session')).toBeTruthy();
    expect(screen.queryByText('Console unavailable')).toBeNull();
    expect(screen.queryByText('Lobby')).toBeNull();
  });

  it('creates a session with the values in the fields, and the four real scenario ids', async () => {
    const { calls } = setupConsole();
    await screen.findByText('New session');

    fireEvent.change(screen.getByLabelText('Round 1 (seconds)'), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText('Round 2 (seconds)'), { target: { value: '240' } });
    fireEvent.change(screen.getByLabelText('Round 1 coach messages per group'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Round 2 coach messages per group'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create session' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const create = calls.find((call) => call.method === 'POST' && call.path.endsWith('/sessions'));

    expect(create?.body).toEqual({
      round1Seconds: 300,
      round2Seconds: 240,
      round1CoachBudget: 5,
      round2CoachBudget: 2,
      round1ScenarioIds: ['korimako', 'kereru', 'kokako'],
      round2ScenarioId: 'rimu',
    });
  });

  it('prefills from a preset, and sends what the preset put in the fields', async () => {
    const { calls } = setupConsole();
    await screen.findByText('New session');

    expect((screen.getByLabelText('Round 1 (seconds)') as HTMLInputElement).value).toBe('480');

    fireEvent.click(screen.getByRole('button', { name: 'Rehearsal — 90s and 60s' }));
    expect((screen.getByLabelText('Round 1 (seconds)') as HTMLInputElement).value).toBe('90');
    expect((screen.getByLabelText('Round 2 (seconds)') as HTMLInputElement).value).toBe('60');
    expect((screen.getByLabelText('Round 1 coach messages per group') as HTMLInputElement).value).toBe('4');

    fireEvent.click(screen.getByRole('button', { name: 'Create session' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));

    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
      round1Seconds: 90,
      round2Seconds: 60,
      round1CoachBudget: 4,
      round2CoachBudget: 3,
    });
  });

  it('offers no scenario choice — §11 deals them', async () => {
    setupConsole();
    await screen.findByText('New session');

    const body = document.body.textContent ?? '';
    expect(body).not.toMatch(/Korimako|Kererū|Kereru|Kōkako|Kokako|Rimu/i);
    expect(document.querySelectorAll('select').length).toBe(0);
  });

  it('refuses to create on a field that is not a positive whole number', async () => {
    const { calls } = setupConsole();
    await screen.findByText('New session');

    fireEvent.change(screen.getByLabelText('Round 2 (seconds)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create session' }));

    expect(await screen.findByText(/Every field needs a whole number/)).toBeTruthy();
    expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/sessions'))).toBe(false);
  });
});

describe('the presenter-key handover (§10.1)', () => {
  const create = async () => {
    const made = setupConsole();
    await screen.findByText('New session');
    fireEvent.click(screen.getByRole('button', { name: 'Create session' }));
    await screen.findByText('Save this link now');
    return made;
  };

  it('does not drop into the lobby — it shows the link, once', async () => {
    await create();

    expect(screen.queryByText('Lobby')).toBeNull();
    const url = document.querySelector('[data-console-url]') as HTMLTextAreaElement;
    expect(url.value).toContain('/console?s=sess-1&k=' + 'k'.repeat(32));
    expect(url.readOnly).toBe(true);
    expect(screen.getByText(/shown once and cannot be recovered/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('cannot be skipped: continuing is disabled until it is confirmed', async () => {
    await create();

    const advance = screen.getByRole('button', { name: 'Continue to the lobby' });
    expect(advance).toHaveProperty('disabled', true);

    // A timer must not do it either — the only thing that advances is the confirmation.
    fireEvent.click(advance);
    expect(screen.queryByText('Lobby')).toBeNull();

    fireEvent.click(document.querySelector('[data-handover-confirm]') as HTMLInputElement);
    expect(screen.getByRole('button', { name: 'Continue to the lobby' })).toHaveProperty('disabled', false);
    fireEvent.click(screen.getByRole('button', { name: 'Continue to the lobby' }));

    expect(await screen.findByText('Lobby')).toBeTruthy();
  });

  it('puts the link in the address bar as soon as the session exists', async () => {
    await create();
    expect(globalThis.location.search).toBe(`?s=sess-1&k=${'k'.repeat(32)}`);
  });
});

describe('the lobby QR code', () => {
  it('encodes a URL that resolves to the join screen with the code prefilled', async () => {
    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    const qr = document.querySelector('[data-join-qr]') as SVGElement;
    const encoded = qr.getAttribute('data-qr-url') as string;

    // Built from the browser's own origin, so it is right locally and deployed.
    expect(encoded.startsWith(globalThis.location.origin)).toBe(true);

    const url = new URL(encoded);
    expect(url.pathname).toBe('/join');
    // The participant bundle reads exactly this parameter into its join field.
    expect(joinCodeFromUrl(url.search)).toBe('QMRT4');

    // A drawn symbol, not an empty box.
    expect(qr.querySelectorAll('rect').length).toBeGreaterThan(10);
  });

  /**
   * The encoder is uqr's; the drawing is ours. This checks the part we wrote — that the
   * rects put back exactly the matrix that was encoded, with no row dropped and no run
   * off by one. A QR that is wrong by a single module does not scan.
   */
  it('draws the encoded matrix exactly, module for module', async () => {
    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    const qr = document.querySelector('[data-join-qr]') as SVGElement;
    const expected = encode(qr.getAttribute('data-qr-url') as string, { ecc: 'M', border: 4 });

    const box = (qr.getAttribute('viewBox') as string).split(' ').map(Number);
    expect(box).toEqual([0, 0, expected.size, expected.size]);

    const drawn = Array.from({ length: expected.size }, () => new Array<boolean>(expected.size).fill(false));
    for (const rect of Array.from(qr.querySelectorAll('rect'))) {
      const x = Number(rect.getAttribute('x'));
      const y = Number(rect.getAttribute('y'));
      const width = Number(rect.getAttribute('width'));
      expect(Number(rect.getAttribute('height'))).toBe(1);
      for (let i = 0; i < width; i++) (drawn[y] as boolean[])[x + i] = true;
    }

    expect(drawn).toEqual(expected.data.map((row) => row.map(Boolean)));
    // The quiet zone the specification requires, or scanners will not find the symbol.
    expect((expected.data[0] as boolean[]).every((module) => !module)).toBe(true);
  });

  it('sits beside the join code rather than replacing it', async () => {
    mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    expect((document.querySelector('[data-join-code]') as HTMLElement).textContent).toBe('QMRT4');
    expect(document.querySelector('[data-join-qr]')).toBeTruthy();
  });

  it('reaches no network to draw it', async () => {
    const { calls } = mounted(presenter({ joinCode: 'QMRT4' }));
    await screen.findByText('Lobby');

    expect(document.querySelector('[data-join-qr]')).toBeTruthy();
    expect(calls.every((call) => call.path.startsWith('/sessions'))).toBe(true);
    expect(document.querySelectorAll('script[src], img[src], link[href]').length).toBe(0);
  });
});

describe('where a console URL leads (§10.1)', () => {
  it('separates a fresh start from a link that lost half of itself', () => {
    expect(consoleEntryFromUrl('')).toEqual({ kind: 'setup' });
    expect(consoleEntryFromUrl('?')).toEqual({ kind: 'setup' });
    expect(consoleEntryFromUrl('?s=abc')).toEqual({ kind: 'incomplete' });
    expect(consoleEntryFromUrl('?k=key')).toEqual({ kind: 'incomplete' });
    expect(consoleEntryFromUrl('?s=abc&k=key')).toEqual({
      kind: 'session',
      credentials: { sessionId: 'abc', presenterKey: 'key' },
    });
  });

  it('builds both URLs from an origin it is given, never a hardcoded host', () => {
    expect(consoleUrl('https://drill.example.workers.dev', { sessionId: 'abc', presenterKey: 'key' })).toBe(
      'https://drill.example.workers.dev/console?s=abc&k=key',
    );
    expect(participantJoinUrl('https://drill.example.workers.dev', 'QMRT4')).toBe(
      'https://drill.example.workers.dev/join?c=QMRT4',
    );
  });
});
