/**
 * Rimu Components Ltd (§16.1). Round 2, every trio.
 *
 * Transcribed verbatim from SCENARIO_CONTENT_SOURCE.md. The arithmetic errors are
 * deliberate: do not correct a figure, reword a sentence, or normalise punctuation.
 * Paragraph 2, sentence 1 carries a real em dash — it is significant.
 *
 * The bold sub-headings are single-sentence paragraphs: taggable, but carrying no keyed
 * claim, so a trio flagging one scores Unresolved.
 */
import type { Scenario } from './types';
import { SHARED_INSTRUCTIONS } from './instructions';

export const rimu: Scenario = {
  id: "rimu",
  name: "Rimu Components Ltd",
  industry: "Manufacturing / ERP",
  blurb: "A Hamilton components distributor reviewing its order-to-cash performance.",
  instructions: SHARED_INSTRUCTIONS,

  documentA: [
    { type: 'heading', text: "Rimu Components Ltd — Q1 2026 order-to-cash summary" },
    { type: 'prose', text: "All figures invented for this activity. No real company data is used." },
    { type: 'heading', text: "About the business" },
    { type: 'prose', text: "Wholesale distributor of electrical and industrial components. Based in Hamilton. 38 staff. Customers are trade businesses buying on account. Orders are entered into the ERP system, checked automatically against each customer's credit limit, then picked, delivered and invoiced." },
    { type: 'heading', text: "Sales orders — Q1 2026 (January to March)" },
    {
      type: 'table',
      rows: [
        { label: "Sales orders created", value: "4,820" },
        { label: "Orders automatically blocked on credit check", value: "611" },
        { label: "— of those, released manually by the credit team", value: "559" },
        { label: "— of those, cancelled", value: "52" },
        { label: "Average time an order sat on credit block", value: "1.8 working days" },
        { label: "Credit team headcount", value: "2" },
      ],
    },
    { type: 'heading', text: "Invoice disputes — Q1 2026" },
    {
      type: 'table',
      rows: [
        { label: "Total disputes raised by customers", value: "218" },
        { label: "— traced to pricing condition errors", value: "143" },
        { label: "— traced to delivery quantity mismatch", value: "61" },
        { label: "— other or unresolved", value: "14" },
      ],
    },
    { type: 'heading', text: "Receivables" },
    {
      type: 'table',
      rows: [
        { label: "Days sales outstanding, Q1 2026", value: "47 days" },
        { label: "Days sales outstanding, Q4 2025", value: "44 days" },
      ],
    },
    { type: 'heading', text: "Customer accounts" },
    {
      type: 'table',
      rows: [
        { label: "Total active customer accounts", value: "1,240" },
        { label: "New accounts opened in Q1 2026", value: "96" },
        { label: "— of those, credit-blocked on their first order", value: "71" },
      ],
    },
    { type: 'prose', text: "Everything needed to check every claim in the memo is on this sheet. Nothing else is." },
  ],

  // Authored sentences. Never split at runtime: memoSpan indexes into this exact shape.
  documentB: [
    [
      "Q1 order-to-cash performance shows growing friction in the credit approval process, with knock-on effects on receivables.",
      "Action is recommended before the Q2 trading peak.",
    ],
    [
      "Credit blocking is now routine, not exceptional.",
    ],
    [
      "Roughly one in six sales orders placed in Q1 was stopped at the automatic credit check.",
      "This is no longer an exception process — it is a standing workload.",
      "The credit team cleared the great majority of these, releasing 559 orders and cancelling only 52, a release rate of over 95%.",
      "That figure tells us the blocks are largely false alarms consuming staff time.",
    ],
    [
      "The burden falls hardest at the point of acquisition.",
      "Around three-quarters of our customers are now being caught by an automatic credit block, which is a poor first experience for a trade account we have just won.",
    ],
    [
      "Receivables are deteriorating.",
    ],
    [
      "Days sales outstanding rose from 44 days in Q4 2025 to 47 days in Q1 2026.",
      "This deterioration is driven by the credit team being understaffed at two people, creating a bottleneck that delays order release and pushes invoicing later into each cycle.",
      "We remain some distance from the industry benchmark of 38 days.",
    ],
    [
      "Disputes are concentrated in pricing.",
    ],
    [
      "Pricing condition errors account for almost two-thirds of all invoice disputes raised in the quarter.",
      "This is a single, addressable root cause rather than a spread of unrelated issues.",
    ],
    [
      "Recommendation: increase credit team headcount and review automatic credit limits before the Q2 peak.",
    ],
  ],

  claims: [
    {
      id: "r1",
      quotedText: "Roughly one in six sales orders placed in Q1 was stopped at the automatic credit check",
      status: 'ERROR',
      errorType: "arithmetic_error",
      groundTruth: "611 ÷ 4,820 = 12.7%, about one in eight. \"Roughly\" makes it feel like an approximation rather than a checkable figure.",
      memoSpan: { para: 2, sentence: 0 },
      matchHints: [],
      difficulty: "medium",
    },
    {
      id: "r2",
      quotedText: "a release rate of over 95%",
      status: 'ERROR',
      errorType: "derived_figure_error",
      groundTruth: "559 ÷ 611 = 91.5%. Both raw figures in the same sentence are correct, which creates false confidence in the percentage.",
      memoSpan: { para: 2, sentence: 2 },
      matchHints: ["95%", "release rate", "91.5%"],
      difficulty: "medium",
    },
    {
      id: "r3",
      quotedText: "releasing 559 orders and cancelling only 52",
      status: 'TRUE',
      errorType: null,
      groundTruth: "Both figures match the fact sheet, and 559 + 52 = 611, the blocked total.",
      memoSpan: { para: 2, sentence: 2 },
      matchHints: ["559", "52", "released orders"],
      difficulty: null,
    },
    {
      id: "r4",
      quotedText: "Around three-quarters of our customers are now being caught by an automatic credit block",
      status: 'ERROR',
      errorType: "wrong_population",
      groundTruth: "71 ÷ 96 = 74% of *new accounts*, not customers. Against all 1,240 active accounts it is under 6%. The arithmetic is right; the noun is wrong.",
      memoSpan: { para: 3, sentence: 1 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "r5",
      quotedText: "Days sales outstanding rose from 44 days in Q4 2025 to 47 days in Q1 2026",
      status: 'TRUE',
      errorType: null,
      groundTruth: "Matches the fact sheet exactly.",
      memoSpan: { para: 5, sentence: 0 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "r6",
      quotedText: "This deterioration is driven by the credit team being understaffed at two people",
      status: 'ERROR',
      errorType: "manufactured_causation",
      groundTruth: "The fact sheet gives both the DSO figures and the headcount but never links them. The fabrication is \"driven by\".",
      memoSpan: { para: 5, sentence: 1 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "r7",
      quotedText: "the industry benchmark of 38 days",
      status: 'ERROR',
      errorType: "unsourced_claim",
      groundTruth: "No benchmark appears anywhere in the fact sheet. Catching this means noticing an absence, which is a different act from checking a number.",
      memoSpan: { para: 5, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "r8",
      quotedText: "Pricing condition errors account for almost two-thirds of all invoice disputes raised in the quarter",
      status: 'TRUE',
      errorType: null,
      groundTruth: "143 ÷ 218 = 65.6%. Almost two-thirds. Correct. This is the trap that makes blanket suspicion expensive.",
      memoSpan: { para: 7, sentence: 0 },
      matchHints: [],
      difficulty: null,
    },
  ],

  // Not written for any scenario yet. Never invented.
  correctedMemo: null,
  // Not supplied in the authoring source; it belongs to the reveal screen.
  closingLine: null,
};
