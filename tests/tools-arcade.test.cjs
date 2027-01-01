/* 能量接力（js/tools/arcade.js）：單人（8 題、60 秒、3 條命）的計分與最佳成績，
   對戰（老師選兩個座號、兩台平板同一組題目、答錯鎖 2 秒、投影賽跑與獲勝判定），投影的各組平均與個人前五名。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher, DEFAULT_NOW } = require("./helpers/env.cjs");

const PAGE = "e3-arcade";
const open = o => classroom({ lesson: 803, page: PAGE, seats: 6, ...o });
/* 一開課就在對戰中（10 秒前開始）的課堂 */
const duelRoom = (duel = {}, o = {}) => open({ pageState: { open: true, duel: { a: 1, b: 4, start: DEFAULT_NOW - 10000, n: 8, id: "d1", ...duel } }, ...o });

/* 從畫面讀現在這一題（左邊的初級能源）和問到哪一步，再到教材裡查正確答案 */
function question(s) {
  const src = s.$(".arc-chain .arc-node.src .en").textContent;
  const item = s.run(`JSON.parse(JSON.stringify(pageById(803, "${PAGE}").items))`).find(x => x.src.en === src);
  const stage = s.text(".arc-q").includes("①") ? "conv" : "out";
  const options = s.$$('[data-op="ans"]').map(b => b.querySelector(".en").textContent);
  return { src, item, stage, options, right: item[stage].en };
}
async function answer(s, right = true) {
  const q = question(s);
  await s.click(s.$$('[data-op="ans"]').find(b => (b.querySelector(".en").textContent === q.right) === right));
}
/* 接好一條鏈（兩步都答對） */
async function chain(s) { await answer(s); await answer(s); }
const lastSend = s => s.rpc.of("lesson_save").filter(a => a.p_send).at(-1);

/* ---------- 單人 ---------- */

test("能量接力：8 題全部接對是 8 / 8，送出最佳成績與用時；每一題都是 3 個不重複的選項，含正確答案", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  assert.match(s.text(), /60 秒・3 條命・每局 8 題。答錯扣一條命。/);
  assert.match(s.text(), /A solar panel converts sunlight into electricity\./);
  await s.click({ text: "開始 Start" });
  assert.match(s.text(".arc-top"), /❤️❤️❤️\s*⏱ 60 s\s*0 \/ 8/);
  await s.tick(5000);
  for (let i = 0; i < 8; i++) {
    for (const stage of ["conv", "out"]) {
      const q = question(s);
      assert.equal(q.stage, stage, "先選轉換裝置，再選次級能源");
      assert.equal(q.options.length, 3);
      assert.equal(new Set(q.options).size, 3, `選項不能重複：${q.options}`);
      assert.ok(q.options.includes(q.right), "選項裡一定有正確答案");
      // 次級能源去掉重複後只有電、汽油、酒精三種，所以三個選項一定就是這三個
      if (stage === "out") assert.deepEqual(q.options.slice().sort(), ["Alcohol", "Electricity", "Gasoline"]);
      await answer(s);
    }
  }
  assert.match(s.text(), /All done! 全部接完\s*8 \/ 8/);
  assert.match(s.text(), /用時 5\.0 秒・一次就對 8 題/);
  assert.equal(s.$$(".arc-trail .arc-mini").length, 8);
  assert.equal(s.spoken.length, 8, "每接好一條念一句");
  const save = lastSend(s);
  assert.equal(save.p_part, null);
  assert.equal(save.p_kind, "p");
  assert.deepEqual(save.p_value, { tries: 1, best: { score: 8, ms: 5000 } });
  assert.match(s.text(), /最佳成績 Best：8 \/ 8（5\.0 秒）・玩了 1 次/);
});

test("能量接力：答對時念的句子——一般用 A／An…converts，發酵那一題用 Fermentation turns…", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  for (let i = 0; i < 8; i++) await chain(s);
  const said = s.spoken.slice().sort();
  assert.ok(said.includes("A wind turbine converts wind into electricity."));
  assert.ok(said.includes("An oil refinery converts crude oil into gasoline."), "母音開頭用 An");
  assert.ok(said.includes("Fermentation turns sugarcane into alcohol."));
  assert.ok(said.includes("A power plant converts coal into electricity."));
});

