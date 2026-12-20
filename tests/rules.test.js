// 判定ルールのテスト。実行：node tests/rules.test.js
// PHP_BIN を指定すると、PHP版（api/lib/Rules.php）と同じ結果になるかも確かめる。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');
const R = require('../js/rules.js');

const DATE = '2026-12-24';
const birthForAge = age => `${2026 - age}-06-01`; // 参加日（12/24）の時点で、ちょうど age 歳

// 依頼者が 12/17 に指定した表（全年齢 × メニュー）
function expected(age, kind) {
  if (age <= 8) return { ok: false, reason: 'tooYoung' };
  if (age >= 60) return { ok: false, reason: 'tooOld' };
  if (age <= 10) return kind === 'snorkel' ? { ok: true, reason: null } : { ok: false, reason: 'snorkelOnly' };
  return { ok: true, reason: null };
}

test('年齢 × メニュー：0〜75歳のすべて', () => {
  for (let age = 0; age <= 75; age++) {
    for (const course of ['snorkel', 'trial', 'fun', 'course']) {
      const a = R.assess({ birth: birthForAge(age), date: DATE, course });
      const e = expected(age, R.menuKind(course));
      assert.equal(a.age, age);
      assert.equal(a.ok, e.ok, `${age}歳 ${course}`);
      assert.equal(a.reason, e.reason, `${age}歳 ${course}`);
      assert.equal(a.minor, age < 18, `${age}歳 未成年`);
      assert.equal(a.open.includes('B'), age >= 45, `${age}歳 欄目B`);
      assert.equal(a.certByAge, e.ok && age >= 51 && age <= 59, `${age}歳 年齢による診断書`);
    }
  }
});

test('誕生日の前日と当日', () => {
  assert.equal(R.ageAt('2015-12-25', DATE), 10); // 明日11歳 → まだ10歳
  assert.equal(R.ageAt('2015-12-24', DATE), 11); // 今日11歳
  assert.equal(R.assess({ birth: '2015-12-25', date: DATE, course: 'trial' }).reason, 'snorkelOnly');
  assert.equal(R.assess({ birth: '2015-12-24', date: DATE, course: 'trial' }).ok, true);
  assert.equal(R.assess({ birth: '1966-12-24', date: DATE, course: 'trial' }).reason, 'tooOld'); // 60歳の誕生日
  assert.equal(R.assess({ birth: '1966-12-25', date: DATE, course: 'trial' }).ok, true);          // まだ59歳
  assert.equal(R.ageAt('2000-02-29', '2027-02-28'), 26);
  assert.equal(R.ageAt('2000-02-29', '2027-03-01'), 27);
  assert.equal(R.ageAt('', DATE), null);
  assert.equal(R.ageAt('2030-01-01', DATE), null);
  assert.equal(R.assess({ birth: '', date: DATE, course: 'trial' }).reason, 'noAge');
});

test('メニューの種類は商品で判定し、ポイント名では判定しない', () => {
  assert.equal(R.menuKind('青洞 / 夢幻礁・坐船去！浮潛'), 'snorkel');
  assert.equal(R.menuKind('青洞浮潜'), 'snorkel');
  assert.equal(R.menuKind('Blue Cave Snorkeling'), 'snorkel');
  assert.equal(R.menuKind('青洞 體驗潛水'), 'dive');
  assert.equal(R.menuKind('夢幻礁 船潛'), 'dive');
  assert.equal(R.menuKind('PADI 開放水域潛水員課程'), 'dive');
  assert.equal(R.menuKind(''), 'dive');
  // Rezio の実際のオプション名（12/20 に取り込んで確認）
  assert.equal(R.menuKind('青洞！浮潛'), 'snorkel');
  assert.equal(R.menuKind('青洞！浮潛＋體驗潛水'), 'dive');
  assert.equal(R.menuKind('FUN DIVE 船潛二潛 (需有水肺潛水證照)'), 'dive');
  assert.equal(R.menuKind('PADI進階開放水域潛水員課程 (AOW)'), 'dive');
  assert.equal(R.menuKind('預約黑潮潛水行程'), 'dive');
});

