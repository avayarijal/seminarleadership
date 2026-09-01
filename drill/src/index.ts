import { SessionObject } from './session-object';
import { newJoinCode } from './ids';
import { peekSessionId } from './tokens';
import {
  bearerToken,
  errorResponse,
  fromError,
  fromResult,
  internalError,
  json,
  notFoundResponse,
  notImplemented,
  optionalStringArray,
  readJsonBody,
  requiredBoolean,
  requiredString,
  type JsonBody,
} from './http';
import type { Result } from './errors';

export { SessionObject };

type Stub = DurableObjectStub<SessionObject>;

/**
 * The two route contexts. A presenter context has no trioId and no way to obtain one;
 * a trio context can only be constructed from claims that came back from verifyTrio.
 * That is how G7 is enforced here — not by reading a role string and branching, but by
 * the handler for a trio route requiring a value that a presenter token cannot produce.
 */
interface PresenterContext {
  readonly stub: Stub;
  readonly sessionId: string;
}

interface TrioContext {
  readonly stub: Stub;
  readonly sessionId: string;
  readonly trioId: string;
}

/**
 * How many join codes to try before giving up. The alphabet is 32 characters over 5
 * places, so a collision needs one of ~33.5 million codes to be live at that moment;
 * with a handful of sessions ever in flight, two failures in a row is already beyond
 * plausible. Five bounds the loop without ever realistically being reached.
 */
const JOIN_CODE_ATTEMPTS = 5;

/* -- addressing ----------------------------------------------------------- */

/** /sessions/:id resolves straight to the object. Verified round-trip in test/addressing.spec.ts. */
const stubFromSessionId = (env: Env, sessionId: string): Stub | null => {
  try {
    return env.SESSION.get(env.SESSION.idFromString(sessionId));
  } catch {
    return null;
  }
};

/** Join codes are read aloud and typed, so they are matched case-insensitively. */
const stubFromJoinCode = (env: Env, joinCode: string): Stub =>
  env.SESSION.get(env.SESSION.idFromName(joinCode.trim().toUpperCase()));

/* -- authentication ------------------------------------------------------- */

/**
 * The Worker never verifies a token: the signing secret never leaves the object
 * (§8.5). It forwards the bearer token and the object answers.
 */
const withPresenter = async (
  request: Request,
  stub: Stub,
  handler: (context: PresenterContext) => Promise<Response>,
): Promise<Response> => {
  const token = bearerToken(request);
  if (!token) return errorResponse('unauthenticated', 'A bearer token is required.', 401);

  const verified = await stub.verifyPresenter(token);
  if (!verified.ok) return fromError(verified.error);

  return handler({ stub, sessionId: verified.value.sessionId });
};

/**
 * Trio routes carry no session in the URL. The sessionId is read from the token
 * unverified, purely to choose which object gets to check the signature; the object's
 * verifyTrio is the only authority. A token whose trioId is not the :id in the path is
 * a 403 — the token is real, it is simply not this trio's.
 */
const withTrio = async (
  request: Request,
  env: Env,
  pathTrioId: string,
  handler: (context: TrioContext) => Promise<Response>,
): Promise<Response> => {
  const token = bearerToken(request);
  if (!token) return errorResponse('unauthenticated', 'A bearer token is required.', 401);

  const claimedSessionId = peekSessionId(token);
  if (!claimedSessionId) return errorResponse('unauthenticated', 'That token is not readable.', 401);

  const stub = stubFromSessionId(env, claimedSessionId);
  if (!stub) return errorResponse('unauthenticated', 'That token is not readable.', 401);

  const verified = await stub.verifyTrio(token);
  if (!verified.ok) return fromError(verified.error);

  if (verified.value.trioId !== pathTrioId) {
    return errorResponse('forbidden', 'That token belongs to a different trio.', 403);
  }

  return handler({ stub, sessionId: verified.value.sessionId, trioId: verified.value.trioId });
};

/* -- body helpers --------------------------------------------------------- */

const requiredNumber = (body: JsonBody, key: string): Result<number> => {
  const value = body[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { ok: false, error: { code: 'malformed_body', message: `'${key}' must be a number.`, status: 422 } };
  }
  return { ok: true, value };
};

/* -- routes --------------------------------------------------------------- */

/**
 * POST /sessions. §10.1's body lists only the two durations, but nothing in this
 * system carries a default round length, scenario set or coach budget (§18 Phase 1),
 * so all six are required here rather than silently invented.
 */
