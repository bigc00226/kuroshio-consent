// 保護者専用リンクの画面
// サーバーを使うとき（URL に g の鍵があるとき）は、お子さまの記入内容をサーバーから読み込み、署名をサーバーに送ります。
(() => {
  const { esc, $ } = UI, { t } = I18N;
  I18N.init();
  const app = $('#app'), G_KEY = Api.key('g');
  let db = Api.ON ? null : Store.load(), r = Api.ON ? null : UI.resolve(db), inst = Api.ON ? '' : db.settings.instructors;
  let state = Api.ON ? 'loading' : 'ok', busy = false, expired = false;
  let e = r && r.m.entry, G = (e && e.guardian) || {};
  const g = { name: G.name || '', rel: G.rel || '', sig: '', read: {} };
  let done = !!G.signedAt, pad;

  function render() {
    document.title = `${t('sGuardian')}｜${CONTENT.shopName}`;
    if (state !== 'ok') {
      app.innerHTML = UI.header() + `<main class="wrap form"><h1>${esc(t('sGuardian'))}</h1><p class="${state === 'loading' ? 'note' : 'sample'}">${esc(t({ loading: 'loading', notfound: 'notFound', error: 'netErr' }[state]))}</p></main>`;
      return;
    }
    const head = r && `<dl class="sum"><div><dt>${esc(t('gFor'))}</dt><dd>${esc(e.p.name)}　${esc(e.p.roma)}</dd></div><div><dt>${esc(UI.menu(r.b))}</dt><dd>${UI.day(r.b.date)} ${esc(r.b.time)}</dd></div></dl>`;
    const canPdf = r && (r.local || Api.ON);
    app.innerHTML = UI.header() + `<main class="wrap form">${!r || !e.guardian ? `<h1>${esc(t('sGuardian'))}</h1><p>${esc(t('notFound'))}</p>`
      : done ? `<div class="donehead"><span class="stamp" aria-hidden="true">✓</span><h1>${esc(t('gDone'))}</h1><p>${esc(t('gDoneLead', { name: e.p.name }))}</p></div>${canPdf ? `<button type="button" class="btn line wide" data-act="pdf">${esc(t('pdf'))}</button>` : `<p class="sample">${esc(t('otherPhone'))}</p>`}`
        : expired ? `<h1>${esc(t('sGuardian'))}</h1>${head}<p class="sample">${esc(t('expired'))}</p>`
          : `<h1>${esc(t('sGuardian'))}</h1><p>${esc(t('gLead'))}</p>${head}${UI.guardianForm(e.p, e, g, inst)}<button type="button" class="btn wide" data-act="send" ${busy ? 'disabled' : ''}>${esc(t(busy ? 'sending' : 'gSubmit'))}</button>`}</main>`;
    if ($('#gpad')) pad = UI.pad($('#gpad'), g.sig, v => { g.sig = v; });
  }
  app.addEventListener('input', ev => {
    const el = ev.target, f = el.closest('.bad'); if (f) f.classList.remove('bad');
    if (el.id === 'g-name') g.name = el.value; else if (el.id === 'g-rel') g.rel = el.value; else if (el.dataset.gread) g.read[el.dataset.gread] = el.checked;
  });

  async function sendServer() {
    busy = true; render();
    const signedAt = UI.now(), saved = Object.assign({}, e.guardian);
    Object.assign(e.guardian, { name: g.name.trim(), rel: g.rel.trim(), sig: g.sig, signedAt });
    try {
      // 保護者の署名が入った新しいPDF。診断書が必要な方は、医師に見せる体調申告書も作り直します
      const pdf = await Pdf.all(r.m, r.b, inst), med = e.cert ? await Pdf.medical(r.m, r.b, inst) : null;
      const res = await Api.post('guardian.php?g=' + G_KEY, { name: g.name.trim(), rel: g.rel.trim(), read: g.read, sig: g.sig }, pdf, med);
      e.guardian.signedAt = res.signedAt || signedAt;
      busy = false; done = true; render(); scrollTo(0, 0);
    } catch (x) {
      Object.assign(e.guardian, saved);
      busy = false;
      if (x.code === 'already') { done = true; render(); return; }
      if (x.code === 'expired') expired = true;
      render();
      UI.toast(x.code === 'network' ? t('netErr') : x.code === 'expired' ? t('expired') : t('sendErr'));
    }
  }

  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    if (el.dataset.lang) { I18N.set(el.dataset.lang); render(); }
    else if (busy) return;
    else if (el.dataset.clear) pad.clear();
    else if (el.dataset.act === 'pdf') UI.openPdf(el, () => Pdf.all(r.m, r.b, inst), Api.ON && done && Api.pdfUrl('g', G_KEY));
    else if (el.dataset.act === 'send') {
      const bad = UI.guardianErrors(g); if (bad.length) return UI.showErrors(bad, bad[0] === 'g-sig' ? t('errSign') : '');
      if (Api.ON) return sendServer();
      Object.assign(e.guardian, { name: g.name, rel: g.rel, sig: g.sig, signedAt: UI.now() });
      if (r.local) Store.save(db);
      done = true; render(); scrollTo(0, 0);
    }
  });

  async function boot() {
    render();
    try {
      const d = await Api.get('guardian.php?g=' + G_KEY);
      inst = d.instructors; expired = !!d.expired;
      r = { b: Object.assign({ members: [] }, d.booking), m: { id: 'g', entry: d.entry }, local: false };
      e = d.entry; G = e.guardian || {};
      g.name = G.name || ''; g.rel = G.rel || '';
      done = d.guardianStatus === 'signed';
      state = 'ok';
    } catch (x) { state = x.status === 404 ? 'notfound' : 'error'; }
    render();
  }
  if (Api.ON) boot(); else render();
})();
