# API の形（画面 ⇔ サーバー）

画面（public/js）とサーバー（api/）のつなぎ目です。2人で別々に作るので、ここを変えるときは必ず両方に知らせること。

- 置き場所：`https://consent.heichaodive.com/api/...`（テストは consent-test）（PHP、Xserver）
- 形式：JSON（`Content-Type: application/json; charset=utf-8`）。ファイルの送信だけ `multipart/form-data`
- 失敗したとき：HTTP 4xx/5xx と `{"error": "コード", "message": "説明"}`
- 日時：`2026-12-24T08:30:00+09:00`、日付：`2026-12-24`
- 判定（年齢・メニュー・診断書）は、画面では `rules.js`、サーバーでは `Rules.php` が同じ結果を出す。**サーバーは画面の判定を信用せず、提出を受けたときに判定し直して保存する。**

## お客様の画面（ログインなし。URL の鍵で区別）

鍵はすべて 32 桁の16進数。画面は URL に `k` / `g` / `c` があるとサーバーにつなぎ（`js/api.js`）、ないときは今までどおりのデモ（localStorage）で動く。

| メソッド | パス | 用途 |
|---|---|---|
| GET | `/api/booking.php?k={url_key}` | 予約の情報（メニュー、日時、人数、提出済みの人数。**名前は返さない**） |
| POST | `/api/submit.php?k={url_key}` | 1人分の提出（回答、署名、PDF） |
| GET | `/api/status.php?o={owner_key}` | 記入した本人用：保護者の署名・診断書の状態 |
| GET | `/api/guardian.php?g={guardian_key}` | 保護者用：子どもの回答と署名する書類 |
| POST | `/api/guardian.php?g={guardian_key}` | 保護者の署名（1回だけ） |
| GET | `/api/cert.php?c={cert_key}` | 診断書用：医師に見せる書類 |
| POST | `/api/cert.php?c={cert_key}` | 診断書の写真（JPEG/PNG、8MB まで） |
| GET | `/api/pdf.php?o=…` / `g=…` / `c=…`（`&t=med`） | 保存したPDFを普通のURLで返す（全書類／医師に見せる体調申告書）。LINE などのアプリ内ブラウザでも開ける |
| GET/POST | `/api/test.php` | **テスト環境だけ**：テスト予約を2件作る・一覧（本番では 404） |

`owner_key` は提出の返り値で受け取り、その端末の localStorage（`kuroshio-own-<予約の鍵>`）に保存する。
保護者・診断書のリンクは、参加日の翌日 23:59 まで有効。

### GET booking.php の返り値
```json
{
  "ref": "T-1219-125111-2", "date": "2026-12-26", "time": "08:30",
  "course": "dive", "menu": "體驗潛水", "option": "",
  "pax": 4, "submitted": 2, "status": "active | cancelled | closed",
  "instructors": "（設定の値）", "shop": "黑潮潛水", "env": "test | live"
}
```
`cancelled` / `closed`（参加日の翌日を過ぎた）は画面で記入させない。

### POST submit.php の送り方（multipart）
- `data`：JSON
```json
{
  "lang": "hant | hans | ja",
  "profile": { "name": "...", "roma": "...", "birth": "2010-02-08", "blood": "A|B|O|AB|?",
               "emName": "...", "emTel": "...", "emRel": "...", "org": "none|card", "flight": "2026-12-28T13:20 | none", ... },
  "medical": { "q": [false, ...], "box": { "A": [], "B": [] } },
  "agreed": { "shop": "...", "medical": "...", "safety": "...", "liability": "..." },
  "sig": "data:image/png;base64,...",
  "license": "data:image/jpeg;base64,...",   // org: "card"（ライセンスあり）のときだけ。カードの顔写真の面
  "guardian": { "mode": "here", "name": "...", "rel": "父", "read": { "medical": true, "safety": true, "liability": true }, "sig": "data:image/png;base64,..." }
}
```
`guardian` は未成年のときだけ。`mode: "remote"` なら名前と署名は不要で、保護者用リンクを返す。
- `pdf`：回答と署名を入れたPDF（画面で pdf-lib で作ったもの。ライセンスの写真のページを含む）
- `pdf_med`：医師に見せる体調申告書のPDF（診断書が必要なときだけ）。保護者の署名のときも作り直して送る

同じ予約で「名前＋生年月日」が同じ人が出し直したときは、前の提出を `replaced` にして置き換える（人数は増えない）。

