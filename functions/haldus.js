/**
 * SUKODA haldus — provider portal backend (/haldus), client portal extras
 * (/minu contacts + lisateenused), admin provider management and the
 * recurring-schedule cron.
 *
 * Exported as a factory so it can reuse index.js helpers (sendEmail, email
 * header/footer, Tallinn time helpers) without circular requires:
 *
 *   const haldus = require('./haldus')({ ...deps });
 *   Object.assign(exports, haldus.functions);
 */

const crypto = require('crypto');
const core = require('./lib/haldus-core');
const ui = require('./lib/email-ui');
const push = require('./push');

module.exports = function createHaldus(deps) {
  const {
    functions,
    admin,
    db,
    cors,
    SECRETS,
    checkRateLimit,
    authenticateAdmin,
    authenticateClient,
    sendEmail,
    sendClientMagicLink,
    getStripe,
    formatDate,
    formatTime,
    tallinnLocalDateTimeToISOString,
    tallinnParts,
    escapeHtml,
    calService,
    NOTIFICATION_EMAIL,
  } = deps;

  const SITE = 'https://sukoda.ee';
  const HALDUS_URL = `${SITE}/haldus`;
  const PORTAL_URL = `${SITE}/minu`;
  // Only ever raise it: syncSchedule reads visits back to one horizon before tomorrow (core.scheduleReadFrom),
  // so a shorter horizon would miss visits created with the longer one and create their dates again.
  const SCHEDULE_HORIZON_DAYS = 45;
  const MAX_OPEN_REQUESTS = 5;
  const TOKEN_DAYS = core.SESSION_DAYS;

  // Static imports (not admin.firestore.X): the functions emulator monkey-patches
  // admin.firestore during load, so statics read off it at require-time can be undefined.
  const { Timestamp, FieldValue } = require('firebase-admin/firestore');

  // ============================================================
  // Small utilities
  // ============================================================

  function sha256(s) {
    return crypto.createHash('sha256').update(s).digest('hex');
  }

  /** Firestore throws on empty doc paths; map missing ids to a never-existing doc instead */
  function docId(v) {
    const s = String(v || '').trim();
    return s && !s.includes('/') && !/^__.*__$/.test(s) ? s : 'missing-id';
  }

  function newToken() {
    const raw = crypto.randomBytes(32).toString('hex');
    return { raw, hash: sha256(raw) };
  }

  function tsToIso(v) {
    if (!v) return null;
    if (v.toDate) return v.toDate().toISOString();
    if (v instanceof Date) return v.toISOString();
    return null;
  }

  function toDate(v) {
    if (!v) return null;
    if (v.toDate) return v.toDate();
    if (v instanceof Date) return v;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function todayTallinnStr(offsetDays = 0) {
    const p = tallinnParts(new Date());
    const d = new Date(Date.UTC(p.year, p.month, p.day, 12));
    return core.toDateStr(core.addDays(d, offsetDays));
  }

  function tallinnDateStr(date) {
    const p = tallinnParts(date);
    return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  }

  function str(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
  }

  function langOf(order) {
    return core.langOf(order);
  }

  function primaryName(order) {
    if (!order) return '';
    const n = order.type === 'gift' ? (order.recipient?.name || order.customer?.name) : order.customer?.name;
    return (n && !String(n).includes('Physical Card')) ? n : '';
  }

  function primaryEmail(order) {
    if (!order) return '';
    return core.normalizeEmail(order.type === 'gift' ? (order.recipient?.email || order.customer?.email) : order.customer?.email);
  }

  function primaryAddress(order) {
    if (!order) return '';
    return order.type === 'gift' ? (order.recipient?.address || order.customer?.address || '') : (order.customer?.address || '');
  }

  function firstName(name) {
    return String(name || '').trim().split(/\s+/)[0] || '';
  }

  /** How we address a partner: the contact person's first name, else the (business) name in full — never "Tere, Kodulahe" */
  function greetName(provider) {
    if (!provider) return '';
    const contact = String(provider.contactName || '').trim();
    return contact || String(provider.name || '').trim();
  }

  // Route table helper: `${METHOD} ${path-after-/api}`
  function router(handlers, { rateLimitName, rateLimitMax = 60 } = {}) {
    return functions
      .runWith({ secrets: SECRETS }).region('europe-west1')
      .https.onRequest((req, res) => {
        cors(req, res, async () => {
          if (rateLimitName && !checkRateLimit(req, res, rateLimitName, rateLimitMax, 60000)) return;
          const idx = req.path.indexOf('/api/');
          const path = (idx >= 0 ? req.path.slice(idx) : req.path).replace(/\/+$/, '');
          // One parameterized route: POST /api/haldus/visits/:id/done. Other paths stay exact-match.
          const doneMatch = req.method === 'POST' ? path.match(/^\/api\/haldus\/visits\/([^/]+)\/done$/) : null;
          let visitId = null;
          if (doneMatch) {
            try { visitId = decodeURIComponent(doneMatch[1]); } catch (e) { visitId = doneMatch[1]; }
          }
          const handler = visitId != null
            ? handlers['POST /api/haldus/visits/:id/done']
            : handlers[`${req.method} ${path}`];
          if (!handler) {
            const anyMethod = !doneMatch && Object.keys(handlers).some((k) => k.endsWith(` ${path}`));
            return res.status(anyMethod ? 405 : 404).json({ error: anyMethod ? 'Method not allowed' : 'Not found' });
          }
          if (visitId != null) req.visitId = visitId;
          try {
            await handler(req, res);
          } catch (error) {
            console.error(`haldus ${req.method} ${path} failed:`, error);
            if (!res.headersSent) res.status(500).json({ error: 'Server error' });
          }
        });
      });
  }

  // ============================================================
  // Email copy (customer-facing: ET/EN/RU via pick; provider-facing: ET)
  // ============================================================

  const T = {
    et: {
      hello: (n) => (n ? `Tere, ${n}.` : 'Tere.'),
      time: 'Aeg',
      at: 'kell',
      address: 'Aadress',
      duration: 'Kestus',
      minutes: 'min',
      service: 'Teenus',
      price: 'Hind',
      note: 'Märkus',
      addToCalendar: 'Lisa kalendrisse',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Ava rakendus',
      calTitle: 'SUKODA koristus',
      calTitleService: (s, brand) => `${brand || 'SUKODA'} · ${s}`,

      subjConfirmed: 'SUKODA | Sinu aeg on kinnitatud',
      confirmedTitle: 'Sinu aeg on kinnitatud',
      confirmedIntro: (p) => (p ? `${p} pani sinu jaoks aja paika.` : 'Aeg on paigas.'),
      confirmedNote: 'Kui aeg ei sobi, muuda seda rakenduses.',
      confirmedServiceIntro: (p, s) => (p ? `${p} kinnitas sinu soovi „${s}“ ja pani aja paika.` : (s ? `Soov „${s}“ on kinnitatud ja aeg paigas.` : 'Aeg on paigas.')),

      subjRescheduled: 'SUKODA | Visiidi aeg muutus',
      rescheduledTitle: 'Visiidi aeg muutus',
      rescheduledIntro: (p) => (p ? `${p} muutis sinu visiidi aega.` : 'Sinu visiit toimub nüüd uuel ajal.'),
      rescheduledNote: 'Kui uus aeg ei sobi, muuda seda rakenduses.',
      oldTime: 'Eelmine aeg',
      newTime: 'Uus aeg',

      subjCancelled: 'SUKODA | Visiit jääb ära',
      cancelledTitle: 'Visiit jääb ära',
      cancelledIntro: (p) => (p ? `${p} jätab selle visiidi ära.` : 'See visiit jääb ära.'),
      cancelledNote: 'Kui soovid uut aega, kirjuta rakenduses.',
      reason: 'Põhjus',

      subjReminder: 'SUKODA | Homme on koristus',
      reminderTitle: 'Homme on koristus',
      subjReminderWarranty: 'SUKODA | Homme on garantiivisiit',
      reminderTitleWarranty: 'Homme on garantiivisiit',
      subjReminderOther: (p) => (p ? `SUKODA | Homme tuleb ${p}` : 'SUKODA | Homme on visiit'),
      reminderTitleOther: (p) => (p ? `Homme tuleb ${p}` : 'Homme on visiit'),
      reminderIntro: (p, time) => (p ? `${p} tuleb homme kell ${time}.` : `Visiit on homme kell ${time}.`),
      reminderAccess: 'Palun vaata, et koju sisse saab. Kui aeg ei sobi, muuda seda rakenduses.',

      subjSchedule: 'SUKODA | Sinu järgmised koristusajad',
      scheduleTitle: 'Sinu järgmised koristusajad',
      scheduleIntro: (p) => (p ? `${p} pani sinu järgmised koristusajad paika. Kui tahad, lisa need kohe oma kalendrisse.` : 'Sinu järgmised koristusajad on paigas. Kui tahad, lisa need kohe oma kalendrisse.'),
      scheduleNote: 'Kui mõni aeg ei sobi, muuda seda rakenduses.',

      subjWelcome: 'SUKODA | Sinu kodu on valmis',
      welcomeTitle: 'Sinu kodu on valmis',
      welcomeIntro: (p) => (p ? `${p} lisas sinu kodu rakendusse. Seal näed oma aegu ja saad kirjutada, kui mõni neist ei sobi.` : 'Ava rakendus ja vaata oma järgmist aega.'),
      welcomeIntroPartner: (p) => (p ? `${p} lisas sinu kodu. Ava rakendus ja vaata oma aegu.` : 'Ava rakendus ja vaata oma aegu.'),
      welcomeFirst: (when) => `Esimene kord on ${when.charAt(0).toLowerCase()}${when.slice(1)}.`,
      welcomeBtn: 'Ava rakendus',
      welcomeContacts: 'Kui nupp ei tööta, mine aadressile sukoda.ee/app ja sisesta e-posti aadress, millele see kiri tuli. Saadame sulle kuuekohalise koodi.',

      subjRequestReceived: (s) => `SUKODA | Soov vastu võetud: ${s}`,
      subjQuestionSent: (s) => `SUKODA | Küsimus saadetud: ${s}`,
      subjIssueSent: (s) => `SUKODA | Teade saadetud: ${s}`,
      requestReceivedTitle: 'Soov vastu võetud',
      questionSentTitle: 'Küsimus saadetud',
      issueSentTitle: 'Teade saadetud',
      requestReceivedIntro: (p) => (p ? `Aitäh. ${p} sai sinu soovi kätte ja kinnitab aja tavaliselt samal päeval.` : 'Aitäh. Sinu soov on kirjas. Kinnitame aja tavaliselt samal päeval.'),
      subjRescheduleSent: 'SUKODA | Uus aeg ootab kinnitust',
      rescheduleSentTitle: 'Uus aeg ootab kinnitust',
      rescheduleSentIntro: () => 'Senine aeg jääb ära. Anname teada, kui uus aeg on kinnitatud.',
      droppedTime: 'Jääb ära',
      questionSentIntro: (p) => (p ? `${p} sai sinu küsimuse kätte ja vastab tavaliselt sama tööpäeva jooksul.` : 'Sinu küsimus on kirjas. Vastame tavaliselt sama tööpäeva jooksul.'),
      issueSentIntro: (p) => (p ? `Aitäh, et teada andsid. ${p} sai sinu teate kätte ja pakub ülevaatuseks aja tavaliselt kahe tööpäeva jooksul.` : 'Aitäh, et teada andsid. Sinu teade on kirjas. Pakume ülevaatuseks aja tavaliselt kahe tööpäeva jooksul.'),
      preferredDate: 'Soovitud päev',
      preferredTime: 'Soovitud aeg',
      asap: 'Esimesel võimalusel',
      requestReceivedNote: 'Kui tahad midagi lisada, kirjuta rakenduses.',

      subjRequestDeclined: (s) => `SUKODA | „${s}“ vajab uut aega`,
      requestDeclinedTitle: 'Vali uus aeg',
      requestDeclinedIntro: (p) => (p ? `${p} ei saa kahjuks soovitud ajal tulla. Vali rakenduses uus sobiv aeg.` : 'Soovitud aeg kahjuks ei sobi. Vali rakenduses uus sobiv aeg.'),
      subjIssueReviewed: (s) => `SUKODA | Vastus sinu teatele: ${s}`,
      issueReviewedTitle: 'Vastus sinu teatele',
      issueReviewedIntro: (p) => (p ? `${p} vaatas sinu teate üle. Kirjeldatud puudus ei kuulu garantii alla.` : 'Vaatasime sinu teate üle. Kirjeldatud puudus ei kuulu garantii alla.'),
      issueReviewedNote: 'Kui soovid, teeme töö ära tasu eest. Kirjuta sellest rakenduses ja lepime aja kokku.',
      message: 'Sõnum',
      explanation: 'Selgitus',

      subjCompleted: (s) => `SUKODA | Tehtud: ${s}`,
      completedTitle: 'Tehtud',
      completedIntro: (p, s) => (p ? `${p} sai töö „${s}“ tehtud.` : (s ? `Töö „${s}“ on tehtud.` : 'Töö on tehtud.')),
      completedNote: 'Kui midagi jäi tegemata või tahad tagasisidet anda, kirjuta rakenduses.',

      subjRequestCancelled: 'SUKODA | Soov tühistatud',

      subjAway: 'SUKODA | Eemalolek on kirjas',
      awayTitle: 'Eemalolek on kirjas',
      awayIntro: (p, by) => (by === 'provider' && p ? `${p} märkis, et oled eemal. Sel ajal visiite ei toimu.` : (p ? `${p} teab, et oled eemal. Sel ajal visiite ei toimu.` : 'Sel ajal visiite ei toimu.')),
      awayPeriod: 'Eemal',
      awayCancelled: 'Ära jäävad visiidid',
      awayNone: 'Sellesse aega ei jäänud ühtegi visiiti.',
      awayResume: 'Kui oled tagasi, jätkuvad visiidid tavapäraselt. Kui plaanid muutuvad, kustuta eemalolek rakenduses.',
      subjAwayRemoved: 'SUKODA | Eemalolek on kustutatud',
      awayRemovedTitle: 'Eemalolek on kustutatud',
      awayRemovedIntro: (p) => (p ? `${p} teab, et oled siiski kodus. Visiidid jätkuvad tavapäraselt.` : 'Visiidid jätkuvad tavapäraselt.'),
    },
    en: {
      hello: (n) => (n ? `Hello, ${n}.` : 'Hello.'),
      time: 'Time',
      at: 'at',
      address: 'Address',
      duration: 'Duration',
      minutes: 'min',
      service: 'Service',
      price: 'Price',
      note: 'Note',
      addToCalendar: 'Add to calendar',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Open the app',
      calTitle: 'SUKODA cleaning',
      calTitleService: (s, brand) => `${brand || 'SUKODA'} · ${s}`,

      subjConfirmed: 'SUKODA | Your time is confirmed',
      confirmedTitle: 'Your time is confirmed',
      confirmedIntro: (p) => (p ? `${p} has set a time for you.` : 'Your time is set.'),
      confirmedNote: 'If the time does not suit, change it in the app.',
      rescheduledNote: 'If the new time does not suit, change it in the app.',
      cancelledNote: 'If you would like a new time, write in the app.',
      confirmedServiceIntro: (p, s) => (p ? `${p} confirmed your request "${s}" and set a time.` : (s ? `"${s}" is confirmed and the time is set.` : 'Your time is set.')),

      subjRescheduled: 'SUKODA | Your visit time changed',
      rescheduledTitle: 'Your visit time changed',
      rescheduledIntro: (p) => (p ? `${p} changed the time of your visit.` : 'Your visit now takes place at a new time.'),
      oldTime: 'Previous time',
      newTime: 'New time',

      subjCancelled: 'SUKODA | Visit cancelled',
      cancelledTitle: 'Visit cancelled',
      cancelledIntro: (p) => (p ? `${p} has cancelled this visit.` : 'This visit is cancelled.'),
      reason: 'Reason',

      subjReminder: 'SUKODA | Cleaning tomorrow',
      reminderTitle: 'Cleaning tomorrow',
      subjReminderWarranty: 'SUKODA | Warranty visit tomorrow',
      reminderTitleWarranty: 'Warranty visit tomorrow',
      subjReminderOther: (p) => (p ? `SUKODA | ${p} comes tomorrow` : 'SUKODA | Visit tomorrow'),
      reminderTitleOther: (p) => (p ? `${p} comes tomorrow` : 'Visit tomorrow'),
      reminderIntro: (p, time) => (p ? `${p} is coming tomorrow at ${time}.` : `Your visit is tomorrow at ${time}.`),
      reminderAccess: 'Please make sure we can get in. If the time does not suit, change it in the app.',

      subjSchedule: 'SUKODA | Your upcoming cleaning times',
      scheduleTitle: 'Your upcoming cleaning times',
      scheduleIntro: (p) => (p ? `${p} has set your next cleaning times. Add them to your calendar if you like.` : 'Your next cleaning times are set. Add them to your calendar if you like.'),
      scheduleNote: 'If a time does not suit, change it in the app.',

      subjWelcome: 'SUKODA | Your home is ready',
      welcomeTitle: 'Your home is ready',
      welcomeIntro: (p) => (p ? `${p} added your home to the app. There you see your next time and can write if it does not suit.` : 'Open the app and see the next time.'),
      welcomeIntroPartner: (p) => (p ? `${p} added your home. Open the app and see your times.` : 'Open the app and see your times.'),
      welcomeFirst: (when) => `The first visit is ${when}.`,
      welcomeBtn: 'Open the app',
      welcomeContacts: 'If the button does not open, go to sukoda.ee/app and enter the same e-mail address. We will send you a six-digit code.',

      subjRequestReceived: (s) => `SUKODA | Request received: ${s}`,
      subjQuestionSent: (s) => `SUKODA | Question sent: ${s}`,
      subjIssueSent: (s) => `SUKODA | Report sent: ${s}`,
      requestReceivedTitle: 'Request received',
      questionSentTitle: 'Question sent',
      issueSentTitle: 'Report sent',
      requestReceivedIntro: (p) => (p ? `Thank you. ${p} has your request and usually confirms a time the same day.` : 'Thank you. Your request is in. We usually confirm a time the same day.'),
      subjRescheduleSent: 'SUKODA | A new time is waiting for confirmation',
      rescheduleSentTitle: 'A new time is waiting for confirmation',
      rescheduleSentIntro: () => 'The previous time is cancelled. The new time is waiting for confirmation.',
      droppedTime: 'Cancelled',
      questionSentIntro: (p) => (p ? `${p} received your question and usually replies the same working day.` : 'Your question is in. We usually reply the same working day.'),
      issueSentIntro: (p) => (p ? `Thank you for letting us know. ${p} has your report and usually suggests an inspection time within 2 working days.` : 'Thank you for letting us know. Your report is in. We usually suggest an inspection time within 2 working days.'),
      preferredDate: 'Preferred day',
      preferredTime: 'Preferred time',
      asap: 'As soon as possible',
      requestReceivedNote: 'If you want to add anything, write in the app.',

      subjRequestDeclined: (s) => `SUKODA | "${s}" needs a new time`,
      requestDeclinedTitle: 'Pick a new time',
      requestDeclinedIntro: (p) => (p ? `Unfortunately ${p} cannot come at the requested time. Pick a new time that suits you in the app.` : 'Unfortunately the requested time does not work. Pick a new time that suits you in the app.'),
      subjIssueReviewed: (s) => `SUKODA | Reply to your report: ${s}`,
      issueReviewedTitle: 'Reply to your report',
      issueReviewedIntro: (p) => (p ? `${p} reviewed your report. The described defect is not covered by the warranty.` : 'We reviewed your report. The described defect is not covered by the warranty.'),
      issueReviewedNote: 'If you wish, we can do the work as a paid job. Write on the report in the app and we agree on a time.',
      message: 'Message',
      explanation: 'Explanation',

      subjCompleted: (s) => `SUKODA | Done: ${s}`,
      completedTitle: 'Done',
      completedIntro: (p, s) => (p ? `${p} marked "${s}" as done.` : (s ? `"${s}" is done.` : 'The work is done.')),
      completedNote: 'If anything was left undone or you want to say something, write on the job in the app.',

      subjRequestCancelled: 'SUKODA | Request cancelled',

      subjAway: 'SUKODA | Away period saved',
      awayTitle: 'Away period saved',
      awayIntro: (p, by) => (by === 'provider' && p ? `${p} noted that you are away. There are no visits during this time.` : (p ? `${p} knows you are away. There are no visits during this time.` : 'There are no visits during this time.')),
      // (EN keeps the same keys as ET; brand-specific wording is handled in wrap())
      awayPeriod: 'Away',
      awayCancelled: 'Visits that will not take place',
      awayNone: 'No visits fell into this period.',
      awayResume: 'When you are back, visits continue as usual. If plans change, remove the away period in the app.',
      subjAwayRemoved: 'SUKODA | Away period removed',
      awayRemovedTitle: 'Away period removed',
      awayRemovedIntro: (p) => (p ? `${p} knows you are home after all. Visits continue as usual.` : 'Visits continue as usual.'),
    },
    ru: {
      hello: (n) => (n ? `Здравствуйте, ${n}.` : 'Здравствуйте.'),
      time: 'Время',
      at: 'в',
      address: 'Адрес',
      duration: 'Длительность',
      minutes: 'мин',
      service: 'Услуга',
      price: 'Цена',
      note: 'Примечание',
      addToCalendar: 'Добавить в календарь',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Открыть приложение',
      calTitle: 'Уборка SUKODA',
      calTitleService: (s, brand) => `${brand || 'SUKODA'} · ${s}`,

      subjConfirmed: 'SUKODA | Ваше время подтверждено',
      confirmedTitle: 'Ваше время подтверждено',
      confirmedIntro: (p) => (p ? `${p} назначил(а) для вас время.` : 'Время назначено.'),
      confirmedNote: 'Если время не подходит, измените его в приложении.',
      rescheduledNote: 'Если новое время не подходит, измените его в приложении.',
      cancelledNote: 'Если вам нужно новое время, напишите в приложении.',
      confirmedServiceIntro: (p, s) => (p ? `Ваша заявка «${s}» подтверждена (${p}), время назначено.` : (s ? `«${s}» подтверждено, время назначено.` : 'Время назначено.')),

      subjRescheduled: 'SUKODA | Время визита изменилось',
      rescheduledTitle: 'Время визита изменилось',
      rescheduledIntro: (p) => (p ? `Время вашего визита изменилось (${p}).` : 'Ваш визит состоится в новое время.'),
      oldTime: 'Прежнее время',
      newTime: 'Новое время',

      subjCancelled: 'SUKODA | Визит отменён',
      cancelledTitle: 'Визит отменён',
      cancelledIntro: (p) => (p ? `Этот визит отменён (${p}).` : 'Этот визит отменён.'),
      reason: 'Причина',

      subjReminder: 'SUKODA | Завтра уборка',
      reminderTitle: 'Завтра уборка',
      subjReminderWarranty: 'SUKODA | Завтра гарантийный визит',
      reminderTitleWarranty: 'Завтра гарантийный визит',
      subjReminderOther: (p) => (p ? `SUKODA | Завтра придёт ${p}` : 'SUKODA | Завтра визит'),
      reminderTitleOther: (p) => (p ? `Завтра придёт ${p}` : 'Завтра визит'),
      reminderIntro: (p, time) => (p ? `${p} придёт завтра в ${time}.` : `Завтра в ${time} у вас визит.`),
      reminderAccess: 'Пожалуйста, обеспечьте доступ в дом. Если время не подходит, измените его в приложении.',

      subjSchedule: 'SUKODA | Ваши ближайшие уборки',
      scheduleTitle: 'Ваши ближайшие уборки',
      scheduleIntro: (p) => (p ? `${p} назначил(а) ближайшие уборки. При желании добавьте их в свой календарь.` : 'Ближайшие уборки назначены. При желании добавьте их в свой календарь.'),
      scheduleNote: 'Если какое-то время не подходит, измените его в приложении.',

      subjWelcome: 'SUKODA | Ваш дом готов',
      welcomeTitle: 'Ваш дом готов',
      welcomeIntro: (p) => (p ? `Ваш дом добавлен в приложение, ваш специалист по дому — ${p}. Там вы увидите ближайшее время и сможете написать, если оно не подходит.` : 'Откройте приложение и посмотрите ближайшее время.'),
      welcomeIntroPartner: (p) => (p ? `Ваш дом добавлен, ваш контакт — ${p}. Откройте приложение и посмотрите своё время.` : 'Откройте приложение и посмотрите своё время.'),
      welcomeFirst: (when) => `Первый визит — ${when.charAt(0).toLowerCase()}${when.slice(1)}.`,
      welcomeBtn: 'Открыть приложение',
      welcomeContacts: 'Если кнопка не открывается, зайдите на sukoda.ee/app и введите тот же адрес эл. почты. Мы отправим вам шестизначный код.',

      subjRequestReceived: (s) => `SUKODA | Заявка принята: ${s}`,
      subjQuestionSent: (s) => `SUKODA | Вопрос отправлен: ${s}`,
      subjIssueSent: (s) => `SUKODA | Обращение отправлено: ${s}`,
      requestReceivedTitle: 'Заявка принята',
      questionSentTitle: 'Вопрос отправлен',
      issueSentTitle: 'Обращение отправлено',
      requestReceivedIntro: (p) => (p ? `Спасибо. ${p} получил(а) вашу заявку и обычно подтверждает время в тот же день.` : 'Спасибо. Ваша заявка записана. Обычно мы подтверждаем время в тот же день.'),
      subjRescheduleSent: 'SUKODA | Новое время ждёт подтверждения',
      rescheduleSentTitle: 'Новое время ждёт подтверждения',
      rescheduleSentIntro: () => 'Прежнее время отменяется. Новое время ждёт подтверждения.',
      droppedTime: 'Отменяется',
      questionSentIntro: (p) => (p ? `${p} получил(а) ваш вопрос и обычно отвечает в тот же рабочий день.` : 'Ваш вопрос записан. Обычно мы отвечаем в тот же рабочий день.'),
      issueSentIntro: (p) => (p ? `Спасибо, что сообщили. ${p} получил(а) ваше обращение и обычно предлагает время осмотра в течение 2 рабочих дней.` : 'Спасибо, что сообщили. Ваше обращение записано. Обычно мы предлагаем время осмотра в течение 2 рабочих дней.'),
      preferredDate: 'Желаемый день',
      preferredTime: 'Желаемое время',
      asap: 'При первой возможности',
      requestReceivedNote: 'Если хотите что-то добавить, напишите в приложении.',

      subjRequestDeclined: (s) => `SUKODA | «${s}»: нужно новое время`,
      requestDeclinedTitle: 'Выберите новое время',
      requestDeclinedIntro: (p) => (p ? `К сожалению, ${p} не может прийти в желаемое время. Выберите в приложении новое удобное время.` : 'К сожалению, желаемое время не подходит. Выберите в приложении новое удобное время.'),
      subjIssueReviewed: (s) => `SUKODA | Ответ на ваше обращение: ${s}`,
      issueReviewedTitle: 'Ответ на ваше обращение',
      issueReviewedIntro: (p) => (p ? `${p} рассмотрел(а) ваше обращение. Описанный недостаток не входит в гарантию.` : 'Мы рассмотрели ваше обращение. Описанный недостаток не входит в гарантию.'),
      issueReviewedNote: 'Если хотите, мы выполним работу платно. Напишите в приложении, и мы согласуем время.',
      message: 'Сообщение',
      explanation: 'Пояснение',

      subjCompleted: (s) => `SUKODA | Сделано: ${s}`,
      completedTitle: 'Сделано',
      completedIntro: (p, s) => (p ? `Работа «${s}» выполнена (${p}).` : (s ? `Работа «${s}» выполнена.` : 'Работа выполнена.')),
      completedNote: 'Если что-то осталось несделанным или вы хотите что-то сказать, напишите в приложении.',

      subjRequestCancelled: 'SUKODA | Заявка отменена',

      subjAway: 'SUKODA | Отсутствие записано',
      awayTitle: 'Отсутствие записано',
      awayIntro: (p, by) => (by === 'provider' && p ? `${p} отметил(а), что вас не будет дома. В это время визитов не будет.` : (p ? `${p} знает, что вас не будет дома. В это время визитов не будет.` : 'В это время визитов не будет.')),
      awayPeriod: 'Отсутствие',
      awayCancelled: 'Визиты, которые не состоятся',
      awayNone: 'На это время визитов не было.',
      awayResume: 'Когда вы вернётесь, визиты продолжатся как обычно. Если планы изменятся, уберите отсутствие в приложении.',
      subjAwayRemoved: 'SUKODA | Отсутствие снято',
      awayRemovedTitle: 'Отсутствие снято',
      awayRemovedIntro: (p) => (p ? `${p} знает, что вы всё же дома. Визиты продолжатся как обычно.` : 'Визиты продолжатся как обычно.'),
    },
  };

  /** Customer-facing copy. Each key is picked from { et, en, ru }; a blank falls back to et. */
  function t(lang) {
    const l = core.langOf({ lang });
    const out = {};
    for (const key of Object.keys(T.et)) out[key] = core.pick({ et: T.et[key], en: T.en[key], ru: T.ru[key] }, l);
    return out;
  }

  /** Estonian and English dates stay on the shared formatter. Russian uses the same Tallinn calendar. */
  const dateInEtEn = formatDate;
  function formatWhen(date, lang) {
    if (lang !== 'ru') return dateInEtEn(date, lang);
    const d = date instanceof Date ? date : (date && typeof date.toDate === 'function' ? date.toDate() : null);
    if (!d || Number.isNaN(d.getTime())) return dateInEtEn(date, 'et');
    const s = new Intl.DateTimeFormat('ru-RU', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Tallinn',
    }).format(d);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---- White label: a developer's after-sales portal carries the developer's name; SUKODA stays in the small print ----
  function brandOf(order) {
    const b = order?.brand;
    return b && b.name ? { name: String(b.name), project: String(b.project || '') } : null;
  }
  /** "SUKODA | …" → "Arco Vara | …" when the home has a brand */
  function brandSubject(order, subject) {
    const b = brandOf(order);
    return b ? String(subject || '').replace(/^SUKODA \| /, `${b.name} | `) : subject;
  }
  /** Sender display name; the address stays on our verified domain */
  function brandFrom(order) {
    const b = brandOf(order);
    if (!b) return undefined;
    const role = core.pick({ et: 'garantiimeeskond', en: 'warranty team', ru: 'гарантийная команда' }, langOf(order));
    return `${b.name} ${role} <tere@sukoda.ee>`;
  }
  /** White label: the developer's name stands where the wordmark is; the footer says who runs the app. */
  const brandLine = (brand) => (brand.project ? `${brand.name} · ${brand.project}` : brand.name);

  /** `brand` = brandOf(order) or omitted. The frame itself is lib/email-ui.js, shared with index.js. */
  function wrap(inner, lang, brand) {
    return ui.shell(inner, lang, brand && brand.name ? brandLine(brand) : '');
  }

  const { H2, P, LABEL, ROW } = ui;

  function timeBox({ label, start, end, address, lang, extraRows = '' }) {
    const tt = t(lang);
    const dur = start && end ? Math.round((end.getTime() - start.getTime()) / 60000) : null;
    // The same card as the next visit on the resident's Kodu: the clock first, then the day.
    return ui.CARD(`
        ${LABEL(label)}
        <p style="margin:0;color:${ui.C.black};font-family:${ui.SERIF};font-size:56px;line-height:1;">${escapeHtml(formatTime(start))}</p>
        <p style="margin:8px 0 0 0;color:${ui.C.black};font-family:${ui.SANS};font-size:18px;line-height:1.4;">${escapeHtml(formatWhen(start, lang))}${dur ? ` <span style="color:${ui.C.muted};">· ${dur} ${tt.minutes}</span>` : ''}</p>
        ${address ? ROW(tt.address, escapeHtml(address)) : ''}
        ${extraRows}`, 'margin-bottom:28px;');
  }

  function calendarLinks({ title, start, end, address, description, lang }) {
    const tt = t(lang);
    const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const gParams = new URLSearchParams({
      action: 'TEMPLATE', text: title, dates: `${fmt(start)}/${fmt(end)}`,
      details: description || '', location: address || '',
    });
    const icsParams = new URLSearchParams({
      title, start: start.toISOString(), end: end.toISOString(),
      description: description || '', location: address || '',
    });
    const btn = `${ui.BTN2_STYLE}margin-right:8px;margin-bottom:8px;`;
    return `
      <div style="margin-top:8px;padding-top:20px;border-top:1px solid #E6E0D8;">
        ${LABEL(tt.addToCalendar)}
        <a href="https://calendar.google.com/calendar/render?${gParams}" target="_blank" rel="noopener" style="${btn}">${tt.google}</a>
        <a href="${SITE}/api/calendar?${icsParams}" style="${btn}">${tt.apple}</a>
      </div>`;
  }

  function portalBlock(lang, url = PORTAL_URL, note = '') {
    const tt = t(lang);
    return `
      <div style="margin-top:28px;padding-top:24px;border-top:1px solid #E6E0D8;">
        ${note ? P(note, 'margin-bottom:14px;') : ''}
        <a href="${url}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${tt.portalBtn}</a>
      </div>`;
  }
  /** Portal link that opens one request's thread after login */
  function requestUrl(requestId) {
    return requestId ? `${PORTAL_URL}?request=${encodeURIComponent(requestId)}` : PORTAL_URL;
  }

  /** The partner's trades; a provider record without `services` is a housekeeper */
  function providerServices(provider) {
    return Array.isArray(provider?.services) && provider.services.length ? provider.services : ['cleaning'];
  }

  /** Which service category a visit belongs to: the catalogue entry, else the partner's own trade */
  function visitCategory(booking, provider) {
    const svc = booking?.serviceId ? core.getService(booking.serviceId) : null;
    const ps = Array.isArray(provider?.services) ? provider.services : [];
    if (svc && svc.id !== 'other' && svc.category !== 'cleaning') return svc.category;
    if (ps.length && !ps.includes('cleaning')) return ps[0];
    return svc ? svc.category : 'cleaning';
  }

  function faceOf(order, providerName) {
    return core.providerBroughtHome(order) ? String(providerName || '').trim() : '';
  }

  /** One template for confirmed / rescheduled / cancelled / reminder */
  function visitEmail({ kind, order, booking, provider, providerName, lang, oldStart, reason }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const brand = brandOf(order);
    const start = toDate(booking.scheduledAt);
    const end = toDate(booking.endTime) || new Date(start.getTime() + 2 * 3600000);
    const name = firstName(primaryName(order));
    const category = visitCategory(booking, provider);
    const svc = booking.serviceId ? core.serviceName(booking.serviceId, lang) : '';
    const title = svc || tt.calTitle;
    const calDesc = svc || tt.calTitle;
    const extraRows = [
      svc ? ROW(tt.service, escapeHtml(svc)) : '',
      booking.price ? ROW(tt.price, escapeHtml(booking.price)) : '',
      booking.customerNote ? ROW(tt.note, escapeHtml(booking.customerNote)) : '',
    ].join('');
    const portalUrl = requestUrl(booking.requestId);

    let heading; let intro; let subject; let body = ''; let note = '';
    if (kind === 'confirmed') {
      subject = tt.subjConfirmed;
      heading = tt.confirmedTitle;
      intro = svc ? tt.confirmedServiceIntro(providerName, svc) : tt.confirmedIntro(providerName);
      note = tt.confirmedNote;
      body = timeBox({ label: tt.time, start, end, address: booking.address, lang, extraRows })
        + calendarLinks({ title, start, end, address: booking.address, description: calDesc, lang });
    } else if (kind === 'rescheduled') {
      subject = tt.subjRescheduled;
      heading = tt.rescheduledTitle;
      intro = tt.rescheduledIntro(providerName);
      note = tt.rescheduledNote;
      const old = toDate(oldStart);
      body = (old ? `<p style="margin:0 0 6px 0;color:#5F5A54;font-size:13px;">${tt.oldTime}: <s>${escapeHtml(formatWhen(old, lang))}, ${escapeHtml(formatTime(old))}</s></p>` : '')
        + timeBox({ label: tt.newTime, start, end, address: booking.address, lang, extraRows })
        + calendarLinks({ title, start, end, address: booking.address, description: calDesc, lang });
    } else if (kind === 'cancelled') {
      subject = tt.subjCancelled;
      heading = tt.cancelledTitle;
      intro = tt.cancelledIntro(providerName);
      note = tt.cancelledNote;
      body = timeBox({ label: tt.droppedTime, start, end, address: booking.address, lang, extraRows: reason ? ROW(tt.reason, escapeHtml(reason)) : '' });
    } else { // reminder — subject and title follow the kind of visit, not the cleaning default
      if (category === 'cleaning') { subject = tt.subjReminder; heading = tt.reminderTitle; }
      else if (category === 'warranty') { subject = tt.subjReminderWarranty; heading = tt.reminderTitleWarranty; }
      else { subject = tt.subjReminderOther(providerName); heading = tt.reminderTitleOther(providerName); }
      intro = tt.reminderIntro(providerName, formatTime(start));
      body = timeBox({ label: tt.time, start, end, address: booking.address, lang, extraRows })
        + P(tt.reminderAccess)
        + calendarLinks({ title, start, end, address: booking.address, description: calDesc, lang });
    }

    const html = wrap(
      H2(heading) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(intro)}`) + body + portalBlock(lang, portalUrl, note),
      lang, brand,
    );
    return {
      subject: brandSubject(order, subject),
      html,
      push: kind === 'reminder' ? push.message({ type: 'visit_tomorrow', lang, title: heading, body: intro, url: portalUrl }) : undefined,
    };
  }

  function scheduleEmail({ order, bookings, providerName, lang }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const rows = bookings.map((b) => {
      const start = toDate(b.scheduledAt);
      const end = toDate(b.endTime) || new Date(start.getTime() + 2 * 3600000);
      const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const g = new URLSearchParams({ action: 'TEMPLATE', text: tt.calTitle, dates: `${fmt(start)}/${fmt(end)}`, location: b.address || '' });
      const ics = new URLSearchParams({ title: tt.calTitle, start: start.toISOString(), end: end.toISOString(), location: b.address || '' });
      const link = 'color:#141312;text-decoration:none;border-bottom:1px solid #D1C9BF;font-size:12px;margin-left:10px;';
      return `<tr>
        <td style="padding:14px 0;border-bottom:1px solid #E6E0D8;color:#141312;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-size:17px;font-weight: 400;">${escapeHtml(formatWhen(start, lang))}<span style="color:#5F5A54;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:15px;"> · ${tt.at} ${escapeHtml(formatTime(start))}</span></td>
        <td style="padding:14px 0;border-bottom:1px solid #E6E0D8;text-align:right;white-space:nowrap;"><a href="https://calendar.google.com/calendar/render?${g}" style="${link}">Google</a><a href="${SITE}/api/calendar?${ics}" style="${link}">Apple / Outlook</a></td>
      </tr>`;
    }).join('');
    const html = wrap(
      H2(tt.scheduleTitle) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(tt.scheduleIntro(providerName))}`)
      + `<div style="background:#FFFFFF;padding:8px 28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;"><table style="width:100%;border-collapse:collapse;">${rows}</table></div>`
      + P(tt.scheduleNote) + portalBlock(lang),
      lang, brandOf(order),
    );
    return { subject: brandSubject(order, tt.subjSchedule), html };
  }

  /** `role` = the inviting partner's category; anything but cleaning gets the neutral intro */
  function welcomeEmail({ order, providerName, portalUrl, lang, role = 'cleaning', firstWhen }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    let intro = role === 'cleaning' ? tt.welcomeIntro(providerName) : tt.welcomeIntroPartner(providerName);
    if (firstWhen) intro = `${intro} ${tt.welcomeFirst(firstWhen)}`;
    const html = wrap(
      H2(tt.welcomeTitle) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(intro)}`)
      + `<div style="margin:32px 0;"><a href="${portalUrl}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${tt.welcomeBtn}</a></div>`
      + P(tt.welcomeContacts, 'font-size:13px;'),
      lang, brandOf(order),
    );
    return { subject: brandSubject(order, tt.subjWelcome), html };
  }

  const dateOnly = (s) => new Date(`${s}T12:00:00Z`);
  /** "15.–22. sept" — for subjects and chips */
  function periodShort(period) {
    const f = new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const a = dateOnly(period.from); const b = dateOnly(period.to);
    if (period.from === period.to) return f.format(a);
    if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()}.–${f.format(b)}`;
    return `${f.format(a)} – ${f.format(b)}`;
  }
  function periodLabel(period, lang) {
    return period.from === period.to
      ? formatWhen(dateOnly(period.from), lang)
      : `${formatWhen(dateOnly(period.from), lang)} – ${formatWhen(dateOnly(period.to), lang)}`;
  }

  /** Household: away period saved (+ which visits were cancelled) */
  function awayCustomerEmail({ order, period, cancelled, providerName, lang, by }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const rows = (cancelled || []).map((b) => {
      const s = toDate(b.scheduledAt);
      return `<p style="margin:8px 0 0 0;color:#5F5A54;font-size:15px;text-decoration:line-through;">${escapeHtml(formatWhen(s, lang))} · ${tt.at} ${escapeHtml(formatTime(s))}</p>`;
    }).join('');
    const html = wrap(
      H2(tt.awayTitle) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(tt.awayIntro(providerName, by))}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.awayPeriod)}
          <p style="margin:0 0 4px 0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(periodLabel(period, lang))}</p>
          ${period.note ? ROW(tt.note, escapeHtml(period.note)) : ''}
          <div style="margin-top:16px;padding-top:12px;border-top:1px solid #E6E0D8;">${LABEL(tt.awayCancelled)}${rows || `<p style="margin:0;color:#5F5A54;font-size:15px;">${tt.awayNone}</p>`}</div>
        </div>`
      + P(tt.awayResume) + portalBlock(lang),
      lang, brandOf(order),
    );
    return { subject: brandSubject(order, tt.subjAway), html };
  }

  /** Provider: customer marked themselves away */
  function awayProviderEmail({ provider, order, period, cancelled, removed }) {
    const who = primaryName(order) || 'Klient';
    const rows = (cancelled || []).map((b) => {
      const s = toDate(b.scheduledAt);
      return `<li style="padding:8px 0;border-bottom:1px solid #E6E0D8;color:#5F5A54;font-size:15px;">${escapeHtml(formatWhen(s, 'et'))} · kell ${escapeHtml(formatTime(s))}</li>`;
    }).join('');
    if (removed) {
      return {
        subject: `SUKODA | ${who} on siiski kodus`,
        html: providerWrap('Klient on siiski kodus', `Tere, ${escapeHtml(greetName(provider))}. ${escapeHtml(who)} on ${escapeHtml(periodLabel(period, 'et'))} siiski kodus. Ära jäänud ajad on tagasi kalendris.`, ''),
      };
    }
    return {
      subject: `SUKODA | ${who} on eemal ${periodShort(period)}`,
      html: providerWrap('Klient on eemal', `Tere, ${escapeHtml(greetName(provider))}. ${escapeHtml(who)} (${escapeHtml(primaryAddress(order) || '')}) on eemal <strong style="color:#141312;font-weight:400;">${escapeHtml(periodLabel(period, 'et'))}</strong>.${period.note ? ` Märkus: „${escapeHtml(period.note)}“.` : ''} Need ajad jäävad ära ja graafik jätkub pärast eemalolekut.`,
        rows ? `<ul style="list-style:none;padding:0;margin:0;background:#FFFFFF;padding:12px 28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</ul>` : `<p style="color:#5F5A54;font-size:15px;">Sellesse aega ei jäänud ühtegi visiiti.</p>`),
    };
  }

  /** 'visit' | 'issue' | 'question' for a stored request */
  function requestKind(request) {
    return request?.type === 'reschedule' ? 'visit' : core.serviceKind(request?.serviceId);
  }
  /** The household's latest line in the thread (falls back to the original note) */
  function lastClientText(request) {
    const msgs = Array.isArray(request?.messages) ? request.messages.filter((m) => m && m.by === 'client' && m.text) : [];
    return msgs.length ? msgs[msgs.length - 1].text : (request?.note || '');
  }

  function requestReceivedEmail({ order, request, requestId, providerName, lang }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang);
    const kind = requestKind(request);
    const kindLabel = kind === 'question'
      ? core.pick({ et: 'Küsimus', en: 'Question', ru: 'Вопрос' }, lang)
      : kind === 'issue'
        ? core.pick({ et: 'Teade', en: 'Report', ru: 'Обращение' }, lang)
        : tt.service;
    const noteLabel = kind === 'question'
      ? core.pick({ et: 'Sinu küsimus', en: 'Your question', ru: 'Ваш вопрос' }, lang)
      : kind === 'issue'
        ? core.pick({ et: 'Kirjeldus', en: 'Description', ru: 'Описание' }, lang)
        : tt.note;
    const isReschedule = request.type === 'reschedule';
    const title = isReschedule ? tt.rescheduleSentTitle : kind === 'question' ? tt.questionSentTitle : kind === 'issue' ? tt.issueSentTitle : tt.requestReceivedTitle;
    const intro = isReschedule ? tt.rescheduleSentIntro() : kind === 'question' ? tt.questionSentIntro(providerName) : kind === 'issue' ? tt.issueSentIntro(providerName) : tt.requestReceivedIntro(providerName);
    const subject = isReschedule ? tt.subjRescheduleSent : kind === 'question' ? tt.subjQuestionSent(svc) : kind === 'issue' ? tt.subjIssueSent(svc) : tt.subjRequestReceived(svc);
    const when = request.preferredDate ? formatWhen(core.parseDateStr(request.preferredDate), lang) : tt.asap;
    const target = toDate(request.targetScheduledAt);
    // The access note (door code, key holder) stays in the portal — never echoed into plain e-mail
    const html = wrap(
      H2(title) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(intro)}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(kindLabel)}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${target ? ROW(isReschedule ? tt.droppedTime : tt.oldTime, `${escapeHtml(formatWhen(target, lang))}, ${escapeHtml(formatTime(target))}`) : ''}
          ${kind !== 'question' ? ROW(tt.preferredDate, escapeHtml(when)) : ''}
          ${kind !== 'question' && core.requestedTimeLabel(request.preferredTime, request.timeWindow, lang) ? ROW(tt.preferredTime, escapeHtml(core.requestedTimeLabel(request.preferredTime, request.timeWindow, lang))) : ''}
          ${request.note ? ROW(noteLabel, escapeHtml(request.note)) : ''}
        </div>`
      + P(tt.requestReceivedNote) + portalBlock(lang, requestUrl(requestId)),
      lang, brandOf(order),
    );
    return {
      subject: brandSubject(order, subject),
      html,
      push: push.message({ type: 'request_status', lang, title, body: intro, url: requestUrl(requestId) }),
    };
  }

  /** Visit kinds: the requested time does not work — propose another. Issue kind: reviewed, not under warranty. */
  function requestDeclinedEmail({ order, request, requestId, providerName, message, lang }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang);
    const issue = requestKind(request) === 'issue';
    const heading = issue ? tt.issueReviewedTitle : tt.requestDeclinedTitle;
    const intro = issue ? tt.issueReviewedIntro(providerName) : tt.requestDeclinedIntro(providerName);
    const html = wrap(
      H2(heading)
      + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(intro)}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${message ? ROW(issue ? tt.explanation : tt.message, escapeHtml(message).replace(/\n/g, '<br>')) : ''}
        </div>`
      + (issue ? P(tt.issueReviewedNote) : '')
      + portalBlock(lang, requestUrl(requestId)),
      lang, brandOf(order),
    );
    return {
      subject: brandSubject(order, issue ? tt.subjIssueReviewed(svc) : tt.subjRequestDeclined(svc)),
      html,
      push: push.message({ type: 'request_status', lang, title: heading, body: intro, url: requestUrl(requestId) }),
    };
  }

  function requestAnsweredEmail({ order, request, requestId, providerName, message, lang }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang);
    const kind = requestKind(request);
    const title = kind === 'question'
      ? core.pick({ et: 'Vastus sinu küsimusele', en: 'An answer to your question', ru: 'Ответ на ваш вопрос' }, lang)
      : core.pick({ et: 'Vastus', en: 'Reply', ru: 'Ответ' }, lang);
    const yours = kind === 'question'
      ? core.pick({ et: 'Sinu küsimus', en: 'Your question', ru: 'Ваш вопрос' }, lang)
      : kind === 'issue'
        ? core.pick({ et: 'Sinu teade', en: 'Your report', ru: 'Ваше обращение' }, lang)
        : core.pick({ et: 'Sinu soov', en: 'Your request', ru: 'Ваша заявка' }, lang);
    const asked = lastClientText(request);
    const who = providerName || '';
    const replied = who
      ? core.pick({ et: `${who} vastas sulle.`, en: `${who} replied to you.`, ru: `${who} ответил(а) вам.` }, lang)
      : core.pick({ et: 'Said vastuse.', en: 'You have a reply.', ru: 'Вам ответили.' }, lang);
    const html = wrap(
      H2(title) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(replied)}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0 0 16px;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${asked ? ROW(yours, escapeHtml(asked).replace(/\n/g, '<br>')) : ''}
          ${ROW(core.pick({ et: 'Vastus', en: 'Answer', ru: 'Ответ' }, lang), escapeHtml(message).replace(/\n/g, '<br>'))}
        </div>`
      + P(core.pick({ et: 'Sellele kirjale ei saa vastata. Kirjuta rakenduses.', en: 'You cannot reply to this e-mail. Write in the app.', ru: 'На это письмо нельзя ответить. Напишите в приложении.' }, lang), 'font-size:13px;color:#5F5A54;')
      + portalBlock(lang, requestUrl(requestId)),
      lang, brandOf(order),
    );
    return {
      subject: brandSubject(order, core.pick({ et: `SUKODA | Vastus: ${svc}`, en: `SUKODA | Reply: ${svc}`, ru: `SUKODA | Ответ: ${svc}` }, lang)),
      html,
      push: push.message({ type: 'request_status', lang, title, body: replied, url: requestUrl(requestId) }),
    };
  }

  /** The partner marked the visit behind a request as done */
  function requestCompletedEmail({ order, request, requestId, providerName, note, lang }) {
    const tt = t(lang);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang);
    const title = lastClientText(request);
    const html = wrap(
      H2(`${tt.completedTitle}: ${escapeHtml(svc)}`) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(tt.completedIntro(providerName, svc))}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${title ? ROW(core.pick({ et: 'Sinu soov', en: 'Your request', ru: 'Ваша заявка' }, lang), escapeHtml(title)) : ''}
          ${note ? ROW(tt.note, escapeHtml(note).replace(/\n/g, '<br>')) : ''}
        </div>`
      + P(tt.completedNote) + portalBlock(lang, requestUrl(requestId)),
      lang, brandOf(order),
    );
    return {
      subject: brandSubject(order, tt.subjCompleted(svc)),
      html,
      push: push.message({ type: 'request_status', lang, title: tt.completedTitle, body: tt.completedIntro(providerName, svc), url: requestUrl(requestId) }),
    };
  }

  // ============================================================
  // Flowers: the order goes to the florist automatically before each cleaning visit.
  // Billing stays between the customer and the shop (monthly invoice or whatever they agreed).
  // ============================================================
  // Three days ahead was too early for a bouquet (Marko, Nov 2026); an old 3 falls back to the default 2
  const FLOWER_LEAD_DAYS = [1, 2];
  const FLOWER_PICKUP = {
    partner: { et: 'Koduhoidja toob kimbu kaasa', en: 'The housekeeper brings the bouquet along', ru: 'Специалист по дому принесёт букет с собой' },
    customer: { et: 'Tellija võtab kimbu ise poest', en: 'The customer collects the bouquet from the shop', ru: 'Заказчик забирает букет в магазине сам' },
    delivery: { et: 'Pood toob kimbu koju enne visiiti', en: 'The shop delivers the bouquet before the visit', ru: 'Магазин привезёт букет домой до визита' },
  };

  function flowerSettings(order, florist) {
    const f = order?.flowers || {};
    return {
      auto: core.standingFlowers(order),
      leadDays: FLOWER_LEAD_DAYS.includes(f.leadDays) ? f.leadDays : 2,
      pickup: FLOWER_PICKUP[f.pickup] ? f.pickup : 'partner',
      note: f.note || '',
      budget: f.budget || '',
      preference: order?.homeProfile?.flowerPreference || '',
      floristName: florist?.name || null,
      floristBusiness: florist?.businessName || '',
      providerName: order?.providerName || null,
    };
  }

  /**
   * When the shop must have the bouquet ready. The partner picks it up on the way to the visit,
   * so an afternoon visit → ready that morning; a morning visit → ready the evening before.
   */
  function flowerReadyBy(start) {
    const hour = Number(formatTime(start).slice(0, 2));
    if (hour >= 12) return `${formatWhen(start, 'et')} hommikul`;
    const prev = new Date(start.getTime() - 86400000);
    return `${formatWhen(prev, 'et')} õhtul`;
  }

  /** What goes on the tag so three bouquets on the same counter don't all read "Cristelle" */
  function flowerLabel(order, provider) {
    const who = primaryName(order) || primaryEmail(order);
    const tag = provider ? (provider.contactName || provider.name || '') : '';
    return tag ? `${who} · ${tag}` : who;
  }

  /**
   * To the shop: one e-mail per shop per run, listing every bouquet with its own tag, ready-by time,
   * preference, size and who collects it. Reply-to is the partner when they collect, else the customer.
   * items: [{ order, booking, provider, settings }]
   */
  function floristOrderEmail({ florist, items }) {
    const many = items.length > 1;
    const dates = [...new Set(items.map((i) => tallinnDateStr(toDate(i.booking.scheduledAt))))].sort();
    const rows = items.map(({ order, booking, provider, settings }) => {
      const start = toDate(booking.scheduledAt);
      const pickup = FLOWER_PICKUP[settings.pickup]?.et || '';
      const who = settings.pickup === 'partner' && provider ? `${escapeHtml(provider.name)}${provider.phone ? ', ' + escapeHtml(provider.phone) : ''} võtab teel kaasa` : escapeHtml(pickup);
      return `<div style="background:#FFFFFF;padding:24px 28px;margin-bottom:16px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL('Sildile')}
          <p style="margin:0 0 14px;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(flowerLabel(order, provider))}</p>
          ${ROW('Valmis', escapeHtml(flowerReadyBy(start)))}
          ${ROW('Visiit', `${escapeHtml(formatWhen(start, 'et'))}, ${escapeHtml(formatTime(start))}`)}
          ${settings.preference ? ROW('Lilled', escapeHtml(settings.preference)) : ROW('Lilled', 'Poe valikul, hooajalised')}
          ${settings.budget ? ROW('Kimp', escapeHtml(settings.budget)) : ''}
          ${settings.note ? ROW('Märkus', escapeHtml(settings.note)) : ''}
          ${ROW('Kättesaamine', who)}
        </div>`;
    }).join('');
    const intro = many
      ? `Tere${florist?.name ? ', ' + escapeHtml(firstName(florist.name)) : ''}. Järgmisteks koduvisiitideks on vaja ${items.length} kimpu. Iga kimbu juures on kirjas nimi sildile ja aeg, mil kimp peab valmis olema.`
      : `Tere${florist?.name ? ', ' + escapeHtml(firstName(florist.name)) : ''}. Järgmiseks koduvisiidiks on vaja ühte kimpu. Kirjas on nimi sildile ja aeg, mil kimp peab valmis olema.`;
    const html = wrap(
      H2(many ? 'Lilletellimused' : 'Lilletellimus') + P(intro) + rows
      + P('Arve käib teie kokkuleppe järgi. Kui midagi jääb selgusetuks, vasta sellele kirjale. Kui visiit jääb ära, anname sellest eraldi kirjaga teada.', 'font-size:12px;'),
      'et',
    );
    const when = dates.length === 1 ? periodShort({ from: dates[0], to: dates[0] }) : periodShort({ from: dates[0], to: dates[dates.length - 1] });
    const subject = many
      ? `SUKODA | Lilletellimused — ${items.length} kimpu, ${when}`
      : `SUKODA | Lilletellimus — ${primaryName(items[0].order) || primaryEmail(items[0].order)}, ${when}`;
    return { subject, html };
  }

  /** To the partner who collects: one e-mail per run listing what to pick up where */
  function partnerFlowersPickupEmail({ provider, items }) {
    const byShop = {};
    for (const it of items) { const k = it.florist.id; (byShop[k] = byShop[k] || { florist: it.florist, items: [] }).items.push(it); }
    const body = Object.values(byShop).map(({ florist, items: list }) => `<div style="background:#FFFFFF;padding:20px 24px;margin-bottom:14px;border: 1px solid #E6E0D8;border-radius: 20px;">
        ${LABEL(escapeHtml(florist.businessName || florist.name))}
        ${list.map(({ order, booking, settings }) => `<p style="margin:8px 0 0;font-size:15px;color:#141312;font-weight:300;"><strong style="font-weight:400;">${escapeHtml(primaryName(order))}</strong> — ${escapeHtml(formatWhen(toDate(booking.scheduledAt), 'et'))}, ${escapeHtml(formatTime(toDate(booking.scheduledAt)))}${settings.preference ? ' · ' + escapeHtml(settings.preference) : ''}</p>`).join('')}
      </div>`).join('');
    const dates = [...new Set(items.map((i) => tallinnDateStr(toDate(i.booking.scheduledAt))))].sort();
    const when = periodShort({ from: dates[0], to: dates[dates.length - 1] });
    return {
      subject: items.length > 1 ? `SUKODA | Lilled kaasa — ${items.length} kimpu, ${when}` : `SUKODA | Lilled kaasa — ${primaryName(items[0].order)}, ${when}`,
      html: providerWrap('Lilled on tellitud', items.length > 1 ? `Poest on tellitud ${items.length} kimpu. Igal kimbul on silt kliendi nimega. Võta kimbud teel kaasa.` : 'Kimp on poest tellitud. Sildil on kliendi nimi. Võta kimp teel kaasa.', body),
    };
  }

  /**
   * To the cleaner who buys the bouquet herself: what to buy, for whom, by when and for how much.
   * items: [{ order, booking, wish }]
   */
  function cleanerFlowersReminderEmail({ items }) {
    const today = todayTallinnStr(0);
    const dayWord = (start) => {
      const days = Math.round((core.parseDateStr(tallinnDateStr(start)) - core.parseDateStr(today)) / 86400000);
      return days === 0 ? 'täna' : days === 1 ? 'homme' : days === 2 ? 'ülehomme' : formatWhen(start, 'et');
    };
    const body = items.map(({ order, booking, wish }) => {
      const start = toDate(booking.scheduledAt);
      return `<div style="background:#FFFFFF;padding:20px 24px;margin-bottom:14px;border: 1px solid #E6E0D8;border-radius: 20px;">
        ${LABEL(escapeHtml(primaryName(order) || primaryEmail(order)))}
        ${ROW('Visiit', `${escapeHtml(formatWhen(start, 'et'))}, ${escapeHtml(formatTime(start))}`)}
        ${ROW('Lilled', escapeHtml(wish || 'Hooajaline kimp'))}
        ${booking.price ? ROW('Summa', escapeHtml(booking.price)) : ''}
        ${ROW('Aadress', escapeHtml(primaryAddress(order) || '-'))}
      </div>`;
    }).join('');
    const first = items[0];
    const when = dayWord(toDate(first.booking.scheduledAt));
    const title = items.length > 1 ? `Osta ${items.length} kimpu` : 'Osta kimp';
    const intro = items.length > 1
      ? `Kliendid soovivad lilli. Osta kimbud ja võta kaasa. Summa lisandub kuu kokkuvõttesse, kui märgid visiidi tehtuks.`
      : `${escapeHtml(primaryName(first.order) || 'Klient')} soovib lilli. Visiit: ${escapeHtml(when)}. Osta kimp ja võta kaasa. Summa lisandub kuu kokkuvõttesse, kui märgid visiidi tehtuks.`;
    const pushBody = items.length > 1
      ? `${items.length} kimpu, esimene ${when}.`
      : `${primaryName(first.order) || 'Klient'}, ${when}${first.booking.price ? ', ' + first.booking.price : ''}.`;
    return {
      subject: items.length > 1 ? `SUKODA | Lilled kaasa: ${items.length} kimpu` : `SUKODA | Lilled kaasa: ${primaryName(first.order) || primaryEmail(first.order)}, ${when}`,
      html: providerWrap(title, intro, body),
      push: push.message({ type: 'new_request', lang: 'et', title, body: pushBody, url: `${HALDUS_URL}?tab=today`, audience: 'provider' }),
    };
  }

  function floristCancelEmail({ order, booking }) {
    const start = toDate(booking.scheduledAt);
    const name = primaryName(order) || primaryEmail(order);
    const when = `${formatWhen(start, 'et')}, ${formatTime(start)}`;
    return {
      subject: `SUKODA | Lilletellimus tühistatud — ${name}, ${periodShort({ from: tallinnDateStr(start), to: tallinnDateStr(start) })}`,
      html: wrap(H2('Lilletellimus tühistatud') + P(`Kliendi ${escapeHtml(name)} visiit <strong style="color:#141312;font-weight:400;">${escapeHtml(when.charAt(0).toLowerCase() + when.slice(1))}</strong> jääb ära. Kimpu selleks päevaks enam vaja ei ole. Vabandame muudatuse pärast.`), 'et'),
    };
  }

  /** Short note to the customer: the flowers are ordered. */
  function flowersOrderedEmail({ order, booking, florist, settings }) {
    const lang = langOf(order);
    const start = toDate(booking.scheduledAt);
    const when = `${formatWhen(start, lang)}, ${formatTime(start)}`;
    const shop = florist?.businessName || florist?.name || '';
    const day = periodShort({ from: tallinnDateStr(start), to: tallinnDateStr(start) });
    const pref = settings.preference
      ? core.pick({
        et: ` Eelistus: ${escapeHtml(settings.preference)}.`,
        en: ` Preference: ${escapeHtml(settings.preference)}.`,
        ru: ` Предпочтение: ${escapeHtml(settings.preference)}.`,
      }, lang)
      : '';
    const pickup = escapeHtml(core.pick(FLOWER_PICKUP[settings.pickup] || {}, lang) || '');
    return {
      subject: core.pick({
        et: `SUKODA | Lilled tellitud — ${day}`,
        en: `SUKODA | Flowers ordered — ${day}`,
        ru: `SUKODA | Цветы заказаны — ${day}`,
      }, lang),
      html: wrap(
        H2(core.pick({ et: 'Lilled on tellitud', en: 'Flowers are ordered', ru: 'Цветы заказаны' }, lang))
        + P(core.pick({
          et: `Tellisime poest ${escapeHtml(shop)} lilled visiidiks ${escapeHtml(when.charAt(0).toLowerCase() + when.slice(1))}.${pref} ${pickup}.`,
          en: `We ordered flowers from ${escapeHtml(shop)} for the visit on ${escapeHtml(when)}.${pref} ${pickup}.`,
          ru: `Мы заказали цветы в магазине ${escapeHtml(shop)} к визиту ${escapeHtml(when.charAt(0).toLowerCase() + when.slice(1))}.${pref} ${pickup}.`,
        }, lang))
        + P(core.pick({
          et: 'Lillede eelistust saad muuta rakenduses.',
          en: 'You can change your flower preference in the app.',
          ru: 'Предпочтения по цветам можно изменить в приложении.',
        }, lang), 'font-size:12px;')
        + portalBlock(lang),
        lang,
      ),
    };
  }

  /**
   * Daily: collect visits inside each order's lead window, then send one e-mail per shop (all bouquets,
   * each with its own tag), one per collecting partner, and a short copy to each customer. Tell the shop
   * when an already-ordered visit is cancelled. Idempotent via flowerOrderSentAt / flowerOrderCancelledAt.
   */
  async function sendFlowerOrders() {
    const now = new Date();
    const horizon = new Date(now.getTime() + (Math.max(...FLOWER_LEAD_DAYS) + 1) * 86400000);
    const [liveSnap, cancelledSnap] = await Promise.all([
      db.collection('bookings').where('status', 'in', ['scheduled', 'confirmed']).where('scheduledAt', '>', Timestamp.fromDate(now)).where('scheduledAt', '<', Timestamp.fromDate(horizon)).get(),
      db.collection('bookings').where('status', '==', 'cancelled').where('scheduledAt', '>', Timestamp.fromDate(now)).get(),
    ]);
    const orders = {}; const providers = {};
    const orderFor = async (id) => { if (!(id in orders)) { const d = await db.collection('orders').doc(id).get(); orders[id] = d.exists ? { id: d.id, ...d.data() } : null; } return orders[id]; };
    const providerFor = async (id) => { if (!id) return null; if (!(id in providers)) providers[id] = await loadProvider(id); return providers[id]; };
    const today = todayTallinnStr(0);

    // 1. Decide what is due
    const due = [];
    for (const d of liveSnap.docs) {
      const b = d.data();
      if (b.flowerOrderSentAt || b.requestId || !b.orderId) continue;
      const order = await orderFor(b.orderId);
      if (!order || order.status !== 'paid' || order.pausedAt || !core.standingFlowers(order)) continue;
      const provider = await providerFor(b.providerId || order.providerId);
      // Only the shop tied to this home is ordered from. The cleaner's default shop fills her form; it never orders
      // for a home whose tie is gone (Marko, 4.12.2026).
      const florist = await providerFor(order.floristId);
      if (!providerReplyTo(florist)) continue;
      const settings = flowerSettings(order, florist);
      const daysUntil = Math.round((core.parseDateStr(tallinnDateStr(toDate(b.scheduledAt))) - core.parseDateStr(today)) / 86400000);
      if (daysUntil > settings.leadDays) continue;
      due.push({ ref: d.ref, booking: { id: d.id, ...b }, order, provider, florist, settings });
    }
    due.sort((x, y) => toDate(x.booking.scheduledAt) - toDate(y.booking.scheduledAt));

    // 2. One e-mail per shop
    let sent = 0;
    const byShop = {};
    for (const it of due) (byShop[it.florist.id] = byShop[it.florist.id] || []).push(it);
    const done = [];
    for (const items of Object.values(byShop)) {
      const florist = items[0].florist;
      const to = providerReplyTo(florist);
      const collectors = [...new Set(items.filter((i) => i.settings.pickup === 'partner').map((i) => providerReplyTo(i.provider)).filter(Boolean))];
      try {
        await sendEmail({ to, ...floristOrderEmail({ florist, items }), replyTo: collectors.length === 1 ? collectors[0] : (primaryEmail(items[0].order) || undefined) });
        for (const it of items) {
          await it.ref.update({ flowerOrderSentAt: FieldValue.serverTimestamp(), flowerOrderTo: to, updatedAt: FieldValue.serverTimestamp() });
          done.push(it); sent += 1;
        }
      } catch (e) { console.error('sendFlowerOrders: shop mail failed', florist.id, e); }
    }

    // 3. One e-mail per collecting partner, and a copy to each customer
    const byPartner = {};
    for (const it of done) if (it.settings.pickup === 'partner' && providerReplyTo(it.provider)) (byPartner[it.provider.id] = byPartner[it.provider.id] || []).push(it);
    for (const items of Object.values(byPartner)) {
      try { await sendEmail({ to: providerReplyTo(items[0].provider), ...partnerFlowersPickupEmail({ provider: items[0].provider, items }) }); } catch (e) { console.error('sendFlowerOrders: partner mail failed', e); }
    }
    for (const it of done) {
      try { await sendEmail({ to: primaryEmail(it.order), ...flowersOrderedEmail({ order: it.order, booking: it.booking, florist: it.florist, settings: it.settings }), replyTo: providerReplyTo(it.florist) }); } catch (e) { console.error('sendFlowerOrders: customer copy failed', e); }
    }

    // 4. The cleaner buys the bouquet herself: remind her two days ahead, once per bouquet
    const reminders = {};
    for (const d of liveSnap.docs) {
      const b = d.data();
      if (b.serviceId !== 'flowers' || b.flowerReminderSentAt || !b.orderId) continue;
      if (!core.flowerReminderDue(tallinnDateStr(toDate(b.scheduledAt)), today)) continue;
      const order = await orderFor(b.orderId);
      if (!order || order.status !== 'paid' || order.pausedAt) continue;
      const provider = await providerFor(b.providerId || order.providerId);
      if (!provider || !providerReplyTo(provider)) continue;
      let wish = '';
      if (b.requestId) {
        try { const r = await db.collection('serviceRequests').doc(b.requestId).get(); wish = r.exists ? String(r.data().note || '') : ''; } catch (e) { /* the shop line stays general */ }
      }
      wish = wish.replace(/^(Lilled|Flowers|Цветы):\s*/i, '').replace(/\.$/, '') || order.homeProfile?.flowerPreference || '';
      (reminders[provider.id] = reminders[provider.id] || { provider, items: [] }).items.push({ ref: d.ref, order, booking: { id: d.id, ...b }, wish });
    }
    let reminded = 0;
    for (const { provider, items } of Object.values(reminders)) {
      items.sort((x, y) => toDate(x.booking.scheduledAt) - toDate(y.booking.scheduledAt));
      const mail = cleanerFlowersReminderEmail({ items });
      try {
        await sendEmail({ to: providerReplyTo(provider), subject: mail.subject, html: mail.html });
        await deliverMailPush(provider, mail);
        for (const it of items) { await it.ref.update({ flowerReminderSentAt: FieldValue.serverTimestamp() }); reminded += 1; }
      } catch (e) { console.error('sendFlowerOrders: cleaner reminder failed', provider.id, e); }
    }

    // 5. Cancellations for already-ordered visits
    let cancelled = 0;
    for (const d of cancelledSnap.docs) {
      const b = d.data();
      if (!b.flowerOrderSentAt || b.flowerOrderCancelledAt || !b.orderId) continue;
      const order = await orderFor(b.orderId);
      if (!order) continue;
      try {
        await sendEmail({ to: b.flowerOrderTo, ...floristCancelEmail({ order, booking: b }), replyTo: primaryEmail(order) || undefined });
        await d.ref.update({ flowerOrderCancelledAt: FieldValue.serverTimestamp() });
        cancelled += 1;
      } catch (e) { console.error('sendFlowerOrders cancel failed for booking', d.id, e); }
    }
    console.log(`sendFlowerOrders: ${sent} ordered, ${reminded} cleaner reminders, ${cancelled} cancellations`);
    return { sent, reminded, cancelled };
  }

  // Provider-facing (ET unless the caller passes the provider's language)
  function providerWrap(title, intro, bodyHtml, cta = { href: HALDUS_URL, label: 'Ava töölaud' }, lang = 'et') {
    return wrap(
      H2(title) + P(intro) + bodyHtml
      + `<div style="margin-top:28px;"><a href="${cta.href}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${cta.label}</a></div>`,
      lang,
    );
  }

  function providerMagicLinkEmail(url) {
    return {
      subject: 'SUKODA Töölaud | Sinu sisenemislink',
      html: providerWrap('Sinu sisenemislink', 'Vajuta nuppu ja ava oma töölaud. Link kehtib 30 päeva.', '', { href: url, label: 'Ava töölaud' }),
    };
  }

  function providerNewRequestEmail({ order, request, placed }) {
    const svc = requestName(request, 'et');
    const when = request.preferredDate ? formatWhen(core.parseDateStr(request.preferredDate), 'et') : 'Esimesel võimalusel';
    const target = toDate(request.targetScheduledAt);
    const isReschedule = request.type === 'reschedule';
    const kind = isReschedule ? 'visit' : core.serviceKind(request.serviceId);
    const senderName = request.submittedBy?.name || request.customerName || primaryName(order) || 'Klient';
    const who = escapeHtml(senderName);
    const title = isReschedule ? 'Uus aeg ootab kinnitust' : kind === 'question' ? 'Uus küsimus' : kind === 'issue' ? 'Uus teade' : (placed ? 'Aeg on kalendris' : 'Uus soov');
    const intro = isReschedule
      ? `${who} tühistas senise aja ja soovib uut. Kinnita uus aeg töölaual.`
      : kind === 'question'
        ? `${who} saatis küsimuse. Vasta töölaual, klient näeb vastust rakenduses.`
        : kind === 'issue'
          ? `${who} teatas puudusest. Paku töölaual ülevaatuseks aeg või vasta talle kirjalikult.`
          : placed
            ? `${who} valis aja ja see on juba sinu kalendris. Kui aeg ei sobi, muuda seda töölaual.`
            : `${who} soovib teenust. Kinnita aeg või vasta töölaual.`;
    // Subject: what and who, without repeating the kind when the service name already says it
    const subjectLead = isReschedule ? 'Uus aeg ootab kinnitust' : kind === 'question' ? 'Küsimus' : kind === 'issue' ? (/pöördumin/i.test(svc) ? svc : `Teade: ${svc}`) : `Uus soov: ${svc}`;
    return {
      subject: `SUKODA | ${subjectLead} — ${primaryName(order) || primaryEmail(order)}`,
      push: push.message({
        type: 'new_request', lang: 'et', title, body: intro, url: `${HALDUS_URL}?tab=requests`, audience: 'provider',
      }),
      html: providerWrap(title, intro,
        `<div style="background:#FFFFFF;padding:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(isReschedule ? 'Visiit' : kind === 'question' ? 'Teema' : 'Teenus')}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${target ? ROW(isReschedule ? 'Jääb ära' : 'Praegune aeg', `${escapeHtml(formatWhen(target, 'et'))}, ${escapeHtml(formatTime(target))}`) : ''}
          ${kind !== 'question' ? ROW('Soovitud päev', escapeHtml(when)) : ''}
          ${kind !== 'question' && core.requestedTimeLabel(request.preferredTime, request.timeWindow, 'et') ? ROW('Soovitud aeg', escapeHtml(core.requestedTimeLabel(request.preferredTime, request.timeWindow, 'et'))) : ''}
          ${request.urgent ? ROW('Kiirus', 'Kiire — segab igapäevaelu') : ''}
          ${request.serviceId === 'flowers' && request.price ? ROW('Lillede summa', escapeHtml(request.price)) : ''}
          ${request.flowerPrice ? ROW('Lillede summa', escapeHtml(request.flowerPrice)) : ''}
          ${request.access ? ROW('Sissepääs sellel korral', escapeHtml(request.access)) : ''}
          ${request.note ? ROW(kind === 'question' ? 'Küsimus' : kind === 'issue' ? 'Kirjeldus' : 'Märkus', escapeHtml(request.note)) : ''}
          ${request.payment?.status === 'paid' ? ROW('Makse', escapeHtml(`${euroLabel(request.payment.residentCents) || ''} on juba makstud`.trim())) : ''}
          ${ROW('Aadress', escapeHtml(primaryAddress(order) || '-'))}
          ${ROW('Kontakt', `${escapeHtml(primaryEmail(order))}${order.customer?.phone ? ' · ' + escapeHtml(order.customer.phone) : ''}`)}
        </div>`,
        { href: `${HALDUS_URL}?tab=requests`, label: 'Ava töölaud' }),
    };
  }

  // Texts: Marko 3.12.2026. The row names no holiday: the names exist only in Estonian (docs/plaanid/2026-12-03-pyhade-kiri.md)
  function providerDigestEmail({ provider, skipped }) {
    const lang = core.langOf(provider);
    const { holiday, taken } = core.skipsByReason(skipped);
    // Mid-sentence the weekday is lowercase in Estonian and Russian; formatWhen capitalises it for a heading
    const when = (s) => {
      const day = formatWhen(core.parseDateStr(s.date), lang);
      return `${lang === 'en' ? day : day.charAt(0).toLowerCase() + day.slice(1)}${s.time ? `, ${s.time}` : ''}`;
    };
    const group = (items, label, next) => (items.length
      ? LABEL(label)
        + `<ul style="list-style:none;padding:0;margin:0 0 16px 0;background:#FFFFFF;padding:12px 28px;border: 1px solid #E6E0D8;border-radius: 20px;">${items.map((s) => `<li style="padding:8px 0;border-bottom:1px solid #E6E0D8;color:#5F5A54;font-size:15px;"><strong style="color:#141312;font-weight:400;">${escapeHtml(s.customerName)}</strong> — ${escapeHtml(when(s))}</li>`).join('')}</ul>`
        + P(next)
      : '');
    return {
      subject: core.pick({ et: 'SUKODA | Mõni aeg jäi kalendrisse panemata', en: 'SUKODA | Some times were not added to your calendar', ru: 'SUKODA | Некоторые визиты не попали в календарь' }, lang),
      html: providerWrap(
        core.pick({ et: 'Vajab sinu otsust', en: 'Needs your decision', ru: 'Нужно ваше решение' }, lang),
        `${t(lang).hello(escapeHtml(greetName(provider)))} ${core.pick({ et: 'Mõni graafiku aeg jäi kalendrisse panemata.', en: 'Some times from your schedule were not added to your calendar.', ru: 'Некоторые визиты по графику не попали в календарь.' }, lang)}`,
        group(holiday, core.pick({ et: 'Riigipüha', en: 'Public holiday', ru: 'Государственный праздник' }, lang),
          core.pick({ et: 'Kui lähed sel päeval siiski kliendi juurde, lisa aeg käsitsi. Muidu lepi kliendiga kokku uus aeg.', en: 'If you still go to the client that day, add the time by hand. Otherwise agree a new time with the client.', ru: 'Если вы всё же поедете к клиенту в этот день, добавьте время вручную. Иначе договоритесь с клиентом о новом времени.' }, lang))
        + group(taken, core.pick({ et: 'Aeg on juba võetud', en: 'Time already taken', ru: 'Время уже занято' }, lang),
          core.pick({ et: 'Sel ajal on sul teine visiit. Lepi kliendiga kokku uus aeg.', en: 'You have another visit at that time. Agree a new time with the client.', ru: 'В это время у вас другой визит. Договоритесь с клиентом о новом времени.' }, lang)),
        { href: HALDUS_URL, label: core.pick({ et: 'Ava töölaud', en: 'Open the desk', ru: 'Открыть рабочий стол' }, lang) },
        lang,
      ),
    };
  }

  /**
   * The only way a holiday digest goes out: mail the dates, then remember each home's date in holidayNoticesSent,
   * so neither the schedule save nor the 07:00 run mails it again. onlyUnsent (the 07:00 run) keeps only the dates
   * she was not mailed yet, checked against a fresh provider doc because a schedule save may have mailed some since
   * the run cached her. A mail that did not go (Resend rejected it) is not remembered, so the next 07:00 run mails its
   * dates again, all but a date on that run's own day: syncSchedule looks from the day after the run.
   */
  async function sendHolidayDigest(provider, items, { onlyUnsent = false } = {}) {
    const ref = db.collection('providers').doc(provider.id);
    let current = provider;
    let fresh = items;
    if (onlyUnsent) {
      // A key for a future date is never removed, so nothing unsent against the cache means nothing unsent at all
      if (!core.unsentSkips(items, provider.holidayNoticesSent).length) return 0;
      const snap = await ref.get();
      // A provider who deleted her account during the run gets no mail with her former clients' names
      if (!snap.exists) return 0;
      current = { id: snap.id, ...snap.data() };
      fresh = core.unsentSkips(items, current.holidayNoticesSent);
    }
    if (!fresh.length) return 0;
    const sent = await sendEmail({ to: providerReplyTo(current) || current.email, ...providerDigestEmail({ provider: current, skipped: fresh }) });
    // Only an explicit false skips remembering: a sendEmail that reports nothing must not turn into a digest every morning
    if (sent === false) {
      console.error(`sendHolidayDigest: mail did not go for ${current.id}, its dates are not remembered`);
      return 0;
    }
    // Remembered only after the mail went. update, never set: a deleted provider doc must not come back holding only this
    // list. Nothing is sent inside, because a transaction may run more than once.
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      if (!doc.exists) return;
      tx.update(ref, { holidayNoticesSent: core.skipNoticesAfter(doc.data().holidayNoticesSent, fresh, todayTallinnStr()) });
    });
    return fresh.length;
  }

  // ============================================================
  // Notification dispatch
  // ============================================================

  async function deliverMailPush(order, mail) {
    if (!mail || !mail.push) return;
    try {
      await push.deliver(mail.push, {
        tokens: push.tokensFrom(order),
        subscriptions: push.subscriptionsFrom(order),
      });
    } catch (e) {
      console.error('notifyOrder: push failed', e && e.message);
    }
  }

  async function notifyOrder(order, mail, { replyTo } = {}) {
    const { subject, html } = mail || {};
    const lang = core.langOf(order);
    const subj = subject && typeof subject === 'object' ? core.pick(subject, lang) : subject;
    const body = html && typeof html === 'object' ? core.pick(html, lang) : html;
    const recipients = core.resolveRecipients(order);
    for (const r of recipients) {
      await sendEmail({ to: r.email, subject: brandSubject(order, subj), html: body, replyTo, from: brandFrom(order) });
    }
    await deliverMailPush(order, mail);
    return recipients.length;
  }

  /** Notify every notifying household contact plus the family member who submitted the request. */
  async function notifyRequest(order, request, mail, { replyTo } = {}) {
    const { subject, html } = mail || {};
    const lang = core.langOf(order);
    const subj = subject && typeof subject === 'object' ? core.pick(subject, lang) : subject;
    const body = html && typeof html === 'object' ? core.pick(html, lang) : html;
    const recipients = core.resolveRequestRecipients(order, request);
    for (const r of recipients) {
      await sendEmail({ to: r.email, subject: brandSubject(order, subj), html: body, replyTo, from: brandFrom(order) });
    }
    await deliverMailPush(order, mail);
    return recipients.length;
  }

  /** One customer-facing mail to the primary address, carrying the home's brand (sender name + subject prefix) */
  async function sendCustomerMail(order, mail, { replyTo, to } = {}) {
    const { subject, html } = mail || {};
    const email = to || primaryEmail(order);
    if (!core.isValidEmail(email)) return false;
    const lang = core.langOf(order);
    const subj = subject && typeof subject === 'object' ? core.pick(subject, lang) : subject;
    const body = html && typeof html === 'object' ? core.pick(html, lang) : html;
    await sendEmail({ to: email, subject: brandSubject(order, subj), html: body, replyTo, from: brandFrom(order) });
    await deliverMailPush(order, mail);
    return true;
  }

  async function loadProvider(providerId) {
    if (!providerId) return null;
    const doc = await db.collection('providers').doc(providerId).get();
    return doc.exists ? { id: doc.id, ...doc.data() } : null;
  }

  function providerReplyTo(provider) {
    const e = core.normalizeEmail(provider?.notifyEmail || provider?.email);
    return core.isValidEmail(e) ? e : undefined;
  }
  /** Request and visit mail is read in the portal; replies must not land in a partner inbox */
  const PORTAL_REPLY_TO = 'ei-vasta@sukoda.ee';

  async function sendVisitNotification(kind, { order, booking, provider, oldStart, reason }) {
    const lang = langOf(order);
    const p = provider || (booking.providerId ? await loadProvider(booking.providerId) : null);
    const mail = visitEmail({ kind, order, booking, provider: p, providerName: p?.name || '', lang, oldStart, reason });
    return notifyOrder(order, mail, { replyTo: PORTAL_REPLY_TO });
  }

  // ============================================================
  // Bookings (visits)
  // ============================================================

  function serializeBooking(id, b) {
    return {
      id,
      orderId: b.orderId || null,
      providerId: b.providerId || null,
      customerName: b.customerName || '',
      customerEmail: b.customerEmail || '',
      customerPhone: b.customerPhone || '',
      address: b.address || '',
      scheduledAt: tsToIso(b.scheduledAt),
      endTime: tsToIso(b.endTime),
      status: b.status,
      kind: b.kind || (b.serviceId ? 'extra' : 'regular'),
      serviceId: b.serviceId || null,
      serviceName: b.title || (b.serviceId ? core.serviceName(b.serviceId, 'et') : null),
      price: b.price || null,
      note: b.note || '',
      customerNote: b.customerNote || '',
      completedNote: b.completedNote || '',
      source: b.source || (b.calBookingUid ? 'cal' : (b.isManualEntry ? 'manual' : 'unknown')),
      hasCal: Boolean(b.calBookingUid),
      scheduleOccurrence: b.scheduleOccurrence || null,
      requestId: b.requestId || null,
      flowersOrdered: Boolean(b.flowerOrderSentAt),
      completedAt: tsToIso(b.completedAt),
      cancelReason: b.cancelReason || null,
      previousScheduledAt: tsToIso(b.previousScheduledAt),
      rescheduledBy: b.rescheduledBy || null,
      reminderSent: Boolean(b.reminderSent),
    };
  }

  async function findConflicts(providerId, start, end, excludeId) {
    if (!providerId) return [];
    const windowStart = new Date(start.getTime() - 12 * 3600000);
    const snap = await db.collection('bookings')
      .where('providerId', '==', providerId)
      .where('scheduledAt', '>=', Timestamp.fromDate(windowStart))
      .where('scheduledAt', '<', Timestamp.fromDate(end))
      .get();
    const out = [];
    for (const doc of snap.docs) {
      if (doc.id === excludeId) continue;
      const b = doc.data();
      if (!['scheduled', 'confirmed'].includes(b.status)) continue;
      const bs = toDate(b.scheduledAt);
      const be = toDate(b.endTime) || new Date(bs.getTime() + 2 * 3600000);
      if (core.overlaps(start, end, bs, be)) out.push(serializeBooking(doc.id, b));
    }
    return out;
  }

  /** Another provider already coming to this home in the same window. */
  async function findHomeConflicts(orderId, start, end, excludeId, providerId) {
    if (!orderId) return [];
    const windowStart = new Date(start.getTime() - 12 * 3600000);
    const snap = await db.collection('bookings')
      .where('orderId', '==', orderId)
      .where('scheduledAt', '>=', Timestamp.fromDate(windowStart))
      .where('scheduledAt', '<', Timestamp.fromDate(end))
      .get();
    const out = [];
    for (const doc of snap.docs) {
      if (doc.id === excludeId) continue;
      const b = doc.data();
      if (!['scheduled', 'confirmed'].includes(b.status)) continue;
      if (providerId && b.providerId === providerId) continue;
      const bs = toDate(b.scheduledAt);
      const be = toDate(b.endTime) || new Date(bs.getTime() + 2 * 3600000);
      if (!core.overlaps(start, end, bs, be)) continue;
      const row = serializeBooking(doc.id, b);
      const who = b.providerName || 'teine tegija';
      const what = row.serviceName || 'koristus';
      out.push({ ...row, label: `Selles kodus · ${who} · ${what}` });
    }
    return out;
  }

  async function slotConflicts(providerId, orderId, start, end, excludeId) {
    const own = (await findConflicts(providerId, start, end, excludeId)).map((c) => ({ ...c, label: `Sinu kalender · ${c.customerName}` }));
    const home = await findHomeConflicts(orderId, start, end, excludeId, providerId);
    return [...own, ...home];
  }

  function conflictError(conflicts) {
    const home = conflicts.some((c) => String(c.label || '').startsWith('Selles'));
    const own = conflicts.some((c) => String(c.label || '').startsWith('Sinu'));
    if (home && own) return 'See aeg kattub sinu kalendriga ja selle kodu teise visiidiga';
    if (home) return 'Sel ajal on selles kodus juba teine visiit';
    return 'Sul on samal ajal teine visiit';
  }

  function bookingBase(order, orderId, provider) {
    return {
      orderId,
      providerId: provider?.id || order.providerId || null,
      providerName: provider?.name || order.providerName || null,
      customerName: primaryName(order) || 'Klient',
      customerEmail: primaryEmail(order),
      customerPhone: order.type === 'gift' ? (order.recipient?.phone || order.customer?.phone || '') : (order.customer?.phone || ''),
      address: primaryAddress(order),
      size: order.size || 'medium',
    };
  }

  async function createVisit({ order, orderId, provider, start, durationMin, note, customerNote, source, serviceId, price, scheduleOccurrence, requestId, status = 'scheduled', title, included }) {
    const end = new Date(start.getTime() + durationMin * 60000);
    const data = {
      ...bookingBase(order, orderId, provider),
      scheduledAt: Timestamp.fromDate(start),
      endTime: Timestamp.fromDate(end),
      status,
      kind: serviceId ? 'extra' : 'regular',
      serviceId: serviceId || null,
      ...(title ? { title: String(title).slice(0, 60) } : {}),
      price: price || null,
      ...(included && !price ? { included: true } : {}),
      note: note || '',
      customerNote: customerNote || '',
      source,
      isManualEntry: true,
      reminderSent: false,
      scheduleOccurrence: scheduleOccurrence || null,
      requestId: requestId || null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (status === 'completed') data.completedAt = FieldValue.serverTimestamp();
    const ref = await db.collection('bookings').add(data);
    return { id: ref.id, ...data, scheduledAt: start, endTime: end };
  }

  // ============================================================
  // Recurring schedule sync
  // ============================================================

  /**
   * Ensure bookings exist for every schedule occurrence in the horizon.
   * Returns { created: [booking...], skipped: [{orderId, date, time, reason: 'holiday'|'taken', holiday?}] }.
   */
  async function syncSchedule({ orderId, order, provider }) {
    const schedule = order.schedule;
    if (!schedule || schedule.active === false) return { created: [], skipped: [] };
    if (order.status !== 'paid' || order.pausedAt) return { created: [], skipped: [] };

    const from = todayTallinnStr(1);
    const to = todayTallinnStr(SCHEDULE_HORIZON_DAYS);
    const occurrences = core.generateOccurrences(schedule, from, to);
    if (occurrences.length === 0) return { created: [], skipped: [] };

    // Only visits that can still block a date in from..to; the home's older history cannot (core.scheduleReadFrom).
    // No upper bound: a visit moved past `to` still holds the date it was generated for.
    const readFrom = new Date(tallinnLocalDateTimeToISOString(core.scheduleReadFrom(from, SCHEDULE_HORIZON_DAYS), '00:00'));
    const existingSnap = await db.collection('bookings')
      .where('orderId', '==', orderId)
      .where('scheduledAt', '>=', Timestamp.fromDate(readFrom))
      .get();
    const have = new Set();
    for (const d of existingSnap.docs) {
      const b = d.data();
      // A generated occurrence blocks its date even when cancelled by hand (e.g. customer away),
      // but not when it was superseded by a schedule change — those dates must be re-filled.
      if (b.scheduleOccurrence && !(b.status === 'cancelled' && b.scheduleSuperseded)) have.add(b.scheduleOccurrence);
      // Also treat any live visit on the same Tallinn date as covering the occurrence
      if (['scheduled', 'confirmed'].includes(b.status) && b.scheduledAt) have.add(tallinnDateStr(toDate(b.scheduledAt)));
    }

    const created = [];
    const skipped = [];
    for (const dateStr of occurrences) {
      if (have.has(dateStr)) continue;
      if (core.isDateAway(order.awayPeriods, dateStr)) continue; // household away — silently skip
      if (provider && core.isDateAway(provider.awayPeriods, dateStr)) continue; // provider is away — the visit was already moved
      const holiday = core.holidayName(dateStr);
      if (holiday) { skipped.push({ orderId, date: dateStr, time: schedule.time, reason: 'holiday', holiday }); continue; }
      const start = new Date(tallinnLocalDateTimeToISOString(dateStr, schedule.time));
      const durationMin = schedule.durationMin || core.SIZE_DEFAULT_DURATION[order.size] || 180;
      const end = new Date(start.getTime() + durationMin * 60000);
      if (provider?.id) {
        const busy = await findConflicts(provider.id, start, end);
        if (busy.length) { skipped.push({ orderId, date: dateStr, time: schedule.time, reason: 'taken' }); continue; }
      }
      const booking = await createVisit({
        order, orderId, provider, start,
        durationMin,
        serviceId: schedule.serviceId || null,
        note: schedule.note || '',
        price: schedule.price || null,
        source: 'schedule',
        scheduleOccurrence: dateStr,
      });
      created.push(booking);
    }
    return { created, skipped };
  }

  /**
   * Move a visit to a new start. Handles conflicts, Cal.com-linked visits,
   * reminder reset and customer notification. Returns { updated } or { error, status, ... }.
   */
  async function rescheduleVisit({ provider, ref, booking, order, start, durationMin, note, force, notify = true, by = 'provider' }) {
    if (!core.visitCanMove(booking)) return { error: 'Seda visiiti ei saa enam muuta', status: 400 };
    if (start < new Date()) return { error: 'Uus aeg on juba möödas. Vali aeg tulevikus.', status: 400 };
    const oldStart = toDate(booking.scheduledAt);
    const oldEnd = toDate(booking.endTime);
    const dur = Number.isInteger(Number(durationMin)) && Number(durationMin) >= 15
      ? Math.min(600, Number(durationMin))
      : (oldStart && oldEnd ? Math.round((oldEnd - oldStart) / 60000) : 180);
    const end = new Date(start.getTime() + dur * 60000);

    const conflicts = await slotConflicts(provider.id, booking.orderId, start, end, ref.id);
    if (conflicts.length && !force) return { error: conflictError(conflicts), code: 'CONFLICT', conflicts, status: 409 };

    // Cal.com-linked visits: move the Cal booking too so the operator calendar stays truthful
    let calUpdate = {};
    if (booking.calBookingUid) {
      try {
        await calService.cancelBooking(booking.calBookingUid, 'Rescheduled by provider');
        const slug = booking.eventTypeSlug || calService.EVENT_TYPE_SLUGS[booking.size] || 'koristus-90';
        const nb = await calService.createBooking(slug, start.toISOString(), {
          name: booking.customerName || primaryName(order) || 'Klient', email: booking.customerEmail || primaryEmail(order),
          phone: booking.customerPhone || '', address: booking.address || '',
        }, { source: 'sukoda-haldus', orderId: booking.orderId, bookingId: ref.id });
        calUpdate = { calBookingUid: nb?.uid || null, calBookingId: nb?.id || null };
      } catch (e) {
        console.error('Cal.com reschedule failed (continuing with Firestore only):', e);
        calUpdate = { calSyncError: String(e.message || e).slice(0, 300) };
      }
    }

    const reminderReset = start.getTime() - Date.now() > 48 * 3600000;
    await ref.update({
      scheduledAt: Timestamp.fromDate(start),
      endTime: Timestamp.fromDate(end),
      previousScheduledAt: booking.scheduledAt || null,
      rescheduledAt: FieldValue.serverTimestamp(),
      rescheduledBy: by,
      providerId: provider.id,
      providerName: provider.name || null,
      status: 'scheduled',
      heldForReschedule: false,
      cancelReason: FieldValue.delete(),
      cancelledAt: FieldValue.delete(),
      cancelledBy: FieldValue.delete(),
      ...(reminderReset ? { reminderSent: false } : {}),
      ...(note != null ? { note: str(note, 500) } : {}),
      ...calUpdate,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updated = { ...booking, scheduledAt: start, endTime: end, providerId: provider.id, providerName: provider.name || null, status: 'scheduled', heldForReschedule: false };
    if (notify) await sendVisitNotification('rescheduled', { order, booking: updated, provider, oldStart });
    return { updated };
  }

  /** The old visit stops being a visit. Returns true only when this call released it. */
  async function releaseVisitForNewTime(ref, booking) {
    if (!booking || !['scheduled', 'confirmed'].includes(booking.status)) return false;
    if (booking.calBookingUid) {
      try { await calService.cancelBooking(booking.calBookingUid, 'Resident asked for a new time'); }
      catch (e) { console.error('Cal.com release failed:', e); }
    }
    await ref.update({
      status: 'cancelled',
      heldForReschedule: true,
      cancelReason: 'Uus aeg on kinnitamisel',
      cancelledBy: 'client',
      cancelledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  }

  /** Requests opened before the old time was released: drop the visit once, and tell the cleaner once. */
  async function releaseOpenReschedules(reqSnap, order) {
    const pending = (reqSnap?.docs || []).filter((d) => {
      const r = d.data();
      return r.type === 'reschedule' && r.status === 'requested' && r.targetBookingId;
    });
    for (const d of pending) {
      const request = d.data();
      const ref = db.collection('bookings').doc(String(request.targetBookingId));
      const doc = await ref.get();
      if (!doc.exists) continue;
      const released = await releaseVisitForNewTime(ref, doc.data());
      if (!released) continue;
      const provider = await loadProvider(request.providerId);
      const to = providerReplyTo(provider) || NOTIFICATION_EMAIL;
      await sendEmail({ to, ...providerNewRequestEmail({ order, request }) });
    }
  }

  async function upcomingBookingsForOrder(orderId) {
    const snap = await db.collection('bookings')
      .where('orderId', '==', orderId)
      .where('scheduledAt', '>', Timestamp.fromDate(new Date()))
      .orderBy('scheduledAt', 'asc')
      .get();
    return snap.docs
      .filter((d) => ['scheduled', 'confirmed'].includes(d.data().status))
      .map((d) => ({ id: d.id, ...d.data() }));
  }

  // ============================================================
  // Away periods ("oleme eemal")
  // ============================================================

  /**
   * Save an away period: cancel live visits inside it (Cal-linked ones too), keep the
   * schedule from refilling those dates, tell the household and (if the customer did it) the provider.
   * `by` is 'customer' | 'provider'. Returns { period, cancelled } or { error, status }.
   */
  async function addAwayPeriod({ orderRef, order, input, provider, by }) {
    const s = core.sanitizeAwayPeriod(input, todayTallinnStr(0), order.awayPeriods);
    // { et, en, ru }: the desk's client card and the resident app both pick the reader's language
    if (s.error) return { error: s.error, status: 400 };
    const period = { ...s.period, createdBy: by, createdAt: Timestamp.fromDate(new Date()) };

    const upcoming = await upcomingBookingsForOrder(orderRef.id);
    const inPeriod = upcoming.filter((b) => { const d = tallinnDateStr(toDate(b.scheduledAt)); return period.from <= d && d <= period.to; });
    // Only the housekeeper's regular visits are cancelled. A separately agreed partner visit (a warranty call, the
    // handyman) stays: the household moves it itself, and its provider is not the one we notify here.
    const isOwnRegular = (b) => (b.kind || (b.serviceId ? 'extra' : 'regular')) !== 'extra' && (!b.providerId || !order.providerId || b.providerId === order.providerId);
    const inRange = inPeriod.filter(isOwnRegular);
    const kept = inPeriod.filter((b) => !isOwnRegular(b));
    for (const b of inRange) {
      if (b.calBookingUid) {
        try { await calService.cancelBooking(b.calBookingUid, 'Customer away'); } catch (e) { console.error('Cal.com cancel failed:', e); }
      }
      await db.collection('bookings').doc(b.id).update({
        status: 'cancelled', cancelReason: 'Klient eemal', cancelledBy: by, awayPeriodId: period.id,
        cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      if (b.requestId) {
        await db.collection('serviceRequests').doc(b.requestId).set({ status: 'cancelled', cancelReason: 'Klient eemal', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
    }

    const awayPeriods = [...(order.awayPeriods || []), period];
    await orderRef.update({ awayPeriods, updatedAt: FieldValue.serverTimestamp() });

    const lang = langOf(order);
    const providerName = provider?.name || order.providerName || null;
    await notifyOrder(order, awayCustomerEmail({ order, period, cancelled: inRange, providerName, lang, by }), { replyTo: providerReplyTo(provider) });
    if (by === 'customer' && provider) {
      await sendEmail({ to: providerReplyTo(provider) || provider.email, ...awayProviderEmail({ provider, order, period, cancelled: inRange }) });
    }
    return { period: serializeAwayPeriod(period), cancelled: inRange.map((b) => serializeBooking(b.id, b)), kept: kept.map((b) => serializeBooking(b.id, b)) };
  }

  /**
   * Remove an away period: restore the visits it cancelled (still in the future, not Cal-linked),
   * refill the schedule, notify household (+ provider if the customer did it).
   */
  async function removeAwayPeriod({ orderRef, order, periodId, provider, by }) {
    const period = (order.awayPeriods || []).find((p) => p.id === periodId);
    if (!period) return { error: 'Eemalolekut ei leitud', status: 404 };
    const awayPeriods = (order.awayPeriods || []).filter((p) => p.id !== periodId);
    await orderRef.update({ awayPeriods, updatedAt: FieldValue.serverTimestamp() });

    const snap = await db.collection('bookings').where('orderId', '==', orderRef.id).where('awayPeriodId', '==', periodId).get();
    const now = new Date();
    let restored = 0;
    for (const d of snap.docs) {
      const b = d.data();
      if (b.status !== 'cancelled') continue;
      if (b.calBookingUid || toDate(b.scheduledAt) <= now) {
        // Can't silently re-book Cal.com slots; let the schedule refill instead
        if (b.scheduleOccurrence) await d.ref.update({ scheduleSuperseded: true, updatedAt: FieldValue.serverTimestamp() });
        continue;
      }
      await d.ref.update({
        status: 'scheduled', cancelReason: FieldValue.delete(), cancelledBy: FieldValue.delete(), cancelledAt: FieldValue.delete(), awayPeriodId: FieldValue.delete(),
        reminderSent: false, updatedAt: FieldValue.serverTimestamp(),
      });
      restored += 1;
    }

    const fresh = { ...order, awayPeriods };
    let created = [];
    if (fresh.schedule?.active !== false && fresh.schedule) {
      const r = await syncSchedule({ orderId: orderRef.id, order: fresh, provider });
      created = r.created;
    }

    const lang = langOf(order);
    const providerName = provider?.name || order.providerName || null;
    const upcoming = await upcomingBookingsForOrder(orderRef.id);
    const tt = t(lang);
    const mail = upcoming.length
      ? (() => { const m = scheduleEmail({ order: fresh, bookings: upcoming, providerName, lang }); return { subject: tt.subjAwayRemoved, html: m.html.replace(escapeHtml(tt.scheduleTitle), escapeHtml(tt.awayRemovedTitle)).replace(escapeHtml(tt.scheduleIntro(providerName)), escapeHtml(tt.awayRemovedIntro(providerName))) }; })()
      : { subject: tt.subjAwayRemoved, html: wrap(H2(tt.awayRemovedTitle) + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(tt.awayRemovedIntro(providerName))}`) + portalBlock(lang), lang) };
    await notifyOrder(fresh, mail, { replyTo: providerReplyTo(provider) });
    if (by === 'customer' && provider) {
      await sendEmail({ to: providerReplyTo(provider) || provider.email, ...awayProviderEmail({ provider, order, period, removed: true }) });
    }
    return { restored, created: created.length, awayPeriods: awayPeriods.map(serializeAwayPeriod) };
  }

  function serializeAwayPeriod(p) {
    return { id: p.id, from: p.from, to: p.to, note: p.note || '', createdBy: p.createdBy || 'customer', createdAt: tsToIso(p.createdAt) };
  }

  /** Not-yet-ended periods, soonest first — the only ones worth showing */
  function liveAway(order) {
    return core.liveAwayPeriods(order.awayPeriods, todayTallinnStr(0)).map(serializeAwayPeriod);
  }

  function clockOf(date) {
    const p = tallinnParts(date);
    return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  }

  function providerAwayMail({ providerName, period, moves, lang }) {
    const L = core.langOf(lang);
    const who = escapeHtml(providerName || '');
    const range = `${escapeHtml(period.from)} – ${escapeHtml(period.to)}`;
    const lines = moves.map((m) => `${escapeHtml(m.from)} → ${escapeHtml(m.to)}${m.time ? ` ${escapeHtml(m.time)}` : ''}`).join('<br>');
    return {
      subject: core.pick({
        et: 'SUKODA | Visiidi aeg muutus',
        en: 'SUKODA | Your visit time changed',
        ru: 'SUKODA | Время визита изменилось',
      }, L),
      html: wrap(
        H2(core.pick({ et: 'Visiidi aeg muutus', en: 'Your visit time changed', ru: 'Время визита изменилось' }, L))
        + P(core.pick({
          et: `${who} on eemal ${range} ja sinu visiit lükkus edasi. Kui uus aeg ei sobi, muuda seda rakenduses.`,
          en: `${who} is away ${range}. Your visit moved to a later date. If the new time does not suit, change it in the app.`,
          ru: `${who} отсутствует ${range}. Ваш визит перенесён на более поздний срок. Если новое время не подходит, измените его в приложении.`,
        }, L))
        + P(lines),
        L,
      ),
    };
  }

  function noEntryMail({ providerName, whenLabel, lang }) {
    const L = core.langOf(lang);
    const who = escapeHtml(providerName || '');
    const when = escapeHtml(whenLabel || '');
    return {
      subject: core.pick({
        et: 'SUKODA | Ei saanud sisse',
        en: 'SUKODA | Could not get in',
        ru: 'SUKODA | Не удалось войти',
      }, L),
      html: wrap(
        H2(core.pick({ et: 'Ei saanud sisse', en: 'Could not get in', ru: 'Не удалось войти' }, L))
        + P(core.pick({
          et: `${who} ei pääsenud sinu koju sisse. Uus aeg on ${when}. Kui see ei sobi, muuda aega rakenduses.`,
          en: `${who} could not get into your home. The new time is ${when}. If it does not suit, change it in the app.`,
          ru: `${who} не смог(ла) попасть в дом. Новое время: ${when}. Если оно не подходит, измените его в приложении.`,
        }, L))
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение' }, L)}</a></div>`,
        L,
      ),
    };
  }

  /** Cristelle is away: live visits in the window move to the days after it. One mail per home. */
  async function applyProviderAway({ provider, input }) {
    const s = core.sanitizeAwayPeriod(input, todayTallinnStr(0), provider.awayPeriods);
    if (s.error) return { error: s.error, status: 400 };
    const period = { ...s.period, createdBy: 'provider', createdAt: Timestamp.fromDate(new Date()) };
    const from = new Date(tallinnLocalDateTimeToISOString(period.from, '00:00'));
    const to = new Date(new Date(tallinnLocalDateTimeToISOString(period.to, '23:59')).getTime() + 60000);
    const snap = await db.collection('bookings')
      .where('providerId', '==', provider.id)
      .where('scheduledAt', '>=', Timestamp.fromDate(from))
      .where('scheduledAt', '<', Timestamp.fromDate(to))
      .orderBy('scheduledAt', 'asc')
      .get();
    const visits = snap.docs.map((d) => {
      const b = d.data();
      const when = toDate(b.scheduledAt);
      return {
        id: d.id,
        orderId: b.orderId || '',
        status: b.status,
        date: when ? tallinnDateStr(when) : '',
        time: when ? clockOf(when) : '',
        ref: d.ref,
        booking: { id: d.id, ...b },
      };
    });
    const plan = core.postponeVisits(visits, period.from, period.to);
    const byId = new Map(visits.map((v) => [v.id, v]));
    const moved = [];
    for (const m of plan) {
      const row = byId.get(m.id);
      if (!row || !row.orderId) continue;
      const orderSnap = await db.collection('orders').doc(row.orderId).get();
      if (!orderSnap.exists) continue;
      const order = orderSnap.data();
      const start = new Date(tallinnLocalDateTimeToISOString(m.to, m.time || '10:00'));
      const result = await rescheduleVisit({
        provider, ref: row.ref, booking: row.booking, order, start, force: true, notify: false, by: 'provider',
      });
      if (result.error) continue;
      moved.push({ ...m, order });
    }
    await db.collection('providers').doc(provider.id).update({
      awayPeriods: [...(provider.awayPeriods || []), period],
      updatedAt: FieldValue.serverTimestamp(),
    });
    const byOrder = new Map();
    for (const m of moved) {
      if (!byOrder.has(m.orderId)) byOrder.set(m.orderId, []);
      byOrder.get(m.orderId).push(m);
    }
    for (const [orderId, list] of byOrder) {
      try {
        await notifyOrder(list[0].order, providerAwayMail({ providerName: provider.name, period, moves: list, lang: langOf(list[0].order) }), { replyTo: PORTAL_REPLY_TO });
      } catch (e) {
        console.error('provider away mail failed', orderId, e);
      }
    }
    return { body: { success: true, moved: moved.length, homes: byOrder.size }, status: 200 };
  }

  /** The door did not open. Offer the same time tomorrow. No charge. */
  async function markNoEntry({ provider, bookingId }) {
    const acc = await accessBooking(provider, bookingId);
    if (!acc) return { error: { et: 'Visiiti ei leitud.', en: 'Visit not found.', ru: 'Визит не найден.' }, status: 404 };
    const { ref, booking, order } = acc;
    if (!['scheduled', 'confirmed'].includes(booking.status)) {
      return { error: { et: 'Seda visiiti ei saa enam muuta.', en: 'This visit can no longer be changed.', ru: 'Этот визит уже нельзя изменить.' }, status: 400 };
    }
    const when = toDate(booking.scheduledAt);
    if (!when) return { error: { et: 'Vali uus aeg.', en: 'Pick a new time.', ru: 'Выберите новое время.' }, status: 400 };
    const time = clockOf(when);
    const nextDate = core.toDateStr(core.addDays(core.parseDateStr(tallinnDateStr(when)), 1));
    const start = new Date(tallinnLocalDateTimeToISOString(nextDate, time));
    const result = await rescheduleVisit({
      provider, ref, booking, order, start, force: true, notify: false, by: 'provider',
    });
    if (result.error) return { error: { et: 'Uut aega ei saanud salvestada. Proovi uuesti.', en: 'Could not save the new time. Try again.', ru: 'Не удалось сохранить новое время. Попробуйте снова.' }, status: result.status || 400 };
    await ref.update({ noEntryAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    let mailed = false;
    try {
      mailed = (await notifyOrder(order, noEntryMail({ providerName: provider.name, whenLabel: `${nextDate} ${time}`, lang: langOf(order) }), { replyTo: PORTAL_REPLY_TO })) > 0;
    } catch (e) {
      console.error('no entry mail failed', ref.id, e);
    }
    return { body: { success: true, mailed }, status: 200 };
  }

  // ============================================================
  // Provider auth
  // ============================================================

  async function authenticateProvider(req) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7);
    if (!token || token.length < 32) return null;
    const snap = await db.collection('providers').where('sessionTokenHash', '==', sha256(token)).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    const provider = doc.data();
    if (provider.status === 'disabled') return null;
    const exp = toDate(provider.sessionTokenExpiresAt);
    if (exp && exp < new Date()) return null;
    return { id: doc.id, ...provider };
  }

  async function issueProviderToken(providerRef) {
    const { raw, hash } = newToken();
    const exp = new Date();
    exp.setDate(exp.getDate() + TOKEN_DAYS);
    await providerRef.update({ sessionTokenHash: hash, sessionTokenExpiresAt: Timestamp.fromDate(exp) });
    return raw;
  }

  // The greeting names the cleaner as the one who invited, so only the cleaner's own home gets it.
  const invitedByCleaner = (order, role) => role === 'cleaning' && core.providerBroughtHome(order);
  async function issueClientToken(orderRef, days = TOKEN_DAYS, greet = false) {
    const { raw, hash } = newToken();
    const exp = new Date();
    exp.setDate(exp.getDate() + days);
    await orderRef.update({ sessionTokenHash: hash, sessionTokenExpiresAt: Timestamp.fromDate(exp) });
    // kutse=1: the resident app greets with "{cleaner} invited you" on this link (Kutse.html).
    return `${PORTAL_URL}?token=${raw}${greet ? '&kutse=1' : ''}`;
  }

  async function sendProviderMagicLink(providerDoc) {
    const raw = await issueProviderToken(providerDoc.ref);
    const url = `${HALDUS_URL}?token=${raw}`;
    await sendEmail({ to: providerDoc.data().email, ...providerMagicLinkEmail(url) });
    return url;
  }

  function serializeProvider(p) {
    const inviteCode = p.inviteCode || null;
    return {
      id: p.id,
      name: p.name || '',
      contactName: p.contactName || '',
      businessName: p.businessName || '',
      email: p.email || '',
      phone: p.phone || '',
      city: p.city || '',
      notifyEmail: p.notifyEmail || p.email || '',
      services: Array.isArray(p.services) && p.services.length ? p.services : ['cleaning'],
      availability: core.sanitizeAvailability(p.availability || {}),
      awayPeriods: liveAway(p),
      inviteCode,
      inviteUrl: inviteCode ? `${SITE}/lunasta?code=${encodeURIComponent(inviteCode)}` : null,
      invoicedMonths: p.invoicedMonths && typeof p.invoicedMonths === 'object' ? p.invoicedMonths : {},
      status: p.status || 'active',
      plan: core.effectivePlan(p),
      createdAt: tsToIso(p.createdAt),
      lastLoginAt: tsToIso(p.lastLoginAt),
    };
  }

  /** Whether this provider manages the home itself (the housekeeper, or the specialist who created this manual home). */
  function canManageHome(o, role, providerId) {
    if (role === 'cleaning') return true;
    if (!providerId || !o) return false;
    if (o.providerId === providerId) return true;
    return o.source === 'manual' && String(o.createdBy || '') === `provider:${providerId}`;
  }

  // ============================================================
  // Provider data access
  // ============================================================

  /** Plain-JSON schedule (Firestore Timestamp → ISO) */
  function serializeSchedule(s) {
    if (!s) return null;
    return { ...s, updatedAt: tsToIso(s.updatedAt) };
  }

  /** The partner's private notes on a home: per-provider map, falling back to the legacy shared field for the housekeeper */
  function providerNotesFor(o, providerId, role) {
    const by = o.providerNotesBy && typeof o.providerNotesBy === 'object' ? o.providerNotesBy : {};
    if (providerId && typeof by[providerId] === 'string') return by[providerId];
    return role === 'cleaning' ? (o.providerNotes || '') : '';
  }

  function serializeCustomer(id, o, role, providerId = null) {
    const cleaning = role === 'cleaning';
    const canEdit = canManageHome(o, role, providerId);
    const hp = o.homeProfile || null;
    return {
      id,
      role, // 'cleaning' | 'flowers' | 'warranty' | 'handyman' | 'childcare' | 'pets' | 'garden' ...
      canEditHome: canEdit,
      name: primaryName(o) || (o.customer?.name || ''),
      email: primaryEmail(o),
      phone: o.type === 'gift' ? (o.recipient?.phone || o.customer?.phone || '') : (o.customer?.phone || ''),
      address: primaryAddress(o),
      additionalInfo: o.customer?.additionalInfo || '',
      size: o.size || 'medium',
      package: o.package || null,
      type: o.type,
      source: o.source || 'stripe',
      status: o.status,
      subscriptionStatus: o.subscriptionStatus || null,
      pausedAt: tsToIso(o.pausedAt),
      contacts: Array.isArray(o.contacts) ? o.contacts : [],
      schedule: serializeSchedule(o.schedule),
      awayPeriods: liveAway(o),
      // Standing door code stays strictly with the home's cleaner; other roles only get per-visit request.access
      homeProfile: hp ? {
        access: cleaning ? (hp.access || '') : '', pets: hp.pets || '', allergies: hp.allergies || '',
        ...(cleaning ? { flowerPreference: hp.flowerPreference || '', linens: hp.linens || '', towels: hp.towels || '' } : {}),
        specialRequests: hp.specialRequests || '',
      } : null,
      providerNotes: providerNotesFor(o, providerId, role),
      // What this home's deal includes per category — the provider should never be surprised by “but it's included”
      terms: o.terms ? (cleaning ? o.terms : (o.terms[role] ? { [role]: o.terms[role] } : null)) : null,
      brand: o.brand?.name ? { name: o.brand.name, project: o.brand.project || '' } : null,
      floorPlan: /^https:\/\//.test(String(o.floorPlan || '')) ? String(o.floorPlan) : null,
      maintenance: canEdit ? serializeMaintenanceForProvider(o) : null,
      // Part of the partner's service standard: flowers ordered automatically before each visit
      flowers: cleaning || role === 'flowers'
        ? { auto: core.standingFlowers(o), leadDays: FLOWER_LEAD_DAYS.includes(o.flowers?.leadDays) ? o.flowers.leadDays : 2, floristId: o.floristId || null, budget: o.flowers?.budget || '', note: o.flowers?.note || '' }
        : null,
      lang: langOf(o),
      billing: o.billing || null,
      // The same rule as the resident's price label and the card charge: her own client, where "Hinnas sees" counts
      ownHome: core.providerBroughtHome(o),
      createdAt: tsToIso(o.createdAt),
      totalVisits: o.totalVisits || 0,
    };
  }

  /** Lower-cased contact e-mails, kept flat on the order so household members can log in (array-contains) */
  function contactEmailsOf(contacts) {
    return [...new Set((contacts || []).map((c) => core.normalizeEmail(c.email)).filter(Boolean))];
  }

  /** Florist for a home: set on the order, else the cleaning partner's default */
  function floristIdFor(order, provider) {
    return order?.floristId || provider?.defaultFloristId || null;
  }

  /** Every home where this provider holds a role; role = category (cleaning first, so the housekeeper's role wins). */
  async function loadProviderOrders(providerId) {
    const cats = Object.entries(core.SERVICE_CATEGORIES);
    const snaps = await Promise.all(cats.map(([, def]) => db.collection('orders').where(def.orderField, '==', providerId).get()));
    const map = new Map();
    cats.forEach(([cat], i) => {
      for (const d of snaps[i].docs) if (!map.has(d.id)) map.set(d.id, { doc: d, role: cat });
    });
    return [...map.values()];
  }

  /** Verify the provider may act on this order. Returns { ref, order, role } or null. */
  async function accessOrder(provider, orderId) {
    if (!orderId) return null;
    const ref = db.collection('orders').doc(String(orderId));
    const doc = await ref.get();
    if (!doc.exists) return null;
    const order = doc.data();
    for (const [cat, def] of Object.entries(core.SERVICE_CATEGORIES)) {
      if (order[def.orderField] === provider.id) return { ref, order, role: cat };
    }
    return null;
  }

  /**
   * accessOrder for the client card. A home the shop only supplies with standing flowers is not its client
   * (core.flowerSupplierOnly); a wish or visit it already holds there still goes through accessOrder.
   */
  async function accessClient(provider, orderId) {
    const acc = await accessOrder(provider, orderId);
    return acc && !core.flowerSupplierOnly(acc.order, provider.id) ? acc : null;
  }

  async function accessBooking(provider, bookingId) {
    if (!bookingId) return null;
    const ref = db.collection('bookings').doc(String(bookingId));
    const doc = await ref.get();
    if (!doc.exists) return null;
    const booking = doc.data();
    const acc = await accessOrder(provider, booking.orderId);
    if (!acc) return null;
    // Strictly the booking's own partner; legacy bookings without providerId belong to the housekeeper only
    if (booking.providerId ? booking.providerId !== provider.id : acc.role !== 'cleaning') return null;
    // NB: spread first — `ref` must be the booking ref, not the order ref from accessOrder
    return { ...acc, orderRef: acc.ref, ref, booking };
  }

  /** Display name for a request: catalogue service or the special "reschedule" type */
  function requestName(r, lang) {
    if (r.type === 'reschedule') return core.pick({ et: 'Aja muutmine', en: 'Reschedule visit', ru: 'Перенос визита' }, lang);
    if (r.ownService && r.ownService.name) return String(r.ownService.name);
    return core.serviceName(r.serviceId, lang);
  }

  /**
   * One wish, one visit. The specialist's "Kinnita" and the client's "Sobib" can arrive in the same
   * second; whoever claims the wish first places it. The claim lapses after a minute, so a call that
   * died half-way cannot lock the wish.
   */
  async function claimRequest(reqRef, { needProposal = false } = {}) {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists) return { state: 'gone' };
      const r = snap.data();
      if (r.status !== 'requested') return { state: 'answered', request: r };
      const held = toDate(r.placingAt);
      if (held && Date.now() - held.getTime() < 60000) return { state: 'busy', request: r };
      if (needProposal && core.proposalState(r, Date.now()) !== 'waiting-client') return { state: 'no-proposal', request: r };
      tx.update(reqRef, { placingAt: Timestamp.now() });
      return { state: 'ok', request: r };
    });
  }

  function releaseRequest(reqRef, patch = {}) {
    return reqRef.update({ placingAt: FieldValue.delete(), ...patch });
  }

  /** The slot a wish would take at `start` and what it collides with. `ownOk` leaves out the specialist's own calendar. */
  async function requestSlot({ provider, request, start, durationMin, ownOk = false }) {
    let dur;
    let excludeId;
    if (request.type === 'reschedule') {
      const target = await accessBooking(provider, request.targetBookingId);
      if (!target) return { error: 'Algset visiiti ei leitud. Visiit võib olla tühistatud.', status: 404 };
      const oldStart = toDate(target.booking.scheduledAt);
      const oldEnd = toDate(target.booking.endTime);
      dur = Number.isInteger(Number(durationMin)) && Number(durationMin) >= 15 ? Math.min(600, Number(durationMin)) : (oldStart && oldEnd ? Math.round((oldEnd - oldStart) / 60000) : 180);
      excludeId = target.ref.id;
    } else {
      const svc = core.getService(request.serviceId);
      dur = Math.max(15, Number.isInteger(Number(durationMin)) && Number(durationMin) >= 15 ? Math.min(600, Number(durationMin)) : (svc?.durationMin || 60));
    }
    const end = new Date(start.getTime() + dur * 60000);
    let conflicts = await slotConflicts(provider.id, request.orderId, start, end, excludeId);
    // An extra done together with the clean sits inside that clean on purpose
    if (request.timeWindow === 'with-visit') conflicts = conflicts.filter((c) => !(c.orderId === request.orderId && c.providerId === provider.id));
    if (ownOk) conflicts = conflicts.filter((c) => c.providerId !== provider.id);
    return { durationMin: dur, conflicts };
  }

  /**
   * Turn a claimed wish into a visit, or move the visit a reschedule wish points at. The specialist's
   * confirm and the client's accept both end here, so flowers added to a clean, a named own service
   * and the "together with the clean" exception cannot differ between the two.
   * `force` lets the specialist's own calendar overlap; another specialist's visit in the home never may
   * be overridden by the client.
   */
  async function placeRequest({ provider, order, reqRef, request, start, durationMin, price, message, note, force, by = 'provider', byName }) {
    const lang = langOf(order);
    const threadName = by === 'client' ? byName : provider.name;
    const threadText = message || (by === 'client'
      ? `${core.pick({ et: 'Aeg sobib', en: 'The time suits me', ru: 'Время подходит' }, lang)}: ${formatWhen(start, lang)}, ${formatTime(start)}`
      : `Aeg kinnitatud: ${formatDate(start, 'et')}, ${formatTime(start)}`);
    const said = by === 'provider' ? { providerMessage: message || '' } : {};
    const done = { proposal: FieldValue.delete(), placingAt: FieldValue.delete(), confirmedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };

    if (by === 'client') {
      const home = await requestSlot({ provider, request, start, durationMin, ownOk: force });
      if (home.error) return home;
      if (home.conflicts.length) return { error: conflictError(home.conflicts), code: 'CONFLICT', conflicts: home.conflicts, status: 409 };
    }

    // Reschedule request → move the existing visit instead of creating a new one
    if (request.type === 'reschedule') {
      const target = await accessBooking(provider, request.targetBookingId);
      if (!target) return { error: 'Algset visiiti ei leitud. Visiit võib olla tühistatud.', status: 404 };
      const result = await rescheduleVisit({ provider, ref: target.ref, booking: target.booking, order, start, durationMin, force: force || by === 'client', notify: true, by });
      if (result.error) return result;
      // The ask was "move my visit" — once moved it is done. The visit itself carries the new time; nothing stays open.
      await reqRef.update({ status: 'completed', bookingId: target.ref.id, scheduledAt: Timestamp.fromDate(start), ...said, completedAt: FieldValue.serverTimestamp(), ...done });
      try { await appendRequestMessage(reqRef, { by, name: threadName, text: threadText }); } catch (e) { console.error('confirm thread note failed', e); }
      return { booking: serializeBooking(target.ref.id, result.updated) };
    }

    const slot = await requestSlot({ provider, request, start, durationMin });
    if (by !== 'client' && slot.conflicts.length && !force) return { error: conflictError(slot.conflicts), code: 'CONFLICT', conflicts: slot.conflicts, status: 409 };

    const booking = await createVisit({
      order, orderId: request.orderId, provider, start, durationMin: slot.durationMin,
      note: note || '', customerNote: by === 'provider' ? (message || '') : '',
      source: 'request', serviceId: request.serviceId, price, requestId: reqRef.id,
      title: request.ownService?.name || '',
      included: core.visitIncluded(order, provider, request, price),
    });
    // Flowers added to this clean: their own line at the same start, so the amount the client chose
    // reaches the month summary and the two-day reminder; Tehtud on the clean closes it too.
    if (request.serviceId !== 'flowers' && Array.isArray(request.addons) && request.addons.includes('flowers') && request.flowerPrice) {
      try {
        await createVisit({
          order, orderId: request.orderId, provider, start, durationMin: 15,
          note: '', customerNote: '', source: 'request', serviceId: 'flowers', price: request.flowerPrice, requestId: reqRef.id,
        });
      } catch (e) { console.error('flowers line for the clean failed', reqRef.id, e); }
    }
    await reqRef.update({ status: 'confirmed', bookingId: booking.id, scheduledAt: Timestamp.fromDate(start), price, ...said, ...done });
    try { await appendRequestMessage(reqRef, { by, name: threadName, text: threadText }); } catch (e) { console.error('confirm thread note failed', e); }
    await sendVisitNotification('confirmed', { order, booking, provider });
    return { booking: serializeBooking(booking.id, booking) };
  }

  function serializeRequest(id, r) {
    return {
      id,
      type: r.type || 'service',
      orderId: r.orderId,
      providerId: r.providerId || null,
      customerName: r.customerName || '',
      customerEmail: r.customerEmail || '',
      customerPhone: r.customerPhone || '',
      address: r.address || '',
      serviceId: r.serviceId || null,
      serviceName: requestName(r, 'et'),
      serviceNameEn: requestName(r, 'en'),
      targetBookingId: r.targetBookingId || null,
      targetScheduledAt: tsToIso(r.targetScheduledAt),
      category: r.category,
      kind: r.type === 'reschedule' ? 'visit' : core.serviceKind(r.serviceId),
      preferredDate: r.preferredDate || null,
      preferredTime: core.parseClock(r.preferredTime) || null,
      timeWindow: r.timeWindow || null,
      note: r.note || '',
      addons: Array.isArray(r.addons) ? r.addons : [],
      rhythm: core.residentRhythm(r.rhythm),
      status: r.status,
      // For declined requests: 'not_covered' (issue reviewed, not under warranty) or 'new_time' (slot did not fit)
      outcome: r.outcome || null,
      // An offered time the client has not answered yet; null once it lapsed (core.proposalState)
      proposal: core.proposalState(r, Date.now()) === 'waiting-client' ? { date: r.proposal.date, time: r.proposal.time, startAt: r.proposal.startAt, price: r.proposal.price || '' } : null,
      price: r.price || null,
      flowerPrice: r.flowerPrice || null,
      ownService: r.ownService && r.ownService.name ? { id: String(r.ownService.id || ''), name: String(r.ownService.name) } : null,
      providerMessage: r.providerMessage || '',
      bookingId: r.bookingId || null,
      scheduledAt: tsToIso(r.scheduledAt),
      createdAt: tsToIso(r.createdAt),
      confirmedAt: tsToIso(r.confirmedAt),
      answeredAt: tsToIso(r.answeredAt),
      completedAt: tsToIso(r.completedAt),
      declinedAt: tsToIso(r.declinedAt),
      cancelledAt: tsToIso(r.cancelledAt),
      providerName: r.providerName || null,
      access: r.access || '',
      urgent: r.urgent === true,
      submittedBy: r.submittedBy && typeof r.submittedBy === 'object'
        ? { name: String(r.submittedBy.name || ''), email: String(r.submittedBy.email || '') }
        : null,
      // The conversation stays with the request — e-mail only notifies
      messages: (Array.isArray(r.messages) ? r.messages : []).map((m) => ({ id: m.id, by: m.by, name: m.name || '', text: m.text || '', at: tsToIso(m.at) || m.at || null })),
    };
  }

  /** Append one message to a request's thread; returns the stored message */
  async function appendRequestMessage(reqRef, { by, name, text }) {
    const msg = { id: core.randomId ? core.randomId() : Math.random().toString(36).slice(2, 10), by, name: String(name || '').slice(0, 120), text: String(text || '').trim().slice(0, 1500), at: new Date() };
    await reqRef.update({ messages: FieldValue.arrayUnion(msg), updatedAt: FieldValue.serverTimestamp() });
    return msg;
  }

  function requestMessageEmail({ toSide, order, request, requestId, fromName, text, lang }) {
    const svc = requestName(request, lang);
    const title = core.pick({ et: `Uus sõnum: ${svc}`, en: `New message: ${svc}`, ru: `Новое сообщение: ${svc}` }, lang);
    if (toSide === 'provider') {
      return {
        subject: `SUKODA | Sõnum: ${requestName(request, 'et')} — ${primaryName(order) || primaryEmail(order)}`,
        html: providerWrap('Klient kirjutas', `${escapeHtml(fromName || primaryName(order) || 'Klient')} kirjutas sulle teemal „${escapeHtml(requestName(request, 'et'))}“. Vasta töölaual, klient näeb vastust rakenduses.`,
          `<div style="background:#FFFFFF;padding:20px 24px;margin:16px 0;font-size:15px;line-height:1.6;color:#141312;border: 1px solid #E6E0D8;border-radius: 20px;">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`,
          { href: `${HALDUS_URL}?tab=requests`, label: 'Ava töölaud' }),
      };
    }
    const tt = t(lang);
    const who = fromName || core.pick({ et: 'Meeskond', en: 'The team', ru: 'Команда' }, lang);
    const wrote = core.pick({
      et: `${who} kirjutas sulle.`,
      en: `${who} wrote to you.`,
      ru: `${who} написал(а) вам.`,
    }, lang);
    const html = wrap(
      H2(title) + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(wrote)}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0 0 16px;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          <p style="margin:0;font-size:15px;line-height:1.6;color:#141312;">${escapeHtml(text).replace(/\n/g, '<br>')}</p>
        </div>`
      + P(core.pick({ et: 'Sellele kirjale ei saa vastata. Kirjuta rakenduses.', en: 'You cannot reply to this e-mail. Write in the app.', ru: 'На это письмо нельзя ответить. Напишите в приложении.' }, lang), 'font-size:13px;color:#5F5A54;')
      + portalBlock(lang, requestUrl(requestId)),
      lang,
      brandOf(order),
    );
    return {
      subject: core.pick({ et: `SUKODA | Sõnum: ${svc}`, en: `SUKODA | Message: ${svc}`, ru: `SUKODA | Сообщение: ${svc}` }, lang),
      html,
      push: push.message({ type: 'request_status', lang, title, body: wrote, url: requestUrl(requestId) }),
    };
  }

  // ============================================================
  // /api/haldus/** — provider portal API
  // ============================================================

  // ============================================================
  // Provider billing — plans on the desk, Stripe subscription behind them
  // ============================================================

  /** The homes a provider serves as their own clients: the list on the desk and the plan's home count. */
  function ownClients(orders, providerId) {
    return orders.filter(({ doc }) => !core.flowerSupplierOnly(doc.data(), providerId));
  }

  function activeHomeCount(orders) {
    return orders.filter(({ doc }) => ['paid', 'cancelling'].includes(doc.data().status)).length;
  }

  function billingView(provider, homes, inStore = false) {
    const plan = core.effectivePlan(provider);
    const limit = core.planLimit(plan);
    return {
      plan,
      planName: core.PROVIDER_PLANS[plan].name,
      // Decision 13 of docs/plaanid/2026-12-02-500-koduhoidjat.md: the desk shows the name in its own language
      planNames: core.PROVIDER_PLANS[plan].names,
      // A free month from a colleague invite: the last day it counts
      grantUntil: core.grantUntil(provider),
      homes,
      limit: limit === Infinity ? null : limit,
      status: provider.planStatus || null,
      periodEnd: tsToIso(provider.planPeriodEnd),
      cancelAtPeriodEnd: !!provider.planCancelAtPeriodEnd,
      hasSubscription: !!provider.planSubscriptionId && core.PLAN_ACTIVE_STATUSES.includes(provider.planStatus),
      // Store apps never see prices or a buy button (core.storeApp); the plan itself is bought on the web
      purchase: !inStore,
      plans: inStore ? [] : core.planCards(),
    };
  }

  async function ensureStripeCustomer(provider) {
    if (provider.stripeCustomerId) return provider.stripeCustomerId;
    const customer = await getStripe().customers.create({
      email: provider.email, name: provider.businessName || provider.name,
      metadata: { providerId: provider.id, kind: 'provider' },
    });
    await db.collection('providers').doc(provider.id).update({ stripeCustomerId: customer.id });
    return customer.id;
  }

  /** Price by lookup key; created on first use so the catalogue in code is the source of truth */
  async function ensurePlanPrice(planId) {
    const plan = core.PROVIDER_PLANS[planId];
    if (!plan || !plan.lookupKey) throw new Error('Not a paid plan');
    const stripe = getStripe();
    const found = await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 });
    if (found.data[0]) return found.data[0];
    const product = await stripe.products.create({ name: `SUKODA Töölaud · ${plan.name}`, description: plan.blurb.et, metadata: { kind: 'provider_plan', plan: plan.id } });
    return stripe.prices.create({
      product: product.id, currency: 'eur', unit_amount: plan.price * 100, recurring: { interval: 'month' },
      lookup_key: plan.lookupKey, transfer_lookup_key: true, metadata: { plan: plan.id },
    });
  }

  function subscriptionPlanId(sub) {
    const key = sub?.items?.data?.[0]?.price?.lookup_key;
    return core.planByLookupKey(key)?.id || sub?.metadata?.plan || 'free';
  }

  function subscriptionFields(sub) {
    return {
      planSubscriptionId: sub.id,
      planStatus: sub.status,
      planPeriodEnd: sub.current_period_end ? Timestamp.fromMillis(sub.current_period_end * 1000) : null,
      planCancelAtPeriodEnd: !!sub.cancel_at_period_end,
    };
  }

  function planActivatedEmail({ provider, plan }) {
    const p = core.PROVIDER_PLANS[plan];
    return {
      subject: `SUKODA | Pakett ${p.name} on aktiivne`,
      html: wrap(
        H2(`Pakett ${p.name}`)
        + P(`Tere, ${escapeHtml(greetName(provider))}. Sinu töölaual on nüüd pakett <strong style="color:#141312;font-weight:normal;">${p.name}</strong>: ${p.price} € kuus, ${p.homes ? `kuni ${p.homes} kodu` : 'piiramatult kodusid'}. Arve saadame iga kuu e-postiga. Paketi saad töölaual igal ajal lõpetada, siis kehtib see kuu lõpuni.`)
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=account" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">Ava töölaud</a></div>`,
        'et',
      ),
    };
  }

  function planEndedEmail({ provider }) {
    return {
      subject: 'SUKODA | Töölaud on nüüd tasuta paketis',
      html: wrap(
        H2('Tasuta pakett')
        + P(`Tere, ${escapeHtml(greetName(provider))}. Sinu tasuline pakett lõppes ja töölaud on nüüd tasuta paketis: kuni ${core.PROVIDER_PLANS.free.homes} kodu. Kliendid, ajad ja andmed jäävad alles. Uue kodu saad lisada, kui kodusid on alla ${core.PROVIDER_PLANS.free.homes} või kui valid uuesti tasulise paketi.`)
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=account" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">Ava töölaud</a></div>`,
        'et',
      ),
    };
  }

  function planInvoiceEmail({ provider, invoice }) {
    const amount = (invoice.amount_paid / 100).toFixed(2).replace('.', ',');
    return {
      subject: `SUKODA | Arve ${invoice.number || ''} · ${amount} €`,
      html: wrap(
        H2('Arve tasutud')
        + P(`Tere, ${escapeHtml(greetName(provider))}. Töölaua kuumakse ${amount} € on tasutud.`)
        + `<div style="margin:32px 0;">${invoice.invoice_pdf ? `<a href="${invoice.invoice_pdf}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">Laadi arve alla (PDF)</a>` : ''}${invoice.hosted_invoice_url ? `<p style="margin:16px 0 0 0;"><a href="${invoice.hosted_invoice_url}" style="color:#5F5A54;font-size:13px;">Vaata arvet veebis</a></p>` : ''}</div>`,
        'et',
      ),
    };
  }

  async function providerBySubscription(sub) {
    if (sub?.metadata?.providerId) {
      const d = await db.collection('providers').doc(sub.metadata.providerId).get();
      if (d.exists) return { id: d.id, ...d.data() };
    }
    const snap = await db.collection('providers').where('planSubscriptionId', '==', sub.id).limit(1).get();
    return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
  }

  const billing = {
    /** Stripe Checkout finished: the plan is live from this moment */
    async onCheckoutComplete(session) {
      const providerId = session.metadata?.providerId;
      if (!providerId) return;
      const ref = db.collection('providers').doc(providerId);
      const doc = await ref.get();
      if (!doc.exists) return;
      const sub = await getStripe().subscriptions.retrieve(session.subscription);
      const plan = subscriptionPlanId(sub) === 'free' ? (session.metadata.plan || 'pro') : subscriptionPlanId(sub);
      await ref.update({ plan, stripeCustomerId: session.customer, ...subscriptionFields(sub), updatedAt: FieldValue.serverTimestamp() });
      const provider = { id: doc.id, ...doc.data() };
      try { await sendEmail({ to: providerReplyTo(provider) || provider.email, ...planActivatedEmail({ provider, plan }) }); } catch (e) { console.error('plan mail failed', e); }
    },
    /** Any change on the subscription (renewal, cancel scheduled, payment failed, deleted) */
    async onSubscriptionUpdate(sub) {
      const provider = await providerBySubscription(sub);
      if (!provider) return;
      const ref = db.collection('providers').doc(provider.id);
      // The row follows one subscription: news about another one (a duplicate renewing or ending) changes nothing
      if (provider.planSubscriptionId && provider.planSubscriptionId !== sub.id && (core.PLAN_ACTIVE_STATUSES.includes(provider.planStatus) || core.subscriptionEnded(sub))) return;
      if (core.subscriptionEndsPlan(provider, sub)) {
        // A provider who still has another live plan subscription at Stripe (bought twice before 3.12.2026) keeps the
        // plan and follows that one: no Free, no „plan ended“ mail while a subscription still bills
        if (provider.stripeCustomerId) {
          const other = core.livePlanSubscription(((await getStripe().subscriptions.list({ customer: provider.stripeCustomerId, status: 'all', limit: 20 })).data || []).filter((s) => s.id !== sub.id));
          if (other) { await ref.update({ plan: subscriptionPlanId(other), ...subscriptionFields(other), updatedAt: FieldValue.serverTimestamp() }); return; }
        }
        await ref.update({ plan: 'free', planStatus: sub.status, planCancelAtPeriodEnd: false, planSubscriptionId: null, updatedAt: FieldValue.serverTimestamp() });
        if (core.PLAN_ACTIVE_STATUSES.includes(provider.planStatus)) {
          try { await sendEmail({ to: providerReplyTo(provider) || provider.email, ...planEndedEmail({ provider }) }); } catch (e) { console.error('plan ended mail failed', e); }
        }
        return;
      }
      await ref.update({ plan: subscriptionPlanId(sub), ...subscriptionFields(sub), updatedAt: FieldValue.serverTimestamp() });
    },
    /** Monthly invoice paid: the provider gets the PDF for bookkeeping */
    async onInvoicePaid(invoice) {
      if (!invoice.subscription) return false;
      const snap = await db.collection('providers').where('planSubscriptionId', '==', invoice.subscription).limit(1).get();
      if (snap.empty) return false;
      const provider = { id: snap.docs[0].id, ...snap.docs[0].data() };
      try { await sendEmail({ to: providerReplyTo(provider) || provider.email, ...planInvoiceEmail({ provider, invoice }) }); } catch (e) { console.error('invoice mail failed', e); }
      return true;
    },
  };

  // ============================================================
  // Creating a home under a provider — shared by the desk (POST /customers)
  // and the invitation-card flow (/api/lunasta/redeem)
  // ============================================================

  /** Validation / business error with an HTTP status; handlers turn it into a response */
  class HomeError extends Error {
    constructor(status, body) {
      super(typeof body.error === 'string' ? body.error : (body.error?.et || 'Home error'));
      this.status = status;
      this.body = body;
    }
  }

  /**
   * Create a provider-billed home (order) exactly like the desk does: validate, guard duplicates,
   * write the order, send the welcome mail with a portal link, sync the schedule (if any) and tell the
   * operator. `enforcePlanCap: false` skips the plan limit (an invitation card is the provider's own invite).
   * Throws HomeError for expected failures.
   */
  async function createHome({ provider, input, createdBy, sendWelcome = true, enforcePlanCap = true, source = 'manual', extraFields = {}, operatorSubject, operatorIntro, inStore = false }) {
    const b = input || {};
    const name = str(b.name, 200);
    const email = core.normalizeEmail(b.email);
    const phone = str(b.phone, 40);
    const address = str(b.address, 500);
    const size = core.ORDER_SIZES.includes(b.size) ? b.size : 'medium';
    const lang = core.langOf({ lang: b.lang });
    if (!name) throw new HomeError(400, { error: 'Nimi on kohustuslik' });
    if (!core.isValidEmail(email)) throw new HomeError(400, { error: 'E-posti aadress ei ole õige' });
    if (!address) throw new HomeError(400, { error: 'Aadress on kohustuslik' });

    // Plan cap: stated up front, enforced here, nowhere else
    if (enforcePlanCap) {
      const plan = core.effectivePlan(provider);
      const limit = core.planLimit(plan);
      const homes = activeHomeCount(ownClients(await loadProviderOrders(provider.id), provider.id));
      if (homes >= limit) {
        throw new HomeError(402, { ...core.planCapMessage(core.PROVIDER_PLANS[plan].name, limit, inStore), plan, limit, homes });
      }
    }

    const contactsRes = core.sanitizeContacts(b.contacts);
    if (contactsRes.error) throw new HomeError(400, { error: contactsRes.error });
    const contacts = contactsRes.contacts.filter((c) => c.email !== email);

    const role = core.primaryTrade(provider);
    const catDef = core.SERVICE_CATEGORIES[role] || core.SERVICE_CATEGORIES.cleaning;
    const orderField = catDef.orderField;
    const nameField = catDef.nameField;
    const defaultServiceId = role === 'cleaning'
      ? null
      : (core.SERVICE_CATALOGUE.find((s) => s.category === role && (s.kind || 'visit') === 'visit')?.id || null);

    let schedule = null;
    let oneOffStart = null;
    if (b.schedule && b.schedule.frequency && b.schedule.frequency !== 'none' && b.schedule.frequency !== 'once') {
      const s = core.sanitizeSchedule(b.schedule);
      if (s.error) throw new HomeError(400, { error: s.error });
      schedule = {
        ...s.schedule,
        providerId: provider.id,
        ...(defaultServiceId ? { serviceId: defaultServiceId } : {}),
      };
    } else if (b.oneOffVisit && b.oneOffVisit.date && b.oneOffVisit.time) {
      if (!core.parseDateStr(b.oneOffVisit.date)) throw new HomeError(400, { error: 'Kuupäev ei ole õige' });
      try {
        oneOffStart = new Date(tallinnLocalDateTimeToISOString(b.oneOffVisit.date, b.oneOffVisit.time));
      } catch {
        throw new HomeError(400, { error: 'Kuupäev või kellaaeg ei ole õige' });
      }
      if (Number.isNaN(oneOffStart.getTime())) throw new HomeError(400, { error: 'Kuupäev või kellaaeg ei ole õige' });
    }

    // Duplicate guard: same email already active somewhere
    const dupSnap = await db.collection('orders')
      .where('customer.email', '==', email)
      .where('status', 'in', ['paid', 'cancelling'])
      .limit(3)
      .get();
    const mine = dupSnap.docs.find((d) => d.data()[orderField] === provider.id || d.data().providerId === provider.id);
    if (mine) throw new HomeError(409, { error: 'See klient on juba sinu nimekirjas', code: 'ALREADY_MINE', orderId: mine.id });
    if (!dupSnap.empty && !b.force) {
      throw new HomeError(409, {
        error: 'Selle e-posti aadressiga kodu on SUKODA-s juba olemas. Kui see on kindlasti uus klient, salvesta uuesti ja kinnita.',
        code: 'EXISTING_ORDER',
      });
    }

    const now = new Date();
    const orderData = {
      type: 'subscription',
      source,
      billing: 'provider',
      status: 'paid',
      subscriptionStatus: 'active',
      package: schedule ? (core.FREQUENCY_TO_PACKAGE[schedule.frequency] || 'custom') : 'custom',
      size,
      lang,
      customer: { name, email, phone, address, additionalInfo: str(b.additionalInfo, 1000) },
      contacts, contactEmails: contactEmailsOf(contacts),
      providerId: role === 'cleaning' ? provider.id : null,
      providerName: role === 'cleaning' ? (provider.name || '') : '',
      [orderField]: provider.id,
      [nameField]: provider.name || '',
      providerNotes: str(b.providerNotes, 1000),
      schedule,
      homeProfile: b.homeProfile && typeof b.homeProfile === 'object' ? {
        access: str(b.homeProfile.access, 500), pets: str(b.homeProfile.pets, 300), allergies: str(b.homeProfile.allergies, 300),
        flowerPreference: str(b.homeProfile.flowerPreference, 300), linens: str(b.homeProfile.linens, 300), towels: str(b.homeProfile.towels, 300),
        specialRequests: str(b.homeProfile.specialRequests, 500), updatedAt: Timestamp.fromDate(now),
      } : null,
      totalVisits: 0,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      createdBy,
      ownerKind: (String(createdBy).startsWith('provider:') || String(createdBy).startsWith('invite:') ? 'provider-invited' : 'sukoda'),
      createdAt: Timestamp.fromDate(now),
      paidAt: Timestamp.fromDate(now), // manual orders: "started at" — required by portal magic-link ordering
      updatedAt: Timestamp.fromDate(now),
      ...extraFields,
    };
    const ref = await db.collection('orders').add(orderData);
    const orderId = ref.id;

    // Schedule or single visit first so the welcome can name the first visit.
    let created = [];
    let skipped = [];
    let oneOffBooking = null;
    if (schedule) {
      const r = await syncSchedule({ orderId, order: orderData, provider });
      created = r.created; skipped = r.skipped;
    } else if (oneOffStart) {
      const oneOffCompleted = oneOffStart < now;
      const durationMin = core.SIZE_DEFAULT_DURATION[size] || 180;
      oneOffBooking = await createVisit({
        order: orderData,
        orderId,
        provider,
        start: oneOffStart,
        durationMin,
        serviceId: defaultServiceId,
        price: str(b.oneOffVisit?.price, 60) || null,
        source: 'provider',
        status: oneOffCompleted ? 'completed' : 'scheduled',
      });
      if (oneOffCompleted) {
        await ref.update({ totalVisits: 1, lastVisitAt: Timestamp.fromDate(oneOffStart), updatedAt: FieldValue.serverTimestamp() });
      }
      created = [oneOffBooking];
    }

    let welcomeSent = false;
    let portalUrl = null;
    if (sendWelcome) {
      try {
        portalUrl = await issueClientToken(ref, TOKEN_DAYS, invitedByCleaner(orderData, role));
        const first = created.find((v) => v.status !== 'completed');
        const firstWhen = first
          ? `${formatWhen(first.scheduledAt, lang)}, ${formatTime(first.scheduledAt)}`
          : '';
        await sendEmail({ to: email, ...welcomeEmail({ order: orderData, providerName: provider.name, portalUrl, lang, role, firstWhen }), replyTo: providerReplyTo(provider) });
        welcomeSent = true;
      } catch (e) {
        console.error('Welcome email failed (non-fatal):', e);
      }
    }

    if (schedule && created.length) {
      await notifyOrder(orderData, scheduleEmail({ order: orderData, bookings: created, providerName: provider.name, lang }), { replyTo: PORTAL_REPLY_TO });
    } else if (oneOffBooking && oneOffBooking.status === 'scheduled') {
      try {
        await sendVisitNotification('confirmed', { order: orderData, booking: oneOffBooking, provider });
      } catch (e) {
        console.error('One-off visit invite failed (non-fatal):', e);
      }
    }

    // Keep the operator informed
    await sendEmail({
      to: NOTIFICATION_EMAIL,
      subject: operatorSubject || `SUKODA | Teenusepakkuja lisas kliendi: ${name}`,
      html: `<p>${operatorIntro || `${escapeHtml(provider.name)} (${escapeHtml(provider.email)}) lisas haldusesse uue kliendi.`}</p><p><strong>${escapeHtml(name)}</strong> · ${escapeHtml(email)} · ${escapeHtml(address)}</p><p>Graafik: ${schedule ? `${schedule.frequency}, ${schedule.time}` : 'puudub'} · Loodud visiite: ${created.length}</p><p>Tellimus: ${orderId}</p>`,
    });

    if (provider.referredBy && !provider.referralRewardedAt) {
      try { await rewardColleagueInvite(provider.id); } catch (e) { console.error('Colleague invite reward failed (non-fatal):', provider.id, e); }
    }

    return { ref, orderId, orderData, role, created, skipped, welcomeSent, portalUrl };
  }

  // ============================================================
  // Invitation cards (kutsekaardid) — the printed physical cards, re-purposed:
  // the operator assigns codes to a provider; a homeowner enters the code at
  // /lunasta and lands under that provider. Card docs live in `orders`
  // (physicalCard: true, giftCode) as written by generatePhysicalGiftCards.
  // ============================================================

  const MAX_CARDS_PER_ASSIGN = 100;

  /** Upper-case, 0→O / 1→I like the old gift flow; price prefix (SK219-) keeps its digits */
  function normalizeCardCode(raw) {
    const code = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    const m = code.match(/^(SK\d+-)([\S]+)$/);
    if (m) return m[1] + m[2].replace(/0/g, 'O').replace(/1/g, 'I');
    return code.replace(/0/g, 'O').replace(/1/g, 'I');
  }

  function isPhysicalCard(o) {
    return !!(o && o.type === 'gift' && (o.physicalCard === true || o.kind === 'invite'));
  }

  /** 'used' | 'assigned' | 'free' for a physical card doc */
  function cardState(o) {
    if (o.usedAt || o.giftRedeemed) return 'used';
    if (o.assignedProviderId) return 'assigned';
    return 'free';
  }

  function serializeCard(id, o) {
    const state = cardState(o);
    return {
      id,
      code: o.giftCode,
      status: state === 'used' ? 'used' : 'free',
      assignedProviderId: o.assignedProviderId || null,
      assignedAt: tsToIso(o.assignedAt),
      usedAt: tsToIso(o.usedAt),
      usedOrderId: o.usedOrderId || null,
      usedByName: o.usedByName || '',
    };
  }

  async function findCardByCode(code) {
    if (!code) return null;
    const snap = await db.collection('orders').where('giftCode', '==', code).limit(1).get();
    if (snap.empty) return null;
    return { ref: snap.docs[0].ref, id: snap.docs[0].id, card: snap.docs[0].data() };
  }

  /** All printed cards; small collection (a few hundred at most), filtered in code */
  async function loadPhysicalCards() {
    const snap = await db.collection('orders').where('physicalCard', '==', true).get();
    return snap.docs.map((d) => ({ id: d.id, ref: d.ref, card: d.data() }));
  }

  async function loadProviderCards(providerId) {
    const snap = await db.collection('orders').where('assignedProviderId', '==', providerId).get();
    return snap.docs
      .filter((d) => isPhysicalCard(d.data()))
      .map((d) => serializeCard(d.id, d.data()))
      .sort((a, b) => (a.status === b.status ? (a.code < b.code ? -1 : 1) : a.status === 'free' ? -1 : 1));
  }

  /** Assign printed cards to a provider — by pasted codes and/or "N free cards". Returns { assigned, errors } */
  async function assignCards({ provider, codes = [], count = 0 }) {
    const assigned = [];
    const errors = [];
    const batch = db.batch();
    const stamp = { assignedProviderId: provider.id, assignedProviderName: provider.name || '', assignedAt: Timestamp.fromDate(new Date()), kind: 'invite', updatedAt: FieldValue.serverTimestamp() };
    const seen = new Set();

    for (const raw of codes.slice(0, MAX_CARDS_PER_ASSIGN)) {
      const code = normalizeCardCode(raw);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const found = await findCardByCode(code);
      if (!found || !isPhysicalCard(found.card)) { errors.push({ code, error: 'Koodi ei leitud' }); continue; }
      const state = cardState(found.card);
      if (state === 'used') { errors.push({ code, error: 'Kaart on juba kasutatud' }); continue; }
      if (state === 'assigned') { errors.push({ code, error: found.card.assignedProviderId === provider.id ? 'Kaart on juba sinu nimel' : `Kaart on juba partneril ${found.card.assignedProviderName || 'teine partner'}` }); continue; }
      batch.update(found.ref, stamp);
      assigned.push(code);
    }

    const n = Math.min(Math.max(parseInt(count, 10) || 0, 0), MAX_CARDS_PER_ASSIGN);
    if (n > 0) {
      const free = (await loadPhysicalCards()).filter((c) => cardState(c.card) === 'free' && !seen.has(c.card.giftCode)).sort((a, b) => (a.card.giftCode < b.card.giftCode ? -1 : 1));
      if (free.length < n) errors.push({ code: '', error: `Vabu kaarte on ainult ${free.length}` });
      for (const c of free.slice(0, n)) { batch.update(c.ref, stamp); assigned.push(c.card.giftCode); }
    }

    if (assigned.length) await batch.commit();
    return { assigned, errors };
  }

  async function findProviderByInviteCode(code) {
    if (!code) return null;
    const snap = await db.collection('providers').where('inviteCode', '==', code).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { id: doc.id, ...doc.data() };
  }

  /** One free month to one desk: Stripe credit when it pays, otherwise Standard for 30 days (core.referralReward). */
  async function giveFreeMonth(providerId, colleagueId) {
    const ref = db.collection('providers').doc(providerId);
    const snap = await ref.get();
    if (!snap.exists) return;
    const reward = core.referralReward(snap.data());
    if (reward.kind === 'credit') {
      await getStripe().customers.createBalanceTransaction(snap.data().stripeCustomerId, {
        amount: -reward.cents, currency: 'eur', description: 'SUKODA: kuu tasuta, kolleegi kutse',
      }, { idempotencyKey: `colleague-${colleagueId}-${providerId}` });
    } else {
      await ref.update({ planGrant: reward.planGrant, updatedAt: FieldValue.serverTimestamp() });
    }
  }

  /** The invited desk added its first client: mark it once in a transaction, then a free month to both sides. */
  async function rewardColleagueInvite(providerId) {
    const ref = db.collection('providers').doc(providerId);
    const inviterId = await db.runTransaction(async (tx) => {
      const p = (await tx.get(ref)).data();
      if (!p?.referredBy || p.referralRewardedAt) return null;
      tx.update(ref, { referralRewardedAt: FieldValue.serverTimestamp() });
      return p.referredBy;
    });
    if (!inviterId) return;
    for (const id of [providerId, inviterId]) {
      try { await giveFreeMonth(id, providerId); } catch (e) { console.error('Free month failed', id, e); }
    }
  }

  async function ensureProviderInviteCode(provider) {
    if (!provider || !provider.id) return null;
    if (provider.inviteCode) return provider.inviteCode;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const code = core.providerInviteCode(crypto.randomBytes(8));
      if (!code) continue;
      const existing = await findProviderByInviteCode(code);
      if (existing) continue;
      await db.collection('providers').doc(provider.id).update({ inviteCode: code, updatedAt: FieldValue.serverTimestamp() });
      provider.inviteCode = code;
      return code;
    }
    return null;
  }

  /** Public view of a code for /lunasta — supports both reusable digital provider invite codes and legacy cards */
  async function validateCard(code) {
    const found = await findCardByCode(code);
    if (!found) {
      const provider = await findProviderByInviteCode(code);
      if (!provider || provider.status === 'disabled') return { state: 'notfound' };
      const role = core.primaryTrade(provider);
      const pub = {
        firstName: provider.contactName || firstName(provider.name) || provider.name || '',
        name: provider.name || '',
        businessName: provider.businessName || '',
        role,
      };
      const plan = core.effectivePlan(provider);
      const limit = core.planLimit(plan);
      if (limit !== Infinity) {
        const homes = activeHomeCount(ownClients(await loadProviderOrders(provider.id), provider.id));
        if (homes >= limit) return { state: 'provider_full', provider: pub };
      }
      return {
        state: 'invite',
        reusable: true,
        role,
        provider: pub,
        providerDoc: provider,
      };
    }
    const { card } = found;
    if (!isPhysicalCard(card)) {
      if (card.giftRedeemed) return { state: 'used' };
      return { state: 'legacy' };
    }
    const st = cardState(card);
    if (st === 'used') return { state: 'used' };
    if (st === 'free') return { state: 'unassigned' };
    const provider = await loadProvider(card.assignedProviderId);
    if (!provider || provider.status === 'disabled') return { state: 'unassigned' };
    const role = core.primaryTrade(provider);
    return {
      state: 'invite',
      reusable: false,
      role,
      provider: { firstName: provider.contactName || firstName(provider.name) || provider.name || '', name: provider.name || '', businessName: provider.businessName || '', role },
      found, providerDoc: provider,
    };
  }

  function inviteProviderEmail({ provider, order }) {
    const name = primaryName(order) || primaryEmail(order);
    return {
      subject: `SUKODA | Uus kodu kutsekaardiga: ${name}`,
      html: providerWrap('Uus kodu kutsekaardiga',
        `Tere, ${escapeHtml(greetName(provider))}. ${escapeHtml(name)} sisestas sinu kutsekaardi koodi. Kodu on nüüd sinu töölaual ja klient sai rakenduse lingi. Lisa töölaual graafik, siis saab klient oma ajad kohe kätte.`,
        `<div style="background:#FFFFFF;padding:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL('Kodu')}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(name)}</p>
          ${ROW('Aadress', escapeHtml(primaryAddress(order) || '-'))}
          ${ROW('Kontakt', `${escapeHtml(primaryEmail(order))}${order.customer?.phone ? ' · ' + escapeHtml(order.customer.phone) : ''}`)}
          ${ROW('Kutsekaart', escapeHtml(order.inviteCode || ''))}
        </div>`,
        { href: `${HALDUS_URL}?tab=customers`, label: 'Ava töölaud ja lisa graafik' }),
    };
  }

  const lunastaHandlers = {
    'POST /api/lunasta/validate': async (req, res) => {
      const code = normalizeCardCode(req.body?.code);
      if (!code) return res.status(400).json({ state: 'notfound', error: 'Sisesta kood' });
      const v = await validateCard(code);
      res.status(200).json({ state: v.state, code, provider: v.provider || null });
    },

    'POST /api/lunasta/redeem': async (req, res) => {
      if (!checkRateLimit(req, res, 'lunasta-redeem', 10, 600000)) return;
      const b = req.body || {};
      const code = normalizeCardCode(b.code);
      if (!code) return res.status(400).json({ state: 'notfound', error: 'Sisesta kood' });
      if (b.consent !== true) return res.status(400).json({ error: 'Nõustu tingimustega, et jätkata' });
      const v = await validateCard(code);
      if (v.state !== 'invite') return res.status(409).json({ state: v.state, error: 'Seda kutset ei saa praegu kasutada' });
      const provider = v.providerDoc;
      const role = core.primaryTrade(provider);
      const catDef = core.SERVICE_CATEGORIES[role] || core.SERVICE_CATEGORIES.cleaning;
      const orderField = catDef.orderField;
      const nameField = catDef.nameField;

      // Cheap checks before touching anything
      if (!str(b.name, 200)) return res.status(400).json({ error: 'Nimi on kohustuslik' });
      if (!core.isValidEmail(core.normalizeEmail(b.email))) return res.status(400).json({ error: 'E-posti aadress ei ole õige' });
      if (!str(b.address, 500)) return res.status(400).json({ error: 'Aadress on kohustuslik' });

      // Household: one optional second contact ("kes veel saab teavitusi")
      const contacts = [];
      if (b.contact2 && (b.contact2.email || b.contact2.name)) {
        contacts.push({ name: str(b.contact2.name, 120), email: core.normalizeEmail(b.contact2.email), notify: true });
      }
      const contactsCheck = core.sanitizeContacts(contacts);
      if (contactsCheck.error) return res.status(400).json({ error: 'Teise kontakti e-posti aadress ei ole õige' });

      // Already a home with this provider → no duplicate, point to the portal instead
      const email = core.normalizeEmail(b.email);
      const dup = await db.collection('orders').where('customer.email', '==', email).where('status', 'in', ['paid', 'cancelling']).limit(3).get();
      if (dup.docs.some((d) => d.data()[orderField] === provider.id || d.data().providerId === provider.id)) {
        return res.status(409).json({ state: 'already', error: 'Selle e-posti aadressiga on kodu selle spetsialisti juures juba olemas. Sisene rakendusse sama aadressiga.', code: 'ALREADY_MINE' });
      }

      // Reusable digital invite link: if the household already has a home in SUKODA and this role slot is free,
      // attach this specialist directly to the existing home so all services live under one roof.
      if (v.reusable) {
        const attachable = dup.docs.find((d) => (d.data().type || 'subscription') === 'subscription' && !d.data()[orderField]);
        if (attachable) {
          const plan = core.effectivePlan(provider);
          const limit = core.planLimit(plan);
          if (limit !== Infinity) {
            const homes = activeHomeCount(ownClients(await loadProviderOrders(provider.id), provider.id));
            if (homes >= limit) return res.status(409).json({ state: 'provider_full', provider: v.provider });
          }
          await attachable.ref.update({
            [orderField]: provider.id,
            [nameField]: provider.name || '',
            updatedAt: FieldValue.serverTimestamp(),
          });
          const mergedOrder = { ...attachable.data(), [orderField]: provider.id, [nameField]: provider.name || '' };
          let welcomeSent = false;
          try {
            const portalUrl = await issueClientToken(attachable.ref, TOKEN_DAYS, invitedByCleaner(mergedOrder, role));
            await sendEmail({ to: email, ...welcomeEmail({ order: mergedOrder, providerName: provider.name, portalUrl, lang: core.langOf({ lang: b.lang || mergedOrder.lang }), role }), replyTo: providerReplyTo(provider) });
            welcomeSent = true;
          } catch (e) { console.error('Attach welcome mail failed:', e); }
          try {
            await sendEmail({ to: providerReplyTo(provider) || provider.email, ...inviteProviderEmail({ provider, order: { ...mergedOrder, inviteCode: code } }) });
          } catch (e) { console.error('Attach provider mail failed:', e); }
          return res.status(200).json({ state: 'done', success: true, attached: true, provider: v.provider, welcomeSent, email });
        }

        let home;
        try {
          home = await createHome({
            provider,
            input: { name: b.name, email: b.email, phone: b.phone, address: b.address, size: b.size, lang: b.lang, contacts, force: true },
            createdBy: `provider:${provider.id}`,
            enforcePlanCap: true,
            extraFields: { inviteCode: code },
            operatorSubject: `SUKODA | Kutselingiga liitus kodu: ${str(b.name, 200)}`,
            operatorIntro: `${escapeHtml(provider.name)} (${escapeHtml(provider.email)}) — kutselink ${escapeHtml(code)} avas uue kodu.`,
          });
        } catch (e) {
          if (e instanceof HomeError) {
            if (e.status === 402) return res.status(409).json({ state: 'provider_full', provider: v.provider });
            if (e.status === 409) return res.status(409).json({ state: 'already', error: 'Selle e-posti aadressiga on kodu juba olemas. Sisene rakendusse sama aadressiga.', code: e.body.code });
            return res.status(e.status).json(e.body);
          }
          throw e;
        }
        try {
          await sendEmail({ to: providerReplyTo(provider) || provider.email, ...inviteProviderEmail({ provider, order: home.orderData }) });
        } catch (e) { console.error('Invite provider mail failed (non-fatal):', e); }
        return res.status(200).json({ state: 'done', success: true, provider: v.provider, welcomeSent: home.welcomeSent, email: home.orderData.customer.email });
      }

      const cardRef = v.found.ref;
      // Claim the legacy card first so two people cannot use the same code at once
      const claimedAt = Timestamp.fromDate(new Date());
      try {
        await db.runTransaction(async (tx) => {
          const fresh = await tx.get(cardRef);
          const c = fresh.data();
          if (!c || c.usedAt || c.giftRedeemed || c.assignedProviderId !== provider.id) throw new HomeError(409, { state: 'used', error: 'See kaart on juba kasutatud' });
          tx.update(cardRef, { usedAt: claimedAt, usedByEmail: core.normalizeEmail(b.email), updatedAt: FieldValue.serverTimestamp() });
        });
      } catch (e) {
        if (e instanceof HomeError) return res.status(e.status).json(e.body);
        throw e;
      }

      let home;
      try {
        home = await createHome({
          provider,
          input: { name: b.name, email: b.email, phone: b.phone, address: b.address, size: b.size, lang: b.lang, contacts, force: true },
          createdBy: `invite:${v.found.id}`,
          enforcePlanCap: false,
          extraFields: {
            inviteCardId: v.found.id,
            inviteCode: code,
            ...(v.found.card.buildingId ? { buildingId: v.found.card.buildingId } : {}),
            ...(v.found.card.handover ? { handover: v.found.card.handover } : {}),
            ...(Array.isArray(v.found.card.buildingDocuments) && v.found.card.buildingDocuments.length ? { buildingDocuments: v.found.card.buildingDocuments } : {}),
            ...(v.found.card.sponsor ? { sponsor: v.found.card.sponsor } : {}),
          },
          operatorSubject: `SUKODA | Kutsekaardiga liitus kodu: ${str(b.name, 200)}`,
          operatorIntro: `${escapeHtml(provider.name)} (${escapeHtml(provider.email)}) — kutsekaart ${escapeHtml(code)} lunastati veebis.`,
        });
      } catch (e) {
        // Release the card again — nothing was created
        await cardRef.update({ usedAt: FieldValue.delete(), usedByEmail: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }).catch(() => {});
        if (e instanceof HomeError) {
          if (e.status === 409) return res.status(409).json({ state: 'already', error: 'Selle e-posti aadressiga on kodu selle koduhoidja juures juba olemas. Sisene rakendusse sama aadressiga.', code: e.body.code });
          return res.status(e.status).json(e.body);
        }
        throw e;
      }

      await cardRef.update({ usedOrderId: home.orderId, usedByName: home.orderData.customer.name, updatedAt: FieldValue.serverTimestamp() });
      try {
        await sendEmail({ to: providerReplyTo(provider) || provider.email, ...inviteProviderEmail({ provider, order: home.orderData }) });
      } catch (e) {
        console.error('Invite provider mail failed (non-fatal):', e);
      }

      res.status(200).json({
        state: 'done',
        success: true,
        provider: v.provider,
        welcomeSent: home.welcomeSent,
        email: home.orderData.customer.email,
      });
    },
  };

  /**
   * Housekeeper rows whose deadline has arrived move forward.
   * Due means nextDueAt is on or before the visit day. Both dates are YYYY-MM-DD in Tallinn.
   * The next deadline is that visit day plus the row's interval in months
   * (core.completeMaintenanceItem). Household rows, and rows that are not due yet, stay put.
   * The returned list is what gets written, so the notice can use the new nextDueAt.
   */
  function advanceDueRhythm(order, { visitDate, today, role }) {
    const items = Array.isArray(order?.maintenance) ? order.maintenance.map((it) => ({ ...it })) : [];
    if (role !== 'cleaning' || !items.length) return { items, advanced: [], changed: false };
    const advanced = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || it.doneBy !== 'provider') continue;
      if (!it.nextDueAt || it.nextDueAt > visitDate) continue;
      if (!core.MAINTENANCE_INTERVALS.includes(Number(it.intervalMonths))) continue;
      const r = core.completeMaintenanceItem(it, visitDate, today);
      if (r.error || !r.item) continue;
      items[i] = { ...r.item, lastDoneBy: 'provider' };
      advanced.push(items[i]);
    }
    return { items, advanced, changed: advanced.length > 0 };
  }

  /**
   * Mark one visit done. Idempotent. Rolls due rhythm in the same transaction as the visit,
   * then notifies from the written rows (new nextDueAt), not the order we read at the start.
   * Does not touch access codes and does not add a recipient.
   */
  async function markVisitDone({ provider, visitId, note }) {
    const acc = await accessBooking(provider, visitId);
    if (!acc) return { status: 404, body: { error: { et: 'Visiiti ei leitud', en: 'Visit not found', ru: 'Визит не найден' } } };
    const { ref, orderRef, role } = acc;
    const today = todayTallinnStr();
    let outcome;
    try {
      outcome = await db.runTransaction(async (tx) => {
        const bDoc = await tx.get(ref);
        if (!bDoc.exists) return { missing: true };
        const booking = bDoc.data();
        if (booking.providerId ? booking.providerId !== provider.id : role !== 'cleaning') return { missing: true };
        if (booking.status === 'completed') return { already: true };
        if (booking.status === 'cancelled') return { cancelled: true };
        if (!['scheduled', 'confirmed'].includes(booking.status)) return { blocked: true };
        const start = toDate(booking.scheduledAt);
        const visitDate = start ? tallinnDateStr(start) : today;
        if (visitDate > today) return { future: true };
        const oDoc = await tx.get(orderRef);
        const order = oDoc.exists ? oDoc.data() : acc.order;
        const rhythm = advanceDueRhythm(order, { visitDate, today, role });
        const patch = {
          status: 'completed',
          completedAt: FieldValue.serverTimestamp(),
          completedBy: 'provider',
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (note) patch.completedNote = note;
        tx.update(ref, patch);
        const orderPatch = {
          totalVisits: FieldValue.increment(1),
          lastVisitAt: booking.scheduledAt || FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (rhythm.changed) {
          orderPatch.maintenance = rhythm.items;
          orderPatch.maintenanceNextDue = core.maintenanceNextDue(rhythm.items);
        }
        tx.update(orderRef, orderPatch);
        const freshOrder = rhythm.changed
          ? { ...order, maintenance: rhythm.items, maintenanceNextDue: core.maintenanceNextDue(rhythm.items) }
          : order;
        return { booking, freshOrder, rhythm };
      });
    } catch (e) {
      console.error('visit done failed:', visitId, e);
      return { status: 500, body: { error: { et: 'Visiiti ei õnnestunud tehtuks märkida. Proovi uuesti.', en: 'Could not mark the visit done. Try again.', ru: 'Не удалось отметить визит выполненным. Попробуйте снова.' } } };
    }
    if (outcome.missing) return { status: 404, body: { error: { et: 'Visiiti ei leitud', en: 'Visit not found', ru: 'Визит не найден' } } };
    if (outcome.already) return { status: 200, body: { success: true, already: true, rhythm: [] } };
    if (outcome.cancelled) return { status: 400, body: { error: { et: 'Tühistatud visiiti ei saa tehtuks märkida.', en: 'A cancelled visit cannot be marked done.', ru: 'Отменённый визит нельзя отметить выполненным.' } } };
    if (outcome.future) return { status: 400, body: { error: { et: 'Tulevast visiiti ei saa veel tehtuks märkida.', en: 'A future visit cannot be marked done yet.', ru: 'Будущий визит ещё нельзя отметить выполненным.' } } };
    if (outcome.blocked) return { status: 400, body: { error: { et: 'Seda visiiti ei saa tehtuks märkida.', en: 'This visit cannot be marked done.', ru: 'Этот визит нельзя отметить выполненным.' } } };

    const { booking, freshOrder, rhythm } = outcome;
    // Extras booked onto this clean ride along (the desk shows them on the same card): that day's flowers
    // (the cleaner buys them, the client settles with her) and any extra at the same start, e.g. windows.
    // One Tehtud closes them too, so their amounts reach her month summary. No second notice to the client.
    if (booking.kind !== 'extra' && booking.orderId) {
      try {
        const start = toDate(booking.scheduledAt);
        const day = tallinnDateStr(start);
        const sameHome = await db.collection('bookings').where('orderId', '==', booking.orderId).get();
        for (const doc of sameHome.docs) {
          const f = doc.data();
          if (doc.id === ref.id || f.kind !== 'extra' || f.providerId !== booking.providerId || !['scheduled', 'confirmed'].includes(f.status)) continue;
          const fStart = toDate(f.scheduledAt);
          if (!fStart || tallinnDateStr(fStart) !== day) continue;
          if (f.serviceId !== 'flowers' && fStart.getTime() !== start.getTime()) continue;
          await doc.ref.update({ status: 'completed', completedAt: FieldValue.serverTimestamp(), completedBy: 'provider', updatedAt: FieldValue.serverTimestamp() });
        }
      } catch (e) {
        console.error('extras done with the visit failed', ref.id, e);
      }
    }
    const lang = langOf(freshOrder);
    const advanced = rhythm.advanced || [];
    let notified = false;
    try {
      notified = await sendVisitDoneNotice({ order: freshOrder, booking, provider, note, advanced, lang });
    } catch (e) {
      console.error('visit done notice failed', ref.id, e);
    }
    return {
      status: 200,
      body: {
        success: true,
        notified,
        rhythm: advanced.map((it) => ({ id: it.id, name: core.maintenanceName(it, lang), nextDueAt: it.nextDueAt })),
      },
    };
  }

  /**
   * One notice to the resident, built from the rows just written (new nextDueAt).
   * A visit that came from a request keeps the old primary-address mail.
   * Any other visit uses the same recipient list as a confirmed visit.
   * Never includes an entrance code.
   */
  async function sendVisitDoneNotice({ order, booking, provider, note, advanced, lang }) {
    const rhythmText = rhythmPlain(advanced, lang);
    const clientNote = [note, rhythmText].filter(Boolean).join('\n');
    const doneWord = core.pick({ et: 'Tehtud.', en: 'Done.', ru: 'Сделано.' }, lang);
    if (booking.requestId) {
      const reqRef = db.collection('serviceRequests').doc(docId(booking.requestId));
      const reqDoc = await reqRef.get();
      await reqRef.set({ status: 'completed', completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      try {
        await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text: note ? `${doneWord} ${note}` : doneWord });
      } catch (e) { console.error('visit done thread failed', booking.requestId, e); }
      if (reqDoc.exists) {
        return (await notifyRequest(order, reqDoc.data(), requestCompletedEmail({
          order, request: reqDoc.data(), requestId: reqRef.id, providerName: provider.name, note: clientNote, lang,
        }), { replyTo: PORTAL_REPLY_TO })) > 0;
      }
    }
    const n = await notifyOrder(order, visitDoneEmail({ order, provider, note, items: advanced, lang }), { replyTo: PORTAL_REPLY_TO });
    return n > 0;
  }

  function providerSignupAccessEmail({ code, url, lang }) {
    const L = core.langOf(lang);
    const subject = core.pick({
      et: 'SUKODA Töölaud | Sinu sisenemiskood',
      en: 'SUKODA Desk | Your sign-in code',
      ru: 'SUKODA Рабочий стол | Ваш код для входа',
    }, L);
    const intro = core.pick({
      et: 'Sisesta see kood töölaual või vajuta nuppu. Kood kehtib 10 minutit.',
      en: 'Enter this code on the desk or press the button. The code is valid for 10 minutes.',
      ru: 'Введите этот код на рабочем столе или нажмите кнопку. Код действует 10 минут.',
    }, L);
    const btn = core.pick({ et: 'Ava töölaud', en: 'Open the desk', ru: 'Открыть рабочий стол' }, L);
    return {
      subject,
      html: wrap(
        ui.CODE(code)
        + P(intro)
        + `<div style="margin-top:24px;"><a href="${url}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${btn}</a></div>`,
        L,
      ),
    };
  }

  /**
   * When an authenticated homeowner invited a specialist (`partnerInvites` with `verifiedOwner: true`),
   * verifying that e-mail automatically connects the specialist to the inviting home.
   */
  async function claimPartnerInvites(providerDoc) {
    if (!providerDoc) return 0;
    const p = providerDoc.data ? providerDoc.data() : providerDoc;
    const providerId = providerDoc.id || p.id;
    const email = core.normalizeEmail(p.email);
    if (!providerId || !email) return 0;
    try {
      const snap = await db.collection('partnerInvites').where('partnerEmail', '==', email).limit(10).get();
      if (snap.empty) return 0;
      let claimed = 0;
      for (const invDoc of snap.docs) {
        const inv = invDoc.data();
        if (inv.claimedAt || !inv.verifiedOwner || !inv.orderId) continue;
        const role = core.SERVICE_CATEGORIES[inv.role] ? inv.role : core.primaryTrade(p);
        const catDef = core.SERVICE_CATEGORIES[role];
        if (!catDef) continue;
        const orderRef = db.collection('orders').doc(String(inv.orderId));
        const orderSnap = await orderRef.get();
        if (!orderSnap.exists) {
          await invDoc.ref.update({ claimedAt: FieldValue.serverTimestamp() });
          continue;
        }
        const order = orderSnap.data();
        if (!order[catDef.orderField] && ['paid', 'cancelling'].includes(order.status)) {
          await orderRef.update({
            [catDef.orderField]: providerId,
            [catDef.nameField]: p.name || '',
            [`connectedProviders.${role}`]: { providerId, at: FieldValue.serverTimestamp(), via: 'invite' },
            updatedAt: FieldValue.serverTimestamp(),
          });
          claimed += 1;
        }
        await invDoc.ref.update({ claimedAt: FieldValue.serverTimestamp(), providerId });
      }
      return claimed;
    } catch (e) {
      console.error('claimPartnerInvites failed', providerId, e && e.message);
      return 0;
    }
  }

  function loginCodeEmail(code, lang) {
    const L = core.langOf(lang);
    const subject = core.pick({
      et: 'SUKODA | Sinu sisenemiskood',
      en: 'SUKODA | Your sign-in code',
      ru: 'SUKODA | Код для входа',
    }, L);
    const intro = core.pick({
      et: 'Sisesta see kood rakendusse. Kood kehtib 10 minutit.',
      en: 'Enter this code in the app. The code is valid for 10 minutes.',
      ru: 'Введите этот код в приложении. Код действует 10 минут.',
    }, L);
    return { subject, html: wrap(ui.CODE(code) + P(intro), L) };
  }

  /** Same doors as the magic link: a paid home first, otherwise an active desk. Unknown e-mail is not an account. */
  async function findLoginTarget(email) {
    const byEmail = await db.collection('orders')
      .where('customer.email', '==', email)
      .where('status', 'in', ['paid', 'cancelling'])
      .limit(10)
      .get();
    const paidAtMs = (d) => {
      const v = d.data().paidAt;
      if (!v) return 0;
      if (typeof v.toMillis === 'function') return v.toMillis();
      const dt = toDate(v);
      return dt ? dt.getTime() : 0;
    };
    let orderDoc = byEmail.docs
      .filter((d) => (d.data().type || 'subscription') === 'subscription')
      .sort((a, b) => paidAtMs(b) - paidAtMs(a))[0] || null;
    let member = false;
    if (!orderDoc) {
      const giftSnap = await db.collection('orders')
        .where('recipient.email', '==', email)
        .where('type', '==', 'gift')
        .where('giftRedeemed', '==', true)
        .limit(1)
        .get();
      if (!giftSnap.empty) orderDoc = giftSnap.docs[0];
    }
    if (!orderDoc) {
      const memberSnap = await db.collection('orders').where('contactEmails', 'array-contains', email).limit(5).get();
      orderDoc = memberSnap.docs.find((d) => ['paid', 'cancelling'].includes(d.data().status)) || null;
      member = !!orderDoc;
    }
    if (orderDoc) return { audience: 'home', member, orderDoc, lang: core.langOf(orderDoc.data()) };
    const provSnap = await db.collection('providers').where('email', '==', email).limit(1).get();
    if (!provSnap.empty && provSnap.docs[0].data().status !== 'disabled') {
      const doc = provSnap.docs[0];
      return { audience: 'desk', providerDoc: doc, lang: core.langOf(doc.data()) };
    }
    return null;
  }

  async function issueLoginSession(target, email) {
    const exp = Timestamp.fromDate(core.sessionExpiresAt(new Date()));
    if (target.audience === 'desk') {
      return { token: await issueProviderToken(target.providerDoc.ref), desk: true };
    }
    const { raw, hash } = newToken();
    if (target.member) {
      const order = target.orderDoc.data();
      const contact = (order.contacts || []).find((c) => core.normalizeEmail(c.email) === email);
      await db.collection('portalSessions').doc(hash).set({
        orderId: target.orderDoc.id,
        email,
        name: contact?.name || '',
        expiresAt: exp,
        createdAt: FieldValue.serverTimestamp(),
      });
    } else {
      await target.orderDoc.ref.update({ sessionTokenHash: hash, sessionTokenExpiresAt: exp });
    }
    return { token: raw, desk: false };
  }

  // ============================================================
  // Account deletion: an e-mail code, then the person and their data go at once
  // ============================================================

  function deleteCodeEmail(code, lang) {
    const L = core.langOf(lang);
    const subject = core.pick({
      et: 'SUKODA | Konto kustutamise kood',
      en: 'SUKODA | Code to delete your account',
      ru: 'SUKODA | Код для удаления аккаунта',
    }, L);
    const intro = core.pick({
      et: 'Sisesta see kood rakendusse, et konto lõplikult kustutada. Kood kehtib 10 minutit. Kui sa kustutamist ei palunud, ära tee midagi: konto jääb alles.',
      en: 'Enter this code in the app to delete the account for good. The code is valid for 10 minutes. If you did not ask for this, do nothing: the account stays.',
      ru: 'Введите этот код в приложении, чтобы окончательно удалить аккаунт. Код действует 10 минут. Если вы не просили об удалении, ничего не делайте: аккаунт останется.',
    }, L);
    return { subject, html: wrap(ui.CODE(code) + P(intro), L) };
  }

  /** To each household a deleted specialist served: what changed and what to do next. */
  function providerLeftEmail({ order, provider, lang }) {
    const L = core.langOf(lang);
    const name = String(provider?.name || '').trim() || core.pick({ et: 'Sinu spetsialist', en: 'Your specialist', ru: 'Ваш специалист' }, L);
    const subject = core.pick({
      et: `SUKODA | ${name} ei käi enam sinu kodus`,
      en: `SUKODA | ${name} no longer looks after your home`,
      ru: `SUKODA | ${name} больше не обслуживает ваш дом`,
    }, L);
    const body = core.pick({
      et: `${escapeHtml(name)} sulges oma SUKODA konto. Tulevased visiidid on tühistatud. Kodu, dokumendid ja hooldus on alles. Uue inimese saad kutsuda rakenduses.`,
      en: `${escapeHtml(name)} closed their SUKODA account. Upcoming visits are cancelled. The home, the documents and the upkeep are still there. Open the app to invite someone new.`,
      ru: `${escapeHtml(name)} закрыл(а) свой аккаунт SUKODA. Предстоящие визиты отменены. Дом, документы и уход за домом сохранены. Откройте приложение, чтобы пригласить нового специалиста.`,
    }, L);
    const button = core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение' }, L);
    return {
      subject,
      html: wrap(
        H2(escapeHtml(core.pick({ et: 'Visiidid on tühistatud', en: 'Visits are cancelled', ru: 'Визиты отменены' }, L)))
        + P(body)
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${button}</a></div>`,
        L,
        order?.brand,
      ),
    };
  }

  /** Who is asking: a desk, or a person in a home. The e-mail address is the account. */
  async function deletionAccount(req) {
    const provider = await authenticateProvider(req);
    if (provider) return { kind: 'desk', email: core.normalizeEmail(provider.email), lang: core.langOf(provider), provider };
    const auth = await authenticateClient(req);
    if (!auth) return null;
    const email = core.normalizeEmail(auth.viewer?.primary ? primaryEmail(auth.order) : auth.viewer?.email);
    if (!email) return null;
    return { kind: 'home', email, lang: langOf(auth.order), auth };
  }

  function deleteCodeRef(email) {
    return db.collection('loginCodes').doc(sha256(`delete:${email}`));
  }

  async function commitPatches(rows) {
    let batch = db.batch();
    let n = 0;
    for (const [ref, patch] of rows) {
      if (patch === 'delete') batch.delete(ref);
      else batch.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp() });
      n += 1;
      if (n === 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    if (n) await batch.commit();
  }

  /** Stop a card plan now. One that Stripe already ended is fine; anything else stops the deletion before data goes. */
  async function stopStripeSubscription(id) {
    if (!id) return;
    try {
      await getStripe().subscriptions.cancel(id);
    } catch (e) {
      const gone = e && (e.code === 'resource_missing' || /cancel/i.test(String(e.message || '')));
      if (!gone) throw e;
    }
  }

  function visitMs(visit) {
    const when = toDate(visit?.scheduledAt);
    return when ? when.getTime() : 0;
  }

  async function ordersOfPerson(email, current) {
    const [owned, received, member] = await Promise.all([
      db.collection('orders').where('customer.email', '==', email).limit(50).get(),
      db.collection('orders').where('recipient.email', '==', email).limit(50).get(),
      db.collection('orders').where('contactEmails', 'array-contains', email).limit(50).get(),
    ]);
    const map = new Map();
    for (const d of owned.docs.concat(received.docs, member.docs)) map.set(d.id, d);
    if (current && !map.has(current)) {
      const cur = await db.collection('orders').doc(current).get();
      if (cur.exists) map.set(cur.id, cur);
    }
    return [...map.values()]
      .map((d) => ({ ref: d.ref, id: d.id, order: d.data(), role: core.deletionRole(d.data(), email) }))
      .filter((r) => r.role);
  }

  /**
   * A resident leaves. Homes they own go (a developer's apartment stays for the next owner without
   * them); homes they are a member of only lose them. Done visits stay in the specialist's monthly
   * summary without name, contact or address. Stripe is stopped first, so a failure leaves nothing half-gone.
   */
  async function deleteResidentAccount(email, auth) {
    const rows = await ordersOfPerson(email, auth?.orderId);
    const owned = rows.filter((r) => r.role === 'owner');
    for (const r of owned) {
      if (r.order.stripeSubscriptionId && r.order.subscriptionStatus !== 'cancelled') await stopStripeSubscription(r.order.stripeSubscriptionId);
    }
    const nowMs = Date.now();
    for (const r of owned) {
      const ownHome = core.providerBroughtHome(r.order);
      const visits = await db.collection('bookings').where('orderId', '==', r.id).get();
      await commitPatches(visits.docs.map((d) => [d.ref, { ...core.residentVisitPatch({ status: d.data().status, scheduledAtMs: visitMs(d.data()) }, nowMs), deletedOwnHome: ownHome }]));
      await deleteHomeRequests(r.id);
      const sessions = await db.collection('portalSessions').where('orderId', '==', r.id).get();
      await commitPatches(sessions.docs.map((d) => [d.ref, 'delete']));
      const invites = await db.collection('partnerInvites').where('orderId', '==', r.id).get();
      await commitPatches(invites.docs.map((d) => [d.ref, 'delete']));
      if (core.keepsHomeRecord(r.order)) {
        for (const path of core.residentFilesToDelete(r.order)) {
          await docsBucket().file(path).delete({ ignoreNotFound: true });
        }
        await r.ref.update({
          ...core.residentRecordPatch(r.order),
          sessionTokenHash: FieldValue.delete(),
          sessionTokenExpiresAt: FieldValue.delete(),
          residentDeletedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        await docsBucket().deleteFiles({ prefix: `homes/${r.id}/` });
        await r.ref.delete();
      }
    }
    // A gift buyer leaves only their name and contact; the gifted home and its code stay with the recipient
    for (const r of rows.filter((x) => x.role === 'buyer')) {
      await r.ref.update({
        'customer.name': FieldValue.delete(), 'customer.email': FieldValue.delete(), 'customer.phone': FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    const memberOf = rows.filter((r) => r.role === 'member');
    for (const r of memberOf) {
      await r.ref.update({ ...core.withoutMember(r.order, email), updatedAt: FieldValue.serverTimestamp() });
      const reqs = await db.collection('serviceRequests').where('orderId', '==', r.id).get();
      await commitPatches(reqs.docs
        .filter((d) => core.normalizeEmail(d.data().submittedBy?.email) === email)
        .map((d) => [d.ref, { submittedBy: null }]));
    }
    const sessions = await db.collection('portalSessions').where('email', '==', email).get();
    await commitPatches(sessions.docs.map((d) => [d.ref, 'delete']));
    const sent = await db.collection('partnerInvites').where('email', '==', email).get();
    await commitPatches(sent.docs.map((d) => [d.ref, 'delete']));
    await db.collection('loginCodes').doc(sha256(email)).delete();
    return { homes: owned.length, memberOf: memberOf.length };
  }

  /**
   * A specialist leaves. Their homes stay with the families: the specialist is taken off every category,
   * a standing schedule that would bring them stops, upcoming visits and open requests are cancelled,
   * and each family gets one e-mail. The Stripe customer stays for SUKODA's own invoices.
   */
  async function deleteDeskAccount(provider) {
    if (provider.planSubscriptionId) await stopStripeSubscription(provider.planSubscriptionId);
    const nowMs = Date.now();
    const told = [];
    for (const { doc } of await loadProviderOrders(provider.id)) {
      const order = doc.data();
      const { patch, categories } = core.providerLeavePatch(order, provider.id);
      if (!categories.length) continue;
      await doc.ref.update({ ...patch, updatedAt: FieldValue.serverTimestamp() });
      if (['paid', 'cancelling'].includes(order.status)) told.push(order);
    }
    const visits = await db.collection('bookings').where('providerId', '==', provider.id).get();
    await commitPatches(visits.docs.map((d) => [d.ref, core.providerVisitPatch({ status: d.data().status, scheduledAtMs: visitMs(d.data()) }, nowMs)]));
    const reqs = await db.collection('serviceRequests').where('providerId', '==', provider.id).get();
    await commitPatches(reqs.docs.map((d) => [d.ref, core.providerRequestPatch(d.data())]).filter(([, p]) => p));
    const email = core.normalizeEmail(provider.email);
    if (email) {
      const invites = await db.collection('partnerInvites').where('partnerEmail', '==', email).get();
      await commitPatches(invites.docs.map((d) => [d.ref, 'delete']));
      await db.collection('loginCodes').doc(sha256(email)).delete();
    }
    await db.collection('providers').doc(provider.id).delete();
    let mailed = 0;
    for (const order of told) {
      try {
        await notifyOrder(order, providerLeftEmail({ order, provider, lang: langOf(order) }));
        mailed += 1;
      } catch (e) {
        console.error('provider left mail failed', e && e.message);
      }
    }
    return { homes: told.length, visits: visits.size, mailed };
  }

  const haldusHandlers = {
    /** Pick a plan: a live subscription is switched in place (prorated); otherwise Stripe Checkout */
    'POST /api/haldus/billing/checkout': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const planId = String(req.body?.plan || '');
      const plan = core.SELF_SERVE_PLANS.includes(planId) ? core.PROVIDER_PLANS[planId] : null;
      if (!plan) return res.status(400).json({ error: { et: 'Vali pakett', en: 'Choose a plan', ru: 'Выберите тариф' } });
      if (core.storeApp(req.headers['x-sukoda-app'])) return res.status(403).json({ error: { et: 'Paketti ei saa rakenduses vahetada.', en: 'The plan cannot be changed in the app.', ru: 'Тариф нельзя сменить в приложении.' } });
      const stripe = getStripe();
      let live = provider.planSubscriptionId && core.PLAN_ACTIVE_STATUSES.includes(provider.planStatus);
      // One paid plan per provider (core.livePlanSubscription): a subscription Stripe already has, but whose webhook
      // has not reached the row yet, is taken over here, so a second payment page never buys a second one
      const takeOver = async () => {
        if (!provider.stripeCustomerId) return false;
        const found = core.livePlanSubscription((await stripe.subscriptions.list({ customer: provider.stripeCustomerId, status: 'all', limit: 20 })).data);
        if (!found) return false;
        const fields = { plan: subscriptionPlanId(found), ...subscriptionFields(found) };
        await db.collection('providers').doc(provider.id).update({ ...fields, updatedAt: FieldValue.serverTimestamp() });
        Object.assign(provider, fields);
        return true;
      };
      // `active` tells the desk to say the payment went through; a plan that is past due or ending gets the plain „Salvestatud“
      const sameAnswer = () => ({ success: true, active: ['active', 'trialing'].includes(provider.planStatus) && !provider.planCancelAtPeriodEnd, plan: plan.id });
      if (!live && await takeOver()) {
        live = true;
        if (plan.id === provider.plan) return res.status(200).json(sameAnswer());
      }
      if (plan.id === 'free') {
        if (!live) return res.status(200).json({ success: true, plan: 'free' });
        const sub = await stripe.subscriptions.update(provider.planSubscriptionId, { cancel_at_period_end: true });
        await db.collection('providers').doc(provider.id).update({ ...subscriptionFields(sub), updatedAt: FieldValue.serverTimestamp() });
        return res.status(200).json({ success: true, scheduled: true, periodEnd: tsToIso(subscriptionFields(sub).planPeriodEnd) });
      }
      const price = await ensurePlanPrice(plan.id);
      if (live) {
        // The price question is asked on the desk, and a desk with an old state does not know to ask. A switch to
        // another paid plan goes through only when the request says the provider confirmed it
        if (plan.id !== provider.plan && req.body?.confirm !== true) {
          return res.status(409).json({ code: 'CONFIRM_SWITCH', error: { et: 'Sul on juba tasuline pakett. Laadi leht uuesti ja vaheta pakett siis.', en: 'You already have a paid plan. Reload the page and switch the plan then.', ru: 'У вас уже есть платный тариф. Обновите страницу и смените тариф.' } });
        }
        const current = await stripe.subscriptions.retrieve(provider.planSubscriptionId);
        const sub = await stripe.subscriptions.update(provider.planSubscriptionId, {
          items: [{ id: current.items.data[0].id, price: price.id }],
          proration_behavior: 'create_prorations', cancel_at_period_end: false,
          metadata: { kind: 'provider_plan', providerId: provider.id, plan: plan.id },
        });
        await db.collection('providers').doc(provider.id).update({ plan: plan.id, ...subscriptionFields(sub), updatedAt: FieldValue.serverTimestamp() });
        return res.status(200).json({ success: true, switched: true, plan: plan.id });
      }
      const customer = await ensureStripeCustomer(provider);
      // A free month already won is not paid twice: the first charge waits until it ends. Stripe wants 48 h ahead at least.
      const grantEnd = core.parseDateStr(core.grantUntil(provider));
      const trialEnd = grantEnd && grantEnd.getTime() - Date.now() > 48 * 3600 * 1000 ? Math.floor(core.addDays(grantEnd, 1).getTime() / 1000) : null;
      // A payment page for the same plan and terms that is still open is used again; any other is closed first.
      // If one cannot be closed it may be the page being paid right now, so no second page opens next to it
      const terms = `${price.id}|${trialEnd || ''}`;
      const open = core.openPlanCheckouts((await stripe.checkout.sessions.list({ customer, status: 'open', limit: 20 })).data, plan.id, terms);
      for (const old of open.expire) {
        try { await stripe.checkout.sessions.expire(old.id); } catch (e) {
          console.error('plan checkout expire failed', e.message);
          if (await takeOver() && plan.id === provider.plan) return res.status(200).json(sameAnswer());
          return res.status(409).json({ error: { et: 'Eelmine makseleht on veel lahti. Proovi minuti pärast uuesti.', en: 'The previous payment page is still open. Try again in a minute.', ru: 'Предыдущая страница оплаты ещё открыта. Попробуйте через минуту.' } });
        }
      }
      if (open.reuse) return res.status(200).json({ success: true, url: open.reuse.url });
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription', customer, locale: 'et',
        line_items: [{ price: price.id, quantity: 1 }],
        allow_promotion_codes: true,
        success_url: `${HALDUS_URL}?tab=account&billing=success`,
        cancel_url: `${HALDUS_URL}?tab=account&billing=cancel`,
        metadata: { kind: 'provider_plan', providerId: provider.id, plan: plan.id, terms },
        subscription_data: { metadata: { kind: 'provider_plan', providerId: provider.id, plan: plan.id }, ...(trialEnd ? { trial_end: trialEnd } : {}) },
      });
      res.status(200).json({ success: true, url: session.url });
    },

    /** Undo a scheduled cancellation before the period ends */
    'POST /api/haldus/billing/resume': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      if (core.storeApp(req.headers['x-sukoda-app'])) return res.status(403).json({ error: { et: 'Paketti ei saa rakenduses vahetada.', en: 'The plan cannot be changed in the app.', ru: 'Тариф нельзя сменить в приложении.' } });
      if (!provider.planSubscriptionId) return res.status(400).json({ error: { et: 'Sul ei ole praegu tasulist paketti', en: 'You do not have a paid plan right now', ru: 'Сейчас у вас нет платного тарифа' } });
      const sub = await getStripe().subscriptions.update(provider.planSubscriptionId, { cancel_at_period_end: false });
      await db.collection('providers').doc(provider.id).update({ ...subscriptionFields(sub), updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true });
    },

    /** Paid invoices for bookkeeping */
    'GET /api/haldus/billing/invoices': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      if (!provider.stripeCustomerId) return res.status(200).json({ invoices: [] });
      const list = await getStripe().invoices.list({ customer: provider.stripeCustomerId, limit: 24 });
      res.status(200).json({
        invoices: list.data.filter((i) => i.status === 'paid').map((i) => ({
          id: i.id, number: i.number, amount: i.amount_paid / 100, currency: i.currency, paidAt: i.status_transitions?.paid_at ? new Date(i.status_transitions.paid_at * 1000).toISOString() : null, pdf: i.invoice_pdf, url: i.hosted_invoice_url,
        })),
      });
    },

    // ---- Auth -------------------------------------------------
    'POST /api/haldus/login/code': async (req, res) => {
      if (!checkRateLimit(req, res, 'login-code', 5, 300000)) return;
      const email = core.normalizeEmail(req.body?.email);
      const badMail = { error: { et: 'Sisesta e-posti aadress.', en: 'Enter your e-mail address.', ru: 'Введите адрес эл. почты.' } };
      if (!core.isValidEmail(email)) return res.status(400).json(badMail);
      const rl = db.collection('rateLimits').doc(`login_code_${sha256(email)}`);
      const rlDoc = await rl.get();
      const lastSent = toDate(rlDoc.data()?.lastSent) || new Date(0);
      if (lastSent > new Date(Date.now() - 10 * 60 * 1000)) return res.status(200).json({ sent: true });
      const target = await findLoginTarget(email);
      await rl.set({ lastSent: FieldValue.serverTimestamp(), count: FieldValue.increment(1) }, { merge: true });
      if (!target) return res.status(200).json({ sent: true });
      const code = core.generateLoginCode(crypto.randomInt(0, 1000000));
      if (!code) {
        return res.status(500).json({ error: { et: 'Koodi ei õnnestunud teha. Proovi uuesti.', en: 'Could not make a code. Try again.', ru: 'Не удалось создать код. Попробуйте снова.' } });
      }
      await db.collection('loginCodes').doc(sha256(email)).set({
        codeHash: core.hashLoginCode(email, code),
        expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
        attempts: 0,
        audience: target.audience,
        createdAt: FieldValue.serverTimestamp(),
      });
      try {
        await sendEmail({ to: email, ...loginCodeEmail(code, target.lang) });
      } catch (e) {
        console.error('login code mail failed', sha256(email));
        return res.status(500).json({ error: { et: 'Kirja ei õnnestunud saata. Proovi uuesti.', en: 'The e-mail could not be sent. Try again.', ru: 'Письмо не удалось отправить. Попробуйте снова.' } });
      }
      res.status(200).json({ sent: true });
    },

    'POST /api/haldus/login/verify': async (req, res) => {
      if (!checkRateLimit(req, res, 'login-verify', 10, 300000)) return;
      const email = core.normalizeEmail(req.body?.email);
      const code = String(req.body?.code ?? '').trim();
      const fail = { error: { et: 'Kood ei kehti. Kontrolli numbreid või küsi uus kood.', en: 'The code is not valid. Check the digits or ask for a new code.', ru: 'Код не подходит. Проверьте цифры или запросите новый код.' } };
      if (!core.isValidEmail(email) || !/^\d{6}$/.test(code)) return res.status(401).json(fail);
      const ref = db.collection('loginCodes').doc(sha256(email));
      let audience = null;
      try {
        audience = await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const data = snap.exists ? snap.data() : null;
          const result = core.checkLoginCode({
            email,
            code,
            record: data ? { codeHash: data.codeHash, expiresAt: toDate(data.expiresAt), attempts: data.attempts } : null,
            now: new Date(),
          });
          if (!result.ok) {
            if (result.reason === 'mismatch' && snap.exists) tx.update(ref, { attempts: FieldValue.increment(1) });
            return null;
          }
          const want = req.body?.app === 'desk' ? 'desk' : req.body?.app === 'home' ? 'home' : '';
          if (want && data.audience !== want) return { mismatch: data.audience };
          tx.delete(ref);
          return { audience: data.audience };
        });
      } catch (e) {
        console.error('login verify failed', sha256(email));
        return res.status(500).json({ error: { et: 'Sisenemine ei õnnestunud. Proovi uuesti.', en: 'Sign-in failed. Try again.', ru: 'Вход не удался. Попробуйте снова.' } });
      }
      if (!audience) return res.status(401).json(fail);
      if (audience.mismatch) {
        const desk = audience.mismatch === 'desk';
        return res.status(409).json({
          error: desk
            ? { et: 'See e-posti aadress kuulub töölauale. Sisene rakenduses Töölaud.', en: 'This e-mail address belongs to the desk. Sign in through the Töölaud app.', ru: 'Этот адрес эл. почты относится к рабочему столу. Войдите через приложение Töölaud.' }
            : { et: 'See e-posti aadress kuulub kodule. Sisene rakenduses SUKODA.', en: 'This e-mail address belongs to a home. Sign in through the SUKODA app.', ru: 'Этот адрес эл. почты относится к дому. Войдите через приложение SUKODA.' },
        });
      }
      const target = await findLoginTarget(email);
      if (!target || target.audience !== audience.audience) return res.status(401).json(fail);
      if (target.audience === 'desk' && target.providerDoc) {
        await claimPartnerInvites(target.providerDoc);
      }
      const session = await issueLoginSession(target, email);
      res.status(200).json({ token: session.token, desk: session.desk });
    },

    /**
     * A phone signs up for notifications for the signed-in home or desk: a web subscription from the
     * PWA, or a native token ({ token, platform: 'ios' | 'android' }) from the App Store or Google Play app.
     */
    'POST /api/haldus/push': async (req, res) => {
      if (!checkRateLimit(req, res, 'push-sub', 20, 60000)) return;
      const b = req.body || {};
      const sub = push.subscriptionOf(b);
      const native = sub ? null : push.tokenOf(b);
      if (!sub && !native) {
        return res.status(400).json({
          error: {
            et: 'Teavitusi ei saanud sisse lülitada. Proovi uuesti.',
            en: 'Could not turn on notifications. Try again.',
            ru: 'Не удалось включить уведомления. Попробуйте снова.',
          },
        });
      }
      const fields = (record) => (sub
        ? { pushSubscriptions: push.mergeSubscriptions(record && record.pushSubscriptions, sub) }
        : { pushTokens: push.mergeTokens(record && record.pushTokens, b) });
      const provider = await authenticateProvider(req);
      if (provider) {
        await db.collection('providers').doc(provider.id).update({ ...fields(provider), updatedAt: FieldValue.serverTimestamp() });
        return res.status(200).json({ success: true });
      }
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      await db.collection('orders').doc(auth.orderId).update({ ...fields(auth.order), updatedAt: FieldValue.serverTimestamp() });
      return res.status(200).json({ success: true });
    },

    /** Sign-out on a phone: call before the token is dropped, so this phone stops getting the account's notifications. */
    'POST /api/haldus/push/remove': async (req, res) => {
      if (!checkRateLimit(req, res, 'push-sub', 20, 60000)) return;
      const target = { token: req.body?.token, endpoint: req.body?.endpoint };
      const provider = await authenticateProvider(req);
      if (provider) {
        await db.collection('providers').doc(provider.id).update({ ...push.withoutDevice(provider, target), updatedAt: FieldValue.serverTimestamp() });
        return res.status(200).json({ success: true });
      }
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      await db.collection('orders').doc(auth.orderId).update({ ...push.withoutDevice(auth.order, target), updatedAt: FieldValue.serverTimestamp() });
      return res.status(200).json({ success: true });
    },

    /** Step 1 of deleting the account: a 6-digit code to the account's own e-mail. */
    'POST /api/haldus/account/delete-code': async (req, res) => {
      if (!checkRateLimit(req, res, 'account-delete-code', 5, 300000)) return;
      const acc = await deletionAccount(req);
      if (!acc) return res.status(401).json({ error: 'Unauthorized' });
      const ref = deleteCodeRef(acc.email);
      const prev = await ref.get();
      const sentAt = toDate(prev.data()?.createdAt);
      if (sentAt && sentAt > new Date(Date.now() - 60 * 1000)) return res.status(200).json({ sent: true, email: acc.email });
      const code = core.generateLoginCode(crypto.randomInt(0, 1000000));
      if (!code) return res.status(500).json({ error: { et: 'Koodi ei õnnestunud teha. Proovi uuesti.', en: 'Could not make a code. Try again.', ru: 'Не удалось создать код. Попробуйте снова.' } });
      await ref.set({
        codeHash: core.hashLoginCode(acc.email, code),
        expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
        attempts: 0,
        audience: 'delete',
        createdAt: FieldValue.serverTimestamp(),
      });
      try {
        await sendEmail({ to: acc.email, ...deleteCodeEmail(code, acc.lang) });
      } catch (e) {
        console.error('delete code mail failed', sha256(acc.email));
        return res.status(500).json({ error: { et: 'Kirja ei õnnestunud saata. Proovi uuesti.', en: 'The e-mail could not be sent. Try again.', ru: 'Письмо не удалось отправить. Попробуйте снова.' } });
      }
      res.status(200).json({ sent: true, email: acc.email });
    },

    /** Step 2: the code deletes the account at once. Nothing is kept to undo it. */
    'POST /api/haldus/account/delete': async (req, res) => {
      if (!checkRateLimit(req, res, 'account-delete', 10, 300000)) return;
      const acc = await deletionAccount(req);
      if (!acc) return res.status(401).json({ error: 'Unauthorized' });
      const code = String(req.body?.code ?? '').trim();
      const fail = { error: { et: 'Kood ei kehti. Kontrolli numbreid või küsi uus kood.', en: 'The code is not valid. Check the digits or ask for a new code.', ru: 'Код не подходит. Проверьте цифры или запросите новый код.' } };
      if (!/^\d{6}$/.test(code)) return res.status(401).json(fail);
      const ref = deleteCodeRef(acc.email);
      const ok = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? snap.data() : null;
        const result = core.checkLoginCode({
          email: acc.email,
          code,
          record: data ? { codeHash: data.codeHash, expiresAt: toDate(data.expiresAt), attempts: data.attempts } : null,
          now: new Date(),
        });
        if (!result.ok) {
          if (result.reason === 'mismatch' && snap.exists) tx.update(ref, { attempts: FieldValue.increment(1) });
          return false;
        }
        tx.delete(ref);
        return true;
      });
      if (!ok) return res.status(401).json(fail);
      try {
        const done = acc.kind === 'desk' ? await deleteDeskAccount(acc.provider) : await deleteResidentAccount(acc.email, acc.auth);
        console.log('account deleted', acc.kind, sha256(acc.email), JSON.stringify(done));
        res.status(200).json({ deleted: true });
      } catch (e) {
        console.error('account delete failed', acc.kind, sha256(acc.email), e && e.message);
        res.status(500).json({ error: { et: 'Kustutamine jäi pooleli. Küsi uus kood ja proovi uuesti või kirjuta tere@sukoda.ee.', en: 'Deleting did not finish. Ask for a new code and try again, or write to tere@sukoda.ee.', ru: 'Удаление не завершилось. Запросите новый код и попробуйте снова или напишите на tere@sukoda.ee.' } });
      }
    },

    'POST /api/haldus/magic-link': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-magic', 5, 300000)) return;
      const email = core.normalizeEmail(req.body?.email);
      if (!core.isValidEmail(email)) return res.status(400).json({ error: 'E-posti aadress ei ole õige' });

      const rl = db.collection('rateLimits').doc(`haldus_magic_${sha256(email)}`);
      const rlDoc = await rl.get();
      const lastSent = toDate(rlDoc.data()?.lastSent) || new Date(0);
      if (lastSent > new Date(Date.now() - 10 * 60000)) return res.status(200).json({ sent: true });

      const snap = await db.collection('providers').where('email', '==', email).limit(1).get();
      if (snap.empty || snap.docs[0].data().status === 'disabled') {
        // Not a provider — a household member who came to the wrong door gets their portal link instead
        const toHome = await sendClientMagicLink(email);
        if (toHome) await rl.set({ lastSent: FieldValue.serverTimestamp(), count: FieldValue.increment(1) }, { merge: true });
        return res.status(200).json({ sent: true, portal: toHome });
      }

      await sendProviderMagicLink(snap.docs[0]);
      await rl.set({ lastSent: FieldValue.serverTimestamp(), count: FieldValue.increment(1) }, { merge: true });
      res.status(200).json({ sent: true });
    },

    /**
     * Self-serve onboarding for service providers: opens a desk immediately and sends both
     * a 6-digit login code (for instant entry in the app/PWA) and a magic link.
     */
    'POST /api/haldus/signup': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-signup', 8, 600000)) return;
      const b = req.body || {};
      const name = str(b.name, 120);
      const email = core.normalizeEmail(b.email);
      const lang = core.langOf(b.lang);
      if (!name) return res.status(400).json({ error: { et: 'Nimi on kohustuslik', en: 'Name is required', ru: 'Укажите имя' } });
      if (!core.isValidEmail(email)) return res.status(400).json({ error: { et: 'E-posti aadress ei ole õige', en: 'Enter a valid e-mail address', ru: 'Введите корректный адрес эл. почты' } });
      const services = (Array.isArray(b.services) ? b.services : []).filter((s) => Object.keys(core.SERVICE_CATEGORIES).includes(s));

      const rl = db.collection('rateLimits').doc(`signup_code_${sha256(email)}`);
      const rlDoc = await rl.get();
      const lastSent = toDate(rlDoc.data()?.lastSent) || new Date(0);
      if (lastSent > new Date(Date.now() - 45 * 1000)) {
        return res.status(200).json({ sent: true, codeSent: true });
      }

      const dup = await db.collection('providers').where('email', '==', email).limit(1).get();
      let providerDoc = null;
      let existing = false;
      if (!dup.empty) {
        providerDoc = dup.docs[0];
        existing = true;
        if (providerDoc.data().status === 'disabled') {
          return res.status(200).json({ sent: true, codeSent: true, existing: true });
        }
      } else {
        let inviteCode = null;
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const candidate = core.providerInviteCode(crypto.randomBytes(8));
          if (candidate && !(await findProviderByInviteCode(candidate))) { inviteCode = candidate; break; }
        }
        // A colleague link counts only when a new desk is opened, never for an existing one
        const referredBy = core.referralInviter(await findProviderByInviteCode(str(b.kolleeg, 40).toUpperCase()), email);
        const ref = await db.collection('providers').add({
          name,
          email,
          notifyEmail: email,
          phone: str(b.phone, 40),
          businessName: str(b.businessName, 160),
          city: str(b.city, 80),
          services: services.length ? services : ['cleaning'],
          status: 'active',
          lang,
          plan: 'free',
          ...(inviteCode ? { inviteCode } : {}),
          ...(referredBy ? { referredBy } : {}),
          createdBy: 'self',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        providerDoc = await ref.get();
        try {
          await sendEmail({
            to: NOTIFICATION_EMAIL,
            subject: `SUKODA | Uus partner liitus — ${name}`,
            html: wrap(H2('Uus teenusepakkuja') + P(`${escapeHtml(name)}${b.businessName ? ' · ' + escapeHtml(str(b.businessName, 160)) : ''} avas endale töölaua.`)
              + `<div style="background:#FFFFFF;padding:24px;margin-bottom:24px;border: 1px solid #E6E0D8;border-radius: 20px;">${ROW('E-post', escapeHtml(email))}${b.phone ? ROW('Telefon', escapeHtml(str(b.phone, 40))) : ''}${ROW('Teenused', escapeHtml((services.length ? services : ['cleaning']).map((s) => core.SERVICE_CATEGORIES[s]?.et || s).join(', ')))}${b.city ? ROW('Piirkond', escapeHtml(str(b.city, 80))) : ''}</div>`
              + P('Ta saab kohe kliente lisada.', 'font-size:12px;'), 'et'),
          });
        } catch (e) { console.error('signup operator mail failed', e); }
      }

      const rawToken = await issueProviderToken(providerDoc.ref);
      const url = `${HALDUS_URL}?token=${rawToken}`;
      const code = core.generateLoginCode(crypto.randomInt(0, 1000000));
      if (code) {
        await db.collection('loginCodes').doc(sha256(email)).set({
          codeHash: core.hashLoginCode(email, code),
          expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
          attempts: 0,
          audience: 'desk',
          createdAt: FieldValue.serverTimestamp(),
        });
        await sendEmail({ to: email, ...providerSignupAccessEmail({ code, url, lang: lang || langOf(providerDoc.data()) }) });
      } else {
        await sendEmail({ to: email, ...providerMagicLinkEmail(url) });
      }
      await rl.set({ lastSent: FieldValue.serverTimestamp(), count: FieldValue.increment(1) }, { merge: true });
      res.status(200).json({ sent: true, codeSent: Boolean(code), existing });
    },

    /**
     * A homeowner invites their own specialist to open a desk. When called by a signed-in homeowner,
     * records `orderId` + `role` so the home connects automatically once the specialist signs in.
     */
    'POST /api/haldus/invite-partner': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-invite', 8, 600000)) return;
      const b = req.body || {};
      const auth = await authenticateClient(req).catch(() => null);
      const verifiedOwner = Boolean(auth && auth.viewer?.primary && portalRole(auth) === 'owner');
      const partnerEmail = core.normalizeEmail(b.partnerEmail);
      const email = verifiedOwner ? (core.normalizeEmail(auth.viewer?.email) || primaryEmail(auth.order)) : core.normalizeEmail(b.email);
      if (!core.isValidEmail(partnerEmail) || !core.isValidEmail(email)) return res.status(400).json({ error: 'Kontrolli mõlemat e-posti aadressi' });
      const partnerName = str(b.partnerName, 120);
      const name = verifiedOwner ? (str(b.name, 120) || primaryName(auth.order)) : str(b.name, 120);
      const role = core.SERVICE_CATEGORIES[b.role] && b.role !== 'warranty' && b.role !== 'building' ? b.role : 'cleaning';
      const who = name || email;
      const qs = new URLSearchParams({ alusta: '1', email: partnerEmail, role });
      if (partnerName) qs.set('name', partnerName);
      const url = `${HALDUS_URL}?${qs.toString()}`;
      await sendEmail({
        to: partnerEmail,
        replyTo: email,
        subject: `SUKODA | ${who} kutsub sind oma kodu rakendusse`,
        html: wrap(
          H2(`Tere${partnerName ? ', ' + escapeHtml(firstName(partnerName)) : ''}.`)
          + P(`${escapeHtml(who)} kasutab SUKODA rakendust ja soovib, et sinu visiidiajad, kalendrikutsed ja soovid liiguksid edaspidi rakenduse kaudu otse sinult.`)
          + P('Töölaual näed kodu, paned paika ajad või korduva graafiku ning pere saab kalendrikutsed ja meeldetuletused ise. Alustamine on tasuta (0% vahendustasu) ja võtab minuti.')
          + `<div style="margin:32px 0;"><a href="${url}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">Ava oma töölaud</a></div>`
          + P(`Kui sul on küsimusi, vasta sellele kirjale. Vastus jõuab otse kutsujale (${escapeHtml(who)}).`, 'font-size:12px;'),
          'et',
        ),
      });
      // If this specialist is already on SUKODA and the home owner invited them, link right away
      let linkedNow = false;
      if (verifiedOwner && auth?.orderId) {
        const existingProv = await db.collection('providers').where('email', '==', partnerEmail).limit(1).get();
        if (!existingProv.empty && existingProv.docs[0].data().status !== 'disabled') {
          const pDoc = existingProv.docs[0];
          const catDef = core.SERVICE_CATEGORIES[role];
          if (catDef && !auth.order[catDef.orderField]) {
            await db.collection('orders').doc(auth.orderId).update({
              [catDef.orderField]: pDoc.id,
              [catDef.nameField]: pDoc.data().name || partnerName || '',
              [`connectedProviders.${role}`]: { providerId: pDoc.id, at: FieldValue.serverTimestamp(), via: 'invite' },
              updatedAt: FieldValue.serverTimestamp(),
            });
            linkedNow = true;
          }
        }
      }
      await db.collection('partnerInvites').add({
        partnerEmail,
        partnerName,
        email,
        name,
        role,
        orderId: verifiedOwner ? auth.orderId : null,
        verifiedOwner,
        ...(linkedNow ? { claimedAt: FieldValue.serverTimestamp() } : {}),
        lang: core.langOf(b.lang),
        createdAt: FieldValue.serverTimestamp(),
      });
      res.status(200).json({ sent: true, linked: linkedNow });
    },

    'POST /api/haldus/auth/validate': async (req, res) => {
      const token = String(req.body?.token || '');
      if (token.length < 32) return res.status(400).json({ error: 'Link ei kehti. Küsi uus sisenemislink.' });
      const snap = await db.collection('providers').where('sessionTokenHash', '==', sha256(token)).limit(1).get();
      if (snap.empty) return res.status(401).json({ error: 'Link ei kehti või on aegunud. Küsi uus sisenemislink.' });
      const doc = snap.docs[0];
      const p = doc.data();
      if (p.status === 'disabled') return res.status(401).json({ error: 'Konto on suletud. Kirjuta tere@sukoda.ee.' });
      const exp = toDate(p.sessionTokenExpiresAt);
      if (exp && exp < new Date()) return res.status(401).json({ error: 'Link on aegunud. Küsi uus sisenemislink.' });
      const newExp = new Date();
      newExp.setDate(newExp.getDate() + TOKEN_DAYS);
      await doc.ref.update({ sessionTokenExpiresAt: Timestamp.fromDate(newExp), lastLoginAt: FieldValue.serverTimestamp() });
      await claimPartnerInvites(doc);
      res.status(200).json({ token, provider: serializeProvider({ id: doc.id, ...p }) });
    },

    'POST /api/haldus/logout-all': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      await db.collection('providers').doc(provider.id).update({ sessionTokenHash: FieldValue.delete(), sessionTokenExpiresAt: FieldValue.delete() });
      res.status(200).json({ success: true });
    },

    // ---- Dashboard payload -----------------------------------
    'GET /api/haldus/earned': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const snap = await db.collection('bookings').where('providerId', '==', provider.id).limit(100).get();
      const rows = snap.docs.map((d) => d.data()).filter((b) => b.status === 'completed').map((b) => b.payment || {});
      res.status(200).json({
        cents: core.earnedCents(rows),
        connect: false,
        payout: 'waiting-for-stripe',
      });
    },

    'POST /api/haldus/availability': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const availability = core.availabilityUpdate(provider.availability, req.body);
      await db.collection('providers').doc(provider.id).update({ availability, updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, availability });
    },

    'GET /api/haldus/me': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });

      const fromStr = core.parseDateStr(req.query.from) ? req.query.from : todayTallinnStr(-35);
      const toStr = core.parseDateStr(req.query.to) ? req.query.to : todayTallinnStr(70);
      const from = new Date(tallinnLocalDateTimeToISOString(fromStr, '00:00'));
      const to = new Date(new Date(tallinnLocalDateTimeToISOString(toStr, '23:59')).getTime() + 60000);

      const orders = await loadProviderOrders(provider.id);
      const orderIds = new Set(orders.map((o) => o.doc.id));
      const clients = ownClients(orders, provider.id);
      const activeHomes = activeHomeCount(clients);
      const billingInfo = billingView(provider, activeHomes, core.storeApp(req.headers['x-sukoda-app']));
      if (!provider.inviteCode) {
        await ensureProviderInviteCode(provider);
      }
      const colleagueSnap = await db.collection('providers').where('referredBy', '==', provider.id).limit(30).get();
      const customers = clients
        .map(({ doc, role }) => serializeCustomer(doc.id, doc.data(), role, provider.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'et'));

      const ownIds = new Set(orders.filter(({ doc }) => core.providerBroughtHome(doc.data())).map(({ doc }) => doc.id));
      const invoiceSince = new Date(Date.now() - 62 * 24 * 3600 * 1000);
      const [bookingSnap, requestSnap, inviteCards, invoiceSnap] = await Promise.all([
        db.collection('bookings')
          .where('providerId', '==', provider.id)
          .where('scheduledAt', '>=', Timestamp.fromDate(from))
          .where('scheduledAt', '<', Timestamp.fromDate(to))
          .orderBy('scheduledAt', 'asc')
          .get(),
        db.collection('serviceRequests')
          .where('providerId', '==', provider.id)
          .orderBy('createdAt', 'desc')
          .limit(100)
          .get(),
        loadProviderCards(provider.id),
        db.collection('bookings')
          .where('providerId', '==', provider.id)
          .where('scheduledAt', '>=', Timestamp.fromDate(invoiceSince))
          .orderBy('scheduledAt', 'asc')
          .get(),
      ]);

      const bookings = bookingSnap.docs
        .filter((d) => orderIds.has(d.data().orderId))
        .map((d) => serializeBooking(d.id, d.data()));
      const nowKey = core.tallinnMonthKey(new Date().toISOString());
      const invoice = core.invoiceSummary(invoiceSnap.docs.map((d) => {
        const b = d.data();
        return {
          id: d.id,
          orderId: b.orderId || null,
          customerName: b.anonymized ? 'Kustutatud kodu' : (b.customerName || ''),
          serviceName: b.title || (b.serviceId ? core.serviceName(b.serviceId, 'et') : ''),
          serviceId: b.serviceId || null,
          // A home deleted by its resident is gone from ownIds; its done work still counts for the specialist's invoice
          deletedOwnHome: b.deletedOwnHome === true,
          kind: b.kind || (b.serviceId ? 'extra' : 'regular'),
          price: b.price || null,
          included: b.included === true,
          status: b.status,
          scheduledAt: tsToIso(b.scheduledAt),
          paymentCents: Number(b.payment?.providerCents) || 0,
        };
      }).filter((row) => ownIds.has(row.orderId) || row.deletedOwnHome), { months: [core.shiftMonthKey(nowKey, -1), nowKey] });
      const requests = requestSnap.docs.filter((d) => d.data().status !== 'awaiting_payment').map((d) => serializeRequest(d.id, d.data()));

      // Keep lightweight retention stats fresh on the provider doc for trust badges
      const completedRecent = invoiceSnap.docs.filter((d) => d.data().status === 'completed').length;
      const prevCompleted = Number(provider.stats?.completedVisits) || 0;
      const nextStats = { activeHomes, completedVisits: Math.max(prevCompleted, completedRecent) };
      if (!provider.stats || provider.stats.activeHomes !== nextStats.activeHomes || provider.stats.completedVisits !== nextStats.completedVisits) {
        db.collection('providers').doc(provider.id).update({ stats: nextStats }).catch(() => {});
      }

      // Florists the partner can pick as "my flower shop" (shared curated list)
      const floristSnap = await db.collection('providers').where('services', 'array-contains', 'flowers').get();
      const florists = floristSnap.docs.filter((d) => d.data().active !== false).map((d) => ({ id: d.id, name: d.data().name, businessName: d.data().businessName || '' }));

      res.status(200).json({
        provider: { ...serializeProvider(provider), defaultFloristId: provider.defaultFloristId || null },
        florists,
        customers,
        bookings,
        invoice,
        requests,
        range: { from: fromStr, to: toStr },
        // Visit types for the desk: only things that become a visit (written questions and messages never do)
        // Only the partner's own categories — plus flowers for cleaners who handle flowers themselves
        catalogue: core.SERVICE_CATALOGUE.filter((s) => (s.kind || 'visit') !== 'question' && (providerServices(provider).includes(s.category) || (s.id === 'flowers' && providerServices(provider).includes('cleaning')))).map((s) => ({
          id: s.id,
          category: s.category,
          name: s.name.et,
          nameEn: s.name.en,
          nameRu: s.name.ru,
          priceHint: s.priceHint.et,
          priceHintEn: s.priceHint.en,
          priceHintRu: s.priceHint.ru,
          customPrice: core.cleanerExtraPrice(provider.availability, s.id),
          durationMin: s.durationMin,
        })),
        // Upkeep the housekeeper can take on at a home; `byProvider` = typically part of a cleaning service
        maintenanceCatalogue: core.MAINTENANCE_CATALOGUE.map((m) => ({
          id: m.id,
          name: m.name.et,
          nameEn: m.name.en,
          nameRu: m.name.ru,
          hint: m.hint.et,
          hintEn: m.hint.en,
          hintRu: m.hint.ru,
          intervalMonths: m.intervalMonths,
          byProvider: !!m.byProvider,
          homeTypes: m.homeTypes,
        })),
        maintenanceIntervals: core.MAINTENANCE_INTERVALS,
        billing: billingInfo,
        // Colleague invite: one free Standard month for both once the colleague adds a first client
        colleagueUrl: provider.inviteCode ? `${HALDUS_URL}?alusta&kolleeg=${encodeURIComponent(provider.inviteCode)}` : null,
        colleagues: colleagueSnap.docs.map((d) => ({ name: d.data().businessName || d.data().name || '', rewarded: !!d.data().referralRewardedAt })),
        // Printed invitation cards the operator has handed to this provider (code + free/used)
        inviteCards: inviteCards.map((c) => ({ code: c.code, status: c.status, usedAt: c.usedAt, usedByName: c.usedByName, assignedAt: c.assignedAt })),
        serverTime: new Date().toISOString(),
      });
    },

    'POST /api/haldus/profile': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const update = { updatedAt: FieldValue.serverTimestamp() };
      if (b.name != null) update.name = str(b.name, 120);
      if (b.businessName != null) update.businessName = str(b.businessName, 160);
      if (b.phone != null) update.phone = str(b.phone, 40);
      if (b.city != null) update.city = str(b.city, 80);
      if (b.lang != null) update.lang = core.langOf(b.lang);
      if (Array.isArray(b.services)) {
        const svcs = b.services.filter((s) => Object.keys(core.SERVICE_CATEGORIES).includes(s) && s !== 'warranty' && s !== 'building');
        if (svcs.length) update.services = svcs;
      }
      if (b.notifyEmail != null) {
        const e = core.normalizeEmail(b.notifyEmail);
        if (e && !core.isValidEmail(e)) return res.status(400).json({ error: { et: 'Teavituste e-posti aadress ei ole õige', en: 'The notification e-mail address is not valid', ru: 'Адрес почты для уведомлений указан неверно' } });
        update.notifyEmail = e;
      }
      if (update.name === '') return res.status(400).json({ error: { et: 'Nimi on kohustuslik', en: 'Name is required', ru: 'Укажите имя' } });
      await db.collection('providers').doc(provider.id).update(update);
      res.status(200).json({ success: true });
    },

    /**
     * Flowers as part of this partner's service for one home: on/off, lead days, which shop.
     * The shop is remembered as the partner's default so the next client inherits it.
     */
    'POST /api/haldus/customers/flowers': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const access = await accessOrder(provider, b.orderId);
      if (!access) return res.status(404).json({ error: 'Klienti ei leitud' });
      if (access.role !== 'cleaning') return res.status(403).json({ error: { et: 'Lilli saab seadistada ainult kodu koduhoidja.', en: 'Only the home\'s housekeeper can set up flowers.', ru: 'Цветы настраивает только специалист по дому, который убирает этот дом.' } });
      const { ref, order } = access;

      const floristId = str(b.floristId, 64) || floristIdFor(order, provider);
      const florist = await loadProvider(floristId);
      const auto = b.auto === true;
      if (auto && !(florist && providerReplyTo(florist))) return res.status(400).json({ error: { et: 'Vali lillepood, kellel on e-posti aadress tellimuse jaoks.', en: 'Pick a flower shop that has an e-mail address for orders.', ru: 'Выберите цветочный магазин, у которого есть адрес e-mail для заказов.' } });

      const flowers = {
        ...core.homeFlowers(order.flowers, b, FLOWER_LEAD_DAYS),
        setBy: 'provider',
        updatedAt: Timestamp.fromDate(new Date()),
      };
      const update = { flowers, updatedAt: FieldValue.serverTimestamp() };
      // The home is tied to the shop only while its flowers are on. Switched off, the tie goes too: the resident's
      // flower wish then comes to the cleaner, who brings them herself (Marko, 4.12.2026). Only the switch going
      // from on to off cuts it: a shop the resident or the operator tied to a home without standing flowers stays.
      const untie = !auto && order.flowers?.auto === true;
      if (auto && florist) update.floristId = florist.id;
      if (untie) Object.assign(update, { floristId: FieldValue.delete(), floristName: FieldValue.delete(), 'connectedProviders.flowers': FieldValue.delete() });
      await ref.update(update);
      if (auto && florist && provider.defaultFloristId !== florist.id) await db.collection('providers').doc(provider.id).update({ defaultFloristId: florist.id, updatedAt: FieldValue.serverTimestamp() });

      res.status(200).json({ success: true, flowers: { auto, leadDays: flowers.leadDays, floristId: auto ? florist?.id || null : (untie ? null : order.floristId || null) }, floristName: florist?.businessName || florist?.name || null });
    },

    // ---- Customers ---------------------------------------------
    'POST /api/haldus/customers': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      let home;
      try {
        home = await createHome({ provider, input: b, createdBy: `provider:${provider.id}`, sendWelcome: b.sendWelcome !== false, inStore: core.storeApp(req.headers['x-sukoda-app']) });
      } catch (e) {
        if (e instanceof HomeError) return res.status(e.status).json(e.body);
        throw e;
      }
      const { orderId, role, created, skipped, welcomeSent } = home;
      const doc = await home.ref.get();
      res.status(200).json({
        success: true,
        customer: serializeCustomer(orderId, doc.data(), role || 'cleaning', provider.id),
        createdVisits: created.map((c) => serializeBooking(c.id, c)),
        skippedHolidays: skipped,
        welcomeSent,
        inviteUrl: home.portalUrl || null,
      });
    },

    'POST /api/haldus/customers/update': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessClient(provider, b.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { ref, order } = acc;

      // Only the home's managing provider edits the home itself; other partners keep their own notes
      const canEditHome = canManageHome(order, acc.role, provider.id);
      if (!canEditHome) {
        if (b.providerNotes == null) return res.status(403).json({ error: 'Kodu andmeid muudab koduhoidja. Sina saad muuta ainult oma märkmeid.' });
        await ref.update({ [`providerNotesBy.${provider.id}`]: str(b.providerNotes, 1000), updatedAt: FieldValue.serverTimestamp() });
        const fresh = await ref.get();
        return res.status(200).json({ success: true, customer: serializeCustomer(ref.id, fresh.data(), acc.role, provider.id) });
      }

      const update = { updatedAt: FieldValue.serverTimestamp() };
      const customer = { ...(order.customer || {}) };
      let touchedCustomer = false;
      if (b.name != null) { customer.name = str(b.name, 200); touchedCustomer = true; }
      if (b.phone != null) { customer.phone = str(b.phone, 40); touchedCustomer = true; }
      if (b.address != null) { customer.address = str(b.address, 500); touchedCustomer = true; }
      if (b.additionalInfo != null) { customer.additionalInfo = str(b.additionalInfo, 1000); touchedCustomer = true; }
      if (b.email != null && order.source === 'manual') {
        const e = core.normalizeEmail(b.email);
        if (!core.isValidEmail(e)) return res.status(400).json({ error: 'E-posti aadress ei ole õige' });
        customer.email = e; touchedCustomer = true;
      }
      if (touchedCustomer) {
        if (!customer.name) return res.status(400).json({ error: 'Nimi on kohustuslik' });
        update.customer = customer;
      }
      if (b.size != null) {
        if (!core.ORDER_SIZES.includes(b.size)) return res.status(400).json({ error: 'Vali kodu suurus' });
        update.size = b.size;
      }
      if (b.contacts != null) {
        const c = core.sanitizeContacts(b.contacts);
        if (c.error) return res.status(400).json({ error: c.error });
        update.contacts = c.contacts.filter((x) => x.email !== primaryEmail({ ...order, ...update }));
        update.contactEmails = contactEmailsOf(update.contacts);
      }
      if (b.providerNotes != null) {
        // Housekeeper's notes live in the per-provider map too; the legacy field is kept in sync for older readers
        update.providerNotes = str(b.providerNotes, 1000);
        update[`providerNotesBy.${provider.id}`] = update.providerNotes;
      }
      if (b.homeProfile && typeof b.homeProfile === 'object') {
        const hp = b.homeProfile;
        update.homeProfile = {
          access: str(hp.access, 500), pets: str(hp.pets, 300), allergies: str(hp.allergies, 300),
          flowerPreference: str(hp.flowerPreference, 300), linens: str(hp.linens, 300), towels: str(hp.towels, 300),
          specialRequests: str(hp.specialRequests, 500), updatedAt: FieldValue.serverTimestamp(),
        };
      }

      await ref.update(update);

      // Address change → propagate to upcoming visits
      if (update.customer && update.customer.address !== order.customer?.address) {
        const upcoming = await upcomingBookingsForOrder(ref.id);
        for (const u of upcoming) await db.collection('bookings').doc(u.id).update({ address: update.customer.address, updatedAt: FieldValue.serverTimestamp() });
      }

      const doc = await ref.get();
      res.status(200).json({ success: true, customer: serializeCustomer(ref.id, doc.data(), acc.role, provider.id) });
    },

    'POST /api/haldus/customers/away': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: 'Klienti ei leitud' });
      const r = await addAwayPeriod({ orderRef: acc.ref, order: acc.order, input: b, provider, by: 'provider' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      res.status(200).json({ success: true, ...r });
    },

    'POST /api/haldus/customers/away/remove': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: 'Klienti ei leitud' });
      const r = await removeAwayPeriod({ orderRef: acc.ref, order: acc.order, periodId: String(b.periodId || ''), provider, by: 'provider' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      res.status(200).json({ success: true, ...r });
    },

    /**
     * Hooldusrütm from the desk: what the housekeeper does herself at this home. Adding here makes it hers;
     * ticking off tells the household in one line; she can also hand an item back to the household.
     */
    'POST /api/haldus/customers/maintenance': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { ref, order } = acc;
      const r = applyMaintenanceAction(order, b, { by: 'provider', lang: 'et' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      await ref.update({ maintenance: r.items, maintenanceNextDue: core.maintenanceNextDue(r.items), updatedAt: FieldValue.serverTimestamp() });
      if (r.done) {
        try { await notifyOrder(order, maintenanceDoneEmail({ order, item: r.done, provider, lang: langOf(order) }), { replyTo: providerReplyTo(provider) }); } catch (e) { console.error('maintenance done mail failed', e); }
      }
      res.status(200).json({ success: true, maintenance: serializeMaintenanceForProvider({ ...order, maintenance: r.items }), notified: !!r.done });
    },

    'POST /api/haldus/customers/archive': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const acc = await accessClient(provider, req.body?.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { ref, order } = acc;
      if (!canManageHome(order, acc.role, provider.id)) {
        // A secondary specialist connected to this home can detach themselves without cancelling the home
        const catDef = core.SERVICE_CATEGORIES[acc.role];
        if (catDef && order[catDef.orderField] === provider.id) {
          const upcoming = await upcomingBookingsForOrder(ref.id);
          let dropped = 0;
          for (const u of upcoming) {
            if (u.providerId === provider.id) {
              await db.collection('bookings').doc(u.id).update({ status: 'cancelled', cancelReason: 'Koostöö lõpetatud', cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
              dropped += 1;
            }
          }
          // A shop that leaves takes the standing flowers with it, so a shop tied later does not start ordering by itself
          await ref.update({ [catDef.orderField]: null, [catDef.nameField]: '', ...(acc.role === 'flowers' ? { 'flowers.auto': false } : {}), updatedAt: FieldValue.serverTimestamp() });
          return res.status(200).json({ success: true, cancelledVisits: dropped });
        }
        return res.status(403).json({ error: 'Kodu saab arhiveerida ainult kodu lisanud spetsialist.' });
      }
      if (order.source !== 'manual') {
        return res.status(400).json({ error: 'See klient tuli SUKODA kaudu ja tema kodu lõpetab SUKODA. Kirjuta tere@sukoda.ee.' });
      }
      const upcoming = await upcomingBookingsForOrder(ref.id);
      for (const u of upcoming) {
        await db.collection('bookings').doc(u.id).update({ status: 'cancelled', cancelReason: 'Koostöö lõpetatud', cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      }
      await ref.update({
        status: 'cancelled', subscriptionStatus: 'cancelled', cancelledAt: FieldValue.serverTimestamp(),
        cancelReason: str(req.body?.reason, 300) || 'Teenusepakkuja arhiveeris', 'schedule.active': false, updatedAt: FieldValue.serverTimestamp(),
      });
      res.status(200).json({ success: true, cancelledVisits: upcoming.length });
    },

    'POST /api/haldus/customers/resend-portal': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const acc = await accessOrder(provider, req.body?.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      if (!canManageHome(acc.order, acc.role, provider.id) || acc.order.source !== 'manual') {
        return res.status(403).json({ error: 'Rakenduse lingi saab uuesti saata ainult kodu lisanud spetsialist. Klient saab sisse ka oma e-postiga.' });
      }
      const email = primaryEmail(acc.order);
      if (!core.isValidEmail(email)) return res.status(400).json({ error: 'Kliendil ei ole e-posti aadressi' });
      const portalUrl = await issueClientToken(acc.ref, TOKEN_DAYS, invitedByCleaner(acc.order, acc.role));
      await sendCustomerMail(acc.order, welcomeEmail({ order: acc.order, providerName: provider.name, portalUrl, lang: langOf(acc.order), role: acc.role }), { to: email, replyTo: providerReplyTo(provider) });
      res.status(200).json({ success: true, inviteUrl: portalUrl });
    },

    // ---- Schedule ----------------------------------------------
    'POST /api/haldus/schedule': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { ref, order } = acc;

      const s = core.sanitizeSchedule(b.schedule);
      if (s.error) return res.status(400).json({ error: s.error });
      // The price per visit is hers to set for her own client; a home that came through SUKODA pays SUKODA's price
      if (s.schedule.price && !core.placedPrice(order, null, s.schedule.price, '', acc.role)) delete s.schedule.price;
      const defaultServiceId = acc.role === 'cleaning'
        ? null
        : (core.SERVICE_CATALOGUE.find((svc) => svc.category === acc.role && (svc.kind || 'visit') === 'visit')?.id || null);
      const schedule = s.schedule.active === false
        ? s.schedule
        : { ...s.schedule, providerId: provider.id, ...(defaultServiceId ? { serviceId: defaultServiceId } : {}) };

      // Cancel future untouched schedule-generated visits (manually moved ones stay)
      const upcoming = await upcomingBookingsForOrder(ref.id);
      let removed = 0;
      for (const u of upcoming) {
        if (u.source === 'schedule' && !u.rescheduledAt) {
          await db.collection('bookings').doc(u.id).update({ status: 'cancelled', cancelReason: 'Graafik muutus', scheduleSuperseded: true, cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
          removed += 1;
        }
      }

      const update = {
        schedule: schedule.active === false ? { ...(order.schedule || {}), active: false } : { ...schedule, updatedAt: Timestamp.fromDate(new Date()) },
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (schedule.active !== false) update.package = core.FREQUENCY_TO_PACKAGE[schedule.frequency] || order.package || 'custom';
      await ref.update(update);

      const fresh = { ...order, ...update };
      let created = [];
      let skipped = [];
      if (schedule.active !== false) {
        const r = await syncSchedule({ orderId: ref.id, order: fresh, provider });
        created = r.created; skipped = r.skipped;
      }

      // One summary email listing everything upcoming (new + kept)
      let notified = false;
      if (b.notify !== false && (created.length || removed)) {
        const all = await upcomingBookingsForOrder(ref.id);
        if (all.length) {
          await notifyOrder(fresh, scheduleEmail({ order: fresh, bookings: all, providerName: provider.name, lang: langOf(order) }), { replyTo: PORTAL_REPLY_TO });
          notified = true;
        }
      }
      if (skipped.length) {
        // The schedule is saved: a failed digest must not turn that into an error on the desk. What was not
        // remembered, the 07:00 run mails.
        try {
          await sendHolidayDigest(provider, skipped.map((x) => ({ ...x, customerName: primaryName(order) })));
        } catch (e) {
          console.error(`POST /api/haldus/schedule: holiday digest failed for ${provider.id}`, e);
        }
      }

      res.status(200).json({
        success: true,
        schedule: serializeSchedule(update.schedule),
        created: created.map((c) => serializeBooking(c.id, c)),
        removed,
        notified,
        skippedHolidays: skipped,
      });
    },

    // ---- Visits ------------------------------------------------
    'POST /api/haldus/visits': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessClient(provider, b.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { ref, order } = acc;
      if (order.status !== 'paid') return res.status(400).json({ error: 'See kodu ei ole aktiivne' });

      let start;
      try { start = new Date(tallinnLocalDateTimeToISOString(b.date, b.time)); } catch { return res.status(400).json({ error: 'Kuupäev või kellaaeg ei ole õige' }); }
      const durationMin = Number.isInteger(Number(b.durationMin)) ? Math.min(600, Math.max(15, Number(b.durationMin))) : (order.schedule?.durationMin || core.SIZE_DEFAULT_DURATION[order.size] || 180);
      const end = new Date(start.getTime() + durationMin * 60000);
      const serviceId = b.serviceId && core.getService(b.serviceId) ? b.serviceId : null;
      // A partner may only add visits of its own trade; the bare "Tavakoristus" (no serviceId) is the housekeeper's
      const visitCat = serviceId ? core.getService(serviceId).category : 'cleaning';
      const cleanerFlowers = acc.role === 'cleaning' && visitCat === 'flowers' && providerServices(provider).includes('cleaning');
      if (!cleanerFlowers && (visitCat !== acc.role || !providerServices(provider).includes(visitCat))) {
        return res.status(403).json({ error: 'Saad lisada ainult oma teenuse visiite' });
      }
      const markCompleted = b.completed === true;

      if (!markCompleted && start < new Date()) return res.status(400).json({ error: 'See aeg on juba möödas. Möödunud visiidi saad lisada märkega „tehtud“.' });
      if (markCompleted && start > new Date()) return res.status(400).json({ error: 'Tehtud visiit ei saa olla tulevikus. Vali möödunud aeg.' });

      if (!markCompleted) {
        if (core.isDateAway(order.awayPeriods, b.date) && !b.force) return res.status(409).json({ error: 'Klient on sel päeval eemal. Vali teine päev või kinnita aeg siiski.', code: 'AWAY', conflicts: [] });
        const conflicts = await slotConflicts(provider.id, ref.id, start, end);
        if (conflicts.length && !b.force) return res.status(409).json({ error: conflictError(conflicts), code: 'CONFLICT', conflicts });
      }

      const price = core.placedPrice(order, { serviceId }, str(b.price, 60), '', acc.role);
      const booking = await createVisit({
        order, orderId: ref.id, provider, start, durationMin,
        note: str(b.note, 500), customerNote: str(b.customerNote, 300),
        source: 'provider', serviceId, price, included: core.visitIncluded(order, provider, { serviceId }, price),
        status: markCompleted ? 'completed' : 'scheduled',
      });

      if (markCompleted) {
        await ref.update({ totalVisits: FieldValue.increment(1), lastVisitAt: Timestamp.fromDate(start), updatedAt: FieldValue.serverTimestamp() });
      } else if (b.notify !== false) {
        await sendVisitNotification('confirmed', { order, booking, provider });
      }

      res.status(200).json({ success: true, booking: serializeBooking(booking.id, booking) });
    },

    'POST /api/haldus/visits/reschedule': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessBooking(provider, b.bookingId);
      if (!acc) return res.status(404).json({ error: 'Visiiti ei leitud' });
      const { ref, booking, order } = acc;

      let start;
      try { start = new Date(tallinnLocalDateTimeToISOString(b.date, b.time)); } catch { return res.status(400).json({ error: 'Kuupäev või kellaaeg ei ole õige' }); }
      const result = await rescheduleVisit({ provider, ref, booking, order, start, durationMin: b.durationMin, note: b.note, force: b.force, notify: b.notify !== false });
      if (result.error) return res.status(result.status).json(result);
      res.status(200).json({ success: true, booking: serializeBooking(ref.id, result.updated) });
    },

    'POST /api/haldus/visits/cancel': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessBooking(provider, b.bookingId);
      if (!acc) return res.status(404).json({ error: 'Visiiti ei leitud' });
      const { ref, booking, order } = acc;
      if (!['scheduled', 'confirmed'].includes(booking.status)) return res.status(400).json({ error: 'See visiit on juba tehtud või tühistatud' });

      if (booking.calBookingUid) {
        try { await calService.cancelBooking(booking.calBookingUid, 'Cancelled by provider'); } catch (e) { console.error('Cal.com cancel failed:', e); }
      }
      const reason = str(b.reason, 300);
      await ref.update({ status: 'cancelled', cancelReason: reason || (acc.role === 'cleaning' ? 'Tühistas koduhoidja' : 'Tühistas partner'), cancelledAt: FieldValue.serverTimestamp(), cancelledBy: 'provider', updatedAt: FieldValue.serverTimestamp() });
      if (booking.requestId) {
        // The request reopens; the thread says why, so the household is not left guessing
        const reqRef = db.collection('serviceRequests').doc(booking.requestId);
        await reqRef.set({ status: 'requested', bookingId: null, scheduledAt: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        try { await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text: reason ? `Aeg tühistatud: ${reason}` : 'Aeg tühistatud — pakume uue aja.' }); } catch (e) { console.error('cancel thread note failed', e); }
      }
      if (b.notify !== false) await sendVisitNotification('cancelled', { order, booking, provider, reason });
      res.status(200).json({ success: true });
    },

    'POST /api/haldus/visits/complete': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessBooking(provider, b.bookingId);
      if (!acc) return res.status(404).json({ error: 'Visiiti ei leitud' });
      const { ref, booking, order } = acc;
      if (booking.status === 'completed') return res.status(200).json({ success: true });
      if (booking.status === 'cancelled') return res.status(400).json({ error: 'Tühistatud visiiti ei saa tehtuks märkida' });
      const note = b.note != null ? str(b.note, 500) : '';
      const clientNote = str(b.clientNote, 500);
      await ref.update({
        status: 'completed',
        completedAt: FieldValue.serverTimestamp(),
        completedBy: 'provider',
        ...(b.note != null ? { note } : {}),
        ...(clientNote ? { completedNote: clientNote } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await db.collection('orders').doc(booking.orderId).update({ totalVisits: FieldValue.increment(1), lastVisitAt: booking.scheduledAt || FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      if (booking.requestId) {
        // Close the loop on the request: a line in the thread and a short note to the household
        const reqRef = db.collection('serviceRequests').doc(booking.requestId);
        const reqDoc = await reqRef.get();
        await reqRef.set({ status: 'completed', completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        try {
          await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text: 'Tehtud.' });
          if (reqDoc.exists && b.notify !== false) {
            await notifyRequest(order, reqDoc.data(), requestCompletedEmail({ order, request: reqDoc.data(), requestId: reqRef.id, providerName: provider.name, note: clientNote, lang: langOf(order) }), { replyTo: PORTAL_REPLY_TO });
          }
        } catch (e) { console.error('request completed notice failed', e); }
      }
      res.status(200).json({ success: true });
    },

    'POST /api/haldus/visits/:id/done': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.' } });
      const note = req.body && req.body.note != null ? str(req.body.note, 500) : null;
      const result = await markVisitDone({ provider, visitId: req.visitId, note: note || null });
      res.status(result.status).json(result.body);
    },

    'POST /api/haldus/visits/missed': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.' } });
      const result = await markNoEntry({ provider, bookingId: req.body?.bookingId });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.status(result.status).json(result.body);
    },

    'POST /api/haldus/away': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.' } });
      const result = await applyProviderAway({ provider, input: req.body || {} });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.status(result.status).json(result.body);
    },

    'POST /api/haldus/away/remove': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.' } });
      const periodId = String(req.body?.periodId || '').trim();
      if (!periodId) return res.status(400).json({ error: { et: 'Perioodi ei leitud.', en: 'Period not found.', ru: 'Период не найден.' } });
      const next = (provider.awayPeriods || []).filter((p) => p && p.id !== periodId);
      await db.collection('providers').doc(provider.id).update({ awayPeriods: next, updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, awayPeriods: liveAway({ awayPeriods: next }) });
    },

    'POST /api/haldus/invoices/mark': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const resToggle = core.toggleInvoicedHome(
        provider.invoicedMonths,
        req.body?.month,
        req.body?.orderId,
        typeof req.body?.invoiced === 'boolean' ? req.body.invoiced : undefined,
      );
      if (resToggle.error) return res.status(400).json({ error: 'Vigased andmed' });
      await db.collection('providers').doc(provider.id).update({
        invoicedMonths: resToggle.invoicedMonths,
        updatedAt: FieldValue.serverTimestamp(),
      });
      res.status(200).json({ success: true, invoiced: resToggle.invoiced, invoicedMonths: resToggle.invoicedMonths });
    },

    'POST /api/haldus/visits/note': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const acc = await accessBooking(provider, req.body?.bookingId);
      if (!acc) return res.status(404).json({ error: 'Visiiti ei leitud' });
      await acc.ref.update({ note: str(req.body?.note, 500), updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true });
    },

    // ---- Service requests --------------------------------------
    'POST /api/haldus/requests/confirm': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: 'Soovi ei leitud' });
      if (!['requested'].includes(reqDoc.data().status)) return res.status(400).json({ error: 'Sellele soovile on juba vastatud' });
      const acc = await accessOrder(provider, reqDoc.data().orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { order } = acc;

      let start;
      try { start = new Date(tallinnLocalDateTimeToISOString(b.date, b.time)); } catch { return res.status(400).json({ error: 'Kuupäev või kellaaeg ei ole õige' }); }
      if (start < new Date()) return res.status(400).json({ error: 'See aeg on juba möödas. Vali aeg tulevikus.' });

      const claim = await claimRequest(reqRef);
      if (claim.state !== 'ok') return res.status(claim.state === 'busy' ? 409 : 400).json({ error: claim.state === 'busy' ? 'Klient kinnitab seda aega just praegu. Proovi hetke pärast uuesti.' : 'Sellele soovile on juba vastatud' });
      let result;
      try {
        result = await placeRequest({
          provider, order, reqRef, request: claim.request, start, durationMin: b.durationMin,
          price: core.placedPrice(order, claim.request, str(b.price, 60), claim.request.payment?.residentCents ? euroLabel(claim.request.payment.residentCents) : '', acc.role),
          message: str(b.message, 300), note: str(b.note, 500), force: b.force === true,
        });
      } catch (e) {
        await releaseRequest(reqRef).catch(() => {});
        throw e;
      }
      if (result.error) {
        await releaseRequest(reqRef).catch(() => {});
        const { status, ...body } = result;
        return res.status(status).json(body);
      }
      res.status(200).json({ success: true, booking: result.booking });
    },

    /**
     * "Paku teist aega": the wish stays open and carries one offered day and time. The client accepts
     * it in the app (POST /api/me/requests/accept-proposal); only then is the visit made.
     */
    'POST /api/haldus/requests/propose': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const lang = core.langOf(provider);
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: 'Soovi ei leitud' });
      const request = reqDoc.data();
      if (request.status !== 'requested') return res.status(400).json({ error: 'Sellele soovile on juba vastatud' });
      if (requestKind(request) !== 'visit') return res.status(400).json({ error: core.pick({ et: 'Sellele soovile saab vastata kirjalikult.', en: 'This request is answered in writing.', ru: 'На этот запрос отвечают письменно.' }, lang) });
      const acc = await accessOrder(provider, request.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const { order } = acc;

      const clean = core.sanitizeProposal(b, todayTallinnStr());
      if (clean.error) return res.status(400).json({ error: core.pick(clean.error, lang) });
      const start = new Date(tallinnLocalDateTimeToISOString(clean.proposal.date, clean.proposal.time));
      if (!(start > new Date())) return res.status(400).json({ error: 'See aeg on juba möödas. Vali aeg tulevikus.' });

      // Same conflict check as confirm, so the offer is a time the visit can really take
      const window = await requestSlot({ provider, request, start, durationMin: clean.proposal.durationMin });
      if (window.error) return res.status(window.status).json({ error: window.error });
      if (window.conflicts.length && !clean.proposal.force) return res.status(409).json({ error: conflictError(window.conflicts), code: 'CONFLICT', conflicts: window.conflicts });

      const claim = await claimRequest(reqRef);
      if (claim.state !== 'ok') return res.status(claim.state === 'busy' ? 409 : 400).json({ error: claim.state === 'busy' ? 'Klient kinnitab seda aega just praegu. Proovi hetke pärast uuesti.' : 'Sellele soovile on juba vastatud' });
      const message = str(b.message, 300);
      const homeLang = langOf(order);
      const when = `${formatWhen(start, homeLang)}, ${formatTime(start)}`;
      await releaseRequest(reqRef, {
        proposal: { ...clean.proposal, price: core.placedPrice(order, request, clean.proposal.price, '', acc.role) || '', startAt: start.toISOString(), at: new Date().toISOString() },
        ...(message ? { providerMessage: message } : {}), updatedAt: FieldValue.serverTimestamp(),
      });
      const text = `${core.pick({ et: 'Pakun uut aega', en: 'I suggest a new time', ru: 'Предлагаю время' }, homeLang)}: ${when}${message ? `\n${message}` : ''}`;
      try { await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text }); } catch (e) { console.error('propose thread note failed', e); }
      // Marko 23.11.2026: the same recipients as for a written reply, no new ones
      await notifyRequest(order, request, requestMessageEmail({ toSide: 'client', order, request, requestId: reqRef.id, fromName: provider.name, text, lang: homeLang }), { replyTo: PORTAL_REPLY_TO });
      const fresh = await reqRef.get();
      res.status(200).json({ success: true, request: serializeRequest(reqRef.id, fresh.data()) });
    },

    /** The provider writes on a request without closing it — a clarifying question, an update. Client is notified. */
    'POST /api/haldus/requests/message': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: 'Soovi ei leitud' });
      if (reqDoc.data().status === 'cancelled') return res.status(400).json({ error: 'Klient tühistas selle soovi. Sõnumit ei saa enam saata.' });
      const text = str(b.text, 1500);
      if (text.length < 2) return res.status(400).json({ error: 'Kirjuta sõnum' });
      const acc = await accessOrder(provider, reqDoc.data().orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text });
      // A written reply answers a question. A visit stays open so the time can still be confirmed.
      if (reqDoc.data().status === 'requested' && requestKind(reqDoc.data()) !== 'visit') {
        await reqRef.update({ status: 'answered', providerMessage: text.slice(0, 300), answeredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      }
      await notifyRequest(acc.order, reqDoc.data(), requestMessageEmail({ toSide: 'client', order: acc.order, request: reqDoc.data(), requestId: reqRef.id, fromName: provider.name, text, lang: langOf(acc.order) }), { replyTo: PORTAL_REPLY_TO });
      const fresh = await reqRef.get();
      res.status(200).json({ success: true, request: serializeRequest(reqRef.id, fresh.data()) });
    },

    /** Answer in writing — questions, or anything that needs no visit. Closes the request as 'answered'. */
    'POST /api/haldus/requests/reply': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: 'Soovi ei leitud' });
      const request = reqDoc.data();
      if (request.status !== 'requested') return res.status(400).json({ error: 'Sellele soovile on juba vastatud' });
      const message = str(b.message, 1500);
      if (message.length < 2) return res.status(400).json({ error: 'Kirjuta vastus' });
      const acc = await accessOrder(provider, request.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const visitStillOpen = requestKind(request) === 'visit';
      if (visitStillOpen) {
        await reqRef.update({ providerMessage: message.slice(0, 300), updatedAt: FieldValue.serverTimestamp() });
      } else {
        await reqRef.update({ status: 'answered', providerMessage: message.slice(0, 300), answeredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      }
      await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text: message });
      await notifyRequest(acc.order, request, requestAnsweredEmail({ order: acc.order, request, requestId: reqRef.id, providerName: provider.name, message, lang: langOf(acc.order) }), { replyTo: PORTAL_REPLY_TO });
      res.status(200).json({ success: true });
    },

    'POST /api/haldus/requests/decline': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: 'Soovi ei leitud' });
      const request = reqDoc.data();
      if (request.status !== 'requested') return res.status(400).json({ error: 'Sellele soovile on juba vastatud' });
      const acc = await accessOrder(provider, request.orderId);
      if (!acc) return res.status(404).json({ error: 'Klienti ei leitud' });
      const message = str(b.message, 600);
      const kind = requestKind(request);
      // An issue that is not covered is "reviewed", a visit slot that does not fit needs a new time
      const fallback = kind === 'issue' ? 'Kui soovid, tellime töö tasulisena.' : 'Soovitud aeg ei sobi — paku palun uut aega.';
      const claim = await claimRequest(reqRef);
      if (claim.state !== 'ok') return res.status(claim.state === 'busy' ? 409 : 400).json({ error: claim.state === 'busy' ? 'Klient kinnitab seda aega just praegu. Proovi hetke pärast uuesti.' : 'Sellele soovile on juba vastatud' });
      await releaseRequest(reqRef, { status: 'declined', outcome: kind === 'issue' ? 'not_covered' : 'new_time', providerMessage: message.slice(0, 300), proposal: FieldValue.delete(), declinedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      try { await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text: message || fallback }); } catch (e) { console.error('decline thread note failed', e); }
      // If a household connected this specialist from the directory and their very first request is declined,
      // free the category slot so the family can pick someone else right away.
      const conn = acc.order.connectedProviders?.[request.category];
      if (conn && conn.providerId === provider.id && core.SERVICE_CATEGORIES[request.category]) {
        const catDef = core.SERVICE_CATEGORIES[request.category];
        const prevBookings = await db.collection('bookings').where('orderId', '==', request.orderId).limit(20).get();
        const hasHistory = prevBookings.docs.some((d) => d.data().providerId === provider.id && d.data().status !== 'cancelled');
        if (!hasHistory && acc.order[catDef.orderField] === provider.id) {
          await acc.ref.update({
            [catDef.orderField]: null,
            [catDef.nameField]: '',
            [`connectedProviders.${request.category}`]: FieldValue.delete(),
            ...(request.category === 'flowers' ? { 'flowers.auto': false } : {}),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
      await notifyRequest(acc.order, request, requestDeclinedEmail({ order: acc.order, request, requestId: reqRef.id, providerName: provider.name, message, lang: langOf(acc.order) }), { replyTo: PORTAL_REPLY_TO });
      res.status(200).json({ success: true });
    },
  };

  // ============================================================
  // /api/me/** extras — client portal: contacts + lisateenused
  // ============================================================

  /** category → partner id on this order (null = SUKODA operator handles it) */
  async function routeRequest(order, providerDoc = undefined) {
    const provider = providerDoc !== undefined ? providerDoc : (order?.providerId ? await loadProvider(order.providerId) : null);
    return core.resolveServiceRoutes(order, provider);
  }

  /**
   * Terms per category on a home: what the developer (or the household's own deal) includes, until when, and what
   * applies after. order.terms = { [category]: { included, until: 'YYYY-MM-DD'|null, quota, after, billedBy } }
   */
  function termsFor(order, category) {
    const t = order?.terms?.[category];
    if (!t || typeof t !== 'object') return null;
    // Optional whitelist: only these service ids are covered (e.g. ['regular'] — the deep clean is still paid)
    const services = Array.isArray(t.services) ? t.services.map(String).filter(Boolean) : null;
    return { included: t.included === true, until: core.parseDateStr(t.until) ? t.until : null, quota: String(t.quota || ''), after: String(t.after || ''), billedBy: String(t.billedBy || ''), services: services && services.length ? services : null };
  }
  /** Do the home's terms cover this specific service (or the category as a whole when no service is given)? */
  function termsCover(tm, svc) {
    if (!tm || !tm.included) return false;
    if (svc && (svc.id === 'deep-clean' || svc.id === 'windows')) return false;
    if (!svc) return true;
    if (tm.services) return tm.services.includes(svc.id);
    if (svc.category === 'cleaning') return false;
    return true;
  }
  /** One line the household reads under a service. A spoken quota stands alone; the contract date and the invoice name stay off it. */
  function priceLabelFor({ order, category, svc, lang, showPrices, availability }) {
    const L = core.langOf(lang);
    const today = todayTallinnStr();
    const tm = termsFor(order, category);
    const includedText = core.pick(core.INCLUDED_LABEL, L);
    const locale = core.pick({ et: 'et-EE', en: 'en-GB', ru: 'ru-RU' }, L);
    const fmt = (d) => {
      const date = core.parseDateStr(d);
      if (!date) return d;
      return date.toLocaleDateString(locale, { timeZone: 'Europe/Tallinn', day: 'numeric', month: 'long', year: 'numeric' });
    };
    // A free-text message ("something else", a note to the housekeeper) has no price line at all
    if (svc && (svc.id === 'other' || svc.id === 'cleaning-note')) return { text: '', included: false };
    // A quote-first question (extra works from the builder) shows its hint, not "free"
    if (svc && svc.pricing === 'quote') return { text: core.pick(svc.priceHint, L) || '', included: false };
    if (svc && (svc.kind || 'visit') === 'question') {
      return { text: core.pick({ et: 'Tasuta', en: 'Free', ru: 'Бесплатно' }, L), included: true };
    }
    const covered = termsCover(tm, svc);
    if (covered && (!tm.until || tm.until >= today)) {
      // Warranty is not "included in the price" — it is the builder's obligation, until the warranty ends
      if (tm.quota) return { text: tm.quota, included: true, until: tm.until, quota: tm.quota, after: tm.after };
      const head = category === 'warranty'
        ? core.pick({ et: 'Garantii korras', en: 'Under warranty', ru: 'По гарантии' }, L)
        : includedText;
      const untilSep = core.pick({ et: ' kuni ', en: ' until ', ru: ' до ' }, L);
      return { text: head + (tm.until ? untilSep + fmt(tm.until) : ''), included: true, until: tm.until, quota: tm.quota, after: tm.after };
    }
    // The cleaner's "Hinnas sees" tick goes before an expired term's after-price: the quote and the desk already count it there
    const cleanerIncluded = svc ? core.cleanerIncludedLabel(order, availability, svc.id, L) : null;
    if (cleanerIncluded) return cleanerIncluded;
    if (covered && tm.until && tm.until < today) {
      const billedSep = core.pick({ et: ' · arve ', en: ' · billed by ', ru: ' · счёт от ' }, L);
      return { text: (tm.after || core.pick(svc?.priceHint, L) || '') + (tm.billedBy ? billedSep + tm.billedBy : ''), included: false, expired: tm.until };
    }
    // Her own typed price wins in a home she brought; a home that came through SUKODA sees the guide price its card pays
    const customPrice = svc ? core.cleanerPriceFor(order, availability, svc.id) : '';
    if (customPrice) return { text: customPrice, included: false };
    if (!showPrices) return { text: '', included: false };
    // Not covered by this home's deal: show the guide price only.
    const hint = core.pick(svc?.priceHint, L) || tm?.after || '';
    return { text: hint, included: false };
  }

  /** “Something else” goes to whoever runs this home: the developer's after-sales team when there is one, otherwise the housekeeper */
  function effectiveCategory(svc, routes) {
    if (svc.id === 'other') {
      if (routes?.building) return 'building';
      if (routes?.warranty) return 'warranty';
    }
    return svc.category;
  }

  /**
   * Hooldusrütm for the portal: live items with state, plus suggestions the home has not added yet.
   * `orderable` per item tells the UI whether "telli tegija" can create a request right now.
   */
  function serializeMaintenance(order, lang, { routes, provider, partners } = {}) {
    const today = todayTallinnStr();
    const homeType = core.HOME_TYPES.includes(order.homeProfile?.homeType) ? order.homeProfile.homeType : null;
    const items = (Array.isArray(order.maintenance) ? order.maintenance : []).map((it) => {
      const svc = it.serviceId ? core.getService(it.serviceId) : null;
      return {
        id: it.id, catalogId: it.catalogId || null, name: core.maintenanceName(it, lang), intervalMonths: it.intervalMonths,
        lastDoneAt: it.lastDoneAt || null, lastDoneBy: it.lastDoneBy || null, nextDueAt: it.nextDueAt, state: core.maintenanceState(it, today), note: it.note || '',
        doneBy: it.doneBy === 'provider' && provider ? 'provider' : 'home',
        serviceId: svc ? svc.id : null, serviceName: svc ? (svc.name[lang] || svc.name.et) : null,
        orderable: !!(svc && routes && routes[svc.category]),
        hint: it.catalogId ? (core.MAINTENANCE_CATALOGUE.find((m) => m.id === it.catalogId)?.hint[lang] || '') : '',
        // Who this lands on: the housekeeper as part of her service, the partner who'd be ordered, or the household
        doer: it.doneBy === 'provider' && provider ? 'provider' : (svc && partners?.[svc.category]) ? 'partner' : 'home',
        doerName: it.doneBy === 'provider' && provider ? provider.name : (svc && partners?.[svc.category]?.name) || null,
        doerCategory: it.doneBy === 'provider' && provider ? 'cleaning' : (svc && partners?.[svc.category]) ? svc.category : null,
      };
    }).sort((a, b) => (a.nextDueAt < b.nextDueAt ? -1 : 1));
    const have = new Set(items.map((i) => i.catalogId).filter(Boolean));
    const suggestions = core.MAINTENANCE_CATALOGUE
      .filter((m) => !have.has(m.id) && (!homeType || m.homeTypes.includes(homeType)))
      .map((m) => ({ id: m.id, name: m.name[lang] || m.name.et, hint: m.hint[lang] || m.hint.et, intervalMonths: m.intervalMonths, houseOnly: !m.homeTypes.includes('apartment'), byProvider: !!m.byProvider }));
    return {
      homeType, items, suggestions, intervals: core.MAINTENANCE_INTERVALS, today,
      remindersEnabled: order.maintenanceReminders !== false,
      // The housekeeper can own items: she gets the reminder, the household gets told when it is done
      provider: provider ? { name: provider.name } : null,
    };
  }

  /** Maintenance for the provider's desk: flat, with state. nameEn follows the desk language toggle. */
  function serializeMaintenanceForProvider(order) {
    const today = todayTallinnStr();
    return (Array.isArray(order.maintenance) ? order.maintenance : []).map((it) => ({
      id: it.id, catalogId: it.catalogId || null, name: core.maintenanceName(it, 'et'), nameEn: core.maintenanceName(it, 'en'), intervalMonths: it.intervalMonths,
      lastDoneAt: it.lastDoneAt || null, lastDoneBy: it.lastDoneBy || null, nextDueAt: it.nextDueAt, state: core.maintenanceState(it, today),
      doneBy: it.doneBy === 'provider' ? 'provider' : 'home', note: it.note || '',
    })).sort((a, b) => (a.nextDueAt < b.nextDueAt ? -1 : 1));
  }

  /**
   * One place for every change to a home's upkeep list, from either side.
   * body: { action: 'add'|'done'|'update'|'remove', itemId?, catalogId?, name?, intervalMonths?, lastDoneAt?, date?, note?, doneBy? }
   * Returns { items, done } or { error, status }. `done` is the completed item when action === 'done'.
   */
  function applyMaintenanceAction(order, b, { by, lang }) {
    const et = lang !== 'en';
    const today = todayTallinnStr();
    const items = Array.isArray(order.maintenance) ? [...order.maintenance] : [];
    const idx = items.findIndex((it) => it.id === String(b.itemId || ''));
    const canAssignProvider = !!order.providerId;
    if (b.action === 'add') {
      if (items.length >= core.MAX_MAINTENANCE_ITEMS) return { error: et ? `Nimekirjas võib olla kuni ${core.MAX_MAINTENANCE_ITEMS} tööd` : `The list can hold up to ${core.MAX_MAINTENANCE_ITEMS} jobs`, status: 400 };
      if (b.catalogId && items.some((it) => it.catalogId === b.catalogId)) return { error: et ? 'See töö on juba nimekirjas' : 'This job is already on the list', status: 400 };
      // The provider adds what she does herself; the household adds its own unless it says otherwise
      const doneBy = by === 'provider' ? (b.doneBy === 'home' ? 'home' : 'provider') : (b.doneBy === 'provider' && canAssignProvider ? 'provider' : 'home');
      const r = core.sanitizeMaintenanceItem({ ...b, doneBy }, today);
      if (r.error) return { error: r.error, status: 400 };
      items.push(r.item);
      return { items };
    }
    if (idx < 0) return { error: et ? 'Tööd ei leitud' : 'Job not found', status: 404 };
    if (b.action === 'done') {
      const r = core.completeMaintenanceItem(items[idx], b.date, today);
      if (r.error) return { error: r.error, status: 400 };
      items[idx] = { ...r.item, lastDoneBy: by };
      return { items, done: items[idx] };
    }
    if (b.action === 'update') {
      const it = { ...items[idx] };
      if (b.intervalMonths != null) {
        const interval = Number(b.intervalMonths);
        if (!core.MAINTENANCE_INTERVALS.includes(interval)) return { error: et ? 'Vali, kui tihti töö tuleb teha' : 'Choose how often the job repeats', status: 400 };
        it.intervalMonths = interval;
        if (it.lastDoneAt) it.nextDueAt = core.toDateStr(core.addMonths(core.parseDateStr(it.lastDoneAt), interval));
      }
      if (b.note != null) it.note = str(b.note, 200);
      if (b.doneBy === 'home' || (b.doneBy === 'provider' && canAssignProvider)) it.doneBy = b.doneBy;
      items[idx] = { ...it, remindedFor: null };
      return { items };
    }
    if (b.action === 'remove') { items.splice(idx, 1); return { items }; }
    return { error: 'Unknown action', status: 400 };
  }

  /** To the household, when the housekeeper ticks something off: no reminder needed, just "done" */
  function maintenanceDoneEmail({ order, item, provider, lang }) {
    const name = core.maintenanceName(item, lang);
    const when = core.parseDateStr(item.lastDoneAt);
    const next = core.parseDateStr(item.nextDueAt);
    const locale = core.pick({ et: 'et-EE', en: 'en-GB', ru: 'ru-RU' }, lang);
    const nextLabel = next.toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const who = escapeHtml(provider.name);
    const safeName = escapeHtml(name);
    const safeWhen = escapeHtml(formatWhen(when, lang));
    return {
      subject: core.pick({ et: `SUKODA | Tehtud: ${name}`, en: `SUKODA | Done: ${name}`, ru: `SUKODA | Сделано: ${name}` }, lang),
      html: wrap(
        H2(core.pick({ et: 'Tehtud', en: 'Done', ru: 'Сделано' }, lang))
        + P(core.pick({
          et: `${who} tegi ära: <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}.`,
          en: `${who} marked as done: <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}.`,
          ru: `Выполнено (${who}): <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}.`,
        }, lang))
        + P(core.pick({
          et: `Järgmine kord on umbes ${escapeHtml(nextLabel)}. Sinul pole vaja midagi teha.`,
          en: `The next time is around ${escapeHtml(nextLabel)}. Nothing for you to do, the home rhythm moved on.`,
          ru: `Следующий раз примерно ${escapeHtml(nextLabel)}. Вам ничего делать не нужно, ритм дома сдвинулся дальше.`,
        }, lang))
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение' }, lang)}</a></div>`,
        lang,
      ),
    };
  }

  function mailLang(lang) {
    return lang === 'en' ? 'en' : 'et';
  }

  /** Plain lines for the request mail: the new due date, never the one just passed. No access codes. */
  function rhythmPlain(items, lang) {
    const L = core.langOf(lang);
    const nextWord = core.pick({ et: 'järgmine kord', en: 'next time', ru: 'следующий раз' }, L);
    return (items || []).map((it) => {
      const name = core.maintenanceName(it, L);
      const due = it.nextDueAt ? core.parseDateStr(it.nextDueAt) : null;
      const when = due ? formatWhen(due, L) : '';
      return when ? `${name} — ${nextWord} ${when}` : name;
    }).filter(Boolean).join('\n');
  }

  /** HTML lines for the visit-done mail. Same dates as rhythmPlain. */
  function rhythmMovedLines(items, lang) {
    const L = core.langOf(lang);
    const nextWord = core.pick({ et: 'järgmine kord', en: 'next time', ru: 'следующий раз' }, L);
    return (items || []).map((it) => {
      const name = escapeHtml(core.maintenanceName(it, L));
      const due = it.nextDueAt ? core.parseDateStr(it.nextDueAt) : null;
      const when = due ? `${nextWord} ${escapeHtml(formatWhen(due, L))}` : '';
      return `<p style="margin:0 0 8px 0;color:#141312;font-size:16px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-weight: 400;">${name}${when ? ` <span style="color:#5F5A54;font-size:13px;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">· ${when}</span>` : ''}</p>`;
    }).join('');
  }

  /** Resident notice when a visit is marked done and it was not tied to a request. Same recipients as other visit mail. */
  function visitDoneEmail({ order, provider, note, items, lang }) {
    const L = core.langOf(lang);
    const copy = {
      et: {
        subject: 'SUKODA | Tehtud',
        intro: (who) => (who ? `${who} käis sinu kodus ja töö on tehtud.` : 'Visiit on tehtud.'),
        moved: 'Nende tööde järgmine kord on kodu rütmis kirjas. Sinul pole vaja midagi teha.',
      },
      en: {
        subject: 'SUKODA | Done',
        intro: (who) => `${who} marked the visit as done.`,
        moved: 'These jobs moved on in the home rhythm. Nothing for you to do.',
      },
      ru: {
        subject: 'SUKODA | Сделано',
        intro: (who) => `Визит выполнен (${who}).`,
        moved: 'Эти дела сдвинулись дальше в ритме дома. Вам ничего делать не нужно.',
      },
    }[L];
    const tt = t(L);
    const list = (items || []).length
      ? `<div style="background:#FFFFFF;padding:20px 28px;margin-bottom:20px;border: 1px solid #E6E0D8;border-radius: 20px;">${rhythmMovedLines(items, L)}</div>`
        + P(copy.moved)
      : '';
    const html = wrap(
      H2(tt.completedTitle)
      + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(copy.intro(provider?.name || ''))}`)
      + (note ? P(`${tt.note}: ${escapeHtml(note)}`) : '')
      + list
      + P(tt.completedNote)
      + portalBlock(L),
      L,
      brandOf(order),
    );
    return { subject: brandSubject(order, copy.subject), html };
  }

  /** To the provider: what is due at her clients' homes in the next two weeks, one mail, one line per item */
  function providerMaintenanceReminderEmail({ provider, entries }) {
    const lang = core.langOf(provider);
    const rows = entries.map(({ order, item }) => `<div style="padding:14px 0;border-top:1px solid #E6E0D8;">
        <p style="margin:0 0 2px 0;color:#141312;font-size:16px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-weight: 400;">${escapeHtml(core.maintenanceName(item, lang))} <span style="color:#5F5A54;font-size:13px;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">· ${escapeHtml(formatWhen(core.parseDateStr(item.nextDueAt), lang))}</span></p>
        <p style="margin:0;color:#5F5A54;font-size:13px;">${escapeHtml(primaryName(order) || '')} · ${escapeHtml(primaryAddress(order) || '')}</p>
      </div>`).join('');
    const n = entries.length;
    const one = n === 1 ? `${core.maintenanceName(entries[0].item, lang)} · ${primaryName(entries[0].order)}` : '';
    const deskTitle = core.pick({ et: 'Kodu rütm sinu klientide kodudes', en: 'Home rhythm at your clients\' homes', ru: 'Ритм дома у ваших клиентов' }, lang);
    const deskBody = core.pick({
      et: `Tere, ${greetName(provider)}. Need tööd on sinu teha ja tähtaeg saabub kahe nädala jooksul. Kui töö on tehtud, märgi see töölaual tehtuks.`,
      en: `${provider.name || ''}, these jobs are yours and are due within the next two weeks. When a job is done, tick it on the desk.`,
      ru: `${provider.name || ''}, эти дела за вами, срок в ближайшие две недели. Когда дело сделано, отметьте на рабочем столе.`,
    }, lang);
    return {
      subject: core.pick({
        et: `SUKODA | Kodu rütm: ${n === 1 ? one : `${n} tööd klientide kodudes`}`,
        en: `SUKODA | Home rhythm: ${n === 1 ? one : `${n} jobs at your clients' homes`}`,
        ru: `SUKODA | Ритм дома: ${n === 1 ? one : `${n} ${core.ruPlural(n, 'дело', 'дела', 'дел')} у ваших клиентов`}`,
      }, lang),
      push: push.message({ type: 'rhythm_due', lang, title: deskTitle, body: deskBody, url: `${HALDUS_URL}?tab=customers`, audience: 'provider' }),
      html: wrap(
        H2(core.pick({ et: 'Kodu rütm sinu klientide kodudes', en: 'Home rhythm at your clients\' homes', ru: 'Ритм дома у ваших клиентов' }, lang))
        + P(core.pick({
          et: `Tere, ${escapeHtml(greetName(provider))}. Need tööd on sinu teha ja tähtaeg saabub kahe nädala jooksul. Kui töö on tehtud, märgi see töölaual tehtuks. Klient saab selle kohta lühikese teate.`,
          en: `${escapeHtml(provider.name)}, these jobs are yours and are due within the next two weeks. When a job is done, tick it on the desk. The client gets a one-line notice.`,
          ru: `${escapeHtml(provider.name)}, эти дела за вами, срок в ближайшие две недели. Когда дело сделано, отметьте на рабочем столе. Клиент получит короткое уведомление.`,
        }, lang))
        + `<div style="background:#FFFFFF;padding:8px 28px 12px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</div>`
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=customers" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava töölaud', en: 'Open the desk', ru: 'Открыть рабочий стол' }, lang)}</a></div>`
        + P(core.pick({ et: 'Iga töö kohta saadame ühe meeldetuletuse.', en: 'You get one reminder per job.', ru: 'По каждому делу приходит одно напоминание.' }, lang), 'font-size:12px;'),
        lang,
      ),
    };
  }

  function portalRole(auth) {
    return core.viewerRole(auth?.order, auth?.viewer?.email);
  }

  function viewOrder(auth) {
    return portalRole(auth) === 'tenant' ? core.withoutOwnership(auth.order) : auth.order;
  }

  function handoverMail({ order, name, address, url, lang }) {
    const L = core.langOf(lang);
    const subject = core.pick({
      et: `SUKODA | Kodu on sinu — ${address || name}`,
      en: `SUKODA | The home is yours — ${address || name}`,
      ru: `SUKODA | Дом ваш — ${address || name}`,
    }, L);
    const body = core.pick({
      et: `${escapeHtml(name)} andis kodu${address ? ` ${escapeHtml(address)}` : ''} sulle üle. Ava rakendus ja sisene oma e-posti aadressiga. Dokumendid, kodu rütm ja visiidid on alles.`,
      en: `${escapeHtml(name)} handed the home${address ? ` at ${escapeHtml(address)}` : ''} over to you. Open the app and sign in with your e-mail address. The documents, the home rhythm and the visits are still there.`,
      ru: `${escapeHtml(name)} передал(а) вам дом${address ? ` ${escapeHtml(address)}` : ''}. Откройте приложение и войдите со своим адресом эл. почты. Документы, ритм дома и визиты сохранены.`,
    }, L);
    const button = core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение' }, L);
    return {
      subject,
      html: wrap(
        H2(escapeHtml(core.pick({ et: 'Kodu on sinu', en: 'The home is yours', ru: 'Дом ваш' }, L)))
        + P(body)
        + `<div style="margin:32px 0;"><a href="${url}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${button}</a></div>`,
        L,
      ),
    };
  }

  async function homesForViewer(email) {
    const e = core.normalizeEmail(email);
    if (!e) return [];
    const [owned, member] = await Promise.all([
      db.collection('orders').where('customer.email', '==', e).where('status', 'in', ['paid', 'cancelling']).limit(10).get(),
      db.collection('orders').where('contactEmails', 'array-contains', e).limit(10).get(),
    ]);
    const rows = [];
    const seen = new Set();
    for (const d of owned.docs.concat(member.docs)) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      rows.push({ id: d.id, ...d.data() });
    }
    return core.homesForEmail(rows, e);
  }

  async function deleteHomeRequests(orderId) {
    const snap = await db.collection('serviceRequests').where('orderId', '==', orderId).get();
    let batch = db.batch();
    let n = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      n += 1;
      if (n === 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    if (n) await batch.commit();
  }

  // ---- Home folder files (GCS bucket). The folder screen is gone; the bucket is still emptied when an account is deleted ----
  const DOCS_BUCKET = 'sukoda-77b52-home-docs';
  function docsBucket() { return admin.storage().bucket(DOCS_BUCKET); }
  /** To the household: what is coming up, one line per item, with a way to get it done from the portal */
  function maintenanceReminderEmail({ order, items, lang }) {
    const rows = items.map((it) => {
      const name = core.maintenanceName(it, lang);
      const due = core.parseDateStr(it.nextDueAt);
      const cat = it.catalogId ? core.MAINTENANCE_CATALOGUE.find((m) => m.id === it.catalogId) : null;
      const hint = cat ? core.pick(cat.hint, lang) : (it.note || '');
      return `<div style="padding:16px 0;border-top:1px solid #E6E0D8;">
        <p style="margin:0 0 4px 0;color:#141312;font-size:16px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-weight: 400;">${escapeHtml(name)} <span style="color:#5F5A54;font-size:13px;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">· ${escapeHtml(formatWhen(due, lang))}</span></p>
        ${hint ? `<p style="margin:0;color:#5F5A54;font-size:13px;line-height:1.6;">${escapeHtml(hint)}</p>` : ''}
      </div>`;
    }).join('');
    const n = items.length;
    const one = core.maintenanceName(items[0], lang);
    const rhythmTitle = core.pick({ et: 'Kodu rütm', en: 'Home rhythm', ru: 'Ритм дома' }, lang);
    const rhythmBody = n === 1 ? one : core.pick({ et: `${n} tööd sel kuul`, en: `${n} jobs this month`, ru: `${n} ${core.ruPlural(n, 'дело', 'дела', 'дел')} в этом месяце` }, lang);
    return {
      subject: core.pick({
        et: `SUKODA | Kodu rütm: ${n === 1 ? one : `${n} tööd sel kuul`}`,
        en: `SUKODA | Home rhythm: ${n === 1 ? one : `${n} jobs this month`}`,
        ru: `SUKODA | Ритм дома: ${n === 1 ? one : `${n} ${core.ruPlural(n, 'дело', 'дела', 'дел')} в этом месяце`}`,
      }, lang),
      push: push.message({ type: 'rhythm_due', lang, title: rhythmTitle, body: rhythmBody, url: PORTAL_URL }),
      html: wrap(
        H2(core.pick({ et: 'Kodu rütm', en: 'Home rhythm', ru: 'Ритм дома' }, lang))
        + P(core.pick({
          et: `${escapeHtml(primaryAddress(order) || 'Sinu kodu')}: need tööd tuleks teha järgmise kahe nädala jooksul. Tee ise ja märgi rakenduses tehtuks või telli töö rakenduse kaudu.`,
          en: `${escapeHtml(primaryAddress(order) || 'Your home')}: these jobs are due within the next two weeks. Do them yourself and tick them off in the app, or order the job in the app.`,
          ru: `${escapeHtml(primaryAddress(order) || 'Ваш дом')}: эти дела нужно сделать в ближайшие две недели. Сделайте сами и отметьте в приложении или закажите работу в приложении.`,
        }, lang))
        + `<div style="background:#FFFFFF;padding:8px 28px 12px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</div>`
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение' }, lang)}</a></div>`
        + P(core.pick({
          et: 'Iga töö kohta saadame ühe meeldetuletuse. Rakenduses saad sagedust muuta või töö nimekirjast eemaldada.',
          en: 'You get one reminder per job. Change how often it repeats or remove the job in the app.',
          ru: 'По каждому делу приходит одно напоминание. Частоту можно изменить или убрать дело из списка в приложении.',
        }, lang), 'font-size:12px;'),
        lang,
      ),
    };
  }

  /**
   * Daily: households with anything due within 14 days get one e-mail listing all of it.
   * Idempotent per item via remindedFor === nextDueAt; ticking an item off resets it.
   */
  async function sendMaintenanceReminders() {
    const cutoff = todayTallinnStr(14);
    const snap = await db.collection('orders').where('maintenanceNextDue', '<=', cutoff).get();
    let sent = 0;
    const byProvider = new Map(); // providerId → [{ order, item, ref }]
    for (const doc of snap.docs) {
      const order = doc.data();
      if (!['paid', 'cancelling'].includes(order.status)) continue;
      const items = Array.isArray(order.maintenance) ? order.maintenance : [];
      const due = items.filter((it) => it.nextDueAt <= cutoff && it.remindedFor !== it.nextDueAt);
      if (!due.length) continue;
      // Items the housekeeper owns go to her, in one mail across all her homes — the household hears when it is done
      const forProvider = order.providerId ? due.filter((it) => it.doneBy === 'provider') : [];
      const forHome = due.filter((it) => !forProvider.includes(it));
      const marked = new Set();
      if (forHome.length && order.maintenanceReminders !== false) {
        try {
          await notifyOrder(order, maintenanceReminderEmail({ order, items: forHome, lang: langOf(order) }));
          forHome.forEach((it) => marked.add(it.id));
          sent++;
        } catch (e) { console.error('sendMaintenanceReminders failed for', doc.id, e); }
      } else if (forHome.length) {
        forHome.forEach((it) => marked.add(it.id)); // reminders off: skip silently, do not re-check every week
      }
      for (const it of forProvider) {
        if (!byProvider.has(order.providerId)) byProvider.set(order.providerId, []);
        byProvider.get(order.providerId).push({ order, item: it, ref: doc.ref });
      }
      if (marked.size) await doc.ref.update({ maintenance: items.map((it) => (marked.has(it.id) ? { ...it, remindedFor: it.nextDueAt } : it)) });
    }
    let providers = 0;
    for (const [providerId, entries] of byProvider) {
      const provider = await loadProvider(providerId);
      if (!provider) continue;
      try {
        const providerMail = providerMaintenanceReminderEmail({ provider, entries });
        await sendEmail({ to: providerReplyTo(provider) || provider.email, subject: providerMail.subject, html: providerMail.html });
        await deliverMailPush(provider, providerMail);
        providers++;
        const refs = new Map();
        for (const e of entries) { if (!refs.has(e.ref.path)) refs.set(e.ref.path, { ref: e.ref, ids: new Set() }); refs.get(e.ref.path).ids.add(e.item.id); }
        for (const { ref, ids } of refs.values()) {
          const fresh = (await ref.get()).data();
          const items = Array.isArray(fresh.maintenance) ? fresh.maintenance : [];
          await ref.update({ maintenance: items.map((it) => (ids.has(it.id) ? { ...it, remindedFor: it.nextDueAt } : it)) });
        }
      } catch (e) { console.error('sendMaintenanceReminders provider mail failed', providerId, e); }
    }
    console.log(`sendMaintenanceReminders: ${sent} households, ${providers} providers`);
    return { sent, providers };
  }

  function euroLabel(cents) {
    const n = Math.round(Number(cents) || 0) / 100;
    if (n <= 0) return null;
    return (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')) + ' €';
  }

  /** Services this home's gift covers today. Windows and a deep clean stay paid. */
  function giftedServiceIds(order, ids, usedIds) {
    const today = todayTallinnStr();
    const out = [];
    for (const id of ids) {
      const svc = core.getService(id);
      if (!svc) continue;
      const tm = termsFor(order, svc.category);
      if (!tm || !tm.included) continue;
      if (tm.until && tm.until < today) continue;
      if (svc.id === 'deep-clean' || svc.id === 'windows') continue;
      if (core.giftSpent(svc.id, usedIds)) continue;
      if (termsCover(tm, svc) || (tm.quota && (svc.id === 'extra-clean' || svc.id === 'regular' || svc.id === 'small-repairs'))) out.push(svc.id);
    }
    return out;
  }

  async function usedServiceIds(orderId) {
    const snap = await db.collection('serviceRequests').where('orderId', '==', orderId).limit(40).get();
    const closed = new Set(['cancelled', 'declined', 'rejected', 'awaiting_payment']);
    const used = [];
    snap.docs.forEach((d) => {
      const data = d.data() || {};
      if (closed.has(String(data.status || ''))) return;
      if (data.serviceId) used.push(String(data.serviceId));
    });
    return used;
  }

  async function quoteForOrder(order, orderId, serviceId, addonIds, lead, pay, availability) {
    const ids = [serviceId].concat(addonIds || []);
    const used = orderId ? await usedServiceIds(orderId) : [];
    // Rows the home's cleaner ticked "Hinnas sees" cost nothing extra; only her own clients, who never pay SUKODA by card
    let coveredIds = giftedServiceIds(order, ids, used).concat(ids.filter((id) => core.cleanerIncludedFor(order, availability, id)));
    if (pay) coveredIds = coveredIds.filter((id) => id !== 'extra-clean' && id !== 'regular');
    return core.orderQuote({
      serviceId,
      addonIds,
      coveredIds,
      sponsorCentsAvailable: core.sponsorRemainingCents(order.sponsor, todayTallinnStr()),
      ownerKind: core.ownerKindOf(order),
      today: todayTallinnStr(),
      leadDays: lead,
      lang: langOf(order),
    });
  }

  async function finishRequest({ order, orderId, provider, svc, kind, ref, request, lang, price }) {
    let placed = false;
    if (!core.providerBroughtHome(order) && kind === 'visit' && request.preferredDate && provider?.id && core.windowStartTime(request.timeWindow)
      && core.canAutoPlaceVisit({
        preferredDate: request.preferredDate,
        timeWindow: request.timeWindow,
        todayStr: todayTallinnStr(),
        availability: provider.availability,
        awayPeriods: provider.awayPeriods,
      })) {
      try {
        const start = new Date(tallinnLocalDateTimeToISOString(request.preferredDate, core.windowStartTime(request.timeWindow)));
        const durationMin = svc?.durationMin || 120;
        if (!Number.isNaN(start.getTime()) && start.getTime() > Date.now()) {
          const end = new Date(start.getTime() + durationMin * 60000);
          const conflicts = await slotConflicts(provider.id, orderId, start, end);
          if (!conflicts.length) {
            const booking = await createVisit({
              order, orderId, provider, start, durationMin,
              note: request.note || '',
              customerNote: request.note || '',
              source: 'request',
              serviceId: svc.id,
              price: price || null,
              requestId: ref.id,
            });
            await ref.update({
              status: 'confirmed',
              bookingId: booking.id,
              scheduledAt: Timestamp.fromDate(start),
              confirmedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            request.status = 'confirmed';
            request.bookingId = booking.id;
            placed = true;
            await sendVisitNotification('confirmed', { order, booking, provider });
          }
        }
      } catch (err) {
        console.error('place visit failed', err && err.message);
      }
    }
    if (!placed) {
      await notifyRequest(order, request, requestReceivedEmail({ order, request, requestId: ref.id, providerName: provider?.name || '', lang }), { replyTo: PORTAL_REPLY_TO });
    }
    const providerMail = providerNewRequestEmail({ order, request, placed });
    const providerTo = providerReplyTo(provider);
    if (providerTo) {
      await sendEmail({ to: providerTo, ...providerMail });
      await deliverMailPush(provider, providerMail);
    }
    if (providerTo !== NOTIFICATION_EMAIL) await sendEmail({ to: NOTIFICATION_EMAIL, ...providerMail, subject: `${providerMail.subject}${providerTo ? '' : ' (suunamata — SUKODA käsitleb)'}` });
    return placed;
  }

  async function completeHomePayment(session) {
    const requestId = String(session?.metadata?.request_id || '');
    if (!requestId) return;
    const ref = db.collection('serviceRequests').doc(requestId);
    const doc = await ref.get();
    if (!doc.exists) return;
    const stored = doc.data();
    if (stored.status !== 'awaiting_payment') return;
    if (!core.homePaymentReady(session, stored.payment)) return;
    const orderSnap = await db.collection('orders').doc(stored.orderId).get();
    if (!orderSnap.exists) return;
    const order = orderSnap.data();
    const provider = stored.providerId ? await loadProvider(stored.providerId) : null;
    const svc = core.getService(stored.serviceId);
    const payment = {
      ...(stored.payment || {}),
      status: 'paid',
      checkoutSessionId: session.id || '',
      paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : '',
      paidAt: FieldValue.serverTimestamp(),
    };
    await ref.update({ payment, updatedAt: FieldValue.serverTimestamp() });
    const request = { ...stored, payment, createdAt: stored.createdAt?.toDate?.() || new Date() };
    const placed = await finishRequest({
      order,
      orderId: stored.orderId,
      provider,
      svc,
      kind: request.type === 'reschedule' ? 'visit' : core.serviceKind(stored.serviceId),
      ref,
      request,
      lang: stored.lang || langOf(order),
      price: euroLabel(payment.residentCents),
    });
    if (!placed) await ref.update({ status: 'requested', updatedAt: FieldValue.serverTimestamp() });
    const sponsorCents = Math.round(Number(payment.sponsorCents) || 0);
    if (sponsorCents > 0) {
      await db.collection('orders').doc(stored.orderId).update({
        'sponsor.usedCents': FieldValue.increment(sponsorCents),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }

  const portalHandlers = {
    'GET /api/me/extras': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = req.query?.lang && core.LANGS.includes(req.query.lang) ? req.query.lang : langOf(order);
      const showPrices = !(order.billing === 'provider' || order.source === 'manual');
      const [provider, reqSnap, interestSnap] = await Promise.all([
        loadProvider(order.providerId),
        db.collection('serviceRequests').where('orderId', '==', orderId).orderBy('createdAt', 'desc').limit(30).get(),
        db.collection('serviceInterests').where('orderId', '==', orderId).get(),
      ]);
      try { await releaseOpenReschedules(reqSnap, order); } catch (e) { console.error('releaseOpenReschedules failed', e); }
      // Only the shop tied to this home: the cleaner's default shop is not shown to a home whose flowers are off
      const florist = order.floristId ? await loadProvider(order.floristId) : null;
      const routes = await routeRequest(order, provider);
      const avail = provider ? core.sanitizeAvailability(provider.availability || {}) : null;
      // Everyone who comes to this home, one entry per category with a named partner
      const partnerDocs = {};
      await Promise.all(Object.entries(routes).filter(([, pid]) => pid).map(async ([cat, pid]) => {
        partnerDocs[cat] = cat === 'cleaning'
          ? provider
          : cat === 'flowers'
            ? (florist || (pid === provider?.id ? provider : await loadProvider(pid)))
            : await loadProvider(pid);
      }));
      if (!partnerDocs.flowers && florist) partnerDocs.flowers = florist;
      const partners = Object.entries(partnerDocs).filter(([, p]) => p).map(([cat, p]) => ({
        category: cat,
        label: core.categoryLabel(cat, lang),
        name: p.name,
        contactName: p.contactName || '',
        businessName: p.businessName || '',
        phone: p.phone || '',
        email: p.email || '',
        // The shop of the housekeeper's standing flowers is hers to change, not the resident's (Marko, 4.12.2026)
        canDisconnect: cat !== 'warranty' && cat !== 'building' && !(cat === 'cleaning' && order.stripeSubscriptionId && order.subscriptionStatus === 'active') && !(cat === 'flowers' && core.standingFlowers(order)),
      }));
      res.status(200).json({
        viewer: auth.viewer || null,
        partners,
        // Developer after-sales white label: who runs this home's portal (name + project), UI only
        brand: order.brand && order.brand.name ? {
          name: String(order.brand.name), project: String(order.brand.project || ''), tagline: String(order.brand.tagline || ''), warrantyUntil: String(order.brand.warrantyUntil || ''),
          // 24h emergency line for the building (leak, power) — shown only when the developer has set one
          emergencyPhone: String(order.brand.emergencyPhone || ''),
          // Optional project picture (same-origin path or https URL); without it the header runs full width
          image: /^(\/|https:\/\/)/.test(String(order.brand.image || '')) ? String(order.brand.image) : '',
        } : null,
        // Services the household said it would want once a partner exists
        interests: [...new Set(interestSnap.docs.map((d) => d.data().serviceId))],
        contacts: Array.isArray(order.contacts) ? order.contacts : [],
        provider: provider ? {
          name: provider.name,
          businessName: provider.businessName || '',
          phone: provider.phone || '',
          email: provider.email,
          leadDays: avail ? avail.leadDays : 14,
          offeredExtras: avail ? avail.offeredExtras : core.CLEANER_EXTRA_IDS,
          // Her price line, her catalogue prices and the services she named, ordered as "other".
          // Prices go only to a home she brought; a home that came through SUKODA sees the price its card pays.
          ...core.residentProviderPrices(order, avail, lang),
          // The resident's Soovita screen shares the link the cleaner already has. No mail is sent.
          inviteUrl: provider.inviteCode ? `${SITE}/lunasta?code=${encodeURIComponent(provider.inviteCode)}` : '',
        } : null,
        florist: florist ? { name: florist.name, businessName: florist.businessName || '' } : null,
        source: order.source || 'stripe',
        showProvider: core.providerBroughtHome(order),
        // Partner-billed customers have prices agreed directly with their housekeeper — no SUKODA price hints
        showPrices,
        // Who handles each category for this home: a named partner, or SUKODA finds one
        // Garden has no place in an apartment unless someone actually offers it
        categories: Object.entries(core.SERVICE_CATEGORIES).filter(([id]) => !(id === 'garden' && order.homeProfile?.homeType === 'apartment' && !routes.garden)).map(([id, c]) => ({
          id, label: c[lang] || c.et,
          partnerName: partnerDocs[id]?.name || null,
          partnerBusiness: partnerDocs[id]?.businessName || '',
          terms: termsFor(order, id),
          priceLabel: priceLabelFor({ order, category: id, svc: null, lang, showPrices, availability: avail }),
          // Without a partner the household can only register interest — nothing is promised
          orderable: !!routes[id],
        })),
        catalogue: core.SERVICE_CATALOGUE.filter((s) => {
          if (!provider) return true;
          if (s.id === 'flowers' && order.floristId) return true;
          return core.cleanerOffersExtra(avail, s.id);
        }).map((s) => {
          const priceLabel = priceLabelFor({ order, category: effectiveCategory(s, routes), svc: s, lang, showPrices, availability: avail });
          return {
            id: s.id,
            kind: s.kind || 'visit',
            category: effectiveCategory(s, routes),
            categoryLabel: core.categoryLabel(effectiveCategory(s, routes), lang),
            name: s.name[lang] || s.name.et,
            // "Hind tunni järgi." has no place under a service that is in the price
            description: core.serviceDescription(s, lang, priceLabel.included === true),
            priceHint: core.residentPriceHint(order, avail, s, lang, showPrices),
            durationMin: s.durationMin,
            priceLabel,
          };
        }),
        flowers: flowerSettings(order, florist),
        timeWindows: Object.entries(core.TIME_WINDOWS).map(([id, w]) => ({ id, label: w[lang] || w.et })),
        requests: reqSnap.docs.filter((d) => d.data().status !== 'awaiting_payment').map((d) => {
          const r = serializeRequest(d.id, d.data());
          return { ...r, serviceName: requestName(d.data(), lang), timeWindowLabel: core.timeWindowLabel(r.timeWindow, lang) };
        }),
        maxContacts: core.MAX_CONTACTS,
        maxOpenRequests: MAX_OPEN_REQUESTS,
        away: liveAway(order),
        maxAwayDays: core.MAX_AWAY_DAYS,
        maintenance: serializeMaintenance(order, lang, { routes, provider, partners: partnerDocs }),
      });
    },

    /**
     * Hooldusrütm: add a suggested or custom item, tick one off, change interval, or drop it.
     * body: { action: 'add'|'done'|'update'|'remove', ... }
     */
    'POST /api/me/maintenance': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-maintenance', 30, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = langOf(order);
      const b = req.body || {};
      const [routes, provider] = await Promise.all([routeRequest(order), loadProvider(order.providerId)]);
      const ctx = { routes, provider };
      if (b.action === 'reminders') {
        await db.collection('orders').doc(orderId).update({ maintenanceReminders: b.enabled !== false, updatedAt: FieldValue.serverTimestamp() });
        return res.status(200).json({ success: true, maintenance: serializeMaintenance({ ...order, maintenanceReminders: b.enabled !== false }, lang, ctx) });
      }
      const r = applyMaintenanceAction(order, b, { by: 'home', lang });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      await db.collection('orders').doc(orderId).update({ maintenance: r.items, maintenanceNextDue: core.maintenanceNextDue(r.items), updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, maintenance: serializeMaintenance({ ...order, maintenance: r.items }, lang, ctx) });
    },

    /** Kodu dokumendid: links (contracts, manuals, warranties, work done) kept with the home */
    'POST /api/me/lang': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-lang', 20, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const lang = core.langOf(req.body?.lang);
      await db.collection('orders').doc(auth.orderId).update({ lang, updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, lang });
    },

    /** Home type drives which upkeep is suggested (gutters and chimney only make sense for a house) */
    'POST /api/me/home-type': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const homeType = String(req.body?.homeType || '');
      if (!core.HOME_TYPES.includes(homeType)) return res.status(400).json({ error: 'Unknown home type' });
      await db.collection('orders').doc(orderId).update({ 'homeProfile.homeType': homeType, updatedAt: FieldValue.serverTimestamp() });
      const [routes, provider] = await Promise.all([routeRequest(order), loadProvider(order.providerId)]);
      res.status(200).json({ success: true, maintenance: serializeMaintenance({ ...order, homeProfile: { ...(order.homeProfile || {}), homeType } }, langOf(order), { routes, provider }) });
    },

    'POST /api/me/away': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-away', 10, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      if (order.status !== 'paid') return res.status(400).json({ error: langOf(order) === 'et' ? 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.' : 'Your home is not active right now. Write to tere@sukoda.ee.' });
      const provider = await loadProvider(order.providerId);
      const r = await addAwayPeriod({ orderRef: db.collection('orders').doc(orderId), order, input: req.body || {}, provider, by: 'customer' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      res.status(200).json({ success: true, ...r, away: liveAway({ ...order, awayPeriods: [...(order.awayPeriods || []), { ...r.period }] }) });
    },

    'POST /api/me/away/remove': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const provider = await loadProvider(order.providerId);
      const r = await removeAwayPeriod({ orderRef: db.collection('orders').doc(orderId), order, periodId: String(req.body?.periodId || ''), provider, by: 'customer' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      res.status(200).json({ success: true, ...r });
    },

    'GET /api/me/homes': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const homes = await homesForViewer(auth.viewer?.email);
      res.status(200).json({
        homes: homes.map((h) => ({ ...h, current: h.id === auth.orderId })),
      });
    },

    'POST /api/me/homes/open': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const email = core.normalizeEmail(auth.viewer?.email);
      const orderId = String(req.body?.orderId || '').slice(0, 80);
      const homes = await homesForViewer(email);
      const home = homes.find((h) => h.id === orderId);
      if (!home) return res.status(404).json({ error: 'Not found' });
      const snap = await db.collection('orders').doc(orderId).get();
      if (!snap.exists) return res.status(404).json({ error: 'Not found' });
      const order = snap.data();
      const exp = Timestamp.fromDate(core.sessionExpiresAt(new Date()));
      const { raw, hash } = newToken();
      if (home.role === 'owner') {
        await snap.ref.update({ sessionTokenHash: hash, sessionTokenExpiresAt: exp });
      } else {
        const contact = (order.contacts || []).find((c) => core.normalizeEmail(c.email) === email);
        await db.collection('portalSessions').doc(hash).set({
          orderId,
          email,
          name: contact?.name || auth.viewer?.name || '',
          expiresAt: exp,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      res.status(200).json({ token: raw });
    },

    /** Connect an open specialist from the directory to a category on this home, optionally sending a first request. */
    'POST /api/me/providers/connect': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-connect', 10, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = langOf(order);
      if (order.status !== 'paid') return res.status(400).json({ error: 'Inactive home' });
      const b = req.body || {};
      const category = String(b.category || '');
      const catDef = core.SERVICE_CATEGORIES[category];
      if (!catDef || category === 'warranty' || category === 'building') {
        return res.status(400).json({ error: 'Invalid category' });
      }
      const provider = await loadProvider(docId(b.providerId));
      const card = core.publicProviderCard(provider);
      if (!card || !card.services.includes(category)) {
        return res.status(404).json({ error: core.pick({
          et: 'See spetsialist ei võta praegu uusi kodusid vastu.',
          en: 'This specialist is not taking new homes right now.',
          ru: 'Этот специалист сейчас не берёт новые дома.',
        }, lang) });
      }
      const plan = core.effectivePlan(provider);
      const limit = core.planLimit(plan);
      if (limit !== Infinity) {
        const homes = activeHomeCount(ownClients(await loadProviderOrders(provider.id), provider.id));
        if (homes >= limit && order[catDef.orderField] !== provider.id) {
          return res.status(409).json({ error: core.pick({
            et: 'Selle spetsialisti graafik on praegu täis. Vali keegi teine või kutsu oma inimene.',
            en: 'This specialist’s schedule is currently full. Pick someone else or invite your own person.',
            ru: 'График этого специалиста сейчас заполнен. Выберите другого или пригласите своего специалиста.',
          }, lang) });
        }
      }
      await db.collection('orders').doc(orderId).update({
        [catDef.orderField]: provider.id,
        [catDef.nameField]: provider.name || '',
        [`connectedProviders.${category}`]: { providerId: provider.id, at: FieldValue.serverTimestamp(), via: 'directory' },
        updatedAt: FieldValue.serverTimestamp(),
      });

      const note = str(b.note, 500);
      const svc = (b.serviceId && core.getService(b.serviceId)?.category === category ? core.getService(b.serviceId) : null)
        || core.SERVICE_CATALOGUE.find((s) => s.category === category && (s.kind || 'visit') === 'visit');
      let createdReq = null;
      if (svc && note.length >= 3) {
        let preferredDate = null;
        if (b.preferredDate && core.parseDateStr(b.preferredDate) && b.preferredDate >= todayTallinnStr(0)) {
          preferredDate = b.preferredDate;
        }
        const timeWindow = core.TIME_WINDOWS[b.timeWindow] ? b.timeWindow : 'any';
        const senderName = str(auth.viewer?.name, 120) || primaryName(order) || '';
        const senderEmail = core.normalizeEmail(auth.viewer?.email) || primaryEmail(order);
        const reqData = {
          orderId,
          providerId: provider.id,
          providerName: provider.name || null,
          customerName: senderName || primaryName(order) || '',
          customerEmail: primaryEmail(order),
          submittedBy: { name: senderName, email: senderEmail },
          customerPhone: order.customer?.phone || '',
          address: primaryAddress(order),
          serviceId: svc.id,
          category,
          preferredDate,
          timeWindow,
          note,
          access: str(b.access, 400) || core.pick({ et: 'Olen sel ajal kodus.', en: 'I will be home.', ru: 'Я буду дома.' }, lang),
          urgent: false,
          messages: [{ id: core.randomId(), by: 'client', name: senderName, text: note, at: new Date() }],
          status: 'requested',
          lang,
          source: 'portal',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        const reqRef = await db.collection('serviceRequests').add(reqData);
        const request = { ...reqData, createdAt: new Date() };
        const updatedOrder = { ...order, [catDef.orderField]: provider.id, [catDef.nameField]: provider.name || '' };
        await finishRequest({ order: updatedOrder, orderId, provider, svc, kind: svc.kind || 'visit', ref: reqRef, request, lang, price: null });
        createdReq = { ...serializeRequest(reqRef.id, request), serviceName: core.serviceName(svc.id, lang) };
      }
      res.status(200).json({ success: true, providerName: provider.name, request: createdReq });
    },

    /** Disconnect a specialist from a category on this home so the household stays in control. */
    'POST /api/me/providers/disconnect': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-disconnect', 10, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      if (!auth.viewer?.primary || portalRole(auth) !== 'owner') return res.status(403).json({ error: 'Forbidden' });
      const { orderId, order } = auth;
      const category = String(req.body?.category || '');
      const catDef = core.SERVICE_CATEGORIES[category];
      if (!catDef || category === 'warranty' || category === 'building') {
        return res.status(400).json({ error: 'Invalid category' });
      }
      if (category === 'cleaning' && order.stripeSubscriptionId && order.subscriptionStatus === 'active') {
        return res.status(400).json({ error: 'Active subscription' });
      }
      if (category === 'flowers' && core.standingFlowers(order)) return res.status(400).json({ error: 'Standing flowers' });
      const prevProviderId = order[catDef.orderField];
      if (!prevProviderId) return res.status(200).json({ success: true });
      const upcoming = await upcomingBookingsForOrder(orderId);
      for (const u of upcoming) {
        if (u.providerId === prevProviderId) {
          await db.collection('bookings').doc(u.id).update({
            status: 'cancelled',
            cancelReason: 'Kodu lõpetas koostöö',
            cancelledBy: 'client',
            cancelledAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
      const patch = {
        [catDef.orderField]: null,
        [catDef.nameField]: '',
        [`connectedProviders.${category}`]: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (category === 'cleaning' || order.schedule?.providerId === prevProviderId) {
        patch['schedule.active'] = false;
      }
      await db.collection('orders').doc(orderId).update(patch);
      res.status(200).json({ success: true });
    },

    'POST /api/me/handover': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-handover', 5, 600000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      if (!auth.viewer?.primary || portalRole(auth) !== 'owner') return res.status(403).json({ error: 'Forbidden' });
      if (req.body?.confirm !== true) return res.status(400).json({ error: 'confirm' });
      const { orderId, order } = auth;
      const sale = core.saleCustomer(order, req.body || {});
      if (sale.error) return res.status(400).json({ error: sale.error });
      const { raw, hash } = newToken();
      const address = sale.customer.address || '';
      const url = `https://sukoda.ee/minu?token=${raw}`;
      try {
        await sendEmail({
          to: sale.customer.email,
          ...handoverMail({ order, name: primaryName(order) || sale.customer.name, address, url, lang: langOf(order) }),
        });
      } catch (e) {
        console.error('handover mail failed', orderId, e);
        return res.status(502).json({ error: 'mail' });
      }
      const ref = db.collection('orders').doc(orderId);
      await ref.update({
        customer: sale.customer,
        contacts: [],
        contactEmails: [],
        homeProfile: sale.homeProfile,
        sessionTokenHash: hash,
        sessionTokenExpiresAt: Timestamp.fromDate(core.sessionExpiresAt(new Date())),
        handedOverAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await deleteHomeRequests(orderId);
      let cardStopped = false;
      if (order.stripeSubscriptionId && order.subscriptionStatus === 'active') {
        try {
          await getStripe().subscriptions.update(order.stripeSubscriptionId, { cancel_at_period_end: true });
          await ref.update({ subscriptionStatus: 'cancelling', updatedAt: FieldValue.serverTimestamp() });
          cardStopped = true;
        } catch (e) {
          console.error('handover card stop failed', orderId, e);
        }
      }
      res.status(200).json({ success: true, mailed: true, cardStopped });
    },

    'POST /api/me/contacts': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      if (!auth.viewer?.primary || portalRole(auth) !== 'owner') return res.status(403).json({ error: 'Forbidden' });
      const { orderId, order } = auth;
      const c = core.sanitizeContacts(req.body?.contacts);
      if (c.error) return res.status(400).json({ error: c.error });
      const contacts = c.contacts.filter((x) => x.email !== primaryEmail(order));
      await db.collection('orders').doc(orderId).update({ contacts, contactEmails: contactEmailsOf(contacts), updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, contacts });
    },

    'POST /api/me/requests/quote': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      let lead = 14;
      let availability = null;
      if (auth.order.providerId) {
        const providerSnap = await db.collection('providers').doc(auth.order.providerId).get();
        availability = providerSnap.exists ? providerSnap.data()?.availability || null : null;
        const saved = availability?.leadDays;
        if (Number.isInteger(saved)) lead = saved;
      }
      const quote = await quoteForOrder(auth.order, auth.orderId, req.body?.serviceId, core.telliAddons(req.body?.addonIds), lead, req.body?.pay === true, availability);
      res.status(200).json({ ...quote, reason: 'preview' });
    },

    'POST /api/me/requests': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-requests', 10, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = langOf(order);
      const b = req.body || {};

      const svc = core.getService(b.serviceId);
      if (!svc) return res.status(400).json({ error: 'Unknown service' });
      if (order.status !== 'paid') return res.status(400).json({ error: lang === 'et' ? 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.' : 'Your home is not active right now. Write to tere@sukoda.ee.' });

      let preferredDate = null;
      if (b.preferredDate) {
        const d = core.parseDateStr(b.preferredDate);
        if (!d) return res.status(400).json({ error: 'Invalid preferredDate' });
        const today = todayTallinnStr(0);
        const max = todayTallinnStr(120);
        if (b.preferredDate < today) return res.status(400).json({ error: lang === 'et' ? 'See päev on juba möödas. Vali päev tulevikus.' : 'That day has already passed. Pick a day in the future.' });
        if (b.preferredDate > max) return res.status(400).json({ error: lang === 'et' ? 'Vali päev järgmise 4 kuu sees' : 'Pick a day within the next 4 months' });
        preferredDate = b.preferredDate;
      }
      const timeWindow = core.TIME_WINDOWS[b.timeWindow] ? b.timeWindow : 'any';
      // A service the cleaner named herself: its name and price come from her settings, not from the client
      let ownService = null;
      if (svc.id === 'other' && b.ownServiceId && order.providerId) {
        const own = await loadProvider(order.providerId);
        const row = core.sanitizeAvailability(own?.availability || {}).ownServices.find((x) => x.id === String(b.ownServiceId));
        if (row) ownService = row;
      }
      const note = ownService ? str([ownService.name, str(b.note, 400)].filter(Boolean).join('. '), 500) : str(b.note, 500);
      const access = str(b.access, 400);
      const urgent = b.urgent === true;
      const kind = svc.kind || 'visit';
      if (!ownService && (svc.id === 'other' || kind !== 'visit') && note.length < 5) return res.status(400).json({ error: lang === 'et' ? (kind === 'question' ? 'Kirjuta oma küsimus' : 'Kirjelda, mis on katki ja kus') : (kind === 'question' ? 'Write your question' : 'Describe what is wrong and where') });
      if (kind === 'question') preferredDate = null;

      const homeProvider = order.providerId ? await loadProvider(order.providerId) : null;
      const routes = await routeRequest(order, homeProvider);
      const category = effectiveCategory(svc, routes);
      const providerId = routes[category] || null;
      if (!providerId && kind === 'visit') {
        // No partner yet: this is interest, not a booking. The household is told the service is not here.
        const serviceName = core.serviceName(svc.id, 'et');
        const when = preferredDate
          ? [formatWhen(core.parseDateStr(preferredDate), 'et'), timeWindow && timeWindow !== 'any' ? core.timeWindowLabel(timeWindow, 'et') : ''].filter(Boolean).join(', ')
          : '';
        const summary = core.interestSummary({ serviceName, note, when });
        const existing = await db.collection('serviceInterests').where('orderId', '==', orderId).limit(20).get();
        const match = existing.docs.find((d) => d.data().serviceId === svc.id) || null;
        const row = {
          orderId, serviceId: svc.id, category, note, preferredDate: preferredDate || null, timeWindow,
          customerName: primaryName(order) || '', customerEmail: primaryEmail(order), address: primaryAddress(order), city: order.customer?.city || '', lang,
        };
        const prevNote = match ? String(match.data().note || '') : null;
        if (!match) {
          await db.collection('serviceInterests').add({ ...row, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        } else {
          await match.ref.update({ ...row, updatedAt: FieldValue.serverTimestamp() });
        }
        if (!match || (note && note !== prevNote)) {
          const who = escapeHtml(primaryName(order) || primaryEmail(order));
          await sendEmail({
            to: NOTIFICATION_EMAIL,
            subject: `SUKODA | Huvi: ${serviceName} — ${primaryName(order) || primaryEmail(order)}`,
            html: wrap(H2('Huvi teenuse vastu') + P(`${who} (${escapeHtml(primaryAddress(order) || '')}). ${escapeHtml(summary)}`) + P('Seda teenust kodul veel ei ole. Kui leiad tegija, määra ta admin-konsoolis ja anna kliendile teada.', 'font-size:12px;'), 'et'),
          });
        }
        return res.status(200).json({ success: true, interest: true, serviceId: svc.id });
      }

      const openSnap = await db.collection('serviceRequests').where('orderId', '==', orderId).where('status', '==', 'requested').get();
      if (openSnap.size >= MAX_OPEN_REQUESTS) return res.status(429).json({ error: lang === 'et' ? 'Sul on juba mitu vastuseta soovi. Oota vastust või tühista mõni soov.' : 'You already have several open requests. Wait for a reply or cancel one of them.' });
      const provider = providerId === homeProvider?.id ? homeProvider : await loadProvider(providerId);
      if (preferredDate && kind === 'visit' && svc.category === 'cleaning' && !urgent) {
        const today = todayTallinnStr();
        const leadDays = provider?.availability?.leadDays;
        let upcomingVisitDates = [];
        const earliest = core.earliestBookableDate(today, leadDays);
        if (timeWindow !== 'with-visit' && earliest && preferredDate < earliest) {
          const upcoming = await upcomingBookingsForOrder(orderId);
          upcomingVisitDates = upcoming.map((u) => tallinnDateStr(toDate(u.scheduledAt))).filter(Boolean);
        }
        if (!core.isDateAllowedForRequest({ preferredDate, timeWindow, todayStr: today, leadDays, category: svc.category, kind, urgent, upcomingVisitDates })) {
          return res.status(400).json({ error: core.pick({
            et: `Esimene vaba päev on ${earliest}. Vali see päev või hilisem.`,
            en: `The first open day is ${earliest}. Pick that day or a later one.`,
            ru: `Первый свободный день: ${earliest}. Выберите этот день или более поздний.`,
          }, lang) });
        }
      }

      const senderName = str(auth.viewer?.name, 120) || primaryName(order) || '';
      const senderEmail = core.normalizeEmail(auth.viewer?.email) || primaryEmail(order);
      const firstMsg = note ? [{ id: core.randomId(), by: 'client', name: senderName, text: note, at: new Date() }] : [];
      const addonIds = svc.category === 'cleaning' ? core.telliAddons(b.addonIds) : [];
      const rhythm = svc.category === 'cleaning' ? core.residentRhythm(b.rhythm) : null;
      // The same quote as the preview. Her tick changes nothing here today: her own clients are never charged by card
      const quote = await quoteForOrder(order, orderId, svc.id, addonIds, provider?.availability?.leadDays, svc.category === 'cleaning' && b.pay === true, homeProvider?.availability);
      const ownClient = core.providerBroughtHome(order);
      if (!ownClient && quote.unpriced && kind === 'visit') {
        return res.status(400).json({ error: core.pick({
          et: 'Sellel teenusel ei ole veel hinda. Kirjuta soov „Muu soov“ alt ja saadame hinnapakkumise.',
          en: 'This service does not have a price yet. Send it under “Something else” and we will reply with a quote.',
          ru: 'У этой услуги ещё нет цены. Отправьте запрос через «Другое пожелание», и мы пришлём смету.',
        }, lang) });
      }
      const charge = core.chargeBeforeDispatch({
        ownClient, kind, unpriced: quote.unpriced, cardRequired: quote.cardRequired, residentCents: quote.residentCents, serviceId: svc.id,
      });
      // The amount the resident turned on the Lilled screen: the cleaner spends it and bills it in her month.
      const flowerPrice = svc.id === 'flowers' || addonIds.includes('flowers') ? core.flowerPrice(b.flowerAmount) : null;
      const data = {
        orderId,
        providerId: providerId || null,
        providerName: provider?.name || null,
        customerName: senderName || primaryName(order) || '',
        customerEmail: primaryEmail(order),
        submittedBy: { name: senderName, email: senderEmail },
        customerPhone: order.customer?.phone || '',
        address: primaryAddress(order),
        serviceId: svc.id,
        category,
        preferredDate,
        timeWindow,
        note,
        access,
        urgent,
        ...(addonIds.length ? { addons: addonIds } : {}),
        ...(rhythm ? { rhythm } : {}),
        ...(flowerPrice && svc.id === 'flowers' ? { price: flowerPrice } : {}),
        ...(flowerPrice && svc.id !== 'flowers' ? { flowerPrice } : {}),
        ...(ownService ? { ownService: { id: ownService.id, name: ownService.name }, ...(core.ownServiceRequestPrice(order, ownService) ? { price: core.ownServiceRequestPrice(order, ownService) } : {}) } : {}),
        messages: firstMsg,
        status: charge ? 'awaiting_payment' : 'requested',
        ...(charge ? { payment: { priceCents: quote.priceCents, residentCents: quote.residentCents, sponsorCents: quote.sponsorCents, currency: 'eur', status: 'pending' } } : {}),
        lang,
        source: 'portal',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      const ref = await db.collection('serviceRequests').add(data);
      const request = { ...data, createdAt: new Date() };

      if (charge) {
        try {
          const origin = String(req.headers.origin || 'https://sukoda.ee').replace(/\/$/, '');
          const paidName = (quote.lines || [])
            .filter((line) => !line.covered && line.cents)
            .map((line) => core.serviceName(line.id, lang))
            .filter(Boolean)
            .join(', ')
            .slice(0, 120) || core.serviceName(svc.id, lang).slice(0, 120);
          const session = await getStripe().checkout.sessions.create({
            mode: 'payment',
            locale: lang === 'en' ? 'en' : lang === 'ru' ? 'ru' : 'et',
            payment_method_types: ['card'],
            payment_intent_data: { capture_method: 'automatic' },
            customer_email: primaryEmail(order),
            line_items: [{
              price_data: {
                currency: 'eur',
                unit_amount: quote.residentCents,
                product_data: {
                  name: paidName,
                  description: [primaryAddress(order), preferredDate].filter(Boolean).join(' · ').slice(0, 200),
                },
              },
              quantity: 1,
            }],
            invoice_creation: { enabled: true },
            success_url: `${origin}/minu?makstud=1`,
            cancel_url: `${origin}/minu?makstud=0`,
            metadata: { kind: 'home_service', order_id: orderId, request_id: ref.id },
          });
          await ref.update({ 'payment.checkoutSessionId': session.id, updatedAt: FieldValue.serverTimestamp() });
          return res.status(200).json({ success: true, checkoutUrl: session.url });
        } catch (err) {
          console.error('home checkout failed', err && err.message);
          await ref.delete().catch(() => {});
          return res.status(500).json({ error: core.pick({
            et: 'Makse ei avanenud. Proovi uuesti.',
            en: 'The payment did not open. Try again.',
            ru: 'Оплата не открылась. Попробуйте снова.',
          }, lang) });
        }
      }

      await finishRequest({ order, orderId, provider, svc, kind, ref, request, lang, price: svc.id === 'flowers' ? flowerPrice : null });

      res.status(200).json({
        success: true,
        request: { ...serializeRequest(ref.id, request), serviceName: core.serviceName(svc.id, lang), createdAt: new Date().toISOString() },
        providerName: provider?.name || null,
      });
    },

    /** Partner-managed visit: customer proposes a new time, provider confirms */
    'POST /api/me/requests/reschedule': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-requests', 10, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = langOf(order);
      const b = req.body || {};

      const bookingRef = db.collection('bookings').doc(docId(b.bookingId));
      const bookingDoc = await bookingRef.get();
      if (!bookingDoc.exists || bookingDoc.data().orderId !== orderId) return res.status(404).json({ error: 'Booking not found' });
      const booking = bookingDoc.data();
      if (!core.visitCanMove(booking)) return res.status(400).json({ error: lang === 'et' ? 'Seda visiiti ei saa enam muuta. Visiit on tehtud või tühistatud.' : 'This visit can no longer be changed. It is done or cancelled.' });
      const providerId = booking.providerId || order.providerId || null;
      if (!providerId) return res.status(400).json({ error: lang === 'et' ? 'Sellel visiidil ei ole veel koduhoidjat. Kirjuta tere@sukoda.ee.' : 'This visit has no housekeeper yet. Write to tere@sukoda.ee.' });

      const d = core.parseDateStr(b.preferredDate);
      if (!d) return res.status(400).json({ error: 'Invalid preferredDate' });
      if (b.preferredDate < todayTallinnStr(0)) return res.status(400).json({ error: lang === 'et' ? 'See päev on juba möödas. Vali päev tulevikus.' : 'That day has already passed. Pick a day in the future.' });
      const preferredTime = core.parseClock(b.preferredTime);
      const timeWindow = preferredTime
        ? core.windowForClock(preferredTime)
        : (core.TIME_WINDOWS[b.timeWindow] && b.timeWindow !== 'with-visit' ? b.timeWindow : '');
      if (!preferredTime && !timeWindow) return res.status(400).json({ error: core.pick({ et: 'Vali kellaaeg.', en: 'Pick a time.', ru: 'Выберите время.' }, lang) });

      // One open reschedule request per visit
      const open = await db.collection('serviceRequests').where('orderId', '==', orderId).where('status', '==', 'requested').get();
      if (open.docs.some((x) => x.data().type === 'reschedule' && x.data().targetBookingId === bookingRef.id)) {
        return res.status(409).json({ error: lang === 'et' ? 'Sa oled sellele visiidile juba uut aega küsinud. Oota vastust.' : 'You have already asked for a new time for this visit. Wait for the reply.' });
      }

      const provider = await loadProvider(providerId);
      const senderName = str(auth.viewer?.name, 120) || primaryName(order) || '';
      const senderEmail = core.normalizeEmail(auth.viewer?.email) || primaryEmail(order);
      const data = {
        type: 'reschedule',
        orderId,
        providerId,
        providerName: provider?.name || null,
        targetBookingId: bookingRef.id,
        targetScheduledAt: booking.scheduledAt || null,
        customerName: senderName || primaryName(order) || '',
        customerEmail: primaryEmail(order),
        submittedBy: { name: senderName, email: senderEmail },
        customerPhone: order.customer?.phone || '',
        address: booking.address || primaryAddress(order),
        serviceId: null,
        // A partner visit (warranty call, handyman) keeps its own category so the desk and the portal colour it right
        category: core.getService(booking.serviceId)?.category || 'cleaning',
        preferredDate: b.preferredDate,
        ...(preferredTime ? { preferredTime } : {}),
        timeWindow: timeWindow || 'any',
        note: str(b.note, 500),
        status: 'requested',
        lang,
        source: 'portal',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      const ref = await db.collection('serviceRequests').add(data);
      const request = { ...data, createdAt: new Date() };
      await releaseVisitForNewTime(bookingRef, booking);

      await notifyRequest(order, request, requestReceivedEmail({ order, request, requestId: ref.id, providerName: provider?.name || '', lang }), { replyTo: PORTAL_REPLY_TO });
      const providerMail = providerNewRequestEmail({ order, request });
      const providerTo = providerReplyTo(provider) || NOTIFICATION_EMAIL;
      await sendEmail({ to: providerTo, ...providerMail });
      if (provider) await deliverMailPush(provider, providerMail);

      res.status(200).json({ success: true, request: { ...serializeRequest(ref.id, request), serviceName: requestName(request, lang), createdAt: new Date().toISOString() }, providerName: provider?.name || null });
    },

    /** The household writes on its own request; the provider is notified and answers from the desk */
    'POST /api/me/requests/message': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-req-msg', 30, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const ref = db.collection('serviceRequests').doc(docId(req.body?.requestId));
      const doc = await ref.get();
      if (!doc.exists || doc.data().orderId !== orderId) return res.status(404).json({ error: 'Not found' });
      const text = str(req.body?.text, 1500);
      if (text.length < 2) return res.status(400).json({ error: langOf(order) === 'et' ? 'Kirjuta sõnum' : 'Write a message' });
      const r = doc.data();
      if (r.status === 'cancelled') return res.status(400).json({ error: langOf(order) === 'et' ? 'See soov on tühistatud. Sõnumit ei saa enam saata.' : 'This request is cancelled. You cannot send a message any more.' });
      const name = auth.viewer?.name || primaryName(order) || '';
      const msg = await appendRequestMessage(ref, { by: 'client', name, text });
      // A follow-up on an answered or declined request puts it back on the partner's desk
      if (r.status === 'answered' || r.status === 'declined') {
        await ref.update({ status: 'requested', updatedAt: FieldValue.serverTimestamp() });
      }
      // "Paku teist aega" on the offer card turns the offer down. An ordinary message in the thread
      // ("the key is under the mat") leaves it standing.
      if (req.body?.declineProposal === true && r.proposal) {
        await ref.update({ proposal: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      }
      const provider = await loadProvider(r.providerId);
      const to = providerReplyTo(provider) || NOTIFICATION_EMAIL;
      await sendEmail({ to, ...requestMessageEmail({ toSide: 'provider', order, request: r, fromName: name, text, lang: 'et' }) });
      const fresh = await ref.get();
      res.status(200).json({ success: true, request: { ...serializeRequest(ref.id, fresh.data()), serviceName: requestName(fresh.data(), langOf(order)) }, message: { ...msg, at: msg.at.toISOString() } });
    },

    'POST /api/me/requests/cancel': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const ref = db.collection('serviceRequests').doc(docId(req.body?.requestId));
      const doc = await ref.get();
      if (!doc.exists || doc.data().orderId !== orderId) return res.status(404).json({ error: 'Not found' });
      const r = doc.data();
      if (r.status !== 'requested') return res.status(400).json({ error: langOf(order) === 'et' ? 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.' : 'This time is already confirmed. Write on the request and the housekeeper cancels the time.' });
      await ref.update({ status: 'cancelled', proposal: FieldValue.delete(), cancelledAt: FieldValue.serverTimestamp(), cancelledBy: 'client', updatedAt: FieldValue.serverTimestamp() });
      const provider = await loadProvider(r.providerId);
      const to = providerReplyTo(provider) || NOTIFICATION_EMAIL;
      await sendEmail({ to, subject: `SUKODA | Soov tühistatud: ${requestName(r, 'et')} — ${r.customerName || r.customerEmail}`, html: providerWrap('Soov tühistatud', `${escapeHtml(r.customerName || 'Klient')} tühistas oma soovi „${escapeHtml(requestName(r, 'et'))}“. Sul pole vaja midagi teha.`, '') });
      res.status(200).json({ success: true });
    },
    /**
     * "Sobib": the client takes the time the specialist offered and the visit is made. A second tap,
     * a lapsed offer or a slot taken meanwhile changes nothing and says so.
     */
    'POST /api/me/requests/accept-proposal': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-req-accept', 20, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = langOf(order);
      const ref = db.collection('serviceRequests').doc(docId(req.body?.requestId));
      const doc = await ref.get();
      if (!doc.exists || doc.data().orderId !== orderId) return res.status(404).json({ error: 'Not found' });
      const gone = { error: core.pick({ et: 'See pakkumine ei kehti enam. Kirjuta soovi juurde, mis aeg sulle sobib.', en: 'This suggested time is no longer open. Write on the request which time suits you.', ru: 'Это предложение больше не действует. Напишите в запросе, какое время вам подходит.' }, lang), code: 'PROPOSAL_GONE' };
      const provider = await loadProvider(doc.data().providerId);
      if (!provider) return res.status(409).json(gone);

      const claim = await claimRequest(ref, { needProposal: true });
      if (claim.state === 'busy') return res.status(409).json({ error: core.pick({ et: 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.', en: 'The time is being confirmed right now. Try again in a moment.', ru: 'Время подтверждается прямо сейчас. Повторите через минуту.' }, lang) });
      // Another family member already took the same offer: the visit exists, nothing to do
      if (claim.state === 'answered' && ['confirmed', 'completed'].includes(claim.request?.status) && claim.request.bookingId) return res.status(200).json({ success: true });
      if (claim.state !== 'ok') {
        if (claim.state === 'no-proposal' && claim.request?.proposal) await ref.update({ proposal: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }).catch(() => {});
        return res.status(409).json(gone);
      }
      const request = claim.request;
      const offer = request.proposal;
      const start = new Date(offer.startAt);
      const name = auth.viewer?.name || primaryName(order) || '';
      let result;
      try {
        result = await placeRequest({
          provider, order, reqRef: ref, request, start, durationMin: offer.durationMin,
          price: core.acceptedPrice(request, request.payment?.residentCents ? euroLabel(request.payment.residentCents) : ''),
          force: offer.force === true, by: 'client', byName: name,
        });
      } catch (e) {
        await releaseRequest(ref).catch(() => {});
        throw e;
      }
      if (result.error) {
        // The offer is void and the wish is back on the specialist's desk. Only a taken slot is
        // written into the thread as such; any other failure (the old visit is gone) says the offer is closed.
        await releaseRequest(ref, { proposal: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }).catch(() => {});
        if (result.code !== 'CONFLICT') return res.status(409).json(gone);
        const taken = { et: 'See aeg läks vahepeal täis.', en: 'That time was taken meanwhile.', ru: 'Это время уже занято.' };
        const next = { et: 'Kirjuta soovi juurde, mis aeg sulle sobib.', en: 'Write on the request which time suits you.', ru: 'Напишите в запросе, какое время вам подходит.' };
        try { await appendRequestMessage(ref, { by: 'client', name, text: core.pick(taken, lang) }); } catch (e) { console.error('accept thread note failed', e); }
        return res.status(409).json({ error: `${core.pick(taken, lang)} ${core.pick(next, lang)}`, code: 'PROPOSAL_GONE' });
      }
      const to = providerReplyTo(provider);
      if (to) {
        const said = `Aeg sobib: ${formatDate(start, 'et')}, ${formatTime(start)}. Visiit on sinu kalendris.`;
        const mail = requestMessageEmail({ toSide: 'provider', order, request, fromName: name, text: said, lang: 'et' });
        // The template has no push of its own; the specialist hears it the way she hears a new wish
        mail.push = push.message({ type: 'request_status', lang: core.langOf(provider), title: `${requestName(request, 'et')} · ${name || primaryName(order) || ''}`.trim(), body: said, url: `${HALDUS_URL}?tab=requests` });
        try { await sendEmail({ to, subject: mail.subject, html: mail.html }); await deliverMailPush(provider, mail); } catch (e) { console.error('accept notice to provider failed', e); }
      }
      const fresh = await ref.get();
      res.status(200).json({ success: true, booking: result.booking, request: { ...serializeRequest(ref.id, fresh.data()), serviceName: requestName(fresh.data(), lang) } });
    },
  };

  // ============================================================
  // /api/admin/providers — operator management
  // ============================================================

  const adminHandlers = {
    'GET /api/admin/providers': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const snap = await db.collection('providers').orderBy('createdAt', 'desc').limit(200).get();
      const providers = snap.docs.map((d) => serializeProvider({ id: d.id, ...d.data() }));
      // customer counts
      const counts = {};
      const orders = await db.collection('orders').where('status', 'in', ['paid', 'cancelling']).get();
      for (const d of orders.docs) {
        const o = d.data();
        if (o.providerId) counts[o.providerId] = (counts[o.providerId] || 0) + 1;
        if (o.floristId) counts[o.floristId] = (counts[o.floristId] || 0) + 1;
      }
      res.status(200).json({ providers: providers.map((p) => ({ ...p, customerCount: counts[p.id] || 0 })) });
    },

    /** Terms per category on a home (what is included, until when, what applies after, who bills) */
    'POST /api/admin/home-terms': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const orderRef = db.collection('orders').doc(docId(b.orderId));
      const orderDoc = await orderRef.get();
      if (!orderDoc.exists) return res.status(404).json({ error: 'Kodu ei leitud' });
      const input = b.terms && typeof b.terms === 'object' ? b.terms : {};
      const terms = {};
      for (const cat of Object.keys(core.SERVICE_CATEGORIES)) {
        const t = input[cat];
        if (!t || typeof t !== 'object') continue;
        const until = core.parseDateStr(t.until) ? t.until : null;
        const cleaned = { included: t.included === true, until, quota: str(t.quota, 80), after: str(t.after, 120), billedBy: str(t.billedBy, 120) };
        // Optional whitelist of covered service ids (e.g. only the regular clean is included, not the deep clean)
        const knownSvc = (s) => s && (s === 'regular' || core.getService(s)); // 'regular' = the scheduled clean itself (not a catalogue extra)
        const services = Array.isArray(t.services) ? t.services.map((s) => str(s, 40)).filter(knownSvc) : (typeof t.services === 'string' ? t.services.split(',').map((s) => s.trim()).filter(knownSvc) : []);
        if (services.length) cleaned.services = services;
        if (cleaned.included || cleaned.quota || cleaned.after || cleaned.billedBy) terms[cat] = cleaned;
      }
      await orderRef.update({ terms, updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, terms });
    },

    'POST /api/admin/providers': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const name = str(b.name, 120);
      const email = core.normalizeEmail(b.email);
      if (!name) return res.status(400).json({ error: 'Nimi on kohustuslik' });
      if (!core.isValidEmail(email)) return res.status(400).json({ error: 'E-posti aadress ei ole õige' });
      const dup = await db.collection('providers').where('email', '==', email).limit(1).get();
      if (!dup.empty) return res.status(409).json({ error: 'Selle e-postiga partner on juba olemas', providerId: dup.docs[0].id });
      const services = Array.isArray(b.services) ? b.services.filter((s) => Object.keys(core.SERVICE_CATEGORIES).includes(s) || s === 'other') : ['cleaning'];
      const ref = await db.collection('providers').add({
        name, email, phone: str(b.phone, 40), businessName: str(b.businessName, 160),
        notifyEmail: email, services: services.length ? services : ['cleaning'], status: 'active', lang: 'et',
        createdBy: 'admin', createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      let inviteUrl = null;
      if (b.sendInvite !== false) inviteUrl = await sendProviderMagicLink(await ref.get());
      const doc = await ref.get();
      res.status(200).json({ success: true, provider: serializeProvider({ id: doc.id, ...doc.data() }), inviteUrl });
    },

    'POST /api/admin/providers/invite': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const doc = await db.collection('providers').doc(docId(req.body?.providerId)).get();
      if (!doc.exists) return res.status(404).json({ error: 'Partnerit ei leitud' });
      const url = await sendProviderMagicLink(doc);
      res.status(200).json({ success: true, inviteUrl: url });
    },

    'POST /api/admin/providers/update': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const ref = db.collection('providers').doc(docId(b.providerId));
      const doc = await ref.get();
      if (!doc.exists) return res.status(404).json({ error: 'Partnerit ei leitud' });
      const update = { updatedAt: FieldValue.serverTimestamp() };
      if (b.name != null) update.name = str(b.name, 120);
      if (b.phone != null) update.phone = str(b.phone, 40);
      if (b.businessName != null) update.businessName = str(b.businessName, 160);
      if (b.status != null) update.status = b.status === 'disabled' ? 'disabled' : 'active';
      if (Array.isArray(b.services)) update.services = b.services.filter((s) => Object.keys(core.SERVICE_CATEGORIES).includes(s) || s === 'other');
      if (update.status === 'disabled') { update.sessionTokenHash = FieldValue.delete(); update.sessionTokenExpiresAt = FieldValue.delete(); }
      await ref.update(update);
      res.status(200).json({ success: true });
    },

    // ---- Invitation cards (kutsekaardid) per provider -----------
    'GET /api/admin/providers/cards': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const providerId = docId(req.query.providerId);
      const all = await loadPhysicalCards();
      const free = all.filter((c) => cardState(c.card) === 'free').length;
      const cards = providerId !== 'missing-id' ? await loadProviderCards(providerId) : [];
      res.status(200).json({ cards, freeCount: free, totalCount: all.length });
    },

    /** Assign printed cards to a provider: { providerId, codes?: string[] | string, count?: number } */
    'POST /api/admin/providers/cards': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const provider = await loadProvider(docId(b.providerId));
      if (!provider) return res.status(404).json({ error: 'Partnerit ei leitud' });
      const codes = Array.isArray(b.codes) ? b.codes : String(b.codes || '').split(/[\s,;]+/);
      const cleaned = codes.map((c) => String(c || '').trim()).filter(Boolean);
      const count = parseInt(b.count, 10) || 0;
      if (!cleaned.length && count <= 0) return res.status(400).json({ error: 'Anna koodid või vabade kaartide arv' });
      const { assigned, errors } = await assignCards({ provider, codes: cleaned, count });
      res.status(200).json({ success: true, assigned, errors, cards: await loadProviderCards(provider.id) });
    },

    /** Take an unused card back from a provider: { providerId, code } (body or query) */
    'DELETE /api/admin/providers/cards': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = { ...(req.query || {}), ...(req.body || {}) };
      const code = normalizeCardCode(b.code);
      const found = await findCardByCode(code);
      if (!found || !isPhysicalCard(found.card)) return res.status(404).json({ error: 'Koodi ei leitud' });
      if (cardState(found.card) === 'used') return res.status(409).json({ error: 'Kasutatud kaarti ei saa eemaldada' });
      if (b.providerId && found.card.assignedProviderId && found.card.assignedProviderId !== String(b.providerId)) return res.status(409).json({ error: 'Kaart on määratud teisele partnerile' });
      await found.ref.update({ assignedProviderId: FieldValue.delete(), assignedProviderName: FieldValue.delete(), assignedAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, code });
    },

    'POST /api/admin/assign-provider': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const orderRef = db.collection('orders').doc(docId(b.orderId));
      const orderDoc = await orderRef.get();
      if (!orderDoc.exists) return res.status(404).json({ error: 'Tellimust ei leitud' });
      // role = any service category; the order field comes from the category definition
      const role = core.SERVICE_CATEGORIES[b.role] ? b.role : 'cleaning';
      const field = core.SERVICE_CATEGORIES[role].orderField;
      const nameField = core.SERVICE_CATEGORIES[role].nameField || `${role}Name`;

      let provider = null;
      if (b.providerId) {
        provider = await loadProvider(String(b.providerId));
        if (!provider) return res.status(404).json({ error: 'Partnerit ei leitud' });
      }
      await orderRef.update({
        [field]: provider ? provider.id : null,
        [nameField]: provider ? provider.name : null,
        ...(role === 'flowers' && !provider ? { 'flowers.auto': false } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // Backfill providerId on this order's upcoming visits so they show in the provider's calendar
      let touched = 0;
      let upcoming = [];
      if (role === 'cleaning') {
        upcoming = await upcomingBookingsForOrder(orderRef.id);
        for (const u of upcoming) {
          await db.collection('bookings').doc(u.id).update({ providerId: provider ? provider.id : null, providerName: provider ? provider.name : null, updatedAt: FieldValue.serverTimestamp() });
          touched += 1;
        }
      }

      // Optional: introduce the provider to the household — portal link to the customer,
      // upcoming times (with calendar links) to everyone, both replying to the provider.
      let notified = false;
      if (b.notify === true && provider && role === 'cleaning') {
        const order = { ...orderDoc.data(), providerId: provider.id, providerName: provider.name };
        const lang = langOf(order);
        const portalUrl = await issueClientToken(orderRef);
        await sendCustomerMail(order, welcomeEmail({ order, providerName: provider.name, portalUrl, lang, role }), { replyTo: providerReplyTo(provider) });
        if (upcoming.length) {
          await notifyOrder(order, scheduleEmail({ order, bookings: upcoming.map((u) => ({ ...u, providerName: provider.name })), providerName: provider.name, lang }), { replyTo: PORTAL_REPLY_TO });
        }
        notified = true;
      }
      res.status(200).json({ success: true, updatedBookings: touched, notified });
    },
  };

  // ============================================================
  // Cron: keep schedule-generated visits topped up (daily 07:00 Tallinn)
  // ============================================================

  /** One morning push per provider who already has a live visit today. No e-mail. */
  async function sendMorningPushes(providerCache) {
    const today = todayTallinnStr(0);
    const from = new Date(tallinnLocalDateTimeToISOString(today, '00:00'));
    const to = new Date(new Date(tallinnLocalDateTimeToISOString(today, '23:59')).getTime() + 60000);
    const snap = await db.collection('bookings')
      .where('status', 'in', ['scheduled', 'confirmed'])
      .where('scheduledAt', '>=', Timestamp.fromDate(from))
      .where('scheduledAt', '<', Timestamp.fromDate(to))
      .get();
    const visits = [];
    for (const d of snap.docs) {
      const b = d.data();
      const when = toDate(b.scheduledAt);
      visits.push({
        id: d.id,
        providerId: b.providerId || '',
        orderId: b.orderId || '',
        status: b.status,
        date: when ? tallinnDateStr(when) : '',
      });
    }
    for (const row of core.morningRecipients(visits, today)) {
      const providerId = row.providerId;
      try {
        if (!providerCache[providerId]) providerCache[providerId] = await loadProvider(providerId);
        const provider = providerCache[providerId];
        if (!provider || provider.morningPushFor === today) continue;
        const result = await push.send('morning', {
          lang: langOf(provider),
          vars: { count: row.count },
          subscriptions: provider.pushSubscriptions,
          tokens: push.tokensFrom(provider),
          audience: 'provider',
          data: { url: `${HALDUS_URL}?tab=today` },
        });
        if (!result || !result.sent) continue;
        await db.collection('providers').doc(provider.id).update({ morningPushFor: today });
        provider.morningPushFor = today;
        console.log(`generateScheduledVisits: morning ${providerId} ${row.count}`);
      } catch (e) {
        console.error(`generateScheduledVisits: morning push failed for ${providerId}`, e);
      }
    }
  }

  const generateScheduledVisits = functions
    // 540 s is the 1st-gen maximum: the loop grows with the number of homes, and the default 60 s would cut it and the digest after it.
    .runWith({ secrets: SECRETS, timeoutSeconds: 540 }).region('europe-west1')
    .pubsub.schedule('0 7 * * *')
    .timeZone('Europe/Tallinn')
    .onRun(async () => {
      const providerCache = {};
      // The push counts today's visits and the loop adds visits from tomorrow on, so they run side by side:
      // a slow loop cannot hold back the 07:00 push, and a hung push endpoint cannot hold back the loop.
      const morning = sendMorningPushes(providerCache)
        .catch((e) => console.error('generateScheduledVisits: morning push failed', e));
      const snap = await db.collection('orders').where('schedule.active', '==', true).get();
      const digest = {}; // providerId → skipped[]
      if (snap.empty) console.log('generateScheduledVisits: nothing to do');
      for (const doc of snap.docs) {
        if (doc.get('status') !== 'paid' || doc.get('pausedAt')) continue;
        try {
          // A long run reaches a home minutes after the list was read: a schedule saved or switched off meanwhile must win.
          const order = (await doc.ref.get()).data();
          if (!order) continue;
          const schedProviderId = order.schedule?.providerId || order.providerId || null;
          if (schedProviderId && !providerCache[schedProviderId]) providerCache[schedProviderId] = await loadProvider(schedProviderId);
          const provider = providerCache[schedProviderId] || null;
          const { created, skipped } = await syncSchedule({ orderId: doc.id, order, provider });
          if (created.length) {
            await notifyOrder(order, scheduleEmail({ order, bookings: created, providerName: provider?.name || '', lang: langOf(order) }), { replyTo: PORTAL_REPLY_TO });
            console.log(`generateScheduledVisits: ${doc.id} +${created.length}`);
          }
          if (skipped.length && provider) {
            digest[provider.id] = digest[provider.id] || [];
            for (const s of skipped) digest[provider.id].push({ ...s, customerName: primaryName(order) });
          }
        } catch (e) {
          console.error(`generateScheduledVisits failed for ${doc.id}:`, e);
        }
      }
      for (const [providerId, skipped] of Object.entries(digest)) {
        // A failed digest for one provider must not stop the digests after it, nor end the run before the morning push is done
        try {
          // sendEmail logs no recipient, so this line is the only trace of who got which digest (also the one corrected digest after the deploy)
          const n = await sendHolidayDigest(providerCache[providerId], skipped, { onlyUnsent: true });
          if (n) console.log(`generateScheduledVisits: holiday digest ${providerId} ${n}`);
        } catch (e) {
          console.error(`generateScheduledVisits: holiday digest failed for ${providerId}`, e);
        }
      }
      await morning;
      return null;
    });

  // Cron: florist orders ahead of visits (daily 09:00 Tallinn, after the schedule top-up at 07:00)
  const sendFlowerOrdersJob = functions
    .runWith({ secrets: SECRETS }).region('europe-west1')
    .pubsub.schedule('0 9 * * *')
    .timeZone('Europe/Tallinn')
    .onRun(async () => { await sendFlowerOrders(); return null; });

  // Cron: home upkeep reminders (Mondays 08:00 Tallinn — one calm list at the start of the week)
  const sendMaintenanceRemindersJob = functions
    .runWith({ secrets: SECRETS }).region('europe-west1')
    .pubsub.schedule('0 8 * * 1')
    .timeZone('Europe/Tallinn')
    .onRun(async () => { await sendMaintenanceReminders(); return null; });

  return {
    billing,
    completeHomePayment,
    sendProviderMagicLink,
    // Templates, for the look test and the local preview (scripts/email-preview.js). Nothing here sends.
    emails: { visitEmail, scheduleEmail, welcomeEmail, requestReceivedEmail, requestAnsweredEmail, requestDeclinedEmail, requestMessageEmail, providerNewRequestEmail, providerSignupAccessEmail, loginCodeEmail, providerMagicLinkEmail, planActivatedEmail, visitDoneEmail },
    functions: {
      haldusApi: router(haldusHandlers, { rateLimitName: 'haldus', rateLimitMax: 120 }),
      portalExtrasApi: router(portalHandlers, { rateLimitName: 'portal-extras', rateLimitMax: 60 }),
      adminProvidersApi: router(adminHandlers, { rateLimitName: 'admin-providers', rateLimitMax: 60 }),
      lunastaApi: router(lunastaHandlers, { rateLimitName: 'lunasta', rateLimitMax: 30 }),
      generateScheduledVisits,
      sendFlowerOrders: sendFlowerOrdersJob,
      sendMaintenanceReminders: sendMaintenanceRemindersJob,
    },
    // Helpers reused by index.js
    sendVisitNotification,
    resolveRecipients: core.resolveRecipients,
    serializeBooking,
    loadProvider,
  };
};
