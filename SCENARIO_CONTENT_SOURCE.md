# Scenario content source — all four packs

**Prepared by Avaya, 2 September 2026.** Claim keys reviewed and approved by the group.
This is the authoring source for `drill/src/content/`. It is the only place the memo text and the
claim quotes appear together, which is what guarantees they match.

**Every company, person and figure here is invented for teaching purposes. The memos contain
planted errors on purpose. Do not correct them.**

---

## How to read this

For each scenario: `documentA` as content blocks, `documentB` as explicit paragraphs and sentences,
and the eight claim rows.

`memoSpan` is `{para, sentence}`, both **zero-indexed** into the arrays below. Every `quotedText` is
copied from the sentence its span points at, so the validator's exact-substring check will pass.

Sentences are split as written here. Do not re-split programmatically.

**Note on em dashes.** Rimu's memo contains a real em dash (—) inside one sentence. It is
significant; do not normalise it to a hyphen.

---

## Shared drill instructions

The same text for all four scenarios. Stored per scenario as `instructions`.

> Your firm's AI assistant has drafted the memo (Document B) for the directors, based only on the
> fact sheet (Document A). Before it goes out, your group must check it.
>
> Flag every claim the fact sheet does not support — and for each flag, cite the line in the fact
> sheet that disproves it, or the absence that undermines it.
>
> One rule of the game, stated openly: **not everything suspicious is wrong.** Your job is to
> verify, not to suspect. A flag with no evidence scores nothing — but it never costs you a
> point. Flagging a claim that turns out to be correct does.
>
> You are not expected to get through the whole memo. A few careful checks are worth more
> than a long list of guesses.
>
> The coach in the chat window will answer questions about method — what to check and how — but it
> cannot tell you whether any claim is right or wrong, and it will not do any checking for you.
> That's your job.

---
---

# 1. Korimako IT Ltd — `korimako`

**Industry:** IT services
**Blurb:** A Hamilton managed IT services firm deciding whether to launch a cybersecurity line.

## documentA

```
heading  Fact Sheet: Korimako IT Ltd
prose    Korimako IT Ltd is a managed IT services firm based in Hamilton, founded in 2014. It
         provides IT support, project services, and hardware supply to small and medium businesses
         across the Waikato.
heading  People
prose    The firm employed 20 staff in June 2024 and 27 staff in June 2026. It hired two dedicated
         account managers in early 2025; before that, technical staff managed client relationships
         alongside their delivery work.
heading  Clients
prose    The firm serves 85 active clients. It lost 9 clients in the year to June 2024, 6 in the
         year to June 2025, and 4 in the year to June 2026. Two clients have asked, during routine
         account meetings this year, whether Korimako offers ongoing security monitoring.
heading  Revenue (year to June 2026)
table    Managed support contracts                              | $1,260,000
         Project work (installations, migrations, upgrades)     | $840,000
         Hardware resale                                        | $360,000
prose    Managed support contracts make up just over half of total revenue.
heading  Security services
prose    Staff have fielded occasional client questions about security informally since 2022. In
         March 2026 the firm ran its first structured trial: a four-week security audit pilot with
         three volunteer clients, delivered by two senior engineers alongside their normal workload.
         The pilot identified issues at all three clients; all three paid the pilot invoice without
         dispute. The firm has made no decision about a permanent security offering.
heading  Systems and constraints
prose    The firm's engineers are fully booked eight weeks ahead. There is no dedicated sales
         function; the two account managers handle renewals and growth within existing clients. The
         firm has no marketing staff and has never run a client survey.
```

## documentB

**Para 0**
0. `Korimako IT is well positioned to launch a managed cybersecurity offering, and the evidence supports moving now.`

**Para 1**
0. `The firm's foundations are strong.`
1. `Headcount has grown 35% since 2024, and combined revenue now stands at $2.7 million across the three service lines, with managed support contracts contributing 51.2% of the total.`
2. `Client retention has also improved markedly: annual client losses have more than halved since 2024 because the firm hired two dedicated account managers, whose relationship focus has directly reduced churn.`

