// Karel 第 1、2 節：講解、預測、實作、出場券的頁面結構。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");

const ctx = vm.createContext({});
for (const f of ["content.js", "catalog.js", "courses/g8-karel.js", "courses/g8-karel-l1.js", "courses/g8-karel-l2.js", "course-index.js"]) vm.runInContext(read(f), ctx, { filename: f });
const { LESSONS, COURSE_INFO, LESSON_BUNDLE, COURSE_BUNDLES } = vm.runInContext("({ LESSONS, COURSE_INFO, LESSON_BUNDLE, COURSE_BUNDLES })", ctx);
const ART = vm.runInContext(read("art.js") + "; ART", vm.createContext({}));

test("第 1、2 節進課堂才下載，而且帶得到講解和 Karel 兩個工具", () => {
  for (const n of [8101, 8102]) {
    const bundle = COURSE_BUNDLES[LESSON_BUNDLE[n]];
    assert.ok(bundle.scripts.includes("tools/research.js") && bundle.scripts.includes("tools/karel.js"), n + " 的工具");
    assert.equal(COURSE_INFO[n].pages[0].id, LESSONS[n].pages[0].id);
  }
  for (let n = 8103; n <= 8108; n++) assert.equal(LESSONS[n].pages.length, 2, n + " 還沒補課，維持兩頁");
});

test("實作頁的代號不變，已經繳交的程式才對得上", () => {
  for (const [n, id, task] of [[8101, "kl1-1", 0], [8102, "kl2-1", 1]]) {
    const pages = LESSONS[n].pages, p = pages.find(x => x.type === "karel");
    assert.equal(p.id, id); assert.equal(p.task, task);
    assert.equal(pages[0].type, "login");
    assert.equal(new Set(pages.map(x => x.id)).size, pages.length, "頁面代號不能重複");
  }
});

test("每節照「先預測、講解、實作、出場券」排，講解頁在實作前後都有", () => {
  for (const n of [8101, 8102]) {
    const types = LESSONS[n].pages.map(p => p.type), k = types.indexOf("karel");
    assert.ok(types.slice(0, k).includes("rquiz"), "實作前先預測");
    assert.ok(types.slice(0, k).includes("rslides") && types.slice(k).includes("rslides"));
    assert.equal(types[types.length - 1], "rform");
    assert.ok(LESSONS[n].pages[types.length - 1].private, "出場券只有老師看得到");
  }
});

test("小測每一題都有正確答案和說明；講解卡的圖是有畫的那一節", () => {
  for (const n of [8101, 8102]) for (const p of LESSONS[n].pages) {
    for (const it of p.items || []) {
      assert.ok(it.ans >= 0 && it.ans < it.options.length, p.id + "：" + it.q);
      assert.ok(it.why, p.id + " 要有說明");
    }
    for (const c of p.cards || []) if (c.art) assert.ok(ART[c.art], p.id + " 的圖 " + c.art);
  }
});

test("教學頁不放整題的解答：實作要用的函式只給名稱和前後狀態", () => {
  const l2 = read("courses/g8-karel-l2.js");
  assert.ok(!/def go_in\(\):\\n\s+(?!\\"\\"\\")\w/.test(l2), "go_in() 的內容留給學生寫");
  assert.ok(!/def go_out\(\)/.test(l2), "go_out() 的內容留給學生寫");
  const l1 = read("courses/g8-karel-l1.js");
  assert.ok(!/pick_beeper\(\)\\n/.test(l1), "第 1 節不示範整段撿放的程式");
});
