import { describe, expect, it } from 'vitest';
import { assertValidScenario, ScenarioContentError, validateScenario } from '../src/content/validate';
import type { Claim, Scenario } from '../src/content/types';

/**
 * Deliberately synthetic fixtures. These are NOT scenario content — they are the
 * smallest shape that exercises each rule, with obviously fake text so nobody mistakes
 * them for the real memos.
 */

const documentB = [
  ['Alpha grew fast this year.', 'Revenue reached one hundred dollars.'],
  ['The team doubled in size.', 'Costs fell by half.', 'Nothing else happened.'],
];

const claim = (over: Partial<Claim> & Pick<Claim, 'id'>): Claim => ({
  quotedText: 'Alpha grew fast',
  status: 'TRUE',
  errorType: null,
  groundTruth: 'It did.',
  memoSpan: { para: 0, sentence: 0 },
  matchHints: [],
  difficulty: null,
  ...over,
});

/** Five ERROR claims and three TRUE ones, every quote really present. */
const validClaims = (): Claim[] => [
  claim({ id: 'e1', status: 'ERROR', errorType: 'arithmetic_error', quotedText: 'one hundred dollars', memoSpan: { para: 0, sentence: 1 } }),
  claim({ id: 'e2', status: 'ERROR', errorType: 'manufactured_causation', quotedText: 'doubled in size', memoSpan: { para: 1, sentence: 0 } }),
  claim({ id: 'e3', status: 'ERROR', errorType: 'unsourced_claim', quotedText: 'Costs fell', memoSpan: { para: 1, sentence: 1 } }),
  claim({ id: 'e4', status: 'ERROR', errorType: 'evidence_inflation', quotedText: 'by half', memoSpan: { para: 1, sentence: 1 } }),
  claim({ id: 'e5', status: 'ERROR', errorType: 'temporal_misplacement', quotedText: 'this year', memoSpan: { para: 0, sentence: 0 } }),
  claim({ id: 't1', quotedText: 'Alpha grew fast', memoSpan: { para: 0, sentence: 0 } }),
  claim({ id: 't2', quotedText: 'Revenue reached', memoSpan: { para: 0, sentence: 1 } }),
  claim({ id: 't3', quotedText: 'Nothing else happened', memoSpan: { para: 1, sentence: 2 } }),
];

const fixture = (over: Partial<Scenario> = {}): Scenario => ({
  id: 'fixture',
  name: 'Fixture Ltd',
  industry: 'Testing',
  blurb: 'A synthetic scenario used only by the validator tests.',
  instructions: 'Find what the memo gets wrong.',
  documentA: [
    { type: 'heading', text: 'Fact sheet' },
    { type: 'prose', text: 'Alpha grew.' },
  ],
  documentB: documentB.map((paragraph) => [...paragraph]),
  claims: validClaims(),
  correctedMemo: null,
  closingLine: null,
  ...over,
});

const withClaims = (transform: (claims: Claim[]) => Claim[]): Scenario =>
  fixture({ claims: transform(validClaims()) });

/* ------------------------------------------------------------------------ */

describe('a well-formed scenario', () => {
  it('passes with no problems', () => {
    expect(validateScenario(fixture())).toEqual([]);
    expect(() => assertValidScenario(fixture())).not.toThrow();
  });

  it('accepts several claims sharing one sentence', () => {
    // e3 and e4 both point at paragraph 1, sentence 1. That is intended (§8.2).
    const sharing = validClaims().filter((c) => c.memoSpan.para === 1 && c.memoSpan.sentence === 1);
    expect(sharing).toHaveLength(2);
    expect(validateScenario(fixture())).toEqual([]);
  });

  it('accepts a scenario with neither a corrected memo nor a closing line', () => {
    expect(validateScenario(fixture({ correctedMemo: null, closingLine: null }))).toEqual([]);
  });

  it('accepts a scenario with both', () => {
    expect(
      validateScenario(
        fixture({ correctedMemo: [{ type: 'prose', text: 'Told straight.' }], closingLine: 'That is what changed.' }),
      ),
    ).toEqual([]);
  });
});

describe('claim counts', () => {
  it('rejects fewer than eight claims', () => {
    const problems = validateScenario(withClaims((claims) => claims.slice(0, 7)));
    expect(problems.join('\n')).toContain('expected 8 claims, found 7');
  });

  it('rejects more than eight claims', () => {
    const problems = validateScenario(
      withClaims((claims) => [...claims, claim({ id: 'extra', quotedText: 'Alpha grew fast' })]),
    );
    expect(problems.join('\n')).toContain('expected 8 claims, found 9');
  });

  it('rejects the wrong ERROR / TRUE split', () => {
    const problems = validateScenario(
      withClaims((claims) =>
        claims.map((c) => (c.id === 't1' ? { ...c, status: 'ERROR' as const, errorType: 'unsourced_claim' as const } : c)),
      ),
    );
    expect(problems.join('\n')).toContain('expected 5 ERROR claims, found 6');
    expect(problems.join('\n')).toContain('expected 3 TRUE claims, found 2');
  });
});

