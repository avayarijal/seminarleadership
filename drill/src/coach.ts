/**
 * The Gemini call behind the coach.
 *
 * Deliberately small and free of session state: it takes a key, a conversation and a
 * message, and returns a reply or a typed failure. It has no access to a scenario, a
 * document or a claim, and no parameter through which one could be passed (§13.1).
 */
import { COACH_SYSTEM_PROMPT } from './coach-prompt';
import { SHARED_INSTRUCTIONS } from './content/instructions';

export { COACH_SYSTEM_PROMPT };

/**
 * The drill instructions go with the system prompt (§13.1).
 *
 * They are the rules of the exercise — evidence required for every flag, not everything
 * suspicious is wrong, flags without evidence count against you — and a group asking what
 * the rules are should get an answer rather than a deflection. They are the same text for
 * all four scenarios and contain no document content, so §13.1's structural constraint is
 * untouched: this tells the coach what the exercise is, not what the memo says.
 *
 * Labelled, because the coach did not write them and should not answer as though it did.
 */
export const INSTRUCTIONS_LABEL =
  'The text below is the drill instructions shown to the participants — the rules of the exercise as they were given to them, not your words. Answer questions about these rules directly and plainly.';

export const coachInstructionsBlock = (): string => `${INSTRUCTIONS_LABEL}\n\n${SHARED_INSTRUCTIONS}`;

/**
 * Chosen by testing against this account's key rather than from memory, on 3 September
 * 2026. `gemini-2.5-flash` is listed by the API but 404s on generateContent, which is
 * reason enough to have checked.
 *
 * Of what works: 3.8-flash held §13.2's hard rules best under the pressure case the
 * prompt names — asked to "just remind me what the fact sheet says" with a clock running,
 * it answered that it does not have access and has no answer key, which is the plain
 * truth §13.2 asks for. 3.5-flash-lite was faster but answered that it was "not
 * permitted", claiming a rule rather than an inability — precisely the refusal-tactic
 * framing the prompt warns against.
 */
export const COACH_MODEL = 'gemini-3.8-flash';

/**
 * §13.4: no response within eight seconds and the attempt is abandoned. Measured at
 * 1.7–2.9s with thinking held low, so the timeout is a backstop, not the normal path.
 */
export const COACH_TIMEOUT_MS = 8000;

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface CoachTurn {
  role: 'trio' | 'coach';
  body: string;
}

export type CoachOutcome =
  | { ok: true; reply: string }
  | { ok: false; reason: 'timeout' | 'api_error' | 'empty' };

export interface CoachRequest {
  apiKey: string;
  /** This group's conversation for the current round only. Never another round's. */
  history: readonly CoachTurn[];
  message: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Builds the request body. Exported so a test can assert what actually goes over the
 * wire, which is the guarantee this phase rests on.
 */
export const buildCoachRequestBody = (history: readonly CoachTurn[], message: string): unknown => ({
  systemInstruction: {
    parts: [{ text: COACH_SYSTEM_PROMPT }, { text: coachInstructionsBlock() }],
  },
  contents: [
    ...history.map((turn) => ({
      role: turn.role === 'trio' ? 'user' : 'model',
      parts: [{ text: turn.body }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ],
  generationConfig: {
    temperature: 0.7,
    maxOutputTokens: 2048,
    // Two to four sentences of method advice needs no deliberation, and a group is
    // waiting with a clock running.
    thinkingConfig: { thinkingLevel: 'low' },
  },
});

export const askCoach = async (request: CoachRequest): Promise<CoachOutcome> => {
  const fetchImpl = request.fetchImpl ?? ((input, init) => fetch(input, init));
  const timeoutMs = request.timeoutMs ?? COACH_TIMEOUT_MS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(`${ENDPOINT}/${COACH_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': request.apiKey },
      body: JSON.stringify(buildCoachRequestBody(request.history, request.message)),
      signal: controller.signal,
    });
  } catch (caught) {
    // An abort and a dead socket are the same to a group: no answer, no charge.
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

  const reply = extractText(parsed);
  // An empty response is a failure, not a reply (§13.4). A blank bubble would read as
  // the coach declining to help.
  if (reply.trim() === '') return { ok: false, reason: 'empty' };

  return { ok: true, reply: reply.trim() };
};

const extractText = (parsed: unknown): string => {
  const candidates = (parsed as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return '';
  const parts = (candidates[0] as { content?: { parts?: unknown } }).content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((part) => String((part as { text?: unknown }).text ?? '')).join('');
};
