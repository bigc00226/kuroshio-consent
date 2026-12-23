// データと判定ルール。デモではこの端末のブラウザ内だけに保存します。
(() => {
  const KEY = 'kuroshio-consent-demo-v2';
  const MINOR = Rules.MINOR, SENIOR = Rules.SENIOR; // ルールは rules.js にまとめています
  const COURSES = {
    trial: ['體驗潛水', '体验潜水', '体験ダイビング'],
    fun: ['水肺潛水', '水肺潜水', 'ファンダイビング'],
    snorkel: ['浮潛', '浮潜', 'シュノーケル'],
    course: ['潛水課程', '潜水课程', '講習'],
  };
  const CHANNELS = { site: '自社サイト', kkday: 'KKday', ota: 'その他のOTA' };

  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const diffDays = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
  const birthFor = (age, md = '04-12') => { const t = today(); const y = +t.slice(0, 4) - age - (t.slice(5) < md ? 1 : 0); return `${y}-${md}`; };
  const ageAt = Rules.ageAt;

  const blankBoxes = v => Object.fromEntries(Object.entries(CONTENT.medical.boxes).map(([k, b]) => [k, b.items.map(() => v)]));
  const blankProfile = () => ({ name: '', roma: '', birth: '', blood: '', postal: '', address: '', tel: '', mobile: '', email: '', emName: '', emTel: '', emRel: '', health: '',
    org: '', level: '', lastDive: '', flight: '', anx: [], improve: [], future: [] });
  const person = (name, roma, birth, x) => Object.assign(blankProfile(), { name, roma, birth, blood: 'O', postal: '106', address: '台北市大安區和平東路二段 88 號', mobile: '+886 900 555 010',
    email: 'guest@example.com', emName: '許美珠', emTel: '+886 912 000 111', emRel: '母', health: 'good', org: 'none', flight: 'none' }, x);

  // 「見本を入れる」で使う3人分の内容
  function samples() {
    const fly = { flight: `${addDays(today(), 4)}T13:20` };
    return {
      adult: person('鄭凱文', 'CHENG KAI-WEN', birthFor(29, '05-25'), { ...fly, anx: ['ear'], future: ['adv'] }),
      senior: person('許文正', 'HSU WEN-CHENG', birthFor(52, '06-21'), { ...fly, emName: '許家豪', emRel: '子' }),
      minor: person('許安琪', 'HSU AN-CHI', birthFor(16, '02-08'), { ...fly, emName: '許文正', emRel: '父', anx: ['ear', 'nervous'] }),
      // 年齢の判定を確かめるための見本（12/18 の作業報告のページから開きます）
      age8: person('陳小安', 'CHEN HSIAO-AN', birthFor(8, '04-12'), { ...fly, emName: '陳志明', emRel: '父' }),
      age10: person('陳小宇', 'CHEN HSIAO-YU', birthFor(10, '04-12'), { ...fly, emName: '陳志明', emRel: '父' }),
      age55: person('王建國', 'WANG CHIEN-KUO', birthFor(55, '03-15'), { ...fly, emName: '王美華', emRel: '妻' }),
      age60: person('李美玲', 'LEE MEI-LING', birthFor(60, '03-15'), { ...fly, emName: '李志豪', emRel: '子' }),
    };
  }

  function seed() {
    const T = today();
    const at = (off, hm) => `${addDays(T, off)}T${hm}:00+09:00`;
    const fly = (off, hm) => `${addDays(T, off)}T${hm}`;
    const entry = (p, when, x = {}) => {
      const q = Array(10).fill(false), box = blankBoxes(false);
      (x.yes || []).forEach(n => { q[n - 1] = true; });
      (x.boxYes || []).forEach(([b, i]) => { box[b][i] = true; });
      return { p, q, box, sig: '', lang: 'hant', submittedAt: when, signed: { shop: when, medical: when, safety: when, liability: when }, guardian: x.guardian || null, cert: x.cert || null };
    };
    const hk = { address: '香港九龍旺角彌敦道 600 號', postal: '' };
    const hsu = person('許家豪', 'HSU CHIA-HAO', birthFor(34), { flight: fly(4, '13:20'), anx: ['ear'], future: ['adv'] });
    const tsai = person('蔡佩玲', 'TSAI PEI-LING', birthFor(31, '09-03'), { flight: fly(4, '13:20'), anx: ['seasick', 'nervous'] });
    const wong = person('黃俊傑', 'WONG CHUN KIT', birthFor(48, '11-30'), { ...hk, mobile: '+852 5555 0132', org: 'card', level: 'AOW', lastDive: addDays(T, -120).slice(0, 7), flight: fly(5, '16:40'), improve: ['buoyancy'], emName: '羅詠詩', emRel: '妻' });
    const law = person('羅詠詩', 'LAW WING SZE', birthFor(39, '01-17'), { ...hk, mobile: '+852 5555 0133', org: 'card', level: 'OW', lastDive: addDays(T, -400).slice(0, 7), flight: fly(5, '16:40'), anx: ['ear'], emName: '黃俊傑', emRel: '夫' });
    const sung = person('宋美惠', 'SUNG MEI-HUI', birthFor(43, '07-07'), { flight: fly(6, '09:50') });
    const son = person('林柏宇', 'LIN PO-YU', birthFor(14, '08-19'), { flight: fly(6, '09:50'), emName: '宋美惠', emRel: '母', anx: ['nervous'] });
    const wu = person('吳雅雯', 'WU YA-WEN', birthFor(28, '12-01'), { improve: ['all'] });
    const slots = (id, n, filled) => Array.from({ length: n }, (_, i) => ({ id: id + (i + 1), entry: filled[i] || null }));
    return {
      base: T,
      settings: { instructors: '（管理画面の設定で入力）', notifyTo: 'staff@example.com', lineGroup: '黒潮潜水 スタッフ' },
      bookings: [
        { ref: 'R-10241', channel: 'site', leader: '許家豪', date: addDays(T, 1), time: '08:30', course: 'trial', members: slots('a', 4, [
          entry(hsu, at(-6, '21:08')), entry(tsai, at(-5, '12:44'), { yes: [10], cert: { status: 'waiting' } })]) },
        { ref: 'KK-883120', channel: 'kkday', leader: '黃俊傑', date: addDays(T, 1), time: '13:00', course: 'fun', members: slots('b', 2, [
          entry(wong, at(-9, '19:30'), { yes: [2], boxYes: [['B', 2]], cert: { status: 'received', photo: '', receivedAt: at(-2, '18:12') } }), entry(law, at(-9, '19:52'))]) },
        { ref: 'R-10255', channel: 'site', leader: '宋美惠', date: addDays(T, 3), time: '10:00', course: 'snorkel', members: slots('c', 2, [
          entry(sung, at(-4, '09:15')), entry(son, at(-4, '09:31'), { guardian: { mode: 'here', name: '宋美惠', rel: '母', sig: '', signedAt: at(-4, '09:33') } })]) },
        { ref: 'R-10263', channel: 'site', leader: '吳雅雯', date: addDays(T, 7), time: '08:30', course: 'trial', members: slots('d', 3, [entry(wu, at(-1, '22:20'))]) },
        { ref: 'OT-5520917', channel: 'ota', leader: '梁志偉', date: addDays(T, 12), time: '13:00', course: 'trial', members: slots('e', 2, []) },
      ],
    };
  }

  // 日付が変わっても「明日の予約」が明日のままになるよう、見本の日付をずらします
  function shift(db) {
    const n = diffDays(today(), db.base);
    if (n) { db.bookings.forEach(b => { b.date = addDays(b.date, n); }); db.base = today(); save(db); }
    return db;
  }
  let memory = null;
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return shift(JSON.parse(raw)); } catch (e) { if (memory) return memory; }
    if (memory) return memory;
    const d = seed(); save(d); return d;
  }
  function save(d) { memory = d; try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; } }
  function reset() {
    memory = null;
    try { Object.keys(localStorage).filter(k => k.startsWith('kuroshio-')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* 保存できないブラウザ */ }
  }

  const norm = s => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  // 同じ番号を先に探す（M-1 と M1 のように、記号だけ違う番号があっても取り違えない）
  const booking = (db, ref) => db.bookings.find(b => b.ref === ref) || db.bookings.find(b => norm(b.ref) && norm(b.ref) === norm(ref)) || null;
  const member = (b, id) => (b && b.members.find(m => m.id === id)) || null;

  // 医師の診断が必要になる回答だけを取り出します（用紙の＊印）
  function reasons(q, box, byAge) {
    const out = [];
    if (byAge) out.push({ code: '年齢', t: '51～59 歲', ja: '51〜59歳（全メニューで診断書が必要）' });
    CONTENT.medical.questions.forEach((x, i) => {
      if (!q[i]) return;
      const H = CONTENT.medical.hans;
      if (x.doctor) out.push({ code: `問${i + 1}`, t: x.t, ja: x.ja, st: H && H.q[i] });
      if (x.to) box[x.to].forEach((v, j) => { if (v) { const it = CONTENT.medical.boxes[x.to].items[j]; out.push({ code: `欄目${x.to}`, t: it[0], ja: it[1], st: H && H.boxes[x.to].items[j] }); } });
    });
    return out;
  }

  // todo: まだ終わっていないこと。空なら完了です
  function check(m, b) {
    const e = m.entry;
    if (!e) return { submitted: false, todo: ['none'], done: false, reasons: [] };
    const a = Rules.assess({ birth: e.p.birth, date: b.date, course: b.course, q: e.q, box: e.box });
    const r = { submitted: true, age: a.age, ok: a.ok, minor: a.minor, senior: a.senior, reasons: reasons(e.q, e.box, a.certByAge), todo: [], bad: e.p.health === 'bad' };
    r.doctor = a.doctor; // 病歴に加えて、51〜59歳は回答にかかわらず診断書が必要
    r.cert = r.doctor ? (e.cert && e.cert.status) || 'waiting' : null;
    if (!a.ok) r.todo.push('ng'); // 参加日の変更などで、参加できない年齢・メニューになった
    if (r.minor && !(e.guardian && e.guardian.signedAt)) r.todo.push('guardian');
    if (r.cert && r.cert !== 'ok') r.todo.push(r.cert === 'waiting' ? 'cert' : r.cert);
    r.done = !r.todo.length;
    return r;
  }
  // 同行者の名前は提出されるまでわからないので、未提出は人数だけを数えます
  function stats(b) {
    const s = { size: b.members.length, submitted: 0, done: 0, none: 0, guardian: [], cert: [], received: [], ng: [] };
    b.members.forEach(m => {
      const c = check(m, b);
      if (c.done) s.done++;
      if (!c.submitted) { s.none++; return; }
      s.submitted++;
      c.todo.forEach(k => s[k].push(m.entry.p.name));
    });
    s.open = s.size - s.done;
    return s;
  }
  const count = (s, k) => (k === 'none' ? s.none : s[k].length);

  // 1週間前と前日昼の社内通知
  function notices(db) {
    const T = today(), out = [];
    [...new Set(db.bookings.map(b => b.date))].forEach(date => {
      const list = db.bookings.filter(b => b.date === date);
      [['week', -7, '12:00'], ['eve', -1, '12:00']].forEach(([kind, off, time]) => {
        const on = addDays(date, off);
        if (diffDays(on, T) < 0) return;
        const items = list.map(b => ({ b, s: stats(b) }));
        out.push({ kind, date, on, time, items, open: items.reduce((n, x) => n + x.s.open, 0) });
      });
    });
    return out.sort((a, b) => (a.on + a.time).localeCompare(b.on + b.time));
  }

  window.Store = { COURSES, CHANNELS, MINOR, SENIOR, today, addDays, diffDays, ageAt, blankBoxes, blankProfile, load, save, reset, booking, member, reasons, check, stats, count, notices, samples, norm };
})();
