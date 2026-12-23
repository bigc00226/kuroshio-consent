<?php
// Rezio の予約の取り込み（読み取りだけ。Rezio 側の予約は書き換えない）。
// 30分ごとに、参加日が今日〜60日先の予約を取り、新しい予約を足し、日時・人数・キャンセルの変化を反映する。
// 仕様：https://developers.rezio.io/ja/ （GET /v1/order/list、GET /v1/order/{orderNo}/detail）

final class Rezio
{
    const BASE = 'https://api.rezio.io';
    const DAYS = 60;
    // キャンセル扱いの orderStatus：-2 期限切れ、0 キャンセル、7 キャンセル中、8 キャンセル申請、11 チャネルでキャンセル
    const CANCELLED = [-2, 0, 7, 8, 11];

    public static function configured(): bool
    {
        return App::setting('rezio_store') !== '' && App::setting('rezio_key') !== '';
    }

    public static function get(string $path, array $query = []): array
    {
        $url = self::BASE . $path . ($query ? '?' . http_build_query($query) : '');
        $r = Board::http($url, ['Content-Type: application/json', 'X-Lang: zh-tw', 'X-Auth-StoreUuid: ' . App::setting('rezio_store'), 'X-Auth-Key: ' . App::setting('rezio_key')], null, 25);
        $j = json_decode($r['body'], true);
        if (!is_array($j)) return ['ok' => false, 'status' => $r['status'], 'error' => 'http_' . $r['status'], 'raw' => mb_substr(strip_tags($r['body']), 0, 120)];
        if (($j['code'] ?? '') !== 'S0000') return ['ok' => false, 'status' => $r['status'], 'error' => (string)($j['code'] ?? 'unknown'), 'raw' => mb_substr((string)($j['codeMessage'] ?? ''), 0, 120)];
        return ['ok' => true, 'data' => $j['data'] ?? []];
    }

    // 参加日で絞った予約の一覧（20件ずつ）
    public static function orders(string $from, string $to): array
    {
        $all = [];
        $dateType = 'departure';
        for ($page = 1; $page <= 50; $page++) {
            $r = self::get('/v1/order/list', ['page' => $page, 'itemPerPage' => 20, 'dateType' => $dateType, 'from' => $from, 'to' => $to]);
            if (!$r['ok'] && $page === 1 && $dateType === 'departure') {
                // 仕様書には文字（departure）と数字（2）の両方の書き方があるため、だめならもう一方で
                $dateType = '2';
                $r = self::get('/v1/order/list', ['page' => $page, 'itemPerPage' => 20, 'dateType' => $dateType, 'from' => $from, 'to' => $to]);
            }
            if (!$r['ok']) return $r;
            $list = (array)($r['data']['list'] ?? []);
            foreach ($list as $o) $all[] = $o;
            $total = (int)($r['data']['totalCount'] ?? 0);
            if (!$list || count($all) >= $total) break;
        }
        return ['ok' => true, 'list' => $all];
    }

    // 人数・連絡先・ポイント（salesOptionName）は詳細から
    public static function detail(string $orderNo): array
    {
        $r = self::get('/v1/order/' . rawurlencode($orderNo) . '/detail');
        if (!$r['ok']) return $r;
        $d = $r['data'];
        $email = '';
        $tel = '';
        $first = '';
        $last = '';
        $info = (array)($d['contactInfo'] ?? []);
        foreach ((array)($d['bookingInfoConfig'] ?? []) as $c) {
            if (($c['category'] ?? '') !== 'contact') continue;
            $v = $info[$c['uuid'] ?? ''] ?? null;
            $type = (string)($c['type'] ?? '');
            $label = strtolower((string)($c['label'] ?? ''));
            if ($type === 'email' && is_string($v) && $email === '') $email = $v;
            elseif ($type === 'phone' && $tel === '') $tel = is_array($v) ? implode(' ', array_filter(array_map('strval', $v))) : (string)$v;
            elseif ($label === 'first name' && is_string($v)) $first = $v;
            elseif ($label === 'last name' && is_string($v)) $last = $v;
        }
        $pax = (int)($d['purchaseQuantity'] ?? 0);
        if ($pax < 1) {
            foreach ((array)($d['purchaseContent'] ?? []) as $p) $pax += (int)($p['quantity'] ?? 0);
        }
        return ['ok' => true, 'pax' => max(1, min(30, $pax)), 'email' => filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : '', 'tel' => mb_substr($tel, 0, 60),
            'name' => trim($last . ' ' . $first), 'option' => (string)($d['salesOptionName'] ?? '')];
    }

    // 電話の国番号から、お客様へのメールの言語を決める（台湾・香港・マカオ＝繁體、中国＝简体、日本＝日本語）
    public static function langFromTel(string $tel): string
    {
        $t = preg_replace('/[^0-9]/', '', $tel);
        if (strpos($t, '86') === 0 && strpos($t, '886') !== 0) return 'hans';
        if (strpos($t, '81') === 0) return 'ja';
        return 'hant';
    }

