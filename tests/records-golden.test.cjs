/* 逐字鎖住產品設計「學習紀錄」現在的輸出（js/records.js）：
     整班分析表（CSV 全文、欄名與順序、檔名）、每組學習紀錄（老師版、學生版的整份列印 HTML）、
     「資料」分頁那一塊（recPanel()）。
   其他課程的學習紀錄要另外寫在新檔案；這裡的測試失敗，就表示產品設計的格式被動到了。

   預期輸出放在 tests/fixtures/records-design/，是用還沒改過的程式產生、看過才存的。
   教材的頁名、題目也印在裡面，所以改了第 1、2 節的教材文字，這裡也會失敗，那時重新產生即可。
   如果是格式變了，要老師同意才重新產生。產生後都要用 git diff 一處一處看過：
     UPDATE_RECORDS_GOLDEN=1 node --test tests/records-golden.test.cjs

   注意：
   - 作答、產品、老師限定的答案（priv）全部是編的，故意寫得不像真的。這個 repo 是公開的，不可以換成真的答案。
   - 上課日期一律用 T04:00:00Z：畫面照執行環境的時區印日期，這個時間在台北和 GitHub（UTC）是同一天。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { classroom, openTeacher, deferred } = require("./helpers/env.cjs");

const DIR = path.join(__dirname, "fixtures", "records-design");
const UPDATE = process.env.UPDATE_RECORDS_GOLDEN === "1";

/* 和存好的檔案逐位元組比對（含 CSV 開頭的 BOM 和 \r\n）。不同時只印第一個不一樣的地方，不印整份。 */
function golden(name, content) {
  const file = path.join(DIR, name), now = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
  if (UPDATE) {
    assert.ok(!process.env.CI, "自動測試不可以重新產生預期輸出");
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file, now);
    return;
  }
  const want = fs.readFileSync(file);
  if (want.equals(now)) return;
  const a = want.toString("utf8"), b = now.toString("utf8");
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const near = s => JSON.stringify(s.slice(Math.max(0, i - 60), i + 100));
  assert.fail(`產品設計的學習紀錄和存好的格式不同（${name}，第 ${i + 1} 個字開始）\n  原本：${near(a)}\n  現在：${near(b)}\n  如果是改了教材文字，或老師同意改格式，照這個測試檔最上面的說明重新產生。`);
}

/* ---------- 編的資料 ---------- */
// 編的答案：和課本、真正的答案都無關。新版另外有 v2- 開頭的一份，用來確認新舊版各用各的
const rows = list => list.map(([v, to = "", basis = "", rewrite = ""]) => ({ v, to, basis, rewrite }));
const FAKE_PRIV = {
  "1-6": { answer: "編的選項甲" },
  "1-7": { answers: [
    { v: "對", why: "編的理由一" }, { v: "籠統", why: "編的理由二" }, { v: "對", why: "編的理由三" },
    { v: "錯", to: "編的階段甲", why: "編的理由四" }, { v: "錯", to: "編的階段乙", why: "編的理由五 <五>" }, { v: "對" }
  ] },
  "v2-1-6": { answer: "編的選項乙" },
  "v2-1-7": { answers: Array.from({ length: 6 }, (_, i) => ({ v: "對", why: "編的新版理由" + (i + 1) })) }
};

/* 同一班的第 1、2 節。人的安排：
     第 1 節：1–3 號第 1 組（3 號請假）、4–6 號第 2 組、7–9 號第 3 組；11 號有作答但不在分組裡
     第 2 節：1–3 號第 1 組（組員、組號都相同）、4–6 號改成第 3 組（只有組號不同）、7–10 號第 2 組（多了 10 號，組員不同）
   舊版的第 2 節沒有 baseGroups（早期的課堂就是這樣）。 */
