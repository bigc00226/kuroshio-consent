-- 黒潮潜水 電子同意書 データベース（MySQL 5.7 以上 / utf8mb4 / Xserver）
-- 文字コードは utf8mb4（中国語の氏名、絵文字を含む）。日時はすべて日本時間で保存する。

SET NAMES utf8mb4;

-- 予約（Rezio から取り込むか、管理画面で手入力）
CREATE TABLE bookings (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ref           VARCHAR(40)  NOT NULL,                 -- 予約番号（Rezio の orderNo、または手入力の番号）
  source        ENUM('rezio','manual') NOT NULL DEFAULT 'manual',
  channel       VARCHAR(40)  NULL,                     -- Rezio の orderSource（MySite, Admin, KKday など）
  channel_ref   VARCHAR(80)  NULL,                     -- Rezio の sourceOrderNo（KKday などの予約番号）
  product_name  VARCHAR(200) NULL,                     -- Rezio の productName（判定の元）
  option_name   VARCHAR(200) NULL,                     -- Rezio の salesOptionName（ポイント：青洞・夢幻礁など）
  menu_kind     ENUM('snorkel','dive') NOT NULL,       -- 判定に使う種類（Rules::menuKind）
  date          DATE         NOT NULL,                 -- 参加日（年齢はこの日で計算）
  time          TIME         NULL,
  pax           TINYINT UNSIGNED NOT NULL,             -- 予約人数（未提出の数え方に使う）
  leader_name   VARCHAR(120) NULL,
  leader_email  VARCHAR(190) NULL,
  leader_tel    VARCHAR(60)  NULL,
  lang          ENUM('hant','hans','ja') NOT NULL DEFAULT 'hant',
  status        ENUM('active','cancelled') NOT NULL DEFAULT 'active',
  rezio_status  SMALLINT     NULL,                     -- Rezio の orderStatus（0, 11 はキャンセル）
  url_key       CHAR(32)     NOT NULL,                 -- 予約ごとの記入用URLの鍵（推測できない乱数）
  url_sent_at   DATETIME     NULL,                     -- 代表者へ記入用URLを送った日時（1000-01-01 は送れなかった印）
  remind_sent_at DATETIME    NULL,                     -- 未提出のご案内を送った日時
  rezio_hash    CHAR(40)     NULL,                     -- Rezio の一覧の内容（変わったときだけ詳細を取りに行く）
  synced_at     DATETIME     NULL,                     -- Rezio から最後に取り込んだ日時
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ref (source, ref),
  UNIQUE KEY uq_url (url_key),
  KEY ix_date (date, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 参加者（予約のURLから、各自が記入して提出する）
CREATE TABLE participants (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id    INT UNSIGNED NOT NULL,
  name          VARCHAR(120) NOT NULL,
  roma          VARCHAR(120) NULL,
  birth         DATE         NOT NULL,
  age           TINYINT UNSIGNED NOT NULL,             -- 参加日の時点の年齢（提出時に計算）
  lang          ENUM('hant','hans','ja') NOT NULL,
  profile_json  JSON         NOT NULL,                 -- 自社同意書の項目（住所、緊急連絡先、不安な点など）
  medical_json  JSON         NOT NULL,                 -- 体調申告書の回答（q[10], box{A..G}）
  -- 判定の結果（サーバーの Rules::assess で計算し直したもの）
  is_minor      TINYINT(1)   NOT NULL,
  needs_cert    TINYINT(1)   NOT NULL,                 -- 診断書が必要
  cert_reasons  VARCHAR(200) NULL,                     -- 'Q3,B2,AGE' など
  cert_status   ENUM('none','waiting','received','ok','ng') NOT NULL DEFAULT 'none', -- ng：診断書を見て参加不可にした
  guardian_status ENUM('none','waiting','signed') NOT NULL DEFAULT 'none',
  health_bad    TINYINT(1)   NOT NULL DEFAULT 0,       -- 自社同意書の「健康状態：不良」
  anxiety       VARCHAR(200) NULL,                     -- 不安な点（当日の一覧に出す）
  owner_key     CHAR(32)     NOT NULL,                 -- 記入した端末だけが状態（保護者・診断書）を見るための鍵
  status        ENUM('active','replaced') NOT NULL DEFAULT 'active', -- 同じ方が出し直したら前のものは replaced
  submitted_at  DATETIME     NOT NULL,
  submit_ip     VARCHAR(45)  NULL,
  submit_ua     VARCHAR(255) NULL,
  deleted_at    DATETIME     NULL,                     -- 保存期間を過ぎて消した日時（個人情報は消す）
  cert_mail_at  DATETIME     NULL,                     -- 診断書のご案内メールを送った日時（送らなかったときも記録）
  KEY ix_booking (booking_id, status),
  UNIQUE KEY uq_owner (owner_key),
  CONSTRAINT fk_part_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 署名（本人と保護者）。書類ごとに「同意して署名」を押した日時も残す
CREATE TABLE signatures (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  participant_id INT UNSIGNED NOT NULL,
  role           ENUM('self','guardian') NOT NULL,
  signer_name    VARCHAR(120) NOT NULL,
  relation       VARCHAR(40)  NULL,                    -- 保護者の続柄
  image_file     VARCHAR(255) NOT NULL,                -- 署名画像の保存場所（public_html の外）
  agreed_json    JSON         NOT NULL,                -- {"shop":"2026-12-19T10:00:00+09:00","medical":...}
  signed_at      DATETIME     NOT NULL,
  ip             VARCHAR(45)  NULL,
  KEY ix_part (participant_id),
  CONSTRAINT fk_sig_part FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 保護者が離れた場所から署名するためのURL
CREATE TABLE guardian_links (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  participant_id INT UNSIGNED NOT NULL,
  url_key        CHAR(32)     NOT NULL,
  expires_at     DATETIME     NOT NULL,
  used_at        DATETIME     NULL,
  UNIQUE KEY uq_url (url_key),
  CONSTRAINT fk_gl_part FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 診断書を後から送るためのURL（51〜59歳、病歴に該当する人）
CREATE TABLE cert_links (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  participant_id INT UNSIGNED NOT NULL,
  url_key        CHAR(32)     NOT NULL,
  expires_at     DATETIME     NOT NULL,
  UNIQUE KEY uq_url (url_key),
  CONSTRAINT fk_cl_part FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ファイル（署名済みPDF、医師に見せる体調申告書のPDF、診断書の写真、ライセンスカードの写真）。実体は public_html の外に置き、PHP経由でだけ見せる
CREATE TABLE files (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  participant_id INT UNSIGNED NOT NULL,
  kind           ENUM('signed_pdf','cert','license','medical_pdf') NOT NULL,
  path           VARCHAR(255) NOT NULL,
  mime           VARCHAR(60)  NOT NULL,
  bytes          INT UNSIGNED NOT NULL,
  sha256         CHAR(64)     NOT NULL,                -- 改ざんがないことの確認用
  uploaded_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_part (participant_id, kind),
  CONSTRAINT fk_file_part FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- スタッフ（管理画面のログイン）
CREATE TABLE staff (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login          VARCHAR(60)  NOT NULL,
  name           VARCHAR(60)  NOT NULL,
  pass_hash      VARCHAR(255) NOT NULL,                -- password_hash()
  failed_count   TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until   DATETIME     NULL,
  last_login_at  DATETIME     NULL,
  UNIQUE KEY uq_login (login)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 設定（インストラクター名、通知先、保存期間、Rezio の鍵など）。秘密の値は暗号化して保存する
CREATE TABLE settings (
  name           VARCHAR(60)  PRIMARY KEY,
  value          TEXT         NOT NULL,
  is_secret      TINYINT(1)   NOT NULL DEFAULT 0,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO settings (name, value, is_secret) VALUES
  -- instructors：インストラクターの姓（管理画面の設定で入力。リポジトリには書かない）
  ('instructors',   '', 0),
  ('shop_name',     '黑潮潛水', 0),
  ('notify_emails', '', 0),
  ('line_group_id', '', 1),
  ('line_token',    '', 1),
  ('line_secret',   '', 1),
  ('guest_mail',    '1', 0),
  ('mail_reply_to', '', 0),
  ('rezio_store',   '', 1),
  ('rezio_key',     '', 1),
  ('keep_years',    '3', 0),
  ('mail_from',     'info@heichaodive.com', 0),
  ('schema_version', '4', 0);

-- 記録（通知の送信、管理画面での閲覧・操作）
CREATE TABLE logs (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  staff_id       INT UNSIGNED NULL,
  action         VARCHAR(40)  NOT NULL,                -- view_cert, view_pdf, set_cert_status, notify_line, notify_mail, rezio_sync ...
  target         VARCHAR(80)  NULL,
  detail         VARCHAR(500) NULL,
  KEY ix_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
