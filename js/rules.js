// 判定のルール（12/17〜12/18 に依頼者と確定）。
// 画面・PDF・管理画面・通知はすべてここを使う。サーバー側は api/lib/Rules.php が同じ判定をする。
// ルールを変えるときは、両方を直して `node tests/rules.test.js` を通すこと。
(function (root) {
  const R = {
    MINOR: 18,          // 18歳未満は保護者の署名が必要
    SENIOR: 45,         // 45歳以上は体調申告書の2番が「是」→ 欄目B
    MIN_SNORKEL: 9,     // スノーケルは9歳から
    MIN_DIVE: 11,       // それ以外の全メニューは11歳から
    MAX_AGE: 59,        // 60歳以上は全メニュー参加不可
    CERT_FROM: 51,      // 51〜59歳は全メニューで診断書が必須
    CERT_TO: 59,
  };

  // 参加日の時点の満年齢。birth, date は 'YYYY-MM-DD'
  R.ageAt = function (birth, date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth || '') || !/^\d{4}-\d{2}-\d{2}/.test(date || '')) return null;
    const age = +date.slice(0, 4) - +birth.slice(0, 4) - (date.slice(5, 10) < birth.slice(5, 10) ? 1 : 0);
    return age >= 0 ? age : null;
  };

  // メニューの種類。'snorkel' か 'dive'（体験ダイビング、ファンダイビング、講習などすべて）
  // 判定はメニュー名で行う。ポイント名（青洞・夢幻礁）では判定しない（青洞はダイビングにもあるため）
  // Rezio では商品名が「預約黑潮潛水行程」などの総称で、メニューはオプション名（salesOptionName）に入っている
  // スノーケルとダイビングの両方を含むメニュー（例：浮潛＋體驗潛水）は、ダイビングの年齢（11歳から）で判定する
  R.SNORKEL_WORDS = ['浮潛', '浮潜', 'シュノーケル', 'スノーケル', 'snorkel'];
  R.DIVE_WORDS = ['潛水', '潜水', 'ダイビング', 'dive', 'diving'];
  R.menuKind = function (course) {
    if (course === 'snorkel') return 'snorkel';
    if (['trial', 'fun', 'course', 'dive'].includes(course)) return 'dive';
    const s = String(course || '').toLowerCase();
    if (R.DIVE_WORDS.some(w => s.includes(w.toLowerCase()))) return 'dive';
    return R.SNORKEL_WORDS.some(w => s.includes(w.toLowerCase())) ? 'snorkel' : 'dive';
  };

  // 参加できるか。reason: 'tooYoung' | 'snorkelOnly' | 'tooOld' | null
  R.eligibility = function (age, kind) {
    if (age === null || age === undefined) return { ok: false, reason: 'noAge' };
    if (age >= R.MAX_AGE + 1) return { ok: false, reason: 'tooOld' };
    if (age < R.MIN_SNORKEL) return { ok: false, reason: 'tooYoung' };
    if (kind !== 'snorkel' && age < R.MIN_DIVE) return { ok: false, reason: 'snorkelOnly' };
    return { ok: true, reason: null };
  };

  // 体調申告書（PADI 10346TC）の構造。1枚目の質問 → 「是」で開く欄目、または＊（それだけで医師が必要）
  R.MEDICAL = {
    to: { 1: 'A', 2: 'B', 4: 'C', 6: 'D', 7: 'E', 8: 'F', 9: 'G' },
    doctor: [3, 5, 10],
    boxSize: { A: 5, B: 4, C: 4, D: 5, E: 4, F: 5, G: 6 },
  };

  // q: 長さ10の真偽値（1枚目）。box: { A: [..], ... }（2枚目、「是」なら true）
  // 戻り値：開く欄目、医師が必要な理由のコード、医師が必要か
  R.medical = function (q, box, age) {
    q = (q || []).slice(0, 10);
    if (age !== null && age !== undefined && age >= R.SENIOR) q[1] = true; // 2番は年齢で決まる
    const open = [], reasons = [];
    for (let n = 1; n <= 10; n++) {
      if (!q[n - 1]) continue;
      if (R.MEDICAL.doctor.includes(n)) reasons.push('Q' + n);
      const b = R.MEDICAL.to[n];
      if (b) {
        open.push(b);
        ((box || {})[b] || []).forEach((v, i) => { if (v && i < R.MEDICAL.boxSize[b]) reasons.push(b + (i + 1)); });
      }
    }
    const byAge = age !== null && age !== undefined && age >= R.CERT_FROM && age <= R.CERT_TO;
    if (byAge) reasons.push('AGE');
    return { q, open, reasons, doctor: reasons.length > 0, byAge };
  };

  // 1人分の判定をまとめて返す（画面・管理画面・通知で使う）
  R.assess = function ({ birth, date, course, q, box }) {
    const age = R.ageAt(birth, date);
    const kind = R.menuKind(course);
    const el = R.eligibility(age, kind);
    const med = R.medical(q, box, age);
    return {
      age, kind,
      ok: el.ok, reason: el.reason,
      minor: age !== null && age < R.MINOR,
      senior: age !== null && age >= R.SENIOR,
      open: med.open, reasons: med.reasons,
      doctor: el.ok && med.doctor,     // 診断書が必要（提出は先に完了し、診断書は後から送れる）
      certByAge: el.ok && med.byAge,   // 51〜59歳による診断書
    };
  };

  if (typeof module === 'object' && module.exports) module.exports = R;
  else root.Rules = R;
})(typeof window !== 'undefined' ? window : globalThis);
