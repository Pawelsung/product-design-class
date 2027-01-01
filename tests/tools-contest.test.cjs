/* 競賽計分板（js/tools/contest.js）：速度與等第換算、總分、排名、預測對照、老師登錄成績、學生只看得到自己組的成績。
   預期的數字都是手算的：速度 = 距離 ÷ 秒數（取到小數一位），A=5、B=4、C=3、D=2、E=1，四項加總滿分 20。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e6-race";
/* seats 每 3 人一組：6 人 2 組、15 人 5 組 */
const open = (scores, o = {}) => classroom({ lesson: 806, page: PAGE, seats: 6, pageState: { scores: scores || {} }, ...o });
const boardRows = env => env.$$(".ct-board tbody tr").map(tr => env.text(tr).replace(/\s+/g, " "));
/* 控制台一開課會自動排 Show Time 的代表（p_state 是 null 的那一筆），這裡只看改課堂狀態的 */
const updates = t => t.rpc.of("lesson_teacher_update").filter(a => a.p_state);
const update = t => updates(t).at(-1).p_state.pages[PAGE].scores;

test("計分板投影：速度取到小數一位再換等第，四項等第加總成總分", async () => {
  // 100 ÷ 12 = 8.33… → 8.3 cm/s → B(4)；受風 120 → A(5)；車體 C(3)；風扇 D(2)；總分 14
  const screen = await openTeacher({ room: open({ 1: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" } }), mode: "screen" });
  const [first, second] = boardRows(screen);
  assert.equal(first, "🥇 第 1 組 A120 cm B8.3 cm/s C D 14");
  assert.equal(second, "— 第 2 組 — — — — —");
  assert.match(screen.text(), /滿分 20・已登錄 1 \/ 2 組/);
  // 總分長條：14 ÷ 20 = 70%
  assert.match(screen.$(".ct-board tr.top .ct-bar b").getAttribute("style"), /width:70%/);
  assert.equal(screen.$$(".ct-board tr.wait").length, 1);
});

test("計分板：速度等第的邊界——剛好 10 是 A、剛好 8 是 B、6 是 C、4 是 D、不到 4 是 E；四捨五入後才比", async () => {
  const cases = [
    [{ dist: 95, time: 9.5 }, "A10 cm/s"],     // 10
    [{ dist: 99, time: 10 }, "B9.9 cm/s"],     // 9.9
    [{ dist: 80, time: 10 }, "B8 cm/s"],       // 8
    [{ dist: 79.6, time: 10 }, "B8 cm/s"],     // 7.96 → 8.0，算 B 不是 C
    [{ dist: 79.4, time: 10 }, "C7.9 cm/s"],   // 7.94 → 7.9
    [{ dist: 60, time: 10 }, "C6 cm/s"],
    [{ dist: 59, time: 10 }, "D5.9 cm/s"],
    [{ dist: 40, time: 10 }, "D4 cm/s"],
    [{ dist: 39, time: 10 }, "E3.9 cm/s"],
    [{ dist: 1, time: 100 }, "E0 cm/s"]        // 0.01 → 0，有跑就有 E
  ];
  const scores = Object.fromEntries(cases.map(([s], i) => [i + 1, s]));
  const screen = await openTeacher({ room: open(scores, { seats: 30 }), mode: "screen" });
  const rows = boardRows(screen);
  cases.forEach(([, want], i) => {
    const row = rows.find(r => r.includes(`第 ${i + 1} 組 `));
    assert.ok(row.includes(`— ${want} — —`), `第 ${i + 1} 組應該是 ${want}，實際：${row}`);
  });
});

test("計分板：受風距離 120／90／60／30 是 A–D，「不轉」(0) 是 E 得 1 分；只填距離沒填秒數不算速度", async () => {
  const scores = { 1: { wind: 120 }, 2: { wind: 90 }, 3: { wind: 60 }, 4: { wind: 30 }, 5: { wind: 0 }, 6: { dist: 100, time: null }, 7: { dist: 0, time: 10 } };
  const screen = await openTeacher({ room: open(scores, { seats: 21 }), mode: "screen" });
  const rows = boardRows(screen);
  const row = g => rows.find(r => r.includes(`第 ${g} 組 `));
  assert.match(row(1), /A120 cm — — — 5$/);
  assert.match(row(2), /B90 cm — — — 4$/);
  assert.match(row(3), /C60 cm — — — 3$/);
  assert.match(row(4), /D30 cm — — — 2$/);
  assert.match(row(5), /E不轉 — — — 1$/, "不轉也是有測，E 得 1 分");
  assert.match(row(6), /第 6 組 — — — — 0$/, "有登錄但四項都還沒有等第：總分 0");
  assert.match(row(7), /第 7 組 — — — — 0$/, "距離 0 不算速度");
  assert.match(screen.text(), /已登錄 7 \/ 7 組/);
});

test("計分板排名：總分高的在前，同分比速度；總分和速度都一樣並列，下一名跳號；沒登錄的排最後、沒有名次", async () => {
  const scores = {
    1: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" }, // 5+4+3+2 = 14，8.3 cm/s
    2: { wind: 90, dist: 90, time: 10, body: "B", fan: "D" },   // 4+4+4+2 = 14，9 cm/s → 同分但比較快
    3: { wind: 120, dist: 83, time: 10, body: "D", fan: "C" },  // 5+4+2+3 = 14，8.3 cm/s → 和第 1 組並列
    5: { wind: 30, dist: 50, time: 10, body: "E", fan: "E" }    // 2+2+1+1 = 6
  };
  const screen = await openTeacher({ room: open(scores, { seats: 15 }), mode: "screen" });
  assert.deepEqual(boardRows(screen).map(r => r.split(" ").slice(0, 4).join(" ")), [
    "🥇 第 2 組", "🥈 第 1 組", "🥈 第 3 組", "4 第 5 組", "— 第 4 組"
  ]);
  assert.equal(screen.$$(".ct-board tr.top").length, 1);
  // 5 列分成兩張表：3 + 2
  assert.deepEqual(screen.$$(".ct-board").map(tb => tb.querySelectorAll("tbody tr").length), [3, 2]);
});

test("計分板：帶入第 5 節的預測時多一欄對照，誤差最小的組標「最準」；兩項預測缺一項不參加比較", async () => {
  const scores = {
    1: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" }, // 實際 120 cm、8.3 cm/s
    2: { wind: 60, dist: 50, time: 10 },                         // 實際 60 cm、5 cm/s
    3: { wind: 90, dist: 80, time: 10 }                          // 實際 90 cm、8 cm/s
  };
  const fan = {
    1: { predictDist: 120, predictSpeed: 8 },  // 速度差 0.3 ÷ 8.3 = 0.036，距離差 0 → 0.036
    2: { predictDist: 90, predictSpeed: 5 },   // 速度差 0，距離差 30 ÷ 120 = 0.25 → 0.25
    3: { predictSpeed: 8 }                     // 速度全中，但沒有預測距離 → 不比
  };
  const screen = await openTeacher({ room: open(scores, { seats: 12, state: { fan } }), mode: "screen" });
  assert.match(screen.text(), /右欄對照第 5 節的預測，🎯＝猜得最準/);
  const pred = g => screen.text(screen.$$(".ct-board tbody tr").find(tr => /第 \d 組/.exec(screen.text(tr))[0] === `第 ${g} 組`).querySelector(".ct-pred")).replace(/\s+/g, " ");
  assert.equal(pred(1), "120 cm → 120 cm8 → 8.3 cm/s🎯 最準");
  assert.equal(pred(2), "90 cm → 60 cm5 → 5 cm/s");
  assert.equal(pred(3), "? → 90 cm8 → 8 cm/s");
  assert.equal(pred(4), "沒有預測");
  assert.equal(screen.$$(".ct-pred em").length, 1);
});

test("計分板：沒有帶入預測時不出現對照欄", async () => {
  const screen = await openTeacher({ room: open({ 1: { wind: 120 } }), mode: "screen" });
  assert.equal(screen.$$(".ct-pred").length, 0);
  assert.doesNotMatch(screen.text(), /Predict|最準/);
});

test("計分板控制台：登錄受風、距離秒數、車體、風扇，寫進這一組的成績，標題與分頁的總分跟著更新", async () => {
  const room = open();
  const t = await openTeacher({ room });
  assert.match(t.text(), /登錄成績：第 1 組（總分 0 \/ 20）/);
  await t.click({ text: "120 cm" });
  assert.deepEqual(update(t), { 1: { wind: 120 } });
  await t.type("#ct-dist", "100");
  await t.type("#ct-time", "12");
  await t.click({ text: "儲存距離與秒數" });
  assert.deepEqual(update(t), { 1: { wind: 120, dist: 100, time: 12 } }, "距離和秒數存成數字，受風距離保留");
  await t.click('[data-op="body"][data-v="C"]');
  await t.click('[data-op="fan"][data-v="D"]');
  assert.deepEqual(room.session.state.pages[PAGE].scores, { 1: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" } });
  await t.tick(1000);
  assert.match(t.text(), /登錄成績：第 1 組（總分 14 \/ 20）/);
  assert.match(t.text(), /第 1 組・14/);
  assert.match(t.text(), /行進速度\s*B/);
  assert.equal(t.$("#ct-dist").value, "100");
  assert.equal(t.$("#ct-time").value, "12");
  // 目前選到的選項有標記
  assert.equal(t.$('[data-op="wind"][data-v="120"]').classList.contains("primary"), true);
  assert.equal(t.$('[data-op="wind"][data-v="90"]').classList.contains("primary"), false);
  assert.equal(t.$('[data-op="body"][data-v="C"]').classList.contains("primary"), true);
});

test("計分板控制台：切到第 2 組再登錄，只改第 2 組；「不轉」存成 0；清除只清目前這一組", async () => {
  const room = open({ 1: { wind: 120, body: "A" } });
  const t = await openTeacher({ room });
  await t.click({ text: "第 2 組" });
  assert.match(t.text(), /登錄成績：第 2 組（總分 0 \/ 20）/);
  await t.click({ text: "不轉" });
  assert.deepEqual(update(t), { 1: { wind: 120, body: "A" }, 2: { wind: 0 } });
  await t.tick(1000);
  assert.match(t.text(), /登錄成績：第 2 組（總分 1 \/ 20）/);
  assert.equal(t.$('[data-op="wind"][data-v="0"]').classList.contains("primary"), true, "不轉 (0) 要看得出已經選了");
  await t.click({ text: "清除第 2 組成績" });
  assert.deepEqual(update(t), { 1: { wind: 120, body: "A" } });
});

test("計分板控制台：秒數是 0 或負數、距離是負數都不存，並提醒老師；兩格都清空可以存（把速度拿掉）", async () => {
  const room = open({ 1: { dist: 100, time: 12 } });
  const t = await openTeacher({ room });
  await t.type("#ct-time", "0");
  await t.click({ text: "儲存距離與秒數" });
  assert.deepEqual(t.toasts(), ["請輸入正確的距離和秒數"]);
  await t.type("#ct-time", "-3");
  await t.click({ text: "儲存距離與秒數" });
  await t.type("#ct-time", "12");
  await t.type("#ct-dist", "-5");
  await t.click({ text: "儲存距離與秒數" });
  assert.equal(updates(t).length, 0, "三次都沒有存");
  assert.equal(t.toasts().length, 3);
  assert.deepEqual(room.session.state.pages[PAGE].scores, { 1: { dist: 100, time: 12 } });
  await t.type("#ct-dist", "");
  await t.type("#ct-time", "");
  await t.click({ text: "儲存距離與秒數" });
  assert.deepEqual(update(t), { 1: { dist: null, time: null } });
});

test("計分板學生頁：自己組看得到名次、總分、四項等第和算式，評分表上自己的等第亮起來", async () => {
  const scores = {
    1: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" }, // 14
    2: { wind: 90, dist: 90, time: 10, body: "B", fan: "D" }    // 14，比較快 → 第 1 名
  };
  const s = await openStudent({ room: open(scores), seat: 3 }); // 3 號在第 1 組
  const me = s.text(".ct-me").replace(/\s+/g, " ");
  assert.match(me, /^第 1 組🥈 第 2 名 \/ 2 組14 \/ 20 /);
  assert.match(me, /受風距離\s*A\s*120 cm/);
  assert.match(me, /行進速度\s*B\s*100 cm ÷ 12 秒 = 8\.3 cm\/s/);
  assert.match(me, /車體結構\s*C/);
  assert.match(me, /風扇設計\s*D/);
  assert.deepEqual(s.$$(".ct-rub td.hit").map(td => td.textContent), ["在 120 cm 處受風轉動", "8–10 cm/s", "有幾處誤差，稍微影響傳動", "運用少許理論，外觀不佳"]);
});

test("計分板學生頁：別組只看得到名次，看不到分數和等第；自己組還沒登錄時顯示等待", async () => {
  const scores = { 2: { wind: 90, dist: 90, time: 10, body: "B", fan: "D" } };
  const s = await openStudent({ room: open(scores), seat: 3 });
  assert.match(s.text(), /老師還沒登錄你們組的成績/);
  assert.equal(s.$(".ct-me"), null);
  assert.equal(s.text(".ct-others").replace(/\s+/g, " "), "Ranking其他組名次🥇 第 2 組");
  assert.doesNotMatch(s.text(".ct-others"), /14|90|cm/);
  assert.equal(s.$$(".ct-rub td.hit").length, 0, "還沒有成績，評分表不亮");
  assert.equal(s.$$(".ct-rub tbody tr").length, 5);
});

test("計分板學生頁：老師登錄後，學生下一次輪詢就看到自己的成績", async () => {
  const room = open();
  const s = await openStudent({ room, seat: 4 }); // 4 號在第 2 組
  const t = await openTeacher({ room });
  await t.click({ text: "第 2 組" });
  await t.click({ text: "60 cm" });
  await s.tick(1500);
  assert.match(s.text(".ct-me").replace(/\s+/g, " "), /^第 2 組🥇 第 1 名 \/ 1 組3 \/ 20 /);
  assert.equal(s.rpc.of("lesson_save").length, 0, "這一頁學生不作答");
});
