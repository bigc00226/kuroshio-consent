<?php
// テスト用サイトだけのページ：テスト用の予約を作り、記入用リンクを並べる。本番では 404。
require __DIR__ . '/_boot.php';
if (App::env() !== 'test') {
    http_response_code(404);
    exit;
}
$db = App::db();
$h = function ($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); };

// テスト用の予約（名前は架空）。Rezio の形に合わせている（商品名は総称、メニューはオプション名）
$SETS = [
    ['（テスト）預約黑潮潛水行程', '青洞 / 夢幻礁・坐船去！浮潛', 'snorkel', 3, '10:00', 'スノーケル（9歳から）'],
    ['（テスト）預約黑潮潛水行程', '青洞 / 夢幻礁・坐船去！體驗潛水', 'dive', 4, '08:30', '体験ダイビング（11歳から）'],
];

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $origin = parse_url((string)($_SERVER['HTTP_ORIGIN'] ?? ''), PHP_URL_HOST);
    if ($origin && $origin !== ($_SERVER['HTTP_HOST'] ?? '')) {
        http_response_code(403);
        exit;
    }
    $date = date('Y-m-d', strtotime('+7 days'));
    $st = $db->prepare("INSERT INTO bookings (ref, source, channel, product_name, option_name, menu_kind, date, time, pax, leader_name, lang, url_key)
        VALUES (?, 'manual', 'test', ?, ?, ?, ?, ?, ?, 'テスト', 'hant', ?)");
    foreach ($SETS as $i => $s) {
        $st->execute(['T-' . date('md-His') . '-' . ($i + 1), $s[0], $s[1], $s[2], $date, $s[4], $s[3], App::key()]);
    }
    App::log('test_bookings', null, 'created');
    header('Location: test.php', true, 303);
    exit;
}

$rows = $db->query("SELECT * FROM bookings WHERE channel = 'test' ORDER BY id DESC LIMIT 10")->fetchAll();
$beat = @file_get_contents(App::dataDir() . '/cron-last.txt');
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
?><!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>テスト用の予約｜電子同意書</title>
<link rel="stylesheet" href="../assets/app.css">
</head>
<body>
<div class="demobar">テスト用のサイトです。名前などはすべて架空のものを入れてください。</div>
<main class="wrap">
<h1>テスト用の予約</h1>
<p>ボタンを押すと、その予約の記入画面が開きます。記入して送信すると、サーバーに保存されます。</p>
<?php if (!$rows): ?>
<p>まだテスト用の予約がありません。</p>
<?php endif; ?>
<?php foreach ($rows as $b): $n = Consent::activeCount((int)$b['id']); ?>
<section class="card">
<h2><?= $h($b['option_name'] ?: $b['product_name']) ?></h2>
<p><?= $h($b['date']) ?> <?= $h(substr((string)$b['time'], 0, 5)) ?>／予約番号 <?= $h($b['ref']) ?>／<?= (int)$b['pax'] ?>名中<?= $n ?>名が提出済み</p>
<a class="btn wide" href="../join.html?k=<?= $h($b['url_key']) ?>&amp;lang=ja">記入画面を開く</a>
</section>
<?php endforeach; ?>
<form method="post"><button class="btn line wide">テスト用の予約を2件作る（スノーケル・体験ダイビング）</button></form>
<p><a class="btn line wide" href="../admin.html">お店の管理画面を開く（ログインが必要）</a></p>
<p class="note">定期処理の最終実行：<?= $beat ? $h($beat) : 'まだ動いていません' ?></p>
</main>
</body>
</html>
