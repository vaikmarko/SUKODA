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
const keeled = require('./lib/keeled');
const ui = require('./lib/email-ui');
const site = require('./lib/site');
const push = require('./push');
const { countryLocale } = require('./lib/riik');
const { countryWords } = require('./lib/us-sonad');
const { createSlack } = require('./lib/slack');
const { createIdentity } = require('./lib/identiteet');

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
    escapeHtml,
    calService,
    NOTIFICATION_EMAIL,
    reviewLogin,
    identityLogin,
  } = deps;

  const SITE = site.SITE_URL;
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

  // `zone`: the home's (core.homeZone) or the desk's (core.zoneOf); without one these are Tallinn, as before
  function todayTallinnStr(offsetDays = 0, zone) {
    return core.localTodayStr(zone, offsetDays);
  }

  function tallinnDateStr(date, zone) {
    return core.localDateStr(date, zone);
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
    return core.ownerEmail(order);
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

  // Apple's and Google's sign-in; without client ids both are off
  const identity = createIdentity(identityLogin);

  // Alerts and the morning counts (docs/plaanid/2026-12-10-kasvu-vundament.md, lõik 2); without a token it sends nothing
  const slack = createSlack({ db });

  // Route table helper: `${METHOD} ${path-after-/api}`
  function router(handlers, { rateLimitName, rateLimitMax = 60, timeoutSeconds = 60, secrets = [], minInstances = 0 } = {}) {
    return functions
      .runWith({ secrets: [...SECRETS, ...secrets], timeoutSeconds, minInstances }).region('europe-west1')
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
            // The handler key, not the path, so a visit id stays out of Slack
            await slack.serverError(visitId != null ? 'POST /api/haldus/visits/:id/done' : `${req.method} ${path}`, error);
            if (!res.headersSent) res.status(500).json({ error: 'Server error' });
          }
        });
      });
  }

  // ============================================================
  // Email copy: the resident's in the home's language (langOf(order)), the housekeeper's in her desk's (providerMailLang)
  // ============================================================

  const T = {
    et: {
      hello: (n) => (n ? `Tere, ${n}.` : 'Tere.'),
      time: 'Aeg',
      at: 'kell',
      address: 'Aadress',
      minutes: 'min',
      service: 'Teenus',
      price: 'Hind',
      note: 'Märkus',
      addToCalendar: 'Lisa kalendrisse',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Ava rakendus',
      calTitle: 'SUKODA koristus',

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
      subjScheduleEnded: 'SUKODA | Korduvad visiidid on lõpetatud',
      scheduleEndedTitle: 'Korduvad visiidid on lõpetatud',
      scheduleEndedIntro: (p) => (p ? `${p} lõpetas sinu korduvad visiidid.` : 'Sinu korduvad visiidid on lõpetatud.'),

      subjWelcome: 'SUKODA | Sinu kodu on nüüd rakenduses',
      welcomeTitle: 'Sinu kodu on nüüd rakenduses',
      welcomeIntro: (p) => (p ? `${p} lisas sinu kodu rakendusse. Seal näed oma aegu ja saad kirjutada, kui mõni neist ei sobi.` : 'Ava rakendus ja vaata oma järgmist aega.'),
      welcomeIntroPartner: (p) => (p ? `${p} lisas sinu kodu. Ava rakendus ja vaata oma aegu.` : 'Ava rakendus ja vaata oma aegu.'),
      welcomeFirst: (when) => `Esimene kord on ${when.charAt(0).toLowerCase()}${when.slice(1)}.`,
      welcomeBtn: 'Ava rakendus',
      welcomeContacts: 'Kui nupp ei tööta, mine aadressile sukoda.ee/app ja sisesta e-posti aadress, millele see kiri tuli. Saadame sulle kuuekohalise koodi.',

      subjJoin: (p) => `SUKODA | Lisa ${p} oma kodu juurde`,
      joinTitle: (p) => `Lisa ${p} oma kodu juurde`,
      joinIntro: (p) => `Sinu e-posti aadressiga vastati kutsele, mille saatis ${p}. Kui see olid sina, kinnita ja ta näeb sinu kodu andmeid ning saab sulle aegu lisada.`,
      joinBtn: 'Kinnita',
      joinIgnore: 'Kui see polnud sina, ei pea sa midagi tegema: ilma kinnituseta ei avane sinu kodu kellelegi. Link kehtib seitse päeva.',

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
      requestDeclinedTitle: 'Paku teist aega',
      requestDeclinedIntro: (p) => (p ? `${p} ei saa kahjuks soovitud ajal tulla. Paku rakenduses teist aega.` : 'Soovitud aeg kahjuks ei sobi. Paku rakenduses teist aega.'),
      subjIssueReviewed: (s) => `SUKODA | Vastus sinu teatele: ${s}`,
      issueReviewedTitle: 'Vastus sinu teatele',
      issueReviewedIntro: (p) => (p ? `${p} vaatas sinu teate üle. Kirjeldatud probleem ei kuulu garantii alla.` : 'Vaatasime sinu teate üle. Kirjeldatud probleem ei kuulu garantii alla.'),
      issueReviewedNote: 'Kui soovid, teeme töö ära tasu eest. Kirjuta sellest rakenduses ja lepime aja kokku.',
      message: 'Sõnum',
      explanation: 'Selgitus',

      subjCompleted: (s) => `SUKODA | Tehtud: ${s}`,
      completedTitle: 'Tehtud',
      completedIntro: (p, s) => (p ? `${p} sai töö „${s}“ tehtud.` : (s ? `Töö „${s}“ on tehtud.` : 'Töö on tehtud.')),
      completedNote: 'Kui midagi jäi tegemata või tahad tagasisidet anda, kirjuta rakenduses.',


      subjAway: 'SUKODA | Eemalolek on kirjas',
      awayTitle: 'Eemalolek on kirjas',
      awayIntro: (p, by) => (by === 'provider' && p ? `${p} märkis, et oled eemal. Sel ajal visiite ei toimu.` : (p ? `${p} teab, et oled eemal. Sel ajal visiite ei toimu.` : 'Sel ajal visiite ei toimu.')),
      awayPeriod: 'Eemal',
      awayCancelled: 'Ära jäävad visiidid',
      awayNone: 'Sellesse aega ei jäänud ühtegi visiiti.',
      awayResume: 'Kui oled tagasi, jätkuvad visiidid tavapäraselt. Kui plaanid muutuvad, eemalda see rakenduses.',
      subjAwayRemoved: 'SUKODA | Eemalolek on eemaldatud',
      awayRemovedTitle: 'Eemalolek on eemaldatud',
      awayRemovedIntro: (p) => (p ? `${p} teab, et oled siiski kodus. Visiidid jätkuvad tavapäraselt.` : 'Visiidid jätkuvad tavapäraselt.'),
      // ---- To the housekeeper, in her desk's language (langOf(provider)); a copy to SUKODA's inbox reads Estonian ----
      pOpenDesk: 'Ava töölaud',
      pClient: 'Klient',
      pAwayBackSubj: (who) => `SUKODA | ${who} on siiski kodus`,
      pAwayBackTitle: 'Klient on siiski kodus',
      pAwayBackIntro: (who, when) => `${who} on siiski kodus: ${when}. Ärajäänud ajad on tagasi kalendris.`,
      pAwaySubj: (who, when) => `SUKODA | ${who} on eemal ${when}`,
      pAwayTitle: 'Klient on eemal',
      pAwayIntro: (who, address, when) => `${who} (${address}) on eemal: ${when}.`,
      pAwayNote: (note) => ` Märkus: „${note}“.`,
      pAwayRest: ' Need ajad jäävad ära ja graafik jätkub pärast eemalolekut.',
      pToday: 'täna',
      pTomorrow: 'homme',
      pDayAfter: 'ülehomme',
      pVisit: 'Visiit',
      pFlowers: 'Lilled',
      pAmount: 'Summa',
      pSeasonal: 'Hooajaline kimp',
      pBuyOne: 'Osta kimp',
      pBuyMany: (n) => `Osta ${n} kimpu`,
      pFlowersOne: (who, when) => `${who} soovib lilli. Visiit: ${when}. Osta kimp ja võta kaasa. Summa lisandub kuu kokkuvõttesse, kui märgid visiidi tehtuks.`,
      pFlowersMany: 'Kliendid soovivad lilli. Osta kimbud ja võta kaasa. Summa lisandub kuu kokkuvõttesse, kui märgid visiidi tehtuks.',
      pFlowersPushMany: (n, when) => `${n} kimpu, esimene ${when}.`,
      pFlowersSubjOne: (who, when) => `SUKODA | Lilled kaasa: ${who}, ${when}`,
      pFlowersSubjMany: (n) => `SUKODA | Lilled kaasa: ${n} kimpu`,
      pLinkSubj: 'SUKODA Töölaud | Sinu sisenemislink',
      pLinkTitle: 'Sinu sisenemislink',
      pLinkIntro: 'Vajuta nuppu ja ava oma töölaud. Link kehtib 30 päeva.',
      pSoon: 'Esimesel võimalusel',
      pReqResched: 'Uus aeg ootab kinnitust',
      pReqQuestion: 'Uus küsimus',
      pReqIssue: 'Uus teade',
      pReqWish: 'Uus soov',
      pReqReschedIntro: (who) => `${who} tühistas senise aja ja soovib uut. Kinnita uus aeg töölaual.`,
      pReqQuestionIntro: (who) => `${who} saatis küsimuse. Vasta töölaual, klient näeb vastust rakenduses.`,
      pReqIssueIntro: (who) => `${who} teatas probleemist. Paku töölaual ülevaatuseks aeg või vasta talle kirjalikult.`,
      pReqWishIntro: (who) => `${who} soovib teenust. Kinnita aeg või vasta töölaual.`,
      pSubjQuestion: 'Küsimus',
      pSubjIssue: (svc) => `Teade: ${svc}`,
      pSubjWish: (svc) => `Uus soov: ${svc}`,
      pRowTopic: 'Teema',
      pRowCancelled: 'Jääb ära',
      pRowNow: 'Praegune aeg',
      pRowDay: 'Soovitud päev',
      pRowTime: 'Soovitud aeg',
      pRowUrgency: 'Kiirus',
      pUrgent: 'Kiire — segab igapäevaelu',
      pRowFlowerSum: 'Lillede summa',
      pRowAccess: 'Sissepääs sellel korral',
      pRowQuestion: 'Küsimus',
      pRowDescription: 'Kirjeldus',
      pRowContact: 'Kontakt',
      pDigestSubj: 'SUKODA | Koristusajad, mis jäid kalendrist välja',
      pDigestTitle: 'Vajab sinu otsust',
      pDigestIntro: 'Neid koristusaegu me kalendrisse ei pannud, sest päev on riigipüha või aeg on juba võetud. Kui lähed sel päeval siiski koristama, lisa aeg käsitsi. Muidu lepi kliendiga kokku uus aeg.',
      pTaken: 'aeg on juba võetud',
      pMsgSubj: (svc, who) => `SUKODA | Sõnum: ${svc} — ${who}`,
      pMsgTitle: 'Klient kirjutas',
      pMsgIntro: (who, svc) => `${who} kirjutas sulle teemal „${svc}“. Vasta töölaual, klient näeb vastust rakenduses.`,
      pPlanSubj: (name) => `SUKODA | Pakett ${name} on aktiivne`,
      pPlanTitle: (name) => `Pakett ${name}`,
      pPlanIntro: (name, price, homes) => `Sinu töölaual on nüüd pakett ${name}: ${price} € kuus, ${homes ? `kuni ${homes} kodu` : 'piiramatult kodusid'}. Arve saadame iga kuu e-postiga. Paketi saad töölaual igal ajal lõpetada, siis kehtib see kuu lõpuni.`,
      pPlanEndedSubj: 'SUKODA | Töölaud on nüüd tasuta paketis',
      pPlanEndedTitle: 'Tasuta pakett',
      pPlanEndedIntro: (n) => `Sinu tasuline pakett lõppes ja töölaud on nüüd tasuta paketis: kuni ${n} kodu. Kliendid, ajad ja andmed jäävad alles. Uue kodu saad lisada, kui kodusid on alla ${n} või kui valid uuesti tasulise paketi.`,
      pPlanCapSubj: 'SUKODA | Uue kodu lisamiseks vali Pro',
      pPlanCapTitle: 'Tasuta paketi piir',
      pPlanCapIntro: (n) => `Tahtsid rakenduses uue kodu lisada. Tasuta paketis on kuni ${n} kodu ja see piir on käes. Pro paketis on kodusid piiramatult. Paketi saad valida veebitöölaual, Konto all.`,
      pInvoiceSubj: (number, amount) => `SUKODA | Arve ${number} · ${amount} €`,
      pInvoiceTitle: 'Arve tasutud',
      pInvoiceIntro: (amount) => `Töölaua kuumakse ${amount} € on tasutud.`,
      pInvoicePdf: 'Laadi arve alla (PDF)',
      pInvoiceWeb: 'Vaata arvet veebis',
      pInviteSubj: (name) => `SUKODA | Uus kodu kutselingiga: ${name}`,
      pInviteTitle: 'Uus kodu kutselingiga',
      pInviteIntro: (name) => `${name} avas sinu kutselingi ja on nüüd sinu kodude nimekirjas. Klient sai e-postiga rakenduse lingi. Lisa töölaual graafik, siis saab klient oma ajad kohe kätte.`,
      pHome: 'Kodu',
      pInviteCode: 'Kutsekood',
      pCancelSubj: (svc, who) => `SUKODA | Soov tühistatud: ${svc} — ${who}`,
      pCancelTitle: 'Soov tühistatud',
      pCancelIntro: (who, svc) => `${who} tühistas oma soovi „${svc}“. Sul pole vaja midagi teha.`,
      pAccepted: (when, time) => `Aeg sobib: ${when}, ${time}. Visiit on sinu kalendris.`,
    },
    en: {
      hello: (n) => (n ? `Hello, ${n}.` : 'Hello.'),
      time: 'Time',
      at: 'at',
      address: 'Address',
      minutes: 'min',
      service: 'Service',
      price: 'Price',
      note: 'Note',
      addToCalendar: 'Add to calendar',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Open the app',
      calTitle: 'SUKODA cleaning',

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
      subjReminderOther: (p) => (p ? `SUKODA | ${p} is coming tomorrow` : 'SUKODA | Visit tomorrow'),
      reminderTitleOther: (p) => (p ? `${p} is coming tomorrow` : 'Visit tomorrow'),
      reminderIntro: (p, time) => (p ? `${p} is coming tomorrow at ${time}.` : `Your visit is tomorrow at ${time}.`),
      reminderAccess: 'Please make sure we can get in. If the time does not suit, change it in the app.',

      subjSchedule: 'SUKODA | Your upcoming cleaning times',
      scheduleTitle: 'Your upcoming cleaning times',
      scheduleIntro: (p) => (p ? `${p} has set your next cleaning times. Add them to your calendar if you like.` : 'Your next cleaning times are set. Add them to your calendar if you like.'),
      scheduleNote: 'If a time does not suit, change it in the app.',
      subjScheduleEnded: 'SUKODA | Your repeating visits have ended',
      scheduleEndedTitle: 'Your repeating visits have ended',
      scheduleEndedIntro: (p) => (p ? `${p} has ended your repeating visits.` : 'Your repeating visits have ended.'),

      subjWelcome: 'SUKODA | Your home is set up',
      welcomeTitle: 'Your home is set up',
      welcomeIntro: (p) => (p ? `${p} added your home to the app. You can see your visits there and send a message if a time does not suit.` : 'Open the app to see your next visit.'),
      welcomeIntroPartner: (p) => (p ? `${p} added your home. Open the app to see your visits.` : 'Open the app to see your visits.'),
      welcomeFirst: (when) => `The first visit is ${when}.`,
      welcomeBtn: 'Open the app',
      welcomeContacts: 'If the button does not work, go to sukoda.ee/app and enter the e-mail address this message was sent to. We will send you a six-digit code.',

      subjJoin: (p) => `SUKODA | Add ${p} to your home`,
      joinTitle: (p) => `Add ${p} to your home`,
      joinIntro: (p) => `Your e-mail address was used to respond to an invitation from ${p}. If that was you, confirm, and ${p} can see your home’s details and schedule your visits.`,
      joinBtn: 'Confirm',
      joinIgnore: 'If that was not you, you do not need to do anything: without your confirmation, nobody is added to your home. The link is valid for seven days.',

      subjRequestReceived: (s) => `SUKODA | Request received: ${s}`,
      subjQuestionSent: (s) => `SUKODA | Question sent: ${s}`,
      subjIssueSent: (s) => `SUKODA | Report sent: ${s}`,
      requestReceivedTitle: 'Request received',
      questionSentTitle: 'Question sent',
      issueSentTitle: 'Report sent',
      requestReceivedIntro: (p) => (p ? `Thank you. ${p} has your request and usually confirms a time the same day.` : 'Thank you. Your request is in. We usually confirm a time the same day.'),
      subjRescheduleSent: 'SUKODA | A new time is waiting for confirmation',
      rescheduleSentTitle: 'A new time is waiting for confirmation',
      rescheduleSentIntro: () => 'The previous time is cancelled. We will let you know when the new time is confirmed.',
      droppedTime: 'Cancelled',
      questionSentIntro: (p) => (p ? `${p} received your question and usually replies the same working day.` : 'Your question is in. We usually reply the same working day.'),
      issueSentIntro: (p) => (p ? `Thank you for letting us know. ${p} has your report and usually suggests an inspection time within 2 working days.` : 'Thank you for letting us know. Your report is in. We usually suggest an inspection time within 2 working days.'),
      preferredDate: 'Preferred day',
      preferredTime: 'Preferred time',
      asap: 'As soon as possible',
      requestReceivedNote: 'If you want to add anything, write in the app.',

      subjRequestDeclined: (s) => `SUKODA | "${s}" needs a new time`,
      requestDeclinedTitle: 'Suggest another time',
      requestDeclinedIntro: (p) => (p ? `Unfortunately ${p} cannot come at the requested time. Suggest another time in the app.` : 'Unfortunately the requested time does not work. Suggest another time in the app.'),
      subjIssueReviewed: (s) => `SUKODA | Reply to your report: ${s}`,
      issueReviewedTitle: 'Reply to your report',
      issueReviewedIntro: (p) => (p ? `${p} reviewed your report. The problem you described is not covered by the warranty.` : 'We reviewed your report. The problem you described is not covered by the warranty.'),
      issueReviewedNote: 'If you wish, we can do the work as a paid job. Send a message in the app and we will agree a time.',
      message: 'Message',
      explanation: 'Explanation',

      subjCompleted: (s) => `SUKODA | Done: ${s}`,
      completedTitle: 'Done',
      completedIntro: (p, s) => (p ? `${p} marked "${s}" as done.` : (s ? `"${s}" is done.` : 'The work is done.')),
      completedNote: 'If anything was left undone or you want to give feedback, send a message in the app.',


      subjAway: 'SUKODA | Away dates saved',
      awayTitle: 'Away dates saved',
      awayIntro: (p, by) => (by === 'provider' && p ? `${p} noted that you are away. There are no visits during this time.` : (p ? `${p} knows you are away. There are no visits during this time.` : 'There are no visits during this time.')),
      // (EN keeps the same keys as ET; brand-specific wording is handled in wrap())
      awayPeriod: 'Away',
      awayCancelled: 'Visits that will not take place',
      awayNone: 'There were no visits on those days.',
      awayResume: 'When you are back, visits continue as usual. If plans change, remove the away dates in the app.',
      subjAwayRemoved: 'SUKODA | Away dates removed',
      awayRemovedTitle: 'Away dates removed',
      awayRemovedIntro: (p) => (p ? `${p} knows you are home after all. Visits continue as usual.` : 'Visits continue as usual.'),
      // ---- To the housekeeper ----
      pOpenDesk: 'Open the desk',
      pClient: 'Client',
      pAwayBackSubj: (who) => `SUKODA | ${who} is at home after all`,
      pAwayBackTitle: 'The client is at home after all',
      pAwayBackIntro: (who, when) => `${who} is at home after all: ${when}. The cancelled visits are back in your calendar.`,
      pAwaySubj: (who, when) => `SUKODA | ${who} is away ${when}`,
      pAwayTitle: 'The client is away',
      pAwayIntro: (who, address, when) => `${who} (${address}) is away: ${when}.`,
      pAwayNote: (note) => ` Note: “${note}”.`,
      pAwayRest: ' These visits are cancelled, and the schedule carries on after the away dates.',
      pToday: 'today',
      pTomorrow: 'tomorrow',
      pDayAfter: 'the day after tomorrow',
      pVisit: 'Visit',
      pFlowers: 'Flowers',
      pAmount: 'Amount',
      pSeasonal: 'Seasonal bouquet',
      pBuyOne: 'Buy a bouquet',
      pBuyMany: (n) => `Buy ${n} bouquets`,
      pFlowersOne: (who, when) => `${who} would like flowers. Visit: ${when}. Buy a bouquet and bring it along. The amount goes into the month’s summary once you mark the visit done.`,
      pFlowersMany: 'Your clients would like flowers. Buy the bouquets and bring them along. The amounts go into the month’s summary once you mark the visits done.',
      pFlowersPushMany: (n, when) => `${n} bouquets, the first one ${when}.`,
      pFlowersSubjOne: (who, when) => `SUKODA | Bring flowers: ${who}, ${when}`,
      pFlowersSubjMany: (n) => `SUKODA | Bring flowers: ${n} bouquets`,
      pLinkSubj: 'SUKODA Desk | Your sign-in link',
      pLinkTitle: 'Your sign-in link',
      pLinkIntro: 'Press the button to open your desk. The link is valid for 30 days.',
      pSoon: 'As soon as possible',
      pReqResched: 'A new time to confirm',
      pReqQuestion: 'New question',
      pReqIssue: 'New report',
      pReqWish: 'New request',
      pReqReschedIntro: (who) => `${who} cancelled the previous time and would like a new one. Confirm the new time on the desk.`,
      pReqQuestionIntro: (who) => `${who} sent a question. Reply on the desk; the client sees the reply in the app.`,
      pReqIssueIntro: (who) => `${who} reported a fault. On the desk, suggest a time for an inspection or reply in writing.`,
      pReqWishIntro: (who) => `${who} would like a service. Confirm a time or reply on the desk.`,
      pSubjQuestion: 'Question',
      pSubjIssue: (svc) => `Report: ${svc}`,
      pSubjWish: (svc) => `New request: ${svc}`,
      pRowTopic: 'Topic',
      pRowCancelled: 'Cancelled',
      pRowNow: 'Booked time',
      pRowDay: 'Preferred day',
      pRowTime: 'Preferred time',
      pRowUrgency: 'Urgency',
      pUrgent: 'Urgent — disrupts daily life',
      pRowFlowerSum: 'Flower amount',
      pRowAccess: 'Access for this visit',
      pRowQuestion: 'Question',
      pRowDescription: 'Description',
      pRowContact: 'Contact',
      pDigestSubj: 'SUKODA | Cleaning times left out of your calendar',
      pDigestTitle: 'Needs your decision',
      pDigestIntro: 'We did not put these cleaning times in your calendar because the day is a public holiday or the time is already taken. If you do clean that day, add the time by hand. Otherwise agree a new time with the client.',
      pTaken: 'the time is already taken',
      pMsgSubj: (svc, who) => `SUKODA | Message: ${svc} — ${who}`,
      pMsgTitle: 'The client wrote',
      pMsgIntro: (who, svc) => `${who} wrote to you about “${svc}”. Reply on the desk; the client sees the reply in the app.`,
      pPlanSubj: (name) => `SUKODA | The ${name} plan is active`,
      pPlanTitle: (name) => `${name} plan`,
      pPlanIntro: (name, price, homes) => `Your desk is now on the ${name} plan: ${price} € a month, ${homes ? `up to ${homes} homes` : 'unlimited homes'}. We send the invoice by e-mail every month. You can end the plan on the desk at any time; it then runs to the end of the month.`,
      pPlanEndedSubj: 'SUKODA | Your desk is now on the free plan',
      pPlanEndedTitle: 'Free plan',
      pPlanEndedIntro: (n) => `Your paid plan has ended and your desk is now on the free plan: up to ${n} homes. Clients, times and data stay. You can add a new home if you have fewer than ${n} homes or if you choose a paid plan again.`,
      pPlanCapSubj: 'SUKODA | Choose Pro to add a new home',
      pPlanCapTitle: 'Free plan limit',
      pPlanCapIntro: (n) => `You tried to add a new home in the app. The free plan includes up to ${n} homes, and you have reached that limit. Pro has unlimited homes. You can choose it on the web desk, under Account.`,
      pInvoiceSubj: (number, amount) => `SUKODA | Invoice ${number} · ${amount} €`,
      pInvoiceTitle: 'Invoice paid',
      pInvoiceIntro: (amount) => `The monthly desk payment of ${amount} € is paid.`,
      pInvoicePdf: 'Download the invoice (PDF)',
      pInvoiceWeb: 'View the invoice online',
      pInviteSubj: (name) => `SUKODA | New home through your invite link: ${name}`,
      pInviteTitle: 'New home through your invite link',
      pInviteIntro: (name) => `${name} filled in their details through your invite link and is now on your list of homes. The client got the app link by e-mail. Add a schedule on the desk and the client sees their times straight away.`,
      pHome: 'Home',
      pInviteCode: 'Invite code',
      pCancelSubj: (svc, who) => `SUKODA | Request cancelled: ${svc} — ${who}`,
      pCancelTitle: 'Request cancelled',
      pCancelIntro: (who, svc) => `${who} cancelled the request “${svc}”. There is nothing for you to do.`,
      pAccepted: (when, time) => `That works: ${when}, ${time}. The visit is in your calendar.`,
    },
    ru: {
      hello: (n) => (n ? `Здравствуйте, ${n}.` : 'Здравствуйте.'),
      time: 'Время',
      at: 'в',
      address: 'Адрес',
      minutes: 'мин',
      service: 'Услуга',
      price: 'Цена',
      note: 'Примечание',
      addToCalendar: 'Добавить в календарь',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Открыть приложение',
      calTitle: 'Уборка SUKODA',

      subjConfirmed: 'SUKODA | Ваше время подтверждено',
      confirmedTitle: 'Ваше время подтверждено',
      confirmedIntro: (p) => (p ? `Время для вас назначено (${p}).` : 'Время назначено.'),
      confirmedNote: 'Если время не подходит, измените его в приложении.',
      rescheduledNote: 'Если новое время не подходит, измените его в приложении.',
      cancelledNote: 'Если вам нужно новое время, напишите в приложении.',
      confirmedServiceIntro: (p, s) => (p ? `Ваша заявка «${s}» подтверждена (${p}), время назначено.` : (s ? `Заявка «${s}» подтверждена, время назначено.` : 'Время назначено.')),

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
      scheduleIntro: (p) => (p ? `Ближайшие уборки назначены (${p}). При желании добавьте их в свой календарь.` : 'Ближайшие уборки назначены. При желании добавьте их в свой календарь.'),
      scheduleNote: 'Если какое-то время не подходит, измените его в приложении.',
      subjScheduleEnded: 'SUKODA | Регулярные визиты прекращены',
      scheduleEndedTitle: 'Регулярные визиты прекращены',
      scheduleEndedIntro: (p) => (p ? `Ваши регулярные визиты прекращены (${p}).` : 'Ваши регулярные визиты прекращены.'),

      subjWelcome: 'SUKODA | Ваш дом теперь в приложении',
      welcomeTitle: 'Ваш дом теперь в приложении',
      welcomeIntro: (p) => (p ? `Ваш дом добавлен в приложение, ваш специалист по дому — ${p}. Там видно время визитов, и там же можно написать, если оно не подходит.` : 'Откройте приложение и посмотрите, когда следующий визит.'),
      welcomeIntroPartner: (p) => (p ? `Ваш дом добавлен, ваш контакт — ${p}. Откройте приложение и посмотрите время визитов.` : 'Откройте приложение и посмотрите время визитов.'),
      welcomeFirst: (when) => `Первый визит — ${when.charAt(0).toLowerCase()}${when.slice(1)}.`,
      welcomeBtn: 'Открыть приложение',
      welcomeContacts: 'Если кнопка не работает, зайдите на sukoda.ee/app и введите адрес эл. почты, на который пришло это письмо. Мы отправим вам шестизначный код.',

      subjJoin: (p) => `SUKODA | Подтвердите нового специалиста: ${p}`,
      joinTitle: (p) => `Новый специалист для вашего дома — ${p}`,
      joinIntro: (p) => `На приглашение специалиста (${p}) ответили, указав ваш адрес эл. почты. Если это были вы, подтвердите, и ${p} увидит данные вашего дома и сможет назначать вам время визитов.`,
      joinBtn: 'Подтвердить',
      joinIgnore: 'Если это были не вы, просто проигнорируйте это письмо: без подтверждения ваш дом никому не откроется. Ссылка действует семь дней.',

      subjRequestReceived: (s) => `SUKODA | Заявка принята: ${s}`,
      subjQuestionSent: (s) => `SUKODA | Вопрос отправлен: ${s}`,
      subjIssueSent: (s) => `SUKODA | Обращение отправлено: ${s}`,
      requestReceivedTitle: 'Заявка принята',
      questionSentTitle: 'Вопрос отправлен',
      issueSentTitle: 'Обращение отправлено',
      requestReceivedIntro: (p) => (p ? `Спасибо. Ваша заявка у специалиста (${p}). Обычно время подтверждают в тот же день.` : 'Спасибо. Ваша заявка записана. Обычно мы подтверждаем время в тот же день.'),
      subjRescheduleSent: 'SUKODA | Новое время ждёт подтверждения',
      rescheduleSentTitle: 'Новое время ждёт подтверждения',
      rescheduleSentIntro: () => 'Прежнее время отменяется. Мы сообщим, когда новое время подтвердят.',
      droppedTime: 'Отменяется',
      questionSentIntro: (p) => (p ? `Ваш вопрос у специалиста (${p}). Обычно отвечают в тот же рабочий день.` : 'Ваш вопрос записан. Обычно мы отвечаем в тот же рабочий день.'),
      issueSentIntro: (p) => (p ? `Спасибо, что сообщили. Ваше обращение получено (${p}). Обычно предлагают время осмотра в течение 2 рабочих дней.` : 'Спасибо, что сообщили. Ваше обращение записано. Обычно мы предлагаем время осмотра в течение 2 рабочих дней.'),
      preferredDate: 'Желаемый день',
      preferredTime: 'Желаемое время',
      asap: 'При первой возможности',
      requestReceivedNote: 'Если хотите что-то добавить, напишите в приложении.',

      subjRequestDeclined: (s) => `SUKODA | «${s}»: нужно новое время`,
      requestDeclinedTitle: 'Предложите другое время',
      requestDeclinedIntro: (p) => (p ? `К сожалению, ${p} не может прийти в желаемое время. Предложите в приложении другое время.` : 'К сожалению, желаемое время не подходит. Предложите в приложении другое время.'),
      subjIssueReviewed: (s) => `SUKODA | Ответ на ваше обращение: ${s}`,
      issueReviewedTitle: 'Ответ на ваше обращение',
      issueReviewedIntro: (p) => (p ? `Ваше обращение рассмотрено (${p}). На описанный недостаток гарантия не распространяется.` : 'Мы рассмотрели ваше обращение. На описанный недостаток гарантия не распространяется.'),
      issueReviewedNote: 'Если хотите, мы выполним работу платно. Напишите в приложении, и мы согласуем время.',
      message: 'Сообщение',
      explanation: 'Пояснение',

      subjCompleted: (s) => `SUKODA | Сделано: ${s}`,
      completedTitle: 'Сделано',
      completedIntro: (p, s) => (p ? `Работа «${s}» выполнена (${p}).` : (s ? `Работа «${s}» выполнена.` : 'Работа выполнена.')),
      completedNote: 'Если что-то осталось несделанным или вы хотите оставить отзыв, напишите в приложении.',


      subjAway: 'SUKODA | Отъезд записан',
      awayTitle: 'Отъезд записан',
      awayIntro: (p, by) => (by === 'provider' && p ? `Ваш отъезд отмечен в приложении (${p}). В это время визитов не будет.` : (p ? `${p} знает, что вас не будет дома. В это время визитов не будет.` : 'В это время визитов не будет.')),
      awayPeriod: 'Отъезд',
      awayCancelled: 'Визиты, которые не состоятся',
      awayNone: 'На это время визитов не было.',
      awayResume: 'Когда вы вернётесь, визиты продолжатся как обычно. Если планы изменятся, удалите отъезд в приложении.',
      subjAwayRemoved: 'SUKODA | Отъезд удалён',
      awayRemovedTitle: 'Отъезд удалён',
      awayRemovedIntro: (p) => (p ? `${p} знает, что вы всё же дома. Визиты продолжатся как обычно.` : 'Визиты продолжатся как обычно.'),
      // ---- Специалисту по дому ----
      pOpenDesk: 'Открыть рабочий стол',
      pClient: 'Клиент',
      pAwayBackSubj: (who) => `SUKODA | ${who} всё же дома`,
      pAwayBackTitle: 'Клиент всё же дома',
      pAwayBackIntro: (who, when) => `${who} всё же дома (${when}). Отменённые визиты снова в календаре.`,
      pAwaySubj: (who, when) => `SUKODA | ${who} в отъезде ${when}`,
      pAwayTitle: 'Клиент в отъезде',
      pAwayIntro: (who, address, when) => `${who} в отъезде (${when}), адрес: ${address}.`,
      pAwayNote: (note) => ` Заметка: «${note}».`,
      pAwayRest: ' Эти визиты отменены. Когда клиент вернётся, визиты продолжатся по графику.',
      pToday: 'сегодня',
      pTomorrow: 'завтра',
      pDayAfter: 'послезавтра',
      pVisit: 'Визит',
      pFlowers: 'Цветы',
      pAmount: 'Сумма',
      pSeasonal: 'Сезонный букет',
      pBuyOne: 'Купите букет',
      pBuyMany: (n) => `Купите ${n} ${core.ruPlural(n, 'букет', 'букета', 'букетов')}`,
      pFlowersOne: (who, when) => `${who} просит цветы. Визит: ${when}. Купите букет и возьмите его с собой. Сумма попадёт в сводку месяца после отметки «Сделано».`,
      pFlowersMany: 'Клиенты просят цветы. Купите букеты и возьмите их с собой. Суммы попадут в сводку месяца после отметки «Сделано».',
      pFlowersPushMany: (n, when) => `${n} ${core.ruPlural(n, 'букет', 'букета', 'букетов')}, первый — ${when}.`,
      pFlowersSubjOne: (who, when) => `SUKODA | Цветы с собой: ${who}, ${when}`,
      pFlowersSubjMany: (n) => `SUKODA | Цветы с собой: ${n} ${core.ruPlural(n, 'букет', 'букета', 'букетов')}`,
      pLinkSubj: 'SUKODA Рабочий стол | Ваша ссылка для входа',
      pLinkTitle: 'Ваша ссылка для входа',
      pLinkIntro: 'Нажмите кнопку, чтобы открыть рабочий стол. Ссылка действует 30 дней.',
      pSoon: 'При первой возможности',
      pReqResched: 'Новое время ждёт подтверждения',
      pReqQuestion: 'Новый вопрос',
      pReqIssue: 'Новое обращение',
      pReqWish: 'Новая заявка',
      pReqReschedIntro: (who) => `${who} хочет перенести визит, прежнее время отменено. Подтвердите новое время на рабочем столе.`,
      pReqQuestionIntro: (who) => `${who} задаёт вопрос. Ответьте на рабочем столе, клиент увидит ответ в приложении.`,
      pReqIssueIntro: (who) => `${who} сообщает о неисправности. Предложите на рабочем столе время для осмотра или ответьте письменно.`,
      pReqWishIntro: (who) => `${who} хочет заказать услугу. Подтвердите время или ответьте на рабочем столе.`,
      pSubjQuestion: 'Вопрос',
      pSubjIssue: (svc) => `Обращение: ${svc}`,
      pSubjWish: (svc) => `Новая заявка: ${svc}`,
      pRowTopic: 'Тема',
      pRowCancelled: 'Отменяется',
      pRowNow: 'Назначенное время',
      pRowDay: 'Желаемый день',
      pRowTime: 'Желаемое время',
      pRowUrgency: 'Срочность',
      pUrgent: 'Срочно — мешает повседневной жизни',
      pRowFlowerSum: 'Сумма за цветы',
      pRowAccess: 'Доступ в дом на этот визит',
      pRowQuestion: 'Вопрос',
      pRowDescription: 'Описание',
      pRowContact: 'Контакт',
      pDigestSubj: 'SUKODA | Уборки, не внесённые в календарь',
      pDigestTitle: 'Нужно ваше решение',
      pDigestIntro: 'Мы не внесли эти уборки в календарь: день выпадает на государственный праздник или время уже занято. Если вы всё же будете убирать в этот день, добавьте время вручную. Иначе договоритесь с клиентом о новом времени.',
      pTaken: 'время уже занято',
      pMsgSubj: (svc, who) => `SUKODA | Сообщение: ${svc} — ${who}`,
      pMsgTitle: 'Сообщение от клиента',
      pMsgIntro: (who, svc) => `${who} пишет вам по теме «${svc}». Ответьте на рабочем столе, клиент увидит ответ в приложении.`,
      pPlanSubj: (name) => `SUKODA | Тариф ${name} активен`,
      pPlanTitle: (name) => `Тариф ${name}`,
      pPlanIntro: (name, price, homes) => `Теперь у вас тариф ${name}: ${price} € в месяц, ${homes ? `до ${homes} ${core.ruPlural(homes, 'дома', 'домов', 'домов')}` : 'без ограничения числа домов'}. Счёт приходит по электронной почте каждый месяц. Отменить тариф можно на рабочем столе в любое время, он продолжит действовать до конца месяца.`,
      pPlanEndedSubj: 'SUKODA | Рабочий стол теперь на бесплатном тарифе',
      pPlanEndedTitle: 'Бесплатный тариф',
      pPlanEndedIntro: (n) => `Ваш платный тариф закончился, и рабочий стол теперь на бесплатном тарифе: до ${n} ${core.ruPlural(n, 'дома', 'домов', 'домов')}. Клиенты, время визитов и данные сохраняются. Добавить новый дом можно, если домов меньше ${n} или если вы снова выберете платный тариф.`,
      pPlanCapSubj: 'SUKODA | Чтобы добавить новый дом, выберите тариф Pro',
      pPlanCapTitle: 'Лимит бесплатного тарифа',
      pPlanCapIntro: (n) => `Вы хотели добавить новый дом в приложении. В бесплатном тарифе до ${n} ${core.ruPlural(n, 'дома', 'домов', 'домов')}, и этот лимит достигнут. В тарифе Pro домов может быть сколько угодно. Выбрать его можно в веб-версии рабочего стола, в разделе «Аккаунт».`,
      pInvoiceSubj: (number, amount) => `SUKODA | Счёт ${number} · ${amount} €`,
      pInvoiceTitle: 'Счёт оплачен',
      pInvoiceIntro: (amount) => `Оплата рабочего стола за месяц получена: ${amount} €.`,
      pInvoicePdf: 'Скачать счёт (PDF)',
      pInvoiceWeb: 'Открыть счёт в браузере',
      pInviteSubj: (name) => `SUKODA | Новый дом по ссылке-приглашению: ${name}`,
      pInviteTitle: 'Новый дом по ссылке-приглашению',
      pInviteIntro: (name) => `Новый клиент по вашей ссылке-приглашению: ${name}. Дом уже в вашем списке. Клиент получил ссылку на приложение по электронной почте. Добавьте график на рабочем столе, и клиент сразу увидит свои визиты.`,
      pHome: 'Дом',
      pInviteCode: 'Код приглашения',
      pCancelSubj: (svc, who) => `SUKODA | Заявка отменена: ${svc} — ${who}`,
      pCancelTitle: 'Заявка отменена',
      pCancelIntro: (who, svc) => `${who}: заявка «${svc}» отменена. Вам ничего делать не нужно.`,
      pAccepted: (when, time) => `Подходит: ${when}, ${time}. Визит в вашем календаре.`,
    },
    es: {
      hello: (n) => (n ? `Hola, ${n}.` : 'Hola.'),
      time: 'Hora',
      at: '', // „martes, 15 de diciembre · 13:00“: the article would change with the hour
      address: 'Dirección',
      minutes: 'min',
      service: 'Servicio',
      price: 'Precio',
      note: 'Nota',
      addToCalendar: 'Añadir al calendario',
      google: 'Google Calendar',
      apple: 'Apple / Outlook',
      portalBtn: 'Abrir la app',
      calTitle: 'Limpieza SUKODA',

      subjConfirmed: 'SUKODA | Tu visita está confirmada',
      confirmedTitle: 'Tu visita está confirmada',
      confirmedIntro: (p) => (p ? `${p} ha fijado una hora para ti.` : 'Tu visita ya tiene hora.'),
      confirmedNote: 'Si la hora no te viene bien, cámbiala en la app.',
      rescheduledNote: 'Si la nueva hora no te viene bien, cámbiala en la app.',
      cancelledNote: 'Si quieres otra hora, escribe en la app.',
      confirmedServiceIntro: (p, s) => (p ? `${p} ha confirmado tu solicitud «${s}» y ha fijado la hora.` : (s ? `Tu solicitud «${s}» está confirmada y ya tiene hora.` : 'Tu visita ya tiene hora.')),

      subjRescheduled: 'SUKODA | Nueva hora para tu visita',
      rescheduledTitle: 'Nueva hora para tu visita',
      rescheduledIntro: (p) => (p ? `${p} ha cambiado la hora de tu visita.` : 'Tu visita tiene una nueva hora.'),
      oldTime: 'Hora anterior',
      newTime: 'Nueva hora',

      subjCancelled: 'SUKODA | Visita cancelada',
      cancelledTitle: 'Visita cancelada',
      cancelledIntro: (p) => (p ? `${p} ha cancelado esta visita.` : 'Esta visita se ha cancelado.'),
      reason: 'Motivo',

      subjReminder: 'SUKODA | Mañana hay limpieza',
      reminderTitle: 'Mañana hay limpieza',
      subjReminderWarranty: 'SUKODA | Mañana hay visita de garantía',
      reminderTitleWarranty: 'Mañana hay visita de garantía',
      subjReminderOther: (p) => (p ? `SUKODA | ${p} viene mañana` : 'SUKODA | Mañana hay visita'),
      reminderTitleOther: (p) => (p ? `${p} viene mañana` : 'Mañana hay visita'),
      reminderIntro: (p, time) => (p ? `${p} llega mañana ${core.esHour(time)}.` : `Tu visita es mañana ${core.esHour(time)}.`),
      reminderAccess: 'Comprueba que se pueda entrar en casa. Si la hora no te viene bien, cámbiala en la app.',

      subjSchedule: 'SUKODA | Tus próximas limpiezas',
      scheduleTitle: 'Tus próximas limpiezas',
      scheduleIntro: (p) => (p ? `${p} ha fijado tus próximas limpiezas. Si quieres, añádelas ya a tu calendario.` : 'Tus próximas limpiezas ya tienen hora. Si quieres, añádelas ya a tu calendario.'),
      scheduleNote: 'Si alguna hora no te viene bien, cámbiala en la app.',
      subjScheduleEnded: 'SUKODA | Tus visitas periódicas han terminado',
      scheduleEndedTitle: 'Tus visitas periódicas han terminado',
      scheduleEndedIntro: (p) => (p ? `${p} ha cancelado tus visitas periódicas.` : 'Tus visitas periódicas han terminado.'),

      subjWelcome: 'SUKODA | Tu casa ya está en la app',
      welcomeTitle: 'Tu casa ya está en la app',
      welcomeIntro: (p) => (p ? `${p} ha añadido tu casa a la app. Allí verás tus visitas y podrás escribir si alguna hora no te viene bien.` : 'Abre la app y consulta tu próxima visita.'),
      welcomeIntroPartner: (p) => (p ? `${p} ha añadido tu casa. Abre la app y consulta tus visitas.` : 'Abre la app y consulta tus visitas.'),
      welcomeFirst: (when) => `Primera visita: ${when.charAt(0).toLowerCase()}${when.slice(1)}.`,
      welcomeBtn: 'Abrir la app',
      welcomeContacts: 'Si el botón no funciona, ve a sukoda.ee/app y escribe el correo electrónico al que llegó este mensaje. Te enviaremos un código de seis dígitos.',

      subjJoin: (p) => `SUKODA | Añade a ${p} a tu casa`,
      joinTitle: (p) => `Añade a ${p} a tu casa`,
      joinIntro: (p) => `Se ha usado tu correo electrónico para responder a una invitación de ${p}. Si has sido tú, confirma y ${p} verá los datos de tu casa y podrá añadir las horas de tus visitas.`,
      joinBtn: 'Confirmar',
      joinIgnore: 'Si no has sido tú, ignora este correo: sin tu confirmación, nadie obtendrá acceso a tu casa en la app. El enlace es válido durante siete días.',

      subjRequestReceived: (s) => `SUKODA | Solicitud recibida: ${s}`,
      subjQuestionSent: (s) => `SUKODA | Pregunta enviada: ${s}`,
      subjIssueSent: (s) => `SUKODA | Incidencia enviada: ${s}`,
      requestReceivedTitle: 'Solicitud recibida',
      questionSentTitle: 'Pregunta enviada',
      issueSentTitle: 'Incidencia enviada',
      requestReceivedIntro: (p) => (p ? `Gracias. ${p} ha recibido tu solicitud y suele confirmar la hora el mismo día.` : 'Gracias. Hemos recibido tu solicitud. Solemos confirmar la hora el mismo día.'),
      subjRescheduleSent: 'SUKODA | Nueva hora pendiente de confirmar',
      rescheduleSentTitle: 'Nueva hora pendiente de confirmar',
      rescheduleSentIntro: () => 'La hora anterior queda cancelada. Te avisaremos cuando la nueva hora esté confirmada.',
      droppedTime: 'Cancelada',
      questionSentIntro: (p) => (p ? `${p} ha recibido tu pregunta y suele responder el mismo día laborable.` : 'Hemos recibido tu pregunta. Solemos responder el mismo día laborable.'),
      issueSentIntro: (p) => (p ? `Gracias por avisar. ${p} ha recibido tu incidencia y suele proponer una hora para revisarla en un plazo de dos días laborables.` : 'Gracias por avisar. Hemos recibido tu incidencia. Solemos proponer una hora para revisarla en un plazo de dos días laborables.'),
      preferredDate: 'Día preferido',
      preferredTime: 'Hora preferida',
      asap: 'Lo antes posible',
      requestReceivedNote: 'Si quieres añadir algo, escribe en la app.',

      subjRequestDeclined: (s) => `SUKODA | «${s}» necesita otra hora`,
      requestDeclinedTitle: 'Propón otra hora',
      requestDeclinedIntro: (p) => (p ? `Lamentablemente, ${p} no puede venir a la hora solicitada. Propón otra hora en la app.` : 'Lamentablemente, la hora solicitada no está disponible. Propón otra hora en la app.'),
      subjIssueReviewed: (s) => `SUKODA | Respuesta a tu incidencia: ${s}`,
      issueReviewedTitle: 'Respuesta a tu incidencia',
      issueReviewedIntro: (p) => (p ? `${p} ha revisado tu incidencia. El defecto que describes no está cubierto por la garantía.` : 'Hemos revisado tu incidencia. El defecto que describes no está cubierto por la garantía.'),
      issueReviewedNote: 'Si quieres, hacemos el trabajo como servicio de pago. Escríbenos en la app y acordamos una hora.',
      message: 'Mensaje',
      explanation: 'Explicación',

      subjCompleted: (s) => `SUKODA | Hecho: ${s}`,
      completedTitle: 'Hecho',
      completedIntro: (p, s) => (p ? `${p} ha completado «${s}».` : (s ? `Se ha completado «${s}».` : 'El trabajo está hecho.')),
      completedNote: 'Si algo quedó sin hacer o quieres darnos tu opinión, escribe en la app.',


      subjAway: 'SUKODA | Ausencia registrada',
      awayTitle: 'Ausencia registrada',
      awayIntro: (p, by) => (by === 'provider' && p ? `${p} ha anotado que estarás fuera. Durante ese tiempo no habrá visitas.` : (p ? `${p} sabe que estarás fuera. Durante ese tiempo no habrá visitas.` : 'Durante ese tiempo no habrá visitas.')),
      awayPeriod: 'Ausencia',
      awayCancelled: 'Visitas que se cancelan',
      awayNone: 'No había ninguna visita en ese periodo.',
      awayResume: 'Cuando vuelvas, las visitas seguirán como siempre. Si tus planes cambian, quita la ausencia en la app.',
      subjAwayRemoved: 'SUKODA | Ausencia eliminada',
      awayRemovedTitle: 'Ausencia eliminada',
      awayRemovedIntro: (p) => (p ? `${p} sabe que al final estarás en casa. Las visitas siguen como siempre.` : 'Las visitas siguen como siempre.'),
      // ---- To the housekeeper ----
      pOpenDesk: 'Abrir agenda',
      pClient: 'Cliente',
      pAwayBackSubj: (who) => `SUKODA | Al final, ${who} estará en casa`,
      pAwayBackTitle: 'Al final, el cliente estará en casa',
      pAwayBackIntro: (who, when) => `Al final, ${who} estará en casa: ${when.toLowerCase()}. Las visitas canceladas vuelven a estar en tu calendario.`,
      pAwaySubj: (who, when) => `SUKODA | ${who} estará fuera: ${when}`,
      pAwayTitle: 'El cliente estará fuera',
      pAwayIntro: (who, address, when) => `${who} (${address}) estará fuera: ${when.toLowerCase()}.`,
      pAwayNote: (note) => ` Nota: «${note}».`,
      pAwayRest: ' Esas visitas se cancelan y el horario habitual se retoma después de la ausencia.',
      pToday: 'hoy',
      pTomorrow: 'mañana',
      pDayAfter: 'pasado mañana',
      pVisit: 'Visita',
      pFlowers: 'Flores',
      pAmount: 'Importe',
      pSeasonal: 'Ramo de temporada',
      pBuyOne: 'Compra un ramo',
      pBuyMany: (n) => `Compra ${n} ${n === 1 ? 'ramo' : 'ramos'}`,
      pFlowersOne: (who, when) => `${who} quiere flores. Visita: ${when}. Compra un ramo y llévalo contigo. El importe se suma al resumen del mes cuando marques la visita como hecha.`,
      pFlowersMany: 'Tus clientes quieren flores. Compra los ramos y llévalos contigo. Los importes se suman al resumen del mes cuando marques las visitas como hechas.',
      pFlowersPushMany: (n, when) => `${n} ${n === 1 ? 'ramo' : 'ramos'}, el primero: ${when}.`,
      pFlowersSubjOne: (who, when) => `SUKODA | Lleva flores: ${who}, ${when}`,
      pFlowersSubjMany: (n) => `SUKODA | Lleva flores: ${n} ${n === 1 ? 'ramo' : 'ramos'}`,
      pLinkSubj: 'SUKODA Agenda | Tu enlace de acceso',
      pLinkTitle: 'Tu enlace de acceso',
      pLinkIntro: 'Pulsa el botón para abrir tu agenda. El enlace es válido durante 30 días.',
      pSoon: 'Lo antes posible',
      pReqResched: 'Nueva hora por confirmar',
      pReqQuestion: 'Nueva pregunta',
      pReqIssue: 'Nueva incidencia',
      pReqWish: 'Nueva solicitud',
      pReqReschedIntro: (who) => `${who} ha cancelado la hora que tenía y quiere otra. Confirma la nueva hora en tu agenda.`,
      pReqQuestionIntro: (who) => `${who} te ha enviado una pregunta. Responde en tu agenda; el cliente verá la respuesta en la app.`,
      pReqIssueIntro: (who) => `${who} ha comunicado una incidencia. Propón en tu agenda una hora para revisarla o responde por escrito.`,
      pReqWishIntro: (who) => `${who} ha pedido un servicio. Confirma una hora o responde en tu agenda.`,
      pSubjQuestion: 'Pregunta',
      pSubjIssue: (svc) => `Incidencia: ${svc}`,
      pSubjWish: (svc) => `Nueva solicitud: ${svc}`,
      pRowTopic: 'Tema',
      pRowCancelled: 'Cancelada',
      pRowNow: 'Hora reservada',
      pRowDay: 'Día preferido',
      pRowTime: 'Hora preferida',
      pRowUrgency: 'Urgencia',
      pUrgent: 'Urgente — afecta al día a día',
      pRowFlowerSum: 'Importe de las flores',
      pRowAccess: 'Acceso para esta visita',
      pRowQuestion: 'Pregunta',
      pRowDescription: 'Descripción',
      pRowContact: 'Contacto',
      pDigestSubj: 'SUKODA | Limpiezas que no están en tu calendario',
      pDigestTitle: 'Pendiente de tu decisión',
      pDigestIntro: 'No hemos puesto estas limpiezas en tu calendario porque el día es festivo o la hora ya está ocupada. Si vas a limpiar ese día de todos modos, añade la hora a mano. Si no, acuerda otra hora con el cliente.',
      pTaken: 'la hora ya está ocupada',
      pMsgSubj: (svc, who) => `SUKODA | Mensaje: ${svc} — ${who}`,
      pMsgTitle: 'El cliente te ha escrito',
      pMsgIntro: (who, svc) => `${who} te ha escrito sobre «${svc}». Responde en tu agenda; el cliente verá la respuesta en la app.`,
      pPlanSubj: (name) => `SUKODA | El plan ${name} está activo`,
      pPlanTitle: (name) => `Plan ${name}`,
      pPlanIntro: (name, price, homes) => `Tu agenda tiene ahora el plan ${name}: ${price} € al mes, ${homes ? `hasta ${homes} ${homes === 1 ? 'casa' : 'casas'}` : 'casas ilimitadas'}. Te enviamos la factura cada mes por correo electrónico. Puedes cancelar el plan en tu agenda cuando quieras; seguirá activo hasta final de mes.`,
      pPlanEndedSubj: 'SUKODA | Tu agenda está ahora en el plan gratis',
      pPlanEndedTitle: 'Plan gratis',
      pPlanEndedIntro: (n) => `Tu plan de pago ha terminado y tu agenda está ahora en el plan gratis: hasta ${n} ${n === 1 ? 'casa' : 'casas'}. Se conservan tus clientes, visitas y datos. Puedes añadir una casa nueva si tienes menos de ${n} ${n === 1 ? 'casa' : 'casas'} o si vuelves a elegir un plan de pago.`,
      pPlanCapSubj: 'SUKODA | Elige Pro para añadir una casa nueva',
      pPlanCapTitle: 'Límite del plan gratis',
      pPlanCapIntro: (n) => `Has intentado añadir una casa nueva en la app. El plan gratis incluye hasta ${n} ${n === 1 ? 'casa' : 'casas'} y has llegado a ese límite. Con Pro puedes tener todas las casas que quieras. Puedes elegirlo en la agenda web, en la pestaña Cuenta.`,
      pInvoiceSubj: (number, amount) => `SUKODA | Factura ${number} · ${amount} €`,
      pInvoiceTitle: 'Factura pagada',
      pInvoiceIntro: (amount) => `Se ha pagado la cuota mensual de tu agenda: ${amount} €.`,
      pInvoicePdf: 'Descargar factura (PDF)',
      pInvoiceWeb: 'Ver factura en línea',
      pInviteSubj: (name) => `SUKODA | Nueva casa con tu enlace de invitación: ${name}`,
      pInviteTitle: 'Nueva casa con tu enlace de invitación',
      pInviteIntro: (name) => `${name} ha dejado sus datos a través de tu enlace de invitación y su casa ya está en tu lista. El cliente ha recibido por correo electrónico el enlace a la app. Añade el horario fijo en tu agenda y el cliente verá sus visitas enseguida.`,
      pHome: 'Casa',
      pInviteCode: 'Código de invitación',
      pCancelSubj: (svc, who) => `SUKODA | Solicitud cancelada: ${svc} — ${who}`,
      pCancelTitle: 'Solicitud cancelada',
      pCancelIntro: (who, svc) => `${who} ha cancelado su solicitud «${svc}». No tienes que hacer nada.`,
      pAccepted: (when, time) => `Me viene bien: ${when}, ${time}. La visita ya está en tu calendario.`,
    },
  };

  /**
   * Customer-facing copy. Each key is picked from { et, en, ru }; a blank falls back to et. `country`: the reader's, whose
   * words it uses (lib/us-sonad.js); what a sentence is given (a name, an address, a title) stays as it came.
   */
  function t(lang, country) {
    const l = core.langOf({ lang });
    const out = {};
    for (const key of Object.keys(T.et)) {
      const v = core.pick({ et: T.et[key], en: T.en[key], ru: T.ru[key], es: T.es[key] }, l, country);
      out[key] = typeof v === 'function' ? (...args) => countryWords(v(...args), l, country, args) : v;
    }
    return out;
  }

  /**
   * Estonian and English dates stay on the shared formatter. Every later language of the list (ru, es …) takes Intl's long
   * form in its own locale. `zone`: the home's, else Tallinn.
   */
  const dateInEtEn = formatDate;
  function formatWhen(date, lang, zone) {
    if (lang === 'et' || lang === 'en' || !core.LANGS.includes(lang)) return dateInEtEn(date, lang, zone);
    const d = date instanceof Date ? date : (date && typeof date.toDate === 'function' ? date.toDate() : null);
    if (!d || Number.isNaN(d.getTime())) return dateInEtEn(date, 'et', zone);
    const s = new Intl.DateTimeFormat(keeled.localeOf(lang), {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone || core.TALLINN_TIME_ZONE,
    }).format(d);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  /** A day in the middle of a sentence is written small, except in English */
  const inSentence = (day, lang) => (lang === 'en' ? day : day.charAt(0).toLowerCase() + day.slice(1));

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
    const role = core.pick({ et: 'garantiimeeskond', en: 'warranty team', ru: 'гарантийная команда', es: 'equipo de garantía' }, langOf(order));
    // Spanish names the team before its owner
    const sender = langOf(order) === 'es' ? `Equipo de garantía de ${b.name}` : `${b.name} ${role}`;
    return `${sender} <${site.MAIL_FROM_ADDRESS}>`;
  }
  /** White label: the developer's name stands where the wordmark is; the footer says who runs the app. */
  const brandLine = (brand) => (brand.project ? `${brand.name} · ${brand.project}` : brand.name);

  /** `brand` = brandOf(order) or omitted. The frame itself is lib/email-ui.js, shared with index.js. */
  function wrap(inner, lang, brand) {
    return ui.shell(inner, lang, brand && brand.name ? brandLine(brand) : '');
  }

  const { H2, P, LABEL, ROW } = ui;

  function timeBox({ label, start, end, address, lang, zone, country, extraRows = '' }) {
    const tt = t(lang, country);
    const dur = start && end ? Math.round((end.getTime() - start.getTime()) / 60000) : null;
    // The same card as the next visit on the resident's Kodu: the clock first, then the day.
    return ui.CARD(`
        ${LABEL(label)}
        <p style="margin:0;color:${ui.C.black};font-family:${ui.SERIF};font-size:56px;line-height:1;">${escapeHtml(formatTime(start, zone, country))}</p>
        <p style="margin:8px 0 0 0;color:${ui.C.black};font-family:${ui.SANS};font-size:18px;line-height:1.4;">${escapeHtml(formatWhen(start, lang, zone))}${dur ? ` <span style="color:${ui.C.muted};">· ${dur} ${tt.minutes}</span>` : ''}</p>
        ${address ? ROW(tt.address, escapeHtml(address)) : ''}
        ${extraRows}`, 'margin-bottom:28px;');
  }

  function calendarLinks({ title, start, end, address, description, lang, country }) {
    const tt = t(lang, country);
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

  /**
   * The phone notice of a letter about visit times: the letter's own title and sentence. It goes when the housekeeper
   * set, moved or dropped the time (Marko 23.12.2026), never to a family that did it itself.
   */
  function visitTimePush(lang, title, body, url = PORTAL_URL, over) {
    return push.message({ type: 'visit_time', lang, title, body, url, expiresAt: over?.getTime() });
  }

  /** One template for confirmed / rescheduled / cancelled / reminder. `byFamily`: they pressed it themselves, so no push */
  function visitEmail({ kind, order, booking, provider, providerName, lang, oldStart, reason, byFamily = false }) {
    const country = core.homeCountry(order);
    const tt = t(lang, country);
    providerName = faceOf(order, providerName);
    const brand = brandOf(order);
    const start = toDate(booking.scheduledAt);
    const end = toDate(booking.endTime) || new Date(start.getTime() + 2 * 3600000);
    const zone = core.homeZone(order);
    const name = firstName(primaryName(order));
    const category = visitCategory(booking, provider);
    const svc = booking.serviceId ? core.serviceName(booking.serviceId, lang, country) : '';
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
      body = timeBox({ label: tt.time, start, end, address: booking.address, lang, zone, country, extraRows })
        + calendarLinks({ title, start, end, address: booking.address, description: calDesc, lang, country });
    } else if (kind === 'rescheduled') {
      subject = tt.subjRescheduled;
      heading = tt.rescheduledTitle;
      intro = tt.rescheduledIntro(providerName);
      note = tt.rescheduledNote;
      const old = toDate(oldStart);
      body = (old ? `<p style="margin:0 0 6px 0;color:#5F5A54;font-size:13px;">${tt.oldTime}: <s>${escapeHtml(formatWhen(old, lang, zone))}, ${escapeHtml(formatTime(old, zone, country))}</s></p>` : '')
        + timeBox({ label: tt.newTime, start, end, address: booking.address, lang, zone, country, extraRows })
        + calendarLinks({ title, start, end, address: booking.address, description: calDesc, lang, country });
    } else if (kind === 'cancelled') {
      subject = tt.subjCancelled;
      heading = tt.cancelledTitle;
      intro = tt.cancelledIntro(providerName);
      note = tt.cancelledNote;
      body = timeBox({ label: tt.droppedTime, start, end, address: booking.address, lang, zone, country, extraRows: reason ? ROW(tt.reason, escapeHtml(reason)) : '' });
    } else { // reminder — subject and title follow the kind of visit, not the cleaning default
      if (category === 'cleaning') { subject = tt.subjReminder; heading = tt.reminderTitle; }
      else if (category === 'warranty') { subject = tt.subjReminderWarranty; heading = tt.reminderTitleWarranty; }
      else { subject = tt.subjReminderOther(providerName); heading = tt.reminderTitleOther(providerName); }
      intro = tt.reminderIntro(providerName, formatTime(start, zone, country));
      body = timeBox({ label: tt.time, start, end, address: booking.address, lang, zone, country, extraRows })
        + P(tt.reminderAccess)
        + calendarLinks({ title, start, end, address: booking.address, description: calDesc, lang, country });
    }

    const html = wrap(
      H2(heading) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(intro)}`) + body + portalBlock(lang, portalUrl, note),
      lang, brand,
    );
    return {
      subject: brandSubject(order, subject),
      html,
      push: kind === 'reminder'
        // „Homme“ is true until the visit starts: a phone that was off gets nothing after that
        ? push.message({ type: 'visit_tomorrow', lang, title: heading, body: intro, url: portalUrl, expiresAt: start.getTime() })
        : byFamily ? undefined : visitTimePush(lang, heading, `${svc ? `${svc} · ` : ''}${formatWhen(start, lang, zone)}, ${formatTime(start, zone, country)}`, portalUrl, end),
    };
  }

  /** `byDesk`: the housekeeper set the times just now. The nightly top-up sends the letter and leaves the phone quiet */
  function scheduleEmail({ order, bookings, providerName, lang, byDesk = false }) {
    const tt = t(lang, core.homeCountry(order));
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const zone = core.homeZone(order);
    const rows = bookings.map((b) => {
      const start = toDate(b.scheduledAt);
      const end = toDate(b.endTime) || new Date(start.getTime() + 2 * 3600000);
      const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const g = new URLSearchParams({ action: 'TEMPLATE', text: tt.calTitle, dates: `${fmt(start)}/${fmt(end)}`, location: b.address || '' });
      const ics = new URLSearchParams({ title: tt.calTitle, start: start.toISOString(), end: end.toISOString(), location: b.address || '' });
      const link = 'color:#141312;text-decoration:none;border-bottom:1px solid #D1C9BF;font-size:12px;margin-left:10px;';
      return `<tr>
        <td style="padding:14px 0;border-bottom:1px solid #E6E0D8;color:#141312;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-size:17px;font-weight: 400;">${escapeHtml(formatWhen(start, lang, zone))}<span style="color:#5F5A54;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:15px;"> · ${tt.at} ${escapeHtml(formatTime(start, zone, core.homeCountry(order)))}</span></td>
        <td style="padding:14px 0;border-bottom:1px solid #E6E0D8;text-align:right;white-space:nowrap;"><a href="https://calendar.google.com/calendar/render?${g}" style="${link}">Google</a><a href="${SITE}/api/calendar?${ics}" style="${link}">Apple / Outlook</a></td>
      </tr>`;
    }).join('');
    const html = wrap(
      H2(tt.scheduleTitle) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(tt.scheduleIntro(providerName))}`)
      + `<div style="background:#FFFFFF;padding:8px 28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;"><table style="width:100%;border-collapse:collapse;">${rows}</table></div>`
      + P(tt.scheduleNote) + portalBlock(lang),
      lang, brandOf(order),
    );
    const first = toDate(bookings[0]?.scheduledAt);
    return { subject: brandSubject(order, tt.subjSchedule), html, push: byDesk && first ? visitTimePush(lang, tt.scheduleTitle, `${formatWhen(first, lang, zone)}, ${formatTime(first, zone, core.homeCountry(order))}`) : undefined };
  }

  /** The housekeeper ended the repeating visits and none is left: what drops out, extras included (Marko 23.12.2026) */
  function scheduleEndedEmail({ order, cancelled, providerName, lang }) {
    const country = core.homeCountry(order);
    const tt = t(lang, country);
    const zone = core.homeZone(order);
    const intro = tt.scheduleEndedIntro(faceOf(order, providerName));
    const rows = cancelled.map((b) => {
      const s = toDate(b.scheduledAt);
      const what = b.serviceId ? `${core.serviceName(b.serviceId, lang, country)} · ` : '';
      return `<p style="margin:8px 0 0 0;color:#5F5A54;font-size:15px;">${escapeHtml(`${what}${formatWhen(s, lang, zone)}, ${formatTime(s, zone, country)}`)}</p>`;
    }).join('');
    const html = wrap(
      H2(tt.scheduleEndedTitle) + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(intro)}`)
      + (rows ? `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">${LABEL(tt.awayCancelled)}${rows}</div>` : '')
      + portalBlock(lang, undefined, tt.cancelledNote),
      lang, brandOf(order),
    );
    return { subject: brandSubject(order, tt.subjScheduleEnded), html, push: visitTimePush(lang, tt.scheduleEndedTitle, intro) };
  }

  /** `role` = the inviting partner's category; anything but cleaning gets the neutral intro */
  function welcomeEmail({ order, providerName, portalUrl, lang, role = 'cleaning', firstWhen }) {
    const tt = t(lang, core.homeCountry(order));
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

  /**
   * The home's owner confirms a specialist whose invite code was used with this address (/lunasta, Marko 10.12.2026).
   * The name comes straight from the desk, not through faceOf: the letter is about who would join.
   */
  function joinHomeEmail({ order, providerName, url, lang }) {
    const tt = t(lang, core.homeCountry(order));
    const p = String(providerName || '').trim();
    const html = wrap(
      H2(escapeHtml(tt.joinTitle(p))) + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(tt.joinIntro(p))}`)
      + `<div style="margin:32px 0;">${ui.BTN(url, tt.joinBtn)}</div>`
      + P(tt.joinIgnore, 'font-size:13px;'),
      lang, brandOf(order),
    );
    return { subject: brandSubject(order, tt.subjJoin(p)), html };
  }

  const dateOnly = (s) => new Date(`${s}T12:00:00Z`);
  /** "15.–22. sept" — for subjects and chips; "20–27 Dec" and "20–27 дек." in the reader's own language */
  function periodShort(period, lang = 'et', country) {
    const f = new Intl.DateTimeFormat(countryLocale(keeled.localeOf(lang), country), { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const a = dateOnly(period.from); const b = dateOnly(period.to);
    if (period.from === period.to) return f.format(a);
    if (core.langOf(lang) !== 'et') return f.formatRange(a, b);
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
    const tt = t(lang, core.homeCountry(order));
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const rows = (cancelled || []).map((b) => {
      const s = toDate(b.scheduledAt);
      return `<p style="margin:8px 0 0 0;color:#5F5A54;font-size:15px;text-decoration:line-through;">${escapeHtml(formatWhen(s, lang, core.homeZone(order)))} · ${tt.at} ${escapeHtml(formatTime(s, core.homeZone(order), core.homeCountry(order)))}</p>`;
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
    return { subject: brandSubject(order, tt.subjAway), html, push: by === 'provider' ? visitTimePush(lang, tt.awayTitle, tt.awayIntro(providerName, by)) : undefined };
  }

  /** Provider: customer marked themselves away */
  function awayProviderEmail({ provider, order, period, cancelled, removed }) {
    const L = langOf(provider);
    const country = core.countryOf(provider);
    const tt = t(L, country);
    const who = primaryName(order) || tt.pClient;
    const hello = tt.hello(escapeHtml(greetName(provider)));
    const rows = (cancelled || []).map((b) => {
      const s = toDate(b.scheduledAt);
      return `<li style="padding:8px 0;border-bottom:1px solid #E6E0D8;color:#5F5A54;font-size:15px;">${escapeHtml(formatWhen(s, L, core.homeZone(order)))} · ${tt.at} ${escapeHtml(formatTime(s, core.homeZone(order), core.countryOf(provider)))}</li>`;
    }).join('');
    if (removed) {
      return {
        subject: tt.pAwayBackSubj(who),
        html: providerWrap(tt.pAwayBackTitle, `${hello} ${tt.pAwayBackIntro(escapeHtml(who), escapeHtml(periodLabel(period, L)))}`, '', undefined, L),
      };
    }
    return {
      subject: tt.pAwaySubj(who, periodShort(period, L, country)),
      html: providerWrap(tt.pAwayTitle, `${hello} ${tt.pAwayIntro(escapeHtml(who), escapeHtml(primaryAddress(order) || ''), `<strong style="color:#141312;font-weight:400;">${escapeHtml(periodLabel(period, L))}</strong>`)}${period.note ? tt.pAwayNote(escapeHtml(period.note)) : ''}${tt.pAwayRest}`,
        rows ? `<ul style="list-style:none;padding:0;margin:0;background:#FFFFFF;padding:12px 28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</ul>` : `<p style="color:#5F5A54;font-size:15px;">${tt.awayNone}</p>`, undefined, L),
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
    const country = core.homeCountry(order);
    const tt = t(lang, country);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang, country);
    const kind = requestKind(request);
    const kindLabel = kind === 'question'
      ? core.pick({ et: 'Küsimus', en: 'Question', ru: 'Вопрос', es: 'Pregunta' }, lang)
      : kind === 'issue'
        ? core.pick({ et: 'Teade', en: 'Report', ru: 'Обращение', es: 'Incidencia' }, lang, country)
        : tt.service;
    const noteLabel = kind === 'question'
      ? core.pick({ et: 'Sinu küsimus', en: 'Your question', ru: 'Ваш вопрос', es: 'Tu pregunta' }, lang)
      : kind === 'issue'
        ? core.pick({ et: 'Kirjeldus', en: 'Description', ru: 'Описание', es: 'Descripción' }, lang)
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
          ${target ? ROW(isReschedule ? tt.droppedTime : tt.oldTime, `${escapeHtml(formatWhen(target, lang, core.homeZone(order)))}, ${escapeHtml(formatTime(target, core.homeZone(order), core.homeCountry(order)))}`) : ''}
          ${kind !== 'question' ? ROW(tt.preferredDate, escapeHtml(when)) : ''}
          ${kind !== 'question' && core.requestedTimeLabel(request.preferredTime, request.timeWindow, lang, core.homeCountry(order)) ? ROW(tt.preferredTime, escapeHtml(core.requestedTimeLabel(request.preferredTime, request.timeWindow, lang, core.homeCountry(order)))) : ''}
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
    const country = core.homeCountry(order);
    const tt = t(lang, country);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang, country);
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
    const country = core.homeCountry(order);
    const tt = t(lang, country);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang, country);
    const kind = requestKind(request);
    const title = kind === 'question'
      ? core.pick({ et: 'Vastus sinu küsimusele', en: 'Reply to your question', ru: 'Ответ на ваш вопрос', es: 'Respuesta a tu pregunta' }, lang)
      : core.pick({ et: 'Vastus', en: 'Reply', ru: 'Ответ', es: 'Respuesta' }, lang);
    const yours = kind === 'question'
      ? core.pick({ et: 'Sinu küsimus', en: 'Your question', ru: 'Ваш вопрос', es: 'Tu pregunta' }, lang)
      : kind === 'issue'
        ? core.pick({ et: 'Sinu teade', en: 'Your report', ru: 'Ваше обращение', es: 'Tu incidencia' }, lang, country)
        : core.pick({ et: 'Sinu soov', en: 'Your request', ru: 'Ваша заявка', es: 'Tu solicitud' }, lang);
    const asked = lastClientText(request);
    const who = providerName || '';
    const replied = who
      ? core.pick({ et: `${who} vastas sulle.`, en: `${who} replied to you.`, ru: `Вам ответили (${who}).`, es: `${who} te ha respondido.` }, lang)
      : core.pick({ et: 'Said vastuse.', en: 'You have a reply.', ru: 'Вам ответили.', es: 'Tienes una respuesta.' }, lang);
    const html = wrap(
      H2(title) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(replied)}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0 0 16px;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${asked ? ROW(yours, escapeHtml(asked).replace(/\n/g, '<br>')) : ''}
          ${ROW(core.pick({ et: 'Vastus', en: 'Reply', ru: 'Ответ', es: 'Respuesta' }, lang), escapeHtml(message).replace(/\n/g, '<br>'))}
        </div>`
      + P(core.pick({ et: 'Sellele kirjale ei saa vastata. Kirjuta rakenduses.', en: 'You cannot reply to this e-mail. Write in the app.', ru: 'На это письмо нельзя ответить. Напишите в приложении.', es: 'No se puede responder a este correo. Escribe en la app.' }, lang), 'font-size:13px;color:#5F5A54;')
      + portalBlock(lang, requestUrl(requestId)),
      lang, brandOf(order),
    );
    return {
      subject: brandSubject(order, core.pick({ et: `SUKODA | Vastus: ${svc}`, en: `SUKODA | Reply: ${svc}`, ru: `SUKODA | Ответ: ${svc}`, es: `SUKODA | Respuesta: ${svc}` }, lang)),
      html,
      push: push.message({ type: 'request_status', lang, title, body: replied, url: requestUrl(requestId) }),
    };
  }

  /** The partner marked the visit behind a request as done */
  function requestCompletedEmail({ order, request, requestId, providerName, note, lang }) {
    const country = core.homeCountry(order);
    const tt = t(lang, country);
    providerName = faceOf(order, providerName);
    const name = firstName(primaryName(order));
    const svc = requestName(request, lang, country);
    const title = lastClientText(request);
    const html = wrap(
      H2(`${tt.completedTitle}: ${escapeHtml(svc)}`) + P(`${tt.hello(escapeHtml(name))} ${escapeHtml(tt.completedIntro(providerName, svc))}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${title ? ROW(core.pick({ et: 'Sinu soov', en: 'Your request', ru: 'Ваша заявка', es: 'Tu solicitud' }, lang), escapeHtml(title)) : ''}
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
  // Flowers: a resident asks for a bouquet with a visit and the cleaner buys and brings it.
  // There are no flower shops in the system (docs/plaanid/2026-12-08-lilled-ilma-poeta.md).
  // ============================================================
  /**
   * To the cleaner who buys the bouquet herself: what to buy, for whom, by when and for how much.
   * items: [{ order, booking, wish }]
   */
  function cleanerFlowersReminderEmail({ provider, items }) {
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    const dayWord = (start, zone) => {
      const days = Math.round((core.parseDateStr(tallinnDateStr(start, zone)) - core.parseDateStr(todayTallinnStr(0, zone))) / 86400000);
      return days === 0 ? tt.pToday : days === 1 ? tt.pTomorrow : days === 2 ? tt.pDayAfter : formatWhen(start, L, zone);
    };
    const body = items.map(({ order, booking, wish }) => {
      const start = toDate(booking.scheduledAt);
      const zone = core.homeZone(order);
      return `<div style="background:#FFFFFF;padding:20px 24px;margin-bottom:14px;border: 1px solid #E6E0D8;border-radius: 20px;">
        ${LABEL(escapeHtml(primaryName(order) || primaryEmail(order)))}
        ${ROW(tt.pVisit, `${escapeHtml(formatWhen(start, L, zone))}, ${escapeHtml(formatTime(start, zone, core.countryOf(provider)))}`)}
        ${ROW(tt.pFlowers, escapeHtml(wish || tt.pSeasonal))}
        ${booking.price ? ROW(tt.pAmount, escapeHtml(booking.price)) : ''}
        ${ROW(tt.address, escapeHtml(primaryAddress(order) || '-'))}
      </div>`;
    }).join('');
    const first = items[0];
    const when = dayWord(toDate(first.booking.scheduledAt), core.homeZone(first.order));
    const title = items.length > 1 ? tt.pBuyMany(items.length) : tt.pBuyOne;
    const intro = items.length > 1
      ? tt.pFlowersMany
      : tt.pFlowersOne(escapeHtml(primaryName(first.order) || tt.pClient), escapeHtml(when));
    const pushBody = items.length > 1
      ? tt.pFlowersPushMany(items.length, when)
      : `${primaryName(first.order) || tt.pClient}, ${when}${first.booking.price ? ', ' + first.booking.price : ''}.`;
    return {
      subject: items.length > 1 ? tt.pFlowersSubjMany(items.length) : tt.pFlowersSubjOne(primaryName(first.order) || primaryEmail(first.order), when),
      html: providerWrap(title, intro, body, undefined, L),
      push: push.message({ type: 'new_request', lang: L, title, body: pushBody, url: `${HALDUS_URL}?tab=today`, audience: 'provider' }),
    };
  }

  /**
   * Daily at 09:00: remind the cleaner of each bouquet a resident asked for, two days ahead, once per bouquet
   * (flowerReminderSentAt). Nothing is ordered from anyone. The name is from the time it ordered from shops; it
   * stays, so a deploy neither deletes nor creates a scheduled job.
   */
  async function sendFlowerOrders() {
    const now = new Date();
    const horizon = new Date(now.getTime() + (core.FLOWER_REMINDER_DAYS + 1) * 86400000);
    const liveSnap = await db.collection('bookings').where('status', 'in', ['scheduled', 'confirmed']).where('scheduledAt', '>', Timestamp.fromDate(now)).where('scheduledAt', '<', Timestamp.fromDate(horizon)).get();
    const orders = {}; const providers = {};
    const orderFor = async (id) => { if (!(id in orders)) { const d = await db.collection('orders').doc(id).get(); orders[id] = d.exists ? { id: d.id, ...d.data() } : null; } return orders[id]; };
    const providerFor = async (id) => { if (!id) return null; if (!(id in providers)) providers[id] = await loadProvider(id); return providers[id]; };
    const today = todayTallinnStr(0);

    const reminders = {};
    for (const d of liveSnap.docs) {
      const b = d.data();
      if (b.serviceId !== 'flowers' || b.flowerReminderSentAt || !b.orderId) continue;
      if (!core.flowerReminderDue(tallinnDateStr(toDate(b.scheduledAt)), today)) continue;
      const order = await orderFor(b.orderId);
      if (!order || order.status !== 'paid' || order.pausedAt) continue;
      // Only the home's housekeeper brings flowers: a line an old shop still holds gets no mail it cannot act on
      if (b.providerId && b.providerId !== order.providerId) continue;
      const provider = await providerFor(order.providerId);
      if (!provider || !providerReplyTo(provider)) continue;
      let wish = '';
      if (b.requestId) {
        try { const r = await db.collection('serviceRequests').doc(b.requestId).get(); wish = r.exists ? String(r.data().note || '') : ''; } catch (e) { /* the bouquet line stays general */ }
      }
      wish = wish.replace(/^(Lilled|Flowers|Цветы):\s*/i, '').replace(/\.$/, '') || order.homeProfile?.flowerPreference || '';
      (reminders[provider.id] = reminders[provider.id] || { provider, items: [] }).items.push({ ref: d.ref, order, booking: { id: d.id, ...b }, wish });
    }
    let reminded = 0;
    for (const { provider, items } of Object.values(reminders)) {
      items.sort((x, y) => toDate(x.booking.scheduledAt) - toDate(y.booking.scheduledAt));
      const mail = cleanerFlowersReminderEmail({ provider, items });
      try {
        await sendEmail({ to: providerReplyTo(provider), subject: mail.subject, html: mail.html });
        await deliverMailPush('providers', provider, mail);
        for (const it of items) { await it.ref.update({ flowerReminderSentAt: FieldValue.serverTimestamp() }); reminded += 1; }
      } catch (e) { console.error('sendFlowerOrders: cleaner reminder failed', provider.id, e); await slack.itemFailed('sendFlowerOrders', e); }
    }

    console.log(`sendFlowerOrders: ${reminded} cleaner reminders`);
    return { reminded };
  }

  /** The housekeeper's mail language: her desk's; a mail that goes to SUKODA's inbox instead (no address of hers) is Estonian */
  function providerMailLang(provider) {
    return providerReplyTo(provider) ? langOf(provider) : 'et';
  }

  // Provider-facing, in `lang` (the desk's); the button opens the desk unless `cta` says otherwise
  function providerWrap(title, intro, bodyHtml, cta, lang = 'et') {
    const label = cta && cta.label ? cta.label : t(lang).pOpenDesk;
    return wrap(
      H2(title) + P(intro) + bodyHtml
      + `<div style="margin-top:28px;"><a href="${(cta && cta.href) || HALDUS_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${label}</a></div>`,
      lang,
    );
  }

  function providerMagicLinkEmail(url, lang, country) {
    const L = langOf(lang);
    const tt = t(L, country);
    return {
      subject: tt.pLinkSubj,
      html: providerWrap(tt.pLinkTitle, tt.pLinkIntro, '', { href: url }, L),
    };
  }

  /** `lang` and `country`: providerMailLang(provider) and her desk's country for her; 'et' and no country for SUKODA's copy */
  function providerNewRequestEmail({ order, request, lang, country }) {
    const L = langOf(lang);
    const tt = t(L, country);
    const svc = requestName(request, L, country);
    const when = request.preferredDate ? formatWhen(core.parseDateStr(request.preferredDate), L) : tt.pSoon;
    const target = toDate(request.targetScheduledAt);
    const isReschedule = request.type === 'reschedule';
    const kind = isReschedule ? 'visit' : core.serviceKind(request.serviceId);
    const senderName = request.submittedBy?.name || request.customerName || primaryName(order) || tt.pClient;
    const title = isReschedule ? tt.pReqResched : kind === 'question' ? tt.pReqQuestion : kind === 'issue' ? tt.pReqIssue : tt.pReqWish;
    // The letter gets the name escaped, the push as it is
    const introFor = isReschedule
      ? tt.pReqReschedIntro
      : kind === 'question'
        ? tt.pReqQuestionIntro
        : kind === 'issue'
          ? tt.pReqIssueIntro
          : tt.pReqWishIntro;
    // Subject: what and who, without repeating the kind when the service name already says it
    const subjectLead = isReschedule ? tt.pReqResched : kind === 'question' ? tt.pSubjQuestion : kind === 'issue' ? (/pöördumin/i.test(requestName(request, 'et')) ? svc : tt.pSubjIssue(svc)) : tt.pSubjWish(svc);
    const timeLabel = core.requestedTimeLabel(request.preferredTime, request.timeWindow, L, country);
    return {
      subject: `SUKODA | ${subjectLead} — ${primaryName(order) || primaryEmail(order)}`,
      push: push.message({
        type: 'new_request', lang: L, title, body: introFor(senderName), url: `${HALDUS_URL}?tab=requests`, audience: 'provider',
      }),
      html: providerWrap(title, introFor(escapeHtml(senderName)),
        `<div style="background:#FFFFFF;padding:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(isReschedule ? tt.pVisit : kind === 'question' ? tt.pRowTopic : tt.service)}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          ${target ? ROW(isReschedule ? tt.pRowCancelled : tt.pRowNow, `${escapeHtml(formatWhen(target, L, core.homeZone(order)))}, ${escapeHtml(formatTime(target, core.homeZone(order), country))}`) : ''}
          ${kind !== 'question' ? ROW(tt.pRowDay, escapeHtml(when)) : ''}
          ${kind !== 'question' && timeLabel ? ROW(tt.pRowTime, escapeHtml(timeLabel)) : ''}
          ${request.urgent ? ROW(tt.pRowUrgency, tt.pUrgent) : ''}
          ${request.serviceId === 'flowers' && request.price ? ROW(tt.pRowFlowerSum, escapeHtml(request.price)) : ''}
          ${request.flowerPrice ? ROW(tt.pRowFlowerSum, escapeHtml(request.flowerPrice)) : ''}
          ${request.access ? ROW(tt.pRowAccess, escapeHtml(request.access)) : ''}
          ${request.note ? ROW(kind === 'question' ? tt.pRowQuestion : kind === 'issue' ? tt.pRowDescription : tt.note, escapeHtml(request.note)) : ''}
          ${ROW(tt.address, escapeHtml(primaryAddress(order) || '-'))}
          ${ROW(tt.pRowContact, `${escapeHtml(primaryEmail(order))}${order.customer?.phone ? ' · ' + escapeHtml(order.customer.phone) : ''}`)}
        </div>`,
        { href: `${HALDUS_URL}?tab=requests` }, L),
    };
  }

  function providerDigestEmail({ provider, skipped }) {
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    // A skipped date is a holiday (its Estonian name) or a time already taken (`taken`, said in her language)
    const rows = skipped.map((s) => `<li style="padding:8px 0;border-bottom:1px solid #E6E0D8;color:#5F5A54;font-size:15px;"><strong style="color:#141312;font-weight:400;">${escapeHtml(s.customerName)}</strong> — ${escapeHtml(inSentence(formatWhen(dateOnly(s.date), L, core.zoneOf(provider)), L))} (${escapeHtml(s.taken ? tt.pTaken : s.holiday)})</li>`).join('');
    return {
      subject: tt.pDigestSubj,
      html: providerWrap(tt.pDigestTitle, `${tt.hello(escapeHtml(greetName(provider)))} ${tt.pDigestIntro}`,
        `<ul style="list-style:none;padding:0;margin:0;background:#FFFFFF;padding:12px 28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</ul>`, undefined, L),
    };
  }

  // ============================================================
  // Notification dispatch
  // ============================================================

  /**
   * One change to the device lists of the signed-in desk or home: `change(record, email)` gets the record as it is in
   * the transaction. The session is read there too, so a phone registering while „Logi välja kõikjalt“ runs does not
   * come back into the emptied list. False: nobody is signed in.
   */
  async function changeDevices(req, change) {
    const provider = await authenticateProvider(req);
    const auth = provider ? null : await authenticateClient(req);
    if (!provider && !auth) return false;
    const ref = provider ? db.collection('providers').doc(provider.id) : db.collection('orders').doc(auth.orderId);
    const session = db.collection(provider ? 'providerSessions' : 'portalSessions').doc(sha256(req.headers.authorization.slice(7)));
    // A gift home's owner is its recipient, and its notices go by that address (core.homePeople)
    const email = !auth ? '' : auth.viewer.primary ? core.ownerEmail(auth.order) : auth.viewer.email;
    return db.runTransaction(async (tx) => {
      const [record, held] = [await tx.get(ref), await tx.get(session)];
      if (!record.exists || !held.exists) return false;
      tx.update(ref, { ...change(record.data(), email), updatedAt: FieldValue.serverTimestamp() });
      return true;
    });
  }

  /** Devices the push service called dead leave the record, read fresh: a phone may have registered meanwhile. */
  async function pruneDevices(collection, id, result) {
    if (!id || !(result?.dead?.length || result?.gone?.length)) return;
    const ref = db.collection(collection).doc(id);
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      const left = doc.exists && push.withoutDead(doc.data(), result);
      if (left) tx.update(ref, left);
    });
  }

  /** `collection`: 'orders' for a home, whose notices go only to its present people, 'providers' for a desk. */
  async function deliverMailPush(collection, record, mail) {
    if (!mail || !mail.push) return;
    try {
      const people = collection === 'orders' ? core.homePeople(record) : null;
      await pruneDevices(collection, record.id, await push.deliver(mail.push, push.devicesOf(record, people)));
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
    await deliverMailPush('orders', order, mail);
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
    await deliverMailPush('orders', order, mail);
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
    await deliverMailPush('orders', order, mail);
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
  /** The desk's address for a family's answer; not a hidden one, because Apple passes on only the letters SUKODA sends. */
  function familyReplyTo(provider) {
    const e = providerReplyTo(provider);
    return core.hidesEmail(provider, e) ? undefined : e;
  }
  /** The desk's address as a family sees it */
  const familyEmail = (provider) => (core.hidesEmail(provider, provider.email) ? '' : provider.email || '');
  /** Request and visit mail is read in the portal; replies must not land in a partner inbox */
  const PORTAL_REPLY_TO = site.NO_REPLY_ADDRESS;

  /** `request`: the wish this visit answers, so its sender hears too. `byFamily`: they took the time themselves (visitEmail). */
  async function sendVisitNotification(kind, { order, booking, provider, oldStart, reason, request, byFamily }) {
    const lang = langOf(order);
    const p = provider || (booking.providerId ? await loadProvider(booking.providerId) : null);
    const mail = visitEmail({ kind, order, booking, provider: p, providerName: p?.name || '', lang, oldStart, reason, byFamily });
    return request ? notifyRequest(order, request, mail, { replyTo: PORTAL_REPLY_TO }) : notifyOrder(order, mail, { replyTo: PORTAL_REPLY_TO });
  }

  // An hourly job stops starting new work after this, inside the 540 s limit; the next hour finishes the rest
  const RUN_BUDGET_MS = 480 * 1000;

  /**
   * Hourly (index.js sendVisitReminders): the day-before reminder of each visit in its home's own morning
   * (core.reminderDue). Visits go one at a time, since Resend's request limit is not known yet (question 12).
   * One letter per visit across runs: a transaction takes the visit before anything is sent.
   */
  async function sendVisitReminders({ clock = Date.now } = {}) {
    const startMs = clock();
    const stopAtMs = startMs + RUN_BUDGET_MS;
    // A home's tomorrow ends at most 41 hours after its 08:00 (a 25-hour autumn day); 48 h covers every zone
    const snap = await db.collection('bookings')
      .where('status', '==', 'scheduled')
      .where('reminderSent', '==', false)
      .where('scheduledAt', '>=', Timestamp.fromMillis(startMs))
      .where('scheduledAt', '<=', Timestamp.fromMillis(startMs + 48 * 3600000))
      .get();
    const orders = {};
    const providers = {};
    let sent = 0; let left = 0;
    for (const doc of snap.docs) {
      if (clock() >= stopAtMs) { left += 1; continue; }
      const b = doc.data();
      try {
        // 1. The home (its zone) and the provider are read first: a failed read leaves the visit to the next hour
        if (b.orderId && !(b.orderId in orders)) {
          const o = await db.collection('orders').doc(docId(b.orderId)).get();
          orders[b.orderId] = o.exists ? { ...o.data(), id: o.id } : null;
        }
        const order = b.orderId ? orders[b.orderId] : null;
        const visitMs = toDate(b.scheduledAt)?.getTime();
        if (!core.reminderDue({ visitMs, zone: core.homeZone(order), nowMs: clock(), armedMs: core.reminderArmedMs(b) })) continue;
        if (order && b.providerId && !(b.providerId in providers)) providers[b.providerId] = await loadProvider(b.providerId);
        // 2. Taken in a transaction, only while it is still the same scheduled visit: a job Pub/Sub starts twice
        // finds it taken. A visit with no home has nobody to remind; it is taken so no hour picks it again.
        const taken = await db.runTransaction(async (tx) => {
          const cur = await tx.get(doc.ref);
          const c = cur.exists ? cur.data() : null;
          if (!c || c.status !== 'scheduled' || c.reminderSent || toDate(c.scheduledAt)?.getTime() !== visitMs) return false;
          tx.update(doc.ref, { reminderSent: true, updatedAt: FieldValue.serverTimestamp() });
          return true;
        });
        if (!taken) continue;
        if (!order) { console.warn('Reminder skipped, visit has no home:', doc.id); continue; }
        // 3. Only then the letter and the push. A failure from here on keeps the marker: the letter may already
        // have reached some of the contacts, and a second one is worse than none.
        await sendVisitNotification('reminder', { order, booking: b, provider: providers[b.providerId] || null });
        sent += 1;
      } catch (e) {
        console.error('sendVisitReminders: failed for', doc.id, e);
        await slack.itemFailed('sendVisitReminders', e);
      }
    }
    console.log(`sendVisitReminders: ${sent} sent of ${snap.docs.length}, ${left} left for the next hour`);
    return { sent, left };
  }

  // ============================================================
  // Bookings (visits)
  // ============================================================

  // Errors that repeat across handlers, in every language; the desk (haldus.html errText) and the family pages
  // (lunasta.html, minu.html errText) show their own. One table, so the same sentence reads the same everywhere.
  // sendEmail answered false: Resend refused the letter the person is waiting for
  const MAIL_REFUSED = { error: { et: 'Kirja ei õnnestunud saata. Proovi uuesti.', en: 'The e-mail could not be sent. Try again.', ru: 'Письмо не удалось отправить. Попробуйте снова.', es: 'No se ha podido enviar el correo. Inténtalo de nuevo.' } };
  const ERR = {
    client: { et: 'Klienti ei leitud', en: 'Client not found.', ru: 'Клиент не найден.', es: 'No se ha encontrado al cliente.' },
    visit: { et: 'Visiiti ei leitud', en: 'Visit not found.', ru: 'Визит не найден.', es: 'No se ha encontrado la visita.' },
    original: { et: 'Algset visiiti ei leitud. Visiit võib olla tühistatud.', en: 'The original visit was not found. It may have been cancelled.', ru: 'Исходный визит не найден. Возможно, его отменили.', es: 'No se ha encontrado la visita original. Puede que se haya cancelado.' },
    badTime: { et: 'Kuupäev või kellaaeg ei ole õige', en: 'The date or time is not valid.', ru: 'Дата или время указаны неверно.', es: 'La fecha o la hora no son válidas.' },
    name: { et: 'Nimi on kohustuslik', en: 'Name is required.', ru: 'Укажите имя.', es: 'Escribe el nombre.' },
    email: { et: 'E-posti aadress ei ole õige', en: 'The e-mail address is not valid.', ru: 'Адрес эл. почты указан неверно.', es: 'La dirección de correo no es válida.' },
    address: { et: 'Aadress on kohustuslik', en: 'Address is required.', ru: 'Укажите адрес.', es: 'Escribe la dirección.' },
    code: { et: 'Sisesta kood', en: 'Enter the code.', ru: 'Введите код.', es: 'Escribe el código.' },
    signIn: { et: 'Sisenemine ei õnnestunud. Proovi uuesti.', en: 'Sign-in did not work. Try again.', ru: 'Войти не удалось. Попробуйте снова.', es: 'No se ha podido iniciar sesión. Inténtalo de nuevo.' },
  };

  // The desk's answers about a wish, in every language; the desk shows its own (haldus.html errText)
  const WISH_ERR = {
    gone: { et: 'Soovi ei leitud', en: 'Request not found.', ru: 'Заявка не найдена.', es: 'No se ha encontrado la solicitud.' },
    answered: { et: 'Sellele soovile on juba vastatud', en: 'This request has already been answered.', ru: 'На эту заявку уже ответили.', es: 'Ya se ha respondido a esta solicitud.' },
    noHome: ERR.client,
    badTime: ERR.badTime,
    past: { et: 'See aeg on juba möödas. Vali aeg tulevikus.', en: 'That time has already passed. Pick a time in the future.', ru: 'Это время уже прошло. Выберите время в будущем.', es: 'Esa hora ya ha pasado. Elige una hora futura.' },
    busy: { et: 'Klient kinnitab seda aega just praegu. Proovi hetke pärast uuesti.', en: 'The client is confirming this time right now. Try again in a moment.', ru: 'Клиент как раз подтверждает это время. Попробуйте ещё раз через минуту.', es: 'El cliente está confirmando esta hora ahora mismo. Inténtalo de nuevo en un momento.' },
    cancelled: { et: 'Klient tühistas selle soovi. Sõnumit ei saa enam saata.', en: 'The client cancelled this request. You can no longer send a message.', ru: 'Клиент отменил эту заявку. Отправить сообщение уже нельзя.', es: 'El cliente ha cancelado esta solicitud. Ya no se pueden enviar mensajes.' },
    noMessage: { et: 'Kirjuta sõnum', en: 'Write a message.', ru: 'Напишите сообщение.', es: 'Escribe un mensaje.' },
    noReply: { et: 'Kirjuta vastus', en: 'Write a reply.', ru: 'Напишите ответ.', es: 'Escribe una respuesta.' },
  };

  /** A catalogue service in every language, so the desk shows its own; a title the provider wrote is one name, as written */
  function namesOf(title, serviceId, country) {
    if (title || !serviceId) return null;
    return Object.fromEntries(core.LANGS.map((l) => [l, core.serviceName(serviceId, l, country)]));
  }

  function serializeBooking(id, b, country) {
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
      serviceNames: namesOf(b.title, b.serviceId, country),
      price: b.price || null,
      note: b.note || '',
      customerNote: b.customerNote || '',
      completedNote: b.completedNote || '',
      source: b.source || (b.calBookingUid ? 'cal' : (b.isManualEntry ? 'manual' : 'unknown')),
      hasCal: Boolean(b.calBookingUid),
      scheduleOccurrence: b.scheduleOccurrence || null,
      requestId: b.requestId || null,
      completedAt: tsToIso(b.completedAt),
      cancelReason: b.cancelReason || null,
      previousScheduledAt: tsToIso(b.previousScheduledAt),
      rescheduledBy: b.rescheduledBy || null,
      reminderSent: Boolean(b.reminderSent),
    };
  }

  // excludeId: the visit being moved, or a list with the extras that move along with it
  async function findConflicts(providerId, start, end, excludeId) {
    if (!providerId) return [];
    const excluded = [].concat(excludeId || []);
    const windowStart = new Date(start.getTime() - 12 * 3600000);
    const snap = await db.collection('bookings')
      .where('providerId', '==', providerId)
      .where('scheduledAt', '>=', Timestamp.fromDate(windowStart))
      .where('scheduledAt', '<', Timestamp.fromDate(end))
      .get();
    const out = [];
    for (const doc of snap.docs) {
      if (excluded.includes(doc.id)) continue;
      const b = doc.data();
      if (!['scheduled', 'confirmed'].includes(b.status)) continue;
      const bs = toDate(b.scheduledAt);
      const be = toDate(b.endTime) || new Date(bs.getTime() + 2 * 3600000);
      if (core.overlaps(start, end, bs, be)) out.push(serializeBooking(doc.id, b));
    }
    return out;
  }

  // The rows under the clash warning in every language; the desk shows its own (haldus.html inLang). The Estonian
  // `label` stays too and keeps its prefix ('Sinu…', 'Selles…'): conflictError reads it, and a desk page from before the deploy shows it.
  const CLASH_ROW = {
    own: { et: 'Sinu kalender', en: 'Your calendar', ru: 'Ваш календарь', es: 'Tu calendario' },
    home: { et: 'Selles kodus', en: 'At this home', ru: 'В этом доме', es: 'En esta casa' },
    // the other visit names no provider, or no service
    someone: { et: 'teine spetsialist', en: 'another specialist', ru: 'другой специалист', es: 'otro profesional' },
    cleaning: { et: 'koristus', en: 'cleaning', ru: 'уборка', es: 'limpieza' },
  };

  /** Another provider already coming to this home in the same window. */
  async function findHomeConflicts(orderId, start, end, excludeId, providerId, country) {
    if (!orderId) return [];
    const excluded = [].concat(excludeId || []);
    const windowStart = new Date(start.getTime() - 12 * 3600000);
    const snap = await db.collection('bookings')
      .where('orderId', '==', orderId)
      .where('scheduledAt', '>=', Timestamp.fromDate(windowStart))
      .where('scheduledAt', '<', Timestamp.fromDate(end))
      .get();
    const out = [];
    for (const doc of snap.docs) {
      if (excluded.includes(doc.id)) continue;
      const b = doc.data();
      if (!['scheduled', 'confirmed'].includes(b.status)) continue;
      if (providerId && b.providerId === providerId) continue;
      const bs = toDate(b.scheduledAt);
      const be = toDate(b.endTime) || new Date(bs.getTime() + 2 * 3600000);
      if (!core.overlaps(start, end, bs, be)) continue;
      const labels = Object.fromEntries(core.LANGS.map((l) => {
        // after the first part a row goes on in lower case, as the desk's own rows do (haldus.html visitJobLine);
        // a name the provider typed stays as she typed it ("IKEA kapp")
        const named = b.serviceId ? core.serviceName(b.serviceId, l, country) : core.pick(CLASH_ROW.cleaning, l);
        const what = b.title || named.charAt(0).toLocaleLowerCase(l) + named.slice(1);
        return [l, [core.pick(CLASH_ROW.home, l), b.providerName || core.pick(CLASH_ROW.someone, l), what].join(' · ')];
      }));
      out.push({ ...serializeBooking(doc.id, b), label: labels.et, labels });
    }
    return out;
  }

  async function slotConflicts(provider, orderId, start, end, excludeId) {
    const own = (await findConflicts(provider.id, start, end, excludeId)).map((c) => {
      const labels = Object.fromEntries(core.LANGS.map((l) => [l, `${core.pick(CLASH_ROW.own, l)} · ${c.customerName}`]));
      return { ...c, label: labels.et, labels };
    });
    const home = await findHomeConflicts(orderId, start, end, excludeId, provider.id, core.countryOf(provider));
    return [...own, ...home];
  }

  function conflictError(conflicts) {
    const home = conflicts.some((c) => String(c.label || '').startsWith('Selles'));
    const own = conflicts.some((c) => String(c.label || '').startsWith('Sinu'));
    if (home && own) return { et: 'See aeg kattub sinu kalendriga ja selle kodu teise visiidiga', en: 'This time overlaps a visit in your calendar and another visit at this home.', ru: 'Это время пересекается с вашим календарём и с другим визитом в этом доме.', es: 'Esta hora coincide con otra visita tuya y con otra en esta casa.' };
    if (home) return { et: 'Sel ajal on selles kodus juba teine visiit', en: 'There is already another visit at this home at that time.', ru: 'В это время в этом доме уже есть другой визит.', es: 'A esa hora ya hay otra visita en esta casa.' };
    return { et: 'Sul on samal ajal teine visiit', en: 'You have another visit at the same time.', ru: 'У вас в это же время другой визит.', es: 'Tienes otra visita a la misma hora.' };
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
      reminderArmedAt: FieldValue.serverTimestamp(),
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
   * `moving`: ids of the extras that follow the day's clean to its new hour after this, so they are no clash with it.
   * Returns { created: [booking...], skipped: [{date, holiday}] }.
   */
  async function syncSchedule({ orderId, order, provider, moving = [] }) {
    const schedule = order.schedule;
    if (!schedule || schedule.active === false) return { created: [], skipped: [] };
    if (order.status !== 'paid' || order.pausedAt) return { created: [], skipped: [] };

    // The home's own calendar: its midnight, its clock and its country's holidays
    const zone = core.homeZone(order);
    const country = core.homeCountry(order);
    const from = todayTallinnStr(1, zone);
    const to = todayTallinnStr(SCHEDULE_HORIZON_DAYS, zone);
    const occurrences = core.generateOccurrences(schedule, from, to);
    if (occurrences.length === 0) return { created: [], skipped: [] };

    // Only visits that can still block a date in from..to; the home's older history cannot (core.scheduleReadFrom).
    // No upper bound: a visit moved past `to` still holds the date it was generated for.
    const readFrom = new Date(core.localDayStartIso(core.scheduleReadFrom(from, SCHEDULE_HORIZON_DAYS), zone));
    const existingSnap = await db.collection('bookings')
      .where('orderId', '==', orderId)
      .where('scheduledAt', '>=', Timestamp.fromDate(readFrom))
      .get();
    const have = new Set();
    const extras = [];
    for (const d of existingSnap.docs) {
      const b = d.data();
      // A generated occurrence blocks its date even when cancelled by hand (e.g. customer away),
      // but not when it was superseded by a schedule change — those dates must be re-filled.
      if (b.scheduleOccurrence && !(b.status === 'cancelled' && b.scheduleSuperseded)) have.add(b.scheduleOccurrence);
      if (!['scheduled', 'confirmed'].includes(b.status) || !b.scheduledAt) continue;
      // Also treat a live visit of the same service on the same local date as covering the occurrence. Flowers or
      // windows ordered for that day do not: they are done with the clean, and once left the day without it.
      if (core.standsForScheduled(b.serviceId, schedule.serviceId)) have.add(tallinnDateStr(toDate(b.scheduledAt), zone));
      else extras.push(rideRow({ ...b, id: d.id }, zone));
    }

    const created = [];
    const skipped = [];
    for (const dateStr of occurrences) {
      if (have.has(dateStr)) continue;
      if (core.isDateAway(order.awayPeriods, dateStr)) continue; // household away — silently skip
      if (provider && core.isDateAway(provider.awayPeriods, dateStr)) continue; // provider is away — the visit was already moved
      const holiday = core.holidayName(dateStr, country);
      if (holiday) { skipped.push({ date: dateStr, holiday }); continue; }
      const start = new Date(tallinnLocalDateTimeToISOString(dateStr, schedule.time, zone));
      const durationMin = schedule.durationMin || core.SIZE_DEFAULT_DURATION[order.size] || 180;
      const end = new Date(start.getTime() + durationMin * 60000);
      if (provider?.id) {
        // Only what is done together with this clean may overlap it; any other visit is a clash she hears about
        const visit = { kind: 'regular', orderId, providerId: provider.id, date: dateStr, time: start.getTime() };
        const busy = await findConflicts(provider.id, start, end, extras.filter((x) => core.ridesWith(x, visit) || (x.date === dateStr && moving.includes(x.id))).map((x) => x.id));
        if (busy.length) { skipped.push({ date: dateStr, taken: true }); continue; }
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
   * `extras` (extrasWith) move along before the letter goes out, and are no clash for the visit they go with.
   */
  async function rescheduleVisit({ provider, ref, booking, order, start, durationMin, note, force, notify = true, by = 'provider', request, extras = [] }) {
    if (!core.visitCanMove(booking)) return { error: { et: 'Seda visiiti ei saa enam muuta', en: 'This visit can no longer be changed.', ru: 'Этот визит уже нельзя изменить.', es: 'Esta visita ya no se puede cambiar.' }, status: 400 };
    if (start < new Date()) return { error: { et: 'Uus aeg on juba möödas. Vali aeg tulevikus.', en: 'The new time has already passed. Pick a time in the future.', ru: 'Новое время уже прошло. Выберите время в будущем.', es: 'La nueva hora ya ha pasado. Elige una hora futura.' }, status: 400 };
    const oldStart = toDate(booking.scheduledAt);
    const oldEnd = toDate(booking.endTime);
    const dur = Number.isInteger(Number(durationMin)) && Number(durationMin) >= 15
      ? Math.min(600, Number(durationMin))
      : (oldStart && oldEnd ? Math.round((oldEnd - oldStart) / 60000) : 180);
    const end = new Date(start.getTime() + dur * 60000);

    const conflicts = await slotConflicts(provider, booking.orderId, start, end, [ref.id, ...extras.map((d) => d.id)]);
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
      // On every move, also within 48 h: a visit moved on its own eve is reminded again the day before its new time, and
      // one moved to tomorrow after 08:00 waits like a new one (core.reminderDue)
      reminderSent: false,
      reminderArmedAt: FieldValue.serverTimestamp(),
      flowerReminderSentAt: FieldValue.delete(), // the bouquet is bought for the new day
      ...(note != null ? { note: str(note, 500) } : {}),
      ...calUpdate,
      updatedAt: FieldValue.serverTimestamp(),
    });
    // The wish behind the visit shows its confirmed time to the family and to the desk
    if (booking.requestId) {
      try { await db.collection('serviceRequests').doc(booking.requestId).update({ scheduledAt: Timestamp.fromDate(start), updatedAt: FieldValue.serverTimestamp() }); }
      catch (e) { console.error('wish keeps its old time', booking.requestId, e); }
    }
    await moveExtras(extras, { provider, booking, order, start });

    const updated = { ...booking, scheduledAt: start, endTime: end, providerId: provider.id, providerName: provider.name || null, status: 'scheduled', heldForReschedule: false };
    if (notify) await sendVisitNotification('rescheduled', { order, booking: updated, provider, oldStart, request, byFamily: by === 'client' });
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
      await sendEmail({ to, ...providerNewRequestEmail({ order, request, lang: providerMailLang(provider), country: core.countryOf(provider) }) });
    }
  }

  /**
   * The home's visits for its own view (GET /api/me): the live ones ahead, nearest first in the query, and the latest
   * behind. Two queries: saving a schedule cancels the visits ahead and makes new ones, and in one list of the latest
   * twenty those cancelled ones pushed out the next visit. Superseded ones are left out of what is behind, too.
   */
  async function homeVisits(orderId, now = new Date()) {
    const mine = db.collection('bookings').where('orderId', '==', orderId);
    const at = Timestamp.fromDate(now);
    const [ahead, behind] = await Promise.all([
      mine.where('status', 'in', ['scheduled', 'confirmed']).where('scheduledAt', '>', at).orderBy('scheduledAt', 'asc').limit(30).get(),
      mine.where('scheduledAt', '<=', at).orderBy('scheduledAt', 'desc').limit(40).get(),
    ]);
    return [...ahead.docs].reverse().concat(behind.docs.filter((d) => !d.data().scheduleSuperseded).slice(0, 20));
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
    const s = core.sanitizeAwayPeriod(input, todayTallinnStr(0, core.homeZone(order)), order.awayPeriods);
    // { et, en, ru }: the desk's client card and the resident app both pick the reader's language
    if (s.error) return { error: s.error, status: 400 };
    const period = { ...s.period, createdBy: by, createdAt: Timestamp.fromDate(new Date()) };

    const upcoming = await upcomingBookingsForOrder(orderRef.id);
    const inPeriod = upcoming.filter((b) => { const d = tallinnDateStr(toDate(b.scheduledAt), core.homeZone(order)); return period.from <= d && d <= period.to; });
    // Only the housekeeper's regular visits are cancelled. A separately agreed partner visit (a warranty call, the
    // handyman) stays: the household moves it itself, and its provider is not the one we notify here.
    const isOwnRegular = (b) => (b.kind || (b.serviceId ? 'extra' : 'regular')) !== 'extra' && (!b.providerId || !order.providerId || b.providerId === order.providerId);
    const inRange = inPeriod.filter(isOwnRegular);
    // The flowers and extras done with a cancelled clean go with it, and its line in the letter covers them
    const row = (b) => rideRow(b, core.homeZone(order));
    const going = core.extrasGoing(inRange.map(row), inPeriod.map(row)).map((v) => v.id);
    const extras = inPeriod.filter((b) => going.includes(b.id));
    const kept = inPeriod.filter((b) => !isOwnRegular(b) && !going.includes(b.id));
    for (const b of [...inRange, ...extras]) {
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
    await notifyOrder(order, awayCustomerEmail({ order, period, cancelled: inRange, providerName, lang, by }), { replyTo: familyReplyTo(provider) });
    if (by === 'customer' && provider) {
      await sendEmail({ to: providerReplyTo(provider) || provider.email, ...awayProviderEmail({ provider, order, period, cancelled: inRange }) });
    }
    return { period: serializeAwayPeriod(period), cancelled: inRange.map((b) => serializeBooking(b.id, b, core.homeCountry(order))), kept: kept.map((b) => serializeBooking(b.id, b, core.homeCountry(order))) };
  }

  /**
   * Remove an away period: restore the visits it cancelled (still in the future, not Cal-linked),
   * refill the schedule, notify household (+ provider if the customer did it).
   */
  async function removeAwayPeriod({ orderRef, order, periodId, provider, by }) {
    const period = (order.awayPeriods || []).find((p) => p.id === periodId);
    if (!period) return { error: { et: 'Eemalolekut ei leitud', en: 'Away dates not found.', ru: 'Отъезд не найден.', es: 'No se ha encontrado la ausencia.' }, status: 404 };
    const awayPeriods = (order.awayPeriods || []).filter((p) => p.id !== periodId);
    await orderRef.update({ awayPeriods, updatedAt: FieldValue.serverTimestamp() });

    const snap = await db.collection('bookings').where('orderId', '==', orderRef.id).where('awayPeriodId', '==', periodId).get();
    const now = new Date();
    // The repeating visits ended while they were away: those stay off, and so do the extras ordered with them
    const zone = core.homeZone(order);
    const rows = order.schedule?.active === false ? snap.docs.map((d) => rideRow({ id: d.id, ...d.data() }, zone)) : [];
    const ended = rows.filter((b) => b.source === 'schedule');
    const off = new Set(rows.filter((b) => b.source === 'schedule' || ended.some((c) => core.ridesWith(b, c))).map((b) => b.id));
    let restored = 0;
    for (const d of snap.docs) {
      const b = d.data();
      if (b.status !== 'cancelled' || off.has(d.id)) continue;
      if (b.calBookingUid || toDate(b.scheduledAt) <= now) {
        // Can't silently re-book Cal.com slots; let the schedule refill instead
        if (b.scheduleOccurrence) await d.ref.update({ scheduleSuperseded: true, updatedAt: FieldValue.serverTimestamp() });
        continue;
      }
      await d.ref.update({
        status: 'scheduled', cancelReason: FieldValue.delete(), cancelledBy: FieldValue.delete(), cancelledAt: FieldValue.delete(), awayPeriodId: FieldValue.delete(),
        reminderSent: false, reminderArmedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      // The wish went with its visit (addAwayPeriod) and comes back with it
      if (b.requestId) await db.collection('serviceRequests').doc(b.requestId).set({ status: 'confirmed', cancelReason: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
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
    const tt = t(lang, core.homeCountry(fresh));
    const mail = upcoming.length
      ? (() => { const m = scheduleEmail({ order: fresh, bookings: upcoming, providerName, lang }); return { subject: tt.subjAwayRemoved, html: m.html.replace(escapeHtml(tt.scheduleTitle), escapeHtml(tt.awayRemovedTitle)).replace(escapeHtml(tt.scheduleIntro(providerName)), escapeHtml(tt.awayRemovedIntro(providerName))) }; })()
      : { subject: tt.subjAwayRemoved, html: wrap(H2(tt.awayRemovedTitle) + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(tt.awayRemovedIntro(providerName))}`) + portalBlock(lang), lang) };
    if (by === 'provider') mail.push = visitTimePush(lang, tt.awayRemovedTitle, tt.awayRemovedIntro(faceOf(order, providerName)));
    await notifyOrder(fresh, mail, { replyTo: familyReplyTo(provider) });
    if (by === 'customer' && provider) {
      await sendEmail({ to: providerReplyTo(provider) || provider.email, ...awayProviderEmail({ provider, order, period, removed: true }) });
    }
    return { restored, created: created.length, awayPeriods: awayPeriods.map(serializeAwayPeriod) };
  }

  function serializeAwayPeriod(p) {
    return { id: p.id, from: p.from, to: p.to, note: p.note || '', createdBy: p.createdBy || 'customer', createdAt: tsToIso(p.createdAt) };
  }

  /** Not-yet-ended periods, soonest first — the only ones worth showing. A home or a desk, each by its own day. */
  function liveAway(order) {
    return core.liveAwayPeriods(order.awayPeriods, todayTallinnStr(0, core.zoneOf(order))).map(serializeAwayPeriod);
  }

  function clockOf(date, zone) {
    const p = core.zoneParts(date, zone);
    return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  }

  function providerAwayMail({ providerName, period, moves, lang, country }) {
    const L = core.langOf(lang);
    const day = (d) => escapeHtml(formatWhen(dateOnly(d), L, 'UTC'));
    const lines = moves.map((m) => `${day(m.from)} → ${day(m.to)}${m.time ? `, ${escapeHtml(core.clockText(m.time, country))}` : ''}`).join('<br>');
    const title = core.pick({ et: 'Visiidi aeg muutus', en: 'Your visit time changed', ru: 'Время визита изменилось', es: 'Nueva hora para tu visita' }, L);
    const who = providerName || '';
    const range = periodShort(period, L, country);
    const said = core.pick({
      et: `${who} on eemal ${range} ja sinu visiit lükkus edasi. Kui uus aeg ei sobi, muuda seda rakenduses.`,
      en: `${who} is away ${range}. Your visit moved to a later date. If the new time does not suit, change it in the app.`,
      ru: `${who} отсутствует ${range}. Ваш визит перенесён на более поздний срок. Если новое время не подходит, измените его в приложении.`,
      es: `${who} estará fuera (${range}), así que tu visita se ha aplazado. Si la nueva hora no te viene bien, cámbiala en la app.`,
    }, L, country, [who]);
    return { subject: `SUKODA | ${title}`, html: wrap(H2(title) + P(escapeHtml(said)) + P(lines), L), push: visitTimePush(L, title, said) };
  }

  function noEntryMail({ providerName, when: at, note = '', lang, country }) {
    const L = core.langOf(lang);
    const who = providerName || '';
    const when = inSentence(at, L);
    const title = core.pick({ et: 'Ei saanud sisse', en: 'Could not get in', ru: 'Не удалось попасть в дом', es: 'No se ha podido entrar' }, L);
    const said = core.pick({
      et: `${who} ei pääsenud sinu koju sisse. Uus aeg: ${when}. Kui see ei sobi, muuda aega rakenduses.`,
      en: `${who} could not get into your home. The new time is ${when}. If it does not suit, change it in the app.`,
      ru: `Специалисту (${who}) не удалось попасть в дом. Новое время: ${when}. Если оно не подходит, измените его в приложении.`,
      es: `${who} no ha podido entrar en tu casa. Nueva hora: ${when}. Si no te viene bien, cámbiala en la app.`,
    }, L, country, [who]);
    return {
      subject: `SUKODA | ${title}`,
      html: wrap(
        H2(title) + P(escapeHtml(said))
        + (note ? P(`${t(L, country).note}: ${escapeHtml(note)}`) : '')
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение', es: 'Abrir la app' }, L)}</a></div>`,
        L,
      ),
      push: visitTimePush(L, title, said),
    };
  }

  /** Cristelle is away: live visits in the window move to the days after it. One mail per home. */
  async function applyProviderAway({ provider, input }) {
    const s = core.sanitizeAwayPeriod(input, todayTallinnStr(0, core.zoneOf(provider)), provider.awayPeriods);
    if (s.error) return { error: s.error, status: 400 };
    // The desk's own zone throughout, so a visit's date and clock read here are the ones it is moved back to
    const zone = core.zoneOf(provider);
    const period = { ...s.period, createdBy: 'provider', createdAt: Timestamp.fromDate(new Date()) };
    const from = new Date(core.localDayStartIso(period.from, zone));
    const to = new Date(new Date(tallinnLocalDateTimeToISOString(period.to, '23:59', zone)).getTime() + 60000);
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
        date: when ? tallinnDateStr(when, zone) : '',
        time: when ? clockOf(when, zone) : '',
        kind: b.kind || '',
        serviceId: b.serviceId || '',
        requestId: b.requestId || '',
        providerId: b.providerId,
        ref: d.ref,
        booking: { id: d.id, ...b },
      };
    });
    const plan = core.postponeVisits(visits, period.from, period.to);
    const byId = new Map(visits.map((v) => [v.id, v]));
    // The period is saved before any visit moves, and each home hears as soon as its own have moved: a failure midway
    // leaves no family with a moved visit it was not told about
    await db.collection('providers').doc(provider.id).update({
      awayPeriods: [...(provider.awayPeriods || []), period],
      updatedAt: FieldValue.serverTimestamp(),
    });
    const byOrder = new Map();
    for (const m of plan) {
      const row = byId.get(m.id);
      if (!row || !row.orderId) continue;
      if (!byOrder.has(row.orderId)) byOrder.set(row.orderId, []);
      byOrder.get(row.orderId).push({ ...m, row });
    }
    let movedCount = 0; let homes = 0;
    for (const [orderId, list] of byOrder) {
      const moves = [];
      let order = null;
      try {
        const orderSnap = await db.collection('orders').doc(orderId).get();
        if (!orderSnap.exists) continue;
        order = { ...orderSnap.data(), id: orderSnap.id };
        for (const { row, ...m } of list) {
          const start = new Date(tallinnLocalDateTimeToISOString(m.to, m.time || '10:00', zone));
          const result = await rescheduleVisit({
            provider, ref: row.ref, booking: row.booking, order, start, force: true, notify: false, by: 'provider',
          });
          // The one line about a visit covers the extras that went with it
          if (!result.error && !m.with) moves.push(m);
        }
      } catch (e) {
        console.error('provider away: moving failed', orderId, e);
        await slack.serverError('POST /api/haldus/away', e);
      }
      if (!moves.length) continue;
      movedCount += moves.length; homes += 1;
      try {
        await notifyOrder(order, providerAwayMail({ providerName: provider.name, period, moves, lang: langOf(order), country: core.homeCountry(order) }), { replyTo: PORTAL_REPLY_TO });
      } catch (e) {
        console.error('provider away mail failed', orderId, e);
      }
    }
    return { body: { success: true, moved: movedCount, homes }, status: 200 };
  }

  /**
   * The extras done together with a visit, which the desk shows on the same card (core.ridesWith). „Tehtud“ closes
   * them, a move takes them along.
   */
  async function extrasWith(ref, booking, zone) {
    const start = toDate(booking.scheduledAt);
    if (!booking.orderId || !start) return [];
    const day = tallinnDateStr(start, zone);
    const from = new Date(core.localDayStartIso(day, zone));
    const snap = await db.collection('bookings')
      .where('orderId', '==', booking.orderId)
      .where('scheduledAt', '>=', Timestamp.fromDate(from))
      .where('scheduledAt', '<', Timestamp.fromDate(new Date(from.getTime() + 25 * 3600000)))
      .get();
    const live = snap.docs.filter((doc) => ['scheduled', 'confirmed'].includes(doc.data().status));
    const row = (doc) => rideRow({ ...doc.data(), id: doc.id }, zone);
    const going = core.extrasGoing([rideRow({ ...booking, id: ref.id }, zone)], live.map(row)).map((v) => v.id);
    return live.filter((doc) => going.includes(doc.id));
  }

  /** A booking as core.ridesWith reads it: the home's own day, and the start to the moment */
  function rideRow(b, zone) {
    const start = toDate(b.scheduledAt);
    return { ...b, date: tallinnDateStr(start, zone), time: start.getTime() };
  }

  /** The visit has moved: its extras keep their distance to it. The one letter about the visit covers them. */
  async function moveExtras(extras, { provider, booking, order, start }) {
    const by = start.getTime() - toDate(booking.scheduledAt).getTime();
    if (!by) return;
    for (const doc of extras) {
      try {
        const extra = { id: doc.id, ...doc.data() };
        const moved = await rescheduleVisit({ provider, ref: doc.ref, booking: extra, order, start: new Date(toDate(extra.scheduledAt).getTime() + by), force: true, notify: false });
        if (moved.error) console.error('extra not moved with its visit', doc.id, moved.error.en);
      } catch (e) { console.error('extra not moved with its visit', doc.id, e); }
    }
  }

  /**
   * The desk drops a visit and the extras done with it (Marko 23.12.2026): without the clean nobody comes to put the
   * flowers in the vase. The one letter about the visit covers them. The wish behind each opens again and its thread
   * says why, so the household is not left guessing.
   */
  async function cancelVisit({ ref, booking, ...rest }) {
    const extras = await extrasWith(ref, booking, core.homeZone(rest.order));
    const wishes = new Set();
    await dropVisit(ref, booking, { ...rest, wishes });
    await dropExtras(extras, { ...rest, wishes });
  }

  async function dropExtras(extras, rest) {
    for (const doc of extras) {
      try { await dropVisit(doc.ref, doc.data(), rest); } catch (e) { console.error('extra not cancelled with its visit', doc.id, e); }
    }
  }

  async function dropVisit(ref, b, { order, provider, role, reason, wishes }) {
    if (b.calBookingUid) {
      try { await calService.cancelBooking(b.calBookingUid, 'Cancelled by provider'); } catch (e) { console.error('Cal.com cancel failed:', e); }
    }
    await ref.update({ status: 'cancelled', cancelReason: reason || (role === 'cleaning' ? 'Tühistas koduhoidja' : 'Tühistas partner'), cancelledAt: FieldValue.serverTimestamp(), cancelledBy: 'provider', updatedAt: FieldValue.serverTimestamp() });
    // Flowers ordered with an extra clean share its wish: it opens once and gets one line
    if (!b.requestId || wishes.has(b.requestId)) return;
    wishes.add(b.requestId);
    const reqRef = db.collection('serviceRequests').doc(b.requestId);
    await reqRef.set({ status: 'requested', bookingId: null, scheduledAt: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    try { await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, homeLang: langOf(order), deskLang: langOf(provider), say: (L) => core.pick(reason
      ? { et: `Aeg tühistatud: ${reason}`, en: `Visit cancelled: ${reason}`, ru: `Визит отменён: ${reason}`, es: `Visita cancelada: ${reason}` }
      : { et: 'Aeg tühistatud. Pakume uut aega.', en: 'Visit cancelled. We will suggest a new time.', ru: 'Визит отменён. Предложим новое время.', es: 'Visita cancelada. Te propondremos otra hora.' }, L, core.homeCountry(order), [reason]) }); } catch (e) { console.error('cancel thread note failed', e); }
  }

  /** The door did not open. Offer the same time tomorrow. No charge. */
  async function markNoEntry({ provider, bookingId, note = '' }) {
    const acc = await accessBooking(provider, bookingId);
    if (!acc) return { error: { et: 'Visiiti ei leitud.', en: 'Visit not found.', ru: 'Визит не найден.', es: 'No se ha encontrado la visita.' }, status: 404 };
    const { ref, booking, order } = acc;
    if (!['scheduled', 'confirmed'].includes(booking.status)) {
      return { error: { et: 'Seda visiiti ei saa enam muuta.', en: 'This visit can no longer be changed.', ru: 'Этот визит уже нельзя изменить.', es: 'Esta visita ya no se puede cambiar.' }, status: 400 };
    }
    const when = toDate(booking.scheduledAt);
    if (!when) return { error: { et: 'Vali uus aeg.', en: 'Pick a new time.', ru: 'Выберите новое время.', es: 'Elige otra hora.' }, status: 400 };
    const zone = core.homeZone(order);
    const time = clockOf(when, zone);
    const nextDate = core.toDateStr(core.addDays(core.parseDateStr(tallinnDateStr(when, zone)), 1));
    const start = new Date(tallinnLocalDateTimeToISOString(nextDate, time, zone));
    const extras = await extrasWith(ref, booking, zone);
    const result = await rescheduleVisit({
      provider, ref, booking, order, start, force: true, notify: false, by: 'provider', extras,
    });
    if (result.error) return { error: { et: 'Uut aega ei saanud salvestada. Proovi uuesti.', en: 'Could not save the new time. Try again.', ru: 'Не удалось сохранить новое время. Попробуйте снова.', es: 'No se ha podido guardar la nueva hora. Inténtalo de nuevo.' }, status: result.status || 400 };
    await ref.update({ noEntryAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    let mailed = false;
    try {
      mailed = (await notifyOrder(order, noEntryMail({ providerName: provider.name, when: `${formatWhen(start, langOf(order), zone)}, ${formatTime(start, zone, core.homeCountry(order))}`, note, lang: langOf(order), country: core.homeCountry(order) }), { replyTo: PORTAL_REPLY_TO })) > 0;
    } catch (e) {
      console.error('no entry mail failed', ref.id, e);
    }
    return { body: { success: true, mailed }, status: 200 };
  }

  // ============================================================
  // Provider auth
  // ============================================================

  // Every device has its own desk session, providerSessions/{sha256(token)}: signing in on the phone leaves the laptop
  // signed in (Marko 9.12.2026, docs/plaanid/2026-12-09-rahvusvaheline-vundament.md 1.1). No client reads the collection.

  /**
   * The session behind a token, or null when it is unknown, expired, or its desk is gone or suspended.
   * A token from before sessions per device (providers.sessionTokenHash) works until it expires and moves into
   * providerSessions on first use with the same token, so the deploy signs nobody out.
   */
  async function findProviderSession(token) {
    if (!token || token.length < 32) return null;
    const ref = db.collection('providerSessions').doc(sha256(token));
    const snap = await ref.get();
    let providerDoc;
    let expiresAt;
    if (snap.exists) {
      expiresAt = toDate(snap.data().expiresAt);
      providerDoc = await db.collection('providers').doc(docId(snap.data().providerId)).get();
      if (!providerDoc.exists) return null;
    } else {
      const legacy = await db.collection('providers').where('sessionTokenHash', '==', ref.id).limit(1).get();
      if (legacy.empty) return null;
      providerDoc = legacy.docs[0];
      expiresAt = toDate(providerDoc.data().sessionTokenExpiresAt) || core.sessionExpiresAt(new Date());
    }
    const provider = providerDoc.data();
    if (provider.status === 'disabled' || !expiresAt || expiresAt < new Date()) return null;
    if (!snap.exists) await ref.set({ providerId: providerDoc.id, expiresAt: Timestamp.fromDate(expiresAt), createdAt: FieldValue.serverTimestamp() });
    return { ref, providerDoc, provider: { id: providerDoc.id, ...provider } };
  }

  async function authenticateProvider(req) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const session = await findProviderSession(authHeader.slice(7));
    return session ? session.provider : null;
  }

  /** A new session for one device; every other device of the desk keeps its own. */
  async function issueProviderToken(providerRef) {
    const { raw, hash } = newToken();
    const exp = new Date();
    exp.setDate(exp.getDate() + TOKEN_DAYS);
    await db.collection('providerSessions').doc(hash).set({ providerId: providerRef.id, expiresAt: Timestamp.fromDate(exp), createdAt: FieldValue.serverTimestamp() });
    // Transition for one release (plan 1.1): the old field gets the newest token too, so a request answered by code
    // from before this release, or a rollback, still finds the device that signed in last. The device that held the
    // old field so far moves to providerSessions first, so this sign-in signs it out nowhere.
    const before = (await providerRef.get()).data() || {};
    const beforeExp = toDate(before.sessionTokenExpiresAt) || core.sessionExpiresAt(new Date());
    if (before.sessionTokenHash && beforeExp > new Date()) {
      const held = db.collection('providerSessions').doc(before.sessionTokenHash);
      if (!(await held.get()).exists) await held.set({ providerId: providerRef.id, expiresAt: Timestamp.fromDate(beforeExp), createdAt: FieldValue.serverTimestamp() });
    }
    await providerRef.update({ sessionTokenHash: hash, sessionTokenExpiresAt: Timestamp.fromDate(exp) });
    return raw;
  }

  /**
   * Every device of one desk signs out: logout-all, a suspension and a deleted account. The first two then empty the
   * desk's device lists, after the sessions, so no phone registers in between (changeDevices).
   */
  async function endProviderSessions(providerId) {
    const snap = await db.collection('providerSessions').where('providerId', '==', providerId).get();
    await commitPatches(snap.docs.map((d) => [d.ref, 'delete']));
  }

  // The greeting names the cleaner as the one who invited, so only the cleaner's own home gets it.
  const invitedByCleaner = (order, role) => role === 'cleaning' && core.providerBroughtHome(order);
  /**
   * The home owner's session for one device: portalSessions/{hash} with owner: true, so signing in here signs no
   * other device out (plan 2026-12-10-mobiilirakendus, lõik 2). `email` is the owner's address now; the session
   * ends when it no longer is (core.portalViewer). The only writer of owner sessions; index.js calls it too.
   * `verified`: the person proved the mailbox (a code, a mailed sign-in link). Only such a session sees the address's
   * other homes: a welcome link is also shown to the desk, which may have typed any address (decision 7).
   */
  async function issueOwnerSession(orderId, email, expiresAt, { token = newToken(), verified = false } = {}) {
    await db.collection('portalSessions').doc(token.hash).set({ orderId, owner: true, email: core.normalizeEmail(email), verified, expiresAt: Timestamp.fromDate(expiresAt), createdAt: FieldValue.serverTimestamp() });
    return token.raw;
  }

  /**
   * The order's older single owner slot (sessionTokenHash) behind this hash, moved into portalSessions/{hash} as an
   * owner session, as the desk's old session moved (findProviderSession); the slot fields go. When the slot is gone
   * because another request just moved it, that request's session; null: no valid slot.
   */
  async function moveOwnerSlot(hash, ref) {
    let slot = await db.collection('orders').where('sessionTokenHash', '==', hash).where('type', '==', 'subscription').limit(1).get();
    if (slot.empty) slot = await db.collection('orders').where('sessionTokenHash', '==', hash).where('type', '==', 'gift').limit(1).get();
    if (slot.empty) {
      // Another request may have moved it a moment ago (two tabs opened at once): its session is there now
      const again = await ref.get();
      return again.exists ? again.data() : null;
    }
    const orderDoc = slot.docs[0];
    const exp = toDate(orderDoc.data().sessionTokenExpiresAt);
    if (exp && exp < new Date()) return null;
    const session = { orderId: orderDoc.id, owner: true, email: primaryEmail(orderDoc.data()), expiresAt: Timestamp.fromDate(core.sessionExpiresAt(new Date())), createdAt: FieldValue.serverTimestamp() };
    await ref.set(session);
    await orderDoc.ref.update({ sessionTokenHash: FieldValue.delete(), sessionTokenExpiresAt: FieldValue.delete() });
    return session;
  }

  /**
   * The home session behind a token, or null: { orderId, order, viewer, verified }. Sessions live one per device in
   * portalSessions; the order's old slot moves there on first use, so the person stays signed in and the slot can be
   * read no more after 90 days. Refreshes the session's expiry on use. Here and not in index.js, so the handler
   * tests run the real lookup.
   */
  async function findHomeSession(token) {
    if (typeof token !== 'string' || token.length < 32) return null;
    const hash = sha256(token);
    const ref = db.collection('portalSessions').doc(hash);
    const snap = await ref.get();
    const session = snap.exists ? snap.data() : await moveOwnerSlot(hash, ref);
    if (!session) return null;
    const orderDoc = await db.collection('orders').doc(session.orderId).get();
    if (!orderDoc.exists) return null;
    const order = { ...orderDoc.data(), id: orderDoc.id };
    const viewer = core.portalViewer(session, order, new Date());
    if (!viewer) return null;
    // update, not set: a session deleted meanwhile (handover, logout-all) stays deleted
    await ref.update({ expiresAt: Timestamp.fromDate(core.sessionExpiresAt(new Date())), lastSeenAt: FieldValue.serverTimestamp() });
    // verified: the address's other homes are for this session too (GET /api/me/homes, homes/open; decision 7)
    return { orderId: orderDoc.id, order, viewer, verified: session.verified === true };
  }

  /** The household's request: its bearer token's home session, or null. index.js authenticateClient is this. */
  async function authenticateHome(req) {
    const authHeader = req.headers.authorization || '';
    return authHeader.startsWith('Bearer ') ? findHomeSession(authHeader.slice(7)) : null;
  }

  async function issueClientToken(orderRef, days = TOKEN_DAYS, greet = false) {
    const exp = new Date();
    exp.setDate(exp.getDate() + days);
    // Read after the caller's writes: the owner's address as it is now
    const order = (await orderRef.get()).data();
    const raw = await issueOwnerSession(orderRef.id, primaryEmail(order), exp);
    // kutse=1: the resident app greets with "{cleaner} invited you" on this link (Kutse.html).
    return `${PORTAL_URL}?token=${raw}${greet ? '&kutse=1' : ''}${core.langParam(order)}`;
  }

  async function sendProviderMagicLink(providerDoc) {
    const raw = await issueProviderToken(providerDoc.ref);
    const url = `${HALDUS_URL}?token=${raw}`;
    await sendEmail({ to: providerDoc.data().email, ...providerMagicLinkEmail(url, langOf(providerDoc.data()), core.countryOf(providerDoc.data())) });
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
      // The desk shows its days and clocks in this zone and marks holidays of this country
      timeZone: core.zoneOf(p),
      country: core.countryOf(p),
      // „Lisa klient“ opens with this language picked
      clientLang: core.clientLang(p),
      currency: core.deskCurrency(p),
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
      role, // 'cleaning' | 'warranty' | 'handyman' | 'childcare' | 'pets' | 'garden' ...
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
      maintenance: canEdit ? serializeMaintenanceForProvider(o) : null,
      lang: langOf(o),
      country: core.homeCountry(o),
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

  /** Every home the provider holds, one entry per home; cleaning comes first in HELD_CATEGORIES, so the housekeeper's role wins */
  async function loadProviderOrders(providerId) {
    const cats = core.HELD_CATEGORIES;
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
    const order = { ...doc.data(), id: doc.id };
    for (const [cat, def] of core.HELD_CATEGORIES) {
      if (order[def.orderField] === provider.id) return { ref, order, role: cat };
    }
    return null;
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
  /** `{ et, en, ru, es }` → `{ name, nameEn, nameRu, nameEs }`: the desk reads the field of its own language (haldus.html ownField) */
  function fieldsByLang(field, text, country) {
    const out = { [field]: text.et };
    for (const code of core.LANGS.slice(1)) out[field + code.charAt(0).toUpperCase() + code.slice(1)] = countryWords(text[code], code, country);
    return out;
  }

  function requestName(r, lang, country) {
    if (r.type === 'reschedule') return core.pick({ et: 'Aja muutmine', en: 'Reschedule visit', ru: 'Перенос визита', es: 'Cambio de hora de la visita' }, lang);
    if (r.ownService && r.ownService.name) return String(r.ownService.name);
    return core.serviceName(r.serviceId, lang, country);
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
      if (!target) return { error: ERR.original, status: 404 };
      const oldStart = toDate(target.booking.scheduledAt);
      const oldEnd = toDate(target.booking.endTime);
      dur = Number.isInteger(Number(durationMin)) && Number(durationMin) >= 15 ? Math.min(600, Number(durationMin)) : (oldStart && oldEnd ? Math.round((oldEnd - oldStart) / 60000) : 180);
      excludeId = [target.ref.id, ...(await extrasWith(target.ref, target.booking, core.homeZone(target.order))).map((d) => d.id)];
    } else {
      const svc = core.getService(request.serviceId);
      dur = Math.max(15, Number.isInteger(Number(durationMin)) && Number(durationMin) >= 15 ? Math.min(600, Number(durationMin)) : (svc?.durationMin || 60));
    }
    const end = new Date(start.getTime() + dur * 60000);
    let conflicts = await slotConflicts(provider, request.orderId, start, end, excludeId);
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
    const placed = (L) => {
      const word = core.pick(by === 'client'
        ? { et: 'Aeg sobib', en: 'The time suits me', ru: 'Время подходит', es: 'Me viene bien' }
        : { et: 'Aeg kinnitatud', en: 'Time confirmed', ru: 'Время подтверждено', es: 'Hora confirmada' }, L, core.homeCountry(order));
      return `${word}: ${inSentence(formatWhen(start, L, core.homeZone(order)), L)}, ${formatTime(start, core.homeZone(order), core.homeCountry(order))}`;
    };
    const threadLine = { by, name: threadName, ...(message ? { text: message } : { say: placed, homeLang: lang, deskLang: langOf(provider) }) };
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
      if (!target) return { error: ERR.original, status: 404 };
      const extras = await extrasWith(target.ref, target.booking, core.homeZone(order));
      const result = await rescheduleVisit({ provider, ref: target.ref, booking: target.booking, order, start, durationMin, force: force || by === 'client', notify: true, by, request, extras });
      if (result.error) return result;
      // The ask was "move my visit" — once moved it is done. The visit itself carries the new time; nothing stays open.
      await reqRef.update({ status: 'completed', bookingId: target.ref.id, scheduledAt: Timestamp.fromDate(start), ...said, completedAt: FieldValue.serverTimestamp(), ...done });
      try { await appendRequestMessage(reqRef, threadLine); } catch (e) { console.error('confirm thread note failed', e); }
      return { booking: serializeBooking(target.ref.id, result.updated, core.countryOf(provider)) };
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
    try { await appendRequestMessage(reqRef, threadLine); } catch (e) { console.error('confirm thread note failed', e); }
    await sendVisitNotification('confirmed', { order, booking, provider, request, byFamily: by === 'client' });
    return { booking: serializeBooking(booking.id, booking, core.countryOf(provider)) };
  }

  /** `forDesk`: the server's own lines in the thread in the desk's language ([appendRequestMessage]) */
  function serializeRequest(id, r, { forDesk = false, country } = {}) {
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
      // The family's cards and the desk name the service in the page's language, whichever it switches to
      serviceNames: Object.fromEntries(core.LANGS.map((l) => [l, requestName(r, l, country)])),
      // The family page before serviceNames reads this one; it goes once both halves are deployed
      serviceNameEn: requestName(r, 'en', country),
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
      messages: (Array.isArray(r.messages) ? r.messages : []).map((m) => ({ id: m.id, by: m.by, name: m.name || '', text: (forDesk && m.deskText) || m.text || '', at: tsToIso(m.at) || m.at || null })),
    };
  }

  /**
   * Append one message to a request's thread; returns the stored message. A line the server words itself comes as
   * `say(lang)` with both sides' languages: a Russian-speaking housekeeper reads „Время подтверждено“, the Estonian home
   * „Aeg kinnitatud“. What a person wrote comes as `text` and stays as written.
   */
  async function appendRequestMessage(reqRef, { by, name, text, say, homeLang, deskLang }) {
    const tidy = (x) => String(x || '').trim().slice(0, 1500);
    const deskText = say && deskLang !== homeLang ? tidy(say(deskLang)) : '';
    const msg = { id: core.randomId ? core.randomId() : Math.random().toString(36).slice(2, 10), by, name: String(name || '').slice(0, 120), text: tidy(say ? say(homeLang) : text), ...(deskText ? { deskText } : {}), at: new Date() };
    await reqRef.update({ messages: FieldValue.arrayUnion(msg), updatedAt: FieldValue.serverTimestamp() });
    return msg;
  }

  /** To the housekeeper: the resident cancelled a wish she had not answered yet. `lang`: providerMailLang(provider) */
  /** `extras`: confirmed visits that go with the wish, each as its own line, so she does not buy the flowers */
  function requestCancelledProviderEmail({ request, lang, extras = [], zone, country }) {
    const L = langOf(lang);
    const tt = t(L, country);
    const svc = requestName(request, L, country);
    const rows = extras.map((x) => {
      const start = toDate(x.scheduledAt);
      return ROW(tt.droppedTime, escapeHtml(`${core.serviceName(x.serviceId, L, country)} · ${formatWhen(start, L, zone)}, ${formatTime(start, zone, country)}`));
    }).join('');
    return {
      subject: tt.pCancelSubj(svc, request.customerName || request.customerEmail),
      html: providerWrap(tt.pCancelTitle, tt.pCancelIntro(escapeHtml(request.customerName || tt.pClient), escapeHtml(svc)), rows ? `<table style="width:100%;border-collapse:collapse;">${rows}</table>` : '', undefined, L),
    };
  }

  /** To the housekeeper: the resident took the time she suggested. Mail and push in her desk's language */
  function proposalAcceptedProviderEmail({ provider, order, request, fromName, start }) {
    const L = langOf(provider);
    const country = core.countryOf(provider);
    const said = t(L, country).pAccepted(inSentence(formatWhen(start, L, core.homeZone(order)), L), formatTime(start, core.homeZone(order), country));
    const mail = requestMessageEmail({ toSide: 'provider', order, request, fromName, text: said, lang: L, country });
    // The template has no push of its own; the specialist hears it the way she hears a new wish
    mail.push = push.message({ type: 'request_status', lang: L, title: `${requestName(request, L, country)} · ${fromName || primaryName(order) || ''}`.trim(), body: said, url: `${HALDUS_URL}?tab=requests` });
    return mail;
  }

  function requestMessageEmail({ toSide, order, request, requestId, fromName, text, lang, country = core.homeCountry(order) }) {
    const svc = requestName(request, lang, country);
    const title = core.pick({ et: `Uus sõnum: ${svc}`, en: `New message: ${svc}`, ru: `Новое сообщение: ${svc}`, es: `Nuevo mensaje: ${svc}` }, lang);
    if (toSide === 'provider') {
      // `lang` is the desk's here (providerMailLang)
      const pt = t(lang, country);
      return {
        subject: pt.pMsgSubj(svc, primaryName(order) || primaryEmail(order)),
        html: providerWrap(pt.pMsgTitle, pt.pMsgIntro(escapeHtml(fromName || primaryName(order) || pt.pClient), escapeHtml(svc)),
          `<div style="background:#FFFFFF;padding:20px 24px;margin:16px 0;font-size:15px;line-height:1.6;color:#141312;border: 1px solid #E6E0D8;border-radius: 20px;">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`,
          { href: `${HALDUS_URL}?tab=requests` }, langOf(lang)),
      };
    }
    const tt = t(lang, country);
    const who = fromName || core.pick({ et: 'Meeskond', en: 'The team', ru: 'Команда', es: 'El equipo' }, lang);
    const wrote = core.pick({
      et: `${who} kirjutas sulle.`,
      en: `${who} wrote to you.`,
      ru: `Новое сообщение (${who}).`,
      es: `${who} te ha escrito.`,
    }, lang);
    const html = wrap(
      H2(title) + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(wrote)}`)
      + `<div style="background:#FFFFFF;padding:28px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.service)}
          <p style="margin:0 0 16px;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(svc)}</p>
          <p style="margin:0;font-size:15px;line-height:1.6;color:#141312;">${escapeHtml(text).replace(/\n/g, '<br>')}</p>
        </div>`
      + P(core.pick({ et: 'Sellele kirjale ei saa vastata. Kirjuta rakenduses.', en: 'You cannot reply to this e-mail. Write in the app.', ru: 'На это письмо нельзя ответить. Напишите в приложении.', es: 'No se puede responder a este correo. Escribe en la app.' }, lang), 'font-size:13px;color:#5F5A54;')
      + portalBlock(lang, requestUrl(requestId)),
      lang,
      brandOf(order),
    );
    return {
      subject: core.pick({ et: `SUKODA | Sõnum: ${svc}`, en: `SUKODA | Message: ${svc}`, ru: `SUKODA | Сообщение: ${svc}`, es: `SUKODA | Mensaje: ${svc}` }, lang),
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
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    const p = core.PROVIDER_PLANS[plan];
    const name = core.pick(p.names, L) || p.name;
    return {
      subject: tt.pPlanSubj(name),
      html: wrap(
        H2(tt.pPlanTitle(name))
        + P(`${tt.hello(escapeHtml(greetName(provider)))} ${tt.pPlanIntro(`<strong style="color:#141312;font-weight:normal;">${name}</strong>`, p.price, p.homes)}`)
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=account" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${tt.pOpenDesk}</a></div>`,
        L,
      ),
    };
  }

  function planEndedEmail({ provider }) {
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    return {
      subject: tt.pPlanEndedSubj,
      html: wrap(
        H2(tt.pPlanEndedTitle)
        + P(`${tt.hello(escapeHtml(greetName(provider)))} ${tt.pPlanEndedIntro(core.PROVIDER_PLANS.free.homes)}`)
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=account" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${tt.pOpenDesk}</a></div>`,
        L,
      ),
    };
  }

  /**
   * The app states the limit and nothing more (Apple 3.1.3); this mail, outside the app, points to the web desk.
   * `pakett=1` marks the link so the app's universal links leave it to the browser (plan lõik 8).
   */
  function planCapEmail({ provider, limit }) {
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    return {
      subject: tt.pPlanCapSubj,
      html: wrap(
        H2(tt.pPlanCapTitle)
        + P(`${tt.hello(escapeHtml(greetName(provider)))} ${tt.pPlanCapIntro(limit)}`)
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=account&pakett=1" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${tt.pOpenDesk}</a></div>`,
        L,
      ),
    };
  }

  /** At most one plan-limit mail a day: the stamp is written in a transaction before the mail goes, so two taps send one. */
  async function mailPlanCap(provider, limit) {
    const ref = db.collection('providers').doc(provider.id);
    const now = Date.now();
    const due = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || !core.planCapMailDue(snap.data().planCapMailAt, now)) return false;
      tx.update(ref, { planCapMailAt: Timestamp.fromMillis(now) });
      return true;
    });
    if (!due) return;
    const to = providerReplyTo(provider);
    if (!to) return;
    await sendEmail({ to, ...planCapEmail({ provider, limit }) });
  }

  function planInvoiceEmail({ provider, invoice }) {
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    // 9,00 € in Estonian and Russian, 9.00 € in English
    const amount = (invoice.amount_paid / 100).toFixed(2).replace('.', L === 'en' ? '.' : ',');
    return {
      subject: tt.pInvoiceSubj(invoice.number || '', amount),
      html: wrap(
        H2(tt.pInvoiceTitle)
        + P(`${tt.hello(escapeHtml(greetName(provider)))} ${tt.pInvoiceIntro(amount)}`)
        + `<div style="margin:32px 0;">${invoice.invoice_pdf ? `<a href="${invoice.invoice_pdf}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${tt.pInvoicePdf}</a>` : ''}${invoice.hosted_invoice_url ? `<p style="margin:16px 0 0 0;"><a href="${invoice.hosted_invoice_url}" style="color:#5F5A54;font-size:13px;">${tt.pInvoiceWeb}</a></p>` : ''}</div>`,
        L,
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
   * operator. `enforcePlanCap: false` skips the plan limit.
   * Throws HomeError for expected failures.
   */
  async function createHome({ provider, input, createdBy, sendWelcome = true, enforcePlanCap = true, source = 'manual', extraFields = {}, operatorSubject, operatorIntro, inStore = false }) {
    const b = input || {};
    const name = str(b.name, 200);
    const email = core.normalizeEmail(b.email);
    const phone = str(b.phone, 40);
    const address = str(b.address, 500);
    const size = core.ORDER_SIZES.includes(b.size) ? b.size : 'medium';
    // An app from before the form's language row sends none
    const lang = core.langOf({ lang: b.lang || core.clientLang(provider) });
    if (!name) throw new HomeError(400, { error: ERR.name });
    if (!core.isValidEmail(email)) throw new HomeError(400, { error: ERR.email });
    if (!address) throw new HomeError(400, { error: ERR.address });

    // Plan cap: stated up front, enforced here, nowhere else
    if (enforcePlanCap) {
      const plan = core.effectivePlan(provider);
      const limit = core.planLimit(plan);
      const homes = activeHomeCount(await loadProviderOrders(provider.id));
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
    // A new home lives in its desk's zone; a desk without one (every desk from before) leaves the home on Tallinn
    const zonePatch = core.homeZonePatch({}, provider);
    const zone = core.homeZone(zonePatch);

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
      if (!core.parseDateStr(b.oneOffVisit.date)) throw new HomeError(400, { error: { et: 'Kuupäev ei ole õige', en: 'The date is not valid.', ru: 'Дата указана неверно.', es: 'La fecha no es válida.' } });
      try {
        oneOffStart = new Date(tallinnLocalDateTimeToISOString(b.oneOffVisit.date, b.oneOffVisit.time, zone));
      } catch {
        throw new HomeError(400, { error: ERR.badTime });
      }
      if (Number.isNaN(oneOffStart.getTime())) throw new HomeError(400, { error: ERR.badTime });
    }

    // Duplicate guard: same email already active somewhere
    const dupSnap = await db.collection('orders')
      .where('customer.email', '==', email)
      .where('status', 'in', ['paid', 'cancelling'])
      .limit(3)
      .get();
    const mine = dupSnap.docs.find((d) => d.data()[orderField] === provider.id || d.data().providerId === provider.id);
    if (mine) throw new HomeError(409, { error: { et: 'See klient on juba sinu nimekirjas', en: 'This client is already on your list.', ru: 'Этот клиент уже есть в вашем списке.', es: 'Este cliente ya está en tu lista.' }, code: 'ALREADY_MINE', orderId: mine.id });
    if (!dupSnap.empty && !b.force) {
      throw new HomeError(409, {
        error: {
          et: 'Selle e-posti aadressiga kodu on SUKODA-s juba olemas. Kui see on kindlasti uus klient, salvesta uuesti ja kinnita.',
          en: 'A home with this e-mail address is already in SUKODA. If this really is a new client, save again and confirm.',
          ru: 'Дом с этим адресом эл. почты уже есть в SUKODA. Если это точно новый клиент, сохраните ещё раз и подтвердите.',
          es: 'Ya hay una casa con este correo en SUKODA. Si de verdad es un cliente nuevo, guarda otra vez y confirma.',
        },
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
      ...zonePatch,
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
          ? `${formatWhen(first.scheduledAt, lang, zone)}, ${formatTime(first.scheduledAt, zone, core.homeCountry(orderData))}`
          : '';
        await sendEmail({ to: email, ...welcomeEmail({ order: orderData, providerName: provider.name, portalUrl, lang, role, firstWhen }), replyTo: familyReplyTo(provider) });
        welcomeSent = true;
      } catch (e) {
        console.error('Welcome email failed (non-fatal):', e);
      }
    }

    if (schedule && created.length) {
      await notifyOrder(orderData, scheduleEmail({ order: orderData, bookings: created, providerName: provider.name, lang, byDesk: true }), { replyTo: PORTAL_REPLY_TO });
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

  /** Upper-case, 0→O / 1→I like the old gift flow; price prefix (SK219-) keeps its digits */
  function normalizeCardCode(raw) {
    const code = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    const m = code.match(/^(SK\d+-)([\S]+)$/);
    if (m) return m[1] + m[2].replace(/0/g, 'O').replace(/1/g, 'I');
    return code.replace(/0/g, 'O').replace(/1/g, 'I');
  }

  async function findProviderByInviteCode(code) {
    if (!code) return null;
    const snap = await db.collection('providers').where('inviteCode', '==', code).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { id: doc.id, ...doc.data() };
  }

  /** One free month to one desk: Stripe credit when it pays, otherwise Pro for 30 days (core.referralReward). */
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

  /** Public view of a provider's invite code for /lunasta */
  async function validateCard(code) {
    const provider = await findProviderByInviteCode(code);
    if (!provider || provider.status === 'disabled') return { state: 'notfound' };
    const role = core.primaryTrade(provider);
    const pub = {
      firstName: provider.contactName || firstName(provider.name) || provider.name || '',
      name: provider.name || '',
      businessName: provider.businessName || '',
      role,
      // The page asks for the home in the words of the desk's country („1 bedroom“ in the US)
      country: core.countryOf(provider),
    };
    const plan = core.effectivePlan(provider);
    const limit = core.planLimit(plan);
    if (limit !== Infinity) {
      const homes = activeHomeCount(await loadProviderOrders(provider.id));
      if (homes >= limit) return { state: 'provider_full', provider: pub };
    }
    return { state: 'invite', role, provider: pub, providerDoc: provider };
  }

  function inviteProviderEmail({ provider, order }) {
    const L = langOf(provider);
    const tt = t(L, core.countryOf(provider));
    const name = primaryName(order) || primaryEmail(order);
    return {
      subject: tt.pInviteSubj(name),
      html: providerWrap(tt.pInviteTitle,
        `${tt.hello(escapeHtml(greetName(provider)))} ${tt.pInviteIntro(escapeHtml(name))}`,
        `<div style="background:#FFFFFF;padding:28px;border: 1px solid #E6E0D8;border-radius: 20px;">
          ${LABEL(tt.pHome)}
          <p style="margin:0;font-weight: 400;color:#141312;font-size:20px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;">${escapeHtml(name)}</p>
          ${ROW(tt.address, escapeHtml(primaryAddress(order) || '-'))}
          ${ROW(tt.pRowContact, `${escapeHtml(primaryEmail(order))}${order.customer?.phone ? ' · ' + escapeHtml(order.customer.phone) : ''}`)}
          ${ROW(tt.pInviteCode, escapeHtml(order.inviteCode || ''))}
        </div>`,
        { href: `${HALDUS_URL}?tab=customers` }, L),
    };
  }

  // A mailed join link (homeJoins/{sha256(token)}) works once, for a week; a second one goes out a day later at the earliest
  const JOIN_DAYS = 7;
  const JOIN_RESEND_MS = 24 * 3600000;

  const lunastaHandlers = {
    'POST /api/lunasta/validate': async (req, res) => {
      const code = normalizeCardCode(req.body?.code);
      if (!code) return res.status(400).json({ state: 'notfound', error: ERR.code });
      const v = await validateCard(code);
      res.status(200).json({ state: v.state, code, provider: v.provider || null });
    },

    'POST /api/lunasta/redeem': async (req, res) => {
      if (!checkRateLimit(req, res, 'lunasta-redeem', 10, 600000)) return;
      const b = req.body || {};
      const code = normalizeCardCode(b.code);
      if (!code) return res.status(400).json({ state: 'notfound', error: ERR.code });
      if (b.consent !== true) return res.status(400).json({ error: { et: 'Nõustu tingimustega, et jätkata', en: 'Agree to the terms to continue.', ru: 'Примите условия, чтобы продолжить.', es: 'Acepta las condiciones para continuar.' } });
      const v = await validateCard(code);
      if (v.state !== 'invite') return res.status(409).json({ state: v.state, error: { et: 'Seda kutset ei saa praegu kasutada', en: 'This invite cannot be used right now.', ru: 'Это приглашение сейчас нельзя использовать.', es: 'Esta invitación no se puede usar ahora mismo.' } });
      const provider = v.providerDoc;
      const role = core.primaryTrade(provider);
      const catDef = core.SERVICE_CATEGORIES[role] || core.SERVICE_CATEGORIES.cleaning;
      const orderField = catDef.orderField;

      // Cheap checks before touching anything
      if (!str(b.name, 200)) return res.status(400).json({ error: ERR.name });
      if (!core.isValidEmail(core.normalizeEmail(b.email))) return res.status(400).json({ error: ERR.email });
      if (!str(b.address, 500)) return res.status(400).json({ error: ERR.address });

      // Household: one optional second contact ("kes veel saab teavitusi")
      const contacts = [];
      if (b.contact2 && (b.contact2.email || b.contact2.name)) {
        contacts.push({ name: str(b.contact2.name, 120), email: core.normalizeEmail(b.contact2.email), notify: true });
      }
      const contactsCheck = core.sanitizeContacts(contacts);
      if (contactsCheck.error) return res.status(400).json({ error: { et: 'Teise pereliikme e-posti aadress ei ole õige', en: 'The second household member’s e-mail address is not valid.', ru: 'Адрес эл. почты второго члена семьи указан неверно.', es: 'El correo del segundo miembro de la familia no es válido.' } });

      // Already a home with this provider → no duplicate, point to the portal instead
      const email = core.normalizeEmail(b.email);
      const dup = await db.collection('orders').where('customer.email', '==', email).where('status', 'in', ['paid', 'cancelling']).limit(3).get();
      if (dup.docs.some((d) => d.data()[orderField] === provider.id || d.data().providerId === provider.id)) {
        return res.status(409).json({ state: 'already', error: { et: 'Selle e-posti aadressiga on kodu selle spetsialisti juures juba olemas. Sisene rakendusse sama aadressiga.', en: 'This specialist already has a home with this e-mail address. Sign in to the app with the same address.', ru: 'Дом с этим адресом эл. почты уже есть у этого специалиста. Войдите в приложение, указав этот же адрес.', es: 'Este profesional ya tiene una casa con este correo. Entra en la app con el mismo correo.' }, code: 'ALREADY_MINE' });
      }

      // The household already has a home in SUKODA and this role slot is free. The code is public and the typed
      // address proves nothing, so the specialist joins that home only when its owner confirms the mailed link
      // (POST /api/lunasta/join, Marko 10.12.2026). The answer is the one a new home gets.
      const attachable = dup.docs.find((d) => (d.data().type || 'subscription') === 'subscription' && !d.data()[orderField]);
      if (attachable) {
        const order = attachable.data();
        const now = Date.now();
        // One mail a day per home and desk, so a public code cannot flood the owner
        const open = await db.collection('homeJoins').where('orderId', '==', attachable.id).get();
        const recent = open.docs.some((d) => d.data().providerId === provider.id && (toDate(d.data().createdAt)?.getTime() || 0) > now - JOIN_RESEND_MS);
        let welcomeSent = recent;
        if (!recent) {
          const token = newToken();
          const L = langOf(order);
          await db.collection('homeJoins').doc(token.hash).set({
            orderId: attachable.id, providerId: provider.id, role, code, email: primaryEmail(order),
            expiresAt: Timestamp.fromMillis(now + JOIN_DAYS * 86400000), createdAt: Timestamp.fromMillis(now),
          });
          // No replyTo: the letter may answer a stranger's typing, so a reply reaches SUKODA, not the desk
          try {
            await sendEmail({ to: primaryEmail(order), ...joinHomeEmail({ order, providerName: provider.name, url: `${SITE}/lunasta?kinnita=${token.raw}&lang=${L}`, lang: L }) });
            welcomeSent = true;
          } catch (e) {
            // sendEmail keeps a Resend error to itself (Slack, `mail`) and throws only when even that fails;
            // then nobody got the link, so it must not hold the next one back for a day
            console.error('lunasta: join mail failed', attachable.id, e);
            await db.collection('homeJoins').doc(token.hash).delete();
          }
        }
        return res.status(200).json({ state: 'done', success: true, provider: v.provider, welcomeSent, email });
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
          if (e.status === 409) return res.status(409).json({ state: 'already', error: { et: 'Selle e-posti aadressiga on kodu juba olemas. Sisene rakendusse sama aadressiga.', en: 'A home with this e-mail address already exists. Sign in to the app with the same address.', ru: 'Дом с этим адресом эл. почты уже есть. Войдите в приложение, указав этот же адрес.', es: 'Ya hay una casa con este correo. Entra en la app con el mismo correo.' }, code: e.body.code });
          return res.status(e.status).json(e.body);
        }
        throw e;
      }
      try {
        await sendEmail({ to: providerReplyTo(provider) || provider.email, ...inviteProviderEmail({ provider, order: home.orderData }) });
      } catch (e) { console.error('Invite provider mail failed (non-fatal):', e); }
      return res.status(200).json({ state: 'done', success: true, provider: v.provider, welcomeSent: home.welcomeSent, email: home.orderData.customer.email });
    },

    /**
     * The owner's mailed link from redeem. Without `confirm` it only says who would join which home, so a mail scanner
     * opening the link ties nothing. With `confirm` the desk joins, if the home still has the owner the link was mailed
     * to and the slot is still free, and the owner gets a session for this home only (decision 7).
     */
    'POST /api/lunasta/join': async (req, res) => {
      const token = String(req.body?.token || '');
      const gone = () => res.status(404).json({ state: 'joinGone' });
      if (!/^[a-f0-9]{64}$/.test(token)) return gone();
      const ref = db.collection('homeJoins').doc(sha256(token));
      const snap = await ref.get();
      const join = snap.exists ? snap.data() : null;
      if (!join) return gone();
      if (!(toDate(join.expiresAt) > new Date())) { await ref.delete(); return gone(); }
      const v = await validateCard(join.code);
      if (v.state === 'provider_full') return res.status(409).json({ state: 'provider_full', provider: v.provider });
      const provider = v.providerDoc;
      if (v.state !== 'invite' || provider.id !== join.providerId || core.primaryTrade(provider) !== join.role) { await ref.delete(); return gone(); }
      const catDef = core.SERVICE_CATEGORIES[join.role] || core.SERVICE_CATEGORIES.cleaning;
      const orderRef = db.collection('orders').doc(String(join.orderId));
      const free = (o) => Boolean(o) && ['paid', 'cancelling'].includes(o.status) && primaryEmail(o) === join.email && !o[catDef.orderField];
      if (!req.body?.confirm) {
        const o = (await orderRef.get()).data();
        if (!free(o)) { await ref.delete(); return gone(); }
        return res.status(200).json({ state: 'join', provider: v.provider, address: primaryAddress(o) });
      }
      const joined = await db.runTransaction(async (tx) => {
        const again = await tx.get(ref);
        const oSnap = await tx.get(orderRef);
        if (!again.exists) return null;
        tx.delete(ref);
        const o = oSnap.exists ? oSnap.data() : null;
        if (!free(o)) return null;
        const zonePatch = core.homeZonePatch(o, provider);
        const patch = { [catDef.orderField]: provider.id, [catDef.nameField]: provider.name || '', ...zonePatch };
        tx.update(orderRef, { ...patch, updatedAt: FieldValue.serverTimestamp() });
        return { ...o, ...patch };
      });
      if (!joined) return gone();
      try {
        await sendEmail({ to: providerReplyTo(provider) || provider.email, ...inviteProviderEmail({ provider, order: { ...joined, inviteCode: join.code } }) });
      } catch (e) { console.error('lunasta: join desk mail failed', join.orderId, e); }
      const url = await issueClientToken(orderRef, TOKEN_DAYS, invitedByCleaner(joined, join.role));
      return res.status(200).json({ state: 'joined', url });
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
    if (!acc) return { status: 404, body: { error: { et: 'Visiiti ei leitud', en: 'Visit not found', ru: 'Визит не найден', es: 'No se ha encontrado la visita' } } };
    const { ref, orderRef, role } = acc;
    // „Future“ and the extras' day are the home's own days (plan lõik 2)
    const zone = core.homeZone(acc.order);
    const today = todayTallinnStr(0, zone);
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
        const visitDate = start ? tallinnDateStr(start, zone) : today;
        if (visitDate > today) return { future: true };
        const oDoc = await tx.get(orderRef);
        const order = oDoc.exists ? { ...oDoc.data(), id: oDoc.id } : acc.order;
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
      return { status: 500, body: { error: { et: 'Visiiti ei õnnestunud tehtuks märkida. Proovi uuesti.', en: 'Could not mark the visit done. Try again.', ru: 'Не удалось отметить визит выполненным. Попробуйте снова.', es: 'No se ha podido marcar la visita como hecha. Inténtalo de nuevo.' } } };
    }
    if (outcome.missing) return { status: 404, body: { error: { et: 'Visiiti ei leitud', en: 'Visit not found', ru: 'Визит не найден', es: 'No se ha encontrado la visita' } } };
    if (outcome.already) return { status: 200, body: { success: true, already: true, rhythm: [] } };
    if (outcome.cancelled) return { status: 400, body: { error: { et: 'Tühistatud visiiti ei saa tehtuks märkida.', en: 'A cancelled visit cannot be marked done.', ru: 'Отменённый визит нельзя отметить выполненным.', es: 'Una visita cancelada no se puede marcar como hecha.' } } };
    if (outcome.future) return { status: 400, body: { error: { et: 'Tulevast visiiti ei saa veel tehtuks märkida.', en: 'A future visit cannot be marked done yet.', ru: 'Будущий визит ещё нельзя отметить выполненным.', es: 'Una visita futura todavía no se puede marcar como hecha.' } } };
    if (outcome.blocked) return { status: 400, body: { error: { et: 'Seda visiiti ei saa tehtuks märkida.', en: 'This visit cannot be marked done.', ru: 'Этот визит нельзя отметить выполненным.', es: 'Esta visita no se puede marcar como hecha.' } } };

    const { booking, freshOrder, rhythm } = outcome;
    // One Tehtud closes the extras on the same card too, so their amounts reach her month summary. No second notice.
    try {
      for (const doc of await extrasWith(ref, booking, zone)) {
        await doc.ref.update({ status: 'completed', completedAt: FieldValue.serverTimestamp(), completedBy: 'provider', updatedAt: FieldValue.serverTimestamp() });
      }
    } catch (e) {
      console.error('extras done with the visit failed', ref.id, e);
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
        rhythm: advanced.map((it) => ({ id: it.id, name: core.maintenanceName(it, lang, core.homeCountry(freshOrder)), nextDueAt: it.nextDueAt })),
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
    const rhythmText = rhythmPlain(advanced, lang, core.homeCountry(order));
    const clientNote = [note, rhythmText].filter(Boolean).join('\n');
    const done = (L) => [core.pick({ et: 'Tehtud.', en: 'Done.', ru: 'Сделано.', es: 'Hecho.' }, L), note].filter(Boolean).join(' ');
    if (booking.requestId) {
      const reqRef = db.collection('serviceRequests').doc(docId(booking.requestId));
      const reqDoc = await reqRef.get();
      await reqRef.set({ status: 'completed', completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      try {
        await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, say: done, homeLang: lang, deskLang: langOf(provider) });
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

  function providerSignupAccessEmail({ code, url, lang, country }) {
    const L = core.langOf(lang);
    const subject = core.pick({
      et: 'SUKODA Töölaud | Sinu sisenemiskood',
      en: 'SUKODA Desk | Your sign-in code',
      ru: 'SUKODA Рабочий стол | Ваш код для входа',
      es: 'SUKODA Agenda | Tu código de acceso',
    }, L);
    const intro = core.pick({
      et: 'Sisesta see kood töölaual või vajuta nuppu. Kood kehtib 10 minutit.',
      en: 'Enter this code on the desk or press the button. The code is valid for 10 minutes.',
      ru: 'Введите этот код на рабочем столе или нажмите кнопку. Код действует 10 минут.',
      es: 'Escribe este código en la pantalla de acceso o pulsa el botón. El código es válido durante 10 minutos.',
    }, L, country);
    const btn = core.pick({ et: 'Ava töölaud', en: 'Open the desk', ru: 'Открыть рабочий стол', es: 'Abrir agenda' }, L);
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
   * Ties one invite's home to the desk when nobody holds that role yet; the invite is marked taken either way.
   * One transaction (functions.mdc): two desks opening the same link at once cannot both take the slot.
   * `open` re-checks the invite inside the transaction; `email` is written as its taker for a link invite.
   */
  async function tieInvitedHome(invRef, providerId, p, { open, email } = {}) {
    return db.runTransaction(async (tx) => {
      const invSnap = await tx.get(invRef);
      const inv = invSnap.exists ? invSnap.data() : null;
      if (!inv || !open(inv)) return false;
      const role = core.canHoldCategory(inv.role) ? inv.role : core.primaryTrade(p);
      const catDef = core.SERVICE_CATEGORIES[role];
      if (!catDef) return false;
      const orderRef = db.collection('orders').doc(String(inv.orderId));
      const orderSnap = await tx.get(orderRef);
      const taken = { claimedAt: FieldValue.serverTimestamp(), ...(email ? { partnerEmail: email } : {}) };
      if (!orderSnap.exists) {
        tx.update(invRef, taken);
        return false;
      }
      const order = orderSnap.data();
      const tied = !order[catDef.orderField] && ['paid', 'cancelling'].includes(order.status);
      if (tied) {
        tx.update(orderRef, {
          [catDef.orderField]: providerId,
          [catDef.nameField]: p.name || '',
          [`connectedProviders.${role}`]: { providerId, at: FieldValue.serverTimestamp(), via: 'invite' },
          ...core.homeZonePatch(order, p),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      tx.update(invRef, { ...taken, providerId });
      return tied;
    });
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
        // An invite with the flowers role ties nothing: nobody holds a home through flowers
        if (inv.role === 'flowers') {
          await invDoc.ref.update({ claimedAt: FieldValue.serverTimestamp() });
          continue;
        }
        if (await tieInvitedHome(invDoc.ref, providerId, p, { open: (fresh) => !fresh.claimedAt })) claimed += 1;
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
      es: 'SUKODA | Tu código de acceso',
    }, L);
    const intro = core.pick({
      et: 'Sisesta see kood rakendusse. Kood kehtib 10 minutit.',
      en: 'Enter this code in the app. The code is valid for 10 minutes.',
      ru: 'Введите этот код в приложении. Код действует 10 минут.',
      es: 'Escribe este código en la app. El código es válido durante 10 minutos.',
    }, L);
    return { subject, html: wrap(ui.CODE(code) + P(intro), L) };
  }

  /**
   * Same doors as the magic link: a paid home first, otherwise an active desk. Unknown e-mail is not an account.
   * `door: 'desk'` looks only for the desk: a code made for the desk opens the desk also for an e-mail that has a home
   * too, because signing up with a desk's e-mail mails only that code (Marko 9.12.2026).
   */
  async function findLoginTarget(email, door = '') {
    if (door === 'desk') return findDeskTarget(email);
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
    return findDeskTarget(email);
  }

  /** The store reviewer's fixed code, for login/code and signup. No mail; an address with no desk or home gets no code. */
  async function giveReviewCode(email, review) {
    const target = await findLoginTarget(email);
    if (!target) return;
    const ref = db.collection('loginCodes').doc(sha256(email));
    // A code still valid is left as it is, its count of wrong tries included: asking again never adds tries
    const curExp = toDate((await ref.get()).data()?.expiresAt);
    if (curExp && curExp > new Date()) return;
    await ref.set({
      codeHash: core.hashLoginCode(email, review),
      expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
      attempts: 0,
      audience: target.audience,
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  async function findDeskTarget(email) {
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
    if (!target.member) return { token: await issueOwnerSession(target.orderDoc.id, primaryEmail(target.orderDoc.data()), exp.toDate(), { verified: true }), desk: false };
    const { raw, hash } = newToken();
    const order = target.orderDoc.data();
    const contact = (order.contacts || []).find((c) => core.normalizeEmail(c.email) === email);
    await db.collection('portalSessions').doc(hash).set({
      orderId: target.orderDoc.id,
      email,
      name: contact?.name || '',
      verified: true,
      expiresAt: exp,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { token: raw, desk: false };
  }

  // ============================================================
  // Apple's and Google's sign-in (docs/plaanid/2026-12-23-apple-google-sisenemine.md). identities/{hash} says only whose
  // address an Apple or Google account opens; sessions, rights and data stay where they are. It is written once the
  // person got in, so nothing is kept of someone who has no home or desk.
  // ============================================================

  /** The person behind an Apple or Google token, or null. The log gets the reason, never the token or the address. */
  async function readIdentity(b) {
    if (!identity.on(b?.provider)) return null;
    try {
      const who = await identity.check(b);
      if (who.ok) return who;
      console.error('identity refused', b.provider, who.reason);
    } catch (e) {
      console.error('identity check failed', b.provider, e && e.message);
      await slack.serverError('login identity', e);
    }
    return null;
  }

  const identityRef = (who) => db.collection('identities').doc(sha256(`${who.provider}:${who.sub}`));

  /**
   * The address a code linked this account to, or ''. As long as a session (TOKEN_DAYS): an address can
   * change hands, so after 90 days without a press the account needs a code again.
   */
  const linkedEmail = (known) => (toDate(known?.usedAt) > new Date(Date.now() - TOKEN_DAYS * 24 * 60 * 60 * 1000) ? known.email : '');

  /**
   * What identities/{hash} keeps. A deleted account gives Apple's lasting token back (forgetIdentities). The newest one
   * counts: the one before is dead when the person has removed SUKODA in Apple's settings and come back.
   */
  async function identityPatch(who, email, code, known) {
    const patch = { provider: who.provider, email, usedAt: Timestamp.fromDate(new Date()), ...(known ? {} : { createdAt: FieldValue.serverTimestamp() }) };
    if (who.provider === 'apple' && code) {
      try {
        const refreshToken = await identity.appleToken({ code: str(code, 1000), clientId: who.clientId });
        if (refreshToken) patch.apple = { clientId: who.clientId, refreshToken };
      } catch (e) { await slack.serverError('apple token', e); console.error('apple token failed', e && e.message); }
    }
    return patch;
  }

  /**
   * „Logi välja kõigist seadmetest“: an account linked with a code asks for a code again, as every device does. The
   * document stays, because it holds the Apple token a deletion gives back.
   */
  async function unlinkIdentities(emails) {
    for (const email of emails) {
      const snap = await db.collection('identities').where('email', '==', core.normalizeEmail(email)).get();
      await commitPatches(snap.docs.map((d) => [d.ref, { usedAt: null }]));
    }
  }

  /**
   * After an account is deleted: Apple's permission is given back (Apple asks for it) and the links go, unless the
   * address still has a home or a desk. True: Apple did not take it, so the person removes SUKODA in Apple's settings.
   */
  async function forgetIdentities(email) {
    if (await findLoginTarget(email)) return false;
    const snap = await db.collection('identities').where('email', '==', email).get();
    let manual = false;
    for (const d of snap.docs) {
      const { provider, apple } = d.data();
      if (provider === 'apple' && !apple) manual = true; // Apple did not answer at sign-in: there is nothing to give back
      else if (apple) {
        try {
          await identity.revokeApple(apple);
        } catch (e) {
          manual = true;
          await slack.serverError('apple revoke', e);
          console.error('apple revoke failed', e && e.message);
        }
      }
      await d.ref.delete();
    }
    return manual;
  }

  /**
   * A new desk, for the signup form and for the Apple and Google button. `b` is the form's fields; `link` also writes the
   * button's identity ({ ref, patch }). One transaction: pressing twice finds the desk the first press opened.
   */
  async function openDesk(b, { name, email, link, hidden }) {
    let inviteCode = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const candidate = core.providerInviteCode(crypto.randomBytes(8));
      if (candidate && !(await findProviderByInviteCode(candidate))) { inviteCode = candidate; break; }
    }
    // A colleague link counts only when a new desk is opened, never for an existing one
    const referredBy = core.referralInviter(await findProviderByInviteCode(str(b.kolleeg, 40).toUpperCase()), email);
    // A household invite counts as the source only when the server issued it; a made-up code falls back to the link tag
    const kutse = inviteIdOf(b.kutse);
    const invited = kutse ? (await db.collection('partnerInvites').doc(kutse).get()).exists : false;
    const services = (Array.isArray(b.services) ? b.services : []).filter((s) => core.canHoldCategory(s));
    const ref = db.collection('providers').doc();
    const found = await db.runTransaction(async (tx) => {
      if (link) await tx.get(link.ref);
      const dup = await tx.get(db.collection('providers').where('email', '==', email).limit(1));
      if (!dup.empty) return dup.docs[0];
      tx.set(ref, {
        name,
        email,
        notifyEmail: email,
        // An address Apple made for us; one that ends in @icloud.com looks like any other (core.hidesEmail)
        ...(hidden ? { emailHidden: true } : {}),
        phone: str(b.phone, 40),
        businessName: str(b.businessName, 160),
        city: str(b.city, 80),
        services: services.length ? services : ['cleaning'],
        status: 'active',
        lang: core.langOf(b.lang),
        // The browser's own zone (Intl); a missing or unknown one writes nothing, and nothing means Tallinn and EE
        ...(core.isPlaceZone(b.timeZone) ? { timeZone: b.timeZone, country: core.countryOfZone(b.timeZone) } : {}),
        plan: 'free',
        ...(inviteCode ? { inviteCode } : {}),
        ...(referredBy ? { referredBy } : {}),
        // Where the desk came from, for the nightly growth counts (docs/plaanid/2026-12-10-kasvu-vundament.md)
        source: core.providerSource({ kutse: invited, referredBy, utm: b.source }),
        createdBy: 'self',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (link) tx.set(link.ref, link.patch, { merge: true });
      return null;
    });
    if (found) return { doc: found, created: false };
    try {
      await sendEmail({
        to: NOTIFICATION_EMAIL,
        subject: `SUKODA | Uus partner liitus — ${name}`,
        html: wrap(H2('Uus teenusepakkuja') + P(`${escapeHtml(name)}${b.businessName ? ' · ' + escapeHtml(str(b.businessName, 160)) : ''} avas endale töölaua.`)
          + `<div style="background:#FFFFFF;padding:24px;margin-bottom:24px;border: 1px solid #E6E0D8;border-radius: 20px;">${ROW('E-post', escapeHtml(email))}${b.phone ? ROW('Telefon', escapeHtml(str(b.phone, 40))) : ''}${ROW('Teenused', escapeHtml((services.length ? services : ['cleaning']).map((s) => core.SERVICE_CATEGORIES[s]?.et || s).join(', ')))}${b.city ? ROW('Piirkond', escapeHtml(str(b.city, 80))) : ''}</div>`
          + P('Ta saab kohe kliente lisada.', 'font-size:12px;'), 'et'),
      });
    } catch (e) { console.error('signup operator mail failed', e); }
    return { doc: await ref.get(), created: true };
  }

  /** A household's invite code as its link carries it, or '' */
  const inviteIdOf = (v) => (/^[A-Za-z0-9]{20}$/.test(str(v, 40)) ? str(v, 40) : '');

  // ============================================================
  // Account deletion: an e-mail code, then the person and their data go at once
  // ============================================================

  function deleteCodeEmail(code, lang) {
    const L = core.langOf(lang);
    const subject = core.pick({
      et: 'SUKODA | Konto kustutamise kood',
      en: 'SUKODA | Code to delete your account',
      ru: 'SUKODA | Код для удаления аккаунта',
      es: 'SUKODA | Código para eliminar tu cuenta',
    }, L);
    const intro = core.pick({
      et: 'Sisesta see kood rakendusse, et konto lõplikult kustutada. Kood kehtib 10 minutit. Kui sa kustutamist ei palunud, ära tee midagi: konto jääb alles.',
      en: 'Enter this code in the app to delete the account for good. The code is valid for 10 minutes. If you did not ask for this, do nothing: the account stays.',
      ru: 'Введите этот код в приложении, чтобы окончательно удалить аккаунт. Код действует 10 минут. Если вы не просили об удалении, ничего не делайте: аккаунт останется.',
      es: 'Escribe este código en la app para eliminar tu cuenta definitivamente. El código es válido durante 10 minutos. Si no has pedido eliminarla, no hagas nada: tu cuenta se mantiene.',
    }, L);
    return { subject, html: wrap(ui.CODE(code) + P(intro), L) };
  }

  /** To each household a deleted specialist served: what changed and what to do next. */
  function providerLeftEmail({ order, provider, lang }) {
    const L = core.langOf(lang);
    const country = core.homeCountry(order);
    const name = String(provider?.name || '').trim() || core.pick({ et: 'Sinu spetsialist', en: 'Your specialist', ru: 'Ваш специалист', es: 'Tu profesional' }, L);
    const subject = core.pick({
      et: `SUKODA | ${name} ei käi enam sinu kodus`,
      en: `SUKODA | ${name} no longer looks after your home`,
      ru: `SUKODA | ${name} больше не обслуживает ваш дом`,
      es: `SUKODA | ${name} ya no viene a tu casa`,
    }, L);
    const body = core.pick({
      et: `${escapeHtml(name)} sulges oma SUKODA konto. Tulevased visiidid on tühistatud. Kodu ja hooldus on alles. Uue inimese saad kutsuda rakenduses.`,
      en: `${escapeHtml(name)} closed their SUKODA account. Upcoming visits are cancelled. The home and its upkeep list are kept. Open the app to invite someone new.`,
      ru: `Аккаунт SUKODA закрыт: ${escapeHtml(name)}. Предстоящие визиты отменены. Данные о доме и уход за ним сохранены. Откройте приложение, чтобы пригласить нового специалиста.`,
      es: `${escapeHtml(name)} ha cerrado su cuenta de SUKODA. Las próximas visitas se han cancelado. Tu casa y su mantenimiento se conservan. Puedes invitar a otra persona desde la app.`,
    }, L, country, [escapeHtml(name)]);
    const button = core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение', es: 'Abrir la app' }, L);
    return {
      subject,
      html: wrap(
        H2(escapeHtml(core.pick({ et: 'Visiidid on tühistatud', en: 'Visits are cancelled', ru: 'Визиты отменены', es: 'Visitas canceladas' }, L, country)))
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
      const joins = await db.collection('homeJoins').where('orderId', '==', r.id).get();
      await commitPatches(joins.docs.map((d) => [d.ref, 'delete']));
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
        ...core.devicesWithout(r.order, email),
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
    // A shop tie gives no access any more, but a deleted account's name still leaves every home that carries it
    const held = await loadProviderOrders(provider.id);
    const shopOnly = (await db.collection('orders').where('floristId', '==', provider.id).get()).docs.filter((d) => !held.some((h) => h.doc.id === d.id));
    for (const doc of [...held.map((h) => h.doc), ...shopOnly]) {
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
    await endProviderSessions(provider.id);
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
      if (!plan) return res.status(400).json({ error: { et: 'Vali pakett', en: 'Choose a plan', ru: 'Выберите тариф', es: 'Elige un plan' } });
      if (core.storeApp(req.headers['x-sukoda-app'])) return res.status(403).json({ error: { et: 'Paketti ei saa rakenduses vahetada.', en: 'The plan cannot be changed in the app.', ru: 'Тариф нельзя сменить в приложении.', es: 'El plan no se puede cambiar en la app.' } });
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
          return res.status(409).json({ code: 'CONFIRM_SWITCH', error: { et: 'Sul on juba tasuline pakett. Laadi leht uuesti ja vaheta pakett siis.', en: 'You already have a paid plan. Reload the page, then switch the plan.', ru: 'У вас уже есть платный тариф. Обновите страницу и смените тариф.', es: 'Ya tienes un plan de pago. Vuelve a cargar la página y cambia el plan.' } });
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
          return res.status(409).json({ error: { et: 'Eelmine makseleht on veel lahti. Proovi minuti pärast uuesti.', en: 'The previous payment page is still open. Try again in a minute.', ru: 'Предыдущая страница оплаты ещё открыта. Попробуйте через минуту.', es: 'La página de pago anterior sigue abierta. Inténtalo de nuevo dentro de un minuto.' } });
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
      if (core.storeApp(req.headers['x-sukoda-app'])) return res.status(403).json({ error: { et: 'Paketti ei saa rakenduses vahetada.', en: 'The plan cannot be changed in the app.', ru: 'Тариф нельзя сменить в приложении.', es: 'El plan no se puede cambiar en la app.' } });
      if (!provider.planSubscriptionId) return res.status(400).json({ error: { et: 'Sul ei ole praegu tasulist paketti', en: 'You do not have a paid plan right now', ru: 'Сейчас у вас нет платного тарифа', es: 'Ahora no tienes ningún plan de pago' } });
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
      const badMail = { error: { et: 'Sisesta e-posti aadress.', en: 'Enter your e-mail address.', ru: 'Введите адрес эл. почты.', es: 'Escribe tu correo electrónico.' } };
      if (!core.isValidEmail(email)) return res.status(400).json(badMail);
      // App Store and Google Play review: one fixed code from functions/.env, no mail and no quiet period, so the
      // reviewer can sign in again after signing out (signing in deletes the code).
      const review = core.reviewCode(email, reviewLogin);
      if (review) {
        await giveReviewCode(email, review);
        return res.status(200).json({ sent: true });
      }
      const rl = db.collection('rateLimits').doc(`login_code_${sha256(email)}`);
      const rlDoc = await rl.get();
      const turn = core.loginCodeSend(rlDoc.data(), new Date());
      if (!turn.send) return res.status(200).json({ sent: true });
      const target = await findLoginTarget(email);
      // Written before the answer is known, so an address with no account is told the same thing as one with
      await rl.set({ lastSent: Timestamp.fromDate(new Date()), inHour: turn.inHour, hourFrom: Timestamp.fromDate(turn.hourFrom), count: FieldValue.increment(1) }, { merge: true });
      if (!target) return res.status(200).json({ sent: true });
      const code = core.generateLoginCode(crypto.randomInt(0, 1000000));
      if (!code) {
        return res.status(500).json({ error: { et: 'Koodi ei õnnestunud teha. Proovi uuesti.', en: 'Could not create a code. Try again.', ru: 'Не удалось создать код. Попробуйте снова.', es: 'No se ha podido crear el código. Inténtalo de nuevo.' } });
      }
      await db.collection('loginCodes').doc(sha256(email)).set({
        codeHash: core.hashLoginCode(email, code),
        expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
        attempts: 0,
        audience: target.audience,
        createdAt: FieldValue.serverTimestamp(),
      });
      // sendEmail never throws: false is a letter Resend refused
      if (await sendEmail({ to: email, ...loginCodeEmail(code, target.lang) }) === false) {
        console.error('login code mail failed', sha256(email));
        await rl.update({ lastSent: FieldValue.delete() }); // so the next press sends
        return res.status(500).json(MAIL_REFUSED);
      }
      res.status(200).json({ sent: true });
    },

    'POST /api/haldus/login/verify': async (req, res) => {
      if (!checkRateLimit(req, res, 'login-verify', 10, 300000)) return;
      const email = core.normalizeEmail(req.body?.email);
      const code = String(req.body?.code ?? '').trim();
      const fail = { error: { et: 'Kood ei kehti. Kontrolli numbreid või küsi uus kood.', en: 'The code is not valid. Check the digits or ask for a new code.', ru: 'Код не подходит. Проверьте цифры или запросите новый код.', es: 'El código no es válido. Revisa los dígitos o pide un código nuevo.' } };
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
        await slack.serverError('login verify', e);
        return res.status(500).json({ error: ERR.signIn });
      }
      if (!audience) return res.status(401).json(fail);
      if (audience.mismatch) {
        const desk = audience.mismatch === 'desk';
        return res.status(409).json({
          error: desk
            ? { et: 'See e-posti aadress kuulub töölauale. Sisene aadressil sukoda.ee/haldus.', en: 'This e-mail address belongs to a housekeeper’s desk. Sign in at sukoda.ee/haldus.', ru: 'Этот адрес эл. почты относится к рабочему столу. Войдите на сайте sukoda.ee/haldus.', es: 'Este correo electrónico pertenece a una agenda. Entra en sukoda.ee/haldus.' }
            : { et: 'See e-posti aadress kuulub kodule. Sisene rakenduses SUKODA.', en: 'This e-mail address belongs to a home. Sign in through the SUKODA app.', ru: 'Этот адрес эл. почты относится к дому. Войдите через приложение SUKODA.', es: 'Este correo electrónico pertenece a una casa. Entra desde la app de SUKODA.' },
        });
      }
      const target = await findLoginTarget(email, audience.audience);
      if (!target || target.audience !== audience.audience) return res.status(401).json(fail);
      if (target.audience === 'desk' && target.providerDoc) {
        await claimPartnerInvites(target.providerDoc);
      }
      const session = await issueLoginSession(target, email);
      // The code proved the address, so the Apple or Google account that asked for it opens it next time. A failure keeps nobody out
      const who = req.body?.identity ? await readIdentity(req.body.identity) : null;
      if (who) {
        try {
          const ref = identityRef(who);
          await ref.set(await identityPatch(who, email, req.body.identity.code, (await ref.get()).data()), { merge: true });
        } catch (e) { console.error('identity link failed', e && e.message); }
      }
      // The code is used up: signing out and in again, or on a second phone, gets a new one at once
      await db.collection('rateLimits').doc(`login_code_${sha256(email)}`).set({ lastSent: FieldValue.delete() }, { merge: true })
        .catch((e) => console.error('login wait not cleared', e)); // the session is made and the code used: she is in
      res.status(200).json({ token: session.token, desk: session.desk });
    },

    /**
     * „Jätka Apple'iga“ and „Jätka Google'iga“: { provider, idToken, nonce, code?, app?, signup? }. The phone's proof opens
     * what the e-mail code opens: { token, desk, existing, email }. `signup` (the form's fields) opens a new desk for an
     * address that has none. needCode: the address has a home or a desk, but the provider does not vouch for it, so one
     * code is asked (login/code, then login/verify with `identity`). unknown: no home and no desk; nothing was written.
     */
    'POST /api/haldus/login/identity': async (req, res) => {
      if (!checkRateLimit(req, res, 'login-identity', 20, 300000)) return;
      const b = req.body || {};
      if (!identity.on(b.provider)) return res.status(404).json({ error: ERR.signIn });
      const who = await readIdentity(b);
      if (!who) return res.status(401).json({ error: ERR.signIn });
      const ref = identityRef(who);
      const known = (await ref.get()).data();
      const door = b.app === 'desk' || b.signup ? 'desk' : '';
      // The address a code linked this account to, while it still has a home or a desk; else the account's own
      const linked = linkedEmail(known);
      let email = linked && await findLoginTarget(linked) ? linked : who.email;
      let target = email ? await findLoginTarget(email, door) : null;
      // A home behind the link and a desk on the account's own address: the desk, not a second one
      if (!target && who.email && email !== who.email) {
        const own = await findLoginTarget(who.email, door);
        if (own) { email = who.email; target = own; }
      }
      const proven = Boolean(email) && (email === linked || who.trusted);
      if (target && !proven) return res.status(200).json({ needCode: true, email });
      if (target) {
        if (target.audience === 'desk') await claimPartnerInvites(target.providerDoc);
        await ref.set(await identityPatch(who, email, b.code, known), { merge: true });
        const session = await issueLoginSession(target, email);
        return res.status(200).json({ token: session.token, desk: session.desk, existing: true, email });
      }
      if (!b.signup || !proven) return res.status(200).json({ unknown: true, email, name: who.name, trusted: proven, hidden: email === who.email && who.hidden });
      const name = str(b.signup.name, 120) || who.name;
      if (!name) return res.status(400).json({ error: ERR.name });
      const { doc, created } = await openDesk(b.signup, { name, email, hidden: email === who.email && who.hidden, link: { ref, patch: await identityPatch(who, email, b.code, known) } });
      if (doc.data().status === 'disabled') return res.status(401).json({ error: ERR.signIn });
      // One letter with a sign-in link: with a hidden address it is the only way onto a computer
      if (created) {
        await claimPartnerInvites(doc);
        await sendProviderMagicLink(doc);
      }
      res.status(200).json({ token: await issueProviderToken(doc.ref), desk: true, existing: !created, email });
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
            es: 'No se han podido activar los avisos. Inténtalo de nuevo.',
          },
        });
      }
      // `email`: the session's own, never the body's (a desk has none)
      const done = await changeDevices(req, (record, email) => (sub
        ? { pushSubscriptions: push.mergeSubscriptions(record.pushSubscriptions, { ...sub, email }) }
        : { pushTokens: push.mergeTokens(record.pushTokens, { ...native, email }) }));
      return done ? res.status(200).json({ success: true }) : res.status(401).json({ error: 'Unauthorized' });
    },

    /** Sign-out on a phone: call before the token is dropped, so this phone stops getting the account's notifications. The app's „Ava see kodu“ leaves the old home with it. */
    'POST /api/haldus/push/remove': async (req, res) => {
      if (!checkRateLimit(req, res, 'push-sub', 20, 60000)) return;
      const target = { token: req.body?.token, endpoint: req.body?.endpoint };
      const done = await changeDevices(req, (record) => push.withoutDevice(record, target));
      return done ? res.status(200).json({ success: true }) : res.status(401).json({ error: 'Unauthorized' });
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
      // The store reviewer tries deleting the account (Apple 5.1.1(v)) with the same fixed code, and gets no mail
      const review = core.reviewCode(acc.email, reviewLogin);
      // As in login/code: a valid review code is left as it is, its count of wrong tries included
      if (review && toDate(prev.data()?.expiresAt) > new Date()) return res.status(200).json({ sent: true, email: acc.email });
      const code = review || core.generateLoginCode(crypto.randomInt(0, 1000000));
      if (!code) return res.status(500).json({ error: { et: 'Koodi ei õnnestunud teha. Proovi uuesti.', en: 'Could not create a code. Try again.', ru: 'Не удалось создать код. Попробуйте снова.', es: 'No se ha podido crear el código. Inténtalo de nuevo.' } });
      await ref.set({
        codeHash: core.hashLoginCode(acc.email, code),
        expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
        attempts: 0,
        audience: 'delete',
        createdAt: FieldValue.serverTimestamp(),
      });
      if (review) return res.status(200).json({ sent: true, email: acc.email });
      // sendEmail never throws: false is a letter Resend refused
      if (await sendEmail({ to: acc.email, ...deleteCodeEmail(code, acc.lang) }) === false) {
        console.error('delete code mail failed', sha256(acc.email));
        await ref.delete(); // so the next press sends
        return res.status(500).json(MAIL_REFUSED);
      }
      res.status(200).json({ sent: true, email: acc.email });
    },

    /** Step 2: the code deletes the account at once. Nothing is kept to undo it. */
    'POST /api/haldus/account/delete': async (req, res) => {
      if (!checkRateLimit(req, res, 'account-delete', 10, 300000)) return;
      const acc = await deletionAccount(req);
      if (!acc) return res.status(401).json({ error: 'Unauthorized' });
      const code = String(req.body?.code ?? '').trim();
      const fail = { error: { et: 'Kood ei kehti. Kontrolli numbreid või küsi uus kood.', en: 'The code is not valid. Check the digits or ask for a new code.', ru: 'Код не подходит. Проверьте цифры или запросите новый код.', es: 'El código no es válido. Revisa los dígitos o pide un código nuevo.' } };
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
        let appleManual = false;
        try { appleManual = await forgetIdentities(acc.email); } catch (e) {
          console.error('identities kept after delete', sha256(acc.email), e && e.message);
          await slack.serverError('account delete identities', e);
        }
        res.status(200).json({ deleted: true, ...(appleManual ? { appleManual } : {}) });
      } catch (e) {
        console.error('account delete failed', acc.kind, sha256(acc.email), e && e.message);
        await slack.serverError('account delete', e);
        res.status(500).json({ error: { et: 'Kustutamine jäi pooleli. Küsi uus kood ja proovi uuesti või kirjuta tere@sukoda.ee.', en: 'Deleting did not finish. Ask for a new code and try again, or write to tere@sukoda.ee.', ru: 'Удаление не завершилось. Запросите новый код и попробуйте снова или напишите на tere@sukoda.ee.', es: 'La eliminación se ha quedado a medias. Pide otro código e inténtalo de nuevo, o escribe a tere@sukoda.ee.' } });
      }
    },

    'POST /api/haldus/magic-link': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-magic', 5, 300000)) return;
      const email = core.normalizeEmail(req.body?.email);
      if (!core.isValidEmail(email)) return res.status(400).json({ error: ERR.email });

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
     * a 6-digit login code (for instant entry in the app/PWA) and a magic link. An e-mail that
     * already has a desk gets only the sign-in code.
     */
    'POST /api/haldus/signup': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-signup', 8, 600000)) return;
      const b = req.body || {};
      const name = str(b.name, 120);
      const email = core.normalizeEmail(b.email);
      const lang = core.langOf(b.lang);
      if (!name) return res.status(400).json({ error: { et: 'Nimi on kohustuslik', en: 'Name is required', ru: 'Укажите имя', es: 'El nombre es obligatorio' } });
      if (!core.isValidEmail(email)) return res.status(400).json({ error: { et: 'E-posti aadress ei ole õige', en: 'Enter a valid e-mail address', ru: 'Введите корректный адрес эл. почты', es: 'El correo electrónico no es válido' } });
      // A store reviewer who types the demo address here keeps the fixed code, and no desk is opened for it
      const review = core.reviewCode(email, reviewLogin);
      if (review) {
        await giveReviewCode(email, review);
        return res.status(200).json({ sent: true, codeSent: true, existing: true });
      }

      // A household's invite code rides on the sign-in link; the signed-in desk claims it, so a typed e-mail never takes it
      const kutse = inviteIdOf(b.kutse);
      const rl = db.collection('rateLimits').doc(`signup_code_${sha256(email)}`);
      const rlDoc = await rl.get();
      const lastSent = toDate(rlDoc.data()?.lastSent) || new Date(0);
      if (lastSent > new Date(Date.now() - 45 * 1000)) {
        return res.status(200).json({ sent: true, codeSent: true });
      }

      const dup = await db.collection('providers').where('email', '==', email).limit(1).get();
      if (!dup.empty) {
        if (dup.docs[0].data().status === 'disabled') {
          return res.status(200).json({ sent: true, codeSent: true, existing: true });
        }
        // An e-mail that already has a desk gets the ordinary sign-in code and nothing else (Marko 9.12.2026): no link and
        // no session here, so none of the desk's devices is touched. A session starts when the code is used (login/verify).
        const code = core.generateLoginCode(crypto.randomInt(0, 1000000));
        if (!code) {
          return res.status(500).json({ error: { et: 'Koodi ei õnnestunud teha. Proovi uuesti.', en: 'Could not create a code. Try again.', ru: 'Не удалось создать код. Попробуйте снова.', es: 'No se ha podido crear el código. Inténtalo de nuevo.' } });
        }
        await db.collection('loginCodes').doc(sha256(email)).set({
          codeHash: core.hashLoginCode(email, code),
          expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
          attempts: 0,
          audience: 'desk',
          createdAt: FieldValue.serverTimestamp(),
        });
        if (await sendEmail({ to: email, ...loginCodeEmail(code, core.langOf(dup.docs[0].data())) }) === false) return res.status(500).json(MAIL_REFUSED);
        await rl.set({ lastSent: FieldValue.serverTimestamp(), count: FieldValue.increment(1) }, { merge: true });
        return res.status(200).json({ sent: true, codeSent: true, existing: true });
      }
      const { doc: providerDoc } = await openDesk(b, { name, email });

      const rawToken = await issueProviderToken(providerDoc.ref);
      const url = `${HALDUS_URL}?token=${rawToken}${kutse ? `&kutse=${kutse}` : ''}`;
      let sent;
      const code = core.generateLoginCode(crypto.randomInt(0, 1000000));
      if (code) {
        await db.collection('loginCodes').doc(sha256(email)).set({
          codeHash: core.hashLoginCode(email, code),
          expiresAt: Timestamp.fromDate(core.loginCodeExpiresAt(new Date())),
          attempts: 0,
          audience: 'desk',
          createdAt: FieldValue.serverTimestamp(),
        });
        sent = await sendEmail({ to: email, ...providerSignupAccessEmail({ code, url, lang: lang || langOf(providerDoc.data()), country: core.countryOf(providerDoc.data()) }) });
      } else {
        sent = await sendEmail({ to: email, ...providerMagicLinkEmail(url, lang || langOf(providerDoc.data()), core.countryOf(providerDoc.data())) });
      }
      // The desk is made: the next press finds it and sends the sign-in code
      if (sent === false) return res.status(500).json(MAIL_REFUSED);
      await rl.set({ lastSent: FieldValue.serverTimestamp(), count: FieldValue.increment(1) }, { merge: true });
      res.status(200).json({ sent: true, codeSent: Boolean(code), existing: false });
    },

    /**
     * A signed-in homeowner gets a link for their own specialist, shared from their own phone. The link ties the home
     * to the first desk that signs in with it. Nothing is mailed from here (Marko 9.12.2026): the public page shares a
     * plain desk link itself, and an old cached page that still sends `partnerEmail` gets 401 or the link, never a mail.
     */
    'POST /api/haldus/invite-partner': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-invite', 8, 600000)) return;
      const b = req.body || {};
      const auth = await authenticateClient(req).catch(() => null);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const verifiedOwner = Boolean(auth.viewer?.primary && portalRole(auth) === 'owner');
      const email = core.normalizeEmail(auth.viewer?.email) || primaryEmail(auth.order);
      const name = str(b.name, 120) || primaryName(auth.order);
      const role = core.canHoldCategory(b.role) && b.role !== 'warranty' && b.role !== 'building' ? b.role : 'cleaning';
      const L = core.langOf(b.lang);
      // A signed-in household shares a link from its own phone (Marko 9.12.2026): it knows the person's number, rarely their e-mail.
      // The invite's id is the code. It ties a desk only after that desk has signed in (POST /api/haldus/invites/claim).
      if (!verifiedOwner || !auth.orderId) return res.status(403).json({ error: { et: 'Kutset saab saata kodu omanik.', en: "Only the home's owner can send an invite.", ru: 'Приглашение может отправить владелец дома.', es: 'Solo el propietario de la casa puede enviar la invitación.' } });
      // One open link per home and role, so pressing again shares the same link
      const mine = await db.collection('partnerInvites').where('orderId', '==', auth.orderId).get();
      const open = mine.docs.find((d) => d.data().role === role && core.linkInviteOpen(d.data()));
      const id = open ? open.id : (await db.collection('partnerInvites').add({
        partnerEmail: '', partnerName: '', email, name, role, orderId: auth.orderId, verifiedOwner: true, via: 'link', lang: L, createdAt: Timestamp.now(),
      })).id;
      return res.status(200).json({ url: `${HALDUS_URL}?alusta&kutse=${id}&role=${role}&lang=${L}` });
    },

    /** A household's invite link opened on a signed-in desk: the sign-in already proved the e-mail */
    'POST /api/haldus/invites/claim': async (req, res) => {
      if (!checkRateLimit(req, res, 'haldus-invite-claim', 20, 600000)) return;
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const kutse = str(req.body?.kutse, 40);
      if (!/^[A-Za-z0-9]{20}$/.test(kutse)) return res.status(200).json({ linked: false });
      const ref = db.collection('partnerInvites').doc(kutse);
      const linked = await tieInvitedHome(ref, provider.id, provider, { open: (inv) => core.linkInviteOpen(inv), email: core.normalizeEmail(provider.email) });
      res.status(200).json({ linked });
    },

    'POST /api/haldus/auth/validate': async (req, res) => {
      const token = String(req.body?.token || '');
      if (token.length < 32) return res.status(400).json({ error: { et: 'Link ei kehti. Küsi uus sisenemislink.', en: 'This link is not valid. Ask for a new sign-in link.', ru: 'Ссылка недействительна. Запросите новую ссылку для входа.', es: 'El enlace no es válido. Pide un enlace de acceso nuevo.' } });
      const session = await findProviderSession(token);
      if (!session) return res.status(401).json({ error: { et: 'Link ei kehti või on aegunud. Küsi uus sisenemislink.', en: 'This link is not valid or has expired. Ask for a new sign-in link.', ru: 'Ссылка недействительна или устарела. Запросите новую ссылку для входа.', es: 'El enlace no es válido o ha caducado. Pide un enlace de acceso nuevo.' } });
      // Only this device's session is extended
      const newExp = new Date();
      newExp.setDate(newExp.getDate() + TOKEN_DAYS);
      await session.ref.update({ expiresAt: Timestamp.fromDate(newExp) });
      await session.providerDoc.ref.update({ lastLoginAt: FieldValue.serverTimestamp() });
      await claimPartnerInvites(session.providerDoc);
      res.status(200).json({ token, provider: serializeProvider(session.provider) });
    },

    /** „Logi välja“ on one device: its session ends, the desk's other devices stay signed in */
    'POST /api/haldus/logout': async (req, res) => {
      const authHeader = req.headers.authorization || '';
      // The app names its phone, so one request ends the session and its notices; a failure here keeps nobody signed in
      const token = str(req.body?.pushToken, 1000);
      if (token) await changeDevices(req, (record) => push.withoutDevice(record, { token })).catch((e) => console.error('logout: push token kept', e && e.message));
      const session = authHeader.startsWith('Bearer ') ? await findProviderSession(authHeader.slice(7)) : null;
      if (!session) {
        // A home's device (the app's „Logi välja“): this session ends, every other device of the home stays signed in
        const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        if (!(await findHomeSession(bearer))) return res.status(401).json({ error: 'Unauthorized' });
        await db.collection('portalSessions').doc(sha256(bearer)).delete();
        return res.status(200).json({ success: true });
      }
      // The old field goes first: left behind, the fallback read would bring this session back
      if (session.provider.sessionTokenHash === session.ref.id) {
        await session.providerDoc.ref.update({ sessionTokenHash: FieldValue.delete(), sessionTokenExpiresAt: FieldValue.delete() });
      }
      await session.ref.delete();
      res.status(200).json({ success: true });
    },

    'POST /api/haldus/logout-all': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      // The old field first, so the fallback read cannot move a session back while the rest are deleted
      await db.collection('providers').doc(provider.id).update({
        sessionTokenHash: FieldValue.delete(), sessionTokenExpiresAt: FieldValue.delete(),
      });
      await endProviderSessions(provider.id);
      await unlinkIdentities([provider.email]);
      await db.collection('providers').doc(provider.id).update({ pushTokens: [], pushSubscriptions: [] });
      res.status(200).json({ success: true });
    },

    // ---- Dashboard payload -----------------------------------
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

      // The desk asks for its range in its own days (the page reads them in the zone this answer gives it)
      const deskZone = core.zoneOf(provider);
      const fromStr = core.parseDateStr(req.query.from) ? req.query.from : todayTallinnStr(-35, deskZone);
      const toStr = core.parseDateStr(req.query.to) ? req.query.to : todayTallinnStr(70, deskZone);
      const from = new Date(core.localDayStartIso(fromStr, deskZone));
      const to = new Date(new Date(tallinnLocalDateTimeToISOString(toStr, '23:59', deskZone)).getTime() + 60000);

      const orders = await loadProviderOrders(provider.id);
      const orderIds = new Set(orders.map((o) => o.doc.id));
      const activeHomes = activeHomeCount(orders);
      const billingInfo = billingView(provider, activeHomes, core.storeApp(req.headers['x-sukoda-app']));
      if (!provider.inviteCode) {
        await ensureProviderInviteCode(provider);
      }
      const colleagueSnap = await db.collection('providers').where('referredBy', '==', provider.id).limit(30).get();
      const customers = orders
        .map(({ doc, role }) => serializeCustomer(doc.id, doc.data(), role, provider.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'et'));

      const ownIds = new Set(orders.filter(({ doc }) => core.providerBroughtHome(doc.data())).map(({ doc }) => doc.id));
      const invoiceSince = new Date(Date.now() - 62 * 24 * 3600 * 1000);
      const [bookingSnap, requestSnap, invoiceSnap] = await Promise.all([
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
        db.collection('bookings')
          .where('providerId', '==', provider.id)
          .where('scheduledAt', '>=', Timestamp.fromDate(invoiceSince))
          .orderBy('scheduledAt', 'asc')
          .get(),
      ]);

      const bookings = bookingSnap.docs
        .filter((d) => orderIds.has(d.data().orderId))
        .map((d) => serializeBooking(d.id, d.data(), core.countryOf(provider)));
      const nowKey = core.monthKey(new Date().toISOString(), deskZone);
      const invoice = core.invoiceSummary(invoiceSnap.docs.map((d) => {
        const b = d.data();
        return {
          id: d.id,
          orderId: b.orderId || null,
          customerName: b.anonymized ? 'Kustutatud kodu' : (b.customerName || ''),
          serviceName: b.title || (b.serviceId ? core.serviceName(b.serviceId, 'et') : ''),
          serviceNames: namesOf(b.title, b.serviceId, core.countryOf(provider)),
          serviceId: b.serviceId || null,
          // A home deleted by its resident is gone from ownIds; its done work still counts for the specialist's invoice
          deletedOwnHome: b.deletedOwnHome === true,
          kind: b.kind || (b.serviceId ? 'extra' : 'regular'),
          price: b.price || null,
          included: b.included === true,
          status: b.status,
          scheduledAt: tsToIso(b.scheduledAt),
        };
      }).filter((row) => ownIds.has(row.orderId) || row.deletedOwnHome), { months: [core.shiftMonthKey(nowKey, -1), nowKey], zone: deskZone, currency: core.deskCurrency(provider) });
      const requests = requestSnap.docs.map((d) => serializeRequest(d.id, d.data(), { forDesk: true, country: core.countryOf(provider) }));

      // Keep lightweight retention stats fresh on the provider doc for trust badges
      const completedRecent = invoiceSnap.docs.filter((d) => d.data().status === 'completed').length;
      const prevCompleted = Number(provider.stats?.completedVisits) || 0;
      const nextStats = { activeHomes, completedVisits: Math.max(prevCompleted, completedRecent) };
      if (!provider.stats || provider.stats.activeHomes !== nextStats.activeHomes || provider.stats.completedVisits !== nextStats.completedVisits) {
        db.collection('providers').doc(provider.id).update({ stats: nextStats }).catch(() => {});
      }

      res.status(200).json({
        provider: serializeProvider(provider),
        customers,
        bookings,
        invoice,
        requests,
        range: { from: fromStr, to: toStr },
        // Visit types for the desk: only things that become a visit (written questions and messages never do)
        // Only the partner's own categories — plus flowers for cleaners who handle flowers themselves, in Estonia only (lõik 5.1)
        catalogue: core.SERVICE_CATALOGUE.filter((s) => (s.kind || 'visit') !== 'question' && (providerServices(provider).includes(s.category) || (s.id === 'flowers' && providerServices(provider).includes('cleaning') && core.countryOf(provider) === 'EE'))).map((s) => ({
          id: s.id,
          category: s.category,
          ...fieldsByLang('name', s.name, core.countryOf(provider)),
          // SUKODA's guide prices are Estonian euros: a desk that charges in dollars or pounds gets none
          ...fieldsByLang('priceHint', core.deskCurrency(provider) === 'EUR' ? s.priceHint : {}),
          customPrice: core.cleanerExtraPrice(provider.availability, s.id),
          durationMin: s.durationMin,
        })),
        // Upkeep the housekeeper can take on at a home; `byProvider` = typically part of a cleaning service
        maintenanceCatalogue: core.maintenanceCatalogueFor(core.countryOf(provider)).map((m) => ({
          id: m.id,
          ...fieldsByLang('name', m.name, core.countryOf(provider)),
          ...fieldsByLang('hint', m.hint, core.countryOf(provider)),
          intervalMonths: m.intervalMonths,
          byProvider: !!m.byProvider,
          homeTypes: m.homeTypes,
        })),
        maintenanceIntervals: core.MAINTENANCE_INTERVALS,
        billing: billingInfo,
        // Colleague invite: one free Pro month for both once the colleague adds a first client
        colleagueUrl: provider.inviteCode ? `${HALDUS_URL}?alusta&kolleeg=${encodeURIComponent(provider.inviteCode)}` : null,
        colleagues: colleagueSnap.docs.map((d) => ({ name: d.data().businessName || d.data().name || '', rewarded: !!d.data().referralRewardedAt })),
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
        const svcs = b.services.filter((s) => core.canHoldCategory(s) && s !== 'warranty' && s !== 'building');
        if (svcs.length) update.services = svcs;
      }
      if (b.notifyEmail != null) {
        const e = core.normalizeEmail(b.notifyEmail);
        if (e && !core.isValidEmail(e)) return res.status(400).json({ error: { et: 'Teadete e-posti aadress ei ole õige', en: 'The notification e-mail address is not valid', ru: 'Адрес почты для уведомлений указан неверно', es: 'El correo electrónico para los avisos no es válido' } });
        update.notifyEmail = e;
      }
      if (update.name === '') return res.status(400).json({ error: { et: 'Nimi on kohustuslik', en: 'Name is required', ru: 'Укажите имя', es: 'El nombre es obligatorio' } });
      await db.collection('providers').doc(provider.id).update(update);
      res.status(200).json({ success: true });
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
        // In the app the limit comes by mail (decision 8, 2.12); the web answer itself offers Pro. A failed mail changes no answer.
        if (e instanceof HomeError && e.status === 402 && core.storeApp(req.headers['x-sukoda-app'])) {
          try { await mailPlanCap(provider, e.body.limit); } catch (err) { console.error('plan cap mail failed', provider.id, err && err.message); }
        }
        if (e instanceof HomeError) return res.status(e.status).json(e.body);
        throw e;
      }
      const { orderId, role, created, skipped, welcomeSent } = home;
      const doc = await home.ref.get();
      res.status(200).json({
        success: true,
        customer: serializeCustomer(orderId, doc.data(), role || 'cleaning', provider.id),
        createdVisits: created.map((c) => serializeBooking(c.id, c, core.countryOf(provider))),
        skippedHolidays: skipped,
        welcomeSent,
        inviteUrl: home.portalUrl || null,
      });
    },

    'POST /api/haldus/customers/update': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc) return res.status(404).json({ error: ERR.client });
      const { ref, order } = acc;

      // Only the home's managing provider edits the home itself; other partners keep their own notes
      const canEditHome = canManageHome(order, acc.role, provider.id);
      if (!canEditHome) {
        if (b.providerNotes == null) return res.status(403).json({ error: { et: 'Kodu andmeid muudab koduhoidja. Sina saad muuta ainult oma märkmeid.', en: 'Only the housekeeper can change this home’s details. You can change your own notes.', ru: 'Данные дома меняет специалист по дому. Вы можете менять только свои заметки.', es: 'Los datos de la casa los cambia la limpiadora. Solo puedes cambiar tus propias notas.' } });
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
        if (!core.isValidEmail(e)) return res.status(400).json({ error: ERR.email });
        customer.email = e; touchedCustomer = true;
        // A corrected address signs the owner's devices out (decision 6): device sessions by their address
        // (core.portalViewer), and the order's old slot here, or it would move over to the new address
        if (e !== core.normalizeEmail(order.customer?.email)) {
          update.sessionTokenHash = FieldValue.delete();
          update.sessionTokenExpiresAt = FieldValue.delete();
        }
      }
      if (touchedCustomer) {
        if (!customer.name) return res.status(400).json({ error: ERR.name });
        update.customer = customer;
      }
      if (b.size != null) {
        if (!core.ORDER_SIZES.includes(b.size)) return res.status(400).json({ error: { et: 'Vali kodu suurus', en: 'Choose the home size.', ru: 'Выберите размер дома.', es: 'Elige el tamaño de la casa.' } });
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
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: ERR.client });
      const r = await addAwayPeriod({ orderRef: acc.ref, order: acc.order, input: b, provider, by: 'provider' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      res.status(200).json({ success: true, ...r });
    },

    'POST /api/haldus/customers/away/remove': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: ERR.client });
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
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: ERR.client });
      const { ref, order } = acc;
      const r = applyMaintenanceAction(order, b, { by: 'provider' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      await ref.update({ maintenance: r.items, maintenanceNextDue: core.maintenanceNextDue(r.items), updatedAt: FieldValue.serverTimestamp() });
      if (r.done) {
        try { await notifyOrder(order, maintenanceDoneEmail({ order, item: r.done, provider, lang: langOf(order) }), { replyTo: familyReplyTo(provider) }); } catch (e) { console.error('maintenance done mail failed', e); }
      }
      res.status(200).json({ success: true, maintenance: serializeMaintenanceForProvider({ ...order, maintenance: r.items }), notified: !!r.done });
    },

    'POST /api/haldus/customers/archive': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const acc = await accessOrder(provider, req.body?.orderId);
      if (!acc) return res.status(404).json({ error: ERR.client });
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
          await ref.update({ [catDef.orderField]: null, [catDef.nameField]: '', updatedAt: FieldValue.serverTimestamp() });
          return res.status(200).json({ success: true, cancelledVisits: dropped });
        }
        return res.status(403).json({ error: { et: 'Koostöö saab lõpetada ainult kodu lisanud spetsialist.', en: 'Only the specialist who added the home can end the arrangement with this client.', ru: 'Завершить сотрудничество может только специалист, который добавил этот дом.', es: 'Solo el profesional que añadió la casa puede terminar la colaboración.' } });
      }
      if (order.source !== 'manual') {
        return res.status(400).json({ error: { et: 'See klient tuli SUKODA kaudu, seega saab koostöö lõpetada ainult SUKODA. Kirjuta tere@sukoda.ee.', en: 'This client came through SUKODA, so only SUKODA can end the arrangement. Write to tere@sukoda.ee.', ru: 'Этот клиент пришёл через SUKODA, поэтому завершить сотрудничество может только SUKODA. Напишите на tere@sukoda.ee.', es: 'Este cliente llegó a través de SUKODA, así que solo SUKODA puede terminar la colaboración. Escribe a tere@sukoda.ee.' } });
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
      if (!acc) return res.status(404).json({ error: ERR.client });
      if (!canManageHome(acc.order, acc.role, provider.id) || acc.order.source !== 'manual') {
        return res.status(403).json({ error: { et: 'Rakenduse lingi saab uuesti saata ainult kodu lisanud spetsialist. Klient saab sisse ka oma e-postiga.', en: 'Only the specialist who added the home can send the client the link again. The client can also sign in with their own e-mail.', ru: 'Отправить ссылку клиенту ещё раз может только специалист, который добавил этот дом. Клиент может войти и по своей эл. почте.', es: 'Solo el profesional que añadió la casa puede reenviar el enlace al cliente. El cliente también puede entrar con su propio correo.' } });
      }
      const email = primaryEmail(acc.order);
      if (!core.isValidEmail(email)) return res.status(400).json({ error: { et: 'Kliendil ei ole e-posti aadressi', en: 'The client has no e-mail address.', ru: 'У клиента нет адреса эл. почты.', es: 'El cliente no tiene correo electrónico.' } });
      const portalUrl = await issueClientToken(acc.ref, TOKEN_DAYS, invitedByCleaner(acc.order, acc.role));
      await sendCustomerMail(acc.order, welcomeEmail({ order: acc.order, providerName: provider.name, portalUrl, lang: langOf(acc.order), role: acc.role }), { to: email, replyTo: familyReplyTo(provider) });
      res.status(200).json({ success: true, inviteUrl: portalUrl });
    },

    // ---- Schedule ----------------------------------------------
    'POST /api/haldus/schedule': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessOrder(provider, b.orderId);
      if (!acc || !canManageHome(acc.order, acc.role, provider.id)) return res.status(404).json({ error: ERR.client });
      const { ref, order } = acc;

      const s = core.sanitizeSchedule(b.schedule);
      if (s.error) return res.status(400).json({ error: s.error });
      // The price per visit is hers to set for her own client; a home that came through SUKODA pays SUKODA's price
      if (s.schedule.price && !core.placedPrice(order, null, s.schedule.price, acc.role)) delete s.schedule.price;
      const defaultServiceId = acc.role === 'cleaning'
        ? null
        : (core.SERVICE_CATALOGUE.find((svc) => svc.category === acc.role && (svc.kind || 'visit') === 'visit')?.id || null);
      const schedule = s.schedule.active === false
        ? s.schedule
        : { ...s.schedule, providerId: provider.id, ...(defaultServiceId ? { serviceId: defaultServiceId } : {}) };

      // Cancel future untouched schedule-generated visits (manually moved ones stay)
      const upcoming = await upcomingBookingsForOrder(ref.id);
      const zone = core.homeZone(order);
      const replaced = upcoming.filter((u) => u.source === 'schedule' && !u.rescheduledAt);
      // The flowers and extras ordered for a replaced clean, each with that clean
      const row = (v) => rideRow(v, zone);
      const going = core.extrasGoing(replaced.map(row), upcoming.map(row)).map((v) => v.id);
      const extras = upcoming.filter((x) => going.includes(x.id)).map((x) => [x, replaced.find((u) => core.ridesWith(row(x), row(u)))]);
      let removed = 0;
      for (const u of replaced) {
        await db.collection('bookings').doc(u.id).update({ status: 'cancelled', cancelReason: 'Graafik muutus', scheduleSuperseded: true, cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        removed += 1;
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
        const r = await syncSchedule({ orderId: ref.id, order: fresh, provider, moving: going });
        created = r.created; skipped = r.skipped;
      }
      // They follow the day's new clean to its hour. A day left without a clean drops them, as cancelling it would.
      const dayOf = (v) => tallinnDateStr(toDate(v.scheduledAt), zone);
      const cleans = [...created, ...upcoming.filter((v) => core.standsForScheduled(v.serviceId, schedule.serviceId) && !replaced.includes(v))];
      const wishes = new Set();
      for (const [x, u] of extras) {
        const extra = { id: x.id, ref: db.collection('bookings').doc(x.id), data: () => x };
        const clean = cleans.find((v) => dayOf(v) === dayOf(u));
        if (clean) await moveExtras([extra], { provider, booking: u, order: fresh, start: toDate(clean.scheduledAt) });
        else await dropExtras([extra], { order, provider, role: acc.role, reason: '', wishes });
      }

      // One summary email listing everything upcoming (new + kept)
      let notified = false;
      // Ended while the family is away there may be nothing left to remove, and they still hear it. Another specialist's
      // visit at the home is not hers, so it does not hide that her visits ended.
      const ended = schedule.active === false && order.schedule && order.schedule.active !== false;
      if (b.notify !== false && (created.length || removed || ended)) {
        const all = await upcomingBookingsForOrder(ref.id);
        const lastGone = schedule.active === false && !all.some((v) => !v.providerId || v.providerId === provider.id);
        if (all.length && !lastGone) {
          await notifyOrder(fresh, scheduleEmail({ order: fresh, bookings: all, providerName: provider.name, lang: langOf(order), byDesk: true }), { replyTo: PORTAL_REPLY_TO });
          notified = true;
        } else if (lastGone) {
          const cancelled = upcoming.filter((v) => replaced.includes(v) || going.includes(v.id));
          await notifyOrder(fresh, scheduleEndedEmail({ order: fresh, cancelled, providerName: provider.name, lang: langOf(order) }), { replyTo: PORTAL_REPLY_TO });
          notified = true;
        }
      }
      if (skipped.length) {
        await sendEmail({ to: providerReplyTo(provider) || provider.email, ...providerDigestEmail({ provider, skipped: skipped.map((x) => ({ ...x, customerName: primaryName(order) })) }) });
      }

      res.status(200).json({
        success: true,
        schedule: serializeSchedule(update.schedule),
        created: created.map((c) => serializeBooking(c.id, c, core.countryOf(provider))),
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
      const acc = await accessOrder(provider, b.orderId);
      if (!acc) return res.status(404).json({ error: ERR.client });
      const { ref, order } = acc;
      if (order.status !== 'paid') return res.status(400).json({ error: { et: 'See kodu ei ole aktiivne', en: 'This home is not active.', ru: 'Этот дом не активен.', es: 'Esta casa no está activa.' } });

      let start;
      try { start = new Date(tallinnLocalDateTimeToISOString(b.date, b.time, core.homeZone(order))); } catch { return res.status(400).json({ error: ERR.badTime }); }
      const durationMin = Number.isInteger(Number(b.durationMin)) ? Math.min(600, Math.max(15, Number(b.durationMin))) : (order.schedule?.durationMin || core.SIZE_DEFAULT_DURATION[order.size] || 180);
      const end = new Date(start.getTime() + durationMin * 60000);
      const serviceId = b.serviceId && core.getService(b.serviceId) ? b.serviceId : null;
      // A partner may only add visits of its own trade; the bare "Tavakoristus" (no serviceId) is the housekeeper's
      const visitCat = serviceId ? core.getService(serviceId).category : 'cleaning';
      const cleanerFlowers = acc.role === 'cleaning' && visitCat === 'flowers' && providerServices(provider).includes('cleaning');
      if (!cleanerFlowers && (visitCat !== acc.role || !providerServices(provider).includes(visitCat))) {
        return res.status(403).json({ error: { et: 'Saad lisada ainult oma teenuse visiite', en: 'You can only add visits for your own service.', ru: 'Вы можете добавлять визиты только по своей услуге.', es: 'Solo puedes añadir visitas de tu propio servicio.' } });
      }
      const markCompleted = b.completed === true;

      if (!markCompleted && start < new Date()) return res.status(400).json({ error: { et: 'See aeg on juba möödas. Möödunud visiidi saad lisada märkega „tehtud“.', en: 'That time has already passed. You can add a past visit as completed.', ru: 'Это время уже прошло. Прошедший визит можно добавить с отметкой «Сделано».', es: 'Esa hora ya ha pasado. Puedes añadir una visita pasada marcada como «hecha».' } });
      if (markCompleted && start > new Date()) return res.status(400).json({ error: { et: 'Tehtud visiit ei saa olla tulevikus. Vali möödunud aeg.', en: 'A completed visit cannot be in the future. Pick a past time.', ru: 'Выполненный визит не может быть в будущем. Выберите прошедшее время.', es: 'Una visita hecha no puede ser futura. Elige una hora pasada.' } });

      if (!markCompleted) {
        if (core.isDateAway(order.awayPeriods, b.date) && !b.force) return res.status(409).json({ error: { et: 'Klient on sel päeval eemal. Vali teine päev või salvesta siiski.', en: 'The client is away that day. Pick another day or save anyway.', ru: 'Клиент в этот день в отъезде. Выберите другой день или всё равно сохраните.', es: 'El cliente está fuera ese día. Elige otro día o guarda de todos modos.' }, code: 'AWAY', conflicts: [] });
        const conflicts = await slotConflicts(provider, ref.id, start, end);
        if (conflicts.length && !b.force) return res.status(409).json({ error: conflictError(conflicts), code: 'CONFLICT', conflicts });
      }

      const price = core.placedPrice(order, { serviceId }, str(b.price, 60), acc.role);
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

      res.status(200).json({ success: true, booking: serializeBooking(booking.id, booking, core.countryOf(provider)) });
    },

    'POST /api/haldus/visits/reschedule': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessBooking(provider, b.bookingId);
      if (!acc) return res.status(404).json({ error: ERR.visit });
      const { ref, booking, order } = acc;

      let start;
      try { start = new Date(tallinnLocalDateTimeToISOString(b.date, b.time, core.homeZone(order))); } catch { return res.status(400).json({ error: ERR.badTime }); }
      const extras = await extrasWith(ref, booking, core.homeZone(order));
      const result = await rescheduleVisit({ provider, ref, booking, order, start, durationMin: b.durationMin, note: b.note, force: b.force, notify: b.notify !== false, extras });
      if (result.error) return res.status(result.status).json(result);
      res.status(200).json({ success: true, booking: serializeBooking(ref.id, result.updated, core.countryOf(provider)) });
    },

    'POST /api/haldus/visits/cancel': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessBooking(provider, b.bookingId);
      if (!acc) return res.status(404).json({ error: ERR.visit });
      const { ref, booking, order } = acc;
      if (!['scheduled', 'confirmed'].includes(booking.status)) return res.status(400).json({ error: { et: 'See visiit on juba tehtud või tühistatud', en: 'This visit is already done or cancelled.', ru: 'Этот визит уже выполнен или отменён.', es: 'Esta visita ya está hecha o cancelada.' } });

      const reason = str(b.reason, 300);
      await cancelVisit({ ref, booking, order, provider, role: acc.role, reason });
      if (b.notify !== false) await sendVisitNotification('cancelled', { order, booking, provider, reason });
      res.status(200).json({ success: true });
    },

    'POST /api/haldus/visits/complete': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const acc = await accessBooking(provider, b.bookingId);
      if (!acc) return res.status(404).json({ error: ERR.visit });
      const { ref, booking, order } = acc;
      if (booking.status === 'completed') return res.status(200).json({ success: true });
      if (booking.status === 'cancelled') return res.status(400).json({ error: { et: 'Tühistatud visiiti ei saa tehtuks märkida', en: 'A cancelled visit cannot be marked done.', ru: 'Отменённый визит нельзя отметить как выполненный.', es: 'Una visita cancelada no se puede marcar como hecha.' } });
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
          await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, say: (L) => core.pick({ et: 'Tehtud.', en: 'Done.', ru: 'Сделано.', es: 'Hecho.' }, L), homeLang: langOf(order), deskLang: langOf(provider) });
          if (reqDoc.exists && b.notify !== false) {
            await notifyRequest(order, reqDoc.data(), requestCompletedEmail({ order, request: reqDoc.data(), requestId: reqRef.id, providerName: provider.name, note: clientNote, lang: langOf(order) }), { replyTo: PORTAL_REPLY_TO });
          }
        } catch (e) { console.error('request completed notice failed', e); }
      }
      res.status(200).json({ success: true });
    },

    'POST /api/haldus/visits/:id/done': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.', es: 'Vuelve a iniciar sesión.' } });
      const note = req.body && req.body.note != null ? str(req.body.note, 500) : null;
      const result = await markVisitDone({ provider, visitId: req.visitId, note: note || null });
      res.status(result.status).json(result.body);
    },

    'POST /api/haldus/visits/missed': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.', es: 'Vuelve a iniciar sesión.' } });
      const result = await markNoEntry({ provider, bookingId: req.body?.bookingId, note: str(req.body?.note, 500) });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.status(result.status).json(result.body);
    },

    'POST /api/haldus/away': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.', es: 'Vuelve a iniciar sesión.' } });
      const result = await applyProviderAway({ provider, input: req.body || {} });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.status(result.status).json(result.body);
    },

    'POST /api/haldus/away/remove': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: { et: 'Sisene uuesti.', en: 'Sign in again.', ru: 'Войдите ещё раз.', es: 'Vuelve a iniciar sesión.' } });
      const periodId = String(req.body?.periodId || '').trim();
      if (!periodId) return res.status(400).json({ error: { et: 'Perioodi ei leitud.', en: 'Period not found.', ru: 'Период не найден.', es: 'No se ha encontrado la ausencia.' } });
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
      if (resToggle.error) return res.status(400).json({ error: { et: 'Vigased andmed', en: 'The data is not valid.', ru: 'Неверные данные.', es: 'Los datos no son válidos.' } });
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
      if (!acc) return res.status(404).json({ error: ERR.visit });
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
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: WISH_ERR.gone });
      if (!['requested'].includes(reqDoc.data().status)) return res.status(400).json({ error: WISH_ERR.answered });
      const acc = await accessOrder(provider, reqDoc.data().orderId);
      if (!acc) return res.status(404).json({ error: WISH_ERR.noHome });
      const { order } = acc;

      let start;
      try { start = new Date(tallinnLocalDateTimeToISOString(b.date, b.time, core.homeZone(order))); } catch { return res.status(400).json({ error: WISH_ERR.badTime }); }
      if (start < new Date()) return res.status(400).json({ error: WISH_ERR.past });

      const claim = await claimRequest(reqRef);
      if (claim.state !== 'ok') return res.status(claim.state === 'busy' ? 409 : 400).json({ error: claim.state === 'busy' ? WISH_ERR.busy : WISH_ERR.answered });
      let result;
      try {
        result = await placeRequest({
          provider, order, reqRef, request: claim.request, start, durationMin: b.durationMin,
          price: core.placedPrice(order, claim.request, str(b.price, 60), acc.role),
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
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: WISH_ERR.gone });
      const request = reqDoc.data();
      if (request.status !== 'requested') return res.status(400).json({ error: WISH_ERR.answered });
      if (requestKind(request) !== 'visit') return res.status(400).json({ error: core.pick({ et: 'Sellele soovile saab vastata kirjalikult.', en: 'This request is answered in writing.', ru: 'На эту заявку отвечают письменно.', es: 'A esta solicitud se responde por escrito.' }, lang) });
      const acc = await accessOrder(provider, request.orderId);
      if (!acc) return res.status(404).json({ error: WISH_ERR.noHome });
      const { order } = acc;

      const zone = core.homeZone(order);
      const clean = core.sanitizeProposal(b, todayTallinnStr(0, zone));
      if (clean.error) return res.status(400).json({ error: core.pick(clean.error, lang) });
      const start = new Date(tallinnLocalDateTimeToISOString(clean.proposal.date, clean.proposal.time, zone));
      if (!(start > new Date())) return res.status(400).json({ error: WISH_ERR.past });

      // Same conflict check as confirm, so the offer is a time the visit can really take
      const window = await requestSlot({ provider, request, start, durationMin: clean.proposal.durationMin });
      if (window.error) return res.status(window.status).json({ error: window.error });
      if (window.conflicts.length && !clean.proposal.force) return res.status(409).json({ error: conflictError(window.conflicts), code: 'CONFLICT', conflicts: window.conflicts });

      const claim = await claimRequest(reqRef);
      if (claim.state !== 'ok') return res.status(claim.state === 'busy' ? 409 : 400).json({ error: claim.state === 'busy' ? WISH_ERR.busy : WISH_ERR.answered });
      const message = str(b.message, 300);
      const homeLang = langOf(order);
      await releaseRequest(reqRef, {
        proposal: { ...clean.proposal, price: core.placedPrice(order, request, clean.proposal.price, acc.role) || '', startAt: start.toISOString(), at: new Date().toISOString() },
        ...(message ? { providerMessage: message } : {}), updatedAt: FieldValue.serverTimestamp(),
      });
      const offer = (L) => `${core.pick({ et: 'Pakun uut aega', en: 'I suggest a new time', ru: 'Предлагаю новое время', es: 'Propongo otra hora' }, L)}: ${inSentence(formatWhen(start, L, zone), L)}, ${formatTime(start, zone, core.homeCountry(order))}${message ? `\n${message}` : ''}`;
      try { await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, say: offer, homeLang, deskLang: langOf(provider) }); } catch (e) { console.error('propose thread note failed', e); }
      // Marko 23.11.2026: the same recipients as for a written reply, no new ones
      await notifyRequest(order, request, requestMessageEmail({ toSide: 'client', order, request, requestId: reqRef.id, fromName: provider.name, text: offer(homeLang), lang: homeLang }), { replyTo: PORTAL_REPLY_TO });
      const fresh = await reqRef.get();
      res.status(200).json({ success: true, request: serializeRequest(reqRef.id, fresh.data(), { forDesk: true, country: core.countryOf(provider) }) });
    },

    /** The provider writes on a request without closing it — a clarifying question, an update. Client is notified. */
    'POST /api/haldus/requests/message': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: WISH_ERR.gone });
      if (reqDoc.data().status === 'cancelled') return res.status(400).json({ error: WISH_ERR.cancelled });
      const text = str(b.text, 1500);
      if (text.length < 2) return res.status(400).json({ error: WISH_ERR.noMessage });
      const acc = await accessOrder(provider, reqDoc.data().orderId);
      if (!acc) return res.status(404).json({ error: WISH_ERR.noHome });
      await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, text });
      // A written reply answers a question. A visit stays open so the time can still be confirmed.
      if (reqDoc.data().status === 'requested' && requestKind(reqDoc.data()) !== 'visit') {
        await reqRef.update({ status: 'answered', providerMessage: text.slice(0, 300), answeredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      }
      await notifyRequest(acc.order, reqDoc.data(), requestMessageEmail({ toSide: 'client', order: acc.order, request: reqDoc.data(), requestId: reqRef.id, fromName: provider.name, text, lang: langOf(acc.order) }), { replyTo: PORTAL_REPLY_TO });
      const fresh = await reqRef.get();
      res.status(200).json({ success: true, request: serializeRequest(reqRef.id, fresh.data(), { forDesk: true, country: core.countryOf(provider) }) });
    },

    /** Answer in writing — questions, or anything that needs no visit. Closes the request as 'answered'. */
    'POST /api/haldus/requests/reply': async (req, res) => {
      const provider = await authenticateProvider(req);
      if (!provider) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const reqRef = db.collection('serviceRequests').doc(docId(b.requestId));
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: WISH_ERR.gone });
      const request = reqDoc.data();
      if (request.status !== 'requested') return res.status(400).json({ error: WISH_ERR.answered });
      const message = str(b.message, 1500);
      if (message.length < 2) return res.status(400).json({ error: WISH_ERR.noReply });
      const acc = await accessOrder(provider, request.orderId);
      if (!acc) return res.status(404).json({ error: WISH_ERR.noHome });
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
      if (!reqDoc.exists || reqDoc.data().providerId !== provider.id) return res.status(404).json({ error: WISH_ERR.gone });
      const request = reqDoc.data();
      if (request.status !== 'requested') return res.status(400).json({ error: WISH_ERR.answered });
      const acc = await accessOrder(provider, request.orderId);
      if (!acc) return res.status(404).json({ error: WISH_ERR.noHome });
      const message = str(b.message, 600);
      const kind = requestKind(request);
      // An issue that is not covered is "reviewed", a visit slot that does not fit needs a new time
      const fallback = (L) => core.pick(kind === 'issue'
        ? { et: 'Kui soovid, tellime töö tasulisena.', en: 'If you wish, we can arrange it as paid work.', ru: 'Если хотите, выполним эту работу платно.', es: 'Si quieres, lo hacemos como trabajo de pago.' }
        : { et: 'Soovitud aeg ei sobi. Paku palun uut aega.', en: 'This time does not suit. Please suggest another.', ru: 'Это время не подходит. Предложите, пожалуйста, другое.', es: 'Esa hora no me viene bien. Propón otra, por favor.' }, L, core.homeCountry(acc.order));
      const claim = await claimRequest(reqRef);
      if (claim.state !== 'ok') return res.status(claim.state === 'busy' ? 409 : 400).json({ error: claim.state === 'busy' ? WISH_ERR.busy : WISH_ERR.answered });
      await releaseRequest(reqRef, { status: 'declined', outcome: kind === 'issue' ? 'not_covered' : 'new_time', providerMessage: message.slice(0, 300), proposal: FieldValue.delete(), declinedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      try { await appendRequestMessage(reqRef, { by: 'provider', name: provider.name, ...(message ? { text: message } : { say: fallback, homeLang: langOf(acc.order), deskLang: langOf(provider) }) }); } catch (e) { console.error('decline thread note failed', e); }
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
    const today = todayTallinnStr(0, core.homeZone(order));
    const tm = termsFor(order, category);
    const includedText = core.pick(core.INCLUDED_LABEL, L);
    const locale = countryLocale(core.pick({ et: 'et-EE', en: 'en-GB', ru: 'ru-RU', es: 'es-ES' }, L), core.homeCountry(order));
    const fmt = (d) => {
      const date = core.parseDateStr(d);
      if (!date) return d;
      return date.toLocaleDateString(locale, { timeZone: 'Europe/Tallinn', day: 'numeric', month: 'long', year: 'numeric' });
    };
    // A free-text message ("something else", a note to the housekeeper) has no price line at all
    if (svc && (svc.id === 'other' || svc.id === 'cleaning-note')) return { text: '', included: false };
    // A quote-first question (extra works from the builder) shows its hint, not "free"
    if (svc && svc.pricing === 'quote') return { text: core.pick(svc.priceHint, L, core.homeCountry(order)) || '', included: false };
    if (svc && (svc.kind || 'visit') === 'question') {
      return { text: core.pick({ et: 'Tasuta', en: 'Free', ru: 'Бесплатно', es: 'Gratis' }, L), included: true };
    }
    const covered = termsCover(tm, svc);
    if (covered && (!tm.until || tm.until >= today)) {
      // Warranty is not "included in the price" — it is the builder's obligation, until the warranty ends
      if (tm.quota) return { text: tm.quota, included: true, until: tm.until, quota: tm.quota, after: tm.after };
      const head = category === 'warranty'
        ? core.pick({ et: 'Garantii korras', en: 'Under warranty', ru: 'По гарантии', es: 'En garantía' }, L)
        : includedText;
      const untilSep = core.pick({ et: ' kuni ', en: ' until ', ru: ' до ', es: ' hasta el ' }, L);
      return { text: head + (tm.until ? untilSep + fmt(tm.until) : ''), included: true, until: tm.until, quota: tm.quota, after: tm.after };
    }
    // The cleaner's "Hinnas sees" tick goes before an expired term's after-price: the quote and the desk already count it there
    const cleanerIncluded = svc ? core.cleanerIncludedLabel(order, availability, svc.id, L) : null;
    if (cleanerIncluded) return cleanerIncluded;
    if (covered && tm.until && tm.until < today) {
      const billedSep = core.pick({ et: ' · arve ', en: ' · billed by ', ru: ' · счёт от ', es: ' · factura de ' }, L);
      return { text: (tm.after || core.pick(svc?.priceHint, L, core.homeCountry(order)) || '') + (tm.billedBy ? billedSep + tm.billedBy : ''), included: false, expired: tm.until };
    }
    // Her own typed price counts in a home she brought
    const customPrice = svc ? core.cleanerPriceFor(order, availability, svc.id) : '';
    if (customPrice) return { text: customPrice, included: false };
    if (!showPrices) return { text: '', included: false };
    // Not covered by this home's deal: show the guide price only.
    const hint = core.pick(svc?.priceHint, L, core.homeCountry(order)) || tm?.after || '';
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
    const today = todayTallinnStr(0, core.homeZone(order));
    const country = core.homeCountry(order);
    const homeType = core.HOME_TYPES.includes(order.homeProfile?.homeType) ? order.homeProfile.homeType : null;
    const items = (Array.isArray(order.maintenance) ? order.maintenance : []).map((it) => {
      const svc = it.serviceId ? core.getService(it.serviceId) : null;
      return {
        id: it.id, catalogId: it.catalogId || null, name: core.maintenanceName(it, lang, country), intervalMonths: it.intervalMonths,
        lastDoneAt: it.lastDoneAt || null, lastDoneBy: it.lastDoneBy || null, nextDueAt: it.nextDueAt, state: core.maintenanceState(it, today), note: it.note || '',
        doneBy: it.doneBy === 'provider' && provider ? 'provider' : 'home',
        serviceId: svc ? svc.id : null, serviceName: svc ? core.pick(svc.name, lang, country) : null,
        orderable: !!(svc && routes && routes[svc.category]),
        hint: it.catalogId ? (core.pick(core.MAINTENANCE_CATALOGUE.find((m) => m.id === it.catalogId)?.hint, lang, country) || '') : '',
        // Who this lands on: the housekeeper as part of her service, the partner who'd be ordered, or the household
        doer: it.doneBy === 'provider' && provider ? 'provider' : (svc && partners?.[svc.category]) ? 'partner' : 'home',
        doerName: it.doneBy === 'provider' && provider ? provider.name : (svc && partners?.[svc.category]?.name) || null,
        doerCategory: it.doneBy === 'provider' && provider ? 'cleaning' : (svc && partners?.[svc.category]) ? svc.category : null,
      };
    }).sort((a, b) => (a.nextDueAt < b.nextDueAt ? -1 : 1));
    const have = new Set(items.map((i) => i.catalogId).filter(Boolean));
    const suggestions = core.maintenanceCatalogueFor(country)
      .filter((m) => !have.has(m.id) && (!homeType || m.homeTypes.includes(homeType)))
      .map((m) => ({ id: m.id, name: core.pick(m.name, lang, country), hint: core.pick(m.hint, lang, country), intervalMonths: m.intervalMonths, houseOnly: !m.homeTypes.includes('apartment'), byProvider: !!m.byProvider }));
    return {
      homeType, items, suggestions, intervals: core.MAINTENANCE_INTERVALS, today,
      remindersEnabled: order.maintenanceReminders !== false,
      // The housekeeper can own items: she gets the reminder, the household gets told when it is done
      provider: provider ? { name: provider.name } : null,
    };
  }

  /** Maintenance for the provider's desk: flat, with state. nameEn follows the desk language toggle. */
  function serializeMaintenanceForProvider(order) {
    const today = todayTallinnStr(0, core.homeZone(order));
    return (Array.isArray(order.maintenance) ? order.maintenance : []).map((it) => ({
      id: it.id, catalogId: it.catalogId || null, name: core.maintenanceName(it, 'et'), nameEn: core.maintenanceName(it, 'en', core.homeCountry(order)), intervalMonths: it.intervalMonths,
      lastDoneAt: it.lastDoneAt || null, lastDoneBy: it.lastDoneBy || null, nextDueAt: it.nextDueAt, state: core.maintenanceState(it, today),
      doneBy: it.doneBy === 'provider' ? 'provider' : 'home', note: it.note || '',
    })).sort((a, b) => (a.nextDueAt < b.nextDueAt ? -1 : 1));
  }

  /**
   * One place for every change to a home's upkeep list, from either side.
   * body: { action: 'add'|'done'|'update'|'remove', itemId?, catalogId?, name?, intervalMonths?, lastDoneAt?, date?, note?, doneBy? }
   * Returns { items, done } or { error, status }. `done` is the completed item when action === 'done'.
   * Its own errors are { et, en, ru }: the desk and the resident app each show the one in their reader's language.
   */
  function applyMaintenanceAction(order, b, { by }) {
    const today = todayTallinnStr(0, core.homeZone(order));
    const items = Array.isArray(order.maintenance) ? [...order.maintenance] : [];
    const idx = items.findIndex((it) => it.id === String(b.itemId || ''));
    const canAssignProvider = !!order.providerId;
    if (b.action === 'add') {
      if (items.length >= core.MAX_MAINTENANCE_ITEMS) return { error: { et: `Nimekirjas võib olla kuni ${core.MAX_MAINTENANCE_ITEMS} tööd`, en: `The list can hold up to ${core.MAX_MAINTENANCE_ITEMS} jobs`, ru: `В списке может быть не больше ${core.MAX_MAINTENANCE_ITEMS} работ`, es: `La lista puede tener como máximo ${core.MAX_MAINTENANCE_ITEMS} tareas` }, status: 400 };
      if (b.catalogId && items.some((it) => it.catalogId === b.catalogId)) return { error: { et: 'See töö on juba nimekirjas', en: 'This job is already on the list', ru: 'Эта работа уже в списке', es: 'Esta tarea ya está en la lista' }, status: 400 };
      // The provider adds what she does herself; the household adds its own unless it says otherwise
      const doneBy = by === 'provider' ? (b.doneBy === 'home' ? 'home' : 'provider') : (b.doneBy === 'provider' && canAssignProvider ? 'provider' : 'home');
      const r = core.sanitizeMaintenanceItem({ ...b, doneBy }, today);
      if (r.error) return { error: r.error, status: 400 };
      items.push(r.item);
      return { items };
    }
    if (idx < 0) return { error: { et: 'Tööd ei leitud', en: 'Job not found', ru: 'Работа не найдена', es: 'No se ha encontrado la tarea' }, status: 404 };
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
        if (!core.MAINTENANCE_INTERVALS.includes(interval)) return { error: { et: 'Vali, kui tihti töö tuleb teha', en: 'Choose how often the job repeats', ru: 'Выберите, как часто делать эту работу', es: 'Elige cada cuánto hay que hacer la tarea' }, status: 400 };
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
    const name = core.maintenanceName(item, lang, core.homeCountry(order));
    const when = core.parseDateStr(item.lastDoneAt);
    const next = core.parseDateStr(item.nextDueAt);
    const locale = core.pick({ et: 'et-EE', en: 'en-GB', ru: 'ru-RU', es: 'es-ES' }, lang);
    const nextLabel = next.toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const who = escapeHtml(provider.name);
    const safeName = escapeHtml(name);
    const safeWhen = escapeHtml(formatWhen(when, lang));
    return {
      subject: core.pick({ et: `SUKODA | Tehtud: ${name}`, en: `SUKODA | Done: ${name}`, ru: `SUKODA | Сделано: ${name}`, es: `SUKODA | Hecho: ${name}` }, lang),
      html: wrap(
        H2(core.pick({ et: 'Tehtud', en: 'Done', ru: 'Сделано', es: 'Hecho' }, lang))
        + P(core.pick({
          et: `${who} tegi ära: <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}.`,
          en: `${who} marked as done: <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}.`,
          ru: `Выполнено (${who}): <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}`,
          es: `${who} ha completado <strong style="color:#141312;font-weight:normal;">${safeName}</strong> · ${safeWhen}.`,
        }, lang))
        + P(core.pick({
          et: `Järgmine kord on umbes ${escapeHtml(nextLabel)}. Sinul pole vaja midagi teha.`,
          en: `The next one is due around ${escapeHtml(nextLabel)}. You do not need to do anything.`,
          ru: `Вам ничего делать не нужно. Следующий раз: ${escapeHtml(nextLabel)}`,
          es: `La próxima vez será hacia ${escapeHtml(nextLabel)}. No tienes que hacer nada.`,
        }, lang))
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение', es: 'Abrir la app' }, lang)}</a></div>`,
        lang,
      ),
    };
  }

  function mailLang(lang) {
    return lang === 'en' ? 'en' : 'et';
  }

  /** Plain lines for the request mail: the new due date, never the one just passed. No access codes. */
  function rhythmPlain(items, lang, country) {
    const L = core.langOf(lang);
    const nextWord = core.pick({ et: 'järgmine kord', en: 'next due', ru: 'следующий раз', es: 'próxima vez:' }, L);
    return (items || []).map((it) => {
      const name = core.maintenanceName(it, L, country);
      const due = it.nextDueAt ? core.parseDateStr(it.nextDueAt) : null;
      const when = due ? inSentence(formatWhen(due, L), L) : '';
      return when ? `${name} — ${nextWord} ${when}` : name;
    }).filter(Boolean).join('\n');
  }

  /** HTML lines for the visit-done mail. Same dates as rhythmPlain. */
  function rhythmMovedLines(items, lang, country) {
    const L = core.langOf(lang);
    const nextWord = core.pick({ et: 'järgmine kord', en: 'next due', ru: 'следующий раз', es: 'próxima vez:' }, L);
    return (items || []).map((it) => {
      const name = escapeHtml(core.maintenanceName(it, L, country));
      const due = it.nextDueAt ? core.parseDateStr(it.nextDueAt) : null;
      const when = due ? `${nextWord} ${escapeHtml(inSentence(formatWhen(due, L), L))}` : '';
      return `<p style="margin:0 0 8px 0;color:#141312;font-size:16px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-weight: 400;">${name}${when ? ` <span style="color:#5F5A54;font-size:13px;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">· ${when}</span>` : ''}</p>`;
    }).join('');
  }

  /** Resident notice when a visit is marked done and it was not tied to a request. Same recipients as other visit mail. */
  function visitDoneEmail({ order, provider, note, items, lang }) {
    const L = core.langOf(lang);
    const country = core.homeCountry(order);
    const copy = {
      et: {
        subject: 'SUKODA | Tehtud',
        intro: (who) => (who ? `${who} käis sinu kodus ja töö on tehtud.` : 'Visiit on tehtud.'),
        moved: 'Nende tööde järgmine kord on hoolduses kirjas. Sinul pole vaja midagi teha.',
      },
      en: {
        subject: 'SUKODA | Done',
        intro: (who) => (who ? `${who} visited your home and the work is done.` : 'The visit is done.'),
        moved: 'The next dates for these jobs are set. You do not need to do anything.',
      },
      ru: {
        subject: 'SUKODA | Сделано',
        intro: (who) => (who ? `Визит выполнен (${who}).` : 'Визит выполнен.'),
        moved: 'Следующие даты этих работ уже записаны. Вам ничего делать не нужно.',
      },
      es: {
        subject: 'SUKODA | Hecho',
        intro: (who) => (who ? `${who} ha estado en tu casa y el trabajo está hecho.` : 'La visita se ha completado.'),
        moved: 'Las próximas fechas de estas tareas ya están apuntadas en Mantenimiento. No tienes que hacer nada.',
      },
    }[L];
    const tt = t(L, country);
    const list = (items || []).length
      ? `<div style="background:#FFFFFF;padding:20px 28px;margin-bottom:20px;border: 1px solid #E6E0D8;border-radius: 20px;">${rhythmMovedLines(items, L, country)}</div>`
        + P(countryWords(copy.moved, L, country))
      : '';
    const html = wrap(
      H2(tt.completedTitle)
      + P(`${tt.hello(escapeHtml(firstName(primaryName(order))))} ${escapeHtml(countryWords(copy.intro(provider?.name || ''), L, country, [provider?.name]))}`)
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
    const country = core.countryOf(provider);
    const rows = entries.map(({ order, item }) => `<div style="padding:14px 0;border-top:1px solid #E6E0D8;">
        <p style="margin:0 0 2px 0;color:#141312;font-size:16px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-weight: 400;">${escapeHtml(core.maintenanceName(item, lang, country))} <span style="color:#5F5A54;font-size:13px;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">· ${escapeHtml(formatWhen(core.parseDateStr(item.nextDueAt), lang))}</span></p>
        <p style="margin:0;color:#5F5A54;font-size:13px;">${escapeHtml(primaryName(order) || '')} · ${escapeHtml(primaryAddress(order) || '')}</p>
      </div>`).join('');
    const n = entries.length;
    const one = n === 1 ? `${core.maintenanceName(entries[0].item, lang, country)} · ${primaryName(entries[0].order)}` : '';
    const deskTitle = core.pick({ et: 'Hooldustööd sinu klientide kodudes', en: 'Upkeep at your clients’ homes', ru: 'Уход за домом у ваших клиентов', es: 'Mantenimiento en las casas de tus clientes' }, lang);
    // The push has no list: one job is named, more are counted
    const deskBody = one || core.pick({
      et: `${n} töö tähtaeg saabub kahe nädala jooksul. Ava töölaud ja vaata, mis tööd need on.`,
      en: `${n} jobs are due within two weeks. Open the desk to see which.`,
      ru: `Работ со сроком в ближайшие две недели: ${n}. Откройте рабочий стол, чтобы их увидеть.`,
      es: `En las próximas dos semanas tienes ${n} tareas por hacer. Abre tu agenda para verlas.`,
    }, lang);
    return {
      subject: core.pick({
        et: `SUKODA | Hooldustööd: ${n === 1 ? one : `${n} tööd klientide kodudes`}`,
        en: `SUKODA | Upkeep: ${n === 1 ? one : `${n} jobs at your clients’ homes`}`,
        ru: `SUKODA | Уход за домом: ${n === 1 ? one : `${n} ${core.ruPlural(n, 'работа', 'работы', 'работ')} у ваших клиентов`}`,
        es: `SUKODA | Mantenimiento: ${n === 1 ? one : `${n} tareas en las casas de tus clientes`}`,
      }, lang),
      push: push.message({ type: 'rhythm_due', lang, title: deskTitle, body: deskBody, url: `${HALDUS_URL}?tab=customers`, audience: 'provider' }),
      html: wrap(
        H2(core.pick({ et: 'Hooldustööd sinu klientide kodudes', en: 'Upkeep at your clients’ homes', ru: 'Уход за домом у ваших клиентов', es: 'Mantenimiento en las casas de tus clientes' }, lang))
        + P(core.pick({
          et: `Tere, ${escapeHtml(greetName(provider))}. Need tööd on sinu teha ja tähtaeg saabub kahe nädala jooksul. Kui töö on tehtud, märgi see töölaual tehtuks. Klient saab selle kohta lühikese teate.`,
          en: `Hello, ${escapeHtml(greetName(provider))}. The upkeep below is yours to do in the next two weeks. When a job is done, mark it done on the desk. The client gets a short message.`,
          ru: `Здравствуйте, ${escapeHtml(greetName(provider))}. Эти работы за вами, срок — ближайшие две недели. Когда работа сделана, отметьте её на рабочем столе. Клиент получит короткое уведомление.`,
          es: `Hola, ${escapeHtml(greetName(provider))}. Estas tareas te tocan a ti en las próximas dos semanas. Cuando termines una, márcala como hecha en tu agenda. El cliente recibirá un aviso breve.`,
        }, lang))
        + `<div style="background:#FFFFFF;padding:8px 28px 12px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</div>`
        + `<div style="margin:32px 0;"><a href="${HALDUS_URL}?tab=customers" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava töölaud', en: 'Open the desk', ru: 'Открыть рабочий стол', es: 'Abrir agenda' }, lang)}</a></div>`
        + P(core.pick({ et: 'Iga töö kohta saadame ühe meeldetuletuse.', en: 'You get one reminder per job.', ru: 'По каждой работе приходит одно напоминание.', es: 'Te enviamos un solo recordatorio por cada tarea.' }, lang), 'font-size:12px;'),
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
      ru: `SUKODA | Вам передан дом — ${address || name}`,
      es: `SUKODA | La casa es tuya — ${address || name}`,
    }, L);
    const body = core.pick({
      et: `${escapeHtml(name)} andis kodu${address ? ` ${escapeHtml(address)}` : ''} sulle üle. Ava rakendus ja sisene oma e-posti aadressiga. Hooldus ja visiidid on alles.`,
      en: `${escapeHtml(name)} handed the home${address ? ` at ${escapeHtml(address)}` : ''} over to you. Open the app and sign in with your e-mail address. The upkeep list and the visits are kept.`,
      ru: `Вам передан дом${address ? ` ${escapeHtml(address)}` : ''}. Прежний владелец: ${escapeHtml(name)}. Откройте приложение и войдите по своей эл. почте. Уход за домом и визиты сохранены.`,
      es: `${escapeHtml(name)} te ha traspasado la casa${address ? ` en ${escapeHtml(address)}` : ''}. Abre la app y entra con tu correo electrónico. El mantenimiento de la casa y las visitas se conservan.`,
    }, L);
    const button = core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение', es: 'Abrir la app' }, L);
    return {
      subject,
      html: wrap(
        H2(escapeHtml(core.pick({ et: 'Kodu on sinu', en: 'The home is yours', ru: 'Вам передан дом', es: 'La casa es tuya' }, L)))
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

  /** The home's wishes and its noted interest in services: both carry the family's name and address */
  async function deleteHomeRequests(orderId) {
    const [wishes, interests] = await Promise.all(['serviceRequests', 'serviceInterests'].map((c) => db.collection(c).where('orderId', '==', orderId).get()));
    let batch = db.batch();
    let n = 0;
    for (const d of [...wishes.docs, ...interests.docs]) {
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
    const country = core.homeCountry(order);
    const rows = items.map((it) => {
      const name = core.maintenanceName(it, lang, country);
      const due = core.parseDateStr(it.nextDueAt);
      const cat = it.catalogId ? core.MAINTENANCE_CATALOGUE.find((m) => m.id === it.catalogId) : null;
      const hint = cat ? core.pick(cat.hint, lang, country) : (it.note || '');
      return `<div style="padding:16px 0;border-top:1px solid #E6E0D8;">
        <p style="margin:0 0 4px 0;color:#141312;font-size:16px;font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;font-weight: 400;">${escapeHtml(name)} <span style="color:#5F5A54;font-size:13px;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">· ${escapeHtml(formatWhen(due, lang))}</span></p>
        ${hint ? `<p style="margin:0;color:#5F5A54;font-size:13px;line-height:1.6;">${escapeHtml(hint)}</p>` : ''}
      </div>`;
    }).join('');
    const n = items.length;
    const one = core.maintenanceName(items[0], lang, country);
    const rhythmTitle = core.pick({ et: 'Kodu hooldus', en: 'Home upkeep', ru: 'Уход за домом', es: 'Mantenimiento' }, lang);
    const rhythmBody = n === 1 ? one : core.pick({ et: `${n} tööd kahe nädala jooksul`, en: `${n} jobs in the next two weeks`, ru: `${n} ${core.ruPlural(n, 'работа', 'работы', 'работ')} в ближайшие две недели`, es: `${n} tareas en las próximas dos semanas` }, lang);
    return {
      subject: core.pick({
        et: `SUKODA | Kodu hooldus: ${n === 1 ? one : `${n} tööd kahe nädala jooksul`}`,
        en: `SUKODA | Home upkeep: ${n === 1 ? one : `${n} jobs in the next two weeks`}`,
        ru: `SUKODA | Уход за домом: ${n === 1 ? one : `${n} ${core.ruPlural(n, 'работа', 'работы', 'работ')} в ближайшие две недели`}`,
        es: `SUKODA | Mantenimiento: ${n === 1 ? one : `${n} tareas en las próximas dos semanas`}`,
      }, lang),
      push: push.message({ type: 'rhythm_due', lang, title: rhythmTitle, body: rhythmBody, url: PORTAL_URL }),
      html: wrap(
        H2(core.pick({ et: 'Kodu hooldus', en: 'Home upkeep', ru: 'Уход за домом', es: 'Mantenimiento' }, lang))
        + P(core.pick({
          et: `${escapeHtml(primaryAddress(order) || 'Sinu kodu')}: need tööd tuleks teha järgmise kahe nädala jooksul. Tee ise ja märgi rakenduses tehtuks või telli töö rakenduse kaudu.`,
          en: `${escapeHtml(primaryAddress(order) || 'Your home')}: the upkeep below is due within the next two weeks. Do it yourself and tick it off in the app, or book it in the app.`,
          ru: `${escapeHtml(primaryAddress(order) || 'Ваш дом')}: эти работы нужно сделать в ближайшие две недели. Сделайте сами и отметьте в приложении или закажите работу в приложении.`,
          es: `${escapeHtml(primaryAddress(order) || 'Tu casa')}: conviene hacer estas tareas en las próximas dos semanas. Puedes hacerlas tú y marcarlas como hechas en la app, o solicitarlas en la app.`,
        }, lang, country, [escapeHtml(primaryAddress(order))]))
        + `<div style="background:#FFFFFF;padding:8px 28px 12px;margin-bottom:28px;border: 1px solid #E6E0D8;border-radius: 20px;">${rows}</div>`
        + `<div style="margin:32px 0;"><a href="${PORTAL_URL}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">${core.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение', es: 'Abrir la app' }, lang)}</a></div>`
        + P(core.pick({
          et: 'Iga töö kohta saadame ühe meeldetuletuse. Rakenduses saad sagedust muuta või töö nimekirjast eemaldada.',
          en: 'You get one reminder per job. Change how often it repeats or remove the job in the app.',
          ru: 'По каждой работе приходит одно напоминание. В приложении можно изменить частоту или удалить работу из списка.',
          es: 'Te enviamos un solo recordatorio por cada tarea. En la app puedes cambiar la frecuencia o quitar la tarea de la lista.',
        }, lang), 'font-size:12px;'),
        lang,
      ),
    };
  }

  /**
   * Daily: households with anything due within 14 days get one e-mail listing all of it.
   * Idempotent per item via remindedFor === nextDueAt; ticking an item off resets it.
   * `hourly`: the US homes and desks whose own Monday 08:00 it is; without it everyone else (core.upkeepTurn).
   */
  async function sendMaintenanceReminders({ hourly = false, nowMs = Date.now() } = {}) {
    const cutoff = todayTallinnStr(14);
    const snap = await db.collection('orders').where('maintenanceNextDue', '<=', cutoff).get();
    let sent = 0;
    const byProvider = new Map(); // providerId → [{ order, item, ref }]
    for (const doc of snap.docs) {
      const order = { ...doc.data(), id: doc.id };
      if (!['paid', 'cancelling'].includes(order.status)) continue;
      const items = Array.isArray(order.maintenance) ? order.maintenance : [];
      const due = items.filter((it) => it.nextDueAt <= cutoff && it.remindedFor !== it.nextDueAt);
      if (!due.length) continue;
      // Items the housekeeper owns go to her, in one mail across all her homes — the household hears when it is done
      const forProvider = order.providerId ? due.filter((it) => it.doneBy === 'provider') : [];
      const homesTurn = core.upkeepTurn({ country: core.homeCountry(order), zone: core.homeZone(order), hourly, nowMs });
      const forHome = homesTurn ? due.filter((it) => !forProvider.includes(it)) : [];
      const marked = new Set();
      if (forHome.length && order.maintenanceReminders !== false) {
        try {
          await notifyOrder(order, maintenanceReminderEmail({ order, items: forHome, lang: langOf(order) }));
          forHome.forEach((it) => marked.add(it.id));
          sent++;
        } catch (e) { console.error('sendMaintenanceReminders failed for', doc.id, e); await slack.itemFailed('sendMaintenanceReminders', e); }
      } else if (forHome.length) {
        forHome.forEach((it) => marked.add(it.id)); // reminders off: skip silently, do not re-check every week
      }
      for (const it of forProvider) {
        if (!byProvider.has(order.providerId)) byProvider.set(order.providerId, []);
        byProvider.get(order.providerId).push({ order, item: it, ref: doc.ref });
      }
      // One home's failed write stops neither the homes after it nor the desks' letters
      if (marked.size) {
        try { await doc.ref.update({ maintenance: items.map((it) => (marked.has(it.id) ? { ...it, remindedFor: it.nextDueAt } : it)) }); } catch (e) { console.error('sendMaintenanceReminders: not marked', doc.id, e); await slack.itemFailed('sendMaintenanceReminders', e); }
      }
    }
    let providers = 0;
    for (const [providerId, entries] of byProvider) {
      const provider = await loadProvider(providerId);
      if (!provider || !core.upkeepTurn({ country: core.countryOf(provider), zone: core.zoneOf(provider), hourly, nowMs })) continue;
      try {
        const providerMail = providerMaintenanceReminderEmail({ provider, entries });
        await sendEmail({ to: providerReplyTo(provider) || provider.email, subject: providerMail.subject, html: providerMail.html });
        await deliverMailPush('providers', provider, providerMail);
        providers++;
        const refs = new Map();
        for (const e of entries) { if (!refs.has(e.ref.path)) refs.set(e.ref.path, { ref: e.ref, ids: new Set() }); refs.get(e.ref.path).ids.add(e.item.id); }
        for (const { ref, ids } of refs.values()) {
          const fresh = (await ref.get()).data();
          const items = Array.isArray(fresh.maintenance) ? fresh.maintenance : [];
          await ref.update({ maintenance: items.map((it) => (ids.has(it.id) ? { ...it, remindedFor: it.nextDueAt } : it)) });
        }
      } catch (e) { console.error('sendMaintenanceReminders provider mail failed', providerId, e); await slack.itemFailed('sendMaintenanceReminders', e); }
    }
    console.log(`sendMaintenanceReminders: ${sent} households, ${providers} providers`);
    return { sent, providers };
  }

  async function finishRequest({ order, provider, ref, request, lang }) {
    await notifyRequest(order, request, requestReceivedEmail({ order, request, requestId: ref.id, providerName: provider?.name || '', lang }), { replyTo: PORTAL_REPLY_TO });
    // A suspended desk cannot be opened, so nobody would answer there
    const providerTo = provider?.status === 'disabled' ? '' : providerReplyTo(provider);
    if (providerTo) {
      const providerMail = providerNewRequestEmail({ order, request, lang: providerMailLang(provider), country: core.countryOf(provider) });
      await sendEmail({ to: providerTo, ...providerMail });
      await deliverMailPush('providers', provider, providerMail);
      return;
    }
    // Nobody to answer at the home (no housekeeper, or her desk is suspended): SUKODA does. It has no way in: the family writes that for the housekeeper only
    const opsMail = providerNewRequestEmail({ order, request: { ...request, access: '' }, lang: 'et' });
    await sendEmail({ to: NOTIFICATION_EMAIL, ...opsMail, subject: `${opsMail.subject} (suunamata — SUKODA käsitleb)` });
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
      const routes = await routeRequest(order, provider);
      const avail = provider ? core.sanitizeAvailability(provider.availability || {}) : null;
      // Everyone who comes to this home, one entry per category with a named partner
      const partnerDocs = {};
      await Promise.all(Object.entries(routes).filter(([, pid]) => pid).map(async ([cat, pid]) => {
        partnerDocs[cat] = pid === provider?.id ? provider : await loadProvider(pid);
      }));
      // Flowers come with the housekeeper, who is already on the list as herself: no second row for them
      const partners = Object.entries(partnerDocs).filter(([cat, p]) => p && cat !== 'flowers').map(([cat, p]) => ({
        category: cat,
        label: core.categoryLabel(cat, lang, core.homeCountry(order)),
        name: p.name,
        contactName: p.contactName || '',
        businessName: p.businessName || '',
        phone: p.phone || '',
        email: familyEmail(p),
        canDisconnect: cat !== 'warranty' && cat !== 'building' && !(cat === 'cleaning' && order.stripeSubscriptionId && order.subscriptionStatus === 'active'),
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
          email: familyEmail(provider),
          leadDays: avail ? avail.leadDays : 14,
          offeredExtras: avail ? avail.offeredExtras : core.CLEANER_EXTRA_IDS,
          // Her price line, her catalogue prices and the services she named, ordered as "other".
          // Prices go only to a home she brought.
          ...core.residentProviderPrices(order, avail, lang),
          // The resident's Soovita screen shares the link the cleaner already has. No mail is sent.
          inviteUrl: provider.inviteCode ? `${SITE}/lunasta?code=${encodeURIComponent(provider.inviteCode)}` : '',
        } : null,
        source: order.source || 'stripe',
        // Every home has its own housekeeper. App 1.1.0 and a page left open still read this
        showProvider: true,
        // Partner-billed customers have prices agreed directly with their housekeeper — no SUKODA price hints
        showPrices,
        // Who handles each category for this home: a named partner, or SUKODA finds one
        // Garden has no place in an apartment unless someone actually offers it
        categories: Object.entries(core.SERVICE_CATEGORIES).filter(([id]) => !(id === 'garden' && order.homeProfile?.homeType === 'apartment' && !routes.garden)).map(([id]) => ({
          id, label: core.categoryLabel(id, lang, core.homeCountry(order)),
          partnerName: partnerDocs[id]?.name || null,
          partnerBusiness: partnerDocs[id]?.businessName || '',
          terms: termsFor(order, id),
          priceLabel: priceLabelFor({ order, category: id, svc: null, lang, showPrices, availability: avail }),
          // Without a partner the household can only register interest — nothing is promised
          orderable: !!routes[id],
        })),
        catalogue: core.SERVICE_CATALOGUE.filter((s) => {
          // Flowers are an Estonian service (lõik 5.1): without them the Kodu row and the add-on go away by themselves
          if (s.id === 'flowers' && core.homeCountry(order) !== 'EE') return false;
          if (!provider) return true;
          if (s.id === 'flowers' && routes.flowers) return true;
          return core.cleanerOffersExtra(avail, s.id);
        }).map((s) => {
          const priceLabel = priceLabelFor({ order, category: effectiveCategory(s, routes), svc: s, lang, showPrices, availability: avail });
          return {
            id: s.id,
            kind: s.kind || 'visit',
            category: effectiveCategory(s, routes),
            categoryLabel: core.categoryLabel(effectiveCategory(s, routes), lang, core.homeCountry(order)),
            name: core.pick(s.name, lang, core.homeCountry(order)),
            // "Hind tunni järgi." has no place under a service that is in the price
            description: core.serviceDescription(s, lang, priceLabel.included === true, core.homeCountry(order)),
            priceHint: core.residentPriceHint(order, avail, s, lang, showPrices),
            durationMin: s.durationMin,
            priceLabel,
          };
        }),
        timeWindows: Object.keys(core.TIME_WINDOWS).map((id) => ({ id, label: core.timeWindowLabel(id, lang, core.homeCountry(order)) })),
        requests: reqSnap.docs.map((d) => {
          const r = serializeRequest(d.id, d.data(), { country: core.homeCountry(order) });
          return { ...r, serviceName: requestName(d.data(), lang, core.homeCountry(order)), timeWindowLabel: core.timeWindowLabel(r.timeWindow, lang, core.homeCountry(order)) };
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
      const r = applyMaintenanceAction(order, b, { by: 'home' });
      if (r.error) return res.status(r.status || 400).json({ error: r.error });
      await db.collection('orders').doc(orderId).update({ maintenance: r.items, maintenanceNextDue: core.maintenanceNextDue(r.items), updatedAt: FieldValue.serverTimestamp() });
      res.status(200).json({ success: true, maintenance: serializeMaintenance({ ...order, maintenance: r.items }, lang, ctx) });
    },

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
      if (order.status !== 'paid') return res.status(400).json({ error: core.pick({ et: 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.', en: 'Your home is not active right now. Write to tere@sukoda.ee.', ru: 'Ваш дом сейчас не активен. Напишите на tere@sukoda.ee.', es: 'Tu casa no está activa ahora mismo. Escribe a tere@sukoda.ee.' }, langOf(order)) });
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
      // A session from a link sees only its own home (decision 7). The owner's address, as in deletionAccount: a
      // gift's owner viewer carries the buyer's e-mail, and the recipient proved only their own mailbox.
      const address = auth.viewer?.primary ? primaryEmail(auth.order) : auth.viewer?.email;
      const homes = (await homesForViewer(address)).filter((h) => auth.verified || h.id === auth.orderId);
      res.status(200).json({
        homes: homes.map((h) => ({ ...h, current: h.id === auth.orderId })),
      });
    },

    'POST /api/me/homes/open': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      // The owner's address, not a gift buyer's (see GET /api/me/homes)
      const email = core.normalizeEmail(auth.viewer?.primary ? primaryEmail(auth.order) : auth.viewer?.email);
      const orderId = String(req.body?.orderId || '').slice(0, 80);
      // A session from a link opens only its own home (decision 7); the address's other homes need a sign-in
      if (!auth.verified && orderId !== auth.orderId) return res.status(404).json({ error: 'Not found' });
      const homes = await homesForViewer(email);
      const home = homes.find((h) => h.id === orderId);
      if (!home) return res.status(404).json({ error: 'Not found' });
      const snap = await db.collection('orders').doc(orderId).get();
      if (!snap.exists) return res.status(404).json({ error: 'Not found' });
      const order = snap.data();
      const verified = auth.verified === true;
      if (home.role === 'owner') return res.status(200).json({ token: await issueOwnerSession(orderId, primaryEmail(order), core.sessionExpiresAt(new Date()), { verified }) });
      const exp = Timestamp.fromDate(core.sessionExpiresAt(new Date()));
      const { raw, hash } = newToken();
      const contact = (order.contacts || []).find((c) => core.normalizeEmail(c.email) === email);
      await db.collection('portalSessions').doc(hash).set({
        orderId,
        email,
        name: contact?.name || auth.viewer?.name || '',
        verified,
        expiresAt: exp,
        createdAt: FieldValue.serverTimestamp(),
      });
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
      // Flowers come with the housekeeper: there is no flower shop to connect or remove
      if (!catDef || category === 'warranty' || category === 'building' || category === 'flowers') {
        return res.status(400).json({ error: 'Invalid category' });
      }
      const provider = await loadProvider(docId(b.providerId));
      const card = core.publicProviderCard(provider);
      if (!card || !card.services.includes(category)) {
        return res.status(404).json({ error: core.pick({
          et: 'See spetsialist ei võta praegu uusi kodusid vastu.',
          en: 'This specialist is not taking new homes right now.',
          ru: 'Этот специалист сейчас не берёт новые дома.',
          es: 'Este profesional no acepta casas nuevas por ahora.',
        }, lang) });
      }
      const plan = core.effectivePlan(provider);
      const limit = core.planLimit(plan);
      if (limit !== Infinity) {
        const homes = activeHomeCount(await loadProviderOrders(provider.id));
        if (homes >= limit && order[catDef.orderField] !== provider.id) {
          return res.status(409).json({ error: core.pick({
            et: 'Selle spetsialisti graafik on praegu täis. Vali keegi teine või kutsu oma inimene.',
            en: 'This specialist’s schedule is currently full. Pick someone else or invite your own person.',
            ru: 'График этого специалиста сейчас заполнен. Выберите другого или пригласите своего специалиста.',
            es: 'Este profesional no tiene disponibilidad por ahora. Elige a otra persona o invita a alguien de tu confianza.',
          }, lang) });
        }
      }
      const zonePatch = core.homeZonePatch(order, provider);
      await db.collection('orders').doc(orderId).update({
        [catDef.orderField]: provider.id,
        [catDef.nameField]: provider.name || '',
        [`connectedProviders.${category}`]: { providerId: provider.id, at: FieldValue.serverTimestamp(), via: 'directory' },
        ...zonePatch,
        updatedAt: FieldValue.serverTimestamp(),
      });

      const note = str(b.note, 500);
      const svc = (b.serviceId && core.getService(b.serviceId)?.category === category ? core.getService(b.serviceId) : null)
        || core.SERVICE_CATALOGUE.find((s) => s.category === category && (s.kind || 'visit') === 'visit');
      let createdReq = null;
      if (svc && note.length >= 3) {
        let preferredDate = null;
        if (b.preferredDate && core.parseDateStr(b.preferredDate) && b.preferredDate >= todayTallinnStr(0, core.homeZone(order))) {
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
          access: str(b.access, 400) || core.pick({ et: 'Olen sel ajal kodus.', en: 'I will be home.', ru: 'Я буду дома.', es: 'Estaré en casa.' }, lang),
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
        const updatedOrder = { ...order, [catDef.orderField]: provider.id, [catDef.nameField]: provider.name || '', ...zonePatch };
        await finishRequest({ order: updatedOrder, provider, ref: reqRef, request, lang });
        createdReq = { ...serializeRequest(reqRef.id, request, { country: core.homeCountry(order) }), serviceName: core.serviceName(svc.id, lang, core.homeCountry(order)) };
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
      if (!catDef || category === 'warranty' || category === 'building' || category === 'flowers') {
        return res.status(400).json({ error: 'Invalid category' });
      }
      if (category === 'cleaning' && order.stripeSubscriptionId && order.subscriptionStatus === 'active') {
        return res.status(400).json({ error: 'Active subscription' });
      }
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
      const url = `${SITE}/minu?token=${raw}`;
      try {
        await sendEmail({
          to: sale.customer.email,
          ...handoverMail({ order, name: primaryName(order) || sale.customer.name, address, url, lang: langOf(order) }),
        });
      } catch (e) {
        console.error('handover mail failed', orderId, e);
        await slack.serverError('handover mail', e);
        return res.status(502).json({ error: 'mail' });
      }
      // An unused invite of the old owner must not tie a person into the new owner's home: gone before the home changes hands
      const openInvites = await db.collection('partnerInvites').where('orderId', '==', orderId).get();
      await Promise.all(openInvites.docs.filter((d) => !d.data().claimedAt).map((d) => d.ref.delete()));
      // Every device of the old home signs out, the old owner's and the household's; the new owner's session comes
      // after, or it would go with them. Bound to the new address, it signs nobody in before the update lands, and
      // the mailed link works whatever fails after it.
      const ref = db.collection('orders').doc(orderId);
      const oldSessions = await db.collection('portalSessions').where('orderId', '==', orderId).get();
      await commitPatches(oldSessions.docs.map((d) => [d.ref, 'delete']));
      await issueOwnerSession(orderId, primaryEmail({ ...order, customer: sale.customer }), core.sessionExpiresAt(new Date()), { token: { raw, hash } });
      await ref.update({
        customer: sale.customer,
        contacts: [],
        contactEmails: [],
        homeProfile: sale.homeProfile,
        // The old family's trips: they would silently keep the new owner's visits off those days
        awayPeriods: [],
        sessionTokenHash: FieldValue.delete(),
        sessionTokenExpiresAt: FieldValue.delete(),
        // The old home's phones and browsers signed out above; the new owner turns the notices on
        pushTokens: [],
        pushSubscriptions: [],
        handedOverAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      // Every visit carries its own copy of the contacts: the desk would go on calling the old owner
      const sold = { ...order, customer: sale.customer };
      const visits = await db.collection('bookings').where('orderId', '==', orderId).get();
      await commitPatches(visits.docs.map((d) => [d.ref, { customerName: primaryName(sold), customerEmail: primaryEmail(sold), customerPhone: '' }]));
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

    'POST /api/me/requests': async (req, res) => {
      if (!checkRateLimit(req, res, 'portal-requests', 10, 60000)) return;
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const lang = langOf(order);
      const b = req.body || {};

      const svc = core.getService(b.serviceId);
      if (!svc) return res.status(400).json({ error: 'Unknown service' });
      if (order.status !== 'paid') return res.status(400).json({ error: core.pick({ et: 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.', en: 'Your home is not active right now. Write to tere@sukoda.ee.', ru: 'Ваш дом сейчас не активен. Напишите на tere@sukoda.ee.', es: 'Tu casa no está activa ahora mismo. Escribe a tere@sukoda.ee.' }, lang) });

      let preferredDate = null;
      if (b.preferredDate) {
        const d = core.parseDateStr(b.preferredDate);
        if (!d) return res.status(400).json({ error: 'Invalid preferredDate' });
        const today = todayTallinnStr(0, core.homeZone(order));
        const max = todayTallinnStr(120, core.homeZone(order));
        if (b.preferredDate < today) return res.status(400).json({ error: core.pick({ et: 'See päev on juba möödas. Vali päev tulevikus.', en: 'That day has already passed. Pick a day in the future.', ru: 'Этот день уже прошёл. Выберите день в будущем.', es: 'Ese día ya ha pasado. Elige un día futuro.' }, lang) });
        if (b.preferredDate > max) return res.status(400).json({ error: core.pick({ et: 'Vali päev järgmise 4 kuu sees', en: 'Pick a day within the next 4 months', ru: 'Выберите день в ближайшие 4 месяца', es: 'Elige un día dentro de los próximos 4 meses' }, lang) });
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
      if (!ownService && (svc.id === 'other' || kind !== 'visit') && note.length < 5) return res.status(400).json({ error: core.pick((kind === 'question' ? { et: 'Kirjuta oma küsimus', en: 'Write your question', ru: 'Напишите свой вопрос', es: 'Escribe tu pregunta' } : { et: 'Kirjelda, mis on katki ja kus', en: 'Describe what is wrong and where', ru: 'Опишите, что сломалось и где', es: 'Describe qué falla y dónde' }), lang) });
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
      if (openSnap.size >= MAX_OPEN_REQUESTS) return res.status(429).json({ error: core.pick({ et: 'Sul on juba mitu vastuseta soovi. Oota vastust või võta mõni soov tagasi.', en: 'You already have several open requests. Wait for a reply or withdraw one of them.', ru: 'У вас уже несколько заявок без ответа. Дождитесь ответа или отзовите одну из них.', es: 'Ya tienes varias solicitudes sin respuesta. Espera una respuesta o retira alguna.' }, lang) });
      const provider = providerId === homeProvider?.id ? homeProvider : await loadProvider(providerId);
      if (preferredDate && kind === 'visit' && svc.category === 'cleaning' && !urgent) {
        const today = todayTallinnStr(0, core.homeZone(order));
        const leadDays = provider?.availability?.leadDays;
        let upcomingVisitDates = [];
        const earliest = core.earliestBookableDate(today, leadDays);
        if (timeWindow !== 'with-visit' && earliest && preferredDate < earliest) {
          const upcoming = await upcomingBookingsForOrder(orderId);
          upcomingVisitDates = upcoming.map((u) => tallinnDateStr(toDate(u.scheduledAt), core.homeZone(order))).filter(Boolean);
        }
        if (!core.isDateAllowedForRequest({ preferredDate, timeWindow, todayStr: today, leadDays, category: svc.category, kind, urgent, upcomingVisitDates })) {
          const day = inSentence(formatWhen(core.parseDateStr(earliest), lang, 'UTC'), lang);
          return res.status(400).json({ error: core.pick({
            et: `Esimene vaba päev on ${day}. Vali see päev või hilisem.`,
            en: `The first available day is ${day}. Pick that day or a later one.`,
            ru: `Первый свободный день: ${day} Выберите этот день или более поздний.`,
            es: `El primer día libre es el ${day}. Elige ese día o uno posterior.`,
          }, lang) });
        }
      }

      const senderName = str(auth.viewer?.name, 120) || primaryName(order) || '';
      const senderEmail = core.normalizeEmail(auth.viewer?.email) || primaryEmail(order);
      const firstMsg = note ? [{ id: core.randomId(), by: 'client', name: senderName, text: note, at: new Date() }] : [];
      const addonIds = svc.category === 'cleaning' ? core.telliAddons(b.addonIds) : [];
      const rhythm = svc.category === 'cleaning' ? core.residentRhythm(b.rhythm) : null;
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
        status: 'requested',
        lang,
        source: 'portal',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      const ref = await db.collection('serviceRequests').add(data);
      const request = { ...data, createdAt: new Date() };

      await finishRequest({ order, provider, ref, request, lang });

      res.status(200).json({
        success: true,
        request: { ...serializeRequest(ref.id, request, { country: core.homeCountry(order) }), serviceName: core.serviceName(svc.id, lang, core.homeCountry(order)), createdAt: new Date().toISOString() },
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
      if (!core.visitCanMove(booking)) return res.status(400).json({ error: core.pick({ et: 'Seda visiiti ei saa enam muuta. Visiit on tehtud või tühistatud.', en: 'This visit can no longer be changed. It is done or cancelled.', ru: 'Этот визит больше нельзя изменить: он выполнен или отменён.', es: 'Esta visita ya no se puede cambiar. Ya está hecha o cancelada.' }, lang, core.homeCountry(order)) });
      const providerId = booking.providerId || order.providerId || null;
      if (!providerId) return res.status(400).json({ error: core.pick({ et: 'Sellel visiidil ei ole veel koduhoidjat. Kirjuta tere@sukoda.ee.', en: 'This visit has no housekeeper yet. Write to tere@sukoda.ee.', ru: 'Для этого визита ещё не назначен специалист по дому. Напишите на tere@sukoda.ee.', es: 'Esta visita todavía no tiene limpiadora. Escribe a tere@sukoda.ee.' }, lang) });

      const d = core.parseDateStr(b.preferredDate);
      if (!d) return res.status(400).json({ error: 'Invalid preferredDate' });
      if (b.preferredDate < todayTallinnStr(0, core.homeZone(order))) return res.status(400).json({ error: core.pick({ et: 'See päev on juba möödas. Vali päev tulevikus.', en: 'That day has already passed. Pick a day in the future.', ru: 'Этот день уже прошёл. Выберите день в будущем.', es: 'Ese día ya ha pasado. Elige un día futuro.' }, lang) });
      const preferredTime = core.parseClock(b.preferredTime);
      const timeWindow = preferredTime
        ? core.windowForClock(preferredTime)
        : (core.TIME_WINDOWS[b.timeWindow] && b.timeWindow !== 'with-visit' ? b.timeWindow : '');
      if (!preferredTime && !timeWindow) return res.status(400).json({ error: core.pick({ et: 'Vali kellaaeg.', en: 'Pick a time.', ru: 'Выберите время.', es: 'Elige una hora.' }, lang) });

      // One open reschedule request per visit
      const open = await db.collection('serviceRequests').where('orderId', '==', orderId).where('status', '==', 'requested').get();
      if (open.docs.some((x) => x.data().type === 'reschedule' && x.data().targetBookingId === bookingRef.id)) {
        return res.status(409).json({ error: core.pick({ et: 'Sa oled sellele visiidile juba uut aega küsinud. Oota vastust.', en: 'You have already asked for a new time for this visit. Wait for the reply.', ru: 'Вы уже попросили новое время для этого визита. Дождитесь ответа.', es: 'Ya has pedido otra hora para esta visita. Espera la respuesta.' }, lang) });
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
      const providerMail = providerNewRequestEmail({ order, request, lang: providerMailLang(provider), country: core.countryOf(provider) });
      const providerTo = providerReplyTo(provider) || NOTIFICATION_EMAIL;
      await sendEmail({ to: providerTo, ...providerMail });
      if (provider) await deliverMailPush('providers', provider, providerMail);

      res.status(200).json({ success: true, request: { ...serializeRequest(ref.id, request, { country: core.homeCountry(order) }), serviceName: requestName(request, lang, core.homeCountry(order)), createdAt: new Date().toISOString() }, providerName: provider?.name || null });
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
      if (text.length < 2) return res.status(400).json({ error: core.pick({ et: 'Kirjuta sõnum', en: 'Write a message', ru: 'Напишите сообщение', es: 'Escribe un mensaje' }, langOf(order)) });
      const r = doc.data();
      if (r.status === 'cancelled') return res.status(400).json({ error: core.pick({ et: 'See soov on tühistatud. Sõnumit ei saa enam saata.', en: 'This request is cancelled. You cannot send a message any more.', ru: 'Эта заявка отменена. Отправить сообщение уже нельзя.', es: 'Esta solicitud está cancelada. Ya no se pueden enviar mensajes.' }, langOf(order), core.homeCountry(order)) });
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
      await sendEmail({ to, ...requestMessageEmail({ toSide: 'provider', order, request: r, fromName: name, text, lang: providerMailLang(provider), country: core.countryOf(provider) }) });
      const fresh = await ref.get();
      res.status(200).json({ success: true, request: { ...serializeRequest(ref.id, fresh.data(), { country: core.homeCountry(order) }), serviceName: requestName(fresh.data(), langOf(order), core.homeCountry(order)) }, message: { ...msg, at: msg.at.toISOString() } });
    },

    'POST /api/me/requests/cancel': async (req, res) => {
      const auth = await authenticateClient(req);
      if (!auth) return res.status(401).json({ error: 'Unauthorized' });
      const { orderId, order } = auth;
      const ref = db.collection('serviceRequests').doc(docId(req.body?.requestId));
      const doc = await ref.get();
      if (!doc.exists || doc.data().orderId !== orderId) return res.status(404).json({ error: 'Not found' });
      const r = doc.data();
      // A declined wish can be put away too: it stood first on the family's page with no way off it
      if (!['requested', 'declined'].includes(r.status)) return res.status(400).json({ error: core.pick({ et: 'See aeg on juba kinnitatud. Kirjuta soovi juurde ja koduhoidja tühistab aja.', en: 'This time is already confirmed. Send a message on the request and the housekeeper will cancel the time.', ru: 'Это время уже подтверждено. Напишите сообщение в заявке, и специалист по дому отменит визит.', es: 'Esta hora ya está confirmada. Escribe en la solicitud y la limpiadora la cancelará.' }, langOf(order)) });
      await ref.update({ status: 'cancelled', proposal: FieldValue.delete(), cancelledAt: FieldValue.serverTimestamp(), cancelledBy: 'client', updatedAt: FieldValue.serverTimestamp() });
      // The visit it asked to move stays cancelled, so the extras done with it go too
      let extras = [];
      if (r.type === 'reschedule' && r.targetBookingId) {
        const held = await db.collection('bookings').doc(docId(r.targetBookingId)).get();
        if (held.exists && held.data().status === 'cancelled') extras = await extrasWith(held.ref, held.data(), core.homeZone(order));
        const gone = { status: 'cancelled', cancelledBy: 'client', cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
        for (const x of extras) {
          await x.ref.update(gone);
          if (x.data().requestId) await db.collection('serviceRequests').doc(x.data().requestId).update(gone).catch((e) => console.error('extra wish not cancelled', x.id, e));
        }
      }
      // The specialist turned it down herself: nothing to tell her, unless flowers she has confirmed go too
      if (r.status === 'declined' && !extras.length) return res.status(200).json({ success: true });
      const provider = await loadProvider(r.providerId);
      const to = providerReplyTo(provider) || NOTIFICATION_EMAIL;
      await sendEmail({ to, ...requestCancelledProviderEmail({ request: r, lang: providerMailLang(provider), extras: extras.map((x) => x.data()), zone: core.homeZone(order), country: core.countryOf(provider) }) });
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
      const gone = { error: core.pick({ et: 'See pakkumine ei kehti enam. Kirjuta soovi juurde, mis aeg sulle sobib.', en: 'This suggested time is no longer available. Send a message on the request to say which time suits you.', ru: 'Это предложение больше не действует. Напишите в заявке, какое время вам подходит.', es: 'Esta propuesta ya no es válida. Escribe en la solicitud qué hora te viene bien.' }, lang, core.homeCountry(order)), code: 'PROPOSAL_GONE' };
      const provider = await loadProvider(doc.data().providerId);
      if (!provider) return res.status(409).json(gone);

      const claim = await claimRequest(ref, { needProposal: true });
      if (claim.state === 'busy') return res.status(409).json({ error: core.pick({ et: 'Aega kinnitatakse just praegu. Proovi hetke pärast uuesti.', en: 'The time is being confirmed right now. Try again in a moment.', ru: 'Время подтверждается прямо сейчас. Попробуйте снова через минуту.', es: 'Se está confirmando la hora ahora mismo. Inténtalo de nuevo en unos segundos.' }, lang) });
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
          price: core.acceptedPrice(request),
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
        const taken = { et: 'See aeg läks vahepeal täis.', en: 'That time has just been taken.', ru: 'Это время уже занято.', es: 'Esa hora se ha ocupado mientras tanto.' };
        const next = { et: 'Kirjuta soovi juurde, mis aeg sulle sobib.', en: 'Send a message on the request to say which time suits you.', ru: 'Напишите в заявке, какое время вам подходит.', es: 'Escribe en la solicitud qué hora te viene bien.' };
        try { await appendRequestMessage(ref, { by: 'client', name, say: (L) => core.pick(taken, L), homeLang: lang, deskLang: langOf(provider) }); } catch (e) { console.error('accept thread note failed', e); }
        return res.status(409).json({ error: `${core.pick(taken, lang)} ${core.pick(next, lang, core.homeCountry(order))}`, code: 'PROPOSAL_GONE' });
      }
      const to = providerReplyTo(provider);
      if (to) {
        const mail = proposalAcceptedProviderEmail({ provider, order, request, fromName: name, start });
        try { await sendEmail({ to, subject: mail.subject, html: mail.html }); await deliverMailPush('providers', provider, mail); } catch (e) { console.error('accept notice to provider failed', e); }
      }
      const fresh = await ref.get();
      res.status(200).json({ success: true, booking: result.booking, request: { ...serializeRequest(ref.id, fresh.data(), { country: core.homeCountry(order) }), serviceName: requestName(fresh.data(), lang, core.homeCountry(order)) } });
    },
  };

  // ============================================================
  // /api/admin/providers — operator management
  // ============================================================

  const adminHandlers = {
    // The operator's whole list in one read: every provider with her plan and home count, and every live home as a
    // search row. Only the listed fields are read, because an order also holds door codes and tokens.
    'GET /api/admin/providers': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const heldFields = core.HELD_CATEGORIES.map(([, def]) => def.orderField);
      const [provSnap, orderSnap] = await Promise.all([
        db.collection('providers').orderBy('createdAt', 'desc')
          .select('name', 'contactName', 'businessName', 'email', 'phone', 'city', 'notifyEmail', 'services', 'inviteCode', 'status', 'plan', 'planStatus', 'planGrant', 'createdAt', 'lastLoginAt')
          .get(),
        db.collection('orders').where('status', 'in', ['paid', 'cancelling'])
          .select('type', 'customer.name', 'customer.email', 'customer.address', 'contactEmails', 'status', 'providerName', ...heldFields)
          .get(),
      ]);
      // Printed gift cards were stored as paid orders with no home behind them
      const homes = orderSnap.docs.filter((d) => d.data().type !== 'gift').map((d) => core.adminHomeRow(d.id, d.data()));
      const counts = core.adminHomeCounts(homes);
      const now = new Date();
      const providers = provSnap.docs.map((d) => {
        const raw = { id: d.id, ...d.data() };
        const { availability, awayPeriods, invoicedMonths, ...p } = serializeProvider(raw);
        return { ...p, planState: core.adminPlanState(raw, now), homeCount: counts[d.id] || 0 };
      });
      res.status(200).json({ providers, homes });
    },

    // One home for the operator's card, built field by field: never the order as a whole
    'GET /api/admin/home': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const doc = await db.collection('orders').doc(docId(req.query.id)).get();
      if (!doc.exists) return res.status(404).json({ error: 'Kodu ei leitud' });
      const o = doc.data();
      const holders = [];
      for (const [category, def] of core.HELD_CATEGORIES) {
        const providerId = o[def.orderField];
        if (!providerId) continue;
        const name = o[def.nameField] || (await loadProvider(providerId))?.name || '';
        holders.push({ category, label: category === 'cleaning' ? 'Koduhoidja' : core.categoryLabel(category, 'et'), providerId, name });
      }
      const visits = (await upcomingBookingsForOrder(doc.id)).slice(0, 10)
        .map((b) => ({ id: b.id, at: tsToIso(b.scheduledAt), providerName: b.providerName || '', status: b.status }));
      res.status(200).json({
        home: {
          id: doc.id,
          status: o.status || '',
          address: o.customer?.address || '',
          customer: { name: o.customer?.name || '', email: o.customer?.email || '', phone: o.customer?.phone || '' },
          contacts: (o.contacts || []).map((c) => ({ name: c?.name || '', email: c?.email || '', phone: c?.phone || '' })),
          holders,
        },
        visits,
      });
    },

    // Nobody pays SUKODA for a home any more (Marko 8.12.2026), so the operator ends a home the way a provider
    // archives one: at once, upcoming visits cancelled, the schedule off, no mail and nothing at Stripe
    'POST /api/admin/home/end': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const ref = db.collection('orders').doc(docId(req.body?.orderId));
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).json({ error: 'Kodu ei leitud' });
      // A repeat keeps the first reason and date, so a home a provider archived keeps its history.
      if (snap.data().status === 'cancelled') return res.status(200).json({ success: true, cancelledVisits: 0 });
      const upcoming = await upcomingBookingsForOrder(ref.id);
      for (const u of upcoming) {
        await db.collection('bookings').doc(u.id).update({ status: 'cancelled', cancelReason: 'Haldus lõpetas kodu', cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      }
      // Open wishes leave the provider's inbox, so nobody books a visit on an ended home.
      const reqs = await db.collection('serviceRequests').where('orderId', '==', ref.id).get();
      await commitPatches(reqs.docs
        .filter((d) => !['completed', 'cancelled', 'declined'].includes(d.data().status))
        .map((d) => [d.ref, { status: 'cancelled', cancelReason: 'Haldus lõpetas kodu', updatedAt: FieldValue.serverTimestamp() }]));
      // awayPeriods go too: removing an old away period would otherwise bring its cancelled visits back.
      await ref.update({
        status: 'cancelled', subscriptionStatus: 'cancelled', cancelledAt: FieldValue.serverTimestamp(),
        cancelReason: 'Haldus lõpetas kodu', 'schedule.active': false, awayPeriods: [], updatedAt: FieldValue.serverTimestamp(),
      });
      res.status(200).json({ success: true, cancelledVisits: upcoming.length });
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
      const services = Array.isArray(b.services) ? b.services.filter((s) => core.canHoldCategory(s) || s === 'other') : ['cleaning'];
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
      if (Array.isArray(b.services)) update.services = b.services.filter((s) => core.canHoldCategory(s) || s === 'other');
      if (update.status === 'disabled') { update.sessionTokenHash = FieldValue.delete(); update.sessionTokenExpiresAt = FieldValue.delete(); }
      await ref.update(update);
      // The status alone already locks the desk; the sessions go too, so reopening the account brings none of them back
      if (update.status === 'disabled') {
        await endProviderSessions(ref.id);
        await ref.update({ pushTokens: [], pushSubscriptions: [] });
      }
      res.status(200).json({ success: true });
    },

    'POST /api/admin/assign-provider': async (req, res) => {
      if (!authenticateAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
      const b = req.body || {};
      const orderRef = db.collection('orders').doc(docId(b.orderId));
      const orderDoc = await orderRef.get();
      if (!orderDoc.exists) return res.status(404).json({ error: 'Tellimust ei leitud' });
      // Only the housekeeper is set here, as a support step when a home changes hands; every other trade joins a home
      // through its own desk, an invite or a code, so the operator sets nothing per home in any country
      const role = 'cleaning';
      const field = 'providerId';
      const nameField = 'providerName';

      let provider = null;
      if (b.providerId) {
        provider = await loadProvider(String(b.providerId));
        if (!provider) return res.status(404).json({ error: 'Partnerit ei leitud' });
      }
      const change = core.housekeeperChange(orderDoc.data(), provider ? provider.id : null);
      const zonePatch = provider ? core.homeZonePatch(orderDoc.data(), provider) : {};
      await orderRef.update({
        [field]: provider ? provider.id : null,
        [nameField]: provider ? provider.name : null,
        ...change.patch,
        ...zonePatch,
        updatedAt: FieldValue.serverTimestamp(),
      });

      // Backfill providerId on the old housekeeper's upcoming visits so they show in the new one's calendar;
      // another trade's visits stay with that trade
      let touched = 0;
      let upcoming = [];
      if (role === 'cleaning') {
        upcoming = (await upcomingBookingsForOrder(orderRef.id)).filter(change.movesVisit);
        for (const u of upcoming) {
          await db.collection('bookings').doc(u.id).update({ providerId: provider ? provider.id : null, providerName: provider ? provider.name : null, updatedAt: FieldValue.serverTimestamp() });
          touched += 1;
        }
      }

      // Optional: introduce the provider to the household — portal link to the customer,
      // upcoming times (with calendar links) to everyone, both replying to the provider.
      let notified = false;
      if (b.notify === true && provider && role === 'cleaning') {
        const order = { ...orderDoc.data(), id: orderRef.id, providerId: provider.id, providerName: provider.name, ...zonePatch };
        const lang = langOf(order);
        const portalUrl = await issueClientToken(orderRef);
        await sendCustomerMail(order, welcomeEmail({ order, providerName: provider.name, portalUrl, lang, role }), { replyTo: familyReplyTo(provider) });
        if (upcoming.length) {
          await notifyOrder(order, scheduleEmail({ order, bookings: upcoming.map((u) => ({ ...u, providerName: provider.name })), providerName: provider.name, lang }), { replyTo: PORTAL_REPLY_TO });
        }
        notified = true;
      }
      res.status(200).json({ success: true, updatedBookings: touched, notified });
    },
  };

  // ============================================================
  // Cron: keep schedule-generated visits topped up, every hour in each home's own 07:00 (lõik 3)
  // ============================================================

  /** One morning push per provider who already has a live visit today, in the provider's own 07:00 hour. No e-mail. */
  async function sendMorningPushes(providerCache, nowMs = Date.now()) {
    // A desk whose clock reads 07:xx has its midnight at most 9 hours back and the next at most 18 hours ahead,
    // also on a day the clock turns
    const snap = await db.collection('bookings')
      .where('status', 'in', ['scheduled', 'confirmed'])
      .where('scheduledAt', '>=', Timestamp.fromMillis(nowMs - 9 * 3600000))
      .where('scheduledAt', '<', Timestamp.fromMillis(nowMs + 18 * 3600000))
      .get();
    const byProvider = {};
    for (const d of snap.docs) {
      const b = d.data();
      const providerId = String(b.providerId || '').trim();
      if (providerId) (byProvider[providerId] = byProvider[providerId] || []).push({ id: d.id, ...b });
    }
    for (const [providerId, rows] of Object.entries(byProvider)) {
      try {
        if (!providerCache[providerId]) providerCache[providerId] = await loadProvider(providerId);
        const provider = providerCache[providerId];
        if (!provider) continue;
        // The desk's own day and clock: its visits are dated in its zone
        const zone = core.zoneOf(provider);
        if (!core.morningDue({ zone, morningPushFor: provider.morningPushFor, nowMs })) continue;
        const today = core.localTodayStr(zone, 0, new Date(nowMs));
        const visits = rows.map((b) => {
          const when = toDate(b.scheduledAt);
          return { id: b.id, providerId, orderId: b.orderId || '', status: b.status, date: when ? tallinnDateStr(when, zone) : '' };
        });
        const row = core.morningRecipients(visits, today)[0];
        if (!row) continue;
        const result = await push.send('morning', {
          expiresAt: Date.parse(core.localDayStartIso(core.localTodayStr(zone, 1, new Date(nowMs)), zone)),
          lang: langOf(provider),
          vars: { count: row.count },
          ...push.devicesOf(provider),
          audience: 'provider',
          data: { url: `${HALDUS_URL}?tab=today` },
        });
        if (result && result.sent) {
          await db.collection('providers').doc(provider.id).update({ morningPushFor: today });
          provider.morningPushFor = today;
          console.log(`generateScheduledVisits: morning ${providerId} ${row.count}`);
        }
        // After the mark, so a failed clean-up cannot send the morning twice
        await pruneDevices('providers', provider.id, result);
      } catch (e) {
        console.error(`generateScheduledVisits: morning push failed for ${providerId}`, e);
      }
    }
  }

  // Homes are listed a page at a time with only the fields that say whether a home is due; each due home is read whole
  const SCHEDULE_PAGE = 200;
  const SCHEDULE_DESKS_AT_ONCE = 5;

  const generateScheduledVisits = functions
    // Every hour: each home once a day after its own 07:00 (core.scheduleDue), each desk's push in its own 07:00 hour.
    // 540 s is the 1st-gen maximum; no new home starts after RUN_BUDGET_MS and the next hour does the rest.
    .runWith({ secrets: SECRETS, timeoutSeconds: 540 }).region('europe-west1')
    .pubsub.schedule('0 * * * *')
    .timeZone('Europe/Tallinn')
    .onRun(slack.watchJob('generateScheduledVisits', async () => {
      const nowMs = Date.now();
      const stopAtMs = nowMs + RUN_BUDGET_MS;
      const providerCache = {};
      // The push counts today's visits and the loop adds visits from tomorrow on, so they run side by side:
      // a slow loop cannot hold back the 07:00 push, and a hung push endpoint cannot hold back the loop.
      const morning = sendMorningPushes(providerCache, nowMs)
        .catch((e) => console.error('generateScheduledVisits: morning push failed', e));
      // The US homes' and desks' upkeep reminders, on their own Monday morning
      const upkeep = core.usUpkeepHour(nowMs)
        ? sendMaintenanceReminders({ hourly: true, nowMs }).catch(async (e) => { console.error('generateScheduledVisits: upkeep reminders failed', e); await slack.itemFailed('sendMaintenanceReminders', e); })
        : null;
      const digest = {}; // providerId → skipped[]
      const topUp = async ({ doc }) => {
        let taken = null;
        try {
          // The home is read again and taken for its today in one transaction. A long run reaches a home minutes after
          // the list was read, so a schedule saved or switched off meanwhile wins, and a job Pub/Sub starts twice finds
          // it taken. Not updatedAt: nothing the household or the desk sees changes.
          const order = await db.runTransaction(async (tx) => {
            const fresh = await tx.get(doc.ref);
            const o = fresh.exists ? fresh.data() : null;
            const today = o ? core.localTodayStr(core.homeZone(o), 0, new Date(nowMs)) : '';
            if (!o || (o.scheduleRunFor && String(o.scheduleRunFor) >= today)) return null;
            tx.update(doc.ref, { scheduleRunFor: today });
            taken = { before: o.scheduleRunFor };
            return { ...o, id: doc.id };
          });
          if (!order) return;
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
          await slack.itemFailed('generateScheduledVisits', e);
          // The marker goes back, so the next hour tries again; syncSchedule skips the dates it already has.
          // An instance that dies mid-run keeps it, and the home is topped up tomorrow: its dates reach 45 days ahead.
          if (taken) {
            await doc.ref.update({ scheduleRunFor: taken.before == null ? FieldValue.delete() : taken.before })
              .catch((err) => console.error(`generateScheduledVisits: marker not put back for ${doc.id}`, err));
          }
        }
      };
      let last = null; let seen = 0; let done = 0; let left = 0; let unread = false;
      for (;;) {
        let q = db.collection('orders').where('schedule.active', '==', true)
          .orderBy('__name__')
          .select('status', 'pausedAt', 'timeZone', 'scheduleRunFor', 'providerId', 'schedule.providerId')
          .limit(SCHEDULE_PAGE);
        if (last) q = q.startAfter(last);
        const page = await q.get();
        seen += page.docs.length;
        const due = [];
        for (const doc of page.docs) {
          if (doc.get('status') !== 'paid' || doc.get('pausedAt')) continue;
          if (!core.scheduleDue({ zone: core.homeZone({ timeZone: doc.get('timeZone') }), lastRunFor: doc.get('scheduleRunFor'), nowMs })) continue;
          due.push({ id: doc.id, doc, providerId: doc.get('schedule.providerId') || doc.get('providerId') || '' });
        }
        // One page's desks finish before the next page is read, so a desk's homes never run side by side across pages
        const r = await core.runGroups(core.scheduleGroups(due), topUp, { concurrency: SCHEDULE_DESKS_AT_ONCE, stopAtMs });
        done += r.done; left += r.left;
        if (page.docs.length < SCHEDULE_PAGE) break;
        if (Date.now() >= stopAtMs) { unread = true; break; }
        last = page.docs[page.docs.length - 1];
      }
      console.log(`generateScheduledVisits: ${seen} homes listed, ${done} topped up, ${left}${unread ? ' and pages not read' : ''} left for the next hour`);
      for (const [providerId, skipped] of Object.entries(digest)) {
        const provider = providerCache[providerId];
        // Only nag once per skipped date: remember in provider doc
        const seen = new Set(provider.holidayNoticesSent || []);
        const fresh = skipped.filter((s) => !seen.has(`${s.date}`));
        if (!fresh.length) continue;
        await sendEmail({ to: providerReplyTo(provider) || provider.email, ...providerDigestEmail({ provider, skipped: fresh }) });
        await db.collection('providers').doc(providerId).update({ holidayNoticesSent: [...seen, ...fresh.map((s) => s.date)].slice(-50) });
      }
      await morning;
      await upkeep;
      return null;
    }));

  // Cron: the cleaner's bouquet reminders (daily 09:00 Tallinn, after the schedule top-up at 07:00)
  const sendFlowerOrdersJob = functions
    .runWith({ secrets: SECRETS }).region('europe-west1')
    .pubsub.schedule('0 9 * * *')
    .timeZone('Europe/Tallinn')
    .onRun(slack.watchJob('sendFlowerOrders', () => sendFlowerOrders()));

  // Cron: home upkeep reminders (Mondays 08:00 Tallinn — one calm list at the start of the week)
  const sendMaintenanceRemindersJob = functions
    .runWith({ secrets: SECRETS, timeoutSeconds: 540 }).region('europe-west1')
    .pubsub.schedule('0 8 * * 1')
    .timeZone('Europe/Tallinn')
    .onRun(slack.watchJob('sendMaintenanceReminders', () => sendMaintenanceReminders()));

  // ============================================================
  // Growth counts (docs/plaanid/2026-12-10-kasvu-vundament.md): one stats/{day} document a night, counts only.
  // No rule opens `stats` to a client.
  // ============================================================

  const msOf = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : NaN);

  /** The operator's own test desks sit on plus-addresses of the operator's mail. Nothing of theirs is counted. */
  const isOperators = (email) => {
    const own = core.mailboxOf(NOTIFICATION_EMAIL);
    return Boolean(own) && core.mailboxOf(email) === own;
  };

  async function providersBornIn(span) {
    const snap = await db.collection('providers')
      .where('createdAt', '>=', Timestamp.fromMillis(span.startMs))
      .where('createdAt', '<', Timestamp.fromMillis(span.endMs))
      .get();
    return snap.docs.filter((d) => !isOperators(d.data().email));
  }

  /** One desk's gate facts: its homes, and when each of its visits was added and marked done. A desk at most 28 days old has few */
  async function growthRowOf(doc) {
    const [held, visits] = await Promise.all([
      loadProviderOrders(doc.id),
      db.collection('bookings').where('providerId', '==', doc.id).select('status', 'createdAt', 'completedAt').get(),
    ]);
    return core.growthRow({
      createdAtMs: msOf(doc.data().createdAt),
      homes: held.map(({ doc: o }) => ({ status: o.data().status, residentSeenAtMs: msOf(o.data().residentSeenAt) })),
      bookings: visits.docs.map((v) => ({ status: v.data().status, createdAtMs: msOf(v.data().createdAt), completedAtMs: msOf(v.data().completedAt) })),
    });
  }

  /** A cohort of desks born on one day. A desk that fails to load is counted in `failed`, never as passed */
  async function cohortCount(span, passes) {
    const docs = await providersBornIn(span);
    const rows = [];
    const run = await core.runGroups(docs.map((d) => [d]), async (d) => {
      const source = core.providerSourceGroup(d.data());
      try {
        rows.push({ source, passed: passes(await growthRowOf(d)) });
      } catch (e) {
        // Still in the cohort, as not passed, so a failure never raises the rate
        console.error('computeGrowthStats: desk not counted', d.id, e.message);
        rows.push({ source, passed: false });
        throw e;
      }
    }, { concurrency: 5 });
    const snapshot = (await db.collection('stats').doc(span.day).get()).data()?.newProviders || null;
    return { tally: { cohortDay: span.day, ...core.cohortTally(rows, snapshot) }, failed: run.failed };
  }

  /** The active homes real desks hold, and what happened to them on the day (core.homeTally) */
  async function homeCounts(span, testDesks) {
    const fields = [...new Set(core.HELD_CATEGORIES.map(([, def]) => def.orderField))];
    const orders = await db.collection('orders').where('status', 'in', ['paid', 'cancelling'])
      .select('type', 'giftRedeemed', 'createdAt', 'residentSeenAt', 'customer.email', ...fields).get();
    return core.homeTally(orders.docs.map((d) => {
      const o = d.data();
      return {
        type: o.type,
        giftRedeemed: o.giftRedeemed,
        deskIds: [...new Set(fields.map((f) => o[f]).filter(Boolean))],
        createdAtMs: msOf(o.createdAt),
        // The field keeps only the last opening, so a later run can count fewer
        seenAtMs: msOf(o.residentSeenAt),
        own: isOperators(o.customer?.email),
      };
    }), testDesks, span);
  }

  /** Visits real desks marked done on the day */
  async function visitsDoneOn(span, testDesks) {
    const snap = await db.collection('bookings')
      .where('completedAt', '>=', Timestamp.fromMillis(span.startMs))
      .where('completedAt', '<', Timestamp.fromMillis(span.endMs))
      .select('providerId').get();
    return snap.docs.filter((v) => v.data().providerId && !testDesks.includes(v.data().providerId)).length;
  }

  async function growthStatsFor(day) {
    const w = core.growthWindows(day);
    if (!w) throw new Error(`growthStatsFor: not a day: ${day}`);
    const born = core.tallyBySource((await providersBornIn(w.day)).map((d) => ({ source: core.providerSourceGroup(d.data()) })));
    const fresh = { total: born.total, bySource: Object.fromEntries(Object.entries(born.bySource).map(([s, t]) => [s, t.total])) };
    const prev = (await db.collection('stats').doc(day).get()).data()?.newProviders || null;
    const testDesks = (await db.collection('providers').select('email').get()).docs
      .filter((d) => isOperators(d.data().email)).map((d) => d.id);
    const [a7, g28, homes, visitsDone] = await Promise.all([
      cohortCount(w.cohort7, core.activated),
      cohortCount(w.cohort28, core.gatePassed),
      homeCounts(w.day, testDesks),
      visitsDoneOn(w.day, testDesks),
    ]);
    const stats = {
      day,
      zone: 'Europe/Tallinn',
      computedAt: FieldValue.serverTimestamp(),
      errors: a7.failed + g28.failed,
      // The cohort snapshot a later night reads as its denominator; a repeat keeps a desk deleted since
      newProviders: core.keepCohortSnapshot(prev, fresh),
      activated7: a7.tally,
      gate28: g28.tally,
      ...homes,
      visitsDone,
    };
    // set(): a repeat for the same day keeps the desk snapshot; the home counts are those at the time of the run
    await db.collection('stats').doc(day).set(stats);
    console.log(`computeGrowthStats ${day}: ${stats.newProviders.total} new desks, activated ${a7.tally.passed}/${a7.tally.total}, gate ${g28.tally.passed}/${g28.tally.total}, ${stats.errors} errors`);
    return stats;
  }

  // Cron: yesterday's growth counts (04:30 Tallinn, after the night's work)
  const computeGrowthStatsJob = functions
    .runWith({ secrets: ['SLACK_BOT_TOKEN'], timeoutSeconds: 300 }).region('europe-west1')
    .pubsub.schedule('30 4 * * *')
    .timeZone('Europe/Tallinn')
    .onRun(slack.watchJob('computeGrowthStats', () => growthStatsFor(core.localTodayStr('Europe/Tallinn', -1))));

  // Cron: yesterday's counts to #hommik and the jobs that stopped to #häired (07:30 Tallinn, after the 04:30 counts)
  const postMorningStatsJob = functions
    .runWith({ secrets: ['SLACK_BOT_TOKEN'] }).region('europe-west1')
    .pubsub.schedule('30 7 * * *')
    .timeZone('Europe/Tallinn')
    .onRun(slack.watchJob('postMorningStats', () => slack.morningReport(core.localTodayStr('Europe/Tallinn', -1))));

  return {
    billing,
    sendProviderMagicLink,
    // Templates, for the look test and the local preview (scripts/email-preview.js). Nothing here sends.
    emails: { visitEmail, scheduleEmail, welcomeEmail, requestReceivedEmail, requestAnsweredEmail, requestDeclinedEmail, requestMessageEmail, providerNewRequestEmail, providerSignupAccessEmail, loginCodeEmail, providerMagicLinkEmail, planActivatedEmail, visitDoneEmail,
      awayProviderEmail, awayCustomerEmail, joinHomeEmail, requestCompletedEmail, providerAwayMail, noEntryMail, scheduleEndedEmail, providerLeftEmail,
      maintenanceDoneEmail, maintenanceReminderEmail, cleanerFlowersReminderEmail, providerDigestEmail, planEndedEmail, planCapEmail, planInvoiceEmail, inviteProviderEmail,
      requestCancelledProviderEmail, proposalAcceptedProviderEmail, providerMaintenanceReminderEmail },
    functions: {
      // Hosting answers after 60 s whatever happens; the longer limit lets a desk's holiday finish moving every visit
      // One instance stays warm: the app waits on the logo for the desk's first answer, and a cold start took 3.5 to 7 s.
      // A fixed cost of about 2.70 USD a month (Marko 23.12.2026, up to 5 USD for this and getClientProfile together)
      haldusApi: router(haldusHandlers, { rateLimitName: 'haldus', rateLimitMax: 120, timeoutSeconds: 300, secrets: ['APPLE_SIGNIN_KEY'], minInstances: 1 }),
      portalExtrasApi: router(portalHandlers, { rateLimitName: 'portal-extras', rateLimitMax: 60 }),
      adminProvidersApi: router(adminHandlers, { rateLimitName: 'admin-providers', rateLimitMax: 60 }),
      lunastaApi: router(lunastaHandlers, { rateLimitName: 'lunasta', rateLimitMax: 30 }),
      generateScheduledVisits,
      sendFlowerOrders: sendFlowerOrdersJob,
      sendMaintenanceReminders: sendMaintenanceRemindersJob,
      computeGrowthStats: computeGrowthStatsJob,
      postMorningStats: postMorningStatsJob,
    },
    // For a by-hand run of one day (functions:shell, the emulator check)
    growthStatsFor,
    // Home sessions, one per device (plan 2026-12-10-mobiilirakendus, lõik 2): index.js signs in and issues with these
    findHomeSession,
    authenticateHome,
    issueOwnerSession,
    unlinkIdentities,
    // Helpers reused by index.js
    sendVisitNotification,
    sendVisitReminders,
    homeVisits,
    resolveRecipients: core.resolveRecipients,
    serializeBooking,
    loadProvider,
  };
};
