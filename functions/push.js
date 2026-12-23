/**
 * Five push notifications. Title and body are the same sentences as the
 * resident or desk e-mail for that event. Missing language falls back to et.
 *
 * Two channels to the same people: web subscriptions (PWA) go out with VAPID,
 * App Store and Google Play apps through FCM (iOS onward through APNs, set up in
 * the Firebase console). A missing key or client logs and returns; nothing throws.
 * The 07:00 cron calls send('morning') once per provider with visits today.
 */

const core = require('./lib/haldus-core');
const { MAIL_FROM_ADDRESS } = require('./lib/site');

const TYPES = ['morning', 'new_request', 'visit_tomorrow', 'rhythm_due', 'request_status'];

function ruHomes(n) {
  return core.ruPlural(n, 'дом', 'дома', 'домов');
}

function line(lang, text) {
  const value = core.pick(text, core.langOf(lang));
  return typeof value === 'function' ? value() : value;
}

/** Same subject and first sentence as the visit reminder e-mail. */
function visitTomorrow(vars) {
  const p = vars.providerName || '';
  const category = vars.category || 'cleaning';
  const time = vars.time || '';
  const intro = {
    et: `${p ? `${p} tuleb homme` : 'Visiit on homme'}${time ? ` kell ${time}` : ''}.`,
    en: `${p ? `${p} is coming tomorrow` : 'Your visit is tomorrow'}${time ? ` at ${time}` : ''}.`,
    ru: p ? `${p} придёт завтра${time ? ` в ${time}` : ''}.` : `Завтра${time ? ` в ${time}` : ''} у вас визит.`,
    es: `${p ? `${p} viene mañana` : 'Tu visita es mañana'}${time ? ` ${core.esHour(time)}` : ''}.`,
  };
  if (category === 'warranty') {
    return {
      title: { et: 'SUKODA | Homme on garantiivisiit', en: 'SUKODA | Warranty visit tomorrow', ru: 'SUKODA | Завтра гарантийный визит', es: 'SUKODA | Mañana hay visita de garantía' },
      body: intro,
    };
  }
  if (category !== 'cleaning') {
    return {
      title: {
        et: p ? `SUKODA | Homme tuleb ${p}` : 'SUKODA | Homme on visiit',
        en: p ? `SUKODA | ${p} comes tomorrow` : 'SUKODA | Visit tomorrow',
        ru: p ? `SUKODA | Завтра придёт ${p}` : 'SUKODA | Завтра визит',
        es: p ? `SUKODA | Mañana viene ${p}` : 'SUKODA | Mañana hay visita',
      },
      body: intro,
    };
  }
  return {
    title: { et: 'SUKODA | Homme on koristus', en: 'SUKODA | Cleaning tomorrow', ru: 'SUKODA | Завтра уборка', es: 'SUKODA | Mañana hay limpieza' },
    body: intro,
  };
}

