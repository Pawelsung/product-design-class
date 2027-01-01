#!/bin/bash
# bump-version.sh 與 check-version.sh 共用的清單（用 source 讀進去，不單獨執行）。
#
# sw.js 對本站檔案的規則：
#   網址帶 ?v= ：當成內容不會變，快取到就不再問伺服器 → 版本號沒跟著換，那台裝置會一直用舊檔。
#   網址不帶 ?v=：先回快取、背景抓新的 → 最多慢一次開啟，不會卡住。
# 所以要管的是「有寫 ?v=YYYYMMDD-n 的頁面」：全部列在 pages，版本號要一起換。
# 沒寫 ?v= 的頁面（sketch-preview.html、qr.html）不必列，也不要只補一半。
pages=(index.html teacher.html try.html try-student.html hw.html karel/index.html karel/notes.html)

# 固定版本的第三方檔案：不檢查、不改版本號
vendor_re='^(karel/pyodide|karel/codemirror|karel/lucide-static|js/vendor)/'
ver_re='v=[0-9]\{8\}-[0-9]\{1,\}'
