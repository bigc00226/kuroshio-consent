<?php
// LINE の Webhook（LINE Developers の「Webhook URL」にこのURLを入れる）。
// 通知を送るグループの ID を受け取るためだけに使う。グループで誰かが「通知設定」と投稿すると、
// その groupId を設定に保存し、グループに「設定できました」と返信する（返信は無料の枠を使わない）。
// 公式アカウントがお客様とのグループに入っていても、そちらに通知が行かないよう、
// 「通知設定」の投稿があり、まだグループが決まっていないときだけ保存する（変えるときは管理画面で消してからやり直す）。
require __DIR__ . '/_boot.php';
$m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($m !== 'POST') {
    // LINE Developers の「検証」ボタンや、ブラウザで開いたとき
    App::json(['ok' => true]);
}
$raw = (string)file_get_contents('php://input');
$secret = App::setting('line_secret');
$sig = (string)($_SERVER['HTTP_X_LINE_SIGNATURE'] ?? '');
if ($secret === '' || !hash_equals(base64_encode(hash_hmac('sha256', $raw, $secret, true)), $sig)) {
    App::log('line_webhook', null, 'bad signature');
    App::fail('signature', 401);
}
$d = json_decode($raw, true);
foreach ((array)($d['events'] ?? []) as $e) {
    $src = $e['source'] ?? [];
    if (($src['type'] ?? '') !== 'group' || empty($src['groupId'])) continue;
    $gid = (string)$src['groupId'];
    if (!preg_match('/^C[0-9a-f]{32}$/', $gid)) continue;
    $type = (string)($e['type'] ?? '');
    $text = (string)($e['message']['text'] ?? '');
    if ($type !== 'message' || !preg_match('/通知(設定|设定|设置)/u', preg_replace('/\s+/u', '', $text))) continue;
    if (App::setting('line_group_id') !== '') continue;
    App::setSetting('line_group_id', $gid);
    App::log('line_group', null, 'saved');
    $token = App::setting('line_token');
    if ($token !== '' && !empty($e['replyToken'])) {
        $text = "電子同意書の通知を、このグループに送る設定ができました。\n毎日12:00に、明日と1週間後の提出状況をお知らせします。";
        Board::http('https://api.line.me/v2/bot/message/reply', ['Content-Type: application/json', 'Authorization: Bearer ' . $token],
            json_encode(['replyToken' => $e['replyToken'], 'messages' => [['type' => 'text', 'text' => $text]]], JSON_UNESCAPED_UNICODE));
    }
}
App::json(['ok' => true]);
