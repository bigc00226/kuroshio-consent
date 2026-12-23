// 公式PDFの空欄に、回答と署名を書き込みます。文面には手を加えません。
// 漢字は端末のフォントで画像にしてから貼るため、フォントファイルの読み込みが不要です。
(() => {
  const INK = '#12235c';
  const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Hiragino Sans","Yu Gothic UI",sans-serif';
  const SIGN_FONT = '"BiauKai","Kaiti TC","STKaiti","DFKai-SB","KaiTi","Yu Mincho",cursive';
  const K = 4; // 画像の精細さ（PDFの1ポイントあたりの画素数）
  const cache = {};
  const file = async name => (cache[name] = cache[name] || await fetch(`forms/${name}.pdf?v=1223`).then(r => { if (!r.ok) throw new Error('form ' + r.status); return r.arrayBuffer(); }));
  const dmy = iso => { const d = iso.slice(0, 10).split('-'); return `${d[2]}/${d[1]}/${d[0]}`; };
  const jst = iso => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' });

  // 枠 [左, 上, 右, 下] はページ左上からのポイント。入りきらない文字は枠に合わせて縮めます
  async function text(doc, page, s, [x0, y0, x1, y1], o = {}) {
    s = String(s || '').trim(); if (!s) return;
    let size = o.size || 9;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    const font = z => `${o.weight || 400} ${z * K}px ${o.font || FONT}`;
    g.font = font(size);
    let w = g.measureText(s).width / K;
    if (w > x1 - x0 - 2) { size *= (x1 - x0 - 2) / w; g.font = font(size); w = g.measureText(s).width / K; }
    const h = size * 1.5;
    c.width = Math.ceil((w + 2) * K); c.height = Math.ceil(h * K);
    g.font = font(size); g.fillStyle = o.color || INK; g.textBaseline = 'middle'; g.fillText(s, K, c.height / 2);
    const img = await doc.embedPng(c.toDataURL('image/png'));
    const x = o.align === 'center' ? (x0 + x1 - w) / 2 : o.align === 'right' ? x1 - w - 1 : x0 + 1;
    const mid = o.bottom ? y1 - size * 0.62 : (y0 + y1) / 2;
    page.drawImage(img, { x, y: page.getHeight() - mid - h / 2, width: w + 2, height: h });
  }
  const ink = () => PDFLib.rgb(0.07, 0.14, 0.36);
  function tick(page, [x, y]) {
    const H = page.getHeight(), o = { thickness: 1.5, color: ink() };
    page.drawLine({ start: { x: x - 3.4, y: H - y }, end: { x: x - 0.6, y: H - y - 3.2 }, ...o });
    page.drawLine({ start: { x: x - 0.6, y: H - y - 3.2 }, end: { x: x + 5, y: H - y + 4.8 }, ...o });
  }
  const ring = (page, [x, y, rx], ry = 6.8) => page.drawEllipse({ x, y: page.getHeight() - y, xScale: rx, yScale: ry, borderColor: ink(), borderWidth: 1.1 });

  // 署名。見本データには手書きが無いので、名前を筆文字で代用します
  async function sign(doc, page, png, name, [x0, y0, x1, y1]) {
    if (!png) return text(doc, page, name, [x0 + 12, y0, x1, y1], { size: 17, font: SIGN_FONT });
    const img = await doc.embedPng(png), s = Math.min((x1 - x0 - 12) / img.width, (y1 - y0) / img.height, 0.5);
    page.drawImage(img, { x: x0 + 12, y: page.getHeight() - y1 + (y1 - y0 - img.height * s) / 2, width: img.width * s, height: img.height * s });
  }

  // ---- 同意申告書（スキャン画像なので座標で指定） ----
  const SHOP = {
    health: { good: [190, 298, 14], bad: [273.4, 298, 14] },
    org: { PADI: [160.4, 315.7, 14], NAUI: [197.8, 315.7, 14], CMAS: [235.2, 315.7, 15], SSI: [269.8, 315.7, 10], BSAC: [299.7, 315.7, 14] },
    level: { OW: [418.4, 321.4, 10], AOW: [449.4, 321.4, 13], RES: [479.8, 321.4, 12], DM: [510, 321.4, 10] },
    anx: { ear: [236.3, 351, 24], seasick: [287.8, 351, 14], breath: [349.4, 351, 34], nervous: [411.6, 351, 14], period: [452.3, 351, 14] },
    improve: { all: [221.6, 386.5, 26], gear: [269.8, 386.5, 21.5], buoyancy: [313.9, 386.5, 21.5], bc: [358, 386.5, 20], boat: [401, 386.5, 21.5], drift: [460.6, 386.5, 21.5] },
    future: { adv: [83.7, 454.5], deep: [182.3, 454.5], drift: [248.9, 454.5], boat: [334.2, 454.5], night: [400.1, 454.5] },
  };
  async function shop(doc, { p, e, b }) {
    const g = doc.getPage(0), T = (s, r, o) => text(doc, g, s, r, o);
    await T(p.name, [146, 160, 318, 186], { size: 15 }); await T(p.roma, [146, 188, 318, 206], { size: 9 });
    await T(p.birth.replace(/-/g, ' / '), [392, 154, 536, 172], { size: 10 });
    const age = Store.ageAt(p.birth, b.date); await T(age === null ? '' : `${age} 歲`, [392, 184, 536, 199], { size: 10 });
    await T(p.blood, [392, 198, 536, 212], { size: 10 });
    await T(p.postal, [186, 214, 318, 229], { size: 9 }); await T(p.address, [142, 232, 320, 258], { size: 9.5 });
    await T(p.tel, [392, 216, 536, 238], { size: 10 }); await T(p.mobile, [394, 239, 536, 261], { size: 10 });
    await T([p.emName, p.emTel].filter(Boolean).join('　'), [146, 263, 318, 285], { size: p.emTel ? 9.5 : 11 }); await T(p.emRel, [392, 263, 536, 285], { size: 11 });
    if (SHOP.health[p.health]) ring(g, SHOP.health[p.health]);
    if (SHOP.org[p.org]) ring(g, SHOP.org[p.org], 5.6);
    if (p.org !== 'none' && SHOP.level[p.level]) ring(g, SHOP.level[p.level]);
    if (p.org !== 'none' && p.lastDive) await T(p.lastDive.replace('-', ' 年 ') + ' 月', [392, 287, 536, 309], { size: 10, align: 'center' });
    if (p.flight === 'none') await T('未定', [150, 321, 262, 333], { size: 8.5, align: 'center' });
    else if (p.flight) {
      await T(+p.flight.slice(5, 7), [168, 321, 189, 333], { size: 8.5, align: 'right' }); await T(+p.flight.slice(8, 10), [203, 321, 221, 333], { size: 8.5, align: 'right' });
      await T(p.flight.slice(11, 16), [234, 321, 260, 333], { size: 8.5, align: 'right' });
    }
    p.anx.forEach(k => SHOP.anx[k] && ring(g, SHOP.anx[k])); p.improve.forEach(k => SHOP.improve[k] && ring(g, SHOP.improve[k]));
    p.future.forEach(k => SHOP.future[k] && tick(g, SHOP.future[k]));
    const d = jst(e.signed.shop || e.submittedAt);
    await T(d.slice(0, 4), [160, 576, 203, 594], { size: 10, align: 'right' }); await T(+d.slice(5, 7), [216, 576, 231, 594], { size: 10, align: 'right' }); await T(+d.slice(8, 10), [240, 576, 255, 594], { size: 10, align: 'right' });
    await T(p.name, [376, 574, 478, 591], { size: 12 });
  }

  // ---- 体調申告書（座標はPDFの入力欄の位置） ----
  const Q_Y = [[244.2, 252.5], [274.8, 283.5], [311.4, 313.2], [332.4, 337.9], [362.1, 362.4], [385.2, 393.8], [422.4, 428.9], [454, 460.8], [481.5, 489], [513, 513.2]];
  const BOX_Y = { A: [96.2, 111.5, 133.1, 150.2, 165], B: [205.6, 220.6, 234.2, 254.7], C: [300.5, 315.6, 330.1, 345.6], D: [387, 402, 416.5, 432, 446.8], E: [485.2, 500.3, 514.8, 530.2], F: [571, 586.1, 600.7, 615.5, 631], G: [673.4, 688.4, 703.5, 718.5, 733, 747.9] };
  async function medical(doc, { p, e, b, inst, minor }) {
    const pages = doc.getPages(), [g, g2, g3] = pages, full = `${p.name}　${p.roma}`;
    e.q.forEach((v, i) => tick(g, v ? [510.4, Q_Y[i][0]] : [563.2, Q_Y[i][1]]));
    const G = e.guardian, ok = minor ? G && G.signedAt : true;
    if (ok) {
      await sign(doc, g, minor ? G.sig : e.sig, minor ? G.name : p.name, [53.5, 604, 380, 628]);
      await text(doc, g, dmy(jst(minor ? G.signedAt : e.signed.medical || e.submittedAt)), [400.4, 609, 564, 628], { size: 10, align: 'center' });
    }
    await text(doc, g, full, [53.5, 640, 380, 658], { size: 10.5, align: 'center' });
    await text(doc, g, dmy(p.birth), [400.6, 640, 562, 658], { size: 10, align: 'center' });
    await text(doc, g, inst, [53.4, 669, 381, 687], { size: 10.5, align: 'center' });
    await text(doc, g, CONTENT.shopName, [402, 669, 561, 687], { size: 10.5, align: 'center' });
    const open = CONTENT.medical.questions.map((x, i) => (e.q[i] && x.to ? x.to : '')).filter(Boolean);
    await text(doc, g2, full, [92, 19, 388, 38], { size: 10.5 }); await text(doc, g2, dmy(p.birth), [420, 19, 558, 38], { size: 10 });
    open.forEach(k => e.box[k].forEach((v, j) => tick(g2, [v ? 536 : 568.8, BOX_Y[k][j]])));
    await text(doc, g3, full, [92, 95, 388, 114], { size: 10.5 }); await text(doc, g3, dmy(p.birth), [421, 95, 558, 114], { size: 10 });
    // 紙と同じく、必要なページだけを残します（51〜59歳は年齢だけでも医師用のページが必要）
    const byAge = Rules.assess({ birth: p.birth, date: b.date, course: b.course }).certByAge;
    return Store.reasons(e.q, e.box, byAge).length ? [0, 1, 2] : open.length ? [0, 1] : [0];
  }

  async function safety(doc, { p, e, minor }) {
    const g = doc.getPage(0), G = e.guardian;
    await text(doc, g, `${p.name} ${p.roma}`, [78, 171, 192, 188], { size: 10 });
    await sign(doc, g, e.sig, p.name, [54, 651, 351, 674]);
    await text(doc, g, dmy(jst(e.signed.safety || e.submittedAt)), [387, 654, 558, 674], { size: 10, align: 'center' });
    if (minor && G && G.signedAt) { await sign(doc, g, G.sig, G.name, [54, 688, 351, 711]); await text(doc, g, dmy(jst(G.signedAt)), [387, 691, 558, 711], { size: 10, align: 'center' }); }
  }

  async function liability(doc, { p, e, inst, minor }) {
    const g = doc.getPage(0), G = e.guardian, full = `${p.name} ${p.roma}`;
    for (const r of [[328, 103, 436, 115], [336, 168, 436, 180], [125, 446, 178, 458], [414, 587, 561, 598]]) await text(doc, g, CONTENT.shopName, r, { size: 9 });
    await text(doc, g, full, [182, 290, 284, 303], { size: 9 }); await text(doc, g, full, [474, 557, 560, 568], { size: 9 });
    await text(doc, g, inst, [184, 431, 286, 442], { size: 9 }); await text(doc, g, inst, [452, 572, 561, 583], { size: 9 });
    await sign(doc, g, e.sig, p.name, [42, 690, 434, 712]);
    await text(doc, g, dmy(jst(e.signed.liability || e.submittedAt)), [447, 700, 566, 713], { size: 9.5, align: 'center' });
    if (minor && G && G.signedAt) { await sign(doc, g, G.sig, G.name, [42, 718, 434, 740]); await text(doc, g, dmy(jst(G.signedAt)), [446, 728, 565, 741], { size: 9.5, align: 'center' }); }
  }

  // ---- 電子同意の記録（いつ、どの書類に同意したか） ----
  async function record(out, { p, e, b, minor }) {
    const g = out.addPage([595, 842]), T = (s, y, o = {}) => text(out, g, s, [o.x || 60, y, o.r || 540, y + 18], { size: 10.5, ...o });
    await T('電子同意紀錄', 60, { size: 18, weight: 700 });
    const when = s => (s ? jst(s) + '（JST）' : '—'), G = e.guardian;
    const rows = [['預約編號', b.ref], ['參加日期', `${b.date} ${b.time}`], ['參加者', `${p.name} ${p.roma}`], ['黑潮潛水 同意申告書', when(e.signed.shop)], ...(minor ? [] : [[CONTENT.medical.title, when(e.signed.medical)]]), [CONTENT.safety.title, when(e.signed.safety)], [CONTENT.liability.title, when(e.signed.liability)]];
    if (minor) rows.push(['監護人', G ? `${G.name}（${G.rel}）` : '—'], ['監護人簽名（三份文件）', when(G && G.signedAt)]);
    rows.push(['送出時間', when(e.submittedAt)]);
    let y = 104;
    for (const [k, v] of rows) { await T(k, y, { color: '#5b6480', r: 250 }); await T(v, y, { x: 256 }); g.drawLine({ start: { x: 60, y: 842 - y - 23 }, end: { x: 535, y: 842 - y - 23 }, thickness: 0.5, color: PDFLib.rgb(0.83, 0.86, 0.91) }); y += 28; }
  }

  // ---- ライセンスカードの写真（1ページ） ----
  async function license(out, { p, e, b }) {
    const g = out.addPage([595, 842]), T = (s, y, o = {}) => text(out, g, s, [60, y, 540, y + 18], { size: 10.5, ...o });
    await T('潛水執照', 60, { size: 18, weight: 700 });
    await T(`${b.ref}　${p.name}　${p.roma}${p.level ? '　' + p.level : ''}`, 92, { color: '#5b6480' });
    const bin = Uint8Array.from(atob(e.lic.split(',')[1]), c => c.charCodeAt(0));
    const img = /^data:image\/png/.test(e.lic) ? await out.embedPng(bin) : await out.embedJpg(bin);
    const s = Math.min(475 / img.width, 640 / img.height, 1);
    g.drawImage(img, { x: 60, y: 842 - 130 - img.height * s, width: img.width * s, height: img.height * s });
  }

  const FILL = { shop, medical, safety, liability };
  async function build(kinds, m, b, inst) {
    const { PDFDocument, PDFName } = PDFLib, e = m.entry, age = Store.ageAt(e.p.birth, b.date);
    const ctx = { p: e.p, e, b, inst, minor: age !== null && age < Store.MINOR };
    const out = await PDFDocument.create(); out.setTitle(`${b.ref} ${e.p.name}`);
    for (const k of kinds) {
      if (k === 'record') { await record(out, ctx); continue; }
      if (k === 'license') { await license(out, ctx); continue; }
      const doc = await PDFDocument.load(await file(k));
      const keep = (await FILL[k](doc, ctx)) || doc.getPageIndices();
      doc.getPages().forEach(g => g.node.delete(PDFName.of('Annots'))); // 入力欄を外し、あとから書き換えられないようにします
      (await out.copyPages(doc, keep)).forEach(g => out.addPage(g));
    }
    return out.save();
  }
  window.Pdf = { all: (m, b, inst) => build(['shop', ...(m.entry.lic ? ['license'] : []), 'medical', 'safety', 'liability', 'record'], m, b, inst), medical: (m, b, inst) => build(['medical'], m, b, inst) };
})();
