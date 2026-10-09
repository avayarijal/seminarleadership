import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Drill } from '../../src/client/participant/screens/drill/Drill';
import { documents, flag, recordingApi, trioState, type Call } from './helpers';

/**
 * The flag sheet — the form lifted out of the catch list and pinned (§12: /drill's local
 * state is an unsaved flag form and the tapped sentence, and neither belongs to a tab).
 *
 * jsdom loads no stylesheet, so nothing here can assert that the sheet is at the foot of a
 * phone or at the head of the memo column on a laptop. What it can assert is the property
 * the arrangement exists to protect and the one a refactor could silently destroy: that
 * the sheet survives everything a trio does inside a round, and closes for exactly two
 * things.
 */
const noop = () => {};

const server = (initial = [] as ReturnType<typeof flag>[]) => {
  let flags = [...initial];
  const seen: Call[] = [];

  const { api } = recordingApi((call) => {
    seen.push(call);
    if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
    if (call.path.endsWith('/flags') && call.method === 'GET') return { status: 200, body: { flags } };
    if (call.path.endsWith('/flags') && call.method === 'POST') {
      const body = call.body as { claim: string; evidence: string; source: 'tap' | 'typed' };
      const created = flag({ id: `f${flags.length + 1}`, ...body });
      flags = [...flags, created];
      return { status: 201, body: { flag: created } };
    }
    if (call.method === 'PATCH') return { status: 200, body: { flag: flags[0] } };
    if (call.path.endsWith('/coach') && call.method === 'GET') return { status: 200, body: { messages: [] } };
    return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
  });

  return { api, writes: () => seen.filter((call) => call.method !== 'GET') };
};

const sheet = () => screen.queryByRole('region', { name: 'Flag' });
const openSheet = async () => {
  await waitFor(() => expect(sheet()).toBeTruthy());
  return sheet() as HTMLElement;
};

/* ------------------------------------------------------------------------ */

describe('the sheet persists until it is answered', () => {
  /**
   * The sequence the sheet exists for, and the reason it cannot dismiss on an outside
   * interaction. On a phone the fact sheet is on the other tab, so the trio MUST leave
   * Document B to find the evidence the flag needs — and a sheet that closed on a tab
   * switch would throw away the claim on the way to justifying it.
   */
  it('survives a tab switch to the fact sheet and back, and saves what was typed there', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    // 1. Open it from Document B.
    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    await openSheet();

    // 2. Switch to Document A to find the evidence. The sheet stays.
    fireEvent.click(screen.getByLabelText(/Document A/));
    expect(sheet()).toBeTruthy();
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toContain(
      'Headcount has grown 35%',
    );

    // 3. Type the evidence while the fact sheet is the visible document.
    fireEvent.change(screen.getByLabelText('Your evidence'), {
      target: { value: 'Fact sheet: 20 staff in 2024, 27 in 2026.' },
    });

    // 4. Switch back. Still there, still holding both fields.
    fireEvent.click(screen.getByLabelText(/Document B/));
    expect(sheet()).toBeTruthy();
    expect((screen.getByLabelText('Your evidence') as HTMLTextAreaElement).value).toBe(
      'Fact sheet: 20 staff in 2024, 27 in 2026.',
    );

    // 5. Save.
    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));
    await waitFor(() => expect(sheet()).toBeNull());

    expect(writes()[0]?.body).toMatchObject({
      claim: 'Headcount has grown 35% since 2024',
      evidence: 'Fact sheet: 20 staff in 2024, 27 in 2026.',
      source: 'tap',
      memoSpan: { para: 0, sentence: 1 },
    });
  });

  it('closes on save', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    await openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));

    await waitFor(() => expect(sheet()).toBeNull());
  });

  it('closes on cancel, and cancelling sends nothing', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    await openSheet();
    fireEvent.change(screen.getByLabelText('Your evidence'), { target: { value: 'discard me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(sheet()).toBeNull());
    expect(writes()).toHaveLength(0);
  });

  it('does not close on a tap outside it', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    await openSheet();

    // The memo, the catch list, the page body — none of them dismiss it.
    fireEvent.click(screen.getByText(/Demand signals are equally clear/));
    fireEvent.click(screen.getByText('Catch list'));
    fireEvent.click(container.querySelector('.drill') as HTMLElement);
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);

    expect(sheet()).toBeTruthy();
  });

  /** A sheet has no backdrop: a modal one would block the memo it is asking about. */
  it('renders no backdrop over the documents', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    await openSheet();

    expect(container.querySelector('.dialog-backdrop')).toBeNull();
    expect((sheet() as HTMLElement).getAttribute('aria-modal')).toBeNull();
  });

  it('closes when the round changes underneath it', async () => {
    const { api } = server();
    const { rerender } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    await openSheet();

    rerender(<Drill api={api} state={trioState({ round: 2 })} onChanged={noop} />);
    await waitFor(() => expect(sheet()).toBeNull());
  });
});

