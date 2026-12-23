// 画面共通の部品：言語切り替え、署名欄、書類の表示、リンク、PDFを開く処理
(() => {
  const { t } = I18N;
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];

  const WD = [['日', '一', '二', '三', '四', '五', '六'], ['日', '一', '二', '三', '四', '五', '六'], ['日', '月', '火', '水', '木', '金', '土']];
  const wday = (d, l) => WD[l][new Date(d + 'T12:00:00Z').getUTCDay()];
  const md = (d, l = 2) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}（${wday(d, l)}）`;
  const day = d => md(d, I18N.LANGS.indexOf(I18N.lang));
  const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(' ', 'T') + '+09:00';
  const stamp = iso => { if (!iso) return ''; const s = new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }); return `${+s.slice(5, 7)}/${+s.slice(8, 10)} ${s.slice(11, 16)}`; };

  const FLAG = '<svg class="flag" viewBox="0 0 36 28" aria-hidden="true"><rect width="36" height="28" rx="2" fill="#d3202f"/><path d="M0 0h9l27 20v8h-9L0 8z" fill="#fff"/></svg>';
  const LANG_LABEL = { hant: '繁體', hans: '简体', ja: '日本語' };
  function header() {
    const server = window.Api && Api.ON;
    const bar = server ? (Api.env === 'test' ? t('testBar') : '') : t('demo');
    const name = `${FLAG}<span>${I18N.lang === 'hans' ? '黑潮潜水' : I18N.lang === 'ja' ? '黒潮潜水' : '黑潮潛水'}</span>`;
    // サーバーにつないだ画面では、デモの入口（index.html）へは飛ばさない
    return `${bar ? `<div class="demobar">${esc(bar)}</div>` : ''}
      <header class="top">${server ? `<span class="brand">${name}</span>` : `<a class="brand" href="index.html">${name}</a>`}
      <div class="langs" role="group" aria-label="Language">${I18N.LANGS.map(l => `<button type="button" data-lang="${l}" aria-pressed="${l === I18N.lang}">${LANG_LABEL[l]}</button>`).join('')}</div></header>`;
  }

  let toastTimer;
  function toast(msg) {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), Math.max(2200, msg.length * 110));
  }
  // コピーできなかったとき（LINE・WeChat の中のブラウザなど）は、文面を表示して長押しでコピーしてもらう
  async function copy(text, done) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const a = document.createElement('textarea'); a.value = text; a.className = 'offscreen'; a.setAttribute('readonly', ''); document.body.append(a); a.select(); a.setSelectionRange(0, text.length);
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } a.remove();
    }
    if (ok) return toast(done || t('copied'));
    let box = $('#copybox');
    if (!box) { box = document.createElement('div'); box.id = 'copybox'; box.setAttribute('role', 'dialog'); document.body.append(box); }
    box.innerHTML = `<div><p>${esc(t('copyManual'))}</p><textarea readonly rows="6"></textarea><button type="button" class="btn wide">${esc(t('closeBox'))}</button></div>`;
    $('textarea', box).value = text;
    $('button', box).onclick = () => box.remove();
    $('textarea', box).focus(); $('textarea', box).select();
  }

  const url = (page, params, hash) => { const u = new URL(page, location.href); u.search = new URLSearchParams(params).toString(); u.hash = hash || ''; return u.href; };
  // 保護者用リンクは別のスマホで開かれるため、表示に必要な分だけをリンクに含めます（試作版のみ）
  const pack = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unpack = s => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch (e) { return null; } };
  const personalUrl = (page, b, m) => url(page, { b: b.ref, m: m.id }, pack({ ref: b.ref, date: b.date, time: b.time, course: b.course, name: m.entry.p.name, roma: m.entry.p.roma, birth: m.entry.p.birth, q: m.entry.q, box: m.entry.box, g: m.entry.guardian && { mode: m.entry.guardian.mode, name: m.entry.guardian.name, rel: m.entry.guardian.rel } }));
  // リンクの参加者を探します。この端末にデータが無ければリンクの内容から組み立てます
  function resolve(db) {
    const q = new URLSearchParams(location.search);
    const b = Store.booking(db, q.get('b')), m = Store.member(b, q.get('m'));
    if (m && m.entry) return { b, m, local: true };
    const d = unpack(location.hash.slice(1));
    if (!d || !d.name || !Array.isArray(d.q) || !d.box) return null;
    const p = Object.assign(Store.blankProfile(), { name: String(d.name), roma: String(d.roma || ''), birth: String(d.birth || '') });
    const m2 = { id: 'x', name: p.name, entry: { p, q: d.q.map(Boolean), box: Object.assign(Store.blankBoxes(false), d.box), sig: '', signed: {}, guardian: d.g || null, cert: null } };
    return { b: { ref: String(d.ref), date: String(d.date), time: String(d.time), course: Store.COURSES[d.course] ? d.course : 'trial', members: [m2] }, m: m2, local: false };
  }

  // ---- 書類の本文 ----
  function docBody(kind, p, inst) {
    const blank = v => `<span class="blank">${esc(v)}</span>`;
    const fill = s => esc(s).replace(/\{name\}/g, blank(`${p.name} ${p.roma}`.trim())).replace(/\{shop\}/g, blank(CONTENT.shopName)).replace(/\{inst\}/g, blank(inst));
    if (kind === 'medical') return `<p>${esc(CONTENT.medical.statement)}</p>`;
    return CONTENT[kind].body.map(x => typeof x === 'string' ? `<p>${fill(x)}</p>` : x.h ? `<h3>${esc(x.h)}</h3>` : x.b ? `<p><b>${esc(x.b)}</b></p>` : `<ol>${x.ol.map(i => `<li>${esc(i)}</li>`).join('')}</ol>`).join('');
  }
  // byAge：51〜59歳で、年齢だけで診断書が必要なとき
  function medAnswers(q, box, byAge) {
    const rs = Store.reasons(q, box, byAge);
    return rs.length ? `<ul class="reasons">${rs.map(r => `<li><b>${r.code}</b> ${esc(I18N.lang === 'ja' ? r.ja : I18N.lang === 'hans' && r.st ? r.st : r.t)}</li>`).join('')}</ul>` : `<p>${esc(t('allNo'))}</p>`;
  }

  // ---- 署名欄 ----
  const padHtml = id => `<div class="pad"><canvas id="${id}" aria-label="${esc(t('signHere'))}"></canvas><span class="pad-hint">${esc(t('signHere'))}</span></div><button type="button" class="link" data-clear="${id}">${esc(t('clear'))}</button>`;
  function pad(canvas, initial, onChange) {
    const box = canvas.parentElement, ctx = canvas.getContext('2d');
    let pts = [], line = null, img = null, shown = initial || '';
    const draw = () => {
      const r = canvas.getBoundingClientRect(), k = window.devicePixelRatio || 1;
      if (!r.width) return;
      canvas.width = r.width * k; canvas.height = r.height * k; ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = 2.8; ctx.strokeStyle = '#0d1840';
      if (img && !pts.length) { const s = Math.min((r.width - 40) / img.width, (r.height - 30) / img.height, 1); ctx.drawImage(img, (r.width - img.width * s) / 2, (r.height - img.height * s) / 2, img.width * s, img.height * s); }
      pts.forEach(l => { ctx.beginPath(); ctx.moveTo(l[0][0], l[0][1]); l.forEach(p => ctx.lineTo(p[0] + 0.01, p[1])); ctx.stroke(); });
      box.classList.toggle('signed', !!(pts.length || img));
    };
    // 書いた部分だけを切り出した透明PNG
    const png = () => {
      const all = pts.flat(); if (all.length < 8) return '';
      const xs = all.map(p => p[0]), ys = all.map(p => p[1]), x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4, w = Math.max(...xs) + 4 - x0, h = Math.max(...ys) + 4 - y0;
      if (w < 30) return '';
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w * 2; c.height = h * 2; g.scale(2, 2); g.translate(-x0, -y0);
      g.lineCap = g.lineJoin = 'round'; g.lineWidth = 2.8; g.strokeStyle = '#0d1840';
      pts.forEach(l => { g.beginPath(); g.moveTo(l[0][0], l[0][1]); l.forEach(p => g.lineTo(p[0] + 0.01, p[1])); g.stroke(); });
      return c.toDataURL('image/png');
    };
    const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', e => { clearTimeout(small); e.preventDefault(); const f = canvas.closest('.bad'); if (f) f.classList.remove('bad'); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* 古い端末 */ } if (img) img = null; line = [at(e)]; pts.push(line); draw(); });
    canvas.addEventListener('pointermove', e => { if (line) { e.preventDefault(); line.push(at(e)); draw(); } });
    // 書き終わって少し待っても小さすぎるときだけ案内する（1画目で出さない）
    let small = 0;
    const end = () => { if (line) { line = null; shown = png(); onChange(shown); clearTimeout(small); if (!shown && pts.length) small = setTimeout(() => { if (!shown && pts.length && !line) toast(t('signSmall')); }, 1800); } };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    new ResizeObserver(draw).observe(box);
    if (shown) { const i = new Image(); i.onload = () => { img = i; draw(); }; i.src = shown; }
    draw();
    return { clear() { pts = []; img = null; shown = ''; draw(); onChange(''); } };
  }

  // ---- 保護者の確認と署名（本人の画面と、保護者専用リンクの両方で使います） ----
  const G_DOCS = ['medical', 'safety', 'liability'];
  function guardianForm(p, e, g, inst) {
    return `<div class="f" data-f="g-name"><label for="g-name">${esc(t('gName'))}</label><input id="g-name" autocomplete="name" value="${esc(g.name)}"></div>
      <div class="f" data-f="g-rel"><label for="g-rel">${esc(t('gRel'))}</label><input id="g-rel" value="${esc(g.rel)}"></div>
      <h2>${esc(t('gDocs'))}</h2><p class="note">${esc(t('official'))}</p>
      ${G_DOCS.map(k => `<div class="gdoc" data-f="g-${k}"><details><summary>${esc(CONTENT[k].title)}</summary><div class="doc">${k === 'medical' ? `<p><b>${esc(t('medSummary'))}</b></p>${medAnswers(e.q, e.box)}` : ''}${docBody(k, p, inst)}<p class="ver">${esc(CONTENT[k].version)}</p></div></details>
        <label class="check"><input type="checkbox" data-gread="${k}" ${g.read && g.read[k] ? 'checked' : ''}><span>${esc(t('gRead'))}</span></label></div>`).join('')}
      <h2>${esc(t('sGuardian'))}</h2><div class="f" data-f="g-sig">${padHtml('gpad')}</div>`;
  }
  const guardianErrors = g => [...(g.name.trim() ? [] : ['g-name']), ...(g.rel.trim() ? [] : ['g-rel']), ...G_DOCS.filter(k => !g.read || !g.read[k]).map(k => 'g-' + k), ...(g.sig ? [] : ['g-sig'])];
  function showErrors(keys, msg) {
    $$('.bad').forEach(x => x.classList.remove('bad'));
    const els = keys.map(k => $(`[data-f="${k}"]`)).filter(Boolean);
    els.forEach(x => x.classList.add('bad'));
    if (els[0]) els[0].scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    toast(msg || t('err'));
  }

  // PDFを作って開きます。別タブが開けないブラウザでは、ボタンをリンクに置き換えます
  // url があるとき（サーバーに保存済み）は、そのPDFを普通のリンクとして開きます。
  // LINE などのアプリ内ブラウザは、端末で作ったPDF（blob:）を開けないことがあるためです
  async function openPdf(btn, make, url) {
    if (url) { const w = window.open(url, '_blank'); if (!w) location.href = url; return; }
    const label = btn.textContent, w = window.open('', '_blank');
    btn.disabled = true; btn.textContent = t('making');
    try {
      const href = URL.createObjectURL(new Blob([await make()], { type: 'application/pdf' }));
      if (w) w.location.href = href;
      else { const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.className = btn.className; a.textContent = label; btn.replaceWith(a); }
    } catch (e) { if (w) w.close(); console.error(e); toast(t('pdfErr')); }
    btn.disabled = false; btn.textContent = label;
  }

  // 写真を縮めて JPEG の dataURL にします（スマホの写真は大きいため）
  function shrinkImage(file, max = 1600, q = 0.82) {
    return new Promise((ok, ng) => {
      const u = URL.createObjectURL(file), i = new Image();
      i.onload = () => { const s = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * s); c.height = Math.round(i.height * s); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', q)); };
      i.onerror = () => { URL.revokeObjectURL(u); ng(new Error('image')); };
      i.src = u;
    });
  }

  function qr(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }

  // メニューの表示名。サーバーの予約はサーバーが決めた名前（Rezio はオプション名、手入力は商品名）を出します
  const menu = b => b.menu || I18N.pick(Store.COURSES[b.course] || Store.COURSES.trial);

  window.UI = { menu, esc, $, $$, md, day, now, stamp, FLAG, header, toast, copy, url, personalUrl, resolve, docBody, medAnswers, padHtml, pad, guardianForm, guardianErrors, showErrors, openPdf, shrinkImage, qr };
})();
