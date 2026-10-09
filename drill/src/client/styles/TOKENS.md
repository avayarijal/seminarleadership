# Organic — token values as used by the Verification Drill prototype

> **Two corrections, found on inspection (2 September 2026).** The token values below are
> accurate — they were read from the real stylesheet and I re-checked them against
> `organic.css` as committed. Two statements about the *standalone* file are not.
>
> 1. **The fonts are not embedded.** `verification-drill-standalone.html` contains no woff2
>    data at all — no `data:` URI anywhere in the file. Its eight `@font-face` rules point at
>    bare UUID handles (`src: url("af580346-…")`), which are internal references resolved by
>    the tool that generated the file. Opened anywhere else they resolve to nothing, and every
>    heading falls back to `system-ui`.
> 2. **It does make external requests.** Two, both to `unpkg.com`, for React 18.3.1 and
>    React DOM 18.3.1. So it does not render identically offline, and it is not self-contained.
>
> Neither affects the built system: the fonts are now self-hosted from `./fonts/`, wired up in
> `theme.css`, and the standalone is kept only as visual reference, never as a build input.

Values read from `_ds/organic-.../styles.css`, the stylesheet the prototype links. The design system
is generated from a `theme.json` (the ramps were produced in OKLCH and written out as hex), but the
CSS itself is a real authored file, so these are exact source values, not values I reconstructed by
eye. Paste-ready.

The self-contained build is `verification-drill-standalone.html`: stylesheet inlined, all four font
files embedded as woff2, no `<link>`, no `_ds/` path, no Google Fonts request. It renders identically
offline.

---

## Fonts

```css
--font-heading: "Caprasimo", system-ui, sans-serif;
--font-heading-weight: 400;               /* Caprasimo ships one weight only */
--font-body: "Figtree", system-ui, sans-serif;
```

Real names and weights in use: **Caprasimo** 400 (display only) · **Figtree** 400, 600, 700.
Both are Google Fonts, embedded in the standalone as woff2.

Websafe fallback stacks, if you'd rather not self-host:

```css
--font-heading: "Caprasimo", "Cooper Black", "Bookman Old Style", Georgia, serif;
--font-body: "Figtree", -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif;
```

Caprasimo is a heavy rounded display face; the closest common substitute is Cooper Black. A plain
sans fallback there will visibly flatten every heading in the prototype, so self-host it if you can.

Base type from the stylesheet: body `15px / 1.55 / 400`; headings `line-height: 1.12`,
`letter-spacing: -0.015em`; h1 42px; h6 gets `letter-spacing: 0.08em; text-transform: uppercase`.

## Core colors

```css
--color-bg:      #f5ead8;
--color-surface: #ebddc5;
--color-text:    #201e1d;
--color-divider: color-mix(in srgb, #201e1d 16%, transparent);   /* = rgba(32, 30, 29, 0.16) */
```

## Neutral ramp

```css
--color-neutral-100: #f9f4ed;
--color-neutral-200: #eee7db;
--color-neutral-300: #dcd3c4;
--color-neutral-400: #c0b6a5;
--color-neutral-500: #a19786;
--color-neutral-600: #82796a;
--color-neutral-700: #645c50;
--color-neutral-800: #474238;
--color-neutral-900: #2e2b25;
```

(You asked for 100/200/300/400/800 — the full ramp is above; the prototype also uses 900 in the
dialog backdrop at 50%.)

## Accent — terracotta

```css
--color-accent:     #c67139;
--color-accent-100: #fff2eb;
--color-accent-200: #ffe1d0;
--color-accent-300: #ffc6a5;
--color-accent-400: #f6a06b;
--color-accent-500: #d67f48;
--color-accent-600: #b2622d;
--color-accent-700: #8c491a;
--color-accent-800: #643312;
--color-accent-900: #402310;
```

