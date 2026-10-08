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
 * a group context can only be constructed from claims that came back from verifyTrio.
 * That is how G7 is enforced here — not by reading a role string and branching, but by
 * the handler for a group route requiring a value that a presenter token cannot produce.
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
 * Group routes carry no session in the URL. The sessionId is read from the token
 * unverified, purely to choose which object gets to check the signature; the object's
 * verifyTrio is the only authority. A token whose trioId is not the :id in the path is
 * a 403 — the token is real, it is simply not this group's.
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
    return errorResponse('forbidden', 'That token belongs to a different group.', 403);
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

/**
 * Field limits for a flag. Validation lives here, at the boundary, where a person
 * reads the message — never as a database constraint (§8.4).
 */
const MAX_FIELD_LENGTH = 2000;

const malformed = (message: string): Response => errorResponse('malformed_body', message, 422);

/**
 * A claim names what the group is challenging, so it must say something. Stored exactly
 * as sent — the trim is only for the emptiness test, because a flag being autosaved
 * mid-keystroke must round-trip unchanged.
 */
const readClaim = (body: JsonBody, required: boolean): Response | string | undefined => {
  const value = body['claim'];
  if (value === undefined) return required ? malformed("'claim' is required.") : undefined;
  if (typeof value !== 'string') return malformed("'claim' must be a string.");
  if (value.trim() === '') return malformed('Every flag needs a claim.');
  if (value.length > MAX_FIELD_LENGTH) return malformed(`'claim' must be ${MAX_FIELD_LENGTH} characters or fewer.`);
  return value;
};

/**
 * Evidence MAY be empty. §8.4: flags autosave as a group types and the timer submits
 * whatever exists, so a flag whose evidence is still being written must store. The
 * empty-evidence 422 in §10.3 belongs to the submit path and the participant form, not
 * to autosave. A missing key on create is still a 422 — that is a malformed request,
 * not a half-typed one.
 */
