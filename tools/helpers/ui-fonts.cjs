/* 全課程畫面檢查（tools/ui-check-run.cjs）用：網路字型有沒有真的載到。
   沒載到會改用電腦上的備用字型，字寬不同，量出來的重疊、超出、切字都不能信，不可以算成「新出現的問題」。
   只有純函式，不開瀏覽器，測試在 tests/ui-known.test.cjs。 */
/* global document */
const { NEVER_KNOWN } = require("./ui-known.cjs");

/* 在網頁裡執行（整支會被搬進頁面，不能用外面的東西）：回傳哪些字型沒載到，都好就是空陣列。
   樣式檔載不到時，裡面一條規則都沒有，或不准讀（網頁的外部樣式檔都有 crossorigin，載得到就讀得到）；
   字型檔載不到時，那一個 FontFace 的 status 是 error。慢一點不算，先等 document.fonts.ready 再問 */
function fontTrouble() {
  const loaded = l => { try { return l.sheet.cssRules.length > 0; } catch (e) { return false; } };
  const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].filter(l => /^https?:/.test(l.getAttribute("href")) && !loaded(l)).map(l => new URL(l.href).hostname + " 的樣式檔");
  const faces = [...document.fonts].filter(f => f.status === "error").map(f => f.family.replace(/"/g, ""));
  return [...new Set([...sheets, ...faces])];
}

/* 字型沒載到的那一堂：版面的問題另外放（unsure），程式錯誤、跑不完這幾類和字型無關，照算 */
function splitByFont(rows, fontless) {
  const bad = r => !NEVER_KNOWN.includes(r.type) && fontless.some(f => f.where === r.where && f.size === r.size && f.lesson === r.lesson);
  return { sure: rows.filter(r => !bad(r)), unsure: rows.filter(bad) };
}

module.exports = { fontTrouble, splitByFont };
