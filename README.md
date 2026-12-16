# 黒潮潜水様　電子同意書 試作版

静的なHTMLだけで動く試作です。ビルドは不要で、サーバーやデータベースにも接続しません。入力内容はブラウザの localStorage に保存されます。

- `index.html` 入口 ／ `join.html` 参加者 ／ `guardian.html` 保護者の署名 ／ `certificate.html` 診断書の送付 ／ `admin.html` 管理画面
- `js/content.js` 公式書類の文面（変更しないこと） ／ `js/store.js` データと判定ルール ／ `js/pdf.js` 公式PDFへの記入
- `forms/` お客様からいただいた書式。`shop.pdf` は「当店を知った理由」の欄を外したもの

手元で確認するとき: `npx serve .`（PDFの読み込みがあるため、ファイルを直接開くと動きません）
