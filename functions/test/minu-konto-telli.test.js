/**
 * The resident's Konto and Telli tabs in the one look (docs/plaanid/2026-12-03-uhtne-stiil.md, lõik 3;
 * .cursor/rules/portal-html.mdc "One look", "Words", "Language switch", "Accessibility and states").
 * Both tabs are markup in a template string (assets/js/minu/minu.js, telli.js): the test builds the string as the
 * browser does and reads the tags, so a row without its id or a button back in a retired class fails here.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const FILES = { minu: 'assets/js/minu/minu.js', telli: 'assets/js/minu/telli.js' };

/** A module as the browser runs it: its dictionary (what it hands to add) and its finished template */
function load(rel, name) {
  const words = {};
  const sandbox = { add(part) { Object.assign(words, part); } };
  vm.createContext(sandbox);
  vm.runInContext(read(rel).replace(/^import\s+[^\n]+$/gm, '').replace('export const ' + name + ' =', 'this.' + name + ' ='), sandbox);
  assert.equal(typeof sandbox[name], 'string', name + ' not built');
  // The rows are born in the sandbox's realm: copied here, so deepEqual compares them as plain objects
  return { words: JSON.parse(JSON.stringify(words)), html: sandbox[name] };
}
const minu = load(FILES.minu, 'minuHtml');
const telli = load(FILES.telli, 'telliHtml');
const both = [['minu.js', minu.html], ['telli.js', telli.html]];

/** Opening tags; a „>“ inside a quoted value (x-show="homes.length > 1") does not end the tag */
function tags(html, name = '[a-z][a-z0-9]*') {
  return html.match(new RegExp('<(?:' + name + ')\\b(?:[^>"]|"[^"]*")*>', 'g')) || [];
}
const attr = (tag, name) => (tag.match(new RegExp('(?<![\\w:@.-])' + name.replace(/[:@.]/g, '\\$&') + '="([^"]*)"')) || [])[1];
const classes = (tag) => (attr(tag, 'class') || '').split(/\s+/).filter(Boolean);
const short = (tag) => tag.slice(0, 160);

/** One Konto screen: from its x-show to the next screen's */
function pane(id) {
  const mark = `x-show="minePane === '${id}'`;
  const at = minu.html.indexOf(mark);
  assert.ok(at > 0, 'Konto has no screen ' + id);
  const next = minu.html.indexOf(`x-show="minePane === '`, at + mark.length);
  return minu.html.slice(at, next > 0 ? next : undefined);
}
/** The Telli forms, each from <form to </form> */
const telliForms = telli.html.match(/<form\b[\s\S]*?<\/form>/g) || [];

const CONTROL = ['p-row', 'p-go', 'p-go-2', 'p-link', 'p-back', 'p-seg', 'p-chip', 'p-day', 'p-line', 'p-stepper-btn'];

test('Konto and Telli have no retired class, hand-rolled link or 40 px icon button left', () => {
  const { run } = require('../../scripts/ui-lint.js');
  const { counts, matches } = run();
  for (const check of ['oldControl', 'oldField', 'handLink', 'handLogo', 'smallIcon']) {
    for (const rel of Object.values(FILES)) assert.equal(counts[check][rel] || 0, 0, `${rel} ${check}: ${(matches[check][rel] || []).join(' | ')}`);
  }
});

