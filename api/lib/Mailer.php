<?php
// メールの送信。Xserver の PHP（sendmail）から info@heichaodive.com 名義で送る。
// 本文は UTF-8（中国語・日本語の両方を含むため ISO-2022-JP は使わない）。

final class Mailer
{
    public static function send(string $to, string $subject, string $body, string $replyTo = ''): bool
    {
        $from = App::setting('mail_from', 'info@heichaodive.com');
        if (!filter_var($from, FILTER_VALIDATE_EMAIL)) return false;
        $name = App::setting('mail_name', '黒潮潜水');
        $headers = [
            'From: ' . self::encode($name) . ' <' . $from . '>',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            'X-Mailer: kuroshio-consent',
        ];
        if ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) $headers[] = 'Reply-To: ' . $replyTo;
        $body = str_replace(["\r\n", "\r"], "\n", $body);
        // テスト用（ローカル）では送らずにファイルに残す
        if (!empty(App::config()['mail_to_file'])) {
            $dir = App::dataDir() . '/mail';
            if (!is_dir($dir)) mkdir($dir, 0700, true);
            file_put_contents($dir . '/' . date('Ymd-His') . '-' . substr(md5($to . $subject . microtime()), 0, 6) . '.txt', "To: $to\nSubject: $subject\n" . implode("\n", $headers) . "\n\n$body");
            return true;
        }
        return @mail($to, self::encode($subject), chunk_split(base64_encode($body)), implode("\r\n", $headers), '-f' . $from);
    }

    private static function encode(string $s): string
    {
        return '=?UTF-8?B?' . base64_encode($s) . '?=';
    }
}
