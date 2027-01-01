/* 課堂工具「扇葉設計師」（js/tools/fandesign.js，第 5 節 e5-fan，小組頁）：
   扭力／轉速量表的數字、什麼時候才能送出、送出的參數、不是代表與收件後不能改、投影各組的卡片。
   量表的預期值都是照檔頭的係數表手算的（扭力 = 100 × 四個係數相乘，轉速 = 300 × 四個係數相乘）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e5-fan";
const REPS = { [PAGE]: { 1: 1, 2: 4 } };   // 第 1 組代表 1 號、第 2 組代表 4 號
const room5 = (o = {}) => classroom({ lesson: 805, page: PAGE, seats: 6, reps: REPS, ...o });
const opt = (k, v) => `[data-op="opt"][data-k="${k}"][data-v="${v}"]`;
const tab = i => `.fd-tabs [data-op="tab"][data-v="${i}"]`;
const bars = s => ({ t: +s.$('[data-bar="t"]').dataset.w, r: +s.$('[data-bar="r"]').dataset.w });

/* 四個因素各在自己的分頁：切過去再點 */
async function pick(s, design) {
  const order = ["shape", "number", "pitch", "length"];
  for (const k of Object.keys(design)) { await s.click(tab(order.indexOf(k))); await s.click(opt(k, design[k])); }
}

test("扇葉設計：什麼都還沒選時，量表用中間值（中、4 片、15 度、4.5 公分）計算", async () => {
  const s = await openStudent({ room: room5(), seat: 1 });
  // 扭力 = 100 × 0.85 × 0.8 × 0.85 × 0.85 = 49.13 → 49（35–64 是「中」）；轉速 = 300 × 0.85 × 0.9 × 1 × 0.88 = 201.96 → 202
  assert.match(s.text(), /扭力（推力）Medium・中/);
  assert.match(s.text(), /≈ 202 RPM/);
  assert.deepEqual(bars(s), { t: 49, r: 67 });
  assert.match(s.text(), /形狀 ？數量 ？迎角 ？長度 ？/);
  assert.equal(s.rpc.of("lesson_save").length, 0, "只是打開，不會存任何東西");
});

test("扇葉設計：每選一個因素，扭力與轉速照係數表改變（最大、最小、0 度幾乎不轉）", async () => {
  const s = await openStudent({ room: room5(), seat: 1 });
  // 寬、8 片、30 度、6 公分：扭力係數全是 1 → 100；轉速 = 300 × 0.7 × 0.6 × 0.85 × 0.72 = 77.1 → 77
  await pick(s, { shape: "wide", number: 8, pitch: 30, length: 6 });
  assert.match(s.text(), /High・大/);
  assert.match(s.text(), /≈ 77 RPM/);
  assert.deepEqual(bars(s), { t: 100, r: 26 });
  assert.match(s.text(), /形狀 寬數量 8 片迎角 30 度長度 6 公分/);
  // 窄、2 片、15 度、3 公分：轉速係數全是 1 → 300；扭力 = 100 × 0.7 × 0.6 × 0.85 × 0.65 = 23.2 → 23（低於 35 是「小」）
  await pick(s, { shape: "narrow", number: 2, pitch: 15, length: 3 });
  assert.match(s.text(), /Low・小/);
  assert.match(s.text(), /≈ 300 RPM/);
  assert.deepEqual(bars(s), { t: 23, r: 100 });
  // 中、4 片、0 度、4.5 公分：扭力 = 100 × 0.85 × 0.8 × 0.05 × 0.85 = 2.9 → 3；轉速 = 300 × 0.85 × 0.9 × 0.03 × 0.88 = 6.06 → 6
  await pick(s, { shape: "medium", number: 4, pitch: 0, length: 4.5 });
  assert.match(s.text(), /≈ 6 RPM/);
  assert.deepEqual(bars(s), { t: 3, r: 2 });
  // 60 度失速：扭力 = 100 × 0.85 × 0.8 × 0.4 × 0.85 = 23.1 → 23；轉速 = 300 × 0.85 × 0.9 × 0.25 × 0.88 = 50.5 → 50
  await pick(s, { pitch: 60 });
  assert.match(s.text(), /≈ 50 RPM/);
  assert.deepEqual(bars(s), { t: 23, r: 17 });
});

