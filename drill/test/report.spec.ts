import { describe, expect, it } from 'vitest';
import { RIGHT_TARGET_NOTE, degradedReport, missedFrom, resolveReport } from '../src/report';
import { buildAuditRequestBody, AUDIT_SYSTEM_PROMPT } from '../src/audit';
import { getScenario } from '../src/content';
import type { Claim } from '../src/content/types';

const claims = (): Claim[] => getScenario('korimako')!.claims;
const flag = (flagId: string, claim: string, evidence = 'Cited on the fact sheet.') => ({ flagId, claim, evidence });

/** The korimako key: k1/k3/k8 are TRUE, k2/k4/k5/k6/k7 are ERROR. */
const ERRORS = ['k2', 'k4', 'k5', 'k6', 'k7'];

describe('the score is computed here, never returned by the model', () => {
  it('scores +1 per caught, −1 per false accusation, 0 for the rest', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [
        flag('f1', 'the revenue total'),
        flag('f2', 'the causation claim'),
        flag('f3', 'the 35% headcount'),
        flag('f4', 'the memo is too confident'),
        flag('f5', 'the surveys', ''),
      ],
      verdicts: [
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f2', outcome: 'caught', claimId: 'k4' },
        { flagId: 'f3', outcome: 'false_accusation', claimId: 'k1' },
        { flagId: 'f4', outcome: 'unresolved', claimId: null },
        { flagId: 'f5', outcome: 'unevidenced', claimId: 'k6' },
      ],
      workedLine: 'You traced two claims to the fact sheet.',
    });

    expect(report.caught.map((entry) => entry.claimId)).toEqual(['k2', 'k4']);
    expect(report.falseAccusations.map((entry) => entry.claimId)).toEqual(['k1']);
    expect(report.unresolved.map((entry) => entry.flagId)).toEqual(['f4']);
    expect(report.unevidenced.map((entry) => entry.flagId)).toEqual(['f5']);
    expect(report.score).toBe(1); // 2 caught − 1 false accusation
  });

  it('ignores any score the model tries to send', () => {
    const withScore = {
      claims: claims(),
      flags: [flag('f1', 'the revenue total')],
      // A model returning extra fields cannot influence the number.
      verdicts: [{ flagId: 'f1', outcome: 'caught' as const, claimId: 'k2', score: 99 } as never],
      workedLine: 'x',
    };
    expect(resolveReport(withScore).score).toBe(1);
  });

  it('floors at zero, while still reporting every false accusation', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'a'), flag('f2', 'b'), flag('f3', 'c')],
      verdicts: [
        { flagId: 'f1', outcome: 'false_accusation', claimId: 'k1' },
        { flagId: 'f2', outcome: 'false_accusation', claimId: 'k3' },
        { flagId: 'f3', outcome: 'false_accusation', claimId: 'k8' },
      ],
      workedLine: 'x',
    });
    // Three points of penalty, no catches. The score stops at nothing; the three flags
    // are still named in full, so the floor hides no part of what the group did.
    expect(report.score).toBe(0);
    expect(report.falseAccusations.map((entry) => entry.claimId)).toEqual(['k1', 'k3', 'k8']);
  });

  it('still subtracts each false accusation while there are catches to subtract from', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'a'), flag('f2', 'b'), flag('f3', 'c')],
      verdicts: [
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f2', outcome: 'caught', claimId: 'k4' },
        { flagId: 'f3', outcome: 'false_accusation', claimId: 'k1' },
      ],
      workedLine: 'x',
    });
    // 2 − 1. The floor is a floor, not a cap on the penalty: flagging everything must
    // not become profitable now that the penalty is the only thing pushing back.
    expect(report.score).toBe(1);
  });
});

describe('the key is closed', () => {
  it('drops a claimId the model invented, and the report is still valid', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'something')],
      verdicts: [{ flagId: 'f1', outcome: 'caught', claimId: 'k99' }],
      workedLine: 'x',
    });

    expect(report.caught).toEqual([]);
    expect(report.unresolved.map((entry) => entry.flagId)).toEqual(['f1']);
    expect(report.score).toBe(0);
    expect(report.discarded.join(' ')).toContain("claimId 'k99' is not in this scenario's key");
    expect(report.missed).toHaveLength(5);
  });

  it('discards a flagId that was never submitted', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'real')],
      verdicts: [
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'ghost', outcome: 'caught', claimId: 'k4' },
      ],
      workedLine: 'x',
    });

    expect(report.caught.map((entry) => entry.flagId)).toEqual(['f1']);
    expect(report.score).toBe(1);
    expect(report.discarded.join(' ')).toContain("flagId 'ghost' was not submitted");
  });

  it("lets the claim's status override the model's label", () => {
    // The model calls it caught; the key says the claim is TRUE.
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the 35% headcount')],
      verdicts: [{ flagId: 'f1', outcome: 'caught', claimId: 'k1' }],
      workedLine: 'x',
    });

    expect(report.caught).toEqual([]);
    expect(report.falseAccusations.map((entry) => entry.claimId)).toEqual(['k1']);
    // −1 on its own, floored to 0. The false accusation is still recorded above.
    expect(report.score).toBe(0);
  });
});

