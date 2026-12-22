// Karel 第 1–4 節：講解、預測、實作、出場券的頁面結構。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");

const ctx = vm.createContext({});
for (const f of ["content.js", "catalog.js", "courses/g8-karel.js", "courses/g8-karel-l1.js", "courses/g8-karel-l2.js", "courses/g8-karel-l3.js", "courses/g8-karel-l4.js", "course-index.js"]) vm.runInContext(read(f), ctx, { filename: f });
const { LESSONS, COURSE_INFO, LESSON_BUNDLE, COURSE_BUNDLES } = vm.runInContext("({ LESSONS, COURSE_INFO, LESSON_BUNDLE, COURSE_BUNDLES })", ctx);
const ART = vm.runInContext(read("art.js") + "; ART", vm.createContext({}));

const DONE = [8101, 8102, 8103, 8104];

test("第 1–4 節進課堂才下載，而且帶得到講解和 Karel 兩個工具", () => {
  for (const n of DONE) {
    const bundle = COURSE_BUNDLES[LESSON_BUNDLE[n]];
    assert.ok(bundle.scripts.includes("tools/research.js") && bundle.scripts.includes("tools/karel.js"), n + " 的工具");
    assert.equal(COURSE_INFO[n].pages[0].id, LESSONS[n].pages[0].id);
    assert.equal(LESSON_BUNDLE[n], "courses/g8-karel-l" + (n - 8100) + ".js");
  }
  for (let n = 8105; n <= 8108; n++) assert.deepEqual(LESSONS[n].pages.map(p => p.type), ["login", "karel", "karel"], n + " 還沒補課：登入、實作、課後任務");
});

test("實作頁的代號不變，已經繳交的程式才對得上", () => {
  for (const [n, id, task] of [[8101, "kl1-1", 0], [8102, "kl2-1", 1], [8103, "kl3-1", 2], [8104, "kl4-1", 3]]) {
    const pages = LESSONS[n].pages, p = pages.find(x => x.type === "karel" && !x.homework);
    assert.equal(p.id, id); assert.equal(p.task, task);
    assert.equal(pages.filter(x => x.type === "karel" && !x.homework).length, 1, n + " 只有一頁實作");
    assert.equal(pages[0].type, "login"); assert.equal(pages[0].id, "kl" + (n - 8100) + "-0");
    assert.equal(new Set(pages.map(x => x.id)).size, pages.length, "頁面代號不能重複");
  }
});

test("每節照「先預測、講解、實作、出場券」排，講解頁在實作前後都有", () => {
  for (const n of DONE) {
    // 課後任務頁排在最後，下課後才用，不算在上課的順序裡
    const types = LESSONS[n].pages.filter(p => !p.homework).map(p => p.type), k = types.indexOf("karel");
    assert.ok(types.slice(0, k).includes("rquiz"), "實作前先預測");
    assert.ok(types.slice(0, k).includes("rslides") && types.slice(k).includes("rslides"));
    assert.equal(types[types.length - 1], "rform");
    assert.ok(LESSONS[n].pages[types.length - 1].private, "出場券只有老師看得到");
  }
});

