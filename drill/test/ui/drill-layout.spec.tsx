import { describe, expect, it } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Drill } from '../../src/client/participant/screens/drill/Drill';
import { documents, flag, recordingApi, trioState, type Call } from './helpers';

/**
 * Phase 16 — one page, two layouts (D28, §2.4).
 *
 * jsdom computes no layout and loads no stylesheet, so nothing here can assert that two
 * columns are side by side on a laptop. What it can assert is everything the arrangement
 * is built out of: that both documents are mounted at once, that the width is decided in
 * CSS rather than in JavaScript, and that crossing the breakpoint destroys no state —
 * which is the property a resize could actually break, and the one that would cost a
 * trio its half-typed flag in front of a class.
 */
const noop = () => {};

const server = (initial = [] as ReturnType<typeof flag>[]) => {
  let flags = [...initial];
  const { api } = recordingApi((call: Call) => {
    if (call.path.endsWith('/documents')) return { status: 200, body: documents() };
    if (call.path.endsWith('/flags') && call.method === 'GET') return { status: 200, body: { flags } };
    if (call.path.endsWith('/flags') && call.method === 'POST') {
      const body = call.body as { claim: string; evidence: string; source: 'tap' | 'typed' };
      const created = flag({ id: `f${flags.length + 1}`, ...body });
      flags = [...flags, created];
      return { status: 201, body: { flag: created } };
    }
    if (call.path.endsWith('/coach') && call.method === 'GET') return { status: 200, body: { messages: [] } };
    return { status: 404, body: { error: { code: 'not_found', message: 'no' } } };
  });
  return { api };
};

/**
 * A window resize. jsdom applies no media query, so this changes the width and fires the
 * event a browser would fire — which is precisely the point: if the component reacted to
 * either, it would be doing the width decision in JavaScript, and the tests below would
 * be the ones to notice.
 */
const resizeTo = (width: number): void => {
  act(() => {
    (globalThis as unknown as { innerWidth: number }).innerWidth = width;
    globalThis.dispatchEvent(new Event('resize'));
  });
};

const NARROW = 390;
const WIDE = 1280;

describe('both layouts render from one tree', () => {
  it('mounts the fact sheet and the memo at the same time', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);

    await screen.findByText('AI-Drafted Advisory Memo');

    const columnA = container.querySelector('.drill-col-a') as HTMLElement;
    const columnB = container.querySelector('.drill-col-b') as HTMLElement;

    // The wide layout's requirement: both documents on screen at once, each in its own
    // column, so a trio can compare them without switching.
    expect(within(columnA).getByText('Fact Sheet: Korimako IT Ltd')).toBeTruthy();
    expect(within(columnB).getByText('AI-Drafted Advisory Memo')).toBeTruthy();
    expect(within(columnB).getAllByText(/Headcount has grown 35%/).length).toBeGreaterThan(0);
  });

  it('gives each document its own column, so each scrolls on its own', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    // Two separate scroll containers, not one page scroll — .drill-col carries
    // overflow-y in the wide block of theme.css.
    expect(container.querySelectorAll('.drill-col').length).toBe(3);
    expect(container.querySelector('.drill-col-a')).toBeTruthy();
    expect(container.querySelector('.drill-col-b')).toBeTruthy();
    expect(container.querySelector('.drill-rail')).toBeTruthy();
  });

  it('keeps the catch list and the submit control in the memo column', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    const columnB = container.querySelector('.drill-col-b') as HTMLElement;
    expect(within(columnB).getByText('Catch list')).toBeTruthy();
    expect(within(columnB).getByRole('button', { name: /Submit catch list/ })).toBeTruthy();

    // The coach is the rail's, and only the rail's.
    const rail = container.querySelector('.drill-rail') as HTMLElement;
    expect(within(rail).getByText('Coach')).toBeTruthy();
    expect(within(columnB).queryByText('Coach')).toBeNull();
  });

  it('still renders the tab switcher, for the layout that needs it', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    expect(container.querySelector('.drill-tabs')).toBeTruthy();
    expect(screen.getByLabelText(/Document A/)).toBeTruthy();
    expect(screen.getByLabelText(/Document B/)).toBeTruthy();
    // The narrow layout hides one document from this attribute, in CSS.
    expect((container.querySelector('.drill') as HTMLElement).dataset['tab']).toBe('B');

    fireEvent.click(screen.getByLabelText(/Document A/));
    expect((container.querySelector('.drill') as HTMLElement).dataset['tab']).toBe('A');
  });

  /**
   * The narrow rules are selectors, and a selector that matches nothing fails silently:
   * both documents would simply stack on a phone. This is the half that checks the
   * stylesheet and the DOM agree about the names.
   */
  it('puts the classes on the elements the narrow rules hide', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    const docA = container.querySelector('.drill-doc-a') as HTMLElement;
    const docB = container.querySelector('.drill-doc-b') as HTMLElement;
    expect(docA).toBeTruthy();
    expect(docB).toBeTruthy();

    // Each is inside its own column, and each is the document it claims to be.
    expect(within(docA).getByText('Fact Sheet: Korimako IT Ltd')).toBeTruthy();
    expect(within(docB).getByText('AI-Drafted Advisory Memo')).toBeTruthy();
    expect((container.querySelector('.drill-col-a') as HTMLElement).contains(docA)).toBe(true);
    expect((container.querySelector('.drill-col-b') as HTMLElement).contains(docB)).toBe(true);

    // Hiding a document must not take the catch list or submit with it.
    expect(docB.contains(screen.getByText('Catch list'))).toBe(false);
    expect(docB.contains(screen.getByRole('button', { name: /Submit catch list/ }))).toBe(false);
  });
});