/* ------------------------------------------------------------------------ */

describe('the four ways into the sheet', () => {
  it('tapping an unflagged sentence opens a new flag with the claim and span set', async () => {
    const { api, writes } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Demand signals are equally clear/));
    const panel = await openSheet();

    expect(within(panel).getByText('Add flag')).toBeTruthy();
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toBe(
      'Demand signals are equally clear.',
    );
    // Queried as the quote element, not by text: on a fresh tap the claim field holds the
    // same sentence, so a text query would match both.
    expect((panel.querySelector('[data-flag-sheet-quote]') as HTMLElement).textContent).toBe(
      'Demand signals are equally clear.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));
    await waitFor(() => expect(writes().length).toBeGreaterThan(0));
    expect(writes()[0]?.body).toMatchObject({ source: 'tap', memoSpan: { para: 1, sentence: 0 } });
  });

  it('tapping a flagged sentence opens that flag for editing, not a second one', async () => {
    const existing = flag({
      id: 'f1',
      claim: 'the 35% figure looks invented',
      evidence: '20 to 27 is exactly 35%.',
      memoSpan: { para: 0, sentence: 1 },
    });
    const { api } = server([existing]);
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(screen.getByText('1 flag')).toBeTruthy());

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    const panel = await openSheet();

    expect(within(panel).getByText('Edit flag')).toBeTruthy();
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toBe(
      'the 35% figure looks invented',
    );
    expect((screen.getByLabelText('Your evidence') as HTMLTextAreaElement).value).toBe(
      '20 to 27 is exactly 35%.',
    );
  });

  it('the catch list Edit control opens that flag in the sheet', async () => {
    const existing = flag({ id: 'f1', claim: 'the $2.7m total', evidence: 'Adds to 2,460,000.' });
    const { api } = server([existing]);
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(screen.getByText('1 flag')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const panel = await openSheet();

    expect(within(panel).getByText('Edit flag')).toBeTruthy();
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toBe('the $2.7m total');
  });

  it('the catch list Add flag control opens an empty typed flag with the by-hand note', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByRole('button', { name: 'Add flag' }));
    const panel = await openSheet();

    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toBe('');
    // No span, so no sentence to quote — the rule is stated instead.
    expect(panel.querySelector('[data-flag-sheet-quote]')).toBeNull();
    expect(panel.querySelector('[data-flag-sheet-typed-note]')).toBeTruthy();
    expect(within(panel).getByText(/isn't marked on the memo/)).toBeTruthy();
  });
});

/* ------------------------------------------------------------------------ */

describe('the quoted sentence', () => {
  /**
   * The context slot holds the MEMO's words, not the trio's. A trio that rewords its claim
   * into its own language must still be able to see what it was looking at — that is the
   * whole reason the quote is resolved from the span rather than read off draft.claim.
   */
  it('quotes the memo sentence even after the claim has been reworded', async () => {
    const reworded = flag({
      id: 'f1',
      claim: 'this percentage smells made up',
      memoSpan: { para: 0, sentence: 1 },
    });
    const { api } = server([reworded]);
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(screen.getByText('1 flag')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const panel = await openSheet();

    const quote = panel.querySelector('[data-flag-sheet-quote]') as HTMLElement;
    expect(quote.textContent).toBe('Headcount has grown 35% since 2024');
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toBe(
      'this percentage smells made up',
    );
  });

  it('keeps the quote visible while the fact sheet is the document on screen', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    const panel = await openSheet();

    fireEvent.click(screen.getByLabelText(/Document A/));
    const quote = panel.querySelector('[data-flag-sheet-quote]') as HTMLElement;
    expect(quote.textContent).toBe('Headcount has grown 35% since 2024');
  });
});

/* ------------------------------------------------------------------------ */

describe('the catch list no longer writes', () => {
  it('renders no form of its own', async () => {
    const existing = flag({ id: 'f1' });
    const { api } = server([existing]);
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(screen.getByText('1 flag')).toBeTruthy());

    expect(container.querySelector('.catch-form')).toBeNull();
    expect(screen.queryByLabelText('Memo claim')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save flag' })).toBeNull();
  });

  it('still deletes without a confirmation step', async () => {
    const existing = flag({ id: 'f1' });
    const { api, writes } = server([existing]);
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');
    await waitFor(() => expect(screen.getByText('1 flag')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(writes().length).toBeGreaterThan(0));
    expect(writes()[0]?.method).toBe('DELETE');
  });
});
