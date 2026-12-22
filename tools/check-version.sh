#!/bin/bash
# 檢查改了 css／js 之後有沒有更新 index.html、teacher.html 的 ?v= 版本號（忘了更新，學生平板會一直用舊檔）。
# 用法：
#   bash tools/check-version.sh            檢查這次要 commit 的變更（pre-commit 用）
#   bash tools/check-version.sh origin/main 檢查目前分支相對 origin/main 的所有變更（PR 檢查用）
set -euo pipefail
cd "$(dirname "$0")/.."
pages=(index.html teacher.html hw.html)

# 1. 兩個網頁裡的版本號要一致
vers=$(grep -oh 'v=[0-9]\{8\}-[0-9]\{1,\}' "${pages[@]}" | sort -u)
if [ "$(printf '%s\n' "$vers" | grep -c .)" != "1" ]; then
  echo "✗ index.html、teacher.html、hw.html 的版本號不一致：" >&2; printf '%s\n' "$vers" >&2
  echo "  請執行：bash tools/bump-version.sh" >&2; exit 1
fi

# 2. 改了 css／js（js/vendor 有固定版本號，不算）卻沒換版本號
if [ $# -ge 1 ]; then
  if ! base=$(git merge-base "$1" HEAD 2>/dev/null); then echo "（找不到比較基準 $1，略過版本號檢查）" >&2; exit 0; fi
  diff=(git diff "$base" HEAD)
else diff=(git diff --cached); fi
changed=$("${diff[@]}" --name-only -- css js | grep -v '^js/vendor/' || true)
[ -z "$changed" ] && exit 0
# 不用 grep -q：它一找到就結束，變更多的時候前面的 git diff 會被中斷，在 pipefail 底下被誤判成沒更新
if "${diff[@]}" -- "${pages[@]}" | grep '^+.*?v=[0-9]\{8\}-' > /dev/null; then exit 0; fi
echo "✗ 改了下列檔案，但網頁的 ?v= 版本號沒有更新：" >&2
printf '  %s\n' $changed >&2
echo "  請執行：bash tools/bump-version.sh（再把 index.html、teacher.html 一起 commit）" >&2
exit 1
