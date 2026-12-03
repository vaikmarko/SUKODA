---
name: design-visual-review
description: Browser audit of what residents and providers actually see. The landing page, the resident portal, the desk with its signup and Konto, lunasta and the /app and /too shells at 390 and 1280 px in et, en and ru, measured in the DOM against main.css: font, weight and size of the portal classes, Cyrillic drawn in Cormorant and Inter, nothing cut off in the longest language, no string in the wrong language, console errors. Use before a demo, after any change to fonts, tokens, main.css or app-shell.css, after a sprint that changed screens, and when /design-review raises something only a browser can settle. Read-only; the brief is saved to docs/reviews/.
argument-hint: "[page] [390|1280] [et|en|ru] [prod], or nothing for the full matrix"
---

# /design-visual-review: what people see, measured in the browser

`/design-review` reads the code; this skill opens the pages in the browser pane and measures what is
rendered. On 2026-12-02 this method found Russian headings drawn in Georgia, which no grep could see.
Read-only: no product code, no form submitted, nothing saved on a server. The only file written is
the brief.

It needs the browser pane (`mcp__Claude_Browser__*`). Without it, stop and say so; the static checks
are `/design-review`'s job.

$ARGUMENTS

## Scope

Default: the full matrix in step 2. `$ARGUMENTS` narrows it to a page (`haldus signup`), a width, a
language, or `prod` for sukoda.ee. State the resolved scope in the first line of the verdict.

## 0 · Authority

Read the values from the CSS each run, never from memory (`.p-seg` lost its medium weight on
2026-12-02):
- `assets/css/main.css`: the `@theme` tokens and `.p-h`, `.eyebrow`, `.p-chip`, `.p-seg`, plus
  `.p-sub-title`, `.p-go`, `.p-go-2`, `.p-link` and `.p-icon-btn`, which title and act on the desk
  and the entry screens (the desk has no `.p-h`). The retired `.p-btn`, `.p-btn-2` and `.p-btn-sm`
  stay on the screens that have not moved yet, and `lint:ui` counts them down
- `assets/css/fonts.css`: the Cormorant Garamond and Inter faces, Latin and Cyrillic, per weight. A
  browser joins `unicode-range` segments only between faces of the same weight and style, so every
  weight in use needs its own Cyrillic face.
- `public/app-shell.css`: the shells are served from `public/` without Vite and keep their own copy
  of the tokens and their own faces
- `.cursor/rules/portal-html.mdc`: the standard, "One look" (which class does what), et/en/ru, 44 px
  touch targets

```bash
cd "$(git rev-parse --show-toplevel)"
for f in assets/css/main.css assets/css/fonts.css public/app-shell.css; do git log --format="%h %ad $f" --date=short -1 -- "$f"; done
```

## 1 · Server

**Local (default):** the Vite dev server from `.claude/launch.json`, configuration `sukoda-dev` on
port 5183, started with `preview_start`. The file is untracked on purpose: never stage it. A fresh
worktree lacks it; create it with this one configuration:

```json
{ "version": "0.0.1", "configurations": [
  { "name": "sukoda-dev", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev", "--", "--port", "5183", "--strictPort"], "port": 5183 } ] }
```

Run `preview_list` first: if another session already serves 5183 from another checkout, you would
measure its files, not yours. Use another port in your own copy then.

**The dev server talks to production.** `vite.config.js` proxies `/api` to `https://sukoda.ee`, so
every API call on localhost is a production call. Never submit a form (signup, sign-in code, lunasta
code, any save), and treat a signed-in screen exactly as production below. A language switcher on a
signed-in screen is such a save: on `/minu` and `/haldus` it stores the language on the home or the
provider, and their e-mails and pushes change with it. Signed-out screens are safe.

**Production (`prod`):** `https://sukoda.ee`, read-only. It shows what only the build shows: hashed
assets, font URLs, the shells as served. Signed-in screens only with the demo desk (Demo Koduhoidja)
and its demo homes (Demo Klient 1–3); the sign-in code arrives in Marko's mailbox and Marko types it,
never Claude. Never click anything that writes: save, confirm, send, delete, pay, invite.

## 2 · The matrix

| Page | Path | Screens | Sign-in |
|---|---|---|---|
| Landing | `/` | the first screen, the plans, the footer | no |
| Resident portal | `/minu` | Kodu, Telli, Konto | a demo home |
| Desk | `/haldus` | signup (`/haldus?alusta`, signed out); Tööd, Kalender, Kodud, Soovid, Konto | the demo desk |
| Gift code | `/lunasta` | code entry (never submit a code) | no |
| App shells | `/app`, `/too` | the sign-in of the portal and of the desk (`public/app-shell.css`) | no |

