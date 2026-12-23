/**
 * Six push notifications. Title and body are the same sentences as the
 * resident or desk e-mail for that event. Missing language falls back to et.
 *
 * Two channels to the same people: web subscriptions (PWA) go out with VAPID,
 * App Store and Google Play apps through FCM (iOS onward through APNs, set up in
 * the Firebase console). A missing key or client logs and returns; nothing throws.
 * The 07:00 cron calls send('morning') once per provider with visits today.
 */

const core = require('./lib/haldus-core');
const { MAIL_FROM_ADDRESS } = require('./lib/site');

const TYPES = ['morning', 'new_request', 'visit_tomorrow', 'rhythm_due', 'request_status', 'visit_time'];

function ruHomes(n) {
  return core.ruPlural(n, 'дом', 'дома', 'домов');
}

function line(lang, text) {
  const value = core.pick(text, core.langOf(lang));
  return typeof value === 'function' ? value() : value;
}

/**
 * Morning list for the provider. There is no morning e-mail yet; the line is the
 * plan's sentence ("Täna 3 kodu"), plus an optional note such as flowers to bring.
 */
function morning(vars) {
  const n = Number(vars.count) || 0;
  const note = vars.note ? ` ${vars.note}` : '';
  return {
    title: { et: 'Tänane päev', en: 'Today', ru: 'Сегодня', es: 'Tu día' },
    body: {
      et: `Täna ${n} kodu.${note}`,
      en: `You have ${n} ${n === 1 ? 'home' : 'homes'} today.${note}`,
      ru: `Сегодня ${n} ${ruHomes(n)}.${note}`,
      es: `Hoy tienes ${n} ${n === 1 ? 'casa' : 'casas'}.${note}`,
    },
  };
}

/** The one notice with no letter of its own: every other one carries its letter's sentences (haldus.js notifyOrder) */
function text(type, lang, vars = {}) {
  if (type !== 'morning') return null;
  const copy = morning(vars || {});
  return { title: line(lang, copy.title), body: line(lang, copy.body) };
}

const PLATFORMS = ['ios', 'android'];

/** Whose session registered the device (homes only, written by the server): `devicesOf` reads it at send time. */
function emailOf(item) {
  const email = item && typeof item.email === 'string' ? core.normalizeEmail(item.email) : '';
  return email ? { email } : {};
}

/**
 * The devices a notice may reach: a row registered by someone who is no longer of the home is skipped, as its session
 * no longer opens the home (core.portalViewer). A desk's rows, and rows from before the e-mail was kept, have none.
 */
function devicesOf(record, people) {
  const rows = (list) => (Array.isArray(list) ? list : []).filter((x) => {
    const { email } = emailOf(x);
    return !email || !people || people.includes(email);
  });
  return { tokens: tokensOf(rows(record?.pushTokens)), subscriptions: subscriptionsOf(rows(record?.pushSubscriptions)) };
}

/** The record's lists without the devices `deliver` found dead, or null when there is nothing to write. */
function withoutDead(record, { dead = [], gone = [] } = {}) {
  const tokens = Array.isArray(record?.pushTokens) ? record.pushTokens : [];
  const subs = Array.isArray(record?.pushSubscriptions) ? record.pushSubscriptions : [];
  const pushTokens = tokens.filter((x) => !dead.includes(tokenOf(x)?.token));
  const pushSubscriptions = subs.filter((x) => !gone.includes(subscriptionOf(x)?.endpoint));
  if (pushTokens.length === tokens.length && pushSubscriptions.length === subs.length) return null;
  return { pushTokens, pushSubscriptions };
}

/** A native device token from the App Store or Google Play app. FCM carries both; iOS goes on through APNs. */
function tokenOf(item) {
  const raw = typeof item === 'string' ? item : item && (item.token || item.fcmToken);
  const token = typeof raw === 'string' ? raw.trim() : '';
  if (!/^[\w:.-]{20,1000}$/.test(token)) return null;
  const platform = item && PLATFORMS.includes(item.platform) ? item.platform : '';
  return { token, platform, ...emailOf(item) };
}

function tokensOf(tokens) {
  const list = Array.isArray(tokens) ? tokens : [];
  const out = [];
  for (const item of list) {
    const t = tokenOf(item);
    if (t && !out.includes(t.token)) out.push(t.token);
  }
  return out;
}

/** Native tokens live in pushTokens; web subscriptions in pushSubscriptions. Each channel reads only its own list. */
function tokensFrom(record) {
  return tokensOf(record && record.pushTokens);
}

/** Same phone registering again replaces its old row; the newest eight stay. */
function mergeTokens(existing, item, max = 8) {
  const clean = tokenOf(item);
  const list = (Array.isArray(existing) ? existing : []).map(tokenOf).filter(Boolean);
  if (!clean) return list;
  const next = list.filter((t) => t.token !== clean.token);
  next.push(clean);
  const cap = Number.isInteger(max) && max > 0 ? max : 8;
  return next.slice(-cap);
}