const createSession = async (request: Request, env: Env): Promise<Response> => {
  const body = await readJsonBody(request);
  if (!body.ok) return fromError(body.error);

  const round1Seconds = requiredNumber(body.value, 'round1Seconds');
  if (!round1Seconds.ok) return fromError(round1Seconds.error);
  const round2Seconds = requiredNumber(body.value, 'round2Seconds');
  if (!round2Seconds.ok) return fromError(round2Seconds.error);
  const round1CoachBudget = requiredNumber(body.value, 'round1CoachBudget');
  if (!round1CoachBudget.ok) return fromError(round1CoachBudget.error);
  const round2CoachBudget = requiredNumber(body.value, 'round2CoachBudget');
  if (!round2CoachBudget.ok) return fromError(round2CoachBudget.error);
  const round1ScenarioIds = optionalStringArray(body.value, 'round1ScenarioIds');
  if (!round1ScenarioIds.ok) return fromError(round1ScenarioIds.error);
  const round2ScenarioId = requiredString(body.value, 'round2ScenarioId');
  if (!round2ScenarioId.ok) return fromError(round2ScenarioId.error);
  if (!round1ScenarioIds.value || round1ScenarioIds.value.length === 0) {
    return errorResponse('malformed_body', "'round1ScenarioIds' must be a non-empty array of strings.", 422);
  }

  // A join code collides only if its object already holds a session, which the object
  // itself reports as 409 already_exists. Retry with a fresh code; never overwrite.
  for (let attempt = 0; attempt < JOIN_CODE_ATTEMPTS; attempt++) {
    const joinCode = newJoinCode();
    const stub = stubFromJoinCode(env, joinCode);
    const created = await stub.createSession({
      joinCode,
      round1Seconds: round1Seconds.value,
      round2Seconds: round2Seconds.value,
      round1ScenarioIds: round1ScenarioIds.value,
      round2ScenarioId: round2ScenarioId.value,
      round1CoachBudget: round1CoachBudget.value,
      round2CoachBudget: round2CoachBudget.value,
    });

    if (created.ok) {
      return json(
        {
          sessionId: created.value.sessionId,
          joinCode: created.value.joinCode,
          presenterKey: created.value.presenterKey,
          presenterToken: created.value.presenterToken,
        },
        201,
      );
    }
    if (created.error.code !== 'already_exists') return fromError(created.error);
  }

  return errorResponse('join_code_exhausted', 'Could not allocate a join code. Try again.', 503);
};

const sessionRoutes = async (
  request: Request,
  env: Env,
  sessionId: string,
  rest: string[],
): Promise<Response> => {
  const stub = stubFromSessionId(env, sessionId);
  if (!stub) return errorResponse('not_found', 'No such session.', 404);

  const method = request.method;
  const path = rest.join('/');

  // Participant enrolment carries no token: a trio has none until it enrols.
  if (path === 'trios' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return fromError(body.error);
    const name = requiredString(body.value, 'name');
    if (!name.ok) return fromError(name.error);

    const enrolled = await stub.enrolTrio({ name: name.value });
    if (!enrolled.ok) return fromError(enrolled.error);
    return json(
      { trioId: enrolled.value.trioId, trioToken: enrolled.value.trioToken, resumeCode: enrolled.value.resumeCode },
      201,
    );
  }

  if (path === 'trios/resume' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return fromError(body.error);
    const resumeCode = requiredString(body.value, 'resumeCode');
    if (!resumeCode.ok) return fromError(resumeCode.error);

    const resumed = await stub.resumeTrio({ resumeCode: resumeCode.value });
    if (!resumed.ok) return fromError(resumed.error);
    return json({ trioId: resumed.value.trioId, trioToken: resumed.value.trioToken });
  }

  if (path === '' && method === 'PATCH') {
    return withPresenter(request, stub, async ({ stub: session }) => {
      const body = await readJsonBody(request);
      if (!body.ok) return fromError(body.error);
      const round1Seconds = body.value['round1Seconds'];
      const round2Seconds = body.value['round2Seconds'];
      return fromResult(
        await session.updateDurations({
          ...(round1Seconds === undefined ? {} : { round1Seconds: round1Seconds as number }),
          ...(round2Seconds === undefined ? {} : { round2Seconds: round2Seconds as number }),
        }),
      );
    });
  }

  if (path === 'presenter' && method === 'GET') {
    return withPresenter(request, stub, async ({ stub: session }) => fromResult(await session.getPresenterState()));
  }

  if (path === 'start' && method === 'POST') {
    return withPresenter(request, stub, async ({ stub: session }) => {
      const started = await session.startRound1();
      if (!started.ok) return fromError(started.error);
      return json({
        phase: started.value.phase,
        round: started.value.round,
        endsAt: started.value.endsAt,
        expectedTrioCount: started.value.expectedTrioCount,
        // scenarioName needs scenario content, which arrives in Phase 3.
        assignments: started.value.assignments.map((assignment) => ({
          trioName: assignment.trioName,
          scenarioId: assignment.scenarioId,
          scenarioName: null,
        })),
      });
    });
  }

  if (path === 'late-join' && method === 'PATCH') {
    return withPresenter(request, stub, async ({ stub: session }) => {
      const body = await readJsonBody(request);
      if (!body.ok) return fromError(body.error);
      const open = requiredBoolean(body.value, 'open');
      if (!open.ok) return fromError(open.error);
      return fromResult(await session.setLateJoin({ open: open.value }));
    });
  }

  if (path === 'release' && method === 'POST') {
    return withPresenter(request, stub, async ({ stub: session }) => fromResult(await session.releaseReports()));
  }

  if (path === 'next-round' && method === 'POST') {
    return withPresenter(request, stub, async ({ stub: session }) => {
      const started = await session.startRound2();
      if (!started.ok) return fromError(started.error);
      return json({ phase: started.value.phase, round: started.value.round, endsAt: started.value.endsAt });
    });
  }

  if (path === 'aggregate' && method === 'GET') {
    return notImplemented('GET /sessions/:id/aggregate', 'Phase 9 (audit agent)');
  }
  if (path === 'comparison' && method === 'GET') {
    return notImplemented('GET /sessions/:id/comparison', 'Phase 9 (audit agent)');
  }

  return notFoundResponse();
};

