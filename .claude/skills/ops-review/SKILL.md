---
name: ops-review
description: The production audit: the distance between what SUKODA promises in writing (the privacy page, the terms, the partner contract) and what can be proven. Firestore backups and a restore drill plan, secrets in Firebase secrets (names and dates only), who has access to the Firebase and Google Cloud project, the Resend sending domain, Stripe webhook deduplication, what is deployed against the repository, and the bus factor. Use quarterly, before answering a partner's or the App Store's questions about data, and after any incident. Read-only: never deploys, never writes production, never prints a secret; ends with a console checklist for Marko, and the report stays out of the public repository.
argument-hint: "[backups | secrets | access | mail | stripe], or nothing for the full review"
---

# /ops-review: is production safe, or do we only say so

`/cto-review` reads code. It cannot see whether a backup exists, a key was rotated, the sending
domain still verifies or the crons ran this morning. This skill covers that half: **the distance
between what we promise and what we can prove.**

SUKODA holds homes, door codes, household contacts and the providers' calendars, and says in writing
(`privaatsus.html`, `tingimused.html`, `PARTNERLEPING_NAIDIS.md`) how it treats them. Every such
sentence is either backed by evidence or it is a liability.

$ARGUMENTS

## How to think

- **Evidence or it did not happen.** A policy line and a config value are claims. Evidence is a log
  line, a listed backup with its date, a DNS record, a count, or Marko reading a console and saying
  what it shows.
- **Three states, never a fourth:** *verified* (seen this run: say what), *not verified* (say why
  and who can), *failed*. Never ✅ on the strength of a document.
- **A promise nobody keeps is worse than none.** When a promised routine has never happened, the
  finding is "do it once, set a frequency one person keeps, and correct the text".
- **Most of production is behind a login this session does not have.** Do not guess and do not
  skip: collect those checks into the console checklist (Output 3), ask Marko in the run, and record
  his answers with the date.
- **Plain language.** Every finding says what could happen to a resident, a provider or the company,
  then what to do.

## Ground rules

- **Read-only, always.** No writes to Firestore or Storage, no deploy, no config or secret change, no
  rotation, no restore, not even a "safe" one. This skill reports; it never fixes.
- **The Firebase MCP's read tools only:** the `*_get_*` and `*_list_*` tools,
  `firebase_get_security_rules` and `functions_get_logs`, with documents only under the data rule
  below. Never a tool that creates, updates, deletes, deploys, sends or sets: no
  `firestore_create_backup_schedule`, `firestore_update_backup_schedule`,
  `firestore_delete_backup_schedule`, `firestore_delete_backup`, `firestore_update_database`,
  `firestore_*_document` writes, `firestore_create_index` / `firestore_delete_index`,
  `firebase_deploy`, `messaging_send_message`, `auth_update_user`.
- **Never read or print a secret value.** Names and dates only. Never `firebase functions:secrets:access`,
  `gcloud secrets versions access`, `firebase functions:config:get`, or `cat` on `functions/.env`. If
  a value appears in any output, do not repeat it, and tell Marko it was exposed in the session.
- **Production data: counts, never content.** Reading documents needs Marko's yes in this run,
  naming the collections, and then only `firestore_list_documents` with `mask.fieldPaths` naming the
  fields counted (dates, states, types). Never `firestore_query_collection` (it returns whole
  documents) and never an unmasked get or list on `mail`, `stripeWebhookEvents`, `portalSessions`,
  `loginCodes` or `orders`: a mail that failed still holds a sign-in link that works, and a Stripe
  event holds the customer's details. Report counts and states, never names, e-mail addresses, door
  codes, addresses or message text. No ad hoc scripts against production.
- HTTP checks are unauthenticated `GET`s only.
- **The report stays out of the repository.** `vaikmarko/SUKODA` is public, and a map of
  production's weak spots does not belong on GitHub. Write it to
  `~/Documents/SUKODA/ops-review/OPS_REVIEW_<YYYY-MM-DD>.md` (or where Marko says) and tell him the
  path. Scratch files go to the session scratchpad.

## Phase 0 · Last time's list

```bash
ls ~/Documents/SUKODA/ops-review 2>/dev/null | grep -E '^OPS_REVIEW_.*\.md$' | sort | tail -1   # none → the first review: say so
```

For each previous punch-list item: done / partly / untouched / withdrawn, with evidence. An item
untouched across two reviews moves up a level, after asking whether it is really needed.

## Phase 1 · Promise ledger

