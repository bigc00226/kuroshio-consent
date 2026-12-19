<?php
// GET status.php?o=本人の鍵 → 保護者の署名と診断書の状態（記入した端末だけが持っている鍵）
require __DIR__ . '/_boot.php';
App::method('GET');
$o = $_GET['o'] ?? '';
if (!App::isKey($o)) App::fail('not_found', 404);
$st = App::db()->prepare('SELECT * FROM participants WHERE owner_key = ? AND deleted_at IS NULL');
$st->execute([$o]);
$p = $st->fetch();
if (!$p) App::fail('not_found', 404);
$v = Consent::participantView($p);
App::json([
    'status' => $p['status'],
    'guardianStatus' => $p['guardian_status'],
    'certStatus' => $p['cert_status'],
    'guardian' => $v['entry']['guardian'] ? ['name' => $v['entry']['guardian']['name'], 'rel' => $v['entry']['guardian']['rel'], 'sig' => $v['entry']['guardian']['sig'], 'signedAt' => $v['entry']['guardian']['signedAt']] : null,
]);
