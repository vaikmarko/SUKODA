---
name: keelekontroll
description: The machine language gate. Every text a resident or a provider sees, in every language SUKODA ships (functions/lib/keeled.js), is read by a native editor agent per language, fixed, and then attacked by a separate checker agent that sees only the final strings and the Estonian source. Marko does not approve wording in any language (Marko 9.12.2026); this gate does. Use after any change that adds or edits user-visible text (T dictionaries, haldus-ru.js, catalogues, e-mail and push templates, placeholders, static page copy), before /shipit and before every deploy that carries new text; also when a new language is added. Not for plans, docs or commit messages (those are /kirjuta).
argument-hint: "[git range, default origin/main..HEAD] [--lang en,ru]"
---

# /keelekontroll: machines read, fix and check every language

Marko reads Estonian but not every language the product ships in, and growth runs in many languages
at once. So wording is decided by this gate, not by a person: an editor per language, then an
independent checker, then the deterministic tests. Marko decides only meaning: what a text promises,
prices, who receives what, which service exists in which country (CLAUDE.md "Who decides").

The Estonian string is the source of truth for meaning. Every other language says the same thing
natively, never word for word.

```
- [ ] 0 Scope: the changed strings, per language, with file:line and key
- [ ] 1 Deterministic checks
- [ ] 2 Editors in parallel, one per language (et included)
- [ ] 3 Apply wording fixes, sort out meaning mismatches, npm run check
- [ ] 4 Checkers in parallel, one per language, fresh eyes
- [ ] 5 Report with the gates line
```

**0 · Scope.** Resolve the range (default `origin/main..HEAD`) to a diff and save it to the session
scratchpad. `node scripts/tekstid.js <from> <to> > scope.json` lists every language-keyed string that is
new or changed, with key, file:line and every language's value; split it per language for the editors.
Add by hand what it cannot see: static HTML copy outside scripts (the text a page shows before Alpine
starts) and strings built outside a language object. The surfaces to cover: dictionary entries in `minu.html`,
`haldus.html`, `assets/js/haldus-ru.js`, `assets/js/minu/*.js`, the static pages, `functions/haldus.js`
and `functions/index.js` (mail `T` objects, push texts, error objects `{ et, en, ru }`), catalogues in
`functions/lib/haldus-core.js`, placeholders and static HTML copy that is visible before scripts run.
For each, record the key, every language's value and the Estonian source next to it. Languages come
from `functions/lib/keeled.js`, not from memory. Nothing changed → say so and stop.

**1 · Deterministic checks.** `npm test` (the parity tests: same keys and placeholders in every
language, catalogue `ru` non-empty, `keeled.test.js`) and `npm run lint:ui` (inline language
ternaries, entries without `ru`). A red check is fixed before any agent runs.

**2 · Editors.** One `Agent` per language, all in one message, each with this brief and its own slice
of the scope list (key, Estonian source, current value, file:line, where it appears: button, mail
subject, error, placeholder):

> You are a native {language} copy editor for SUKODA, a home-care app used by housekeepers (the desk)
> and the households they serve (the family app). Read `.cursor/rules/portal-html.mdc` (voice: English
> plain, no marketing; Russian «вы», neutral, no diminutives; no exclamation marks or emoji in any
> language; "Dates"; the words rules) and, for Estonian, `.claude/skills/kirjuta/SKILL.md`. For each
> string: does it say exactly what the Estonian source says, would a native write it this way on this
> surface, does it use the same word for the same concept as the existing screens (grep the language's
> dictionary for the concept before deciding), are placeholders `{name}`, `${…}`, HTML tags and line
> breaks intact, does a button or row label fit (Russian runs about 30% longer), are dates, times and
> money in this language's form. Return a list: file, line, key, old, new, reason, and kind:
> `wording` (a better way to say the same thing) or `meaning` (the string says something other than
> the Estonian, or the Estonian itself is wrong or unclear). Change no files. An empty list is a valid
> answer; do not invent findings.

**3 · Apply.** Apply every `wording` fix yourself with Edit, surgical, in the file and key named.
For `meaning`: if the translation drifted, rewrite it to the Estonian meaning; if the Estonian is
wrong or unclear, fix it through `/kirjuta` and carry the change into every language. A meaning
question that touches a stop condition (`sukoda.mdc` §4: money, who gets a mail or push, a journey)
goes to Marko as a question about meaning, never as "please approve this text". Then `npm run check`.
When a parity or text test pins the old wording, update the test to the new string in the same edit.

**4 · Checkers.** One fresh `Agent` per language, in one message. It gets only the final strings with
their Estonian source and surface (`node scripts/tekstid.js <from> .` reads the working tree with the
fixes in it), not the editor's reasons, and the same rules files:

> Try to find what is still wrong in these {language} strings: a meaning that differs from the
> Estonian, a phrase no native would write, a term that differs from the existing screens, a broken
> placeholder, a label too long for its place. Default to "fine" when unsure; report only what you can
> show. Return file, line, key, problem, fix.

Its findings go back through step 3 once. Whatever a second checker round still finds is written in
the report as an open item with its proposed fix, never silently dropped.

**5 · Report.** One gates line, in Estonian, for the summary:

```
/keelekontroll ✅ et 4 teksti, 0 parandust · en 38, 6 · ru 41, 9 · kontrollija 2 leidu, mõlemad parandatud · npm run check ✅
```

Then, only if there are any, the meaning questions for Marko, each as one plain question with a
recommended answer. No list of texts to approve.

## Rules

- Never ask Marko to approve, review or confirm wording in any language. The gate is the approval.
- The glossary is the existing screens until `docs/plaanid/2026-12-09-sonad.md` is adopted; then it is
  that table. A term change across the product is its own change through this gate, not a side effect.
- A new language is added only together with a full run of this gate over every string in it.
- The gate writes code only through step 3; it never pushes or deploys.
