<?php
// POST submit.php?k=予約の鍵（multipart）
//   data：JSON { lang, profile, medical:{q,box}, agreed:{shop,medical,safety,liability}, sig, guardian:{mode,name,rel,read,sig}, submittedAt }
//   pdf ：回答と署名を入れた4書類の PDF（画面で作ったもの）
// 判定は画面の結果を使わず、ここで Rules::assess をやり直して保存する。
require __DIR__ . '/_boot.php';
App::method('POST');

$b = Consent::bookingByKey($_GET['k'] ?? '');
if (!$b) App::fail('not_found', 404);
if (!Consent::open($b)) App::fail($b['status'] === 'active' ? 'closed' : 'cancelled', 409);

$d = App::input();
$lang = in_array($d['lang'] ?? '', ['hant', 'hans', 'ja'], true) ? $d['lang'] : 'hant';
$p = Consent::cleanProfile($d['profile'] ?? null);
$med = Consent::cleanMedical($d['medical'] ?? null);
if (!$p || !$med) App::fail('invalid', 422, ['field' => !$p ? 'profile' : 'medical']);

$a = Rules::assess(['birth' => $p['birth'], 'date' => $b['date'], 'course' => Consent::course($b), 'q' => $med['q'], 'box' => $med['box']]);
if (!$a['ok']) App::fail('not_eligible', 422, ['reason' => $a['reason'], 'age' => $a['age']]);
$minor = $a['minor'];
$q = Rules::medical($med['q'], $med['box'], $a['age'])['q']; // 45歳以上は2番を「是」にそろえる

$agreed = Consent::cleanAgreed($d['agreed'] ?? null, $minor);
if (!$agreed) App::fail('invalid', 422, ['field' => 'agreed']);
$sig = App::dataUrl($d['sig'] ?? null, ['image/png'], 400000);
if (!$sig) App::fail('invalid', 422, ['field' => 'sig']);

$g = null;
if ($minor) {
    $gi = is_array($d['guardian'] ?? null) ? $d['guardian'] : [];
    $mode = $gi['mode'] ?? '';
    if ($mode === 'here') {
        $read = is_array($gi['read'] ?? null) ? $gi['read'] : [];
        $gsig = App::dataUrl($gi['sig'] ?? null, ['image/png'], 400000);
        $name = mb_substr(trim((string)($gi['name'] ?? '')), 0, 120);
        $rel = mb_substr(trim((string)($gi['rel'] ?? '')), 0, 40);
        if (!$gsig || $name === '' || $rel === '' || empty($read['medical']) || empty($read['safety']) || empty($read['liability'])) App::fail('invalid', 422, ['field' => 'guardian']);
        $g = ['mode' => 'here', 'name' => $name, 'rel' => $rel, 'sig' => $gsig];
    } elseif ($mode === 'remote') {
        $g = ['mode' => 'remote'];
    } else {
        App::fail('invalid', 422, ['field' => 'guardian']);
    }
}

$pdf = App::uploadedPdf('pdf', 20000000);
if ($pdf === null) App::fail('invalid', 422, ['field' => 'pdf']);
$medPdf = App::uploadedPdf('pdf_med', 20000000); // 医師に見せる体調申告書（診断書が必要なときだけ届く）
// ライセンスありの方は、カードの写真が必要
$lic = null;
if ($p['org'] === 'card') {
    $lic = App::dataUrl($d['license'] ?? null, ['image/jpeg', 'image/png'], 8000000);
    if (!$lic) App::fail('invalid', 422, ['field' => 'license']);
}

$db = App::db();
$now = App::now();
$owner = App::key();
$out = ['ok' => true, 'owner' => $owner];
$bid = (int)$b['id'];

