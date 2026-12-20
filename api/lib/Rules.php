<?php
// 判定のルール（public/js/rules.js と同じ内容）。
// サーバーは提出を受け取ったとき、画面の判定を信用せず、ここで判定し直して保存する。
// ルールを変えるときは、両方を直して `node tests/rules.test.js` を通すこと。

final class Rules
{
    const MINOR = 18;
    const SENIOR = 45;
    const MIN_SNORKEL = 9;
    const MIN_DIVE = 11;
    const MAX_AGE = 59;
    const CERT_FROM = 51;
    const CERT_TO = 59;

    const SNORKEL_WORDS = ['浮潛', '浮潜', 'シュノーケル', 'スノーケル', 'snorkel'];
    // スノーケルとダイビングの両方を含むメニュー（例：浮潛＋體驗潛水）は、ダイビングの年齢（11歳から）で判定する
    const DIVE_WORDS = ['潛水', '潜水', 'ダイビング', 'dive', 'diving'];
    const MEDICAL_TO = [1 => 'A', 2 => 'B', 4 => 'C', 6 => 'D', 7 => 'E', 8 => 'F', 9 => 'G'];
    const MEDICAL_DOCTOR = [3, 5, 10];
    const BOX_SIZE = ['A' => 5, 'B' => 4, 'C' => 4, 'D' => 5, 'E' => 4, 'F' => 5, 'G' => 6];

    public static function ageAt(?string $birth, ?string $date): ?int
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$birth) || !preg_match('/^\d{4}-\d{2}-\d{2}/', (string)$date)) return null;
        $age = (int)substr($date, 0, 4) - (int)substr($birth, 0, 4) - (strcmp(substr($date, 5, 5), substr($birth, 5, 5)) < 0 ? 1 : 0);
        return $age >= 0 ? $age : null;
    }

    public static function menuKind(?string $course): string
    {
        if ($course === 'snorkel') return 'snorkel';
        if (in_array($course, ['trial', 'fun', 'course', 'dive'], true)) return 'dive';
        $s = strtolower((string)$course);
        foreach (self::DIVE_WORDS as $w) {
            if (strpos($s, strtolower($w)) !== false) return 'dive';
        }
        foreach (self::SNORKEL_WORDS as $w) {
            if (strpos($s, strtolower($w)) !== false) return 'snorkel';
        }
        return 'dive';
    }

    public static function eligibility(?int $age, string $kind): array
    {
        if ($age === null) return ['ok' => false, 'reason' => 'noAge'];
        if ($age >= self::MAX_AGE + 1) return ['ok' => false, 'reason' => 'tooOld'];
        if ($age < self::MIN_SNORKEL) return ['ok' => false, 'reason' => 'tooYoung'];
        if ($kind !== 'snorkel' && $age < self::MIN_DIVE) return ['ok' => false, 'reason' => 'snorkelOnly'];
        return ['ok' => true, 'reason' => null];
    }

    public static function medical(array $q, array $box, ?int $age): array
    {
        $q = array_slice(array_pad(array_map('boolval', $q), 10, false), 0, 10);
        if ($age !== null && $age >= self::SENIOR) $q[1] = true;
        $open = [];
        $reasons = [];
        for ($n = 1; $n <= 10; $n++) {
            if (!$q[$n - 1]) continue;
            if (in_array($n, self::MEDICAL_DOCTOR, true)) $reasons[] = 'Q' . $n;
            $b = self::MEDICAL_TO[$n] ?? null;
            if ($b !== null) {
                $open[] = $b;
                foreach (array_values($box[$b] ?? []) as $i => $v) {
                    if ($v && $i < self::BOX_SIZE[$b]) $reasons[] = $b . ($i + 1);
                }
            }
        }
        $byAge = $age !== null && $age >= self::CERT_FROM && $age <= self::CERT_TO;
        if ($byAge) $reasons[] = 'AGE';
        return ['q' => $q, 'open' => $open, 'reasons' => $reasons, 'doctor' => count($reasons) > 0, 'byAge' => $byAge];
    }

    public static function assess(array $in): array
    {
        $age = self::ageAt($in['birth'] ?? null, $in['date'] ?? null);
        $kind = self::menuKind($in['course'] ?? null);
        $el = self::eligibility($age, $kind);
        $med = self::medical($in['q'] ?? [], $in['box'] ?? [], $age);
        return [
            'age' => $age,
            'kind' => $kind,
            'ok' => $el['ok'],
            'reason' => $el['reason'],
            'minor' => $age !== null && $age < self::MINOR,
            'senior' => $age !== null && $age >= self::SENIOR,
            'open' => $med['open'],
            'reasons' => $med['reasons'],
            'doctor' => $el['ok'] && $med['doctor'],
            'certByAge' => $el['ok'] && $med['byAge'],
        ];
    }
}
