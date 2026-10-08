/**
 * The participant's view of the §10 API.
 *
 * The transport and the error shape are shared with the console (../../shared/http);
 * only the endpoints below are participant-specific.
 */
import { HttpClient } from '../../shared/http';

export { ApiError, NetworkError, type ApiErrorBody, type HttpOptions as ApiOptions } from '../../shared/http';

/* -- response shapes (§10.2, §10.3) --------------------------------------- */

/**
 * One round-1 memo a group may pick (§11).
 *
 * The subject of a memo, never its contents: no claim, no error type, no ground truth,
 * and nothing that says how many planted errors it holds.
 */
export interface ScenarioChoice {
  id: string;
  name: string;
  industry: string;
  blurb: string;
  chosenCount: number;
}

export interface SessionByCode {
  sessionId: string;
  phase: string;
  round: number;
  /** §10.2 — session data, for the welcome brief's clock. */
  round1Seconds: number;
  /** The round-1 choices, in the session's own pool order. */
  scenarios: ScenarioChoice[];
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
   * after a group rewords its claim — a client convenience, not marking data.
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

/* -- the report and the reveal (§10.3, §14.1) ----------------------------- */

export interface CaughtEntry {
  claimId: string;
  errorType: string;
  flagId: string;
}

export interface MissedEntry {
  claimId: string;
  errorType: string;
  groundTruth: string;
}

export interface FalseAccusationEntry {
  flagId: string;
  claim: string;
  claimId: string;
  groundTruth: string;
}

export interface UnevidencedEntry {
  flagId: string;
  claim: string;
  /** "Right target, wrong reasoning." Present only when the group wrote evidence. */
  note?: string;
}

export interface UnresolvedEntry {
  flagId: string;
  claim: string;
}

export interface AuditReport {
  round: 1 | 2;
  workedLine: string;
  caught: CaughtEntry[];
  missed: MissedEntry[];
  falseAccusations: FalseAccusationEntry[];
  unevidenced: UnevidencedEntry[];
  unresolved: UnresolvedEntry[];
  score: number;
  degraded: boolean;
}

export interface RevealClaim {
  id: string;
  quotedText: string;
  status: 'ERROR' | 'TRUE';
  errorType: string | null;
  groundTruth: string;
  memoSpan: MemoSpan;
}

export interface Reveal {
  round: 1 | 2;
  scenarioName: string | null;
  annotatedMemo: Paragraph[];
  claims: RevealClaim[];
  correctedMemo: Block[] | null;
  closingLine: string | null;
}

export interface CoachMessage {
  id: string;
  role: 'trio' | 'coach';
  body: string;
  failed: boolean;
  createdAt: number;
}

/* -- client ---------------------------------------------------------------- */

export class Api extends HttpClient {

  /** §10.2 — no token; this is how a device finds the session behind a join code. */
  sessionByCode(joinCode: string): Promise<SessionByCode> {
    return this.request('GET', `/sessions/by-code/${encodeURIComponent(joinCode)}`, undefined, false);
  }

  /**
   * §10.2 — no token; a group has none until it enrols.
   *
   * `scenarioId` is the memo the group picked. Null when the lookup never arrived and
   * there were no choices to show: the server deals one instead, so a device with a bad
   * connection still joins.
   */
  enrol(sessionId: string, name: string, scenarioId: string | null): Promise<EnrolledTrio> {
    return this.request('POST', `/sessions/${sessionId}/trios`, { name, scenarioId }, false);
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
   * §10.4 / D10: evidence may be empty. A group marks a suspicious sentence first and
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

  /**
   * §13. A 503 means the coach did not answer and the budget is untouched; its body
   * carries consecutiveFailures so the panel knows when to add §13.4's second sentence.
   */
  coach(trioId: string, body: string): Promise<CoachReply> {
    return this.request('POST', `/trios/${trioId}/coach`, { body });
  }

  coachTranscript(trioId: string): Promise<{ messages: CoachMessage[] }> {
    return this.request('GET', `/trios/${trioId}/coach`);
  }

  /**
   * §10.3. A 202 means the audit is still running; the endpoint answers with a shape
   * that says so rather than an error, because "being prepared" is not a failure.
   */
  async report(trioId: string, round?: 1 | 2): Promise<{ status: 'ready'; report: AuditReport } | { status: 'generating' }> {
    const body = await this.request<AuditReport | { status: 'generating' }>(
      'GET',
      `/trios/${trioId}/report${round ? `?round=${round}` : ''}`,
    );
    if ((body as { status?: string }).status === 'generating') return { status: 'generating' };
    return { status: 'ready', report: body as AuditReport };
  }

  reveal(trioId: string, round?: 1 | 2): Promise<Reveal> {
    return this.request('GET', `/trios/${trioId}/reveal${round ? `?round=${round}` : ''}`);
  }
}
