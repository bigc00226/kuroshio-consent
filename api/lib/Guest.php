<?php
// お客様への自動メール（メールアドレスがある予約・参加者だけ）。定期処理から5分ごとに呼ぶ。
//   1. 記入のご案内：予約が入ったら（Rezio から取り込んだ・管理画面で登録した）代表者へ記入用リンク
//   2. 未提出のご案内：参加日の3日前の10:00以降、まだ全員が出していなければ1回だけ
//   3. 診断書のご案内：診断書が必要な方が提出したら、その方へ診断書の送り先リンク
// テスト用サイトでは、管理画面で登録した予約にだけ送る（Rezio から入った実際のお客様には送らない）。

final class Guest
{
    const T = [
        'hant' => [
            'shop' => '黑潮潛水',
            'invite_s' => '【黑潮潛水】請填寫參加同意書（{date}）',
            'invite' => "{leader} 您好：\n\n感謝您預約黑潮潛水。\n參加日期：{date} {time}　{menu}　{pax} 位\n\n出發前，請每位參加者各自填寫一份參加同意書（約 5 分鐘）。\n請將以下連結轉傳給同行的每一位參加者：\n{url}\n\n未滿 18 歲的參加者需要家長或監護人簽名。\n若健康問卷顯示需要醫師診斷，填寫完成後會出現上傳診斷書的說明。\n\n如有任何問題，請直接回覆此信。\n黑潮潛水",
            'remind_s' => '【黑潮潛水】還有 {rest} 位尚未填寫參加同意書（{date}）',
            'remind' => "{leader} 您好：\n\n{date} 的活動，{pax} 位中還有 {rest} 位尚未填寫參加同意書。\n麻煩您將以下連結轉傳給還沒填寫的同行者（每人約 5 分鐘）：\n{url}\n\n如已全部填寫，請忽略此信。\n黑潮潛水",
            'cert_s' => '【黑潮潛水】請上傳醫師診斷書（{date}）',
            'cert' => "{name} 您好：\n\n感謝您填寫參加同意書。\n依照健康問卷的回答（或年齡），參加前需要醫師的診斷書。\n\n1. 請將醫師用的健康聲明書交給醫師：\n{pdf}\n2. 醫囑欄請醫師註明「可以潛水」或「可以浮潛」。\n3. 拿到診斷書後，請從以下連結上傳照片：\n{url}\n\n診斷書可以在活動前上傳，也可以活動當天帶來。\n黑潮潛水",
        ],
        'hans' => [
            'shop' => '黑潮潜水',
            'invite_s' => '【黑潮潜水】请填写参加同意书（{date}）',
            'invite' => "{leader} 您好：\n\n感谢您预约黑潮潜水。\n参加日期：{date} {time}　{menu}　{pax} 位\n\n出发前，请每位参加者各自填写一份参加同意书（约 5 分钟）。\n请将以下链接转发给同行的每一位参加者：\n{url}\n\n未满 18 岁的参加者需要家长或监护人签名。\n若健康问卷显示需要医师诊断，填写完成后会出现上传诊断书的说明。\n\n如有任何问题，请直接回复此邮件。\n黑潮潜水",
            'remind_s' => '【黑潮潜水】还有 {rest} 位尚未填写参加同意书（{date}）',
            'remind' => "{leader} 您好：\n\n{date} 的活动，{pax} 位中还有 {rest} 位尚未填写参加同意书。\n麻烦您将以下链接转发给还没填写的同行者（每人约 5 分钟）：\n{url}\n\n如已全部填写，请忽略此邮件。\n黑潮潜水",
            'cert_s' => '【黑潮潜水】请上传医师诊断书（{date}）',
            'cert' => "{name} 您好：\n\n感谢您填写参加同意书。\n依照健康问卷的回答（或年龄），参加前需要医师的诊断书。\n\n1. 请将医师用的健康声明书交给医师：\n{pdf}\n2. 医嘱栏请医师注明「可以潜水」或「可以浮潜」。\n3. 拿到诊断书后，请从以下链接上传照片：\n{url}\n\n诊断书可以在活动前上传，也可以活动当天带来。\n黑潮潜水",
        ],
        'ja' => [
            'shop' => '黒潮潜水',
            'invite_s' => '【黒潮潜水】同意書のご記入のお願い（{date}）',
            'invite' => "{leader} 様\n\nこの度は黒潮潜水をご予約いただき、ありがとうございます。\nご参加日：{date} {time}　{menu}　{pax}名様\n\nご参加の前に、お一人ずつ同意書のご記入をお願いいたします（約5分）。\n下のリンクを、ご同行の皆さまにお送りください。\n{url}\n\n18歳未満の方は、保護者の方の署名が必要です。\n体調申告で医師の診断が必要になった方には、記入の後に診断書の送り方をご案内します。\n\nご不明な点は、このメールにご返信ください。\n黒潮潜水",
            'remind_s' => '【黒潮潜水】同意書が未提出の方が{rest}名いらっしゃいます（{date}）',
            'remind' => "{leader} 様\n\n{date} のご予約で、{pax}名様のうち{rest}名様の同意書がまだ届いていません。\nお手数ですが、まだの方に下のリンクをお送りください（お一人約5分）。\n{url}\n\nすでに全員ご記入済みの場合は、このメールは破棄してください。\n黒潮潜水",
            'cert_s' => '【黒潮潜水】医師の診断書のお願い（{date}）',
            'cert' => "{name} 様\n\n同意書のご記入、ありがとうございます。\n体調申告のご回答（または年齢）により、ご参加の前に医師の診断書が必要です。\n\n1. 医師用の体調申告書を医師にお見せください。\n{pdf}\n2. 医師の所見の欄に「可以潛水（潜水可）」または「可以浮潛（シュノーケル可）」と書いていただいてください。\n3. 診断書を受け取ったら、下のリンクから写真をお送りください。\n{url}\n\n診断書は、事前に送っていただくか、当日お持ちください。\n黒潮潜水",
        ],
    ];

