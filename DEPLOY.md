# Deploying the drill

For someone doing this at 8am on delivery day, not from memory.

Everything below runs from `drill/`, not the repository root.

```bash
cd drill
```

---

## The three things that go wrong

Read these before the commands. Each produces a system that looks like it is working.

**1. Forgetting `npm run build:client`.** `drill/public/` is gitignored, so it does not exist
on a clean checkout or on a machine that has not built it. Deploying without it uploads a
Worker with no client bundles: the API works, and **every client route answers 503
`client_not_built`**. Nobody can join. Build before every deploy, on every machine.

**2. Assuming the Gemini key came along.** It does not. `.dev.vars` is for local development
and is never uploaded. A Worker without the secret **serves the whole drill perfectly and
answers 503 to every coach message** — which is a graceful, designed failure (§13.4: the
budget is untouched and the group is told it cost nothing), so it does not look broken. It
looks like a coach nobody is using. Set the secret with `wrangler secret put`.

**3. Replaying migration `v1`.** The `v1` tag creates `SessionObject` as a **new SQLite
class**. It must never be applied to a namespace that was created any other way — a
key-value-backed Durable Object namespace cannot be converted to SQLite afterwards. If you
ever find yourself editing the `migrations` block, stop and ask what already exists.

---

## First deploy

```bash
# 1. Authenticate, and confirm the account is the one you expect.
npx wrangler login
npx wrangler whoami

# 2. Build the client bundles. MANDATORY — see (1) above.
npm run build:client

# 3. Last check before anything leaves the machine.
#    A healthy run is 422 tests across 31 files. Read the count, not the colour:
#    a suite that collected only half its files also finishes green.
npm run typecheck && npx vitest run
npx wrangler deploy --dry-run

# 4. Deploy. Creates the Worker, applies migration v1, registers the workers.dev
#    subdomain if the account has none, and uploads the assets.
npx wrangler deploy

# 5. Set the Gemini key ON THE DEPLOYED WORKER. Not taken from .dev.vars.
#    Paste the key when prompted; it does not go into shell history.
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret list          # expect exactly GEMINI_API_KEY

# 6. Deploy again, so nothing was ever reachable without its coach.
npx wrangler deploy
```

**Why deploy twice.** Step 5 needs the Worker to exist, so the secret cannot be set first.
Between steps 4 and 5 the Worker is live with a coach that 503s. Deploying again afterwards
closes that window. It costs thirty seconds.

The URL is `https://verification-drill.<your-subdomain>.workers.dev`. The subdomain is
account-level; `wrangler whoami` and the deploy output both print it.

## Every deploy after the first

```bash
cd drill
npm run build:client
npm run typecheck && npx vitest run
npx wrangler deploy
```

The secret persists across deploys. You set it once.

**`--dry-run` is dropped here deliberately, not by omission.** On a first deploy it is worth
the ten seconds because it is the last chance to catch a Worker whose bindings do not
resolve — and a Durable Object namespace created wrongly cannot be repaired, only deleted.
Afterwards the bindings are known good and unchanged, and `wrangler deploy` performs the
same bundle and validation before it uploads anything. Add it back the moment you touch
`wrangler.jsonc`.

A healthy test run here is the same 422 across 31 files.

---

## The morning of delivery

This is the standing action from §6.3. It takes two minutes and it is not optional — the
deployment has been sitting unattended for weeks, and the Gemini key can expire or run out
of funding without anything here changing.

1. **Load the URL on both a laptop and a phone.** `https://verification-drill.<subdomain>.workers.dev`
   should show the join screen on each.

   These are two layouts, not one layout at two sizes (D28, §2.4). Above 900px the drill
   screen puts the fact sheet and the memo **side by side**, with the catch list under the
   memo and the coach in its own column; below it they are **A/B tabs** in a single column.
   The switch is made in CSS and nothing about it can be checked from the join screen, so
   this step is only half done until a round is running — see step 5. Check the laptop
   first: it is what most of the room will be on, and an earlier version of this document
   had you check the phone and skip it.