test('every button is a shared control of at least 44 px, and every choice says whether it is pressed', () => {
  for (const [file, html] of both) {
    const buttons = tags(html, 'button');
    assert.ok(buttons.length > 20, file + ': buttons not read');
    for (const b of buttons) {
      const own = classes(b);
      assert.ok(own.some((c) => CONTROL.includes(c)), `${file}: a button outside the one look: ${short(b)}`);
      assert.ok(!own.includes('eyebrow'), `${file}: a label is not a button: ${short(b)}`);
      if (own.some((c) => ['p-seg', 'p-chip', 'p-day'].includes(c))) assert.ok(attr(b, ':aria-pressed'), `${file}: a choice without aria-pressed: ${short(b)}`);
    }
  }
  // The home type in Juhised is a choice like any other
  const kinds = tags(pane('notes'), 'button').find((b) => /setHomeType\(kind\)/.test(b));
  assert.ok(kinds, 'the home type buttons are gone');
  assert.ok(classes(kinds).includes('p-seg'));
  assert.equal(attr(kinds, ':class'), "maintenance.homeType === kind ? 'is-on' : ''");
  assert.equal(attr(kinds, ':aria-pressed'), 'maintenance.homeType === kind');
  // Month arrows are icon buttons with a name
  const arrows = tags(telli.html, 'button').filter((b) => /shiftTelliMonth/.test(b));
  assert.equal(arrows.length, 8, 'the day picker is in four forms, two arrows each');
  for (const b of arrows) {
    assert.ok(classes(b).includes('p-stepper-btn'), short(b));
    assert.match(attr(b, ':aria-label'), /^t\('month(Prev|Next)'\)$/);
  }
});

test('every field is a boxed .p-field or .p-area, and the delete code is the one-field code entry', () => {
  for (const [file, html] of both) {
    const fields = [...tags(html, 'input'), ...tags(html, 'select'), ...tags(html, 'textarea')].filter((f) => attr(f, 'type') !== 'checkbox');
    assert.ok(fields.length >= 4, file + ': fields not read');
    for (const f of fields) {
      const want = f.startsWith('<textarea') ? 'p-area' : 'p-field';
      assert.ok(classes(f).includes(want), `${file}: a field outside the one look: ${short(f)}`);
    }
    for (const box of tags(html, 'input').filter((f) => attr(f, 'type') === 'checkbox')) assert.ok(classes(box).includes('accent-black'), short(box));
  }
  const code = tags(pane('delete'), 'input').find((f) => attr(f, 'x-model') === 'del.code');
  assert.ok(code, 'the delete code field is gone');
  assert.deepEqual(classes(code), ['p-field', 'p-code']);
  assert.ok(new RegExp(`<label class="eyebrow[^"]*" for="${attr(code, 'id')}"`).test(pane('delete')), 'the code field has no label');
});

test('a utility never sits on a control class that overrides it', () => {
  // One look rule 7: the control classes are unlayered, so these utilities would do nothing
  const LOSES = [
    [['p-field', 'p-area'], /^-?m[tby]?-\d/],
    [['p-line'], /^(items-start|cursor-default)$/],
    [['p-chip'], /^text-muted$/],
    [['p-seg'], /^-?(p[xytrbl]?|m[xytrbl]?)-\d/],
    [['p-go', 'p-go-2', 'p-link'], /^(w-auto|mt-0|h-\d+|text-(xs|sm|base))$/],
    [['eyebrow'], /^text-(accent|black|muted)$/],
  ];
  for (const [file, html] of both) {
    for (const tag of tags(html)) {
      const own = classes(tag);
      for (const [control, loses] of LOSES) {
        if (own.some((c) => control.includes(c))) assert.deepEqual(own.filter((c) => loses.test(c)), [], `${file}: ${short(tag)}`);
      }
    }
  }
});

test('a line that is read is a static .p-line; .p-row is only a button', () => {
  for (const [file, html] of both) {
    for (const tag of tags(html)) {
      const own = classes(tag);
      if (own.includes('p-row')) assert.ok(tag.startsWith('<button'), `${file}: .p-row on a line nobody can press: ${short(tag)}`);
      if (own.includes('p-line') && !tag.startsWith('<button')) assert.ok(own.includes('is-static'), `${file}: a read-only line without is-static: ${short(tag)}`);
    }
  }
  // Kokkulepe's two lines and an away period are read, not pressed
  assert.equal(tags(pane('deal'), 'div').filter((t) => classes(t).includes('is-static')).length, 2);
  const away = pane('away');
  assert.match(away.slice(away.indexOf('x-for="p in extras.away"')), /^[^>]*>\s*<div class="p-line h-pad is-static">\s*<span x-text="awayRange\(p\)">/);
});

