<?php
// 予約・参加者まわりの共通処理（お客様の画面の API から使う）

final class Consent
{
    const PROFILE_TEXT = ['name', 'roma', 'birth', 'blood', 'postal', 'address', 'tel', 'mobile', 'email', 'emName', 'emTel', 'emRel', 'health', 'org', 'level', 'lastDive', 'flight'];
    const PROFILE_LIST = ['anx', 'improve', 'future'];
    // 選択肢の値（js/i18n.js の OPT と同じ）。これ以外の値は受け取らない
    const OPT_CODES = [
        'anx' => ['ear', 'seasick', 'breath', 'nervous', 'period'],
        'improve' => ['all', 'gear', 'buoyancy', 'bc', 'boat', 'drift'],
        'future' => ['adv', 'deep', 'drift', 'boat', 'night'],
    ];
    // card：ライセンスあり（団体はカードの写真で確認するので選ばせない）。PADI などは以前の形の提出用
    const ORGS = ['none', 'card', 'PADI', 'NAUI', 'CMAS', 'SSI', 'BSAC'];
    const BLOOD = ['A', 'B', 'O', 'AB', '?'];
    const DOCS = ['shop', 'medical', 'safety', 'liability'];

    public static function bookingByKey($k): ?array
    {
        if (!App::isKey($k)) return null;
        $st = App::db()->prepare('SELECT * FROM bookings WHERE url_key = ?');
        $st->execute([$k]);
        $b = $st->fetch();
        return $b ?: null;
    }

    public static function bookingById(int $id): ?array
    {
        $st = App::db()->prepare('SELECT * FROM bookings WHERE id = ?');
        $st->execute([$id]);
        $b = $st->fetch();
        return $b ?: null;
    }

    public static function activeCount(int $bookingId): int
    {
        $st = App::db()->prepare("SELECT COUNT(*) FROM participants WHERE booking_id = ? AND status = 'active'");
        $st->execute([$bookingId]);
        return (int)$st->fetchColumn();
    }

    // 画面の「メニュー」。判定はスノーケルかダイビングかだけで行う
    public static function course(array $b): string
    {
        return $b['menu_kind'] === 'snorkel' ? 'snorkel' : 'dive';
    }

    // 記入できる期限：参加日の翌日まで
    public static function open(array $b): bool
    {
        return $b['status'] === 'active' && $b['date'] >= date('Y-m-d', strtotime('-1 day'));
    }

    public static function bookingView(array $b): array
    {
        return [
            'ref' => $b['ref'],
            'date' => $b['date'],
            'time' => $b['time'] ? substr($b['time'], 0, 5) : '',
            'course' => self::course($b),
            'menu' => Board::menu($b),
            'option' => (string)$b['option_name'],
            'pax' => (int)$b['pax'],
            'submitted' => self::activeCount((int)$b['id']),
            'status' => $b['status'] !== 'active' ? 'cancelled' : (self::open($b) ? 'active' : 'closed'),
            'instructors' => App::setting('instructors'),
            'shop' => App::setting('shop_name', '黑潮潛水'),
            'env' => App::env(),
        ];
    }

    public static function linkUrl(string $page, string $param, string $key): string
    {
        return App::baseUrl() . $page . '?' . $param . '=' . $key;
    }

    // 保護者用・診断書用リンクの期限：参加日の翌日の終わりまで
    public static function linkExpiry(array $b): string
    {
        return date('Y-m-d 23:59:59', strtotime($b['date'] . ' +1 day'));
    }