### 返り値
```json
{ "owner": "（32桁）", "participant": 123, "submitted": 3,
  "assess": { "age": 16, "kind": "snorkel", "minor": true, "doctor": false, "reasons": [] },
  "guardianUrl": "https://.../guardian.html?g=...",   // mode: remote のときだけ
  "certUrl": "https://.../certificate.html?c=..."     // 診断書が必要なときだけ
}
```

### 失敗
| HTTP | error | 意味 |
|---|---|---|
| 404 | `not_found` | 鍵が違う |
| 409 | `full` | 予約の人数に達している |
| 409 | `closed` / `cancelled` | 期限切れ・キャンセル済み |
| 409 | `already` | 保護者の署名・診断書がもう済んでいる |
| 410 | `expired` | 保護者・診断書のリンクの期限切れ |
| 422 | `not_eligible` | 参加できない年齢（`reason`: `tooYoung` / `snorkelOnly` / `tooOld`） |
| 422 | `invalid` | 入力の不足（`field` に項目名） |

## 管理画面（admin.html。スタッフのログインが必要）

すべて `api/admin.php?a=…`。ログインはセッション Cookie（Secure・HttpOnly・SameSite=Strict）。
書き換える操作（POST）は、JSON の本文とヘッダー `X-Kuroshio: 1` が必要（ほかのサイトからの送信を防ぐ）。
最初のスタッフは `_private/config.php` の `staff`（表が空のときだけ使う。パスワードは DB にハッシュで保存）。
同じ admin.html は、サーバーが無いところ（Vercel）では従来の見本データで動く。

| a= | メソッド | 用途 |
|---|---|---|
| `me` | GET | ログインしているか |
| `login` / `logout` | POST | ログイン（5回まちがえると15分ロック）／ログアウト |
| `data` | GET | 予約と提出状況（今日の3日前〜90日先）。画面の Store と同じ形 |
| `file&p=&kind=pdf\|med\|cert\|license` | GET | 保存したファイルを見る（見た記録を残す） |
| `cert` | POST | 診断書の状態 `{p, status: ok\|ng\|received}` |
| `booking` / `booking_edit` | POST | 予約の手入力／変更・キャンセル |
| `settings` | GET/POST | インストラクター名、通知先、お客様メール、LINE・Rezio の鍵（鍵は返さない。暗号化して保存） |
| `notices` | GET | これから送る社内通知の見本 |
| `notify_test` | POST | LINE かメールにテストの通知 |
| `rezio_sync` | POST | Rezio の予約をいますぐ取り込む |
| `invite` | POST | 代表者へ記入のご案内メールを（もう一度）送る |
| `password` | POST | パスワードの変更 |

LINE の Webhook は `api/line.php`（署名を確かめ、グループで「通知設定」と送られたらそのグループを通知先にする。決まった後は変わらない）。

## 定期処理（Xserver の cron）

cron は 5 分ごとに `_private/cron/run.sh` を呼ぶだけ（テストと本番で 1 本ずつ設定済み）。何をいつ動かすかは `run.php` が決めるので、時刻を変えるときもファイルを上げ直すだけでよい。

| いつ | 処理 | 内容 |
|---|---|---|
| 30分ごと | `Rezio::sync` | 参加日が今日〜60日先の Rezio の予約を取り込み、日時・人数・キャンセルを反映（読み取りだけ）。メニューはオプション名で判定（商品名は総称のため） |
| 5分ごと（8:00〜21:00） | `Guest::run` | お客様へのメール：記入のご案内、参加3日前の未提出のご案内、診断書のご案内 |
| 毎日 12:00〜18:00 に1回 | `Board::dailyNotify` | 明日と1週間後の予約の提出状況を、LINE とメールで社内通知（1日1通。予約がなければ送らない） |
| 毎日 03:00 | `Board::cleanup` | 保存期間（設定、既定3年）を過ぎた予約を、署名・PDF・写真ごと消す |

テスト用サイトでは、お客様へのメールは管理画面で登録した予約にだけ送る（Rezio から入った実際のお客様には送らない）。

## ファイルの置き場所（Xserver）

FTP はサブドメインのフォルダの中にしか入れないため、非公開のものも同じフォルダの `_private/` に置き、`.htaccess` で外から開けないようにする。

```
/home/heichadive/heichaodive.com/public_html/<consent-test|consent>.heichaodive.com/
  index.html, join.html, … ← 画面
  api/                       ← 画面から呼ぶ PHP
  _private/                  ← .htaccess で Require all denied
    config.php               ← DB の接続情報など（リポジトリに入れない）
    cron/run.sh, run.php     ← 定期処理
    data/                    ← 署名、PDF、診断書
```