function lessonRooms(v2) {
  const at = d => `2026-0${d}T04:00:00.000Z`;
  const first = classroom({
    id: v2 ? "new-1" : "old-1", code: v2 ? "2101" : "1101", lesson: v2 ? 11 : 1, label: "九年 1 班", page: "1-9", priv: FAKE_PRIV,
    groups: { 1: 1, 2: 1, 4: 2, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3 },
    state: {
      classKey: "sample-9-1", products: { 1: "編的產品一", 2: "編的產品二", 3: "編的產品,三" },
      baseGroups: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3 },
      // 1-7 舊版公布過答案、新版沒有：學生版只有公布過才附答案
      pages: { "1-5": { published: true }, "1-7": v2 ? { ended: true } : { published: true } }
    }
  });
  const second = classroom({
    id: v2 ? "new-2" : "old-2", code: v2 ? "2202" : "1202", lesson: v2 ? 12 : 2, label: "九年 1 班", page: "2-13", priv: FAKE_PRIV,
    groups: { 1: 1, 2: 1, 3: 1, 4: 3, 5: 3, 6: 3, 7: 2, 8: 2, 9: 2, 10: 2 },
    state: {
      classKey: "sample-9-1", products: { 1: "編的產品一（第 2 節改過）", 2: "編的 \"產品\" 三" },
      ...(v2 ? { baseGroups: { 1: 1, 2: 1, 3: 1, 4: 3, 5: 3, 6: 3, 7: 2, 8: 2, 9: 2, 10: 2 } } : {})
    }
  });
  first.session.created_at = at("3-02"); second.session.created_at = at("3-09");
  const draft = { sent: false };

  /* 第 1 節 */
  first.answer("p1", "1-1a", { choice: "設計的問題" });
  first.answer("p2", "1-1a", { choice: "使用者的問題" }, draft);
  first.answer("p3", "1-1b", { choice: "設計的問題" });                       // 請假的人也有一筆作答
  first.answer("p1", "1-2", { text: "=1+1 開頭是等號" });
  first.answer("p2", "1-2", { text: "有逗號,也有\"引號\"\n還有換行" });
  first.answer("p4", "1-2", { text: "<b>角括號</b> & <script>alert(1)</script>" });
  first.answer("p5", "1-2", { text: "被老師隱藏的一句" }).hidden = true;
  first.answer("p11", "1-2", { text: "不在分組裡的座號" });
  // 1-5：第 1 次就對、第 2 次才對（後來又改了草稿）、兩次都錯
  first.answer("g1", "1-5", { order: ["規劃", "細部設計"], desc: ["甲", "乙"] }).attempts = [{ n: 1, orderOk: true, descOk: true, ms: 41250 }];
  Object.assign(first.answer("g2", "1-5", { order: ["還沒送出的順序"], desc: ["丙"] }, draft),
    { attempts: [{ n: 1, orderOk: true, descOk: false, ms: 30000 }, { n: 2, orderOk: true, descOk: true, ms: 65500 }] });
  Object.assign(first.answer("g3", "1-5", {}, draft),
    { data: null, attempts: [{ n: 1, orderOk: false, descOk: false, ms: 20000 }, { n: 2, orderOk: false, descOk: true, ms: 50000 }] });
  // 1-6：答對（舊版的答案）、答對（新版的答案）、草稿不計分
  first.answer("p1", "1-6", { choice: "編的選項甲" });
  first.answer("p2", "1-6", { choice: "編的選項乙" });
  first.answer("p4", "1-6", { choice: "編的選項甲" }, draft);
  first.answer("p6", "1-6", { choice: "" });
  // 1-7：第 1 組送出後又改了草稿（以送出的為準），第 2 組只有草稿，第 3 組沒有作答
  first.answer("g1", "1-7", { rows: rows([["對", "", "編的依據一"], ["籠統", "", "", "改寫,有逗號"], ["錯", "編的階段丙"], ["錯", "編的階段甲", "編的依據二", "<i>改寫</i>"], ["錯", "編的階段丁"]]) });
  first.row("1-7", "g1").data = { rows: rows([["錯", "送出後才改的"]]) };
  first.answer("g2", "1-7", { rows: rows([["對"], ["錯"]]) }, draft);
  // 1-8：一般產品、選「其他」自己填的產品
  first.answer("g1", "1-8", { product: { choice: "水壺" }, pain: "編的不方便\n第二行", stages: ["編的一", "編的二", "", "編的四", "編的五", "編的六"] });
  first.answer("g3", "1-8", { product: { choice: "其他", other: "編的自填產品" }, pain: "-開頭是減號", stages: [] });
  first.answer("p1", "1-9", { a: ["編的回饋一", "編的回饋二,有逗號"] });
  first.answer("p7", "1-9", { a: ["只寫第一題"] }, draft);

  /* 第 2 節 */
  second.answer("p1", "2-1", { text: "編的買家" });
  second.answer("p10", "2-1", { text: "只有第 2 節才出現的座號" });
  second.answer("p2", "2-2", { r1: { op: true, a0: "順利完成", a1: "卡住了", c1: ["夾鏈打不開", "其他"], w1: "編的原因" }, r2: { a0: "時間到沒做完", a2: "順利完成" } });
  second.answer("p4", "2-4", { choice: "還要觀察、問人" });
  second.answer("p1", "2-6", { a: ["編的心聲一", "編的心聲二", ""] });
  second.answer("p5", "2-6", { unused: true, a: ["編的心聲三"] }).hidden = true;
  second.answer("p7", "2-6", { groupProduct: "編的共同產品" });
  // 2-7：換過卡、來源齊全；另一組只有草稿，而且卡號不在牌組裡
  second.answer("g1", "2-7", { cards: [1, 5], swap: { from: 2, reason: "編的換卡原因" }, needs: [
    { who: "編的人甲", when: "編的情境", need: "編的需求", src: { voice: [1, 3], role: [1], glove: true, guess: true } }, { who: "編的人乙", need: "只有需求" }] });
  second.answer("g3", "2-7", { cards: [99], needs: [{ who: "草稿裡的人" }] }, draft);
  second.answer("g1", "2-8", { ai: { lines: ["編的甲：需要一", "編的乙：需要二", "編的丙：需要三"] }, judge: { "編的甲：需要一": { t: "有", c: "green" }, "編的乙：需要二": { t: "沒有", c: "red" } } });
  second.answer("p1", "2-9a", { c: "green", why: "編的理由" });
  second.answer("p8", "2-9a", { c: "yellow", why: "還沒送出的理由" }, draft);
  // 備用頁：2-10 只有第 2 組用到（其他組不列），2-9d 沒有人用
  second.answer("g2", "2-10", { line: "編的一條", c: "yellow", why: "編的討論" });
  second.answer("g1", "2-12", { target: "編的客群", basis: "編的特性", needs: ["需求一", "需求二,有逗號", "需求三"], ...(v2 ? { needSrc: [1, "other", ""] } : {}) });
  second.answer("g2", "2-12", { target: "草稿客群", needs: ["草稿需求"] }, draft);
  second.answer("p1", "2-13", { a: ["編的發現", "", "編的 AI 用法"] });

  if (v2) { // 只有新版才有的頁
    first.answer("p1", "1-plan", { conf: "7 成", verify: "編的方法", how: ["編的複習一", "編的複習二"], role: "都可以" });
    first.answer("p1", "1-3w", { w3: "編的原因", s1: { stage: "規劃", text: "編的說明" }, q1: "編的提問？" });
    first.answer("p4", "1-5p", { order: ["規劃", "試產量產"] });
    first.answer("g1", "1-8r", { stars: [3, 0, 2], suggest: "編的建議" });
    second.answer("p4", "2-4w", { w1: "編的三種方法", w2: "訪談", s1: "編的同理心" });
    second.answer("g2", "2-7x", { pick: 1, check: { c: [true, false, true], suggest: "編的檢查建議" } });
  }
  return [first, second];
}

