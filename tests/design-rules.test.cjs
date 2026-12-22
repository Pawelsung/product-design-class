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
  for (const f of ["index.html", "teacher.html", "hw.html"]) assert.match(fs.readFileSync(path.join(ROOT, f), "utf8"), /zev-hei-tc-webfont/, f);
});

test("學生頁的紙張風格只套在學生頁，不會跑到老師控制台和投影", () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  assert.match(read("index.html"), /<html[^>]*class="st-paper"/);
  assert.match(read("index.html"), /css\/student-notebook\.css\?v=/);
  // 課後任務頁（回家作答）也是學生頁，同一套風格
  assert.match(read("hw.html"), /<html[^>]*class="st-paper"/);
  assert.match(read("hw.html"), /css\/student-notebook\.css\?v=/);
  assert.doesNotMatch(read("hw.html"), /font-family/, "hw.html 不能自己寫字體");
  assert.doesNotMatch(read("teacher.html"), /st-paper|student-notebook/);
  const css = read("css/student-notebook.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /font-family\s*:(?!\s*(inherit|var\(--mono\)))/, "學生頁樣式不能另外指定字體");
  // 每一條規則都要限定在 html.st-paper 底下（@media 裡面的也是）
  for (const [, sel] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) for (const one of sel.split(",")) assert.match(one.trim(), /^html\.st-paper\b/, `沒有限定範圍：${one.trim()}`);
});