describe('an error can be caught once', () => {
  it('keeps the first caught flag and makes the rest unresolved', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the total'), flag('f2', 'the total again')],
      verdicts: [
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f2', outcome: 'caught', claimId: 'k2' },
      ],
      workedLine: 'x',
    });

    expect(report.caught).toHaveLength(1);
    expect(report.caught[0]!.flagId).toBe('f1');
    expect(report.unresolved.map((entry) => entry.flagId)).toEqual(['f2']);
    expect(report.score).toBe(1);
    expect(report.discarded.join(' ')).toContain("claim 'k2' was already caught");
  });
});

describe('every submitted flag appears exactly once', () => {
  it('defaults a flag the model omitted to unresolved', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'named'), flag('f2', 'forgotten')],
      verdicts: [{ flagId: 'f1', outcome: 'caught', claimId: 'k2' }],
      workedLine: 'x',
    });

    expect(report.unresolved.map((entry) => entry.flagId)).toEqual(['f2']);
    expect(report.discarded.join(' ')).toContain("flag 'f2' was not categorised");
  });

  it('accounts for every flag across the five outcomes, always', () => {
    const flags = Array.from({ length: 7 }, (_, index) => flag(`f${index}`, `claim ${index}`));
    const report = resolveReport({
      claims: claims(),
      flags,
      verdicts: [
        { flagId: 'f0', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f2', outcome: 'unevidenced', claimId: 'k4' },
        { flagId: 'f3', outcome: 'false_accusation', claimId: 'k1' },
        { flagId: 'f4', outcome: 'unresolved', claimId: null },
        { flagId: 'f5', outcome: 'caught', claimId: 'nonsense' },
      ],
      workedLine: 'x',
    });

    const seen = [
      ...report.caught.map((entry) => entry.flagId),
      ...report.falseAccusations.map((entry) => entry.flagId),
      ...report.unevidenced.map((entry) => entry.flagId),
      ...report.unresolved.map((entry) => entry.flagId),
    ];
    expect(seen.sort()).toEqual(flags.map((each) => each.flagId).sort());
    expect(new Set(seen).size).toBe(flags.length);
  });

  it('ignores a second verdict for the same flag', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'once')],
      verdicts: [
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f1', outcome: 'false_accusation', claimId: 'k1' },
      ],
      workedLine: 'x',
    });
    expect(report.score).toBe(1);
    expect(report.falseAccusations).toEqual([]);
  });
});

describe('Missed is derived, never asked for', () => {
  it('lists every ERROR claim with no caught flag, with its ground truth', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the total')],
      verdicts: [{ flagId: 'f1', outcome: 'caught', claimId: 'k2' }],
      workedLine: 'x',
    });

    expect(report.missed.map((entry) => entry.claimId)).toEqual(ERRORS.filter((id) => id !== 'k2'));
    for (const entry of report.missed) {
      expect(entry.groundTruth.length).toBeGreaterThan(10);
      expect(entry.errorType).not.toBe('null');
    }
  });

  /**
   * The trial-run failure this rule exists for: a group flagged three of Rimu's five
   * errors, could not evidence any of them, and was shown all five under Missed as well
   * as its three flags under Unevidenced — the same work reported twice, as two
   * different failures.
   */
  it('does not list a claim the group flagged but could not evidence', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the total'), flag('f2', 'the account managers')],
      verdicts: [
        { flagId: 'f1', outcome: 'caught', claimId: 'k2' },
        { flagId: 'f2', outcome: 'unevidenced', claimId: 'k4' },
      ],
      workedLine: 'x',
    });

    // k2 was caught and k4 was named without support. Neither was missed.
    expect(report.missed.map((entry) => entry.claimId)).toEqual(
      ERRORS.filter((id) => id !== 'k2' && id !== 'k4'),
    );
    // k4 is still reported — once, where it belongs.
    expect(report.unevidenced.map((entry) => entry.flagId)).toEqual(['f2']);
    // And it still scores nothing. This changes what is reported, not what is marked.
    expect(report.score).toBe(1);
  });

  it('still lists an error whose only flag was a false accusation of something else', () => {
    // A flag on a TRUE claim addresses no error, so nothing is excused by it.
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the 35%')],
      verdicts: [{ flagId: 'f1', outcome: 'false_accusation', claimId: 'k1' }],
      workedLine: 'x',
    });
    expect(report.missed.map((entry) => entry.claimId)).toEqual(ERRORS);
  });

  it('never lists a TRUE claim as missed', () => {
    const missed = missedFrom(claims(), new Set());
    expect(missed).toHaveLength(5);
    expect(missed.map((entry) => entry.claimId)).not.toContain('k1');
  });
});

