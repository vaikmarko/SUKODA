/**
 * The store app's copy of the resident's Kodu and Ajad (mobile/lib/home/kodu.dart) answers as minu.html does.
 * functions/test/fixtures/kodu-next.json holds homes as GET /api/me and GET /api/me/extras give them and what the page
 * shows on them at a moment in a language; this test runs the page's own methods, kodu.js's pickNextThing, main.js's own
 * time helpers and the template expressions the app repeats, taken from minu.html as text. mobile/test/kodu_test.dart runs
 * the Dart copy on the same file. When the web changes and the app does not, this test goes red: write the web's new
 * answer into the fixture, then change the app until its test is green. Plan: docs/plaanid/2026-12-10-mobiilirakendus.md,
 * osa 6a.
 */
// Days are counted in the home's zone, never the process's: in UTC a wrong reading shows
process.env.TZ = 'UTC';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('minu.html');
const { LANGUAGES } = require('../lib/keeled');

/** A page method or getter as minu.html writes it */
function pageMethod(name) {
  const m = html.match(new RegExp('^ {4}(get |async )?' + name + '\\(([^)]*)\\) \\{(?:\\n([\\s\\S]*?)\\n {4}| (.*) )\\},$', 'm'));
  assert.ok(m, name + ' not found in minu.html');
  const Fn = m[1] === 'async ' ? Object.getPrototypeOf(async () => {}).constructor : Function;
  return { fn: new Fn(m[2], m[3] ?? m[4]), get: m[1] === 'get ' };
}

/** A data field's starting value as the page writes it (homeProfile, extras) */
function pageValue(name) {
  const m = html.match(new RegExp('^ {4}' + name + ': (\\{[^\\n]*\\}|\\{\\n[\\s\\S]*?\\n {4}\\}|\\[\\n[\\s\\S]*?\\n {4}\\]),$', 'm'));
  assert.ok(m, name + ' not found in minu.html');
  return new Function('return ' + m[1])();
}

/** An expression of the page's markup, found by what stands around it; a template edit fails here or in the answers */
function pageExpr(re, what) {
  const m = html.match(re);
  assert.ok(m, what + ' is not found in minu.html');
  return m[1];
}

const METHODS = ['t', 'locale', 'nextThing', 'pendingRescheduleIds', 'pendingReschedules', 'hasCleaner', 'showProvider', 'homeInEstonia',
  'isNotCovered', 'upcomingBookings', 'pastBookings', 'lastVisit', 'homeTitle', 'homeVisit', 'homeWeekdayDate', 'homeDay',
  'brand', 'cleanerFirst', 'visitLabel', 'formatDate', 'clockOf', 'clock', 'formatTime', 'bigClock', 'whenMid', 'whenLine', 'listDate', 'awayRange', 'askedLabel',
  'threadMessages', 'canReplyTo', 'formatMsgTime', 'requestStatusLabel', 'shortName', 'partnerDot', 'errText', 'failText',
  'openPropose', 'minRequestDate',
  'openVisitFeedback', 'openRequest', 'serviceById', 'requestKind', 'requestNoun', 'requestNeedsNote', 'requestNoteTooShort',
  'requestPlaceholder', 'resolveAccess', 'requestFootKey', 'isOrderable', 'partnerNameFor', 'providerFace', 'requestDoneBody',
  'recordDate', 'cleanerTo', 'submitRequest',
  'nameIn', 'providerFirstName', 'maintenance', 'minePaneTitle', 'getPackageName', 'dealRhythm', 'dealPrice', 'dealIncludes', 'notifyState',
  'partners', 'invitableRoles', 'langName', 'profileFields', 'profileFilled', 'homeTypeLabel',
  'todayStr', 'presetAwayMonth', 'awayRowValue', 'addAway', 'removeAway',
  'peopleRowValue', 'addContact', 'removeContact', 'saveContacts', 'caughtText', 'disconnectPartner', 'sendHomeInvite', 'copyHomeInvite',
  'maintenanceDue', 'maintHomeItems', 'maintProviderItems', 'upkeepSuggestions', 'nextLabel', 'lastDoneLabel', 'intervalLabel', 'dueLabel',
  'maintenanceAction', 'assignMaintenance', 'addSuggestion', 'addCustomMaintenance', 'markMaintenanceDone', 'changeInterval', 'removeMaintenance',
  'pastRequests', 'ownServiceRows', 'telliDateMin', 'euro', 'telliSumAmount', 'isFloorPrice', 'quoteHasFloor', 'telliPrimaryExtras', 'telliMoreExtras',
  'telliConnectedPartnerServices', 'canOrderCleanRow', 'canAttachToNextClean', 'nextCleanShort', 'telliEffectiveDate', 'telliExtraPlaceholder',
  'telliServiceId', 'telliGathering', 'telliInvitable', 'telliInviteRole', 'telliNoted', 'telliButtonLabel', 'telliScreenTitle', 'plainMoney',
  'addonPrice', 'offerBlurb', 'nextCleanDay', 'telliSoonDays', 'serviceRows', 'nextCleanVisit', 'submitTelli',
  'cleanShelfPrice', 'cleanRowPrice', 'cleanShownPrice', 'flowerShownPrice', 'cleanButtonText', 'flowerButtonText', 'flowerSum', 'flowerSumText',
  'flowerStep', 'includedCleanLine', 'visibleTelliAddonRows', 'addonName', 'telliAddonIds', 'flowerChoice'];

const EXPR = {
  titleShown: pageExpr(/<h1 class="p-home-title" x-show="([^"]*)"/, 'the Kodu title'),
  visitShown: pageExpr(/<article class="p-sheet p-6 mt-5" x-show="(homeVisit\(\))"/, 'the visit card'),
  nextShown: pageExpr(/<article class="p-sheet p-6 mt-5" x-show="(!homeVisit\(\)[^"]*)"/, 'the next-thing card'),
  calendarBox: pageExpr(/<div class="mt-6" x-show="([^"]*)" x-cloak>\s*<button type="button" class="p-link"/, 'the box of Vaata aegu'),
  calendarShown: pageExpr(/<button type="button" class="p-link" x-show="([^"]*)" @click="activeTab = 'visits'" x-text="t\('seeCalendar'\)"/, 'the Vaata aegu link'),
  pendingLine: pageExpr(/x-for="request in pendingReschedules"[\s\S]*?<p class="text-sm[^"]*" x-text="([^"]*)"/, 'the pending row'),
  timesEmpty: pageExpr(/<div x-show="([^"]*)" class="px-6 py-10">/, 'the empty upcoming list'),
  upcomingMeta: pageExpr(/x-for="booking in upcomingBookings"[\s\S]*?<p class="text-sm[^"]*" x-text="([^"]*)"/, 'the upcoming row'),
  emergency: pageExpr(/<p x-show="([^"]*)" x-cloak class="text-sm text-muted font-sans font-light mt-6">\s*<span x-text="t\('emergency'\)/, 'the emergency line'),
  visitClock: pageExpr(/x-show="homeVisit\(\)" x-cloak>[\s\S]*?<p class="p-clock"><span x-text="([^"]*)\[0\]"/, 'the visit clock'),
  visitDay: pageExpr(/x-show="homeVisit\(\)" x-cloak>[\s\S]*?<p class="mt-1\.5 text-lg" x-text="([^"]*)"/, 'the visit day'),
  visitAway: pageExpr(/<p x-show="(nextThing\.away)" x-cloak/, 'the away line'),
  pendingAsked: pageExpr(/x-for="request in pendingReschedules"[\s\S]*?<p class="font-sans" x-text="([^"]*)"/, 'the pending day'),
  upcomingLine: pageExpr(/x-for="booking in upcomingBookings"[\s\S]*?<p class="font-sans" x-text="([^"]*)"/, 'the upcoming day'),
  pastDate: pageExpr(/x-for="booking in pastBookings"[\s\S]*?<p class="text-sm font-sans" x-text="([^"]*)"/, 'the past day'),
  pastMeta: pageExpr(/x-for="booking in pastBookings"[\s\S]*?<p class="text-sm text-muted[^"]*" x-text="([^"]*)"/, 'the past row'),
  // Osa 6d: the two Kodu cards under the next thing and a done row's „Tagasiside“
  lastShown: pageExpr(/<button type="button" class="p-sheet mt-3\.5 w-full px-5 py-4[^"]*" x-show="([^"]*)"/, 'the last visit card'),
  lastLine: pageExpr(/<span class="eyebrow" x-text="t\('lastVisitLabel'\)"><\/span>\s*<span class="block mt-1\.5 text-sm" x-text="([^"]*)"/, 'the last visit line'),
  writeShown: pageExpr(/<button type="button" class="p-sheet mt-3\.5 w-full px-5 h-16[^"]*" x-show="([^"]*)"/, 'the Kirjuta card'),
  writeText: pageExpr(/<span x-text="(t\('writeTo'[^"]*)"><\/span>/, 'the Kirjuta text'),
  pastFeedback: pageExpr(/<button type="button" x-show="([^"]*)" @click="openVisitFeedback\(booking\)"/, 'a done row\'s Tagasiside'),
};

/** The thread dialog (osa 6b): its expressions are looked for inside it only */
const threadHtml = html.slice(html.indexOf('aria-labelledby="thread-modal-title"'), html.indexOf('<!-- Propose new time modal'));
function threadExpr(re, what) {
  const m = threadHtml.match(re);
  assert.ok(m, what + ' is not found in the thread dialog of minu.html');
  return m[1];
}
const THREAD = {
  dot: threadExpr(/<span class="w-2 h-2 rounded-full shrink-0" :class="([^"]*)"/, 'the dot'),
  eyebrow: threadExpr(/<span class="eyebrow truncate" x-text="([^"]*)"/, 'the eyebrow'),
  title: threadExpr(/id="thread-modal-title"[^>]*x-text="([^"]*)"/, 'the title'),
  sent: threadExpr(/t\('sentLabel'\)"><\/dt>\s*<dd class="font-light" x-text="([^"]*)"/, 'the sent line'),
  whenShown: threadExpr(/<div x-show="([^"]*)">\s*<dt class="eyebrow mb-1" x-text="t\('confirmedTime'\)/, 'the confirmed time box'),
  when: threadExpr(/t\('confirmedTime'\)"><\/dt>\s*<dd class="font-light" x-text="([^"]*)"/, 'the confirmed time'),
  priceShown: threadExpr(/<div x-show="([^"]*)">\s*<dt class="eyebrow mb-1" x-text="t\('priceLabel'\)/, 'the price box'),
  price: threadExpr(/t\('priceLabel'\)"><\/dt>\s*<dd class="font-light" x-text="([^"]*)"/, 'the price'),
  accessShown: threadExpr(/<div x-show="([^"]*)" class="col-span-2">/, 'the access box'),
  access: threadExpr(/t\('accessThisTime'\)"><\/dt>\s*<dd class="[^"]*" x-text="([^"]*)"/, 'the access'),
  messages: threadExpr(/<template x-for="m in ([^"]*)"/, 'the messages'),
  name: threadExpr(/<p class="eyebrow mb-1">\s*<span x-text="([^"]*)"/, 'the name of a message'),
  timeShown: threadExpr(/<span x-show="([^"]*)" x-text="' · ' \+ formatMsgTime/, 'the time of a message'),
  time: threadExpr(/<span x-show="m\.at" x-text="([^"]*)"/, 'the time of a message'),
  text: threadExpr(/whitespace-pre-line" :class="[^"]*" x-text="([^"]*)"/, 'the text of a message'),
  boxed: threadExpr(/whitespace-pre-line" :class="([^"]*)"/, 'the box of a message'),
  form: threadExpr(/<form x-show="([^"]*)"/, 'the reply form'),
  placeholder: threadExpr(/<textarea id="thread-text"[^>]*:placeholder="([^"]*)"/, 'the placeholder'),
  withdraw: threadExpr(/<button type="button" x-show="([^"]*)" @click="cancelRequest/, 'Võta tagasi'),
};

/** „Muuda aega“'s dialog (osa 6c): the visit's line over the fields */
const proposeHtml = html.slice(html.indexOf('aria-labelledby="propose-modal-title"'), html.indexOf('<!-- Reschedule modal'));
const PROPOSE = {
  when: (proposeHtml.match(/<span class="text-black" x-text="([^"]*)"><\/span><span x-text="([^"]*)"><\/span>/) || []).slice(1),
};
assert.equal(PROPOSE.when.length, 2, 'the visit line of the propose dialog is not found in minu.html');

// Osa 6d: the request dialog as it stands for a note to the housekeeper
const requestHtml = html.slice(html.indexOf('<!-- Request form:'), html.indexOf('<!-- Propose new time modal'));
function requestExpr(re, what) {
  const m = requestHtml.match(re);
  assert.ok(m, what + ' is not found in the request dialog of minu.html');
  return m[1];
}
const NOTE = {
  eyebrow: requestExpr(/<span class="eyebrow" x-text="(requestNoun[^"]*)"/, 'the eyebrow'),
  title: requestExpr(/<h3 id="request-modal-title"[^>]*x-text="([^"]*)"/, 'the title'),
  lead: requestExpr(/<p class="text-sm text-muted font-sans font-light mb-7 leading-relaxed" x-text="([^"]*)"/, 'the lead'),
  notOrderable: requestExpr(/<p x-show="([^"]*)" x-cloak class="bg-cream\/60[^"]*" x-text="t\('notOrderable'\)"/, 'the not-orderable line'),
  label: requestExpr(/<label class="eyebrow" for="request-note" x-text="([^"]*)"/, 'the note label'),
  foot: requestExpr(/<p x-show="requestFootKey" class="text-sm text-muted leading-relaxed" x-text="([^"]*)"><\/p>\s*<button type="submit"/, 'the foot line'),
  locked: requestExpr(/<button type="submit" :disabled="([^"]*)"/, 'the send lock'),
  button: requestExpr(/<button type="submit"[^>]*x-text="([^"]*)"/, 'the send button'),
  doneTitle: requestExpr(/<h3 class="font-serif text-2xl font-light mb-3" x-text="([^"]*)"/, 'the done title'),
  doneName: requestExpr(/<span x-text="(requestService\?\.name)"><\/span>/, 'the done name'),
  doneBody: requestExpr(/max-w-sm mx-auto" x-text="(requestDoneBody)"/, 'the done body'),
  openShown: requestExpr(/<button type="button" x-show="([^"]*)" @click="const id = requestDone/, 'Ava'),
};