    public static function sync(): array
    {
        $res = ['ok' => false, 'fetched' => 0, 'added' => 0, 'updated' => 0, 'cancelled' => 0, 'error' => ''];
        if (!self::configured()) {
            $res['error'] = 'not_set';
            return $res;
        }
        $from = App::today();
        $to = Board::addDays($from, self::DAYS);
        $r = self::orders($from, $to);
        if (!$r['ok']) {
            $res['error'] = $r['error'] . ($r['raw'] ? ' ' . $r['raw'] : '');
            App::log('rezio_sync', null, 'error ' . $res['error']);
            return $res;
        }
        $db = App::db();
        $find = $db->prepare("SELECT * FROM bookings WHERE source = 'rezio' AND ref = ?");
        foreach ($r['list'] as $o) {
            $no = (string)($o['orderNo'] ?? '');
            if ($no === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($o['sessionStartDate'] ?? ''))) continue;
            $res['fetched']++;
            $status = in_array((int)($o['orderStatus'] ?? 4), self::CANCELLED, true) ? 'cancelled' : 'active';
            $time = preg_match('/^\d{2}:\d{2}$/', (string)($o['sessionStartTime'] ?? '')) ? $o['sessionStartTime'] . ':00' : null;
            $product = mb_substr((string)($o['productName'] ?? ''), 0, 200);
            // 一覧の内容が前回と同じなら詳細は取りに行かない（Rezio への問い合わせを減らす）
            $hash = sha1(json_encode(['k2', $o['sessionStartDate'], $time, $o['orderStatus'] ?? null, $product, $o['amount'] ?? null, $o['productCode'] ?? null]));
            $find->execute([$no]);
            $b = $find->fetch();
            if ($b && $b['rezio_hash'] === $hash) {
                $db->prepare('UPDATE bookings SET synced_at = NOW() WHERE id = ?')->execute([$b['id']]);
                continue;
            }
            if (!$b && $status === 'cancelled') continue; // まだ取り込んでいない予約のキャンセルは取り込まない
            $d = self::detail($no);
            if (!$d['ok']) {
                $res['error'] = 'detail ' . $d['error'];
                continue;
            }
            $leader = $d['name'] !== '' ? $d['name'] : trim(($o['contactLastName'] ?? '') . ' ' . ($o['contactFirstName'] ?? ''));
            // この店の Rezio は商品名が総称（預約黑潮潛水行程 など）で、メニューはオプション名に入っている
            $kind = Rules::menuKind($d['option'] !== '' ? $d['option'] : $product);
            if (!$b) {
                $db->prepare("INSERT INTO bookings (ref, source, channel, channel_ref, product_name, option_name, menu_kind, date, time, pax, leader_name, leader_email, leader_tel, lang, status, rezio_status, url_key, synced_at, rezio_hash)
                    VALUES (?, 'rezio', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)")
                    ->execute([$no, mb_substr((string)($o['orderSource'] ?? ''), 0, 40), mb_substr((string)($o['sourceOrderNo'] ?? ''), 0, 80) ?: null, $product, mb_substr($d['option'], 0, 200) ?: null, $kind,
                        $o['sessionStartDate'], $time, $d['pax'], mb_substr($leader, 0, 120) ?: null, $d['email'] ?: null, $d['tel'] ?: null, self::langFromTel($d['tel']), $status, (int)($o['orderStatus'] ?? 0), App::key(), $hash]);
                $res['added']++;
            } else {
                // 提出済みの人数より少なくはしない（提出が消えないように）
                $pax = max($d['pax'], Consent::activeCount((int)$b['id']));
                $db->prepare('UPDATE bookings SET product_name = ?, option_name = ?, menu_kind = ?, date = ?, time = ?, pax = ?, leader_name = ?, leader_email = ?, leader_tel = ?, status = ?, rezio_status = ?, synced_at = NOW(), rezio_hash = ? WHERE id = ?')
                    ->execute([$product, mb_substr($d['option'], 0, 200) ?: null, $kind, $o['sessionStartDate'], $time, $pax, mb_substr($leader, 0, 120) ?: $b['leader_name'], $d['email'] ?: $b['leader_email'], $d['tel'] ?: $b['leader_tel'], $status, (int)($o['orderStatus'] ?? 0), $hash, $b['id']]);
                if ($o['sessionStartDate'] !== $b['date'] || $kind !== $b['menu_kind']) Consent::reassess((int)$b['id']);
                if ($status === 'cancelled' && $b['status'] !== 'cancelled') $res['cancelled']++;
                else $res['updated']++;
            }
        }
        $res['ok'] = $res['error'] === '';
        App::log('rezio_sync', null, ($res['ok'] ? 'ok' : 'partial') . " 取得{$res['fetched']} 追加{$res['added']} 更新{$res['updated']} キャンセル{$res['cancelled']}" . ($res['error'] ? ' ' . $res['error'] : ''));
        return $res;
    }
}
