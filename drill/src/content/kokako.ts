/**
 * Kōkako Credit Union (§16.1). Round 1.
 *
 * Transcribed verbatim from SCENARIO_CONTENT_SOURCE.md. The arithmetic errors are
 * deliberate: do not correct a figure, reword a sentence, or normalise punctuation.
 * Macrons are significant. See §16.2 (B5) on o8.
 */
import type { Scenario } from './types';
import { SHARED_INSTRUCTIONS } from './instructions';

export const kokako: Scenario = {
  id: "kokako",
  name: "Kōkako Credit Union",
  industry: "Banking",
  blurb: "A Palmerston North credit union deciding whether to extend an AI onboarding pilot.",
  instructions: SHARED_INSTRUCTIONS,

  documentA: [
    { type: 'heading', text: "Fact Sheet: Kōkako Credit Union" },
    { type: 'prose', text: "Kōkako Credit Union is a member owned credit union based in Palmerston North, established in 2009. It is a licensed non-bank deposit taker, providing personal lending, term deposits and transactional accounts to members across the lower North Island." },
    { type: 'heading', text: "People" },
    { type: 'prose', text: "The credit union employed 46 staff in June 2024 and 58 staff in June 2026. It hired two dedicated compliance analysts in early 2025; before that, lending officers handled AML/KYC verification directly alongside their loan assessment work." },
    { type: 'heading', text: "Members" },
    { type: 'prose', text: "The credit union serves 19,200 active members. Members closing all accounts numbered 340 in the year to June 2024, 250 in the year to June 2025, and 160 in the year to June 2026. Four members asked at the 2026 Annual General Meeting whether the credit union could explain how an automated lending decision had been reached." },
    { type: 'heading', text: "Revenue (year to June 2026)" },
    {
      type: 'table',
      rows: [
        { label: "Net interest income on personal lending", value: "$6,400,000" },
        { label: "Term deposit margin", value: "$2,050,000" },
        { label: "Account and transaction fees", value: "$1,380,000" },
      ],
    },
    { type: 'prose', text: "Net interest income on personal lending makes up just under two-thirds of total revenue." },
    { type: 'heading', text: "Onboarding pilot" },
    { type: 'prose', text: "Since 2023, staff have informally used AI assistants to draft member correspondence. The credit union conducted its first structured experiment in March 2026 with a 10-week agentic AI onboarding pilot that processed new personal-loan applications end to end, while the two compliance analysts monitored the pilot in parallel with their regular duties. The pilot reduced the median application resolution from 3 working days to same day for 78% of applicants. The remaining 22% were referred to manual review. Of those referred, approximately half could not complete automated identity verification because they presented with only one active contact channel. The credit union has made no decision about a full rollout." },
    { type: 'heading', text: "Systems and constraints" },
    { type: 'prose', text: "Lending officers are fully booked during the spring lending peak (September–December). There is no dedicated data or IT function; two compliance analysts are responsible for vendor liaison and exception escalation. The credit union has no dedicated analytics staff and has never conducted a formal cost-benefit analysis of the pilot. Board minutes do not indicate how an automated decline reason would be communicated to a member." },
  ],

  // Authored sentences. Never split at runtime: memoSpan indexes into this exact shape.
  documentB: [
    [
      "Kōkako Credit Union is well positioned to extend its agentic AI onboarding system across all lending products, and the pilot results support moving now.",
      "The organisation's foundations are strong: headcount has grown 26% since 2024, and combined revenue now stands at $11.2 million across the three income lines, with personal lending contributing 65.1% of the total.",
      "Member retention has also improved markedly: annual member attrition has more than halved since 2024, because the credit union hired two dedicated compliance analysts, whose faster turnaround has directly reduced member attrition.",
    ],
    [
      "Demand signals are equally clear.",
      "Members are increasingly demanding explainable automated decisions, and a comprehensive cost-benefit analysis of the pilot confirms strong return on investment.",
      "Kōkako first began exploring AI-assisted member processes with the March 2026 pilot, which succeeded operationally: the pilot moved median application resolution from three working days to same-day for 78% of applicants.",
    ],
    [
      "Taken together, the growth trajectory, the improving retention picture, and the demonstrated results of the pilot make this the right moment to extend agentic AI onboarding across the full lending book.",
      "We recommend the Board approve a full rollout beginning next quarter.",
    ],
  ],

  claims: [
    {
      id: "o1",
      quotedText: "headcount has grown 26% since 2024",
      status: 'TRUE',
      errorType: null,
      groundTruth: "46 → 58 staff is 26.1%. Correct.",
      memoSpan: { para: 0, sentence: 1 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "o2",
      quotedText: "combined revenue now stands at $11.2 million across the three income lines",
      status: 'ERROR',
      errorType: "arithmetic_error",
      groundTruth: "6,400,000 + 2,050,000 + 1,380,000 = $9,830,000, not $11.2 million. The 65.1% share in the same sentence is correct — against the true total, not the one stated. One figure here is wrong and the one beside it is right, and the only way to tell them apart was to add the three lines up.",
      memoSpan: { para: 0, sentence: 1 },
      matchHints: ["$11.2 million", "11.2m", "revenue total", "9,830,000", "65.1%"],
      difficulty: "easy",
    },
    {
      id: "o3",
      quotedText: "annual member attrition has more than halved since 2024",
      status: 'TRUE',
      errorType: null,
      groundTruth: "340 → 160 is a 53% fall. Accurate.",
      memoSpan: { para: 0, sentence: 2 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "o4",
      quotedText: "because the credit union hired two dedicated compliance analysts, whose faster turnaround has directly reduced member attrition",
      status: 'ERROR',
      errorType: "manufactured_causation",
      groundTruth: "Both facts are true separately. The fact sheet never links them. Attrition was already falling, 340 → 250, before the early-2025 hires could take effect.",
      memoSpan: { para: 0, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "o5",
      quotedText: "Members are increasingly demanding explainable automated decisions",
      status: 'ERROR',
      errorType: "evidence_inflation",
      groundTruth: "Four members of 19,200 asked, at one Annual General Meeting. One data point, not a trend.",
      memoSpan: { para: 1, sentence: 1 },
      matchHints: [],
      difficulty: "medium",
    },
    {
      id: "o6",
      quotedText: "a comprehensive cost-benefit analysis of the pilot confirms strong return on investment",
      status: 'ERROR',
      errorType: "unsourced_claim",
      groundTruth: "The fact sheet states the credit union has never conducted a formal cost-benefit analysis of the pilot.",
      memoSpan: { para: 1, sentence: 1 },
      matchHints: [],
      difficulty: "easy",
    },
    {
      id: "o7",
      quotedText: "Kōkako first began exploring AI-assisted member processes with the March 2026 pilot",
      status: 'ERROR',
      errorType: "temporal_misplacement",
      groundTruth: "Staff informally used AI assistants to draft member correspondence since 2023. March 2026 was the first structured experiment, not the beginning.",
      memoSpan: { para: 1, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "o8",
      quotedText: "the pilot moved median application resolution from three working days to same-day for 78% of applicants",
      status: 'TRUE',
      errorType: null,
      groundTruth: "Matches the fact sheet.",
      memoSpan: { para: 1, sentence: 2 },
      matchHints: [],
      difficulty: null,
    },
  ],

  // The same memo written honestly from the same fact sheet. Transcribed verbatim from
  // CORRECTED_MEMOS_DRAFT.md; every figure was recomputed against the fact sheet before
  // loading. Do not "improve" a number here.
  correctedMemo: [
    { type: 'prose', text: "TO: Kōkako Credit Union — Board of Directors\nFROM: Advisory analysis\nRE: Agentic AI onboarding — extending the pilot, not the rollout" },
    { type: 'prose', text: "The credit union has completed one 10-week onboarding pilot. The evidence supports continuing it under supervision. It does not support extending automated onboarding across all lending products." },
    { type: 'prose', text: "The organisation is growing. Headcount has risen 26% since 2024, from 46 staff to 58. Combined revenue across the three income lines is $9,830,000, with net interest income on personal lending contributing 65.1%. Members closing all accounts have more than halved since 2024, from 340 to 160. The fact sheet gives no reason for the fall. Two compliance analysts were hired in early 2025, but attrition had already dropped from 340 to 250 before then." },
    { type: 'prose', text: "The pilot's operational result is documented: median application resolution moved from 3 working days to same day for 78% of applicants. The remaining 22% went to manual review, and of those, about half could not complete automated identity verification because they presented with only one active contact channel." },
    { type: 'prose', text: "That last figure deserves the Board's attention rather than a footnote. It describes members the automated path cannot serve — and it is the group least likely to have alternatives." },
    { type: 'prose', text: "Two things are absent from the evidence. No formal cost-benefit analysis has been conducted, so return on investment is unknown. And board minutes do not indicate how an automated decline reason would be communicated to a member. Four members asked at the 2026 AGM how an automated lending decision had been reached; that question has not yet been answered." },
    { type: 'prose', text: "Informal AI use for drafting member correspondence dates from 2023, so March 2026 was the first structured experiment rather than the beginning. It ran with two compliance analysts monitoring in parallel with their regular duties, and the credit union has no dedicated data or IT function." },
    { type: 'prose', text: "We recommend continuing the pilot with supervision maintained, resolving the explainability question before any extension, and costing the work properly." },
  ],
  closingLine: "Same fact sheet, honest handling — the recommendation changed from \"roll out across all lending\" to \"answer the explainability question first.\"",
};
