<?php
// サーバー側の共通処理：設定の読み込み、DB、JSON の返し方、ファイルの保存、初回のテーブル作成。
// Xserver の PHP 7.4 で動くように書いている（match、?->、名前付き引数などは使わない）。

final class App
{
    const SCHEMA_VERSION = 4;

    private static $config = null;
    private static $pdo = null;

    public static function config(): array
    {
        if (self::$config === null) {
            $file = PRIV . '/config.php';
            if (!is_file($file)) throw new RuntimeException('config.php がありません');
            self::$config = require $file;
        }
        return self::$config;
    }

    public static function env(): string
    {
        $c = self::config();
        return ($c['env'] ?? 'test') === 'live' ? 'live' : 'test';
    }

    public static function baseUrl(): string
    {
        $c = self::config();
        return rtrim((string)($c['base_url'] ?? ''), '/') . '/';
    }

    public static function db(): PDO
    {
        if (self::$pdo === null) {
            $c = self::config()['db'];
            self::$pdo = new PDO(
                'mysql:host=' . $c['host'] . ';dbname=' . $c['name'] . ';charset=utf8mb4',
                $c['user'],
                $c['pass'],
                [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false,
                ]
            );
            self::$pdo->exec("SET time_zone = '+09:00'");
            self::install();
        }
        return self::$pdo;
    }

    // 初めて動いたときにテーブルを作る。済んだら印のファイルを置き、次からは DB を見に行かない
    private static function install(): void
    {
        $mark = self::dataDir() . '/.schema-v' . self::SCHEMA_VERSION;
        if (is_file($mark)) return;
        $db = self::$pdo;
        $db->query("SELECT GET_LOCK('consent_install', 20)");
        try {
            $has = $db->query("SHOW TABLES LIKE 'bookings'")->fetchColumn();
            if (!$has) {
                $sql = file_get_contents(ROOT . '/db/schema.sql');
                $sql = preg_replace('/^\s*--.*$/m', '', $sql);
                $sql = preg_replace('/\s--[^\n]*$/m', '', $sql);
                foreach (preg_split('/;\s*(\n|$)/', $sql) as $stmt) {
                    if (trim($stmt) !== '') $db->exec($stmt);
                }
            } else {
                self::upgrade($db);
            }
            file_put_contents($mark, date('c'));
        } finally {
            $db->query("SELECT RELEASE_LOCK('consent_install')");
        }
    }

    // すでに表がある場所（テスト用サイトなど）を新しい形にそろえる。何度実行しても同じ結果になる
    private static function upgrade(PDO $db): void
    {
        // v2：ライセンスカードの写真、医師に見せる体調申告書のPDFを保存できるようにする
        $db->exec("ALTER TABLE files MODIFY kind ENUM('signed_pdf','cert','license','medical_pdf') NOT NULL");
        // v3：診断書を見て「参加不可」にできるようにする。LINE の署名確認用の鍵
        $db->exec("ALTER TABLE participants MODIFY cert_status ENUM('none','waiting','received','ok','ng') NOT NULL DEFAULT 'none'");
        $db->exec("INSERT IGNORE INTO settings (name, value, is_secret) VALUES ('line_secret', '', 1)");
        // v4：お客様への自動メールの記録、Rezio の取り込みの差分
        $cols = function ($t) use ($db) { return array_column($db->query("SHOW COLUMNS FROM $t")->fetchAll(), 'Field'); };
        $b = $cols('bookings');
        if (!in_array('remind_sent_at', $b, true)) $db->exec('ALTER TABLE bookings ADD remind_sent_at DATETIME NULL AFTER url_sent_at');
        if (!in_array('rezio_hash', $b, true)) $db->exec('ALTER TABLE bookings ADD rezio_hash CHAR(40) NULL AFTER remind_sent_at');
        if (!in_array('cert_mail_at', $cols('participants'), true)) $db->exec('ALTER TABLE participants ADD cert_mail_at DATETIME NULL');
        $db->exec("INSERT IGNORE INTO settings (name, value, is_secret) VALUES ('guest_mail', '1', 0), ('mail_reply_to', '', 0)");
        $db->exec("UPDATE settings SET value = '" . self::SCHEMA_VERSION . "' WHERE name = 'schema_version'");
    }

    public static function dataDir(): string
    {
        $dir = PRIV . '/data';
        if (!is_dir($dir)) mkdir($dir, 0700, true);
        return $dir;
    }

    public static function now(): string
    {
        return date('Y-m-d H:i:s');
    }

    public static function today(): string
    {
        return date('Y-m-d');
    }

    public static function key(): string
    {
        return bin2hex(random_bytes(16));
    }

    public static function isKey($s): bool
    {
        return is_string($s) && preg_match('/^[a-f0-9]{32}$/', $s) === 1;
    }

    // 設定の値。秘密の値（LINE・Rezio の鍵）は暗号化して保存しているので、ここで戻す
    public static function setting(string $name, string $default = ''): string
    {
        $st = self::db()->prepare('SELECT value, is_secret FROM settings WHERE name = ?');
        $st->execute([$name]);
        $r = $st->fetch();
        if (!$r) return $default;
        $v = (string)$r['value'];
        return $r['is_secret'] ? self::decrypt($v) : $v;
    }

    public static function setSetting(string $name, string $value): void
    {
        $st = self::db()->prepare('SELECT is_secret FROM settings WHERE name = ?');
        $st->execute([$name]);
        $secret = $st->fetchColumn();
        if ($secret === false) {
            self::db()->prepare('INSERT INTO settings (name, value, is_secret) VALUES (?, ?, 0)')->execute([$name, $value]);
            return;
        }
        if ($secret && $value !== '') $value = self::encrypt($value);
        self::db()->prepare('UPDATE settings SET value = ? WHERE name = ?')->execute([$value, $name]);
    }

