---
name: cto-review
description: The engineering lead SUKODA does not have. A periodic read-only audit of the whole codebase that answers four questions: is anything about to hurt a resident, a provider or the data; is the code getting easier or harder to change; which mistakes keep escaping and what guard stops each class; what to do next. Covers the mega-files, pure logic in haldus-core.js and its tests, the crons, Firestore indexes and query shapes, and cost at 500 paying providers. Modes: pulse (monthly numbers), full (quarterly), deep: <domain>. Use when Marko asks for a CTO review, monthly as a pulse, and before a big build such as the app or a new country. Read-only; the brief is saved to docs/reviews/.
argument-hint: "[pulse | deep: <domain>], or nothing for the full review"
---

# /cto-review: is the code getting easier or harder to change

SUKODA is built by Marko with Claude and Cursor sessions, and nobody owns engineering. This skill is
that missing person. It is not `/review` (one change) and not `/design-review` (the screens). It
answers four questions:

1. Is anything about to hurt a resident, a provider or the data?
2. Is the code getting easier or harder to change, and why?
3. Which mistakes keep escaping, and what guard would stop each class for good?
4. What should be done next, in an order Marko can act on?

$ARGUMENTS

## How to think

- **Fix the factory, not just the product.** The authors are sessions with no memory. A recurring
  finding ends in a **guard**: a test in `functions/test/`, a check in `scripts/ui-lint.js`, a CI
  step, and only as a last resort a sentence in `CLAUDE.md` or a `.mdc` file. Prose is the weakest
  guard: it costs context in every session forever.
- **Direction, not raw counts.** Counts rise while the product grows. Density (per 1 000 lines) and
  what is new since the last review are the findings.
- **Verify before flagging.** Read the code and `git log -5 -- <file>` first. A false Fix-now teaches
  Marko to ignore the list.
- **Closed decisions stay closed.** Read the decisions in `PLATVORMIPLAAN_2026.md` and
  `docs/plaanid/` first (Flutter for the app, one app, no React rewrite). Raise one again only when
  its own condition has changed.
- **Say what you did not look at.** The handlers do not fit one run. Every brief has "Not covered"
  and a coverage ledger, so gaps rotate instead of hiding.
- **Name what is good.** Sessions copy what is praised as much as they avoid what is flagged.
- **The repository is public.** An unfixed security or scoping finding (auth, a rules `match`, a
  pre-session route without its guard, an exploitable advisory, a secret in a log) goes to Marko in
  chat only; the brief names it after the fix ("a scoping miss in the desk API, fixed in `<sha>`").
  Secrets are named, never printed, and `functions/.env*` is never opened.
- **Derive, don't hardcode.** Count sizes, routes and crons each run; never copy them from a rule.

## Modes

| Invocation | Runs | When |
|---|---|---|
| `/cto-review pulse` | phases 0–2, a short chat verdict with the numbers, no brief | monthly |
| `/cto-review` | everything | quarterly, before a big build (the app, Finland), or when a pulse shows a trend breaking |
| `/cto-review deep: <domain>` | phases 0–1, then 5b on that domain | when one area feels off |

Domains: scheduling (`syncSchedule`, the crons, `overlaps`, holidays, away periods) · money (plans,
home payment, the Stripe webhook) · sign-in and sessions (codes, magic links, `portalSessions`,
account deletion) · mail and push (`sendEmail`, templates, `resolveRecipients`, `push.js`) · desk
signup and plan limits · documents and uploads · lunasta and cards · languages (`T`, `langOf`,
`pick`, `haldus-ru.js`).

A full review less than six weeks after the last one is usually a mistake: say so and offer `pulse`.

## Ground rules

- **Read-only.** The only file written is `docs/reviews/CTO_REVIEW_<YYYY-MM-DD>.md` (none in pulse
  mode). No code edits, no edits to `CLAUDE.md`, the rules or the skills, no `firebase` command that
  changes anything, no production reads: this skill reads code; production is `/ops-review`.
