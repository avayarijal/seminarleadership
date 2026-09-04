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
budget is untouched and the trio is told it cost nothing), so it does not look broken. It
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

---

## The morning of delivery

This is the standing action from §6.3. It takes two minutes and it is not optional — the
deployment has been sitting unattended for weeks, and the Gemini key can expire or run out
of funding without anything here changing.

1. **Load the URL** on a phone, not just a laptop. `https://verification-drill.<subdomain>.workers.dev`
   should show the join screen.

2. **Create a session** by opening `https://verification-drill.<subdomain>.workers.dev/console`
   with nothing after it — **the deployed URL, not `localhost`**. The lobby's QR code and
   join link are both built from whatever origin the console is being served from, so a
   console opened at `localhost:8787` hands the room a `localhost` address that works on
   that laptop and on no other device in the building. It looks completely normal from the
   front of the room.

   A console with no session in its URL shows the setup screen: four fields — the two round lengths and the two coach budgets — with a Rehearsal and a
   Seminar preset to fill them. There is nothing to choose about the memos; they are dealt
   to trios at the start of each round.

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

3. **Check the QR code on the lobby.** It is generated in the browser from the address
   the console is being served from, so there is nothing to configure — but scan it once
   with a phone, from roughly where the back row will sit. It should land on the join
   screen with the code already filled in. Some phones will not scan it at all; the
   five-character join code beside it is their way in, and it is on the screen for that
   reason.

4. **Join as a trio and send one coach message.** This is the check that matters. The
   coach is the only part of the system that can fail *quietly*: everything else either
   works or visibly does not. A coach that answers is a Gemini key that is valid, funded,
   and reachable from Cloudflare's network this morning.

5. **Throw that session away.** Create the real one live, in front of the room. Nothing is
   hardcoded to a date, and a session left running overnight is a session with a stale
   clock.

If the coach 503s: check `npx wrangler secret list`, then check the key itself against the
Gemini API. The drill still runs without a coach — trios lose the method help, not the
exercise — so this is not a reason to cancel, but it is a reason to say so in the room.