/** Sign-out on a phone: its token or web endpoint stops getting this account's notifications. */
function withoutDevice(record, { token, endpoint } = {}) {
  const t = typeof token === 'string' ? token.trim() : '';
  const e = typeof endpoint === 'string' ? endpoint.trim() : '';
  return {
    pushTokens: (Array.isArray(record?.pushTokens) ? record.pushTokens : []).map(tokenOf).filter((x) => x && x.token !== t),
    pushSubscriptions: subscriptionsFrom(record).filter((s) => s.endpoint !== e),
  };
}

function dataOf(type, data) {
  const out = { type: String(type) };
  if (!data || typeof data !== 'object') return out;
  for (const [key, value] of Object.entries(data)) {
    if (value == null) continue;
    out[key] = typeof value === 'string' ? value : String(value);
  }
  return out;
}

/** Payload for notifyOrder. Explicit title and body are the e-mail's own sentences. */
/** `expiresAt` (ms): after it the notice is untrue („homme“, „täna 3 kodu“), so a phone that was off never shows it */
function message({ type, lang, title, body, url, audience, expiresAt } = {}) {
  const known = TYPES.includes(type);
  const built = title && body ? null : (known ? text(type, lang, {}) : null);
  return {
    type: known ? type : '',
    lang: core.langOf(lang),
    title: title || (built && built.title) || '',
    body: body || (built && built.body) || '',
    url: url || '',
    audience: audience || '',
    ...(expiresAt ? { expiresAt } : {}),
  };
}

function subscriptionOf(item) {
  if (!item || typeof item !== 'object') return null;
  const endpoint = typeof item.endpoint === 'string' ? item.endpoint.trim() : '';
  const p256dh = item.keys && typeof item.keys.p256dh === 'string' ? item.keys.p256dh.trim() : '';
  const auth = item.keys && typeof item.keys.auth === 'string' ? item.keys.auth.trim() : '';
  if (!endpoint || !p256dh || !auth) return null;
  if (!/^https:\/\//.test(endpoint)) return null;
  if (endpoint.length > 500 || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, keys: { p256dh, auth }, ...emailOf(item) };
}

function subscriptionsOf(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const sub = subscriptionOf(item);
    if (sub) out.push(sub);
  }
  return out;
}

function subscriptionsFrom(record) {
  return subscriptionsOf(record && record.pushSubscriptions);
}

function mergeSubscriptions(existing, sub, max = 8) {
  const clean = subscriptionOf(sub);
  if (!clean) return subscriptionsFrom({ pushSubscriptions: existing });
  const next = subscriptionsFrom({ pushSubscriptions: existing }).filter((s) => s.endpoint !== clean.endpoint);
  next.push(clean);
  const cap = Number.isInteger(max) && max > 0 ? max : 8;
  return next.slice(-cap);
}

function vapidPair(options = {}) {
  const pub = String(options.publicKey != null ? options.publicKey : (process.env.VAPID_PUBLIC_KEY || '')).trim();
  const priv = String(options.privateKey != null ? options.privateKey : (process.env.VAPID_PRIVATE_KEY || '')).trim();
  if (!pub || !priv) return null;
  return { publicKey: pub, privateKey: priv };
}

function pushBody(payload) {
  const audience = payload && payload.audience;
  return JSON.stringify({
    title: (payload && payload.title) || '',
    body: (payload && payload.body) || '',
    url: (payload && payload.url) || '/',
    icon: audience === 'provider' ? '/icons/desk-192.png' : '/icons/icon-192.png',
  });
}

/** Seconds the push services may keep a notice for a phone that is off; null is their own four weeks */
function secondsLeft(payload) {
  const at = Number(payload && payload.expiresAt);
  return at ? Math.max(0, Math.round((at - Date.now()) / 1000)) : null;
}

async function sendWeb(subs, payload, pair, webPush) {
  const body = pushBody(payload);
  const sendOne = webPush || (async (sub, json, opts) => {
    const lib = require('web-push');
    lib.setVapidDetails(`mailto:${MAIL_FROM_ADDRESS}`, pair.publicKey, pair.privateKey);
    await lib.sendNotification(sub, json, opts);
  });
  const left = secondsLeft(payload);
  const opts = left == null ? {} : { TTL: left };
  let sent = 0;
  const gone = [];
  for (const sub of subs) {
    try {
      await sendOne(sub, body, opts);
      sent += 1;
    } catch (err) {
      const code = err && (err.statusCode || err.status);
      if (code === 404 || code === 410) gone.push(sub.endpoint);
      else console.error('push: web push failed', err && err.message);
    }
  }
  if (!sent) return { sent: false, reason: gone.length ? 'gone' : 'error', gone, count: 0 };
  return { sent: true, count: sent, gone };
}

