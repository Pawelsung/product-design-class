// Karel 八節：講解、預測、實作、出場券的頁面結構。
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
});

test("實作頁的代號不變，已經繳交的程式才對得上", () => {
  for (const [n, id, task] of [[8101, "kl1-1", 0], [8102, "kl2-1", 1], [8103, "kl3-1", 2], [8104, "kl4-1", 3]]) {
    const pages = LESSONS[n].pages, p = pages.find(x => x.type === "karel");
    assert.equal(p.id, id); assert.equal(p.task, task);
    assert.equal(pages.filter(x => x.type === "karel").length, 1, n + " 只有一頁實作");
    assert.equal(pages[0].type, "login"); assert.equal(pages[0].id, "kl" + (n - 8100) + "-0");
    assert.equal(new Set(pages.map(x => x.id)).size, pages.length, "頁面代號不能重複");
  }
});

test("每節照「先預測、講解、實作、出場券」排，講解頁在實作前後都有", () => {
  for (const n of DONE) {
    const types = LESSONS[n].pages.map(p => p.type), k = types.indexOf("karel");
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
    [8103, "沿路補點", "條件與迴圈", "通過三種路況，讓每格剛好有一個 Beeper。", "前面是牆時，腳下的格子檢查過了嗎？"],
    [8104, "跨欄挑戰", "感測與迴圈", "跨過所有障礙，抵達 (12, 1) 朝東。", "怎麼知道現在的高度夠跨過牆？"]]) {
    const L = LESSONS[n], k = L.pages.find(p => p.type === "karel");
    assert.equal(L.period, n - 8100); assert.equal(L.title, "第 " + L.period + " 節｜" + title);
    assert.equal(L.chip, "Karel · " + chip); assert.equal(L.book, "SC001・Python 程式設計");
    assert.equal(L.usesAI, false); assert.deepEqual(Array.from(L.slots), []);
    assert.equal(L.pages[0].title, title); assert.equal(k.title, title);
    assert.equal(k.sub, sub); assert.equal(k.question, question);
  }
  const ids = n => LESSONS[n].pages.map(p => p.id + ":" + p.type).join(" ");
  assert.equal(ids(8103), "kl3-0:login kl3-loop:rslides kl3-guess:rquiz kl3-bugs:rslides kl3-if:rslides kl3-check:rquiz kl3-1:karel kl3-wrap:rslides kl3-exit:rform");
  assert.equal(ids(8104), "kl4-0:login kl4-map:rslides kl4-sense:rslides kl4-guess:rquiz kl4-split:rslides kl4-check:rquiz kl4-1:karel kl4-wrap:rslides kl4-exit:rform");
});

