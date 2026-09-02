import { Api, type Flag, type TrioDocuments, type TrioState } from '../../src/client/participant/lib/api';

export const trioState = (over: Partial<TrioState> = {}): TrioState => ({
  trioId: 't1',
  name: 'Table 4',
  resumeCode: 'QK4M',
  phase: 'live',
  round: 1,
  startedAt: 1_000_000,
  endsAt: 1_000_000 + 480_000,
  scenarioId: 'korimako',
  scenarioName: 'Korimako IT Ltd',
  coachRemaining: 4,
  submittedAt: null,
  flagCount: 0,
  submittedCount: 0,
  expectedTrioCount: 3,
  reportsReleasedAt: null,
  ...over,
});

export const flag = (over: Partial<Flag> = {}): Flag => ({
  id: 'f1',
  trioRoundId: 'tr1',
  claim: 'Headcount has grown 35% since 2024',
  evidence: 'The fact sheet says 20 → 27.',
  source: 'tap',
  memoSpan: { para: 0, sentence: 1 },
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

export const documents = (over: Partial<TrioDocuments> = {}): TrioDocuments => ({
  documentA: [
    { type: 'heading', text: 'Fact Sheet: Korimako IT Ltd' },
    { type: 'prose', text: 'The firm employed 20 staff in June 2024 and 27 staff in June 2026.' },
    {
      type: 'table',
      rows: [
        { label: 'Managed support contracts', value: '$1,260,000' },
        { label: 'Hardware resale', value: '$360,000' },
      ],
    },
  ],
  documentB: [
    ['Korimako IT is well positioned.', 'Headcount has grown 35% since 2024'],
    ['Demand signals are equally clear.'],
  ],
  instructions: 'Flag every claim the fact sheet does not support.',
  ...over,
});

export interface Call {
  method: string;
  path: string;
  body: unknown;
}

/**
 * An Api backed by a recorded fetch, so a test can assert exactly which requests a
 * screen made — including that cancelling made none.
 */
export const recordingApi = (
  handler: (call: Call) => { status: number; body: unknown },
): { api: Api; calls: Call[] } => {
  const calls: Call[] = [];
  const api = new Api({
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