async function deliverWeb(payload, options, subs) {
  const pair = vapidPair(options);
  if (!pair) {
    console.error('push: VAPID key missing, skipped', payload && payload.type);
    return { sent: false, reason: 'no-key' };
  }
  return sendWeb(subs, payload, pair, options.webPush);
}

/** The Admin SDK's own messaging client: the functions' service account signs it, no extra key. */
function defaultMessaging() {
  try {
    const admin = require('firebase-admin');
    if (!admin.apps.length) return null;
    return require('firebase-admin/messaging').getMessaging();
  } catch (err) {
    return null;
  }
}

// Not messaging/invalid-argument: a malformed notice answers it too, and every phone of the record would be removed
const DEAD_TOKEN = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);

/** One FCM multicast. iOS gets a sound through APNs, Android a high-priority notification. */
async function deliverNative(payload, options, tokens) {
  const messaging = options.messaging !== undefined ? options.messaging : defaultMessaging();
  if (!messaging) {
    console.error('push: FCM client missing, skipped', payload && payload.type);
    return { sent: false, reason: 'no-client' };
  }
  const left = secondsLeft(payload);
  const multicast = {
    tokens,
    notification: { title: payload.title, body: payload.body || '' },
    data: dataOf(payload.type, { ...(payload.data || {}), url: payload.url || '' }),
    apns: {
      ...(left == null ? {} : { headers: { 'apns-expiration': String(Math.round(Number(payload.expiresAt) / 1000)) } }),
      payload: { aps: { sound: 'default' } },
    },
    android: { priority: 'high', ...(left == null ? {} : { ttl: left * 1000 }), notification: { sound: 'default' } },
  };
  let result;
  try {
    if (typeof messaging.sendEachForMulticast === 'function') {
      result = await messaging.sendEachForMulticast(multicast);
    } else {
      const { tokens: list, ...one } = multicast;
      const responses = [];
      for (const token of list) {
        try {
          await messaging.send({ ...one, token });
          responses.push({ success: true });
        } catch (error) {
          responses.push({ success: false, error });
        }
      }
      result = { responses, successCount: responses.filter((r) => r.success).length };
    }
  } catch (err) {
    console.error('push: FCM failed', payload && payload.type, err && err.message);
    return { sent: false, reason: 'error' };
  }
  const dead = [];
  (result.responses || []).forEach((r, i) => {
    if (r && !r.success && r.error && DEAD_TOKEN.has(r.error.code)) dead.push(tokens[i]);
    else if (r && !r.success) console.error('push: FCM token failed', r.error && (r.error.code || r.error.message));
  });
  const count = Number(result.successCount) || 0;
  if (!count) return { sent: false, reason: dead.length ? 'gone' : 'error', dead, count: 0 };
  return { sent: true, count, dead };
}

/**
 * Send to every phone the record has: web subscriptions through VAPID, App Store and Google Play
 * apps through FCM. A missing key or client is logged per channel; nothing throws, so a cron that
 * already sent the e-mail keeps going.
 */
async function deliver(payload, options = {}) {
  if (!payload || !payload.title) {
    console.error('push: unknown type', payload && payload.type);
    return { sent: false, reason: 'unknown-type' };
  }
  const subs = subscriptionsOf(options.subscriptions);
  const tokens = tokensOf(options.tokens);
  if (!subs.length && !tokens.length) return { sent: false, reason: 'no-devices' };
  const results = [];
  if (subs.length) results.push(await deliverWeb(payload, options, subs));
  if (tokens.length) results.push(await deliverNative(payload, options, tokens));
  const count = results.reduce((n, r) => n + (r.count || 0), 0);
  const gone = results.flatMap((r) => r.gone || []);
  const dead = results.flatMap((r) => r.dead || []);
  if (!count) return { sent: false, reason: results.length === 1 ? results[0].reason : 'error', gone, dead, count: 0 };
  return { sent: true, count, gone, dead };
}

/** Send one of the types that have their own text here in the record's language. */
async function send(type, options = {}) {
  const note = text(type, options.lang, options.vars);
  if (!note) {
    console.error('push: unknown type', type);
    return { sent: false, reason: 'unknown-type' };
  }
  return deliver({
    type,
    title: note.title,
    body: note.body,
    url: (options.data && options.data.url) || '',
    data: options.data,
    audience: options.audience || '',
    expiresAt: options.expiresAt,
  }, options);
}

module.exports = {
  TYPES, text, message, tokenOf, tokensFrom, mergeTokens, withoutDevice, devicesOf, withoutDead, subscriptionsFrom, subscriptionOf, mergeSubscriptions, deliver, send,
};
