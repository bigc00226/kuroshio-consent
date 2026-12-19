<?php
// 定期処理の入口（cron から5分ごと）。何をいつ動かすかはここで決める。
// 12/19 時点：動いたことの記録と、テーブルの準備だけ。Rezio の取り込みと通知はこのあと追加する。
if (PHP_SAPI !== 'cli') exit;
require dirname(__DIR__, 2) . '/api/_boot.php';

$now = time();
$min = (int)date('i', $now);
$hm = date('H:i', $now);
$jobs = [];
// if ($min % 30 < 5) $jobs[] = 'rezio_sync';
// if ($hm >= '12:00' && $hm < '12:05') $jobs[] = 'notify';
// if ($hm >= '03:00' && $hm < '03:05') $jobs[] = 'cleanup';

App::db(); // 初回はここでテーブルが作られる
file_put_contents(App::dataDir() . '/cron-last.txt', date('Y-m-d H:i:s') . '（PHP ' . PHP_VERSION . '）');
foreach ($jobs as $job) {
    try {
        require __DIR__ . '/' . $job . '.php';
    } catch (Throwable $e) {
        App::errorLog($e);
    }
}
