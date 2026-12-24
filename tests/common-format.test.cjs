/* js/common.js 裡只管「把資料變成畫面上的字」的小函式：倒數、秒數、時刻、日期、跳脫、CSV、星星。
   這些到處都在用（倒數計時、成績、匯出），算錯不會壞掉，只會顯示錯的字，所以直接對輸入輸出。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv } = require("./helpers/env.cjs");

const env = createEnv({ page: "student", scripts: { until: "js/common.js" } });
const call = (fn, ...args) => env.run(`(${fn})(...${JSON.stringify(args)})`);

test("倒數顯示 fmtLeft：不滿一秒的零頭算一整秒（還剩 0.2 秒顯示 00:01，不會提早變 00:00）", () => {
  assert.equal(call("fmtLeft", 0.2), "00:01");
  assert.equal(call("fmtLeft", 59.01), "01:00");
  assert.equal(call("fmtLeft", 60.5), "01:01");
  assert.equal(call("fmtLeft", 89.999), "01:30");
  assert.equal(call("fmtLeft", 0.0001), "00:01");
});

test("倒數顯示 fmtLeft：分、秒各補成兩位；整數秒照原樣；時間過了停在 00:00；超過一小時分鐘照加", () => {
  assert.equal(call("fmtLeft", 0), "00:00");
  assert.equal(call("fmtLeft", 5), "00:05");
  assert.equal(call("fmtLeft", 60), "01:00");
  assert.equal(call("fmtLeft", 75), "01:15");
  assert.equal(call("fmtLeft", 600), "10:00");
  assert.equal(call("fmtLeft", 3725), "62:05");
  assert.equal(call("fmtLeft", -3), "00:00");
  assert.equal(call("fmtLeft", -0.4), "00:00");
});

test("用時 fmtSec：毫秒換成秒，四捨五入到小數一位，整數也寫出 .0", () => {
  assert.equal(call("fmtSec", 0), "0.0 秒");
  assert.equal(call("fmtSec", 5000), "5.0 秒");
  assert.equal(call("fmtSec", 1234), "1.2 秒");
  assert.equal(call("fmtSec", 1250), "1.3 秒");
  assert.equal(call("fmtSec", 1249), "1.2 秒");
  assert.equal(call("fmtSec", 49), "0.0 秒");
  assert.equal(call("fmtSec", 59960), "60.0 秒");
  assert.equal(call("fmtSec", 83450), "83.5 秒");
});

test("時刻 fmtClock：時、分各補成兩位（24 小時制）；沒有時間就是空的", () => {
  // 用分頁自己的時區組時間，測試在哪個時區跑結果都一樣
  const at = (h, m) => env.run(`fmtClock(new Date(2026, 0, 5, ${h}, ${m}, 30).getTime())`);
  assert.equal(at(9, 5), "09:05");
  assert.equal(at(0, 0), "00:00");
  assert.equal(at(13, 40), "13:40");
  assert.equal(at(23, 59), "23:59");
  assert.equal(call("fmtClock", 0), "");
  assert.equal(call("fmtClock", null), "");
  assert.equal(env.run("fmtClock(undefined)"), "");
});

test("日期 todayZh：年月日不補零，後面括號寫星期幾", () => {
  const day = (y, m, d) => env.run(`todayZh(new Date(${y}, ${m - 1}, ${d}))`);
  assert.equal(day(2026, 1, 5), "2026 年 1 月 5 日（一）");
  assert.equal(day(2026, 12, 20), "2026 年 12 月 20 日（日）");
  assert.equal(day(2027, 2, 27), "2027 年 2 月 27 日（六）");
  assert.deepEqual([4, 5, 6, 7, 8, 9, 10].map(d => day(2026, 1, d).slice(-2, -1)), ["日", "一", "二", "三", "四", "五", "六"]);
});

test("跳脫 esc：五個會被當成 HTML 的符號都換掉；null、undefined 變空字串；數字照樣轉成字", () => {
  assert.equal(call("esc", `<b a="1" c='2'>&</b>`), "&lt;b a=&quot;1&quot; c=&#39;2&#39;&gt;&amp;&lt;/b&gt;");
  assert.equal(call("esc", "&amp;"), "&amp;amp;", "已經跳脫過的再跳脫一次，不會偷偷還原");
  assert.equal(call("esc", "一般的字 abc 123"), "一般的字 abc 123");
  assert.equal(call("esc", null), "");
  assert.equal(env.run("esc(undefined)"), "");
  assert.equal(call("esc", 0), "0");
  assert.equal(call("esc", false), "false");
});

test("標題換行 titleBreak：全形逗號後面換行，其他符號照樣跳脫", () => {
  assert.equal(call("titleBreak", "先觀察，再動手，最後修正"), "先觀察，<br>再動手，<br>最後修正");
  assert.equal(call("titleBreak", "沒有逗號"), "沒有逗號");
  assert.equal(call("titleBreak", "A<B，C&D"), "A&lt;B，<br>C&amp;D");
  assert.equal(call("titleBreak", "half, width"), "half, width", "半形逗號不換行");
});

test("CSV 欄位 csvEscape：有逗號、引號、換行才包引號；公式開頭的字前面加單引號；不是文字的轉成 JSON", () => {
  assert.equal(call("csvEscape", "水壺"), "水壺");
  assert.equal(call("csvEscape", "a,b"), `"a,b"`);
  assert.equal(call("csvEscape", `他說"好"`), `"他說""好"""`);
  assert.equal(call("csvEscape", "第一行\n第二行"), `"第一行\n第二行"`);
  assert.equal(call("csvEscape", null), "");
  assert.equal(env.run("csvEscape(undefined)"), "");
  assert.equal(call("csvEscape", ""), "");
  // 試算表會把 = + - @ 開頭的字當公式執行
  assert.equal(call("csvEscape", "=SUM(A1)"), "'=SUM(A1)");
  assert.equal(call("csvEscape", "+1"), "'+1");
  assert.equal(call("csvEscape", "-1"), "'-1");
  assert.equal(call("csvEscape", "@x"), "'@x");
  assert.equal(call("csvEscape", "=a,b"), `"'=a,b"`);
  assert.equal(call("csvEscape", "1+1=2"), "1+1=2", "不在開頭就不用加");
  // 數字、布林、物件不是使用者打的字，不加單引號
  assert.equal(call("csvEscape", -5), "-5");
  assert.equal(call("csvEscape", 0), "0");
  assert.equal(call("csvEscape", true), "true");
  assert.equal(call("csvEscape", [1, 2]), `"[1,2]"`);
  assert.equal(call("csvEscape", { a: "x" }), `"{""a"":""x""}"`);
});

test("星星 STARS：固定三格，幾顆就塗幾格；沒給當 0 顆；超過三顆照實畫", () => {
  assert.equal(call("STARS", 0), "☆☆☆");
  assert.equal(call("STARS", 1), "★☆☆");
  assert.equal(call("STARS", 2), "★★☆");
  assert.equal(call("STARS", 3), "★★★");
  assert.equal(env.run("STARS()"), "☆☆☆");
  assert.equal(call("STARS", null), "☆☆☆");
  assert.equal(call("STARS", 4), "★★★★");
});

test("比對 same：欄位順序不同算一樣（資料庫會重排欄位）；陣列順序不同、少一個欄位就不一樣", () => {
  const same = (a, b) => call("same", a, b);
  assert.equal(same({ a: 1, b: { c: 2, d: [1, 2] } }, { b: { d: [1, 2], c: 2 }, a: 1 }), true);
  assert.equal(same([{ x: 1, y: 2 }], [{ y: 2, x: 1 }]), true);
  assert.equal(same([1, 2], [2, 1]), false);
  assert.equal(same({ a: 1 }, { a: 1, b: 2 }), false);
  assert.equal(same({ a: 1 }, { a: "1" }), false);
  assert.equal(same(null, null), true);
  assert.equal(env.run("same(undefined, null)"), true, "沒有資料和 null 當成一樣");
  assert.equal(same({}, null), false);
  assert.equal(call("canon", { b: 1, a: { d: 1, c: 2 } }), `{"a":{"c":2,"d":1},"b":1}`);
});

test("產品名稱 fillProduct：把〔產品〕全部換成本組的產品；還沒選就寫「你們的產品」", () => {
  assert.equal(call("fillProduct", "〔產品〕哪裡不好用？〔產品〕給誰用？", "水壺"), "水壺哪裡不好用？水壺給誰用？");
  assert.equal(call("fillProduct", "〔產品〕哪裡不好用？", ""), "你們的產品哪裡不好用？");
  assert.equal(env.run(`fillProduct("〔產品〕", undefined)`), "你們的產品");
  assert.equal(call("fillProduct", "沒有記號", "水壺"), "沒有記號");
});