/** Konto (osa 7a): minu.js's markup, the list and each screen looked for in its own part */
const mineHtml = read('assets/js/minu/minu.js');
const minePart = (from, to) => mineHtml.slice(mineHtml.indexOf(from), mineHtml.indexOf(to));
const mineList = minePart('<div x-show="!minePane"', '<div x-show="minePane" x-cloak');
const mineDeal = minePart('<div x-show="minePane === \'deal\'">', '<div x-show="minePane === \'away\'">');
const mineShare = minePart('<div x-show="minePane === \'share\'">', '<div x-show="minePane === \'notify\'">');
const mineAway = minePart('<div x-show="minePane === \'away\'">', '<div x-show="minePane === \'share\'">');
const mineNotify = minePart('<div x-show="minePane === \'notify\'">', '<div x-show="minePane === \'lang\'"');
const mineNotes = minePart('<div x-show="minePane === \'notes\'">', '<div id="hooldus"');
// Pere and Kes sinu kodu eest hoolitseb (osa 7d); the invite box is a constant the pane puts in with ${inviteBox}
const minePartners = minePart('<div x-show="minePane === \'partners\'" x-cloak>', '<!-- Pere: the household');
const minePeople = minePart('<div x-show="minePane === \'people\'">', '<!-- Anna kodu üle');
const mineInvite = minePart('const inviteBox = `', 'export const minuHtml');
function mineExpr(part, re, what) {
  const m = part.match(re);
  assert.ok(m, what + ' is not found in assets/js/minu/minu.js');
  return m[1];
}
const MINE = {
  rows: [...mineList.matchAll(/<button type="button" class="p-row" id="mine-row-(\w+)"(?: x-show="([^"]*)")?/g)].map((m) => [m[1], m[2] || 'true']),
  third: mineExpr(mineList, /<div class="p-rows mt-3\.5" x-show="([^"]*)">/, 'the third group'),
  initial: mineExpr(mineList, /<span class="font-serif text-2xl w-14 h-14[^"]*" x-text="([^"]*)"/, 'the card\'s initial'),
  name: mineExpr(mineList, /<p class="text-lg font-medium truncate" x-text="([^"]*)"/, 'the card\'s name'),
  addressShown: mineExpr(mineList, /<p class="text-sm text-muted truncate" x-show="([^"]*)"/, 'the card\'s address'),
  address: mineExpr(mineList, /<p class="text-sm text-muted truncate" x-show="[^"]*" x-text="([^"]*)"/, 'the card\'s address'),
  rowName: (id) => mineExpr(mineList, new RegExp('id="mine-row-' + id + '"[^>]*>\\s*<span class="p-row-name" x-text="([^"]*)"'), 'the name of row ' + id),
  rowSide: (id) => mineExpr(mineList, new RegExp('id="mine-row-' + id + '"[\\s\\S]*?<span class="text-muted"(?: x-show="[^"]*")? x-text="([^"]*)"'), 'the side of row ' + id),
  // When the side is shown: a side that hides (Olen eemal's without periods) must hide in the app too
  rowSideShown: (id) => {
    const m = mineList.match(new RegExp('id="mine-row-' + id + '"[\\s\\S]*?<span class="text-muted"(?: x-show="([^"]*)")? x-text="'));
    assert.ok(m, 'the side of row ' + id + ' is not found in assets/js/minu/minu.js');
    return m[1] || 'true';
  },
  rhythm: mineExpr(mineDeal, /t\('rhythmWord'\)"><\/span>\s*<span class="font-medium text-right" x-text="([^"]*)"/, 'the rhythm'),
  price: mineExpr(mineDeal, /t\('priceWord'\)"><\/span>\s*<span class="font-medium text-right" x-text="([^"]*)"/, 'the price'),
  includesShown: mineExpr(mineDeal, /<div class="px-5 py-4" x-show="([^"]*)">/, 'the included box'),
  includes: mineExpr(mineDeal, /t\('includedLabel'\)"><\/p>\s*<p class="mt-1\.5" x-text="([^"]*)"/, 'the included line'),
  write: mineExpr(mineDeal, /<button type="button" class="p-go-2 is-wide mt-5" @click="openVisitFeedback\(\)" x-text="([^"]*)"/, 'the deal\'s Kirjuta'),
  lead: mineExpr(mineShare, /<p class="text-sm text-muted mt-3" x-text="([^"]*)"/, 'the share lead'),
  shareInitial: mineExpr(mineShare, /<span class="font-serif text-2xl w-14 h-14[^"]*" x-text="([^"]*)"/, 'the friend card\'s initial'),
  shareName: mineExpr(mineShare, /<p class="text-lg font-medium" x-text="([^"]*)"/, 'the friend card\'s name'),
  recommendsShown: mineExpr(mineShare, /<p class="text-sm text-accent mt-1\.5" x-show="([^"]*)"/, 'the recommends line'),
  recommends: mineExpr(mineShare, /<p class="text-sm text-accent mt-1\.5" x-show="[^"]*" x-text="([^"]*)"/, 'the recommends line'),
  linkShown: mineExpr(mineShare, /<div class="p-sheet mt-3\.5 py-1\.5[^"]*" x-show="([^"]*)"/, 'the link box'),
  link: mineExpr(mineShare, /<span class="min-w-0 truncate" x-text="([^"]*)"/, 'the link'),
  noLink: mineExpr(mineShare, /<p x-show="([^"]*)" class="text-sm text-muted mt-4" x-text="t\('noInviteYet'\)"/, 'the no-link line'),
  checked: mineExpr(mineNotify, /<input type="checkbox"[^>]*:checked="([^"]*)"/, 'the reminders box'),
  // Juhised (osa 7b)
  notesLead: mineExpr(mineNotes, /<p class="text-sm text-muted mt-3" x-text="([^"]*)"/, 'the notes lead'),
  filledShown: mineExpr(mineNotes, /<dl x-show="([^"]*)" class="p-sheet/, 'the filled sheet'),
  filled: mineExpr(mineNotes, /<template x-for="f in ([^"]*)" :key="f\.key">\s*<div :class/, 'the filled fields'),
  filledLabel: mineExpr(mineNotes, /<dt class="eyebrow mb-1" x-text="([^"]*)"/, 'a filled field\'s label'),
  filledText: mineExpr(mineNotes, /<dd class="text-sm leading-relaxed whitespace-pre-line" x-text="([^"]*)"/, 'a filled field\'s text'),
  segShown: mineExpr(mineNotes, /<div x-show="([^"]*)" class="grid grid-cols-3/, 'the segments'),
  segKinds: mineExpr(mineNotes, /<template x-for="kind in (\[[^\]]*\])"/, 'the segment kinds'),
  segOn: mineExpr(mineNotes, /<button type="button" class="p-seg" :class="([^"]*)"/, 'a chosen segment'),
  segLabel: mineExpr(mineNotes, /@click="setHomeType\(kind\)" x-text="([^"]*)"/, 'a segment\'s label'),
  fields: mineExpr(mineNotes, /<template x-for="f in ([^"]*)" :key="f\.key">\s*<label/, 'the form\'s fields'),
  fieldLabel: mineExpr(mineNotes, /<span class="eyebrow" x-text="([^"]*)"/, 'a field\'s label'),
  fieldHint: mineExpr(mineNotes, /<textarea x-model="[^"]*" :placeholder="([^"]*)"/, 'a field\'s hint'),
  fieldLong: mineExpr(mineNotes, /<template x-if="([^"]*)"><textarea/, 'a long field'),
  // Olen eemal (osa 7c)
  awayLead: mineExpr(mineAway, /<p class="text-sm text-muted mt-4" x-text="([^"]*)"/, 'the away lead'),
  awayListShown: mineExpr(mineAway, /<div x-show="([^"]*)" x-cloak class="p-rows mt-4">/, 'the away list'),
  awayList: mineExpr(mineAway, /<template x-for="p in ([^"]*)" :key="p\.id">/, 'the away periods'),
  awayLine: mineExpr(mineAway, /<div class="p-line h-pad is-static">\s*<span x-text="([^"]*)"/, 'an away period\'s line'),
  awayLineWhole: mineExpr(mineAway, /<div class="p-line h-pad is-static">([\s\S]*?)<\/div>/, 'an away period\'s line'),
  // Pere (osa 7d): the owner's card, then a card per contact with its fields while the form is open
  peopleLead: mineExpr(minePeople, /<p class="text-sm text-muted mt-3" x-text="([^"]*)"/, 'the Pere lead'),
  ownerInitial: mineExpr(minePeople, /bg-black text-paper[^"]*" x-text="([^"]*)"/, 'the owner\'s initial'),
  ownerName: mineExpr(minePeople, /<div class="min-w-0 flex-1">\s*<p class="truncate" x-text="([^"]*)"/, 'the owner\'s name'),
  ownerEmail: mineExpr(minePeople, /<p class="truncate" x-text="[^"]*"><\/p>\s*<p class="text-sm text-muted truncate" x-text="([^"]*)"/, 'the owner\'s e-mail'),
  ownerBadge: mineExpr(minePeople, /<span class="eyebrow shrink-0" x-text="([^"]*)"/, 'the owner\'s badge'),
  contacts: mineExpr(minePeople, /<template x-for="\(c, i\) in ([^"]*)" :key=/, 'the contacts'),
  cInitial: mineExpr(minePeople, /bg-cream text-black[^"]*" x-text="([^"]*)"/, 'a contact\'s initial'),
  cName: mineExpr(minePeople, /bg-cream[\s\S]*?<p class="truncate" x-text="([^"]*)"/, 'a contact\'s name'),
  cLine: mineExpr(minePeople, /bg-cream[\s\S]*?<p class="text-sm text-muted truncate" x-text="([^"]*)"/, 'a contact\'s line'),
  cBadge: mineExpr(minePeople, /bg-cream[\s\S]*?<span class="eyebrow shrink-0" x-text="([^"]*)"/, 'a contact\'s badge'),
  cFields: mineExpr(minePeople, /<div class="grid sm:grid-cols-2[^"]*" x-show="([^"]*)"/, 'a contact\'s fields'),
  cHint: mineExpr(minePeople, /x-show="([^"]*)" x-text="t\('tenantHint'\)"/, 'the tenant hint'),
  cRole: mineExpr(minePeople, /@click="c\.role = [^"]*" x-text="([^"]*)"/, 'the role link'),
  peopleButtons: mineExpr(minePeople, /<div class="flex flex-wrap items-center justify-between gap-x-4 mt-2" x-show="([^"]*)"/, 'Lisa inimene and Muuda'),
  addRests: mineExpr(minePeople, /@click="addContact\(\)" :disabled="([^"]*)"/, 'Lisa inimene resting'),
  editShown: mineExpr(minePeople, /<button type="button" class="p-link" x-show="([^"]*)" @click="contactsEditing = true"/, 'Muuda'),
  saveShown: mineExpr(minePeople, /<button type="button" class="p-go is-wide mt-4" x-show="([^"]*)" @click="saveContacts\(\)"/, 'Salvesta'),
  // Kes sinu kodu eest hoolitseb (osa 7d)
  partnersShown: mineExpr(minePartners, /<div x-show="([^"]*)" class="p-rows mt-5">/, 'the partners'),
  partners: mineExpr(minePartners, /<template x-for="p in ([^"]*)" :key="p\.category">/, 'the partners'),
  pLabel: mineExpr(minePartners, /<p class="eyebrow" x-text="([^"]*)"/, 'a partner\'s work'),
  pName: mineExpr(minePartners, /<p class="mt-1 truncate" x-text="([^"]*)"/, 'a partner\'s name'),
  pContact: mineExpr(minePartners, /<p class="text-sm text-muted mt-0\.5 truncate" x-text="([^"]*)"/, 'a partner\'s phone and e-mail'),
  pRemove: mineExpr(minePartners, /<button type="button" class="p-link shrink-0" x-show="([^"]*)" @click="disconnectPartner\(p\)"/, 'a partner\'s Eemalda'),
  inviteSpace: mineExpr(minePartners, /<div :class="([^"]*)" x-show="[^"]*" x-cloak>/, 'the invite\'s room'),
  inviteShown: mineExpr(minePartners, /<div :class="[^"]*" x-show="([^"]*)" x-cloak>/, 'the invite'),
  roles: mineExpr(minePartners, /<template x-for="c in ([^"]*)" :key="c\.id">/, 'the roles to invite'),
  roleLabel: mineExpr(minePartners, /@click="sendHomeInvite\(c\.id\)" x-text="([^"]*)"/, 'a role\'s link'),
  roleRests: mineExpr(minePartners, /:disabled="([^"]*)" @click="sendHomeInvite/, 'a role\'s link resting'),
  boxShown: mineExpr(mineInvite, /x-show="([^"]*)" x-cloak>\s*<span class="min-w-0 truncate"/, 'the invite box'),
  boxLink: mineExpr(mineInvite, /<span class="min-w-0 truncate" x-text="([^"]*)"/, 'the invite link'),
  boxCopy: mineExpr(mineInvite, /@click="copyHomeInvite\(inviteRole\)" x-text="([^"]*)"/, 'the invite\'s copy'),
};
// An away period's line is its days and „Eemalda“, nothing else: a note under the days (as the Ajad card's) would have to
// come to the app's HomeAwayScreen too
assert.match(MINE.awayLineWhole.trim(), /^<span x-text="[^"]*"><\/span>\s*<button type="button" class="p-link shrink-0" @click="removeAway\(p\)" :disabled="awayProcessing" x-text="awayRemoving === p\.id \? t\('removing'\) : t\('docRemove'\)"><\/button>$/,
  'an away period\'s line changed: HomeAwayScreen draws the days and „Eemalda“ / „Eemaldan…“');