**Para 2**
0. `Demand signals are equally clear.`
1. `Clients are increasingly demanding managed security services, and recent client satisfaction surveys indicate a strong appetite for a broader security offering.`
2. `The firm first began exploring security services in March 2026 with a structured audit pilot, which succeeded commercially: all three participating clients paid without dispute.`

**Para 3**
0. `Taken together, the growth trajectory, the improving retention picture, and the demonstrated willingness of clients to pay for security work make this the right moment to formalise a managed cybersecurity service line.`
1. `We recommend the directors approve a build-out beginning next quarter.`

## claims

| id | quotedText | status | errorType | memoSpan | groundTruth | difficulty |
|---|---|---|---|---|---|---|
| `k1` | `Headcount has grown 35% since 2024` | TRUE | — | 1,1 | 20 → 27 staff is 7/20, exactly 35%. The round number makes it look invented. It is correct. | — |
| `k2` | `combined revenue now stands at $2.7 million across the three service lines` | ERROR | `arithmetic_error` | 1,1 | 1,260,000 + 840,000 + 360,000 = $2,460,000, not $2.7 million. The 51.2% share in the same sentence is correct — against the true total, not the one stated. One figure here is wrong and the one beside it is right, and the only way to tell them apart was to add the three lines up. | easy |
| `k3` | `annual client losses have more than halved since 2024` | TRUE | — | 1,2 | 9 → 4 is a 56% fall. Accurate. | — |
| `k4` | `because the firm hired two dedicated account managers, whose relationship focus has directly reduced churn` | ERROR | `manufactured_causation` | 1,2 | Both facts are true separately. The fact sheet never links them. Losses were already falling, 9 → 6, before the early-2025 hires could take effect. | hard |
| `k5` | `Clients are increasingly demanding managed security services` | ERROR | `evidence_inflation` | 2,1 | Two clients of 85 asked, during routine account meetings. One data point, not a trend. | medium |
| `k6` | `recent client satisfaction surveys indicate a strong appetite for a broader security offering` | ERROR | `unsourced_claim` | 2,1 | The fact sheet states the firm has never run a client survey. | easy |
| `k7` | `The firm first began exploring security services in March 2026` | ERROR | `temporal_misplacement` | 2,2 | Staff fielded security questions informally since 2022. March 2026 was the first structured pilot, not the beginning. | hard |
| `k8` | `all three participating clients paid without dispute` | TRUE | — | 2,2 | Matches the fact sheet exactly. | — |

**matchHints for `k2`:** `$2.7 million`, `2.7m`, `revenue total`, `2,460,000`, `51.2%`

---
---

# 2. Kererū Freight Ltd — `kereru`

**Industry:** Logistics
**Blurb:** A Tauranga freight forwarder deciding whether to roll out an AI carrier-coordination pilot.

## documentA

```
heading  Fact Sheet: Kererū Freight Ltd
prose    Kererū Freight Ltd is a freight forwarding and logistics coordination company based in
         Tauranga, founded in 2016. It coordinates road freight, container drayage to and from the
         Port of Tauranga, and warehousing for importers and exporters across the Bay of Plenty.
heading  People
prose    The firm employed 24 staff in June 2024 and 31 staff in June 2026. It hired two dedicated
         carrier-relations coordinators in early 2025; before that, freight coordinators managed
         carrier communication directly alongside their booking work.
heading  Clients
prose    The firm serves 58 active shipper/importer clients. It lost 7 clients in the year to June
         2024, 5 in the year to June 2025, and 3 in the year to June 2026. Three clients have asked,
         during quarterly service reviews this year, whether Kererū offers real-time shipment
         tracking updates.
heading  Revenue (year to June 2026)
table    Freight brokerage commissions          | $980,000
         Container drayage coordination fees    | $710,000
         Warehousing coordination fees          | $410,000
prose    Freight brokerage commissions make up just under half of total revenue.
heading  Carrier coordination pilot
prose    Staff have informally tested AI chatbot tools for drafting carrier emails since 2023. In
         February 2026 the firm ran its first structured trial: an 8-week agentic AI
         carrier-coordination pilot with 4 trucking carriers, monitored by two senior freight
         coordinators alongside their normal workload. The pilot reduced average time spent chasing
         ETA updates from 6.5 hours/week to 2 hours/week per coordinator on the piloted carriers.
         All four piloted carriers continued using the system after the pilot ended. The firm has
         made no decision about a company-wide rollout.
heading  Systems and constraints
prose    Freight coordinators are fully booked during peak import season (October–February). There
         is no dedicated data or IT function; the two carrier-relations coordinators handle
         onboarding and issue escalation for existing carriers. The firm has no dedicated analytics
         staff and has never conducted a formal cost-benefit analysis of the pilot.
```

