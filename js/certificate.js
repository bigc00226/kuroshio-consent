// 診断書をあとから送る画面
(() => {
  const { esc, $ } = UI, { t } = I18N;
  I18N.init();
  const app = $('#app'), db = Store.load(), r = UI.resolve(db), e = r && r.m.entry;
  let photo = '';

  function render() {
    const c = r && Store.check(r.m, r.b), st = c && c.cert;
    document.title = `${t('cTitle')}｜${CONTENT.shopName}`;
    const pdf = `<button type="button" class="btn line wide" data-act="medpdf">${esc(t('medPdf'))}</button>`;
    app.innerHTML = UI.header() + `<main class="wrap form"><h1>${esc(t('cTitle'))}</h1>${!r ? `<p>${esc(t('notFound'))}</p>`
      : `<dl class="sum"><div><dt>${esc(t('gFor'))}</dt><dd>${esc(e.p.name)}　${esc(e.p.roma)}</dd></div></dl>${!st ? `<p class="sample">${esc(t('cNone'))}</p>`
        : st === 'waiting' ? `<p>${esc(t('cLead'))}</p><p class="note">${esc(t('due', { d: UI.day(r.b.date) }))}</p><h2>${esc(t('medSummary'))}</h2>${UI.medAnswers(e.q, e.box)}${pdf}
          <label class="drop ${photo ? 'has' : ''}" data-f="photo">${photo ? `<img src="${photo}" alt="">` : ''}<span>${esc(t('cPick'))}</span><input type="file" accept="image/*" id="photo"></label>
          <button type="button" class="btn wide" data-act="send" ${photo ? '' : 'disabled'}>${esc(t('cSend'))}</button>`
          : `<p class="sample">${esc(t({ received: 'cDone', ok: 'cOk', ng: 'cNg' }[st]))}</p>${e.cert.photo ? `<img class="photo" src="${e.cert.photo}" alt="${esc(t('cTitle'))}">` : ''}${r.local ? '' : `<p class="note">${esc(t('otherPhone'))}</p>`}`}`}</main>`;
  }
  // 端末に保存できる大きさまで縮めます
  function shrink(file) {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => { const s = Math.min(1, 1100 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * s; c.height = i.height * s; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); photo = c.toDataURL('image/jpeg', 0.75); URL.revokeObjectURL(u); render(); };
    i.onerror = () => { URL.revokeObjectURL(u); UI.toast(t('badPhoto')); };
    i.src = u;
  }
  app.addEventListener('change', ev => { if (ev.target.id === 'photo' && ev.target.files[0]) shrink(ev.target.files[0]); });
  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    if (el.dataset.lang) { I18N.set(el.dataset.lang); render(); }
    else if (el.dataset.act === 'medpdf') UI.openPdf(el, () => Pdf.medical(r.m, r.b, db.settings.instructors));
    else if (el.dataset.act === 'send' && photo) { e.cert = { status: 'received', photo, receivedAt: UI.now() }; if (r.local) Store.save(db); render(); scrollTo(0, 0); }
  });
  render();
})();
