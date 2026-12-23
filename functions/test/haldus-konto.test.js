/**
 * The desk's Konto after slice 2a (docs/plaanid/2026-12-03-uhtne-stiil.md, "Lõik 2a: Konto lõpuni"): the plan buttons,
 * the plan row, the forms that drop a draft, away periods, the cancel-visit dialog and focus.
 * The methods are taken from haldus.html as the page defines them and run on a small fake desk.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'haldus.html'), 'utf8');

/** A desk method or getter as the page writes it, on one line or many; a destructured parameter stays as written */
function deskMethod(name) {
  const m = html.match(new RegExp('^ {12}(async |get )?' + name + '\\(([^)]*)\\) \\{(?:\\n([\\s\\S]*?)\\n {12}| (.*) )\\},$', 'm'));
  assert.ok(m, name + ' not found');
  const Fn = m[1] === 'async ' ? (async () => {}).constructor : Function;
  return new Fn(m[2], m[3] ?? m[4]);
}

/** COPY with the Russian merged in, as init() builds this.T */
const T = (() => {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(html.slice(html.indexOf('const COPY = {'), html.indexOf('const MONTHS =')).replace('const COPY =', 'this.COPY ='), sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/haldus-ru.js'), 'utf8')
    .replace(/^export\s+const\s+haldusRu\s*=/m, 'this.RU =')
    .replace(/if\s*\(typeof window[\s\S]*$/m, ''), sandbox);
  for (const [k, v] of Object.entries(sandbox.RU)) if (sandbox.COPY[k]) sandbox.COPY[k].ru = v;
  return sandbox.COPY;
})();

const METHODS = ['t', 'capFirst', 'countWord', 'inLang', 'planHomes', 'planRowText', 'planButton', 'errText', 'failText', 'okJson', 'caughtText', 'availFormFrom', 'resetAvailDraft'];

/** A fake desk with the real word and error methods; `extra` adds state and stubs, getters included */
function desk(extra = {}) {
  const d = { lang: 'et', T, toasts: [], showToast(s) { this.toasts.push(s); }, logout() { this.loggedOut = true; } };
  for (const name of METHODS) d[name] = deskMethod(name);
  return Object.defineProperties(d, Object.getOwnPropertyDescriptors(extra));
}

/** The availability forms decide on the page's own getter */
function withForm(d) {
  Object.defineProperty(d, 'availFormOpen', { get: deskMethod('availFormOpen') });
  d.saveAvailability = deskMethod('saveAvailability');
  return d;
}

/** The watcher init() puts on availFormOpen, run as the page writes it */
function onFormToggle(d) {
  const m = html.match(/this\.\$watch\('availFormOpen', \((\w*)\) => \{ (.*) \}\);/);
  assert.ok(m, 'the availFormOpen watcher is not found');
  return new Function(m[1], m[2]).call(d, d.availFormOpen);
}

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
// haldusApp's shortAddress, as main.js gives it (functions/lib/aadress.js); the desk methods run here at the top level
globalThis.shortAddress = require('../lib/aadress').shortAddress;
globalThis.RIIK = () => require('../lib/riik');

test('only the pressed plan button says what it is doing, and every plan button waits for it', () => {
  // Decision 1: „Avan…“ opens the payment page, „Vahetan…“ switches or goes free, „Jätkan…“ resumes
  const cards = [{ id: 'free', price: 0 }, { id: 'pro', price: 19 }, { id: 'studio', price: 39 }];
  const d = desk({ billing: { hasSubscription: false, cancelAtPeriodEnd: false }, billingBusy: 'pro' });
  assert.deepEqual(cards.map((p) => d.planButton(p)), ['Mine tasuta paketile', 'Avan…', 'Vali']);
  d.billing.hasSubscription = true;
  assert.equal(d.planButton(cards[1]), 'Vahetan…');
  d.billingBusy = 'free';
  assert.equal(d.planButton(cards[0]), 'Vahetan…');
  const pane = html.slice(html.indexOf(`x-show="accountOpen === 'plan'"`));
  // One tag per line; an x-show may hold „>“ (p.price > 0)
  const buttons = pane.slice(0, pane.indexOf('</template>')).match(/<button[^\n]*?@click="(?:choosePlan\(p\)|resumePlan\(\))"[^\n]*/g);
  assert.equal(buttons.length, 2);
  for (const b of buttons) assert.match(b, /:disabled="!!billingBusy"/);
  assert.match(buttons[1], /x-text="billingBusy === 'resume' \? t\('resuming'\) : t\('resumePlan'\)"/);
  // A browser that restores the desk on the way back from Stripe frees the buttons
  assert.match(html, /<body [^>]*@pageshow\.window="billingBusy = ''"/);
});

test('a payment page keeps the plan buttons locked until it is there, 15 seconds at most', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const real = { location: globalThis.location, confirm: globalThis.confirm };
  globalThis.location = { href: '' };
  globalThis.confirm = () => true;
  try {
    const choose = deskMethod('choosePlan');
    const going = desk({ billing: { hasSubscription: false }, billingBusy: '', billingError: '', range: {}, async api() { return ok({ url: 'https://checkout.stripe.com/x' }); } });
    await choose.call(going, { id: 'pro', price: 19 });
    assert.equal(globalThis.location.href, 'https://checkout.stripe.com/x');
    assert.equal(going.billingBusy, 'pro', 'locked while the payment page opens');
    t.mock.timers.tick(14999);
    assert.equal(going.billingBusy, 'pro', 'still locked a moment before 15 seconds');
    t.mock.timers.tick(1);
    assert.equal(going.billingBusy, '', 'an iPhone home-screen desk stays under the Stripe sheet, so the timer frees it');
    // The timer frees only its own press: after a return and a new press it leaves that one alone
    await choose.call(going, { id: 'pro', price: 19 });
    going.billingBusy = 'studio';
    t.mock.timers.tick(15000);
    assert.equal(going.billingBusy, 'studio');
    // The same plan pressed again: back from Stripe after 5 seconds (pageshow), a new press, and the first timer is gone
    going.billingBusy = '';
    await choose.call(going, { id: 'pro', price: 19 });
    t.mock.timers.tick(5000);
    going.billingBusy = '';
    await choose.call(going, { id: 'pro', price: 19 });
    t.mock.timers.tick(10000);
    assert.equal(going.billingBusy, 'pro', 'the 15 seconds of the first press do not open the second one');
    t.mock.timers.tick(5000);
    assert.equal(going.billingBusy, '');
    const failing = desk({ billing: { hasSubscription: false }, billingBusy: '', billingError: '', range: {}, async api() { throw new TypeError('Load failed'); } });
    await choose.call(failing, { id: 'pro', price: 19 });
    assert.equal(failing.billingBusy, '');
    assert.equal(failing.billingError, T.netFail.et);
  } finally {
    globalThis.location = real.location;
    globalThis.confirm = real.confirm;
  }
});

test('the switch question, its toast and the plan screen name the plan in the desk language', async () => {
  const asked = [];
  const real = globalThis.confirm;
  let yes = false;
  globalThis.confirm = (q) => { asked.push(q); return yes; };
  try {
    const studio = { id: 'studio', price: 39, name: 'Stuudio', names: { et: 'Stuudio', en: 'Studio', ru: 'Студия' } };
    const d = desk({ lang: 'ru', billing: { hasSubscription: true }, billingBusy: '', billingError: '', range: {}, async loadData() {}, async api() { return ok({ switched: true }); } });
    await deskMethod('choosePlan').call(d, studio);
    assert.deepEqual(asked, ['Перейти на тариф «Студия», 39 €/мес.? Разница за текущий период пересчитается пропорционально.']);
    assert.equal(d.billingBusy, '', 'a „no“ leaves the buttons free');
    yes = true;
    await deskMethod('choosePlan').call(d, studio);
    assert.deepEqual(d.toasts, ['Тариф изменён: Студия.']);
  } finally {
    globalThis.confirm = real;
  }
  // The live check found „Tasuta“ on the English and Russian plan screen: its title line, card names and blurbs
  const pane = html.slice(html.indexOf(`x-show="accountOpen === 'plan'"`));
  const plans = pane.slice(0, pane.indexOf('</template>'));
  for (const use of ['inLang(billing.planNames, billing.planName)', 'inLang(p.names, p.name)', 'inLang(p.blurbs, p.blurb)']) assert.ok(plans.includes(`x-text="${use}"`), use);
});

test('„Jätka paketti“ does nothing while another plan button works', async () => {
  let calls = 0;
  const d = desk({ billingBusy: 'pro', async api() { calls++; } });
  await deskMethod('resumePlan').call(d);
  assert.equal(calls, 0);
  assert.equal(d.billingBusy, 'pro');
});

test('the Konto plan row says a failed payment, else the plan and the homes with the right Russian word', () => {
  const d = desk({ billing: { planName: 'Tasuta', planNames: { et: 'Tasuta', en: 'Free', ru: 'Бесплатно' }, homes: 3, limit: 3, status: null } });
  assert.equal(d.planRowText(), 'Tasuta · 3 / 3 kodu');
  d.lang = 'ru';
  assert.equal(d.planRowText(), 'Бесплатно · 3 / 3 дома');
  d.billing = { ...d.billing, limit: 20 };
  assert.equal(d.planHomes(), '· 3 / 20 домов');
  d.billing = { ...d.billing, limit: null, homes: 21 };
  assert.equal(d.planHomes(), '· 21 дом');
  // Every Russian ending: one, two to four, five and up, the teens, and past a hundred
  for (const [n, word] of [[1, 'дом'], [2, 'дома'], [4, 'дома'], [5, 'домов'], [11, 'домов'], [12, 'домов'], [14, 'домов'], [22, 'дома'], [25, 'домов'], [111, 'домов'], [112, 'домов']]) {
    d.billing = { ...d.billing, homes: n };
    assert.equal(d.planHomes(), `· ${n} ${word}`, String(n));
  }
  d.lang = 'en';
  d.billing = { ...d.billing, homes: 1 };
  assert.equal(d.planHomes(), '· 1 home');
  // Decision 2: a failed payment replaces the name and the count
  d.lang = 'et';
  d.billing = { ...d.billing, status: 'past_due' };
  assert.equal(d.planRowText(), 'Makse ei õnnestunud, proovime uuesti');
  // A server from before slice 2a sends only the Estonian name
  const old = desk({ lang: 'en', billing: { planName: 'Tasuta', homes: 0, limit: 3 } });
  assert.equal(old.planRowText(), 'Tasuta · 0 / 3 homes');
  assert.match(html, /<span x-text="planRowText\(\)"><\/span>/);
});

test('the three sign-in requests say errMany on a 429 and their own sentence otherwise', async () => {
  const realFetch = globalThis.fetch;
  const entry = (extra) => desk({ loginEmail: 'mari@example.com', loginSending: false, loginError: '', loginSent: false, signupPlan: '', signupCode: '123456', signupForm: { name: 'Mari', email: 'mari@example.com', services: [] }, ...extra });
  const calls = [];
  const run = async (answer) => {
    globalThis.fetch = async (url, init) => { calls.push([url, JSON.parse(init.body)]); return answer; };
    const out = [];
    for (const name of ['sendMagicLink', 'signup', 'verifySignupCode']) {
      const d = entry();
      await deskMethod(name).call(d);
      out.push(d.loginError); assert.equal(d.loginSending, false, name);
    }
    return out;
  };
  try {
    assert.deepEqual(await run({ ok: false, status: 429, json: async () => ({ error: 'Too many requests. Please try again later.' }) }), [T.errMany.et, T.errMany.et, T.errMany.et]);
    assert.deepEqual(await run({ ok: false, status: 500, json: async () => ({}) }), [T.linkFailed.et, T.signupFailed.et, T.codeWrong.et]);
    // A sentence of the server still wins where the form showed it before
    // The link form keeps its own sentence; the other two show the server's, as before
    assert.deepEqual(await run({ ok: false, status: 400, json: async () => ({ error: { et: 'Kood on aegunud', en: 'x', ru: 'y' } }) }), [T.linkFailed.et, 'Kood on aegunud', 'Kood on aegunud']);
    assert.deepEqual(calls.slice(0, 3).map((c) => c[0]), ['/api/haldus/magic-link', '/api/haldus/signup', '/api/haldus/login/verify']);
    assert.deepEqual(calls[2][1], { email: 'mari@example.com', code: '123456', app: 'desk' });
  } finally { globalThis.fetch = realFetch; }
});

