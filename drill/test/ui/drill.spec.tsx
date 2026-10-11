import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Drill } from '../../src/client/participant/screens/drill/Drill';
import { StatusRow } from '../../src/client/participant/screens/drill/StatusRow';
import { documents, flag, recordingApi, trioState, type Call } from './helpers';

const noop = () => {};

/** A handler serving documents and a mutable flag list. */
const server = (initial = [] as ReturnType<typeof flag>[]) => {
  let flags = [...initial];
  const seen: Call[] = [];

  const { api, calls } = recordingApi((call) => {
    seen.push(call);
    if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
    if (call.path.endsWith('/flags') && call.method === 'GET') return { status: 200, body: { flags } };
    if (call.path.endsWith('/flags') && call.method === 'POST') {
      const body = call.body as { claim: string; evidence: string; source: 'tap' | 'typed' };
      const created = flag({ id: `f${flags.length + 1}`, ...body });
      flags = [...flags, created];
      return { status: 201, body: { flag: created } };
    }
    if (call.method === 'PATCH') {
      const body = call.body as { claim?: string; evidence?: string };
      flags = flags.map((existing) =>
        call.path.endsWith(existing.id) ? { ...existing, ...body } : existing,
      );
      return { status: 200, body: { flag: flags[0] } };
    }
    if (call.method === 'DELETE') {
      flags = flags.filter((existing) => !call.path.endsWith(existing.id));
      return { status: 204, body: undefined };
    }
    if (call.path.endsWith('/coach') && call.method === 'GET') return { status: 200, body: { messages: [] } };
    if (call.path.endsWith('/coach')) {
      return {
        status: 200,
        body: { reply: 'What do the raw figures on the fact sheet say?', remaining: 3 },
      };
    }
    if (call.path.endsWith('/submit')) return { status: 200, body: { submittedAt: 1, submittedBy: 'trio' } };
    return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
  });

  return { api, calls, writes: () => seen.filter((call) => call.method !== 'GET') };
};

describe('saving a flag (D10, §10.4)', () => {
  it('saves with a claim and no evidence, and the flag appears in the catch list', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByText(/Headcount has grown 35%/));

    const claim = await screen.findByLabelText('Memo claim');
    expect((claim as HTMLTextAreaElement).value).toContain('Headcount has grown 35%');

    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));

    await waitFor(() => expect(screen.getByText('Evidence: still to add')).toBeTruthy());
    const posted = writes().find((call) => call.method === 'POST');
    expect(posted?.body).toMatchObject({ evidence: '', source: 'tap' });
  });

  it('refuses an empty claim client-side and makes no request', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByRole('button', { name: 'Add flag' }));
    fireEvent.change(await screen.findByLabelText('Memo claim'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));

    expect(await screen.findByText('Add the memo claim you are flagging.')).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it('makes no server call when the form is cancelled', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByRole('button', { name: 'Add flag' }));
    fireEvent.change(await screen.findByLabelText('Memo claim'), { target: { value: 'Something suspicious' } });
    fireEvent.change(screen.getByLabelText('Your evidence'), { target: { value: 'Half a thought' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByLabelText('Memo claim')).toBeNull());
    expect(writes()).toHaveLength(0);
  });
});