test('体調申告書：＊の質問は、それだけで医師が必要', () => {
  for (const n of [3, 5, 10]) {
    const q = Array(10).fill(false); q[n - 1] = true;
    const m = R.medical(q, {}, 30);
    assert.deepEqual(m.reasons, ['Q' + n]);
    assert.equal(m.doctor, true);
  }
});

test('体調申告書：欄目を開くだけでは医師は不要、欄目で「是」があれば必要', () => {
  const pairs = { 1: 'A', 4: 'C', 6: 'D', 7: 'E', 8: 'F', 9: 'G' };
  for (const [n, b] of Object.entries(pairs)) {
    const q = Array(10).fill(false); q[n - 1] = true;
    assert.deepEqual(R.medical(q, {}, 30), { q, open: [b], reasons: [], doctor: false, byAge: false });
    const box = { [b]: Array(R.MEDICAL.boxSize[b]).fill(false) }; box[b][1] = true;
    const m = R.medical(q, box, 30);
    assert.deepEqual(m.reasons, [b + '2']);
    assert.equal(m.doctor, true);
  }
});

test('体調申告書：開いていない欄目の「是」は数えない', () => {
  const q = Array(10).fill(false);
  assert.equal(R.medical(q, { A: [true, true, true, true, true] }, 30).doctor, false);
});

test('45歳以上は2番が自動で「是」、欄目Bの「是」で医師が必要', () => {
  const q = Array(10).fill(false);
  assert.deepEqual(R.medical(q, {}, 47).open, ['B']);
  assert.equal(R.medical(q, {}, 47).doctor, false);
  assert.equal(R.medical(q, { B: [false, false, true, false] }, 47).doctor, true);
  assert.equal(R.medical(q, {}, 44).open.length, 0);
});

test('51〜59歳は、回答がすべて「否」でも診断書が必要', () => {
  for (const age of [51, 55, 59]) {
    const a = R.assess({ birth: birthForAge(age), date: DATE, course: 'snorkel', q: Array(10).fill(false) });
    assert.equal(a.doctor, true);
    assert.deepEqual(a.reasons, ['AGE']);
  }
  assert.equal(R.assess({ birth: birthForAge(50), date: DATE, course: 'trial' }).doctor, false);
});

test('参加できない人には、診断書の案内を出さない', () => {
  const q = Array(10).fill(false); q[2] = true;
  assert.equal(R.assess({ birth: birthForAge(62), date: DATE, course: 'trial', q }).doctor, false);
  assert.equal(R.assess({ birth: birthForAge(10), date: DATE, course: 'trial', q }).doctor, false);
  assert.equal(R.assess({ birth: birthForAge(10), date: DATE, course: 'snorkel', q }).doctor, true);
});

// PHP版と同じ結果になるか
test('PHP版（Rules.php）と結果が同じ', { skip: !process.env.PHP_BIN && 'PHP_BIN が未指定' }, () => {
  const cases = [];
  const courses = ['snorkel', 'trial', 'fun', 'course', '青洞 / 夢幻礁・坐船去！浮潛', '青洞 體驗潛水', ''];
  for (let age = 0; age <= 75; age++) {
    for (const course of courses) {
      const q = Array.from({ length: 10 }, (_, i) => (age * 7 + i * 3) % 5 === 0);
      const box = Object.fromEntries(Object.entries(R.MEDICAL.boxSize).map(([b, n]) => [b, Array.from({ length: n }, (_, i) => (age + i + b.charCodeAt(0)) % 9 === 0)]));
      cases.push({ birth: birthForAge(age), date: DATE, course, q, box });
    }
  }
  cases.push({ birth: '', date: DATE, course: 'trial', q: [], box: {} });
  cases.push({ birth: '2015-12-25', date: DATE, course: 'trial', q: [], box: {} });
  const php = path.join(__dirname, 'rules_cli.php');
  const out = JSON.parse(execFileSync(process.env.PHP_BIN, ['-n', php], { input: JSON.stringify(cases), maxBuffer: 1 << 26 }).toString());
  assert.equal(out.length, cases.length);
  cases.forEach((c, i) => assert.deepEqual(out[i], R.assess(c), JSON.stringify(c)));
});