test("能量接力：答錯扣一條命、留在同一題、這題不算「一次就對」，但接好還是得分", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  const before = question(s);
  await answer(s, false);
  assert.match(s.text(".arc-top"), /❤️❤️🤍/);
  assert.match(s.text(), /不對，再想想！Try again（-1 ❤️）/);
  assert.equal(question(s).src, before.src, "答錯還在同一題");
  assert.equal(question(s).stage, "conv");
  await answer(s);
  await answer(s, false); // 第二步也錯一次：再扣一條
  assert.match(s.text(".arc-top"), /❤️🤍🤍\s*⏱ \d+ s\s*0 \/ 8/);
  assert.equal(question(s).stage, "out", "第二步答錯不會退回第一步");
  await answer(s);
  assert.match(s.text(".arc-top"), /1 \/ 8/);
  for (let i = 0; i < 7; i++) await chain(s);
  assert.match(s.text(), /All done! 全部接完\s*8 \/ 8/);
  assert.match(s.text(), /一次就對 7 題/);
  assert.equal(lastSend(s).p_value.best.score, 8, "分數是接好的鏈數，不是一次就對的題數");
});

test("能量接力：三條命用完就結束，成績照送（0 分也送）；結束後不能再作答", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  await chain(s);
  await s.tick(8000);
  await answer(s, false);
  await answer(s, false);
  assert.equal(s.rpc.of("lesson_save").length, 0);
  await answer(s, false);
  assert.match(s.text(), /Game over 命用完了\s*1 \/ 8/);
  assert.match(s.text(), /用時 8\.0 秒・一次就對 1 題/);
  assert.equal(s.$$('[data-op="ans"]').length, 0);
  assert.deepEqual(lastSend(s).p_value, { tries: 1, best: { score: 1, ms: 8000 } });

  const zero = await openStudent({ room: open(), seat: 2 });
  await zero.click({ text: "開始 Start" });
  for (let i = 0; i < 3; i++) await answer(zero, false);
  assert.match(zero.text(), /Game over 命用完了\s*0 \/ 8/);
  assert.deepEqual(lastSend(zero).p_value, { tries: 1, best: { score: 0, ms: 0 } });
});

test("能量接力：60 秒到了自動結束並送出；剩 10 秒內時間變紅；用時最多記 60 秒", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  await chain(s);
  await chain(s);
  await s.tick(49000);
  assert.equal(s.$("#arc-time").textContent, "⏱ 11 s");
  assert.equal(s.$("#arc-time").classList.contains("low"), false);
  await s.tick(1000);
  assert.equal(s.$("#arc-time").textContent, "⏱ 10 s");
  assert.equal(s.$("#arc-time").classList.contains("low"), true);
  assert.equal(s.rpc.of("lesson_save").length, 0);
  await s.tick(10000);
  assert.match(s.text(), /Time's up! 時間到\s*2 \/ 8/);
  assert.match(s.text(), /用時 60\.0 秒/);
  assert.deepEqual(lastSend(s).p_value, { tries: 1, best: { score: 2, ms: 60000 } });
  await s.tick(5000);
  assert.equal(s.rpc.of("lesson_save").filter(a => a.p_send).length, 1, "時間到只送一次");
});

test("能量接力：倒數的計時器慢了一拍才發現時間到，用時還是只記 60 秒，不會超過", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  // 開始後 0.1 秒答題：畫面重畫，倒數改成從這時候起每 0.25 秒看一次，所以會在第 60.1 秒才發現時間到
  await s.tick(100);
  await chain(s);
  await s.tick(59900);
  assert.equal(s.$("#arc-time").textContent, "⏱ 1 s", "第 60 秒整這一拍沒有檢查到，遊戲還沒結束");
  assert.equal(s.rpc.of("lesson_save").length, 0);
  await s.tick(100);
  assert.match(s.text(), /Time's up! 時間到\s*1 \/ 8/);
  assert.match(s.text(), /用時 60\.0 秒/);
  assert.deepEqual(lastSend(s).p_value, { tries: 1, best: { score: 1, ms: 60000 } });
});

test("能量接力：時間已經過了才按答案（計時器還沒來得及結束），這一下不算分，用時記 60 秒", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  await s.tick(100);
  await chain(s);
  await s.tick(59900);
  // 倒數下一次檢查在第 60.1 秒；讓時間走到 60.05 秒（計時器還沒跑）再按正確答案
  await s.tick(50);
  assert.equal(s.$$('[data-op="ans"]').length, 3, "畫面上還有選項可以按");
  await answer(s);
  assert.match(s.text(), /Time's up! 時間到\s*1 \/ 8/);
  assert.match(s.text(), /用時 60\.0 秒/);
  assert.deepEqual(lastSend(s).p_value, { tries: 1, best: { score: 1, ms: 60000 } });
});

