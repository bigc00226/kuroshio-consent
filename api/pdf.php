<?php
// GET pdf.php?o=本人の鍵 | g=保護者の鍵 | c=診断書の鍵 [&t=med]
// サーバーに保存した最新のPDFをそのまま見せます。端末で作ったPDF（blob:）を開けない
// アプリ内ブラウザ（LINE など）でも開けるように、普通のURLで返します。
require __DIR__ . '/_boot.php';
App::method('GET');

$p = null;
if (isset($_GET['o'])) {
    if (App::isKey($_GET['o'])) {
        $st = App::db()->prepare('SELECT * FROM participants WHERE owner_key = ? AND deleted_at IS NULL');
        $st->execute([$_GET['o']]);
        $p = $st->fetch() ?: null;
    }
} elseif (isset($_GET['g'])) {
    $p = Consent::participantByLink('guardian_links', $_GET['g']);
} elseif (isset($_GET['c'])) {
    $p = Consent::participantByLink('cert_links', $_GET['c']);
}
if (!$p || $p['status'] !== 'active') App::fail('not_found', 404);

// 医師に見せる体調申告書がなければ（以前の提出など）、全書類のPDFを返します。体調申告書もその中にあります
$kinds = ($_GET['t'] ?? '') === 'med' ? ['medical_pdf', 'signed_pdf'] : ['signed_pdf'];
$file = null;
foreach ($kinds as $kind) {
    $st = App::db()->prepare('SELECT path FROM files WHERE participant_id = ? AND kind = ? ORDER BY id DESC LIMIT 1');
    $st->execute([$p['id'], $kind]);
    $file = $st->fetchColumn();
    if ($file) break;
}
$bin = $file ? App::readFile($file) : null;
if ($bin === null) App::fail('not_found', 404);

$b = Consent::bookingById((int)$p['booking_id']);
$name = preg_replace('/[^A-Za-z0-9_-]/', '', ($b ? $b['ref'] : 'consent') . '-' . $p['id']) . (($_GET['t'] ?? '') === 'med' ? '-medical' : '') . '.pdf';
header('Content-Type: application/pdf');
header('Content-Disposition: inline; filename="' . $name . '"');
header('Content-Length: ' . strlen($bin));
header('Cache-Control: private, no-store');
echo $bin;