// The pane's words in their order, the days' lower bounds, the note's length and when „Märgi eemalolek“ rests: what
// HomeAwayScreen copies (osa 7c). A change here is a change of the app's screen too
assert.deepEqual([...mineAway.matchAll(/t\('(\w+)'\)/g)].map((m) => m[1]),
  ['awayLead', 'removing', 'docRemove', 'fromLabel', 'untilLabel', 'awayNotePh', 'awayNotePh', 'awayNextMonth', 'awayThisMonth', 'marking', 'awaySave'],
  'the away pane\'s words changed: HomeAwayScreen copies them');
for (const bit of ['x-model="awayFrom" :min="todayStr()"', 'x-model="awayTo" :min="awayFrom || todayStr()"', 'x-model="awayNote" maxlength="300"',
  '@click="presetAwayMonth(1)"', '@click="presetAwayMonth(0)"', ':disabled="awayProcessing || !awayFrom"']) {
  assert.ok(mineAway.includes(bit), 'the away pane changed (' + bit + '): HomeAwayScreen copies it');
}
assert.ok(mineAway.indexOf('presetAwayMonth(1)') < mineAway.indexOf('presetAwayMonth(0)'), '„Järgmine kuu“ before „See kuu“');
assert.ok(MINE.rows.length >= 11, 'the Konto rows');
// Pere and Inimesed: the words in their order and the bits HomePeopleScreen and HomePartnersScreen copy (osa 7d)
assert.deepEqual([...minePeople.matchAll(/t\('(\w+)'\)/g)].map((m) => m[1]),
  ['whoElse', 'ownerBadge', 'youShort', 'newPerson', 'sameTimes', 'youShort', 'tenantOn', 'household', 'nameLabel', 'namePh', 'phoneLabel', 'phonePh',
    'emailLabel', 'tenantHint', 'household', 'makeTenant', 'docRemove', 'addPerson', 'edit', 'saved', 'docSaving', 'save'],
  'the Pere pane\'s words changed: HomePeopleScreen copies them');
assert.deepEqual([...(minePartners + mineInvite).matchAll(/t\('(\w+)'\)/g)].map((m) => m[1]),
  ['docRemove', 'whoElseComes', 'invitePeopleLead', 'telliSending', 'copiedWord', 'copyWord'],
  'the Inimesed pane\'s words changed: HomePartnersScreen copies them');
for (const bit of ['<input type="text" x-model="c.name" :placeholder="t(\'namePh\')" class="p-field">', '<input type="tel" x-model="c.phone" :placeholder="t(\'phonePh\')" class="p-field">',
  '<input type="email" x-model="c.email" class="p-field">', '@click="removeContact(i)"', ':disabled="contactsSaving"', 'x-text="contactsSaving ? t(\'docSaving\') : t(\'save\')"']) {
  assert.ok(minePeople.includes(bit), 'the Pere pane changed (' + bit + '): HomePeopleScreen copies it');
}

// Hooldus (osa 7e): every attribute of the pane in its order. HomeUpkeepScreen copies each, and upkeepView below runs
// these very expressions: a change here is a change of the app's screen too
const mineUpkeep = minePart('<div id="hooldus" x-show="minePane === \'upkeep\'">', '<!-- Kes sinu kodu eest hoolitseb');
assert.deepEqual([...mineUpkeep.matchAll(/(x-show|x-text|:class|:disabled|x-for|:checked|:max|x-model(?:\.number)?|@click|@change)="([^"]*)"/g)].map((m) => m[1] + ' ' + m[2]), [
  "x-show minePane === 'upkeep'", "x-text maintenanceDue ? (maintenanceDue + t('dueSuffix')) : t('upkeepLead')", 'x-show upkeepOpen',
  'x-show maintHomeItems.length', "x-text t('youShort')", 'x-for item in maintHomeItems',
  "@click maintOpen = maintOpen === item.id ? null : item.id; if (maintOpen === item.id) $nextTick(() => $el.nextElementSibling && $el.nextElementSibling.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))",
  'x-text item.name', ":class item.state === 'overdue' ? 'text-err' : item.state === 'due' ? 'text-accent' : 'text-muted'", 'x-text dueLabel(item)',
  'x-show maintOpen === item.id', 'x-show item.hint', 'x-text item.hint', 'x-show item.note', 'x-text item.note', "x-text t('howOften')",
  '@change changeInterval(item, $event.target.value)', 'x-for m in maintenance.intervals', 'x-text intervalLabel(m)',
  'x-show item.lastDoneAt', 'x-text lastDoneLabel(item)', 'x-show maintDoneFor === item.id', 'x-model maintDoneDate', ':max maintenance.today',
  '@click markMaintenanceDone(item, maintDoneDate)', ':disabled !!maintBusy', "x-text t('markIt')",
  '@click markMaintenanceDone(item)', ':disabled !!maintBusy', "x-text t('doneWord')",
  '@click maintDoneFor = maintDoneFor === item.id ? null : item.id; maintDoneDate = maintenance.today', "x-text t('otherDate')",
  'x-show item.serviceId', '@click orderMaintenance(item)', "x-text !item.orderable ? (t('wantDoer')) : item.doerCategory === 'warranty' ? (t('agreeTime')) : (t('orderVerb'))",
  "x-show showProvider && maintenance.provider && item.doer !== 'partner'", "@click assignMaintenance(item, 'provider')", ':disabled !!maintBusy',
  "x-text (t('doneByPrefix')) + providerFirstName", '@click removeMaintenance(item)', "x-text t('docRemove')",
  'x-show maintProviderItems.length', "x-text (showProvider && providerFirstName) || (t('housekeeper'))", 'x-for item in maintProviderItems',
  "@click maintOpen = maintOpen === item.id ? null : item.id; if (maintOpen === item.id) $nextTick(() => $el.nextElementSibling && $el.nextElementSibling.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))",
  'x-text item.name', 'x-text intervalLabel(item.intervalMonths)', 'x-show maintOpen === item.id',
  "x-text (item.lastDoneAt ? lastDoneLabel(item) + ' · ' : '') + (t('nextPrefix')) + nextLabel(item)", "@click assignMaintenance(item, 'home')", ':disabled !!maintBusy',
  "x-text t('iDoIt')", 'x-show !maintenance.items.length && extrasLoaded', "x-text t('nothingYet')",
  'x-show upkeepSuggestions.length', 'x-show maintenance.items.length', '@click maintShowSuggestions = !maintShowSuggestions',
  "x-text maintShowSuggestions ? (t('hideIt')) : (t('fromList'))", 'x-show maintShowSuggestions || !maintenance.items.length', 'x-for s in upkeepSuggestions',
  '@click addSuggestion(s)', ':disabled !!maintBusy', 'x-text s.name', 'x-text intervalLabel(s.intervalMonths)',
  'x-show !maintAdding', '@click maintAdding = true', "x-text t('addOwn')", 'x-show maintAdding', "x-text t('whatLabel')", 'x-model maintForm.name',
  "x-text t('howOften')", 'x-model.number maintForm.intervalMonths', 'x-for m in maintenance.intervals', 'x-text intervalLabel(m)',
  "x-text t('lastDoneField')", 'x-model maintForm.lastDoneAt', ':max maintenance.today',
  '@click addCustomMaintenance()', ':disabled !maintForm.name || !!maintBusy', "x-text t('addShort')", '@click maintAdding = false', "x-text t('docCancel')",
  'x-show maintError', 'x-text maintError', 'x-show maintHomeItems.length', ':checked maintenance.remindersEnabled !== false',
  "@change maintenanceAction({ action: 'reminders', enabled: $event.target.checked }, 'reminders')", "x-text t('reminderMail')",
], 'the Hooldus pane changed: HomeUpkeepScreen copies it');
// The two lines whose first letter the page's CSS makes a capital
assert.ok(mineUpkeep.includes('class="text-sm text-muted mt-2 first-letter:uppercase" x-text="lastDoneLabel(item)"')
  && mineUpkeep.includes('class="text-sm text-muted first-letter:uppercase" x-text="(item.lastDoneAt'), 'the capital first letters');
// The own row's name keeps 80 characters, its day up to the home's today
assert.ok(mineUpkeep.includes('x-model="maintForm.name" maxlength="80"'), 'the own row\'s name');

/** Hooldus (osa 7e) as minu.js draws it: the lead, the household's rows with what an opened one shows, the housekeeper's,
 * the empty line, the suggestions closed and open, the reminders box and the rhythms of the select */
function upkeepView(p) {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const r = (expr, scope) => run(p, expr, scope);
  const suggest = (open) => {
    p.maintShowSuggestions = open;
    const v = r('maintShowSuggestions || !maintenance.items.length')
      ? r('upkeepSuggestions').map((s) => ({ name: r('s.name', { s }), interval: r('intervalLabel(s.intervalMonths)', { s }) })) : [];
    const toggle = r('maintenance.items.length') ? r("maintShowSuggestions ? (t('hideIt')) : (t('fromList'))") : null;
    p.maintShowSuggestions = false;
    return { toggle, list: v };
  };
  return {
    lead: r("maintenanceDue ? (maintenanceDue + t('dueSuffix')) : t('upkeepLead')"),
    mine: r('maintHomeItems.length') ? r('maintHomeItems').map((item) => ({
      name: r('item.name', { item }),
      due: r('dueLabel(item)', { item }),
      tone: r("item.state === 'overdue' ? 'text-err' : item.state === 'due' ? 'text-accent' : 'text-muted'", { item }),
      hint: r('item.hint', { item }) ? r('item.hint', { item }) : null,
      note: r('item.note', { item }) ? r('item.note', { item }) : null,
      interval: r('intervalLabel(m)', { m: item.intervalMonths }),
      lastDone: r('item.lastDoneAt', { item }) ? cap(r('lastDoneLabel(item)', { item })) : null,
      give: r("showProvider && maintenance.provider && item.doer !== 'partner'", { item }) ? r("(t('doneByPrefix')) + providerFirstName", { item }) : null,
      order: r('item.serviceId', { item })
        ? r("!item.orderable ? (t('wantDoer')) : item.doerCategory === 'warranty' ? (t('agreeTime')) : (t('orderVerb'))", { item }) : null,
    })) : [],
    theirs: r('maintProviderItems.length') ? {
      title: r("(showProvider && providerFirstName) || (t('housekeeper'))"),
      rows: r('maintProviderItems').map((item) => ({ name: r('item.name', { item }), interval: r('intervalLabel(item.intervalMonths)', { item }),
        line: cap(r("(item.lastDoneAt ? lastDoneLabel(item) + ' · ' : '') + (t('nextPrefix')) + nextLabel(item)", { item })) })),
    } : null,
    nothing: Boolean(r('!maintenance.items.length && extrasLoaded')),
    suggestions: r('upkeepSuggestions.length') ? { closed: suggest(false), open: suggest(true) } : null,
    reminders: r('maintHomeItems.length') ? Boolean(r('maintenance.remindersEnabled !== false')) : null,
    intervals: r('maintenance.intervals').map((m) => r('intervalLabel(m)', { m })),
  };
}

// Telli (osa 7f): every attribute of the pieces the forms share, the list, the form's head and the forms of Remondimees,
// „Muu soov“ and an extra. TelliTab and TelliForm copy them (the clean and the flowers with osa 7f2), and telliView below
// runs these very expressions: a change here is a change of the app's screen too
const telliSrc = read('assets/js/minu/telli.js');
const telliPart = (from, to) => telliSrc.slice(telliSrc.indexOf(from), telliSrc.indexOf(to, telliSrc.indexOf(from)));
const telliAttrs = (part) => [...part.matchAll(/(x-show|x-text|x-if|:class|:disabled|:aria-pressed|:aria-expanded|:placeholder|:rows|x-for|x-model|@click)="([^"]*)"/g)]
  .map((m) => m[1] + ' ' + m[2]);
