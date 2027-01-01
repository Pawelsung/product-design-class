/* 課堂工具「齒輪實驗室」（js/tools/gearlab.js，第 3 節 e3-lab，個人頁）：
   齒輪比的化簡、速度／扭力倍數、三個任務什麼時候算完成、存草稿與送出的參數、齒數上下限、
   投影的任務完成人數、老師控制台調示範齒輪。預期的數字都是手算的（齒輪比＝被動：主動，化到最簡）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e3-lab";
const room3 = (o = {}) => classroom({ lesson: 803, page: PAGE, seats: 6, ...o });
const step = (op, w) => `[data-op="${op}"][data-w="${w}"]`;
const mode = v => `[data-op="mode"][data-v="${v}"]`;
const readout = s => ({ ratio: s.$("#gl-ratio").textContent, speed: s.$("#gl-spv").textContent, torque: s.$("#gl-tqv").textContent });
const press = async (s, op, w, times) => { for (let i = 0; i < times; i++) await s.click(step(op, w)); };
const draftsAndSends = s => s.rpc.of("lesson_save").map(a => a.p_send);

test("齒輪實驗室：一開始主動 12、被動 24，齒輪比 2:1，速度減半、扭力加倍；還沒動手不算完成任務", async () => {
  const s = await openStudent({ room: room3(), seat: 3 });
  assert.deepEqual(readout(s), { ratio: "2:1", speed: "×0.5", torque: "×2" });
  assert.match(s.$("#gl-sent").textContent, /The gear ratio is 2:1\. The driven gear turns slower, but with more torque\./);
  assert.match(s.$("#gl-sent").textContent, /齒輪比是 2:1。被動輪轉得比較慢，但扭力比較大。/);
  assert.equal(s.$$(".gl-m.done").length, 0, "被動輪本來就比較大，但要自己調過才算");
  await s.tick(2000);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("齒輪實驗室：齒輪比化到最簡，倍數四捨五入到小數兩位（7:3、1:1、2:3）", async () => {
  const s = await openStudent({ room: room3(), seat: 3 });
  await press(s, "inc", "b", 1);                       // 12 → 28：28:12 = 7:3；速度 12/28 = 0.4286；扭力 28/12 = 2.333
  assert.deepEqual(readout(s), { ratio: "7:3", speed: "×0.43", torque: "×2.33" });
  await press(s, "dec", "b", 4);                       // 12 → 12
  assert.deepEqual(readout(s), { ratio: "1:1", speed: "×1", torque: "×1" });
  assert.match(s.$("#gl-sent").textContent, /Both gears turn at the same speed\./);
  await press(s, "dec", "b", 1);                       // 12 → 8：8:12 = 2:3；速度 1.5；扭力 0.6667
  assert.deepEqual(readout(s), { ratio: "2:3", speed: "×1.5", torque: "×0.67" });
  assert.match(s.$("#gl-sent").textContent, /The driven gear turns faster\./);
  assert.equal(s.$("#gl-n-b").textContent, "8");
});

test("齒輪實驗室：齒數只能在 8 到 40 之間；到底時按鈕不能按，量表不會超出", async () => {
  const s = await openStudent({ room: room3(), seat: 3 });
  await press(s, "dec", "b", 4);                       // 被動 24 → 8
  assert.equal(s.$(step("dec", "b")).disabled, true);
  assert.equal(s.$(step("inc", "b")).disabled, false);
  await press(s, "inc", "a", 7);                       // 主動 12 → 40
  assert.equal(s.$(step("inc", "a")).disabled, true);
  assert.equal(s.$("#gl-n-a").textContent, "40");
  // 8:40 = 1:5；速度 ×5（量表滿格 100%）、扭力 ×0.2（量表最少留 4%）
  assert.deepEqual(readout(s), { ratio: "1:5", speed: "×5", torque: "×0.2" });
  assert.equal(s.$("#gl-sp").getAttribute("style"), "width:100%");
  assert.equal(s.$("#gl-tq").getAttribute("style"), "width:4%");
  // 硬按一次也不會超過上限
  await s.act("tool", null, { data: { op: "inc", w: "a" } });
  assert.equal(s.$("#gl-n-a").textContent, "40");
});

test("齒輪實驗室：完成一項存草稿，三項都完成才送出；每一項只記第一次做到時的齒數", async () => {
  const room = room3();
  const s = await openStudent({ room, seat: 3 });
  await press(s, "inc", "b", 1);                       // 12／28：被動輪比較大 → Stronger
  assert.deepEqual(s.toasts(), ["任務完成：Stronger ✓"]);
  assert.match(s.text(), /主動 12 → 被動 28/);
  assert.match(s.text(), /提示：被動輪要比主動輪小/, "還沒完成的任務留著提示");
  await s.tick(900);
  assert.deepEqual(draftsAndSends(s), [false]);
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { missions: { strong: { a: 12, b: 28 } }, ratio: "7:3" });
  assert.equal(s.rpc.last("lesson_save").p_kind, "p");

  await press(s, "inc", "b", 1);                       // 12／32：還是比較大，不會蓋掉第一次的紀錄
  await press(s, "dec", "b", 5);                       // 32 → 12：一樣大，兩個任務都不算
  assert.equal(s.$$(".gl-m.done").length, 1);
  await press(s, "dec", "b", 1);                       // 12／8：被動輪比較小 → Faster
  assert.equal(s.$$(".gl-m.done").length, 2);
  assert.doesNotMatch(s.text(), /三個任務都完成了/);

  s.rpc.clear();
  await s.click(mode("crown"));                        // 切到冠齒輪 → Change direction
  assert.equal(s.toasts().at(-1), "三個任務都完成了！Mission complete!");
  assert.match(s.text(), /三個任務都完成了！Mission complete! 可以繼續玩/);
  assert.deepEqual(draftsAndSends(s), [true], "第三項完成時直接送出，不是草稿");
  const value = { missions: { strong: { a: 12, b: 28 }, fast: { a: 12, b: 8 }, turn: true }, ratio: "2:3" };
  assert.deepEqual(s.rpc.last("lesson_save").p_value, value);
  assert.deepEqual(room.row(PAGE, "p3").sent, value);
  assert.equal(s.spoken.at(-1), "The crown gear turns the motion 90 degrees.");

  // 完成後繼續玩：不會再存、再送
  s.rpc.clear();
  await s.click(mode("spur"));
  await press(s, "inc", "b", 3);
  await s.tick(2000);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("齒輪實驗室：拖滑桿時數字跟著變，放開才算任務", async () => {
  const s = await openStudent({ room: room3(), seat: 3 });
  s.$("#gl-r-a").value = "40";
  await s.fire("#gl-r-a", "input");
  assert.deepEqual(readout(s), { ratio: "3:5", speed: "×1.67", torque: "×0.6" });   // 24:40 = 3:5
  assert.equal(s.$("#gl-n-a").textContent, "40");
  assert.equal(s.$$(".gl-m.done").length, 0, "還在拖，不算");
  assert.deepEqual(s.toasts(), []);
  await s.fire("#gl-r-a", "change");
  assert.deepEqual(s.toasts(), ["任務完成：Faster ✓"]);
  assert.match(s.text(), /主動 40 → 被動 24/);
});

test("齒輪實驗室：老師結束作答後不能再調，也不會再記任務", async () => {
  const room = room3({ pageState: { open: false, ended: true } });
  const s = await openStudent({ room, seat: 3 });
  assert.equal(s.$$('[data-op="inc"], [data-op="dec"], [data-op="mode"]').length, 6);
  assert.ok(s.$$('[data-op="inc"], [data-op="dec"], [data-op="mode"]').every(b => b.disabled));
  assert.equal(s.$("#gl-r-a").disabled, true);
  await s.act("tool", "crown", { data: { op: "mode" } });
  await s.act("tool", null, { data: { op: "dec", w: "b" } });
  await s.tick(2000);
  assert.equal(s.$("#gl-n-b").textContent, "24");
  assert.equal(s.$$(".gl-m.done").length, 0);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("齒輪實驗室：投影顯示示範齒輪的齒輪比，各任務完成人數包含還沒送出的，三項都完成只算已送出的", async () => {
  const room = room3({ pageState: { open: true, demo: { a: 40, b: 8, mode: "spur" } } });
  const all = { fast: { a: 24, b: 8 }, strong: { a: 8, b: 24 }, turn: true };
  room.answer("p1", PAGE, { missions: all, ratio: "3:1" });
  room.answer("p2", PAGE, { missions: { fast: { a: 24, b: 12 } }, ratio: "1:2" }, { sent: false });
  room.answer("p4", PAGE, { missions: { fast: { a: 40, b: 8 }, turn: true }, ratio: "1:5" }, { sent: false });
  const screen = await openTeacher({ room, mode: "screen" });
  assert.equal(screen.$(".gl-sc-ratio b").textContent, "1:5");
  assert.deepEqual(screen.$$(".gl-sc-meter > b").map(b => b.textContent), ["×5", "×0.2"]);
  assert.match(screen.text(), /The gear ratio is 1:5\. The driven gear turns faster\./);
  assert.match(screen.text(), /全班任務完成人數（共 6 人）/);
  assert.deepEqual(screen.$$(".gl-sc-m b").map(b => b.textContent), ["3", "1", "2", "1"]);   // 快、力、轉向、三項都完成
});

test("齒輪實驗室：老師還沒調過時，投影用 12 對 36（3:1）；還沒有人作答都是 0", async () => {
  const screen = await openTeacher({ room: room3(), mode: "screen" });
  assert.equal(screen.$(".gl-sc-ratio b").textContent, "3:1");
  assert.deepEqual(screen.$$(".gl-sc-meter > b").map(b => b.textContent), ["×0.33", "×3"]);
  assert.deepEqual(screen.$$(".gl-sc-m b").map(b => b.textContent), ["0", "0", "0", "0"]);
});

test("齒輪實驗室：控制台調示範齒輪會寫進課堂狀態；到 40 不能再加；調齒數會從冠齒輪切回平齒輪", async () => {
  const room = room3();
  const t = await openTeacher({ room });
  const demo = () => JSON.parse(JSON.stringify(room.session.state.pages[PAGE].demo));
  assert.match(t.text(), /投影示範齒輪\s*齒輪比 3:1/);
  await t.click('[data-op="d-b"][data-v="4"]');
  assert.deepEqual(demo(), { a: 12, b: 40, mode: "spur" });
  assert.match(t.text(), /齒輪比 10:3/);
  assert.equal(t.$('[data-op="d-b"][data-v="4"]').disabled, true);
  await t.click('[data-op="d-mode"][data-v="crown"]');
  assert.deepEqual(demo(), { a: 12, b: 40, mode: "crown" });
  await t.click('[data-op="d-a"][data-v="-4"]');
  assert.deepEqual(demo(), { a: 8, b: 40, mode: "spur" });
  assert.equal(t.$('[data-op="d-a"][data-v="-4"]').disabled, true, "8 齒是下限");
  assert.match(t.text(), /齒輪比 5:1/);
  assert.equal(room.session.state.pages[PAGE].open, true, "調示範齒輪不會動到作答狀態");
});

test("齒輪實驗室：匯出用的摘要", async () => {
  const s = await openStudent({ room: room3(), seat: 3 });
  const sum = d => s.run(`TOOLS.gearlab.summary(pageById(803, "e3-lab"), ${JSON.stringify(d)})`);
  assert.equal(sum({ missions: { fast: { a: 12, b: 8 }, strong: { a: 12, b: 28 } }, ratio: "2:3" }), "任務 2/3・快：主動 12→被動 8・力：主動 12→被動 28・最後齒輪比 2:3");
  assert.equal(sum({ missions: { turn: true } }), "任務 1/3・轉向 ✓");
  assert.equal(sum({}), "任務 0/3");
});