/* 清單上除了要合併的兩堂，還有：同班較早的一堂（不會被預選）、同班另一個版本的一堂（比較新也不預選）、別班的一堂（不出現） */
function sessionList(rooms, v2) {
  const row = r => ({ id: r.session.id, code: r.session.code, lesson: r.session.lesson, label: r.session.class_label, created_at: r.session.created_at, active: true, classKey: r.session.state.classKey });
  const base = { label: "九年 1 班", active: false, classKey: "sample-9-1" };
  return [
    { ...base, id: "other-version", code: "3303", lesson: v2 ? 1 : 11, created_at: "2026-03-16T04:00:00.000Z" },
    { ...base, id: "other-class", code: "4404", lesson: v2 ? 11 : 1, created_at: "2026-03-17T04:00:00.000Z", label: "九年 2 班", classKey: "sample-9-2" },
    ...rooms.map(row).reverse(),
    { ...base, id: "earlier", code: "5505", lesson: v2 ? 11 : 1, created_at: "2026-02-23T04:00:00.000Z", label: "九年 1 班 <試教>" }
  ];
}

/* 打開控制台的「資料」分頁。at：老師現在在哪一堂（0 第 1 節、1 第 2 節） */
async function open({ v2 = false, at = 1, priv = FAKE_PRIV, list } = {}) {
  const rooms = lessonRooms(v2);
  rooms.forEach(r => { r.priv = priv; });
  const files = [], opened = [];
  const t = await openTeacher({
    room: rooms[at],
    before(e) {
      e.window.URL = class extends URL { static createObjectURL(blob) { files.push(blob); return "blob:test" + files.length; } static revokeObjectURL() {} };
      e.window.open = () => { const w = { document: { body: {} }, closed: false, close() { this.closed = true; }, location: { replace(href) { opened.push(href); } } }; return w; };
      e.rpc.on("lesson_teacher_sessions", list || (() => sessionList(rooms, v2)));
      e.rpc.on("lesson_teacher_poll", a => rooms.find(r => r.session.id === a.p_id).handlers.lesson_teacher_poll(a));
    }
  });
  await t.click('[data-act="tab"][data-v="data"]');
  await t.flush();
  const last = async () => Buffer.from(await files.at(-1).arrayBuffer());
  return {
    t, rooms, files,
    async sheet() {
      await t.click('[data-act="recsheet"]');
      const name = t.$$("a[download]").at(-1).download;
      return { name, csv: await last() };
    },
    async groups(mode) {
      const n = files.length;
      await t.click(`[data-act="recgroups"][data-v="${mode}"]`);
      assert.equal(files.length, n + 1, "產生一份列印頁");
      assert.equal(opened.at(-1), "blob:test" + files.length, "在預先打開的視窗裡顯示");
      return last();
    },
    panel: () => t.run("recPanel()")
  };
}
const NAME = "整班分析表_九年1班.csv";