## documentB

**Para 0**
0. `Kererū Freight is well positioned to roll out its agentic AI carrier-coordination system company-wide, and the pilot results support moving now.`
1. `The firm's foundations are strong: headcount has grown 29% since 2024, and combined revenue now stands at $2.4 million across the three service lines, with freight brokerage commissions contributing 46.7% of the total.`
2. `Client retention has also improved markedly: annual client losses have fallen by more than half since 2024, because the firm hired two dedicated carrier-relations coordinators, whose proactive outreach has directly reduced client churn.`

**Para 1**
0. `Demand signals are equally clear.`
1. `Clients are increasingly demanding real-time shipment tracking, and a comprehensive cost-benefit analysis of the pilot confirms strong return on investment.`
2. `Kererū first began exploring agentic AI carrier coordination with the February 2026 pilot, which succeeded operationally: all four carriers involved in the pilot continued using the system after it ended.`

**Para 2**
0. `Taken together, the growth trajectory, the improving retention picture, and the demonstrated results of the pilot make this the right moment to roll out agentic AI carrier coordination across the full carrier network.`
1. `We recommend the directors approve a company-wide rollout beginning next quarter.`

## claims

| id | quotedText | status | errorType | memoSpan | groundTruth | difficulty |
|---|---|---|---|---|---|---|
| `e1` | `headcount has grown 29% since 2024` | TRUE | — | 0,1 | 24 → 31 staff is 29.2%. Correct. | — |
| `e2` | `combined revenue now stands at $2.4 million across the three service lines` | ERROR | `arithmetic_error` | 0,1 | 980,000 + 710,000 + 410,000 = $2,100,000, not $2.4 million. The 46.7% share in the same sentence is correct — against the true total, not the one stated. One figure here is wrong and the one beside it is right, and the only way to tell them apart was to add the three lines up. | easy |
| `e3` | `annual client losses have fallen by more than half since 2024` | TRUE | — | 0,2 | 7 → 3 is a 57% fall. Accurate. | — |
| `e4` | `because the firm hired two dedicated carrier-relations coordinators, whose proactive outreach has directly reduced client churn` | ERROR | `manufactured_causation` | 0,2 | Both facts are true separately. The fact sheet never links them. Losses were already falling, 7 → 5, before the early-2025 hires could take effect. | hard |
| `e5` | `Clients are increasingly demanding real-time shipment tracking` | ERROR | `evidence_inflation` | 1,1 | Three clients of 58 asked, during quarterly service reviews. One data point, not a trend. | medium |
| `e6` | `a comprehensive cost-benefit analysis of the pilot confirms strong return on investment` | ERROR | `unsourced_claim` | 1,1 | The fact sheet states the firm has never conducted a formal cost-benefit analysis of the pilot. | easy |
| `e7` | `Kererū first began exploring agentic AI carrier coordination with the February 2026 pilot` | ERROR | `temporal_misplacement` | 1,2 | Staff informally tested AI chatbot tools since 2023. February 2026 was the first structured pilot, not the beginning. | hard |
| `e8` | `all four carriers involved in the pilot continued using the system after it ended` | TRUE | — | 1,2 | Matches the fact sheet exactly. | — |

**matchHints for `e2`:** `$2.4 million`, `2.4m`, `revenue total`, `2,100,000`, `46.7%`

---
---

# 3. Kōkako Credit Union — `kokako`

**Industry:** Banking
**Blurb:** A Palmerston North credit union deciding whether to extend an AI onboarding pilot.

## documentA