2. **Create a session** by opening `https://verification-drill.<subdomain>.workers.dev/console`
   with nothing after it — **the deployed URL, not `localhost`**. The lobby's QR code and
   join link are both built from whatever origin the console is being served from, so a
   console opened at `localhost:8787` hands the room a `localhost` address that works on
   that laptop and on no other device in the building. It looks completely normal from the
   front of the room.

   A console with no session in its URL shows the setup screen: four fields — the two round lengths and the two coach budgets — with a Rehearsal and a
   Seminar preset to fill them. There is nothing to choose about the memos here; each
   group picks its own round-1 memo when it joins (§11), and round 2 is Rimu for everyone.

   The screen after it shows the console URL, `/console?s=<sessionId>&k=<presenterKey>`,
   with a copy button. **Copy it before pressing past that screen.** The presenter key is
   returned once and cannot be retrieved later, by anyone: a session whose link is lost
   cannot be started or released, with a room already sitting in it. Save it somewhere
   reachable without this venue's wifi — a note on your phone, a message to the rest of
   the presenter team — not on the day.

   The equivalent from a terminal, if you would rather have one:

   ```bash
   curl -s -X POST https://verification-drill.<subdomain>.workers.dev/sessions \
     -H 'content-type: application/json' \
     -d '{"round1Seconds":480,"round2Seconds":360,
          "round1ScenarioIds":["korimako","kereru","kokako"],
          "round2ScenarioId":"rimu",
          "round1CoachBudget":4,"round2CoachBudget":3}'
   ```

3. **Check all three ways into the session.** The lobby offers the join code, a QR code
   and a copyable link, and they fail differently — the code survives a washed-out
   projector but not a mishearing, the QR survives a mishearing but not a camera that will
   not focus, and the link survives both but has to be sent rather than seen. All three are
   built from the same address, so checking two of them checks the third.

   - **Scan the QR once**, with a phone, from roughly where the back row will sit. It
     should land on the join screen with the code already filled in.
   - **Click the join link once.** It opens a participant view in a new tab. This is the
     route that survives a camera that will not focus, and it is the one you will paste
     into a group chat if scanning fails in the room.

   Some phones will not scan at all; the five-character code beside the QR is their way in,
   and it is on the screen at that size for exactly that reason.

4. **Stop if the localhost warning is showing.** If a terracotta line appears under the join
   link saying this console is running on this machine, the session was created from the
   wrong origin — the link and the QR both point at a laptop nobody else can reach.

   **Close that session, open the console at the deployed address, and create a new one.**
   Do not try to salvage it: the session is bound to the origin it was made from, and the
   presenter's own click on that link works perfectly, which is what makes this the failure
   most likely to reach the room. It is also the cheapest check on this page — one glance,
   before anything is shared.

5. **Join as a group, work the drill screen, and send one coach message.** On the join
   screen, before you start the round from the console:

   - **Pick a memo.** Three cards, one per industry, each saying how many groups have
     taken it. Confirm the Join button stays disabled until one is picked.
   - **Open a second device and pick a different one.** Within about five seconds the
     first device's counts should move without being touched — that is the only live
     element on the join screen and the only part of the picker that can fail silently.
   - After starting the round, confirm each device is holding the memo it picked.

   Then, with the round running:

   - **On the laptop**, confirm the fact sheet and the memo are side by side, each
     scrolling on its own, with the catch list under the memo and the coach in its own
     column. Tap a sentence and confirm it stays marked.
   - **On the phone**, confirm the A/B tabs, the single column and the fixed submit bar at
     the foot of the screen. This is the layout a group lands on when a laptop dies
     mid-round (D6), so it is not a fallback anyone can afford to leave unchecked.
   - **Send one coach message.** This is the check that matters. The coach is the only part
     of the system that can fail *quietly*: everything else either works or visibly does
     not. A coach that answers is a Gemini key that is valid, funded, and reachable from
     Cloudflare's network this morning.

6. **Submit, release, and look at the board — on the projector, not the laptop.** Submit
   from every device, press Release on the console, then open "What the room caught".
   Below the bars is the board: one row per group, its score, and what it caught.

   Two things to check with your own eyes, because this is the only screen in the system
   that names a group and puts a number beside it:

   - **Nothing on it names a claim, quotes a flag, or gives a ground truth.** A test
     enforces this on the payload, but the whole point of the rule is that the room is
     looking at this screen, so look at it the way the room will.
   - **Totals and a winner appear only after round 2 is released.** After round 1 there
     should be one score column, no total, and no winner.

   Then start round 2, submit, release again, and confirm the total column and the winner
   line appear. If the board says it could not be loaded, the bars above it are still the
   debrief and the scores are in the reports — carry on.

7. **Throw that session away.** Create the real one live, in front of the room. Nothing is
   hardcoded to a date, and a session left running overnight is a session with a stale
   clock.

If the coach 503s: check `npx wrangler secret list`, then check the key itself against the
Gemini API. The drill still runs without a coach — groups lose the method help, not the
exercise — so this is not a reason to cancel, but it is a reason to say so in the room.

**If something fails and the screen does not say why:**

```bash
npx wrangler tail
```

Streams the deployed Worker's logs live. It is the only way to see a server-side error once
this is running on Cloudflare rather than on your machine — unhandled errors are logged
there and the caller is told nothing, deliberately, because participants read these
messages. Leave it running in a second terminal and reproduce the problem. At 8am it is the
difference between a diagnosis and a guess.
