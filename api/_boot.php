<?php
// すべての API の最初に読み込む
mb_internal_encoding('UTF-8');
date_default_timezone_set('Asia/Tokyo');
ini_set('display_errors', '0');
error_reporting(E_ALL);

define('ROOT', dirname(__DIR__));
define('PRIV', ROOT . '/_private');

require __DIR__ . '/lib/Rules.php';
require __DIR__ . '/lib/App.php';
require __DIR__ . '/lib/Consent.php';
require __DIR__ . '/lib/Mailer.php';
require __DIR__ . '/lib/Board.php';
require __DIR__ . '/lib/Staff.php';
require __DIR__ . '/lib/Rezio.php';
require __DIR__ . '/lib/Guest.php';

set_exception_handler(function (Throwable $e) {
    App::errorLog($e);
    if (!headers_sent()) App::fail('server', 500);
});
set_error_handler(function ($no, $msg, $file, $line) {
    if (!(error_reporting() & $no)) return false;
    throw new ErrorException($msg, 0, $no, $file, $line);
});
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');
