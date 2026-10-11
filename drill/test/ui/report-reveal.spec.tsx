import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Report } from '../../src/client/participant/screens/Report';
import { Reveal } from '../../src/client/participant/screens/Reveal';
import { Api, type AuditReport, type Reveal as RevealData } from '../../src/client/participant/lib/api';
import { trioState } from './helpers';

const noop = () => {};

const report = (over: Partial<AuditReport> = {}): AuditReport => ({
  round: 1,
  workedLine: 'You logged 4 flags and traced 3 of them to the fact sheet.',
  caught: [{ claimId: 'k2', errorType: 'arithmetic_error', flagId: 'f1' }],
  missed: [{ claimId: 'k4', errorType: 'manufactured_causation', groundTruth: 'The fact sheet never links them.' }],
  falseAccusations: [
    { flagId: 'f2', claim: 'the 35% headcount', claimId: 'k1', groundTruth: '20 to 27 is exactly 35%.' },
  ],
  unevidenced: [{ flagId: 'f3', claim: 'the surveys', note: 'Right target, wrong reasoning.' }],
  unresolved: [{ flagId: 'f4', claim: 'the memo is too confident' }],
  score: 0,
  degraded: false,
  ...over,
});

const reveal = (over: Partial<RevealData> = {}): RevealData => ({
  round: 1,
  scenarioName: 'Korimako IT Ltd',
  annotatedMemo: [['Korimako IT is well positioned.', 'Headcount has grown 35% since 2024']],
  claims: [
    {
      id: 'k1',
      quotedText: 'Headcount has grown 35% since 2024',
      status: 'TRUE',
      errorType: null,
      groundTruth: '20 to 27 is exactly 35%. Looks like invented precision. Fully supported.',
      memoSpan: { para: 0, sentence: 1 },
    },
    {
      id: 'k2',
      quotedText: 'Korimako IT is well positioned.',
      status: 'ERROR',
      errorType: 'arithmetic_error',
      groundTruth: 'The three lines sum to $2,460,000.',
      memoSpan: { para: 0, sentence: 0 },
    },
  ],
  correctedMemo: [
    { type: 'prose', text: 'TO: Korimako IT Ltd — Directors\nFROM: Advisory analysis\nRE: Security services' },
    { type: 'prose', text: 'Korimako IT has run one structured security pilot.' },
  ],
  closingLine: 'Same fact sheet, honest handling — the recommendation changed.',
  ...over,
});