/** Same subject and opening line as the desk's new-request e-mail. et is that letter; en and ru say the same thing. */
function newRequest(vars) {
  const name = vars.name || '';
  const service = vars.service || '';
  const kind = vars.kind || 'request';
  if (kind === 'reschedule') {
    return {
      title: {
        et: `SUKODA | Aja muutmise soov — ${name}`,
        en: `SUKODA | Reschedule request — ${name}`,
        ru: `SUKODA | Просьба перенести время — ${name}`,
        es: `SUKODA | Solicitud de cambio — ${name}`,
      },
      body: {
        et: `${name} soovib visiidi aega muuta. Kinnita uus aeg töölaual. Pere saab uue kalendrikutse kohe.`,
        en: `${name} wants to change the visit time. Confirm the new time on the desk. The household gets a new calendar invite right away.`,
        ru: `${name} хочет перенести визит. Подтвердите новое время на рабочем столе. Семья сразу получит новое приглашение в календарь.`,
        es: `${name} quiere cambiar la hora de la visita. Confirma la nueva hora en tu agenda. El cliente recibirá enseguida una nueva invitación de calendario.`,
      },
    };
  }
  if (kind === 'question') {
    return {
      title: { et: `SUKODA | Küsimus — ${name}`, en: `SUKODA | Question — ${name}`, ru: `SUKODA | Вопрос — ${name}`, es: `SUKODA | Pregunta — ${name}` },
      body: {
        et: `${name} saatis küsimuse. Vasta töölaual, klient näeb vastust rakenduses.`,
        en: `${name} has a question. Reply on the desk. The client sees the reply in the app.`,
        ru: `${name} задаёт вопрос. Ответьте на рабочем столе. Клиент увидит ответ в приложении.`,
        es: `${name} te ha enviado una pregunta. Responde en tu agenda; tu cliente verá la respuesta en la app.`,
      },
    };
  }
  if (kind === 'issue') {
    const lead = /pöördumin/i.test(service) ? service : `Teade: ${service}`;
    return {
      title: {
        et: `SUKODA | ${lead} — ${name}`,
        en: `SUKODA | Report: ${service} — ${name}`,
        ru: `SUKODA | Обращение: ${service} — ${name}`,
        es: `SUKODA | Incidencia: ${service} — ${name}`,
      },
      body: {
        et: `${name} teatas puudusest. Paku töölaual ülevaatuseks aeg või vasta talle kirjalikult.`,
        en: `${name} described a defect. Suggest an inspection time on the desk or reply in writing.`,
        ru: `${name} описал(а) недостаток. Предложите на рабочем столе время осмотра или ответьте письменно.`,
        es: `${name} ha comunicado un defecto. Propón en tu agenda una hora para revisarlo o responde por escrito.`,
      },
    };
  }
  return {
    title: {
      et: `SUKODA | Uus soov: ${service} — ${name}`,
      en: `SUKODA | New request: ${service} — ${name}`,
      ru: `SUKODA | Новая заявка: ${service} — ${name}`,
      es: `SUKODA | Nueva solicitud: ${service} — ${name}`,
    },
    body: {
      et: `${name} soovib teenust. Kinnita aeg või vasta töölaual.`,
      en: `${name} wants a service. Confirm a time or reply on the desk.`,
      ru: `${name} хочет заказать услугу. Подтвердите время или ответьте на рабочем столе.`,
      es: `${name} ha pedido un servicio. Confirma una hora o responde en tu agenda.`,
    },
  };
}

