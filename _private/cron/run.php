<?php
// 定期処理の入口（cron から5分ごと）。何をいつ動かすかはここで決める。
// 社内通知：毎日12:00過ぎに1回（Board::dailyNotify が送ったかどうかを記録で確かめる）
if (PHP_SAPI !== 'cli') exit;
require dirname(__DIR__, 2) . '/api/_boot.php';

$now = time();
$min = (int)date('i', $now);
$hm = date('H:i', $now);
$jobs = [];
// if ($min % 30 < 5) $jobs[] = 'rezio_sync';
if ($hm >= '12:00') $jobs[] = 'notify';
// if ($hm >= '03:00' && $hm < '03:05') $jobs[] = 'cleanup';

App::db(); // 初回はここでテーブルが作られる
file_put_contents(App::dataDir() . '/cron-last.txt', date('Y-m-d H:i:s') . '（PHP ' . PHP_VERSION . '）');
$RUN = [
    'notify' => function () { Board::dailyNotify(); },
];
foreach ($jobs as $job) {
    if (!isset($RUN[$job])) continue;
    try {
        $RUN[$job]();
    } catch (Throwable $e) {
        App::errorLog($e);
    }
}