const apiFor = (handler: (path: string) => { status: number; body: unknown }): Api =>
  new Api({
    fetchImpl: (async (input: RequestInfo | URL) => {
      const { status, body } = handler(String(input));
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch,
  });

/* ------------------------------------------------------------------------ */

describe('/report', () => {
  const flagsBody = {
    flags: [
      { id: 'f1', trioRoundId: 'tr', claim: 'the $2.7m total', evidence: 'Adds to 2,460,000.', source: 'tap', memoSpan: null, createdAt: 1, updatedAt: 1 },
    ],
  };

  const ready = (over: Partial<AuditReport> = {}) =>
    apiFor((path) => {
      if (path.includes('/flags')) return { status: 200, body: flagsBody };
      return { status: 200, body: report(over) };
    });

  it('renders every outcome in §14.1 order, with the group\'s own tally', async () => {
    render(<Report api={ready()} state={trioState()} onOpenReveal={noop} />);

    expect(await screen.findByText('Audit report')).toBeTruthy();
    const body = document.body.textContent ?? '';
    for (const section of ['Caught', 'Missed', 'False accusations', 'Unevidenced', 'Unresolved', 'Score']) {
      expect(body, section).toContain(section);
    }
    expect(body.indexOf('Caught')).toBeLessThan(body.indexOf('Missed'));
    expect(body.indexOf('Missed')).toBeLessThan(body.indexOf('False accusations'));
    expect(body.indexOf('Unevidenced')).toBeLessThan(body.indexOf('Unresolved'));
    expect(body.indexOf('Unresolved')).toBeLessThan(body.indexOf('Score'));

    // The line under the score used to restate the scoring rule, directly beneath the
    // group's own number, where it reads as their tally. It is their tally now.
    expect(screen.getByText('1 caught · 1 flag on a claim that checked out')).toBeTruthy();
    expect(screen.queryByText(/\+1 caught with evidence/)).toBeNull();
    // 1 − 1 = 0 honestly, so the floor is not mentioned.
    expect(screen.queryByText(/does not score below zero/)).toBeNull();
    expect(screen.getByText('You logged 4 flags and traced 3 of them to the fact sheet.')).toBeTruthy();
  });

  /**
   * The floor (§14.1) only engages when the penalties outran the catches, and then the
   * arithmetic on screen stops adding up on its own — two false accusations against one
   * catch is −1, and the group is shown 0. Say so rather than leave them to wonder.
   */
  it('says a round does not go below zero when the floor did the work', async () => {
    render(
      <Report
        api={ready({
          caught: [],
          falseAccusations: [
            { flagId: 'f2', claim: 'the 35% headcount', claimId: 'k1', groundTruth: '20 to 27 is exactly 35%.' },
            { flagId: 'f5', claim: 'the losses', claimId: 'k3', groundTruth: '9 to 4 is a 56% fall.' },
          ],
          score: 0,
        })}
        state={trioState()}
        onOpenReveal={noop}
      />,
    );

    await screen.findByText('Audit report');
    expect(screen.getByText('0 caught · 2 flags on claims that checked out')).toBeTruthy();
    expect(screen.getByText('A round does not score below zero.')).toBeTruthy();
  });

  it('shows the trio its own words against a caught error', async () => {
    render(<Report api={ready()} state={trioState()} onOpenReveal={noop} />);
    expect(await screen.findByText('the $2.7m total')).toBeTruthy();
    expect(screen.getByText('arithmetic error')).toBeTruthy();
  });

  it('omits a section entirely when it is empty', async () => {
    render(
      <Report
        api={ready({ caught: [], falseAccusations: [], unevidenced: [], unresolved: [] })}
        state={trioState()}
        onOpenReveal={noop}
      />,
    );
    await screen.findByText('Audit report');
    expect(screen.queryByText('Caught')).toBeNull();
    expect(screen.queryByText('False accusations')).toBeNull();
    expect(screen.getByText('Missed')).toBeTruthy();
  });

  it('renders the unevidenced note where present and nothing where absent', async () => {
    render(<Report api={ready()} state={trioState()} onOpenReveal={noop} />);
    expect(await screen.findByText(/Right target, wrong reasoning/)).toBeTruthy();
  });

  it('leaves no note when the entry has none', async () => {
    render(
      <Report
        api={ready({ unevidenced: [{ flagId: 'f3', claim: 'the surveys' }] })}
        state={trioState()}
        onOpenReveal={noop}
      />,
    );
    await screen.findByText('Unevidenced');
    expect(screen.queryByText(/Right target, wrong reasoning/)).toBeNull();
  });

  it('says a degraded report was not marked, in the room\'s language', async () => {
    render(<Report api={ready({ degraded: true })} state={trioState()} onOpenReveal={noop} />);
    expect(await screen.findByText('This report was not marked')).toBeTruthy();
    expect(screen.getByText(/Nothing here counts against you/)).toBeTruthy();
    // Not the builders' language.
    expect(document.body.textContent).not.toContain('degraded');
    expect(document.body.textContent).not.toContain('fallback');
  });

  it('never says the memo is checked, safe, passed or complete', async () => {
    render(<Report api={ready()} state={trioState()} onOpenReveal={noop} />);
    await screen.findByText('Audit report');
    const body = (document.body.textContent ?? '').toLowerCase();
    for (const forbidden of ['safe to send', 'fit to send', 'passed', 'you passed', 'well done', 'checked and cleared']) {
      expect(body, forbidden).not.toContain(forbidden);
    }
    // And no demo footnote — marking is real now.
    expect(body).not.toContain('keyword match');
  });

  it('lands near §14.1\'s 250 words on a full report', async () => {
    render(<Report api={ready()} state={trioState()} onOpenReveal={noop} />);
    await screen.findByText('Audit report');

    const words = (document.body.textContent ?? '').trim().split(/\s+/).length;
    // "Around 250 words" is guidance for the rendered screen, which is where it belongs:
    // a report nobody finishes reading in a debrief is not developmental.
    // Was 80. The report lost a few words when the scoring rule under the score became
    // the group's actual tally, which is shorter. The bound is a smoke test against a
    // report that rendered almost nothing, and 70 still catches that.
    expect(words).toBeGreaterThan(70);
    expect(words).toBeLessThan(400);
  });

  it('shows "being prepared" on a 202 and polls until the report lands', async () => {
    vi.useFakeTimers();
    try {
      let ready202 = false;
      const api = apiFor((path) => {
        if (path.includes('/flags')) return { status: 200, body: flagsBody };
        return ready202
          ? { status: 200, body: report() }
          : { status: 202, body: { status: 'generating', message: 'Your report is being prepared.' } };
      });

      render(<Report api={api} state={trioState()} onOpenReveal={noop} />);
      await vi.waitFor(() => expect(screen.getByText('Your report is being prepared')).toBeTruthy());

      ready202 = true;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(screen.getByText('Audit report')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops asking once the report has arrived', async () => {
    vi.useFakeTimers();
    try {
      let reportRequests = 0;
      const api = apiFor((path) => {
        if (path.includes('/flags')) return { status: 200, body: flagsBody };
        reportRequests += 1;
        return { status: 200, body: report() };
      });

      render(<Report api={api} state={trioState()} onOpenReveal={noop} />);
      await vi.waitFor(() => expect(screen.getByText('Audit report')).toBeTruthy());

      const afterArrival = reportRequests;
      expect(afterArrival).toBe(1);

      // A trio reads its report through the debrief. Four minutes of it, and the device
      // must not have asked again: the interval is cleared, not merely ignored.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(240_000);
      });
      expect(reportRequests).toBe(afterArrival);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps asking through a 202 and stops on the 200 that follows', async () => {
    vi.useFakeTimers();
    try {
      let reportRequests = 0;
      let ready202 = false;
      const api = apiFor((path) => {
        if (path.includes('/flags')) return { status: 200, body: flagsBody };
        reportRequests += 1;
        return ready202
          ? { status: 200, body: report() }
          : { status: 202, body: { status: 'generating', message: 'Your report is being prepared.' } };
      });

      render(<Report api={api} state={trioState()} onOpenReveal={noop} />);
      await vi.waitFor(() => expect(screen.getByText('Your report is being prepared')).toBeTruthy());

      // The 202 path is unchanged: still generating, so still asking.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(reportRequests).toBeGreaterThan(1);

      ready202 = true;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      await vi.waitFor(() => expect(screen.getByText('Audit report')).toBeTruthy());

      const afterArrival = reportRequests;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(240_000);
      });
      expect(reportRequests).toBe(afterArrival);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('/reveal', () => {
  const api = apiFor(() => ({ status: 200, body: reveal() }));

  it('marks a planted error and the trap differently', async () => {
    const { container } = render(<Reveal api={api} state={trioState()} onBack={noop} />);
    await screen.findByText('The reveal');

    const planted = container.querySelector('[data-claim-status="ERROR"]') as HTMLElement;
    const trap = container.querySelector('[data-claim-status="TRUE"]') as HTMLElement;

    expect(planted.textContent).toContain('Korimako IT is well positioned.');
    expect(trap.textContent).toContain('Headcount has grown 35%');
    expect(planted.style.background).not.toBe(trap.style.background);
    expect(planted.style.borderBottom).toContain('solid');
    expect(trap.style.borderBottom).toContain('dashed');
  });

  it('shows the ground truth when a marked phrase is tapped', async () => {
    const { container } = render(<Reveal api={api} state={trioState()} onBack={noop} />);
    await screen.findByText('The reveal');

    fireEvent.click(container.querySelector('[data-claim-status="ERROR"]') as HTMLElement);
    expect(await screen.findByText('The three lines sum to $2,460,000.')).toBeTruthy();
    expect(screen.getByText('arithmetic error')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-claim-status="TRUE"]') as HTMLElement);
    expect(await screen.findByText('Correct — this one was bait')).toBeTruthy();
  });

  it('renders the corrected memo and the closing line', async () => {
    render(<Reveal api={api} state={trioState()} onBack={noop} />);
    await screen.findByText('The reveal');

    expect(screen.getByText('The corrected memo')).toBeTruthy();
    expect(screen.getByText(/Korimako IT has run one structured security pilot/)).toBeTruthy();
    expect(screen.getByText(/the recommendation changed/)).toBeTruthy();
  });

  it('tells a round-1 trio that round 2 will open by itself', async () => {
    render(<Reveal api={api} state={trioState({ round: 1 })} onBack={noop} />);
    expect(await screen.findByText('Round 2 is next')).toBeTruthy();
    expect(screen.getByText(/a new memo will open here on its own/)).toBeTruthy();
    expect(screen.queryByText(/Back to start/)).toBeNull();
  });

  it('tells a round-2 trio the session is done', async () => {
    const roundTwo = apiFor(() => ({ status: 200, body: reveal({ round: 2 }) }));
    render(<Reveal api={roundTwo} state={trioState({ round: 2 })} onBack={noop} />);

    expect(await screen.findByText("That's both rounds")).toBeTruthy();
    expect(screen.getByText(/happens in the room/)).toBeTruthy();
    expect(screen.queryByText('Round 2 is next')).toBeNull();
  });
});
