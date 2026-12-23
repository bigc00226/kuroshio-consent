<?php
// 管理画面の API（スタッフのログインが必要）。a= で操作を選ぶ。
//   GET  me                         ログインしているか
//   POST login {login, pass} / logout
//   GET  data [&from=&to=]          予約と提出状況（管理画面の形）
//   GET  file &p=参加者 &kind=pdf|med|cert|license   保存したファイルを見る（記録を残す）
//   POST cert {p, status: ok|ng|received}             診断書の確認
//   POST booking {ref?, date, time, pax, leader, kind, menu, channel, email, tel, lang}  予約の手入力
//   POST booking_edit {id, date, time, pax, leader, menu, status}
//   GET  settings / POST settings {...}               秘密の値は返さない（入っているかどうかだけ）
//   GET  notices                    これから送る社内通知の見本
//   POST notify_test {to: line|mail}
//   POST password {old, new}
//   POST rezio_sync                 Rezio の予約をいますぐ取り込む
//   POST invite {id}                代表者へ記入のご案内メールを（もう一度）送る
require __DIR__ . '/_boot.php';
$a = (string)($_GET['a'] ?? '');
$m = App::method('GET', 'POST');
if ($m === 'POST') Staff::checkPost();

if ($a === 'login' && $m === 'POST') {
    $d = App::input();
    $s = Staff::login(mb_substr(trim((string)($d['login'] ?? '')), 0, 60), (string)($d['pass'] ?? ''));
    App::json(['ok' => true, 'staff' => $s, 'env' => App::env()]);
}
if ($a === 'me') {
    $s = Staff::current();
    App::json(['login' => (bool)$s, 'staff' => $s ? ['login' => $s['login'], 'name' => $s['name']] : null, 'env' => App::env()]);
}
if ($a === 'logout' && $m === 'POST') {
    Staff::logout();
    App::json(['ok' => true]);
}

$staff = Staff::require();
$db = App::db();
$sid = (int)$staff['id'];
$log = function (string $action, ?string $target = null, ?string $detail = null) use ($db, $sid) {
    $db->prepare('INSERT INTO logs (staff_id, action, target, detail) VALUES (?, ?, ?, ?)')->execute([$sid, $action, $target, $detail === null ? null : mb_substr($detail, 0, 500)]);
};
$participant = function ($id) use ($db) {
    $st = $db->prepare('SELECT * FROM participants WHERE id = ? AND deleted_at IS NULL');
    $st->execute([(int)$id]);
    $p = $st->fetch();
    if (!$p) App::fail('not_found', 404);
    return $p;
};
$date = function ($s) {
    return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) && checkdate((int)substr($s, 5, 2), (int)substr($s, 8, 2), (int)substr($s, 0, 4)) ? $s : null;
};

