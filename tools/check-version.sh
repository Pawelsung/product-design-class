#!/bin/bash
# 檢查改了 css／js 之後有沒有更新網頁的 ?v= 版本號（忘了更新，學生平板會一直用舊檔）。
# 要檢查的網頁列在 tools/pages.sh：index.html、teacher.html、try.html、try-student.html、hw.html、karel/index.html、karel/notes.html。
# 用法：
#   bash tools/check-version.sh            檢查這次要 commit 的變更（pre-commit 用）
#   bash tools/check-version.sh origin/main 檢查目前分支相對 origin/main 的所有變更（PR 檢查用）
set -euo pipefail
cd "$(dirname "$0")/.."
source tools/pages.sh

# 1. 所有網頁裡的版本號要一致
vers=$(grep -oh "$ver_re" "${pages[@]}" | sort -u || true)
if [ "$(printf '%s\n' "$vers" | grep -c . || true)" != "1" ]; then
  echo "✗ ${pages[*]} 的版本號不一致：" >&2; printf '%s\n' "$vers" >&2
  echo "  請執行：bash tools/bump-version.sh" >&2; exit 1
fi

# 2. 別的網頁寫了 ?v=YYYYMMDD-n 卻不在清單裡：bump 不會幫它換，那一頁的檔案會永遠停在舊版
listed=$(printf '%s\n' "${pages[@]}")
stray=""
while IFS= read -r f; do
  [ -z "$f" ] && continue
  [ -f "$f" ] || continue
  printf '%s\n' "$listed" | grep -qxF "$f" && continue
  if grep "$ver_re" "$f" > /dev/null; then stray="$stray $f"; fi
done < <(git ls-files --cached --others --exclude-standard -- '*.html' | grep -Ev "$vendor_re" || true)
if [ -n "$stray" ]; then
  echo "✗ 下列網頁寫了 ?v= 版本號，但不在 tools/pages.sh 的清單裡：" >&2
  printf '  %s\n' $stray >&2
  echo "  請把它加進 tools/pages.sh 的 pages，或把那一頁的 ?v= 拿掉（不帶 ?v= 的檔案會在背景自動更新）" >&2; exit 1
fi

# 3. 改了 css／js 或 karel 自己的檔案（Lab、講義），卻沒換版本號。第三方檔有固定版本號，不算；網頁本身不帶版本號，也不算。
if [ $# -ge 1 ]; then
  if ! base=$(git merge-base "$1" HEAD 2>/dev/null); then echo "（找不到比較基準 $1，略過版本號檢查）" >&2; exit 0; fi
  diff=(git diff "$base" HEAD); before="$base:"; after="HEAD:"
else diff=(git diff --cached); before="HEAD:"; after=":"; fi
changed=$("${diff[@]}" --name-only -- css js karel | grep -Ev "$vendor_re|\.html$" || true)
[ -z "$changed" ] && exit 0
# 比的是版本號本身有沒有換：只在網頁裡多寫一行舊版本號（例如加一支新程式）不算更新
vers_at() {
  local p
  for p in "${pages[@]}"; do git show "$1$p" 2>/dev/null | grep -o "$ver_re" || true; done | sort -u
}
old=$(vers_at "$before"); new=$(vers_at "$after")
if [ -n "$new" ] && ! printf '%s\n' "$old" | grep -xF "$new" > /dev/null; then exit 0; fi
echo "✗ 改了下列檔案，但網頁的 ?v= 版本號沒有更新：" >&2
printf '  %s\n' $changed >&2
echo "  請執行：bash tools/bump-version.sh（再把 ${pages[*]} 一起 commit）" >&2
exit 1
