<?php
// 管理画面に出す予約・提出状況と、社内通知（LINE・メール）の文面。
// 通知の文面は、管理画面の「社内通知」の見本と同じものをここで作る（送る内容と見本がずれないように）。

final class Board
{
    const TODO = ['none' => '未提出', 'guardian' => '保護者の署名待ち', 'cert' => '診断書待ち', 'received' => '診断書の確認待ち', 'ng' => '参加不可'];
    const WD = ['日', '月', '火', '水', '木', '金', '土'];

    public static function md(string $d): string
    {
        $t = strtotime($d . ' 12:00:00');
        return (int)date('n', $t) . '/' . (int)date('j', $t) . '（' . self::WD[(int)date('w', $t)] . '）';
    }

    public static function addDays(string $d, int $n): string
    {
        return date('Y-m-d', strtotime($d . ' 12:00:00 ' . ($n >= 0 ? '+' : '') . $n . ' days'));
    }

    public static function joinUrl(array $b): string
    {
        return App::baseUrl() . 'join.html?k=' . $b['url_key'];
    }

    // 予約と、提出済みの参加者（出し直しで入れ替わった分は除く）
    public static function bookings(string $from, string $to, bool $withCancelled = true): array
    {
        $st = App::db()->prepare('SELECT * FROM bookings WHERE date BETWEEN ? AND ?' . ($withCancelled ? '' : " AND status = 'active'") . ' ORDER BY date, time, id');
        $st->execute([$from, $to]);
        $rows = $st->fetchAll();
        if (!$rows) return [];
        $ids = array_map(function ($b) { return (int)$b['id']; }, $rows);
        $st = App::db()->query("SELECT * FROM participants WHERE status = 'active' AND deleted_at IS NULL AND booking_id IN (" . implode(',', $ids) . ') ORDER BY submitted_at, id');
        $by = [];
        foreach ($st->fetchAll() as $p) $by[(int)$p['booking_id']][] = $p;
        foreach ($rows as &$b) $b['people'] = $by[(int)$b['id']] ?? [];
        return $rows;
    }

    // 1人分のまだ終わっていないこと（管理画面の Store.check と同じ考え方）
    public static function todo(array $p): array
    {
        $t = [];
        if ($p['is_minor'] && $p['guardian_status'] !== 'signed') $t[] = 'guardian';
        if ($p['needs_cert']) {
            if ($p['cert_status'] === 'waiting' || $p['cert_status'] === 'none') $t[] = 'cert';
            elseif ($p['cert_status'] === 'received') $t[] = 'received';
            elseif ($p['cert_status'] === 'ng') $t[] = 'ng';
        }
        return $t;
    }

    public static function stats(array $b): array
    {
        $s = ['size' => (int)$b['pax'], 'submitted' => count($b['people']), 'done' => 0, 'guardian' => [], 'cert' => [], 'received' => [], 'ng' => []];
        foreach ($b['people'] as $p) {
            $t = self::todo($p);
            if (!$t) $s['done']++;
            foreach ($t as $k) $s[$k][] = $p['name'];
        }
        $s['none'] = max(0, $s['size'] - $s['submitted']);
        $s['open'] = $s['size'] - $s['done'];
        return $s;
    }

    // ---- 社内通知：その日の12:00に、明日の分と1週間後の分を1通にまとめて送る（LINE の無料枠を使い切らないため） ----
    public static function digest(string $today): ?array
    {
        $parts = [];
        $open = 0;
        foreach ([[1, '明日'], [7, '1週間後']] as $w) {
            $date = self::addDays($today, $w[0]);
            $list = self::bookings($date, $date, false);
            if (!$list) continue;
            $size = 0;
            $o = 0;
            $lines = [];
            foreach ($list as $b) {
                $s = self::stats($b);
                $size += $s['size'];
                $o += $s['open'];
                $lines[] = '';
                $lines[] = ($b['time'] ? substr($b['time'], 0, 5) . ' ' : '') . self::menu($b) . '　' . ($b['leader_name'] ?: '代表者名なし') . ' 様（' . $s['size'] . '名）';
                foreach (self::TODO as $k => $label) {
                    if ($k === 'none') {
                        if ($s['none']) $lines[] = '・未提出　' . $s['none'] . '名';
                    } elseif ($s[$k]) {
                        $lines[] = '・' . $label . '　' . implode('、', array_map(function ($n) { return $n . ' 様'; }, $s[$k]));
                    }
                }
                if (!$s['open']) $lines[] = '・全員完了';
            }
            $open += $o;
            $head = '■ ' . $w[1] . ' ' . self::md($date) . '　' . count($list) . '件・' . $size . '名' . ($o ? '　対応が必要な方 ' . $o . '名' : '　全員の手続きが完了');
            $parts[] = $head . "\n" . ltrim(implode("\n", $lines), "\n");
        }
        if (!$parts) return null;
        $subject = '【同意書】' . self::md($today) . ($open ? ' 対応が必要な方 ' . $open . '名' : ' 全員の手続きが完了しています');
        $body = implode("\n\n", $parts) . "\n\n一覧を開く\n" . App::baseUrl() . 'admin.html?tab=day';
        if (App::env() === 'test') $subject = '（テスト）' . $subject;
        return ['subject' => $subject, 'body' => $body, 'open' => $open];
    }

