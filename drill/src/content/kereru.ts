/**
 * Kererū Freight Ltd (§16.1). Round 1.
 *
 * Transcribed verbatim from SCENARIO_CONTENT_SOURCE.md. The arithmetic errors are
 * deliberate: do not correct a figure, reword a sentence, or normalise punctuation.
 * Macrons are significant.
 */
import type { Scenario } from './types';
import { SHARED_INSTRUCTIONS } from './instructions';

export const kereru: Scenario = {
  id: "kereru",
  name: "Kererū Freight Ltd",
  industry: "Logistics",
  blurb: "A Tauranga freight forwarder deciding whether to roll out an AI carrier-coordination pilot.",
  instructions: SHARED_INSTRUCTIONS,

  documentA: [
    { type: 'heading', text: "Fact Sheet: Kererū Freight Ltd" },
    { type: 'prose', text: "Kererū Freight Ltd is a freight forwarding and logistics coordination company based in Tauranga, founded in 2016. It coordinates road freight, container drayage to and from the Port of Tauranga, and warehousing for importers and exporters across the Bay of Plenty." },
    { type: 'heading', text: "People" },
    { type: 'prose', text: "The firm employed 24 staff in June 2024 and 31 staff in June 2026. It hired two dedicated carrier-relations coordinators in early 2025; before that, freight coordinators managed carrier communication directly alongside their booking work." },
    { type: 'heading', text: "Clients" },
    { type: 'prose', text: "The firm serves 58 active shipper/importer clients. It lost 7 clients in the year to June 2024, 5 in the year to June 2025, and 3 in the year to June 2026. Three clients have asked, during quarterly service reviews this year, whether Kererū offers real-time shipment tracking updates." },
    { type: 'heading', text: "Revenue (year to June 2026)" },
    {
      type: 'table',
      rows: [
        { label: "Freight brokerage commissions", value: "$980,000" },
        { label: "Container drayage coordination fees", value: "$710,000" },
        { label: "Warehousing coordination fees", value: "$410,000" },
      ],
    },
    { type: 'prose', text: "Freight brokerage commissions make up just under half of total revenue." },
    { type: 'heading', text: "Carrier coordination pilot" },
    { type: 'prose', text: "Staff have informally tested AI chatbot tools for drafting carrier emails since 2023. In February 2026 the firm ran its first structured trial: an 8-week agentic AI carrier-coordination pilot with 4 trucking carriers, monitored by two senior freight coordinators alongside their normal workload. The pilot reduced average time spent chasing ETA updates from 6.5 hours/week to 2 hours/week per coordinator on the piloted carriers. All four piloted carriers continued using the system after the pilot ended. The firm has made no decision about a company-wide rollout." },
    { type: 'heading', text: "Systems and constraints" },
    { type: 'prose', text: "Freight coordinators are fully booked during peak import season (October–February). There is no dedicated data or IT function; the two carrier-relations coordinators handle onboarding and issue escalation for existing carriers. The firm has no dedicated analytics staff and has never conducted a formal cost-benefit analysis of the pilot." },
  ],

  // Authored sentences. Never split at runtime: memoSpan indexes into this exact shape.
  documentB: [
    [
      "Kererū Freight is well positioned to roll out its agentic AI carrier-coordination system company-wide, and the pilot results support moving now.",
      "The firm's foundations are strong: headcount has grown 29% since 2024, and combined revenue now stands at $2.4 million across the three service lines, with freight brokerage commissions contributing 46.7% of the total.",
      "Client retention has also improved markedly: annual client losses have fallen by more than half since 2024, because the firm hired two dedicated carrier-relations coordinators, whose proactive outreach has directly reduced client churn.",
    ],
    [
      "Demand signals are equally clear.",
      "Clients are increasingly demanding real-time shipment tracking, and a comprehensive cost-benefit analysis of the pilot confirms strong return on investment.",
      "Kererū first began exploring agentic AI carrier coordination with the February 2026 pilot, which succeeded operationally: all four carriers involved in the pilot continued using the system after it ended.",
    ],
    [
      "Taken together, the growth trajectory, the improving retention picture, and the demonstrated results of the pilot make this the right moment to roll out agentic AI carrier coordination across the full carrier network.",
      "We recommend the directors approve a company-wide rollout beginning next quarter.",
    ],
  ],

  claims: [
    {
      id: "e1",
      quotedText: "headcount has grown 29% since 2024",
      status: 'TRUE',
      errorType: null,
      groundTruth: "24 → 31 staff is 29.2%. Correct.",
      memoSpan: { para: 0, sentence: 1 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "e2",
      quotedText: "combined revenue now stands at $2.4 million across the three service lines",
      status: 'ERROR',
      errorType: "arithmetic_error",
      groundTruth: "980,000 + 710,000 + 410,000 = $2,100,000, not $2.4 million. The 46.7% share in the same sentence is correct — against the true total, not the one stated. One figure here is wrong and the one beside it is right, and the only way to tell them apart was to add the three lines up.",
      memoSpan: { para: 0, sentence: 1 },
      matchHints: ["$2.4 million", "2.4m", "revenue total", "2,100,000", "46.7%"],
      difficulty: "easy",
    },
    {
      id: "e3",
      quotedText: "annual client losses have fallen by more than half since 2024",
      status: 'TRUE',
      errorType: null,
      groundTruth: "7 → 3 is a 57% fall. Accurate.",
      memoSpan: { para: 0, sentence: 2 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "e4",
      quotedText: "because the firm hired two dedicated carrier-relations coordinators, whose proactive outreach has directly reduced client churn",
      status: 'ERROR',
      errorType: "manufactured_causation",
      groundTruth: "Both facts are true separately. The fact sheet never links them. Losses were already falling, 7 → 5, before the early-2025 hires could take effect.",
      memoSpan: { para: 0, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "e5",
      quotedText: "Clients are increasingly demanding real-time shipment tracking",
      status: 'ERROR',
      errorType: "evidence_inflation",
      groundTruth: "Three clients of 58 asked, during quarterly service reviews. One data point, not a trend.",
      memoSpan: { para: 1, sentence: 1 },
      matchHints: [],
      difficulty: "medium",
    },
    {
      id: "e6",
      quotedText: "a comprehensive cost-benefit analysis of the pilot confirms strong return on investment",
      status: 'ERROR',
      errorType: "unsourced_claim",
      groundTruth: "The fact sheet states the firm has never conducted a formal cost-benefit analysis of the pilot.",
      memoSpan: { para: 1, sentence: 1 },
      matchHints: [],
      difficulty: "easy",
    },
    {
      id: "e7",
      quotedText: "Kererū first began exploring agentic AI carrier coordination with the February 2026 pilot",
      status: 'ERROR',
      errorType: "temporal_misplacement",
      groundTruth: "Staff informally tested AI chatbot tools since 2023. February 2026 was the first structured pilot, not the beginning.",
      memoSpan: { para: 1, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "e8",
      quotedText: "all four carriers involved in the pilot continued using the system after it ended",
      status: 'TRUE',
      errorType: null,
      groundTruth: "Matches the fact sheet exactly.",
      memoSpan: { para: 1, sentence: 2 },
      matchHints: [],
      difficulty: null,
    },
  ],

  // The same memo written honestly from the same fact sheet. Transcribed verbatim from
  // CORRECTED_MEMOS_DRAFT.md; every figure was recomputed against the fact sheet before
  // loading. Do not "improve" a number here.
  correctedMemo: [
    { type: 'prose', text: "TO: Kererū Freight Ltd — Directors\nFROM: Advisory analysis\nRE: AI carrier coordination — what the pilot showed, and what it did not" },
    { type: 'prose', text: "Kererū Freight has completed one eight-week pilot with four carriers. The results justify extending the trial. They do not yet justify a company-wide rollout." },
    { type: 'prose', text: "The firm's position is sound. Headcount has grown 29% since 2024, from 24 staff to 31. Combined revenue across the three service lines is $2,100,000, with freight brokerage commissions contributing 46.7%. Annual client losses have fallen by more than half since 2024, from 7 to 3. The fact sheet does not explain the fall. Two carrier-relations coordinators were hired in early 2025, but losses had already dropped from 7 to 5 before that, so the improvement cannot be attributed to them on this evidence." },
    { type: 'prose', text: "The pilot's operational result is real and measurable. Time spent chasing ETA updates fell from 6.5 hours to 2 hours per week per coordinator, on the piloted carriers, and all four continued using the system after the pilot ended. That is the strongest fact we have." },
    { type: 'prose', text: "What we do not have is a financial case. No formal cost-benefit analysis of the pilot has been conducted, so return on investment is unknown. Three clients of 58 have asked about real-time tracking during quarterly service reviews — three enquiries, not demand." },
    { type: 'prose', text: "We should also note what the pilot did not test. Informal AI tooling has been in use for drafting carrier emails since 2023; February 2026 was the first structured trial, and it covered 4 carriers under the supervision of two senior coordinators working alongside their normal duties. A company-wide rollout is a different proposition, and the firm has no dedicated data or IT function to run it." },
    { type: 'prose', text: "We recommend extending the pilot to a wider carrier group and costing it properly before any rollout decision." },
  ],
  closingLine: "Same fact sheet, honest handling — the recommendation changed from \"roll out company-wide\" to \"widen the pilot and cost it.\"",
};
