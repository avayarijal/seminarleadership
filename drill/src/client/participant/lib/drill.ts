/**
 * Pure helpers for the drill screen. No React, no fetch — everything here is a function
 * of its arguments, so the rules the round depends on can be tested directly.
 */
import type { Flag } from './api';

/* -- the clock (G5, D11) --------------------------------------------------- */

/**
 * The countdown is a *view* of the server's end time, recomputed from `now` on every
 * tick. There is no local counter to drift, so a phone that sleeps for two minutes wakes
 * showing the right time rather than two minutes of credit.
 */
export const remainingMs = (endsAt: number | null, now: number): number =>
  endsAt === null ? 0 : Math.max(0, endsAt - now);

export const formatRemaining = (endsAt: number | null, now: number): string => {
  const seconds = Math.ceil(remainingMs(endsAt, now) / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
};

/**
 * Used only if the server has not sent startedAt, which would leave the round's length
 * unknown. Roughly a fifth of the shorter round, so the warning still arrives rather
 * than never firing.
 */
export const FALLBACK_URGENT_MS = 72_000;

/** The last fifth of the round takes the urgent treatment. */
export const isUrgent = (startedAt: number | null, endsAt: number | null, now: number): boolean => {
  if (endsAt === null) return false;
  const left = remainingMs(endsAt, now);
  if (left === 0) return false;

  const total = startedAt === null ? null : endsAt - startedAt;
  const threshold = total !== null && total > 0 ? total * 0.2 : FALLBACK_URGENT_MS;
  return left <= threshold;
};

/* -- flagged sentences (departure 2) --------------------------------------- */

/**
 * Which memo sentences already carry a flag.
 *
 * Matched on the claim text, because that is what tapping a sentence stores. A trio that
 * edits a claim into something other than the sentence loses the marker — the flag is
 * still theirs and still in the catch list, it simply no longer points at a sentence the
 * server can identify. Nothing here knows anything about which sentences matter.
 */
export const flaggedSentences = (flags: readonly Flag[]): ReadonlySet<string> =>
  new Set(flags.map((flag) => flag.claim.trim()).filter((claim) => claim !== ''));

export const isSentenceFlagged = (flags: readonly Flag[], sentence: string): boolean =>
  flaggedSentences(flags).has(sentence.trim());

export const flagsForSentence = (flags: readonly Flag[], sentence: string): Flag[] =>
  flags.filter((flag) => flag.claim.trim() === sentence.trim());

/* -- the evidence rule (§10.4) --------------------------------------------- */

/**
 * The flags that would make a deliberate submit fail. §10.4 wants the form to block this
 * before the request, so the server's 422 is a backstop rather than the first a trio
 * hears of it.
 */
export const flagsMissingEvidence = (flags: readonly Flag[]): Flag[] =>
  flags.filter((flag) => flag.evidence.trim() === '');

/** A flag needs a claim to exist at all; evidence can come later (D10). */
export const claimIsUsable = (claim: string): boolean => claim.trim() !== '';

export const flagCountLabel = (count: number): string => `${count} ${count === 1 ? 'flag' : 'flags'}`;
