/* 同一頁的 js 是一個接一個載入、共用同一個最外層：兩個檔案宣告同名的 const／let／class（或和 function 同名），
   瀏覽器會整個檔案不執行，畫面就停在載入中。分開讀檔的測試看不出來，所以照每一頁的順序接起來檢查一次。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");
// 只看最外層（行首沒有縮排）的宣告
const names = src => [...src.matchAll(/^(const|let|class|function|async function|var)\s+([A-Za-z_$][\w$]*)/gm)].map(m => [m[2], /function|var/.test(m[1])]);

for (const page of ["index.html", "teacher.html", "hw.html", "karel/index.html", "karel/notes.html"]) test(`${page} 的 js 檔沒有同名的最外層宣告`, () => {
  const html = fs.readFileSync(path.join(ROOT, page), "utf8"), seen = new Map();
  const files = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1].split("?")[0]).filter(f => !/^https?:|codemirror|vendor|demo-private/.test(f));
  assert.ok(files.length);
  for (const f of files) for (const [name, loose] of names(fs.readFileSync(path.join(ROOT, path.dirname(page), f), "utf8"))) {
    const had = seen.get(name);
    if (had && had.f !== f) assert.ok(had.loose && loose, `${name}：${had.f} 和 ${f} 都宣告了`);
    seen.set(name, { f, loose });
  }
});
