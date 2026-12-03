/**
 * CI runs the Node major that production runs, so a test that passes in CI holds for the deployed functions.
 * Text checks only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('CI and functions/package.json use the Node major of the production runtime', () => {
  const runtime = JSON.parse(read('firebase.json')).functions.runtime;
  const major = (/^nodejs(\d+)$/.exec(runtime) || [])[1];
  assert.ok(major, `firebase.json functions.runtime "${runtime}" is not nodejsNN`);
  assert.equal(JSON.parse(read('functions/package.json')).engines.node, major, 'functions/package.json engines.node');
  const ci = [...read('.github/workflows/ci.yml').matchAll(/node-version:\s*['"]?(\d+)/g)].map((m) => m[1]);
  assert.ok(ci.length > 0, 'ci.yml sets no node-version');
  for (const v of ci) assert.equal(v, major, `ci.yml runs Node ${v}, production runs ${runtime}`);
});