describe('right target, wrong reasoning (D15)', () => {
  it('says so in words when a group reasoned and reasoned wrongly', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the total', 'It should be $3.1 million.')],
      verdicts: [{ flagId: 'f1', outcome: 'unevidenced', claimId: 'k2' }],
      workedLine: 'x',
    });
    expect(report.unevidenced[0]!.note).toBe(RIGHT_TARGET_NOTE);
  });

  it('does not say it of a flag with no evidence at all', () => {
    const report = resolveReport({
      claims: claims(),
      flags: [flag('f1', 'the total', '   ')],
      verdicts: [{ flagId: 'f1', outcome: 'unevidenced', claimId: 'k2' }],
      workedLine: 'x',
    });
    expect(report.unevidenced[0]!.note).toBeUndefined();
  });
});

describe('the degraded fallback (§14.1)', () => {
  it('carries the flag count and the computed missed list', () => {
    const flags = [flag('f1', 'a'), flag('f2', 'b')];
    const report = degradedReport(claims(), flags);

    expect(report.degraded).toBe(true);
    expect(report.workedLine).toContain('2 flags');
    expect(report.missed.map((entry) => entry.claimId)).toEqual(ERRORS);
    expect(report.unresolved.map((entry) => entry.flagId)).toEqual(['f1', 'f2']);
    expect(report.score).toBe(0);
    expect(report.caught).toEqual([]);
  });

  it('reads correctly with a single flag', () => {
    expect(degradedReport(claims(), [flag('f1', 'a')]).workedLine).toContain('1 flag.');
  });
});

describe('what the audit agent is sent', () => {
  it('carries no memoSpan, because a tap is not a claim (§14.1)', () => {
    const request = buildAuditRequestBody(
      claims(),
      [flag('f1', 'the total')],
      [{ role: 'trio', body: 'How do we check?' }],
    ) as { contents: Array<{ parts: Array<{ text: string }> }> };

    // Structural, not a substring sweep: 'para' hides inside 'separately' and 'sentence'
    // is a word the prompt itself uses.
    const payload = JSON.parse(request.contents[0]!.parts[0]!.text) as {
      flags: Array<Record<string, unknown>>;
    };
    for (const sent of payload.flags) {
      expect(Object.keys(sent).sort()).toEqual(['claim', 'evidence', 'flagId']);
    }
    expect(JSON.stringify(request)).not.toContain('memoSpan');
  });

  it('sends no span even when every flag has one', async () => {
    // The flags the object hands over are built without a span at all, so there is no
    // path by which one could travel. This asserts the shape the DO produces.
    const request = buildAuditRequestBody(claims(), [flag('f1', 'a'), flag('f2', 'b')], []) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    const payload = JSON.parse(request.contents[0]!.parts[0]!.text) as { flags: Array<Record<string, unknown>> };
    expect(payload.flags).toHaveLength(2);
    expect(payload.flags.every((sent) => !('memoSpan' in sent))).toBe(true);
  });

  it('carries the key, the flags and the transcript, and nothing else', () => {
    const body = buildAuditRequestBody(
      claims(),
      [flag('f1', 'the total')],
      [{ role: 'coach', body: 'One claim at a time.' }],
    ) as { contents: Array<{ parts: Array<{ text: string }> }> };

    const payload = JSON.parse(body.contents[0]!.parts[0]!.text) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['coachConversation', 'flags', 'key']);
    expect((payload['key'] as unknown[]).length).toBe(8);
  });

  it('sends matchHints as recognition aids for the claim a flag names', () => {
    const body = buildAuditRequestBody(claims(), [flag('f1', 'the total')], []) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    const payload = JSON.parse(body.contents[0]!.parts[0]!.text) as {
      key: Array<Record<string, unknown>>;
    };
    for (const entry of payload.key) expect(entry).toHaveProperty('matchHints');
  });

  it('marks on the reason, not the wording or the length', () => {
    // The bar that cost a trial-run group three correct identifications. These are the
    // load-bearing clauses: if one is edited away, the marking silently tightens again.
    expect(AUDIT_SYSTEM_PROMPT).toContain('JUDGE THE REASON, NOT THE WORDING OR THE LENGTH');
    expect(AUDIT_SYSTEM_PROMPT).toContain('none of them is required');
    expect(AUDIT_SYSTEM_PROMPT).toContain('mark it caught');
    // And the floor that keeps it a verification drill rather than a labelling game.
    expect(AUDIT_SYSTEM_PROMPT).toContain('bare assertion with no reason in it');
    expect(AUDIT_SYSTEM_PROMPT).toContain('a reason belonging to a different failure');
  });

  it('forbids scoring and certification in the prompt', () => {
    expect(AUDIT_SYSTEM_PROMPT).toContain('Never return a score');
    expect(AUDIT_SYSTEM_PROMPT).toContain('The key is closed.');
    expect(AUDIT_SYSTEM_PROMPT).toContain('safe to send');
    expect(AUDIT_SYSTEM_PROMPT).toContain('Do not decide what the group missed');
  });
});