test("能量接力：分數比較低不換最佳成績；同分比較快才換；每玩一次次數加一", async () => {
  const room = open();
  room.answer("p2", PAGE, { tries: 3, best: { score: 8, ms: 30000 } });
  const s = await openStudent({ room, seat: 2 });
  assert.match(s.text(), /最佳成績 Best：8 \/ 8（30\.0 秒）・玩了 3 次/);
  // 第 4 次：只接 1 條就把命用完
  await s.click({ text: "開始 Start" });
  await chain(s);
  for (let i = 0; i < 3; i++) await answer(s, false);
  assert.deepEqual(lastSend(s).p_value, { tries: 4, best: { score: 8, ms: 30000 } });
  // 第 5 次：8 條、40 秒（比較慢）
  await s.click({ text: "再玩一次 Play again" });
  await s.tick(40000);
  for (let i = 0; i < 8; i++) await chain(s);
  assert.deepEqual(lastSend(s).p_value, { tries: 5, best: { score: 8, ms: 30000 } });
  // 第 6 次：8 條、12 秒（比較快）
  await s.click({ text: "再玩一次 Play again" });
  await s.tick(12000);
  for (let i = 0; i < 8; i++) await chain(s);
  assert.deepEqual(lastSend(s).p_value, { tries: 6, best: { score: 8, ms: 12000 } });
  assert.match(s.text(), /最佳成績 Best：8 \/ 8（12\.0 秒）・玩了 6 次/);
});

test("能量接力：單人成績送出時不會把之前的對戰紀錄蓋掉", async () => {
  const room = open();
  const duel = { id: "old", done: 8, ok: 6, ms: 41000, n: 8 };
  room.answer("p2", PAGE, { duel }, { sent: false });
  const s = await openStudent({ room, seat: 2 });
  await s.click({ text: "開始 Start" });
  for (let i = 0; i < 8; i++) await chain(s);
  assert.deepEqual(lastSend(s).p_value, { tries: 1, best: { score: 8, ms: 0 }, duel });
  assert.deepEqual(room.row(PAGE, "p2").sent.duel, duel);
});

test("能量接力：老師還沒開始作答時不能開始；玩到一半被收件，選項全部不能按", async () => {
  const closed = await openStudent({ room: open({ pageState: { open: false } }), seat: 2 });
  assert.equal(closed.$('[data-op="start"]').disabled, true);
  const room = open();
  const s = await openStudent({ room, seat: 2 });
  await s.click({ text: "開始 Start" });
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  assert.deepEqual(s.$$('[data-op="ans"]').map(b => b.disabled), [true, true, true]);
});

/* ---------- 對戰：學生 ---------- */

test("對戰：兩位選手的題目順序和選項順序完全一樣；換一場對戰（不同 id）順序就不同", async () => {
  async function playAll(seat, id) {
    const s = await openStudent({ room: duelRoom({ id }), seat, random: Math.random }); // 亂數不固定也要一樣
    const log = [];
    for (let i = 0; i < 16; i++) { const q = question(s); log.push([q.src, q.stage, q.options.join("|")]); await answer(s); }
    return log;
  }
  const a = await playAll(1, "d1"), b = await playAll(4, "d1"), other = await playAll(1, "d2");
  assert.deepEqual(a, b);
  assert.equal(new Set(a.map(x => x[0])).size, 8, "8 題都不一樣");
  assert.notDeepEqual(a, other);
});