describe('crossing the breakpoint', () => {
  it('keeps an open flag form, with what has been typed into it', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    const evidence = await screen.findByLabelText('Your evidence');
    fireEvent.change(evidence, { target: { value: 'Fact sheet says 20 → 27, which is 35%.' } });

    const before = screen.getByLabelText('Your evidence');
    resizeTo(WIDE);
    resizeTo(NARROW);
    resizeTo(WIDE);

    const after = screen.getByLabelText('Your evidence');
    expect((after as HTMLTextAreaElement).value).toBe('Fact sheet says 20 → 27, which is 35%.');
    expect((screen.getByLabelText('Memo claim') as HTMLTextAreaElement).value).toContain(
      'Headcount has grown 35%',
    );
    // The same node throughout: nothing remounted, so nothing could have been lost.
    expect(after).toBe(before);
  });

  it('keeps saved flags, the marked sentence and the chosen tab', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    fireEvent.click(screen.getByText(/Headcount has grown 35%/));
    fireEvent.click(await screen.findByRole('button', { name: 'Save flag' }));
    await waitFor(() => expect(container.querySelector('[data-flagged="true"]')).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/Document A/));
    resizeTo(WIDE);
    resizeTo(NARROW);

    // The tab survives the round trip, so shrinking a window puts the trio back on the
    // document they were reading rather than on a default.
    expect((container.querySelector('.drill') as HTMLElement).dataset['tab']).toBe('A');
    expect(container.querySelector('[data-flagged="true"]')).toBeTruthy();
    // Both the catch list's count and the submit button read it.
    expect(screen.getAllByText(/1 flag/).length).toBeGreaterThan(0);
  });

  it('keeps the coach conversation', async () => {
    const { api } = server();
    render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('Coach');

    fireEvent.change(screen.getByPlaceholderText('Ask about method, not answers'), {
      target: { value: 'Where do we start?' },
    });
    resizeTo(WIDE);

    expect((screen.getByPlaceholderText('Ask about method, not answers') as HTMLInputElement).value).toBe(
      'Where do we start?',
    );
  });
});

/**
 * The structural half. "Switched on width in CSS" is a claim about where a decision
 * lives, and the only way to hold it is to check that the participant bundle contains no
 * other way of making it.
 */
const CLIENT = resolve(import.meta.dirname, '../../src/client');
const THEME = readFileSync(resolve(CLIENT, 'styles/theme.css'), 'utf8');

describe('the width decides the arrangement, and nothing else does', () => {
  it('makes the decision in a stylesheet, at the stated breakpoint', () => {
    expect(THEME).toContain('@media (min-width: 900px)');

    // Narrow hides one document by the tab; the rule must be outside the wide block, or
    // the wide layout would show one document too.
    const wideBlockStart = THEME.indexOf('@media (min-width: 900px)');
    const narrowRules = THEME.slice(0, wideBlockStart);
    expect(narrowRules).toContain(".drill[data-tab='A'] .drill-doc-b { display: none; }");
    expect(narrowRules).toContain(".drill[data-tab='B'] .drill-doc-a { display: none; }");

    const wideRules = THEME.slice(wideBlockStart);
    expect(wideRules).toContain('grid-template-areas');
    expect(wideRules).toContain('.app-shell-drill .drill-tabs { display: none; }');
    // Each column its own scrollport.
    expect(wideRules).toContain('overflow-y: auto');
  });

  it('reads no width, media query or user agent anywhere in the participant bundle', () => {
    const FILES = [
      'participant/App.tsx',
      'participant/screens/drill/Drill.tsx',
      'participant/screens/drill/CatchList.tsx',
      'participant/screens/drill/Coach.tsx',
      'participant/screens/drill/Documents.tsx',
      'participant/screens/drill/StatusRow.tsx',
      'participant/screens/Chrome.tsx',
    ];

    for (const file of FILES) {
      const source = readFileSync(resolve(CLIENT, file), 'utf8');
      for (const forbidden of ['matchMedia', 'userAgent', 'innerWidth', 'clientWidth', 'ResizeObserver']) {
        expect(source, `${file} reads ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  it('renders one submit control, not one per layout', async () => {
    const { api } = server();
    const { container } = render(<Drill api={api} state={trioState()} onChanged={noop} />);
    await screen.findByText('AI-Drafted Advisory Memo');

    expect(container.querySelectorAll('.drill-submit').length).toBe(1);
    expect(screen.getAllByRole('button', { name: /Submit catch list/ })).toHaveLength(1);
    // Fixed on a phone, sticky to the memo column on a laptop — the same element.
    expect(THEME).toContain('.drill-submit {');
    expect(THEME.slice(THEME.indexOf('@media (min-width: 900px)'))).toContain(
      '.app-shell-drill .drill-submit {',
    );
  });
});