describe('a flagged sentence stays marked (departure 2)', () => {
  /**
   * Asserted on structure, not on style strings.
   *
   * This used to compare `flagged.style.background` against `plain.style.background`,
   * which compares the literal text 'var(--color-accent-200)' against ''. That passes
   * whether or not the custom property exists, so it would have gone on passing with the
   * sentence rendering completely unstyled. The glyph is an element: it is in the DOM or
   * it is not, and no amount of broken CSS can fake it.
   */
  it('gives the flagged sentence the glyph and leaves every other sentence alone', async () => {
    const { api } = server([flag({ claim: 'Headcount has grown 35% since 2024' })]);
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(container.querySelector('[data-flagged="true"]')).toBeTruthy());

    const flagged = container.querySelector('[data-flagged="true"]') as HTMLElement;
    const plain = container.querySelector('[data-flagged="false"]') as HTMLElement;

    expect(flagged.textContent).toContain('Headcount has grown 35%');
    expect(plain).toBeTruthy();

    expect(flagged.querySelector('[data-flag-glyph]')).toBeTruthy();
    expect(plain.querySelector('[data-flag-glyph]')).toBeNull();
    // One flag, one glyph: an unflagged sentence reserves no space for one.
    expect(container.querySelectorAll('[data-flag-glyph]')).toHaveLength(1);

    expect(flagged.getAttribute('data-flagged')).toBe('true');
    expect(plain.getAttribute('data-flagged')).toBe('false');
    expect(flagged.getAttribute('aria-pressed')).toBe('true');
    expect(plain.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('tapping an already-flagged sentence (follow-up 1)', () => {
  it('opens the existing flag rather than creating a second', async () => {
    const existing = flag({
      id: 'f1',
      claim: 'the 35% figure looks invented',
      evidence: '20 to 27 is exactly 35%.',
      memoSpan: { para: 0, sentence: 1 },
    });
    const { api, writes } = server([existing]);
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByText(/Headcount has grown 35%/));

    // The form is in edit mode, carrying the flag's own words — not the sentence's.
    expect(await screen.findByText('Edit flag')).toBeTruthy();
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toBe(
      'the 35% figure looks invented',
    );
    expect((screen.getByLabelText('Your evidence') as HTMLTextAreaElement).value).toBe(
      '20 to 27 is exactly 35%.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));
    await waitFor(() => expect(writes().length).toBeGreaterThan(0));
    // A PATCH, never a second POST.
    expect(writes().map((call) => call.method)).toEqual(['PATCH']);
  });

  it('keeps the sentence marked after the claim is reworded', async () => {
    const reworded = flag({
      id: 'f1',
      claim: 'this percentage smells made up',
      memoSpan: { para: 0, sentence: 1 },
    });
    const { api } = server([reworded]);
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(container.querySelector('[data-flagged="true"]')).toBeTruthy());
    expect((container.querySelector('[data-flagged="true"]') as HTMLElement).textContent).toContain(
      'Headcount has grown 35%',
    );
  });

  it('marks nothing for a flag typed by hand', async () => {
    const typed = flag({ id: 'f1', claim: 'Headcount has grown 35% since 2024', source: 'typed', memoSpan: null });
    const { api } = server([typed]);
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(screen.getByText('Catch list')).toBeTruthy());
    expect(container.querySelector('[data-flagged="true"]')).toBeNull();
  });

  it('sends the span when a fresh sentence is tapped', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    fireEvent.click(await screen.findByRole('button', { name: 'Save flag' }));

    await waitFor(() => expect(writes().length).toBeGreaterThan(0));
    expect(writes()[0]?.body).toMatchObject({ source: 'tap', memoSpan: { para: 0, sentence: 1 } });
  });
});

describe('G1 — nothing about the answers reaches the device', () => {
  it('renders the documents with no claim data anywhere in the DOM', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    const text = container.innerHTML;

    for (const forbidden of [
      'groundTruth',
      'errorType',
      'claims',
      'memoSpan',
      'matchHints',
      'arithmetic_error',
      'manufactured_causation',
      'unsourced_claim',
      'evidence_inflation',
      'temporal_misplacement',
      'ERROR',
    ]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
  });

  it('renders Document A prose and tables, and makes neither tappable', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByLabelText(/Document A/));

    expect(await screen.findByText('Fact Sheet: Korimako IT Ltd')).toBeTruthy();
    expect(screen.getByText('Managed support contracts')).toBeTruthy();
    expect(screen.getByText('$1,260,000')).toBeTruthy();

    // Scoped to Document A's own column. This used to query the whole page, which was
    // the same thing while only one document was mounted at a time; since D28 both are
    // always in the DOM and the narrow layout hides one in CSS, so a page-wide query
    // finds the memo's sentences too. The claim under test is unchanged: nothing the
    // fact sheet renders is tappable.
    const columnA = container.querySelector('.drill-col-a') as HTMLElement;
    expect(within(columnA).getByText('Fact Sheet: Korimako IT Ltd')).toBeTruthy();
    expect(columnA.querySelectorAll('[data-flagged]')).toHaveLength(0);
  });

  it('keeps the catch list and coach visible on the fact sheet tab (departure 1)', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');
    fireEvent.click(screen.getByLabelText(/Document A/));

    expect(await screen.findByText('Catch list')).toBeTruthy();
    expect(screen.getByText('Coach')).toBeTruthy();
  });
});