test("對戰：答錯不扣命，鎖 2 秒不能選；每接好一條存一次對戰進度（草稿）；接完記下用時", async () => {
  const room = duelRoom();
  const s = await openStudent({ room, seat: 1 });
  assert.match(s.text(), /對戰\s*1 號 vs 4 號/);
  assert.match(s.text(".arc-top"), /第 1 \/ 8 題\s*⏱ 10\.0 秒\s*一次就對 0/);
  assert.equal(s.$(".arc-lives"), null, "對戰沒有命");
  await answer(s, false);
  assert.match(s.text(), /不對！等 2 秒再選 Wait 2 seconds/);
  assert.deepEqual(s.$$('[data-op="ans"]').map(b => b.disabled), [true, true, true]);
  await s.tick(1900);
  assert.deepEqual(s.$$('[data-op="ans"]').map(b => b.disabled), [true, true, true]);
  await s.tick(100);
  assert.deepEqual(s.$$('[data-op="ans"]').map(b => b.disabled), [false, false, false]);
  assert.doesNotMatch(s.text(), /不對！/, "解鎖後提示消失");
  await chain(s);
  const first = s.rpc.last("lesson_save");
  assert.equal(first.p_part, "duel");
  assert.equal(first.p_send, false);
  assert.deepEqual(first.p_value, { id: "d1", done: 1, ok: 0, ms: null, n: 8 });
  assert.match(s.text(".arc-top"), /第 2 \/ 8 題/);
  for (let i = 0; i < 7; i++) await chain(s);
  // 對戰 10 秒前開始，又等了 2 秒解鎖：用時 12 秒
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { id: "d1", done: 8, ok: 7, ms: 12000, n: 8 });
  assert.match(s.text(), /🏁 Finished! 完成 8 \/ 8/);
  assert.match(s.text(), /用時 12\.0 秒・一次就對 7 題/);
  assert.equal(s.rpc.of("lesson_save").length, 8, "8 條鏈各存一次");
  assert.equal(s.rpc.of("lesson_save").filter(a => a.p_send).length, 0);
});

test("對戰：重新整理後從存好的進度接著做；別場對戰的舊紀錄不算；已經接完就直接顯示完成", async () => {
  const mid = duelRoom();
  mid.answer("p1", PAGE, { duel: { id: "d1", done: 3, ok: 2, ms: null, n: 8 } }, { sent: false });
  const a = await openStudent({ room: mid, seat: 1 });
  assert.match(a.text(".arc-top"), /第 4 \/ 8 題[\s\S]*一次就對 2/);
  assert.equal(a.$$(".arc-trail .arc-mini").length, 3);

  const stale = duelRoom();
  stale.answer("p1", PAGE, { duel: { id: "上一場", done: 8, ok: 8, ms: 20000, n: 8 } }, { sent: false });
  const b = await openStudent({ room: stale, seat: 1 });
  assert.match(b.text(".arc-top"), /第 1 \/ 8 題[\s\S]*一次就對 0/);

  const fin = duelRoom();
  fin.answer("p1", PAGE, { duel: { id: "d1", done: 8, ok: 5, ms: 33300, n: 8 } }, { sent: false });
  const c = await openStudent({ room: fin, seat: 1 });
  assert.match(c.text(), /🏁 Finished! 完成 8 \/ 8/);
  assert.match(c.text(), /用時 33\.3 秒・一次就對 5 題/);
});

test("對戰：其他同學看到觀戰中，不能自己開一局；對戰還沒開始時選手看到倒數", async () => {
  const room = duelRoom({ start: DEFAULT_NOW + 3000 });
  room.answer("p3", PAGE, { tries: 2, best: { score: 6, ms: 60000 } });
  const w = await openStudent({ room, seat: 3 });
  assert.match(w.text(), /觀戰中\s*1 號 vs 4 號/);
  assert.match(w.text(), /最佳成績 Best：6 \/ 8/);
  assert.equal(w.$('[data-op="start"]'), null);
  assert.equal(w.$$('[data-op="ans"]').length, 0);

  const p = await openStudent({ room, seat: 4 });
  assert.match(p.text(), /4 號 vs 1 號/);
  assert.equal(p.$("#arc-count").textContent, "3");
  assert.equal(p.$$('[data-op="ans"]').length, 0, "倒數完才出題");
  await p.tick(1200);
  assert.equal(p.$("#arc-count").textContent, "2");
  await p.tick(2000);
  assert.match(p.text(".arc-top"), /第 1 \/ 8 題/);
});

/* ---------- 對戰：老師與投影 ---------- */

