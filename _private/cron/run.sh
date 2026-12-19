#!/bin/sh
# cron から5分ごとに呼ばれる。使える PHP を探して run.php を動かす（Xserver のパネルを触らずに変えられるようにここで選ぶ）
DIR=$(cd "$(dirname "$0")" && pwd)
for P in /usr/bin/php7.4 /usr/bin/php8.1 /usr/bin/php8.2 /usr/bin/php; do
  if [ -x "$P" ]; then exec "$P" "$DIR/run.php"; fi
done
echo "php not found" >&2
exit 1
