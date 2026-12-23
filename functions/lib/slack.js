/**
 * Slack for Marko (docs/plaanid/2026-12-10-kasvu-vundament.md, lõik 2): yesterday's counts in #hommik, alerts in
 * #häired. Only counts, job and route names and the kind of an error go to Slack, never an error's text, an id or a
 * person's data (docs/arutelud/2026-12-10-agentide-armee.md).
 *
 * A factory, so the tests give it an in-memory Firestore and a fake fetch: CI runs them without node_modules.
 */
const core = require('./haldus-core');

// Channel ids are not secret: nothing can be posted there without SLACK_BOT_TOKEN
const CHANNELS = { hommik: 'C0CR4NCEKJR', haired: 'C0CR9RNA5A6' };
const LOGS_URL = 'https://console.cloud.google.com/logs/query;query=severity%3E%3DERROR;duration=PT1H?project=sukoda-77b52';
// A 500 waits for its alert, so Slack gets a short time
const POST_TIMEOUT_MS = 3000;

const msOf = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : NaN);
const alreadyExists = (e) => e && (e.code === 6 || e.code === 'already-exists' || /already exists/i.test(String(e.message || '')));

function createSlack({ db, fetchImpl = globalThis.fetch, env = process.env, now = Date.now } = {}) {
  // A flood of one error asks Firestore once an hour per instance, not once per request
  const sentHere = new Set();

  /** Never throws: a Slack outage must not stop a job or a request */
  async function post(channel, text) {
    const token = String(env.SLACK_BOT_TOKEN || '').trim();
    if (!token) {
      console.warn('slack: no SLACK_BOT_TOKEN, not sent');
      return false;
    }
    try {
      const r = await fetchImpl('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ channel, text, unfurl_links: false, unfurl_media: false }),
        signal: AbortSignal.timeout(POST_TIMEOUT_MS),
      });
      const body = await r.json().catch(() => ({}));
      if (!body.ok) {
        console.error('slack: not sent', r.status, body.error || '');
        return false;
      }
      return true;
    } catch (e) {
      console.error('slack: not sent', core.errorKind(e));
      return false;
    }
  }

  /**
   * #häired, the same key at most once per clock hour across instances: the first create() of alerts/{key-hour} wins,
   * with no read and no lock to fight over in a flood. The caller awaits it before answering: a 1st-gen function is
   * throttled once the response is sent, and work after it may never finish. Never throws.
   */
  async function alert(key, text) {
    const id = core.alertBucketId(key, now());
    if (sentHere.has(id)) return false;
    if (sentHere.size > 1000) sentHere.clear();
    sentHere.add(id);
    try {
      await db.collection('alerts').doc(id).create({ key: String(key).slice(0, 200), at: new Date(now()) });
    } catch (e) {
      if (alreadyExists(e)) return false;
      // Firestore itself failing is worth the message: this instance still sends it at most once an hour
      console.error('slack: alert not recorded', id, core.errorKind(e));
    }
    return post(CHANNELS.haired, `${text}\nLogi: <${LOGS_URL}|viimase tunni vead>`);
  }

  /** A scheduled job: a finished run writes its heartbeat, a failed one alerts and fails as before */
  function watchJob(name, run) {
    return async () => {
      try {
        await run();
      } catch (error) {
        console.error(`${name} failed:`, error);
        await alert(`job:${name}`, `Töö ${name} katkes: ${core.errorKind(error)}.`);
        throw error;
      }
      try {
        await db.collection('heartbeats').doc(name).set({ lastOkAt: new Date(now()) });
      } catch (e) {
        console.error(`${name}: heartbeat not written`, core.errorKind(e));
      }
      return null;
    };
  }

  /** A request that ended in a 500. `where` is a function name or a handler key, never the raw path. */
  function serverError(where, error) {
    return alert(`api:${where}`, `Server vastas veaga: ${where} (${core.errorKind(error)}).`);
  }

  /** One home, visit or letter inside a job failed while the job went on */
  function itemFailed(job, error) {
    return alert(`items:${job}`, `Töö ${job} jättis osa tegemata: ${core.errorKind(error)}.`);
  }

  /** Resend refused or failed: sign-in codes and every letter wait in the mail collection */
  function mailFailed(error) {
    return alert('mail', `E-kiri jäi saatmata: ${core.errorKind(error)}. Kiri on kogus mail.`);
  }

  /** The Stripe webhook: what went wrong, and for a failed event its type (invoice.paid), never its id or contents */
  function stripeAlert(what, { type, error } = {}) {
    const kind = core.errorKind(error);
    const eventType = String(type || '').replace(/[^a-z0-9._]/g, '').slice(0, 60) || '?';
    const text = {
      secret: 'Stripe\'i webhookil puudub saladus STRIPE_WEBHOOK_SECRET. Maksete teated jäävad vastu võtmata.',
      signature: 'Stripe\'i webhooki allkiri ei klapi. Kui see kordub, kontrolli saladust STRIPE_WEBHOOK_SECRET.',
      queue: `Stripe'i sündmust ei saanud järjekorda panna (${kind}). Stripe saadab selle uuesti.`,
      process: `Stripe'i sündmus ${eventType} jäi töötlemata (${kind}). Kirje on kogus stripeWebhookEvents olekuga failed.`,
    }[what];
    return alert(what === 'process' ? `stripe:process:${eventType}` : `stripe:${what}`, text);
  }

  /** 07:30: what happened on day D to #hommik, nothing on a quiet day; every job that stopped, and Stripe events still failed, to #häired */
  async function morningReport(day) {
    const [statsSnap, beats, stripeFailed] = await Promise.all([
      db.collection('stats').doc(day).get(),
      db.collection('heartbeats').get(),
      db.collection('stripeWebhookEvents').where('status', '==', 'failed').count().get(),
    ]);
    const text = core.morningStatsText(statsSnap.exists ? statsSnap.data() : null, day);
    if (text) await post(CHANNELS.hommik, text);
    const last = {};
    beats.forEach((d) => { last[d.id] = msOf(d.data().lastOkAt); });
    for (const { name, hours } of core.staleJobs(last, now())) {
      await alert(`stale:${name}`, `Töö ${name} jõudis viimati lõpuni ${hours} tundi tagasi.`);
    }
    // A failed event alerts once; Stripe retries it for days, so it is counted here each morning while it stays failed
    const failed = stripeFailed.data().count;
    if (failed > 0) await alert('stripe:failed', `Töötlemata Stripe'i sündmusi: ${failed} (kogus stripeWebhookEvents olekuga failed).`);
  }

  return { post, alert, watchJob, serverError, itemFailed, mailFailed, stripeAlert, morningReport };
}

module.exports = { createSlack, CHANNELS };
