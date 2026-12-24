/* 組裝闖關（js/tools/assembly.js，小組頁）：代表按「完成」一步一步往前、上一步、全部完成的句型，
   只有代表能按；投影的各組進度、第一個完成、卡住提醒；控制台的進度與摘要。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher, DEFAULT_NOW } = require("./helpers/env.cjs");

const PAGE = "e4-build";
const IDS = ["b1", "b2", "b3", "b4", "b5", "t1", "t2", "t3", "t4", "t5", "t6"]; // 11 步
/* 6 人兩組：第 1 組代表 3 號、第 2 組代表 4 號 */
const open = o => classroom({ lesson: 804, page: PAGE, seats: 6, reps: { [PAGE]: { 1: 3, 2: 4 } }, ...o });
const done = s => s.click({ text: "✓ Done 完成這一步" });
const back = s => s.click({ text: "← 上一步 Back" });
const btn = (s, op) => s.$(`[data-op="${op}"]`);
/* 做到第 k 步的小組資料；每一步的完成時間由 at(i) 決定 */
const progress = (k, at = i => DEFAULT_NOW - (k - i) * 60000) => ({ done: IDS.slice(0, k), at: Object.fromEntries(IDS.slice(0, k).map((id, i) => [id, at(i)])) });
const MIN = 60000;

test("組裝闖關：代表按「完成」前進一步，每按一次就以小組名義送出步驟和完成時間", async () => {
  const room = open();
  const s = await openStudent({ room, seat: 3 });
  assert.match(s.text(), /Step 1 \/ 11\s*Car body・Part 1/);
  assert.match(s.text(), /Holes face in\. Apply hot glue\./);
  assert.equal(btn(s, "back").disabled, true, "第一步沒有上一步");
  assert.equal(btn(s, "done").disabled, false);
  assert.equal(s.$(".as-img").getAttribute("src"), "img/energy/l4/part1-frame.webp", "有老師實拍照片就用照片");
  await s.tick(4000);
  await done(s);
  const { p_req, ...sent } = s.rpc.last("lesson_save");
  assert.deepEqual(sent, { p_code: "1234", p_device: "device-3", p_page: PAGE, p_kind: "g", p_part: null, p_value: { done: ["b1"], at: { b1: DEFAULT_NOW + 4000 } }, p_send: true, p_slot: PAGE });
  assert.equal(typeof p_req, "string");
  assert.match(s.text(), /Step 2 \/ 11\s*Car body・Part 2/);
  assert.equal(btn(s, "back").disabled, false);
  // 進度條：1 格完成、1 格進行中、9 格還沒
  assert.deepEqual(s.$$(".as-dots i").map(i => i.getAttribute("class")), ["on", "now", "", "", "", "", "", "", "", "", ""]);
  await done(s);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.done, ["b1", "b2"]);
  assert.equal(s.rpc.of("lesson_save").length, 2);
  assert.deepEqual(room.row(PAGE, "g1").sent.done, ["b1", "b2"]);
});

test("組裝闖關：「上一步」拿掉最後一步和它的時間；退到第一步就不能再退", async () => {
  const room = open();
  room.answer("g1", PAGE, progress(2));
  const s = await openStudent({ room, seat: 3 });
  assert.match(s.text(), /Step 3 \/ 11/);
  await back(s);
  assert.match(s.text(), /Step 2 \/ 11/);
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { done: ["b1"], at: { b1: DEFAULT_NOW - 2 * MIN } });
  assert.equal(s.rpc.last("lesson_save").p_send, true);
  await back(s);
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { done: [], at: {} });
  assert.match(s.text(), /Step 1 \/ 11/);
  assert.equal(btn(s, "back").disabled, true);
});