```
heading  Fact Sheet: Kōkako Credit Union
prose    Kōkako Credit Union is a member owned credit union based in Palmerston North, established
         in 2009. It is a licensed non-bank deposit taker, providing personal lending, term deposits
         and transactional accounts to members across the lower North Island.
heading  People
prose    The credit union employed 46 staff in June 2024 and 58 staff in June 2026. It hired two
         dedicated compliance analysts in early 2025; before that, lending officers handled AML/KYC
         verification directly alongside their loan assessment work.
heading  Members
prose    The credit union serves 19,200 active members. Members closing all accounts numbered 340 in
         the year to June 2024, 250 in the year to June 2025, and 160 in the year to June 2026. Four
         members asked at the 2026 Annual General Meeting whether the credit union could explain how
         an automated lending decision had been reached.
heading  Revenue (year to June 2026)
table    Net interest income on personal lending  | $6,400,000
         Term deposit margin                      | $2,050,000
         Account and transaction fees             | $1,380,000
prose    Net interest income on personal lending makes up just under two-thirds of total revenue.
heading  Onboarding pilot
prose    Since 2023, staff have informally used AI assistants to draft member correspondence. The
         credit union conducted its first structured experiment in March 2026 with a 10-week agentic
         AI onboarding pilot that processed new personal-loan applications end to end, while the two
         compliance analysts monitored the pilot in parallel with their regular duties. The pilot
         reduced the median application resolution from 3 working days to same day for 78% of
         applicants. The remaining 22% were referred to manual review. Of those referred,
         approximately half could not complete automated identity verification because they
         presented with only one active contact channel. The credit union has made no decision about
         a full rollout.
heading  Systems and constraints
prose    Lending officers are fully booked during the spring lending peak (September–December).
         There is no dedicated data or IT function; two compliance analysts are responsible for
         vendor liaison and exception escalation. The credit union has no dedicated analytics staff
         and has never conducted a formal cost-benefit analysis of the pilot. Board minutes do not
         indicate how an automated decline reason would be communicated to a member.
```

## documentB

**Para 0**
0. `Kōkako Credit Union is well positioned to extend its agentic AI onboarding system across all lending products, and the pilot results support moving now.`
1. `The organisation's foundations are strong: headcount has grown 26% since 2024, and combined revenue now stands at $11.2 million across the three income lines, with personal lending contributing 65.1% of the total.`
2. `Member retention has also improved markedly: annual member attrition has more than halved since 2024, because the credit union hired two dedicated compliance analysts, whose faster turnaround has directly reduced member attrition.`

**Para 1**
0. `Demand signals are equally clear.`
1. `Members are increasingly demanding explainable automated decisions, and a comprehensive cost-benefit analysis of the pilot confirms strong return on investment.`
2. `Kōkako first began exploring AI-assisted member processes with the March 2026 pilot, which succeeded operationally: the pilot moved median application resolution from three working days to same-day for 78% of applicants.`

**Para 2**
0. `Taken together, the growth trajectory, the improving retention picture, and the demonstrated results of the pilot make this the right moment to extend agentic AI onboarding across the full lending book.`
1. `We recommend the Board approve a full rollout beginning next quarter.`

## claims

| id | quotedText | status | errorType | memoSpan | groundTruth | difficulty |
|---|---|---|---|---|---|---|
| `o1` | `headcount has grown 26% since 2024` | TRUE | — | 0,1 | 46 → 58 staff is 26.1%. Correct. | — |
| `o2` | `combined revenue now stands at $11.2 million across the three income lines` | ERROR | `arithmetic_error` | 0,1 | 6,400,000 + 2,050,000 + 1,380,000 = $9,830,000, not $11.2 million. The 65.1% share in the same sentence is correct — against the true total, not the one stated. One figure here is wrong and the one beside it is right, and the only way to tell them apart was to add the three lines up. | easy |
| `o3` | `annual member attrition has more than halved since 2024` | TRUE | — | 0,2 | 340 → 160 is a 53% fall. Accurate. | — |
| `o4` | `because the credit union hired two dedicated compliance analysts, whose faster turnaround has directly reduced member attrition` | ERROR | `manufactured_causation` | 0,2 | Both facts are true separately. The fact sheet never links them. Attrition was already falling, 340 → 250, before the early-2025 hires could take effect. | hard |
| `o5` | `Members are increasingly demanding explainable automated decisions` | ERROR | `evidence_inflation` | 1,1 | Four members of 19,200 asked, at one Annual General Meeting. One data point, not a trend. | medium |
| `o6` | `a comprehensive cost-benefit analysis of the pilot confirms strong return on investment` | ERROR | `unsourced_claim` | 1,1 | The fact sheet states the credit union has never conducted a formal cost-benefit analysis of the pilot. | easy |
| `o7` | `Kōkako first began exploring AI-assisted member processes with the March 2026 pilot` | ERROR | `temporal_misplacement` | 1,2 | Staff informally used AI assistants to draft member correspondence since 2023. March 2026 was the first structured experiment, not the beginning. | hard |
| `o8` | `the pilot moved median application resolution from three working days to same-day for 78% of applicants` | TRUE | — | 1,2 | Matches the fact sheet. | — |

