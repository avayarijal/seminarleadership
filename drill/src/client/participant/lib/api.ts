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
}