test("組裝闖關：11 步都完成後顯示句型和範例、念一句鼓勵；沒有「完成」可以再按，還能退回最後一步", async () => {
  const room = open();
  room.answer("g1", PAGE, progress(10));
  const s = await openStudent({ room, seat: 3 });
  assert.match(s.text(), /Step 11 \/ 11\s*Test/);
  assert.deepEqual(s.spoken, []);
  await done(s);
  assert.deepEqual(s.spoken, ["All steps done! Great job!"]);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.done, IDS);
  const text = s.text();
  assert.match(text, /🎉 All steps done! 全部完成/);
  assert.ok(text.includes("To make this headwind car, my first step is to ___, the second step is ___, and then ___."));
  assert.ok(text.includes("To make this headwind car, my first step is to build the car body, the second step is to install the gears, and then test the car."));
  assert.ok(text.includes("做這台逆風車，我的第一步是組裝車體，第二步是安裝齒輪，接著測試車子。"));
  assert.equal(s.$$(".as-recap li").length, 11);
  assert.equal(btn(s, "done"), null);
  assert.equal(s.$$(".as-dots i").length, 11);
  assert.ok(s.$$(".as-dots i").every(i => i.getAttribute("class") === "on"));
  const saves = s.rpc.of("lesson_save").length;
  await back(s);
  assert.match(s.text(), /Step 11 \/ 11/);
  assert.equal(s.rpc.of("lesson_save").length, saves + 1);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.done, IDS.slice(0, 10));
  assert.equal("t6" in s.rpc.last("lesson_save").p_value.at, false);
});

test("組裝闖關：不是代表的組員只能看，按鈕不能按，並寫出由誰按；代表按了之後畫面跟著換", async () => {
  const room = open();
  const rep = await openStudent({ room, seat: 3 });
  const mate = await openStudent({ room, seat: 1 });
  assert.equal(btn(mate, "done").disabled, true);
  assert.equal(btn(mate, "back").disabled, true);
  assert.match(mate.text(), /由 3 號按完成，畫面會自動跟著換。/);
  await done(rep);
  await mate.tick(1500);
  assert.match(mate.text(), /Step 2 \/ 11/);
  assert.equal(btn(mate, "back").disabled, true, "有上一步可退，但不是代表還是不能按");
  assert.equal(mate.rpc.of("lesson_save").length, 0);
  // 另一組不受影響
  const other = await openStudent({ room, seat: 4 });
  assert.match(other.text(), /Step 1 \/ 11/);
});