/* ---------- 測試 ---------- */
for (const [v2, word, key] of [[false, "舊版第 1、2 節", "old"], [true, "新版第 1、2 節", "new"]]) {
  test(`${word}合併：整班分析表的檔名、欄名、順序和每一格都和存好的相同`, async () => {
    const { name, csv } = await (await open({ v2 })).sheet();
    assert.equal(name, NAME);
    assert.equal(csv.subarray(0, 3).toString("hex"), "efbbbf", "開頭有 BOM，Excel 才認得中文");
    golden(`${key}-sheet.csv`, csv);
  });
  test(`${word}合併：每組學習紀錄（老師版、發給學生）整份列印頁和存好的相同`, async () => {
    const page = await open({ v2 });
    golden(`${key}-groups-teacher.html`, await page.groups("teacher"));
    golden(`${key}-groups-student.html`, await page.groups("student"));
  });
  test(`${word}：「資料」分頁的學習紀錄那一塊和存好的相同`, async () => {
    golden(`${key}-panel.html`, (await open({ v2 })).panel());
  });
}

test("只選第 1 節：整班分析表、每組學習紀錄都只有第 1 節，格式和存好的相同", async () => {
  const page = await open({ at: 0 });
  await page.t.choose('[data-bind="recsel"][data-v="2"]', "");
  const { name, csv } = await page.sheet();
  assert.equal(name, NAME);
  golden("lesson1-sheet.csv", csv);
  golden("lesson1-groups-teacher.html", await page.groups("teacher"));
  golden("lesson1-groups-student.html", await page.groups("student"));
});

test("沒有老師限定的答案：整班分析表沒有「1-6 對錯」「1-7 答對列數」兩欄，列印頁不附答案，其他和存好的相同", async () => {
  const page = await open({ priv: {} });
  golden("no-key-sheet.csv", (await page.sheet()).csv);
  golden("no-key-groups-teacher.html", await page.groups("teacher"));
});

test("學習紀錄那一塊的其他狀態（載入中、讀不到清單、都不使用、匯出中、匯出失敗）和存好的相同", async () => {
  const out = [], keep = (state, html) => out.push(`<!-- ${state} -->\n${html}\n`);
  const wait = deferred();
  const slow = await open({ list: () => wait.promise });
  keep("載入清單中", slow.panel());
  wait.resolve({ ok: false, error: "NETWORK" });
  await slow.t.flush();
  keep("讀不到清單", slow.panel());

  const page = await open();
  for (const n of [1, 2]) await page.t.choose(`[data-bind="recsel"][data-v="${n}"]`, "");
  keep("兩節都不使用", page.panel());

  const again = await open(), poll = deferred(), answer = again.rooms[0].handlers.lesson_teacher_poll;
  again.rooms[0].handlers.lesson_teacher_poll = () => poll.promise;
  const click = again.t.click('[data-act="recsheet"]');
  await again.t.flush();
  keep("匯出中", again.panel());
  poll.resolve({ ok: false, error: "NETWORK" });
  await click;
  keep("第 1 節讀不到", again.panel());
  assert.equal(again.files.length, 0, "有一節讀不到就不匯出");
  again.rooms[0].handlers.lesson_teacher_poll = answer;
  golden("panel-states.html", out.join("\n"));
});

test("產品設計的「資料」分頁最上面就是學習紀錄那一塊：標題和內容都沒有多也沒有少", async () => {
  for (const v2 of [false, true]) {
    const { t, panel } = await open({ v2 });
    const want = t.document.createElement("div");
    want.innerHTML = `<div class="t-sec"><h3>下課後：學習紀錄（第 1、2 節合併）</h3>${panel()}</div>`;
    const heading = t.$$(".t-sec h3").find(h => h.textContent.startsWith("下課後："));
    assert.equal(heading.parentNode.outerHTML, want.firstChild.outerHTML);
  }
});