const readEvidence = (body: JsonBody, required: boolean): Response | string | undefined => {
  const value = body['evidence'];
  if (value === undefined) return required ? malformed("'evidence' is required, but may be empty.") : undefined;
  if (typeof value !== 'string') return malformed("'evidence' must be a string.");
  if (value.length > MAX_FIELD_LENGTH) return malformed(`'evidence' must be ${MAX_FIELD_LENGTH} characters or fewer.`);
  return value;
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

  // Participant enrolment carries no token: a group has none until it enrols.
  if (path === 'trios' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return fromError(body.error);
    const name = requiredString(body.value, 'name');
    if (!name.ok) return fromError(name.error);

    // The group's memo pick (§11). Optional at this boundary on purpose: a device whose
    // lookup never arrived has no choices to show and must still be able to join, and
    // the object deals it the thinnest scenario instead. Membership of the session's
    // pool is checked there, where the pool is.
    const picked = body.value['scenarioId'];
    if (picked !== undefined && picked !== null && typeof picked !== 'string') {
      return errorResponse('malformed_body', "'scenarioId' must be a string.", 422);
    }

    const enrolled = await stub.enrolTrio({ name: name.value, scenarioId: picked ?? null });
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

  // Unauthenticated by design: the presenter key IS the credential, and the console
  // arrives holding it from the URL printed at session creation (§10.1).
  if (path === 'presenter-token' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return fromError(body.error);
    const presenterKey = requiredString(body.value, 'presenterKey');
    if (!presenterKey.ok) return fromError(presenterKey.error);

    return fromResult(await stub.exchangePresenterKey({ presenterKey: presenterKey.value }));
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
        assignments: started.value.assignments.map((assignment) => ({
          trioName: assignment.trioName,
          scenarioId: assignment.scenarioId,
          scenarioName: assignment.scenarioName,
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
    return withPresenter(request, stub, async ({ stub: session }) => {
      const raw = new URL(request.url).searchParams.get('round');
      if (raw !== '1' && raw !== '2') return malformed("'round' must be 1 or 2.");
      return fromResult(await session.getAggregate({ round: raw === '1' ? 1 : 2 }));
    });
  }
  if (path === 'comparison' && method === 'GET') {
    return withPresenter(request, stub, async ({ stub: session }) => fromResult(await session.getComparison()));
  }
  // §14.4. Presenter-only and release-gated, like the two charts above it.
  if (path === 'leaderboard' && method === 'GET') {
    return withPresenter(request, stub, async ({ stub: session }) => fromResult(await session.getLeaderboard()));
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
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) =>
      fromResult(await stub.getDocuments({ trioId: verifiedTrioId })),
    );
  }
  if (path === 'flags' && method === 'GET') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) =>
      fromResult(await stub.listFlags({ trioId: verifiedTrioId })),
    );
  }

  if (path === 'flags' && method === 'POST') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const body = await readJsonBody(request);
      if (!body.ok) return fromError(body.error);

      const claim = readClaim(body.value, true);
      if (claim instanceof Response) return claim;
      if (claim === undefined) return malformed("'claim' is required.");
      const evidence = readEvidence(body.value, true);
      if (evidence instanceof Response) return evidence;
      if (evidence === undefined) return malformed("'evidence' is required, but may be empty.");

      const source = body.value['source'];
      if (source !== 'tap' && source !== 'typed') return malformed("'source' must be 'tap' or 'typed'.");

      // memoSpan is optional: it records where a tapped flag came from, so the device
      // can keep the sentence marked after the claim is reworded. Shape is checked
      // here; whether it resolves to a real sentence is checked against the scenario.
      const rawSpan = body.value['memoSpan'];
      let memoSpan: { para: number; sentence: number } | null = null;
      if (rawSpan !== undefined && rawSpan !== null) {
        if (typeof rawSpan !== 'object' || Array.isArray(rawSpan)) {
          return malformed("'memoSpan' must be an object with 'para' and 'sentence'.");
        }
        const { para, sentence } = rawSpan as Record<string, unknown>;
        if (typeof para !== 'number' || typeof sentence !== 'number') {
          return malformed("'memoSpan.para' and 'memoSpan.sentence' must be numbers.");
        }
        memoSpan = { para, sentence };
      }

      return fromResult(
        await stub.createFlag({ trioId: verifiedTrioId, claim, evidence, source, memoSpan }),
        201,
      );
    });
  }

  if (rest[0] === 'flags' && rest.length === 2 && method === 'PATCH') {
    const flagId = rest[1] as string;
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const body = await readJsonBody(request);
      if (!body.ok) return fromError(body.error);

      const claim = readClaim(body.value, false);
      if (claim instanceof Response) return claim;
      const evidence = readEvidence(body.value, false);
      if (evidence instanceof Response) return evidence;
      if (claim === undefined && evidence === undefined) {
        return malformed("An update must carry 'claim' or 'evidence'.");
      }

      // 'source' is not updatable: it records how the flag was first entered.
      return fromResult(
        await stub.updateFlag({
          trioId: verifiedTrioId,
          flagId,
          ...(claim === undefined ? {} : { claim }),
          ...(evidence === undefined ? {} : { evidence }),
        }),
      );
    });
  }

  if (rest[0] === 'flags' && rest.length === 2 && method === 'DELETE') {
    const flagId = rest[1] as string;
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const deleted = await stub.deleteFlag({ trioId: verifiedTrioId, flagId });
      if (!deleted.ok) return fromError(deleted.error);
      return new Response(null, { status: 204 });
    });
  }
  if (path === 'coach' && method === 'GET') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) =>
      fromResult(await stub.getCoachTranscript({ trioId: verifiedTrioId })),
    );
  }

  if (path === 'coach' && method === 'POST') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const body = await readJsonBody(request);
      if (!body.ok) return fromError(body.error);
      const message = requiredString(body.value, 'body');
      if (!message.ok) return fromError(message.error);

      const result = await stub.coach({ trioId: verifiedTrioId, body: message.value });
      if (result.ok) return json(result.value);

      // §13.4: a 503 carries how many attempts in a row have failed, so the device can
      // add the second sentence at three without counting for itself.
      if (result.error.code === 'coach_unavailable') {
        const failures = await stub.coachFailureCount({ trioId: verifiedTrioId });
        return json(
          {
            error: {
              code: result.error.code,
              message: result.error.message,
              consecutiveFailures: failures.ok ? failures.value : 1,
            },
          },
          503,
        );
      }
      return fromError(result.error);
    });
  }
  if (path === 'report' && method === 'GET') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const raw = new URL(request.url).searchParams.get('round');
      let round: 1 | 2 | undefined;
      if (raw !== null) {
        if (raw !== '1' && raw !== '2') return malformed("'round' must be 1 or 2.");
        round = raw === '1' ? 1 : 2;
      }

      const result = await stub.getReport({ trioId: verifiedTrioId, ...(round ? { round } : {}) });
      if (result.ok !== true) return fromError(result.error);

      const report = result.value;
      // §14.1: still generating at release is a 202, not an error.
      if (report === 'generating') {
        return json({ status: 'generating', message: 'Your report is being prepared.' }, 202);
      }
      return json(report);
    });
  }
  if (path === 'reveal' && method === 'GET') {
    return withTrio(request, env, trioId, async ({ stub, trioId: verifiedTrioId }) => {
      const raw = new URL(request.url).searchParams.get('round');
      let round: 1 | 2 | undefined;
      if (raw !== null) {
        if (raw !== '1' && raw !== '2') return malformed("'round' must be 1 or 2.");
        round = raw === '1' ? 1 : 2;
      }
      return fromResult(await stub.getReveal({ trioId: verifiedTrioId, ...(round ? { round } : {}) }));
    });
  }

  return notFoundResponse();
};

