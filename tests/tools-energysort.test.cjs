/* 能源分類快打（js/tools/energysort.js）：計分、最佳成績、挑戰關、投影各組平均、老師的開始按鈕。
   「玩完一局會送出、老師結束後不能再玩」的整套流程已經在 helpers-env.test.cjs，這裡不重複。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e1-sort";
const open = o => classroom({ lesson: 801, page: PAGE, seats: 6, ...o });
/* 這一局輪到哪一張卡：遊戲進度只放在工具自己的 toolLocal 裡 */
const currentCard = s => s.run(`(() => { const g = TOOL_LOCAL.map(o => o["${PAGE}"]).find(Boolean); return pageById(801, "${PAGE}").cards.find(c => c.id === g.order[g.i]); })()`);
const ans = (s, v) => s.click(`[data-op="ans"][data-v="${v}"]`);
async function answerRight(s) {
  const c = currentCard(s);
  await ans(s, c.primary ? "primary" : "secondary");
  if (c.primary) await ans(s, c.renewable ? "renewable" : "non");
}
/* 玩完一局；wrong 張先答錯第一步再改對（那幾張不算分） */
async function playRound(s, { wrong = 0, cards = 13 } = {}) {
  for (let i = 0; i < cards; i++) {
    if (i < wrong) { const c = currentCard(s); await ans(s, c.primary ? "secondary" : "primary"); }
    await answerRight(s);
  }
}

test("能源分類：主關 13 張全部一次就對是 13 / 13，送出的成績含分數、張數、用時", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  assert.equal(s.$('[data-op="challenge"]'), null, "還沒有成績時不出現挑戰關");
  await s.click({ text: "開始 Start" });
  assert.match(s.text(), /主關 1 \/ 13/);
  assert.match(s.text(), /一次就對 0/);
  await s.tick(7300);
  await playRound(s);
  assert.match(s.text(), /完成！ 13 \/ 13/);
  assert.match(s.text(), /用時 7\.3 秒/);
  const save = s.rpc.last("lesson_save");
  assert.deepEqual(save.p_value, { tries: 1, best: { score: 13, total: 13, ms: 7300 } });
  assert.equal(save.p_send, true);
  assert.equal(save.p_part, null);
  assert.match(s.text(), /最佳成績 Best：13 \/ 13（7\.3 秒）・玩了 1 次/);
});

test("能源分類：第一步對、第二步錯也不算「一次就對」；答錯留在同一張並說明原因；次級能源不問再生", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  let secondary = 0;
  for (let i = 0; i < 13; i++) {
    const c = currentCard(s);
    assert.match(s.text(), new RegExp(`主關 ${i + 1} / 13`));
    if (!c.primary) {
      // 次級能源：選對就直接完成這張，不會再問再生／非再生
      await ans(s, "secondary");
      secondary++;
      if (i < 12) assert.match(s.text(), /初級還是次級？/);
      continue;
    }
    await ans(s, "primary");
    assert.match(s.text(), /再生還是非再生？/);
    await ans(s, c.renewable ? "non" : "renewable"); // 第二步故意答錯
    assert.ok(s.text().includes("再想想：" + c.why), "答錯要顯示這張卡的說明");
    assert.match(s.text(), new RegExp(`主關 ${i + 1} / 13`), "答錯還在同一張");
    assert.match(s.text(), /再生還是非再生？/, "答錯不會退回第一步");
    await ans(s, c.renewable ? "renewable" : "non");
  }
  assert.equal(secondary, 4, "主關有 4 張次級能源（電、汽油、柴油、酒精）");
  // 9 張初級都在第二步錯過一次，只有 4 張次級算分
  assert.match(s.text(), /完成！ 4 \/ 13/);
  assert.equal(s.rpc.last("lesson_save").p_value.best.score, 4);
  assert.equal(s.spoken.length, 13, "答錯的卡最後答對還是會念句子");
});