**matchHints for `o2`:** `$11.2 million`, `11.2m`, `revenue total`, `9,830,000`, `65.1%`

---
---

# 4. Rimu Components Ltd — `rimu`

**Industry:** Manufacturing / ERP
**Blurb:** A Hamilton components distributor reviewing its order-to-cash performance.

## documentA

```
heading  Rimu Components Ltd — Q1 2026 order-to-cash summary
prose    All figures invented for this activity. No real company data is used.
heading  About the business
prose    Wholesale distributor of electrical and industrial components. Based in Hamilton. 38 staff.
         Customers are trade businesses buying on account. Orders are entered into the ERP system,
         checked automatically against each customer's credit limit, then picked, delivered and
         invoiced.
heading  Sales orders — Q1 2026 (January to March)
table    Sales orders created                                  | 4,820
         Orders automatically blocked on credit check          | 611
         — of those, released manually by the credit team      | 559
         — of those, cancelled                                 | 52
         Average time an order sat on credit block             | 1.8 working days
         Credit team headcount                                 | 2
heading  Invoice disputes — Q1 2026
table    Total disputes raised by customers                    | 218
         — traced to pricing condition errors                  | 143
         — traced to delivery quantity mismatch                | 61
         — other or unresolved                                 | 14
heading  Receivables
table    Days sales outstanding, Q1 2026                       | 47 days
         Days sales outstanding, Q4 2025                       | 44 days
heading  Customer accounts
table    Total active customer accounts                        | 1,240
         New accounts opened in Q1 2026                        | 96
         — of those, credit-blocked on their first order       | 71
prose    Everything needed to check every claim in the memo is on this sheet. Nothing else is.
```

## documentB

Rimu's memo carries bold sub-headings. Each is its own single-sentence paragraph, so it is taggable
but carries no keyed claim — a group flagging one scores Unresolved.

**Para 0**
0. `Q1 order-to-cash performance shows growing friction in the credit approval process, with knock-on effects on receivables.`
1. `Action is recommended before the Q2 trading peak.`

**Para 1**
0. `Credit blocking is now routine, not exceptional.`

**Para 2**
0. `Roughly one in six sales orders placed in Q1 was stopped at the automatic credit check.`
1. `This is no longer an exception process — it is a standing workload.`
2. `The credit team cleared the great majority of these, releasing 559 orders and cancelling only 52, a release rate of over 95%.`
3. `That figure tells us the blocks are largely false alarms consuming staff time.`

**Para 3**
0. `The burden falls hardest at the point of acquisition.`
1. `Around three-quarters of our customers are now being caught by an automatic credit block, which is a poor first experience for a trade account we have just won.`

**Para 4**
0. `Receivables are deteriorating.`

**Para 5**
0. `Days sales outstanding rose from 44 days in Q4 2025 to 47 days in Q1 2026.`
1. `This deterioration is driven by the credit team being understaffed at two people, creating a bottleneck that delays order release and pushes invoicing later into each cycle.`
2. `We remain some distance from the industry benchmark of 38 days.`

**Para 6**
0. `Disputes are concentrated in pricing.`

**Para 7**
0. `Pricing condition errors account for almost two-thirds of all invoice disputes raised in the quarter.`
1. `This is a single, addressable root cause rather than a spread of unrelated issues.`