/** Same subject and heading as the request e-mails (received, declined, reviewed, answered, completed). */
function requestStatus(vars) {
  const service = vars.service || '';
  const who = vars.providerName || '';
  const status = vars.status || 'received';
  if (status === 'declined') {
    return {
      title: {
        et: `SUKODA | Soov „${service}“ vajab uut aega`,
        en: `SUKODA | "${service}" needs a new time`,
        ru: `SUKODA | «${service}»: нужно новое время`,
        es: `SUKODA | «${service}» necesita otra hora`,
      },
      body: {
        et: who ? `${who} ei saa kahjuks soovitud ajal tulla. Paku rakenduses teist aega.` : 'Soovitud aeg kahjuks ei sobi. Paku rakenduses teist aega.',
        en: who ? `Unfortunately ${who} cannot come at the requested time. Suggest another time in the app.` : 'Unfortunately the requested time does not work. Suggest another time in the app.',
        ru: who ? `К сожалению, ${who} не может прийти в желаемое время. Предложите в приложении другое время.` : 'К сожалению, желаемое время не подходит. Предложите в приложении другое время.',
        es: who ? `Lamentablemente, ${who} no puede venir a la hora solicitada. Propón otra hora en la app.` : 'Lamentablemente, la hora solicitada no viene bien. Propón otra hora en la app.',
      },
    };
  }
  if (status === 'reviewed') {
    return {
      title: {
        et: `SUKODA | Pöördumine vaadatud üle: ${service}`,
        en: `SUKODA | Report reviewed: ${service}`,
        ru: `SUKODA | Обращение рассмотрено: ${service}`,
        es: `SUKODA | Incidencia revisada: ${service}`,
      },
      body: {
        et: who ? `${who} vaatas sinu pöördumise üle. Kirjeldatud puudus ei kuulu kahjuks garantii alla — selgitus on allpool.` : 'Vaatasime sinu pöördumise üle. Kirjeldatud puudus ei kuulu kahjuks garantii alla — selgitus on allpool.',
        en: who ? `${who} reviewed your report. Unfortunately the described defect is not covered by the warranty — the explanation is below.` : 'We reviewed your report. Unfortunately the described defect is not covered by the warranty — the explanation is below.',
        ru: who ? `Ваше обращение рассмотрено (${who}). Описанный недостаток, к сожалению, не входит в гарантию — пояснение ниже.` : 'Мы рассмотрели ваше обращение. Описанный недостаток, к сожалению, не входит в гарантию — пояснение ниже.',
        es: who ? `${who} ha revisado tu incidencia. Lamentablemente, el defecto que describes no está cubierto por la garantía. Abajo tienes la explicación.` : 'Hemos revisado tu incidencia. Lamentablemente, el defecto que describes no está cubierto por la garantía. Abajo tienes la explicación.',
      },
    };
  }
  if (status === 'answered') {
    return {
      title: { et: `SUKODA | Vastus: ${service}`, en: `SUKODA | Answer: ${service}`, ru: `SUKODA | Ответ: ${service}`, es: `SUKODA | Respuesta: ${service}` },
      body: {
        et: `${who || 'Partner'} vastas.`,
        en: `${who || 'Partner'} replied.`,
        ru: `Ответ от ${who || 'партнёра'}.`,
        es: `${who || 'El profesional'} te ha respondido.`,
      },
    };
  }
  if (status === 'question') {
    return {
      title: {
        et: `SUKODA | Küsimus saadetud: ${service}`,
        en: `SUKODA | Question sent: ${service}`,
        ru: `SUKODA | Вопрос отправлен: ${service}`,
        es: `SUKODA | Pregunta enviada: ${service}`,
      },
      body: {
        et: who ? `Sinu küsimus on nüüd meeskonnal ${who}. Vastus tuleb kirjalikult, tavaliselt sama tööpäeva jooksul.` : 'Sinu küsimus on vastu võetud. Vastus tuleb kirjalikult, tavaliselt sama tööpäeva jooksul.',
        en: who ? `Your question is now with ${who}. The answer comes in writing, usually the same working day.` : 'Your question has been received. The answer comes in writing, usually the same working day.',
        ru: who ? `Ваш вопрос теперь у команды ${who}. Ответ придёт письменно, обычно в тот же рабочий день.` : 'Ваш вопрос принят. Ответ придёт письменно, обычно в тот же рабочий день.',
        es: who ? `Tu pregunta ya la tiene el equipo de ${who}. Te responderán por escrito, normalmente el mismo día laborable.` : 'Hemos recibido tu pregunta. Te responderán por escrito, normalmente el mismo día laborable.',
      },
    };
  }
  if (status === 'issue') {
    return {
      title: {
        et: `SUKODA | Pöördumine saadetud: ${service}`,
        en: `SUKODA | Report sent: ${service}`,
        ru: `SUKODA | Обращение отправлено: ${service}`,
        es: `SUKODA | Incidencia enviada: ${service}`,
      },
      body: {
        et: `Edastasime sinu pöördumise partnerile ${who || 'Partner'}. Garantiimeeskond kinnitab ülevaatuse aja tavaliselt 2 tööpäeva jooksul.`,
        en: who ? `We passed your report to ${who}. The warranty team reviews the description and usually confirms an inspection time within 2 working days — or replies in writing.` : 'Your report has been received. We review the description and usually confirm an inspection time within 2 working days — or reply in writing.',
        ru: `Мы передали ваше обращение партнёру ${who || 'Партнёр'}. Гарантийная команда обычно подтверждает время осмотра в течение 2 рабочих дней.`,
        es: who ? `Hemos enviado tu incidencia a ${who}. El equipo de garantía suele confirmar la hora de la revisión en un plazo de 2 días laborables.` : 'Hemos recibido tu incidencia. El equipo de garantía suele confirmar la hora de la revisión en un plazo de 2 días laborables.',
      },
    };
  }
  if (status === 'message') {
    return {
      title: { et: `SUKODA | Sõnum: ${service}`, en: `SUKODA | Message: ${service}`, ru: `SUKODA | Сообщение: ${service}`, es: `SUKODA | Mensaje: ${service}` },
      body: {
        et: `${who || 'Meeskond'} kirjutas sinu pöördumisele.`,
        en: `${who || 'The team'} wrote on your request.`,
        ru: `${who || 'Команда'} пишет по вашему обращению.`,
        es: `${who || 'El equipo'} te ha escrito sobre tu solicitud.`,
      },
    };
  }
  if (status === 'completed') {
    return {
      title: { et: `SUKODA | Tehtud: ${service}`, en: `SUKODA | Done: ${service}`, ru: `SUKODA | Сделано: ${service}`, es: `SUKODA | Hecho: ${service}` },
      body: {
        et: who ? `${who} sai töö „${service}“ tehtud.` : `Töö „${service}“ on tehtud.`,
        en: who ? `${who} marked "${service}" as done.` : `"${service}" is done.`,
        ru: who ? `${who} отмечает работу «${service}» выполненной.` : `Работа «${service}» выполнена.`,
        es: who ? `${who} ha completado «${service}».` : `Se ha completado «${service}».`,
      },
    };
  }
  return {
    title: {
      et: `SUKODA | Soov vastu võetud: ${service}`,
      en: `SUKODA | Request received: ${service}`,
      ru: `SUKODA | Заявка принята: ${service}`,
      es: `SUKODA | Solicitud recibida: ${service}`,
    },
    body: {
      et: who ? `Edastasime sinu soovi partnerile ${who}. Tavaliselt kinnitab ta aja sama päeva jooksul.` : 'Edastasime sinu soovi. Kinnitame aja tavaliselt sama päeva jooksul.',
      en: who ? `We passed your request to ${who}. A time is usually confirmed the same day.` : 'We received your request and will usually confirm a time the same day.',
      ru: who ? `Мы передали вашу заявку партнёру ${who}. Обычно время подтверждают в тот же день.` : 'Мы передали вашу заявку. Обычно время подтверждаем в тот же день.',
      es: who ? `Hemos enviado tu solicitud a ${who}. Normalmente confirma la hora el mismo día.` : 'Hemos recibido tu solicitud. Normalmente confirmamos la hora el mismo día.',
    },
  };
}

