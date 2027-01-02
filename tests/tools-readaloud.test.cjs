/* 課堂工具「例句朗讀」（js/tools/readaloud.js，第 1 節 e1-read，個人頁）：
   點詞塊排句子的對錯判定、點錯次數、存草稿與自動送出的參數、再排一次不改成績、
   詞塊打亂的順序、老師的三色計分（黃 1、綠 2、粉 3，自願加讀 ×2）與復原、投影排行。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e1-read";
const room1 = (o = {}) => classroom({ lesson: 801, page: PAGE, seats: 6, ...o });
const tile = k => `.ra-bank [data-op="tile"][data-k="${k}"]`;
const placed = s => s.$$(".ra-line .ra-tile.on").map(e => e.textContent);
const bank = s => s.$$(".ra-bank .ra-tile").map(e => e.textContent);
const nextSentence = s => s.click('.btn.primary[data-op="go"]');
const sends = s => s.rpc.of("lesson_save").map(a => a.p_send);
/* 照正確順序把這一句的詞塊點完（n = 詞塊數） */
const build = async (s, n) => { for (let k = 0; k < n; k++) await s.click(tile(k)); };
/* 教材裡三句的詞塊（第 1 句 6 塊，第 2、3 句各 4 塊） */
const R1 = ["Solar energy", "is a", "primary", "and", "renewable", "energy."];

test("例句朗讀：照順序點才會放上去，點錯不動、每點錯一次記一次；排好出現中文並念出來", async () => {
  const s = await openStudent({ room: room1(), seat: 3 });
  assert.match(s.text(), /完成 0 \/ 3 句/);
  assert.deepEqual(bank(s).slice().sort(), R1.slice().sort(), "詞塊就是教材那六塊");
  assert.equal(s.$$(".ra-line .ra-slot").length, 6);
  await s.click(tile(2));                              // 第一塊應該是 Solar energy，先點 primary
  assert.deepEqual(placed(s), []);
  await s.click(tile(0));
  await s.click(tile(1));
  assert.deepEqual(placed(s), ["Solar energy", "is a"]);
  assert.equal(s.$$(".ra-line .ra-slot").length, 4);
  assert.equal(s.$(tile(0)), null, "用過的詞塊不能再點");
  assert.equal(s.$$(".ra-bank .ra-tile.ghost").length, 2);
  await s.click(tile(4));                              // 跳過 primary 直接點 renewable
  assert.deepEqual(placed(s), ["Solar energy", "is a"]);
  assert.doesNotMatch(s.text(), /太陽能是一種初級且可再生的能源。/, "還沒排好不給中文");
  assert.equal(s.spoken.length, 0);
  for (const k of [2, 3, 4, 5]) await s.click(tile(k));
  assert.deepEqual(placed(s), R1);
  assert.match(s.text(), /太陽能是一種初級且可再生的能源。/);
  assert.deepEqual([...s.spoken], ["Solar energy is a primary and renewable energy."]);
  assert.match(s.text(), /完成 1 \/ 3 句/);
  await s.tick(900);
  assert.deepEqual(sends(s), [false], "三句還沒排完，只存草稿");
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { done: ["r1"], tries: { r1: 2 } });
});

test("例句朗讀：三句都排好自動送出一次，每句的點錯次數分開記", async () => {
  const room = room1();
  const s = await openStudent({ room, seat: 3 });
  await build(s, 6);
  await nextSentence(s);
  assert.match(s.text(), /Tap the words in order\./);
  await s.click(tile(3));                              // 第 2 句點錯三次
  await s.click(tile(2));
  await s.click(tile(1));
  await build(s, 4);
  assert.match(s.text(), /汽油是一種次級能源。/);
  assert.doesNotMatch(s.text(), /三句都完成了/);
  await nextSentence(s);
  await build(s, 4);
  assert.match(s.text(), /煤是一種非再生能源。/);
  assert.match(s.text(), /三句都完成了！/);
  assert.match(s.text(), /完成 3 \/ 3 句/);
  assert.deepEqual(sends(s).filter(Boolean), [true]);
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "p");
  assert.equal(saved.p_page, PAGE);
  assert.deepEqual(saved.p_value, { done: ["r1", "r2", "r3"], tries: { r1: 0, r2: 3, r3: 0 } });
  assert.deepEqual(room.row(PAGE, "p3").sent, saved.p_value);
  assert.deepEqual([...s.spoken], ["Solar energy is a primary and renewable energy.", "Gasoline is a secondary energy.", "Coal is a non-renewable energy."]);
  assert.equal(s.$('.btn.primary[data-op="go"]'), null, "都排完了，沒有「下一句」");
});