test("對戰控制台：預設幫老師挑不同組的兩個人；選同一個座號不能開始；開始後寫入對戰並自動開放作答", async () => {
  const room = open({ pageState: { open: false } });
  const t = await openTeacher({ room, random: 0.5 });
  assert.equal(t.$("#arc-da").value, "1");
  assert.equal(t.$("#arc-db").value, "4", "1 號在第 1 組，對手預設挑別組的第一位");
  await t.choose("#arc-db", "1");
  await t.click({ text: "開始對戰" });
  assert.deepEqual(t.toasts(), ["請選兩個不同的座號"]);
  assert.equal(t.rpc.of("lesson_teacher_update").length, 0);

  await t.choose("#arc-da", "2");
  await t.choose("#arc-db", "6");
  await t.click({ text: "開始對戰" });
  const x = t.rpc.last("lesson_teacher_update").p_state.pages[PAGE];
  assert.equal(x.open, true);
  assert.equal(x.ended, false);
  assert.equal(typeof x.duel.id, "string");
  assert.ok(x.duel.id.length > 0);
  assert.deepEqual({ ...x.duel, id: null }, { a: 2, b: 6, start: t.now() + 3000, n: 8, id: null });
  await t.tick(1000);
  assert.match(t.text(), /對戰 Duel 進行中\s*2 號（第 1 組） vs 6 號（第 2 組）・8 題/);
  await t.click({ text: "結束對戰" });
  assert.equal("duel" in t.rpc.last("lesson_teacher_update").p_state.pages[PAGE], false);
  assert.equal(t.rpc.last("lesson_teacher_update").p_state.pages[PAGE].open, true, "結束對戰不會收件");
});

test("對戰投影：開始前倒數；進行中兩條賽道照各自的進度；只有接完全部的人才算完成，用時短的獲勝", async () => {
  const before = await openTeacher({ room: duelRoom({ start: DEFAULT_NOW + 3000 }), mode: "screen" });
  assert.match(before.text(".arc-sc-duel"), /1 號\s*VS\s*4 號\s*3/);
  assert.equal(before.$$(".arc-lane").length, 0);

  const racing = duelRoom();
  racing.answer("p1", PAGE, { duel: { id: "d1", done: 7, ok: 7, ms: null, n: 8 } }, { sent: false });
  racing.answer("p4", PAGE, { duel: { id: "上一場", done: 8, ok: 8, ms: 9000, n: 8 } }, { sent: false }); // 別場的紀錄不算
  const mid = await openTeacher({ room: racing, mode: "screen" });
  assert.match(mid.text(), /對戰中 Duel：先接完 8 題的人獲勝（答錯要等 2 秒）/);
  const lanes = mid.$$(".arc-lane").map(l => mid.text(l).replace(/\s+/g, " "));
  assert.match(lanes[0], /^1 號第 1 組 .* 7\/8一次就對 7$/);
  assert.match(lanes[1], /^4 號第 2 組 .* 0\/8一次就對 0$/);
  assert.deepEqual(mid.$$(".arc-lane").map(l => l.querySelectorAll(".arc-track i.on").length), [7, 0]);
  assert.equal(mid.$(".arc-sc-win"), null);

  const done = duelRoom();
  done.answer("p1", PAGE, { duel: { id: "d1", done: 8, ok: 6, ms: 41200, n: 8 } }, { sent: false });
  done.answer("p4", PAGE, { duel: { id: "d1", done: 8, ok: 8, ms: 35500, n: 8 } }, { sent: false });
  const end = await openTeacher({ room: done, mode: "screen" });
  assert.match(end.text(".arc-sc-win"), /🏆 4 號獲勝！Winner!\s*第 2 組・35\.5 秒/);
  assert.deepEqual(end.$$(".arc-lane").map(l => l.classList.contains("win")), [false, true]);
  assert.match(end.text(end.$$(".arc-lane")[0]), /8\/8\s*一次就對 6・41\.2 秒/);
});