- Scratch files go to the session scratchpad.
- **Subagents.** The phases are independent: fan out. `general-purpose` agents for anything that
  judges code (phases 2–5, 7, 8), `Explore` agents only to locate files. Give each the read-only
  rule, the public-repository rule above, verify-before-flag, the output shape, and `file:line` for
  every claim. Re-check yourself anything headed for Fix-now.

## Phase 0 · Last time's list

```bash
cd "$(git rev-parse --show-toplevel)"
ls docs/reviews 2>/dev/null | grep -E '^CTO_REVIEW_.*\.md$' | sort | tail -1   # none → the first review: say so
```

Every item in the previous `## Punch list`: fixed / partly / untouched / worse / withdrawn (a false
positive), with evidence. An item untouched across two full reviews moves up one level, but first
ask why: if the honest answer is "it does not matter", withdraw it. A list that only grows is the
review failing. Rule candidates left undecided last time go to Output 4 again; never a third time.

## Phase 1 · Numbers

The same commands every run, so the next one can diff against this brief's `## Metrics` table.

```bash
cd "$(git rev-parse --show-toplevel)"
git rev-parse --short HEAD                                   # the audit commit, into the brief
wc -l functions/*.js functions/lib/*.js *.html assets/js/*.js assets/js/minu/*.js public/*.js | sort -rn | head -15
grep -cE "^\s*'(GET|POST|PUT|PATCH|DELETE) /api/" functions/haldus.js          # routes in the handler maps
grep -cE "^exports\.[A-Za-z]+ *=" functions/index.js                            # exports in index.js
grep -nE "pubsub\.schedule|firestore\.document|timeoutSeconds|memory:" functions/*.js   # crons, triggers, limits
npm test 2>&1 | grep -E "^# (tests|pass|fail|skipped|todo) |# SKIP"   # a skipped test is a guard not running
node scripts/ui-lint.js; echo "lint:ui exit $?"
grep -c '"collectionGroup"' firestore.indexes.json
grep -n '"runtime"' firebase.json                                              # the runtime that deploys
grep -n "node" functions/package.json .github/workflows/ci.yml                 # engines and the CI Node
gh run list --branch main --limit 10
```

Then the platform, read-only:
`(cd functions && npm ls --package-lock-only --depth=0; npm outdated; npm audit --omit=dev)`. In a
fresh worktree without `functions/node_modules`, `npm outdated` shows the current version as
MISSING: `npm ls` reads it from the lockfile, and so does the audit. A high or critical advisory in a
direct dependency that reads request bodies (`zod`, `cors`) outranks the rest. Then the support
dates of the Node runtime in `firebase.json` `functions.runtime` (it overrides `engines`; a
mismatch with `engines` or with the CI Node is a finding) and of the `firebase-functions` major in
use, from Google's runtime support page, with the date read. A decommissioned runtime blocks every
deploy, including an urgent fix: a decommission date inside the next two quarters is Fix-now, a
deprecation date there is Watch.

Read the numbers like a CTO: which files grow fastest (`git log --since=<last review> --numstat`),
whether `functions/lib/haldus-core.js` grows with its tests or without them, which domains carry the
thinnest tests against their risk (money, scheduling, sign-in and mail outrank everything), whether
a skipped test is skipped in CI too (`gh run view <id> --log | grep '# SKIP'`: then that guard runs
nowhere), and whether the rules still quote true sizes (`sukoda.mdc` §2 names the mega-files with
line counts). A pulse continues to phase 2 and stops there.

## Phase 2 · What is new since the last review (read all of it)

The old code was read last time; the new code never has been.

```bash
prev=<the audit commit in the last brief>   # first review: $(git rev-list -1 --before='90 days ago' HEAD)
git diff --stat "$prev"..HEAD -- functions '*.html' assets public scripts firestore.rules firestore.indexes.json firebase.json | tail -1
git diff "$prev"..HEAD -- functions | grep -E "^\+\s*'(GET|POST|PUT|PATCH|DELETE) /api/|^\+exports\.|^\+\s*const [A-Za-z]+Job = "
git diff "$prev"..HEAD -- package.json functions/package.json | grep '^[+-] '
```