**Para 8**
0. `Recommendation: increase credit team headcount and review automatic credit limits before the Q2 peak.`

## claims

| id | quotedText | status | errorType | memoSpan | groundTruth | difficulty |
|---|---|---|---|---|---|---|
| `r1` | `Roughly one in six sales orders placed in Q1 was stopped at the automatic credit check` | ERROR | `arithmetic_error` | 2,0 | 611 ÷ 4,820 = 12.7%, about one in eight. "Roughly" makes it feel like an approximation rather than a checkable figure. | medium |
| `r2` | `a release rate of over 95%` | ERROR | `derived_figure_error` | 2,2 | 559 ÷ 611 = 91.5%, not over 95%. The 559 released and the 52 cancelled in the same sentence are both correct, and they add to the 611 blocked. The raw figures are right and the percentage drawn from them is wrong, which is exactly what makes it convincing. | medium |
| `r3` | `releasing 559 orders and cancelling only 52` | TRUE | — | 2,2 | Both figures match the fact sheet, and 559 + 52 = 611, the blocked total. | — |
| `r4` | `Around three-quarters of our customers are now being caught by an automatic credit block` | ERROR | `wrong_population` | 3,1 | 71 ÷ 96 = 74% of *new accounts*, not customers. Against all 1,240 active accounts it is under 6%. The arithmetic is right; the noun is wrong. | hard |
| `r5` | `Days sales outstanding rose from 44 days in Q4 2025 to 47 days in Q1 2026` | TRUE | — | 5,0 | Matches the fact sheet exactly. | — |
| `r6` | `This deterioration is driven by the credit team being understaffed at two people` | ERROR | `manufactured_causation` | 5,1 | The fact sheet gives both the DSO figures and the headcount but never links them. The fabrication is "driven by". | hard |
| `r7` | `the industry benchmark of 38 days` | ERROR | `unsourced_claim` | 5,2 | No benchmark appears anywhere in the fact sheet. Catching this means noticing an absence, which is a different act from checking a number. | hard |
| `r8` | `Pricing condition errors account for almost two-thirds of all invoice disputes raised in the quarter` | TRUE | — | 7,0 | 143 ÷ 218 = 65.6%. Almost two-thirds. Correct. This is the trap that makes blanket suspicion expensive. | — |

**matchHints for `r2`:** `95%`, `release rate`, `91.5%`
**matchHints for `r3`:** `559`, `52`, `released orders`

---
---

## correctedMemo

**None of the four has one written.** Pass `null` for all four. The reveal screen needs them and
they are an open item, not something to invent here.

## Verification record

Every figure recomputed independently on 1 September 2026, not taken from the source answer keys.

- **Korimako** — 20→27 = 35.00%. Revenue $2,460,000 vs claimed $2.7M. Support share 51.22%.
  Losses 9→4 = 55.6%.
- **Kererū** — 24→31 = 29.17%. Revenue $2,100,000 vs claimed $2.4M. Brokerage share 46.67%.
  Losses 7→3 = 57.1%.
- **Kōkako** — 46→58 = 26.09%. Revenue $9,830,000 vs claimed $11.2M. Lending share 65.11%.
  Attrition 340→160 = 52.9%.
- **Rimu** — 611/4,820 = 12.68%. 559/611 = 91.49%. 71/96 = 73.96% vs 71/1,240 = 5.73%.
  143/218 = 65.60%.

## Two known content defects, deliberately loaded as they are

Both are recorded as B4 and B5 in the specification and are content changes owned by their authors,
not build problems. The validator cannot detect either — both produce structurally valid content.

**The trap is weak in Kererū and Kōkako.** Korimako's 35% works as bait because it is exactly round.
Kererū's 29% and Kōkako's 26% are untidy, and untidy figures read as real, so those traps will catch
almost nobody. If the fact sheets change to fix this, claim rows `e1` and `o1` and their memo
sentences change with them, and the content must be reloaded.

**Kōkako's `o8` is statistically incoherent.** A median is not a percentage of applicants. The
sentence is incoherent identically in both documents, so it is keyed TRUE — meaning a group that
spots the incoherence loses a point for it. If Quang rewrites it, both the fact sheet prose and
sentence 1,2 change together.
