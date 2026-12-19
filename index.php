<?php
// サイトの入口。テスト用サイトではテスト用の予約のページへ。本番ではご案内だけを出す
require __DIR__ . '/api/_boot.php';
if (App::env() === 'test') {
    header('Location: api/test.php', true, 302);
    exit;
}
header('Content-Type: text/html; charset=utf-8');
?><!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>參加同意書｜黑潮潛水</title><link rel="stylesheet" href="assets/app.css"></head>
<body><main class="wrap"><h1>參加同意書｜黑潮潛水</h1><p>請從預約確認信中的連結開啟同意書。</p><p>予約確認メールのリンクから同意書を開いてください。</p></main></body></html>