// ---- 予約と提出状況 ----
if ($a === 'data' && $m === 'GET') {
    $today = App::today();
    $from = $date($_GET['from'] ?? '') ?: Board::addDays($today, -3);
    $to = $date($_GET['to'] ?? '') ?: Board::addDays($today, 90);
    $list = Board::bookings($from, $to);
    $pids = [];
    foreach ($list as $b) foreach ($b['people'] as $p) $pids[] = (int)$p['id'];
    $sig = $links = $glinks = $certAt = [];
    if ($pids) {
        $in = implode(',', $pids);
        foreach ($db->query("SELECT participant_id, signer_name, relation, signed_at, agreed_json FROM signatures WHERE role = 'guardian' AND participant_id IN ($in) ORDER BY id") as $r) $sig[(int)$r['participant_id']] = $r;
        foreach ($db->query("SELECT participant_id, url_key FROM guardian_links WHERE participant_id IN ($in) ORDER BY id") as $r) $glinks[(int)$r['participant_id']] = $r['url_key'];
        foreach ($db->query("SELECT participant_id, url_key FROM cert_links WHERE participant_id IN ($in) ORDER BY id") as $r) $links[(int)$r['participant_id']] = $r['url_key'];
        foreach ($db->query("SELECT participant_id, MAX(uploaded_at) AS at FROM files WHERE kind = 'cert' AND participant_id IN ($in) GROUP BY participant_id") as $r) $certAt[(int)$r['participant_id']] = $r['at'];
        $self = [];
        foreach ($db->query("SELECT participant_id, agreed_json FROM signatures WHERE role = 'self' AND participant_id IN ($in) ORDER BY id") as $r) $self[(int)$r['participant_id']] = $r['agreed_json'];
        $lic = [];
        foreach ($db->query("SELECT DISTINCT participant_id FROM files WHERE kind = 'license' AND participant_id IN ($in)") as $r) $lic[(int)$r['participant_id']] = true;
    }
    $out = [];
    foreach ($list as $b) {
        $members = [];
        foreach ($b['people'] as $p) {
            $id = (int)$p['id'];
            $med = json_decode($p['medical_json'], true);
            $g = null;
            if ($p['is_minor']) {
                $gs = $sig[$id] ?? null;
                $g = ['mode' => isset($glinks[$id]) ? 'remote' : 'here', 'name' => $gs ? $gs['signer_name'] : '', 'rel' => $gs ? (string)$gs['relation'] : '', 'signedAt' => $gs ? App::iso($gs['signed_at']) : null];
            }
            $members[] = ['id' => (string)$id, 'entry' => [
                'p' => json_decode($p['profile_json'], true), 'q' => $med['q'], 'box' => $med['box'], 'sig' => '', 'lang' => $p['lang'],
                'submittedAt' => App::iso($p['submitted_at']), 'signed' => isset($self[$id]) ? json_decode($self[$id], true) : [],
                'guardian' => $g, 'cert' => $p['needs_cert'] ? ['status' => $p['cert_status'], 'receivedAt' => App::iso($certAt[$id] ?? null)] : null,
                'hasLicense' => isset($lic[$id]),
            ], 'glink' => isset($glinks[$id]) ? Consent::linkUrl('guardian.html', 'g', $glinks[$id]) : '',
               'clink' => isset($links[$id]) ? Consent::linkUrl('certificate.html', 'c', $links[$id]) : ''];
        }
        // 予約人数より少ない分は「未提出」の枠
        for ($i = count($members); $i < (int)$b['pax']; $i++) $members[] = ['id' => 'x' . $b['id'] . '-' . $i, 'entry' => null];
        $out[] = [
            'id' => (int)$b['id'], 'ref' => $b['ref'], 'source' => $b['source'], 'channel' => (string)$b['channel'], 'leader' => (string)$b['leader_name'],
            'email' => (string)$b['leader_email'], 'tel' => (string)$b['leader_tel'], 'lang' => $b['lang'],
            'date' => $b['date'], 'time' => $b['time'] ? substr($b['time'], 0, 5) : '', 'course' => $b['menu_kind'], 'menu' => (string)$b['product_name'], 'label' => Board::menu($b),
            'option' => (string)$b['option_name'], 'pax' => (int)$b['pax'], 'status' => $b['status'], 'url' => Board::joinUrl($b), 'members' => $members,
            'urlSentAt' => App::iso($b['url_sent_at']),
        ];
    }
    App::json(['today' => $today, 'from' => $from, 'to' => $to, 'env' => App::env(), 'staff' => ['name' => $staff['name']],
        'settings' => ['instructors' => App::setting('instructors')], 'bookings' => $out]);
}

// ---- ファイルを見る ----
if ($a === 'file' && $m === 'GET') {
    $p = $participant($_GET['p'] ?? 0);
    $kinds = ['pdf' => ['signed_pdf'], 'med' => ['medical_pdf', 'signed_pdf'], 'cert' => ['cert'], 'license' => ['license']];
    $k = (string)($_GET['kind'] ?? '');
    if (!isset($kinds[$k])) App::fail('invalid', 422);
    $f = null;
    foreach ($kinds[$k] as $kind) {
        $st = $db->prepare('SELECT path, mime FROM files WHERE participant_id = ? AND kind = ? ORDER BY id DESC LIMIT 1');
        $st->execute([$p['id'], $kind]);
        $f = $st->fetch();
        if ($f) break;
    }
    $bin = $f ? App::readFile($f['path']) : null;
    if ($bin === null) App::fail('not_found', 404);
    $log('view_' . $k, 'participant:' . $p['id']);
    $name = 'consent-' . $p['id'] . '-' . $k . ($f['mime'] === 'application/pdf' ? '.pdf' : ($f['mime'] === 'image/png' ? '.png' : '.jpg'));
    header('Content-Type: ' . $f['mime']);
    header('Content-Disposition: inline; filename="' . $name . '"');
    header('Content-Length: ' . strlen($bin));
    header('Cache-Control: private, no-store');
    echo $bin;
    exit;
}

// ---- 診断書の確認 ----
if ($a === 'cert' && $m === 'POST') {
    $d = App::input();
    $p = $participant($d['p'] ?? 0);
    $status = (string)($d['status'] ?? '');
    if (!$p['needs_cert'] || !in_array($status, ['ok', 'ng', 'received'], true)) App::fail('invalid', 422);
    $db->prepare('UPDATE participants SET cert_status = ? WHERE id = ?')->execute([$status, $p['id']]);
    $log('set_cert_status', 'participant:' . $p['id'], $p['cert_status'] . ' -> ' . $status);
    App::json(['ok' => true]);
}

