/**
 * Scenario content validation.
 *
 * Run at load, not on demand. A scenario whose claim key has drifted out of step with
 * its memo is the failure that matters here: the marking agent would grade against text
 * that is not in the document, in front of a class, and nothing would look wrong until
 * the reports came out. So the loader refuses to start rather than serving content it
 * cannot vouch for.
 */
import { ERROR_TYPES, type Claim, type ErrorType, type Scenario } from './types';

export const EXPECTED_CLAIM_COUNT = 8;
export const EXPECTED_ERROR_COUNT = 5;
export const EXPECTED_TRUE_COUNT = 3;

const isErrorType = (value: unknown): value is ErrorType =>
  typeof value === 'string' && (ERROR_TYPES as readonly string[]).includes(value);

/** Where a claim sits, for a message someone has to read at 8am on delivery day. */
const where = (claim: Claim): string =>
  `claim '${claim.id}' (para ${claim.memoSpan?.para}, sentence ${claim.memoSpan?.sentence})`;

/**
 * Returns every problem found, not just the first: a content author fixing one error at
 * a time across four scenarios would be there all morning.
 */
export const validateScenario = (scenario: Scenario): string[] => {
  const problems: string[] = [];
  const label = `scenario '${scenario.id}'`;

  /* -- shape ------------------------------------------------------------- */

  if (scenario.claims.length !== EXPECTED_CLAIM_COUNT) {
    problems.push(`${label}: expected ${EXPECTED_CLAIM_COUNT} claims, found ${scenario.claims.length}`);
  }

  const errors = scenario.claims.filter((claim) => claim.status === 'ERROR');
  const trues = scenario.claims.filter((claim) => claim.status === 'TRUE');

  if (errors.length !== EXPECTED_ERROR_COUNT) {
    problems.push(`${label}: expected ${EXPECTED_ERROR_COUNT} ERROR claims, found ${errors.length}`);
  }
  if (trues.length !== EXPECTED_TRUE_COUNT) {
    problems.push(`${label}: expected ${EXPECTED_TRUE_COUNT} TRUE claims, found ${trues.length}`);
  }

  /* -- unique ids -------------------------------------------------------- */

  const seen = new Set<string>();
  for (const claim of scenario.claims) {
    if (seen.has(claim.id)) problems.push(`${label}: duplicate claim id '${claim.id}'`);
    seen.add(claim.id);
  }

  /* -- error types (§15) -------------------------------------------------- */

  for (const claim of scenario.claims) {
    if (claim.status === 'ERROR') {
      if (claim.errorType === null || claim.errorType === undefined) {
        problems.push(`${label}: ${where(claim)} is an ERROR with no errorType`);
      } else if (!isErrorType(claim.errorType)) {
        problems.push(`${label}: ${where(claim)} has errorType '${claim.errorType}', which is not in the §15 vocabulary`);
      }
    } else if (claim.errorType !== null) {
      problems.push(`${label}: ${where(claim)} is TRUE but carries errorType '${claim.errorType}'`);
    }
  }

  /* -- memoSpan resolves, and the quote is really there -------------------- */

  for (const claim of scenario.claims) {
    const span = claim.memoSpan;
    if (!span || !Number.isInteger(span.para) || !Number.isInteger(span.sentence)) {
      problems.push(`${label}: ${where(claim)} has no usable memoSpan`);
      continue;
    }

    const paragraph = scenario.documentB[span.para];
    if (paragraph === undefined) {
      problems.push(
        `${label}: ${where(claim)} points at paragraph ${span.para}, but documentB has ${scenario.documentB.length}`,
      );
      continue;
    }

    const sentence = paragraph[span.sentence];
    if (sentence === undefined) {
      problems.push(
        `${label}: ${where(claim)} points at sentence ${span.sentence}, but paragraph ${span.para} has ${paragraph.length}`,
      );
      continue;
    }

    // The one that catches a key drifting away from the memo it grades.
    if (!sentence.includes(claim.quotedText)) {
      problems.push(
        `${label}: ${where(claim)} quotes "${claim.quotedText}", which does not appear in the sentence it points at`,
      );
    }
  }

  /* -- the reveal pair (§10.3) ------------------------------------------- */

  // Both null is a scenario whose reveal has not been written; both present is one that
  // is ready. One without the other is a reveal screen with half a payoff on it, which
  // is the kind of thing nobody notices until it is projected.
  const hasMemo = scenario.correctedMemo !== null;
  const hasClosing = scenario.closingLine !== null;
  if (hasMemo !== hasClosing) {
    problems.push(
      hasMemo
        ? `${label}: has a correctedMemo but no closingLine; the reveal needs both or neither`
        : `${label}: has a closingLine but no correctedMemo; the reveal needs both or neither`,
    );
  }
  if (hasMemo && scenario.correctedMemo!.length === 0) {
    problems.push(`${label}: correctedMemo is present but empty`);
  }
  if (hasClosing && scenario.closingLine!.trim() === '') {
    problems.push(`${label}: closingLine is present but blank`);
  }

  return problems;
};

export class ScenarioContentError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Scenario content is invalid:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ScenarioContentError';
    this.problems = problems;
  }
}

/** Throws on the first invalid scenario. Called at module load, never lazily. */
export const assertValidScenario = (scenario: Scenario): Scenario => {
  const problems = validateScenario(scenario);
  if (problems.length > 0) throw new ScenarioContentError(problems);
  return scenario;
};
