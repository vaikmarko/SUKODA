/**
 * Hosting rewrites and exported functions stay in step, and the archived purchase flow stays out.
 * Text checks only: index.js is not loaded, so no Firebase is needed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const indexSrc = read('functions/index.js');

test('every firebase.json rewrite points at a function index.js exports', () => {
  const rewrites = JSON.parse(read('firebase.json')).hosting.rewrites.filter((r) => r.function);
  assert.ok(rewrites.length > 20);
  for (const r of rewrites) {
    const id = typeof r.function === 'string' ? r.function : r.function.functionId;
    assert.match(indexSrc, new RegExp(`^exports\\.${id} = `, 'm'), `${r.source} → ${id} is not exported`);
  }
});

// Archived under the tag arhiiv/vana-tellimisvoog (docs/arhiiv/vana-tellimisvoog.md)
const ARCHIVED = [
  'createCheckoutSession', 'getOrder', 'validateReferral', 'bookSubscriptionVisit',
  'sendAllEmails', 'generateAdminEmail', 'generateCustomerEmail', 'processReferralReward',
  'generateReferralSuccessEmail', 'generateReferralCode',
  'PRICE_IDS', 'PACKAGES', 'SIZE_CALENDAR_CODES', 'checkoutSchema', 'bookSubscriptionSchema',
  'autoScheduleVisits', 'scheduleNextVisit', 'generateNextVisitEmail', 'processFollowups',
  'generateSubscriberFirstVisitEmail', 'generateReminderEmail',
];

test('the archived purchase flow is not exported', () => {
  for (const name of ARCHIVED.slice(0, 4)) {
    assert.doesNotMatch(indexSrc, new RegExp(`^exports\\.${name}\\b`, 'm'), `${name} is exported again`);
  }
});

/**
 * `node --check` accepts a name whose declaration was deleted; it only fails when the line runs.
 * Flat check, no scopes: every identifier that is read must be declared somewhere in the file or be a global.
 */
function undeclared(src) {
  const acorn = require('acorn');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
  const declared = new Set(['require', 'module', 'exports', '__dirname', '__filename', 'arguments', 'undefined']);
  const read = new Set();
  const bind = (n) => {
    if (!n) return;
    if (n.type === 'Identifier') declared.add(n.name);
    else if (n.type === 'ObjectPattern') n.properties.forEach((q) => bind(q.value || q.argument));
    else if (n.type === 'ArrayPattern') n.elements.forEach(bind);
    else if (n.type === 'AssignmentPattern') bind(n.left);
    else if (n.type === 'RestElement') bind(n.argument);
  };
  const walk = (n, parent, key) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'VariableDeclarator') bind(n.id);
    if (/Function/.test(n.type)) { bind(n.id); n.params.forEach(bind); }
    if (n.type === 'ClassDeclaration') bind(n.id);
    if (n.type === 'CatchClause') bind(n.param);
    if (n.type === 'Identifier') {
      const isName = (parent.type === 'MemberExpression' && key === 'property' && !parent.computed)
        || ((parent.type === 'Property' || parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') && key === 'key' && !parent.computed)
        || /^(LabeledStatement|BreakStatement|ContinueStatement)$/.test(parent.type);
      if (!isName) read.add(n.name);
    }
    for (const k of Object.keys(n)) {
      const v = n[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, n, k));
      else if (v && typeof v.type === 'string') walk(v, n, k);
    }
  };
  walk(ast, {}, '');
  return [...read].filter((name) => !declared.has(name) && !(name in globalThis)).sort();
}

test('index.js and haldus.js read no name that is not declared', (t) => {
  // CI installs acorn (npm ci); a skip there would switch this guard off unnoticed.
  try { require.resolve('acorn'); } catch (e) { if (process.env.CI) throw e; t.skip('acorn is not installed'); return; }
  // A helper that finds nothing would let every file below pass.
  assert.deepEqual(undeclared('const a = 1; function f(b) { return a + b + EMAIL_FROM; }'), ['EMAIL_FROM']);
  for (const file of ['functions/index.js', 'functions/haldus.js', 'functions/push.js']) {
    assert.deepEqual(undeclared(read(file)), [], `${file} reads undeclared names`);
  }
});

test('nothing in the backend still names an archived function, constant or schema', () => {
  const dir = path.join(root, 'functions');
  const files = ['index.js', 'haldus.js', 'push.js', 'cal-service.js']
    .concat(fs.readdirSync(path.join(dir, 'lib')).map((f) => `lib/${f}`));
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const name of ARCHIVED) {
      assert.doesNotMatch(src, new RegExp(`\\b${name}\\b`), `${file} still names ${name}`);
    }
  }
});
