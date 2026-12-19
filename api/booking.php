<?php
// GET booking.php?k=予約の鍵 → 予約の情報（同行者の名前や病歴は返さない）
require __DIR__ . '/_boot.php';
App::method('GET');
$b = Consent::bookingByKey($_GET['k'] ?? '');
if (!$b) App::fail('not_found', 404);
App::json(Consent::bookingView($b));