Read every new or changed route in full:
- **Auth first, then body.** `authenticateProvider(req)` on desk routes, the client session on
  portal routes; every query scoped to `provider.id` or the session's `orderId`; an `orderId` from
  the body checked against the caller. Pre-session routes (sign-in, signup, lunasta, the Stripe and
  Cal webhooks) are legitimate exceptions: list each with its guard (rate limit, signature), never
  skip one silently.
- **Input capped:** `str(v, max)`, `core.sanitize*` or a Zod schema from `functions/lib/schemas.js`.
- **Errors** as `{ error: { et, en, ru } }`; no `err.message`, stack, Firestore path or Stripe body
  reaches the client.
- **Idempotent** where the UI can double-submit (redeem, confirm, complete, pay, invite): state
  checked before the write; a transaction for slots, credits and plan limits.
- **The right order:** a handler that changes an order and then decides on mail, a reminder or a
  conflict reads the changed data, not the stale snapshot.
- **Every writer:** a field whose writes changed is grepped in `functions/index.js`,
  `functions/haldus.js` and `scripts/`.
- **New crons and triggers:** a mark that makes a second run harmless (`remindedFor`,
  `holidayNoticesSent`, `morningPushFor`), a `try/catch` per order, the runtime against the timeout.
- **New collections:** `firestore.rules` denies what it does not match; a new `match` that allows
  anything is Fix-now. New queries go to phase 5c.
- **New secrets:** a new name in `SECRETS` (`functions/lib/config.js`) or a new
  `process.env.<NAME>` in the diff, read safely when unset. Names only: never open `functions/.env`
  (live values; `/ops-review` compares the names). **New dependencies** maintained, sane licence,
  not a second copy of something in the tree.

A security or scoping miss is Fix-now whatever its size. It goes to Marko in chat, and into the
brief only once fixed.

## Phase 3 · Escaped bugs: which gate should have caught it

SUKODA commit messages describe the new state, not the fix ("…näeb koduhoidja õiget teadet…"), so
grepping for "fix" misses most. Two sources:

```bash
git log "$prev"..HEAD --format='%h %s' | grep -iE "parand|viga|vale |katki|enam |nüüd|õige|revert"
grep -nE "^## Parandatud|Põhjus" docs/plaanid/*.md
```

Sample 10–12, weighted toward money, scheduling, sign-in, mail and what a provider or resident saw.
For each: what broke, in one sentence; who found it (a test, `/verify`, Marko, Cristelle, a
provider, an App Store check); which gate should have caught it (a pure-logic test, `lint:ui`,
`/review`, `/verify` in ui or data mode, none exists); and whether the fix guarded the class or only
the instance. Cluster the answers: three of one kind is a missing guard, so propose it concretely. A
bug that passed existing tests means a test asserts the wrong thing.

## Phase 4 · Incident guard ledger

SUKODA's incidents live in prose: `portal-html.mdc` "Voice" (the 21.09 drift, the reply lost in an
e-mail, the empty-tab flash), the plan §0.5 and §3.8, the dated redlines in `kirjuta`, the
"Parandatud" sections in `docs/plaanid/`, `docs/PORTAL-AUDIT.md`.

```bash
grep -rnE "21\.09|Põhjus|intsident|incident" CLAUDE.md .cursor/rules .claude/skills PLATVORMIPLAAN_2026.md docs | head -60
```

| Incident class | Last seen | Guard today | Guard type | Verdict |
|---|---|---|---|---|

Guard type is **mechanical** (a test, `lint:ui`, a CI step), **procedural** (a skill step) or
**prose only**. A class that happened twice and is still guarded by prose only is Fix-now. Where a
mechanical guard now exists (`ui-lint.js`, `ru-strings.test.js`, `minu-strings.test.js`,
`rewrites.test.js`, `shell.test.js`), propose deleting the prose it made redundant: a shorter
rulebook is a deliverable.

## Phase 5 · Shape

