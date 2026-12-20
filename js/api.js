// サーバー（Xserver の api/）とのやりとり。
// URL に k（予約）、g（保護者）、c（診断書）の鍵があるときだけサーバーを使い、
// それ以外（Vercel の確認用ページ）はこれまでどおり端末の中だけで動きます。
(() => {
  const qs = new URLSearchParams(location.search);
  const key = n => (/^[a-f0-9]{32}$/.test(qs.get(n) || '') ? qs.get(n) : '');
  const ON = !!(key('k') || key('g') || key('c'));

  async function call(path, opt) {
    let r;
    try { r = await fetch('api/' + path, Object.assign({ credentials: 'same-origin', cache: 'no-store' }, opt)); } catch (e) { const x = new Error('network'); x.code = 'network'; throw x; }
    let j = null;
    try { j = await r.json(); } catch (e) { /* JSON 以外 */ }
    if (!r.ok) { const x = new Error((j && j.error) || 'http' + r.status); x.code = (j && j.error) || 'server'; x.status = r.status; x.data = j || {}; throw x; }
    return j;
  }
  const get = path => call(path);
  // pdf：全書類のPDF ／ med：医師に見せる体調申告書のPDF（診断書が必要なときだけ）
  function post(path, data, pdf, med) {
    const fd = new FormData();
    fd.append('data', JSON.stringify(data));
    if (pdf) fd.append('pdf', new Blob([pdf], { type: 'application/pdf' }), 'consent.pdf');
    if (med) fd.append('pdf_med', new Blob([med], { type: 'application/pdf' }), 'medical.pdf');
    return call(path, { method: 'POST', body: fd });
  }
  // サーバーに保存したPDFのURL（スマホのアプリ内ブラウザでも開けるよう、端末で作ったPDFではなくこちらを開きます）
  const pdfUrl = (by, k, med) => new URL(`api/pdf.php?${by}=${k}${med ? '&t=med' : ''}`, location.href).href;

  // サーバーの予約を、画面で使っている形に合わせます（同行者の名前は受け取りません）
  function booking(d) {
    return { ref: d.ref, date: d.date, time: d.time, course: d.course, menu: d.menu, option: d.option, pax: d.pax, submitted: d.submitted, status: d.status,
      members: Array.from({ length: d.pax }, (_, i) => ({ id: 's' + i, entry: i < d.submitted ? { placeholder: true } : null })) };
  }

  // この端末で提出した分（本人の鍵と内容）を予約ごとに覚えておきます
  const ownKey = k => `kuroshio-own-${k}`;
  const own = k => { try { return JSON.parse(localStorage.getItem(ownKey(k)) || '[]'); } catch (e) { return []; } };
  // ライセンスの写真は大きいので覚えません（PDF はサーバーの保存分を開くため不要。端末の保存容量をあふれさせないため）
  function addOwn(k, m) {
    const list = own(k).filter(x => x.id !== m.id && !(x.entry.p.name === m.entry.p.name && x.entry.p.birth === m.entry.p.birth));
    list.push(m.entry.lic ? Object.assign({}, m, { entry: Object.assign({}, m.entry, { lic: '' }) }) : m);
    try { localStorage.setItem(ownKey(k), JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  window.Api = { ON, key, get, post, pdfUrl, booking, own, addOwn, env: '' };
})();