test("扇葉設計：迎角選 0 度也算選了；長度 4.5 存成數字不是字串", async () => {
  const s = await openStudent({ room: room5(), seat: 1 });
  await pick(s, { pitch: 0, length: 4.5 });
  assert.match(s.text(), /迎角 0 度長度 4\.5 公分/, "0 度是有選，不是沒選");
  assert.equal(s.$(tab(2)).querySelector(".no").textContent, "✓");
  assert.equal(s.$(tab(0)).querySelector(".no").textContent, "1", "形狀還沒選，維持編號");
  await s.click(tab(4));
  assert.match(s.text(), /還差：形狀、數量、材料、預測距離、預測速度/);
  await s.tick(900);
  const draft = s.rpc.last("lesson_save");
  assert.deepEqual(draft.p_value, { pitch: 0, length: 4.5 });
  assert.equal(draft.p_send, false, "還沒按送出，只存草稿");
  assert.equal(draft.p_kind, "g");
  assert.equal(draft.p_slot, PAGE);
});

test("扇葉設計：七項都填了才能送出；預測速度填 0 不算；送出的資料逐欄正確", async () => {
  const room = room5();
  const s = await openStudent({ room, seat: 1 });
  await pick(s, { shape: "wide", number: 6, pitch: 15, length: 4.5 });
  await s.click(tab(4));
  const send = () => s.$('[data-op="send"]');
  assert.equal(send().disabled, true);
  assert.match(s.text(), /還差：材料、預測距離、預測速度/);
  await s.click('[data-op="mat"][data-v="PP board"]');
  assert.equal(s.$("#fd-mat").value, "PP board");
  await s.click('[data-op="dist"][data-v="90"]');
  assert.match(s.text(), /還差：預測速度/);
  await s.type("#fd-spd", "0");
  await s.click(tab(4));   // 打字時畫面不重畫，切一下分頁才看得到新的狀態
  assert.equal(send().disabled, true, "速度 0 公分／秒不是有效的預測");
  await s.type("#fd-spd", "7.5");
  await s.click(tab(4));   // 打字時畫面不重畫，切一下分頁才看得到新的狀態
  assert.equal(send().disabled, false);
  assert.doesNotMatch(s.text(), /還差/);
  s.rpc.clear();
  await s.click({ text: "Send design送出設計" });
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "g");
  assert.equal(saved.p_page, PAGE);
  assert.deepEqual(saved.p_value, { shape: "wide", number: 6, pitch: 15, length: 4.5, material: "PP board", predictDist: 90, predictSpeed: 7.5 });
  assert.deepEqual(room.row(PAGE, "g1").sent, saved.p_value);
  assert.match(s.text(), /已送出/);
  assert.match(s.text(), /材料 PP board預測 90 cm・7\.5 cm\/s/);
  // 再送一次：仍然送同一份，不會壞
  await s.click({ text: "Send design送出設計" });
  assert.equal(s.rpc.of("lesson_save").filter(a => a.p_send).length, 2);
  assert.deepEqual(s.rpc.last("lesson_save").p_value, saved.p_value);
});

test("扇葉設計：材料最多 30 個字；打在輸入框的字，按別的按鈕時不會不見", async () => {
  const s = await openStudent({ room: room5(), seat: 1 });
  await s.click(tab(4));
  await s.type("#fd-mat", "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十多的字");
  await s.type("#fd-spd", "9");
  await s.click('[data-op="dist"][data-v="120"]');
  await s.tick(900);
  const v = s.rpc.last("lesson_save").p_value;
  assert.equal(v.material, "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十");
  assert.equal(v.predictSpeed, 9);
  assert.equal(v.predictDist, 120);
  // 把速度清掉 → 存成 null（不是 0），畫面顯示問號
  await s.type("#fd-spd", "");
  await s.click(tab(4));   // 打字時畫面不重畫，切一下分頁才看得到新的狀態
  assert.match(s.text(), /預測 120 cm・\? cm\/s/);
  await s.tick(900);
  assert.equal(s.rpc.last("lesson_save").p_value.predictSpeed, null);
});

test("扇葉設計：材料只打字、沒按任何按鈕，自動存的草稿也只留前 30 個字", async () => {
  const s = await openStudent({ room: room5(), seat: 1 });
  await s.click(tab(4));
  const thirty = "一二三四五六七八九十".repeat(3);
  await s.type("#fd-mat", thirty + "多的五個字");
  await s.tick(900);
  const draft = s.rpc.last("lesson_save");
  assert.equal(draft.p_send, false);
  assert.equal(draft.p_value.material, thirty);
  assert.equal(draft.p_value.material.length, 30);
  // 剛好 30 個字不會被切掉
  await s.type("#fd-mat", thirty);
  await s.tick(900);
  assert.equal(s.rpc.last("lesson_save").p_value.material, thirty);
});

