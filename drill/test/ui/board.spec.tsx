import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { App } from '../../src/client/console/App';
import { ConsoleApi, type PresenterState } from '../../src/client/console/lib/api';

/**
 * §14.4 — the leaderboard on the projected console.
 *
 * The board is the first thing on this bundle that names a group and puts a number beside
 * it. These tests are about the three places that is easy to get wrong in front of a
 * room: a missing report shown as a zero, a failed audit shown as a result, and a draw
 * presented as a win.
 *
 * The payload-level guarantee — that no flag text, claim id or ground truth can reach
 * here at all — is enforced server-side in test/leaderboard.spec.ts. This file is about
 * what the screen does with a payload that is already safe.
 */

interface Call {
  method: string;
  path: string;
  body: unknown;
}

const presenter = (over: Partial<PresenterState> = {}): PresenterState => ({
  joinCode: 'QMRT4',
  phase: 'released',
  round: 2,
  startedAt: null,
  endsAt: null,
  trioNames: ['Table 4'],
  submittedCount: 3,
  expectedTrioCount: 3,
  lateJoinOpen: false,
  ...over,
});

const AGGREGATE = {
  round: 2,
  trioCount: 3,
  reportsCounted: 3,
  bars: [{ errorType: 'arithmetic_error', caughtCount: 2, outOf: 3 }],
  trueClaimFlagCount: 0,
};

const mountWithBoard = (board: unknown, state: PresenterState = presenter()) => {
  const calls: Call[] = [];
  const api = new ConsoleApi({
    fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      calls.push({ method: init?.method ?? 'GET', path, body: undefined });
      const reply = (status: number, body: unknown) =>
        new Response(body === undefined ? '' : JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        });

      if (path.endsWith('/presenter-token')) return reply(200, { presenterToken: 'tok.sig' });
      if (path.endsWith('/presenter')) return reply(200, state);
      if (path.includes('/aggregate')) return reply(200, AGGREGATE);
      if (path.includes('/leaderboard')) {
        return board === null
          ? reply(500, { error: { code: 'forbidden', message: 'no' } })
          : reply(200, board);
      }
      if (path.includes('/comparison')) return reply(403, { error: { code: 'forbidden', message: 'no' } });
      return reply(200, {});
    }) as unknown as typeof fetch,
  });
  render(<App api={api} search="?s=abc123&k=thekey" />);
  return { calls };
};

const openChart = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'What the room caught' }));

const BOTH_ROUNDS = {
  round1Released: true,
  round2Released: true,
  rows: [
    {
      trioName: 'Table 4',
      round1: { score: 3, errorTypes: ['arithmetic_error', 'unsourced_claim'], degraded: false },
      round2: { score: 2, errorTypes: ['arithmetic_error'], degraded: false },
      total: 5,
    },
    {
      trioName: 'Table 1',
      round1: { score: 1, errorTypes: ['arithmetic_error'], degraded: false },
      round2: { score: 1, errorTypes: ['manufactured_causation'], degraded: false },
      total: 2,
    },
  ],
  winners: ['Table 4'],
};