    // ---- 受け取った内容の確認 ----
    public static function cleanProfile($p): ?array
    {
        if (!is_array($p)) return null;
        $out = [];
        foreach (self::PROFILE_TEXT as $k) {
            $v = $p[$k] ?? '';
            if (!is_string($v)) return null;
            $out[$k] = mb_substr(trim($v), 0, 200);
        }
        foreach (self::PROFILE_LIST as $k) {
            $v = $p[$k] ?? [];
            if (!is_array($v)) return null;
            $codes = self::OPT_CODES[$k];
            $out[$k] = array_values(array_unique(array_filter($v, function ($x) use ($codes) { return is_string($x) && in_array($x, $codes, true); })));
        }
        $out['roma'] = mb_strtoupper($out['roma']);
        // 氏名の列は 120 文字まで
        $out['name'] = mb_substr($out['name'], 0, 120);
        $out['roma'] = mb_substr($out['roma'], 0, 120);
        foreach (['name', 'roma', 'address', 'mobile', 'emName', 'emTel', 'emRel', 'flight'] as $k) {
            if ($out[$k] === '') return null;
        }
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $out['birth']) || !checkdate((int)substr($out['birth'], 5, 2), (int)substr($out['birth'], 8, 2), (int)substr($out['birth'], 0, 4))) return null;
        if (!in_array($out['health'], ['good', 'bad'], true) || !in_array($out['org'], self::ORGS, true) || !in_array($out['blood'], self::BLOOD, true)) return null;
        // 帰りの飛行機：日時か「未定・乗らない」（none）
        if ($out['flight'] !== 'none' && !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/', $out['flight'])) return null;
        return $out;
    }

    public static function cleanMedical($m): ?array
    {
        if (!is_array($m) || !is_array($m['q'] ?? null) || count($m['q']) !== 10) return null;
        $q = array_map(function ($v) { return $v === true || $v === 1 || $v === '1'; }, array_values($m['q']));
        $box = [];
        foreach (Rules::BOX_SIZE as $k => $n) {
            $src = is_array($m['box'][$k] ?? null) ? array_values($m['box'][$k]) : [];
            $box[$k] = [];
            for ($i = 0; $i < $n; $i++) $box[$k][] = ($src[$i] ?? false) === true;
        }
        return ['q' => $q, 'box' => $box];
    }

    // 書類ごとの「同意して署名」の日時
    public static function cleanAgreed($a, bool $minor): ?array
    {
        if (!is_array($a)) return null;
        $out = [];
        foreach (self::DOCS as $k) {
            $v = $a[$k] ?? null;
            if ($v === null) {
                if ($k === 'medical' && $minor) continue; // 未成年の体調申告書は保護者が署名する
                return null;
            }
            if (App::dt($v) === null) return null;
            $out[$k] = (string)$v;
        }
        return $out;
    }

    // ---- 参加者の情報を画面に返す形に（保護者用・診断書用・本人の画面） ----
    public static function participantView(array $p): array
    {
        $b = self::bookingById((int)$p['booking_id']);
        $db = App::db();
        $st = $db->prepare('SELECT * FROM signatures WHERE participant_id = ? ORDER BY id');
        $st->execute([$p['id']]);
        $self = null;
        $guard = null;
        foreach ($st->fetchAll() as $s) {
            if ($s['role'] === 'self') $self = $s; else $guard = $s;
        }
        $st = $db->prepare('SELECT COUNT(*) FROM guardian_links WHERE participant_id = ?');
        $st->execute([$p['id']]);
        $remote = (int)$st->fetchColumn() > 0;
        $med = json_decode($p['medical_json'], true);
        $guardian = null;
        if ($p['is_minor']) {
            $guardian = ['mode' => $remote ? 'remote' : 'here', 'name' => '', 'rel' => '', 'sig' => '', 'signedAt' => null];
            if ($guard) {
                $guardian = ['mode' => $remote ? 'remote' : 'here', 'name' => $guard['signer_name'], 'rel' => (string)$guard['relation'],
                    'sig' => self::imageUrl($guard['image_file']), 'signedAt' => App::iso($guard['signed_at'])];
            } elseif ($remote) {
                $prof = json_decode($p['profile_json'], true);
                $guardian['name'] = (string)($prof['emName'] ?? '');
                $guardian['rel'] = (string)($prof['emRel'] ?? '');
            }
        }
        return [
            'booking' => [
                'ref' => $b['ref'], 'date' => $b['date'], 'time' => $b['time'] ? substr($b['time'], 0, 5) : '',
                'course' => self::course($b), 'menu' => Board::menu($b), 'option' => (string)$b['option_name'],
            ],
            'instructors' => App::setting('instructors'),
            'entry' => [
                'p' => json_decode($p['profile_json'], true),
                'q' => $med['q'],
                'box' => $med['box'],
                'sig' => $self ? self::imageUrl($self['image_file']) : '',
                'lic' => self::licenseUrl((int)$p['id']),
                'signed' => $self ? json_decode($self['agreed_json'], true) : [],
                'submittedAt' => App::iso($p['submitted_at']),
                'lang' => $p['lang'],
                'guardian' => $guardian,
                'cert' => $p['needs_cert'] ? ['status' => $p['cert_status']] : null,
            ],
            'guardianStatus' => $p['guardian_status'],
            'certStatus' => $p['cert_status'],
        ];
    }

    // ライセンスカードの写真（PDF を作り直すときに使う）
    private static function licenseUrl(int $pid): string
    {
        $st = App::db()->prepare("SELECT path FROM files WHERE participant_id = ? AND kind = 'license' ORDER BY id DESC LIMIT 1");
        $st->execute([$pid]);
        $f = $st->fetchColumn();
        return $f ? self::imageUrl($f) : '';
    }

    private static function imageUrl(string $rel): string
    {
        $bin = App::readFile($rel);
        if ($bin === null) return '';
        $mime = substr($bin, 0, 8) === "\x89PNG\r\n\x1a\n" ? 'image/png' : 'image/jpeg';
        return 'data:' . $mime . ';base64,' . base64_encode($bin);
    }

    // 参加日やメニューが変わったときに、提出済みの方の年齢と診断書の要否を今の予約で決め直す
    //   新しく診断書が必要になった方には、診断書を送るリンクを作る（ご案内メールは自動メールの設定に従う）
    public static function reassess(int $bid): void
    {
        $b = self::bookingById($bid);
        if (!$b) return;
        $db = App::db();
        $st = $db->prepare("SELECT p.*, (SELECT COUNT(*) FROM cert_links l WHERE l.participant_id = p.id) AS has_link FROM participants p WHERE p.booking_id = ? AND p.status = 'active' AND p.deleted_at IS NULL");
        $st->execute([$bid]);
        foreach ($st->fetchAll() as $p) {
            $m = json_decode((string)$p['medical_json'], true) ?: [];
            $a = Rules::assess(['birth' => $p['birth'], 'date' => $b['date'], 'course' => self::course($b), 'q' => $m['q'] ?? [], 'box' => $m['box'] ?? []]);
            $cs = $p['cert_status'];
            if ($a['doctor'] && $cs === 'none') $cs = 'waiting';
            if (!$a['doctor'] && $cs === 'waiting') $cs = 'none';
            $need = $cs !== 'none' ? 1 : 0; // 受け取った診断書の記録は残す
            $reasons = $a['reasons'] ? mb_substr(implode(',', $a['reasons']), 0, 200) : null;
            $minor = $a['minor'] ? 1 : 0;
            // 新しく未成年になった方：保護者が離れた場所から署名できるリンクを作る
            $gs = $p['guardian_status'];
            if ($minor && $gs === 'none') {
                $gs = 'waiting';
                $db->prepare('INSERT INTO guardian_links (participant_id, url_key, expires_at) VALUES (?, ?, ?)')->execute([$p['id'], App::key(), self::linkExpiry($b)]);
            }
            if ((int)$a['age'] !== (int)$p['age'] || $need !== (int)$p['needs_cert'] || $cs !== $p['cert_status'] || $reasons !== $p['cert_reasons'] || $minor !== (int)$p['is_minor'] || $gs !== $p['guardian_status']) {
                // 診断書が新しく必要になったら、診断書のご案内をもう一度送れるようにする
                $mailAt = ($cs === 'waiting' && $p['cert_status'] !== 'waiting') ? null : $p['cert_mail_at'];
                $db->prepare('UPDATE participants SET age = ?, is_minor = ?, needs_cert = ?, cert_status = ?, cert_reasons = ?, guardian_status = ?, cert_mail_at = ? WHERE id = ?')
                    ->execute([$a['age'], $minor, $need, $cs, $reasons, $gs, $mailAt, $p['id']]);
                App::log('reassess', 'participant:' . $p['id'], "age {$p['age']}->{$a['age']} cert {$p['cert_status']}->$cs");
            }
            if ($need && !(int)$p['has_link']) {
                $db->prepare('INSERT INTO cert_links (participant_id, url_key, expires_at) VALUES (?, ?, ?)')->execute([$p['id'], App::key(), self::linkExpiry($b)]);
            }
        }
    }

    public static function participantByLink(string $table, $k): ?array
    {
        if (!App::isKey($k) || !in_array($table, ['guardian_links', 'cert_links'], true)) return null;
        $st = App::db()->prepare("SELECT p.*, l.expires_at AS link_expires, l.id AS link_id, b.date AS link_b_date" . ($table === 'guardian_links' ? ', l.used_at AS link_used' : '') .
            " FROM $table l JOIN participants p ON p.id = l.participant_id JOIN bookings b ON b.id = p.booking_id WHERE l.url_key = ? AND p.deleted_at IS NULL");
        $st->execute([$k]);
        $p = $st->fetch();
        if (!$p) return null;
        // 予約の日付が変わったときも、今の参加日の翌日まで使えるようにする
        $p['link_expires'] = self::linkExpiry(['date' => $p['link_b_date']]);
        return $p;
    }
}