const trioRoutes = async (request: Request, env: Env, trioId: string, rest: string[]): Promise<Response> => {
  const method = request.method;
  const path = rest.join('/');

  if (path === 'state' && method === 'GET') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) =>
      fromResult(await stub.getTrioState({ trioId: verifiedTrioId })),
    );
  }

  if (path === 'submit' && method === 'POST') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const submitted = await stub.submitTrioRound({ trioId: verifiedTrioId, by: 'trio' });
      if (!submitted.ok) return fromError(submitted.error);
      if (submitted.value.alreadySubmitted) {
        return errorResponse('already_submitted', 'This round is already submitted.', 409);
      }
      return json({ submittedAt: submitted.value.submittedAt, submittedBy: submitted.value.submittedBy });
    });
  }

  if (path === 'documents' && method === 'GET') {
    return notImplemented('GET /trios/:id/documents', 'Phase 3 (content loading)');
  }
  if (path === 'flags' && (method === 'GET' || method === 'POST')) {
    return notImplemented(`${method} /trios/:id/flags`, 'Phase 4 (API)');
  }
  if (rest[0] === 'flags' && rest.length === 2 && (method === 'PATCH' || method === 'DELETE')) {
    return notImplemented(`${method} /trios/:id/flags/:flagId`, 'Phase 4 (API)');
  }
  if (path === 'coach' && method === 'POST') {
    return notImplemented('POST /trios/:id/coach', 'Phase 8 (coach)');
  }
  if (path === 'report' && method === 'GET') {
    return notImplemented('GET /trios/:id/report', 'Phase 9 (audit agent)');
  }
  if (path === 'reveal' && method === 'GET') {
    return notImplemented('GET /trios/:id/reveal', 'Phase 3 (content loading)');
  }

  return notFoundResponse();
};

const route = async (request: Request, env: Env): Promise<Response> => {
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter((segment) => segment !== '');

  if (segments[0] === 'sessions') {
    if (segments.length === 1 && request.method === 'POST') return createSession(request, env);

    if (segments[1] === 'by-code' && segments.length === 3 && request.method === 'GET') {
      const state = await stubFromJoinCode(env, segments[2] as string).getPublicState();
      if (!state.ok) return fromError(state.error);
      // §10.2 returns three fields to an unauthenticated caller. Nothing more.
      return json({ sessionId: state.value.sessionId, phase: state.value.phase, round: state.value.round });
    }

    if (segments.length >= 2) return sessionRoutes(request, env, segments[1] as string, segments.slice(2));
  }

  if (segments[0] === 'trios' && segments.length >= 2) {
    return trioRoutes(request, env, segments[1] as string, segments.slice(2));
  }

  return notFoundResponse();
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (caught) {
      // Logged server-side; the caller is told nothing. Participants read these.
      console.error('Unhandled error', caught);
      return internalError();
    }
  },
} satisfies ExportedHandler<Env>;
