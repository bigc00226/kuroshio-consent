<?php
// テスト用：標準入力の判定ケース（JSON配列）を Rules::assess に通し、結果を JSON で返す
require __DIR__ . '/../api/lib/Rules.php';
$cases = json_decode(stream_get_contents(STDIN), true);
echo json_encode(array_map([Rules::class, 'assess'], $cases), JSON_UNESCAPED_UNICODE);