    // 暗号化の鍵は config.php の secret_key（DB とは別の場所）。無ければそのまま保存する
    private static function cryptKey(): ?string
    {
        $k = (string)(self::config()['secret_key'] ?? '');
        return ($k !== '' && function_exists('openssl_encrypt')) ? hash('sha256', $k, true) : null;
    }

    public static function encrypt(string $plain): string
    {
        $k = self::cryptKey();
        if ($k === null) return $plain;
        $iv = random_bytes(12);
        $tag = '';
        $c = openssl_encrypt($plain, 'aes-256-gcm', $k, OPENSSL_RAW_DATA, $iv, $tag);
        return 'enc:' . base64_encode($iv . $tag . $c);
    }

    public static function decrypt(string $v): string
    {
        if (strpos($v, 'enc:') !== 0) return $v;
        $k = self::cryptKey();
        $raw = base64_decode(substr($v, 4), true);
        if ($k === null || $raw === false || strlen($raw) < 29) return '';
        $p = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', $k, OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
        return $p === false ? '' : $p;
    }

    // ---- 返し方 ----
    public static function json($data, int $status = 200): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function fail(string $code, int $status = 400, array $extra = []): void
    {
        self::json(array_merge(['error' => $code], $extra), $status);
    }

    public static function method(string ...$allowed): string
    {
        $m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if (!in_array($m, $allowed, true)) self::fail('method', 405);
        return $m;
    }

    public static function log(string $action, ?string $target = null, ?string $detail = null): void
    {
        try {
            $st = self::db()->prepare('INSERT INTO logs (action, target, detail) VALUES (?, ?, ?)');
            $st->execute([$action, $target, $detail === null ? null : mb_substr($detail, 0, 500)]);
        } catch (Throwable $e) {
            self::errorLog($e);
        }
    }

    public static function errorLog(Throwable $e): void
    {
        $dir = self::dataDir() . '/logs';
        if (!is_dir($dir)) mkdir($dir, 0700, true);
        $line = date('c') . ' ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine() . "\n";
        file_put_contents($dir . '/error-' . date('Ym') . '.log', $line, FILE_APPEND | LOCK_EX);
    }

    // ---- 受け取ったデータ ----
    public static function ip(): string
    {
        return substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
    }

    public static function ua(): string
    {
        return mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255);
    }

    // multipart の data（JSON）を配列で返す
    public static function input(): array
    {
        $raw = $_POST['data'] ?? null;
        if ($raw === null) $raw = file_get_contents('php://input');
        $d = json_decode((string)$raw, true);
        if (!is_array($d)) self::fail('bad_json');
        return $d;
    }

    // "data:image/png;base64,..." を中身に戻す。形式と大きさを確かめる
    public static function dataUrl($s, array $types, int $max): ?array
    {
        if (!is_string($s) || !preg_match('#^data:(image/(png|jpeg));base64,([A-Za-z0-9+/=]+)$#', $s, $m)) return null;
        if (!in_array($m[1], $types, true)) return null;
        $bin = base64_decode($m[3], true);
        if ($bin === false || strlen($bin) < 60 || strlen($bin) > $max) return null;
        $isPng = substr($bin, 0, 8) === "\x89PNG\r\n\x1a\n";
        $isJpg = substr($bin, 0, 3) === "\xff\xd8\xff";
        if (($m[1] === 'image/png' && !$isPng) || ($m[1] === 'image/jpeg' && !$isJpg)) return null;
        return ['mime' => $m[1], 'bin' => $bin, 'ext' => $m[1] === 'image/png' ? 'png' : 'jpg'];
    }

    // アップロードされた PDF を確かめて中身を返す
    public static function uploadedPdf(string $field, int $max): ?string
    {
        $f = $_FILES[$field] ?? null;
        if (!$f || ($f['error'] ?? 1) !== UPLOAD_ERR_OK || $f['size'] > $max) return null;
        $bin = file_get_contents($f['tmp_name']);
        return substr($bin, 0, 5) === '%PDF-' ? $bin : null;
    }

    // ファイルを _private/data/files/年/予約ID/ に置き、files テーブル用の情報を返す
    public static function saveFile(int $bookingId, string $bin, string $ext): array
    {
        $rel = 'files/' . date('Y') . '/' . $bookingId;
        $dir = self::dataDir() . '/' . $rel;
        if (!is_dir($dir)) mkdir($dir, 0700, true);
        $name = self::key() . '.' . $ext;
        if (file_put_contents($dir . '/' . $name, $bin, LOCK_EX) === false) throw new RuntimeException('ファイルを保存できません');
        return ['path' => $rel . '/' . $name, 'bytes' => strlen($bin), 'sha256' => hash('sha256', $bin)];
    }

    public static function readFile(string $rel): ?string
    {
        if (strpos($rel, '..') !== false) return null;
        $f = self::dataDir() . '/' . $rel;
        return is_file($f) ? file_get_contents($f) : null;
    }

    public static function addFile(int $participantId, string $kind, array $saved, string $mime): void
    {
        $st = self::db()->prepare('INSERT INTO files (participant_id, kind, path, mime, bytes, sha256) VALUES (?, ?, ?, ?, ?, ?)');
        $st->execute([$participantId, $kind, $saved['path'], $mime, $saved['bytes'], $saved['sha256']]);
    }

    public static function iso(?string $dt): ?string
    {
        return $dt ? str_replace(' ', 'T', $dt) . '+09:00' : null;
    }

    // 画面から来た '2026-12-19T10:00:00+09:00' を DB の DATETIME に
    public static function dt($s): ?string
    {
        if (!is_string($s) || !preg_match('/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/', $s, $m)) return null;
        return $m[1] . ' ' . $m[2];
    }
}
