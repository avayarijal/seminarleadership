/**
 * HTTP shaping. Every response the Worker emits goes through here.
 *
 * §10: all responses JSON; errors are `{error: {code, message}}`.
 */
import type { DrillError, ErrorCode, Result } from './errors';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' } as const;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

export const errorResponse = (code: string, message: string, status: number): Response =>
  json({ error: { code, message } }, status);

export const fromError = (error: DrillError): Response =>
  json(
    { error: { code: error.code, message: error.message, ...(error.flagIds ? { flagIds: error.flagIds } : {}) } },
    error.status,
  );

/** Maps a Result onto §10's response shapes. */
export const fromResult = <T>(result: Result<T>, status = 200): Response =>
  result.ok ? json(result.value, status) : fromError(result.error);

export const notFoundResponse = (): Response =>
  errorResponse('not_found', 'No such endpoint.', 404);

/**
 * A route in §10 that this phase does not implement. It names the phase that will,
 * and returns no data at all — a stub returning plausible-looking content is worse
 * than a clear refusal, because a client would render it.
 */
export const notImplemented = (route: string, phase: string): Response =>
  errorResponse('not_implemented', `${route} is implemented in ${phase}.`, 501);

/**
 * Never leaks an internal message, a stack, or a database error: some of these
 * responses are read by participants on their own phones.
 */
export const internalError = (): Response =>
  errorResponse('internal_error', 'Something went wrong. Try again.', 500);

export interface JsonBody {
  readonly [key: string]: unknown;
}

/**
 * Reads a JSON body. An absent body is an empty object, since several §10 endpoints
 * take no body at all. Malformed JSON is a 422, not a 500.
 */
export const readJsonBody = async (request: Request): Promise<Result<JsonBody>> => {
  const raw = await request.text();
  if (raw.trim() === '') return { ok: true, value: {} };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return malformed('The request body is not valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return malformed('The request body must be a JSON object.');
  }
  return { ok: true, value: parsed as JsonBody };
};

const malformed = (message: string): Result<never> => ({
  ok: false,
  error: { code: 'malformed_body' as ErrorCode, message, status: 422 },
});

export const bearerToken = (request: Request): string | null => {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer (.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
};

/* -- body readers -------------------------------------------------------- */

export const optionalNumber = (body: JsonBody, key: string): Result<number | undefined> => {
  const value = body[key];
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return malformed(`'${key}' must be a number.`);
  }
  return { ok: true, value };
};

export const requiredString = (body: JsonBody, key: string): Result<string> => {
  const value = body[key];
  if (typeof value !== 'string') return malformed(`'${key}' must be a string.`);
  return { ok: true, value };
};

export const requiredBoolean = (body: JsonBody, key: string): Result<boolean> => {
  const value = body[key];
  if (typeof value !== 'boolean') return malformed(`'${key}' must be true or false.`);
  return { ok: true, value };
};

export const optionalStringArray = (body: JsonBody, key: string): Result<string[] | undefined> => {
  const value = body[key];
  if (value === undefined) return { ok: true, value: undefined };
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    return malformed(`'${key}' must be an array of strings.`);
  }
  return { ok: true, value: value as string[] };
};