test("扇葉設計：不是代表只能看，選項和送出都不能按；分頁還是可以切", async () => {
  const room = room5();
  room.answer("g1", PAGE, { shape: "narrow", number: 2, pitch: 30, length: 3, material: "紙卡", predictDist: 60, predictSpeed: 8 }, { sent: false });
  const s = await openStudent({ room, seat: 2 });
  assert.match(s.text(), /形狀 窄數量 2 片迎角 30 度長度 3 公分/, "看得到代表目前選的");
  assert.equal(s.$$('[data-op="opt"]').length, 3);
  assert.ok(s.$$('[data-op="opt"]').every(b => b.disabled));
  await s.click(tab(4));
  assert.equal(s.$('[data-op="send"]').disabled, true, "資料都齊了，但不是代表不能送");
  assert.equal(s.$("#fd-mat").disabled, true);
  assert.doesNotMatch(s.text(), /還差/);
  await s.tick(2000);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("扇葉設計：老師結束作答後，代表也不能再改、不能再送", async () => {
  const room = room5();
  const s = await openStudent({ room, seat: 1 });
  await pick(s, { shape: "wide" });
  await s.tick(900);
  s.rpc.clear();
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  assert.equal(s.$$('[data-op="opt"]').length, 3);
  assert.ok(s.$$('[data-op="opt"]').every(b => b.disabled));
  await s.act("tool", "narrow", { data: { op: "opt", k: "shape" } });   // 硬送一個點擊事件
  await s.tick(1500);
  assert.equal(s.rpc.of("lesson_save").length, 0, "收件後的點擊不會存檔");
  assert.match(s.text(), /形狀 寬/);
  await s.click(tab(4));
  assert.equal(s.$('[data-op="send"]').disabled, true);
});

test("扇葉設計：投影分出已送出、設計中、還沒開始，並顯示各組的參數與預測", async () => {
  const room = room5({ seats: 9 });
  room.answer("g1", PAGE, { shape: "wide", number: 8, pitch: 30, length: 6, material: "PP board", predictDist: 90, predictSpeed: 8 });
  room.answer("g2", PAGE, { pitch: 0 }, { sent: false });
  const screen = await openTeacher({ room, mode: "screen" });
  const text = screen.text();
  assert.match(text, /已送出 1 \/ 3 組/);
  assert.match(text, /第 1 組 已送出/);
  assert.match(text, /形狀寬數量8 片迎角30 度長度6 公分/);
  assert.match(text, /材料 PP board\s+預測 90 cm・8 cm\/s/);
  assert.match(text, /第 2 組 設計中/, "只選了 0 度也算開始設計");
  assert.match(text, /形狀？數量？迎角0 度長度？/);
  assert.match(text, /預測 ？・？/);
  assert.match(text, /第 3 組 還沒開始\s*等待設計…/);
  const cards = screen.$$(".fd-card");
  assert.equal(cards.length, 3);
  assert.ok(cards[0].classList.contains("sent"));
  assert.ok(cards[2].classList.contains("empty"));
  // 第 1 組扭力 100、轉速 77 RPM（量表寬度 26%）；第 2 組扭力 3、轉速 6 RPM（2%）
  const widths = c => c.querySelectorAll(".fd-mbar b").map(b => b.getAttribute("style"));
  assert.deepEqual(widths(cards[0]), ["width:100%", "width:26%"]);
  assert.deepEqual(widths(cards[1]), ["width:3%", "width:2%"]);
});

test("扇葉設計：匯出用的摘要一行寫完；完全沒選因素就是空的", async () => {
  const s = await openStudent({ room: room5(), seat: 1 });
  const sum = d => s.run(`TOOLS.fandesign.summary(pageById(805, "e5-fan"), ${JSON.stringify(d)})`);
  assert.equal(sum({ shape: "wide", number: 8, pitch: 0, length: 4.5, material: "PP board", predictDist: 90, predictSpeed: 8 }), "寬・8 片・0 度・4.5 公分｜材料 PP board｜預測 90 cm、8 cm/s");
  assert.equal(sum({ pitch: 60 }), "？・？・60 度・？｜材料 ?｜預測 ? cm、? cm/s");
  assert.equal(sum({ material: "PP board" }), "");
  assert.equal(sum(null), "");
});
