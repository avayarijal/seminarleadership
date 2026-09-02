/**
 * The HTTP core both bundles share.
 *
 * Shared, not participant-owned: the console needs the same error handling, and G8
 * forbids the console importing anything from participant/. Nothing here knows about
 * flags, scores or answers — it moves JSON and turns the §10 error envelope into a typed
 * error, which is all either bundle needs from it.
 */

export interface ApiErrorBody {
  code: string;
  message: string;
  flagIds?: string[];
  /** On a coach 503: how many attempts in a row have failed (§13.4). */
  consecutiveFailures?: number;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly flagIds: string[] | undefined;
  readonly consecutiveFailures: number | undefined;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.code = body.code;
    this.status = status;
    this.flagIds = body.flagIds;
    this.consecutiveFailures = body.consecutiveFailures;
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

export interface HttpOptions {
  /** Injected in tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Base URL, for tests. Same origin in the browser. */
  baseUrl?: string;
}

export class HttpClient {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  protected token: string | null = null;

  constructor(options: HttpOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.baseUrl = options.baseUrl ?? '';
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  protected async request<T>(method: string, path: string, body?: unknown, authenticated = true): Promise<T> {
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
}
