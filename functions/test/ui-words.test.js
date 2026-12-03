/**
 * One word per action in both apps and all three languages (portal-html.mdc "Words").
 * The same action sits under different keys in the desk and the resident app, and one key can mean two
 * things (proposeTitle), so the test compares named pairs against the rule's table, not key against key.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** The desk dictionary as the page builds it: COPY in haldus.html (et, en) plus assets/js/haldus-ru.js (ru) */
function deskWords() {
  const html = read('haldus.html');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(html.slice(html.indexOf('const COPY = {'), html.indexOf('const MONTHS =')).replace('const COPY =', 'this.COPY ='), sandbox);
  vm.runInContext(read('assets/js/haldus-ru.js')
    .replace(/^export\s+const\s+haldusRu\s*=/m, 'this.RU =')
    .replace(/if\s*\(typeof window[\s\S]*$/m, ''), sandbox);
  const look = (k) => sandbox.COPY[k] && { et: sandbox.COPY[k].et, en: sandbox.COPY[k].en, ru: sandbox.RU[k] };
  look.keys = Object.keys(sandbox.COPY);
  return look;
}

/** The resident dictionary as the browser merges it: the served kodu.js, dict.js, telli.js and minu.js */
function residentWords() {
  const dict = {};
  const sandbox = { dict, add(partial) { Object.assign(dict, partial); } };
  vm.createContext(sandbox);
  vm.runInContext(read('public/assets/js/minu/kodu.js'), sandbox);
  vm.runInContext(read('assets/js/minu/dict.js')
    .replace(/^export\s+const\s+dict\s*=/m, 'Object.assign(dict,')
    .replace(/\};\s*export\s+function\s+add[\s\S]*$/m, '});'), sandbox);
  for (const rel of ['assets/js/minu/telli.js', 'assets/js/minu/minu.js']) {
    const raw = read(rel).replace(/^import\s+[^\n]+$/gm, '');
    vm.runInContext(raw.slice(0, raw.indexOf('\n});') + 4), sandbox);
  }
  const merged = { ...(sandbox.SUKODA_MINU && sandbox.SUKODA_MINU.dict), ...sandbox.dict };
  const look = (k) => merged[k] && { et: merged[k].et, en: merged[k].en, ru: merged[k].ru };
  look.keys = Object.keys(merged);
  return look;
}

/** A desk method as the page defines it, built in this realm so that `instanceof TypeError` sees the same TypeError */
function deskMethod(html, name) {
  const m = html.match(new RegExp('^ {12}(async )?' + name + '\\(([\\w, ]*)\\) \\{\\n([\\s\\S]*?)\\n {12}\\},', 'm'));
  assert.ok(m, name + ' not found');
  const Fn = m[1] ? (async () => {}).constructor : Function;
  return new Fn(...m[2].split(',').map((s) => s.trim()).filter(Boolean), m[3]);
}

