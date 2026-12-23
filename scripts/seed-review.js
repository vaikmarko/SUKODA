/**
 * The store reviewers' desk and family (plan 2026-12-10-mobiilirakendus.md, lõik 9): a housekeeper with four homes, visits
 * around today, two open requests, and a household member on the first home. A member sees the family view but cannot hand
 * the home over. Run again before each submission, also after a reviewer has deleted the account: it deletes and rewrites
 * only its own homes (ids review-<store>…) and those the reviewer added on this desk.
 *
 *   node scripts/seed-review.js <apple|google> <desk e-mail> <family e-mail> <owner e-mail> [et|en|ru|es] [phone] [--us]
 *
 * The owner e-mail receives what the families would get; it is made into one address per home (name+apple1@…). The two
 * sign-in addresses also go into APP_REVIEW_EMAILS in functions/.env, never into this public repository. All three must be
 * real mailboxes: the desk and the families get the ordinary mails. The phone is the clients' „Helista“ number; without it
 * the homes have none, because an invented number could be somebody's.
 * With --us the desk and its homes are in the United States, for the pictures of the US store pages: dollars and „2:30 PM“.
 * With FIRESTORE_EMULATOR_HOST it writes to the emulator. Production needs --production and
 * `gcloud auth application-default login`.
 */
const path = require('path');
const fn = path.join(__dirname, '..', 'functions');
const admin = require(path.join(fn, 'node_modules', 'firebase-admin'));
const core = require(path.join(fn, 'lib', 'haldus-core'));

const args = process.argv.slice(2);
const production = args.includes('--production');
const us = args.includes('--us');
const [store, deskMail, familyMail, ownerMail, lang = 'en', phone = ''] = args.filter((a) => !a.startsWith('--'));
const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;

const TEXT = {
  et: {
    desk: 'Mari Maasikas', member: 'Jaan Tamm', names: ['Kristiina Tamm', 'Mart Kask', 'Liina Saar', 'Kati Lepp'],
    access: 'Välisukse kood 4521, võti on postkastis.', pets: 'Kass Miisu, kardab tolmuimejat.', linens: 'Voodipesu on esiku kapis.',
    done: 'Köök ja vannituba said puhtaks. Vannitoa kraan tilgub.', ask: 'Kas jõuaksid aknad enne pühi pesta?', move: 'Oleme sel päeval ära.',
  },
  en: {
    desk: 'Mari Maasikas', member: 'Jaan Tamm', names: ['Kristiina Tamm', 'Mart Kask', 'Liina Saar', 'Kati Lepp'],
    access: 'Front door code 4521, the key is in the mailbox.', pets: 'Miisu the cat, afraid of the vacuum cleaner.', linens: 'Bed linen is in the hall cupboard.',
    done: 'The kitchen and bathroom are clean. The bathroom tap drips.', ask: 'Could you do the windows before the holidays?', move: 'We are away that day.',
  },
  ru: {
    desk: 'Mari Maasikas', member: 'Jaan Tamm', names: ['Kristiina Tamm', 'Mart Kask', 'Liina Saar', 'Kati Lepp'],
    access: 'Код входной двери 4521, ключ в почтовом ящике.', pets: 'Кошка Мийсу, боится пылесоса.', linens: 'Постельное бельё в шкафу в прихожей.',
    done: 'Кухня и ванная убраны. В ванной капает кран.', ask: 'Успеете помыть окна до праздников?', move: 'В этот день нас не будет дома.',
  },
  es: {
    desk: 'Mari Maasikas', member: 'Jaan Tamm', names: ['Kristiina Tamm', 'Mart Kask', 'Liina Saar', 'Kati Lepp'],
    access: 'El código de la puerta es 4521, la llave está en el buzón.', pets: 'A la gata Miisu le da miedo la aspiradora.', linens: 'La ropa de cama está en el armario del pasillo.',
    done: 'La cocina y el baño quedaron limpios. La llave del baño gotea.', ask: '¿Podrías limpiar las ventanas antes de las fiestas?', move: 'Ese día no estamos en casa.',
  },
};
const US_PEOPLE = { desk: 'Rosa Reyes', member: 'Daniel Clark', names: ['Ella Clark', 'Laura Bennett', 'Mark Hayes', 'Olivia Brooks'] };
// The words an American home would use
const US_WORDS = {
  en: {
    pets: 'Our cat Milo is afraid of the vacuum.', linens: 'Sheets are in the hall closet.', done: 'The kitchen and bathroom are clean. The bathroom faucet is dripping.',
    ask: 'Could you do the windows next time?', move: "We'll be away that day.",
  },
  es: { pets: 'A la gata Luna le da miedo la aspiradora.', linens: 'Las sábanas están en el clóset del pasillo.', ask: '¿Podrías limpiar las ventanas la próxima vez?' },
}[lang];