**5a. The module map from real calls:** each page's `fetch('/api/…')` → the `firebase.json` rewrite
→ the function (`haldusApi`, `portalExtrasApi`, `adminProvidersApi`, `lunastaApi`, the `index.js`
exports) → the handler key → the collections it writes. Trace the core flows end to end: desk signup
→ code → prices → plan; add a home → schedule → `syncSchedule` → bookings → mail; the 07:00 morning
push → visit → Tehtud → rhythm; a resident's request → Soovid → answer → the card; a lunasta code →
home; Stripe checkout → `stripeWebhook` → `stripeWebhookEvents` → `processStripeWebhookEvent`; the
app contract (`X-Sukoda-App`, `/api/haldus/push`, account deletion, `docs/NATIIVNE-RAKENDUS.md`).
Then answer:
- Where does one feature touch 4+ places (a new text: the page `T`, `haldus-ru.js`, a mail template,
  the catalogue)? Name the coupling.
- What is solved twice (an `api()` helper per page, `langOf` in core and in `haldus.js`, date
  formatting per page)? 3+ copies → name the shared helper and sketch it; 2 → note it.
- What legacy still runs (Cal.com, the archived subscription flow, Arco remnants per
  `docs/plaanid/2026-11-22-arco-ja-arendaja-valja.md`, `admin.html` endpoints in `index.js`)?
- What must change before the decided builds: the Flutter app on the same API; Finland with a fourth
  language and an invoice that shows the labour share?
- What is good and should be copied? Name the cleanest recent piece and why.

**5b. Deep dive** (full run: one domain; `deep:` mode: the named one). Pick by churn × risk ÷ time
since its last deep dive in the coverage ledger, and say why. Read the whole domain: page,
handlers, core, tests, as a new senior hire would in the first week. Are its invariants enforced or
only assumed? Do the tests assert what a provider would recognise ("a visit on a public holiday is
skipped") or implementation details?

**5c. Indexes and query shapes.** List every chained query with more than one clause:

```bash
node -e "
const fs = require('fs');
for (const f of ['functions/haldus.js', 'functions/index.js', 'functions/push.js']) {
  const t = fs.readFileSync(f, 'utf8');
  const re = /collection(?:Group)?\('(\w+)'\)((?:\s*\.(?:where|orderBy|limit)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+)/g;
  for (let m; (m = re.exec(t));) {
    const ops = [...m[2].matchAll(/\.(where|orderBy)\('([\w.]+)'(?:\s*,\s*'([^']+)')?/g)].map((x) => x[1] === 'where' ? x[2] + ' ' + (x[3] || '?') : 'orderBy ' + x[2]);
    if (ops.length > 1) console.log(f.split('/').pop() + ':' + t.slice(0, m.index).split('\n').length, m[1], '|', ops.join(' · '));
  }
}"
grep -nE "^\s*[A-Za-z_]+ = [A-Za-z_]+\.(where|orderBy|limit)\(" functions/*.js   # queries built step by step
```

The regex follows two levels of parentheses inside an argument (`Timestamp.fromDate(new Date())`);
a deeper one cuts the chain short, so check a chain it prints with one clause less than the code.
The grep finds queries built step by step (`query = query.where(…)`), which the regex cannot see:
read their callers for the filter combinations that really run.

A chain that mixes an equality with a range (`<`, `<=`, `>`, `>=`, `!=`, `not-in`) or an `orderBy`
on another field needs a composite index in `firestore.indexes.json`; without it the query fails
with FAILED_PRECONDITION, and only when the first provider reaches that path. An index no query uses
costs a write on every document. Also flag unbounded reads (`.get()` without `limit` on a collection
that grows with providers), per-request reads that grow with homes, and reads that grow with time (a
query by `orderId` with no date bound and no `limit` reads every booking the home ever had).
Indexes that exist in production but not in the file are `/ops-review`'s.

## Phase 6 · Scale and cost at 500 paying providers

The target is in `docs/plaanid/2026-12-02-500-koduhoidjat.md`: 500 providers on Standard (up to 20
homes each). Model it from the code, and state every assumption (homes per provider: the plan
limits bound it, 3 and 20; take 10 as the middle unless data says otherwise).

| Driver | Code path | Per provider per month | × 500 | Unit price (source, date) | Per month |
|---|---|---|---|---|---|

- **The crons first.** `generateScheduledVisits` reads every order with `schedule.active`, skips
  the unpaid and paused ones in memory, and runs `syncSchedule` on the rest one order at a time.
  Count the reads, writes and mails per order from the code, multiply by the homes at 500
  providers, and compare the runtime with the timeout in `runWith` (none set means the 1st-gen
  default of 60 s; 540 s is the most a 1st-gen scheduled function can have). Model a read that grows
  with a home's age (5c) at one and at two years, not as a constant. A cron that times out stops
  part-way: the homes after the stop get no visits, and what runs after the loop (today the holiday
  digest and the 07:00 morning push) is lost for every provider. Read what comes after the loop.
- **Firestore:** the queries each page runs on load (desk, portal) × opens per day; writes per visit
  from creation to Tehtud; index writes.
- **Mail:** `sendEmail` call sites per event (a new home, a schedule, a reminder, a request, a reply)
  × events per month, against the Resend plan's monthly and daily caps (`/ops-review` reads the
  plan). A cap is silent: `sendEmail` stores the failure in the `mail` collection and tells nobody.
