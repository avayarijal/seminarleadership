/**
 * Typed failures. Lifecycle methods return a Result rather than throwing, so a
 * caller cannot mistake a rejected transition for a crash, and Phase 2c can map a
 * code straight onto the status codes in §10.
 */
export type ErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'malformed_body'
  | 'already_exists'
  | 'not_found'
  | 'wrong_phase'
  | 'enrolment_closed'
  | 'duplicate_name'
  | 'invalid_name'
  | 'no_trios'
  | 'no_scenarios'
  | 'already_submitted'
  | 'round_not_started';

export interface DrillError {
  readonly code: ErrorCode;
  readonly message: string;
  /** The status §10 gives for this condition. */
  readonly status: 401 | 403 | 404 | 409 | 422;
}

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: DrillError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const err = (code: ErrorCode, message: string, status: DrillError['status']): Result<never> => ({
  ok: false,
  error: { code, message, status },
});

export const unauthenticated = (): Result<never> =>
  err('unauthenticated', 'A bearer token is required.', 401);

export const forbidden = (): Result<never> =>
  err('forbidden', 'That token is not scoped to this action.', 403);

export const wrongPhase = (expected: string, actual: string): Result<never> =>
  err('wrong_phase', `Not allowed in phase '${actual}'; expected ${expected}.`, 409);