const stop = (why) => { console.error(why); process.exit(1); };
if (!['apple', 'google'].includes(store) || !TEXT[lang] || [deskMail, familyMail, ownerMail].some((e) => !core.isValidEmail(e))) {
  stop('node scripts/seed-review.js <apple|google> <desk e-mail> <family e-mail> <owner e-mail> [et|en|ru|es] [phone] [--us]');
}
if (core.normalizeEmail(deskMail) === core.normalizeEmail(familyMail)) stop('The desk and the family need two addresses: a home opens before a desk');
if (!emulator && !production) stop('This would write to production: add --production');

admin.initializeApp({ projectId: emulator ? (process.env.GCLOUD_PROJECT || 'demo-sukoda') : 'sukoda-77b52' });
const db = admin.firestore();
const { Timestamp } = admin.firestore;

const x = { ...TEXT[lang], ...(us ? { ...US_PEOPLE, ...US_WORDS } : {}) };
const zone = us ? 'America/New_York' : 'Europe/Tallinn';
const country = us ? 'US' : 'EE';
const deskId = `review-${store}`;
const homeId = (n) => `${deskId}-kodu${n}`;
const desk = core.normalizeEmail(deskMail), family = core.normalizeEmail(familyMail);
const ownerOf = (n) => core.normalizeEmail(ownerMail).replace('@', `+${store}${n}@`);
const DAY = 24 * 60 * 60 * 1000;
const today = new Date().toLocaleDateString('sv-SE', { timeZone: zone });
const day = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

const HOMES = us ? [
  { address: '12 Maple Ave, Apt 4, Maplewood, NJ', price: '$140', frequency: 'weekly', time: '10:00', first: 0 },
  { address: '305 Linden St, Maplewood, NJ', price: '$180', frequency: 'biweekly', time: '14:00', first: 0 },
  { address: '8 Birch Ln, Apt 2, Maplewood, NJ', price: '$120', frequency: 'biweekly', time: '10:00', first: 1 },
  { address: '21 Spruce Ct, Maplewood, NJ', price: '$160', frequency: 'weekly', time: '12:00', first: 3 },
] : [
  { address: 'Kase tee 12-4, 10141 Tallinn', price: '65 €', frequency: 'weekly', time: '10:00', first: 0 },
  { address: 'Pärna 3, 10115 Tallinn', price: '80 €', frequency: 'biweekly', time: '14:00', first: 0 },
  { address: 'Vahtra 8-2, 10120 Tallinn', price: '55 €', frequency: 'biweekly', time: '10:00', first: 1 },
  { address: 'Kuuse 21, 11621 Tallinn', price: '70 €', frequency: 'weekly', time: '12:00', first: 3 },
];

async function wipe() {
  const orders = db.collection('orders');
  const own = new Set(HOMES.map((_, i) => homeId(i + 1)));
  // A home the reviewer added carries this mark also after the desk is deleted
  for (const d of (await orders.where('createdBy', '==', `provider:${deskId}`).get()).docs) own.add(d.id);
  const foreign = (await orders.where('providerId', '==', deskId).get()).docs.find((d) => !own.has(d.id));
  if (foreign) stop(`orders/${foreign.id} is on this desk but was not made by it: look at it before seeding`);
  // The homes go last: a run that stops halfway still finds their visits the next time
  const refs = [];
  for (const col of ['bookings', 'serviceRequests']) refs.push(...(await db.collection(col).where('providerId', '==', deskId).get()).docs.map((d) => d.ref));
  for (const id of own) {
    for (const col of ['bookings', 'serviceRequests', 'portalSessions', 'partnerInvites', 'homeJoins']) {
      refs.push(...(await db.collection(col).where('orderId', '==', id).get()).docs.map((d) => d.ref));
    }
  }
  refs.push(...(await db.collection('providerSessions').where('providerId', '==', deskId).get()).docs.map((d) => d.ref));
  refs.push(...[...own].map((id) => orders.doc(id)), db.collection('providers').doc(deskId));
  for (const ref of refs) await ref.delete();
}

