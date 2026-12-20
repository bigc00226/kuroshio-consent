// 診断書をあとから送る画面
// サーバーを使うとき（URL に c の鍵があるとき）は、内容をサーバーから読み込み、写真をサーバーに送ります。
(() => {
  const { esc, $ } = UI, { t } = I18N;
  I18N.init();
  const app = $('#app'), C_KEY = Api.key('c');
  let db = Api.ON ? null : Store.load(), r = Api.ON ? null : UI.resolve(db), e = r && r.m.entry, inst = Api.ON ? '' : db.settings.instructors;
  let state = Api.ON ? 'loading' : 'ok', busy = false;
  let photo = '';

  function render() {
    document.title = `${t('cTitle')}｜${CONTENT.shopName}`;
    if (state !== 'ok') {
      app.innerHTML = UI.header() + `<main class="wrap form"><h1>${esc(t('cTitle'))}</h1><p class="${state === 'loading' ? 'note' : 'sample'}">${esc(t({ loading: 'loading', notfound: 'notFound', error: 'netErr' }[state]))}</p></main>`;
      return;
    }
    const c = r && Store.check(r.m, r.b), st = c && c.cert;
    const pdf = `<button type="button" class="btn line wide" data-act="medpdf">${esc(t('medPdf'))}</button>`;
    app.innerHTML = UI.header() + `<main class="wrap form"><h1>${esc(t('cTitle'))}</h1>${!r ? `<p>${esc(t('notFound'))}</p>`
      : `<dl class="sum"><div><dt>${esc(t('gFor'))}</dt><dd>${esc(e.p.name)}　${esc(e.p.roma)}</dd></div></dl>${!st ? `<p class="sample">${esc(t('cNone'))}</p>`
        : st === 'waiting' ? `<p>${esc(t('cLead'))}</p><p class="note">${esc(t('due', { d: UI.day(r.b.date) }))}</p><h2>${esc(t('medSummary'))}</h2>${UI.medAnswers(e.q, e.box, Rules.assess({ birth: e.p.birth, date: r.b.date, course: r.b.course }).certByAge)}${pdf}
          <h2>${esc(t('cRuleTitle'))}</h2><p>${esc(t('cRule'))}</p><figure class="cs"><img src="assets/cert-sample.jpg" alt="${esc(t('cRuleCap'))}"><figcaption>${esc(t('cRuleCap'))}</figcaption></figure>
          <label class="drop ${photo ? 'has' : ''}" data-f="photo">${photo ? `<img src="${photo}" alt="">` : ''}<span>${esc(t('cPick'))}</span><input type="file" accept="image/*" id="photo"></label>
          <button type="button" class="btn wide" data-act="send" ${photo && !busy ? '' : 'disabled'}>${esc(t(busy ? 'sending' : 'cSend'))}</button>`
          : `<p class="sample">${esc(t({ received: 'cDone', ok: 'cOk', ng: 'cNg' }[st]))}</p>${e.cert.photo ? `<img class="photo" src="${e.cert.photo}" alt="${esc(t('cTitle'))}">` : ''}${r.local || Api.ON ? '' : `<p class="note">${esc(t('otherPhone'))}</p>`}`}`}</main>`;
  }
  // 送りやすい大きさまで縮めます（文字が読める大きさは残します）
  function shrink(file) {
    const u = URL.createObjectURL(file), i = new Image(), max = Api.ON ? 2000 : 1100;
    i.onload = () => { const s = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * s; c.height = i.height * s; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); photo = c.toDataURL('image/jpeg', Api.ON ? 0.85 : 0.75); URL.revokeObjectURL(u); render(); };
    i.onerror = () => { URL.revokeObjectURL(u); UI.toast(t('badPhoto')); };
    i.src = u;
  }
  async function sendServer() {
    busy = true; render();
    try {
      const res = await Api.post('cert.php?c=' + C_KEY, { photo });
      e.cert = { status: res.certStatus || 'received', photo, receivedAt: UI.now() };
      busy = false; render(); scrollTo(0, 0);
    } catch (x) {
      busy = false; render();
      UI.toast(x.code === 'network' ? t('netErr') : x.code === 'expired' ? t('expired') : t('sendErr'));
    }
  }
  app.addEventListener('change', ev => { if (ev.target.id === 'photo' && ev.target.files[0]) shrink(ev.target.files[0]); });
  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    if (el.dataset.lang) { I18N.set(el.dataset.lang); render(); }
    else if (busy) return;
    else if (el.dataset.act === 'medpdf') UI.openPdf(el, () => Pdf.medical(r.m, r.b, inst), Api.ON && Api.pdfUrl('c', C_KEY, true));
    else if (el.dataset.act === 'send' && photo) {
      if (Api.ON) return sendServer();
      e.cert = { status: 'received', photo, receivedAt: UI.now() }; if (r.local) Store.save(db); render(); scrollTo(0, 0);
    }
  });

  async function boot() {
    render();
    try {
      const d = await Api.get('cert.php?c=' + C_KEY);
      inst = d.instructors;
      r = { b: Object.assign({ members: [] }, d.booking), m: { id: 'c', entry: d.entry }, local: false };
      e = d.entry; state = 'ok';
    } catch (x) { state = x.status === 404 ? 'notfound' : 'error'; }
    render();
  }
  if (Api.ON) boot(); else render();
})();