describe('error types (§15)', () => {
  it('rejects an ERROR with no errorType', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 'e1' ? { ...c, errorType: null } : c))),
    );
    expect(problems.join('\n')).toContain("claim 'e1'");
    expect(problems.join('\n')).toContain('ERROR with no errorType');
  });

  it('rejects an errorType outside the vocabulary', () => {
    const problems = validateScenario(
      withClaims((claims) =>
        claims.map((c) => (c.id === 'e2' ? { ...c, errorType: 'invented_causal_link' as never } : c)),
      ),
    );
    expect(problems.join('\n')).toContain('not in the §15 vocabulary');
  });

  it('rejects a TRUE claim carrying an errorType', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 't2' ? { ...c, errorType: 'arithmetic_error' as const } : c))),
    );
    expect(problems.join('\n')).toContain('is TRUE but carries errorType');
  });
});

describe('memoSpan resolution', () => {
  it('rejects a paragraph index past the end of documentB', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 'e1' ? { ...c, memoSpan: { para: 9, sentence: 0 } } : c))),
    );
    expect(problems.join('\n')).toContain('points at paragraph 9, but documentB has 2');
  });

  it('rejects a sentence index past the end of its paragraph', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 'e1' ? { ...c, memoSpan: { para: 0, sentence: 5 } } : c))),
    );
    expect(problems.join('\n')).toContain('points at sentence 5, but paragraph 0 has 2');
  });

  it('rejects a missing or non-integer memoSpan', () => {
    const problems = validateScenario(
      withClaims((claims) =>
        claims.map((c) => (c.id === 'e1' ? { ...c, memoSpan: { para: 0.5, sentence: 0 } } : c)),
      ),
    );
    expect(problems.join('\n')).toContain('no usable memoSpan');
  });
});

describe('quotedText must really be in the memo', () => {
  it('rejects a quote that appears nowhere in the sentence it points at', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 'e1' ? { ...c, quotedText: 'two hundred dollars' } : c))),
    );
    expect(problems.join('\n')).toContain('does not appear in the sentence it points at');
  });

  it('rejects a quote that is in the memo but in a different sentence', () => {
    // The text exists in paragraph 1, sentence 0 — but this claim points at paragraph 0.
    const problems = validateScenario(
      withClaims((claims) =>
        claims.map((c) => (c.id === 'e1' ? { ...c, quotedText: 'doubled in size', memoSpan: { para: 0, sentence: 1 } } : c)),
      ),
    );
    expect(problems.join('\n')).toContain('does not appear in the sentence it points at');
  });

  it('is exact, not fuzzy: a changed figure is caught', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 'e1' ? { ...c, quotedText: 'one hundred Dollars' } : c))),
    );
    expect(problems.join('\n')).toContain('does not appear in the sentence it points at');
  });
});

describe('the reveal needs both halves or neither', () => {
  it('rejects a corrected memo with no closing line', () => {
    const problems = validateScenario(
      fixture({ correctedMemo: [{ type: 'prose', text: 'Told straight.' }], closingLine: null }),
    );
    expect(problems.join('\n')).toContain('has a correctedMemo but no closingLine');
  });

  it('rejects a closing line with no corrected memo', () => {
    const problems = validateScenario(fixture({ correctedMemo: null, closingLine: 'That is what changed.' }));
    expect(problems.join('\n')).toContain('has a closingLine but no correctedMemo');
  });

  it('rejects an empty corrected memo or a blank closing line', () => {
    expect(validateScenario(fixture({ correctedMemo: [], closingLine: 'x' })).join('\n')).toContain(
      'correctedMemo is present but empty',
    );
    expect(
      validateScenario(fixture({ correctedMemo: [{ type: 'prose', text: 'a' }], closingLine: '   ' })).join('\n'),
    ).toContain('closingLine is present but blank');
  });
});

describe('claim ids', () => {
  it('rejects two claims sharing an id', () => {
    const problems = validateScenario(
      withClaims((claims) => claims.map((c) => (c.id === 't3' ? { ...c, id: 't1' } : c))),
    );
    expect(problems.join('\n')).toContain("duplicate claim id 't1'");
  });
});

describe('failing loudly', () => {
  it('throws a ScenarioContentError listing every problem at once', () => {
    const broken = withClaims((claims) =>
      claims.slice(0, 7).map((c) => (c.id === 'e1' ? { ...c, quotedText: 'nowhere at all' } : c)),
    );

    expect(() => assertValidScenario(broken)).toThrow(ScenarioContentError);
    try {
      assertValidScenario(broken);
      expect.unreachable('should have thrown');
    } catch (caught) {
      const error = caught as ScenarioContentError;
      expect(error.problems.length).toBeGreaterThan(1);
      expect(error.message).toContain('Scenario content is invalid');
    }
  });
});