assert.deepEqual(telliAttrs(telliPart('function dayFields()', 'export const telliHtml')), [
  "x-text t('orderDay')", ':aria-expanded telliCalOpen', '@click telliCalOpen = !telliCalOpen', "x-text t('otherDay')", 'x-for day in telliSoonDays',
  ":class day.iso === telliDate ? 'is-on' : ''", ':aria-pressed day.iso === telliDate', '@click pickTelliDay(day)', 'x-text day.letter',
  'x-text day.label', 'x-show telliDate && telliSoonDays.every(day => day.iso !== telliDate)', 'x-text whenLine(telliDate, false)',
  'x-show telliCalOpen', '@click shiftTelliMonth(-1)', 'x-text telliMonthLabel', '@click shiftTelliMonth(1)', 'x-for name in telliWeekdays',
  'x-text name', 'x-for cell in telliMonthCells', ':disabled cell.disabled', '@click pickTelliDay(cell)',
  ":class cell.pad ? 'is-pad' : (cell.iso === telliDate ? 'is-on' : '')", ':aria-pressed !cell.pad && cell.iso === telliDate', 'x-text cell.label',
  "x-text t('orderTime')", "@click telliWindow = 'morning'", ":class telliWindow === 'morning' ? 'is-on' : ''",
  ":aria-pressed telliWindow === 'morning'", "x-text t('orderMorning')", "@click telliWindow = 'afternoon'",
  ":class telliWindow === 'afternoon' ? 'is-on' : ''", ":aria-pressed telliWindow === 'afternoon'", "x-text t('orderAfternoon')",
  "@click telliWindow = 'any'", ":class telliWindow === 'any' ? 'is-on' : ''", ":aria-pressed telliWindow === 'any'", "x-text t('orderAny')",
  'x-show !telliGathering', 'x-show !telliGathering', 'x-show canAttachToNextClean', '@click selectTelliWithVisit()',
  ":class telliTiming === 'next' ? 'is-on' : ''", ":aria-pressed telliTiming === 'next'", "x-text t('withNextVisitBtn', { date: nextCleanShort })",
  '@click selectTelliSeparateDay()', ":class telliTiming === 'pick' ? 'is-on' : ''", ":aria-pressed telliTiming === 'pick'",
  "x-text t('pickSeparateDay')", "x-show !canAttachToNextClean || telliTiming === 'pick'", 'x-show inviteUrls[inviteRole]',
  'x-text inviteUrls[inviteRole]', '@click copyHomeInvite(inviteRole)', "x-text inviteDidCopy ? t('copiedWord') : t('copyWord')",
  'x-show inviteError', 'x-text inviteError', 'x-show telliGathering && telliInvitable', "x-text t('inviteLead')", ':disabled !!inviteBusy',
  '@click sendHomeInvite(telliInviteRole)', "x-text inviteBusy ? t('telliSending') : t('inviteSend')",
  'x-show telliGathering && !telliInvitable && !telliNoted', "x-text t('gatherLead')", 'x-show telliNoted && !telliInvitable', "x-text t('noted')",
  'x-for svc in ${listExpr}', '@click setTelliOpen(svc.id)', 'x-text svc.name', 'x-text offerBlurb(svc.id)', 'x-show addonPrice(svc.id)',
  'x-text addonPrice(svc.id)',
], 'the day fields, the invite and the offer rows changed: TelliForm and TelliTab copy them');
assert.deepEqual(telliAttrs(telliPart('<div x-show="!telliOpen">', '<div x-show="telliOpen" x-cloak class="p-sub">')), [
  'x-show !telliOpen', "x-text t('tabServices')", 'x-show extrasLoaded && !serviceRows.length', "x-text t('yoursEmpty')",
  'x-show serviceRows.length', "x-text t('inProgress')", 'x-for row in serviceRows', "@click row.open === 'thread' && openServiceRow(row)",
  'x-text row.name', 'x-show row.meta', 'x-text row.meta', 'x-text row.status',
  "x-text providerFirstName ? t('offersBy', { name: providerFirstName }) : t('offersPlain')", 'x-show extras.provider && extras.provider.priceNote',
  'x-text extras.provider && extras.provider.priceNote', 'x-if canOrderCleanRow', '@click openPaidClean()',
  "x-text nextCleanVisit ? t('extraCleanRow') : t('cleanOnce')", "x-text offerBlurb('extra-clean')", 'x-show cleanRowPrice', 'x-text cleanRowPrice',
  "x-if !showProvider || isOrderable(serviceById('small-repairs'))", "@click setTelliOpen('fix')", "x-text t('orderFix')",
  "x-text offerBlurb('small-repairs')", "x-show addonPrice('small-repairs')", "x-text addonPrice('small-repairs')", 'x-if hasCleaner',
  "@click setTelliOpen('note')", "x-text t('otherWish')", "x-text offerBlurb('note')", 'x-show telliMoreExtras.length',
  ':aria-expanded showMoreExtras', '@click showMoreExtras = !showMoreExtras', "x-text showMoreExtras ? t('moreExtrasHide') : t('moreExtrasShow')",
  'x-show showMoreExtras && telliMoreExtras.length', 'x-show pastRequests.length', '@click showPastOrders = !showPastOrders',
  ':aria-expanded showPastOrders', "x-text showPastOrders ? t('hideIt') : t('orderPast')", 'x-show showPastOrders', 'x-for r in pastRequests',
  '@click openThread(r)', 'x-text r.serviceName', 'x-text requestStatusLabel(r.status, r)', 'x-show telliDone && !telliGathering',
  'x-text telliDone', 'x-show telliError', 'x-text telliError',
], 'the Telli list changed: TelliTab copies it');
assert.deepEqual(telliAttrs(telliPart('<div x-show="telliOpen" x-cloak class="p-sub">', '<form x-show="telliOpen === \'clean\'"')), [
  'x-show telliOpen', '@click setTelliOpen(telliOpen)', "x-text t('tabServices')", 'x-text telliScreenTitle', 'x-show telliError',
  'x-text telliError', 'x-show telliDone && !telliGathering', 'x-text telliDone',
  "x-show telliQuote && telliQuote.unpriced && !showProvider && !telliGathering && telliOpen !== 'note'", "x-text t('noPrice')",
], 'the head of a Telli form changed: TelliForm copies it');
assert.deepEqual(telliAttrs(telliPart('<form x-show="telliOpen === \'fix\'"', '</form>\n        </div>\n    </div>\n</div>`;')), [
  "x-show telliOpen === 'fix'", 'x-show !telliNoted && !(telliGathering && telliInvitable)', "x-text t('orderNote')", 'x-model telliNote',
  ":placeholder t('orderNotePhFix')",
  ":disabled telliBusy || (telliNote || '').trim().length < 5 || (!telliGathering && (!telliDate || (telliQuote && telliQuote.unpriced && !showProvider)))",
  "x-text telliBusy ? t('telliSending') : (telliGathering ? t('wantIt') : telliButtonLabel)", "x-show telliOpen === 'note'",
  "x-text t('noteMessage')", 'x-model telliNote', ":placeholder t('phOther')", ":disabled telliBusy || (telliNote || '').trim().length < 5",
  "x-text telliBusy ? t('telliSending') : t('sendWord')", "x-show telliOpen && telliOpen !== 'clean' && telliOpen !== 'fix' && telliOpen !== 'note'",
  'x-show !telliNoted && !(telliGathering && telliInvitable)', "x-show telliOpen === 'flowers'", "x-text t('bouquet')", "x-text t('amountWord')",
  '@click flowerStep(-5)', ':disabled flowerSum <= 5', 'x-text flowerSumText', '@click flowerStep(5)', ':disabled flowerSum >= 500',
  "x-text t('whenWord')", "x-show telliOpen !== 'flowers'", 'x-show serviceById(telliOpen) && serviceById(telliOpen).description',
  'x-text serviceById(telliOpen) && serviceById(telliOpen).description', "x-text t(telliOpen === 'other' ? 'noteWhatNeed' : 'detailsLabel')",
  'x-model telliNote', ":rows telliOpen === 'other' ? 4 : 3", ':placeholder telliExtraPlaceholder(telliOpen)',
  ":class telliOpen === 'flowers' ? 'p-order-bar is-stack is-flow' : 'mt-6'",
  ":disabled telliBusy || (!telliGathering && (!telliEffectiveDate || (telliOpen === 'other' && (telliNote || '').trim().length < 5) || (telliOpen === 'flowers' && flowerMode === 'tone' && (flowerTone || '').trim().length < 2) || (telliQuote && telliQuote.unpriced && !showProvider)))",
  "x-text telliOpen === 'flowers' ? flowerButtonText : (telliBusy ? t('telliSending') : (telliGathering ? t('wantIt') : telliButtonLabel))",
  "x-show telliOpen === 'flowers' && showProvider && providerFirstName", "x-text t('confirmsFlowers', { name: providerFirstName })",
], 'the forms of Remondimees, „Muu soov“ and an extra changed: TelliForm copies them');
// The fields keep 500 characters, as the server's note
assert.equal((telliSrc.match(/x-model="telliNote" (?::rows="[^"]*" )?(?:rows="\d" )?maxlength="500"/g) || []).length, 3, 'the three note fields keep 500');

// Osa 7f2: the clean form (openPaidClean: its four rhythms and rhythmHint never show), the bouquet, Kokkulepe's flowers,
// Ajad's „Telli koristus“ and Hooldus' „Telli“. TelliForm, DealScreen, TimesScreen and UpkeepScreen copy them, and
// telliView and upkeepView run these expressions
const minuSrc = read('assets/js/minu/minu.js');
const pageSrc = read('minu.html');
const after = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
assert.deepEqual(telliAttrs(telliPart('<form x-show="telliOpen === \'clean\'"', '<form x-show="telliOpen === \'fix\'"')), [
  "x-show telliOpen === 'clean'", 'x-show !telliNoted && !(telliGathering && telliInvitable)',
  'x-show !telliGathering && telliPay && !includedCleanLine', "x-text t('rhythmLabel')", "x-text t('rhythmOnce')",
  'x-show !telliGathering && !includedCleanLine && !telliPay', "x-text t('rhythmLabel')", 'x-show !telliGathering && !includedCleanLine && !telliPay',
  "@click telliRhythm = 'once'", ":class telliRhythm === 'once' ? 'is-on' : ''", ":aria-pressed telliRhythm === 'once'", "x-text t('rhythmOnce')",
  "@click telliRhythm = 'weekly'", ":class telliRhythm === 'weekly' ? 'is-on' : ''", ":aria-pressed telliRhythm === 'weekly'",
  "x-text t('rhythmWeek')", "@click telliRhythm = 'biweekly'", ":class telliRhythm === 'biweekly' ? 'is-on' : ''",
  ":aria-pressed telliRhythm === 'biweekly'", "x-text t('rhythmTwo')", "@click telliRhythm = 'monthly'",
  ":class telliRhythm === 'monthly' ? 'is-on' : ''", ":aria-pressed telliRhythm === 'monthly'", "x-text t('rhythmMonth')",
  "x-show !telliGathering && telliQuote && !telliQuote.unpriced && !telliQuote.cardRequired && telliRhythm === 'once'", "x-text t('giftCovers')",
  "x-show !telliGathering && telliRhythm !== 'once' && !telliPay && !includedCleanLine", "x-text t('rhythmHint')",
  'x-show !telliGathering && visibleTelliAddonRows.length', "x-text t('addonsLabel')", 'x-for row in visibleTelliAddonRows',
  '@click toggleTelliAddon(row.id)', ':aria-pressed !!telliAddons[row.id]', 'x-text addonName(row.serviceId)',
  ":class telliAddons[row.id] ? 'is-on' : ''", 'x-show telliAddons.flowers', "x-text t('bouquet')", "x-text t('amountWord')", '@click flowerStep(-5)',
  ':disabled flowerSum <= 5', 'x-text flowerSumText', '@click flowerStep(5)', ':disabled flowerSum >= 500',
  'x-show !telliGathering && telliQuote && !telliQuote.unpriced && !telliQuote.cardRequired', "x-text t('giftCovers')", 'x-show cleanShownPrice',
  'x-text cleanShownPrice', 'x-show showProvider && providerFirstName', "x-text t('confirmsTime', { name: providerFirstName })",
  ":disabled telliBusy || (!telliGathering && (!telliDate || (telliQuote && telliQuote.unpriced && !showProvider) || (telliAddons.flowers && flowerMode === 'tone' && (flowerTone || '').trim().length < 2)))",
  'x-text cleanButtonText'
], 'the clean form changed: TelliForm copies it');
assert.deepEqual(telliAttrs(telliPart('const choiceButtons', 'function dayFields()')), [
  "@click flowerMode = 'season'", ":class flowerMode === 'season' ? 'is-on' : ''", ":aria-pressed flowerMode === 'season'", "x-text t('addonSeason')",
  "@click flowerMode = 'tone'", ":class flowerMode === 'tone' ? 'is-on' : ''", ":aria-pressed flowerMode === 'tone'", "x-text t('addonTone')",
  "x-show flowerMode === 'tone'", 'x-model flowerTone', ":placeholder t('flowerTonePh')"
], 'the bouquet changed: TelliForm copies it');
assert.deepEqual(telliAttrs(after(minuSrc, '<p class="eyebrow mt-5" x-show="serviceById(\'flowers\')"', 'openVisitFeedback')), [
  "x-show serviceById('flowers')", "x-text t('alsoEach')", "x-show serviceById('flowers')", "@click activeTab = 'extras'; openTelli('flowers')",
  "x-text t('addonFlowers')", "x-text t('addShort')"
], 'Kokkulepe\'s flowers changed: DealScreen copies them');
assert.deepEqual(telliAttrs(after(pageSrc, 'x-show="upcomingBookings.length === 0 && pendingReschedules.length === 0"', '</div>')), [
  'x-show upcomingBookings.length === 0 && pendingReschedules.length === 0', "x-text t('upcomingEmpty')", "@click activeTab = 'extras'; openPaidClean()", "x-text t('orderCleanBtn')"
], 'Ajad\'s empty list changed: TimesScreen copies it');
assert.deepEqual(telliAttrs(after(minuSrc, 'x-show="item.serviceId"', '</button>')), [
  'x-show item.serviceId', '@click orderMaintenance(item)', "x-text !item.orderable ? (t('wantDoer')) : item.doerCategory === 'warranty' ? (t('agreeTime')) : (t('orderVerb'))"
], 'Hooldus\' „Telli“ changed: UpkeepScreen copies it');

/** Telli (osa 7f) as telli.js draws it: the list, the offers with their lines and prices, „Rohkem lisateenuseid“ open and
 * closed, „Varasemad“, and, where the home has a catalogue, each form as it opens: its title, the service it sends, the
 * gathering and the invite, the next clean, the five days and the button with no price, a card price and a floor */
function telliView(p) {
  const r = (expr, scope) => run(p, expr, scope);
  const offer = (svc) => ({ id: svc.id, name: r('svc.name', { svc }), meta: r('offerBlurb(svc.id)', { svc }), side: r('addonPrice(svc.id)', { svc }) });
  const offers = [
    ...r('telliPrimaryExtras').map(offer),
    ...r('telliConnectedPartnerServices').map(offer),
    ...(r("!showProvider || isOrderable(serviceById('small-repairs'))")
      ? [{ id: 'fix', name: r("t('orderFix')"), meta: r("offerBlurb('small-repairs')"), side: r("addonPrice('small-repairs')") }] : []),
    ...(r('hasCleaner') ? [{ id: 'note', name: r("t('otherWish')"), meta: r("offerBlurb('note')"), side: '' }] : []),
  ];
  const more = r('telliMoreExtras').map(offer);
  const label = (quote) => {
    p.telliQuote = quote;
    const text = r('telliButtonLabel');
    p.telliQuote = null;
    return text;
  };
  const form = (id) => {
    Object.assign(p, { telliOpen: id, telliTiming: r('nextCleanDay') ? 'next' : 'pick', telliDone: '', telliNote: '', telliQuote: null });
    const out = {
      id, title: r('telliScreenTitle'), serviceId: r('telliServiceId'), gathering: r('telliGathering'), invitable: r('telliInvitable'),
      role: r('telliInviteRole'), noted: r('telliNoted'), attach: r('canAttachToNextClean'), timing: p.telliTiming, nextShort: r('nextCleanShort'),
      soon: r('telliSoonDays').map((d) => d.letter + ' ' + d.label + ' ' + d.iso),
      label: label(null), labelPay: label({ residentCents: 4550, cardRequired: true, lines: [] }),
      labelFloor: label({ residentCents: 4550, cardRequired: true, lines: [{ covered: false, hint: 'alates 30 €' }] }),
      description: id === 'fix' || id === 'note' ? null : (r('serviceById(telliOpen) && serviceById(telliOpen).description') || null),
      field: id === 'fix' ? r("t('orderNote')") : id === 'note' ? r("t('noteMessage')") : r("t(telliOpen === 'other' ? 'noteWhatNeed' : 'detailsLabel')"),
      placeholder: id === 'fix' ? r("t('orderNotePhFix')") : id === 'note' ? r("t('phOther')") : r('telliExtraPlaceholder(telliOpen)'),
    };
    p.telliOpen = '';
    return out;
  };
  // The clean as openPaidClean opens it (osa 7f2): its row with the form closed, then the form at each kind of quote
  const quotes = {
    none: null,
    card: { residentCents: 14000, cardRequired: true, unpriced: false, lines: [{ covered: false, hint: '60 €' }] },
    gift: { residentCents: 6000, cardRequired: false, unpriced: false, lines: [{ covered: true, hint: '60 €' }] },
    floor: { residentCents: 18500, cardRequired: true, unpriced: false, lines: [{ covered: false, hint: '60 €' }, { covered: false, hint: 'alates 120 €' }] },
    unpriced: { unpriced: true, lines: [] },
  };
  const clean = () => {
    const row = { name: r("nextCleanVisit ? t('extraCleanRow') : t('cleanOnce')"), meta: r("offerBlurb('extra-clean')"), side: r('cleanRowPrice') };
    Object.assign(p, { telliOpen: 'clean', telliPay: true, telliRhythm: 'once', telliQuote: null, flowerAmount: null });
    const at = (q) => {
      p.telliQuote = q;
      return { shown: r('cleanShownPrice'), button: r('cleanButtonText'),
        gift: Boolean(r("!telliGathering && telliQuote && !telliQuote.unpriced && !telliQuote.cardRequired && telliRhythm === 'once'")) };
    };
    const out = {
      row, title: r('telliScreenTitle'), gathering: r('telliGathering'), invitable: r('telliInvitable'),
      rhythm: Boolean(r('!telliGathering && telliPay && !includedCleanLine')), min: r('telliDateMin'),
      addons: r('!telliGathering && visibleTelliAddonRows.length') ? r('visibleTelliAddonRows').map((x) => [x.id, r('addonName(x.serviceId)', { x })]) : [],
      confirms: r('showProvider && providerFirstName') ? r("t('confirmsTime', { name: providerFirstName })") : null,
      quotes: Object.fromEntries(Object.entries(quotes).map(([k, q]) => [k, at(q)])),
      sum: (p.telliQuote = null, r('flowerSum')),
      // The web's bouquet on the clean starts from the clean's sum (flowerShownPrice): kodu_test names the difference
      sumCard: (p.telliQuote = quotes.card, r('flowerSum')),
    };
    Object.assign(p, { telliOpen: '', telliPay: false, telliQuote: null });
    return out;
  };
  // Lilled as its row and Kokkulepe's open it: the sum, the button, the steps at the ends, who brings it
  const flowers = () => {
    Object.assign(p, { telliOpen: 'flowers', telliQuote: null, flowerAmount: null, telliTiming: r('nextCleanDay') ? 'next' : 'pick' });
    const step = (from, delta) => {
      p.flowerAmount = from;
      p.flowerStep(delta);
      const to = p.flowerAmount;
      p.flowerAmount = null;
      return to;
    };
    const out = {
      title: r('telliScreenTitle'), gathering: r('telliGathering'), attach: r('canAttachToNextClean'), sum: r('flowerSum'), button: r('flowerButtonText'),
      steps: [step(500, 5), step(5, -5), step(null, 5), step(null, -5)],
      confirms: r("telliOpen === 'flowers' && showProvider && providerFirstName") ? r("t('confirmsFlowers', { name: providerFirstName })") : null,
      deal: [r("t('alsoEach')"), r("t('addonFlowers')"), r("t('addShort')")],
    };
    p.telliOpen = '';
    return out;
  };
  const toggle = (open) => {
    p.showMoreExtras = open;
    const text = r("showMoreExtras ? t('moreExtrasHide') : t('moreExtrasShow')");
    p.showMoreExtras = false;
    return text;
  };
  return {
    empty: Boolean(r('extrasLoaded && !serviceRows.length')),
    rows: r('serviceRows').map((row) => ({ id: row.id, name: row.name, meta: row.meta, status: row.status, opens: row.open === 'thread' })),
    eyebrow: r("providerFirstName ? t('offersBy', { name: providerFirstName }) : t('offersPlain')"),
    priceNote: r('extras.provider && extras.provider.priceNote') || null,
    cleanRow: Boolean(r('canOrderCleanRow')),
    offers,
    more: more.length ? { closed: toggle(false), open: toggle(true), rows: more } : null,
    past: r('pastRequests').map((x) => ({ name: r('x.serviceName', { x }), pill: r('requestStatusLabel(x.status, x)', { x }) })),
    forms: p.extras.catalogue.length ? [...offers, ...more].map((o) => form(o.id)) : null,
    clean: r('canOrderCleanRow') ? clean() : null,
    flowers: r("serviceById('flowers')") ? flowers() : null,
  };
}

/** Konto and its screens of osa 7a, as minu.js draws them */
function mineAnswer(p) {
  const rows = Object.fromEntries(MINE.rows.map(([id, expr]) => [id, Boolean(run(p, expr))]));
  const title = (pane) => {
    p.minePane = pane;
    const text = p.minePaneTitle;
    p.minePane = '';
    return text;
  };
  return {
    card: { initial: run(p, MINE.initial), name: run(p, MINE.name) || '', address: run(p, MINE.addressShown) ? run(p, MINE.address) : null },
    rows,
    third: Boolean(run(p, MINE.third)),
    names: { deal: run(p, MINE.rowName('deal')), away: run(p, MINE.rowName('away')), awaySide: run(p, MINE.rowSideShown('away')) ? run(p, MINE.rowSide('away')) : null,
      notes: run(p, MINE.rowName('notes')), share: run(p, MINE.rowName('share')), notify: run(p, MINE.rowName('notify')),
      notifySide: run(p, MINE.rowSide('notify')), lang: run(p, MINE.rowName('lang')), langSide: run(p, MINE.rowSide('lang')),
      people: run(p, MINE.rowName('people')), peopleSide: run(p, MINE.rowSideShown('people')) ? run(p, MINE.rowSide('people')) : null,
      partners: run(p, MINE.rowName('partners')), upkeep: run(p, MINE.rowName('upkeep')) },
    titles: { deal: title('deal'), away: title('away'), notes: title('notes'), share: title('share'), notify: title('notify'), lang: title('lang'),
      people: title('people'), partners: title('partners'), upkeep: title('upkeep'), none: title('') },
    deal: { rhythm: run(p, MINE.rhythm), price: run(p, MINE.price), includes: run(p, MINE.includesShown) ? run(p, MINE.includes) : null, write: run(p, MINE.write) },
    share: { lead: run(p, MINE.lead), initial: run(p, MINE.shareInitial), name: run(p, MINE.shareName) || '',
      recommends: run(p, MINE.recommendsShown) ? run(p, MINE.recommends) : null, link: run(p, MINE.linkShown) ? run(p, MINE.link) : null,
      noLink: Boolean(run(p, MINE.noLink)) },
    notify: Boolean(run(p, MINE.checked)),
    notes: {
      lead: run(p, MINE.notesLead),
      filled: run(p, MINE.filledShown) ? run(p, MINE.filled).map((f) => ({ label: run(p, MINE.filledLabel, { f }), text: run(p, MINE.filledText, { f }) })) : [],
      fields: run(p, MINE.fields).map((f) => ({ key: f.key, label: run(p, MINE.fieldLabel, { f }), hint: run(p, MINE.fieldHint, { f }), long: Boolean(run(p, MINE.fieldLong, { f })) })),
      segments: run(p, MINE.segShown)
        ? run(p, MINE.segKinds).map((kind) => ({ label: run(p, MINE.segLabel, { kind }), on: run(p, MINE.segOn, { kind }) === 'is-on' }))
        : null,
    },
    people: peopleView(p),
    partners: partnersView(p),
    upkeep: upkeepView(p),
    away: {
      lead: run(p, MINE.awayLead),
      list: run(p, MINE.awayListShown) ? run(p, MINE.awayList).map((x) => run(p, MINE.awayLine, { p: x })) : [],
      // „Järgmine kuu“ and „See kuu“ on the home's today
      presets: [1, 0].map((offset) => {
        p.presetAwayMonth(offset);
        const r = { from: p.awayFrom, to: p.awayTo };
        p.awayFrom = ''; p.awayTo = '';
        return r;
      }),
    },
  };
}

/** Pere (osa 7d) as minu.js draws it, and with the form open as „Muuda“ leaves it */
function peopleView(p) {
  const list = run(p, MINE.contacts);
  const card = (c, i) => ({ initial: run(p, MINE.cInitial, { c, i }), name: run(p, MINE.cName, { c, i }), line: run(p, MINE.cLine, { c, i }), badge: run(p, MINE.cBadge, { c, i }) });
  const open = (on) => {
    p.contactsEditing = on;
    const r = {
      fields: list.map((c, i) => Boolean(run(p, MINE.cFields, { c, i }))),
      hints: list.map((c, i) => Boolean(run(p, MINE.cHint, { c, i }))),
      roles: list.map((c, i) => run(p, MINE.cRole, { c, i })),
      // „Muuda“ stands in the owner's row with „Lisa inimene“
      edit: Boolean(run(p, MINE.peopleButtons) && run(p, MINE.editShown)),
      save: Boolean(run(p, MINE.saveShown)),
    };
    p.contactsEditing = false;
    return r;
  };
  return {
    lead: run(p, MINE.peopleLead),
    owner: { initial: run(p, MINE.ownerInitial), name: run(p, MINE.ownerName) || '', email: run(p, MINE.ownerEmail) || '', badge: run(p, MINE.ownerBadge) },
    contacts: list.map(card),
    buttons: Boolean(run(p, MINE.peopleButtons)),
    addRests: Boolean(run(p, MINE.addRests)),
    closed: open(false),
    open: open(true),
  };
}

/** Kes sinu kodu eest hoolitseb (osa 7d): the specialists, and the roles to invite with the room above them */
function partnersView(p) {
  return {
    list: run(p, MINE.partnersShown)
      ? run(p, MINE.partners).map((x) => ({ label: run(p, MINE.pLabel, { p: x }), name: run(p, MINE.pName, { p: x }), contact: run(p, MINE.pContact, { p: x }),
        remove: Boolean(run(p, MINE.pRemove, { p: x })) }))
      : [],
    invite: run(p, MINE.inviteShown) ? { space: run(p, MINE.inviteSpace), roles: run(p, MINE.roles).map((c) => ({ id: c.id, label: run(p, MINE.roleLabel, { c }) ?? null })) } : null,
  };
}

/** „Salvesta“ on Pere, „Eemalda“ on a specialist and a role's invite link with its copy, after an answer (osa 7d). The
 * form holds a saved person, a new one from „Lisa inimene“ and a new one with a phone alone */
async function peopleAnswer(c) {
  const p = homeFor({ me: { order: { timeZone: 'Europe/Tallinn' }, viewer: { primary: true } }, extras: { maxContacts: 6 } }, c.lang);
  Object.assign(p, { token: '', contactsEditing: true, contactsSaved: false, contactsError: '', inviteError: '', inviteDidCopy: false, contacts: [
    { id: 'k1', name: 'Jaan Maasikas', email: 'jaan@example.com', phone: '', notify: true, role: 'household' },
    { id: 'new-ab12cd', name: 'Liis Lepp', email: 'liis@example.com', phone: '+372 5555 1234', notify: true, role: 'tenant' },
    { id: 'new-ef34gh', name: '', email: '', phone: '', notify: true },
  ] });
  let request = null;
  let reloaded = false;
  let shared = null;
  let copied = null;
  p.loadExtras = async () => { reloaded = true; };
  const keep = { fetch: globalThis.fetch, confirm: globalThis.confirm, setTimeout: globalThis.setTimeout, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    error: console.error };
  // disconnectPartner logs a lost answer and says nothing
  console.error = () => {};
  globalThis.fetch = async (url, init) => {
    request = { url, ...JSON.parse(init.body) };
    if (c.status === 0) throw new TypeError('Failed to fetch');
    return { ok: c.status >= 200 && c.status < 300, status: c.status, json: async () => c.data };
  };
  globalThis.confirm = () => true;
  // „Salvestatud“ goes after three seconds; the answer is read before
  globalThis.setTimeout = () => 0;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true,
    value: { share: async (x) => { shared = x; }, clipboard: { writeText: async (x) => { copied = x; } } } });
  try {
    if (c.kind === 'save') await p.saveContacts();
    else if (c.kind === 'disconnect') await p.disconnectPartner({ category: 'handyman' });
    else {
      await p.sendHomeInvite('handyman');
      await p.copyHomeInvite('handyman');
    }
  } finally {
    Object.assign(globalThis, { fetch: keep.fetch, confirm: keep.confirm, setTimeout: keep.setTimeout });
    console.error = keep.error;
    Object.defineProperty(globalThis, 'navigator', keep.navigator);
  }
  if (c.kind === 'save') return { request, error: p.contactsError, saved: p.contactsSaved, editing: p.contactsEditing, contacts: p.contacts };
  if (c.kind === 'disconnect') return { request, reloaded };
  return { request, error: p.inviteError, url: p.inviteUrls.handyman || null, shared, copied, copiedWord: p.inviteDidCopy };
}

/** A Hooldus press after an answer (osa 7e): what it sent, the line under the own row, and what a 200 leaves. The row is
 * „Ventilatsiooni filtrid“, the own row's name typed with spaces round it */
async function upkeepAnswer(c) {
  const item = { id: 'm1', name: 'Ventilatsiooni filtrid', intervalMonths: 6, doneBy: 'home', doer: 'home', state: 'overdue', nextDueAt: '2026-12-01' };
  const p = homeFor({ me: { order: { timeZone: 'Europe/Tallinn' } },
    extras: { maintenance: { items: [item], suggestions: [], intervals: [1, 2, 3, 6, 12, 24], today: '2026-12-11', provider: { name: 'Kristi Kask' }, remindersEnabled: true } } }, c.lang);
  p.token = '';
  if (c.kind === 'own') Object.assign(p, { maintAdding: true, maintForm: { name: '  Rõduukse tihend  ', intervalMonths: 3, lastDoneAt: '2026-11-02' } });
  if (c.kind === 'ownNoDate') Object.assign(p, { maintAdding: true, maintForm: { name: 'Kraanikausi sifoon', intervalMonths: 12, lastDoneAt: '' } });
  if (c.kind === 'doneOn') Object.assign(p, { maintDoneFor: 'm1', maintDoneDate: '2026-12-01' });
  let request = null;
  const keep = { fetch: globalThis.fetch, confirm: globalThis.confirm };
  globalThis.fetch = async (url, init) => {
    request = { url, ...JSON.parse(init.body) };
    if (c.status === 0) throw new TypeError('Failed to fetch');
    return { ok: c.status >= 200 && c.status < 300, status: c.status, json: async () => c.data };
  };
  globalThis.confirm = () => true;
  try {
    if (c.kind === 'suggest') await p.addSuggestion({ id: 'gutters' });
    else if (c.kind === 'own' || c.kind === 'ownNoDate') await p.addCustomMaintenance();
    else if (c.kind === 'done') await p.markMaintenanceDone(item);
    else if (c.kind === 'doneOn') await p.markMaintenanceDone(item, p.maintDoneDate);
    else if (c.kind === 'interval') await p.changeInterval(item, '12');
    else if (c.kind === 'give') await p.assignMaintenance(item, 'provider');
    else if (c.kind === 'take') await p.assignMaintenance(item, 'home');
    else await p.removeMaintenance(item);
  } finally {
    Object.assign(globalThis, keep);
  }
  return { request, error: p.maintError, merged: c.status === 200 && p.extras.maintenance === c.data.maintenance,
    adding: p.maintAdding, form: p.maintForm, doneFor: p.maintDoneFor };
}

/** A Telli form's button (osa 7f) on the case's home: what submitTelli sends, and what the form says and keeps after
 * the answer; a card payment is where the page goes */
async function telliAnswer(c, setNow) {
  setNow(at(c.now));
  const p = homeFor(c.home, c.lang);
  Object.assign(p, { token: 't', telliOpen: c.open, telliPanel: c.open, telliTiming: c.timing, telliDate: c.date, telliWindow: c.window, telliNote: c.note });
  // The clean opens as openPaidClean leaves it; its add-ons and the bouquet as the case turns them (osa 7f2)
  if (c.open === 'clean') Object.assign(p, { telliPay: true, telliRhythm: 'once' });
  for (const id of c.addons || []) p.telliAddons[id] = true;
  Object.assign(p, { flowerMode: c.flowerMode || 'season', flowerTone: c.flowerTone || '', flowerAmount: c.flowerAmount ?? null });
  let request = null, loads = 0, paid = null;
  p.loadExtras = async () => { loads++; };
  const keep = { fetch: globalThis.fetch, location: globalThis.window.location };
  globalThis.window.location = { assign: (url) => { paid = url; } };
  globalThis.fetch = async (url, init) => {
    request = { url, ...JSON.parse(init.body) };
    if (c.status === 0) throw new TypeError('Failed to fetch');
    return { ok: c.status >= 200 && c.status < 300, status: c.status, json: async () => c.data };
  };
  try {
    await p.submitTelli();
  } finally {
    globalThis.fetch = keep.fetch;
    globalThis.window.location = keep.location;
  }
  return { request, done: p.telliDone, error: p.telliError, open: p.telliOpen, note: p.telliNote, loads, paid,
    addons: Object.keys(p.telliAddons).filter((id) => p.telliAddons[id]) };
}

/** Run a template expression on the page as Alpine does: names resolve on the page, `this` is the page */
function run(page, expr, scope = {}) {
  const names = Object.keys(scope);
  return new Function('page', ...names, `with (page) { return (${expr}); }`)(page, ...names.map((n) => scope[n]));
}

/** The resident dictionary as the browser merges it: the served kodu.js, dict.js, telli.js and minu.js (keeled.test.js) */
function residentDict(sandbox) {
  const dict = {};
  const box = { dict, add(partial) { Object.assign(dict, partial); } };
  vm.createContext(box);
  vm.runInContext(read('assets/js/minu/dict.js')
    .replace(/^export\s+const\s+dict\s*=/m, 'Object.assign(dict,')
    .replace(/\};\s*export\s+function\s+add[\s\S]*$/m, '});'), box);
  for (const rel of ['assets/js/minu/telli.js', 'assets/js/minu/minu.js']) {
    const raw = read(rel).replace(/^import\s+[^\n]+$/gm, '');
    vm.runInContext(raw.slice(0, raw.indexOf('\n});') + 4), box);
  }
  return { ...sandbox.SUKODA_MINU.dict, ...box.dict };
}