// ---- 予約の手入力・変更 ----
$bookingInput = function (array $d, bool $create) use ($date) {
    $o = [];
    $o['date'] = $date($d['date'] ?? '');
    $o['time'] = is_string($d['time'] ?? null) && preg_match('/^\d{2}:\d{2}$/', $d['time']) ? $d['time'] . ':00' : null;
    $o['pax'] = (int)($d['pax'] ?? 0);
    $o['leader'] = mb_substr(trim((string)($d['leader'] ?? '')), 0, 120);
    $o['menu'] = mb_substr(trim((string)($d['menu'] ?? '')), 0, 200);
    if (!$o['date'] || $o['pax'] < 1 || $o['pax'] > 30 || $o['leader'] === '') App::fail('invalid', 422);
    if ($create) {
        $o['kind'] = ($d['kind'] ?? '') === 'snorkel' ? 'snorkel' : 'dive';
        $o['channel'] = in_array($d['channel'] ?? '', ['site', 'kkday', 'ota', 'phone'], true) ? $d['channel'] : 'ota';
        $o['email'] = trim((string)($d['email'] ?? ''));
        if ($o['email'] !== '' && !filter_var($o['email'], FILTER_VALIDATE_EMAIL)) App::fail('invalid', 422, ['field' => 'email']);
        $o['tel'] = mb_substr(trim((string)($d['tel'] ?? '')), 0, 60);
        $o['lang'] = in_array($d['lang'] ?? '', ['hant', 'hans', 'ja'], true) ? $d['lang'] : 'hant';
        $o['ref'] = strtoupper(preg_replace('/[^0-9A-Za-z_-]/', '', (string)($d['ref'] ?? '')));
        if ($o['ref'] === '') $o['ref'] = 'M-' . date('ymd-His');
        $o['ref'] = substr($o['ref'], 0, 40);
    }
    return $o;
};
if ($a === 'booking' && $m === 'POST') {
    $o = $bookingInput(App::input(), true);
    if ($o['date'] < App::today()) App::fail('invalid', 422, ['field' => 'date']);
    $st = $db->prepare("SELECT COUNT(*) FROM bookings WHERE ref = ?");
    $st->execute([$o['ref']]);
    if ((int)$st->fetchColumn() > 0) App::fail('dup', 409);
    $key = App::key();
    $db->prepare("INSERT INTO bookings (ref, source, channel, product_name, menu_kind, date, time, pax, leader_name, leader_email, leader_tel, lang, url_key)
        VALUES (?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        ->execute([$o['ref'], $o['channel'], $o['menu'] !== '' ? $o['menu'] : null, $o['kind'], $o['date'], $o['time'], $o['pax'], $o['leader'], $o['email'] ?: null, $o['tel'] ?: null, $o['lang'], $key]);
    $id = (int)$db->lastInsertId();
    $log('booking_add', 'booking:' . $id, $o['ref']);
    App::json(['ok' => true, 'id' => $id, 'ref' => $o['ref'], 'url' => App::baseUrl() . 'join.html?k=' . $key]);
}
if ($a === 'booking_edit' && $m === 'POST') {
    $d = App::input();
    $b = Consent::bookingById((int)($d['id'] ?? 0));
    if (!$b) App::fail('not_found', 404);
    $o = $bookingInput($d, false);
    $status = ($d['status'] ?? '') === 'cancelled' ? 'cancelled' : 'active';
    if ($o['pax'] < Consent::activeCount((int)$b['id'])) App::fail('pax', 422);
    $db->prepare('UPDATE bookings SET date = ?, time = ?, pax = ?, leader_name = ?, product_name = ?, status = ? WHERE id = ?')
        ->execute([$o['date'], $o['time'], $o['pax'], $o['leader'], $o['menu'] !== '' ? $o['menu'] : $b['product_name'], $status, $b['id']]);
    if ($o['date'] !== $b['date']) Consent::reassess((int)$b['id']);
    $log('booking_edit', 'booking:' . $b['id'], $b['ref'] . ' ' . $status);
    App::json(['ok' => true]);
}

// ---- 設定 ----
const TEXT_SETTINGS = ['instructors', 'notify_emails', 'mail_reply_to', 'keep_years', 'guest_mail'];
const SECRET_SETTINGS = ['line_token', 'line_secret', 'rezio_store', 'rezio_key'];
if ($a === 'settings' && $m === 'GET') {
    $out = [];
    foreach (TEXT_SETTINGS as $k) $out[$k] = App::setting($k);
    foreach (SECRET_SETTINGS as $k) $out[$k] = App::setting($k) !== '';
    $out['line_group'] = App::setting('line_group_id') !== '';
    $out['webhook'] = App::baseUrl() . 'api/line.php';
    $out['mail_from'] = App::setting('mail_from');
    $st = $db->query("SELECT action, at, detail FROM logs WHERE action IN ('notify_line','notify_mail','rezio_sync','line_group') ORDER BY id DESC LIMIT 40");
    $last = [];
    foreach ($st->fetchAll() as $r) if (!isset($last[$r['action']])) $last[$r['action']] = ['at' => App::iso($r['at']), 'detail' => (string)$r['detail']];
    $out['last'] = $last;
    $out['cron'] = (string)@file_get_contents(App::dataDir() . '/cron-last.txt');
    App::json($out);
}
if ($a === 'settings' && $m === 'POST') {
    $d = App::input();
    foreach (TEXT_SETTINGS as $k) {
        if (!array_key_exists($k, $d)) continue;
        $v = mb_substr(trim((string)$d[$k]), 0, 1000);
        if ($k === 'notify_emails') $v = implode(', ', Board::emails($v));
        if ($k === 'mail_reply_to' && $v !== '' && !filter_var($v, FILTER_VALIDATE_EMAIL)) App::fail('invalid', 422, ['field' => $k]);
        if ($k === 'keep_years') $v = (string)max(1, min(10, (int)$v));
        if ($k === 'guest_mail') $v = $v === '1' ? '1' : '0';
        App::setSetting($k, $v);
    }
    // 秘密の値：空欄なら変えない。clear に名前があれば消す
    foreach (SECRET_SETTINGS as $k) {
        $v = trim((string)($d[$k] ?? ''));
        if ($v !== '') App::setSetting($k, mb_substr($v, 0, 500));
    }
    foreach ((array)($d['clear'] ?? []) as $k) {
        if (in_array($k, SECRET_SETTINGS, true) || $k === 'line_group_id') App::setSetting($k, '');
    }
    $log('settings', null, implode(',', array_keys($d)));
    App::json(['ok' => true]);
}

// ---- 社内通知 ----
if ($a === 'notices' && $m === 'GET') {
    $today = App::today();
    $out = [];
    $st = $db->prepare("SELECT COUNT(*) FROM logs WHERE action = 'notify_daily' AND target = ?");
    for ($i = 0; $i <= 14; $i++) {
        $on = Board::addDays($today, $i);
        if ($i === 0) {
            $st->execute([$on]);
            if ((int)$st->fetchColumn() > 0 || date('H:i') >= '12:05') continue; // 今日の分は送信済み
        }
        $dg = Board::digest($on);
        if ($dg) $out[] = ['on' => $on, 'time' => '12:00', 'subject' => $dg['subject'], 'body' => $dg['body'], 'open' => $dg['open']];
    }
    App::json(['notices' => $out, 'line' => App::setting('line_token') !== '' && App::setting('line_group_id') !== '', 'mail' => Board::emails(App::setting('notify_emails'))]);
}
if ($a === 'notify_test' && $m === 'POST') {
    $d = App::input();
    $text = "【同意書】テストの通知です。\nこの通知が届けば、設定は完了しています。\n" . App::baseUrl() . 'admin.html';
    $r = ($d['to'] ?? '') === 'line' ? Board::sendLine($text) : Board::sendMail('【同意書】テストの通知', $text);
    $log('notify_test', (string)($d['to'] ?? ''), $r['ok'] ? 'ok' : $r['error']);
    App::json($r, $r['ok'] ? 200 : 502);
}

if ($a === 'rezio_sync' && $m === 'POST') {
    $r = Rezio::sync();
    $log('rezio_manual', null, $r['ok'] ? 'ok' : $r['error']);
    App::json($r, $r['ok'] ? 200 : 502);
}
if ($a === 'invite' && $m === 'POST') {
    $d = App::input();
    $b = Consent::bookingById((int)($d['id'] ?? 0));
    if (!$b) App::fail('not_found', 404);
    if (!$b['leader_email']) App::fail('no_email', 422);
    if (App::env() !== 'live' && $b['source'] !== 'manual') App::fail('test_only', 422);
    $ok = Guest::sendInvite($b);
    $log('invite_manual', 'booking:' . $b['id'], $ok ? 'ok' : 'error');
    App::json(['ok' => $ok], $ok ? 200 : 502);
}

if ($a === 'password' && $m === 'POST') {
    $d = App::input();
    Staff::changePassword($sid, (string)($d['old'] ?? ''), (string)($d['new'] ?? ''));
    App::json(['ok' => true]);
}

App::fail('not_found', 404);
