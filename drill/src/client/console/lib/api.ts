/**
 * The console's view of the §10.1 API.
 *
 * It carries the presenter endpoints and nothing else. There is no method here that
 * could reach a group endpoint — not because the server would allow it (G7 refuses a
 * presenter token on every group route) but because a projected screen should not contain
 * the code that would ask.
 */
import { HttpClient } from '../../shared/http';

export { ApiError, NetworkError, type HttpOptions as ApiOptions } from '../../shared/http';

/** §10.1. The nine fields G2 permits — no flag text, no score, no claim id, no truth. */
export interface PresenterState {
  joinCode: string;
  phase: 'lobby' | 'live' | 'auditing' | 'released';
  round: 1 | 2;
  startedAt: number | null;
  endsAt: number | null;
  trioNames: string[];
  submittedCount: number;
  expectedTrioCount: number;
  lateJoinOpen: boolean;
}

/** POST /sessions body (§10.1) — all six required; nothing here has a default. */
export interface CreateSessionInput {
  round1Seconds: number;
  round2Seconds: number;
  round1ScenarioIds: string[];
  round2ScenarioId: string;
  round1CoachBudget: number;
  round2CoachBudget: number;
}

/** §10.1. `presenterKey` is returned once and cannot be retrieved afterwards. */
export interface CreatedSession {
  sessionId: string;
  joinCode: string;
  presenterKey: string;
  presenterToken: string;
}

export interface SessionSummary {
  sessionId: string;
  phase: string;
  round: number;
  round1Seconds: number;
  round2Seconds: number;
}

export interface RoundStarted {
  phase: 'live';
  round: number;
  endsAt: number;
  expectedTrioCount: number;
  assignments: Array<{ trioName: string; scenarioId: string; scenarioName: string | null }>;
}

export interface AggregateBar {
  errorType: string;
  caughtCount: number;
  outOf: number;
}

export interface AggregateView {
  round: 1 | 2;
  trioCount: number;
  reportsCounted: number;
  bars: AggregateBar[];
  /** A total. The per-claim breakdown is not sent to a projected screen. */
  trueClaimFlagCount: number;
}

export interface ComparisonView {
  sharedTypes: string[];
  round1: AggregateBar[];
  round2: AggregateBar[];
}

/**
 * §14.4, the leaderboard.
 *
 * The one payload here that pairs a group's name with a score, which rule 4 permits only
 * on a release-gated board. Note what it still cannot carry: no flag text, no evidence,
 * no claim id, no ground truth. `errorTypes` are §15's shared vocabulary labels.
 */
export interface LeaderboardRound {
  score: number;
  errorTypes: string[];
  degraded: boolean;
}

export interface LeaderboardRow {
  trioName: string;
  round1: LeaderboardRound | null;
  round2: LeaderboardRound | null;
  total: number | null;
}

export interface LeaderboardView {
  round1Released: boolean;
  round2Released: boolean;
  rows: LeaderboardRow[];
  winners: string[];
}

export class ConsoleApi extends HttpClient {
  /**
   * §10.1 — unauthenticated, because there is no session yet to hold a credential.
   * Returns the presenter key once; see screens/Handover for what is done with it.
   */
  createSession(input: CreateSessionInput): Promise<CreatedSession> {
    return this.request('POST', '/sessions', input, false);
  }

  /** Turns the key in the console URL into a bearer token (§10.1). */
  presenterToken(sessionId: string, presenterKey: string): Promise<{ presenterToken: string }> {
    return this.request('POST', `/sessions/${sessionId}/presenter-token`, { presenterKey }, false);
  }

  presenterState(sessionId: string): Promise<PresenterState> {
    return this.request('GET', `/sessions/${sessionId}/presenter`);
  }

  updateDurations(sessionId: string, input: { round1Seconds?: number; round2Seconds?: number }): Promise<SessionSummary> {
    return this.request('PATCH', `/sessions/${sessionId}`, input);
  }

  start(sessionId: string): Promise<RoundStarted> {
    return this.request('POST', `/sessions/${sessionId}/start`);
  }

  release(sessionId: string): Promise<{ reportsReleasedAt: number; round: number }> {
    return this.request('POST', `/sessions/${sessionId}/release`);
  }

  nextRound(sessionId: string): Promise<{ phase: string; round: number; endsAt: number }> {
    return this.request('POST', `/sessions/${sessionId}/next-round`);
  }

  aggregate(sessionId: string, round: 1 | 2): Promise<AggregateView> {
    return this.request('GET', `/sessions/${sessionId}/aggregate?round=${round}`);
  }

  comparison(sessionId: string): Promise<ComparisonView> {
    return this.request('GET', `/sessions/${sessionId}/comparison`);
  }

  leaderboard(sessionId: string): Promise<LeaderboardView> {
    return this.request('GET', `/sessions/${sessionId}/leaderboard`);
  }
}