test('the entry screen has one language control that names the language and opens the three; the wide header has none', () => {
  const entry = html.slice(html.indexOf('LOGIN ═'), html.indexOf('APP ═'));
  const app = html.slice(html.indexOf('APP ═'), html.indexOf('const COPY = {'));
  assert.equal(entry.match(/class="p-lang"/g).length, 1);
  assert.match(entry, /class="p-lang" x-ref="langBtn" @click="toggleEntryLang\(\)" :aria-expanded="langOpen" aria-controls="entry-langs" :aria-label="t\('langLabel'\) \+ ': ' \+ langName\(\)"/);
  // Choosing a language closes the rows and gives the focus back to the control
  assert.match(entry, /id="entry-langs" x-show="langOpen" x-cloak[\s\S]*?<template x-for="l in langs"[\s\S]*?class="p-row" :lang="l\.code" :aria-pressed="lang === l\.code" @click="setLang\(l\.code\); langOpen = false; \$refs\.langBtn\.focus\(\)"/);
  assert.match(html, /signupCode: '', langOpen: false,/);
  // Signed out, a language choice stays on this device
  assert.match(html, /if \(this\.authenticated && this\.token\) \{\s*this\.api\('\/api\/haldus\/profile'/);
  assert.equal(entry.match(/setLang\(/g).length, 1, 'no second set of language buttons on the entry screen');
  // Inside the desk the language is the Konto row
  assert.equal(app.match(/setLang\(/g).length, 1);
  assert.doesNotMatch(app.slice(0, app.indexOf('</nav>')), /setLang|>ET<|>EN<|>RU</);
  // The rows come from the one language list (functions/lib/keeled.js), set by main.js as window.SUKODA_LANGS
  assert.match(html, /^ {12}langs: window\.SUKODA_LANGS,$/m);
  const d = desk({ langs: require('../lib/keeled').LANGUAGES });
  d.langName = deskMethod('langName');
  // On a phone the opened rows are scrolled above the sticky action bar
  const scrolls = [];
  const env = { window: globalThis.window, document: globalThis.document, raf: globalThis.requestAnimationFrame };
  globalThis.window = { scrollTo: (o) => scrolls.push(o.top) }; globalThis.document = { documentElement: { scrollHeight: 900 } }; globalThis.requestAnimationFrame = (f) => f();
  try {
    const e = desk({ langOpen: false, $nextTick: (f) => f() });
    e.toggleEntryLang = deskMethod('toggleEntryLang');
    e.toggleEntryLang(); assert.deepEqual([e.langOpen, scrolls], [true, [900]]);
    e.toggleEntryLang(); assert.deepEqual([e.langOpen, scrolls], [false, [900]]);
  } finally { globalThis.window = env.window; globalThis.document = env.document; globalThis.requestAnimationFrame = env.raf; }
  assert.deepEqual(['et', 'en', 'ru', 'xx'].map((l) => { d.lang = l; return d.langName(); }), ['Eesti', 'English', 'Русский', 'Eesti'], 'a language is named in itself');
  assert.doesNotMatch(html.slice(0, html.indexOf('const COPY = {')), /underline underline-offset-4|tracking-\[0\.08em\]|Registrikood|SUKODA Töölaud/);
});

test('a rate-limited desk says errMany, also where okJson is not used', async () => {
  // Decision 9: the limiter answers in English (functions/lib/config.js), which errText leaves out
  const limited = { ok: false, status: 429, json: async () => ({ error: 'Too many requests. Please try again later.' }) };
  const d = desk();
  await assert.rejects(d.okJson(limited, 'fb'), { message: T.errMany.et });
  const own = { error: { et: 'Oma lause', en: 'Own sentence', ru: 'Своя фраза' } };
  assert.equal(d.failText({ status: 429 }, own, 'fb'), 'Oma lause', 'a sentence of the server still wins');
  assert.equal(d.failText({ status: 400 }, {}, 'fb'), 'fb');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => limited;
  try {
    const asking = desk({ token: 'x', del: { step: 'code', code: '', email: '', busy: '', error: '', wait: false } });
    await deskMethod('askDeleteCode').call(asking);
    assert.equal(asking.del.error, T.errMany.et);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.match(html, /async deleteAccount\(\) \{[\s\S]*?this\.del\.error = this\.failText\(res, data, this\.t\('deleteFail'\)\)/);
  assert.match(html, /this\.providerAway\.error = this\.failText\(res, d\)/);
});

test('the cancel-visit dialog keeps the visit by its own words and says „Tühistan…“ while it works', async () => {
  // Decision 5 and rule 2: no dialog offers two „Cancel“ buttons; rule 3: the busy button says its own verb
  const visit = { id: 'b1', scheduledAt: '2026-12-03T08:00:00Z', customerName: 'Mari' };
  const d = desk({ whenLine: () => 'Homme 10:00', $nextTick() {}, $refs: {} });
  d.openMsgModal = deskMethod('openMsgModal');
  const words = {
    et: ['Tühista visiit', 'Tühista visiit', 'Loobu', 'Tühistan…'],
    en: ['Cancel visit', 'Cancel visit', 'Keep the visit', 'Cancelling…'],
    ru: ['Отменить визит', 'Отменить визит', 'Оставить визит', 'Отмена визита…'],
  };
  for (const [lang, want] of Object.entries(words)) {
    d.lang = lang;
    deskMethod('cancelVisit').call(d, visit);
    const m = d.msgModal;
    assert.deepEqual([m.title, m.button, m.dismiss, m.busy], want, lang);
  }
  // Every other dialog keeps „Loobu“ and „Saadan…“, and a lost connection reads netFail, never „Load failed“
  const box = desk({ $nextTick() {}, $refs: {} });
  deskMethod('openMsgModal').call(box, { title: 'Vasta', submit: async () => { throw new TypeError('Load failed'); } });
  assert.deepEqual([box.msgModal.dismiss, box.msgModal.busy], ['Loobu', 'Saadan…']);
  box.msgModal.text = 'Tere';
  await box.msgModal.submit();
  assert.equal(box.msgModal.error, T.netFail.et);
  // While it works the ways out are closed: „Keep the visit“ would shut the dialog and the visit would still be cancelled
  const modal = html.slice(html.indexOf('MESSAGE MODAL'), html.indexOf('</form>', html.indexOf('MESSAGE MODAL')));
  assert.match(modal, /@click\.self="if \(!msgModal\.saving\) msgModal\.open = false" @keydown\.escape\.window="if \(!msgModal\.saving\) msgModal\.open = false"/);
  assert.equal(modal.match(/<button type="button" @click="msgModal\.open = false" :disabled="msgModal\.saving"/g)?.length, 2, 'the close button and the way out');
  assert.match(modal, /x-text="msgModal\.dismiss"/);
  assert.match(modal, /x-text="msgModal\.saving \? msgModal\.busy : msgModal\.button"/);
});

test('leaving Tööaeg or „Teenused ja hinnad“ drops the draft, so the Konto list shows the saved state', () => {
  // Decision 8 and slice 2a decision 3: both views are one form
  const saved = { hours: { start: '09:00', end: '18:00' }, days: [1, 2], openForNewClients: true, districts: ['Kesklinn', 'Kalamaja'], includedExtras: ['linens'], ownServices: [{ id: 'own-1', name: 'Aknad', price: '30' }] };
  const d = withForm(desk({ provider: { availability: saved }, availSaving: false, activeTab: 'account', accountOpen: 'work' }));
  d.availForm = d.availFormFrom(saved);
  d.availForm.hours.start = '07:00';
  d.resetAvailDraft();
  assert.equal(d.availForm.hours.start, '07:00', 'the draft stays while Tööaeg is open');
  d.accountOpen = '';
  d.resetAvailDraft();
  assert.equal(d.availForm.hours.start, '09:00', '„‹ Konto“ drops it');
  assert.equal(saved.hours.start, '09:00', 'the saved state is never the draft');
  assert.equal(d.availForm.districtsText, 'Kesklinn, Kalamaja');
  d.activeTab = 'services';
  d.availForm.extraPrices = { windows: '99' };
  d.resetAvailDraft();
  assert.deepEqual(d.availForm.extraPrices, { windows: '99' }, 'the draft stays while „Teenused ja hinnad“ is open');
  d.activeTab = 'today';
  d.availSaving = true;
  d.resetAvailDraft();
  assert.deepEqual(d.availForm.extraPrices, { windows: '99' }, 'a running save decides what stays');
  d.availSaving = false;
  d.resetAvailDraft();
  assert.deepEqual(d.availForm.extraPrices, {});
  // Nothing saved yet: the same defaults as before
  const fresh = d.availFormFrom(undefined);
  assert.deepEqual([fresh.leadDays, fresh.maxPerDay, fresh.days, fresh.hours, fresh.openForNewClients], [14, 4, [1, 2, 3, 4, 5], { start: '08:00', end: '17:00' }, false]);
  // init() runs the same reset whenever one of the two views opens or closes
  d.availForm.priceNote = 'mustand';
  onFormToggle(d);
  assert.equal(d.availForm.priceNote, '');
});

test('leaving the view drops the error together with the draft it was about', async () => {
  // Review of slice 2a: the saved state under an old „Ühendust ei ole…“ line looks as if nothing was saved
  const d = withForm(desk({
    provider: { availability: { hours: { start: '08:00', end: '17:00' } } }, availSaving: false, availError: '', pricingStep: false,
    activeTab: 'account', accountOpen: 'work', async api() { throw new TypeError('Load failed'); },
  }));
  d.availForm = d.availFormFrom(d.provider.availability);
  d.availForm.hours.start = '06:00';
  await d.saveAvailability();
  assert.deepEqual([d.availError, d.availForm.hours.start], [T.netFail.et, '06:00'], 'the error stands next to the draft while the view is open');
  d.accountOpen = '';
  onFormToggle(d);
  assert.deepEqual([d.availError, d.availForm.hours.start], ['', '08:00']);
  d.accountOpen = 'work';
  onFormToggle(d);
  assert.deepEqual([d.availError, d.availForm.hours.start], ['', '08:00'], 'Tööaeg opens on the saved state with no old line');
});

test('a save still running when the view closes ends in the saved state, and the next save sends it', async () => {
  // The plan review of slice 2a: otherwise the next save would send the old hours back and undo this one
  let answer;
  const bodies = [];
  const d = withForm(desk({
    provider: { availability: { hours: { start: '08:00', end: '17:00' } } }, availSaving: false, availError: '', pricingStep: false,
    activeTab: 'account', accountOpen: 'work',
    api(url, opts) { bodies.push(JSON.parse(opts.body)); return new Promise((resolve) => { answer = resolve; }); },
  }));
  d.availForm = d.availFormFrom(d.provider.availability);
  d.availForm.hours.start = '09:00';
  const saving = d.saveAvailability();
  d.accountOpen = '';
  d.resetAvailDraft();
  answer(ok({ availability: { hours: { start: '09:00', end: '17:00' }, openForNewClients: false } }));
  await saving;
  assert.equal(d.availForm.hours.start, '09:00');
  d.accountOpen = 'work';
  const again = d.saveAvailability();
  answer(ok({ availability: { hours: { start: '09:00', end: '17:00' }, openForNewClients: false } }));
  await again;
  assert.equal(bodies[1].hours.start, '09:00', 'the next save sends the saved hours');
});

test('a save that fails after the view closed says so and shows the saved state', async () => {
  const d = withForm(desk({
    provider: { availability: { hours: { start: '08:00', end: '17:00' } } }, availSaving: false, availError: '', pricingStep: false,
    activeTab: 'services', accountOpen: '',
    async api() { d.activeTab = 'today'; throw new TypeError('Load failed'); },
  }));
  d.availForm = d.availFormFrom(d.provider.availability);
  d.availForm.hours.start = '06:00';
  await d.saveAvailability();
  assert.equal(d.availForm.hours.start, '08:00');
  assert.deepEqual(d.toasts, [T.netFail.et]);
  assert.equal(d.availError, '', 'no old error waits in the view');
});

test('„Eemaldan…“ shows on the pressed row only, and adding and removing wait for each other', async () => {
  // Decision 10; both write provider.awayPeriods without a transaction (functions/haldus.js)
  let answer;
  const d = desk({ providerAway: { busy: false, removing: '', saved: true, error: '' }, range: {}, async loadData() {},
    api() { return new Promise((resolve) => { answer = resolve; }); } });
  const removing = deskMethod('removeProviderAway').call(d, { id: 'p2' });
  assert.equal(d.providerAway.removing, 'p2');
  answer(ok({}));
  await removing;
  assert.equal(d.providerAway.removing, '');
  let calls = 0;
  d.api = async () => { calls++; return ok({}); };
  d.providerAway.busy = true;
  await deskMethod('removeProviderAway').call(d, { id: 'p3' });
  d.providerAway = { busy: false, removing: 'p3', from: '2026-12-20', to: '', error: '', saved: false };
  await deskMethod('saveProviderAway').call(d);
  assert.equal(calls, 0, 'neither starts while the other runs');
  const pane = html.slice(html.indexOf(`x-show="accountOpen === 'away'"`));
  const away = pane.slice(0, pane.indexOf('</form>'));
  assert.match(away, /:disabled="providerAway\.busy \|\| !!providerAway\.removing" @click="removeProviderAway\(ap\)" x-text="providerAway\.removing === ap\.id \? t\('removing'\) : t\('remove'\)"/);
  assert.match(away, /type="submit"[^>]*:disabled="providerAway\.busy \|\| !!providerAway\.removing"/);
});

test('„‹ Konto“ from the month and the services view brings the focus back to the row', () => {
  // Live check of slice 1, finding 1: the views do what openAccount and closeAccount do for the panes
  assert.match(html, /id="acc-row-month"[^>]*@click="monthIndex = -1; openView\('month'\)"/);
  assert.match(html, /id="acc-row-services"[^>]*@click="openView\('services'\)"/);
  assert.match(html, /@click="backToAccount\('month'\)"/);
  assert.match(html, /@click="backToAccount\('services'\)"/);
  assert.match(html, /<h1 class="h-month-title[^"]*" id="acc-month-title" tabindex="-1"/);
  assert.match(html, /<h1 class="p-sub-title" id="acc-services-title" tabindex="-1"/);
  // A title that takes the focus is not a control, so neither shows a ring
  const css = fs.readFileSync(path.join(root, 'assets/css/main.css'), 'utf8');
  assert.ok(css.includes('.p-sub-title:focus-visible, .h-month-title:focus-visible { outline: 0; }'));
  const focused = [];
  globalThis.document = { getElementById: (id) => ({ focus: () => focused.push(id) }) };
  globalThis.requestAnimationFrame = (f) => f();
  globalThis.window = { scrollTo() {} };
  try {
    const d = desk({ activeTab: 'account', accountOpen: '', $nextTick: (f) => f() });
    deskMethod('openView').call(d, 'services');
    assert.equal(d.activeTab, 'services');
    deskMethod('backToAccount').call(d, 'services');
    assert.deepEqual([d.activeTab, d.accountOpen], ['account', '']);
    assert.deepEqual(focused, ['acc-services-title', 'acc-row-services']);
  } finally {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.window;
  }
});

// ---- Review of slice 2a before shipping (3.12.2026) ----

test('a reload leaves an open draft alone; the first load fills the form whatever is open', async () => {
  // Decision 8 also holds for loadData: „Uuenda“ or a second /api/haldus/me must not replace what the provider is typing,
  // nor drop the own service afterEntry pushes before its quiet save
  const saved = { hours: { start: '09:00', end: '18:00' }, ownServices: [] };
  const me = () => ok({ provider: { name: 'Mari', availability: JSON.parse(JSON.stringify(saved)) }, customers: [], bookings: [], requests: [], catalogue: [], range: { from: '2026-10-01', to: '2027-03-01' } });
  const real = { T: globalThis.T, window: globalThis.window };
  globalThis.T = () => ({ shiftDateString: (s) => s, useZone: () => false });
  globalThis.window = {};
  try {
    const d = withForm(desk({
      authenticated: false, token: 'x', todayStr: '2026-12-03', activeTab: 'account', accountOpen: 'work', availSaving: false, availForm: {},
      detail: { open: false }, maintenanceIntervals: [], globalError: '', noticeFreeMonth() {}, loadInvoices() {}, loadEarned() {}, async api() { return me(); },
    }));
    const load = deskMethod('loadData');
    await load.call(d);
    assert.deepEqual([d.globalError, d.authenticated, d.availForm.hours.start], ['', true, '09:00'], 'the first load fills the form');
    d.availForm.hours.start = '06:00';
    await load.call(d);
    assert.equal(d.availForm.hours.start, '06:00', 'a reload keeps the draft while Tööaeg is open');
    d.accountOpen = '';
    await load.call(d);
    assert.equal(d.availForm.hours.start, '09:00', 'with the view closed the form is the saved state');
    d.availSaving = true;
    d.availForm.ownServices.push({ id: 'own-1', name: 'Akende pesu', price: '' });
    await load.call(d);
    assert.equal(d.availForm.ownServices.length, 1, 'a running save decides what stays');
  } finally {
    globalThis.T = real.T;
    globalThis.window = real.window;
  }
});

test('„Jätka paketti“ says „Jätkan…“ while it works and frees the buttons after, also on a failure', async () => {
  let answer;
  const d = desk({ billing: { hasSubscription: true, cancelAtPeriodEnd: true }, billingBusy: '', billingError: '', range: {}, async loadData() {},
    api() { return new Promise((resolve) => { answer = resolve; }); } });
  const resuming = deskMethod('resumePlan').call(d);
  assert.equal(d.billingBusy, 'resume', 'the template shows t(resuming) for exactly this value');
  assert.equal(d.planButton({ id: 'pro', price: 19 }), 'Vaheta', 'no plan card says a working word meanwhile');
  answer(ok({}));
  await resuming;
  assert.deepEqual([d.billingBusy, d.toasts], ['', [T.planResumed.et]]);
  d.api = async () => { throw new TypeError('Load failed'); };
  await deskMethod('resumePlan').call(d);
  assert.deepEqual([d.billingBusy, d.billingError], ['', T.netFail.et]);
});

test('a second press on a plan while one works opens no second payment page', async () => {
  const real = globalThis.confirm;
  globalThis.confirm = () => true;
  try {
    let calls = 0;
    const d = desk({ billing: { hasSubscription: false }, billingBusy: 'studio', billingError: '', range: {}, async api() { calls++; return ok({}); } });
    await deskMethod('choosePlan').call(d, { id: 'pro', price: 19 });
    assert.deepEqual([calls, d.billingBusy], [0, 'studio']);
  } finally { globalThis.confirm = real; }
});

test('the saved state shares nothing with the draft: days, services and prices changed in place do not reach it', () => {
  const saved = { hours: { start: '09:00', end: '18:00' }, days: [1, 2], districts: ['Kesklinn'], offeredExtras: ['windows'], extraPrices: { windows: '30' }, includedExtras: ['linens'], ownServices: [{ id: 'own-1', name: 'Aknad', price: '30' }] };
  const before = JSON.parse(JSON.stringify(saved));
  const d = withForm(desk({ provider: { availability: saved }, availSaving: false, activeTab: 'account', accountOpen: 'work' }));
  d.availForm = d.availFormFrom(saved);
  // What the views do: toggleDay and the checkboxes change the arrays in place, x-model writes into the objects
  d.availForm.days.push(6);
  d.availForm.hours.start = '06:00';
  d.availForm.offeredExtras.push('rugs');
  d.availForm.extraPrices.windows = '99';
  d.availForm.includedExtras.pop();
  d.availForm.ownServices[0].price = '99';
  d.availForm.ownServices.push({ id: 'own-2', name: 'Uus', price: '' });
  assert.deepEqual(saved, before, 'the saved state is never the draft');
  d.accountOpen = '';
  d.resetAvailDraft();
  assert.deepEqual([d.availForm.days, d.availForm.offeredExtras, d.availForm.extraPrices, d.availForm.includedExtras, d.availForm.ownServices], [before.days, before.offeredExtras, before.extraPrices, before.includedExtras, before.ownServices]);
});

test('the quiet save at sign-up keeps the own service in the form when the save fails', async () => {
  const d = withForm(desk({ provider: { availability: undefined }, availSaving: false, availError: '', pricingStep: false, activeTab: 'today', accountOpen: '',
    async api() { throw new TypeError('Load failed'); } }));
  d.availForm = d.availFormFrom(undefined);
  d.availForm.ownServices.push({ id: 'own-1', name: 'Aknad', price: '' });
  await d.saveAvailability(true);
  assert.equal(d.availForm.ownServices.length, 1, 'the price step still shows the service typed on the landing page');
  assert.deepEqual(d.toasts, []);
});

test('an away error reaches the desk and the resident app in all three languages', () => {
  const src = read('functions/haldus.js');
  assert.match(src, /async function addAwayPeriod\([^)]*\) \{\n +const s = core\.sanitizeAwayPeriod\([^\n]+\n(?: +\/\/[^\n]*\n)* +if \(s\.error\) return \{ error: s\.error, status: 400 \};/);
  // The card's handler hands the answer on as it is, and only that handler says 'provider'
  assert.match(src, /addAwayPeriod\(\{ orderRef: acc\.ref, order: acc\.order, input: b, provider, by: 'provider' \}\);\n +if \(r\.error\) return res\.status\(r\.status \|\| 400\)\.json\(\{ error: r\.error \}\);/);
  assert.match(src, /async function applyProviderAway\([^)]*\) \{\n +const s = core\.sanitizeAwayPeriod\([^\n]+\n +if \(s\.error\) return \{ error: s\.error, status: 400 \};/);
  // The resident's handler hands it on too, and minu.html picks the language (failText → errText)
  assert.match(src, /'POST \/api\/me\/away': async \(req, res\) => \{[\s\S]{0,700}?addAwayPeriod\(\{[^\n]*by: 'customer' \}\);\n +if \(r\.error\) return res\.status\(r\.status \|\| 400\)\.json\(\{ error: r\.error \}\);/);
  assert.match(read('minu.html'), /this\.awayError = this\.failText\(res, data, this\.t\('awaySaveFail'\)\)/);
});

test('every { et, en } error a handler answers has ru, and the profile answers no bare string', () => {
  const src = read('functions/haldus.js');
  const missing = src.split('\n').map((line, i) => [line, i + 1]).filter(([line]) => /error: \{ et: '/.test(line) && !/\bru: '/.test(line)).map(([, n]) => n);
  assert.deepEqual(missing, []);
  const profile = src.match(/'POST \/api\/haldus\/profile': async[\s\S]*?\n    \},/);
  assert.ok(profile, 'the profile handler is not found');
  assert.doesNotMatch(profile[0], /status\(400\)\.json\(\{ error: '/, 'a profile error is { et, en, ru }');
});

test('„‹ Konto“ closes an open pane and a view opens at the top', () => {
  let scrolled = 0;
  globalThis.document = { getElementById: () => ({ focus() {} }) };
  globalThis.requestAnimationFrame = (f) => f();
  globalThis.window = { scrollTo() { scrolled++; } };
  try {
    const d = desk({ activeTab: 'account', accountOpen: 'plan', $nextTick: (f) => f() });
    deskMethod('openView').call(d, 'month');
    assert.equal(scrolled, 1);
    deskMethod('backToAccount').call(d, 'month');
    assert.deepEqual([d.activeTab, d.accountOpen], ['account', '']);
  } finally {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.window;
  }
});

test('deleting the account and marking an away period say errMany on 429; an away error reaches the desk in its language', async () => {
  const limited = { ok: false, status: 429, json: async () => ({ error: 'Too many requests. Please try again later.' }) };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => limited;
  try {
    const deleting = desk({ token: 'x', del: { step: 'code', code: '123456', email: '', busy: '', error: '', wait: false } });
    await deskMethod('deleteAccount').call(deleting);
    assert.deepEqual([deleting.del.error, deleting.del.step, deleting.del.busy], [T.errMany.et, 'code', '']);
  } finally { globalThis.fetch = realFetch; }
  const away = desk({ providerAway: { from: '2026-12-20', to: '', busy: false, error: '', saved: false, removing: '' }, async api() { return limited; } });
  await deskMethod('saveProviderAway').call(away);
  assert.deepEqual([away.providerAway.error, away.providerAway.saved, away.providerAway.busy], [T.errMany.et, false, false]);
  const ru = desk({ lang: 'ru', providerAway: { from: '2026-12-20', to: '', busy: false, error: '', saved: false, removing: '' },
    async api() { return { ok: false, status: 400, json: async () => ({ error: { et: 'See aeg on juba möödas', en: 'This time has already passed', ru: 'Это время уже прошло' } }) }; } });
  await deskMethod('saveProviderAway').call(ru);
  assert.equal(ru.providerAway.error, 'Это время уже прошло');
});

test('the cancel-visit dialog opens up when the cancel is answered, not when the reload after it ends', async () => {
  // The lock is for the action's own request; a reload that hangs on a weak network must not hold the dialog shut
  const d = desk({ whenLine: () => 'Homme 10:00', $nextTick() {}, $refs: {}, range: {}, visitId: 'b1',
    async api() { return ok({}); }, loadData() { return new Promise(() => {}); } });
  d.openMsgModal = deskMethod('openMsgModal');
  deskMethod('cancelVisit').call(d, { id: 'b1', scheduledAt: '2026-12-03T08:00:00Z', customerName: 'Mari' });
  await d.msgModal.submit();
  assert.deepEqual([d.msgModal.open, d.msgModal.saving, d.toasts], [false, false, [T.visitCancelled.et]]);
  assert.equal((html.match(/^ {24}await this\.loadData\(this\.range\.from, this\.range\.to\);$/gm) || []).length, 0, 'no dialog callback awaits the reload');
});

test('a desk with an old state asks the switch question when the server says there is a plan, and sends the yes', async () => {
  const sent = []; let asked = 0;
  const real = globalThis.confirm;
  globalThis.confirm = () => { asked++; return true; };
  try {
    const need = { ok: false, status: 409, clone() { return this; }, json: async () => ({ code: 'CONFIRM_SWITCH', error: { et: 'x' } }) };
    const d = desk({ billing: { hasSubscription: false }, billingBusy: '', billingError: '', range: {}, async loadData() {},
      async api(path, o) { sent.push(JSON.parse(o.body)); return sent.length === 1 ? need : ok({ switched: true }); } });
    await deskMethod('choosePlan').call(d, { id: 'studio', price: 39, names: { et: 'Stuudio' } });
    assert.deepEqual([asked, sent], [1, [{ plan: 'studio' }, { plan: 'studio', confirm: true }]]);
    assert.deepEqual([d.toasts.length, d.billingBusy], [1, '']);
    // The desk that knows about the plan asks first and sends the yes at once
    sent.length = 0;
    d.billing.hasSubscription = true;
    d.api = async (path, o) => { sent.push(JSON.parse(o.body)); return ok({ switched: true }); };
    await deskMethod('choosePlan').call(d, { id: 'pro', price: 19 });
    assert.deepEqual(sent, [{ plan: 'pro', confirm: true }]);
    // A plan the provider already paid for in another tab: no second payment page, the plan is active
    d.billing.hasSubscription = false; d.toasts.length = 0;
    d.api = async () => ok({ active: true });
    await deskMethod('choosePlan').call(d, { id: 'pro', price: 19 });
    assert.deepEqual(d.toasts, [T.planPaid.et]);
  } finally { globalThis.confirm = real; }
});

test('a request that hangs ends after 45 seconds and reads as a lost connection', () => {
  assert.match(html, /return fetch\(path, \{ signal: AbortSignal\.timeout\(45000\), \.\.\.opts,/);
  const d = desk();
  assert.equal(d.caughtText(Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' })), T.netFail.et);
  assert.equal(d.caughtText(new Error('Vali päev')), 'Vali päev');
});

test('the billing handlers answer their errors in three languages and switch a plan only on a confirmed request', () => {
  const src = read('functions/haldus.js');
  const checkout = src.match(/'POST \/api\/haldus\/billing\/checkout': async[\s\S]*?\n    \},/)[0];
  const resume = src.match(/'POST \/api\/haldus\/billing\/resume': async[\s\S]*?\n    \},/)[0];
  for (const h of [checkout, resume]) assert.doesNotMatch(h, /json\(\{ error: '(?!Unauthorized)/);
  assert.match(checkout, /plan\.id !== provider\.plan && req\.body\?\.confirm !== true/);
  assert.ok(checkout.indexOf('core.livePlanSubscription') < checkout.indexOf('checkout.sessions.create'), 'Stripe is asked for a live plan before a payment page opens');
  assert.ok(checkout.indexOf('core.openPlanCheckouts') < checkout.indexOf('checkout.sessions.create'));
});

test('a no to the switch question sends nothing more and frees the plan buttons', async () => {
  const sent = [];
  const real = globalThis.confirm;
  globalThis.confirm = () => false;
  try {
    const need = { ok: false, status: 409, clone() { return this; }, json: async () => ({ code: 'CONFIRM_SWITCH', error: { et: 'x' } }) };
    const d = desk({ billing: { hasSubscription: false }, billingBusy: '', billingError: '', range: {}, async loadData() {}, async api(path, o) { sent.push(JSON.parse(o.body)); return need; } });
    await deskMethod('choosePlan').call(d, { id: 'studio', price: 39 });
    assert.deepEqual([sent, d.billingBusy, d.billingError, d.toasts], [[{ plan: 'studio' }], '', '', []]);
  } finally { globalThis.confirm = real; }
});

test('saving a visit never shows the browser\'s own words: a reply that is not JSON says saveFailed, a 429 says errMany', async () => {
  const visit = () => ({ open: true, bookingId: null, orderId: 'o1', date: '2030-01-07', time: '10:00', durationMin: 120, serviceId: '', price: '', note: '', customerNote: '', force: false, notify: true, conflicts: [], error: '', saving: false });
  const run = async (reply) => {
    const d = desk({ visitModal: visit(), range: {}, async loadData() {}, async api() { if (reply instanceof Error) throw reply; return reply; } });
    globalThis.window = globalThis.window || {};
    await deskMethod('saveVisit').call(d);
    return d;
  };
  const realT = globalThis.T;
  globalThis.T = () => ({ tallinnDateTimeToIso: (date, time) => `${date}T${time}:00Z` });
  try {
    const notJson = { ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token < in JSON'); } };
    assert.equal((await run(notJson)).visitModal.error, T.saveFailed.et);
    assert.equal((await run({ ok: false, status: 429, json: async () => ({ error: 'Too many requests' }) })).visitModal.error, T.errMany.et);
    assert.equal((await run(new TypeError('Load failed'))).visitModal.error, T.netFail.et);
    const out = await run({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) });
    assert.equal(out.loggedOut, true);
    assert.equal(out.visitModal.saving, false);
  } finally { globalThis.T = realT; }
});

test('confirming a wish and suggesting a time say errMany on a 429', async () => {
  const many = { ok: false, status: 429, json: async () => ({ error: 'Too many requests' }) };
  const base = { range: {}, async loadData() {}, async api() { return many; }, requestPriceSent() { return ''; }, requestPriceShown() { return ''; } };
  const c = desk({ ...base, confirmModal: { request: { id: 'r1' }, date: '2030-01-07', time: '10:00', durationMin: 60, price: '', message: '', force: false, conflicts: [], error: '', saving: false } });
  await deskMethod('confirmRequest').call(c);
  assert.deepEqual([c.confirmModal.error, c.confirmModal.saving], [T.errMany.et, false]);
  const p = desk({ ...base, propose: { request: { id: 'r1' }, date: '2030-01-07', time: '10:00', message: '', force: false, conflicts: [], error: '', saving: false } });
  await deskMethod('sendProposal').call(p);
  assert.deepEqual([p.propose.error, p.propose.saving], [T.errMany.et, false]);
});

test('„Tehtud“ and „Ei saanud sisse“ say netFail when the connection is lost, errMany on a 429', async () => {
  const real = { T: globalThis.T, confirm: globalThis.confirm };
  const asked = [];
  globalThis.T = () => ({ shiftDateString: (d, n) => d + '+' + n });
  globalThis.confirm = (q) => { asked.push(q); return true; };
  try {
    for (const name of ['completeVisit', 'markNoEntry']) {
      const lost = desk({ sayVisitError: deskMethod('sayVisitError'), detail: { open: name === 'completeVisit' }, todaySavingId: '', globalError: '', todayNotes: { b1: 'Uks oli lukus' }, whenMid: (d, h) => d + ' ' + h, dateOf: (v) => v.slice(0, 10), clockOf: (v) => v.slice(11, 16), range: {}, async loadData() {}, async api() { throw new TypeError('Load failed'); } });
      await deskMethod(name).call(lost, { id: 'b1', scheduledAt: '2026-12-10T08:00:00Z' });
      assert.deepEqual([name, lost.globalError, lost.todaySavingId], [name, T.netFail.et, '']);
      // Pressed on the client card, the line is under the card: the same sentence is a toast
      assert.deepEqual(lost.toasts, name === 'completeVisit' ? [T.netFail.et] : []);
      const many = desk({ sayVisitError: deskMethod('sayVisitError'), detail: { open: false }, todaySavingId: '', globalError: '', todayNotes: { b1: 'Uks oli lukus' }, whenMid: (d, h) => d + ' ' + h, dateOf: (v) => v.slice(0, 10), clockOf: (v) => v.slice(11, 16), range: {}, async loadData() {}, async api() { return { ok: false, status: 429, json: async () => ({ error: 'Too many requests' }) }; } });
      await deskMethod(name).call(many, { id: 'b1', scheduledAt: '2026-12-10T08:00:00Z' });
      assert.equal(many.globalError, T.errMany.et, name);
    }
    // The new time is named before anything goes, and „no“ sends nothing; the note goes with it
    assert.deepEqual(asked, Array(2).fill(T.noEntryAsk.et.replace('{when}', '2026-12-10+1 08:00')));
    const sent = [];
    const b = { id: 'b1', scheduledAt: '2026-12-10T08:00:00Z' };
    const d = desk({ todaySavingId: '', globalError: '', activeTab: 'visit', todayNotes: { b1: ' Uks oli lukus ' }, whenMid: () => 'x', dateOf: () => 'x', clockOf: () => 'x', async loadData() {}, async api(url, init) { sent.push([url, JSON.parse(init.body)]); return { ok: true, status: 200, json: async () => ({ success: true, mailed: false }) }; } });
    globalThis.confirm = () => false;
    await deskMethod('markNoEntry').call(d, b);
    assert.deepEqual([sent, d.todaySavingId], [[], '']);
    globalThis.confirm = () => true;
    await deskMethod('markNoEntry').call(d, b);
    assert.deepEqual(sent, [['/api/haldus/visits/missed', { bookingId: 'b1', note: 'Uks oli lukus' }]]);
    assert.deepEqual([d.toasts, d.todayNotes.b1, d.activeTab], [[T.noEntryQuiet.et], '', 'today']);
  } finally {
    Object.assign(globalThis, real);
  }
});

/** The desk date methods on the real helpers, with the Tallinn day fixed */
async function dateDesk(lang, today) {
  const { pathToFileURL } = require('url');
  const k = await import(pathToFileURL(path.join(root, 'assets/js/kuupaev.mjs')).href);
  const now = new Date(today + 'T10:00:00Z');
  const time = { getDateString: () => today, formatUpcoming: (v, l, o = {}) => k.formatUpcoming(v, l, { ...o, now }), formatRecord: (v, l, o = {}) => k.formatRecord(v, l, { ...o, now }) };
  const d = desk({ lang, dateOf: (iso) => String(iso).slice(0, 10), clock: (c) => c, fmtTime: () => 'x' });
  for (const name of ['whenMid', 'whenLine', 'recordDate']) d[name] = deskMethod(name);
  return { d, time };
}

test('the desk writes today and later as an upcoming time, the past as a short record, a capital only at the start of a line', async () => {
  const realT = globalThis.T;
  try {
    const { d, time } = await dateDesk('et', '2026-12-03');
    globalThis.T = () => time;
    assert.equal(d.whenLine('2026-12-03T08:00:00Z'), 'Täna 10:00', 'today is still upcoming');
    assert.equal(d.whenMid('2026-12-04T08:00:00Z'), 'homme 10:00');
    assert.equal(d.whenLine('2026-12-11', '14:00'), 'R 11. detsember 14:00');
    assert.equal(d.whenLine('2026-12-11T12:00:00Z', false), 'R 11. detsember');
    assert.equal(d.whenLine('2026-12-02T12:32:00Z'), '2. detsember 14:32', 'yesterday is a record with its clock');
    assert.equal(d.whenLine('2026-12-02T12:32:00Z', false), '2. detsember');
    assert.equal(d.whenMid('2026-12-02', '10:00'), '2. detsember 10:00', 'an offer keeps its time after its day');
    assert.equal(d.whenLine('2025-03-14T10:00:00Z', false), '14. märts 2025');
    assert.equal(d.whenLine(null), '');
    assert.equal(d.recordDate('2026-03-14'), '14. märts 2026');
    const ru = (await dateDesk('ru', '2026-12-03')).d;
    assert.deepEqual([ru.whenLine('2026-12-11', '14:00'), ru.whenMid('2026-12-11', '14:00')], ['Пт 11 декабря 14:00', 'пт 11 декабря 14:00']);
  } finally { globalThis.T = realT; }
});

test('„Paku aega“ says „Pakun…“ while it works, and writes the time as inside a sentence', () => {
  const form = html.slice(html.indexOf('@submit.prevent="sendProposal()"'), html.indexOf('</form>', html.indexOf('@submit.prevent="sendProposal()"')));
  assert.match(form, /x-text="propose\.saving \? t\('proposing'\) : \(propose\.date && propose\.time \? t\('proposeSend', \{ when: whenMid\(propose\.date, propose\.time\) \}\) : t\('proposeTime'\)\)"/);
  assert.deepEqual([T.proposing.et, T.proposing.en, T.proposing.ru], ['Pakun…', 'Suggesting…', 'Предлагаю…']);
});

test('a form screen stays open while it saves, closes after a saved visit, and its Escape leaves the client card open', async () => {
  const close = deskMethod('closeForm');
  const busy = desk({ visitModal: { open: true, saving: true }, focusOpener() {} });
  close.call(busy, 'visitModal');
  assert.equal(busy.visitModal.open, true, 'Escape, a click outside and the back link do nothing mid-save');
  // The visit form takes the Escape before the client card hears it: its listener is first in the page
  const form = html.indexOf('x-show="visitModal.open"');
  const card = html.indexOf('x-show="detail.open"');
  assert.ok(form > 0 && form < card);
  assert.match(html.slice(form, form + 700), /@keydown\.escape\.window="if \(visitModal\.open\) \{ \$event\.preventDefault\(\); closeForm\('visitModal'\); \}"/);
  assert.match(html.slice(card, card + 400), /@keydown\.escape\.window="if \(!\$event\.defaultPrevented && !msgModal\.open && detail\.open\) detailBack\(\)"/);
  const realT = globalThis.T;
  globalThis.T = () => ({ tallinnDateTimeToIso: (date, time) => `${date}T${time}:00Z` });
  try {
    const d = desk({ visitModal: { open: true, bookingId: null, orderId: 'o1', date: '2030-01-07', time: '10:00', durationMin: 120, serviceId: '', price: '', note: '', customerNote: '', force: false, notify: true, conflicts: [], error: '', saving: false }, range: {}, async loadData() {}, focusOpener() { this.focusBack = true; }, async api() { return ok({ id: 'b1' }); } });
    await deskMethod('saveVisit').call(d);
    assert.deepEqual([d.visitModal.open, d.toasts, d.focusBack], [false, [T.visitAdded.et], true]);
  } finally { globalThis.T = realT; }
  const back = deskMethod('formBack');
  assert.equal(back.call(desk({ detail: { open: true, customer: { name: 'Mari Maasikas' } }, activeTab: 'clients' })), 'Mari Maasikas');
  assert.equal(back.call(desk({ detail: { open: false }, activeTab: 'calendar' })), T.tabCalendar.et);
  assert.equal(back.call(desk({ detail: { open: false }, activeTab: 'today' })), T.tabToday.et);
});

/* ── Slice 2c part 1: Kodud, Kutselink and „Lisa klient“ ── */

const clientForm = () => ({ name: ' Mari Maasikas ', email: 'mari@example.com', phone: '', address: ' Pirita tee 12 ', size: 'medium', frequency: 'biweekly', weekday: 2, oneOffDate: '', time: '10:00', price: '', services: [], showContact2: false, contact2: { name: '', email: '' }, force: false });
async function addClient(reply, lang = 'et', form = {}) {
  const sent = [];
  const d = desk({
    lang, customerModal: { open: true, saving: false, error: '', existingWarning: '', upgrade: false, done: null, form: { ...clientForm(), ...form } },
    todayStr: '2030-01-01', range: {}, loads: 0, async loadData() { this.loads++; }, nextWeekday: () => '2030-01-08', durationForSize: () => 180,
    whenMid: (v, time) => 'mid:' + v + (time ? ' ' + time : ''), ticks: 0, $nextTick() { this.ticks++; },
    async api(path, o) { sent.push(JSON.parse(o.body)); if (reply instanceof Error) throw reply; return reply; },
  });
  await deskMethod('saveCustomer').call(d);
  return { d, m: d.customerModal, sent };
}
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

test('adding a client answers every failure in the desk\'s own language', async () => {
  const notJson = { ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <'); } };
  assert.equal((await addClient(notJson)).m.error, T.saveFailed.et);
  assert.equal((await addClient(reply(429, { error: 'Too many requests' }))).m.error, T.errMany.et);
  assert.equal((await addClient(new TypeError('Load failed'))).m.error, T.netFail.et);
  const out = await addClient(reply(401, { error: 'Unauthorized' }));
  assert.deepEqual([out.d.loggedOut, out.m.saving], [true, false]);
  // These two the desk says in its own words, by their code, whatever language the server sends
  const exists = await addClient(reply(409, { code: 'EXISTING_ORDER', error: 'Selle e-posti aadressiga kodu on SUKODA-s juba olemas.' }), 'en');
  assert.deepEqual([exists.m.existingWarning, exists.m.error], [T.clientExists.en, '']);
  // A failure is scrolled into view: the form is longer than a phone screen
  assert.equal(exists.d.ticks, 1);
  assert.match(html, /getElementById\(m\.error \? 'add-client-error' : 'add-client-warn'\)\?\.scrollIntoView/);
  assert.match(html, /id="add-client-warn" x-show="customerModal\.existingWarning"/);
  assert.match(html, /id="add-client-error" x-show="customerModal\.error"/);
  const mine = await addClient(reply(409, { code: 'ALREADY_MINE', error: 'See klient on juba sinu nimekirjas' }), 'ru');
  assert.deepEqual([mine.m.error, mine.d.loads], [T.clientMine.ru, 1]);
  // Every 400 comes in every language, the shared contact and schedule checks (haldus-core) too: the desk shows its own
  const core = require('../lib/haldus-core');
  const badContact = core.sanitizeContacts([{ name: 'Jaan', email: 'jaan@' }]).error;
  assert.equal((await addClient(reply(400, { error: badContact }), 'ru')).m.error, badContact.ru);
  const noDate = core.sanitizeSchedule({ frequency: 'weekly' }).error;
  assert.equal((await addClient(reply(400, { error: noDate }), 'es')).m.error, noDate.es);
  assert.equal((await addClient(reply(400, { error: { et: 'Nimi on kohustuslik', en: 'Name is required.' } }), 'en')).m.error, 'Name is required.');
  const full = await addClient(reply(402, { error: { et: 'Piir on täis', en: 'The limit is reached' }, upgrade: true }), 'en');
  assert.deepEqual([full.m.error, full.m.upgrade], ['The limit is reached', true]);
});

test('a saved client is sent trimmed and the last screen writes the first visit like every other date', async () => {
  const { m, sent, d } = await addClient(reply(200, { customer: { id: 'o9' }, createdVisits: [{ scheduledAt: '2030-01-08T08:00:00Z' }], inviteUrl: 'https://sukoda.ee/k/x', welcomeSent: true }));
  // The server reads exactly this body (functions/haldus.js createHome); only the name and address lose their outer spaces
  assert.deepEqual(sent[0], { name: 'Mari Maasikas', email: 'mari@example.com', phone: '', address: 'Pirita tee 12', size: 'medium', sendWelcome: true, force: false, contacts: [],
    schedule: { frequency: 'biweekly', anchorDate: '2030-01-08', time: '10:00', durationMin: 180, price: '' } });
  const once = await addClient(reply(200, { customer: { id: 'o9' } }), 'et', { frequency: 'once', oneOffDate: '2030-02-01', force: true, price: '65 €', showContact2: true, contact2: { name: 'Jaan', email: 'jaan@example.com' } });
  assert.deepEqual(once.sent[0], { name: 'Mari Maasikas', email: 'mari@example.com', phone: '', address: 'Pirita tee 12', size: 'medium', sendWelcome: true, force: true,
    contacts: [{ name: 'Jaan', email: 'jaan@example.com', notify: true }], oneOffVisit: { date: '2030-02-01', time: '10:00', price: '65 €' } });
  assert.equal(m.saving, false);
  assert.deepEqual([m.done.when, m.done.welcomeSent, m.error, d.loads], ['mid:2030-01-08T08:00:00Z', true, '', 1]);
  const noVisit = await addClient(reply(200, { customer: { id: 'o9' }, createdVisits: [] }));
  assert.equal(noVisit.m.done.when, 'mid:2030-01-08 10:00');
});

test('„Lisa klient“ stays open while it saves, says „Lisan…“, and names where its back link leads', () => {
  const busy = desk({ customerModal: { open: true, saving: true }, focusOpener() {} });
  deskMethod('closeForm').call(busy, 'customerModal');
  assert.equal(busy.customerModal.open, true);
  const at = html.indexOf('x-show="customerModal.open"');
  const form = html.slice(at, html.indexOf('CUSTOMER DETAIL', at));
  assert.match(form, /@click\.self="closeForm\('customerModal'\)" @keydown\.escape\.window="if \(customerModal\.open\) \{ \$event\.preventDefault\(\); closeForm\('customerModal'\); \}"/);
  assert.match(form, /class="p-back" @click="closeForm\('customerModal'\)" :disabled="customerModal\.saving"/);
  assert.match(form, /id="add-client-title" tabindex="-1"/);
  assert.match(form, /x-text="customerModal\.saving \? t\('adding'\) : t\('addClientTitle'\)"/);
  assert.doesNotMatch(form, /shareInvite|h-label|h-input|p-btn/);
  assert.deepEqual([T.adding.et, T.adding.en, T.adding.ru], ['Lisan…', 'Adding…', 'Добавляю…']);
  const opened = desk({ blankCustomerForm: () => ({}), focusForm(id) { this.focused = id; } });
  deskMethod('openCustomerModal').call(opened);
  assert.deepEqual([opened.customerModal.open, opened.focused], [true, 'add-client-title']);
  const back = deskMethod('clientBack');
  assert.equal(back.call(desk({ activeTab: 'today' })), T.tabToday.et);
  assert.equal(back.call(desk({ activeTab: 'customers' })), T.tabHomes.et);
});

test('a home\'s row says the next visit, else the rhythm, and keeps the away period', async () => {
  const realT = globalThis.T;
  try {
    const { d, time } = await dateDesk('et', '2026-12-03');
    globalThis.T = () => time;
    d.homeWhen = deskMethod('homeWhen');
    d.roleLabel = () => 'Aknapesu';
    d.awayLabel = (c) => (c.away ? 'Eemal 10. detsember – 12. detsember' : '');
    d.nextVisitFor = (id) => (id === 'next' ? { scheduledAt: '2026-12-04T08:00:00Z' } : null);
    const home = (o) => ({ id: 'x', role: 'cleaning', status: 'paid', ...o });
    assert.equal(d.homeWhen(home({ id: 'next' })), 'Homme 10:00');
    assert.equal(d.homeWhen(home({ id: 'next', away: true })), 'Homme 10:00 · Eemal 10. detsember – 12. detsember');
    assert.equal(d.homeWhen(home({ id: 'next', role: 'windows' })), 'Aknapesu · homme 10:00');
    // No visit in the loaded range is not a missing schedule
    assert.equal(d.homeWhen(home({ schedule: { frequency: 'biweekly' } })), T.schedTwo.et);
    assert.equal(d.homeWhen(home({ schedule: { frequency: 'weekly', active: false } })), T.needsTime.et);
    assert.equal(d.homeWhen(home({ status: 'cancelled', schedule: { frequency: 'monthly' } })), T.archived.et);
  } finally { globalThis.T = realT; }
});

test('the invite link lives under Kodud: its own screen, one link to it, nothing left on Konto', () => {
  const dock = html.match(/class="p-dock" :class="\[([^\]]*)\]/)[1];
  assert.match(dock, /'invite'/);
  assert.doesNotMatch(dock, /'addClient'/);
  assert.equal(html.split('id="homes-invite-link"').length - 1, 1);
  const at = html.indexOf('x-show="activeTab === \'invite\'"');
  const screen = html.slice(at, html.indexOf('SOOVID', at));
  assert.match(screen, /class="p-back" @click="backToHomes\(\)"/);
  assert.match(screen, /id="acc-invite-title" tabindex="-1" x-text="t\('inviteTitle'\)"/);
  assert.match(screen, /x-html="inviteQrSvg\(\)"/);
  assert.match(screen, /@click="copyInvite\(provider\.inviteUrl\)" x-text="t\('copyWord'\)"/);
  assert.match(screen, /@click="shareInvite\(provider\.inviteUrl\)" x-text="t\('shareLink'\)"/);
  const homes = html.slice(html.indexOf('x-show="activeTab === \'customers\'"'), at);
  assert.match(homes, /class="p-row" @click="openCustomerDetail\(c\)"/);
  assert.match(homes, /@click="openCustomerModal\(\)" class="p-go is-wide/);
  assert.match(homes, /id="homes-invite-link"[^>]*@click="openView\('invite'\)"/);
  assert.match(html, /@click="openView\('invite'\)" class="p-go-2 is-wide mt-2\.5" x-text="t\('shareInviteBtn'\)"/);
  assert.equal(screen.split('class="p-go ').length - 1, 1, 'one primary action');
  assert.equal(html.split('inviteQrSvg()"').length - 1, 1, 'the QR is drawn in one place');
  assert.doesNotMatch(html, /showInviteQr|digitalInvite/);
  const d = desk({ activeTab: 'invite', $nextTick() {} });
  deskMethod('backToHomes').call(d);
  assert.equal(d.activeTab, 'customers');
});

test('the notifications offer shows on the three main tabs only, never above a sub-screen\'s back link', () => {
  assert.match(html, /<section id="push-offer" hidden x-show="\['today', 'requests', 'customers'\]\.includes\(activeTab\)"/);
});

/* ── Slice 2c part 2: the client card as a sub-screen with form screens ── */

// The page keeps the element that opened the card in a module variable
globalThis.detailOpener = null;
const cardDesk = (extra = {}) => {
  const d = desk({
    todayStr: '2030-01-01', provider: {}, rowKey: () => 'k', range: {}, loads: 0, async loadData() { this.loads++; }, $nextTick() {},
    detail: { open: true, view: '', saving: false, error: 'old', customer: { id: 'o1', name: 'Mari', email: 'mari@example.com', providerNotes: 'võti mati all', contacts: [{ name: 'Jaan', email: 'jaan@example.com', notify: true }], schedule: { frequency: 'weekly', anchorDate: '2030-01-08', time: '09:00', durationMin: 120, price: '65 €' } } },
    ...extra,
  });
  for (const name of ['openDetailView', 'closeDetailView', 'leaveDetailView', 'focusShown', 'detailBack']) d[name] = deskMethod(name);
  return d;
};

test('a part of the client card opens from what is saved and a draft left behind is dropped', () => {
  const d = cardDesk();
  d.openDetailView('notes');
  assert.deepEqual([d.detail.view, d.detail.notes, d.detail.error], ['notes', 'võti mati all', '']);
  d.detail.notes = 'pooleli mustand';
  d.closeDetailView();
  d.openDetailView('notes');
  assert.equal(d.detail.notes, 'võti mati all');
  d.openDetailView('contacts');
  assert.deepEqual(d.detail.contactsForm, [{ _k: 'k', name: 'Jaan', email: 'jaan@example.com', notify: true }]);
  d.openDetailView('schedule');
  assert.deepEqual(d.detail.scheduleForm, { active: true, frequency: 'weekly', anchorDate: '2030-01-08', time: '09:00', durationMin: 120, price: '65 €' });
});

test('back, Escape and a click outside go one step: form screen to card, card to Kodud, and nowhere while saving', () => {
  const d = cardDesk();
  d.openDetailView('away');
  d.detailBack();
  assert.deepEqual([d.detail.view, d.detail.open], ['', true]);
  d.detailBack();
  assert.equal(d.detail.open, false);
  const busy = cardDesk();
  busy.openDetailView('notes'); busy.detail.saving = true;
  busy.detailBack();
  assert.deepEqual([busy.detail.view, busy.detail.open], ['notes', true]);
});

test('the card\'s forms send what they sent before, say „Salvestatud“ and keep a failure on the form', async () => {
  const sent = [];
  const good = cardDesk({ async api(path, o) { sent.push([path, JSON.parse(o.body)]); return ok({ created: [] }); } });
  good.openDetailView('notes'); good.detail.notes = 'uus';
  await deskMethod('saveNotes').call(good);
  good.openDetailView('contacts'); good.detail.contactsForm.push({ _k: 'x', name: '', email: '', notify: true });
  await deskMethod('saveContacts').call(good);
  good.openDetailView('schedule');
  await deskMethod('saveSchedule').call(good);
  assert.deepEqual(sent, [
    ['/api/haldus/customers/update', { orderId: 'o1', providerNotes: 'uus' }],
    ['/api/haldus/customers/update', { orderId: 'o1', contacts: [{ name: 'Jaan', email: 'jaan@example.com', notify: true }] }],
    ['/api/haldus/schedule', { orderId: 'o1', schedule: { active: true, frequency: 'weekly', anchorDate: '2030-01-08', time: '09:00', durationMin: 120, price: '65 €' }, notify: true }],
  ]);
  assert.deepEqual([good.toasts.slice(0, 2), good.detail.view, good.loads], [[T.saved.et, T.saved.et], '', 3]);
  const lost = cardDesk({ async api() { throw new TypeError('Load failed'); } });
  lost.openDetailView('notes');
  await deskMethod('saveNotes').call(lost);
  assert.deepEqual([lost.detail.error, lost.detail.view, lost.detail.saving, lost.toasts], [T.netFail.et, 'notes', false, []]);
});

test('a form screen of the card hands focus over: to its title when it opens, to its row after back and after a save', async () => {
  const focused = [];
  globalThis.document = { getElementById: (id) => ({ focus: () => focused.push(id) }) };
  globalThis.requestAnimationFrame = (f) => f();
  try {
    const d = cardDesk({ $nextTick(f) { f(); }, async api() { return ok({}); } });
    d.openDetailView('away');
    d.closeDetailView();
    d.openDetailView('notes');
    await deskMethod('saveNotes').call(d);
    // Adding a period greys the button that had focus: the screen's title takes it
    d.openDetailView('away'); d.detail.awayForm.from = '2030-02-01';
    await deskMethod('addCustomerAway').call(d);
    assert.deepEqual(focused, ['detail-view-away', 'detail-row-away', 'detail-view-notes', 'detail-row-notes', 'detail-view-away', 'detail-view-away']);
    assert.deepEqual(d.detail.awayForm, { from: '', to: '', note: '' });
  } finally {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
  }
});

test('while a save runs the card stays open and a form screen\'s back link goes nowhere', () => {
  const onCard = cardDesk(); onCard.detail.saving = true;
  onCard.detailBack();
  assert.equal(onCard.detail.open, true, 'the card stays open while a save or the end of a partnership runs');
  const busy = cardDesk(); busy.openDetailView('notes'); busy.detail.saving = true;
  busy.closeDetailView();
  assert.equal(busy.detail.view, 'notes', 'the form screen\'s back link goes nowhere mid-save');
});

test('every form screen of the card opens from what is saved, switched off where nothing is', () => {
  const realT = globalThis.T;
  globalThis.T = () => ({ shiftDateString: (day, n) => `${day}+${n}` });
  try {
    const d = cardDesk();
    d.openDetailView('contacts'); d.detail.contactsForm[0].name = 'mustand'; d.closeDetailView(); d.openDetailView('contacts');
    assert.equal(d.detail.contactsForm[0].name, 'Jaan', 'contacts draft dropped');
    d.openDetailView('schedule'); d.detail.scheduleForm.time = '15:00'; d.closeDetailView(); d.openDetailView('schedule');
    assert.equal(d.detail.scheduleForm.time, '09:00', 'schedule draft dropped');
    d.openDetailView('away'); d.detail.awayForm.from = '2030-02-01'; d.closeDetailView(); d.openDetailView('away');
    assert.deepEqual(d.detail.awayForm, { from: '', to: '', note: '' }, 'away draft dropped');
    delete d.detail.customer.schedule;
    d.openDetailView('schedule');
    assert.deepEqual(d.detail.scheduleForm, { active: false, frequency: 'biweekly', anchorDate: '2030-01-01+7', time: '10:00', durationMin: 180, price: '' }, 'a home without a schedule opens switched off, the defaults wait behind the tick');
    d.openDetailView('rhythm'); d.detail.maintForm.name = 'pooleli rida'; d.closeDetailView(); d.openDetailView('rhythm');
    assert.deepEqual(d.detail.maintForm, { name: '', intervalMonths: 6 }, 'rhythm draft dropped');
  } finally { globalThis.T = realT; }
});

test('away sends what it sent before; a failed save stays on its form', async () => {
  const focused = [];
  globalThis.document = { getElementById: (id) => ({ focus: () => focused.push(id) }) };
  globalThis.requestAnimationFrame = (f) => f();
  const realConfirm = globalThis.confirm; globalThis.confirm = () => true;
  try {
    const sent = [];
    const d = cardDesk({ $nextTick(f) { f(); }, async api(path, o) { sent.push([path, JSON.parse(o.body)]); return ok({ cancelled: [], restored: 0 }); } });
    d.openDetailView('away'); Object.assign(d.detail.awayForm, { from: '2030-02-01', note: 'reis' });
    await deskMethod('addCustomerAway').call(d);
    focused.length = 0;
    await deskMethod('removeCustomerAway').call(d, { id: 'p1' });
    assert.deepEqual(sent, [
      ['/api/haldus/customers/away', { orderId: 'o1', from: '2030-02-01', to: '2030-02-01', note: 'reis' }],
      ['/api/haldus/customers/away/remove', { orderId: 'o1', periodId: 'p1' }],
    ], 'bodies');
    assert.deepEqual(focused, ['detail-view-away'], 'the title takes focus after a period is removed');
    d.detailBack(); d.openDetailView('contacts');
    await deskMethod('saveContacts').call(d);
    assert.equal(d.detail.view, '', 'a saved contacts form goes back to the card');
    for (const save of ['saveContacts', 'saveSchedule']) {
      const lost = cardDesk({ async api() { throw new TypeError('Load failed'); } });
      lost.openDetailView(save.slice(4).toLowerCase());
      await deskMethod(save).call(lost);
      assert.deepEqual([lost.detail.error, lost.detail.view, lost.toasts], [T.netFail.et, save.slice(4).toLowerCase(), []], '' + save);
    }
  } finally { delete globalThis.document; delete globalThis.requestAnimationFrame; globalThis.confirm = realConfirm; }
});

test('the card takes focus on its title and gives it back to the Kodud row', () => {
  const focused = [];
  globalThis.document = { activeElement: { isConnected: true, getClientRects: () => [1], focus: () => focused.push('opener') }, getElementById: (id) => ({ focus: () => focused.push(id) }) };
  globalThis.requestAnimationFrame = (f) => f();
  try {
    const d = cardDesk({ $nextTick(f) { f(); } });
    deskMethod('openCustomerDetail').call(d, { id: 'o2', name: 'Jüri', providerNotes: '' });
    assert.deepEqual([d.detail.open, d.detail.view, d.detail.customer.id], [true, '', 'o2']);
    d.detailBack();
    assert.deepEqual([focused, d.detail.open], [['detail-title', 'opener'], false]);
  } finally { delete globalThis.document; delete globalThis.requestAnimationFrame; globalThis.detailOpener = null; }
});

test('the card writes its dates long and its row lines from the saved home', async () => {
  const realT = globalThis.T;
  try {
    const { d, time } = await dateDesk('et', '2026-12-03');
    globalThis.T = () => time;
    globalThis.WEEKDAYS = ['pühapäev', 'esmaspäev', 'teisipäev', 'kolmapäev', 'neljapäev', 'reede', 'laupäev'];
    d.todayStr = '2026-12-03'; d.sumLabel = (c) => c / 100 + ' €'; d.maintName = (it) => it.name;
    for (const name of ['listDate', 'nameOf', 'invoiceLine', 'maintDueLabel', 'awayLine', 'contactsLine', 'rhythmLine', 'schedulePreview']) d[name] = deskMethod(name);
    assert.deepEqual([d.listDate('2026-12-02'), d.listDate('2025-03-14'), d.listDate('')], ['2. detsember', '14. märts 2025', ''], 'listDate');
    assert.equal(d.invoiceLine({ at: '2026-12-02T10:00:00Z', name: 'Koristus', cents: 6500 }), '2. detsember · Koristus · 65 €', 'invoiceLine');
    assert.equal(d.maintDueLabel({ nextDueAt: '2027-03-01', state: 'ok' }), 'Järgmine 1. märts 2027', 'maintDueLabel');
    assert.equal(d.awayLine({ awayPeriods: [{ from: '2027-03-01', to: '2027-03-01' }, { from: '2027-04-02', to: '2027-04-09' }] }), '1. märts 2027, 2. aprill 2027 – 9. aprill 2027', 'awayLine');
    assert.equal(d.awayLine({}), T.noAway.et);
    assert.equal(d.contactsLine({ email: 'mari@example.com', contacts: [{ name: 'Jaan', email: 'j@example.com' }, { name: 'Mati', notify: false }, { email: 'a@example.com' }] }), 'mari@example.com, Jaan, a@example.com', 'contactsLine');
    assert.equal(d.rhythmLine({ maintenance: [{ name: 'Filtrid' }, { name: 'Aknad' }] }), 'Filtrid, Aknad', 'rhythmLine');
    assert.equal(d.schedulePreview({ active: true, frequency: 'weekly', anchorDate: '2026-12-10', time: '09:00' }), 'Igal neljapäeval kell 09:00, esimene visiit 10. detsember. Ajad tekivad 45 päeva ette.', 'schedulePreview');
  } finally { globalThis.T = realT; delete globalThis.WEEKDAYS; }
});

test('each row opens its own screen, and each screen has its own title, back link, error line and „Salvesta“', () => {
  const at = html.indexOf('x-show="detail.open"');
  const card = html.slice(at, html.indexOf('CONFIRM REQUEST FORM', at));
  assert.match(html.slice(at, at + 400), /@click\.self="detailBack\(\)"/, 'a click outside goes one step');
  for (const view of ['schedule', 'rhythm', 'away', 'contacts', 'notes']) {
    assert.match(card, new RegExp(`id="detail-row-${view}"[^>]* @click="openDetailView\\('${view}'\\)"`), '' + view + ' row opens its own view');
    const from = card.indexOf(`x-show="detail.view === '${view}'"`);
    const next = card.indexOf('x-show="detail.view ===', from + 1);
    const screen = card.slice(from, next < 0 ? undefined : next);
    assert.ok(screen.includes(`id="detail-view-${view}" tabindex="-1"`), '' + view + ' title inside its own screen');
    assert.ok(screen.includes('class="p-back" @click="closeDetailView()" :disabled="detail.saving"'), '' + view + ' back link waits for a save');
    assert.ok(screen.includes('x-text="detail.error" role="alert"'), '' + view + ' shows the failure');
  }
  const SAVES = { schedule: 'saveSchedule', away: 'addCustomerAway', contacts: 'saveContacts', notes: 'saveNotes' };
  for (const [view, save] of Object.entries(SAVES)) {
    const from = card.indexOf(`x-show="detail.view === '${view}'"`);
    const next = card.indexOf('x-show="detail.view ===', from + 1);
    const go = card.slice(from, next < 0 ? undefined : next).match(/<button[^\n]*class="p-go is-wide[^\n]*/);
    assert.ok(go, '' + view + ' has a primary button');
    const busy = view === 'away' ? "detail.busy === 'away:add'" : 'detail.saving';
    assert.ok(go[0].includes(`@click="${save}()"`) && go[0].includes(':disabled="detail.saving') && go[0].includes(`x-text="${busy} ? t('savingProfile') : t('save')"`), '' + view + ' button saves, waits and says „Salvesta“ / „Salvestan…“');
  }
  assert.deepEqual([T.schedPreviewWeek.et.includes('esimene visiit {from}'), T.schedPreviewTwo.et.includes('esimene visiit {from}')], [true, true], 'P6g');
});

test('a save shows on the card at once and frees it while the list reloads', async () => {
  const d = cardDesk({
    // A reload that never answers: no save may wait for it
    loadData() { this.loads++; return new Promise(() => {}); },
    async api(path, o) { const b = JSON.parse(o.body); return ok({ customer: { contacts: b.contacts || [{ name: 'Jaan', email: 'jaan@example.com', notify: true }], providerNotes: 'providerNotes' in b ? b.providerNotes : 'võti mati all' }, schedule: { active: true, frequency: 'weekly', anchorDate: '2030-01-08', time: '15:00', durationMin: 120 } }); },
  });
  d.openDetailView('notes'); d.detail.notes = 'uus';
  await deskMethod('saveNotes').call(d);
  // The reload has not changed the home here: the row and a reopened form still show what was saved
  d.openDetailView('notes');
  assert.deepEqual([d.detail.customer.providerNotes, d.detail.notes], ['uus', 'uus']);
  d.openDetailView('contacts'); d.detail.contactsForm.push({ _k: 'x', name: 'Mati', email: 'mati@example.com', notify: true });
  await deskMethod('saveContacts').call(d);
  assert.deepEqual(d.detail.customer.contacts.map((c) => c.name), ['Jaan', 'Mati']);
  d.openDetailView('schedule'); d.detail.scheduleForm.time = '15:00';
  await deskMethod('saveSchedule').call(d);
  assert.equal(d.detail.customer.schedule.time, '15:00');
  assert.deepEqual([d.detail.saving, d.loads], [false, 3], 'a save ends before its reload does, so its `finally` cannot free a later save');
});

test('an untouched form of a home without a schedule posts nothing', async () => {
  const sent = [];
  const d = cardDesk({ async api(path) { sent.push(path); return ok({}); } });
  delete d.detail.customer.schedule;
  const realT = globalThis.T;
  globalThis.T = () => ({ shiftDateString: (day) => day });
  try { d.openDetailView('schedule'); } finally { globalThis.T = realT; }
  await deskMethod('saveSchedule').call(d);
  // Off stays off, and an empty schedule's toast would speak of a mail
  assert.deepEqual([sent, d.toasts, d.detail.view, d.detail.saving], [[], [], '', false]);
  // Switching off what is on is still a save
  d.detail.customer.schedule = { active: true, frequency: 'weekly', anchorDate: '2030-01-08', time: '09:00', durationMin: 120 };
  d.openDetailView('schedule'); d.detail.scheduleForm.active = false;
  await deskMethod('saveSchedule').call(d);
  assert.deepEqual(sent, ['/api/haldus/schedule']);
});

test('a visit on the calendar day and the client card is a row in the one look, with its links under the name', () => {
  assert.ok(!/visitCard|handleCardClick|data-act=/.test(html), 'the old card drawn as an HTML string is gone');
  const lists = html.match(/<div class="p-rows[^"]*" x-show="(dayVisits\(selectedDay\)|customerUpcoming\(detail\.customer\?\.id\))\.length">\s*<template x-for="b in \1"[^>]*>\s*<div class="p-line is-static is-top h-pad">[\s\S]*?<\/template>/g) || [];
  assert.equal(lists.length, 2, 'both lists are .p-rows of read lines');
  for (const list of lists) {
    for (const call of ['completeVisit(b)', 'openVisitModal({ booking: b })', 'cancelVisit(b)']) assert.ok(list.includes('class="p-link" :disabled="todaySavingId === b.id" @click="' + call + '"'), call);
    assert.ok(list.includes('x-show="visitIsPast(b)" class="p-link"'), '„Tehtud“ only once the visit has passed');
    assert.ok(list.includes('<span class="flex flex-wrap gap-x-5" x-show="visitIsLive(b)">'), 'a visit already marked has no links');
    assert.ok(!/text-xs|border border-line|bg-white/.test(list), 'no hand-set card');
  }
  const d = desk({ isCleaningProvider: true, bookings: [], addressFor: (b) => b.address || '', todayTasks: () => [] });
  for (const name of ['visitRowMeta', 'visitRowSide', 'visitIsLive', 'visitIsPast', 'visitJobLine', 'streetTitle', 'nameOf']) d[name] = deskMethod(name);
  const ahead = { status: 'scheduled', scheduledAt: '2999-01-05T08:00:00.000Z', endTime: '2999-01-05T11:00:00.000Z', customerName: 'Anna Tamm', address: 'Pirita tee 12, Tallinn' };
  assert.equal(d.visitRowMeta(ahead, false), 'Anna Tamm · koristus');
  assert.equal(d.visitRowMeta(ahead, true), 'Koristus', 'the client card already names the home');
  assert.equal(d.visitRowMeta({ ...ahead, address: '' }, false), 'Koristus', 'a home without an address is named once');
  // A flower visit of its own: visitJobLine leaves flowers to „Võta kaasa“, so the row would have no name
  d.bookings = [{ serviceId: 'flowers', serviceName: 'Lilled' }];
  const bouquet = { ...ahead, kind: 'extra', serviceId: 'flowers', serviceName: 'Lilled', price: '25 €' };
  assert.deepEqual([d.visitRowMeta(bouquet, false), d.visitRowMeta(bouquet, true)], ['Anna Tamm · lilled', 'Lilled']);
  d.bookings = [];
  assert.deepEqual([d.visitRowSide(ahead), d.visitIsLive(ahead), d.visitIsPast(ahead)], ['', true, false]);
  const gone = { ...ahead, scheduledAt: '2020-01-05T08:00:00.000Z', endTime: '2020-01-05T11:00:00.000Z', price: '47 €' };
  assert.deepEqual([d.visitRowSide(gone), d.visitIsPast(gone)], ['Märkimata · 47 €', true]);
  assert.deepEqual([d.visitRowSide({ ...gone, status: 'completed' }), d.visitIsLive({ ...gone, status: 'completed' })], ['Tehtud · 47 €', false]);
});

// docs/plaanid/2026-12-08-lilled-ilma-poeta.md: flowers are a wish, never a setting of the home
test('„Võta kaasa: lilled“ shows on the day the client asked for a bouquet, and never from a home\'s old flower setting', () => {
  const visit = { id: 'v1', orderId: 'o1', status: 'scheduled', scheduledAt: '2030-01-08T08:00:00.000Z' };
  const wish = { id: 'f1', orderId: 'o1', status: 'scheduled', serviceId: 'flowers', price: '25 €', scheduledAt: '2030-01-08T08:00:00.000Z' };
  const d = desk({
    isCleaningProvider: true, bookings: [visit, wish],
    customers: [{ id: 'o1', homeProfile: { flowerPreference: 'valged' }, flowers: { auto: true, floristId: 'f9' } }],
    dateOf: (iso) => String(iso).slice(0, 10),
  });
  for (const name of ['bringLine', 'customerOf']) d[name] = deskMethod(name);
  assert.equal(d.bringLine(visit), 'Võta kaasa: lilled · 25 € · valged', 'the wish, its amount and the home\'s preference');
  d.bookings = [visit, { ...wish, scheduledAt: '2030-01-15T08:00:00.000Z' }];
  assert.equal(d.bringLine(visit), '', 'a wish for another day says nothing today');
  d.bookings = [visit, { ...wish, status: 'cancelled' }];
  assert.equal(d.bringLine(visit), '', 'a cancelled wish says nothing');
  d.bookings = [visit];
  assert.equal(d.bringLine(visit), '', 'flowers.auto and floristId left on an old home bring no line');
  assert.ok(!/flowersOrdered|flowersForm|saveFlowers|flowersLabel|this\.florists|detail-row-flowers|customers\/flowers/.test(html), 'the desk has no flowers form, shop list or shop order mark');
});

test('the month row gives the sum and its invoice link at most half the row, so a Russian label wraps and the name stays', () => {
  const row = html.slice(html.indexOf('<template x-for="home in monthBlock.homes"'), html.indexOf('</template>', html.indexOf('<template x-for="home in monthBlock.homes"')));
  assert.ok(row.includes('<div class="p-line is-static is-top h-pad">') && row.includes('<span class="h-month-side">'), row.slice(0, 200));
  assert.ok(!/shrink-0|items-start/.test(row), 'utilities that lose to .p-line, and the column that never gave way');
  assert.match(read('assets/css/main.css'), /\.h-month-side \{ flex-shrink: 0; max-width: 50%; text-align: right; \}/);
});

test('on the card only the pressed control says its verb in progress, and a typed rhythm row survives a failed add', async () => {
  const realConfirm = globalThis.confirm; globalThis.confirm = () => true;
  try {
    const seen = [];
    const d = cardDesk({ customers: [], async api(path) { seen.push([path.split('/').pop(), this.detail.busy]); return ok({ maintenance: [], cancelled: [] }); } });
    d.openDetailView('rhythm'); d.detail.maintForm.name = 'Kardinad';
    await deskMethod('maintAction').call(d, { action: 'remove', itemId: 'i1' });
    await deskMethod('maintAction').call(d, { action: 'update', itemId: 'i2', doneBy: 'home' });
    await deskMethod('maintAction').call(d, { action: 'add', catalogId: 'windows' });
    assert.equal(d.detail.maintForm.name, 'Kardinad', 'a chip does not clear the typed row');
    await deskMethod('maintAction').call(d, { action: 'add', name: 'Kardinad', intervalMonths: 6 });
    assert.equal(d.detail.maintForm.name, '');
    d.detail.awayForm = { from: '2030-02-01', to: '', note: '' };
    await deskMethod('addCustomerAway').call(d);
    await deskMethod('removeCustomerAway').call(d, { id: 'p1' });
    assert.deepEqual(seen, [['maintenance', 'remove:i1'], ['maintenance', 'update:i2'], ['maintenance', 'add:windows'], ['maintenance', 'add:own'], ['away', 'away:add'], ['remove', 'away:p1']]);
    assert.deepEqual([d.detail.busy, d.detail.saving], ['', false]);
    const lost = cardDesk({ async api() { throw new TypeError('Load failed'); } });
    lost.detail.maintForm = { name: 'Kardinad', intervalMonths: 6 };
    await deskMethod('maintAction').call(lost, { action: 'add', name: 'Kardinad', intervalMonths: 6 });
    assert.deepEqual([lost.detail.maintForm.name, lost.detail.error, lost.detail.busy], ['Kardinad', T.netFail.et, '']);
  } finally { globalThis.confirm = realConfirm; }
  const at = html.indexOf('x-show="detail.open"');
  const card = html.slice(at, html.indexOf('CONFIRM REQUEST FORM', at));
  for (const say of ["detail.busy === 'update:' + it.id ? t('savingProfile') :", "detail.busy === 'away:' + p.id ? t('removing') : t('remove')", "detail.busy === 'remove:' + it.id ? t('removing') : t('remove')", "detail.busy === 'done:' + it.id ? t('saving') : t('doneToday')", "detail.busy === 'add:own' ? t('adding') : t('add')", "detail.busy === 'add:' + m.id ? t('adding') :"]) assert.ok(card.includes(say), say);
  const dead = (card.match(/class="[^"]*"/g) || []).filter((c) => /\bp-(?:line|chip|field|area)\b/.test(c) && /(?:^|[\s"])(?:items-start|cursor-default|text-muted|mt-\d)/.test(c));
  assert.deepEqual(dead, [], 'a utility loses to these unlayered classes: use the modifier or a wrapper');
  assert.doesNotMatch(card, /class="p-chip[^>]*:class="[^"]*text-muted/);
});

test('a home\'s row says an away period as a date or a range, in the long form and by the Tallinn day', async () => {
  const realT = globalThis.T;
  try {
    const said = {};
    for (const lang of ['et', 'en', 'ru']) {
      const { d, time } = await dateDesk(lang, '2026-12-03');
      globalThis.T = () => time;
      d.listDate = deskMethod('listDate'); d.awayLabel = deskMethod('awayLabel');
      said[lang] = [
        d.awayLabel({ awayPeriods: [{ from: '2026-12-01', to: '2026-12-03' }] }),
        d.awayLabel({ awayPeriods: [{ from: '2026-12-04', to: '2026-12-11' }] }),
        d.awayLabel({ awayPeriods: [{ from: '2026-12-10', to: '2026-12-10' }] }),
        d.awayLabel({ awayPeriods: [{ from: '2026-12-18', to: '2026-12-20' }] }),
        d.awayLabel({ awayPeriods: [{ from: '2026-11-01', to: '2026-12-02' }] }),
        d.awayLabel({}),
      ];
    }
    assert.deepEqual(said.et, ['Eemal 1. detsember – 3. detsember', 'Eemal 4. detsember – 11. detsember', 'Eemal 10. detsember', '', '', ''], 'now, within 14 days, one day, later than 14 days, over, none');
    assert.deepEqual(said.en.slice(0, 2), ['Away 1 December – 3 December', 'Away 4 December – 11 December']);
    assert.deepEqual(said.ru.slice(0, 2), ['В отъезде 1 декабря – 3 декабря', 'В отъезде 4 декабря – 11 декабря']);
    const late = await dateDesk('et', '2026-12-20');
    globalThis.T = () => late.time;
    late.d.listDate = deskMethod('listDate'); late.d.awayLabel = deskMethod('awayLabel');
    assert.equal(late.d.awayLabel({ awayPeriods: [{ from: '2026-12-28', to: '2027-01-05' }] }), 'Eemal 28. detsember – 5. jaanuar 2027');
  } finally { globalThis.T = realT; }
});

test('the client card is a sub-screen in the shared classes, with one row per part', () => {
  const at = html.indexOf('x-show="detail.open"');
  const card = html.slice(at, html.indexOf('CONFIRM REQUEST FORM', at));
  assert.doesNotMatch(card, /h-label|h-input|h-select|h-link|h-chip|p-btn|text-red-|bg-red-|fmtDateShort/);
  for (const view of ['schedule', 'rhythm', 'away', 'contacts', 'notes']) {
    assert.ok(card.includes(`id="detail-row-${view}"`) && card.includes(`@click="openDetailView('${view}')"`), view + ' row');
    assert.ok(card.includes(`x-show="detail.view === '${view}'"`) && card.includes(`id="detail-view-${view}" tabindex="-1"`), view + ' screen');
  }
  assert.match(card, /id="detail-title" tabindex="-1" class="p-sub-title"/);
  assert.match(card, /class="p-back" @click="detailBack\(\)" :disabled="detail\.saving"/);
});

// ---------- „Hinnas sees“ lõik 3 (docs/plaanid/2026-12-02-hinnas-sees.md) ----------

/** A desk that prices wishes as the page does */
function pricingDesk(extra = {}) {
  const d = desk({
    customers: [{ id: 'own', ownHome: true, role: 'cleaning' }, { id: 'suk', ownHome: false, role: 'cleaning' }, { id: 'fix', ownHome: false, role: 'handyman' }],
    provider: { availability: { includedExtras: ['linens'], ownServices: [{ id: 'own-ab12cd', name: 'Triikimine kodus', price: '15 €', included: true }, { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €' }] } },
    availForm: { extraPrices: { ironing: '30 €/h', linens: '25 €' } },
    termsFor() { return null; },
    ...extra,
  });
  for (const name of ['customerOf', 'termsIncluded', 'priceIncluded', 'priceApplies', 'listPriceFor', 'syncVisitPrice', 'requestPriceShown', 'requestPriceSent', 'ownClientOrder', 'ownClientRequest', 'clientSource']) d[name] = deskMethod(name);
  return d;
}

test('a wish for her own ticked service is „Hinnas sees“ on the desk and sends no price, in her own client\'s home only', () => {
  const d = pricingDesk();
  const ticked = { orderId: 'own', serviceId: 'other', ownService: { id: 'own-ab12cd', name: 'Triikimine kodus' } };
  assert.equal(d.priceIncluded(ticked), true);
  assert.equal(d.requestPriceShown(ticked), T.termsIncluded.et);
  assert.equal(d.requestPriceSent(ticked, d.requestPriceShown(ticked)), '');
  // An unticked own service keeps the price the wish carries
  const priced = { orderId: 'own', serviceId: 'other', ownService: { id: 'own-xy34xy', name: 'Rõdu pesu' }, price: '20 €' };
  assert.equal(d.priceIncluded(priced), false);
  assert.equal(d.requestPriceShown(priced), '20 €');
  assert.equal(d.requestPriceSent(priced, '20 €'), '20 €');
  // An unticked own service with no price on the wish is not „Hinnas sees“ either: only the tick makes it so
  assert.equal(d.priceIncluded({ orderId: 'own', serviceId: 'other', ownService: { id: 'own-xy34xy', name: 'Rõdu pesu' } }), false);
  // A wish made before she ticked the row keeps the price the client was shown
  const before = { ...ticked, price: '15 €' };
  assert.equal(d.priceIncluded(before), false, 'so the confirm window shows the price field, not „Hinnas sees“ over a price it would send');
  assert.equal(d.requestPriceShown(before), '15 €');
  assert.equal(d.requestPriceSent(before, '15 €'), '15 €');
  // The tick does not count in a home that came through SUKODA
  assert.equal(d.priceIncluded({ ...ticked, orderId: 'suk' }), false);
  // A plain "other" wish is not her own service
  assert.equal(d.priceIncluded({ orderId: 'own', serviceId: 'other' }), false);
  // The catalogue tick still counts, as before
  assert.equal(d.priceIncluded({ orderId: 'own', serviceId: 'linens' }), true);
  assert.equal(d.priceIncluded({ orderId: 'suk', serviceId: 'linens' }), false);
  // The confirm window asks before a wish is chosen
  assert.equal(d.priceIncluded(null), false);
});

test('her list price is pre-filled only for her own client; a home that came through SUKODA gets an empty price field', () => {
  const d = pricingDesk();
  assert.equal(d.requestPriceShown({ orderId: 'own', serviceId: 'ironing' }), '30 €/h');
  assert.equal(d.requestPriceShown({ orderId: 'suk', serviceId: 'ironing' }), '');
  assert.equal(d.requestPriceShown({ orderId: 'gone', serviceId: 'ironing' }), '', 'a home she no longer has');
  // A ticked catalogue row is never pre-filled; flowers are hers in every home
  assert.equal(d.listPriceFor({ orderId: 'own' }, 'linens'), '');
  d.availForm.extraPrices.flowers = '40 €';
  assert.equal(d.listPriceFor({ orderId: 'suk' }, 'flowers'), '40 €');
  // „Lisa visiit“ follows the same rule on both selects: the service fills it, a change of client to a SUKODA home empties it
  assert.match(html, /<select id="visit-type" x-model="visitModal\.serviceId" @change="syncVisitPrice\(\)"/);
  assert.match(html, /<select id="visit-client" x-model="visitModal\.orderId" @change="syncVisitPrice\(\)"/);
  d.visitModal = { orderId: 'own', serviceId: 'ironing', price: '' };
  d.syncVisitPrice();
  assert.equal(d.visitModal.price, '30 €/h');
  d.visitModal.orderId = 'suk';
  d.syncVisitPrice();
  assert.equal(d.visitModal.price, '', 'her list price does not follow to a home that pays the SUKODA price');
  d.visitModal.price = '50 €';
  d.syncVisitPrice();
  assert.equal(d.visitModal.price, '50 €', 'a price she typed herself stays');
  d.visitModal = { orderId: 'suk', serviceId: 'ironing', price: '' };
  d.syncVisitPrice();
  assert.equal(d.visitModal.price, '');
});

test('the price field is offered only where her price counts: her own client\'s home, and flowers anywhere', () => {
  const d = pricingDesk();
  assert.equal(d.priceApplies({ orderId: 'own' }, 'windows'), true);
  assert.equal(d.priceApplies({ orderId: 'suk' }, 'windows'), false, 'the card took SUKODA\'s price there and the server drops a second one');
  assert.equal(d.priceApplies({ orderId: 'suk' }, 'flowers'), true);
  assert.equal(d.priceApplies({ orderId: '' }, 'windows'), true, '„Lisa visiit“ before a client is chosen');
  assert.equal(d.priceApplies(null, undefined), true, 'the closed confirm window');
  assert.equal(d.priceApplies({ orderId: 'fix' }, 'small-repairs'), true, 'a partner of another trade keeps the field');
  assert.equal(d.priceApplies({ orderId: 'gone' }, 'windows'), false, 'a home she no longer has');
  // The standing schedule's price per visit follows the same rule
  assert.match(html, /<div class="sm:col-span-2" x-show="priceApplies\(\{ orderId: detail\.customer\?\.id \}, null\)"><label class="eyebrow" for="sched-price"/);
  // „Tehtud“ counts into her month only what her own client owes her
  assert.match(html, /const cents = this\.ownClientOrder\(b\.orderId\) \? sameDay\.reduce\(\(sum, o\) => sum \+ \(this\.priceCents\(o\.price\) \|\| 0\), 0\) : 0;/);
  assert.match(html, /<div x-show="confirmModal\.request\?\.type !== 'reschedule' && !priceIncluded\(confirmModal\.request\) && priceApplies\(confirmModal\.request, confirmModal\.request\?\.serviceId\)">\s*<label class="eyebrow" for="confirm-price"/);
  assert.match(html, /<div x-show="!visitModal\.bookingId && priceApplies\(visitModal, visitModal\.serviceId\)" class="mt-6">\s*<label class="eyebrow" for="visit-price"/);
  // One rule for "her own client" on the desk: the server's ownHome, for the hint, the label and the month row alike
  assert.equal(d.ownClientOrder('own'), true);
  assert.equal(d.ownClientOrder('suk'), false);
  assert.equal(d.ownClientRequest({ orderId: 'own' }), true);
  assert.equal(d.clientSource({ ownHome: true }), T.ownClient.et);
  assert.equal(d.clientSource({ ownHome: false, source: 'manual' }), T.sukodaClient.et);
  const hasOwn = deskMethod('hasOwnClients');
  assert.equal(hasOwn.call({ customers: [{ ownHome: false, billing: 'provider', source: 'manual' }] }), false);
  assert.equal(hasOwn.call({ customers: [{ ownHome: true }] }), true);
  assert.doesNotMatch(html.slice(html.indexOf('get hasOwnClients()'), html.indexOf('sumLabel(cents)')), /billing|source/);
});

test('her own service row has the „Hinnas sees“ tick under its name, the price field hides when ticked and the lead says whom it is for', async () => {
  const rows = html.slice(html.indexOf('x-for="(own, i) in availForm.ownServices"'), html.indexOf("x-show=\"!offeredRows.length && !(availForm.ownServices || []).length\""));
  assert.match(rows, /<input type="checkbox" class="mt-1 accent-black" x-model="own\.included" :aria-label="\(own\.name \|\| t\('ownServicePh'\)\) \+ ': ' \+ t\('includedPrice'\)">/);
  assert.match(rows, /<input x-show="!own\.included" type="text" maxlength="40" class="h-price-in"/);
  assert.match(T.servicesLead.et, /märgi selle juurde „Hinnas sees“\. Hinnad ja „Hinnas sees“ kehtivad sinu enda klientidele\.$/);
  assert.match(T.servicesLead.en, /Prices and “Included in the price” apply to your own clients\.$/);
  // No text promises that every client sees her prices: a home that came through SUKODA sees SUKODA's
  assert.equal(T.servicesEmpty.et, 'Lisa teenused, mida pakud. Sinu enda klient näeb neid koos hinnaga.');
  assert.equal(T.priceNoteLabel.et, 'Hinnad (sinu klient näeb)');
  for (const key of ['servicesEmpty', 'priceNoteLabel']) for (const l of ['en', 'ru']) assert.match(T[key][l], /[Yy]our|[Вв]аши/, `${key}.${l}`);
  assert.match(T.servicesLead.ru, /Цены и «Включено в цену» действуют для ваших собственных клиентов\.$/);
  // The save sends the row with its tick, and a saved row comes back into the form with it
  const d = desk({ provider: { availability: { ownServices: [{ id: 'own-ab12cd', name: 'Triikimine kodus', price: '15 €', included: true }] } } });
  assert.deepEqual(d.availFormFrom(d.provider.availability).ownServices, [{ id: 'own-ab12cd', name: 'Triikimine kodus', price: '15 €', included: true }]);
  const sent = [];
  const s = withForm(desk({ provider: { availability: d.provider.availability }, availSaving: false, availError: '', pricingStep: false, activeTab: 'services', accountOpen: '',
    async api(_path, opts) { sent.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ availability: s.provider.availability }) }; } }));
  s.availForm = s.availFormFrom(s.provider.availability);
  await s.saveAvailability();
  assert.deepEqual(sent[0].ownServices, [{ id: 'own-ab12cd', name: 'Triikimine kodus', price: '15 €', included: true }]);
});

test('a toast says only what happened: no confirmation claimed with the tick off, no „0 visiiti tühistatud“', () => {
  assert.match(html, /this\.t\(v\.notify === false \? 'visitAddedQuiet' : 'visitAdded'\)/);
  assert.match(html, /this\.showToast\(d\.cancelled\?\.length \? this\.t\('awaySavedN', \{ n: d\.cancelled\.length \}\) : this\.t\('awaySavedNone'\)\);/);
  for (const l of ['et', 'en', 'ru']) {
    assert.ok(T.visitAddedQuiet[l] && !/kinnituse|confirmation|подтверждение/.test(T.visitAddedQuiet[l]), `visitAddedQuiet.${l}`);
    assert.ok(T.awaySavedNone[l] && !/\{n\}|teate|notified|уведомлён/.test(T.awaySavedNone[l]), `awaySavedNone.${l}`);
  }
});

test('the month says „Hinnas sees“ for a visit in her price: on the line, as the home\'s sum and in the CSV', () => {
  const d = desk({ listDate: () => '3.12', sumLabel: (c) => (c / 100) + ' €' });
  d.invoiceLine = deskMethod('invoiceLine');
  d.nameOf = deskMethod('nameOf');
  d.sumWord = deskMethod('sumWord');
  const inc = { at: '2026-12-03T08:00:00.000Z', name: 'Triikimine', cents: null, price: null, included: true };
  const open = { ...inc, included: false };
  assert.equal(d.invoiceLine(inc), '3.12 · Triikimine · Hinnas sees');
  assert.equal(d.invoiceLine(open), '3.12 · Triikimine · hind kokkuleppel');
  assert.equal(d.invoiceLine({ ...inc, cents: 4500, price: '45 €' }), '3.12 · Triikimine · 45 €');
  assert.equal(d.sumWord({ lines: [inc, inc] }), 'Hinnas sees');
  assert.equal(d.sumWord({ lines: [inc, open] }), 'hind kokkuleppel', 'one line still to agree keeps the old word');
  assert.equal(d.sumWord({ lines: [] }), 'hind kokkuleppel');
  d.lang = 'ru';
  assert.equal(d.sumWord({ lines: [inc] }), 'Включено в цену');
  // Both sums and the CSV go through the same words
  assert.match(html, /x-text="home\.cents \? sumShort\(home\.cents\) : sumWord\(home\)"/);
  assert.match(html, /x-text="block\.cents \? sumLabel\(block\.cents\) : sumWord\(block\)"/);
  assert.match(html, /const sum = line\.cents \? \(euro \? digits\.replace\('\.', ','\) : digits\) : \(line\.included \? this\.t\('includedPrice'\) : ''\);/);
});

test('saving the schedule claims a mail only when the server sent one', () => {
  assert.match(html, /this\.t\(r\.notified === false \? 'scheduleSavedQuiet' : 'scheduleSavedN', \{ created: /);
  for (const l of ['et', 'en', 'ru']) {
    assert.ok(T.scheduleSavedQuiet[l] && !/teate|notified|уведомлен/.test(T.scheduleSavedQuiet[l]), `scheduleSavedQuiet.${l}`);
    // The same sentence without the claim
    assert.ok(T.scheduleSavedN[l].startsWith(T.scheduleSavedQuiet[l]), `scheduleSavedN.${l}`);
  }
});

test('the desk has no „Võtan uusi kliente“ switch while there is no search for it to act on', () => {
  // Marko, 4.12.2026: the switch and the introduction field come back when the housekeeper search opens
  for (const gone of ['toggleNewClients', 'newClientsRow', 'openNewClientsLabel', 'openNewClientsHint', 'work-bio', 'x-model="availForm.openForNewClients"']) assert.ok(!html.includes(gone), gone);
  for (const k of ['newClientsRow', 'openNewClientsLabel', 'openNewClientsHint', 'bioLabel', 'bioPh']) assert.equal(T[k], undefined, k);
  // What is stored stays stored: the form still carries the two fields through a save
  assert.match(html, /openForNewClients: this\.availForm\.openForNewClients,/);
  assert.match(deskMethod('availFormFrom').toString(), /openForNewClients: av\.openForNewClients === true/);
  // The introduction has no field now, and the server replaces the whole availability: a save must send back what was stored
  assert.match(html, /bio: this\.availForm\.bio,/);
  assert.equal(deskMethod('availFormFrom').call({}, { bio: 'Koristan Pirital', openForNewClients: true }).bio, 'Koristan Pirital');
  assert.equal(deskMethod('availFormFrom').call({}, { bio: 'Koristan Pirital', openForNewClients: true }).openForNewClients, true);
});


// ---- Time zone and country of the desk (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 2) ----

test('the desk counts today in its own zone once the answer names it, and marks Estonian holidays only on an Estonian desk', async () => {
  const seen = [];
  const me = (timeZone) => ok({ provider: { name: 'Lucía', timeZone, country: 'ES', availability: { hours: { start: '09:00', end: '18:00' }, ownServices: [] } }, customers: [], bookings: [], requests: [], catalogue: [], range: {} });
  const real = { T: globalThis.T, window: globalThis.window, holidays: globalThis.holidays };
  // 23:30 on 30.11 in Madrid is already 1.12 in Tallinn, where init counted today before the zone was known
  globalThis.T = () => ({ shiftDateString: (s) => s, useZone: (z, country) => { seen.push(country); return z === 'Europe/Madrid'; }, getDateString: () => '2026-11-30' });
  globalThis.window = {};
  globalThis.holidays = (y) => ({ [`${y}-12-24`]: 'Jõululaupäev' });
  try {
    const load = deskMethod('loadData');
    const make = (timeZone) => withForm(desk({
      authenticated: false, token: 'x', todayStr: '2026-12-01', calMonth: '2026-12', activeTab: 'today', accountOpen: '', availSaving: false, availForm: {},
      detail: { open: false }, maintenanceIntervals: [], globalError: '', noticeFreeMonth() {}, loadInvoices() {}, loadEarned() {}, async api() { return me(timeZone); },
    }));
    const madrid = make('Europe/Madrid');
    await load.call(madrid);
    assert.deepEqual([madrid.todayStr, madrid.calMonth], ['2026-11-30', '2026-11']);
    assert.deepEqual(seen, ['ES'], 'the desk\'s country goes along, for the clock of the dates');
    const tallinn = make('Europe/Tallinn');
    await load.call(tallinn);
    assert.deepEqual([tallinn.todayStr, tallinn.calMonth], ['2026-12-01', '2026-12'], 'a Tallinn desk keeps the day init counted');
    const holidayName = deskMethod('holidayName');
    assert.equal(holidayName.call({ provider: { country: 'EE' } }, '2026-12-24'), 'Jõululaupäev');
    assert.equal(holidayName.call({ provider: {} }, '2026-12-24'), 'Jõululaupäev', 'a desk from before is Estonian');
    assert.equal(holidayName.call({ provider: null }, '2026-12-24'), 'Jõululaupäev', 'before the desk has loaded');
    assert.equal(holidayName.call({ provider: { country: 'ES' } }, '2026-12-24'), null);
    assert.equal(holidayName.call({ provider: { country: '' } }, '2026-12-24'), null, 'a country we do not know has no holidays we know');
  } finally {
    globalThis.T = real.T;
    globalThis.window = real.window;
    if (real.holidays === undefined) delete globalThis.holidays; else globalThis.holidays = real.holidays;
  }
});

// docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 5
test('outside Estonia the signup asks no trade: the desk reads the country the server will store for the browser zone', () => {
  const core = require('../lib/haldus-core');
  const zoneInEstonia = deskMethod('zoneInEstonia');
  // The same answer as the signup handler: a place zone stores its country, any other zone stores nothing, which is EE
  const served = (z) => core.countryOf(core.isPlaceZone(z) ? { timeZone: z, country: core.countryOfZone(z) } : {}) === 'EE';
  for (const z of [...Intl.supportedValuesOf('timeZone'), 'UTC', 'Etc/UTC', 'Etc/GMT-2', 'GMT', '', undefined]) {
    assert.equal(zoneInEstonia(z), served(z), String(z));
  }
  assert.equal(zoneInEstonia('Europe/Tallinn'), true);
  assert.equal(zoneInEstonia('Europe/Madrid'), false);
  const trades = [{ id: 'cleaning', key: 'svcSignCleaning' }, { id: 'handyman', key: 'svcSignHandyman' }];
  const signupTrades = deskMethod('signupTrades');
  assert.deepEqual(signupTrades.call({ signupServices: trades, zoneInEstonia: () => true }), trades, 'Estonia picks a trade as before');
  assert.deepEqual(signupTrades.call({ signupServices: trades, zoneInEstonia: () => false }), [], 'elsewhere no trade, so the desk stays cleaning');
  assert.match(html, /<template x-for="o in signupTrades" :key="o\.id">/);
  // „Valuuta EUR“ is about Pro: where she charges in dollars or pounds it shows only beside a picked Pro
  assert.match(html, /<div class="p-rows mt-5" x-show="signupPlan \|\| signupInEuros">/);
  const inEuros = deskMethod('signupInEuros');
  const real = Intl.DateTimeFormat;
  try {
    for (const [timeZone, want] of [['Europe/Tallinn', true], ['Europe/Madrid', true], ['UTC', true], ['America/Chicago', false], ['Europe/London', false]]) {
      Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ timeZone }) });
      assert.equal(inEuros.call({}), want, timeZone);
    }
  } finally { Intl.DateTimeFormat = real; }
  assert.match(html, /signupForm: \{ name: '', businessName: '', email: '', phone: '', services: \['cleaning'\],/);
});

test('a home outside Estonia has no flower row on its card, and a street keeps the house number written after a comma', () => {
  const fields = new Function('return ' + html.match(/^ {12}homeProfileFields: (\[.*\]),$/m)[1])();
  const visible = deskMethod('visibleHomeProfileFields');
  const keys = (customer) => visible.call({ homeProfileFields: fields, detail: { customer }, inEstonia: deskMethod('inEstonia') }).map((f) => f.key);
  assert.deepEqual(keys({ role: 'cleaning', country: 'EE' }), ['pets', 'allergies', 'flowerPreference', 'linens', 'towels', 'specialRequests']);
  assert.deepEqual(keys({ role: 'cleaning' }), keys({ role: 'cleaning', country: 'EE' }), 'an answer from before is Estonian');
  assert.deepEqual(keys({ role: 'cleaning', country: 'ES' }), ['pets', 'allergies', 'linens', 'towels', 'specialRequests']);
  assert.deepEqual(keys({ role: 'cleaning', country: '' }), ['pets', 'allergies', 'linens', 'towels', 'specialRequests']);
  const street = deskMethod('streetTitle');
  const d = { addressFor: (b) => b.address || '' };
  assert.equal(street.call(d, { address: 'Calle de Alcalá, 45, 2º' }), 'Calle de Alcalá, 45');
  assert.equal(street.call(d, { address: 'Pärnu mnt 12, Tallinn' }), 'Pärnu mnt 12');
  assert.equal(street.call(d, { address: '', customerName: 'Ana' }), 'Ana');
});

/** COPY with every later language merged, as init() builds this.T from window.SUKODA_HALDUS_LANG */
const TALL = (() => {
  const keeled = require('../lib/keeled');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(html.slice(html.indexOf('const COPY = {'), html.indexOf('const MONTHS =')).replace('const COPY =', 'this.COPY ='), sandbox);
  for (const code of keeled.CODES.filter((c) => c !== 'et' && c !== 'en')) {
    const file = {};
    vm.runInNewContext(read(`assets/js/haldus-${code}.js`).replace(/^export\s+const\s+\w+\s*=/m, 'this.D =').replace(/if\s*\(typeof window[\s\S]*$/m, ''), file);
    for (const [k, v] of Object.entries(file.D)) if (sandbox.COPY[k]) sandbox.COPY[k][code] = v;
  }
  return sandbox.COPY;
})();

test('each desk language names services, upkeep, weekdays and counts in itself', () => {
  const keeled = require('../lib/keeled');
  const realT = globalThis.T;
  globalThis.T = () => ({ formatDate: (iso, locale, opts) => new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Tallinn', ...opts }).format(new Date(iso)) });
  try {
    const svc = { name: 'Aknapesu', nameEn: 'Window cleaning', nameRu: 'Мойка окон', nameEs: 'Limpieza de cristales', priceHint: 'et', priceHintEn: 'en', priceHintRu: 'ru', priceHintEs: 'es', hint: 'h', hintEs: 'hes' };
    const cat = [{ id: 'filters', name: 'Filtrid', nameEn: 'Filters', nameRu: 'Фильтры', nameEs: 'Filtros' }];
    const want = {
      et: ['Aknapesu', 'et', 'Filtrid', 'E,T,K,N,R,L,P', '2 visiiti'],
      en: ['Window cleaning', 'en', 'Filters', 'M,T,W,T,F,S,S', '2 visits'],
      ru: ['Мойка окон', 'ru', 'Фильтры', 'Пн,Вт,Ср,Чт,Пт,Сб,Вс', '2 визита'],
      es: ['Limpieza de cristales', 'es', 'Filtros', 'L,M,X,J,V,S,D', '2 visitas'],
    };
    for (const lang of keeled.CODES) {
      const d = desk({ lang, T: TALL, langs: keeled.LANGUAGES, maintenanceCatalogue: cat, availForm: { days: [1, 2, 3, 4, 5, 6, 7] } });
      for (const name of ['ownField', 'svcName', 'svcHint', 'maintName', 'deskLocale']) d[name] = deskMethod(name);
      Object.defineProperty(d, 'weekdayChoices', { get: deskMethod('weekdayChoices') });
      Object.defineProperty(d, 'allWeekdayChoices', { get: deskMethod('allWeekdayChoices') });
      assert.deepEqual([d.svcName(svc), d.svcHint(svc), d.maintName({ catalogId: 'filters', name: 'Filtrid' }), d.allWeekdayChoices.map((w) => w.label).join(','), d.countWord(2, 'visit')], want[lang], lang);
      assert.deepEqual(d.weekdayChoices.map((w) => w.label), want[lang][3].split(','), lang);
      assert.equal(d.svcName({ name: 'Oma teenus' }), 'Oma teenus', `${lang}: a row without the language falls back to Estonian`);
    }
  } finally { globalThis.T = realT; }
});

test('a Spanish desk previews a weekly and a monthly schedule in Spanish', async () => {
  const realT = globalThis.T;
  try {
    const { d, time } = await dateDesk('es', '2026-12-03');
    d.T = TALL; d.langs = require('../lib/keeled').LANGUAGES;
    time.formatDate = (iso, locale, opts) => new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Tallinn', ...opts }).format(new Date(iso));
    globalThis.T = () => time;
    for (const name of ['listDate', 'schedulePreview', 'deskLocale', 'ruWeekdayOrdinal']) d[name] = deskMethod(name);
    assert.match(d.schedulePreview({ frequency: 'weekly', anchorDate: '2026-12-10', time: '09:00' }), /^Cada jueves, 09:00, a partir del 10 de diciembre\./);
    assert.match(d.schedulePreview({ frequency: 'monthly', anchorDate: '2026-12-10', time: '09:00' }), /^El segundo jueves de cada mes, 09:00\./);
  } finally { globalThis.T = realT; }
});

test('a long toast stays long enough to read, and a newer toast is not cut short by an older one', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const d = { toast: '', showToast: deskMethod('showToast') };
  d.showToast('Salvestatud');
  t.mock.timers.tick(3199); assert.equal(d.toast, 'Salvestatud');
  t.mock.timers.tick(1); assert.equal(d.toast, '');
  const long = 'See klient tuli SUKODA kaudu, seega saab koostöö lõpetada ainult SUKODA. Kirjuta tere@sukoda.ee.';
  d.showToast(long);
  t.mock.timers.tick(3200); assert.equal(d.toast, long);
  t.mock.timers.tick(9000); assert.equal(d.toast, '');
  d.showToast('A'); t.mock.timers.tick(3000); d.showToast(long); t.mock.timers.tick(300);
  assert.equal(d.toast, long);
});

test('the desk names a wish, a visit and a statement line in its own language; a name she wrote stays', () => {
  const names = { et: 'Aknad ja rõdu', en: 'Windows and balcony', ru: 'Окна и балкон', es: 'Ventanas y balcón' };
  for (const lang of ['et', 'en', 'ru', 'es']) {
    const d = desk({ lang });
    d.nameOf = deskMethod('nameOf');
    assert.equal(d.nameOf({ serviceName: names.et, serviceNames: names }), names[lang], `${lang} wish or visit`);
    assert.equal(d.nameOf({ name: names.et, names }), names[lang], `${lang} statement line`);
    assert.equal(d.nameOf({ serviceName: 'Kardinate pesu', serviceNames: null }), 'Kardinate pesu', `${lang} her own service`);
    assert.equal(d.nameOf(null), '');
  }
});

test('the shown clock asks the loaded desk for its country, so lists drawn before the desk is loaded are drawn again', () => {
  // Alpine redraws only what read the page's own state; a country kept in main.js alone left „14:30“ in every time list of a US desk
  const { clockText } = require('../lib/riik');
  const real = globalThis.T;
  globalThis.T = () => ({ clock: (time, country = '') => clockText(time, country) });
  try {
    const d = desk({ provider: null });
    d.clock = deskMethod('clock');
    assert.equal(d.clock('14:30'), '14:30', 'before the desk is loaded');
    d.provider = { country: 'US' };
    assert.equal(d.clock('14:30'), '2:30\u00A0PM');
    d.provider = { country: 'EE' };
    assert.equal(d.clock('14:30'), '14:30');
  } finally { globalThis.T = real; }
});