test("對戰走一遍：老師開始 → 兩台平板 3 秒後同時出題 → 先接完的人在投影上獲勝 → 結束後回到單人", async () => {
  const room = open();
  const t = await openTeacher({ room, random: 0.5 });
  const a = await openStudent({ room, seat: 1 });
  const b = await openStudent({ room, seat: 4 });
  const screen = await openTeacher({ room, mode: "screen" });
  // 假的課堂用「最後接上的分頁」的時間當伺服器時間，所以它要先走，其他分頁才對得上
  const tickAll = async ms => { for (const e of [screen, b, a, t]) await e.tick(ms); };
  await t.click({ text: "開始對戰" });
  await tickAll(1500);
  assert.match(a.text(), /Get ready!/);
  assert.match(screen.text(), /1 號\s*VS\s*4 號/);
  await tickAll(1500);
  await tickAll(500);
  assert.equal(question(a).src, question(b).src, "兩台平板同一題");
  assert.deepEqual(question(a).options, question(b).options);
  for (let i = 0; i < 3; i++) await chain(b);
  for (let i = 0; i < 8; i++) await chain(a);
  await tickAll(1500);
  assert.match(screen.text(".arc-sc-win"), /🏆 1 號獲勝！Winner!\s*第 1 組・0\.5 秒/);
  assert.match(screen.text(screen.$$(".arc-lane")[1]), /3\/8/);
  await t.click({ text: "結束對戰" });
  await tickAll(1500);
  assert.match(a.text(), /開始 Start/);
  assert.equal(room.row(PAGE, "p1").sent, undefined, "對戰紀錄只是草稿，不算交了單人成績");
  assert.deepEqual(room.row(PAGE, "p1").data.duel, { id: a.rpc.last("lesson_save").p_value.id, done: 8, ok: 8, ms: 500, n: 8 });
});

/* ---------- 投影（單人）與摘要 ---------- */

test("能量接力投影：各組平均最佳成績；個人前五名先比分數、同分比時間，第六名不列", async () => {
  const room = open();
  const best = (seat, score, ms) => room.answer("p" + seat, PAGE, { tries: 1, best: { score, ms } });
  best(1, 8, 30000); best(2, 5, 60000); best(3, 8, 25000);   // 第 1 組平均 (8 + 5 + 8) / 3 = 7
  best(4, 6, 60000); best(5, 7, 60000); best(6, 8, 42000);   // 第 2 組平均 (6 + 7 + 8) / 3 = 7
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /已玩 6 \/ 6 人/);
  assert.deepEqual(screen.$$(".tt-rank-row").map(r => screen.text(r).replace(/\s+/g, " ")), ["1第 1 組 7 / 83 人", "2第 2 組 7 / 83 人"]);
  assert.deepEqual(screen.$$(".arc-sc-top span").map(x => x.textContent.replace(/\s+/g, " ")), [
    "1. 3 號 8/8 25.0 秒", "2. 1 號 8/8 30.0 秒", "3. 6 號 8/8 42.0 秒", "4. 5 號 7/8 60.0 秒", "5. 4 號 6/8 60.0 秒"
  ]);
});

test("能量接力投影：只算已送出、有成績的人，平均取到小數一位；沒有人玩過就不列個人排行", async () => {
  const room = open();
  room.answer("p1", PAGE, { tries: 1, best: { score: 8, ms: 30000 } });
  room.answer("p2", PAGE, { tries: 1, best: { score: 3, ms: 60000 } });
  room.answer("p3", PAGE, { tries: 1, best: { score: 8, ms: 20000 } }, { sent: false });    // 草稿不算
  room.answer("p4", PAGE, { duel: { id: "x", done: 8, ok: 8, ms: 1000, n: 8 } });           // 只有對戰紀錄不算
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /已玩 2 \/ 6 人/);
  assert.deepEqual(screen.$$(".tt-rank-row").map(r => screen.text(r).replace(/\s+/g, " ")), ["1第 1 組 5.5 / 82 人", "2第 2 組 0 / 80 人"]);
  assert.equal(screen.$$(".arc-sc-top span").length, 2);

  const empty = await openTeacher({ room: open(), mode: "screen" });
  assert.equal(empty.$(".arc-sc-top"), null);
});

test("能量接力：資料列的摘要寫出最佳成績和對戰結果", async () => {
  const t = await openTeacher({ room: open() });
  const sum = d => t.run(`TOOLS.arcade.summary(pageById(803, "${PAGE}"), ${JSON.stringify(d)})`);
  assert.equal(sum({ tries: 4, best: { score: 7, ms: 60000 } }), "最佳 7/8（60.0 秒）・玩了 4 次");
  assert.equal(sum({ tries: 1, best: { score: 8, ms: 31234 }, duel: { id: "d", done: 8, ok: 8, ms: 28750, n: 8 } }), "最佳 8/8（31.2 秒）・玩了 1 次・對戰 8/8（28.8 秒）");
  assert.equal(sum({ duel: { id: "d", done: 3, ok: 3, ms: null, n: 8 } }), "對戰 3/8", "沒接完的對戰不寫秒數");
  assert.equal(sum({}), "");
});