test("小測每一題都有正確答案和說明；講解卡的圖是有畫的那一節", () => {
  for (const n of DONE) for (const p of LESSONS[n].pages) {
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

test("第 3、4 節沿用原本的標題、節次和實作題目；頁面順序照補課規劃", () => {
  for (const [n, title, chip, sub, question] of [
    [8103, "沿路補點", "條件與迴圈", "通過三種路況，讓每格剛好有一個點。", "前面是牆時，腳下的格子檢查過了嗎？"],
    [8104, "跨欄挑戰", "感測與迴圈", "跨過所有障礙，抵達 (12, 1) 朝東。", "怎麼知道現在的高度夠跨過牆？"]]) {
    const L = LESSONS[n], k = L.pages.find(p => p.type === "karel");
    assert.equal(L.period, n - 8100); assert.equal(L.title, "第 " + L.period + " 節｜" + title);
    assert.equal(L.chip, "Karel · " + chip); assert.equal(L.book, "SC001・Python 程式設計");
    assert.equal(L.usesAI, false); assert.deepEqual(Array.from(L.slots), []);
    assert.equal(L.pages[0].title, title); assert.equal(k.title, title);
    assert.equal(k.sub, sub); assert.equal(k.question, question);
  }
  const ids = n => LESSONS[n].pages.map(p => p.id + ":" + p.type).join(" ");
  assert.equal(ids(8103), "kl3-0:login kl3-loop:rslides kl3-guess:rquiz kl3-bugs:rslides kl3-if:rslides kl3-check:rquiz kl3-1:karel kl3-wrap:rslides kl3-exit:rform kl3-hw:karel");
  assert.equal(ids(8104), "kl4-0:login kl4-map:rslides kl4-guess:rquiz kl4-sense:rslides kl4-split:rslides kl4-check:rquiz kl4-1:karel kl4-wrap:rslides kl4-exit:rform kl4-hw:karel");
});

test("第 3、4 節：先預測（老師公布）、學完小測（送出就知道）、實作至少 15 分鐘、封面插圖在第一張講解卡", () => {
  for (const n of [8103, 8104]) {
    const pages = LESSONS[n].pages.filter(p => !p.homework), k = pages.findIndex(p => p.type === "karel");
    const quiz = pages.slice(0, k).filter(p => p.type === "rquiz");
    assert.equal(quiz.length, 2, "實作前有預測和小測");
    assert.ok(!quiz[0].instant, "預測題等老師公布"); assert.equal(quiz[1].instant, true, "小測送出就知道對錯");
    assert.equal(pages[k - 1], quiz[1], "小測排在實作前一頁");
    assert.equal(pages.find(p => p.type === "rslides").cards[0].art, n, "第一張講解卡放這一節的封面插圖");
    // 時間寫成「起–迄 分」：一頁接一頁，45 分鐘剛好排滿
    let at = 0;
    for (const p of pages.slice(1)) {
      const m = /^(\d+)–(\d+) 分$/.exec(p.time); assert.ok(m, p.id + " 的時間 " + p.time);
      assert.equal(+m[1], at, p.id + " 要接著上一頁"); assert.ok(+m[2] > at); at = +m[2];
      if (p.type === "karel") assert.ok(m[2] - m[1] >= 15, n + " 的實作只有 " + (m[2] - m[1]) + " 分鐘");
    }
    assert.equal(at, 45);
    for (const p of pages) {
      for (const c of p.cards || []) {
        assert.ok(c.h, p.id + " 每張卡要有標題");
        if (c.code) assert.ok(c.code.split("\n").length <= 10, p.id + "「" + c.h + "」的程式超過 10 行");
        if (c.reveal) assert.ok(c.lines && c.lines.length, p.id + "「" + c.h + "」要有逐行揭曉的內容");
      }
      for (const it of p.items || []) {
        if (it.code) assert.ok(it.code.split("\n").length <= 6, p.id + " 題目的程式太長：" + it.q);
        assert.equal(new Set(it.options).size, it.options.length, p.id + " 選項不能重複：" + it.q);
      }
      for (const f of p.fields || []) assert.ok(f.key && f.label && f.kind, p.id + " 的欄位");
    }
    assert.ok(pages.some(p => (p.cards || []).some(c => c.note)), n + " 的講解卡要有給老師的提示");
  }
});

test("第 3、4 節的頁面不放實作題和挑戰題的解法", () => {
  // 把教材檔裡所有會顯示的程式（講解卡的 code、小測的 code）抓出來檢查
  const codes = n => LESSONS[n].pages.flatMap(p => [...(p.cards || []), ...(p.items || [])].map(x => x.code).filter(Boolean));
  const l3 = codes(8103), l4 = codes(8104);
  assert.ok(l3.length >= 6 && l4.length >= 3, "講解和小測要有程式例子");
  for (const c of l3) {
    assert.ok(!/put_beeper|pick_beeper/.test(c), "第 3 節的程式例子不示範放或撿：\n" + c);
    assert.ok(!/not on_beeper/.test(c), "「沒有才放」留給學生寫：\n" + c);
    assert.ok(!(/while/.test(c) && /\n\s+if /.test(c)), "不示範把 if 放進 while 的整段寫法：\n" + c);
  }
  for (const c of l4) {
    assert.ok(!/while[^\n]*(right|left|front)_is_clear/.test(c), "往上爬、走下來該問哪一個問句留給學生：\n" + c);
    assert.ok(!/def /.test(c) && !/move\(\)/.test(c), "第 4 節不示範函式內容和移動：\n" + c);
    assert.ok(!/put_beeper|pick_beeper/.test(c), "第 4 節的程式例子不示範放或撿：\n" + c);
  }
  const src4 = read("courses/g8-karel-l4.js");
  for (const name of ["climb_up", "cross_over", "climb_down"]) assert.ok(!new RegExp("def " + name).test(src4), name + "() 的內容留給學生寫");
});

test("八節最後一頁都是課後任務：代號 kl?-hw、題目對得上 karel/course.js 的 homework、加分題數一樣", () => {
  const course = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../karel/course.js"), "utf8") + "\nthis.lessons = lessons;", course);
  for (let n = 8101; n <= 8108; n++) {
    const pages = LESSONS[n].pages, hw = pages[pages.length - 1], task = n - 8101, want = course.lessons[task].homework;
    assert.equal(hw.id, "kl" + (n - 8100) + "-hw"); assert.equal(hw.type, "karel"); assert.equal(hw.homework, true);
    assert.equal(hw.task, task); assert.equal(hw.title, "課後任務：" + want.title, n + " 的題名要和 Lab 一樣");
    assert.equal(hw.bonus || 0, want.bonus || 0, n + " 的加分題數要和 Lab 一樣");
    assert.ok(hw.question && !/[<>&]/.test(hw.question), n + " 的說明");
    assert.equal(pages.filter(p => p.homework).length, 1, n + " 只有一頁課後任務");
  }
});