    private static function fill(string $s, array $v): string
    {
        return preg_replace_callback('/\{(\w+)\}/', function ($m) use ($v) { return array_key_exists($m[1], $v) ? (string)$v[$m[1]] : $m[0]; }, $s);
    }

    private static function lang($l): string
    {
        return isset(self::T[$l]) ? $l : 'hant';
    }

    private static function date(string $d): string
    {
        $t = strtotime($d . ' 12:00:00');
        return date('Y/n/j', $t);
    }

    // テスト用サイトでは、Rezio から入った実際のお客様には送らない
    private static function allowed(array $b): bool
    {
        if (App::setting('guest_mail', '1') !== '1') return false;
        return App::env() === 'live' || $b['source'] === 'manual';
    }

    // Rezio の予約で日本の電話番号のとき（＝日本語）は、日本にお住まいの中国語圏の方もいるため、繁體と日本語を1通に並べて送る。
    // 管理画面で登録した予約は、選んだ言語だけで送る
    private static function langs(array $b): array
    {
        $l = self::lang($b['lang']);
        return $l === 'ja' && $b['source'] === 'rezio' ? ['hant', 'ja'] : [$l];
    }

    // 件名と本文。2言語のときは、件名を「／」で、本文を線で区切って並べる（リンクはそれぞれの言語の画面で開く）
    private static function compose(array $b, string $key, array $extra = []): array
    {
        $subj = $body = [];
        foreach (self::langs($b) as $l) {
            $v = self::bookingVars($b, $l) + $extra;
            $subj[] = self::fill(self::T[$l][$key . '_s'], $v);
            $body[] = self::fill(self::T[$l][$key], $v);
        }
        return [implode(' ／ ', $subj), implode("\n\n━━━━━━━━━━━━━━━━\n\n", $body)];
    }

    private static function bookingVars(array $b, string $l): array
    {
        return ['leader' => $b['leader_name'] ?: ($l === 'ja' ? 'お客' : '貴賓'), 'date' => self::date($b['date']), 'time' => $b['time'] ? substr($b['time'], 0, 5) : '',
            'menu' => Board::menu($b), 'pax' => (int)$b['pax'], 'url' => Board::joinUrl($b) . '&lang=' . $l];
    }

    public static function sendInvite(array $b): bool
    {
        if (!self::allowed($b) || !$b['leader_email'] || $b['status'] !== 'active' || $b['date'] < App::today()) return false;
        [$subject, $body] = self::compose($b, 'invite');
        $ok = Mailer::send($b['leader_email'], $subject, $body, App::setting('mail_reply_to'));
        App::db()->prepare('UPDATE bookings SET url_sent_at = ? WHERE id = ?')->execute([$ok ? App::now() : '1000-01-01 00:00:00', $b['id']]);
        App::log('guest_invite', 'booking:' . $b['id'], $ok ? 'ok' : 'error');
        return $ok;
    }

