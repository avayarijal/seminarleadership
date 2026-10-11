# Build state — Verification Drill

**Where the build has got to.** Updated after every phase.

`VERIFICATION_DRILL_SPEC.md` describes *what is being built* and changes rarely: a contract,
a decision, a guardrail. This file describes *where the build has got to* and changes every
phase. They are kept apart so that progress updates — which are constant — stop churning the
northstar, which should be stable enough that a diff against it means something. Anything
that appears in both will diverge; where this file needs a specification fact, it points at
the section rather than restating it.

Both files are edited **in this repository and nowhere else**. A version cut from a copy held
elsewhere has already caused two sections to go missing once (spec 1.8.1).

---

## Current state

**Phase 17 is complete.** Specification at 1.9.

487 tests pass across 35 files, in two Vitest projects — `worker` (the Durable Object, the API
and the pure client modules, in the real Workers runtime) and `ui` (React screens in jsdom,
plus every test that touches the filesystem). `npm run typecheck` and `npm run build:client`
are clean.

**Phase 17 changed two recorded decisions and one hard rule, which is unusual and worth
reading before touching either area.** Groups now pick their own round-1 memo (D29, replacing
D19's deal), and a leaderboard decides a prize on a projected screen (D30), which required
narrowing CLAUDE.md's rule 4 and specification G2 from "no scores on the console" to "no
scores except on a release-gated board". The narrowing was done by adding an endpoint and a
guardrail test rather than by loosening the existing one: `/presenter` is still nine fields
and `drill/test/guardrails.spec.ts` is unchanged by this phase. If a later change seems to
want rule 4 relaxed again, that is the pattern to follow.

**`/console/chart` is now a spread, not a column.** The bars, the board and the comparison
sit in panels across the width of a projector instead of stacking down the console's 860px
reading column, and the comparison reads across a row — one error type, round 1 and round 2
side by side — instead of as two stacked bars per type. The reason is the debrief itself: the
presenter says "this is what the room caught, this is who caught it" and points at both, and
scrolling between them in front of the class was the thing to remove. The arrangement is
decided in `theme.css` by width, the same way /drill's is (D28), on its own 1100px breakpoint
so the 900px decision that governs the participant layout stays the only one of its kind in
that file — `test/ui/drill-layout.spec.tsx` slices the stylesheet at it. Below 1100px the
panels stack and nothing is lost. The trap line was kept with the bars: it is the
false-accusation half of the marking scheme and the whole reason the memos carry true claims
that look invented.

**It is deployed.** `https://verification-drill.avayarijal.workers.dev`, account
`Avayarijal@gmail.com's Account`. Deployed 9 October 2026 from `main` at `2ae394b`, version
`9cabb0cd`; two earlier deploys exist, on 12 September and 8 October. `GEMINI_API_KEY` is set
on the Worker — `wrangler secret list` returns it — so DEPLOY.md's first-deploy sequence and
its deploy-twice dance are both spent. Every deploy from here is the short list: build the
client, typecheck, test, `wrangler deploy`.

This paragraph said "Nothing is deployed. The Worker has never been pushed to Cloudflare and
the Gemini secret has never been set" until the 9 October deploy, by which point it had been
wrong for nearly a month. It is the one line in this file that someone will read at 8am on
delivery day and act on, so it is worth more care than the rest.

**DEPLOY.md's morning check is still unrehearsed.** Deployed is not rehearsed: nobody has yet
run a session end to end on the deployed URL, on the venue's wifi, with someone else driving.
That is still the highest-value hour remaining.

**What is left:** deploy (DEPLOY.md), then a full two-round rehearsal on the venue's wifi with
someone else driving. The rehearsal is the highest-value hour remaining and is not optional;
it is also the only real test of the round lengths, which are still estimates (B11).

Phase numbers below are the specification's, not a sequence — the build did not run in
numeric order. Realtime (5) landed after the audit agent (9); the charts (14) before the
guardrail sweep (10). Each was pulled forward when the thing it depended on became real.

---

## What each phase delivered

| Phase | Delivered | Commits |
|---|---|---|
| **0. Scaffold** | Repository layout, `.gitignore`, README; repository set private (B14) | `ddc934f`, `51849e5` |
| **2a/2b. Schema and lifecycle** | Worker, `SessionObject` on SQLite, six tables, phase transitions, scenario dealing, alarm auto-submit, signed tokens | `f576d4b`, `c156013` |
| **2c. HTTP routes** | §10 endpoints wired, bearer-token auth, error mapping | `ac3545e` |
| **2d. Flag CRUD** | Four flag endpoints, per-group scoping, evidence-optional writes, read/write gate split, one write path for submit | `3c3306a`, `8e363c9`, `94f30a9` |
| **3. Content** | Four scenarios as typed modules, load-time validator, documents endpoint | `b92128e` |
| **—. Design system** | Organic tokens and components; Google Fonts import removed, fonts self-hosted | `94ef1a2`, `aaaf654` |
| **6a. Participant shell** | Vite, two bundles, phase guard, join/waiting/locked | `c21606b` |
| **6b. Drill screen** | Documents, tap-to-flag, catch list, coach panel, countdown, submit; flags anchored to their memo sentence | `1d2e534`, `ec1c209` |
| **7. Console** | Lobby, live and chart screens; projection-safe payload; copy written for the room | `09d167f`, `696f81d`, `1aa6708` |
| **8. Coach** | Live Gemini coach, structural document isolation, graceful 503 that costs no budget | `4373c1c`, `263fd2d` |
| **9. Audit agent** | Gemini categorisation with computed scoring; audit queue persisted across eviction | `c2f3a18`, `8be959a` |
| **6c. Report and reveal** | Both post-round screens; corrected memos loaded; ground truths name both halves of an overlapping sentence | `1e9e364`, `d67830c` |
| **5. Realtime** | WebSockets in the Durable Object with hibernation, replacing polling | `0110583` |
| **14. Charts** | Aggregate and comparison charts; chart re-reads on socket events | `b53e365`, `4640ddc` |
| **10. Guardrails** | G1–G9 each enforced by an explicit test | `4a48280` |
| **11. Deploy prep** | Worker named `verification-drill`; DEPLOY.md written | `5970159` |
| **15. Setup, QR, brief** | Console setup screen, unrecoverable-key handover, lobby QR (`uqr`), welcome brief on `/join` | `23b953d`, `220333c` |
| **16. Wide layout, join link** | `/drill` side-by-side above 900px in CSS only; copyable and openable join link with a localhost warning | `005c87d` |
| **17. Choice, board, vocabulary** | Memo picker on `/join` with live counts and a no-pick fallback (D29); projected leaderboard with per-round release gating, a tie-break and a payload guardrail (D30, D31); `trio` → `group` across all copy, prose and prompts; `/aggregate`'s claim-id breakdown reduced to a count | — |

---

## Open items that block work

Carried by reference from the specification's §4, which is where they are maintained. Do not
restate their content here — it will drift.

- **§4.1 — blocks the build.** B1 (Rimu's two true claims and the +1/0/−1 scoring rule) and
  B2 (tag every claim with a §15 error type). Until B2 lands, chart bars cannot merge across
  scenarios, so §14's debrief charts are built but not yet trustworthy on real content.
- **§4.2 — shapes the seminar.** B11 (walk the run sheet; confirm round lengths and coach
  budgets) is the one that touches the build, because D23's numbers are still estimates. B4
  and B5 are content-only.
- **§4.3 — website and administration.** None of these gate the drill itself.

---

## Known gaps and deliberate limitations

Each is a thing that will not be fixed before delivery, with the reason it is acceptable.

**A resize across 900px does not preserve scroll position.** Below the breakpoint the window
scrolls; above it, each document column scrolls on its own. Crossing changes which element
holds the offset, so the view jumps to the top. Every piece of *state* survives — an open flag
form keeps its text, flags, the chosen tab and the coach transcript are all untouched, and a
test asserts the form's textarea is literally the same DOM node afterwards. Preserving the
offset too would mean observing the resize in JavaScript, which is exactly the device-detection
the layout is built to avoid (D28). Acceptable because a group resizes its window approximately
never; the case this protects is a laptop dying and a phone taking over, which is a fresh page
load in any event.

**The welcome brief can state a stale round length.** `/join` reads `round1Seconds` from the
by-code lookup at the moment the code resolves (§10.2). If a presenter then changes the round
length in the lobby, a device already sitting on `/join` keeps showing the old figure until it
reloads; devices joining after the change get the new one. Acceptable because the window is a
few seconds wide, the screen is replaced the moment the round starts, and the clock a group
actually works to comes from `endsAt` on its own state (G5) — which is always right.

**The memo pick counts are polled, not pushed.** `/join` holds no token, so it cannot open a
socket, and §10.5's realtime event list is closed by a test — adding an eighth event type to
carry pick counts would open a list that is shut on purpose. The join screen therefore re-reads
the by-code lookup every five seconds while it is mounted. Acceptable because the counts are
advisory: they exist so a room can spread itself, and nothing breaks if one is a few seconds
old. A failed poll keeps the last known counts rather than emptying the picker.

**The room can land on one or two memos instead of three.** There is no cap on duplicate picks
(D29), so §16.3's "same errors, different industry" observation is weaker if the class clusters,
and the presenter team may find a memo nobody took. §14.2's bars are unaffected — the
denominator is per error type and counts only the groups whose memo carried it. Accepted as the
price of the choice being real; the card counts are the only nudge applied.

**Four easing changes landed after the first trial run, untested with a room.** The trial showed a
group that found three of five errors and scored 0; these follow the marking change that preceded
them, and none has been in front of participants.

- *The instructions said something false.* "Flags without evidence count against you" — unevidenced
  scores 0 and costs nothing; only a flag on a TRUE claim is −1. The brief said the same thing in
  its own words. Both now say which is which. A group that flags less than it found because the
  rules overstated the penalty is the exact failure this invites.
- *An expectation, with no number in it.* "You are not expected to get through the whole memo. A few
  careful checks are worth more than a long list of guesses." The count of planted errors is
  deliberately never stated: all four scenarios are 5 errors + 3 true, so disclosing it once in
  round 1 discloses round 2 as well.
- *A deliberate submit is no longer refused for missing evidence (§10.4).* The 422 and the disabled
  button are gone; the confirm dialog warns and the catch list marks the rows while the group
  decides. The refusal arrived at the one moment it could not be acted on.
- *The round score floors at zero (§14.1).* Each false accusation still costs its point — capping
  the penalty instead would make flagging everything profitable — but no group finishes below
  nothing on a report about its own work or on a projected board.
- *The report shows the group's tally, not the scoring rule.* The line under the score used to read
  "+1 caught with evidence · 0 flag without evidence · −1 false accusation", directly beneath their
  own number, where it reads as a tally. It is one now: "3 caught · 1 flag on a claim that checked
  out". No denominator — "3 of 5" is read as a grade, and the total is not disclosed before the
  reveal anyway.

**Reason chips are parked, not rejected.** The plan was to replace the evidence box with tappable
plain-English reasons. It was dropped before any code because a fixed chip list is a search
strategy: "the cause is invented" finds the manufactured-causation claim in fifteen seconds, and the
list pre-empts the round-1 debrief, which is where the room is meant to discover §15's vocabulary
for itself. The tension is structural — a chip carrying enough signal to separate right-reason from
wrong-reason necessarily enumerates the failure modes. If it is revived, the version to build is
**round 2 only**, where the taxonomy is already public from round 1's report and the board.

**G1's answer-data sweep false-positives on ordinary prose.** `test/documents.spec.ts` greps the
serialised documents payload for the substring `claims`, which is both the JSON key it is hunting
and an ordinary English word. The new instructions had to be reworded around it ("a few careful
checks", not "a few claims checked properly"). The guardrail was left alone deliberately — it is
strictly safe, just blunt — but the next piece of participant copy using the word will trip it too.
The fix, if it is ever worth it, is to assert the absence of the *key* structurally and keep the
substring sweep for `groundTruth`, `errorType` and `memoSpan`, which are camelCase and cannot
collide with prose.

**The loosened marking bar is not calibrated against live model output (§14.1).** The first
trial run found a group that identified three of Rimu's five planted errors, wrote a bare
error-type label as evidence for each, and scored 0. Two separate things were wrong and both
are now changed: `caught` asks for the right **reason** rather than evidence that "genuinely
disproves", and Missed is "every ERROR the group put no flag against at all" rather than "no
*caught* flag" — those three claims had been listed under Missed *and* Unevidenced, the same
work reported twice as two different failures.

The reason this sits under gaps rather than under what was delivered: the bar was moved by
rewriting `AUDIT_SYSTEM_PROMPT` and reasoning about it, **not** by watching Gemini mark real
answers. A twelve-case scratchpad harness was written for exactly that — the trial group's
three flags, loose-but-real reasoning, the floor ("wrong", "suspicious"), the right-target
wrong-reason case, and the two traps — and could not be run, because the local `.dev.vars`
key returns `API_KEY_INVALID`. The deployed secret is a different value and works; the trial
run produced real reports. So the unit tests pin the prompt's *clauses* and nothing yet
confirms the model obeys them. Re-run the harness with a valid local key, or watch one more
trial run, before trusting the new bar in front of a room.

That invalid local key is worth knowing on its own: `npm run dev` has a coach that 503s and
an audit agent that falls back to degraded reports, and neither looks broken. It is DEPLOY.md's
failure mode 2 in its local form.

Half-credit was reconsidered here and rejected again. It would make the §14.2 bars, the §14.4
board and the §14.3 comparison fractional — all three count catches as integers — and D15's
argument about model consistency across several groups in one sitting still holds. The score
is still `caught − falseAccusations`.

`matchHints` is now sent to the audit agent as a recognition aid. It was authored with all
four scenarios and read by nothing before this change. `difficulty` is still dead.

**A prize can land on a group whose audit failed.** A degraded report scores 0 (§14.1), which
will not usually win, but a session where several audits failed could rank on fallbacks. The
board marks every degraded round with a flag and a tooltip so the presenter sees it before
announcing. Not resolved further because the alternative — excluding degraded rounds from the
ranking — silently removes a group from a prize it might have won, which is worse than a
presenter reading a marker.

**The chart needed reopening to pick up a late report.** Fixed twice. `4640ddc` made the
console bump a revision on every realtime event and had the open chart re-read its counts,
saying so on screen when a report arrived after it opened. That was not enough, and the
failure was seen in testing: a group's report landed after release, the group was holding it,
and the projected chart read "0 of 1 reports counted" for the rest of the debrief. The
revision only moves when a realtime event arrives, and §10.5 has no event for a report
landing — deliberately, because one would hand a participant device the signal it needs to
jump the release gate (G3). Nothing could tell the chart, so the chart now asks: it re-reads
the aggregate, the board and the comparison every `CHART_REFRESH_MS` while it is mounted, and
stops once `reportsCounted` reaches `trioCount`. This also covers the fallback path in
`shared/realtime.ts`, where a blocked WebSocket means no event reaches the console at all and
the revision never moves for the whole seminar. Covered by two tests in
`test/ui/console.spec.tsx`. The same change clears a stale error on a successful fetch, so one
dropped request no longer leaves the error screen up on the wall permanently.

Recorded at length because the failure was invisible from the console — a projected chart that
is quietly one report stale looks exactly like a correct one, and the first fix looked like it
had closed the gap.

**Round lengths and coach budgets are estimates.** D23's 480/360 and 4/3 have never been run
against a real room. They are session parameters with no defaults baked into code, so B11 can
change them without a deploy; the risk is that the run sheet is wrong, not that the software
is.

**The coach can fail silently in the sense that matters.** A missing or exhausted Gemini key
produces a drill that works perfectly and answers 503 to every coach message — a designed
degraded mode (§13.4), which is why it does not look broken. DEPLOY.md's morning check exists
solely to catch this; it is the one component that cannot be verified by looking at the screen.

---

## Schema changes since the content phase — read before reusing a session

**Two schema changes have landed since Phase 3.** There is no migration path, deliberately
(§8.7): the schema is applied with `CREATE TABLE IF NOT EXISTS` and a Durable Object created
before a change simply lacks the columns.

- `ec1c209` added `memoSpanPara` and `memoSpanSentence` to `flags`, so a tapped sentence stays
  marked after a group rewords its claim.
- `8be959a` added `auditOwed` to group rounds, so an audit survives the object being evicted
  mid-generation.

**Create a fresh session on the day. Never reuse one from testing.** A session created before
those commits will fail in ways that look like application bugs rather than missing columns,
and it will fail in front of the room. This is not a defect to fix — a session lives about
thirty minutes and holds no durable data, which is what makes abandoning it the right answer.
DEPLOY.md's morning check already says to throw its test session away; this is why.