Read the visible text of `privaatsus.html` and `tingimused.html` (every language the page offers
must promise the same; today that is et and en, while the resident pages also speak ru), `PARTNERLEPING_NAIDIS.md`, `PARTNERI_JUHEND.md`, the claims on `index.html` and
`koduomanikule.html`, and the App Store privacy answers once they exist (`docs/NATIIVNE-RAKENDUS.md`).
Extract every sentence that promises a place ("EU region"), a list of processors, a retention period,
a deletion, a security control or a notification.

| Promise | Where | Who relies on it (residents, providers, a partner, Apple) | Evidence this run | State |
|---|---|---|---|---|

Check at least: the database region and the documents bucket's location against the "EU region"
line; the processors the page names against what the code calls (a service the code uses and the
page does not name is a finding); the deletion promise (how soon a removed home's data is gone)
against how long backups keep the data. A promise to an outside
party with no evidence is the highest severity in this review.

## Phase 2 · Backups and restore

Firebase MCP, read-only:
- `firebase_get_environment`: the project (`sukoda-77b52`) and the signed-in account
- `firestore_list_databases` (`parent: projects/sukoda-77b52`): per database `locationId`,
  `pointInTimeRecoveryEnablement`, `versionRetentionPeriod` and `deleteProtectionState`. In the EU:
  `eur3`, `europe-central2`, `europe-north1`, `europe-north2`, `europe-southwest1`, `europe-west1`,
  `europe-west3`, `europe-west4`, `europe-west8`, `europe-west9`, `europe-west10` and
  `europe-west12`. Everything else is outside the EU, `europe-west2` (London) and `europe-west6`
  (Zürich) included, and goes straight into the promise ledger. Delete protection disabled on
  `(default)` is a finding; turning it on is Marko's console step.
- `firestore_list_backup_schedules` (`parent: projects/sukoda-77b52/databases/(default)`) and
  `firestore_list_backups` (`parent: projects/sukoda-77b52/locations/-`): recurrence, retention, the
  newest backup's date. `{}` means none.

Without a schedule, a deleted collection, a bad deploy or a script run against the wrong project can
be undone for seven days with point-in-time recovery, and without it only by reading versions from
the last hour (`versionRetentionPeriod: 3600s`) by hand.

Uploaded documents live in Cloud Storage, in the bucket the code names (`grep -n "_BUCKET = "
functions/*.js`):

```bash
gcloud storage buckets describe gs://<bucket> --format='yaml(location,location_type,versioning_enabled,soft_delete_policy,retention_policy)'
gcloud storage ls 'gs://<bucket>/**' 2>/dev/null | wc -l     # a count only, never the object names
```

The location goes into the promise ledger like the database's (a bucket in `EU` or in a region on
the list above is in the EU; Cloud Storage writes it in capitals). A field missing from the output
is off. The count goes against what `privaatsus.html` says about files.

**Restore drill: propose it, never run it here.** Marko restores the newest backup into a new
database (never over `(default)`), after checking the flags with `--help`:

```bash
# Marko runs these, never Claude: the first creates a billable database, the second deletes it
gcloud firestore databases restore --source-backup=<backup resource name> --destination-database=restore-drill-<YYYY-MM-DD> --project=sukoda-77b52
gcloud firestore databases delete --database=restore-drill-<YYYY-MM-DD> --project=sukoda-77b52   # never (default)
```

