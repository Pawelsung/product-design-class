#!/bin/bash
# 一次更新所有網頁裡的 ?v=YYYYMMDD-n（改了 css 或 js 之後執行，學生才不會讀到舊檔）。
# 會改的網頁列在 tools/pages.sh：index.html、teacher.html、try.html、try-student.html、hw.html、karel/index.html、karel/notes.html。
# 用法：bash tools/bump-version.sh
set -euo pipefail
cd "$(dirname "$0")/.."
source tools/pages.sh
files=("${pages[@]}")
today=$(date +%Y%m%d)
olds=$(grep -oh "$ver_re" "${files[@]}" | sort -u)
if [ "$(echo "$olds" | wc -l | tr -d ' ')" != "1" ] || [ -z "$olds" ]; then
  echo "注意：目前的版本號不一致，會全部改成同一個：" >&2; echo "$olds" >&2
fi
last=$(echo "$olds" | sort | tail -1)
n=1
if [ "${last:2:8}" = "$today" ]; then n=$(( ${last##*-} + 1 )); fi
new="v=$today-$n"
sed -i.bak -E "s/v=[0-9]{8}-[0-9]+/$new/g" "${files[@]}"
for f in "${files[@]}"; do rm -f "$f.bak"; done
echo "版本號已更新為 ${new}（共 $(grep -oh "$new" "${files[@]}" | wc -l | tr -d ' ') 處）"
