// The store texts and pictures of the app (docs/POOD.md): a store refuses a text that is too long or a picture of the
// wrong size only at upload time, so the limits are checked here
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', 'mobile', 'fastlane');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').trim();
const size = (...p) => {
  const b = fs.readFileSync(path.join(root, ...p));
  assert.strictEqual(b.toString('latin1', 1, 4), 'PNG', p.join('/'));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 6 || b[25] === 4 };
};
const PLAY = ['et', 'en-GB', 'ru-RU', 'en-US', 'es-US', 'es-419'];
const APPLE = ['en-GB', 'ru', 'en-US', 'es-MX'];

test('Play texts fit the store', () => {
  for (const l of PLAY) {
    for (const [file, max] of [['title', 30], ['short_description', 80], ['full_description', 4000]]) {
      const text = read('metadata', 'android', l, `${file}.txt`);
      assert.ok(text && [...text].length <= max, `${l} ${file}: ${[...text].length}/${max}`);
    }
  }
});

test('App Store texts fit the store, the keywords in bytes', () => {
  for (const l of APPLE) {
    for (const [file, max] of [['name', 30], ['subtitle', 30], ['promotional_text', 170], ['description', 4000]]) {
      const text = read('metadata', 'ios', l, `${file}.txt`);
      assert.ok(text && [...text].length <= max, `${l} ${file}: ${[...text].length}/${max}`);
    }
    assert.ok(Buffer.byteLength(read('metadata', 'ios', l, 'keywords.txt')) <= 100, `${l} keywords`);
  }
  assert.ok(read('metadata', 'ios', 'review_information', 'notes.txt').length <= 4000);
});

test('no store text speaks of the paid plan or a price (Apple 3.1.3(f))', () => {
  const texts = [...PLAY.map((l) => ['android', l]), ...APPLE.map((l) => ['ios', l])]
    .flatMap(([s, l]) => fs.readdirSync(path.join(root, 'metadata', s, l)).filter((f) => f.endsWith('.txt')).map((f) => [s, l, f]));
  for (const p of texts) assert.doesNotMatch(read('metadata', ...p), /[€$£]|\bPro\b|pakett|\bplan\b|paquete|тариф/i, p.join('/'));
});

test('the pictures have the sizes the stores take', () => {
  for (const l of PLAY) {
    const dir = ['metadata', 'android', l, 'images'];
    assert.deepStrictEqual(size(...dir, 'icon.png'), { w: 512, h: 512, alpha: true });
    assert.deepStrictEqual(size(...dir, 'featureGraphic.png'), { w: 1024, h: 500, alpha: false });
    const shots = fs.readdirSync(path.join(root, ...dir, 'phoneScreenshots'));
    assert.ok(shots.length >= 2 && shots.length <= 8, l);
    for (const f of shots) {
      const s = size(...dir, 'phoneScreenshots', f);
      assert.ok(!s.alpha && s.w >= 320 && s.h <= 3840 && s.h / s.w <= 2, `${l} ${f}`); // Play refuses a side over twice the other
    }
  }
  for (const l of APPLE) {
    const shots = fs.readdirSync(path.join(root, 'screenshots', l));
    assert.ok(shots.length >= 1 && shots.length <= 10, l);
    for (const f of shots) assert.deepStrictEqual(size('screenshots', l, f), { w: 1320, h: 2868, alpha: false }, `${l} ${f}`);
  }
});
