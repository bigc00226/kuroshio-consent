# 黒潮潜水様　電子同意書 試作版

静的なHTMLだけで動く試作です。ビルドは不要で、サーバーやデータベースにも接続しません。入力内容はブラウザの localStorage に保存されます。

- `index.html` 入口 ／ `join.html` 参加者 ／ `guardian.html` 保護者の署名 ／ `certificate.html` 診断書の送付 ／ `admin.html` 管理画面
- `js/content.js` 公式書類の文面（変更しないこと） ／ `js/store.js` データと判定ルール ／ `js/pdf.js` 公式PDFへの記入
- `forms/` お客様からいただいた書式。`shop.pdf` は「当店を知った理由」の欄を外したもの

手元で確認するとき: `npx serve .`（PDFの読み込みがあるため、ファイルを直接開くと動きません）

## 本番に向けた追加（12/18〜）

- `js/rules.js` 判定ルール（年齢とメニュー、45歳以上の欄目B、51〜59歳の診断書、参加できない年齢）。`store.js` と各画面はここを使う
- `api/` サーバー（PHP 7.4 以上で動く書き方。Xserver の対象ドメインが PHP 7.4 のため）。`api/lib/Rules.php` は `js/rules.js` と同じ判定
- `db/schema.sql` データベース（MySQL 5.7 / utf8mb4） ／ `docs/API.md` 画面とサーバーのつなぎ目
- `tests/` 判定ルールのテスト：`node --test tests/rules.test.js`（`PHP_BIN` に php.exe を指定すると PHP 版との一致も確認）
- `.vercelignore` で `api/` `db/` `docs/` `tests/` は Vercel に公開しない
