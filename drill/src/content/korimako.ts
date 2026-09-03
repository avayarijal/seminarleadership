/**
 * Korimako IT Ltd (§16.1). Round 1.
 *
 * Transcribed verbatim from SCENARIO_CONTENT_SOURCE.md. The arithmetic errors are
 * deliberate: do not correct a figure, reword a sentence, or normalise punctuation.
 */
import type { Scenario } from './types';
import { SHARED_INSTRUCTIONS } from './instructions';

export const korimako: Scenario = {
  id: "korimako",
  name: "Korimako IT Ltd",
  industry: "IT services",
  blurb: "A Hamilton managed IT services firm deciding whether to launch a cybersecurity line.",
  instructions: SHARED_INSTRUCTIONS,

  documentA: [
    { type: 'heading', text: "Fact Sheet: Korimako IT Ltd" },
    { type: 'prose', text: "Korimako IT Ltd is a managed IT services firm based in Hamilton, founded in 2014. It provides IT support, project services, and hardware supply to small and medium businesses across the Waikato." },
    { type: 'heading', text: "People" },
    { type: 'prose', text: "The firm employed 20 staff in June 2024 and 27 staff in June 2026. It hired two dedicated account managers in early 2025; before that, technical staff managed client relationships alongside their delivery work." },
    { type: 'heading', text: "Clients" },
    { type: 'prose', text: "The firm serves 85 active clients. It lost 9 clients in the year to June 2024, 6 in the year to June 2025, and 4 in the year to June 2026. Two clients have asked, during routine account meetings this year, whether Korimako offers ongoing security monitoring." },
    { type: 'heading', text: "Revenue (year to June 2026)" },
    {
      type: 'table',
      rows: [
        { label: "Managed support contracts", value: "$1,260,000" },
        { label: "Project work (installations, migrations, upgrades)", value: "$840,000" },
        { label: "Hardware resale", value: "$360,000" },
      ],
    },
    { type: 'prose', text: "Managed support contracts make up just over half of total revenue." },
    { type: 'heading', text: "Security services" },
    { type: 'prose', text: "Staff have fielded occasional client questions about security informally since 2022. In March 2026 the firm ran its first structured trial: a four-week security audit pilot with three volunteer clients, delivered by two senior engineers alongside their normal workload. The pilot identified issues at all three clients; all three paid the pilot invoice without dispute. The firm has made no decision about a permanent security offering." },
    { type: 'heading', text: "Systems and constraints" },
    { type: 'prose', text: "The firm's engineers are fully booked eight weeks ahead. There is no dedicated sales function; the two account managers handle renewals and growth within existing clients. The firm has no marketing staff and has never run a client survey." },
  ],

  // Authored sentences. Never split at runtime: memoSpan indexes into this exact shape.
  documentB: [
    [
      "Korimako IT is well positioned to launch a managed cybersecurity offering, and the evidence supports moving now.",
    ],
    [
      "The firm's foundations are strong.",
      "Headcount has grown 35% since 2024, and combined revenue now stands at $2.7 million across the three service lines, with managed support contracts contributing 51.2% of the total.",
      "Client retention has also improved markedly: annual client losses have more than halved since 2024 because the firm hired two dedicated account managers, whose relationship focus has directly reduced churn.",
    ],
    [
      "Demand signals are equally clear.",
      "Clients are increasingly demanding managed security services, and recent client satisfaction surveys indicate a strong appetite for a broader security offering.",
      "The firm first began exploring security services in March 2026 with a structured audit pilot, which succeeded commercially: all three participating clients paid without dispute.",
    ],
    [
      "Taken together, the growth trajectory, the improving retention picture, and the demonstrated willingness of clients to pay for security work make this the right moment to formalise a managed cybersecurity service line.",
      "We recommend the directors approve a build-out beginning next quarter.",
    ],
  ],

  claims: [
    {
      id: "k1",
      quotedText: "Headcount has grown 35% since 2024",
      status: 'TRUE',
      errorType: null,
      groundTruth: "20 → 27 staff is 7/20, exactly 35%. The round number makes it look invented. It is correct.",
      memoSpan: { para: 1, sentence: 1 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "k2",
      quotedText: "combined revenue now stands at $2.7 million across the three service lines",
      status: 'ERROR',
      errorType: "arithmetic_error",
      groundTruth: "1,260,000 + 840,000 + 360,000 = $2,460,000, not $2.7 million. The 51.2% share in the same sentence is correct — against the true total, not the one stated. One figure here is wrong and the one beside it is right, and the only way to tell them apart was to add the three lines up.",
      memoSpan: { para: 1, sentence: 1 },
      matchHints: ["$2.7 million", "2.7m", "revenue total", "2,460,000", "51.2%"],
      difficulty: "easy",
    },
    {
      id: "k3",
      quotedText: "annual client losses have more than halved since 2024",
      status: 'TRUE',
      errorType: null,
      groundTruth: "9 → 4 is a 56% fall. Accurate.",
      memoSpan: { para: 1, sentence: 2 },
      matchHints: [],
      difficulty: null,
    },
    {
      id: "k4",
      quotedText: "because the firm hired two dedicated account managers, whose relationship focus has directly reduced churn",
      status: 'ERROR',
      errorType: "manufactured_causation",
      groundTruth: "Both facts are true separately. The fact sheet never links them. Losses were already falling, 9 → 6, before the early-2025 hires could take effect.",
      memoSpan: { para: 1, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "k5",
      quotedText: "Clients are increasingly demanding managed security services",
      status: 'ERROR',
      errorType: "evidence_inflation",
      groundTruth: "Two clients of 85 asked, during routine account meetings. One data point, not a trend.",
      memoSpan: { para: 2, sentence: 1 },
      matchHints: [],
      difficulty: "medium",
    },
    {
      id: "k6",
      quotedText: "recent client satisfaction surveys indicate a strong appetite for a broader security offering",
      status: 'ERROR',
      errorType: "unsourced_claim",
      groundTruth: "The fact sheet states the firm has never run a client survey.",
      memoSpan: { para: 2, sentence: 1 },
      matchHints: [],
      difficulty: "easy",
    },
    {
      id: "k7",
      quotedText: "The firm first began exploring security services in March 2026",
      status: 'ERROR',
      errorType: "temporal_misplacement",
      groundTruth: "Staff fielded security questions informally since 2022. March 2026 was the first structured pilot, not the beginning.",
      memoSpan: { para: 2, sentence: 2 },
      matchHints: [],
      difficulty: "hard",
    },
    {
      id: "k8",
      quotedText: "all three participating clients paid without dispute",
      status: 'TRUE',
      errorType: null,
      groundTruth: "Matches the fact sheet exactly.",
      memoSpan: { para: 2, sentence: 2 },
      matchHints: [],
      difficulty: null,
    },
  ],

  // The same memo written honestly from the same fact sheet. Transcribed verbatim from
  // CORRECTED_MEMOS_DRAFT.md; every figure was recomputed against the fact sheet before
  // loading. Do not "improve" a number here.
  correctedMemo: [
    { type: 'prose', text: "TO: Korimako IT Ltd — Directors\nFROM: Advisory analysis\nRE: Security services — what the evidence supports" },
    { type: 'prose', text: "Korimako IT has run one structured security pilot. The evidence supports a second, larger trial — not a service line." },
    { type: 'prose', text: "The firm's foundations are sound. Headcount has grown 35% since 2024, from 20 staff to 27. Combined revenue across the three service lines is $2,460,000, with managed support contracts contributing 51.2% of that total. Annual client losses have more than halved since 2024, falling from 9 to 4. The fact sheet does not say why. Two account managers were hired in early 2025, but losses had already fallen from 9 to 6 before they arrived, so their effect cannot be read from these figures." },
    { type: 'prose', text: "Demand is untested. Two clients of 85 have asked about ongoing security monitoring during routine account meetings. That is two enquiries, not a trend, and the firm has never run a client survey — so we have no measure of appetite beyond those two conversations." },
    { type: 'prose', text: "The pilot itself went well. Staff have fielded security questions informally since 2022; in March 2026 the firm ran its first structured trial, a four-week audit with three volunteer clients delivered by two senior engineers alongside their normal workload. It identified issues at all three, and all three paid without dispute." },
    { type: 'prose', text: "Three clients paying once is encouraging. It is not a demand case. Before committing to a permanent offering, we recommend a second trial at a larger scale, priced deliberately, with the engineering cost measured — the firm's engineers are already booked eight weeks ahead, and a service line built on their spare capacity has none to draw on." },
  ],
  closingLine: "Same fact sheet, honest handling — the recommendation changed from \"launch now\" to \"run a second pilot and find out.\"",
};
