// お店の管理画面（日本語）
(() => {
  const { esc, $, md, stamp } = UI;
  I18N.set('ja');
  const app = $('#app'), J = 2, qs = new URLSearchParams(location.search);
  let db = Store.load();
  const S = { tab: qs.get('tab') || 'list', ref: '', date: '', notice: 0, lang: 0 };
  const TABS = { list: '予約と提出状況', day: '当日の一覧', notice: '社内通知', add: '予約の登録', set: '設定' };
  if (!TABS[S.tab]) S.tab = 'list';
  const CH = Store.CHANNELS, course = b => Store.COURSES[b.course][J];
  const rel = d => { const n = Store.diffDays(d, Store.today()); return n === 0 ? '今日' : n === 1 ? '明日' : n > 0 ? `${n}日後` : `${-n}日前`; };
  const T = { none: '未提出', guardian: '保護者の署名待ち', cert: '診断書待ち', received: '診断書の確認待ち', ng: '参加不可' };
  const KEYS = Object.keys(T), count = Store.count;
  const link = b => UI.url('join.html', { b: b.ref });
  const dates = () => [...new Set(db.bookings.map(b => b.date))].sort();
  const onDate = d => db.bookings.filter(b => b.date === d).sort((a, b) => a.time.localeCompare(b.time));
  const tagsOf = c => (c.done ? '<span class="tag ok">完了</span>' : c.todo.map(k => `<span class="tag k-${k}">${T[k]}</span>`).join(''));
  const why = c => c.reasons.map(r => `${r.code} ${esc(r.ja)}`).join('、');

  // 見本データには写真が無いため、代わりの画像を描きます
  function samplePhoto(name) {
    const c = document.createElement('canvas'); c.width = 600; c.height = 780; const g = c.getContext('2d');
    g.fillStyle = '#c9c2b4'; g.fillRect(0, 0, 600, 780); g.translate(300, 390); g.rotate(-0.02); g.fillStyle = '#fff'; g.fillRect(-255, -350, 510, 700);
    g.fillStyle = '#222'; g.textAlign = 'center'; g.font = '700 38px "Microsoft JhengHei","PingFang TC",sans-serif'; g.fillText('診斷書（見本）', 0, -270);
    g.textAlign = 'left'; g.font = '24px "Microsoft JhengHei","PingFang TC",sans-serif';
    ['姓名　' + name, '診斷　高血壓，藥物控制良好', '醫囑　可從事休閒潛水活動', '', '○○診所　醫師 ○○○'].forEach((s, i) => g.fillText(s, -205, -170 + i * 62));
    g.strokeStyle = '#c0392b'; g.lineWidth = 5; g.strokeRect(110, 130, 96, 96); g.fillStyle = '#c0392b'; g.font = '700 30px serif'; g.fillText('見本', 128, 190);
    return c.toDataURL('image/jpeg', 0.8);
  }

  // ---- 予約と提出状況 ----
  function headline() {
    const d = dates().find(x => Store.diffDays(x, Store.today()) >= 0); if (!d) return '';
    const list = onDate(d).map(Store.stats), sum = k => list.reduce((n, s) => n + count(s, k), 0), size = list.reduce((n, s) => n + s.size, 0), open = KEYS.filter(sum);
    return `<section class="now"><div><h1>${rel(d)} ${md(d)}</h1><p>${list.length}件・${size}名が参加予定</p></div><ul>${open.length ? open.map(k => `<li class="k-${k}"><b>${sum(k)}</b><span>${T[k]}</span></li>`).join('') : '<li class="k-done"><span>全員の手続きが完了しています</span></li>'}</ul></section>`;
  }
  function list() {
    const cur = Store.booking(db, S.ref) || onDate(dates()[0])[0]; S.ref = cur.ref;
    return headline() + `<div class="split"><div class="bookings">${dates().map(d => `<h2>${md(d)}<small>${rel(d)}</small></h2>${onDate(d).map(b => {
      const s = Store.stats(b);
      return `<button type="button" class="bk" data-ref="${esc(b.ref)}" aria-pressed="${b === cur}"><span class="tm">${esc(b.time)}</span><span class="nm"><b>${esc(b.leader)} 様</b><small>${esc(b.ref)}・${course(b)}</small></span><span class="ct"><b>${s.size}名中${s.submitted}名提出</b><span class="dots">${b.members.map(m => { const c = Store.check(m, b); return `<i class="k-${c.done ? 'done' : c.todo[0]}"></i>`; }).join('')}</span></span></button>`;
    }).join('')}`).join('')}</div>${detail(cur)}</div>`;
  }
  function detail(b) {
    const s = Store.stats(b);
    return `<section class="detail" id="detail"><header><h2>${esc(b.leader)} 様の予約</h2><p>${md(b.date)} ${esc(b.time)}　${course(b)}　${s.size}名中${s.submitted}名提出</p><p class="sub">${esc(b.ref)}（${esc(CH[b.channel])}）</p></header>
      <ol class="people">${b.members.filter(m => m.entry).map(m => person(b, m)).join('')}${s.none ? `<li class="rest"><div class="who"><h3>未提出 ${s.none}名</h3><p class="sub">${s.submitted ? '上の方以外のお名前は、代表者の方へご確認ください。' : 'まだどなたも提出していません。'}当日に、受付のQRコードから記入することもできます。</p></div><div class="acts"><button type="button" class="btn line small" data-act="remind">催促の文面をコピー</button></div></li>` : ''}</ol>
      <details class="send" ${S.sendOpen ? 'open' : ''}><summary>お客様に送る案内文とQRコード</summary>${invite(b)}</details></section>`;
  }
  function person(b, m) {
    const c = Store.check(m, b), e = m.entry, G = e.guardian, info = [], act = [];
    info.push(`体調申告：${c.doctor ? `<b>医師の診断が必要</b>（${why(c)}）` : `問題なし${c.senior ? '（45歳以上、欄目Bはすべて「否」）' : ''}`}`);
    if (c.bad) info.push('<b>現在の健康状態：不良</b>');
    if (c.minor) info.push(`保護者：${G && G.signedAt ? `${esc(G.name)}（${esc(G.rel)}）${stamp(G.signedAt)} 署名済み` : '<b>まだ署名していません</b>'}`);
    if (e.p.flight === 'none') info.push('帰りの飛行機：未定・乗らない');
    else if (e.p.flight) info.push(`帰りの飛行機：${md(e.p.flight.slice(0, 10))} ${esc(e.p.flight.slice(11, 16))}`);
    info.push(`緊急連絡先：${esc(e.p.emName)}（${esc(e.p.emRel)}）${e.p.emTel ? ' ' + esc(e.p.emTel) : ''}　提出：${stamp(e.submittedAt)}`);
    if (c.cert === 'received') act.push(`<button type="button" class="btn small" data-cert="${m.id}">診断書を確認する</button>`);
    if (c.cert === 'ok' || c.cert === 'ng') act.push(`<button type="button" class="btn line small" data-cert="${m.id}">診断書を見る</button>`);
    if (c.todo.includes('guardian')) act.push(`<button type="button" class="btn small" data-glink="${m.id}">保護者用リンクをコピー</button>`);
    if (c.cert === 'waiting') act.push(`<button type="button" class="btn small" data-clink="${m.id}">診断書用リンクをコピー</button>`);
    act.push(`<button type="button" class="btn line small" data-pdf="${m.id}">PDFを見る</button>`);
    return `<li><div class="who"><h3>${esc(e.p.name)}<small>${esc(e.p.roma)}　${c.age}歳</small></h3><div class="tags">${tagsOf(c)}</div><ul class="info">${info.map(x => `<li>${x}</li>`).join('')}</ul></div><div class="acts">${act.join('')}</div></li>`;
  }
  const MSG = [
    b => `${b.leader} 您好：\n感謝您預約黑潮潛水（${md(b.date, 0)} ${b.time}，${b.members.length} 位）。\n請將以下連結轉傳給同行者，每位參加者在出發前各填寫一份參加同意書。\n${link(b)}\n若健康問卷顯示需要醫師診斷，請盡早就醫，並上傳診斷書。`,
    b => `${b.leader} 您好：\n感谢您预约黑潮潜水（${md(b.date, 1)} ${b.time}，${b.members.length} 位）。\n请将以下链接转发给同行者，每位参加者在出发前各填写一份参加同意书。\n${link(b)}\n若健康问卷显示需要医师诊断，请尽早就医，并上传诊断书。`,
  ];
  const remind = b => { const s = Store.stats(b); return `${b.leader} 您好：\n${md(b.date, 0)} 的潛水活動，${s.size} 位中還有 ${s.none} 位尚未填寫參加同意書。\n麻煩您將以下連結轉傳給還沒填寫的同行者，每人約需 5 分鐘。\n${link(b)}`; };
  const invite = b => `<div class="invite"><div><div class="seg">${['繁體', '简体'].map((l, i) => `<button type="button" data-mlang="${i}" aria-pressed="${S.lang === i}">${l}</button>`).join('')}</div><textarea id="msg" rows="8" readonly aria-label="案内文">${esc(MSG[S.lang](b))}</textarea><button type="button" class="btn small" data-act="msg">案内文をコピー</button> <a class="btn line small" href="${esc(link(b))}" target="_blank">お客様の画面を開く</a></div><figure>${UI.qr(link(b))}<figcaption>当日の受付でも使えます</figcaption></figure></div>`;

  // ---- 当日の一覧（担当インストラクター用） ----
  function day() {
    const ds = dates(); if (!ds.includes(S.date)) S.date = ds.find(x => Store.diffDays(x, Store.today()) >= 0) || ds[0];
    const level = c => (c.todo.length || c.bad || c.doctor ? 0 : c.minor ? 1 : 2); // 確認が必要な方を上に
    return `<div class="dayhead"><h1>当日の一覧　${md(S.date)}</h1><button type="button" class="btn line small" data-act="print">印刷する</button></div>
      <div class="seg dates">${ds.map(d => `<button type="button" data-date="${d}" aria-pressed="${d === S.date}">${md(d)}</button>`).join('')}</div>
      ${onDate(S.date).map(b => {
        const s = Store.stats(b), ms = b.members.filter(m => m.entry).map(m => ({ m, c: Store.check(m, b) })).sort((x, y) => level(x.c) - level(y.c));
        return `<section class="dive"><h2>${esc(b.time)}　${course(b)}<small>${esc(b.leader)} 様　${s.size}名中${s.submitted}名提出</small></h2>
          ${ms.length ? `<table><thead><tr><th>お名前・年齢</th><th>健康状態</th><th>病歴・診断書</th><th>不安な点</th></tr></thead><tbody>${ms.map(({ m, c }) => {
            const p = m.entry.p, cert = { waiting: '診断書待ち', received: '診断書の確認待ち', ok: '診断書 確認済み', ng: '参加不可' }[c.cert];
            return `<tr class="${level(c) ? '' : 'hot'}"><td data-l="お名前"><b>${esc(p.name)}</b> ${c.age}歳${c.minor ? `<br><span class="tag ${c.todo.includes('guardian') ? 'k-guardian' : 'plain'}">未成年${c.todo.includes('guardian') ? '・保護者の署名待ち' : ''}</span>` : ''}</td><td data-l="健康状態">${c.bad ? '<span class="tag k-none">不良</span>' : '良好'}</td><td data-l="病歴・診断書">${c.doctor ? `${c.reasons.map(r => esc(r.ja)).join('、')}<br><span class="tag ${c.cert === 'ok' ? 'ok' : c.cert === 'ng' ? 'k-ng' : 'k-cert'}">${cert}</span>` : 'なし'}</td><td data-l="不安な点">${p.anx.map(k => I18N.OPT.anx[k][J]).join('、') || 'なし'}</td></tr>`;
          }).join('')}</tbody></table>` : ''}${s.none ? `<p class="restline">未提出 ${s.none}名（当日、現場で記入すると、ここに表示されます）</p>` : ''}</section>`;
      }).join('')}`;
  }

  // ---- 社内通知 ----
  const names = a => a.map(n => n + ' 様').join('、');
  function message(n) {
    const when = n.kind === 'eve' ? '明日' : '1週間後', size = n.items.reduce((x, i) => x + i.s.size, 0);
    const subject = n.open ? `${when} ${md(n.date)}　対応が必要な方 ${n.open}名` : `${when} ${md(n.date)}　全員の手続きが完了しています`;
    const lines = [`参加予定は${n.items.length}件・${size}名です。`];
    n.items.forEach(({ b, s }) => {
      lines.push('', `${b.time} ${course(b)}　${b.leader} 様（${s.size}名）`);
      KEYS.filter(k => count(s, k)).forEach(k => lines.push(k === 'none' ? `・未提出　${s.none}名` : `・${T[k]}　${names(s[k])}`));
      if (!s.open) lines.push('・全員完了');
    });
    lines.push('', '一覧を開く', UI.url('admin.html', { tab: 'day' }));
    return { subject, body: lines.join('\n') };
  }
  function notice() {
    const ns = Store.notices(db); S.notice = Math.min(S.notice, ns.length - 1); const n = ns[S.notice];
    if (!n) return '<h1>社内通知</h1><p>これからの予約がないため、送る予定の通知はありません。</p>';
    const m = message(n);
    return `<h1>社内通知</h1><p class="lead">参加日の1週間前と前日の12:00に、LINEとメールへ同じ内容を送ります。病歴の内容は通知には載せません。下は、いまの提出状況で送られる内容です。</p>
      <div class="split"><div class="bookings">${ns.map((x, i) => `<button type="button" class="bk nt" data-notice="${i}" aria-pressed="${i === S.notice}"><span class="tm">${md(x.on)}<br>${x.time}</span><span class="nm"><b>${x.kind === 'eve' ? '前日の通知' : '1週間前の通知'}</b><small>参加日 ${md(x.date)}</small></span><span class="ct">${x.open ? `<b class="warnt">対応待ち ${x.open}名</b>` : '<b class="okt">全員完了</b>'}</span></button>`).join('')}</div>
      <div class="previews" id="detail"><section><h2>LINEグループ</h2><div class="line"><p class="lg">${esc(db.settings.lineGroup)}</p><div class="bubble"><b>${esc(m.subject)}</b>\n\n${esc(m.body)}</div><time>${n.time}</time></div></section>
      <section><h2>メール</h2><article class="mail"><dl><div><dt>宛先</dt><dd>${esc(db.settings.notifyTo)}</dd></div><div><dt>件名</dt><dd><b>${esc(m.subject)}</b></dd></div></dl><pre>${esc(m.body)}</pre></article></section></div></div>`;
  }

  // ---- 予約の登録・設定 ----
  const add = () => `<h1>予約の登録</h1><p class="lead">登録すると、お客様に送る案内文とリンクができます。同行者のお名前は不要です。Rezioの承認後は、この入力を自動にできる見込みです。</p>
    <form id="addform" class="card"><div class="row"><div class="f"><label for="n-ref">予約番号</label><input id="n-ref" required maxlength="24" placeholder="例：R-10270"></div><div class="f"><label for="n-ch">予約の経路</label><select id="n-ch">${Object.entries(CH).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
    <div class="row"><div class="f"><label for="n-date">参加日</label><input id="n-date" type="date" required min="${Store.today()}" value="${Store.addDays(Store.today(), 7)}"></div><div class="f"><label for="n-time">開始時刻</label><input id="n-time" type="time" required value="08:30"></div></div>
    <div class="row"><div class="f"><label for="n-leader">代表者名</label><input id="n-leader" required maxlength="40"></div><div class="f"><label for="n-size">人数</label><input id="n-size" type="number" min="1" max="30" value="4" required></div></div>
    <div class="f"><label for="n-course">コース</label><select id="n-course">${Object.entries(Store.COURSES).map(([k, v]) => `<option value="${k}">${v[J]}</option>`).join('')}</select></div><button class="btn">登録する</button></form>`;
  const set = () => `<h1>設定</h1><form id="setform" class="card"><div class="f"><label for="s-inst">書類に入れるインストラクターの姓</label><input id="s-inst" required maxlength="60" value="${esc(db.settings.instructors)}"><p class="note">すべての書類の「教練」の欄に、同じ内容が入ります。当日に担当が変わっても直す必要はありません。</p></div>
    <div class="f"><label for="s-line">通知を送るLINEグループ</label><input id="s-line" required maxlength="40" value="${esc(db.settings.lineGroup)}"></div><div class="f"><label for="s-mail">通知を送るメールアドレス</label><input id="s-mail" type="email" required value="${esc(db.settings.notifyTo)}"></div><button class="btn">保存する</button></form>
    <section class="card"><h2>確認用のデータ</h2><p>記入した内容を消して、最初の見本の状態に戻します。</p><button type="button" class="btn line" data-act="reset">最初の状態に戻す</button></section>`;

  function render(keep) {
    const y = scrollY; db = Store.load();
    app.innerHTML = `<div class="demobar">確認用の画面です。サーバーとの接続前のため、データはこの端末の中だけに保存されます。表示している予約とお客様は、すべて架空のものです。</div>
      <header class="top admin"><a class="brand" href="index.html">${UI.FLAG}<span>黒潮潜水 同意書の管理</span></a></header>
      <nav class="tabs" aria-label="管理画面">${Object.entries(TABS).map(([k, v]) => `<button type="button" data-tab="${k}" aria-current="${k === S.tab ? 'page' : 'false'}">${v}</button>`).join('')}</nav>
      <main class="admin-main">${{ list, day, notice, add, set }[S.tab]()}</main><dialog id="dlg"></dialog>`;
    scrollTo(0, keep ? y : 0);
  }
  const narrow = () => matchMedia('(max-width:900px)').matches && $('#detail').scrollIntoView();
  function certDialog(id) {
    const b = Store.booking(db, S.ref), m = Store.member(b, id), c = Store.check(m, b), d = $('#dlg'), name = m.entry.p.name;
    d.innerHTML = `<h2>${esc(name)} 様の診断書</h2><p>${why(c)}<br>受領 ${stamp(m.entry.cert.receivedAt)}</p><img src="${m.entry.cert.photo || samplePhoto(name)}" alt="診断書の写真"><div class="acts"><button type="button" class="btn" data-judge="ok" data-id="${id}">確認済み（参加できる）にする</button><button type="button" class="btn line" data-judge="ng" data-id="${id}">参加不可にする</button><button type="button" class="link" data-act="close">閉じる</button></div>`;
    d.showModal();
  }
  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    const d = el.dataset, b = Store.booking(db, S.ref), mem = id => Store.member(b, id);
    if (d.tab) { S.tab = d.tab; render(); }
    else if (d.ref) { S.ref = d.ref; render(true); narrow(); }
    else if (d.date) { S.date = d.date; render(true); }
    else if (d.notice) { S.notice = +d.notice; render(true); narrow(); }
    else if (d.mlang) { S.lang = +d.mlang; S.sendOpen = true; render(true); }
    else if (d.cert) certDialog(d.cert);
    else if (d.judge) { Object.assign(mem(d.id).entry.cert, { status: d.judge, checkedAt: UI.now() }); Store.save(db); $('#dlg').close(); render(true); UI.toast(d.judge === 'ok' ? '確認済みにしました' : '参加不可にしました'); }
    else if (d.glink) UI.copy(UI.personalUrl('guardian.html', b, mem(d.glink)), '保護者用リンクをコピーしました');
    else if (d.clink) UI.copy(UI.personalUrl('certificate.html', b, mem(d.clink)), '診断書用リンクをコピーしました');
    else if (d.pdf) UI.openPdf(el, () => Pdf.all(mem(d.pdf), b, db.settings.instructors));
    else if (d.act === 'remind') UI.copy(remind(b), '催促の文面をコピーしました');
    else if (d.act === 'msg') UI.copy($('#msg').value, '案内文をコピーしました');
    else if (d.act === 'print') print();
    else if (d.act === 'close') $('#dlg').close();
    else if (d.act === 'reset') { Store.reset(); I18N.set('ja'); S.ref = S.date = ''; S.tab = 'list'; render(); UI.toast('最初の状態に戻しました'); }
  });
  app.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('send')) S.sendOpen = ev.target.open; }, true);
  app.addEventListener('submit', ev => {
    ev.preventDefault();
    if (ev.target.id === 'setform') { Object.assign(db.settings, { instructors: $('#s-inst').value.trim(), lineGroup: $('#s-line').value.trim(), notifyTo: $('#s-mail').value.trim() }); Store.save(db); UI.toast('保存しました'); return; }
    const ref = $('#n-ref').value.trim().toUpperCase(), leader = $('#n-leader').value.trim();
    if (!Store.norm(ref)) return UI.toast('予約番号は英数字で入力してください');
    if (Store.booking(db, ref)) return UI.toast('この予約番号は登録済みです');
    if (!leader) return UI.toast('代表者名を入力してください');
    const n = Math.min(30, Math.max(1, +$('#n-size').value || 1)), id = 'n' + Date.now().toString(36) + '-';
    db.bookings.push({ ref, channel: $('#n-ch').value, leader, date: $('#n-date').value, time: $('#n-time').value, course: $('#n-course').value, members: Array.from({ length: n }, (_, i) => ({ id: id + i, entry: null })) });
    Store.save(db); S.tab = 'list'; S.ref = ref; S.sendOpen = true; render(); UI.toast('登録しました。案内文をお客様に送れます'); narrow();
  });
  addEventListener('storage', () => { if (!$('#dlg[open]') && S.tab !== 'add' && S.tab !== 'set') render(true); }); // お客様の画面を別のタブで送信したとき
  render();
})();