test('each Konto row opens a screen, the screen takes the focus and „‹ Konto“ gives it back to the row', () => {
  // minu.html: openMine(id) focuses #mine-title, closeMine() focuses #mine-row-<id>
  const rows = tags(minu.html, 'button').filter((b) => /openMine\(/.test(b));
  assert.equal(rows.length, 11);
  for (const row of rows) {
    const id = attr(row, '@click').match(/^openMine\('(\w+)'\)$/);
    assert.ok(id, 'a row does more than open its screen: ' + short(row));
    assert.equal(attr(row, 'id'), 'mine-row-' + id[1]);
    assert.ok(pane(id[1]).length > 50, 'no screen for ' + id[1]);
  }
  assert.equal(new Set(rows.map((r) => attr(r, 'id'))).size, rows.length);

  const back = tags(minu.html, 'button').filter((b) => classes(b).includes('p-back'));
  assert.equal(back.length, 1);
  assert.equal(attr(back[0], '@click'), 'closeMine()');
  assert.doesNotMatch(minu.html, /minePane = ''/);

  const titles = tags(minu.html, 'h1').filter((h) => classes(h).includes('p-sub-title'));
  assert.equal(titles.length, 1);
  assert.equal(attr(titles[0], 'id'), 'mine-title');
  assert.equal(attr(titles[0], 'tabindex'), '-1');
  assert.equal(attr(titles[0], 'x-text'), 'minePaneTitle');
  assert.equal(minu.html.split('id="mine-title"').length, 2);
});

test('every group of Konto rows stands under its heading, shown and hidden with it, in both apps', () => {
  // docs/disain/README.md „Rühmapealkiri“: an h2.eyebrow right above its .p-rows, mt-6 over it and mt-2.5 under
  const group = /<h2 class="eyebrow mt-6"(?: x-show="([^"]*)")? x-text="t\('(\w+)'\)"><\/h2>\s*<div class="p-rows mt-2\.5"(?: x-show="([^"]*)")?>/g;
  const list = minu.html.slice(minu.html.indexOf('<div x-show="!minePane"'), minu.html.indexOf('<div x-show="minePane" x-cloak'));
  const mine = [...list.matchAll(group)];
  assert.deepEqual(mine.map((m) => m[2]), ['groupCleaning', 'groupApp', 'groupHome', 'groupAccount']);
  for (const m of mine) assert.equal(m[1], m[3], 'the heading of ' + m[2] + ' stays when its rows hide');
  assert.equal(mine[3][1], 'viewer');
  assert.equal(tags(list, 'div').filter((t) => classes(t).includes('p-rows')).length, mine.length, 'a group with no heading');
  const desk = read('haldus.html');
  const account = desk.slice(desk.indexOf('x-show="!accountOpen"'), desk.indexOf('x-show="accountOpen === \'work\'"'));
  assert.deepEqual([...account.matchAll(group)].map((m) => m[2]), ['groupWork', 'groupAccount']);
  assert.equal(tags(account, 'div').filter((t) => classes(t).includes('p-rows')).length, 2);
});

test('a heading over rows is written one way on every screen of both apps', () => {
  // docs/disain/README.md „Rühmapealkiri“: 24 px over the heading, 10 px to the rows, the heading an h2. The 24 px is the
  // heading's own mt-6, or a wrapper's where the wrapper hides the heading together with its rows; one grey line about
  // the whole group may stand 8 px under the heading (Telli: the housekeeper's price note)
  const head = '<h2 class="eyebrow mt-6"(?: x-show="[^"]*")? x-text="[^"]*"></h2>';
  const rows = '\\s*<div class="p-rows mt-2\\.5"(?: x-show="[^"]*")?>';
  const allowed = [
    new RegExp(head + rows, 'g'),
    new RegExp('<div (?:x-show="[^"]*" class="mt-6"|class="mt-6" x-show="[^"]*")>\\s*<h2 class="eyebrow" x-text="[^"]*"></h2>' + rows, 'g'),
    new RegExp(head + '\\s*<p x-show="[^"]*" x-cloak class="text-sm text-muted mt-2" x-text="[^"]*"></p>' + rows, 'g'),
  ];
  // The one exception the document names: the home card's „Tulemas“, whose heading shares its line with „Lisa visiit“
  const except = { 'haldus.html': 1 };
  // „Oma klient“ on the home card is the mark under the home's name, not a heading of the rows after it
  const mark = '<p class="eyebrow mt-2" x-text="t(\'ownClient\')"></p>';
  for (const [file, page] of [...both, ['haldus.html', read('haldus.html')]]) {
    const html = page.replace(mark, '');
    const under = html.split('class="p-rows mt-2.5"').length - 1;
    const known = allowed.reduce((n, re) => n + [...html.matchAll(re)].length, 0);
    assert.equal(under, known + (except[file] || 0), `${file}: a group of rows stands under a heading written another way`);
    assert.doesNotMatch(html, /class="eyebrow[^"]*"[^>]*><\/(?:p|h2)>\s*<div class="p-rows(?! mt-2\.5")/, `${file}: another distance from a heading to its rows`);
    assert.doesNotMatch(html, /<p class="eyebrow[^"]*"[^>]*><\/p>\s*<div class="p-rows/, `${file}: a group heading that is not a heading for a screen reader`);
  }
});

test('the three screens that opened behind an „Ava“ button are open when reached', () => {
  // openMine sets upkeepOpen, handoverOpen and deleteOpen; the toggles are gone and the state stays
  for (const [id, flag] of [['upkeep', 'upkeepOpen'], ['handover', 'handoverOpen'], ['delete', 'deleteOpen']]) {
    assert.ok(pane(id).includes(`x-show="${flag}"`), id + ' no longer follows ' + flag);
    assert.doesNotMatch(minu.html, new RegExp(flag + '\\s*=\\s*!' + flag));
  }
  assert.equal(minu.words.showUpkeep, undefined);
  assert.doesNotMatch(minu.html, /t\('showUpkeep'\)/);
  // The upkeep screen keeps the anchor the home screen scrolls to
  assert.match(minu.html, /<div id="hooldus" x-show="minePane === 'upkeep'"/);
});

test('each Telli row that opens a form has the id the form gives the focus back to', () => {
  // minu.html: setTelliOpen(id) focuses #telli-title when a form opens and #telli-row-<id> when it closes
  const buttons = tags(telli.html, 'button');
  const literal = buttons.filter((b) => /setTelliOpen\('/.test(b));
  assert.deepEqual(literal.map((b) => attr(b, '@click')).sort(), ["setTelliOpen('clean')", "setTelliOpen('fix')", "setTelliOpen('note')"]);
  for (const b of literal) assert.equal(attr(b, 'id'), 'telli-row-' + attr(b, '@click').match(/'(\w+)'/)[1]);

  const offers = buttons.filter((b) => attr(b, '@click') === 'setTelliOpen(svc.id)');
  assert.equal(offers.length, 3, 'offerRows is used for three lists');
  for (const b of offers) assert.equal(attr(b, ':id'), "'telli-row-' + svc.id");

  const back = buttons.filter((b) => classes(b).includes('p-back'));
  assert.equal(back.length, 1);
  assert.equal(attr(back[0], '@click'), 'setTelliOpen(telliOpen)');
  const titles = tags(telli.html, 'h1').filter((h) => classes(h).includes('p-sub-title'));
  assert.equal(titles.length, 1);
  assert.equal(attr(titles[0], 'id'), 'telli-title');
  assert.equal(attr(titles[0], 'tabindex'), '-1');
});

test('the language screen names each language in itself and ticks the chosen one', () => {
  const screen = pane('lang');
  assert.match(screen, /<template x-for="l in langs" :key="l\.code">/);
  const rows = tags(screen, 'button');
  assert.equal(rows.length, 1);
  assert.ok(classes(rows[0]).includes('p-row'));
  assert.equal(attr(rows[0], '@click'), 'setPortalLang(l.code)');
  assert.equal(attr(rows[0], ':aria-pressed'), 'lang === l.code');
  assert.equal(attr(rows[0], ':lang'), 'l.code');
  assert.match(screen, /<span class="p-row-name" x-text="l\.name"><\/span>\s*<svg x-show="lang === l\.code"[^>]*aria-hidden="true">/);
  // The Konto row shows the same name (minu.html: langName is a getter over langs)
  const row = minu.html.slice(minu.html.indexOf('id="mine-row-lang"'));
  assert.match(row.slice(0, row.indexOf('</button>')), /<span class="text-muted" x-text="langName"><\/span>/);
  // A language named in the reader's language („Inglise“, «Английский») has no place left
  for (const k of ['langEt', 'langEn', 'langRu']) assert.equal(minu.words[k], undefined, k);
  assert.doesNotMatch(minu.html, /t\('lang(Et|En|Ru)'\)/);
});

test('a busy button says its own verb, and „Salvestan…“ belongs to „Salvesta“ alone', () => {
  const word = (k) => minu.words[k] || telli.words[k];
  assert.deepEqual(word('telliSending'), { et: 'Saadan…', en: 'Sending…', ru: 'Отправка…', es: 'Enviando…' });
  // The desk's words (haldus.html COPY deleting and saving, assets/js/haldus-ru.js)
  assert.deepEqual(word('deleting'), { et: 'Kustutan…', en: 'Deleting…', ru: 'Удаление…', es: 'Eliminando…' });
  assert.deepEqual(word('marking'), { et: 'Märgin…', en: 'Marking…', ru: 'Отмечаю…', es: 'Marcando…' });

  const text = (html, click) => {
    const hit = tags(html, 'button').filter((b) => attr(b, '@click') === click || (click === 'submit' && attr(b, 'type') === 'submit'));
    assert.equal(hit.length, 1, click + ' button not found once');
    assert.ok(attr(hit[0], ':disabled'), click + ' can be pressed twice');
    return attr(hit[0], 'x-text');
  };
  assert.equal(text(pane('handover'), 'submit'), "handover.busy ? t('handingOver') : t('handoverGo')");
  assert.equal(text(pane('delete'), 'askDeleteCode()'), "del.busy ? t('telliSending') : t('deleteSendCode')");
  assert.equal(text(pane('delete'), 'submit'), "del.busy ? t('deleting') : t('deleteGo')");
  assert.equal(text(pane('away'), 'addAway()'), "awayProcessing && !awayRemoving ? t('marking') : t('awaySave')");
  assert.equal(text(pane('away'), 'removeAway(p)'), "awayRemoving === p.id ? t('removing') : t('docRemove')");
  assert.equal(text(pane('notes'), 'submit'), "profileSaving ? t('docSaving') : t('save')");
  assert.equal(text(pane('people'), 'saveContacts()'), "contactsSaving ? t('docSaving') : t('save')");

  for (const [file, html] of both) {
    for (const tag of tags(html)) {
      const says = attr(tag, 'x-text') || '';
      if (says.includes("t('docSaving')")) assert.match(says, /\? t\('docSaving'\) : t\('save'\)$/, `${file}: „Salvestan…“ on another action: ${short(tag)}`);
      assert.doesNotMatch(says, /'…'|"…"/, `${file}: a busy button says only „…“`);
    }
  }
});

test('the screens with a text field end in their button; only a screen without one keeps a fixed bar', () => {
  // Plan decision 6: the iOS keyboard covers a bar fixed to the bottom of a screen with fields
  const css = read('assets/css/main.css');
  const fixed = new Set();
  for (const rule of css.matchAll(/([^{}]+)\{[^{}]*position:\s*fixed[^{}]*\}/g)) {
    for (const c of rule[1].matchAll(/\.([a-z][\w-]*)/g)) fixed.add(c[1]);
  }
  assert.ok(fixed.has('p-order-bar') && fixed.has('p-dock'), 'the fixed classes are not read from main.css');
  // .is-flow turns the bar sticky: it ends the form and scrolls with it, so the keyboard cannot cover it
  assert.match(css, /\.p-order-bar\.is-flow \{ position: sticky; left: auto; right: auto; margin: 1\.5rem -1\.5rem 0; \}/);
  // On a wide screen the fixed bar is a card at the left edge; the sticky one stays in its form
  assert.match(css, /\.p-order-bar\.is-flow \{ left: auto; width: auto; margin: 1\.5rem 0 0; \}/);
  const names = (t) => [...classes(t), ...((attr(t, ':class') || '').match(/[a-z][\w-]*/g) || [])];
  const fixedIn = (html) => tags(html).map(names).filter((n) => !n.includes('is-flow')).flat().filter((c) => fixed.has(c));

  const withArea = telliForms.filter((f) => f.includes('<textarea'));
  assert.equal(withArea.length, 3, 'Remondimees, Muu soov and the other services');
  for (const form of withArea) {
    assert.deepEqual(fixedIn(form), [], 'a fixed bar on a form with a textarea: ' + short(form));
    const submit = tags(form, 'button').filter((b) => attr(b, 'type') === 'submit');
    assert.equal(submit.length, 1);
    assert.ok(classes(submit[0]).includes('p-go'));
    assert.ok(form.lastIndexOf('<textarea') < form.indexOf(submit[0]), 'the button ends the form');
  }
  const shared = withArea.find((f) => f.includes('p-order-bar'));
  assert.ok(shared, 'Lilled lost the design\'s bottom bar');
  // Koristus and Lilled have the tone field on the screen: both bars are the sticky kind
  const bars = tags(telli.html).filter((t) => names(t).includes('p-order-bar'));
  assert.equal(bars.length, 2);
  for (const bar of bars) assert.ok(names(bar).includes('is-flow'), short(bar));
  const area = shared.indexOf('<textarea');
  assert.ok(shared.lastIndexOf(`<div x-show="telliOpen !== 'flowers'">`, area) > shared.indexOf(`<div x-show="telliOpen === 'flowers'">`), 'the textarea is not shown with Lilled');

  // Konto: Soovita has a bar and no field; no screen with a field has one
  for (const id of ['deal', 'away', 'notify', 'lang', 'notes', 'upkeep', 'partners', 'people', 'handover', 'delete']) assert.deepEqual(fixedIn(pane(id)), [], id);
  assert.deepEqual(fixedIn(pane('share')), ['p-order-bar']);
  assert.doesNotMatch(pane('share'), /<(input|textarea|select)\b/);
});

test('an error is said in the error colour and announced; nothing is red by hand', () => {
  for (const [file, html] of both) {
    assert.doesNotMatch(html, /text-red-/, file);
    const errors = tags(html, 'p').filter((p) => /(Error|\.error)$/.test(attr(p, 'x-text') || ''));
    assert.ok(errors.length >= 2, file + ': error lines not read');
    for (const p of errors) {
      assert.ok(classes(p).includes('text-err'), `${file}: ${short(p)}`);
      assert.equal(attr(p, 'role'), 'alert', `${file}: ${short(p)}`);
      assert.equal(attr(p, 'x-show'), attr(p, 'x-text'), `${file}: ${short(p)}`);
    }
  }
  // An overdue upkeep row is named in the same colour, without an alert of its own
  assert.match(pane('upkeep'), /item\.state === 'overdue' \? 'text-err'/);
});

test('dates come from the page helpers, and no link starts with a plus', () => {
  for (const rel of Object.values(FILES)) assert.doesNotMatch(read(rel), /formatDateShort|formatDateLong|toLocaleDateString/, rel);
  for (const [file, words] of [['minu.js', minu.words], ['telli.js', telli.words]]) {
    assert.ok(Object.keys(words).length > 60, file + ': dictionary not read');
    for (const [k, row] of Object.entries(words)) {
      // A plus before a digit is a phone number sample (phonePh „+372 …“), not a link
      for (const lang of ['et', 'en', 'ru', 'es']) assert.doesNotMatch(row[lang], /^\s*\+(?!\d)/, `${file} ${k}.${lang}`);
    }
  }
  assert.deepEqual(minu.words.addOwn, { et: 'Lisa oma töö', en: 'Add your own job', ru: 'Добавить свою работу', es: 'Añadir tu propia tarea' });
  assert.deepEqual(minu.words.addPerson, { et: 'Lisa inimene', en: 'Add a person', ru: 'Добавить человека', es: 'Añadir persona' });
  assert.deepEqual(telli.words.moreExtrasShow, { et: 'Rohkem lisateenuseid', en: 'More extra services', ru: 'Ещё допуслуги', es: 'Más servicios extra' });
});

test('two actions side by side are a black one first and a white one second, both of the small size', () => {
  const pairs = [
    [tags(pane('upkeep').slice(pane('upkeep').indexOf('x-show="maintAdding"')), 'button').slice(0, 2), ["t('addShort')", "t('docCancel')"]],
  ];
  for (const [[first, second], says] of pairs) {
    assert.deepEqual([attr(first, 'x-text'), attr(second, 'x-text')], says);
    assert.deepEqual(classes(first), ['p-go', 'is-sm']);
    assert.deepEqual(classes(second), ['p-go-2', 'is-sm']);
  }
  // The rest of the brief's list, each in its class
  const cls = (html, find) => {
    const hit = tags(html, 'button').filter(find);
    assert.equal(hit.length, 1, 'button not found once');
    return classes(hit[0]).join(' ');
  };
  assert.equal(cls(minu.html, (b) => /openHome\(h\.id\)/.test(b)), 'p-go-2 is-sm shrink-0');
  assert.equal(cls(pane('deal'), (b) => /openVisitFeedback\(\)/.test(b)), 'p-go-2 is-wide mt-5');
  assert.equal(cls(pane('upkeep'), (b) => /markMaintenanceDone\(item, maintDoneDate\)/.test(b)), 'p-go-2 is-sm shrink-0');
  assert.equal(cls(pane('notes'), (b) => attr(b, 'type') === 'submit'), 'p-go is-wide mt-6');
  assert.equal(cls(pane('people'), (b) => /saveContacts\(\)/.test(b)), 'p-go is-wide mt-4');
  assert.equal(cls(pane('handover'), (b) => attr(b, 'type') === 'submit'), 'p-go is-wide mt-6');
  assert.equal(cls(pane('delete'), (b) => /askDeleteCode\(\)/.test(b)), 'p-go is-wide mt-6');
  assert.equal(cls(pane('delete'), (b) => attr(b, 'type') === 'submit'), 'p-go is-wide mt-6');
  for (const [html, key] of [[pane('notes'), 'edit'], [pane('people'), 'edit'], [pane('people'), 'addPerson'], [pane('upkeep'), 'doneWord'], [pane('upkeep'), 'addOwn'], [minu.html, 'logOut'], [telli.html, 'otherDay']]) {
    for (const b of tags(html, 'button').filter((t) => attr(t, 'x-text') === `t('${key}')`)) assert.ok(classes(b).includes('p-link'), key);
  }
  for (const key of ['moreExtrasShow', 'orderPast']) {
    const link = tags(telli.html, 'button').filter((b) => (attr(b, 'x-text') || '').includes(`t('${key}')`));
    assert.equal(link.length, 1, key);
    assert.ok(classes(link[0]).includes('p-link'), key);
    assert.ok(attr(link[0], ':aria-expanded'), key + ' opens a list without saying so');
  }
});

test('the invite for work nobody holds sits under „Kes sinu kodu eest hoolitseb“, reachable before anyone is connected (Marko 9.12.2026)', () => {
  assert.match(pane('partners'), /sendHomeInvite\(c\.id\)/, 'the invite is on the people at home');
  assert.doesNotMatch(pane('people'), /sendHomeInvite|whoElseComes/, 'Pere is the household only');
  const row = tags(minu.html, 'button').find((t) => attr(t, 'id') === 'mine-row-partners');
  assert.equal(attr(row, 'x-show'), 'partners.length || (viewer && viewer.primary && invitableRoles.length)', 'a home with nobody yet still opens the screen to invite');
});
