/**
 * Pure helpers for the drill screen. No React, no fetch — everything here is a function
 * of its arguments, so the rules the round depends on can be tested directly.
 */
import type { Flag, MemoSpan } from './api';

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
 * Matched on the flag's memoSpan, not on its text. A group that reworks its claim into
 * its own words keeps the mark, and tapping a marked sentence opens the flag that is
 * already there instead of quietly adding a second — which would cost them a slot,
 * since an error can only be caught once (§14.1) and the duplicate resolves as
 * Unresolved.
 *
 * A typed flag has no span and marks nothing: the group never pointed at a sentence.
 */
export const flagsForSpan = (flags: readonly Flag[], span: MemoSpan): Flag[] =>
  flags.filter(
    (flag) => flag.memoSpan !== null && flag.memoSpan.para === span.para && flag.memoSpan.sentence === span.sentence,
  );

export const isSpanFlagged = (flags: readonly Flag[], span: MemoSpan): boolean =>
  flagsForSpan(flags, span).length > 0;

/** The flag a tap should open, or null when the sentence is untouched. */
export const flagAtSpan = (flags: readonly Flag[], span: MemoSpan): Flag | null =>
  flagsForSpan(flags, span)[0] ?? null;

/* -- the evidence rule (§10.4) --------------------------------------------- */

/**
 * The flags that would make a deliberate submit fail. §10.4 wants the form to block this
 * before the request, so the server's 422 is a backstop rather than the first a group
 * hears of it.
 */
export const flagsMissingEvidence = (flags: readonly Flag[]): Flag[] =>
  flags.filter((flag) => flag.evidence.trim() === '');

/** A flag needs a claim to exist at all; evidence can come later (D10). */
export const claimIsUsable = (claim: string): boolean => claim.trim() !== '';

export const flagCountLabel = (count: number): string => `${count} ${count === 1 ? 'flag' : 'flags'}`;