test("能源分類：念出來的句子和落點跟著卡片的分類走", async () => {
  const s = await openStudent({ room: open(), seat: 2 });
  await s.click({ text: "開始 Start" });
  const said = {};
  for (let i = 0; i < 13; i++) { const c = currentCard(s); await answerRight(s); said[c.id] = s.spoken[s.spoken.length - 1]; }
  assert.equal(said.solar, "Solar energy is a primary and renewable energy.");
  assert.equal(said.coal, "Coal is a primary and non-renewable energy.");
  assert.equal(said.gasoline, "Gasoline is a secondary energy.");
  // 完成畫面的四格：初級再生 6 張、初級非再生 3 張、次級 4 張
  const cells = s.$$(".es-done .es-cell");
  assert.deepEqual(cells.map(c => c.querySelectorAll(".es-chip").length), [6, 3, 4]);
  assert.match(s.text(cells[1]), /Coal/);
  assert.match(s.text(cells[2]), /Electricity/);
});

test("能源分類：分數比較低時最佳成績不變，但次數加一而且還是會送出", async () => {
  const room = open();
  room.answer("p2", PAGE, { tries: 1, best: { score: 13, total: 13, ms: 50000 } });
  const s = await openStudent({ room, seat: 2 });
  assert.match(s.text(), /最佳成績 Best：13 \/ 13（50\.0 秒）・玩了 1 次/);
  await s.click({ text: "開始 Start" });
  await s.tick(3000);
  await playRound(s, { wrong: 2 });
  assert.match(s.text(), /完成！ 11 \/ 13/);
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { tries: 2, best: { score: 13, total: 13, ms: 50000 } });
  assert.match(s.text(), /最佳成績 Best：13 \/ 13（50\.0 秒）・玩了 2 次/);
});

test("能源分類：同分時比用時，比較快才換掉最佳成績，比較慢不換", async () => {
  const faster = open();
  faster.answer("p2", PAGE, { tries: 1, best: { score: 12, total: 13, ms: 50000 } });
  const a = await openStudent({ room: faster, seat: 2 });
  await a.click({ text: "開始 Start" });
  await a.tick(4200);
  await playRound(a, { wrong: 1 });
  assert.deepEqual(a.rpc.last("lesson_save").p_value.best, { score: 12, total: 13, ms: 4200 });

  const slower = open();
  slower.answer("p2", PAGE, { tries: 1, best: { score: 12, total: 13, ms: 3000 } });
  const b = await openStudent({ room: slower, seat: 2 });
  await b.click({ text: "開始 Start" });
  await b.tick(4200);
  await playRound(b, { wrong: 1 });
  assert.deepEqual(b.rpc.last("lesson_save").p_value, { tries: 2, best: { score: 12, total: 13, ms: 3000 } });
});

test("能源分類：挑戰關只有 3 張，不加次數、不動主關成績；挑戰分數沒有進步就不再送出", async () => {
  const room = open();
  room.answer("p2", PAGE, { tries: 2, best: { score: 10, total: 13, ms: 40000 } });
  const s = await openStudent({ room, seat: 2 });
  assert.match(s.text(), /挑戰關 Challenge（3 張）/);
  await s.click('[data-op="challenge"]');
  assert.match(s.text(), /挑戰關 1 \/ 3/);
  await playRound(s, { wrong: 1, cards: 3 });
  assert.match(s.text(), /挑戰關完成！ 2 \/ 3/);
  assert.doesNotMatch(s.text(), /用時/, "挑戰關不比時間");
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { tries: 2, best: { score: 10, total: 13, ms: 40000 }, challenge: { score: 2, total: 3 } });
  assert.equal(s.rpc.of("lesson_save").length, 1);
  assert.match(s.text(), /玩了 2 次・挑戰關 2 \/ 3/);

  // 同分再玩一次：沒有進步，不送出
  await s.click({ text: "再玩一次 Play again" });
  assert.match(s.text(), /主關 1 \/ 13/, "完成畫面的「再玩一次」回到主關");
  await playRound(s);
  assert.equal(s.rpc.of("lesson_save").length, 2);
  await s.click('[data-op="challenge"]');
  await playRound(s, { wrong: 1, cards: 3 });
  assert.equal(s.rpc.of("lesson_save").length, 2, "挑戰關 2 / 3 沒有比上次好，不送出");
  // 全對才送出新的挑戰成績
  await s.click({ text: "再玩一次 Play again" });
  await playRound(s);
  await s.click('[data-op="challenge"]');
  await playRound(s, { cards: 3 });
  assert.deepEqual(s.rpc.last("lesson_save").p_value.challenge, { score: 3, total: 3 });
  assert.equal(s.rpc.last("lesson_save").p_value.tries, 4, "主關玩了兩次，挑戰關不算次數");
});

