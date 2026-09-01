# DIGIB558 Seminar — When Should We Trust AI?

Automation bias in business decision-making. Seminar Leadership group assignment,
University of Waikato.

This repository holds the in-class verification activity and the public website that
supports it. `VERIFICATION_DRILL_SPEC.md` is the specification and the project tracker;
read it before working on anything here.

## Layout

- `docs/` — public website, deployed by Cloudflare Pages
- `drill/` — the activity: Cloudflare Worker, Durable Object, and both client bundles
- `content/` — scenario material safe to publish (fact sheets, memos)

`VERIFICATION_DRILL_SPEC.md` and `Verification Drill.dc.html` sit at the root.

## Rules for this repository

- **This repository is private until after the seminar has been delivered.** The
  specification and the prototype both contain answer-key material. See §6.4 of the
  specification.
- Private buys timing, not permanence. If this repository is ever made public, every
  commit made while it was private becomes readable in one step, because git history is
  retained. Treat that as a deliberate decision, not a default.
- **No API keys, tokens, or secrets are ever committed** — private or not. A private
  repository can be made public with one click, shared with a collaborator, or cloned to
  a machine that is later compromised. Secrets live only in Cloudflare's secret store.
- All companies, people, and data in the classroom activity are invented for teaching
  purposes. The memos contain planted errors on purpose; do not correct them.