test("例句朗讀：再排一次只是練習，不會改掉第一次的點錯次數，也不會再送", async () => {
  const room = room1();
  room.answer("p3", PAGE, { done: ["r1", "r2", "r3"], tries: { r1: 0, r2: 1, r3: 0 } });
  const s = await openStudent({ room, seat: 3 });
  assert.deepEqual(placed(s), R1, "排過的句子直接看到完整句子");
  await s.click('[data-op="redo"]');
  assert.deepEqual(placed(s), []);
  assert.equal(s.$$(".ra-bank button.ra-tile").length, 6);
  await s.click(tile(5));                              // 練習時點錯
  await build(s, 6);
  assert.deepEqual(placed(s), R1);
  assert.equal(s.spoken.at(-1), "Solar energy is a primary and renewable energy.");
  await s.tick(2000);
  assert.equal(s.rpc.of("lesson_save").length, 0);
  assert.deepEqual(room.row(PAGE, "p3").sent.tries, { r1: 0, r2: 1, r3: 0 });
});

test("例句朗讀：詞塊打亂的順序每個座號固定，而且不會剛好就是答案", async () => {
  const room = room1({ seats: 12 });
  const order = async seat => { const s = await openStudent({ room, seat }); return s.$$(".ra-bank [data-k]").map(e => +e.dataset.k); };
  const seen = new Set();
  for (let seat = 1; seat <= 12; seat++) {
    const o = await order(seat);
    assert.deepEqual(o.slice().sort(), [0, 1, 2, 3, 4, 5], `${seat} 號：六塊都在`);
    assert.notDeepEqual(o, [0, 1, 2, 3, 4, 5], `${seat} 號看到的不能已經排好`);
    seen.add(o.join(""));
  }
  assert.ok(seen.size > 1, "不同座號看到的順序不全一樣");
  assert.deepEqual(await order(3), [3, 2, 1, 0, 5, 4], "3 號每次打開都是同一個順序");
});

