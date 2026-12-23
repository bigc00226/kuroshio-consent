<?php
// 定期処理の入口（cron から5分ごと）。何をいつ動かすかはここで決める。
// Rezio の取り込み：30分ごと。お客様への自動メール：5分ごと（夜中は送らない）
// 社内通知：毎日12:00過ぎに1回（Board::dailyNotify が送ったかどうかを記録で確かめる）
if (PHP_SAPI !== 'cli') exit;
require dirname(__DIR__, 2) . '/api/_boot.php';

$now = time();
$min = (int)date('i', $now);
$hm = date('H:i', $now);
$jobs = [];
if ($min % 30 < 5) $jobs[] = 'rezio';
$jobs[] = 'guest';
if ($hm >= '12:00') $jobs[] = 'notify';
if ($hm >= '03:00' && $hm < '03:05') $jobs[] = 'cleanup';

App::db(); // 初回はここでテーブルが作られる
// 前の回がまだ動いているときは何もしない（同じメールを二重に送らないため）
$lock = fopen(App::dataDir() . '/cron.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit;
file_put_contents(App::dataDir() . '/cron-last.txt', date('Y-m-d H:i:s') . '（PHP ' . PHP_VERSION . '）');
$RUN = [
    'rezio' => function () { if (Rezio::configured()) Rezio::sync(); },
    'notify' => function () { Board::dailyNotify(); },
    'guest' => function () { Guest::run(); },
    'cleanup' => function () { Board::cleanup(); },
];
foreach ($jobs as $job) {
    if (!isset($RUN[$job])) continue;
    try {
        $RUN[$job]();
    } catch (Throwable $e) {
        App::errorLog($e);
    }
}
