// 保護者専用リンクの画面
(() => {
  const { esc, $ } = UI, { t, pick } = I18N;
  I18N.init();
  const app = $('#app'), db = Store.load(), r = UI.resolve(db);
  const e = r && r.m.entry, G = (e && e.guardian) || {};
  const g = { name: G.name || '', rel: G.rel || '', sig: '', read: {} };
  let done = !!G.signedAt, pad;

  function render() {
    document.title = `${t('sGuardian')}｜${CONTENT.shopName}`;
    const head = r && `<dl class="sum"><div><dt>${esc(t('gFor'))}</dt><dd>${esc(e.p.name)}　${esc(e.p.roma)}</dd></div><div><dt>${esc(pick(Store.COURSES[r.b.course]))}</dt><dd>${UI.day(r.b.date)} ${esc(r.b.time)}</dd></div></dl>`;
    app.innerHTML = UI.header() + `<main class="wrap form">${!r || !e.guardian ? `<h1>${esc(t('sGuardian'))}</h1><p>${esc(t('notFound'))}</p>`
      : done ? `<div class="donehead"><span class="stamp" aria-hidden="true">✓</span><h1>${esc(t('gDone'))}</h1><p>${esc(t('gDoneLead', { name: e.p.name }))}</p></div>${r.local ? `<button type="button" class="btn line wide" data-act="pdf">${esc(t('pdf'))}</button>` : `<p class="sample">${esc(t('otherPhone'))}</p>`}`
        : `<h1>${esc(t('sGuardian'))}</h1><p>${esc(t('gLead'))}</p>${head}${UI.guardianForm(e.p, e, g, db.settings.instructors)}<button type="button" class="btn wide" data-act="send">${esc(t('gSubmit'))}</button>`}</main>`;
    if ($('#gpad')) pad = UI.pad($('#gpad'), g.sig, v => { g.sig = v; });
  }
  app.addEventListener('input', ev => {
    const el = ev.target, f = el.closest('.bad'); if (f) f.classList.remove('bad');
    if (el.id === 'g-name') g.name = el.value; else if (el.id === 'g-rel') g.rel = el.value; else if (el.dataset.gread) g.read[el.dataset.gread] = el.checked;
  });
  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    if (el.dataset.lang) { I18N.set(el.dataset.lang); render(); }
    else if (el.dataset.clear) pad.clear();
    else if (el.dataset.act === 'pdf') UI.openPdf(el, () => Pdf.all(r.m, r.b, db.settings.instructors));
    else if (el.dataset.act === 'send') {
      const bad = UI.guardianErrors(g); if (bad.length) return UI.showErrors(bad, bad[0] === 'g-sig' ? t('errSign') : '');
      Object.assign(e.guardian, { name: g.name, rel: g.rel, sig: g.sig, signedAt: UI.now() });
      if (r.local) Store.save(db);
      done = true; render(); scrollTo(0, 0);
    }
  });
  render();
})();
