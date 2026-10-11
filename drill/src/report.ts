/**
 * Turning the model's categorisation into a report.
 *
 * Pure, deterministic, and the only place a score exists. Everything the model says is
 * treated as a suggestion to be checked against the key: §14.1's resolution table is
 * applied here, in code, so a categorisation the model got wrong cannot produce an
 * outcome the key does not support.
 */
import type { Claim } from './content/types';
import type { AuditableFlag, ModelVerdict, Outcome } from './audit';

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
  /** "Right target, wrong reasoning." — D15's insight kept as language, not half-credit. */
  note?: string;
}

export interface UnresolvedEntry {
  flagId: string;
  claim: string;
}

export interface ResolvedReport {
  workedLine: string;
  caught: CaughtEntry[];
  missed: MissedEntry[];
  falseAccusations: FalseAccusationEntry[];
  unevidenced: UnevidencedEntry[];
  unresolved: UnresolvedEntry[];
  score: number;
  degraded: boolean;
  /** Anything the model said that the key did not support. Logged, never shown. */
  discarded: string[];
}

export const RIGHT_TARGET_NOTE = 'Right target, wrong reasoning.';

/**
 * §14.1's table, applied to what the model returned.
 *
 * The rules enforced here rather than trusted to the prompt:
 * - a claimId the key does not contain is discarded, and the flag falls to unresolved;
 * - the claim's own status decides between caught/unevidenced and false accusation,
 *   because "false accusation" is defined as naming a TRUE claim, not as the model
 *   saying so;
 * - an error can be caught once — the first stands, later ones become unresolved;
 * - a submitted flag the model did not mention becomes unresolved rather than vanishing;
 * - a flagId that was never submitted is discarded outright.
 */
export const resolveReport = (input: {
  claims: readonly Claim[];
  flags: readonly AuditableFlag[];
  verdicts: readonly ModelVerdict[];
  workedLine: string;
}): ResolvedReport => {
  const claimsById = new Map(input.claims.map((claim) => [claim.id, claim]));
  const flagsById = new Map(input.flags.map((flag) => [flag.flagId, flag]));

  const caught: CaughtEntry[] = [];
  const falseAccusations: FalseAccusationEntry[] = [];
  const unevidenced: UnevidencedEntry[] = [];
  const unresolved: UnresolvedEntry[] = [];
  const discarded: string[] = [];

  const decided = new Set<string>();
  const caughtClaims = new Set<string>();
  /**
   * Every ERROR claim this group put a flag against, caught or not.
   *
   * Missed is derived from this rather than from `caughtClaims` alone. A group that
   * named a claim and did not evidence it has not missed it — the flag is already in
   * Unevidenced, and listing the same claim again under Missed told a group that found
   * three of the five planted errors that it had found none of them.
   */
  const addressedClaims = new Set<string>();

  for (const verdict of input.verdicts) {
    const flag = flagsById.get(verdict.flagId);
    if (!flag) {
      discarded.push(`flagId '${verdict.flagId}' was not submitted by this group`);
      continue;
    }
    if (decided.has(flag.flagId)) {
      discarded.push(`flagId '${flag.flagId}' was categorised more than once; the first stands`);
      continue;
    }
    decided.add(flag.flagId);

    const claim = verdict.claimId === undefined || verdict.claimId === null ? null : claimsById.get(verdict.claimId);
    if (verdict.claimId && !claim) {
      discarded.push(`claimId '${verdict.claimId}' is not in this scenario's key`);
    }

    // No claim, or a claim the key does not have: nothing to mark it against.
    if (!claim) {
      unresolved.push({ flagId: flag.flagId, claim: flag.claim });
      continue;
    }

    // The claim's status decides, not the model's label (§14.1).
    if (claim.status === 'TRUE') {
      if (verdict.outcome !== 'false_accusation') {
        discarded.push(`flag '${flag.flagId}' named the TRUE claim '${claim.id}'; scored as a false accusation`);
      }
      falseAccusations.push({
        flagId: flag.flagId,
        claim: flag.claim,
        claimId: claim.id,
        groundTruth: claim.groundTruth,
      });
      continue;
    }

    // An ERROR claim, already caught by an earlier flag: each error is caught once.
    if (verdict.outcome === 'caught' && caughtClaims.has(claim.id)) {
      discarded.push(`claim '${claim.id}' was already caught; flag '${flag.flagId}' resolves as unresolved`);
      unresolved.push({ flagId: flag.flagId, claim: flag.claim });
      continue;
    }

    if (verdict.outcome === 'caught') {
      caughtClaims.add(claim.id);
      addressedClaims.add(claim.id);
      caught.push({ claimId: claim.id, errorType: String(claim.errorType), flagId: flag.flagId });
      continue;
    }

    // Everything else against a real error is unevidenced: named it, did not disprove it.
    // The note is for a group that reasoned and reasoned wrongly; a blank evidence box is
    // already explained by the category, and "wrong reasoning" would be untrue of it.
    addressedClaims.add(claim.id);
    unevidenced.push({
      flagId: flag.flagId,
      claim: flag.claim,
      ...(flag.evidence.trim() === '' ? {} : { note: RIGHT_TARGET_NOTE }),
    });
  }

  // A flag the model forgot is still the group's work; it resolves, it does not vanish.
  for (const flag of input.flags) {
    if (!decided.has(flag.flagId)) {
      discarded.push(`flag '${flag.flagId}' was not categorised; defaulted to unresolved`);
      unresolved.push({ flagId: flag.flagId, claim: flag.claim });
    }
  }

  return {
    workedLine: input.workedLine,
    caught,
    missed: missedFrom(input.claims, addressedClaims),
    falseAccusations,
    unevidenced,
    unresolved,
    // Floored at zero (D15, revised). Every false accusation still costs its point —
    // capping the penalty instead would make flagging everything pay — but a group does
    // not finish below nothing, on a report it reads about its own work and on a board
    // projected in front of the room. The floor only ever catches a group that flagged
    // more true claims than it caught errors.
    score: Math.max(0, caught.length - falseAccusations.length),
    degraded: false,
    discarded,
  };
};

/**
 * Every ERROR claim this group put no flag against at all. Derived, never asked for.
 *
 * `addressed` is caught *and* unevidenced claims, not caught alone: Missed answers "what
 * did you not look at", and a claim the group named but could not support was looked at.
 * It is reported under Unevidenced instead, once.
 */
export const missedFrom = (claims: readonly Claim[], addressed: ReadonlySet<string>): MissedEntry[] =>
  claims
    .filter((claim) => claim.status === 'ERROR' && !addressed.has(claim.id))
    .map((claim) => ({
      claimId: claim.id,
      errorType: String(claim.errorType),
      groundTruth: claim.groundTruth,
    }));

/**
 * What a group gets when the model could not be reached twice (§14.1).
 *
 * The flag count and the missed list are the two things that need no model at all, so
 * they are what the fallback carries. It is marked degraded so nobody mistakes it for a
 * marked report.
 */
export const degradedReport = (claims: readonly Claim[], flags: readonly AuditableFlag[]): ResolvedReport => ({
  workedLine:
    flags.length === 1
      ? 'You submitted 1 flag. The marking agent could not be reached, so this report lists what the key contains rather than how your flag scored.'
      : `You submitted ${flags.length} flags. The marking agent could not be reached, so this report lists what the key contains rather than how your flags scored.`,
  caught: [],
  missed: missedFrom(claims, new Set()),
  falseAccusations: [],
  unevidenced: [],
  unresolved: flags.map((flag) => ({ flagId: flag.flagId, claim: flag.claim })),
  score: 0,
  degraded: true,
  discarded: [],
});