/** window as main.js and the classic kodu.js leave it, in this realm: a vm context has its own Date, which the fake clock misses */
async function loadPage() {
  const { formatUpcoming, formatRecord } = await import(pathToFileURL(path.join(root, 'assets/js/kuupaev.mjs')).href);
  const main = read('assets/js/main.js');
  const window = { scrollTo() {} };
  new Function('window', 'formatUpcoming', 'formatRecord', 'clockText', main.slice(main.indexOf('const TALLINN_TIME_ZONE'), main.indexOf('window.Alpine')))(window, formatUpcoming, formatRecord, require('../lib/riik').clockText);
  window.SUKODA_SHORT_ADDRESS = require('../lib/aadress').shortAddress;
  window.SUKODA_ET = require('../lib/et-name');
  const bucket = {};
  new Function('globalThis', read('public/assets/js/minu/kodu.js'))(bucket);
  window.SUKODA_MINU = { pickNextThing: bucket.SUKODA_MINU.pickNextThing, dict: residentDict(bucket) };
  globalThis.window = window;
}

/** A home as loadProfile and loadExtras leave it; `extras: null` is a home whose extras have not come. A copy of their
 * assignments, not a run of them: a change to how loadProfile filters bookings is not seen here */
function homeFor(home, lang) {
  const { me, extras } = home;
  const p = {
    lang, langs: LANGUAGES, order: me.order, viewer: me.viewer || null, bookings: me.bookings || [],
    homeProfile: me.order.homeProfile ? { ...pageValue('homeProfile'), ...me.order.homeProfile } : pageValue('homeProfile'),
    extras: { ...pageValue('extras'), ...(extras || {}) },
    extrasLoaded: Boolean(extras),
    contacts: JSON.parse(JSON.stringify(me.order.contacts || [])), contactsEditing: false, contactsSaving: false,
    inviteBusy: '', inviteUrls: {}, inviteRole: '',
    maintAdding: false, maintForm: pageValue('maintForm'), maintDoneFor: null, maintDoneDate: '', maintBusy: '', maintError: '',
    maintShowSuggestions: false, maintOpen: null, upkeepOpen: true,
    telliOpen: '', telliPanel: 'clean', telliWindow: 'morning', telliTiming: 'next', telliNote: '', telliDate: '', telliQuote: null,
    telliDone: '', telliError: '', telliBusy: false, telliPay: false, telliRhythm: 'once', telliAddons: { flowers: false, windows: false, linens: false, 'appliance-care': false },
    telliAddonRows: pageValue('telliAddonRows'),
    flowerMode: 'season', flowerTone: '', flowerAmount: null, showMoreExtras: false, showPastOrders: false, inviteDidCopy: false, inviteError: '',
  };
  for (const name of METHODS) {
    const m = pageMethod(name);
    if (m.get) Object.defineProperty(p, name, { get: m.fn, configurable: true }); else p[name] = m.fn;
  }
  globalThis.window.SUKODA_TIME.useZone(me.order.timeZone, me.order.country);
  return p;
}

