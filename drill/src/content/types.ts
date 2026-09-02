/**
 * Scenario content types (§8, §8.1, §8.2, §15).
 *
 * Scenario content is server-owned and is NOT stored in the Durable Object: it is
 * authored here, loaded at module load, and never written to SQLite. That is what makes
 * "scenario is data, not code" (D20) enforceable — the data lives in typed modules and
 * nothing anywhere branches on a scenario id.
 *
 * These types are separate from ../types.ts, which describes storage rows.
 */

/** §15. The same string in every scenario, or the pooled chart does not merge. */
export const ERROR_TYPES = [
  'arithmetic_error',
  'manufactured_causation',
  'unsourced_claim',
  'evidence_inflation',
  'temporal_misplacement',
  'wrong_population',
  'derived_figure_error',
] as const;

export type ErrorType = (typeof ERROR_TYPES)[number];

export type ClaimStatus = 'ERROR' | 'TRUE';

export type Difficulty = 'easy' | 'medium' | 'hard';

/* -- Document A (§8.1) ---------------------------------------------------- */

export interface TableRow {
  label: string;
  value: string;
}

export type Block =
  | { type: 'heading'; text: string }
  | { type: 'prose'; text: string }
  | { type: 'table'; caption?: string; rows: TableRow[] };

/* -- Document B ------------------------------------------------------------ */

/**
 * One paragraph, as an explicit array of sentences.
 *
 * Authored, never split at runtime. The memos contain "$2.7 million.", "Ltd." and
 * "46.7%", and any sentence splitter eventually cuts in the wrong place — which would
 * silently move every memoSpan after the cut.
 */
export type Paragraph = string[];

/** Points at one authored sentence: documentB[para][sentence]. */
export interface MemoSpan {
  para: number;
  sentence: number;
}

/* -- Claims (§8, §8.2) ----------------------------------------------------- */

export interface Claim {
  id: string;
  /** Must appear verbatim in the sentence memoSpan points at. */
  quotedText: string;
  status: ClaimStatus;
  /** §15 vocabulary. Null exactly when status is TRUE. */
  errorType: ErrorType | null;
  groundTruth: string;
  /**
   * Many claims may share one sentence, and that is intended: in every round-1 memo the
   * revenue sentence carries both a wrong dollar figure and a correct percentage, and
   * Rimu's release sentence carries correct raw figures and a wrong derived percentage.
   */
  memoSpan: MemoSpan;
  matchHints: string[];
  difficulty: Difficulty | null;
}

/* -- Scenario -------------------------------------------------------------- */

export interface Scenario {
  id: string;
  name: string;
  industry: string;
  blurb: string;
  /** Shown with the documents on /drill. §10.3 returns it alongside them. */
  instructions: string;
  documentA: Block[];
  documentB: Paragraph[];
  /** Exactly 8: 5 ERROR + 3 TRUE (§8.2). */
  claims: Claim[];
  /** Null until the corrected memo has been written. Never invented. */
  correctedMemo: Block[] | null;
  /**
   * Null until written. §8 types this as a string, but the authoring source supplies
   * none for any scenario — it belongs to the reveal screen, which is a later phase.
   */
  closingLine: string | null;
}
