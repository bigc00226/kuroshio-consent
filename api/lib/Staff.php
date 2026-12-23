<?php
// 管理画面のログイン（スタッフ）。セッションは Cookie（Secure・HttpOnly・SameSite=Strict）。
// 最初のアカウントは config.php の staff から作る（パネルを使わずに設置するため）。

final class Staff
{
    const MAX_FAIL = 5;        // 続けて5回まちがえたら
    const LOCK_MIN = 15;       // 15分ログインできない
    const IDLE_SEC = 43200;    // 12時間操作がなければログアウト

    public static function start(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) return;
        $https = (($_SERVER['HTTPS'] ?? '') !== '' && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
        session_name('kuroshio_staff');
        session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Strict']);
        ini_set('session.use_strict_mode', '1');
        ini_set('session.gc_maxlifetime', (string)self::IDLE_SEC);
        // 共用サーバーの /tmp ではなく、非公開フォルダにセッションを置く
        $dir = App::dataDir() . '/sessions';
        if (!is_dir($dir)) mkdir($dir, 0700, true);
        session_save_path($dir);
        session_start();
    }

    public static function current(): ?array
    {
        self::start();
        $id = (int)($_SESSION['staff'] ?? 0);
        if (!$id) return null;
        if (time() - (int)($_SESSION['seen'] ?? 0) > self::IDLE_SEC) {
            self::logout();
            return null;
        }
        $_SESSION['seen'] = time();
        $st = App::db()->prepare('SELECT id, login, name FROM staff WHERE id = ?');
        $st->execute([$id]);
        $s = $st->fetch();
        return $s ?: null;
    }

    public static function require(): array
    {
        $s = self::current();
        if (!$s) App::fail('login', 401);
        return $s;
    }

    // 書き換える操作は、この画面（同じサイト）からの送信だけ受け付ける
    public static function checkPost(): void
    {
        $host = (string)($_SERVER['HTTP_HOST'] ?? '');
        $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
        if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== parse_url('http://' . $host, PHP_URL_HOST)) App::fail('origin', 403);
        if (($_SERVER['HTTP_X_KUROSHIO'] ?? '') !== '1') App::fail('origin', 403);
    }

    private static function seed(): void
    {
        $db = App::db();
        if ((int)$db->query('SELECT COUNT(*) FROM staff')->fetchColumn() > 0) return;
        $s = App::config()['staff'] ?? null;
        if (!is_array($s) || empty($s['login']) || empty($s['pass'])) return;
        $db->prepare('INSERT INTO staff (login, name, pass_hash) VALUES (?, ?, ?)')
            ->execute([$s['login'], $s['name'] ?? $s['login'], password_hash($s['pass'], PASSWORD_DEFAULT)]);
    }

    public static function login(string $login, string $pass): array
    {
        self::start();
        self::seed();
        $db = App::db();
        $st = $db->prepare('SELECT * FROM staff WHERE login = ?');
        $st->execute([$login]);
        $s = $st->fetch();
        // ロックは接続元（IP）ごと：ほかの人がまちがえても、お店のスタッフはログインできる
        //   この接続元で、最後にログインできたあと、15分以内に5回まちがえたら15分ロック
        $ip = App::ip();
        $st = $db->prepare("SELECT COUNT(*) FROM logs WHERE action = 'login_fail' AND detail LIKE ? AND at > NOW() - INTERVAL " . self::LOCK_MIN . " MINUTE
            AND id > (SELECT COALESCE(MAX(x.id), 0) FROM (SELECT id FROM logs WHERE action = 'login' AND detail = ?) x)");
        $st->execute(['% ' . $ip, $ip]);
        if ((int)$st->fetchColumn() >= self::MAX_FAIL) {
            App::log('login_locked', $s ? 'staff:' . $s['id'] : null, $ip);
            App::fail('locked', 429);
        }
        if (!$s || !password_verify($pass, $s['pass_hash'])) {
            usleep(400000);
            App::log('login_fail', $s ? 'staff:' . $s['id'] : null, mb_substr(str_replace(' ', '_', $login), 0, 60) . ' ' . $ip);
            App::fail('bad_login', 401);
        }
        if (password_needs_rehash($s['pass_hash'], PASSWORD_DEFAULT)) {
            $db->prepare('UPDATE staff SET pass_hash = ? WHERE id = ?')->execute([password_hash($pass, PASSWORD_DEFAULT), $s['id']]);
        }
        $db->prepare('UPDATE staff SET failed_count = 0, locked_until = NULL, last_login_at = ? WHERE id = ?')->execute([App::now(), $s['id']]);
        session_regenerate_id(true);
        $_SESSION['staff'] = (int)$s['id'];
        $_SESSION['seen'] = time();
        App::log('login', 'staff:' . $s['id'], App::ip());
        return ['id' => (int)$s['id'], 'login' => $s['login'], 'name' => $s['name']];
    }

    public static function logout(): void
    {
        self::start();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Strict']);
        }
        session_destroy();
    }

    public static function changePassword(int $id, string $old, string $new): void
    {
        $st = App::db()->prepare('SELECT pass_hash FROM staff WHERE id = ?');
        $st->execute([$id]);
        if (!password_verify($old, (string)$st->fetchColumn())) App::fail('bad_login', 422);
        if (mb_strlen($new) < 8) App::fail('short', 422);
        App::db()->prepare('UPDATE staff SET pass_hash = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $id]);
        App::log('password', 'staff:' . $id);
    }
}