const at = (iso) => new Date(iso).getTime();

/** Everything Kodu and Ajad show for one home at one moment in one language; `setNow` moves the fake clock */
function viewAnswers(home, view, setNow) {
  setNow(at(view.now));
  const p = homeFor(home, view.lang);
  const visit = p.homeVisit();
  assert.equal(Boolean(run(p, EXPR.visitAway)), Boolean(p.nextThing.away), 'the away line reads nextThing.away');
  return {
    title: p.homeTitle(),
    shown: { title: run(p, EXPR.titleShown), visit: Boolean(run(p, EXPR.visitShown)), next: run(p, EXPR.nextShown), calendar: Boolean(run(p, EXPR.calendarBox) && run(p, EXPR.calendarShown)) },
    emergency: run(p, EXPR.emergency) || null,
    next: p.nextThing,
    visit: visit && { id: visit.id, clock: run(p, EXPR.visitClock).join(''), day: run(p, EXPR.visitDay), cleaner: p.cleanerFirst(visit), label: p.visitLabel(visit) },
    last: p.lastVisit ? p.lastVisit.id : null,
    cards: {
      last: run(p, EXPR.lastShown) ? run(p, EXPR.lastLine) : null,
      write: run(p, EXPR.writeShown) ? run(p, EXPR.writeText) : null,
    },
    notes: { write: noteAnswer(p, null), last: p.lastVisit ? noteAnswer(p, p.lastVisit) : null },
    times: {
      pending: p.pendingReschedules.map((r) => run(p, EXPR.pendingAsked, { request: r })),
      pendingLine: run(p, EXPR.pendingLine),
      empty: run(p, EXPR.timesEmpty),
      upcoming: p.upcomingBookings.map((b) => ({ id: b.id, line: run(p, EXPR.upcomingLine, { booking: b }), meta: run(p, EXPR.upcomingMeta, { booking: b }), newTime: newTimeAnswer(p, b) })),
      newTimeMin: p.minRequestDate,
      past: p.pastBookings.map((b) => ({ id: b.id, date: run(p, EXPR.pastDate, { booking: b }), meta: run(p, EXPR.pastMeta, { booking: b }), note: b.completedNote || '',
        feedback: Boolean(run(p, EXPR.pastFeedback, { booking: b })) })),
    },
    threads: (p.extras.requests || []).map((r) => threadAnswer(p, r)),
    mine: mineAnswer(p),
    telli: telliView(p),
  };
}

/** „Muuda aega“ opened on a visit (osa 6c): the day and the time it starts with, and the line over the fields */
function newTimeAnswer(p, b) {
  p.dialogOpened = () => {};
  p.openPropose(b);
  return { date: p.proposeDate, time: p.proposeTime, line: PROPOSE.when.map((e) => run(p, e)).join('') };
}

/** The note screen (osa 6d) opened from a card or a done row; `visit` null is „Kirjuta {nimi}“. submitRequest builds its
 * body before its first await: a fetch that never answers records it and leaves the page sending, so `requestProcessing`
 * is put back. The 500-unit cut is kept as its length and its end */
function noteAnswer(p, visit) {
  // ownServiceRows is the page's own getter since osa 7f
  Object.assign(p, { dialogOpened() {}, refreshQuote() {}, loadExtras() {}, token: 't', requestProcessing: false });
  p.openVisitFeedback(visit);
  const locked = ['', 'abcd', 'abcde', '   abcd   '].map((text) => {
    p.requestNote = text;
    return Boolean(run(p, NOTE.locked));
  });
  const body = (text) => {
    let sent = null;
    const keep = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      sent = { url, ...JSON.parse(init.body) };
      return new Promise(() => {});
    };
    p.requestNote = text;
    p.submitRequest();
    globalThis.fetch = keep;
    p.requestProcessing = false;
    return sent;
  };
  const long = body('Aitäh! ' + 'a'.repeat(600));
  const answer = {
    eyebrow: run(p, NOTE.eyebrow),
    title: run(p, NOTE.title),
    lead: run(p, NOTE.lead),
    notOrderable: Boolean(run(p, NOTE.notOrderable)),
    label: run(p, NOTE.label),
    placeholder: p.requestPlaceholder,
    foot: run(p, NOTE.foot),
    button: run(p, NOTE.button),
    locked,
    body: body('  Aitäh, kõik oli hea  '),
    long: { length: long.note.length, end: long.note.slice(-12) },
  };
  const done = (providerName) => {
    p.requestDone = { success: true, request: { id: 'rq' }, providerName };
    return { title: run(p, NOTE.doneTitle), name: run(p, NOTE.doneName), body: run(p, NOTE.doneBody), open: Boolean(run(p, NOTE.openShown)) };
  };
  answer.done = done('Kristi Kask');
  answer.doneNoName = done('');
  Object.assign(p, { requestService: null, requestDone: null, feedbackVisit: null, requestNote: '' });
  return answer;
}