× 390 px (390×844) and 1280 px (1280×800) × et, en, ru. `$ARGUMENTS` may add pages
(`koduomanikule`). Loop per language, then width, then page, so the language changes least.

Without a session `/minu` goes to `/app` and `/haldus` to `/too` (`location.replace` in their
`init()`; only `/haldus?alusta` stays), so the sign-in screens are measured on the shells. The probe
returns `page`: when it is not the page you opened, you measured another screen.

With a session in the pane it is the other way round: the shells send you on to `/minu` or
`/haldus` (or show the install hint at 390), and `/haldus?alusta` shows the desk. Then open
`/app?email=nimi@example.com` for the e-mail step (the field is filled, and the lead differs from the
empty first screen) and `/app?email=nimi@example.com&sent=1` for the code step, the same on `/too`;
nothing is sent until a button is pressed. Measure the empty first screen and the signup on an
origin without a session (usually localhost), or list them under Not covered.

Per capture:
1. `resize_window` to the width.
2. Language: `javascript_tool` → `localStorage.setItem('sukoda_lang', '<lang>')`, then `navigate` to
   the page; every page and both shells read `sukoda_lang`. Note the value it had before and put it
   back at the end. Once per signed-out page (`/`, `/lunasta`, `/haldus?alusta`, `/app`, `/too`),
   switch with the page's own switcher instead, to prove it reaches every string. Never on a
   signed-in screen: there the switcher saves the language on the server (step 1).
3. Let the page settle: the Alpine pages stay hidden until the first load resolves (`x-cloak`).
   The service worker (`public/sw.js`, on localhost too) answers `/assets/**/*.css` and the font
   files from its cache and refreshes the cache behind the page, so after a change to main.css or a
   font the first load still shows the old file: open each page twice before its first capture.
4. `javascript_tool` with the whole of [probe.js](probe.js); it returns one JSON object.
5. A `computer` screenshot (scale 0.5 is enough at 390), and look at it: step 4 needs eyes.
6. `read_console_messages` with `onlyErrors: true`, and `read_network_requests` for failed requests
   (a font file 404, an API 500).

The pane does not write screenshots to disk. The brief records what each one showed, with its page ·
screen · width · language, so anyone can reproduce it.

## 3 · What the probe measures

- **Class drift.** Every visible `.p-h`, `.p-sub-title`, `.eyebrow`, `.p-btn`, `.p-btn-2`, `.p-go`,
  `.p-go-2`, `.p-link`, `.p-icon-btn`, `.p-chip` and `.p-seg` against a hidden copy carrying only
  the same `p-*` and `is-*` classes: font family, size, weight, letter spacing, text transform, and
  the height (`.p-btn`, `.p-btn-2`, `.p-go`, `.p-go-2`, `.p-icon-btn`, `.p-chip`) or min-height
  (`.p-seg`, `.p-link`, the `.is-sm` pair). A difference means a utility class, an inline style or a
  context rule overrides the voice. A variant main.css defines on purpose with another class
  (`.p-go.h-wish-btn`) also shows up: read the class in main.css before calling it drift. The
  `expected` table follows main.css, so it is never stale.
- **Cyrillic.** Each family, weight and style that draws Cyrillic on the screen is drawn again on a
  canvas, which matches fonts the way the page does. When the run measures the same as in plain
  monospace, the fallback drew it (`FALLBACK`); on the page that is Georgia or system-ui. A
  `unicode-range` alone proves nothing: a face without one claims every letter, while its Latin file
  has none of the Cyrillic ones. `fontErrors` lists faces whose file failed to load.
- **Cut off.** Text wider than its box while clipped, ellipsed, `nowrap` or alone in its element (a
  Russian button label is the usual one); a label taller than the fixed height of `.p-btn`,
  `.p-btn-2`, `.p-go`, `.p-go-2`, `.p-icon-btn` or `.p-chip`; a portal control wider than its
  parent; and a page that scrolls sideways (then `offscreen` lists the cause). An entry marked
  `ellipsis` is a deliberate `truncate` (a name or an address in a row): Watch, unless it is a
  control's label or a title.
- **Language leaks.** The probe classifies by the language chosen in `sukoda_lang` (`lang`), not by
  `html[lang]`, which it checks on its own (`langMismatch`, below). In en and ru, visible
  õ ä ö ü; in et and en, Cyrillic; in ru, a string in Latin letters only; in et, English words;
  anywhere, a camelCase word, which means `t()` found no entry. Placeholders, `aria-label` and
  `title` included. Company and product names (`NAMES` in the probe) are not leaks; add one when a
  capture shows a false hit. People's names and street addresses (the landing page's sample desk,
  the demo homes) are not leaks either. `same` lists the strings identical to the capture of the same
  page and width in another language: untranslated, unless it is a name.
