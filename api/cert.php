<?php
// 診断書をあとから送る画面の API
//   GET  cert.php?c=鍵 → 体調申告の内容と診断書の状態
//   POST cert.php?c=鍵（multipart）data：{ photo: "data:image/jpeg;base64,..." }
require __DIR__ . '/_boot.php';
$m = App::method('GET', 'POST');

$p = Consent::participantByLink('cert_links', $_GET['c'] ?? '');
if (!$p || $p['status'] !== 'active') App::fail('not_found', 404);

if ($m === 'GET') {
    // 医師に見せる体調申告書の PDF を画面で作るため、署名も返す（本人あてのリンク）
    App::json(Consent::participantView($p));
}

if ($p['cert_status'] === 'ok') App::fail('already', 409);
if ($p['link_expires'] < App::now()) App::fail('expired', 410);
$d = App::input();
$img = App::dataUrl($d['photo'] ?? null, ['image/jpeg', 'image/png'], 8000000);
if (!$img) App::fail('invalid', 422, ['field' => 'photo']);

$db = App::db();
$pid = (int)$p['id'];
$db->beginTransaction();
try {
    App::addFile($pid, 'cert', App::saveFile((int)$p['booking_id'], $img['bin'], $img['ext']), $img['mime']);
    $db->prepare("UPDATE participants SET cert_status = 'received' WHERE id = ?")->execute([$pid]);
    $db->commit();
} catch (Throwable $e) {
    if ($db->inTransaction()) $db->rollBack();
    throw $e;
}
App::log('cert_upload', 'participant:' . $pid);
App::json(['ok' => true, 'certStatus' => 'received']);