    // $hm：確認用に時刻を決めて動かすとき（ふだんは今の時刻）
    public static function run(?string $hm = null): array
    {
        $out = ['invite' => 0, 'remind' => 0, 'cert' => 0];
        $hm = $hm ?: date('H:i');
        if ($hm < '08:00' || $hm >= '21:00') return $out; // 夜中には送らない
        $db = App::db();
        $today = App::today();
        // 1. 記入のご案内
        // テスト用サイトでは送れる予約（手入力）だけを選ぶ。送らない予約で20件の枠が埋まらないように
        $only = App::env() === 'live' ? '' : " AND source = 'manual'";
        $st = $db->prepare("SELECT * FROM bookings WHERE status = 'active' AND url_sent_at IS NULL AND leader_email IS NOT NULL AND leader_email <> '' AND date >= ?$only ORDER BY id LIMIT 20");
        $st->execute([$today]);
        foreach ($st->fetchAll() as $b) {
            if (self::allowed($b) && self::sendInvite($b)) $out['invite']++;
        }
        // 2. 未提出のご案内（参加日の3日前から、10:00以降に1回）
        if ($hm >= '10:00') {
            $st = $db->prepare("SELECT * FROM bookings WHERE status = 'active' AND remind_sent_at IS NULL AND url_sent_at IS NOT NULL AND url_sent_at > '1001-01-01' AND url_sent_at < ? AND leader_email IS NOT NULL AND date BETWEEN ? AND ? ORDER BY id LIMIT 20");
            // 参加日の当日は送らない（朝のツアーは10時には終わっているため）
            $st->execute([date('Y-m-d H:i:s', time() - 86400), Board::addDays($today, 1), Board::addDays($today, 3)]);
            foreach ($st->fetchAll() as $b) {
                if (!self::allowed($b)) continue;
                $rest = (int)$b['pax'] - Consent::activeCount((int)$b['id']);
                $ok = true;
                if ($rest > 0) {
                    [$subject, $body] = self::compose($b, 'remind', ['rest' => $rest]);
                    $ok = Mailer::send($b['leader_email'], $subject, $body, App::setting('mail_reply_to'));
                    App::log('guest_remind', 'booking:' . $b['id'], $ok ? 'ok' : 'error');
                    if ($ok) $out['remind']++;
                }
                $db->prepare('UPDATE bookings SET remind_sent_at = ? WHERE id = ?')->execute([App::now(), $b['id']]);
            }
        }
        // 3. 診断書のご案内（提出した本人のメールへ）。自動メールが止めてあるときは、送ったことにせず後で送る
        if (App::setting('guest_mail', '1') !== '1') return $out;
        $st = $db->query("SELECT p.*, b.date AS b_date, b.source AS b_source, b.lang AS b_lang, l.url_key AS c_key FROM participants p JOIN bookings b ON b.id = p.booking_id
            JOIN cert_links l ON l.participant_id = p.id WHERE p.status = 'active' AND p.deleted_at IS NULL AND p.needs_cert = 1 AND p.cert_status = 'waiting' AND p.cert_mail_at IS NULL AND b.status = 'active'" . str_replace('source', 'b.source', $only) . " ORDER BY p.id LIMIT 20");
        foreach ($st->fetchAll() as $p) {
            $prof = json_decode($p['profile_json'], true);
            $email = (string)($prof['email'] ?? '');
            $send = filter_var($email, FILTER_VALIDATE_EMAIL) && $p['b_date'] >= $today && self::allowed(['source' => $p['b_source']]);
            if ($send) {
                $t = self::T[self::lang($p['lang'])];
                $v = ['name' => $p['name'], 'date' => self::date($p['b_date']), 'url' => Consent::linkUrl('certificate.html', 'c', $p['c_key']) . '&lang=' . self::lang($p['lang']),
                    'pdf' => App::baseUrl() . 'api/pdf.php?c=' . $p['c_key'] . '&t=med'];
                $ok = Mailer::send($email, self::fill($t['cert_s'], $v), self::fill($t['cert'], $v), App::setting('mail_reply_to'));
                App::log('guest_cert', 'participant:' . $p['id'], $ok ? 'ok' : 'error');
                if ($ok) $out['cert']++;
            }
            $db->prepare('UPDATE participants SET cert_mail_at = ? WHERE id = ?')->execute([App::now(), $p['id']]);
        }
        return $out;
    }
}
