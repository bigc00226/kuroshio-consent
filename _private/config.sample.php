<?php
// _private/config.php のひな形。本物の config.php はリポジトリに入れない（パスワードを含むため）。
return [
    'env' => 'test',                                        // 'test'（テスト用サイト）か 'live'（本番）
    'base_url' => 'https://consent-test.heichaodive.com/',  // 保護者用・診断書用リンクの先頭
    'db' => [
        'host' => 'mysqlXXXX.xserver.jp',
        'name' => '',
        'user' => '',
        'pass' => '',
    ],
];
