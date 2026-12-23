// お店の管理画面（日本語）
// サーバー（Xserver）では api/admin.php からデータを読み、スタッフのログインが必要です。
// サーバーが無いところ（Vercel の確認用ページ）では、これまでどおり端末の中の見本データで動きます。
(() => {
  const { esc, $, md, stamp } = UI;
  I18N.set('ja');
  const app = $('#app'), J = 2, qs = new URLSearchParams(location.search);
  const SV = { on: false, env: '', staff: null, settings: null, notices: null };
  let db = { settings: {}, bookings: [] };
  const S = { tab: qs.get('tab') || 'list', ref: '', date: '', notice: 0, lang: 0 };
  const TABS = { list: '予約と提出状況', day: '当日の一覧', notice: '社内通知', add: '予約の登録', set: '設定' };
  if (!TABS[S.tab]) S.tab = 'list';
  const CH = Object.assign({}, Store.CHANNELS, { phone: '電話・店頭', test: 'テスト', MySite: '自社サイト', Admin: 'Rezio（手入力）', KKday: 'KKday', KKDAY: 'KKday' });
  const course = b => (SV.on ? b.label || b.menu || (b.course === 'snorkel' ? 'スノーケル' : 'ダイビング') : Store.COURSES[b.course][J]);
  const rel = d => { const n = Store.diffDays(d, Store.today()); return n === 0 ? '今日' : n === 1 ? '明日' : n > 0 ? `${n}日後` : `${-n}日前`; };
  const T = { none: '未提出', guardian: '保護者の署名待ち', cert: '診断書待ち', received: '診断書の確認待ち', ng: '参加不可' };
  const KEYS = Object.keys(T), count = Store.count;
  const link = b => (SV.on ? b.url : UI.url('join.html', { b: b.ref }));
  const live = b => b.status !== 'cancelled';
  const dates = (all) => [...new Set(db.bookings.filter(b => all || live(b)).map(b => b.date))].sort();
  const onDate = (d, all) => db.bookings.filter(b => b.date === d && (all || live(b))).sort((a, b) => a.time.localeCompare(b.time));
  const tagsOf = c => (c.done ? '<span class="tag ok">完了</span>' : c.todo.map(k => `<span class="tag k-${k}">${T[k]}</span>`).join(''));
  const why = c => c.reasons.map(r => `${r.code} ${esc(r.ja)}`).join('、');
  const fileUrl = (id, kind) => `api/admin.php?a=file&kind=${kind}&p=${encodeURIComponent(id)}`;

  // ---- サーバーとのやりとり ----
  async function call(a, body) {
    const opt = { credentials: 'same-origin', cache: 'no-store' };
    if (body) Object.assign(opt, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kuroshio': '1' }, body: JSON.stringify(body) });
    let r, j = null;
    try { r = await fetch('api/admin.php?a=' + a, opt); } catch (e) { UI.toast('通信できませんでした。電波の良いところでもう一度お試しください'); throw e; }
    try { j = await r.json(); } catch (e) { /* JSON 以外 */ }
    if (r.status === 401 && a !== 'login' && a !== 'password') { SV.staff = null; loginView(); throw new Error('login'); }
    if (!r.ok) { const x = new Error((j && j.error) || 'http' + r.status); x.code = (j && j.error) || 'server'; throw x; }
    return j;
  }
  async function reload() { const d = await call('data'); db = { settings: d.settings, bookings: d.bookings }; SV.staff = d.staff; }
  async function refresh(keep) { if (SV.on) await reload(); render(keep); }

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
    if (!db.bookings.length) return `<h1>予約と提出状況</h1><p class="lead">これからの予約はまだありません。「予約の登録」から追加できます。</p>`;
    const cur = Store.booking(db, S.ref) || onDate(dates(true)[0], true)[0]; S.ref = cur.ref;
    return headline() + `<div class="split"><div class="bookings">${dates(true).map(d => `<h2>${md(d)}<small>${rel(d)}</small></h2>${onDate(d, true).map(b => {
      const s = Store.stats(b);
      return `<button type="button" class="bk" data-ref="${esc(b.ref)}" aria-pressed="${b === cur}"><span class="tm">${esc(b.time)}</span><span class="nm"><b>${esc(b.leader)} 様</b><small>${esc(b.ref)}・${esc(course(b))}</small></span><span class="ct">${live(b) ? `<b>${s.size}名中${s.submitted}名提出</b><span class="dots">${b.members.map(m => { const c = Store.check(m, b); return `<i class="k-${c.done ? 'done' : c.todo[0]}"></i>`; }).join('')}</span>` : '<b>キャンセル</b>'}</span></button>`;
    }).join('')}`).join('')}</div>${detail(cur)}</div>`;
  }
  function detail(b) {
    const s = Store.stats(b);
    const edit = SV.on ? ` <button type="button" class="link" data-act="edit">予約を変更</button>` : '';
    if (!live(b)) return `<section class="detail" id="detail"><header><h2>${esc(b.leader)} 様の予約（キャンセル）</h2><p>${md(b.date)} ${esc(b.time)}　${esc(course(b))}　${b.pax || s.size}名</p><p class="sub">${esc(b.ref)}（${esc(CH[b.channel] || b.channel)}）${edit}</p></header><p>この予約はキャンセルされています。通知と当日の一覧には出ません。</p></section>`;
    return `<section class="detail" id="detail"><header><h2>${esc(b.leader)} 様の予約</h2><p>${md(b.date)} ${esc(b.time)}　${esc(course(b))}　${s.size}名中${s.submitted}名提出</p><p class="sub">${esc(b.ref)}（${esc(CH[b.channel] || b.channel)}）${edit}</p>${SV.on ? mailLine(b) : ''}</header>
      <ol class="people">${b.members.filter(m => m.entry).map(m => person(b, m)).join('')}${s.none ? `<li class="rest"><div class="who"><h3>未提出 ${s.none}名</h3><p class="sub">${s.submitted ? '上の方以外のお名前は、代表者の方へご確認ください。' : 'まだどなたも提出していません。'}当日に、受付のQRコードから記入することもできます。</p></div><div class="acts"><button type="button" class="btn line small" data-act="remind">催促の文面をコピー</button></div></li>` : ''}</ol>
      <details class="send" ${S.sendOpen ? 'open' : ''}><summary>お客様に送る案内文とQRコード</summary>${invite(b)}</details></section>`;
  }
  // お客様への記入のご案内メール（サーバーのみ）
  function mailLine(b) {
    if (!b.email) return '<p class="sub">代表者のメールアドレスがないため、案内メールは送りません。下の案内文をLINEなどでお送りください。</p>';
    if (SV.env !== 'live' && b.source !== 'manual') return `<p class="sub">案内メール（${esc(b.email)}）：テスト用のサイトのため、Rezioのお客様には送りません（本番のサイトでは自動で送ります）</p>`;
    const at = b.urlSentAt, failed = at && at.startsWith('1000-');
    const st = !at ? '<b>まもなく送ります</b>（5分ごとに送信。夜21時〜朝8時は送りません）' : failed ? '<b class="warnt">送れませんでした</b>' : `送信済み ${stamp(at)}`;
    const btn = SV.env === 'live' || b.source === 'manual' ? ` <button type="button" class="link" data-act="invite">${at ? 'もう一度送る' : 'いますぐ送る'}</button>` : '';
    return `<p class="sub">案内メール（${esc(b.email)}）：${st}${btn}</p>`;
  }
  function person(b, m) {
    const c = Store.check(m, b), e = m.entry, G = e.guardian, info = [], act = [];
    info.push(`体調申告：${c.doctor ? `<b>医師の診断が必要</b>（${why(c)}）` : `問題なし${c.senior ? '（45歳以上、欄目Bはすべて「否」）' : ''}`}`);
    if (c.bad) info.push('<b>現在の健康状態：不良</b>');
    if (c.minor) info.push(`保護者：${G && G.signedAt ? `${esc(G.name)}（${esc(G.rel)}）${stamp(G.signedAt)} 署名済み` : '<b>まだ署名していません</b>'}`);
    if (e.p.flight === 'none') info.push('帰りの飛行機：未定・乗らない');
    else if (e.p.flight) info.push(`帰りの飛行機：${md(e.p.flight.slice(0, 10))} ${esc(e.p.flight.slice(11, 16))}`);
    if (e.p.org === 'card' || (e.p.org && e.p.org !== 'none')) info.push(`ライセンス：あり${e.p.level ? `（${esc(e.p.level)}）` : ''}${e.p.lastDive ? `　最後に潜った年月 ${esc(e.p.lastDive)}` : ''}`);
    info.push(`緊急連絡先：${esc(e.p.emName)}（${esc(e.p.emRel)}）${e.p.emTel ? ' ' + esc(e.p.emTel) : ''}　提出：${stamp(e.submittedAt)}`);
    if (c.cert === 'received') act.push(`<button type="button" class="btn small" data-cert="${esc(m.id)}">診断書を確認する</button>`);
    if (c.cert === 'ok' || c.cert === 'ng') act.push(`<button type="button" class="btn line small" data-cert="${esc(m.id)}">診断書を見る</button>`);
    if (c.todo.includes('guardian') && (!SV.on || m.glink)) act.push(`<button type="button" class="btn small" data-glink="${esc(m.id)}">保護者用リンクをコピー</button>`);
    if (c.cert === 'waiting' && (!SV.on || m.clink)) act.push(`<button type="button" class="btn small" data-clink="${esc(m.id)}">診断書用リンクをコピー</button>`);
    act.push(`<button type="button" class="btn line small" data-pdf="${esc(m.id)}">PDFを見る</button>`);
    if (SV.on && e.hasLicense) act.push(`<button type="button" class="btn line small" data-lic="${esc(m.id)}">ライセンスの写真</button>`);
    return `<li><div class="who"><h3>${esc(e.p.name)}<small>${esc(e.p.roma)}　${c.age}歳</small></h3><div class="tags">${tagsOf(c)}</div><ul class="info">${info.map(x => `<li>${x}</li>`).join('')}</ul></div><div class="acts">${act.join('')}</div></li>`;
  }
  const MSG = [
    b => `${b.leader} 您好：\n感謝您預約黑潮潛水（${md(b.date, 0)} ${b.time}，${b.members.length} 位）。\n請將以下連結轉傳給同行者，每位參加者在出發前各填寫一份參加同意書。\n${link(b)}\n若健康問卷顯示需要醫師診斷，請盡早就醫，並上傳診斷書。`,
    b => `${b.leader} 您好：\n感谢您预约黑潮潜水（${md(b.date, 1)} ${b.time}，${b.members.length} 位）。\n请将以下链接转发给同行者，每位参加者在出发前各填写一份参加同意书。\n${link(b)}\n若健康问卷显示需要医师诊断，请尽早就医，并上传诊断书。`,
    b => `${b.leader} 様\nこの度は黒潮潜水をご予約いただき、ありがとうございます（${md(b.date)} ${b.time}、${b.members.length}名様）。\n下のリンクを同行の皆さまにお送りいただき、ご参加の方お一人ずつ、事前に同意書をご記入ください。\n${link(b)}\n体調申告で医師の診断が必要になった方は、お早めに受診のうえ、診断書をお送りください。`,
  ];
  // 催促の文面：予約の言語（繁體・简体・日本語）で作る
  const remind = b => {
    const s = Store.stats(b), l = Math.max(0, ['hant', 'hans', 'ja'].indexOf(b.lang)), d = md(b.date, l);
    return [`${b.leader} 您好：\n${d} 的潛水活動，${s.size} 位中還有 ${s.none} 位尚未填寫參加同意書。\n麻煩您將以下連結轉傳給還沒填寫的同行者，每人約需 5 分鐘。\n${link(b)}`,
      `${b.leader} 您好：\n${d} 的潜水活动，${s.size} 位中还有 ${s.none} 位尚未填写参加同意书。\n麻烦您将以下链接转发给还没填写的同行者，每人约需 5 分钟。\n${link(b)}`,
      `${b.leader} 様\n${d} のご参加について、${s.size}名中 ${s.none}名の参加同意書がまだ届いていません。\nお手数ですが、まだのご同行者様へ下のリンクをお送りください（お一人5分ほどです）。\n${link(b)}`][l];
  };
  const invite = b => `<div class="invite"><div><div class="seg">${['繁體', '简体', '日本語'].map((l, i) => `<button type="button" data-mlang="${i}" aria-pressed="${S.lang === i}">${l}</button>`).join('')}</div><textarea id="msg" rows="8" readonly aria-label="案内文">${esc(MSG[S.lang](b))}</textarea><button type="button" class="btn small" data-act="msg">案内文をコピー</button> <a class="btn line small" href="${esc(link(b))}" target="_blank" rel="noopener">お客様の画面を開く</a></div><figure>${UI.qr(link(b))}<figcaption>当日の受付でも使えます</figcaption></figure></div>`;

  // ---- 当日の一覧（担当インストラクター用） ----
  function day() {
    const ds = dates(); if (!ds.length) return '<h1>当日の一覧</h1><p class="lead">これからの予約はまだありません。</p>';
    if (!ds.includes(S.date)) S.date = (qs.get('date') && ds.includes(qs.get('date')) && qs.get('date')) || ds.find(x => Store.diffDays(x, Store.today()) >= 0) || ds[ds.length - 1];
    const level = c => (c.todo.length || c.bad || c.doctor ? 0 : c.minor ? 1 : 2); // 確認が必要な方を上に
    return `<div class="dayhead"><h1>当日の一覧　${md(S.date)}</h1><button type="button" class="btn line small" data-act="print">印刷する</button></div>
      <div class="seg dates">${ds.map(d => `<button type="button" data-date="${d}" aria-pressed="${d === S.date}">${md(d)}</button>`).join('')}</div>
      ${onDate(S.date).map(b => {
        const s = Store.stats(b), ms = b.members.filter(m => m.entry).map(m => ({ m, c: Store.check(m, b) })).sort((x, y) => level(x.c) - level(y.c));
        return `<section class="dive"><h2>${esc(b.time)}　${esc(course(b))}<small>${esc(b.leader)} 様　${s.size}名中${s.submitted}名提出</small></h2>
          ${ms.length ? `<table><thead><tr><th>お名前・年齢</th><th>健康状態</th><th>病歴・診断書</th><th>不安な点</th></tr></thead><tbody>${ms.map(({ m, c }) => {
            const p = m.entry.p, cert = { waiting: '診断書待ち', received: '診断書の確認待ち', ok: '診断書 確認済み', ng: '参加不可' }[c.cert];
            return `<tr class="${level(c) ? '' : 'hot'}"><td data-l="お名前"><b>${esc(p.name)}</b> ${c.age}歳${c.minor ? `<br><span class="tag ${c.todo.includes('guardian') ? 'k-guardian' : 'plain'}">未成年${c.todo.includes('guardian') ? '・保護者の署名待ち' : ''}</span>` : ''}</td><td data-l="健康状態">${c.bad ? '<span class="tag k-none">不良</span>' : '良好'}</td><td data-l="病歴・診断書">${c.doctor ? `${c.reasons.map(r => esc(r.ja)).join('、')}<br><span class="tag ${c.cert === 'ok' ? 'ok' : c.cert === 'ng' ? 'k-ng' : 'k-cert'}">${cert}</span>` : 'なし'}</td><td data-l="不安な点">${(p.anx || []).map(k => esc((I18N.OPT.anx[k] || [k, k, k])[J])).join('、') || 'なし'}</td></tr>`;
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
    if (SV.on) return noticeServer();
    const ns = Store.notices(db); S.notice = Math.min(S.notice, ns.length - 1); const n = ns[S.notice];
    if (!n) return '<h1>社内通知</h1><p>これからの予約がないため、送る予定の通知はありません。</p>';
    const m = message(n);
    return `<h1>社内通知</h1><p class="lead">参加日の1週間前と前日の12:00に、LINEとメールへ同じ内容を送ります。病歴の内容は通知には載せません。下は、いまの提出状況で送られる内容です。</p>
      <div class="split"><div class="bookings">${ns.map((x, i) => `<button type="button" class="bk nt" data-notice="${i}" aria-pressed="${i === S.notice}"><span class="tm">${md(x.on)}<br>${x.time}</span><span class="nm"><b>${x.kind === 'eve' ? '前日の通知' : '1週間前の通知'}</b><small>参加日 ${md(x.date)}</small></span><span class="ct">${x.open ? `<b class="warnt">対応待ち ${x.open}名</b>` : '<b class="okt">全員完了</b>'}</span></button>`).join('')}</div>
      <div class="previews" id="detail"><section><h2>LINEグループ</h2><div class="line"><p class="lg">${esc(db.settings.lineGroup)}</p><div class="bubble"><b>${esc(m.subject)}</b>\n\n${esc(m.body)}</div><time>${n.time}</time></div></section>
      <section><h2>メール</h2><article class="mail"><dl><div><dt>宛先</dt><dd>${esc(db.settings.notifyTo)}</dd></div><div><dt>件名</dt><dd><b>${esc(m.subject)}</b></dd></div></dl><pre>${esc(m.body)}</pre></article></section></div></div>`;
  }
  function noticeServer() {
    const N = SV.notices;
    if (!N) return '<h1>社内通知</h1><p>読み込んでいます…</p>';
    const lead = `<h1>社内通知</h1><p class="lead">毎日12:00に、明日と1週間後の提出状況を1通にまとめて、LINEとメールへ送ります（その日に予約がなければ送りません）。病歴の内容は通知には載せません。下は、いまの提出状況で送られる内容です。</p>`;
    const warn = [!N.line ? 'LINEの設定がまだです（「設定」タブ）' : '', !N.mail.length ? '通知を受け取るメールアドレスがまだです（「設定」タブ）' : ''].filter(Boolean);
    const w = warn.length ? `<p class="note warnt">${warn.map(esc).join('<br>')}</p>` : '';
    const ns = N.notices; S.notice = Math.max(0, Math.min(S.notice, ns.length - 1)); const n = ns[S.notice];
    if (!n) return lead + w + '<p>これから2週間、送る予定の通知はありません。</p>';
    return lead + w + `<div class="split"><div class="bookings">${ns.map((x, i) => `<button type="button" class="bk nt" data-notice="${i}" aria-pressed="${i === S.notice}"><span class="tm">${md(x.on)}<br>${x.time}</span><span class="nm"><b>${rel(x.on) === '今日' ? '今日の通知' : rel(x.on) + 'の通知'}</b><small>明日・1週間後の予約</small></span><span class="ct">${x.open ? `<b class="warnt">対応待ち ${x.open}名</b>` : '<b class="okt">全員完了</b>'}</span></button>`).join('')}</div>
      <div class="previews" id="detail"><section><h2>LINEグループ</h2><div class="line"><div class="bubble"><b>${esc(n.subject)}</b>\n\n${esc(n.body)}</div><time>${n.time}</time></div></section>
      <section><h2>メール</h2><article class="mail"><dl><div><dt>宛先</dt><dd>${esc(N.mail.join(', ') || '（未設定）')}</dd></div><div><dt>件名</dt><dd><b>${esc(n.subject)}</b></dd></div></dl><pre>${esc(n.body)}</pre></article></section></div></div>`;
  }

  // ---- 予約の登録・設定 ----
  const add = () => SV.on ? addServer() : `<h1>予約の登録</h1><p class="lead">登録すると、お客様に送る案内文とリンクができます。同行者のお名前は不要です。Rezioの承認後は、この入力を自動にできる見込みです。</p>
    <form id="addform" class="card"><div class="row"><div class="f"><label for="n-ref">予約番号</label><input id="n-ref" required maxlength="24" placeholder="例：R-10270"></div><div class="f"><label for="n-ch">予約の経路</label><select id="n-ch">${Object.entries(Store.CHANNELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
    <div class="row"><div class="f"><label for="n-date">参加日</label><input id="n-date" type="date" required min="${Store.today()}" value="${Store.addDays(Store.today(), 7)}"></div><div class="f"><label for="n-time">開始時刻</label><input id="n-time" type="time" required value="08:30"></div></div>
    <div class="row"><div class="f"><label for="n-leader">代表者名</label><input id="n-leader" required maxlength="40"></div><div class="f"><label for="n-size">人数</label><input id="n-size" type="number" min="1" max="30" value="4" required></div></div>
    <div class="f"><label for="n-course">コース</label><select id="n-course">${Object.entries(Store.COURSES).map(([k, v]) => `<option value="${k}">${v[J]}</option>`).join('')}</select></div><button class="btn">登録する</button></form>`;
  const addServer = () => `<h1>予約の登録</h1><p class="lead">Rezioに入っていない予約（電話・店頭、ほかのOTAなど）をここで登録します。登録すると、お客様に送る案内文とリンクができます。同行者のお名前は不要です。</p>
    <form id="addform" class="card"><div class="row"><div class="f"><label for="n-ref">予約番号（空欄なら自動）</label><input id="n-ref" maxlength="40" placeholder="例：KK-883120"></div><div class="f"><label for="n-ch">予約の経路</label><select id="n-ch"><option value="ota">その他のOTA</option><option value="phone">電話・店頭</option><option value="kkday">KKday</option><option value="site">自社サイト</option></select></div></div>
    <div class="row"><div class="f"><label for="n-date">参加日</label><input id="n-date" type="date" required min="${Store.today()}" value="${Store.addDays(Store.today(), 7)}"></div><div class="f"><label for="n-time">開始時刻</label><input id="n-time" type="time" required value="08:30"></div></div>
    <div class="row"><div class="f"><label for="n-leader">代表者名</label><input id="n-leader" required maxlength="60"></div><div class="f"><label for="n-size">人数</label><input id="n-size" type="number" min="1" max="30" value="2" required></div></div>
    <div class="row"><div class="f"><label for="n-kind">メニューの種類</label><select id="n-kind"><option value="dive">ダイビング（11歳から）</option><option value="snorkel">スノーケル（9歳から）</option></select></div><div class="f"><label for="n-menu">メニュー名（任意）</label><input id="n-menu" maxlength="100" placeholder="例：體驗潛水"></div></div>
    <div class="row"><div class="f"><label for="n-mail">代表者のメール（任意。入れると記入のご案内を自動で送ります）</label><input id="n-mail" type="email" maxlength="190"></div><div class="f"><label for="n-lang">お客様の言語</label><select id="n-lang"><option value="hant">繁體</option><option value="hans">简体</option><option value="ja">日本語</option></select></div></div>
    <button class="btn">登録する</button></form>`;
  const set = () => SV.on ? setServer() : `<h1>設定</h1><form id="setform" class="card"><div class="f"><label for="s-inst">書類に入れるインストラクターの姓</label><input id="s-inst" required maxlength="60" value="${esc(db.settings.instructors)}"><p class="note">すべての書類の「教練」の欄に、同じ内容が入ります。当日に担当が変わっても直す必要はありません。</p></div>
    <div class="f"><label for="s-line">通知を送るLINEグループ</label><input id="s-line" required maxlength="40" value="${esc(db.settings.lineGroup)}"></div><div class="f"><label for="s-mail">通知を送るメールアドレス</label><input id="s-mail" type="email" required value="${esc(db.settings.notifyTo)}"></div><button class="btn">保存する</button></form>
    <section class="card"><h2>確認用のデータ</h2><p>記入した内容を消して、最初の見本の状態に戻します。</p><button type="button" class="btn line" data-act="reset">最初の状態に戻す</button></section>`;
  function setServer() {
    const G = SV.settings;
    if (!G) return '<h1>設定</h1><p>読み込んでいます…</p>';
    const on = v => v ? '<b class="okt">設定済み</b>' : '<b class="warnt">未設定</b>';
    const last = k => G.last && G.last[k] ? `${stamp(G.last[k].at)}（${esc(G.last[k].detail)}）` : 'まだありません';
    const secret = (id, label, has, note) => `<div class="f"><label for="${id}">${label}　${on(has)}</label><input id="${id}" type="password" autocomplete="off" maxlength="500" placeholder="${has ? '変えるときだけ入力' : '貼り付けてください'}">${note ? `<p class="note">${note}</p>` : ''}</div>`;
    return `<h1>設定</h1>
    <form id="setform" class="card"><h2>書類と通知</h2>
      <div class="f"><label for="s-inst">書類に入れるインストラクターの姓</label><input id="s-inst" maxlength="60" value="${esc(G.instructors)}"><p class="note">すべての書類の「教練」の欄に、同じ内容が入ります。当日に担当が変わっても直す必要はありません。</p></div>
      <div class="f"><label for="s-mail">社内通知を受け取るメールアドレス</label><textarea id="s-mail" rows="2" maxlength="1000">${esc(G.notify_emails)}</textarea><p class="note">複数のときは「,」で区切ります。送信元は ${esc(G.mail_from)} です。</p></div>
      <label class="check"><input type="checkbox" id="s-guest" ${G.guest_mail !== '0' ? 'checked' : ''}><span>お客様へ自動メールを送る（記入のご案内、未提出のご案内、診断書のご案内）</span></label>
      <div class="f"><label for="s-reply">お客様が返信したときの宛先（空欄なら ${esc(G.mail_from)}）</label><input id="s-reply" type="email" maxlength="190" value="${esc(G.mail_reply_to)}"></div>
      <button class="btn">保存する</button></form>
    <form id="lineform" class="card"><h2>LINE（社内通知）</h2>
      ${secret('s-ltoken', 'チャネルアクセストークン（長期）', G.line_token, 'LINE Developers の「Messaging API設定」タブの一番下で発行します。')}
      ${secret('s-lsecret', 'チャネルシークレット', G.line_secret, 'LINE Official Account Manager の「設定」→「Messaging API」にある「Channel secret」です。')}
      <div class="f"><span class="lbl">Webhook URL（LINE の「Messaging API」の設定に貼り付けます）</span><p><code>${esc(G.webhook)}</code> <button type="button" class="link" data-act="copyhook">コピー</button></p></div>
      <div class="f"><span class="lbl">通知を送るグループ　${on(G.line_group)}</span><p class="note">設定のあと、通知を受け取るLINEグループで「通知設定」と送信すると、そのグループに決まります。${G.line_group ? ' <button type="button" class="link" data-act="cleargroup">グループを選び直す</button>' : ''}</p></div>
      <button class="btn">保存する</button></form>
    <section class="card"><h2>通知のテスト</h2><p>いますぐテストの通知を1通送ります。</p><button type="button" class="btn line" data-test="line">LINEに送る</button> <button type="button" class="btn line" data-test="mail">メールに送る</button>
      <p class="note">最後のLINE通知：${last('notify_line')}<br>最後のメール通知：${last('notify_mail')}<br>定期処理の最終実行：${esc(G.cron || 'まだ動いていません')}</p></section>
    <form id="rezioform" class="card"><h2>Rezio（予約の取り込み）</h2>
      ${secret('s-rstore', 'ストアUUID', G.rezio_store, '')}${secret('s-rkey', 'APIキー', G.rezio_key, 'Rezio の管理画面「マイプラン → APIキー」にあります。')}
      <p class="note">30分ごとに、参加日が今日から60日先までの予約を取り込みます。最後の取り込み：${last('rezio_sync')}</p><button class="btn">保存する</button> <button type="button" class="btn line" data-act="rezio">いますぐ取り込む</button></form>
    <form id="pwform" class="card"><h2>管理画面のパスワード</h2>
      <div class="f"><label for="pw-old">いまのパスワード</label><input id="pw-old" type="password" autocomplete="current-password" required></div>
      <div class="f"><label for="pw-new">新しいパスワード（8文字以上）</label><input id="pw-new" type="password" autocomplete="new-password" minlength="8" required></div>
      <button class="btn">変更する</button></form>`;
  }

  function loginView(msg) {
    app.innerHTML = `${SV.env === 'test' ? '<div class="demobar">テスト用のサイトです。</div>' : ''}<header class="top admin"><span class="brand">${UI.FLAG}<span>黒潮潜水 同意書の管理</span></span></header>
      <main class="admin-main"><form id="loginform" class="card"><h1>ログイン</h1>${msg ? `<p class="note warnt">${esc(msg)}</p>` : ''}
      <div class="f"><label for="l-id">ID</label><input id="l-id" autocomplete="username" required autocapitalize="off"></div>
      <div class="f"><label for="l-pw">パスワード</label><input id="l-pw" type="password" autocomplete="current-password" required></div>
      <button class="btn wide">ログイン</button></form></main>`;
    const f = $('#l-id'); if (f) f.focus();
  }

  function render(keep) {
    const y = scrollY;
    if (!SV.on) db = Store.load();
    const bar = SV.on ? (SV.env === 'test' ? 'テスト用のサイトです。名前などはすべて架空のものを入れてください。' : '') : '確認用の画面です。サーバーとの接続前のため、データはこの端末の中だけに保存されます。表示している予約とお客様は、すべて架空のものです。';
    const brand = SV.on ? `<span class="brand">${UI.FLAG}<span>黒潮潜水 同意書の管理</span></span><span class="who-in">${esc((SV.staff && SV.staff.name) || '')} <button type="button" class="link" data-act="logout">ログアウト</button></span>` : `<a class="brand" href="index.html">${UI.FLAG}<span>黒潮潜水 同意書の管理</span></a>`;
    app.innerHTML = `${bar ? `<div class="demobar">${esc(bar)}</div>` : ''}
      <header class="top admin">${brand}</header>
      <nav class="tabs" aria-label="管理画面">${Object.entries(TABS).map(([k, v]) => `<button type="button" data-tab="${k}" aria-current="${k === S.tab ? 'page' : 'false'}">${v}</button>`).join('')}</nav>
      <main class="admin-main">${{ list, day, notice, add, set }[S.tab]()}</main><dialog id="dlg"></dialog>`;
    scrollTo(0, keep ? y : 0);
  }
  // タブを開いたときに読み込むもの（サーバーのみ）
  async function openTab(tab) {
    S.tab = tab; render();
    if (!SV.on) return;
    try {
      if (tab === 'notice') { SV.notices = await call('notices'); render(true); }
      else if (tab === 'set') { SV.settings = await call('settings'); render(true); }
      else await refresh(true);
    } catch (e) { /* call の中で知らせています */ }
  }
  const narrow = () => matchMedia('(max-width:900px)').matches && $('#detail') && $('#detail').scrollIntoView();
  function certDialog(id) {
    const b = Store.booking(db, S.ref), m = Store.member(b, id), c = Store.check(m, b), d = $('#dlg'), name = m.entry.p.name;
    const img = SV.on ? fileUrl(id, 'cert') : (m.entry.cert.photo || samplePhoto(name));
    d.innerHTML = `<h2>${esc(name)} 様の診断書</h2><p>${why(c)}<br>受領 ${stamp(m.entry.cert.receivedAt)}</p><a href="${esc(img)}" target="_blank" rel="noopener"><img src="${esc(img)}" alt="診断書の写真"></a><p class="note">醫囑に「可以潛水」「可以浮潛」と書かれているかをご確認ください。</p><div class="acts"><button type="button" class="btn" data-judge="ok" data-id="${esc(id)}">確認済み（参加できる）にする</button><button type="button" class="btn line" data-judge="ng" data-id="${esc(id)}">参加不可にする</button><button type="button" class="link" data-act="close">閉じる</button></div>`;
    d.showModal();
  }
  function editDialog(b) {
    const d = $('#dlg');
    d.innerHTML = `<h2>予約の変更</h2><p class="sub">${esc(b.ref)}</p><form id="editform">
      <div class="row"><div class="f"><label for="e-date">参加日</label><input id="e-date" type="date" required value="${esc(b.date)}"></div><div class="f"><label for="e-time">開始時刻</label><input id="e-time" type="time" value="${esc(b.time)}"></div></div>
      <div class="row"><div class="f"><label for="e-leader">代表者名</label><input id="e-leader" required maxlength="60" value="${esc(b.leader)}"></div><div class="f"><label for="e-pax">人数</label><input id="e-pax" type="number" min="1" max="30" required value="${b.pax}"></div></div>
      <div class="f"><label for="e-menu">メニュー名</label><input id="e-menu" maxlength="100" value="${esc(b.menu)}"></div>
      <label class="check"><input type="checkbox" id="e-cancel" ${live(b) ? '' : 'checked'}><span>キャンセルされた予約にする</span></label>
      ${b.source === 'rezio' ? '<p class="note">Rezioの予約は、30分ごとの取り込みでRezioの内容に戻ります。変更はRezio側で行ってください。</p>' : ''}
      <div class="acts"><button class="btn">保存する</button><button type="button" class="link" data-act="close">閉じる</button></div></form>`;
    d.showModal();
  }
  async function act(fn, done) {
    try { await fn(); if (done) UI.toast(done); } catch (e) {
      if (e.message === 'login') return;
      UI.toast({ dup: 'この予約番号は登録済みです', pax: '提出済みの人数より少なくはできません', invalid: '入力内容をご確認ください', not_set: 'まだ設定されていません', line_400: 'LINEに送れませんでした（グループかトークンをご確認ください）', line_401: 'LINEのトークンが正しくありません', mail: 'メールを送れませんでした', bad_login: 'パスワードが違います', short: 'パスワードは8文字以上にしてください', no_email: 'メールアドレスがありません', test_only: 'テスト用サイトでは、管理画面で登録した予約にだけ送ります' }[e.code] || 'うまくいきませんでした。もう一度お試しください');
    }
  }
  app.addEventListener('click', ev => {
    const el = ev.target.closest('button'); if (!el) return;
    const d = el.dataset, b = Store.booking(db, S.ref), mem = id => Store.member(b, id);
    if (d.tab) openTab(d.tab);
    else if (d.ref) { S.ref = d.ref; render(true); narrow(); }
    else if (d.date) { S.date = d.date; render(true); }
    else if (d.notice) { S.notice = +d.notice; render(true); narrow(); }
    else if (d.mlang) { S.lang = +d.mlang; S.sendOpen = true; render(true); }
    else if (d.cert) certDialog(d.cert);
    else if (d.judge) {
      if (SV.on) act(async () => { await call('cert', { p: d.id, status: d.judge }); $('#dlg').close(); await refresh(true); }, d.judge === 'ok' ? '確認済みにしました' : '参加不可にしました');
      else { Object.assign(mem(d.id).entry.cert, { status: d.judge, checkedAt: UI.now() }); Store.save(db); $('#dlg').close(); render(true); UI.toast(d.judge === 'ok' ? '確認済みにしました' : '参加不可にしました'); }
    }
    else if (d.glink) UI.copy(SV.on ? mem(d.glink).glink : UI.personalUrl('guardian.html', b, mem(d.glink)), '保護者用リンクをコピーしました');
    else if (d.clink) UI.copy(SV.on ? mem(d.clink).clink : UI.personalUrl('certificate.html', b, mem(d.clink)), '診断書用リンクをコピーしました');
    else if (d.pdf) UI.openPdf(el, () => Pdf.all(mem(d.pdf), b, db.settings.instructors), SV.on && new URL(fileUrl(d.pdf, 'pdf'), location.href).href);
    else if (d.lic) window.open(fileUrl(d.lic, 'license'), '_blank');
    else if (d.test) act(() => call('notify_test', { to: d.test }), d.test === 'line' ? 'LINEに送りました' : 'メールを送りました');
    else if (d.act === 'remind') UI.copy(remind(b), '催促の文面をコピーしました');
    else if (d.act === 'msg') UI.copy($('#msg').value, '案内文をコピーしました');
    else if (d.act === 'print') print();
    else if (d.act === 'close') $('#dlg').close();
    else if (d.act === 'edit') editDialog(b);
    else if (d.act === 'invite') act(async () => { await call('invite', { id: b.id }); await refresh(true); }, '案内メールを送りました');
    else if (d.act === 'rezio') { el.disabled = true; act(async () => { try { const r = await call('rezio_sync', {}); UI.toast(`取り込みました（新しい予約 ${r.added}件・変更 ${r.updated}件・キャンセル ${r.cancelled}件）`); } finally { await openTab('set'); } }); }
    else if (d.act === 'copyhook') UI.copy(SV.settings.webhook, 'コピーしました');
    else if (d.act === 'cleargroup') { if (confirm('通知を送るグループを選び直しますか？')) act(async () => { await call('settings', { clear: ['line_group_id'] }); await openTab('set'); }, '選び直せるようにしました'); }
    else if (d.act === 'logout') act(async () => { await call('logout', {}); SV.staff = null; loginView(); });
    else if (d.act === 'reset') { Store.reset(); I18N.set('ja'); S.ref = S.date = ''; S.tab = 'list'; render(); UI.toast('最初の状態に戻しました'); }
  });
  app.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('send')) S.sendOpen = ev.target.open; }, true);
  app.addEventListener('submit', ev => {
    ev.preventDefault();
    const id = ev.target.id, v = s => $(s).value.trim();
    if (id === 'loginform') return act(async () => {
      try { await call('login', { login: v('#l-id'), pass: $('#l-pw').value }); }
      catch (e) { if (e.code === 'bad_login' || e.code === 'locked') { loginView(e.code === 'locked' ? '何度もまちがえたため、15分ほどログインできません。' : 'IDかパスワードが違います。'); return; } throw e; }
      await reload(); render();
    });
    if (!SV.on) {
      if (id === 'setform') { Object.assign(db.settings, { instructors: v('#s-inst'), lineGroup: v('#s-line'), notifyTo: v('#s-mail') }); Store.save(db); UI.toast('保存しました'); return; }
      const ref = v('#n-ref').toUpperCase(), leader = v('#n-leader');
      if (!Store.norm(ref)) return UI.toast('予約番号は英数字で入力してください');
      if (Store.booking(db, ref)) return UI.toast('この予約番号は登録済みです');
      if (!leader) return UI.toast('代表者名を入力してください');
      const n = Math.min(30, Math.max(1, +$('#n-size').value || 1)), mid = 'n' + Date.now().toString(36) + '-';
      db.bookings.push({ ref, channel: $('#n-ch').value, leader, date: $('#n-date').value, time: $('#n-time').value, course: $('#n-course').value, members: Array.from({ length: n }, (_, i) => ({ id: mid + i, entry: null })) });
      Store.save(db); S.tab = 'list'; S.ref = ref; S.sendOpen = true; render(); UI.toast('登録しました。案内文をお客様に送れます'); narrow();
      return;
    }
    if (id === 'setform') act(async () => { await call('settings', { instructors: v('#s-inst'), notify_emails: v('#s-mail'), guest_mail: $('#s-guest').checked ? '1' : '0', mail_reply_to: v('#s-reply') }); await openTab('set'); }, '保存しました');
    else if (id === 'lineform') act(async () => { await call('settings', { line_token: v('#s-ltoken'), line_secret: v('#s-lsecret') }); await openTab('set'); }, '保存しました');
    else if (id === 'rezioform') act(async () => { await call('settings', { rezio_store: v('#s-rstore'), rezio_key: v('#s-rkey') }); await openTab('set'); }, '保存しました');
    else if (id === 'pwform') act(async () => { await call('password', { old: $('#pw-old').value, new: $('#pw-new').value }); $('#pwform').reset(); }, 'パスワードを変更しました');
    else if (id === 'addform') act(async () => {
      const r = await call('booking', { ref: v('#n-ref'), channel: $('#n-ch').value, date: $('#n-date').value, time: $('#n-time').value, leader: v('#n-leader'), pax: +$('#n-size').value, kind: $('#n-kind').value, menu: v('#n-menu'), email: v('#n-mail'), lang: $('#n-lang').value });
      await reload(); S.tab = 'list'; S.ref = r.ref; S.sendOpen = true; S.lang = { hant: 0, hans: 1, ja: 2 }[$('#n-lang').value] || 0; render(); narrow();
    }, '登録しました。案内文をお客様に送れます');
    else if (id === 'editform') {
      const b = Store.booking(db, S.ref);
      act(async () => { await call('booking_edit', { id: b.id, date: $('#e-date').value, time: $('#e-time').value, leader: v('#e-leader'), pax: +$('#e-pax').value, menu: v('#e-menu'), status: $('#e-cancel').checked ? 'cancelled' : 'active' }); $('#dlg').close(); await refresh(true); }, '保存しました');
    }
  });
  addEventListener('storage', () => { if (!SV.on && !$('#dlg[open]') && S.tab !== 'add' && S.tab !== 'set') render(true); }); // お客様の画面を別のタブで送信したとき
  // 画面に戻ってきたとき、最新の提出状況にする
  document.addEventListener('visibilitychange', () => { if (SV.on && SV.staff && document.visibilityState === 'visible' && (S.tab === 'list' || S.tab === 'day') && !$('#dlg[open]')) refresh(true).catch(() => {}); });

  // サーバーがあるか確かめてから始めます
  (async () => {
    let me = null;
    try { const r = await fetch('api/admin.php?a=me', { credentials: 'same-origin', cache: 'no-store' }); if (r.ok && /json/.test(r.headers.get('content-type') || '')) me = await r.json(); } catch (e) { /* サーバーなし */ }
    if (!me || typeof me.login !== 'boolean') { render(); return; }
    SV.on = true; SV.env = me.env;
    if (!me.login) { loginView(); return; }
    try { await reload(); } catch (e) { return; }
    if (S.tab === 'notice' || S.tab === 'set') openTab(S.tab); else render();
  })();
})();
