/**
 * The audit agent (§14.1).
 *
 * The model's job is narrow on purpose: categorise each submitted flag into one of the
 * four outcomes, and write one sentence about how the group worked. It does not score, it
 * does not count, and it does not decide what was missed.
 *
 * Everything numeric is computed here in TypeScript from the categorised flags. A wrong
 * number on a projected screen, in a seminar whose argument is that AI arithmetic needs
 * checking, would refute the argument in front of the room. The model is not allowed near
 * it.
 */
import type { Claim, ErrorType } from './content/types';

export const AUDIT_MODEL = 'gemini-3.8-flash';

/**
 * Longer than the coach's eight seconds: this call carries a claims array, a flag list
 * and a transcript, and nobody is watching a clock while it runs (reports are held until
 * release, G3). Measured at 2.6–3.8s on the hardest categorisation set; thirty seconds is
 * room for a long transcript and a slow moment, not an expectation.
 */
export const AUDIT_TIMEOUT_MS = 30_000;

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export const AUDIT_SYSTEM_PROMPT = `You mark one group's work in a verification drill. A group checked an AI-drafted memo against a source fact sheet and submitted flags. You are given the answer key for that memo, the group's flags, and their conversation with a method coach.

YOUR ONLY JOB: put every submitted flag into exactly one outcome, and write one sentence about how this group worked.

OUTCOMES:
- caught: the flag names a claim whose status is ERROR, AND the evidence given genuinely disproves it.
- unevidenced: the flag names a claim whose status is ERROR, but the evidence is absent, trivially short, or does not actually disprove it. This includes the right target reached by wrong reasoning.
- false_accusation: the flag names a claim whose status is TRUE.
- unresolved: the flag matches no claim in the key.

MATCHING IS BY SUBSTANCE, NOT WORDING. A group writing "they say hiring the managers cut churn" has named the manufactured-causation claim even though it quotes nothing.

HARD RULES:
1. Never return a score, a total, a count, a percentage, or any arithmetic. Numbers are computed elsewhere.
2. Never invent a claimId. Use only ids from the key you were given. If a flag matches nothing in the key, it is unresolved with no claimId.
3. The key is closed. Do not treat anything as an error that is not in the key, however wrong it looks to you.
4. Do not decide what the group missed. That is worked out from the key.
5. Never state or imply that the memo has been checked, is now safe to send, or is fit for its purpose. No set of catches earns that. The activity records what the group did, not the state of the document.

THE WORKED LINE: one plain sentence on how this group verified — what they did, drawn from their flags and their coach conversation. Developmental, never ranking, never compared to other groups. No praise inflation: "you traced three claims to the fact sheet" is worth more than "great work". If the transcript is empty, say what the flags show about their method.`;

export type Outcome = 'caught' | 'unevidenced' | 'false_accusation' | 'unresolved';

export interface ModelVerdict {
  flagId: string;
  outcome: Outcome;
  claimId?: string | null;
}

export interface ModelAudit {
  workedLine: string;
  flags: ModelVerdict[];
}

/** The flag as the audit agent sees it. Note what is absent: memoSpan and source. */
export interface AuditableFlag {
  flagId: string;
  claim: string;
  evidence: string;
}

export interface AuditTurn {
  role: 'trio' | 'coach';
  body: string;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    workedLine: { type: 'string' },
    flags: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          flagId: { type: 'string' },
          outcome: { type: 'string', enum: ['caught', 'unevidenced', 'false_accusation', 'unresolved'] },
          claimId: { type: 'string', nullable: true },
        },
        required: ['flagId', 'outcome'],
      },
    },
  },
  required: ['workedLine', 'flags'],
} as const;

/**
 * Builds the request. Exported so a test can assert what goes over the wire — in
 * particular that no flag's memoSpan does. The span is a UI anchor for keeping a
 * sentence marked; a group may tap one sentence and write about another, so using it as a
 * matching signal would mark the wrong thing (§14.1: matching is by substance).
 */
export const buildAuditRequestBody = (
  claims: readonly Claim[],
  flags: readonly AuditableFlag[],
  transcript: readonly AuditTurn[],
): unknown => ({
  systemInstruction: { parts: [{ text: AUDIT_SYSTEM_PROMPT }] },
  contents: [
    {
      role: 'user',
      parts: [
        {
          text: JSON.stringify({
            key: claims.map((claim) => ({
              claimId: claim.id,
              quotedText: claim.quotedText,
              status: claim.status,
              errorType: claim.errorType,
              groundTruth: claim.groundTruth,
            })),
            flags: flags.map((flag) => ({
              flagId: flag.flagId,
              claim: flag.claim,
              evidence: flag.evidence,
            })),
            coachConversation: transcript.map((turn) => ({ role: turn.role, body: turn.body })),
          }),
        },
      ],
    },
  ],
  generationConfig: {
    temperature: 0.2,
    maxOutputTokens: 4096,
    responseMimeType: 'application/json',
    responseSchema: RESPONSE_SCHEMA,
  },
});

export type AuditOutcome =
  | { ok: true; audit: ModelAudit }
  | { ok: false; reason: 'timeout' | 'api_error' | 'malformed' };

export interface AuditRequest {
  apiKey: string;
  claims: readonly Claim[];
  flags: readonly AuditableFlag[];
  transcript: readonly AuditTurn[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export const requestAudit = async (request: AuditRequest): Promise<AuditOutcome> => {
  const fetchImpl = request.fetchImpl ?? ((input, init) => fetch(input, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? AUDIT_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetchImpl(`${ENDPOINT}/${AUDIT_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': request.apiKey },
      body: JSON.stringify(buildAuditRequestBody(request.claims, request.flags, request.transcript)),
      signal: controller.signal,
    });
  } catch {
    return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'api_error' };
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) return { ok: false, reason: 'api_error' };

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    return { ok: false, reason: 'api_error' };
  }

  const candidates = (parsed as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return { ok: false, reason: 'malformed' };
  const parts = (candidates[0] as { content?: { parts?: unknown } }).content?.parts;
  if (!Array.isArray(parts)) return { ok: false, reason: 'malformed' };

  const text = parts.map((part) => String((part as { text?: unknown }).text ?? '')).join('');
  try {
    const audit = JSON.parse(text) as ModelAudit;
    if (typeof audit.workedLine !== 'string' || !Array.isArray(audit.flags)) {
      return { ok: false, reason: 'malformed' };
    }
    return { ok: true, audit };
  } catch {
    return { ok: false, reason: 'malformed' };
  }
};
