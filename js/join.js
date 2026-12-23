// 参加者の画面：予約のページ → 記入 → 署名 → 書類ごとの同意 → 送信
(() => {
  const { esc, $, $$ } = UI, { t, pick, OPT } = I18N;
  I18N.init();
  const app = $('#app'), qs = new URLSearchParams(location.search);
  // サーバーを使うとき（URL に予約の鍵 k があるとき）は、予約をサーバーから読み込みます
  const K = Api.key('k');
  let db = Api.ON ? null : Store.load();
  let state = Api.ON ? 'loading' : 'ok', busy = false;
  const S = { b: Api.ON ? null : Store.booking(db, qs.get('b')), m: null, step: 0, view: 'top', inst: '' };
  const inst = () => (Api.ON ? S.inst : db.settings.instructors);
  const draftKey = () => `kuroshio-draft-${K || S.b.ref}`;
  // 記入した本人の端末だけで内容を開けるようにします（同行者には病歴が見えません）
  const mine = () => { try { return JSON.parse(localStorage.getItem('kuroshio-mine') || '[]'); } catch (e) { return []; } };
  const addMine = id => { try { localStorage.setItem('kuroshio-mine', JSON.stringify([...new Set([...mine(), id])])); } catch (e) { /* 保存できないブラウザ */ } };

  const age = () => Store.ageAt(S.p.birth, S.b.date);
  const minor = () => age() !== null && age() < Store.MINOR;
  const senior = () => age() !== null && age() >= Store.SENIOR;
  // 年齢とメニューの判定（rules.js）。参加できない年齢、51〜59歳の診断書もここで決まります
  const ass = () => Rules.assess({ birth: S.p.birth, date: S.b.date, course: S.b.course });
  const ngText = r => t({ tooYoung: 'ngTooYoung', snorkelOnly: 'ngSnorkelOnly', tooOld: 'ngTooOld' }[r]);
  const steps = () => ['profile', 'health', 'sign', ...(minor() ? [] : ['medical']), 'safety', 'liability', ...(minor() ? ['guardian'] : []), 'review'];
  const stepName = k => ({ profile: t('sProfile'), health: t('sHealth'), sign: t('sSign'), guardian: t('sGuardian'), review: t('sReview') }[k] || CONTENT[k].title);

  const fresh = p => Object.assign(S, { step: 0, p: p || Store.blankProfile(), q: Array(10).fill(null), box: Store.blankBoxes(null), sig: '', lic: '', signed: {}, g: { mode: '', name: '', rel: '', sig: '', read: {} } });
  const readDraft = () => { try { return JSON.parse(localStorage.getItem(draftKey())); } catch (e) { return null; } };
  function open(m) { S.m = m; S.view = 'done'; render(); if (Api.ON && m.owner) refresh(m); }
  // 保護者の署名と診断書の状態をサーバーに確かめます（離れた場所で署名・送信されていることがあるため）
  async function refresh(m) {
    try {
      const r = await Api.get('status.php?o=' + m.owner), e = m.entry;
      if (r.guardian && e.guardian) Object.assign(e.guardian, { name: r.guardian.name || e.guardian.name, rel: r.guardian.rel || e.guardian.rel, sig: r.guardian.sig || e.guardian.sig, signedAt: r.guardian.signedAt });
      if (e.cert) e.cert.status = r.certStatus;
      Api.addOwn(K, m);
      if (S.m === m && S.view === 'done') render(true);
    } catch (e) { /* 状態が取れなくても、手元の内容で表示します */ }
  }
  // 読み込み中・見つからない・受付終了のときの表示
  function message() {
    const k = { loading: 'loading', notfound: 'notFound', cancelled: 'cancelled', closed: 'closed', error: 'netErr' }[state];
    return `<main class="wrap"><h1>${esc(t('title'))}</h1><p ${state === 'loading' ? 'class="note"' : 'class="sample"'}>${esc(t(k))}</p>${state === 'error' ? `<button type="button" class="btn wide" data-act="reload">${esc(t('retry'))}</button>` : ''}</main>`;
  }
  // 下書きは前の版で保存されたものでも読めるように、足りない項目を補う
  function start(resume) {
    const d = resume && readDraft(); fresh();
    if (d && typeof d === 'object') {
      S.p = Store.blankProfile(); Object.entries(d.p || {}).forEach(([k, v]) => { if (v !== null && v !== undefined && typeof v === typeof S.p[k]) S.p[k] = v; }); ['anx', 'improve', 'future'].forEach(k => { if (!Array.isArray(S.p[k])) S.p[k] = []; });
      if (Array.isArray(d.q) && d.q.length === 10) S.q = d.q;
      S.box = Object.assign(Store.blankBoxes(null), d.box || {}); S.sig = d.sig || ''; S.lic = d.lic || ''; S.signed = d.signed || {};
      S.g = Object.assign({ mode: '', name: '', rel: '', sig: '', read: {} }, d.g || {}); S.g.read = S.g.read || {}; S.step = +d.step || 0;
    }
    S.m = null; S.view = 'form'; render();
    try { history.pushState({ form: 1 }, ''); } catch (e) { /* 古いブラウザ */ }
  }
  // スマートフォンの「戻る」で、ページを離れずに1つ前の手順へ
  window.addEventListener('popstate', () => {
    if (S.view !== 'form') return;
    if (busy) { try { history.pushState({ form: 1 }, ''); } catch (e) { /* 古いブラウザ */ } return; } // 送信中は動かさない
    if (S.step) { S.step--; saveDraft(); render(); } else { S.view = 'top'; render(); return; }
    try { history.pushState({ form: 1 }, ''); } catch (e) { /* 古いブラウザ */ }
  });
  // 画面のボタンで記入を終えたとき：「戻る」用に足した履歴を1つ戻しておく（「戻る」を2回押さなくてよいように）
  const leaveForm = () => { try { if (history.state && history.state.form) history.back(); } catch (e) { /* 古いブラウザ */ } };
  const saveDraft = () => { if (S.view === 'form') try { localStorage.setItem(draftKey(), JSON.stringify({ p: S.p, q: S.q, box: S.box, sig: S.sig, lic: S.lic, signed: S.signed, g: S.g, step: S.step })); } catch (e) { /* 保存できないブラウザ */ } };

  // ---- 予約のページ ----  同行者には人数だけを見せ、名前や病歴は出しません
  function top() {
    const b = S.b, n = Api.ON ? b.submitted : Store.stats(b).submitted, own = Api.ON ? Api.own(K) : b.members.filter(m => m.entry && mine().includes(m.id)), full = n >= b.members.length;
    return `<section class="trip"><h1>${esc(t('title'))}</h1><dl><div><dt>${esc(UI.menu(b))}</dt><dd>${UI.day(b.date)} ${esc(b.time)}</dd></div><div><dt>${esc(t('refNo'))}</dt><dd>${esc(b.ref)}</dd></div></dl>
      <div class="seats"><ol aria-hidden="true">${b.members.map(m => `<li class="${m.entry ? 'on' : ''}">${m.entry ? '✓' : ''}</li>`).join('')}</ol><p>${esc(t('progress', { n, m: b.members.length }))}</p></div></section>
      <main class="wrap">${full ? `<p class="sample">${esc(t('full'))}</p><p class="note">${esc(t('fixNote'))}</p>` : `<p>${esc(t('lead'))}</p>`}${readDraft() ? `<button type="button" class="btn wide" data-act="resume">${esc(t('draft'))}</button><button type="button" class="btn line wide" data-act="start">${esc(t(full ? 'fix' : 'another'))}</button>` : `<button type="button" class="btn ${full ? 'line ' : ''}wide" data-act="start">${esc(t(full ? 'fix' : own.length ? 'another' : 'start'))}</button>`}${full ? '' : `<button type="button" class="btn line wide" data-act="share">${esc(t('share'))}</button>`}
      ${own.length ? `<h2>${esc(t('here'))}</h2><ul class="roster">${own.map(m => `<li><button type="button" class="person" data-open="${m.id}"><b>${esc(m.entry.p.name)}</b><span>${esc(t('view'))}</span><i aria-hidden="true">›</i></button></li>`).join('')}</ul>` : ''}</main>`;
  }
  const lookup = () => `<main class="wrap"><h1>${esc(t('title'))}</h1><form id="find" class="f" data-f="ref"><label for="ref">${esc(t('askRef'))}</label><input id="ref" autocomplete="off" autocapitalize="characters" required><p class="err" hidden>${esc(t('refNg'))}</p><button class="btn wide">${esc(t('find'))}</button></form></main>`;

  // ---- 入力部品 ----
  const opt = () => `<em>${esc(t('optional'))}</em>`;
  const inp = (k, o = {}) => `<div class="f ${o.half ? 'half' : ''}" data-f="${k}"><label for="${k}">${esc(t(k))}${o.req ? '' : opt()}</label><input id="${k}" data-k="${k}" type="${o.type || 'text'}" ${o.mode ? `inputmode="${o.mode}"` : ''} ${o.ac ? `autocomplete="${o.ac}"` : ''} ${o.cap ? 'autocapitalize="characters"' : ''} value="${esc(S.p[k])}"></div>`;
  const radio = (k, list, o = {}) => `<fieldset class="f" data-f="${k}"><legend>${esc(t(k))}${o.req ? '' : opt()}</legend><div class="chips">${list.map(([v, l]) => `<label><input type="radio" name="${k}" data-k="${k}" value="${v}" ${S.p[k] === v ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>`;
  const multi = k => `<fieldset class="f" data-f="${k}"><legend>${esc(t(k))}<em>${esc(t('multi'))}</em></legend><div class="chips">${Object.entries(OPT[k]).map(([v, l]) => `<label><input type="checkbox" data-multi="${k}" value="${v}" ${S.p[k].includes(v) ? 'checked' : ''}><span>${esc(pick(l))}</span></label>`).join('')}</div></fieldset>`;
  function birthField() {
    const [y, m, d] = (S.p.birth || '--').split('-'), Y = +Store.today().slice(0, 4), L = { hant: ['年', '月', '日'], hans: ['年', '月', '日'], ja: ['年', '月', '日'] }[I18N.lang];
    const sel = (i, a, v) => `<select data-birth="${i}" aria-label="${esc(t('birth'))} ${L[i]}"><option value="">${L[i]}</option>${a.map(n => { const s = String(n).padStart(i ? 2 : 4, '0'); return `<option value="${s}" ${s === v ? 'selected' : ''}>${n}${L[i]}</option>`; }).join('')}</select>`;
    const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    return `<fieldset class="f" data-f="birth"><legend>${esc(t('birth'))}</legend><div class="birth">${sel(0, seq(91, i => Y - 5 - i), y)}${sel(1, seq(12, i => i + 1), m)}${sel(2, seq(31, i => i + 1), d)}</div><div id="agebox">${ageNote()}</div></fieldset>`;
  }
  function ageNote() {
    if (age() === null) return '';
    const a = ass(), head = `<b>${esc(t('ageNow', { a: age() }))}</b>`;
    if (!a.ok) return `<p class="agenote ng" role="alert">${head}<span>${esc(ngText(a.reason))}${esc(t('ngContact'))}</span></p>`;
    const notes = [minor() && 'minorNote', senior() && 'seniorNote', a.certByAge && 'certAgeNote'].filter(Boolean);
    return `<p class="agenote ${notes.length ? 'on' : ''}">${head}${notes.map(k => `<span>${esc(t(k))}</span>`).join('')}</p>`;
  }

  function profile() {
    const has = S.p.org && S.p.org !== 'none', noFly = S.p.flight === 'none';
    return `${Api.ON && Api.env === 'live' ? '' : `<div class="sample try3"><p>${esc(t('sampleLead'))}</p><div>${[['adult', 'sAdult'], ['senior', 'sSenior'], ['minor', 'sMinor']].map(([k, l]) => `<button type="button" data-sample="${k}">${esc(t(l))}</button>`).join('')}</div></div>`}
      ${inp('name', { req: 1, ac: 'name' })}${inp('roma', { req: 1, cap: 1 })}${birthField()}
      ${radio('blood', [['A', 'A'], ['B', 'B'], ['O', 'O'], ['AB', 'AB'], ['?', t('unknown')]], { req: 1 })}
      <h2>${esc(t('contact'))}</h2><div class="row">${inp('postal', { half: 1, ac: 'postal-code' })}${inp('mobile', { req: 1, half: 1, type: 'tel', ac: 'tel' })}</div>${inp('address', { req: 1, ac: 'street-address' })}
      <div class="row">${inp('tel', { half: 1, type: 'tel' })}${inp('email', { half: 1, type: 'email', ac: 'email' })}</div>
      <div class="row">${inp('emName', { req: 1, half: 1 })}${inp('emTel', { req: 1, half: 1, type: 'tel' })}</div><div class="row">${inp('emRel', { req: 1, half: 1 })}</div>
      <h2>${esc(t('diving'))}</h2>${radio('health', [['good', t('good')], ['bad', t('bad')]], { req: 1 })}
      ${radio('org', [['none', t('none')], ['card', t('hasCard')]], { req: 1 })}
      <div id="cert" ${has ? '' : 'hidden'}><div class="f" data-f="lic"><p class="lbl">${esc(t('licPhoto'))}</p><p class="note">${esc(t('licLead'))}</p>
        <div><label class="drop ${S.lic ? 'has' : ''}">${S.lic ? `<img src="${S.lic}" alt="">` : ''}<span>${esc(t(S.lic ? 'licRetake' : 'licTake'))}</span><input type="file" accept="image/*" id="licFile"></label></div></div>
        ${radio('level', ['OW', 'AOW', 'RES', 'DM'].map(x => [x, x]))}${inp('lastDive', { type: 'month' })}</div>
      <div class="f" data-f="flight"><label for="flight">${esc(t('flight'))}</label><p class="note">${esc(t('flightNote')).replace(/\n/g, '<br>')}</p><input id="flight" data-k="flight" type="datetime-local" value="${noFly ? '' : esc(S.p.flight)}" ${noFly ? 'disabled' : ''}>
        <div><label class="check"><input type="checkbox" id="flightNone" ${noFly ? 'checked' : ''}><span>${esc(t('flightNone'))}</span></label></div></div>${multi('anx')}${multi('improve')}${multi('future')}
      <h2>${esc(t('shopTitle'))}</h2><div class="doc"><p>${esc(CONTENT.shopClause)}</p></div>
      <div data-f="shop"><label class="check"><input type="checkbox" id="shopAgree" ${S.signed.shop ? 'checked' : ''}><span>${esc(t('shopAgree'))}</span></label></div>`;
  }

  const yn = (attr, v, lock) => `<div class="yn">${[[true, t('yes')], [false, t('no')]].map(([x, l]) => `<button type="button" ${attr} data-v="${x ? 1 : 0}" aria-pressed="${v === x}" class="${x ? 'y' : ''}" ${lock ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`;
  const opened = () => CONTENT.medical.questions.map((x, i) => (S.q[i] && x.to ? x.to : '')).filter(Boolean);
  const left = () => S.q.filter(v => v === null).length + opened().reduce((n, k) => n + S.box[k].filter(v => v === null).length, 0);
  function health() {
    // 日本語を選んだときは日本語訳を大きく出し、公式の繁体字の原文を下に小さく添えます
    // 日本語は参考訳、简体は機械変換した簡体字で表示し、公式の繁体字の原文を小さく添えます
    const M = CONTENT.medical, ja = I18N.lang === 'ja', H = I18N.lang === 'hans' && M.hans, two = (j, o) => (ja || H ? `${esc(j)}<small>${esc(t('original'))}：${esc(o)}</small>` : esc(o));
    S.q[1] = senior(); // 2番（45歳）は生年月日から決まります
    const n = left(), rs = Store.reasons(S.q.map(Boolean), Object.fromEntries(Object.entries(S.box).map(([k, a]) => [k, a.map(Boolean)])), ass().certByAge);
    return `<p class="note">${esc(t('officialQ'))}</p><details class="intro"><summary>${esc(t('intro'))}</summary><p>${esc(ja ? M.ja.intro : H ? H.intro : M.intro)}</p></details><p><b>${esc(ja ? M.ja.women : H ? H.women : M.women)}</b></p>
      <ol class="qs">${M.questions.map((x, i) => `<li data-f="q${i}"><p>${two(H ? H.q[i] : x.jt, x.t)}</p>${yn(`data-q="${i}"`, S.q[i], i === 1)}${i === 1 ? `<p class="auto">${esc(t('autoAge', { a: age() }))}</p>` : ''}
        ${x.to && S.q[i] ? `<div class="box"><h3>${esc(ja ? M.boxes[x.to].jt : H ? H.boxes[x.to].t : M.boxes[x.to].t)}</h3><ul>${M.boxes[x.to].items.map((it, j) => `<li data-f="${x.to}${j}"><p>${two(H ? H.boxes[x.to].items[j] : it[2], it[0])}</p>${yn(`data-b="${x.to}" data-j="${j}"`, S.box[x.to][j])}</li>`).join('')}</ul></div>` : ''}</li>`).join('')}</ol>
      <div class="judge ${rs.length ? 'warn' : n ? '' : 'ok'}" role="status">${rs.length ? `<b>${esc(t('needDoctor'))}</b><span>${esc(t('needDoctorLead'))}</span>` : n ? esc(t('left', { n })) : `<b>${esc(t('okDoctor'))}</b>`}</div>${rs.length && n ? `<p class="note">${esc(t('left', { n }))}</p>` : ''}`;
  }

  const signStep = () => `<p>${esc(t('signLead'))}</p><div data-f="sig">${UI.padHtml('pad')}</div>`;
  function docStep(k) {
    const e = { q: S.q.map(Boolean), box: Object.fromEntries(Object.entries(S.box).map(([b, a]) => [b, a.map(Boolean)])) };
    return `<p class="note">${esc(t('official'))}</p><div class="doc">${k === 'medical' ? `<p><b>${esc(t('medSummary'))}</b></p>${UI.medAnswers(e.q, e.box, ass().certByAge)}` : ''}${UI.docBody(k, S.p, inst())}<p class="ver">${esc(CONTENT[k].version)}</p></div>
      <div class="signline ${S.signed[k] ? 'on' : ''}" data-f="sign-${k}"><span>${esc(t('signature'))}</span>${S.signed[k] ? `<img src="${S.sig}" alt="${esc(S.p.name)}"><em>${esc(t('signedAt', { t: UI.stamp(S.signed[k]) }))}</em>` : `<button type="button" class="btn sign" data-sign="${k}">${esc(t('agreeSign'))}</button>`}</div>`;
  }
  function guardian() {
    return `<p>${esc(t('gLead'))}</p><div class="two" data-f="g-mode">${[['here', t('gHere')], ['remote', t('gRemote')]].map(([v, l]) => `<button type="button" data-gmode="${v}" aria-pressed="${S.g.mode === v}">${esc(l)}</button>`).join('')}</div>
      ${S.g.mode === 'remote' ? `<p class="sample">${esc(t('gRemoteLead'))}</p>` : ''}${S.g.mode === 'here' ? UI.guardianForm(S.p, { q: S.q.map(Boolean), box: S.box }, S.g, inst()) : ''}`;
  }
  function review() {
    const rs = Store.reasons(S.q.map(Boolean), S.box, ass().certByAge), rows = [[t('name'), `${S.p.name}　${S.p.roma}`], [t('birth'), `${S.p.birth.replace(/-/g, '/')}（${t('ageNow', { a: age() })}）`], [t('mobile'), S.p.mobile], [t('emergency'), `${S.p.emName}（${S.p.emRel}）　${S.p.emTel}`], [t('sHealth'), t(rs.length ? 'needDoctor' : 'okDoctor')]];
    if (minor()) rows.push([t('sGuardian'), S.g.mode === 'here' ? `${S.g.name}（${S.g.rel}）` : t('gRemote')]);
    return `<p>${esc(t('reviewLead'))}</p><dl class="sum">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <h2>${esc(t('signedDocs'))}</h2><ul class="signed"><li>${esc(t('shopTitle'))}<em>${UI.stamp(S.signed.shop)}</em></li>${['medical', 'safety', 'liability'].filter(k => S.signed[k]).map(k => `<li>${esc(CONTENT[k].title)}<em>${UI.stamp(S.signed[k])}</em></li>`).join('')}</ul>`;
  }

  // ---- 送信後 ----
  const linkG = m => (Api.ON ? m.guardianUrl || '' : UI.personalUrl('guardian.html', S.b, m));
  const linkC = m => (Api.ON ? m.certUrl || '' : UI.personalUrl('certificate.html', S.b, m));
  function done() {
    const m = S.m, c = Store.check(m, S.b), e = m.entry;
    const wait = c.todo.includes('guardian'), cert = c.cert;
    return `<main class="wrap"><div class="donehead"><span class="stamp" aria-hidden="true">✓</span><h1>${esc(t('doneTitle'))}</h1><p>${esc(t('doneLead', { name: e.p.name }))}</p></div>
      ${wait ? `<section class="todo"><h2>${esc(t('nextG'))}</h2><p>${esc(t('nextGLead'))}</p><button type="button" class="btn wide" data-act="copyG">${esc(t('copyG'))}</button><a class="btn line wide" href="${esc(linkG(m))}">${esc(t('openGuardian'))}</a></section>` : ''}
      ${cert === 'waiting' ? `<section class="todo"><h2>${esc(t('nextC'))}</h2><p>${esc(t('nextCLead'))}</p><p class="note">${esc(t('cRule'))}</p>${UI.medAnswers(e.q, e.box, c.reasons.some(x => x.code === '年齢'))}<a class="btn wide" href="assets/cert-sample-full.jpg?v=1223" target="_blank" rel="noopener">${esc(t('medPdf'))}</a><button type="button" class="btn line wide" data-act="copyC">${esc(t('copyC'))}</button><a class="btn line wide" href="${esc(linkC(m))}">${esc(t('openCert'))}</a></section>` : ''}
      ${cert === 'received' ? `<p class="sample">${esc(t('cDone'))}</p>` : cert === 'ok' ? `<p class="sample">${esc(t('cOk'))}</p>` : cert === 'ng' ? `<p class="sample">${esc(t('cNg'))}</p>` : ''}
      <button type="button" class="btn line wide" data-act="pdf">${esc(t('pdf'))}</button><button type="button" class="link center" data-act="top">${esc(t('backRoster'))}</button></main>`;
  }

  function form() {
    const st = steps(); S.step = Math.min(S.step, st.length - 1);
    const k = st[S.step], body = { profile, health, sign: signStep, guardian, review }[k];
    return `<div class="steps"><div><b>${esc(stepName(k))}</b><span>${S.step + 1}／${st.length}</span></div><progress max="${st.length}" value="${S.step + 1}"></progress></div>
      <main class="wrap form">${body ? body() : docStep(k)}</main>
      <nav class="foot"><button type="button" class="btn line" data-act="back">${esc(t('back'))}</button><button type="button" class="btn" data-act="next" ${busy ? 'disabled' : ''}>${esc(t(busy ? 'sending' : k === 'review' ? 'submit' : 'next'))}</button></nav>`;
  }

  let pads = {};
  function render(keep) {
    const y = scrollY, old = $('#toast'); if (old) old.classList.remove('on');
    document.title = `${t('title')}｜${CONTENT.shopName}`;
    app.innerHTML = UI.header() + (state !== 'ok' ? message() : !S.b ? lookup() : S.view === 'top' ? top() : S.view === 'done' ? done() : form());
    pads = {};
    if ($('#pad')) pads.pad = UI.pad($('#pad'), S.sig, v => { if (v !== S.sig) ['medical', 'safety', 'liability'].forEach(k => delete S.signed[k]); S.sig = v; saveDraft(); });
    if ($('#gpad')) pads.gpad = UI.pad($('#gpad'), S.g.sig, v => { S.g.sig = v; saveDraft(); });
    scrollTo(0, keep ? y : 0);
  }

  function errors(k) {
    const bad = [];
    if (k === 'profile') {
      ['name', 'roma', 'address', 'mobile', 'emName', 'emTel', 'emRel', 'flight'].forEach(f => { if (!(S.p[f] || '').trim()) bad.push(f); });
      const d = S.p.birth.split('-').map(Number), x = new Date(Date.UTC(d[0], d[1] - 1, d[2]));
      if (age() === null || x.getUTCDate() !== d[2] || !ass().ok) bad.push('birth');
      ['blood', 'health', 'org'].forEach(f => { if (!S.p[f]) bad.push(f); });
      if (S.p.org === 'card' && !S.lic) bad.push('lic');
      if (!S.signed.shop) bad.push('shop');
    }
    if (k === 'health') { S.q.forEach((v, i) => { if (v === null) bad.push('q' + i); }); opened().forEach(b => S.box[b].forEach((v, j) => { if (v === null) bad.push(b + j); })); }
    if (k === 'sign' && !S.sig) bad.push('sig');
    if (CONTENT[k] && CONTENT[k].title && !S.signed[k]) bad.push('sign-' + k);
    if (k === 'guardian') { if (!S.g.mode) bad.push('g-mode'); else if (S.g.mode === 'here') bad.push(...UI.guardianErrors(S.g)); }
    return bad;
  }
  // サーバーへの提出：PDF をこの端末で作り、回答・署名と一緒に送ります。判定はサーバーでもやり直します
  async function submitServer() {
    if (busy) return;
    const at = UI.now(), box = Object.fromEntries(Object.entries(S.box).map(([k, a]) => [k, a.map(Boolean)])), q = S.q.map(Boolean);
    const p = Object.assign({}, S.p, { name: S.p.name.trim() });
    const g = minor() ? { mode: S.g.mode, name: S.g.name, rel: S.g.rel, sig: S.g.mode === 'here' ? S.g.sig : '', signedAt: S.g.mode === 'here' ? at : null } : null;
    const entry = { p, q, box, sig: S.sig, lic: p.org === 'card' ? S.lic : '', lang: I18N.lang, submittedAt: at, signed: S.signed, guardian: g,
      cert: Rules.assess({ birth: p.birth, date: S.b.date, course: S.b.course, q, box }).doctor ? { status: 'waiting' } : null };
    busy = true; render(true);
    try {
      const pdf = await Pdf.all({ id: 'new', entry }, S.b, inst()), med = entry.cert ? await Pdf.medical({ id: 'new', entry }, S.b, inst()) : null;
      const r = await Api.post('submit.php?k=' + K, { lang: I18N.lang, profile: p, medical: { q, box }, agreed: S.signed, sig: S.sig, license: entry.lic,
        guardian: g && { mode: g.mode, name: g.name, rel: g.rel, read: S.g.read, sig: g.sig }, submittedAt: at }, pdf, med);
      const m = { id: 'p' + r.participant, owner: r.owner, guardianUrl: r.guardianUrl || '', certUrl: r.certUrl || '', entry };
      Api.addOwn(K, m);
      try { localStorage.removeItem(draftKey()); } catch (e) { /* 下書きなし */ }
      S.b.submitted = r.submitted; S.b.members.forEach((x, i) => { x.entry = i < r.submitted ? { placeholder: true } : null; });
      busy = false; open(m); leaveForm();
    } catch (e) {
      busy = false; render(true);
      UI.toast(e.code === 'full' ? t('fullNg') : e.code === 'not_eligible' ? ngText(e.data.reason) : e.code === 'closed' ? t('closed') : e.code === 'cancelled' ? t('cancelled') : e.code === 'network' ? t('netErr') : t('sendErr'));
    }
  }
  function submit() {
    if (Api.ON) return submitServer();
    db = Store.load(); S.b = Store.booking(db, S.b.ref);
    const at = UI.now(), box = Object.fromEntries(Object.entries(S.box).map(([k, a]) => [k, a.map(Boolean)])), q = S.q.map(Boolean);
    // 同じ方（氏名と生年月日が同じ）の再提出は、人数が増えないよう前の内容と入れ替えます
    let m = S.b.members.find(x => x.entry && x.entry.p.name === S.p.name.trim() && x.entry.p.birth === S.p.birth) || S.b.members.find(x => !x.entry);
    if (!m) return UI.toast(t('full'));
    S.p.name = S.p.name.trim();
    m.entry = { p: S.p, q, box, sig: S.sig, lic: S.p.org === 'card' ? S.lic : '', lang: I18N.lang, submittedAt: at, signed: S.signed,
      guardian: minor() ? { mode: S.g.mode, name: S.g.name, rel: S.g.rel, sig: S.g.sig, signedAt: S.g.mode === 'here' ? at : null } : null,
      cert: Rules.assess({ birth: S.p.birth, date: S.b.date, course: S.b.course, q, box }).doctor ? { status: 'waiting' } : null };
    Store.save(db); addMine(m.id);
    try { localStorage.removeItem(draftKey()); } catch (e) { /* 下書きなし */ }
    open(m);
  }

  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    const d = el.dataset;
    if (d.lang) { I18N.set(d.lang); render(true); }
    else if (busy) return;
    else if (d.sample) { fresh(Store.samples()[d.sample]); saveDraft(); render(); }
    else if (d.open) open(Api.ON ? Api.own(K).find(x => x.id === d.open) : Store.member(S.b, d.open));
    else if (d.act === 'reload') location.reload();
    else if (d.clear) pads[d.clear].clear();
    else if (d.q) { S.q[+d.q] = d.v === '1'; saveDraft(); render(true); }
    else if (d.b) { S.box[d.b][+d.j] = d.v === '1'; saveDraft(); render(true); }
    else if (d.sign) { if (!S.sig) { S.step = steps().indexOf('sign'); render(); UI.toast(t('errSign')); return; } S.signed[d.sign] = UI.now(); saveDraft(); render(true); }
    else if (d.gmode) { S.g.mode = d.gmode; if (d.gmode === 'here' && !S.g.name) { S.g.name = S.p.emName; S.g.rel = S.p.emRel; } saveDraft(); render(true); }
    else if (d.act === 'back') { if (S.step) { S.step--; saveDraft(); render(); } else { S.view = 'top'; render(); leaveForm(); } }
    else if (d.act === 'next') { const k = steps()[S.step], bad = errors(k); if (bad.length) return UI.showErrors(bad, k === 'sign' ? t('errSign') : bad[0].startsWith('sign-') ? t('errAgree') : k === 'profile' && age() !== null && !ass().ok ? ngText(ass().reason) : ''); if (k === 'review') submit(); else { S.step++; saveDraft(); render(); } }
    else if (d.act === 'start') start(false);
    else if (d.act === 'resume') start(true);
    else if (d.act === 'top') { S.view = 'top'; render(); }
    else if (d.act === 'share') UI.copy(Api.ON ? UI.url('join.html', { k: K }) : UI.url('join.html', { b: S.b.ref }));
    else if (d.act === 'copyG') UI.copy(linkG(S.m));
    else if (d.act === 'copyC') UI.copy(linkC(S.m));
    else if (d.act === 'pdf') UI.openPdf(el, () => Pdf.all(S.m, S.b, inst()), Api.ON && S.m.owner && Api.pdfUrl('o', S.m.owner));
  });
  app.addEventListener('input', ev => {
    const el = ev.target, d = el.dataset;
    const f = el.closest('.bad'); if (f) f.classList.remove('bad');
    if (d.birth) { const v = $$('[data-birth]').map(x => x.value); S.p.birth = v.every(Boolean) ? v.join('-') : ''; $('#agebox').innerHTML = ageNote(); }
    else if (d.k) { S.p[d.k] = d.k === 'roma' ? el.value.toUpperCase() : el.value; if (d.k === 'org') $('#cert').hidden = el.value !== 'card'; }
    else if (d.multi) { S.p[d.multi] = $$(`[data-multi="${d.multi}"]`).filter(x => x.checked).map(x => x.value); }
    else if (el.id === 'flightNone') { S.p.flight = el.checked ? 'none' : ''; const f = $('#flight'); f.disabled = el.checked; f.value = ''; }
    else if (el.id === 'shopAgree') { if (el.checked) S.signed.shop = UI.now(); else delete S.signed.shop; }
    else if (el.id === 'g-name') S.g.name = el.value; else if (el.id === 'g-rel') S.g.rel = el.value;
    else if (d.gread) S.g.read[d.gread] = el.checked;
    saveDraft();
  });
  // ライセンスカードの写真：縮めてから保存します
  app.addEventListener('change', async ev => {
    if (ev.target.id !== 'licFile' || !ev.target.files[0]) return;
    try { S.lic = await UI.shrinkImage(ev.target.files[0], 1600, 0.82); saveDraft(); render(true); } catch (e) { UI.toast(t('licBad')); }
  });
  app.addEventListener('submit', ev => {
    ev.preventDefault();
    if (ev.target.id === 'find') { const b = Store.booking(db, $('#ref').value); if (!b) { $('.err').hidden = false; return; } S.b = b; history.replaceState(null, '', '?b=' + encodeURIComponent(b.ref)); render(); return; }
  });

  // 入口のページからは、見本を入れた状態で開きます
  function begin() {
    const sm = Store.samples()[qs.get('s')];
    if (I18N.LANGS.includes(qs.get('lang'))) I18N.set(qs.get('lang'));
    if (S.b && sm && !(Api.ON && Api.env === 'live')) { fresh(sm); S.view = 'form'; }
    render();
  }
  async function boot() {
    render();
    try {
      const d = await Api.get('booking.php?k=' + K);
      Api.env = d.env; S.inst = d.instructors; S.b = Api.booking(d); state = d.status === 'active' ? 'ok' : d.status;
    } catch (e) { state = e.status === 404 ? 'notfound' : 'error'; }
    begin();
  }
  if (Api.ON) boot(); else begin();
})();
