/* 課堂工具「家電能量轉換」（js/tools/household.js，第 2 節 e2-house，個人頁）：
   選輸入、選輸出的對錯判定與提示、組出來的句子、一次就對（ok）與選錯次數（tries）、
   存草稿與送出的參數、投影的一次就對比率與「最多人選錯」、控制台放大一台與切換活動說明。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e2-house";
const room2 = (o = {}) => classroom({ lesson: 802, page: PAGE, seats: 6, ...o });
const pickIn = (s, v) => s.click(`[data-op="in"][data-v="${v}"]`);
const pickOut = (s, v) => s.click(`[data-op="out"][data-v="${v}"]`);
const next = s => s.click('.btn.primary[data-op="go"]');
const sends = s => s.rpc.of("lesson_save").map(a => a.p_send);
/* 六台家電的正確答案（照教材；順序就是學生看到的順序） */
const KEY = [["dryer", "Electricity", "heat and motion"], ["fan", "Electricity", "motion"], ["rice", "Electricity", "heat"],
  ["fridge", "Electricity", "motion and cooling"], ["flash", "Chemical energy", "light"], ["stove", "Chemical energy", "heat"]];
const right = { input: "Electricity", ok: true, tries: 0 };

test("家電能量轉換：選錯給提示、可以重選；選對組成句子並念出來，記下選錯幾次", async () => {
  const s = await openStudent({ room: room2(), seat: 2 });
  assert.match(s.text(), /Hair dryer吹風機/);
  assert.match(s.text(), /① 輸入的能量是什麼？/);
  assert.match(s.text(), /0 \/ 6/);
  await pickIn(s, "Chemical energy");
  assert.match(s.text(), /再想想：吹風機要插電才能用喔！/);
  assert.ok(s.$('[data-op="in"][data-v="Chemical energy"]').classList.contains("bad"));
  assert.match(s.text(), /① 輸入的能量是什麼？/, "選錯還停在第一步");
  await pickIn(s, "Electricity");
  assert.doesNotMatch(s.text(), /再想想/);
  assert.match(s.text(), /② 轉換成什麼？/);
  assert.equal(s.$$('[data-op="out"]').length, 3);
  await pickOut(s, "light");
  assert.match(s.text(), /再想想：吹風機用的時候，主要不是產生「光」。/);
  assert.equal(s.spoken.length, 0, "選錯不念句子");
  await pickOut(s, "heat and motion");
  assert.match(s.text(), /A hair dryer converts electricity into heat and motion\./);
  assert.match(s.text(), /吹風機把電力轉換成熱與動能。/);
  assert.deepEqual([...s.spoken], ["A hair dryer converts electricity into heat and motion."]);
  assert.match(s.text(), /1 \/ 6/);
  await s.tick(900);
  assert.deepEqual(sends(s), [false], "還沒做完六台，只存草稿");
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { answers: { dryer: { input: "Electricity", output: "heat and motion", ok: false, tries: 2 } } });
});

test("家電能量轉換：母音開頭用 an；括號裡的字不進句子；不用插電的家電提示不一樣", async () => {
  const s = await openStudent({ room: room2(), seat: 2 });
  await s.click('.hh-strip [data-op="go"][data-i="1"]');           // 電風扇
  await pickIn(s, "Electricity");
  await pickOut(s, "motion");
  assert.match(s.text(), /An electric fan converts electricity into motion\./);
  await s.click('.hh-strip [data-op="go"][data-i="4"]');           // 手電筒（電池）
  assert.match(s.text(), /Flashlight \(battery\)手電筒（電池）/);
  await pickIn(s, "Electricity");
  assert.match(s.text(), /再想想：手電筒不用插電，它用的是電池或燃料裡儲存的能量。/);
  await pickIn(s, "Chemical energy");
  await pickOut(s, "light");
  assert.match(s.text(), /A flashlight converts chemical energy into light\./);
  assert.match(s.text(), /手電筒把化學能轉換成光。/);
  assert.equal(s.spoken.at(-1), "A flashlight converts chemical energy into light.");
  await s.tick(900);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.answers, {
    fan: { input: "Electricity", output: "motion", ok: true, tries: 0 },
    flash: { input: "Chemical energy", output: "light", ok: false, tries: 1 }
  });
});

