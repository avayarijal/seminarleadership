/**
 * The participant's view of the §10 API.
 *
 * Every call returns typed data or throws an ApiError carrying the server's
 * {error: {code, message}} — never a bare string, so a screen can branch on the code
 * and still show the server's wording, which is written for the person reading it.
 */

export interface ApiErrorBody {
  code: string;
  message: string;
  flagIds?: string[];
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly flagIds: string[] | undefined;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.code = body.code;
    this.status = status;
    this.flagIds = body.flagIds;
  }
}

/** The network itself failed — no response, so no server code to report. */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super('Could not reach the server.');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

/* -- response shapes (§10.2, §10.3) --------------------------------------- */

export interface SessionByCode {
  sessionId: string;
  phase: string;
  round: number;
}

export interface EnrolledTrio {
  trioId: string;
  trioToken: string;
  resumeCode: string;
}

export interface ResumedTrio {
  trioId: string;
  trioToken: string;
}

export interface TrioState {
  trioId: string;
  name: string;
  resumeCode: string;
  phase: 'lobby' | 'live' | 'auditing' | 'released';
  round: 1 | 2;
  startedAt: number | null;
  endsAt: number | null;
  scenarioId: string | null;
  scenarioName: string | null;
  coachRemaining: number | null;
  submittedAt: number | null;
  flagCount: number;
  submittedCount: number;
  expectedTrioCount: number;
  reportsReleasedAt: number | null;
}

/* -- documents (§10.3, §8.1) ---------------------------------------------- */

export interface TableRow {
  label: string;
  value: string;
}

export type Block =
  | { type: 'heading'; text: string }
  | { type: 'prose'; text: string }
  | { type: 'table'; caption?: string; rows: TableRow[] };

/** One paragraph, already split into taggable sentences by the server. */
export type Paragraph = string[];

/**
 * Everything the device knows about the round's content. There is deliberately no
 * claims array, no error count and no error type here — the server does not send them
 * and the client has nowhere to put them (G1).
 */
export interface TrioDocuments {
  documentA: Block[];
  documentB: Paragraph[];
  instructions: string;
}

/* -- flags ----------------------------------------------------------------- */

export type FlagSource = 'tap' | 'typed';

/** Where in Document B a flag was tapped. Null when it was typed by hand. */
export interface MemoSpan {
  para: number;
  sentence: number;
}

export interface Flag {
  id: string;
  trioRoundId: string;
  claim: string;
  evidence: string;
  source: FlagSource;
  /**
   * Set at creation, never changed by an edit. It is what keeps a sentence marked
   * after a trio rewords its claim — a client convenience, not marking data.
   */
  memoSpan: MemoSpan | null;
  createdAt: number;
  updatedAt: number;
}

export interface SubmitResult {
  submittedAt: number;
  submittedBy: 'trio';
}

export interface CoachReply {
  reply: string;
  remaining: number;
}

/* -- client ---------------------------------------------------------------- */

export interface ApiOptions {
  /** Injected in tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Base URL, for tests. Same origin in the browser. */
  baseUrl?: string;
}

export class Api {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private token: string | null = null;

  constructor(options: ApiOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.baseUrl = options.baseUrl ?? '';
  }

  /** The trio token, attached as a bearer to everything that needs one. */
  setToken(token: string | null): void {
    this.token = token;
  }

  private async request<T>(method: string, path: string, body?: unknown, authenticated = true): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (authenticated && this.token) headers['authorization'] = `Bearer ${this.token}`;

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (caught) {
      throw new NetworkError(caught);
    }

    if (response.status === 204) return undefined as T;

    const text = await response.text();
    let parsed: unknown = undefined;
    if (text !== '') {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
    }

    if (!response.ok) {
      const envelope = parsed as { error?: ApiErrorBody } | undefined;
      throw new ApiError(
        response.status,
        envelope?.error ?? { code: 'unexpected', message: 'Something went wrong. Try again.' },
      );
    }

    return parsed as T;
  }

  /** §10.2 — no token; this is how a device finds the session behind a join code. */
  sessionByCode(joinCode: string): Promise<SessionByCode> {
    return this.request('GET', `/sessions/by-code/${encodeURIComponent(joinCode)}`, undefined, false);
  }

  /** §10.2 — no token; a trio has none until it enrols. */
  enrol(sessionId: string, name: string): Promise<EnrolledTrio> {
    return this.request('POST', `/sessions/${sessionId}/trios`, { name }, false);
  }

  /** §10.2 — no token; the resume code IS the credential (D6). */
  resume(sessionId: string, resumeCode: string): Promise<ResumedTrio> {
    return this.request('POST', `/sessions/${sessionId}/trios/resume`, { resumeCode }, false);
  }

  /** §10.3 */
  trioState(trioId: string): Promise<TrioState> {
    return this.request('GET', `/trios/${trioId}/state`);
  }

  /** §10.3 — 409 before the round is live. Carries no claim data (G1). */
  documents(trioId: string): Promise<TrioDocuments> {
    return this.request('GET', `/trios/${trioId}/documents`);
  }

  flags(trioId: string): Promise<{ flags: Flag[] }> {
    return this.request('GET', `/trios/${trioId}/flags`);
  }

  /**
   * §10.4 / D10: evidence may be empty. A trio marks a suspicious sentence first and
   * justifies it against the fact sheet afterwards, which is how an eight-minute round
   * is actually worked.
   */
  createFlag(
    trioId: string,
    input: { claim: string; evidence: string; source: FlagSource; memoSpan?: MemoSpan | null },
  ): Promise<{ flag: Flag }> {
    return this.request('POST', `/trios/${trioId}/flags`, input);
  }

  updateFlag(trioId: string, flagId: string, input: { claim?: string; evidence?: string }): Promise<{ flag: Flag }> {
    return this.request('PATCH', `/trios/${trioId}/flags/${flagId}`, input);
  }

  deleteFlag(trioId: string, flagId: string): Promise<void> {
    return this.request('DELETE', `/trios/${trioId}/flags/${flagId}`);
  }

  /** 422 flags_missing_evidence names the offending flags in error.flagIds (§10.4). */
  submit(trioId: string): Promise<SubmitResult> {
    return this.request('POST', `/trios/${trioId}/submit`);
  }

  /** Phase 8 implements this; until then it answers 501 and the panel says so. */
  coach(trioId: string, body: string): Promise<CoachReply> {
    return this.request('POST', `/trios/${trioId}/coach`, { body });
  }
}