Between the two, Marko compares a few counts between the copy and production in the console
(providers, orders with an active schedule, next week's bookings) and writes down how long the
restore took: that is the real recovery time. If no drill has ever been recorded, the finding is the
drill, once.

## Phase 3 · Secrets, access and the bus factor

**Secrets: names and dates.**

```bash
cd "$(git rev-parse --show-toplevel)"
sed -n '/const SECRETS = \[/,/\];/p' functions/lib/config.js                  # names the functions bind
grep -oE '^[A-Z][A-Z0-9_]*=' "$(git rev-parse --git-common-dir)/../functions/.env" 2>/dev/null | tr -d '='   # names only; a worktree has no .env, the main checkout does
gcloud secrets list --project=sukoda-77b52 --format='table(name.basename(),createTime.date())'
gcloud secrets versions list <NAME> --project=sukoda-77b52 --format='table(name.basename(),state,createTime.date())'
```

Without `gcloud`, `firebase functions:secrets:get <NAME>` shows the same metadata. Per secret: does it
exist where the code expects it, when was the newest version created (rotation evidence), and does
anyone besides Marko know it? `ADMIN_PASSWORD` is a static shared bearer for the operator endpoints
(`authenticateAdmin` in `functions/lib/config.js`); its age matters most.

**Secrets in the history.** The repository is public, so anything ever committed is published for
good, deleted or not, and must be rotated:

```bash
git log --all -G'(sk_live_|rk_live_|whsec_|cal_live_|re_[A-Za-z0-9_]{20,}|PRIVATE KEY|(ADMIN_PASSWORD|CAL_WEBHOOK_SECRET|VAPID_PRIVATE_KEY)[[:space:]]*[:=])' --format='--- %h %ad' --date=short --name-only
git show <sha>:<path> | grep -cE '(sk_live_|rk_live_|whsec_|cal_live_)[A-Za-z0-9]{24,}|re_[A-Za-z0-9]{8}_[A-Za-z0-9]{20,}|re_[A-Za-z0-9]{24,}|BEGIN [A-Z ]*PRIVATE KEY|(ADMIN_PASSWORD|CAL_WEBHOOK_SECRET|VAPID_PRIVATE_KEY)[[:space:]]*[:=][[:space:]]*.?[A-Za-z0-9_+/=-]{12,}'   # per hit: above 0 is a key until shown otherwise
```

Never print the match itself. Placeholders in old setup notes (`whsec_...`, `YOUR_SECRET`) count 0.
A hit in `functions/test/` or in a seed or generator script under `scripts/` is a fixture, not a
key; any other hit is a key until Marko says otherwise.
Not secrets either: Firebase web API keys (`AIza…`, public by design) and the Firebase CLI's public
OAuth client in the scripts' headers; the real point there is that those scripts act with the
developer's own login.

**What the public repository publishes.** `gh repo view --json visibility`. When public, list what is
in it that grants something (card or invite codes, tokens, seeded e-mail addresses:
`git ls-files | grep -iE 'kood|code|token|secret|key'`) or that should stay internal (plans,
contract templates, open security findings). A redeemable code in a public file is Fix-now: tell
Marko in chat, not in a file.

**Access.**

```bash
gh api repos/vaikmarko/SUKODA/collaborators --jq '.[] | [.login, .role_name] | @tsv'
gh api repos/vaikmarko/SUKODA/branches/main/protection 2>&1 | head -3      # 404 = no protection on main
gh secret list -R vaikmarko/SUKODA                                          # names only
gcloud projects get-iam-policy sukoda-77b52 --flatten='bindings[].members' --format='table(bindings.role,bindings.members)' | sed -E 's/(user|serviceAccount|group|domain):[^[:space:]]+/\1:<masked>/g' | sort | uniq -c
```

The report gets counts per role and a label per person (Marko, Cristelle, a former developer, a
service account; ask Marko who each `user` is), never an e-mail address. Is every person still needed? Does each have two-step
verification? Stripe, Resend and Zone.ee team lists are console-only (Output 3).

**Bus factor, asked plainly:** if Marko is unreachable for two weeks, can anyone deploy a fix,
restore Firestore, rotate a leaked key, renew the domain, or answer a provider whose visits vanished?
Who holds the owner role on Firebase and Google Cloud, Stripe, Resend, Zone.ee (the domain and DNS),
GitHub, the `tere@sukoda.ee` mailbox, and the Apple and Google developer accounts once the app ships?
Is there a second owner on each, and are recovery codes somewhere a second person can reach? This is
usually the largest real risk, and no code review will find it.

## Phase 4 · Is production healthy right now

```bash
for p in / /minu /haldus /lunasta /app /too; do printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "https://sukoda.ee$p")" "$p"; done
curl -s -o /dev/null -w '%{http_code} /api/haldus/me without a token (401 = the function answers)\n' https://sukoda.ee/api/haldus/me
```

Firebase MCP, read-only:
- `functions_list_functions`: what is deployed (name, trigger, region, runtime) against what the
  code exports (the `index.js` exports and the `functions` map at the end of `functions/haldus.js`).
  A deployed function the code no longer has still runs (an old webhook, an old cron); an export
  never deployed is dead or pending. The tool gives no dates:
  `gcloud functions list --project=sukoda-77b52 --format='table(name.basename(),updateTime.date())'`
  does. After `git fetch origin`, every function older than
  `git log -1 --format=%cI origin/main -- functions/` runs older code than `main`: the functions
  share their code, and a single-function deploy moves only its own date.
- `functions_get_logs` with `start_time` seven days back, `min_severity: ERROR` and
  `page_size: 1000`, following `page_token` to the end (one call returns the newest 50 entries; if
  you stop early, say "over the newest N"): group by message, name the top three and whether each is
  known. Per cron, `function_names: [<name>]` with
  `filter: textPayload:"Function execution took"` gives one line per run with its duration and status
  (`ok`, `timeout`, `error`) and no customer data: `generateScheduledVisits` (daily 07:00),
  `sendFlowerOrders` (daily 09:00), `sendMaintenanceReminders` (Mondays 08:00) and
  `sendVisitReminders` (daily 08:00, `functions/index.js`). The times are Europe/Tallinn
  (`.timeZone` in the code) and the logs are UTC: 07:00 is 05:00 UTC in winter and 04:00 in summer.
  A missing day is a finding, and so is a duration closing in on the 60 s default timeout. `ok` only
  says the function returned: the crons catch their own errors, so also read each cron's
  `min_severity: ERROR` lines on the same days, and the line it logs when it finishes (read its
  code). Logs carry e-mail addresses: report counts and patterns, never copy a line with one.
- **Failed mail.** `sendEmail` (`functions/index.js`) tells nobody when a mail does not go out. It
  stores the mail in the `mail` collection, with an `error` field when Resend refused it and without
  one when Resend is not configured; a sent mail is never stored there, so every `mail` document is
  a mail that did not go out. A missing recipient stores nothing and only logs an error. From the
  logs first: the ERROR lines `sendEmail` writes (read it for their wording) over 30 days, counted by
  kind. Then, with Marko's yes: `firestore_list_documents` on `mail` with
  `mask.fieldPaths: ['createdAt', 'error']` and `orderBy: 'createdAt desc'`, paged back 30 days: the
  count, and the kinds of `error`.
- **Stripe webhook deduplication.** `stripeWebhook` creates `stripeWebhookEvents/{event.id}` with
  `create()`, so a redelivered event hits "already exists" and is answered 200; then
  `processStripeWebhookEvent` processes it with retries (`failurePolicy: true`) and logs the event id
  at ERROR on every failed try: group those lines by id. With Marko's yes: `firestore_list_documents`
  on `stripeWebhookEvents` with `mask.fieldPaths: ['status', 'type', 'createdAt']` (never
  `dataObject`, the whole Stripe object with the customer's details; `lastError` only when Marko
  asks), and count events with `status` `pending` older than an hour and with `status` `failed`. A
  failed event keeps retrying, and its payment never reached the plan or the home. Read the handlers it calls and
  confirm each is safe to run twice: a retry after a partial write must not grant a plan twice.
  Stripe's own view of failed deliveries is in Output 3.
- **Alerting.** For each way production fails (the API returns 5xx, a cron stops, a webhook fails,
  Resend rejects mail, a backup does not run): who finds out, how, and how fast? The plan §3.7
  promised alarms before growth. "A provider tells us" is an honest answer to write down; it is not
  acceptable for missed visits, money or lost data.

## Phase 5 · Deployed against the repository

Firebase MCP, read-only:
- `firebase_get_security_rules` for Firestore against `firestore.rules`: a difference means the
  console was edited or the file was never deployed. Report it; never deploy rules from here.
- `firestore_list_indexes` against `firestore.indexes.json`: an index only in production came from a
  console link, and the next index deploy may remove it; an index only in the file was never deployed
  and its query fails.
- Every name in `SECRETS` exists in Secret Manager, and no secret there is unused.
- Hosting: the date of the last release (console, Output 3) against `git log -1 origin/main`.

## Phase 6 · The mail domain

Mail goes out as `SUKODA <tere@sukoda.ee>` (`EMAIL_FROM` in `functions/index.js`) through Resend;
DNS is at Zone.ee.

```bash
dig +short MX send.sukoda.ee                            # Resend's return path; the host names the region (eu-west-1 or us-east-1)
dig +short TXT send.sukoda.ee                           # SPF for the sending subdomain
dig +short TXT resend._domainkey.sukoda.ee | cut -c1-40 # DKIM present (a public key; no need to print it whole)
dig +short TXT _dmarc.sukoda.ee                         # DMARC policy: none, quarantine or reject
dig +short MX sukoda.ee                                 # where replies to tere@sukoda.ee arrive
whois sukoda.ee | grep -iE -A1 '^(registrar|expire):'   # .ee puts the registrar's name on the next line
```

Missing SPF or DKIM sends mail to spam; no DMARC lets anyone send as `tere@sukoda.ee`; the Resend
region goes into the promise ledger; a domain expiring within a quarter without automatic renewal
takes the site and the mail down together. The plan, its caps, the bounce rate and the team are in
Output 3.

## Phase 7 · Cost, quotas and vendor cliffs

- The Firebase plan and whether a budget alert exists (Output 3).
- Resend's monthly and daily caps against the volume `/cto-review` estimates. A cap fails silently:
  the mail is only logged in `mail`.
- End of support for the Node runtime in `firebase.json` `functions.runtime` (it overrides `engines`
  in `functions/package.json`) and for the `firebase-functions` major in use, from Google's runtime
  support page with the date read. A decommissioned runtime blocks every deploy, including an urgent
  fix: a decommission date inside the next two quarters is Fix-now; a deprecation date only warns
  and is Watch.
- The domain renewal (phase 6), the Apple and Google developer memberships and the APNs key
  (`docs/NATIIVNE-RAKENDUS.md`) once the app ships.

## Output 1 · Chat verdict (Estonian, plain)

```
<✅|⚠️|🚨> /ops-review — <ROHELINE|KOLLANE|PUNANE>, <üks lause, miks>
```

- **PUNANE:** a promise to residents, providers or a partner that the evidence contradicts; no backup
  and no point-in-time recovery while real homes are in Firestore; a secret ever published in the
  history and not rotated; a redeemable code in the public repository; a cron that did not run, or
  whose runs logged errors;
  failed Stripe events left unprocessed; the sending domain failing SPF or DKIM.
- **KOLLANE:** gaps with no outside promise attached, or important things not verified.
- **ROHELINE:** every promise verified this run and nothing above.

Then: the most urgent thing · last list's fate · 3–5 findings, impact first · what is solid · **what
could not be verified, and who can** · the console checklist · the decisions.

## Output 2 · Punch list

IDs `OPS-<YYYY-MM>-<n>`, carried over unchanged. Each: what, what could happen, the evidence or its
absence, the action, **who** does it (Marko at a console, a Claude session) and the time it takes.
Fix-now / Watch / Noted; keep Fix-now to what one person really does before the next review.

## Output 3 · Console checklist for Marko

Everything only a signed-in person can see, as one list he can walk in about ten minutes, each item
a question with the place to look. Ask it in the run and record each answer with the date;
unanswered items are *not verified*, never assumed.

- Firebase → Firestore → Disaster recovery: is there a backup schedule, how long are backups kept, is
  point-in-time recovery on?
- Google Cloud → Cloud Storage → Buckets → the documents bucket → Protection: versioning, soft
  delete, retention? (The bucket was made in Google Cloud, so Firebase → Storage may not list it.)
- Google Cloud → IAM: who has Owner or Editor on `sukoda-77b52`; is each still needed; two-step
  verification for everyone?
- Google Cloud → Billing → Budgets and alerts: is there a budget with an e-mail alert?
- Google Cloud → Monitoring → Alerting: any policy for function errors or a cron that did not run?
- Firebase → Hosting: the date of the last release?
- Stripe → Developers → Webhooks: failed deliveries to the sukoda.ee endpoint in the last 30 days?
  Settings → Team: who has access, with two-step verification?
- Resend → Domains: sukoda.ee verified, in which region? Usage: the plan, the monthly and daily caps,
  the bounce rate? Team?
- Zone.ee: does sukoda.ee renew automatically, who can sign in, is two-step verification on?
- GitHub → Password and authentication: two-step verification on, recovery codes stored where?
- The `tere@sukoda.ee` mailbox: who can read it; is anything from a provider or resident older than a
  week waiting?
- Once the app ships, Apple Developer and Google Play Console: the account holder and a second admin?

## Output 4 · The report

`~/Documents/SUKODA/ops-review/OPS_REVIEW_<YYYY-MM-DD>.md`, never in the repository. English, these
headings in this order: `## Verdict` · `## Previous-review delta` · `## Punch list` ·
`## Promise ledger` · `## Backups and restore` · `## Secrets, access, bus factor` ·
`## Production health` · `## Deployed against repository` · `## Mail domain` · `## Cost and quotas` ·
`## Console checklist and answers` · `## Not verified this run`. No secret values, no customer data,
no e-mail addresses.

## Output 5 · Decisions for Marko

1. **Proposed work,** smallest first: what a Claude session can do (an `/ehitaplaaniga` slice) and
   what only Marko can do at a console, with time estimates.
2. **Texts to correct:** any sentence in `privaatsus.html`, `tingimused.html` or the partner contract
   that the evidence contradicts, with honest wording in every language the page has (`/kirjuta`
   for the Estonian). Correcting the text is often the right fix, and always the fastest.
3. **Decisions on money, access and deletion** stay Marko's (`sukoda.mdc` §4): name them as
   questions.
