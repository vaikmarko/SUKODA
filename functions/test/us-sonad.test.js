/** functions/lib/us-sonad.js: the words of the US. Plan: docs/plaanid/2026-12-23-usa-sonad.md */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { US_WORDS, countryWords } = require('../lib/us-sonad');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
const CASES = require('./fixtures/us-words.json').cases;
const TEXTS = Object.values(JSON.parse(read('mobile/assets/texts.json')));
const ELSEWHERE = ['EE', 'ES', 'GB', 'BR', 'FI', '', undefined, null];

test('a US reader gets the US word for a whole word or phrase, everyone else the text as it is (the app runs the same cases)', () => {
  for (const [text, lang, country, want] of CASES) assert.equal(countryWords(text, lang, country), want, `${lang} ${country} ${text}`);
});

test('every text of the app stays letter for letter outside the US, and in Estonian and Russian also in the US', () => {
  let us = 0;
  for (const row of TEXTS) {
    for (const [lang, text] of Object.entries(row)) {
      for (const country of ELSEWHERE) assert.equal(countryWords(text, lang, country), text);
      const there = countryWords(text, lang, 'US');
      if (lang === 'et' || lang === 'ru') assert.equal(there, text);
      else if (there !== text) us += 1;
      // A text already in US words does not change again; „10:00 AM“ is added to one example of the page only
      if (!there.includes('10:00 AM')) assert.equal(countryWords(there, lang, 'US'), there);
    }
  }
  assert.ok(us > 100, `${us} texts read differently in the US`);
  for (const odd of [undefined, null, '', 5]) assert.equal(countryWords(odd, 'en', 'US'), odd);
});

test('every row of the table changes a text SUKODA really shows', () => {
  const sources = ['haldus.html', 'minu.html', 'lunasta.html', 'assets/js/haldus-es.js', 'assets/js/minu/dict.js', 'assets/js/minu/kodu.js', 'assets/js/minu/minu.js', 'assets/js/minu/telli.js',
    'functions/haldus.js', 'functions/index.js', 'functions/lib/haldus-core.js', 'mobile/assets/texts.json'].map(read).join('\n').toLowerCase();
  const dead = [];
  for (const [lang, rows] of Object.entries(US_WORDS)) {
    assert.equal(new Set(rows.map((r) => r[0].toLowerCase())).size, rows.length, `${lang}: a row twice`);
    for (const [from, to, whole] of rows) {
      const word = from.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(whole ? `(['"])${word}\\1` : `(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'u').test(sources)) dead.push(`${lang}: ${from}`);
      assert.ok(to && to !== from, from);
    }
  }
  assert.deepEqual(dead, []);
});

test('a server text picked without the reader\'s country has no word the US says in another way', () => {
  const missed = [];
  for (const file of ['functions/haldus.js', 'functions/index.js']) {
    const src = read(file);
    for (const m of src.matchAll(/\bpick\(\{/g)) {
      // The object, the language and, where it is given, the country
      const call = src.slice(m.index).match(/^pick\(\{(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|[^'"`}])*\}, \w+(\([^)]*\))?(, (country|(haldusCore|core)\.(homeCountry|countryOf)\())?/);
      if (!call || call[2]) continue;
      for (const [, lang, , text] of call[0].matchAll(/\b(en|es): (['"`])((?:\\.|(?!\2)[^])*)\2/g)) {
        if (countryWords(text, lang, 'US') !== text) missed.push(`${file}:${src.slice(0, m.index).split('\n').length} ${text}`);
      }
    }
  }
  assert.deepEqual(missed, []);
});

test('what a person wrote stays as they wrote it', () => {
  const says = (text, own, lang = 'en') => countryWords(text, lang, 'US', own);
  assert.equal(says('The Clean Team has cancelled this visit.', ['The Clean Team']), 'The Clean Team has canceled this visit.');
  assert.equal(says('Flat 3, 12 Cupboard Lane: tick it off, the visit is cancelled.', ['Flat 3, 12 Cupboard Lane']), 'Flat 3, 12 Cupboard Lane: check it off, the visit is canceled.');
  assert.equal(says('Visit cancelled: I am ill', ['I am ill']), 'Visit canceled: I am ill');
  // A short name does not stop the word it happens to stand in, and an empty one stops nothing
  assert.equal(says('ed cancelled the visit.', ['ed', '', null, undefined]), 'ed canceled the visit.');
  // Signs a pattern would read are only signs in a name
  assert.equal(says('A. (Clean) + Co cancelled.', ['A. (Clean) + Co']), 'A. (Clean) + Co canceled.');
  assert.equal(says('Piso Limpio ha añadido tu casa.', ['Piso Limpio'], 'es'), 'Piso Limpio ha agregado tu casa.');
});

test('the app carries the same table', () => {
  const dart = read('mobile/lib/us_words.dart');
  const table = dart.slice(dart.indexOf('const usWords = ') + 'const usWords = '.length, dart.indexOf('\n};\n') + 2);
  assert.deepEqual(new Function(`return ${table}`)(), US_WORDS);
});