async function main() {
  // A real person's desk or home on one of these addresses would open for the reviewer
  for (const [col, field, op, value] of [
    ['providers', 'email', '==', desk], ['providers', 'email', '==', family],
    ['orders', 'customer.email', '==', desk], ['orders', 'customer.email', '==', family],
    ['orders', 'recipient.email', '==', desk], ['orders', 'recipient.email', '==', family],
    ['orders', 'contactEmails', 'array-contains', desk], ['orders', 'contactEmails', 'array-contains', family],
  ]) {
    const other = (await db.collection(col).where(field, op, value).get()).docs
      .find((d) => d.id !== deskId && !d.id.startsWith(`${deskId}-`) && d.data().createdBy !== `provider:${deskId}`);
    if (other) stop(`${value} already belongs to ${col}/${other.id}: use another address, or delete that account in the app if a reviewer signed up with it`);
  }
  await wipe();
  // Two months old, so the daily numbers do not count it as a new desk
  const born = Timestamp.fromMillis(Date.now() - 60 * DAY);
  await db.collection('providers').doc(deskId).set({
    email: desk, name: x.desk, phone, status: 'active', lang, services: ['cleaning'], city: us ? 'Maplewood' : 'Tallinn',
    timeZone: zone, country, source: 'review', createdAt: born,
  });
  let asked = null; // the visit the third family wants to move
  for (const [i, h] of HOMES.entries()) {
    const n = i + 1, name = x.names[i], step = h.frequency === 'weekly' ? 7 : 14;
    const member = n === 1;
    const customer = { email: ownerOf(n), name, phone, address: h.address };
    const schedule = { active: true, frequency: h.frequency, anchorDate: day(h.first), weekday: new Date(`${day(h.first)}T00:00:00Z`).getUTCDay(), time: h.time, durationMin: 120, price: h.price, providerId: deskId };
    // The fields of createHome and createVisit in functions/haldus.js: the desk and the hourly schedule read them
    await db.collection('orders').doc(homeId(n)).set({
      status: 'paid', subscriptionStatus: 'active', type: 'subscription', source: 'manual', billing: 'provider', ownerKind: 'provider-invited',
      package: core.FREQUENCY_TO_PACKAGE[h.frequency] || 'custom', paidAt: born, createdAt: born, lang, timeZone: zone, country, size: 'medium',
      providerId: deskId, providerName: x.desk, createdBy: `provider:${deskId}`, customer, schedule, totalVisits: 3,
      scheduleRunFor: today, // the hourly schedule leaves the home alone today, also while this script is still writing
      contacts: member ? [{ name: x.member, email: family, notify: false }] : [],
      contactEmails: member ? [family] : [],
      homeProfile: member ? { access: x.access, pets: x.pets, linens: x.linens } : null,
    });
    // No reminderSent: the reminder mails leave the seeded visits alone
    const visit = (date, extra) => {
      const start = new Date(core.localDateTimeToIso(date, h.time, zone));
      const ref = db.collection('bookings').doc(`${homeId(n)}-${date}`);
      const data = {
        orderId: homeId(n), providerId: deskId, providerName: x.desk, customerName: name, customerEmail: ownerOf(n), customerPhone: phone,
        address: h.address, size: 'medium', kind: 'regular', serviceId: null, price: h.price, note: '', customerNote: '', status: 'scheduled',
        source: 'schedule', scheduleOccurrence: date, isManualEntry: true, requestId: null,
        scheduledAt: Timestamp.fromDate(start), endTime: Timestamp.fromMillis(start.getTime() + 2 * 60 * 60 * 1000), createdAt: born, ...extra,
      };
      return ref.set(data).then(() => ({ ref, data }));
    };
    for (const k of [1, 2, 3]) {
      const date = day(h.first - k * step);
      await visit(date, {
        status: 'completed', completedAt: Timestamp.fromDate(new Date(core.localDateTimeToIso(date, '17:00', zone))), ...(member && k === 1 ? { completedNote: x.done } : {}),
      });
    }
    // As far ahead as the hourly schedule goes (45 days), so its next run has no visits to make
    const ahead = core.generateOccurrences(schedule, day(0), day(45)).filter((d) => !core.holidayName(d, country));
    for (const date of ahead) {
      const made = await visit(date);
      if (n === 3 && date > day(1) && !asked) asked = made;
    }
  }
  const ask = (id, n, data) => db.collection('serviceRequests').doc(`${deskId}-soov${id}`).set({
    orderId: homeId(n), providerId: deskId, providerName: x.desk, customerName: x.names[n - 1], customerEmail: ownerOf(n), customerPhone: phone,
    submittedBy: { name: x.names[n - 1], email: ownerOf(n) }, address: HOMES[n - 1].address, category: 'cleaning', status: 'requested',
    timeWindow: 'any', lang, source: 'portal', createdAt: Timestamp.fromMillis(Date.now() - 3 * 60 * 60 * 1000), ...data,
  });
  await ask(1, 1, {
    serviceId: 'windows', preferredDate: null, note: x.ask,
    messages: [{ id: 'review-1', by: 'client', name: x.names[0], text: x.ask, at: new Date(Date.now() - 3 * 60 * 60 * 1000) }],
  });
  if (asked) {
    const wanted = new Date(Date.parse(`${asked.data.scheduleOccurrence}T12:00:00Z`) + DAY).toISOString().slice(0, 10);
    await ask(2, 3, {
      type: 'reschedule', serviceId: null, targetBookingId: asked.ref.id, targetScheduledAt: asked.data.scheduledAt,
      preferredDate: wanted, preferredTime: '12:00', note: x.move,
    });
    // The old time is free from the moment a family asks (releaseVisitForNewTime)
    await asked.ref.update({ status: 'cancelled', heldForReschedule: true, cancelReason: 'Uus aeg on kinnitamisel', cancelledBy: 'client', cancelledAt: Timestamp.now() });
  }
  console.log(`${store}: desk ${deskId} with ${HOMES.length} homes, ${emulator ? 'emulator' : 'PRODUCTION'}. Both addresses must be in APP_REVIEW_EMAILS.`);
}

main().then(() => process.exit(0), (e) => stop(e && e.message));