    public static function menu(array $b): string
    {
        // Rezio の予約はオプション名がメニュー（商品名は総称）。手入力・テストの予約は商品名がメニュー（オプションはポイント）
        if ($b['source'] === 'rezio' && !empty($b['option_name'])) return (string)$b['option_name'];
        if ($b['product_name']) return (string)$b['product_name'];
        return $b['menu_kind'] === 'snorkel' ? 'スノーケル' : 'ダイビング';
    }

    // ---- 送る ----
    public static function sendLine(string $text): array
    {
        $token = App::setting('line_token');
        $to = App::setting('line_group_id');
        if ($token === '' || $to === '') return ['ok' => false, 'error' => 'not_set'];
        $body = json_encode(['to' => $to, 'messages' => [['type' => 'text', 'text' => mb_substr($text, 0, 4900)]]], JSON_UNESCAPED_UNICODE);
        $r = self::http('https://api.line.me/v2/bot/message/push', ['Content-Type: application/json', 'Authorization: Bearer ' . $token], $body);
        $ok = $r['status'] === 200;
        App::log('notify_line', null, $ok ? 'ok' : 'error ' . $r['status'] . ' ' . mb_substr($r['body'], 0, 200));
        return $ok ? ['ok' => true] : ['ok' => false, 'error' => 'line_' . $r['status']];
    }

    public static function sendMail(string $subject, string $body): array
    {
        $to = self::emails(App::setting('notify_emails'));
        if (!$to) return ['ok' => false, 'error' => 'not_set'];
        $ok = Mailer::send(implode(', ', $to), $subject, $body);
        App::log('notify_mail', null, ($ok ? 'ok ' : 'error ') . count($to));
        return $ok ? ['ok' => true] : ['ok' => false, 'error' => 'mail'];
    }

    public static function emails(string $s): array
    {
        $out = [];
        foreach (preg_split('/[\s,;、，]+/u', $s) as $e) {
            if ($e !== '' && filter_var($e, FILTER_VALIDATE_EMAIL)) $out[] = $e;
        }
        return array_values(array_unique($out));
    }

    public static function http(string $url, array $headers, ?string $post = null, int $timeout = 20): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 10]);
        if ($post !== null) {
            curl_setopt($ch, CURLOPT_POST, true);
            curl_setopt($ch, CURLOPT_POSTFIELDS, $post);
        }
        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        return ['status' => $body === false ? 0 : $status, 'body' => $body === false ? $err : (string)$body];
    }

    // 定期処理から：12:00〜18:00 の間で、その日にまだ送っていなければ送る（cron が少し遅れても1日1回だけ）
    public static function dailyNotify(): void
    {
        $today = App::today();
        if (date('H:i') < '12:00' || date('H:i') >= '18:00') return;
        $st = App::db()->prepare("SELECT COUNT(*) FROM logs WHERE action = 'notify_daily' AND target = ?");
        $st->execute([$today]);
        if ((int)$st->fetchColumn() > 0) return;
        App::log('notify_daily', $today, 'start');
        $d = self::digest($today);
        if (!$d) return;
        self::sendLine($d['subject'] . "\n\n" . $d['body']);
        self::sendMail($d['subject'], $d['body']);
    }

    // 保存期間（設定の keep_years、既定3年）を過ぎた予約を、署名・PDF・診断書・写真ごと消す（毎日03:00）
    public static function cleanup(): int
    {
        $years = max(1, (int)App::setting('keep_years', '3'));
        $before = date('Y-m-d', strtotime('-' . $years . ' years'));
        $db = App::db();
        $st = $db->prepare('SELECT id FROM bookings WHERE date < ? ORDER BY id LIMIT 200');
        $st->execute([$before]);
        $n = 0;
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $bid) {
            $paths = $db->query('SELECT f.path FROM files f JOIN participants p ON p.id = f.participant_id WHERE p.booking_id = ' . (int)$bid .
                ' UNION SELECT s.image_file FROM signatures s JOIN participants p ON p.id = s.participant_id WHERE p.booking_id = ' . (int)$bid)->fetchAll(PDO::FETCH_COLUMN);
            foreach ($paths as $rel) {
                if (strpos($rel, '..') !== false) continue;
                $f = App::dataDir() . '/' . $rel;
                if (is_file($f)) @unlink($f);
            }
            $db->prepare('DELETE FROM bookings WHERE id = ?')->execute([$bid]); // 参加者・署名・リンク・ファイルの記録も一緒に消える
            $n++;
        }
        $db->prepare('DELETE FROM logs WHERE at < ?')->execute([$before . ' 00:00:00']);
        if ($n) App::log('cleanup', null, $n . '件の予約を削除（' . $before . 'より前）');
        return $n;
    }
}