- **Functions** invocations and compute, Cloud Scheduler jobs, Hosting bandwidth, Stripe fees on the
  plan payments. FCM costs nothing.

Prices come from the current public price pages with the date read, never from memory. The result is
the table and **the first thing that breaks** (usually a timeout or a cap, long before the bill).

## Phase 7 · Rule compliance sweep (mechanical; a cheaper model is fine)

Only what the numbers do not cover; new code first, legacy second.

```bash
cd "$(git rev-parse --show-toplevel)"
grep -nE "const et = lang !== 'en'|lang === 'en' \?" functions/*.js | wc -l      # the binary language pattern
grep -nE "order\.customer\??\.email" functions/*.js | grep -v resolveRecipients | head   # recipients past core.resolveRecipients
grep -nE "new Date\([a-zA-Z_.]*([dD]ate|[dD]ay|Str)\)" functions/*.js functions/lib/*.js | head   # new Date on a YYYY-MM-DD string
grep -nE "json\(\{[^}]*\b(err|e|error)\.message" functions/*.js | head            # raw error text to the client
grep -nE "console\.log\([^)]*(req\.body|token|password)" functions/*.js | head
```

Then: `{ et, en }` text objects without `ru` in templates and handlers (the lint covers only
`haldus-core.js`); `T` keys missing a language in `minu.html` and `lunasta.html` (the tests cover part
of it; say which); prices hardcoded outside the one split function. Hand-offs, not duplicates: the
screens are `/design-review` and `/design-visual-review`, production is `/ops-review`, the security
baseline is `docs/PORTAL-AUDIT.md`. Report only the date of each one's last brief, and flag it if
older than a quarter.

## Phase 8 · The instructions are the team

Every session's onboarding is `CLAUDE.md`, the three `.mdc` files and the skills. Audit them:
- **Stale:** sizes and counts the rules quote (the mega-file line counts in `sukoda.mdc` §2, the
  ternary count in `portal-html.mdc`, the test count in the plan §3.8) against phase 1; paths that no
  longer exist.
- **Contradictory:** rules that disagree between `CLAUDE.md`, a rule file and a skill; a session obeys
  whichever it read last.
- **Unenforced and broken:** prose rules phases 2–7 found broken more than once → propose a
  mechanical guard and cut the prose to one line.
- **Dead weight:** history and incident stories whose guard is now mechanical.
- **Missing:** a smell seen in two or more places that no rule covers → a rule candidate in the same
  style, marked *candidate, not adopted*.
- **Gates running:** red CI runs on `main` that were pushed anyway; whether the Väravad line shows up
  in recent summaries and PR bodies.