test("例句朗讀：老師結束作答後詞塊不能點；跳到別句再回來，排到一半的進度還在", async () => {
  const room = room1();
  const s = await openStudent({ room, seat: 3 });
  await s.click(tile(0));
  await s.click('.ra-tabs [data-op="go"][data-i="1"]');
  assert.deepEqual(bank(s).slice().sort(), ["Gasoline", "energy.", "is a", "secondary"]);
  await s.click('.ra-tabs [data-op="go"][data-i="0"]');
  assert.deepEqual(placed(s), ["Solar energy"]);
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  assert.equal(s.$$(".ra-bank button.ra-tile").length, 5);
  assert.ok(s.$$(".ra-bank button.ra-tile").every(b => b.disabled));
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("例句朗讀：收件後畫面還沒鎖住就點到詞塊——不算，排好的不會變多、不存", async () => {
  const room = room1();
  const s = await openStudent({ room, seat: 3 });
  await s.click(tile(0));
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  const before = placed(s);
  // 模擬「狀態已經收件、畫面上的詞塊還是亮的」那一瞬間：每一塊都點一次
  for (let k = 0; k < 6; k++) {
    const b = s.$(tile(k)); if (!b) continue;
    b.disabled = false;
    await s.click(b);
  }
  assert.deepEqual(placed(s), before);
  await s.tick(900);
  assert.equal(s.rpc.of("lesson_save").length, 0);
});

test("例句朗讀：老師計分黃 1、綠 2、粉 3；自願加讀只讓下一筆加倍；復原拿掉最後一筆", async () => {
  const room = room1();
  const t = await openTeacher({ room });
  const st = () => JSON.parse(JSON.stringify(room.session.state.pages[PAGE]));
  const add = (g, c) => t.click(`[data-op="add"][data-g="${g}"][data-c="${c}"]`);
  const sums = () => t.$$(".ra-t-sum").map(e => e.textContent);
  assert.equal(t.$('[data-op="undo"]').disabled, true, "還沒有任何一筆，不能復原");
  await add(1, "y");
  await add(1, "g");
  await add(2, "p");
  assert.deepEqual(sums(), ["3 分", "3 分"]);                      // 第 1 組 1 + 2；第 2 組 3
  assert.equal(t.toasts().at(-1), "第 2 組 粉 +3");
  await t.click('[data-op="vol"]');
  assert.equal(st().vol, true);
  assert.deepEqual(t.$$('.ra-cb[data-g="1"]').map(b => b.textContent), ["黃 +2", "綠 +4", "粉 +6"], "按鈕上先預告加倍後的分數");
  await add(1, "p");                                              // 加倍：3 × 2 = 6
  assert.equal(st().vol, false, "加倍只用一次");
  await add(2, "g");                                              // 不加倍：2
  assert.deepEqual(sums(), ["9 分", "5 分"]);
  assert.deepEqual(st().scores, { 1: [{ c: "y", vol: false }, { c: "g", vol: false }, { c: "p", vol: true }], 2: [{ c: "p", vol: false }, { c: "g", vol: false }] });
  assert.deepEqual(st().hist, ["1", "1", "2", "1", "2"]);
  assert.match(t.text(), /復原上一筆（第 2 組）/);
  await t.click('[data-op="undo"]');
  await t.click('[data-op="undo"]');                              // 連續復原：先拿掉第 2 組的綠，再拿掉第 1 組加倍的粉
  assert.deepEqual(sums(), ["3 分", "3 分"]);
  assert.deepEqual(st().hist, ["1", "1", "2"]);
  assert.deepEqual(st().scores, { 1: [{ c: "y", vol: false }, { c: "g", vol: false }], 2: [{ c: "p", vol: false }] });
  assert.equal(st().open, true, "計分不會動到作答狀態");
});

test("例句朗讀：投影照分數排名，並顯示三句都排好的人數（只算已送出、三句都有的）", async () => {
  const room = room1({ pageState: { open: true, scores: { 1: [{ c: "y", vol: false }, { c: "g", vol: true }], 2: [{ c: "p", vol: true }, { c: "p", vol: false }, { c: "y", vol: false }] } } });
  room.answer("p1", PAGE, { done: ["r1", "r2", "r3"], tries: { r1: 0, r2: 0, r3: 0 } });
  room.answer("p2", PAGE, { done: ["r1", "r2"], tries: { r1: 0, r2: 0 } }, { sent: false });
  room.answer("p4", PAGE, { done: ["r1", "r2", "r3"], tries: { r1: 2, r2: 0, r3: 1 } }, { sent: false });
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /三句都排好：1 \/ 6 人/);
  // 第 1 組：1 + 2×2 = 5 分；第 2 組：3×2 + 3 + 1 = 10 分 → 第 2 組排前面
  const rows = screen.$$(".tt-rank-row").map(r => `${r.querySelector("b").textContent} ${r.querySelector(".v").textContent}`);
  assert.deepEqual(rows, ["第 2 組 10 分", "第 1 組 5 分"]);
  assert.deepEqual(screen.$$(".ra-sc-s").map(b => b.dataset.text), ["Solar energy is a primary and renewable energy.", "Gasoline is a secondary energy.", "Coal is a non-renewable energy."]);
});

test("例句朗讀：匯出用的摘要把各句點錯次數加起來", async () => {
  const s = await openStudent({ room: room1(), seat: 3 });
  const sum = d => s.run(`TOOLS.readaloud.summary(pageById(801, "e1-read"), ${JSON.stringify(d)})`);
  assert.equal(sum({ done: ["r1", "r3"], tries: { r1: 2, r3: 1 } }), "排好 2/3 句・點錯 3 次");
  assert.equal(sum({ done: ["r2"] }), "排好 1/3 句・點錯 0 次");
  assert.equal(sum({ done: [] }), "");
  assert.equal(sum({}), "");
});