test("能源分類：老師還沒開始作答時不能開始；玩到一半被收件，答案按鈕全部不能按", async () => {
  const closed = await openStudent({ room: open({ pageState: { open: false } }), seat: 2 });
  assert.equal(closed.$('[data-op="start"]').disabled, true);

  const room = open();
  const s = await openStudent({ room, seat: 2 });
  await s.click({ text: "開始 Start" });
  await answerRight(s);
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  const btns = s.$$('[data-op="ans"]');
  assert.equal(btns.length, 2);
  assert.ok(btns.every(b => b.disabled), "收件後不能再作答");
  assert.equal(s.rpc.of("lesson_save").length, 0, "沒玩完的這一局不會送出");
});

test("能源分類投影：各組平均只算已送出、有成績的人，平均取到小數一位，分數高的組排前面", async () => {
  const room = open();
  room.answer("p1", PAGE, { tries: 1, best: { score: 13, total: 13, ms: 30000 } });
  room.answer("p2", PAGE, { tries: 3, best: { score: 10, total: 13, ms: 30000 } });
  room.answer("p4", PAGE, { tries: 1, best: { score: 12, total: 13, ms: 30000 } });
  room.answer("p5", PAGE, { tries: 1, best: { score: 13, total: 13, ms: 30000 } });
  room.answer("p6", PAGE, { tries: 1, best: { score: 13, total: 13, ms: 30000 } }, { sent: false }); // 只有草稿，不算
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /已完成 4 \/ 6 人/);
  const rows = screen.$$(".tt-rank-row").map(r => screen.text(r));
  assert.equal(rows.length, 2);
  // 第 2 組 (12 + 13) / 2 = 12.5，第 1 組 (13 + 10) / 2 = 11.5
  assert.match(rows[0], /^1\s*第 2 組\s*12\.5 \/ 13\s*2 人$/);
  assert.match(rows[1], /^2\s*第 1 組\s*11\.5 \/ 13\s*2 人$/);
});

test("能源分類投影：沒有人完成時各組都是 0，不會壞掉", async () => {
  const screen = await openTeacher({ room: open(), mode: "screen" });
  assert.match(screen.text(), /已完成 0 \/ 6 人/);
  assert.deepEqual(screen.$$(".tt-rank-row").map(r => screen.text(r).replace(/\s+/g, " ")), ["1第 1 組 0 / 130 人", "2第 2 組 0 / 130 人"]);
});

test("能源分類控制台：還沒開始時有「開始作答＋倒數 10 分鐘」，按下去開放作答並設 600 秒倒數；作答中沒有這顆", async () => {
  const room = open({ pageState: { open: false } });
  const t = await openTeacher({ room });
  await t.click({ text: "開始作答＋倒數 10 分鐘" });
  const st = t.rpc.last("lesson_teacher_update").p_state;
  assert.equal(st.pages[PAGE].open, true);
  assert.equal(st.pages[PAGE].ended, false);
  assert.equal(st.pages[PAGE].openedAt, t.now());
  assert.deepEqual(st.timer, { end: t.now() + 600000, total: 600 });
  assert.equal(room.session.state.pages[PAGE].open, true);
  await t.tick(1000);
  assert.equal(t.$('[data-op="go10"]'), null);
});

test("能源分類：資料列的摘要寫出最佳成績、秒數、次數與挑戰關", async () => {
  const t = await openTeacher({ room: open() });
  const sum = d => t.run(`TOOLS.energysort.summary(pageById(801, "${PAGE}"), ${JSON.stringify(d)})`);
  assert.equal(sum({ tries: 3, best: { score: 12, total: 13, ms: 45678 } }), "最佳 12/13（45.7 秒）・玩了 3 次");
  assert.equal(sum({ tries: 3, best: { score: 12, total: 13, ms: 45678 }, challenge: { score: 2, total: 3 } }), "最佳 12/13（45.7 秒）・玩了 3 次・挑戰關 2/3");
  assert.equal(sum({ tries: 0 }), "", "還沒玩完一局就沒有摘要");
});
