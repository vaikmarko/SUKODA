/**
 * Scope for /keelekontroll (.claude/skills/keelekontroll): every language-keyed string that is new or changed
 * between two git revisions, so each run of the gate reads the same list instead of a hand-picked one.
 * A string counts when it sits in an object with two or more language keys ({ et, en, ru } or T.et / T.en …), or in
 * the desk's one-language dictionaries (assets/js/haldus-<code>.js), or among the store app's own app.* keys in
 * mobile/assets/texts.json (its other keys copy the web).
 * A value whose exact text was already in the old file is left out: a move is not a change.
 * Usage (repo root): node scripts/tekstid.js [from=origin/main] [to=HEAD] > scope.json   (to = . reads the working tree)
 */
const { execSync } = require('child_process');
const path = require('path');
// acorn is a root devDependency; the functions copy covers a checkout where only functions/ was installed
let acorn;
try { acorn = require('acorn'); } catch { acorn = require(path.join(__dirname, '../functions/node_modules/acorn')); }
const [from = 'origin/main', to = 'HEAD'] = process.argv.slice(2);
// Every shipped language plus the ones a dictionary may already carry before it ships
const LANGS = [...new Set(require('../functions/lib/keeled.js').LANGUAGES.map((l) => l.code).concat(['es', 'pt', 'pl', 'uk', 'de']))];
const APP_TEXTS = 'mobile/assets/texts.json';
const files = execSync(`git diff --name-only ${from} ${to === '.' ? '' : to}`).toString().trim().split('\n')
  .filter((f) => (/\.(js|mjs|html)$/.test(f) || f === APP_TEXTS) && !/test|fixtures|vite\.config|scripts\//.test(f));

const show = (rev, f) => { if (rev === '.') { try { return require('fs').readFileSync(f, 'utf8'); } catch { return ''; } } try { return execSync(`git show ${rev}:${f}`, { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } };

function chunks(src, file) {
  // The app's JSON reads as one object expression; the offset keeps line numbers on the file's own lines
  if (file === APP_TEXTS) return src ? [{ code: `(${src})`, offset: -1 }] : [];
  if (!file.endsWith('.html')) return [{ code: src, offset: 0 }];
  const out = []; const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g; let m;
  while ((m = re.exec(src))) out.push({ code: m[1], offset: m.index + m[0].indexOf(m[1]) });
  return out;
}
function parse(code) {
  for (const sourceType of ['module', 'script']) {
    try { return acorn.parse(code, { ecmaVersion: 'latest', sourceType, allowReturnOutsideFunction: true, allowHashBang: true, locations: false }); } catch {}
  }
  return null;
}
const keyOf = (p) => (p.key && (p.key.name || p.key.value)) || null;

function collect(src, file) {
  const entries = {}; const lineAt = (i) => src.slice(0, i).split('\n').length;
  for (const { code, offset } of chunks(src, file)) {
    const ast = parse(code); if (!ast) continue;
    const text = (n) => code.slice(n.start, n.end);
    const walk = (node, chain) => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'ObjectExpression') {
        const props = node.properties.filter((p) => p.type === 'Property');
        const langKeys = props.filter((p) => LANGS.includes(keyOf(p)));
        if (langKeys.length >= 2) {
          const nested = langKeys.every((p) => p.value.type === 'ObjectExpression');
          if (nested) {
            for (const lp of langKeys) for (const ip of lp.value.properties.filter((p) => p.type === 'Property')) {
              const k = chain.concat(keyOf(ip)).filter(Boolean).slice(-2).join('.');
              (entries[k] ||= { file, line: lineAt(offset + ip.start), key: k, v: {} }).v[keyOf(lp)] = text(ip.value);
            }
            return;
          }
          const et = props.find((p) => keyOf(p) === 'et');
          const k = chain.filter(Boolean).slice(-2).join('.') + ' # ' + (et ? text(et.value).slice(0, 80) : '');
          const e = (entries[k] ||= { file, line: lineAt(offset + node.start), key: k, v: {} });
          for (const p of langKeys) e.v[keyOf(p)] = text(p.value);
          return;
        }
        for (const p of node.properties) walk(p.value || p.argument, chain.concat(p.type === 'Property' ? keyOf(p) : null));
        return;
      }
      for (const [f, v] of Object.entries(node)) {
        if (f === 'start' || f === 'end') continue;
        if (Array.isArray(v)) v.forEach((c) => walk(c, node.type === 'VariableDeclarator' ? chain.concat(node.id && node.id.name) : chain));
        else if (v && typeof v.type === 'string') walk(v, node.type === 'VariableDeclarator' ? chain.concat(node.id && node.id.name) : chain);
      }
    };
    walk(ast, []);
    // A one-language dictionary (assets/js/haldus-ru.js): every top-level key is that language
    const one = file.match(/haldus-([a-z]{2})\.js$/);
    if (one) for (const st of ast.body) {
      const decl = st.declaration || st; const d = decl.declarations && decl.declarations[0];
      if (d && d.init && d.init.type === 'ObjectExpression') for (const p of d.init.properties.filter((q) => q.type === 'Property')) {
        const k = 'COPY.' + keyOf(p); (entries[k] ||= { file: 'haldus.html+' + file, line: lineAt(offset + p.start), key: k, v: {} }).v[one[1]] = text(p.value);
      }
    }
  }
  return entries;
}

const scope = [];
const merged = { old: {}, now: {} };
for (const f of files) {
  for (const [rev, bucket] of [[from, 'old'], [to, 'now']]) {
    const e = collect(show(rev, f), f);
    for (const [k, v] of Object.entries(e)) {
      // The app's shell.*, desk.* and home.* are the web's texts word for word (keeled.test.js): the gate reads them there
      if (f === APP_TEXTS && !k.startsWith('app.')) continue;
      const id = (f === 'assets/js/haldus-ru.js' || f === 'haldus.html') && k.startsWith('COPY.') ? 'haldus:' + k : f + ':' + k;
      const t = (merged[bucket][id] ||= { file: v.file, line: v.line, key: v.key, v: {} });
      Object.assign(t.v, v.v); if (f === 'haldus.html') { t.file = f; t.line = v.line; }
    }
  }
}
for (const [id, e] of Object.entries(merged.now)) {
  const o = merged.old[id];
  const before = show(from, e.file) + (e.file === 'haldus.html' ? show(from, 'assets/js/haldus-ru.js') : '');
  const changed = (!o ? Object.keys(e.v) : Object.keys(e.v).filter((l) => o.v[l] !== e.v[l])).filter((l) => !before.includes(e.v[l]));
  if (changed.length) scope.push({ file: e.file, line: e.line, key: e.key, changed, ...e.v });
}
console.log(JSON.stringify(scope, null, 1));
console.error(`${scope.length} entries; per language changed: ` + LANGS.map((l) => l + ' ' + scope.filter((s) => s.changed.includes(l)).length).join(', '));