test("組裝闖關：老師還沒開始或已收件，代表也不能按；收件後完成畫面不再出現「上一步」", async () => {
  const closed = await openStudent({ room: open({ pageState: { open: false } }), seat: 3 });
  assert.equal(btn(closed, "done").disabled, true);
  assert.doesNotMatch(closed.text(), /按完成，畫面會自動跟著換/, "沒開放時不顯示「由誰按」");

  const room = open();
  room.answer("g1", PAGE, progress(11));
  const s = await openStudent({ room, seat: 3 });
  assert.ok(btn(s, "back"));
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  assert.match(s.text(), /All steps done!/);
  assert.equal(btn(s, "back"), null);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("組裝投影：各組做到哪一步；第一個完成看的是最後一步的時間，不是組別順序", async () => {
  const room = open({ seats: 9, reps: { [PAGE]: { 1: 3, 2: 4, 3: 7 } }, pageState: { open: true, openedAt: DEFAULT_NOW - 20 * MIN } });
  room.answer("g1", PAGE, progress(11, i => DEFAULT_NOW - 15 * MIN + i * MIN));  // 最後一步在 5 分鐘前
  room.answer("g2", PAGE, progress(11, i => DEFAULT_NOW - 18 * MIN + i * MIN));  // 最後一步在 8 分鐘前 → 比較早完成
  room.answer("g3", PAGE, progress(6, i => DEFAULT_NOW - 6 * MIN + i * MIN));    // 剛做完第 6 步
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /已完成 2 \/ 3 組/);
  const rows = screen.$$(".as-row");
  assert.deepEqual(rows.map(r => screen.text(r).replace(/\s+/g, " ")), [
    "第 1 組 ✓ 完成",
    "第 2 組 🏆 第一個完成！",
    "第 3 組 7. Transmission・裝珠子和輪胎，再把軸心穿過孔位。"
  ]);
  assert.deepEqual(rows.map(r => r.classList.contains("first")), [false, true, false]);
  // 第 3 組的格子：6 格完成、第 7 格進行中
  assert.deepEqual(rows[2].querySelectorAll(".as-track i").map(i => i.classList.contains("on") ? "on" : i.classList.contains("now") ? "now" : "-").join(" "), "on on on on on on now - - - -");
  assert.doesNotMatch(screen.text(), /黃色＝同一步超過 5 分鐘/);
});

test("組裝投影：同一步停超過 5 分鐘才標「卡幾分」；剛好 5 分鐘不算；還沒開始的組從開放時間起算", async () => {
  const room = open({ seats: 12, reps: { [PAGE]: { 1: 3, 2: 4, 3: 7, 4: 10 } }, pageState: { open: true, openedAt: DEFAULT_NOW - 12 * MIN } });
  room.answer("g1", PAGE, progress(3, i => DEFAULT_NOW - 9 * MIN + i * MIN));        // 最後一步在 7 分鐘前 → 卡 7 分
  room.answer("g2", PAGE, progress(3, i => DEFAULT_NOW - 7 * MIN + i * MIN));        // 最後一步剛好 5 分鐘前 → 不算
  room.answer("g3", PAGE, progress(3, i => DEFAULT_NOW - 7 * MIN - 30000 + i * MIN)); // 5 分 30 秒前 → 卡 5 分
  // 第 4 組一步都沒做，開放已經 12 分鐘
  const screen = await openTeacher({ room, mode: "screen" });
  const rows = screen.$$(".as-row");
  assert.deepEqual(rows.map(r => r.classList.contains("stuck")), [true, false, true, true]);
  assert.deepEqual(rows.map(r => (r.querySelector("em") || {}).textContent || ""), ["卡 7 分", "", "卡 5 分", "卡 12 分"]);
  assert.match(screen.text(), /黃色＝同一步超過 5 分鐘/);
  assert.match(screen.text(rows[0]), /4\.\s*Car body・Part 3・放入軸定位，上膠，對線黏貼。/);
});

test("組裝投影：收件後不再標卡住；做完的組也不會被當成卡住", async () => {
  const room = open({ pageState: { open: false, ended: true, openedAt: DEFAULT_NOW - 30 * MIN } });
  room.answer("g1", PAGE, progress(3, i => DEFAULT_NOW - 20 * MIN + i * MIN));
  const closed = await openTeacher({ room, mode: "screen" });
  assert.equal(closed.$$(".as-row.stuck").length, 0);

  const room2 = open({ pageState: { open: true, openedAt: DEFAULT_NOW - 30 * MIN } });
  room2.answer("g1", PAGE, progress(11, i => DEFAULT_NOW - 25 * MIN + i * MIN)); // 14 分鐘前就做完了
  const screen = await openTeacher({ room: room2, mode: "screen" });
  const rows = screen.$$(".as-row");
  assert.equal(rows[0].classList.contains("stuck"), false);
  assert.equal(rows[0].classList.contains("fin"), true);
  assert.equal(rows[1].classList.contains("stuck"), true, "第 2 組還沒開始，開放 30 分鐘了");
});

test("組裝控制台：進度面板列出各組完成幾步，全部完成的組另外標示", async () => {
  const room = open();
  room.answer("g1", PAGE, progress(11));
  room.answer("g2", PAGE, progress(4));
  const t = await openTeacher({ room });
  assert.match(t.text(), /完成組數\s*2 \/ 2/, "每按一步都算送出，所以兩組都算已交");
  await t.click(".nb-progress");
  const chips = t.$$(".as-prog span");
  assert.deepEqual(chips.map(c => t.text(c)), ["第 1 組 11/11", "第 2 組 4/11"]);
  assert.deepEqual(chips.map(c => c.classList.contains("fin")), [true, false]);
});

test("組裝：資料列的摘要寫出做到哪一步；全部完成時寫完成時間；還沒開始是空的", async () => {
  const t = await openTeacher({ room: open() });
  const sum = d => t.run(`TOOLS.assembly.summary(pageById(804, "${PAGE}"), ${JSON.stringify(d)})`);
  assert.equal(sum(progress(3)), "完成 3/11・做到：Car body・Part 3 畫定位線，用直角尺延伸。");
  // DEFAULT_NOW 是整點；最後一步（第 11 步）在 25 分完成。小時跟著電腦的時區走，這裡只比分鐘
  assert.match(sum(progress(11, i => DEFAULT_NOW + (i + 15) * MIN)), /^全部完成 11\/11（\d\d:25）$/);
  assert.equal(sum({ done: [], at: {} }), "");
  assert.equal(sum({}), "");
});