describe('the coach panel (§13)', () => {
  it('shows the trio\'s question and the coach\'s reply', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('Coach');
    fireEvent.change(screen.getByPlaceholderText('Ask about method, not answers'), {
      target: { value: 'How do we check the revenue total?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('What do the raw figures on the fact sheet say?')).toBeTruthy();
    expect(screen.getByText('How do we check the revenue total?')).toBeTruthy();
    // The budget is the server's; nothing decremented it here.
    expect(screen.queryByText(/Coach budget spent/)).toBeNull();
  });

  it('reports a 503 as free, and adds §13.4\'s second sentence at three failures', async () => {
    const failing = (consecutiveFailures: number) =>
      recordingApi((call) => {
        if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
        if (call.path.endsWith('/flags')) return { status: 200, body: { flags: [] } };
        if (call.path.endsWith('/coach') && call.method === 'GET') return { status: 200, body: { messages: [] } };
        if (call.path.endsWith('/coach')) {
          return {
            status: 503,
            body: {
              error: { code: 'coach_unavailable', message: "The coach didn't answer that one.", consecutiveFailures },
            },
          };
        }
        return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
      });

    const first = failing(1);
    const { unmount } = render(<Drill api={first.api} state={trioState()} onChanged={noop} />);
    await screen.findByText('Coach');
    fireEvent.change(screen.getByPlaceholderText('Ask about method, not answers'), { target: { value: 'Anything' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const note = await screen.findByText(/didn't answer that one/);
    expect(note.textContent).toContain("it hasn't cost you a message. Try again.");
    expect(note.textContent).not.toContain('carry on without it');
    unmount();

    const third = failing(3);
    render(<Drill api={third.api} state={trioState()} onChanged={noop} />);
    await screen.findByText('Coach');
    fireEvent.change(screen.getByPlaceholderText('Ask about method, not answers'), { target: { value: 'Anything' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const persistent = await screen.findByText(/carry on without it/);
    expect(persistent.textContent).toContain('the checking is yours either way.');
  });

  it('restores the conversation the round already has', async () => {
    const { api } = recordingApi((call) => {
      if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
      if (call.path.endsWith('/flags')) return { status: 200, body: { flags: [] } };
      if (call.path.endsWith('/coach') && call.method === 'GET') {
        return {
          status: 200,
          body: {
            messages: [
              { id: 'm1', role: 'trio', body: 'Where should we start?', failed: false, createdAt: 1 },
              { id: 'm2', role: 'coach', body: 'One claim at a time.', failed: false, createdAt: 2 },
            ],
          },
        };
      }
      return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
    });

    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    expect(await screen.findByText('Where should we start?')).toBeTruthy();
    expect(screen.getByText('One claim at a time.')).toBeTruthy();
  });
});

describe('submitting', () => {
  /**
   * §10.4, revised. A blank flag used to disable Submit on the device and earn a 422
   * from the server. Both are gone: the group is told what the blank flag will cost and
   * is left to decide, because it is the one that can see the clock.
   */
  it('warns about a blank flag and lets the group submit anyway', async () => {
    const incomplete = flag({ id: 'f9', claim: 'Still to justify', evidence: '' });
    let submitted = false;
    const { api } = recordingApi((call) => {
      if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
      if (call.path.endsWith('/flags')) return { status: 200, body: { flags: [incomplete] } };
      if (call.path.endsWith('/submit')) {
        submitted = true;
        return { status: 200, body: { submittedAt: 1, submittedBy: 'trio' } };
      }
      return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
    });

    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('Still to justify');

    fireEvent.click(screen.getByRole('button', { name: /Submit catch list/ }));
    const dialog = await screen.findByRole('dialog');

    const submitButton = within(dialog).getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(submitButton.disabled).toBe(false);
    expect(within(dialog).getByText(/One flag has no evidence and will score nothing/)).toBeTruthy();
    expect(within(dialog).getByText(/will not count against you/)).toBeTruthy();

    // The row is marked while the group decides, rather than after a refusal.
    expect(container.querySelector('[data-flag-id="f9"]')?.getAttribute('data-highlighted')).toBe('true');

    fireEvent.click(submitButton);
    await waitFor(() => expect(submitted).toBe(true));
  });

  /**
   * The marks used to come from the server naming flags in a 422. They now come from
   * what the device already knows, so this asserts the device marks the right rows and
   * leaves the rest alone.
   */
  it('marks only the flags that have no evidence', async () => {
    const complete = flag({ id: 'f7', claim: 'Revenue total', evidence: 'Cited on the fact sheet.' });
    const blank = flag({ id: 'f8', claim: 'Headcount', evidence: '' });
    const { api } = recordingApi((call) => {
      if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
      if (call.path.endsWith('/flags')) return { status: 200, body: { flags: [complete, blank] } };
      if (call.path.endsWith('/submit')) return { status: 200, body: { submittedAt: 1, submittedBy: 'trio' } };
      return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
    });

    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('Revenue total');

    // Nothing is marked until the group is actually deciding.
    expect(container.querySelector('[data-flag-id="f8"]')?.getAttribute('data-highlighted')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: /Submit catch list/ }));
    await screen.findByRole('dialog');

    expect(container.querySelector('[data-flag-id="f8"]')?.getAttribute('data-highlighted')).toBe('true');
    expect(container.querySelector('[data-flag-id="f7"]')?.getAttribute('data-highlighted')).toBe('false');
  });
});

describe('the countdown (G5, D11)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('derives from endsAt and survives a simulated sleep', () => {
    const startedAt = 1_000_000;
    const endsAt = startedAt + 480_000;
    vi.setSystemTime(startedAt);

    render(<StatusRow startedAt={startedAt} endsAt={endsAt} coachRemaining={4} />);
    expect(screen.getByText('8:00')).toBeTruthy();

    // The device sleeps for three minutes: no ticks fire, then the clock jumps.
    vi.setSystemTime(startedAt + 180_000);
    act(() => void vi.advanceTimersByTime(250));
    expect(screen.getByText('5:00')).toBeTruthy();
  });

  it('takes the urgent treatment inside the last fifth of the round', () => {
    const startedAt = 1_000_000;
    const endsAt = startedAt + 480_000;
    vi.setSystemTime(startedAt + 300_000);

    const { container } = render(<StatusRow startedAt={startedAt} endsAt={endsAt} coachRemaining={4} />);
    expect(container.querySelector('[data-urgent="true"]')).toBeNull();

    vi.setSystemTime(endsAt - 90_000);
    act(() => void vi.advanceTimersByTime(250));
    expect(container.querySelector('[data-urgent="true"]')).toBeTruthy();
  });

  it('shows the budget the server sent, not the prototype\'s 7', () => {
    vi.setSystemTime(1_000_000);
    render(<StatusRow startedAt={1_000_000} endsAt={1_360_000} coachRemaining={3} />);
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.queryByText('7')).toBeNull();
  });
});