/** A request's thread as the dialog shows it (osa 6b): `threadDeclinesOffer` only changes the placeholder */
function threadAnswer(p, r) {
  p.viewRequest = r;
  p.threadDeclinesOffer = false;
  const placeholder = run(p, THREAD.placeholder);
  p.threadDeclinesOffer = true;
  const placeholderOffer = run(p, THREAD.placeholder);
  return {
    id: r.id,
    dot: run(p, THREAD.dot),
    eyebrow: run(p, THREAD.eyebrow),
    title: run(p, THREAD.title) ?? '',
    sent: run(p, THREAD.sent),
    when: run(p, THREAD.whenShown) ? run(p, THREAD.when) : null,
    price: run(p, THREAD.priceShown) ? run(p, THREAD.price) : null,
    access: run(p, THREAD.accessShown) ? run(p, THREAD.access) : null,
    messages: run(p, THREAD.messages).map((m) => ({
      name: run(p, THREAD.name, { m }),
      time: run(p, THREAD.timeShown, { m }) ? run(p, THREAD.time, { m }) : '',
      text: run(p, THREAD.text, { m }),
      boxed: Boolean(run(p, THREAD.boxed, { m })),
    })),
    form: Boolean(run(p, THREAD.form)),
    withdraw: Boolean(run(p, THREAD.withdraw)),
    placeholder,
    placeholderOffer,
  };
}

/** A server's answer as a screen says it (minu.html failText through errText); `fallback` is a dictionary key */
function errAnswer(c) {
  const p = homeFor({ me: { order: { timeZone: 'Europe/Tallinn' } }, extras: null }, c.lang);
  return p.failText({ status: c.status }, c.data, p.t(c.fallback));
}

/** What „Märgi eemalolek“ or „Eemalda“ says after the server's answer (minu.html addAway, removeAway): its fetch answers
    with the case, the load after it and the question are stubbed */
async function awayAnswer(c, setNow) {
  setNow(at(c.now));
  const p = homeFor({ me: { order: { timeZone: c.zone } }, extras: null }, c.lang);
  Object.assign(p, { token: '', awayFrom: '2026-12-20', awayTo: '', awayNote: 'Oleme maal', awayProcessing: false, awayRemoving: '', awayError: '', awayDone: '' });
  p.loadProfile = async () => {};
  const keep = { fetch: globalThis.fetch, confirm: globalThis.confirm };
  let request = null;
  // Status 0: no answer, the fetch throws
  globalThis.fetch = async (url, init) => {
    request = { url, ...JSON.parse(init.body) };
    if (c.status === 0) throw new TypeError('Failed to fetch');
    return { ok: c.status >= 200 && c.status < 300, status: c.status, json: async () => c.data };
  };
  globalThis.confirm = () => true;
  try {
    if (c.kind === 'add') await p.addAway(); else await p.removeAway({ id: 'p1' });
  } finally {
    Object.assign(globalThis, keep);
  }
  return { done: p.awayDone, error: p.awayError, request };
}

/** The Kodu card's long day and the visit card's weekday line, in a zone at a moment */
function dateAnswer(c, setNow) {
  setNow(at(c.now));
  const p = homeFor({ me: { order: { timeZone: c.zone } }, extras: null }, c.lang);
  return { long: p.formatDate(c.at), day: p.homeWeekdayDate(c.at) };
}

// ---- The tests ----

const FIXTURE = JSON.parse(read('functions/test/fixtures/kodu-next.json'));