$db->beginTransaction();
try {
    // 同じ予約への提出を1件ずつ順番に処理する（人数の数え間違いを防ぐ）
    $db->prepare('SELECT id FROM bookings WHERE id = ? FOR UPDATE')->execute([$bid]);

    // 同じ方（氏名と生年月日が同じ）の出し直しは、前のものと入れ替える
    $st = $db->prepare("SELECT id FROM participants WHERE booking_id = ? AND status = 'active' AND name = ? AND birth = ?");
    $st->execute([$bid, $p['name'], $p['birth']]);
    $old = $st->fetchAll(PDO::FETCH_COLUMN);
    if (Consent::activeCount($bid) - count($old) >= (int)$b['pax']) {
        $db->rollBack();
        App::fail('full', 409);
    }
    if ($old) {
        $db->prepare("UPDATE participants SET status = 'replaced' WHERE id IN (" . implode(',', array_map('intval', $old)) . ')')->execute();
    }

    $needsCert = $a['doctor'];
    $st = $db->prepare('INSERT INTO participants (booking_id, name, roma, birth, age, lang, profile_json, medical_json, is_minor, needs_cert, cert_reasons, cert_status, guardian_status, health_bad, anxiety, owner_key, status, submitted_at, submit_ip, submit_ua)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'active\', ?, ?, ?)');
    $st->execute([
        $bid, $p['name'], $p['roma'], $p['birth'], $a['age'], $lang,
        json_encode($p, JSON_UNESCAPED_UNICODE), json_encode(['q' => $q, 'box' => $med['box']]),
        $minor ? 1 : 0, $needsCert ? 1 : 0, $a['reasons'] ? mb_substr(implode(',', $a['reasons']), 0, 200) : null,
        $needsCert ? 'waiting' : 'none',
        $minor ? ($g['mode'] === 'here' ? 'signed' : 'waiting') : 'none',
        $p['health'] === 'bad' ? 1 : 0, $p['anx'] ? implode(',', $p['anx']) : null,
        $owner, $now, App::ip(), App::ua(),
    ]);
    $pid = (int)$db->lastInsertId();

    $sigFile = App::saveFile($bid, $sig['bin'], 'png');
    $st = $db->prepare('INSERT INTO signatures (participant_id, role, signer_name, relation, image_file, agreed_json, signed_at, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    $st->execute([$pid, 'self', $p['name'], null, $sigFile['path'], json_encode($agreed), $now, App::ip()]);

    if ($g && $g['mode'] === 'here') {
        $gFile = App::saveFile($bid, $g['sig']['bin'], 'png');
        $iso = date('c');
        $st->execute([$pid, 'guardian', $g['name'], $g['rel'], $gFile['path'], json_encode(['medical' => $iso, 'safety' => $iso, 'liability' => $iso]), $now, App::ip()]);
    }
    if ($g && $g['mode'] === 'remote') {
        $k = App::key();
        $db->prepare('INSERT INTO guardian_links (participant_id, url_key, expires_at) VALUES (?, ?, ?)')->execute([$pid, $k, Consent::linkExpiry($b)]);
        $out['guardianUrl'] = Consent::linkUrl('guardian.html', 'g', $k);
    }
    if ($needsCert) {
        $k = App::key();
        $db->prepare('INSERT INTO cert_links (participant_id, url_key, expires_at) VALUES (?, ?, ?)')->execute([$pid, $k, Consent::linkExpiry($b)]);
        $out['certUrl'] = Consent::linkUrl('certificate.html', 'c', $k);
    }

    App::addFile($pid, 'signed_pdf', App::saveFile($bid, $pdf, 'pdf'), 'application/pdf');
    if ($needsCert && $medPdf !== null) App::addFile($pid, 'medical_pdf', App::saveFile($bid, $medPdf, 'pdf'), 'application/pdf');
    if ($lic) App::addFile($pid, 'license', App::saveFile($bid, $lic['bin'], $lic['ext']), $lic['mime']);
    $db->commit();
} catch (Throwable $e) {
    if ($db->inTransaction()) $db->rollBack();
    throw $e;
}

App::log('submit', 'participant:' . $pid, $b['ref'] . ($old ? ' replaced:' . implode(',', $old) : ''));
$out['participant'] = $pid;
$out['submitted'] = Consent::activeCount($bid);
$out['assess'] = ['age' => $a['age'], 'kind' => $a['kind'], 'minor' => $minor, 'doctor' => $a['doctor'], 'reasons' => $a['reasons']];
App::json($out);