Note `--color-accent` (#c67139) is *not* a step of its own ramp — it's the authored brand value and
sits between 500 and 600. Hovers use 600, pressed 700.

## Accent 2 — sage

```css
--color-accent-2:     #7a8a5e;
--color-accent-2-100: #f0fae1;
--color-accent-2-200: #e1eecc;
--color-accent-2-300: #ccdbb2;
--color-accent-2-400: #aebf92;
--color-accent-2-500: #8fa073;
--color-accent-2-600: #728157;
--color-accent-2-700: #56633f;
--color-accent-2-800: #3d472b;
--color-accent-2-900: #272e1b;
```

## Spacing — complete scale

4px base at density 1.10, so every step is a multiple of 4.4px. **There is no `--space-5` or
`--space-7`** — the scale is 1, 2, 3, 4, 6, 8. (The prototype originally referenced `--space-5`,
which resolved to nothing and collapsed several paddings; that was the styling bug fixed earlier.)

```css
--space-1: 4.4px;
--space-2: 8.8px;
--space-3: 13.2px;
--space-4: 17.6px;
--space-6: 26.4px;
--space-8: 35.2px;
```

## Radii

```css
--radius-sm:  8px;
--radius-md: 16px;
--radius-lg: 28px;
```

Two derived rules matter for matching the prototype exactly:

```css
.card, .dialog        { border-radius: calc(var(--radius-lg) * 1.15); }  /* = 32.2px */
.btn, .tag, .seg, .input { border-radius: 999px; }                       /* pills */
```

## Shadows

```css
--shadow-sm: 0 1px  2px color-mix(in srgb, #2e2b25 14%, transparent);  /* rgba(46,43,37,0.14) */
--shadow-md: 0 3px 10px color-mix(in srgb, #2e2b25 16%, transparent);  /* rgba(46,43,37,0.16) */
--shadow-lg: 0 12px 32px color-mix(in srgb, #2e2b25 22%, transparent); /* rgba(46,43,37,0.22) */
```

`.elev-sm` / `.elev-md` / `.elev-lg` are one-line utilities — `.elev-md` resolves to exactly
`box-shadow: 0 3px 10px rgba(46, 43, 37, 0.16)`. Shadows are ink-tinted (neutral-900), not black.

## Other resolved values the prototype leans on

```css
.input            { min-height: 36px; padding: 6px 14px; font-size: 14px;
                    border: 1px solid var(--color-divider); caret-color: var(--color-accent); }
.card             { padding: var(--space-3); background: var(--color-surface); gap: var(--space-2); }
.tag              { font-size: 11px; padding: 3px 10px; letter-spacing: 0.02em; }
.btn              { font-family: var(--font-heading); font-size: 14px;
                    padding: var(--space-2) calc(var(--space-3) * 1.2); }
.btn-primary      { background: var(--color-accent); color: var(--color-bg); }
.dialog-backdrop  { background: color-mix(in srgb, var(--color-neutral-900) 50%, transparent); }
:focus-visible    { outline: 2px solid var(--color-accent); outline-offset: 2px; }
::selection       { background: color-mix(in srgb, var(--color-accent) 30%, transparent); }
.text-muted       { color: color-mix(in srgb, var(--color-text) 55%, transparent); }
button:disabled   { opacity: 0.45; }
```

---

## What the two accents mean — keep this consistent as you add screens

**Terracotta (`--color-accent`) is the participant's own stake in the round: pressure, action, and
error.** It marks the things that belong to the group and the things that cost them something. In the
prototype that is the participant header tint, every primary action (Join, Add flag, Save flag,
Submit), the live flag counter, the countdown in its urgent final 20% (`accent-600`, pulsing), the
selected business case, the flag-form surface, the "false accusation" rule on the report, and the
five planted errors highlighted in the reveal. If a new screen introduces something the group must
decide, commit to, or answer for, it is terracotta.

**Sage (`--color-accent-2`) is the system's voice and the room's: method, oversight, and things that
hold up.** It marks what the group does not own. In the prototype that is the entire presenter console
identity (`accent-2-800` header — the deliberate role signal, so a projected screen never reads as a
participant screen), the coach panel and its budget-spent note, the "caught" labels on the report,
the trap's distinct highlight in the reveal (*correct — this one was bait*), the room submission
progress bars, and the closing card. If a new screen shows the presenter team's view, the coach
talking about method, or a claim that checks out, it is sage.

The line that keeps this legible: **terracotta for what the group is accountable for; sage for what
observes or verifies them.** The one place they meet is the reveal, where sage-vs-terracotta
highlighting is the actual pedagogical point — sage means "this survived checking," terracotta means
"this didn't."

Two constraints from the system that are easy to break: the accent-on-ground pair is tuned to ~3:1,
enough for chrome, icons and large text but **not** for body copy — use `--color-accent-700` for
paragraph-size text in the accent. And neither accent should be desaturated toward grey; the warmth
of the ground is doing structural work.