Never edit the instruction files from this skill.

## Output 1 · Chat verdict (Estonian, plain, for Marko)

```
<✅|⚠️|🚨> /cto-review — <ROHELINE|KOLLANE|PUNANE>, <üks lause, miks>
```

Then, without file paths unless essential: the most urgent thing; last list's fate (N parandatud · N
puutumata · N tagasi võetud); 3–5 findings, each as impact first, then what to do; what is good; what
was not covered; the decisions (Output 4).

- **PUNANE:** an auth or scoping miss; red CI on `main`; a cron that the phase 6 model shows
  stopping part-way at today's counts (from Marko or the last `/ops-review`; without them, say the
  model is unchecked); an incident class that recurred with no mechanical guard; a money or scheduling correctness
  doubt that reading cannot dismiss; a Fix-now untouched across two full reviews.
- **KOLLANE:** Fix-now items, but none of those; or a density worse by more than 15 %.
- **ROHELINE:** no Fix-now items, densities flat or better.

"A big file grew" is never by itself PUNANE.

## Output 2 · Punch list (chat and brief)

IDs `CTO-<YYYY-MM>-<n>`; a carried-over item keeps its ID. Each: what, the impact on a resident or a
provider, evidence (`file:line`), a one-line fix, the **guard** that stops it recurring, the scope
tag, and its age in reviews.

| Scope tag | Meaning |
|---|---|
| **trivial-safe** | 1 file, no behaviour change |
| **moderate** | 2–10 files, bounded; tests and `/verify` |
| **wide-blast** | 10+ sites, or auth, money, scheduling or rules; through `/ehitaplaaniga`, supervised |
| **needs-decision** | a product, money or cost decision first (CLAUDE.md "Who decides"): ask, propose no code |

Buckets: **Fix-now** (hurts people, data or money, or compounds fast) · **Watch** (a trend) ·
**Noted**. Scaling guesses (an unbounded query, a missing index) are Watch unless measured or the
phase 6 model shows them breaking. Keep Fix-now to what can realistically be done before the next
review: ten Fix-now items means none of them are.

## Output 3 · The brief

`docs/reviews/CTO_REVIEW_<YYYY-MM-DD>.md`, in English and self-contained: it doubles as the brief for
an outside engineer doing a one-hour favour review. These headings in this order, so the next run can
parse them:

1. `## What this is` and `## Stack` (two short paragraphs for the outsider)
2. `## Verdict`
3. `## Previous-review delta`
4. `## Punch list`
5. `## Metrics` (phase 1, with the audit commit)
6. `## New since <commit>`
7. `## Escaped bugs`
8. `## Incident guard ledger`
9. `## Shape` (module map, flows, what is good)
10. `## Deep dive: <domain>`
11. `## Scale and cost at 500 providers`
12. `## Rule and instruction findings` (candidates marked *candidate, not adopted*)
13. `## Coverage ledger` (domain | last deep dive | last full route read), carried forward
14. `## Not covered this run`
15. `## Questions for a senior engineer` (3–5 where a model is poorly placed to judge)

No placeholders. Before saving, check that every security item in the brief says `fixed in <sha>`;
an unfixed one stays in chat. The brief is the only file written: commit it on its own (staged by
name, an Estonian message) on a branch that reaches `main`, or the next run starts from the wrong
baseline. Commit only on a green `npm run check` (CLAUDE.md: never commit on red); when it is red,
leave the brief uncommitted, name the red check in the verdict and ask Marko whether to commit it.

## Output 4 · Decisions for Marko

1. **Proposed work:** Fix-now items grouped into as few `/ehitaplaaniga` slices as sensible, each
   naming the stop conditions it touches (`sukoda.mdc` §4).
2. **Guards to add:** each test, lint check or CI step, with one line on its cost and what it stops.
3. **Rule candidates:** adopt or reject, including those carried over undecided.
4. **Rules to delete:** prose a mechanical guard made redundant.
5. **Outside the code:** what only production can answer (a backup, a secret, a quota) goes to
   `/ops-review`.