/** Same subject and opening line as the home upkeep reminder. */
function rhythmDue(vars) {
  const n = Number(vars.count) || 1;
  const one = vars.name || '';
  const home = vars.home || '';
  return {
    title: {
      et: `SUKODA | Kodu hooldus: ${n === 1 ? one : `${n} tööd kahe nädala jooksul`}`,
      en: `SUKODA | Home upkeep: ${n === 1 ? one : `${n} jobs in the next two weeks`}`,
      ru: `SUKODA | Уход за домом: ${n === 1 ? one : `${n} ${core.ruPlural(n, 'работа', 'работы', 'работ')} в ближайшие две недели`}`,
      es: `SUKODA | Mantenimiento: ${n === 1 ? one : `${n} tareas en las próximas dos semanas`}`,
    },
    body: {
      et: `${home || 'Sinu kodu'} — need asjad on järgmise kahe nädala jooksul aeg üle vaadata. Tee ise ja märgi rakenduses tehtuks või telli tegija sealt samast.`,
      en: `${home || 'Your home'} — these are due within the next two weeks. Do them yourself and tick them off in the app, or book someone to do them there.`,
      ru: `${home || 'Ваш дом'} — эти дела нужно проверить в ближайшие две недели. Сделайте сами и отметьте в приложении или закажите работу там же.`,
      es: `${home || 'Tu casa'}: hay que revisar estas tareas en las próximas dos semanas. Hazlas tú y márcalas como hechas en la app, o encárgalas a un profesional desde allí mismo.`,
    },
  };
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

const BUILDERS = {
  morning,
  new_request: newRequest,
  visit_tomorrow: visitTomorrow,
  rhythm_due: rhythmDue,
  request_status: requestStatus,
};

function text(type, lang, vars = {}) {
  const build = BUILDERS[type];
  if (!build) return null;
  const copy = build(vars || {});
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

/** Send one of the five types in the record's language. */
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
