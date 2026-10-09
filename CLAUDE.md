# CLAUDE.md — Verification Drill

## What this is

A classroom activity for a 30-minute postgraduate seminar at the University of Waikato
(DIGIB558). Groups of three students — "trios", sharing one phone — check an AI-drafted
business memo against a source fact sheet and flag every claim the fact sheet doesn't
support. An AI coach helps with method but never verifies anything. An audit agent grades
each trio's flags. The presenter team runs the room and releases results.

This is a graded student assignment, not a commercial product.

## The two reference documents

Both sit in the repository root, alongside this file.

**`VERIFICATION_DRILL_SPEC.md`** is the single source of truth. Read the relevant sections
before writing anything.

**`Verification Drill.dc.html`** is the front-end prototype: a single self-contained file
with no backend, where multi-device behaviour is faked with timers, the coach is scripted,
and the answer key sits in client code. It is a **design reference only** — visual design,
on-screen wording, interaction detail. It is not code to copy, and it is out of date in
three ways:

1. It shows one round. The activity now runs two, with a debrief between them.
2. Its join screen offers a scenario picker, and so does ours again — a group chooses its
   own round-1 memo by industry (spec D29). Its card grid is a live appearance reference;
   the differences are that ours lists the session's real scenario pool, not the
   placeholder companies in note 3, and shows how many groups have taken each memo.
3. Its business cases are placeholder companies (Mātātā Logistics, Pūkeko Foods, Tauhou
   Studio) that were never real. The four actual scenarios are in the spec.

Where the prototype and the spec disagree, the spec wins on behaviour and data; the
prototype wins on appearance and copy.

## Hard rules

**This repository is public and git history is permanent.** Anything committed stays
readable forever, including files deleted later.

1. No API keys, tokens, or secrets are ever committed. The Gemini key lives only in
   Cloudflare's secret store, set with `wrangler secret put`. Never in a file, never
   "temporarily to test it".
2. This repository is private until after the seminar has been delivered, which is what
   protects the answer-key material it contains — the specification's error mapping, the
   scenario claim keys, and the prototype's client-side key. Making it public is a
   deliberate act, not a default. Private buys timing, not permanence: everything
   committed while private becomes visible in one step if it is ever opened.
3. No answer data may reach a participant device before that round's reports are
   released. This is the activity's central guarantee — if it leaks, the exercise
   doesn't work, in front of a class.
4. The presenter console gets projected onto a wall in front of the participants whose
   work it describes. Its payloads must be incapable of containing flag text, evidence,
   claim identifiers, ground truths, corrected memos, or scenario ids.

   **Scores are the one exception, and only on the leaderboard** (spec §14.4): group
   names, scores and error-type labels from the §15 vocabulary may be projected on
   `/sessions/:id/leaderboard`, and only for a round that has already been released.
   Nothing else may carry a score — `/sessions/:id/presenter`, which is on screen for the
   whole round, still returns exactly nine fields and still fails a test if the substring
   `score` appears anywhere in it.

   This rule read "incapable of containing flags, **scores**, claim identifiers, or
   ground truths" until the prize board was added. It was narrowed deliberately, not
   eroded: the board got its own endpoint so the existing guarantee did not have to be
   loosened, and the narrower line has its own guardrail test
   (`drill/test/leaderboard.spec.ts`) that plants real answer material in storage and
   asserts none of it reaches the payload. If a future change needs this rule relaxed
   again, add an endpoint and a test — do not widen one that already passes.

Rule 2 applies to the prototype as well: it currently carries an answer key in its client
code. Do not copy that pattern, and do not lift scenario answer data out of it into any
file that gets committed.

## Stack

TypeScript. Cloudflare Workers. Durable Objects with the SQLite storage backend — one
object per session, holding live state and persistence. WebSockets hosted in that same
object for realtime. Google Gemini for the coach and the audit agent, server-side only.

Do not introduce a database, a message service, an auth provider, or a framework that
isn't already here. If something seems to need one, say so and wait.

## Layout

    /docs      public website, served by GitHub Pages
    /drill     Worker source, wrangler.toml, Durable Object classes, migrations
    /content   scenario material safe to publish (fact sheets, memos)

Two client bundles ship from `/drill`: `participant/` and `console/`. The split is a
security boundary, not a preference — the console bundle must contain no code path
capable of rendering flags or answers, so an accidental import isn't available. It does
render scores, on the leaderboard and nowhere else (rule 4).

## Terminology — use these exact words in all copy, prose, prompts and comments

**presenter team** (the four students running it) · **participants** (the class) ·
**group** · **group member** · **Document A** (fact sheet) · **Document B** (memo) ·
**flag** · **catch list** · **coach** · **audit agent** · **scenario** · **round** ·
**debrief** · **reveal** · **console** · **board** (the leaderboard, §14.4)

Not: facilitator, host, admin, user, team, trio, marker, grader, error, issue.

**`trio` survives as an internal identifier, on purpose. Do not "fix" it.** The word the
room reads is **group**; the word the code uses is still `trio` — in TypeScript names
(`trioId`, `TrioState`, `expectedTrioCount`), in route paths (`/trios/:id`, `/sessions/:id/trios`), in the
SQLite tables (`trios`, `trio_rounds`, `trioRoundId`) and in the signed token role
(`role: 'trio'`). That mismatch is a decision, not rot: renaming the storage and the wire
would invalidate every issued token and saved browser session for no gain the room can
see, and the rename was scoped to what is read rather than what is referenced. A sweep
that "tidies" these up is unwanted work and will break the schema.

The line is: **a string a person reads says group; a name only the program reads may say
trio.** Database enum values (`submittedBy: 'trio'`, `coach_messages.role`) are the
program's, not a person's.

Not: facilitator, host, admin, user, team, group, marker, grader, error, issue.

## Content

Every company, person, and figure in the scenarios is invented for teaching purposes. The
memos contain planted errors on purpose. **Do not "correct" the numbers, fix the
arithmetic, or improve the wording of scenario content.** The errors are the point.

Scenario content is data, not code. Adding, swapping, or editing a scenario must never
require a code change.

## How to work

**Two documents, different jobs.** `VERIFICATION_DRILL_SPEC.md` is what is being built and
changes rarely. `BUILD_STATE.md` is where the build has got to and changes every phase. Update
the state file after each phase; touch the specification only when a decision or a contract
actually changes. Both are edited in this repository and nowhere else — a version cut from a
copy held elsewhere has already caused sections to go missing once.

**Never reason from absent information.** If you haven't read a file, don't assume what's
in it — read it or ask. If a spec section is ambiguous or contradicts something you've
seen, say so before building rather than picking an interpretation.

Before proposing a change to existing code, read the current state of it first. Before
consuming an endpoint, check its shape against the spec rather than recalling it.

When asked for context, answer only what was asked and change nothing.

Tests that touch the filesystem — reading source files, walking an import graph, parsing a
document — belong in the ui Vitest project, not the worker one. The Workers runtime has no
node:fs. This has caught us twice.

Prefer fewer moving parts. The person responsible for this system is its architect, not a
programmer, and cannot debug it live in front of a room. Every component needs a defined
degraded mode: what it does when the network drops, when Gemini is slow, when a device
dies mid-round. If you build something without one, flag it.