test("家電能量轉換：六台都完成自動送出一次；送出的資料逐台正確", async () => {
  const room = room2();
  const s = await openStudent({ room, seat: 2 });
  for (const [id, input, output] of KEY) {
    if (id === "fridge") await pickIn(s, "Chemical energy");           // 冰箱先選錯一次輸入
    await pickIn(s, input);
    if (id === "fridge") { await pickOut(s, "heat"); await pickOut(s, "light"); }   // 再選錯兩次輸出
    await pickOut(s, output);
    if (id !== "stove") await next(s);
  }
  assert.match(s.text(), /6 \/ 6/);
  assert.match(s.text(), /6 台都完成了！/);
  assert.deepEqual(sends(s).filter(Boolean), [true], "只送出一次");
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "p");
  assert.equal(saved.p_page, PAGE);
  assert.deepEqual(saved.p_value, { answers: {
    dryer: { ...right, output: "heat and motion" }, fan: { ...right, output: "motion" }, rice: { ...right, output: "heat" },
    fridge: { input: "Electricity", output: "motion and cooling", ok: false, tries: 3 },
    flash: { input: "Chemical energy", output: "light", ok: true, tries: 0 }, stove: { input: "Chemical energy", output: "heat", ok: true, tries: 0 }
  } });
  assert.deepEqual(room.row(PAGE, "p2").sent, saved.p_value);
  assert.equal(s.spoken.length, 6);
  assert.equal(s.$('.btn.primary[data-op="go"]'), null, "都做完了，沒有「下一台」");
  // 回頭看做過的那一台：直接看到句子，不能重選，也不會再送
  s.rpc.clear();
  await s.click('.hh-strip [data-op="go"][data-i="3"]');
  assert.match(s.text(), /A refrigerator converts electricity into motion and cooling\./);
  assert.equal(s.$$('[data-op="in"], [data-op="out"]').length, 0);
  await s.tick(2000);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("家電能量轉換：「下一台」跳到還沒做的那一台，後面都做完了就繞回前面", async () => {
  const room = room2();
  room.answer("p2", PAGE, { answers: { fan: { ...right, output: "motion" }, rice: { ...right, output: "heat" } } }, { sent: false });
  const s = await openStudent({ room, seat: 2 });
  assert.match(s.text(), /2 \/ 6/);
  await pickIn(s, "Electricity");
  await pickOut(s, "heat and motion");               // 做完吹風機 → 下一台跳過電風扇、電鍋
  await next(s);
  assert.match(s.text(), /Refrigerator冰箱/);
  await s.click('.hh-strip [data-op="go"][data-i="5"]');
  await pickIn(s, "Chemical energy");
  await pickOut(s, "heat");                           // 做完最後一台瓦斯爐 → 繞回冰箱
  await next(s);
  assert.match(s.text(), /Refrigerator冰箱/);
});

test("家電能量轉換：老師結束作答後選項都不能按；活動說明在做完第一台後收進摺疊", async () => {
  const room = room2();
  const s = await openStudent({ room, seat: 2 });
  assert.ok(s.$(".hh-rules"), "還沒做任何一台：說明直接放在最上面");
  assert.equal(s.$(".hh-rules-d"), null);
  await pickIn(s, "Electricity");
  await pickOut(s, "heat and motion");
  assert.ok(s.$("details.hh-rules-d"), "做完一台後收起來");
  await next(s);
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  assert.equal(s.$$('[data-op="in"]').length, 2);
  assert.ok(s.$$('[data-op="in"]').every(b => b.disabled));
});

test("家電能量轉換：收件後畫面還沒鎖住就點到選項——不算，不記錯、不進下一步、不存", async () => {
  const room = room2();
  const s = await openStudent({ room, seat: 2 });
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  // 模擬「狀態已經收件、畫面上的按鈕還是亮的」那一瞬間
  const enable = () => s.$$('[data-op="in"]').forEach(b => { b.disabled = false; });
  enable();
  await pickIn(s, "Chemical energy");                 // 吹風機的錯答案
  assert.equal(s.$(".hh-msg"), null, "沒有出現「再想想」");
  enable();
  await pickIn(s, "Electricity");                     // 對的答案
  assert.equal(s.$$('[data-op="out"]').length, 0, "沒有進到第二步");
  await s.tick(900);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("家電能量轉換：投影算一次就對的比率，標出比率最低的一台；全對的不標", async () => {
  const room = room2();
  const a = (ok, output = "x") => ({ input: "Electricity", output, ok, tries: ok ? 0 : 1 });
  const full = okFridge => ({ answers: { dryer: a(true), fan: a(true), rice: a(true), fridge: a(okFridge), flash: a(true), stove: a(true) } });
  room.answer("p1", PAGE, full(false));                                        // 六台都做完並送出
  room.answer("p2", PAGE, full(true));
  room.answer("p3", PAGE, { answers: { dryer: a(false), fridge: a(false) } }, { sent: false });   // 做到一半（草稿也算進比率）
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /全部完成 2 \/ 6 人/);
  const tiles = screen.$$(".hh-tile").map(t => ({ id: t.dataset.id, pct: t.querySelector(".pct").textContent, n: t.querySelector(".n").textContent, worst: t.classList.contains("worst") }));
  assert.deepEqual(tiles, [
    { id: "dryer", pct: "67%", n: "3 人作答", worst: false },                  // 3 人裡 2 人一次就對
    { id: "fan", pct: "100%", n: "2 人作答", worst: false },
    { id: "rice", pct: "100%", n: "2 人作答", worst: false },
    { id: "fridge", pct: "33%", n: "3 人作答", worst: true },                  // 3 人裡只有 1 人一次就對
    { id: "flash", pct: "100%", n: "2 人作答", worst: false },
    { id: "stove", pct: "100%", n: "2 人作答", worst: false }
  ]);
  assert.equal(screen.$$(".hh-badge").length, 1);
  assert.equal(screen.$(".hh-tile.worst .bi .zh").textContent, "冰箱");
});

test("家電能量轉換：投影在沒有人作答時先放活動說明；全班都一次就對時沒有「最多人選錯」", async () => {
  const room = room2();
  const empty = await openTeacher({ room, mode: "screen" });
  assert.ok(empty.$(".hh-rules.big"));
  assert.equal(empty.$$(".hh-tile").length, 0);
  assert.match(empty.text(), /全部完成 0 \/ 6 人/);

  room.answer("p1", PAGE, { answers: { dryer: { input: "Electricity", output: "heat and motion", ok: true, tries: 0 } } }, { sent: false });
  const screen = await openTeacher({ room, mode: "screen" });
  assert.equal(screen.$(".hh-rules.big"), null, "有人開始作答就自動換成統計");
  assert.equal(screen.$$(".hh-tile").length, 6);
  assert.equal(screen.$$(".hh-tile.worst").length, 0);
  assert.deepEqual(screen.$$(".hh-tile .pct").map(e => e.textContent), ["100%", "—", "—", "—", "—", "—"]);
  assert.match(screen.text(), /全部完成 0 \/ 6 人/, "只做一台、還沒送出，不算完成");

  // 老師指定要看活動說明：就算有人作答也顯示說明
  room.patch(st => { st.pages[PAGE].rules = true; });
  const forced = await openTeacher({ room, mode: "screen" });
  assert.ok(forced.$(".hh-rules.big"));
  assert.equal(forced.$$(".hh-tile").length, 0);
});

test("家電能量轉換：控制台放大一台，投影換成大字句子與全班比率；再按一次收回", async () => {
  const room = room2();
  const a = ok => ({ input: "Electricity", output: "motion and cooling", ok, tries: ok ? 0 : 2 });
  room.answer("p1", PAGE, { answers: { fridge: a(true) } }, { sent: false });
  room.answer("p2", PAGE, { answers: { fridge: a(false) } }, { sent: false });
  room.answer("p3", PAGE, { answers: { fridge: a(false) } }, { sent: false });
  const t = await openTeacher({ room });
  const st = () => room.session.state.pages[PAGE];
  await t.click('.pillset [data-op="focus"][data-id="fridge"]');
  assert.equal(st().focus, "fridge");
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.$(".hh-f-sen .en").textContent, /^A refrigerator converts electricity into motion and cooling\.$/);
  assert.equal(screen.$(".hh-f-sen").dataset.text, "A refrigerator converts electricity into motion and cooling.");
  assert.match(screen.text(), /冰箱把電力轉換成動能與冷卻。/);
  assert.match(screen.text(), /全班一次就對 33%/);
  assert.equal(t.$('.pillset [data-op="focus"][data-id="fridge"]').getAttribute("aria-pressed"), "true");
  await t.click('.pillset [data-op="focus"][data-id="fridge"]');
  assert.equal(st().focus, null, "同一台再按一次就收回");
  // 放大著的時候切到「活動說明」：放大取消，投影顯示說明
  await t.click('.pillset [data-op="focus"][data-id="dryer"]');
  await t.click('[data-op="rules"][data-v="1"]');
  assert.equal(st().focus, null);
  assert.equal(st().rules, true);
  await t.tick(700);                                  // 底部固定列會擋掉 0.65 秒內的連按
  await t.click('[data-op="rules"][data-v="0"]');
  assert.equal(st().rules, false);
  assert.equal(st().open, true, "切換投影不會動到作答狀態");
});

test("家電能量轉換：匯出用的摘要列出選錯過的家電", async () => {
  const s = await openStudent({ room: room2(), seat: 2 });
  const sum = d => s.run(`TOOLS.household.summary(pageById(802, "e2-house"), ${JSON.stringify(d)})`);
  const a = ok => ({ input: "x", output: "y", ok, tries: ok ? 0 : 1 });
  assert.equal(sum({ answers: { dryer: a(false), fan: a(true), flash: a(false) } }), "完成 3/6・一次就對 1・選錯過：吹風機、手電筒");
  assert.equal(sum({ answers: { rice: a(true) } }), "完成 1/6・一次就對 1");
  assert.equal(sum({ answers: {} }), "");
  assert.equal(sum({}), "");
});