// The rule's table: the word in et, en and ru, the desk keys and the resident keys that show it.
const WORDS = [
  { word: ['Salvesta', 'Save', 'Сохранить'], desk: ['save'], resident: ['save'] },
  { word: ['Salvestan…', 'Saving…', 'Сохранение…'], desk: ['savingProfile'], resident: ['docSaving'] },
  { word: ['Salvestatud', 'Saved', 'Сохранено'], desk: ['saved'], resident: ['saved'] },
  { word: ['Loobu', 'Cancel', 'Отмена'], desk: ['cancel'], resident: ['docCancel'] },
  { word: ['Sulge', 'Close', 'Закрыть'], desk: ['close'], resident: ['docClose'] },
  { word: ['Valmis', 'Done', 'Готово'], desk: ['doneClose'], resident: [] },
  { word: ['Kinnita', 'Confirm', 'Подтвердить'], desk: ['confirmShort', 'confirmNotify'], resident: ['confirmWord'] },
  { word: ['Sobib', 'That works', 'Подходит'], desk: [], resident: ['proposalFits'] },
  { word: ['Paku teist aega', 'Suggest another time', 'Предложить другое время'], desk: ['proposeTime', 'proposeTitle'], resident: ['proposalOther'] },
  { word: ['Muuda', 'Edit', 'Изменить'], desk: ['edit'], resident: ['edit'] },
  { word: ['Lisa', 'Add', 'Добавить'], desk: ['add', 'addRow'], resident: ['addShort', 'telliOff'] },
  { word: ['Eemalda', 'Remove', 'Удалить'], desk: ['remove'], resident: ['docRemove'] },
  { word: ['Kustuta lõplikult', 'Delete for good', 'Удалить окончательно'], desk: ['deleteGo'], resident: ['deleteGo'] },
  { word: ['Tühista', 'Cancel', 'Отменить'], desk: ['cancelVisitShort'], resident: [] },
  { word: ['Tühista visiit', 'Cancel visit', 'Отменить визит'], desk: ['cancelVisitTitle'], resident: [] },
  // Rule 2: the cancel-visit dialog is left without a second „Cancel“
  { word: ['Loobu', 'Keep the visit', 'Оставить визит'], desk: ['keepVisit'], resident: [] },
  { word: ['Saada', 'Send', 'Отправить'], desk: ['send'], resident: ['sendWord'] },
  { word: ['Kopeeri', 'Copy', 'Копировать'], desk: ['copyWord'], resident: ['copyWord'] },
  { word: ['Jaga linki', 'Share the link', 'Поделиться ссылкой'], desk: ['shareLink'], resident: [] },
  // A busy button says its own verb in progress
  { word: ['Märgin…', 'Marking…', 'Отмечаю…'], desk: ['saving'], resident: [] },
  { word: ['Pakun…', 'Suggesting…', 'Предлагаю…'], desk: ['proposing'], resident: [] },
  { word: ['Lisan…', 'Adding…', 'Добавляю…'], desk: ['adding'], resident: [] },
  { word: ['Kustutan…', 'Deleting…', 'Удаление…'], desk: ['deleting'], resident: [] },
  { word: ['Avan…', 'Opening…', 'Открытие…'], desk: ['opening'], resident: [] },
  { word: ['Vahetan…', 'Switching…', 'Смена тарифа…'], desk: ['switching'], resident: [] },
  { word: ['Jätkan…', 'Resuming…', 'Возобновление…'], desk: ['resuming'], resident: [] },
  { word: ['Eemaldan…', 'Removing…', 'Удаление…'], desk: ['removing'], resident: [] },
  { word: ['Tühistan…', 'Cancelling…', 'Отмена визита…'], desk: ['cancellingVisit'], resident: [] },
  // The common errors (rule 4). The resident's netFail follows in slice 3
  { word: ['Salvestamine ei õnnestunud. Proovi uuesti.', 'Saving did not work. Try again.', 'Сохранить не удалось. Попробуйте снова.'], desk: ['saveFailed'], resident: ['saveFailed'] },
  { word: ['Ühendust ei ole. Kontrolli võrku ja proovi uuesti.', 'No connection. Check the network and try again.', 'Нет соединения. Проверьте сеть и попробуйте снова.'], desk: ['netFail'], resident: [] },
  { word: ['Liiga palju katseid. Proovi mõne minuti pärast uuesti.', 'Too many attempts. Try again in a few minutes.', 'Слишком много попыток. Попробуйте через несколько минут.'], desk: ['errMany'], resident: [] },
];