test('the app\'s copy of Kodu and Ajad answers as minu.html does', async (t) => {
  await loadPage();
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const views = FIXTURE.homes.flatMap((h) => h.views);
  assert.ok(FIXTURE.homes.length >= 25 && views.length >= 40);
  for (const kind of ['unpaid', 'proposal', 'visit', 'request', 'away', 'loading', 'profile', 'calm']) {
    assert.ok(views.some((v) => v.want.next.kind === kind), `a card of kind ${kind}`);
  }
  for (const { code } of LANGUAGES) assert.ok(views.some((v) => v.lang === code), `a view in ${code}`);
  assert.ok(new Set(FIXTURE.homes.map((h) => h.me.order.timeZone)).size >= 2, 'homes in two zones');
  assert.ok(views.some((v) => v.want.next.pending === true), 'a new time waiting');
  assert.ok(FIXTURE.homes.some((h) => h.extras === null && h.views.some((v) => v.want.next.kind === 'visit')), 'a visit before the extras come');
  for (const home of FIXTURE.homes) {
    for (const view of home.views) assert.deepEqual(viewAnswers(home, view, setNow), view.want, `${home.name}, ${view.lang} ${view.now}`);
  }
  assert.ok(FIXTURE.dates.length >= 19 * LANGUAGES.length);
  assert.ok(new Set(FIXTURE.dates.map((c) => c.zone)).size >= 2, 'dates in two zones');
  assert.ok(FIXTURE.dates.some((c) => /\d{4}/.test(c.want.long)) && FIXTURE.dates.some((c) => !/\d{4}/.test(c.want.long)), 'dates with and without a year');
  for (const c of FIXTURE.dates) assert.deepEqual(dateAnswer(c, setNow), c.want, `${c.lang} ${c.at} ${c.zone}`);
  // Osa 6b: a thread in every state, a specialist's message in its box, and the error sentences
  const threads = views.flatMap((v) => v.want.threads);
  for (const s of ['Ootab vastust', 'Kinnitatud', 'Tehtud', 'Vastatud', 'Vajab uut aega', 'Üle vaadatud', 'Tühistatud']) {
    assert.ok(threads.some((th) => th.eyebrow.startsWith(s)), `a thread „${s}“`);
  }
  assert.ok(threads.some((th) => th.messages.some((m) => m.boxed)) && threads.some((th) => th.messages.some((m) => m.name === 'SUKODA')));
  // The note and the answer stand for empty messages, the answer with its time; a dot of „other“; a message without a time
  assert.ok(threads.filter((th) => th.messages.length === 2 && th.messages[1].boxed && th.messages[1].time).length >= 4, 'note and answer with a time');
  // Each of the answer's four time fields, and two of them on one wish (their order decides)
  const answered = FIXTURE.homes.flatMap((h) => h.extras?.requests || []).filter((r) => !(r.messages || []).some((m) => m.text) && r.providerMessage);
  for (const k of ['answeredAt', 'confirmedAt', 'completedAt', 'declinedAt']) assert.ok(answered.some((r) => r[k]), `an answer timed by ${k}`);
  assert.ok(answered.some((r) => r.answeredAt && r.confirmedAt) && answered.some((r) => r.answeredAt && r.declinedAt), 'two answer times on one wish');
  assert.ok(threads.some((th) => th.dot === 'bg-muted-light') && threads.some((th) => th.messages.some((m) => !m.time)));
  // The same thread in the same language at the same moment reads its times in the home's zone
  const threadsOf = (name) => FIXTURE.homes.find((h) => h.name === name).views.flatMap((v) => v.want.threads.map((th) => ({ ...th, lang: v.lang, now: v.now })));
  const tallinn = threadsOf('threads in every state');
  assert.ok(threadsOf('threads in New York').some((a) => tallinn.some((b) => b.id === a.id && b.lang === a.lang && b.now === a.now
    && b.messages.map((m) => m.time).join() !== a.messages.map((m) => m.time).join())), 'message times differ by zone');
  // Every technical word of errText, and a 429 whose map has neither the page's language nor et
  const technical = FIXTURE.errors.map((c) => typeof c.data?.error === 'string' ? c.data.error.toLowerCase() : '').join('|');
  for (const w of ['exception', 'firestore', 'undefined', 'token', 'forbidden', 'method not allowed', 'invalid category', 'unknown action']) assert.ok(technical.includes(w), `an error with „${w}“`);
  assert.ok(FIXTURE.errors.some((c) => c.status === 429 && c.data?.error && typeof c.data.error === 'object' && !c.data.error[c.lang] && !c.data.error.et), 'a 429 in another language');
  assert.ok(FIXTURE.errors.some((c) => typeof c.data?.error === 'string' && c.data.error.length === 199) && FIXTURE.errors.some((c) => typeof c.data?.error === 'string' && c.data.error.length === 200), 'the 200-character edge');
  assert.ok(FIXTURE.errors.some((c) => c.data?.error && typeof c.data.error === 'object' && !c.data.error[c.lang] && c.data.error.et), 'a map without the page language falls back to et');
  assert.ok(FIXTURE.errors.length >= 38);
  // Osa 6c: „Muuda aega“ starts on the visit's day, or on tomorrow for a visit before it; in a zone, near midnight, in summer
  const starts = views.flatMap((v) => v.want.times.upcoming.map((u) => ({ ...u, min: v.want.times.newTimeMin, now: v.now, zone: v.zone })));
  assert.ok(starts.length >= 40 && starts.every((u) => u.newTime.date >= u.min), 'never before tomorrow');
  assert.ok(starts.some((u) => u.newTime.date === u.min) && starts.some((u) => u.newTime.date > u.min));
  assert.ok(starts.some((u) => u.newTime.time >= '23:00' || u.newTime.time <= '01:00'), 'a start near midnight');
  const newTimeOf = (name, id) => FIXTURE.homes.find((h) => h.name === name).views[0].want.times.upcoming.find((u) => u.id === id).newTime;
  assert.equal(newTimeOf('a summer visit seen in winter', 'b-summer').time, '09:00', 'summer time in Tallinn, seen in winter');
  assert.equal(newTimeOf('a summer visit in New York', 'b-summer-ny').date, '2027-06-30', 'the home\'s day, not the UTC day');
  assert.equal(newTimeOf('a summer visit seen in winter', 'b-today').date, '2026-12-12', 'a visit today starts on tomorrow');
  for (const c of FIXTURE.errors) assert.equal(errAnswer(c), c.want, JSON.stringify(c.data));
  // Osa 6d: the name declines in Estonian only; the tag is the home's day with its year; the cut; a home with no
  // housekeeper; a partner's name; a done visit with no time; a cancelled done row has no link
  const named = views.filter((v) => v.want.cards.write);
  assert.ok(named.some((v) => v.lang === 'et' && v.want.cards.write === 'Kirjuta Peetrile'), 'the Estonian allative');
  assert.ok(named.filter((v) => v.lang !== 'et').length >= 6 && named.filter((v) => v.lang !== 'et').every((v) => !/Peetri|Kristile/.test(v.want.cards.write)));
  const noteOf = (name, lang) => FIXTURE.homes.find((h) => h.name === name).views.find((v) => v.lang === lang).want.notes;
  assert.ok(noteOf('a note in New York late at night', 'et').last.body.note.startsWith('[2. detsember 2026] '), 'the New York day, not the UTC day');
  assert.ok(noteOf('a note in Tallinn after midnight', 'et').last.body.note.startsWith('[3. detsember 2026] '), 'the Tallinn day after midnight');
  assert.match(noteOf('the last visit was last year', 'et').last.lead, /2025/);
  assert.equal(noteOf('a note in Tallinn after midnight', 'et').write.body.note, 'Aitäh, kõik oli hea', 'no tag without a visit');
  assert.ok(views.every((v) => v.want.notes.write.long.length === 500));
  assert.ok(views.some((v) => JSON.stringify(v.want.notes.write.locked) === '[true,true,false,true]'), 'five characters after the trim');
  assert.ok(views.some((v) => v.want.cards.last) && views.some((v) => v.want.last && !v.want.cards.last), 'the last visit card shown and held back');
  const free = noteOf('a past visit and no housekeeper now', 'et');
  assert.ok(free.last.notOrderable && free.last.button === 'Soovin seda' && !free.last.locked[0], 'the web sends an empty note with no housekeeper');
  assert.ok(FIXTURE.homes.find((h) => h.name === 'a past visit and no housekeeper now').views.every((v) => v.want.times.past.every((r) => !r.feedback)));
  assert.equal(noteOf('a partner\'s name on the note', 'et').write.eyebrow, 'Sõnum · Puhas Kodu');
  assert.equal(noteOf('a partner\'s name the home does not see', 'et').write.eyebrow, 'Sõnum', 'hidden where the home does not see its partner');
  assert.ok(noteOf('a done visit with no time', 'et').last.body.note === 'Aitäh, kõik oli hea' && noteOf('a done visit with no time', 'et').last.title === 'Tagasiside koduhoidjale');
  assert.ok(views.some((v) => v.want.times.past.some((r) => r.id === 'b-cxp' && !r.feedback)) && views.some((v) => v.want.times.past.some((r) => r.feedback)));
  assert.ok(views.some((v) => v.want.notes.write.done.body !== v.want.notes.write.doneNoName.body), 'a done body with the name');
  // Osa 7a: every row that can hide is shown and hidden, the third group too; the cases of the name in Estonian only;
  // the rhythm from the schedule, the package and neither; both prices; the box off; a link and none
  const mine = views.map((v) => ({ ...v.want.mine, lang: v.lang }));
  for (const id of ['deal', 'away', 'share', 'partners', 'handover', 'delete']) {
    assert.ok(mine.some((m) => m.rows[id]) && mine.some((m) => !m.rows[id]), `the row ${id} shown and hidden`);
  }
  assert.ok(mine.some((m) => m.third) && mine.some((m) => !m.third), 'the third group shown and hidden');
  assert.ok(mine.some((m) => m.lang === 'et' && m.names.deal === 'Kokkulepe Peetriga' && m.names.share === 'Soovita Peetrit' && m.share.lead.startsWith('Peetril ')));
  assert.ok(mine.some((m) => m.lang === 'et' && m.titles.share === 'Soovita Toomast' && m.deal.write === 'Kirjuta Toomasele, kui midagi muutub'), 'the order\'s name after a space first');
  assert.ok(mine.filter((m) => m.lang !== 'et').every((m) => !/Peetri|Kristi(ga|t|l|le)\b|Toomase/.test(JSON.stringify(m))), 'no Estonian case in another language');
  assert.ok(mine.some((m) => m.lang === 'et' && m.deal.rhythm === 'Igal nädalal, esmaspäev 10:00') && mine.some((m) => m.deal.rhythm === 'Kaks korda kuus')
    && mine.some((m) => m.deal.rhythm === 'Kokkuleppel') && mine.some((m) => m.deal.rhythm === 'Kolmapäev 08:30'), 'the rhythm');
  assert.ok(mine.some((m) => m.deal.price === '45 € kord') && mine.some((m) => m.deal.price === 'Sisaldub paketis') && mine.some((m) => m.deal.price === ''), 'the price');
  assert.ok(mine.some((m) => m.deal.includes === '4 tundi korraga') && mine.some((m) => m.deal.includes === null));
  assert.ok(mine.some((m) => m.names.notifySide === 'Väljas' && !m.notify) && mine.some((m) => m.notify), 'the reminders off and on');
  assert.ok(mine.some((m) => m.share.link) && mine.some((m) => m.share.noLink) && mine.some((m) => m.share.recommends === null), 'a link and none');
  assert.ok(mine.some((m) => m.card.address === null) && mine.some((m) => m.card.initial === '?') && mine.some((m) => m.share.initial === '?'));
  // Review 7a: each branch named by its home, so a condition cannot change while another home keeps the floor green
  const homeMine = (name) => FIXTURE.homes.find((h) => h.name === name).views.map((v) => v.want.mine);
  assert.ok(homeMine('konto: an hourly price and an unknown rhythm').every((m) => m.deal.price === '35 € tund' && m.deal.includes === null
    && ['Kokkuleppel', 'As agreed'].includes(m.deal.rhythm)), 'a price not in the package is not „included“; an unknown rhythm reads „Kokkuleppel“');
  assert.ok(homeMine('konto: partners from the server alone').every((m) => m.rows.partners && m.third && !m.rows.deal), 'partners from the server\'s list alone');
  assert.ok(homeMine('konto: an owner who can invite').every((m) => m.rows.partners && !m.rows.deal), 'an owner with roles to invite and no partners');
  assert.ok(['once', 'weekly'].every((p) => FIXTURE.homes.some((h) => h.me.order && h.me.order.package === p && !h.me.order.schedule)), 'the named packages with no schedule');
  // Osa 7c: the row on a paid home with periods and with none, before the extras too; the presets at the turn of the year
  // in Tallinn and New York and in a leap February; every answer of „Märgi eemalolek“ and „Eemalda“
  assert.ok(homeMine('eemal: two periods on a paid home').every((m) => m.rows.away && m.away.list.length === 2 && m.names.awaySide.includes(m.away.list[1])));
  assert.ok(homeMine('eemal: a paid home before the extras').every((m) => m.rows.away && m.names.awaySide === 'Lisa kuupäevad' && !m.away.list.length));
  assert.deepEqual(homeMine('eemal: the turn of the year in Tallinn')[0].away.presets, [{ from: '2027-02-01', to: '2027-02-28' }, { from: '2027-01-01', to: '2027-01-31' }]);
  assert.deepEqual(homeMine('eemal: the turn of the year in New York')[0].away.presets, [{ from: '2027-01-01', to: '2027-01-31' }, { from: '2026-12-31', to: '2026-12-31' }]);
  assert.equal(homeMine('eemal: a leap February')[0].away.presets[0].to, '2028-02-29');
  const aways = FIXTURE.aways;
  for (const kind of ['add', 'remove']) {
    assert.ok(aways.some((c) => c.kind === kind && c.want.done) && aways.some((c) => c.kind === kind && c.want.error), `${kind} said and failed`);
  }
  assert.ok(aways.some((c) => /Akende pesu .*, /.test(c.want.done)) && aways.some((c) => c.zone !== 'Europe/Tallinn' && c.data?.kept?.length), 'two kept visits, and one in New York');
  assert.ok(['add', 'remove'].every((kind) => aways.some((c) => c.kind === kind && c.status === 0)), 'no answer at all, both');
  assert.equal(homeMine('eemal: a December period in Auckland')[0].away.list.length, 1, 'a period at UTC+13');
  assert.ok([0, 1, 3].every((n) => aways.some((c) => c.kind === 'add' && c.status === 200 && (c.data.cancelled || []).length === n)), 'none, one and many cancelled');
  assert.ok(aways.some((c) => c.kind === 'remove' && c.data.restored > 0) && aways.some((c) => c.kind === 'remove' && c.data.restored === 0), 'restored and not');
  for (const c of aways) assert.deepEqual(await awayAnswer(c, setNow), c.want, `${c.kind} ${c.lang} ${c.status}`);
  // Osa 7d: the owner, a member whose address is in capitals and the tenant see their own badges; six people rest
  // „Lisa inimene“; a phone alone has no badge of its own; specialists with and without „Eemalda“, a company, no line;
  // the housekeeper before the extras; two roles to invite after the list and none for a member
  const owner = homeMine('pere: an owner with three people')[0];
  assert.deepEqual(owner.people.contacts.map((c) => c.badge), ['Pere', 'Üürnik', 'Pere']);
  assert.ok(owner.people.owner.badge === 'Sina' && owner.people.open.save && owner.people.open.fields.every(Boolean) && !owner.people.closed.save);
  assert.ok(owner.partners.list.some((x) => x.remove) && owner.partners.list.some((x) => !x.remove) && owner.partners.list.some((x) => x.contact === ''));
  assert.equal(owner.partners.invite.space, 'mt-8');
  assert.equal(owner.names.peopleSide, 'Jaan Maasikas, Liis Lepp, Vanaema');
  const member = homeMine('pere: a member sees the list')[0];
  assert.ok(member.people.owner.badge === 'Omanik' && member.people.contacts[0].badge === 'Sina' && !member.people.buttons && !member.people.open.save);
  assert.ok(member.partners.list.every((x) => !x.remove) && member.partners.invite === null);
  assert.equal(homeMine('pere: the tenant sees the list')[0].people.contacts[1].badge, 'Sina');
  assert.ok(homeMine('pere: six people')[0].people.addRests && !owner.people.addRests, 'six people rest „Lisa inimene“');
  const nobody = homeMine('pere: nobody yet, the housekeeper before the extras')[0];
  assert.ok(nobody.names.peopleSide === null && !nobody.people.closed.edit && nobody.partners.list.length === 1 && nobody.partners.invite === null);
  const people = FIXTURE.people;
  for (const kind of ['save', 'disconnect', 'invite']) {
    for (const status of [200, 500, 0]) assert.ok(people.some((c) => c.kind === kind && c.status === status), `${kind} ${status}`);
  }
  assert.ok(people.some((c) => c.kind === 'save' && c.status === 400 && typeof c.data.error === 'object'), 'a wrong address');
  assert.ok(people.some((c) => c.kind === 'invite' && c.status === 403) && people.filter((c) => c.kind === 'invite' && c.status === 200).length >= 2);
  for (const c of people) assert.deepEqual(await peopleAnswer(c), c.want, `${c.kind} ${c.lang} ${c.status}`);
  // Osa 7e: every block shown and hidden, each by its home; the three tones; a partner's row without „Teeb …“; the warranty
  // checks only where the housekeeper is hidden; the suggestions closed and open; a month in New York and in Auckland;
  // every press sent, and said after each answer
  const upkeepOf = (name) => FIXTURE.homes.find((h) => h.name === name).views.map((v) => v.want.mine.upkeep);
  const every = upkeepOf('hooldus: every state, a partner and the housekeeper');
  assert.ok(every.length === 4 && every.every((u) => u.mine.length === 4 && u.mine[0].give && u.mine[3].give === null && u.theirs.rows.length === 2
    && u.suggestions.closed.list.length === 0 && u.suggestions.open.list.length === 1 && u.reminders === true && !u.nothing));
  assert.deepEqual(every[0].mine.map((m) => m.tone), ['text-err', 'text-accent', 'text-muted', 'text-muted']);
  assert.ok(every[0].mine[0].hint && every[0].mine[1].note && every[0].mine[0].lastDone && !every[0].mine[1].lastDone, 'a hint, a note, a last day and none');
  const hidden = upkeepOf('hooldus: the housekeeper hidden');
  assert.ok(hidden.every((u) => u.mine.every((m) => m.give === null) && u.suggestions.open.list.length === 3) && hidden[0].theirs.title === 'Koduhoidja');
  const empty = upkeepOf('hooldus: no rows yet');
  assert.ok(empty.every((u) => u.nothing && u.suggestions.closed.toggle === null && u.suggestions.closed.list.length === 1 && u.reminders === null && u.theirs === null));
  assert.ok(upkeepOf('hooldus: no rows and nothing to suggest')[0].suggestions === null && !upkeepOf('hooldus: before the extras')[0].nothing);
  assert.ok(upkeepOf('hooldus: no housekeeper').every((u) => u.mine.length === 2 && u.mine.every((m) => m.give === null)));
  assert.equal(upkeepOf('hooldus: the reminders off')[0].reminders, false);
  assert.equal(upkeepOf('hooldus: a month\'s first day in New York')[0].theirs.rows[0].line, 'Last done 1 September 2026 · next due March 2027');
  assert.equal(upkeepOf('hooldus: a month\'s last day in Auckland')[0].theirs.rows[0].line, 'Next due February 2027', 'the web\'s noon UTC in Auckland');
  const presses = FIXTURE.upkeeps;
  for (const kind of ['suggest', 'own', 'ownNoDate', 'done', 'doneOn', 'interval', 'give', 'take', 'remove']) {
    assert.ok(presses.some((c) => c.kind === kind && c.status === 200), `${kind} 200`);
  }
  for (const status of [400, 404, 429, 500, 0]) assert.ok(presses.some((c) => c.status === status), `a press with ${status}`);
  assert.ok(presses.some((c) => c.status === 400 && c.data.error && typeof c.data.error === 'object' && !c.data.error[c.lang]), 'a map without the page language');
  for (const c of presses) assert.deepEqual(await upkeepAnswer(c), c.want, `${c.kind} ${c.lang} ${c.status}`);

  // Telli (osa 7f): the homes hold every kind of row, and every button's answer is the page's
  const telliOf = (name) => FIXTURE.homes.find((h) => h.name === name).views[0].want.telli;
  const full = telliOf('telli: every kind of offer, wish and day');
  assert.deepEqual(full.rows.map((r) => r.opens), [false, false, true, true, true, true], 'two visits and four wishes');
  assert.deepEqual(full.past.map((r) => r.name), ['Sõnum koduhoidjale', 'Voodipesu vahetus', 'Triikimine']);
  assert.ok(full.offers.some((o) => o.id === 'own-oven') && full.more.rows.some((o) => o.id === 'other') && full.priceNote, 'own services, „Muu soov“ and the price line');
  assert.ok(full.forms.some((f) => f.attach && f.timing === 'next'), 'an extra that comes with the next clean');
  const card = telliOf('telli: a SUKODA home that pays by card, a member');
  assert.ok(card.forms.some((f) => f.labelPay.includes('45,50')) && card.forms.some((f) => f.gathering && !f.invitable), 'the card price and a member\'s gathering');
  assert.ok(!card.more.rows.some((o) => o.id === 'other'), 'no unpriced „Muu soov“ where the card pays');
  assert.ok(telliOf('telli: the housekeeper hidden, a lead in half days').forms.some((f) => f.gathering && f.invitable), 'the owner\'s invite');
  assert.ok(!telliOf('telli: a home without a housekeeper').offers.some((o) => o.id === 'note'), 'no „Muu soov“ without a housekeeper');
  const buttons = FIXTURE.tellis;
  for (const open of ['note', 'fix', 'windows', 'own-oven', 'other', 'dog-walk']) assert.ok(buttons.some((c) => c.open === open && c.status === 200), `${open} 200`);
  for (const status of [400, 429, 500, 0]) assert.ok(buttons.some((c) => c.status === status), `a button with ${status}`);
  assert.ok(buttons.some((c) => c.data && c.data.checkoutUrl) && buttons.some((c) => c.data && c.data.interest), 'a card payment and an interest');
  for (const c of buttons) assert.deepEqual(await telliAnswer(c, setNow), c.want, `${c.open} ${c.lang} ${c.status}`);

  // Osa 7f2: the clean and the flowers on every kind of home, and their presses
  assert.ok(full.clean.rhythm && full.clean.addons.length === 4 && full.clean.confirms && full.flowers.attach && full.flowers.confirms, 'an own client');
  const quota = telliOf('telli: a SUKODA home with a quota of cleans');
  assert.ok(!quota.clean.rhythm && quota.clean.quotes.card.button.includes('140'), 'a quota home has no rhythm and pays by card');
  assert.ok(quota.clean.sumCard === 140 && quota.clean.sum === 35, 'the web\'s bouquet on the clean starts from the clean\'s sum');
  assert.equal(telliOf('telli: a home in Spain, no flowers').flowers, null);
  assert.ok(telliOf('telli: the flowers with no one for them').flowers.gathering);
  for (const open of ['clean', 'flowers']) assert.ok(buttons.some((c) => c.open === open && c.data && c.data.interest), `${open} gathers`);
  for (const open of ['clean', 'flowers']) assert.ok(buttons.some((c) => c.open === open && c.status === 200 && c.data.request), `${open} 200`);
  assert.ok(buttons.some((c) => c.open === 'flowers' && c.want.request === null), 'one letter of „Oma valik“ does not send');
  const upkeep = FIXTURE.homes.find((h) => h.name === 'hooldus: a catalogue to order from').views[0].want.mine.upkeep;
  assert.deepEqual(upkeep.mine.map((m) => m.order), ['Telli', 'Telli', 'Lepi aeg kokku', 'Lepi aeg kokku', 'Soovin tellida', 'Soovin tellida']);
});