test("第 3、4 節：先預測（老師公布）、學完小測（送出就知道）、實作至少 15 分鐘、封面插圖在第一張講解卡", () => {
  for (const n of [8103, 8104]) {
    const pages = LESSONS[n].pages, k = pages.findIndex(p => p.type === "karel");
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
  const codes = n => LESSONS[n].pages.flatMap(p => [...(p.cards || []), ...(p.items || [])].flatMap(x => [x.code, ...(x.codes || []).map(k => k.code)]).filter(Boolean));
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

// ───────── 第 5、6 節（作業一第 1、2 題）─────────
// 自己載一份教材，不動上面的檢查。
{
  const ctx56 = vm.createContext({});
  for (const f of ["content.js", "catalog.js", "courses/g8-karel.js", "courses/g8-karel-l5.js", "courses/g8-karel-l6.js", "course-index.js"]) vm.runInContext(read(f), ctx56, { filename: f });
  const K = vm.runInContext("({ LESSONS, COURSE_INFO, LESSON_BUNDLE, COURSE_BUNDLES })", ctx56);
  const HW = [8105, 8106];
  const codes = n => K.LESSONS[n].pages.flatMap(p => [...(p.cards || []), ...(p.items || [])].map(x => x.code).filter(Boolean));

  test("第 5、6 節進課堂才下載，帶得到講解和 Karel 兩個工具；標題、節次和實作題目照原本的", () => {
    for (const [n, title, chip, sub, question, task] of [
      [8105, "取回報紙", "作業一・第 1 題", "分別用函式完成去程和回程，將報紙帶回 (3, 4) 朝東。", "你會怎麼為去程和回程命名？", 4],
      [8106, "修復石柱", "作業一・第 2 題", "補齊每根石柱，最後回到底列最右端朝東。", "如何判斷最後一根柱子已修好？", 5]]) {
      const L = K.LESSONS[n], pages = L.pages, k = pages.filter(p => p.type === "karel"), no = n - 8100;
      const bundle = K.COURSE_BUNDLES[K.LESSON_BUNDLE[n]];
      assert.equal(K.LESSON_BUNDLE[n], "courses/g8-karel-l" + no + ".js");
      assert.ok(bundle.scripts.includes("tools/research.js") && bundle.scripts.includes("tools/karel.js"), n + " 的工具");
      assert.equal(K.COURSE_INFO[n].pages[0].id, pages[0].id);
      assert.equal(L.period, no); assert.equal(L.title, "第 " + no + " 節｜" + title);
      assert.equal(L.chip, "Karel · " + chip); assert.equal(L.book, "SC001・Python 程式設計");
      assert.equal(L.usesAI, false); assert.deepEqual(Array.from(L.slots), []);
      assert.equal(pages[0].type, "login"); assert.equal(pages[0].id, "kl" + no + "-0"); assert.equal(pages[0].title, title);
      assert.equal(k.length, 1, n + " 只有一頁實作");
      assert.equal(k[0].id, "kl" + no + "-1"); assert.equal(k[0].task, task);
      assert.equal(k[0].title, title); assert.equal(k[0].sub, sub); assert.equal(k[0].question, question);
      assert.equal(k[0].challenges, undefined, n + " 是作業，沒有挑戰題");
      assert.equal(new Set(pages.map(p => p.id)).size, pages.length, "頁面代號不能重複");
    }
  });

  test("第 5、6 節：頁面順序、時間連續排滿 45 分、實作至少 20 分鐘", () => {
    const ids = n => K.LESSONS[n].pages.map(p => p.id + ":" + p.type).join(" ");
    assert.equal(ids(8105), "kl5-0:login kl5-map:rslides kl5-guess:rquiz kl5-plan:rslides kl5-check:rquiz kl5-1:karel kl5-wrap:rslides kl5-exit:rform");
    assert.equal(ids(8106), "kl6-0:login kl6-map:rslides kl6-guess:rquiz kl6-plan:rslides kl6-check:rquiz kl6-1:karel kl6-wrap:rslides kl6-exit:rform");
    for (const n of HW) {
      const pages = K.LESSONS[n].pages, k = pages.findIndex(p => p.type === "karel");
      const quiz = pages.slice(0, k).filter(p => p.type === "rquiz");
      assert.equal(quiz.length, 2, "實作前有預測和小測");
      assert.ok(!quiz[0].instant, "預測題等老師公布"); assert.equal(quiz[1].instant, true, "小測送出就知道對錯");
      assert.equal(pages[k - 1], quiz[1], "小測排在實作前一頁");
      assert.equal(pages[1].cards[0].art, n, "第一張講解卡放這一節的封面插圖");
      assert.ok(ART[n], "封面插圖 " + n);
      const last = pages[pages.length - 1];
      assert.equal(last.type, "rform"); assert.ok(last.private, "出場券只有老師看得到");
      let at = 0;
      for (const p of pages.slice(1)) {
        const m = /^(\d+)–(\d+) 分$/.exec(p.time); assert.ok(m, p.id + " 的時間 " + p.time);
        assert.equal(+m[1], at, p.id + " 要接著上一頁"); assert.ok(+m[2] > at); at = +m[2];
        if (p.type === "karel") assert.ok(m[2] - m[1] >= 20, n + " 的實作只有 " + (m[2] - m[1]) + " 分鐘");
      }
      assert.equal(at, 45);
    }
  });

  test("第 5、6 節：程式碼卡 10 行內、小測每題有答案和說明、欄位完整、有老師提示", () => {
    for (const n of HW) {
      const pages = K.LESSONS[n].pages;
      for (const p of pages) {
        for (const c of p.cards || []) {
          assert.ok(c.h, p.id + " 每張卡要有標題");
          if (c.code) assert.ok(c.code.split("\n").length <= 10, p.id + "「" + c.h + "」的程式超過 10 行");
          if (c.reveal) assert.ok(c.lines && c.lines.length, p.id + "「" + c.h + "」要有逐行揭曉的內容");
          if (c.art) assert.ok(ART[c.art], p.id + " 的圖 " + c.art);
        }
        for (const it of p.items || []) {
          assert.ok(Number.isInteger(it.ans) && it.ans >= 0 && it.ans < it.options.length, p.id + "：" + it.q);
          assert.ok(it.why, p.id + " 要有說明：" + it.q);
          assert.ok(it.q.length >= 12, p.id + " 題幹要寫完整：" + it.q);
          if (it.code) assert.ok(it.code.split("\n").length <= 6, p.id + " 題目的程式太長：" + it.q);
          assert.equal(new Set(it.options).size, it.options.length, p.id + " 選項不能重複：" + it.q);
        }
        if (p.type === "rquiz") assert.ok(p.items.length >= 2, p.id + " 至少兩題");
        for (const f of p.fields || []) {
          assert.ok(f.key && f.label && f.kind, p.id + " 的欄位");
          if (f.kind === "check") assert.ok(f.options.length >= 2 && f.opt, p.id + " 的自我檢查可以一項都不勾");
        }
      }
      assert.ok(pages.filter(p => p.type === "rslides").every(p => p.cards.some(c => c.note)), n + " 每一頁講解都要有給老師的提示");
    }
  });

  test("第 5、6 節是作業：頁面不放實作題的解法", () => {
    const l5 = codes(8105), l6 = codes(8106);
    assert.ok(l5.length >= 3 && l6.length >= 2, "講解和小測要有別的情境的程式例子");
    for (const c of l5) {
      assert.ok(!/put_beeper|pick_beeper/.test(c), "第 5 節的程式例子不示範撿或放：\n" + c);
      assert.ok(!/def (?!turn_around\b)/.test(c), "第 5 節只示範 turn_around()，去程、回程留給學生：\n" + c);
      // 這一題去程的路線是「走、走、右轉、走、左轉、走」：例子裡不能連著走兩步，也不能出現右轉（連轉三次）
      assert.ok(!/move\(\)\s*\n\s*move\(\)/.test(c), "例子不連走兩步，免得和去程的開頭一樣：\n" + c);
      assert.ok(!/(turn_left\(\)\s*\n\s*){3}/.test(c) && !/turn_right/.test(c), "例子不示範右轉：\n" + c);
    }
    for (const c of l6) {
      assert.ok(!/put_beeper/.test(c), "第 6 節的程式例子不示範放：\n" + c);
      assert.ok(!/not on_beeper/.test(c), "「沒有才放」留給學生寫：\n" + c);
      assert.ok(!/while|for |def |move\(\)|turn_left/.test(c), "第 6 節不示範迴圈、函式內容和移動：\n" + c);
    }
    for (const f of ["courses/g8-karel-l5.js", "courses/g8-karel-l6.js"]) {
      const src = read(f);
      assert.ok(!/drive\.google|docs\.google|https?:\/\//.test(src), f + " 不放任何連結");
      assert.ok(!/\b(window|document|localStorage)\b/.test(src), f + " 不能用瀏覽器才有的全域變數");
    }
  });
}


// ===== 第 7、8 節（作業一第 3、4 題：棋盤鋪點、尋找中點）=====
// 自成一段：另外開一個環境載入這兩節的教材檔，不動上面第 1–4 節的檢查。
{
  const ctx78 = vm.createContext({});
  for (const f of ["content.js", "catalog.js", "courses/g8-karel.js", "courses/g8-karel-l7.js", "courses/g8-karel-l8.js", "course-index.js"]) vm.runInContext(read(f), ctx78, { filename: f });
  const K = vm.runInContext("({ LESSONS, COURSE_INFO, LESSON_BUNDLE, COURSE_BUNDLES })", ctx78);
  const HW = [8107, 8108];
  const codes = n => K.LESSONS[n].pages.flatMap(p => [...(p.cards || []), ...(p.items || [])].map(x => x.code).filter(Boolean));

  test("第 7、8 節進課堂才下載，帶得到講解和 Karel 兩個工具；標題、節次和實作題目照原本的", () => {
    for (const [n, title, chip, sub, question, task] of [
      [8107, "棋盤鋪點", "作業一・第 3 題", "從左下角起交錯鋪點，測試不同寬高的棋盤。", "只剩一欄時，你的換列方法還有效嗎？", 6],
      [8108, "尋找中點", "作業一・第 4 題", "不用變數，只在底列中央留下一點並停在該處。", "在兩端留下記號，如何看出兩個記號相遇了？", 7]]) {
      const L = K.LESSONS[n], pages = L.pages, k = pages.filter(p => p.type === "karel"), id = "kl" + (n - 8100);
      assert.equal(K.LESSON_BUNDLE[n], "courses/g8-karel-l" + (n - 8100) + ".js");
      const bundle = K.COURSE_BUNDLES[K.LESSON_BUNDLE[n]];
      assert.ok(bundle.scripts.includes("tools/research.js") && bundle.scripts.includes("tools/karel.js"), n + " 的工具");
      assert.equal(K.COURSE_INFO[n].pages[0].id, pages[0].id);
      assert.equal(L.period, n - 8100); assert.equal(L.title, "第 " + L.period + " 節｜" + title);
      assert.equal(L.chip, "Karel · " + chip); assert.equal(L.book, "SC001・Python 程式設計");
      assert.equal(L.usesAI, false); assert.deepEqual(Array.from(L.slots), []);
      // 登入頁和實作頁的代號、頁型、題號不變，已經繳交的程式才對得上
      assert.equal(pages[0].type, "login"); assert.equal(pages[0].id, id + "-0"); assert.equal(pages[0].title, title);
      assert.equal(k.length, 1, n + " 只有一頁實作");
      assert.equal(k[0].id, id + "-1"); assert.equal(k[0].task, task); assert.equal(k[0].title, title);
      assert.equal(k[0].sub, sub); assert.equal(k[0].question, question);
      assert.equal(k[0].challenges, undefined, n + " 是作業，題目本身就有好幾張地圖，不另外加挑戰題");
      assert.equal(new Set(pages.map(p => p.id)).size, pages.length, "頁面代號不能重複");
    }
    const ids = n => K.LESSONS[n].pages.map(p => p.id + ":" + p.type).join(" ");
    assert.equal(ids(8107), "kl7-0:login kl7-map:rslides kl7-guess:rquiz kl7-plan:rslides kl7-check:rquiz kl7-1:karel kl7-wrap:rslides kl7-exit:rform");
    assert.equal(ids(8108), "kl8-0:login kl8-map:rslides kl8-rule:rslides kl8-guess:rquiz kl8-plan:rslides kl8-check:rquiz kl8-1:karel kl8-wrap:rslides kl8-exit:rform");
  });

  test("第 7、8 節：先預測（老師公布）、小測（送出就知道）、實作至少 20 分鐘、時間連續排滿 45 分", () => {
    for (const n of HW) {
      const pages = K.LESSONS[n].pages, k = pages.findIndex(p => p.type === "karel");
      const quiz = pages.slice(0, k).filter(p => p.type === "rquiz");
      assert.equal(quiz.length, 2, "實作前有預測和小測");
      assert.ok(!quiz[0].instant, "預測題等老師公布"); assert.equal(quiz[1].instant, true, "小測送出就知道對錯");
      assert.equal(pages[k - 1], quiz[1], "小測排在實作前一頁");
      assert.equal(pages.find(p => p.type === "rslides").cards[0].art, n, "第一張講解卡放這一節的封面插圖");
      assert.ok(ART[n], n + " 的封面插圖");
      assert.ok(pages.slice(k).some(p => p.type === "rslides"), "實作後有收斂的講解");
      const last = pages[pages.length - 1];
      assert.equal(last.type, "rform"); assert.ok(last.private, "出場券只有老師看得到");
      let at = 0;
      for (const p of pages.slice(1)) {
        const m = /^(\d+)–(\d+) 分$/.exec(p.time); assert.ok(m, p.id + " 的時間 " + p.time);
        assert.equal(+m[1], at, p.id + " 要接著上一頁"); assert.ok(+m[2] > at); at = +m[2];
        if (p.type === "karel") assert.ok(m[2] - m[1] >= 20, n + " 是作業，實作只有 " + (m[2] - m[1]) + " 分鐘");
      }
      assert.equal(at, 45);
      for (const p of pages) {
        for (const c of p.cards || []) {
          assert.ok(c.h, p.id + " 每張卡要有標題");
          if (c.code) assert.ok(c.code.split("\n").length <= 10, p.id + "「" + c.h + "」的程式超過 10 行");
          if (c.reveal) assert.ok(c.lines && c.lines.length, p.id + "「" + c.h + "」要有逐行揭曉的內容");
          if (c.art) assert.ok(ART[c.art], p.id + " 的圖 " + c.art);
        }
        for (const it of p.items || []) {
          assert.ok(it.ans >= 0 && it.ans < it.options.length, p.id + "：" + it.q);
          assert.ok(it.why, p.id + " 要有說明");
          if (it.code) assert.ok(it.code.split("\n").length <= 6, p.id + " 題目的程式太長：" + it.q);
          assert.equal(new Set(it.options).size, it.options.length, p.id + " 選項不能重複：" + it.q);
        }
        for (const f of p.fields || []) assert.ok(f.key && f.label && f.kind, p.id + " 的欄位");
      }
      assert.ok(pages.some(p => (p.cards || []).some(c => c.note)), n + " 的講解卡要有給老師的提示");
    }
  });

  test("第 7、8 節是作業：頁面不放解法，程式例子都是別的情境", () => {
    const l7 = codes(8107), l8 = codes(8108);
    assert.ok(l7.length >= 2 && l8.length >= 2, "講解和小測要有程式例子");
    for (const c of [...l7, ...l8]) {
      assert.ok(!/put_beeper|pick_beeper/.test(c), "作業的程式例子不示範放或撿：\n" + c);
      assert.ok(!/def main/.test(c), "不放 main() 的寫法：\n" + c);
      assert.ok(!/(left|right)_is_clear|facing_/.test(c), "換列、轉向要問哪一個問句留給學生：\n" + c);
      assert.ok(!(/while/.test(c) && /\n\s+(if|while) /.test(c)), "不示範迴圈裡再判斷的整段寫法：\n" + c);
    }
    // 第 7 節：整列怎麼鋪、換列怎麼走都不出現在程式裡
    for (const c of l7) assert.ok(!/on_beeper/.test(c), "「這一格放不放」怎麼判斷留給學生：\n" + c);
    // 第 8 節：程式例子只到「走到有記號的那一格」，不能有成對的記號、來回走的寫法
    for (const c of l8) assert.ok(c.split("\n").length <= 2 && !/turn_left/.test(c), "第 8 節的程式例子最多兩行、不轉向：\n" + c);
    // 這一題不准用的寫法只當成「不能寫」的例子出現在表格和選項裡，不放進示範程式
    for (const c of l8) assert.ok(!/=|for |range/.test(c), "第 8 節的程式例子不用變數和 for：\n" + c);
    const src7 = read("courses/g8-karel-l7.js"), src8 = read("courses/g8-karel-l8.js");
    for (const src of [src7, src8]) {
      assert.ok(!/drive\.google|docs\.google/.test(src), "雲端硬碟連結不寫進教材檔");
      assert.ok(!/challenges\s*:/.test(src), "作業不加挑戰題");
    }
  });
}

// ───────── 學生作答的每一個畫面，都要有回答得出來的資訊（2026-12-29 老師要求）─────────
{
  const C = vm.createContext({});
  for (const f of ["content.js", "catalog.js", "courses/g8-karel.js", ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => "courses/g8-karel-l" + n + ".js"), "art.js"]) vm.runInContext(read(f), C, { filename: f });
  const K = vm.runInContext("LESSONS", C), A = vm.runInContext("ART", C), draw = vm.runInContext("karelMap", C), ALL = [8101, 8102, 8103, 8104, 8105, 8106, 8107, 8108];
  // 題目本身就說完了、不需要圖的只有這三題；新增題目沒有附圖，要嘛補圖，要嘛想清楚再加進來
  const NO_MAP = ["哪一行會讓 Karel 左轉？", "下面三段函式註解，哪一段對別人最有幫助？", "這一題不能用變數和計數器。下面哪一行可以寫？"];

  test("Karel 每一題小測都有圖；不用圖的題目要列在名單上", () => {
    const bare = ALL.flatMap(n => K[n].pages.flatMap(p => (p.items || []).filter(it => !it.map && !it.art && !it.fig).map(it => it.q)));
    assert.deepEqual(Array.from(bare).sort(), NO_MAP.slice().sort());
  });

  test("Karel 的格子圖畫得出來，Karel 和 Beeper 都在格子裡", () => {
    const check = (m, where) => {
      if (m.road) return assert.match(draw(m), /^<svg/);
      for (const x of m.maps || [m]) for (const [a, b] of [x.k, x.g, ...(x.b || []), ...(x.q || []), ...(x.walls || []), ...(x.solid || [])].filter(Boolean))
        assert.ok(a >= 1 && a <= x.w && b >= 1 && b <= x.h, where + "：(" + a + ", " + b + ") 不在格子裡");
      const svg = draw(m);
      assert.match(svg, /^<svg[^>]*aria-label="[^"]+"/, where); assert.ok(!/NaN|undefined/.test(svg), where);
    };
    for (const n of ALL) for (const p of K[n].pages) for (const x of [...(p.items || []), ...(p.cards || []), ...(p.fields || [])]) if (x.map) check(x.map, p.id);
  });

  test("Karel 實作頁有今天的地圖；出場券帶得到自己的程式，每個要寫的欄位都有提示", () => {
    for (const n of ALL) {
      const lab = K[n].pages.find(p => p.type === "karel"), exit = K[n].pages.find(p => p.type === "rform");
      assert.equal(lab.art, n); assert.ok(A[lab.art]);
      assert.equal(exit.mycode, lab.id);
      for (const f of exit.fields) if (f.kind === "long") assert.ok(f.hint, exit.id + "「" + f.label + "」要有提示");
    }
  });

  test("Karel 先教再考：題目用到的指令和問句，前面的頁面都出現過", () => {
    const words = s => new Set(String(s).match(/\b(move|turn_left|pick_beeper|put_beeper|(?:front|left|right)_is_clear|on_beeper|facing_(?:north|south|east|west)|for|while|if|else|not|def)\b/g) || []);
    const seen = new Set();
    for (const n of ALL) for (const p of K[n].pages) {
      if (p.type === "rslides") words(JSON.stringify(p.cards)).forEach(w => seen.add(w));
      for (const it of p.items || []) for (const w of words([it.q, it.code, ...(it.codes || []).map(k => k.code)].join("\n"))) assert.ok(seen.has(w), p.id + " 的題目用到還沒教的 " + w + "：" + it.q);
    }
    // 巢狀 if 也要先教
    const four = K[8104].pages, nested = /if [^\n]*:\n(?: {4}[^\n]*\n)* {4}if /;
    assert.ok(four.findIndex(p => (p.cards || []).some(c => nested.test(c.code || ""))) < four.findIndex(p => (p.items || []).some(it => nested.test(it.code || ""))));
  });
}
