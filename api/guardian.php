<?php
// 保護者が離れた場所から署名する画面の API
//   GET  guardian.php?g=鍵 → お子さまの記入内容（書類を確かめるため）と署名の状態
//   POST guardian.php?g=鍵（multipart）data：{ name, rel, read:{medical,safety,liability}, sig }、pdf：保護者の署名を入れた PDF
require __DIR__ . '/_boot.php';
$m = App::method('GET', 'POST');

$p = Consent::participantByLink('guardian_links', $_GET['g'] ?? '');
if (!$p || $p['status'] !== 'active') App::fail('not_found', 404);
$expired = $p['link_expires'] < App::now();

if ($m === 'GET') {
    $v = Consent::participantView($p);
    $v['expired'] = $expired && $p['guardian_status'] !== 'signed';
    App::json($v);
}

if ($p['guardian_status'] === 'signed' || $p['link_used']) App::fail('already', 409);
if ($expired) App::fail('expired', 410);

$d = App::input();
$read = is_array($d['read'] ?? null) ? $d['read'] : [];
$name = mb_substr(trim((string)($d['name'] ?? '')), 0, 120);
$rel = mb_substr(trim((string)($d['rel'] ?? '')), 0, 40);
$sig = App::dataUrl($d['sig'] ?? null, ['image/png'], 400000);
if (!$sig || $name === '' || $rel === '' || empty($read['medical']) || empty($read['safety']) || empty($read['liability'])) App::fail('invalid', 422);
$pdf = App::uploadedPdf('pdf', 20000000);
if ($pdf === null) App::fail('invalid', 422, ['field' => 'pdf']);

$db = App::db();
$pid = (int)$p['id'];
$bid = (int)$p['booking_id'];
$now = App::now();
$db->beginTransaction();
try {
    $st = $db->prepare('UPDATE guardian_links SET used_at = ? WHERE id = ? AND used_at IS NULL');
    $st->execute([$now, $p['link_id']]);
    if ($st->rowCount() !== 1) {
        $db->rollBack();
        App::fail('already', 409);
    }
    $file = App::saveFile($bid, $sig['bin'], 'png');
    $iso = date('c');
    $db->prepare('INSERT INTO signatures (participant_id, role, signer_name, relation, image_file, agreed_json, signed_at, ip) VALUES (?, \'guardian\', ?, ?, ?, ?, ?, ?)')
        ->execute([$pid, $name, $rel, $file['path'], json_encode(['medical' => $iso, 'safety' => $iso, 'liability' => $iso]), $now, App::ip()]);
    $db->prepare("UPDATE participants SET guardian_status = 'signed' WHERE id = ?")->execute([$pid]);
    App::addFile($pid, 'signed_pdf', App::saveFile($bid, $pdf, 'pdf'), 'application/pdf');
    // 診断書が必要な方は、保護者の署名が入った体調申告書（医師に見せる分）も新しくする
    $medPdf = App::uploadedPdf('pdf_med', 20000000);
    if ($p['needs_cert'] && $medPdf !== null) App::addFile($pid, 'medical_pdf', App::saveFile($bid, $medPdf, 'pdf'), 'application/pdf');
    $db->commit();
} catch (Throwable $e) {
    if ($db->inTransaction()) $db->rollBack();
    throw $e;
}
App::log('guardian_sign', 'participant:' . $pid);
App::json(['ok' => true, 'signedAt' => App::iso($now)]);