/**
 * Serves a client bundle.
 *
 * Static files are already served ahead of the Worker by the assets binding, so anything
 * reaching here is a client-side route — /waiting, /locked — that must be answered with
 * the bundle's shell so the app can boot and let the phase guard decide.
 *
 * The two bundles are kept apart here as well as at build time (G8): a /console path can
 * only ever receive the console shell, and everything else the participant shell.
 */
const serveClient = async (request: Request, env: Env, isConsole: boolean): Promise<Response> => {
  const direct = await env.ASSETS.fetch(request);
  if (direct.status !== 404) return direct;

  const shell = new URL(isConsole ? '/console/index.html' : '/participant/index.html', request.url);
  const response = await env.ASSETS.fetch(new Request(shell, { method: 'GET' }));
  // A missing shell means the client has not been built; say so rather than 404ing blankly.
  if (response.status === 404) {
    return errorResponse('client_not_built', 'The client bundle is not built. Run npm run build:client.', 503);
  }
  return new Response(response.body, { status: 200, headers: response.headers });
};

const route = async (request: Request, env: Env): Promise<Response> => {
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter((segment) => segment !== '');

  /**
   * GET /socket?token=… — the one upgrade point (§10.5, D4).
   *
   * A browser cannot set headers on a WebSocket, so the token travels as a query
   * parameter. The Worker reads the sessionId out of it unverified, exactly as it does
   * for group routes, purely to choose which object gets to verify the signature; the
   * object is the only authority on whether the token is real.
   */
  if (segments[0] === 'socket') {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return errorResponse('upgrade_required', 'This endpoint expects a WebSocket upgrade.', 426);
    }
    const token = url.searchParams.get('token');
    if (!token) return errorResponse('unauthenticated', 'A token is required.', 401);

    const sessionId = peekSessionId(token);
    if (!sessionId) return errorResponse('unauthenticated', 'That token is not readable.', 401);
    const stub = stubFromSessionId(env, sessionId);
    if (!stub) return errorResponse('unauthenticated', 'That token is not readable.', 401);

    return stub.fetch(new Request(new URL('/socket?token=' + encodeURIComponent(token), request.url), request));
  }

  if (segments[0] === 'sessions') {
    if (segments.length === 1 && request.method === 'POST') return createSession(request, env);

    if (segments[1] === 'by-code' && segments.length === 3 && request.method === 'GET') {
      const state = await stubFromJoinCode(env, segments[2] as string).getPublicState();
      if (!state.ok) return fromError(state.error);
      // §10.2 returns five fields to an unauthenticated caller, and nothing more.
      //
      // round1Seconds is here so the welcome brief on /join can state the round length
      // honestly rather than hardcoding 480 in a system that keeps lengths as session
      // data; it describes the clock, not the documents.
      //
      // `scenarios` is here because groups now pick their own round-1 memo (§11) and the
      // picker has to be able to name the choices. Each entry carries the company, the
      // industry, the blurb and how many groups have picked it — the subject of a memo,
      // never its contents. No claim, error type, ground truth or count of planted
      // errors is reachable from it, so G1 holds.
      return json({
        sessionId: state.value.sessionId,
        phase: state.value.phase,
        round: state.value.round,
        round1Seconds: state.value.round1Seconds,
        scenarios: state.value.scenarios,
      });
    }

    if (segments.length >= 2) return sessionRoutes(request, env, segments[1] as string, segments.slice(2));
  }

  if (segments[0] === 'trios' && segments.length >= 2) {
    return trioRoutes(request, env, segments[1] as string, segments.slice(2));
  }

  // Not an API path. An unknown /sessions or /trios URL is a genuine 404; everything
  // else is a client route and gets the bundle shell.
  if (segments[0] === 'sessions' || segments[0] === 'trios') return notFoundResponse();

  return serveClient(request, env, segments[0] === 'console');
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