test('the same action carries the same word in both apps and all three languages', () => {
  const desk = deskWords();
  const resident = residentWords();
  const wrong = [];
  for (const { word: [et, en, ru], desk: dk, resident: rk } of WORDS) {
    for (const [app, look, keys] of [['desk', desk, dk], ['resident', resident, rk]]) {
      for (const k of keys) {
        const got = look(k);
        if (!got) { wrong.push(`${app} ${k}: missing`); continue; }
        if (got.et !== et || got.en !== en || got.ru !== ru) wrong.push(`${app} ${k}: ${got.et} / ${got.en} / ${got.ru}, the rule says ${et} / ${en} / ${ru}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('the working time button says „Salvesta“ and „Salvestan…“, the save ends in „Salvestatud“ or netFail', async () => {
  // Rules 1, 3 and 4: the screen title names what is saved, a busy button says its verb, a lost connection says netFail
  const html = read('haldus.html');
  const words = deskWords();
  const et = (k) => words(k).et;
  const form = html.slice(html.indexOf(`x-show="accountOpen === 'work'"`));
  const submit = form.slice(0, form.indexOf('</form>')).match(/type="submit"[^>]*x-text="([^"]*)"/);
  assert.ok(submit, 'the working time form has no submit button');
  assert.deepEqual([...submit[1].matchAll(/t\('(\w+)'\)/g)].map((m) => et(m[1])), ['Salvestan…', 'Salvesta']);

  const save = deskMethod(html, 'saveAvailability');
  const desk = (api) => {
    const d = {
      // Salvesta is pressed in the open Tööaeg view
      lang: 'et', availFormOpen: true, availSaving: false, availError: '', pricingStep: false, provider: null, toasts: [],
      availForm: { districtsText: '', hours: {}, days: [], ownServices: [] },
      t: et, showToast(s) { this.toasts.push(s); }, api, logout() {},
    };
    for (const name of ['okJson', 'errText', 'caughtText']) d[name] = deskMethod(html, name);
    return d;
  };
  const online = desk(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  await save.call(online);
  assert.deepEqual(online.toasts, ['Salvestatud']);
  const offline = desk(async () => { throw new TypeError('Load failed'); });
  await save.call(offline);
  assert.equal(offline.availError, et('netFail'));
});

test('only the screens not yet moved to the rule name the saved object or say „Paku uus“', () => {
  // The client card (slice 2) and the resident's suggestion sheet (slice 3) still differ from „Salvesta“,
  // „Salvestatud“ and „Paku teist aega“. The list may only shrink: a new entry is a decision, not a habit.
  const LEFT = ['desk contactsSaved', 'desk notesSaved', 'desk saveContacts', 'desk saveNotes', 'desk saveSchedule', 'resident proposeTitle', 'resident suggestDay'];
  const found = [];
  for (const [app, look] of [['desk', deskWords()], ['resident', residentWords()]]) {
    for (const k of look.keys) if (/^Salvesta (?!siiski)|on salvestatud\.$|^Paku uus/.test(look(k).et || '')) found.push(`${app} ${k}`);
  }
  assert.deepEqual(found.sort(), LEFT);
});

test('in English a time is suggested, never offered', () => {
  // Rule 6 (portal-html.mdc "Words"): „offer“ stays only for the services a provider offers
  const SERVICES = ['desk servicesEmpty', 'resident offersBy'];
  // The resident's suggestion card moves in slice 3; the list may only shrink
  const LEFT = ['resident proposalEyebrow', 'resident proposalEyebrowAny'];
  const offer = /\boffer(s|ed|ing)?\b/i;
  const found = [];
  for (const [app, look] of [['desk', deskWords()], ['resident', residentWords()]]) {
    for (const k of look.keys) if (offer.test(look(k).en || '')) found.push(`${app} ${k}`);
  }
  assert.deepEqual(found.filter((f) => !SERVICES.includes(f)).sort(), LEFT);
  // The server's sentences: every quoted string in the files that write to residents and providers, the catalogues included
  const lib = fs.readdirSync(path.join(root, 'functions/lib')).filter((f) => f.endsWith('.js')).map((f) => `functions/lib/${f}`);
  const server = [];
  for (const rel of ['functions/haldus.js', 'functions/push.js', 'functions/index.js', ...lib]) {
    read(rel).split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"((?:[^"\\]|\\.)*)"/g)) if (offer.test(m[1] ?? m[2] ?? m[3])) server.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(server, []);
});
