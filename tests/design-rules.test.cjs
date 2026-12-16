/* 基本設計要老師同意才能改（見 AGENTS.md）：字體被別的樣式檔蓋掉時，這裡會擋下來。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");

test("每個樣式檔的主要字體都是宙黑體，學生頁和老師頁都有載入", () => {
  let n = 0;
  for (const f of fs.readdirSync(path.join(ROOT, "css"))) for (const [, v] of fs.readFileSync(path.join(ROOT, "css", f), "utf8").matchAll(/--font:\s*([^;]+);/g)) {
    n++; assert.match(v, /^"ZevHeiTC-N Web"/, `css/${f} 把宙黑體蓋掉了；改字體要先問老師（AGENTS.md）`);
  }
  assert.ok(n >= 3);
  for (const f of ["index.html", "teacher.html"]) assert.match(fs.readFileSync(path.join(ROOT, f), "utf8"), /zev-hei-tc-webfont/, f);
});