describe('the board after both rounds', () => {
  it('names every group with its two scores and its total', async () => {
    mountWithBoard(BOTH_ROUNDS);
    await openChart();

    expect(await screen.findByText('The board')).toBeTruthy();

    // Read the table rather than the page: '2' is both a round score and a total here,
    // and the thing under test is which number sits in which column.
    const cells = (name: string): string[] =>
      [...(screen.getByText(name).closest('tr') as HTMLElement).querySelectorAll('td')].map(
        (cell) => cell.textContent ?? '',
      );

    expect(cells('Table 4').slice(1)).toEqual(['3', '2', '5']);
    expect(cells('Table 1').slice(1)).toEqual(['1', '1', '2']);
  });

  it('marks the winner and says who takes it', async () => {
    mountWithBoard(BOTH_ROUNDS);
    await openChart();

    await screen.findByText('The board');
    expect(screen.getByText('Winner')).toBeTruthy();
    expect(screen.getByText('Table 4 takes it.')).toBeTruthy();
    expect(document.querySelector('[data-winner="true"]')).toBeTruthy();
  });

  it('names the error types each group caught, in words rather than identifiers', async () => {
    mountWithBoard(BOTH_ROUNDS);
    await openChart();

    await screen.findByText('The board');
    expect(screen.getByText(/Caught: arithmetic error, unsourced claim/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('arithmetic_error');
  });

  it('announces a draw as a draw instead of picking one', async () => {
    mountWithBoard({
      ...BOTH_ROUNDS,
      rows: BOTH_ROUNDS.rows.map((row) => ({ ...row, total: 5 })),
      winners: ['Table 1', 'Table 4'],
    });
    await openChart();

    expect(await screen.findByText("Table 1 and Table 4 are tied — presenter's call.")).toBeTruthy();
  });
});

describe('the board between the rounds', () => {
  it('shows round 1 only, with no total and no winner', async () => {
    mountWithBoard(
      {
        round1Released: true,
        round2Released: false,
        rows: [
          {
            trioName: 'Table 4',
            round1: { score: 3, errorTypes: ['arithmetic_error'], degraded: false },
            round2: null,
            total: null,
          },
        ],
        winners: [],
      },
      presenter({ round: 1 }),
    );
    await openChart();

    await screen.findByText('The board');
    expect(screen.getByText('Totals appear when round 2 is released.')).toBeTruthy();
    expect(screen.queryByText('Total')).toBeNull();
    expect(screen.queryByText('Winner')).toBeNull();
    expect(screen.queryByText(/takes it/)).toBeNull();
  });
});

describe('a score the presenter must not read as a result', () => {
  it('draws an em dash for a round with no report, never a zero', async () => {
    mountWithBoard({
      round1Released: true,
      round2Released: true,
      rows: [
        {
          trioName: 'No report',
          round1: null,
          round2: { score: 1, errorTypes: ['arithmetic_error'], degraded: false },
          total: 1,
        },
      ],
      winners: ['No report'],
    });
    await openChart();

    await screen.findByText('The board');
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    // The em dash is in round 1's cell; the total is still a real number.
    const cells = [...(screen.getByText('No report').closest('tr') as HTMLElement).querySelectorAll('td')];
    expect(cells[1]?.textContent).toBe('—');
    expect(cells[3]?.textContent).toBe('1');
  });

  it('marks a degraded round so a prize is not awarded over a failed audit', async () => {
    mountWithBoard({
      round1Released: true,
      round2Released: true,
      rows: [
        {
          trioName: 'Audit failed',
          round1: { score: 0, errorTypes: [], degraded: true },
          round2: { score: 2, errorTypes: ['arithmetic_error'], degraded: false },
          total: 2,
        },
      ],
      winners: ['Audit failed'],
    });
    await openChart();

    await screen.findByText('The board');
    const marker = document.querySelector('[data-degraded]') as HTMLElement;
    expect(marker).toBeTruthy();
    expect(marker.getAttribute('title')).toMatch(/could not be reached/);
  });

  it('says a group caught nothing rather than leaving the row blank', async () => {
    mountWithBoard({
      round1Released: true,
      round2Released: true,
      rows: [{ trioName: 'Blank', round1: { score: 0, errorTypes: [], degraded: false }, round2: null, total: 0 }],
      winners: ['Blank'],
    });
    await openChart();

    expect(await screen.findByText('Nothing caught')).toBeTruthy();
  });
});

describe('the board failing must not take the chart with it', () => {
  /**
   * The bars are the debrief; the board is the prize. Losing the teaching because the
   * prize failed to load would be the wrong trade, so the board's fetch never routes
   * into the screen's error state.
   */
  it('keeps the bars on screen and says the board is unavailable', async () => {
    mountWithBoard(null);
    await openChart();

    expect(await screen.findByText('arithmetic error')).toBeTruthy();
    expect(screen.getByText('2/3')).toBeTruthy();
    expect(screen.getByText(/The board could not be loaded/)).toBeTruthy();
    expect(screen.queryByText('The board')).toBeNull();
  });

  it('renders an empty board rather than a blank wall when the payload has no rows', async () => {
    mountWithBoard({ round1Released: true, round2Released: false });
    await openChart();

    expect(await screen.findByText('The board')).toBeTruthy();
    expect(screen.getByText('No reports have been released yet.')).toBeTruthy();
    expect(screen.getByText('arithmetic error')).toBeTruthy();
  });
});
