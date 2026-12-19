# API の形（画面 ⇔ サーバー）

画面（public/js）とサーバー（api/）のつなぎ目です。2人で別々に作るので、ここを変えるときは必ず両方に知らせること。

- 置き場所：`https://<ドメイン>/consent/api/...`（PHP、Xserver）
- 形式：JSON（`Content-Type: application/json; charset=utf-8`）。ファイルの送信だけ `multipart/form-data`
- 失敗したとき：HTTP 4xx/5xx と `{"error": "コード", "message": "説明"}`
- 日時：`2026-12-24T08:30:00+09:00`、日付：`2026-12-24`
- 判定（年齢・メニュー・診断書）は、画面では `rules.js`、サーバーでは `Rules.php` が同じ結果を出す。**サーバーは画面の判定を信用せず、提出を受けたときに判定し直して保存する。**

## お客様の画面（ログインなし。URL の鍵で区別）

| メソッド | パス | 用途 |
|---|---|---|
| GET | `/api/booking.php?k={url_key}` | 予約の情報（メニュー、参加日時、人数、提出済みの人数と名前） |
| POST | `/api/submit.php?k={url_key}` | 1人分の提出（回答、署名、PDF） |
| GET | `/api/guardian.php?k={guardian_key}` | 保護者用：子どもの名前と、署名する書類 |
| POST | `/api/guardian.php?k={guardian_key}` | 保護者の署名 |
| POST | `/api/cert.php?k={cert_key}` | 診断書の写真・PDF（multipart、1回に5枚まで、1枚10MBまで） |

### GET booking.php の返り値
```json
{
  "ref": "R-10241", "date": "2026-12-24", "time": "08:30",
  "menu": "青洞 / 夢幻礁・坐船去！浮潛", "option": "青洞", "kind": "snorkel",
  "pax": 4, "submitted": 3, "names": ["許家豪", "蔡佩玲", "林柏宇"],
  "instructors": "（設定の値）", "shop": "黑潮潛水", "status": "active"
}
```
キャンセル済みの予約は `status: "cancelled"` を返し、画面は記入させない。

### POST submit.php の送り方（multipart）
- `data`：JSON
```json
{
  "lang": "hant",
  "profile": { "name": "許安琪", "roma": "HSU AN-CHI", "birth": "2010-02-08", "blood": "O", "address": "...", "mobile": "...", "email": "...",
               "emName": "許文正", "emRel": "父", "health": "good", "org": "none", "level": "", "lastDive": "", "flight": "2026-12-28T13:20",
               "anx": ["ear"], "improve": [], "future": [] },
  "medical": { "q": [false, false, false, false, false, false, false, false, false, false], "box": { "A": [], "B": [] } },
  "agreed": { "shop": "...+09:00", "medical": "...", "safety": "...", "liability": "..." },
  "guardian": { "mode": "here | remote", "name": "許文正", "rel": "父", "agreed": { ... } }
}
```
- `sign`：本人の署名（PNG）
- `guardian_sign`：保護者の署名（PNG、`mode: here` のとき）
- `pdf`：回答と署名を入れた4書類のPDF（画面で pdf-lib で作ったもの）

### 返り値
```json
{ "ok": true, "participant": 123,
  "assess": { "age": 16, "kind": "snorkel", "ok": true, "minor": true, "doctor": false, "reasons": [] },
  "guardianUrl": "https://.../join.html?g=xxxx",   // mode: remote のときだけ
  "certUrl": "https://.../join.html?c=xxxx"        // 診断書が必要なときだけ
}
```
参加できない年齢（`assess.ok: false`）は HTTP 422 `{"error":"not_eligible","reason":"tooYoung|snorkelOnly|tooOld"}`。

## 管理画面（スタッフのログインが必要。セッションと CSRF トークン）

| メソッド | パス | 用途 |
|---|---|---|
| POST | `/api/admin/login.php` | ログイン（5回失敗で15分ロック） |
| POST | `/api/admin/logout.php` | ログアウト |
| GET | `/api/admin/bookings.php?from=&to=` | 予約一覧（「N名中M名提出」、診断書待ち、保護者待ちの数） |
| GET | `/api/admin/booking.php?id=` | 予約の詳細と参加者 |
| POST | `/api/admin/booking.php` | 予約の手入力・変更・キャンセル |
| GET | `/api/admin/day.php?date=` | 当日の一覧（名前、年齢、健康状態、病歴と診断書、不安な点） |
| GET | `/api/admin/file.php?id=` | PDF・診断書を見る（見た記録を残す） |
| POST | `/api/admin/cert.php` | 診断書の状態を変える（received → ok） |
| GET/POST | `/api/admin/settings.php` | インストラクター名、通知先、保存期間、Rezio の鍵、LINE の設定 |

## 定期処理（Xserver の cron）

cron は 5 分ごとに `_private/cron/run.sh` を呼ぶだけ（テストと本番で 1 本ずつ設定済み）。何をいつ動かすかは `run.php` が決めるので、時刻を変えるときもファイルを上げ直すだけでよい。

| いつ | 処理 | 内容 |
|---|---|---|
| 30分ごと | `cron/rezio_sync.php` | 参加日が今日〜60日先の Rezio の予約を取り込み、変更とキャンセルを反映。新しい予約には記入用URLを送る |
| 毎日 12:00 | `cron/notify.php` | 1週間後と翌日の予約で、未提出・診断書待ち・保護者待ちがあれば、LINE とメールで社内通知（1日1通にまとめる）。お客様への案内メールも送る |
| 毎日 03:00 | `cron/cleanup.php` | 保存期間（3年）を過ぎた個人情報とファイルを消す。DB のバックアップ |

テスト用サイトでは、通知は開発者にだけ送る（お店の LINE グループには送らない）。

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