- **Voice.** Font sizes and text colours besides black (read from `--color-black`) on the screen:
  the standard allows ≤ 3 and ≤ 2 on every screen, the landing page included. Touch targets under
  44 px at 390. Text hidden for screen readers only counts for neither.
- **`lang`.** `langMismatch` means `html[lang]` is not the chosen language: screen readers then read
  the page with the wrong voice.

## 4 · By eye, on each screenshot

The standard (`portal-html.mdc`): one title and one primary action, never two equal buttons side by
side; the next thing on top; at 390 the primary button under the thumb; an empty state is one
sentence and one action; no sentence that explains the product. Put the same screen in et, en and
ru side by side: the longest language must not change the layout (a button that wraps only in ru, a
title that pushes the action below the fold).

## 5 · The shells

The `:root` tokens on `/app` and `/too` must match main.css. Run this on `/app`, then on `/lunasta`
(a main.css page that never redirects), and compare (letter case in hex and quotes around a family
name do not count):

```js
['--color-black', '--color-paper', '--color-accent', '--color-muted', '--color-line', '--color-line-strong', '--font-serif', '--font-sans']
  .map((v) => [v, getComputedStyle(document.documentElement).getPropertyValue(v).trim()])
```

Then compare the shells' own copies of the voice with what the person sees next, from the probe's
`expected` rows on `/app` and on `/haldus?alusta`, the one signed-out page with the portals' root:
`/minu` and `/haldus` set `html { font-size: 17px }`, while the shells and `/lunasta` keep 16 px, so
every rem value grows by a sixteenth on the way in. The pairs: the shell's `.p-h` with
`.p-sub-title`, its `.p-btn` with `.p-go`, its `.p-btn-2` with `.p-go-2`, and `.eyebrow` with
`.eyebrow`; once a shell carries the new classes, each with the same class. A class the first
screen of `/haldus?alusta` does not show (today `.p-go-2`) goes under Not covered. Letter spacing
`0px` and `normal` are the same. A person moves from the shell to the portal in the first minute.

## 6 · Cleanup

Put `sukoda_lang` back to its earlier value and remove nothing else from `localStorage`: the pane
keeps Marko's demo sessions. Remove the probe's own keys from `sessionStorage`:

```js
Object.keys(sessionStorage).filter((k) => k.startsWith('dvr|')).forEach((k) => sessionStorage.removeItem(k))
```

Reset the window with `resize_window` preset `desktop`. Stop the server you started
(`preview_stop`); leave alone one you did not start.

## Output

1. **Verdict**, first: GREEN / YELLOW / RED, one sentence why, and the most urgent item. Then the
   resolved scope, the three CSS commits from step 0, and the server (localhost:5183 at `<sha>`, or
   sukoda.ee).
   - **RED:** what a person would call broken: letters in a fallback font, text cut off or a sideways
     scroll at 390, a string in the wrong language or a raw key, a console error that goes with
     something broken on the screen.
   - **YELLOW:** drift that still renders correctly: a utility overriding a portal class, more than 3
     sizes or 2 colours on a screen, a touch target under 44 px, shell tokens out of step, a
     `langMismatch`.
   - **GREEN:** neither.
   - Any other console error is Watch. Known noise: on every load `/minu` sends two warm-up requests
     with `Bearer warmup`, and they answer 401 on purpose.
2. **Punch list**: Fix-now / Watch / Noted. Each line: page · screen · width · language, the element
   with its classes, measured against expected, the `file:line` that causes it, one-line fix.
3. **Brief** saved to `docs/reviews/VISUAL_REVIEW_<YYYY-MM-DD>.md`: scope and commits; the expected
   values per class (and where a shell differs); the capture index (page × screen × width ×
   language → clean, or the findings); class drift; Cyrillic per family and weight; cut-offs;
   language leaks; console and network errors; **Not covered** (colour contrast: the pane has no
   Lighthouse; signed-in screens when Marko was not there to type a code; anything skipped); the three
   screens most worth a second look. The repository is public: the brief carries no names, phone
   numbers, e-mail or street addresses, codes or links. On a signed-in screen record the element,
   its classes and the measurement, never the text.

Fix-now items are proposals for Marko: the fix is an `/ehitaplaaniga` slice checked with `/verify` in
ui mode. This skill fixes nothing.
