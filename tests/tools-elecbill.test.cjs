/* 電費猜猜看（js/tools/elecbill.js）：度數與電費的計算、猜對猜錯、算我家的送出條件、投影的猜對率與耗電排行。
   預期的數字都是手算的：度數 = 瓦數 × 小時 ÷ 1000，電費 = 度數 × 2 元，每月 = × 30 天。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e2-bill";
const open = o => classroom({ lesson: 802, page: PAGE, seats: 6, ...o });
const pick = (s, side) => s.click(`[data-op="pick"][data-v="${side}"]`);
/* 切到「算我家」並填三個欄位（不想填的給 null） */
async function fillMine(s, name, w, h) {
  if (!s.$("#eb-name")) await s.click('[data-op="tab"][data-v="mine"]');
  if (name != null) await s.type("#eb-name", name);
  if (w != null) await s.type("#eb-w", w);
  if (h != null) await s.type("#eb-h", h);
  await s.tick(350); // 算式晚 0.35 秒才更新
}
const sendBtn = s => s.$('[data-op="send"]');

test("電費猜猜看：猜對時揭曉兩邊的度數和電費，0.9 秒後念出比較貴的那一句，草稿自動存起來", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  assert.match(s.text(), /1 顆電池 = 1 度（1 kWh）= 1000 W × 1 小時・每度 2 元/);
  assert.equal(s.$$("button.eb-app").length, 2);
  await pick(s, "a"); // 吹風機 1200 W × 0.5 h = 0.6 度；電風扇 60 W × 3 h = 0.18 度
  const text = s.text();
  assert.match(text, /✓ 猜對了！Right! 吹風機比較貴。/);
  assert.match(text, /1200 W × 0\.5 h ÷ 1000 = 0\.6 度 kWh/);
  assert.match(text, /0\.6 度 × 2 元 = 1\.2 元/);
  assert.match(text, /60 W × 3 h ÷ 1000 = 0\.18 度 kWh/);
  assert.match(text, /0\.18 度 × 2 元 = 0\.36 元/);
  assert.match(text, /A hair dryer uses 0\.6 kWh\. It costs 1\.2 dollars\./);
  assert.match(text, /An electric fan uses 0\.18 kWh\. It costs 0\.36 dollars\./, "母音開頭用 An");
  assert.equal(s.$$(".eb-app.mine").length, 1);
  assert.match(s.text(".eb-app.mine"), /吹風機[\s\S]*你選的 Your pick/);
  assert.equal(s.$$("button.eb-app").length, 0, "猜過就不能改");
  assert.deepEqual(s.spoken, []);
  await s.tick(900);
  assert.deepEqual(s.spoken, ["A hair dryer uses 0.6 kWh. It costs 1.2 dollars."]);
  const save = s.rpc.last("lesson_save");
  assert.deepEqual(save.p_value, { guesses: [{ i: 0, pick: "a", ok: true }] });
  assert.equal(save.p_send, false, "猜的過程只存草稿，不算送出");
});

test("電費猜猜看：三題的對錯、提示和總結；瓦數小但用得久的那一題有特別的提示", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await pick(s, "b"); // 第 1 題猜電風扇：錯
  assert.match(s.text(), /✗ 差一點！Not this time\. 吹風機比較貴。/);
  assert.match(s.text(), /電費要看「瓦數 × 時數」。/);
  assert.doesNotMatch(s.text(), /瓦數比較小/);
  await s.click({ text: "下一題 Next ▶" });
  await pick(s, "a"); // 冷氣 900 × 4 = 3.6 度 7.2 元；電鍋 800 × 1 = 0.8 度 1.6 元
  assert.match(s.text(), /✓ 猜對了！Right! 冷氣比較貴。/);
  assert.match(s.text(), /3\.6 度 × 2 元 = 7\.2 元/);
  assert.match(s.text(), /0\.8 度 × 2 元 = 1\.6 元/);
  await s.click({ text: "下一題 Next ▶" });
  await pick(s, "a"); // 電視 100 × 5 = 0.5 度；微波爐 1000 × 0.25 = 0.25 度
  assert.match(s.text(), /電視比較貴。/);
  assert.match(s.text(), /瓦數比較小，但是用得比較久！電費要看「瓦數 × 時數」。/);
  assert.match(s.text(), /0\.25 度 × 2 元 = 0\.5 元/);
  // 進度圓點：✗ ✓ ✓ ★
  assert.deepEqual(s.$$(".eb-dots button").map(b => b.textContent), ["✗", "✓", "✓", "★"]);
  await s.click({ text: "看結果 Result ▶" });
  assert.match(s.text(), /猜對 2 \/ 3！/);
  await s.tick(900);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.guesses, [{ i: 0, pick: "b", ok: false }, { i: 1, pick: "a", ok: true }, { i: 2, pick: "a", ok: true }]);
  assert.equal(s.spoken[1], "An air conditioner uses 3.6 kWh. It costs 7.2 dollars.");
});

test("電費猜猜看：跳著猜也記在對的題號；回頭看猜過的題目不能再猜", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await s.click('[data-op="q"][data-i="2"]');
  await pick(s, "b");
  assert.match(s.text(), /✗ 差一點/);
  await s.click('[data-op="q"][data-i="0"]');
  await pick(s, "a");
  await s.tick(900);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.guesses, [{ i: 2, pick: "b", ok: false }, { i: 0, pick: "a", ok: true }]);
  await s.click('[data-op="q"][data-i="2"]');
  assert.equal(s.$$('[data-op="pick"]').length, 0);
  assert.match(s.text(), /微波爐[\s\S]*你選的 Your pick/);
});

/* 目前的行為（疑似錯誤，見回報）：還有題目沒猜就按 ★（或在最後一題按「看結果」），畫面會跳到第一題沒猜的題目，
   但工具記的題號還停在「結果頁」，所以畫面上兩個電器點了都沒反應，要先點上面的圓點才能猜。 */
test("電費猜猜看：還沒猜完就按 ★ 會跳到沒猜的那一題，但這時點電器沒有反應（目前行為）", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await pick(s, "a");
  await s.click('[data-op="q"][data-i="3"]');
  assert.match(s.text(), /冷氣[\s\S]*VS[\s\S]*電鍋/, "畫面是第 2 題");
  assert.equal(s.$$('[data-op="pick"]').filter(b => !b.disabled).length, 2, "兩個電器看起來可以點");
  await pick(s, "a");
  assert.equal(s.$$('[data-op="pick"]').length, 2, "點了沒有揭曉");
  await s.tick(900);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.guesses, [{ i: 0, pick: "a", ok: true }]);
  // 點一下第 2 題的圓點之後就能猜
  await s.click('[data-op="q"][data-i="1"]');
  await pick(s, "a");
  assert.match(s.text(), /✓ 猜對了！Right! 冷氣比較貴。/);
});

test("電費猜猜看：老師還沒開始或已收件，兩個電器都不能點", async () => {
  const s = await openStudent({ room: open({ pageState: { open: false } }), seat: 3 });
  assert.deepEqual(s.$$('[data-op="pick"]').map(b => b.disabled), [true, true]);
});

test("算我家：填好名稱、瓦數、時數才算得出來，每天和每月（30 天）的度數與電費", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await s.click('[data-op="tab"][data-v="mine"]');
  assert.equal(sendBtn(s).disabled, true, "什麼都沒填不能送出");
  assert.match(s.text(), /填好瓦數和時數，就會算出來。/);
  assert.match(s.text(), /① 還有 3 題沒猜。/);
  await fillMine(s, "冷氣", "900", "6"); // 900 × 6 ÷ 1000 = 5.4 度，10.8 元；每月 162 度 324 元
  const res = s.text("#eb-res");
  assert.match(res, /900 W × 6 h ÷ 1000 = 5\.4 度 kWh/);
  assert.match(res, /5\.4 度 × 2 元 = 10\.8 元/);
  assert.match(res, /每月（30 天）Per month\s*162 度・324 元/);
  assert.match(res, /冷氣：一天用 5\.4 度，一個月要付 324 元。/);
  // 5.4 度畫 6 顆電池，最後一顆只充 40%
  const bats = s.$$("#eb-res .eb-bat .fill").map(b => b.getAttribute("style").match(/--w:(\d+)%/)[1]);
  assert.deepEqual(bats, ["100", "100", "100", "100", "100", "40"]);
  assert.equal(sendBtn(s).disabled, false);

  await s.click(sendBtn(s));
  const save = s.rpc.last("lesson_save");
  assert.equal(save.p_send, true);
  assert.equal(save.p_kind, "p");
  assert.deepEqual(save.p_value, { mine: { name: "冷氣", w: 900, h: 6, kwh: 5.4, cost: 10.8 }, guesses: [] });
  assert.match(s.text(), /已送出/);
  assert.equal(s.$("#eb-w").value, "900", "送出後欄位還留著");
});

test("算我家：送出按鈕的條件——少一欄、0、不是數字、超過 24 小時、超過 20000 瓦都不能送", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await fillMine(s, "", "900", "6");
  assert.equal(sendBtn(s).disabled, true, "沒有名稱");
  await fillMine(s, "電腦", "0", "6");
  assert.equal(sendBtn(s).disabled, true, "瓦數是 0");
  await fillMine(s, null, "很多", null);
  assert.equal(sendBtn(s).disabled, true, "瓦數不是數字");
  await fillMine(s, null, "300", "0");
  assert.equal(sendBtn(s).disabled, true, "時數是 0");

  // 邊界：剛好 24 小時、剛好 20000 瓦可以
  await fillMine(s, null, "20000", "24");
  assert.equal(sendBtn(s).disabled, false);
  assert.match(s.text("#eb-res"), /20000 W × 24 h ÷ 1000 = 480 度 kWh/);
  assert.match(s.text("#eb-res"), /480 度 × 2 元 = 960 元/);
  // 超過 10 度只畫一顆電池加倍數
  assert.equal(s.$$("#eb-res .eb-bat").length, 1);
  assert.match(s.text("#eb-res"), /× 480/);

  await fillMine(s, null, null, "24.5");
  assert.equal(sendBtn(s).disabled, true);
  assert.match(s.text("#eb-res"), /一天最多 24 小時喔！/);
  await fillMine(s, null, "20001", "3");
  assert.equal(sendBtn(s).disabled, true);
  assert.match(s.text("#eb-res"), /瓦數太大了，再檢查一下標籤。/);
  assert.equal(s.rpc.of("lesson_save").filter(a => a.p_send).length, 0);
});

test("算我家：電池顆數——剛好 2 度是 2 顆（不是 3 顆），0.18 度是 1 顆充 18%，剛好 10 度還是畫 10 顆", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  const fills = () => s.$$("#eb-res .eb-bat .fill").map(b => b.getAttribute("style").match(/--w:(\d+)%/)[1]);
  await fillMine(s, "電暖器", "1000", "2");
  assert.deepEqual(fills(), ["100", "100"]);
  await fillMine(s, null, "60", "3");
  assert.deepEqual(fills(), ["18"]);
  await fillMine(s, null, "1000", "10");
  assert.equal(fills().length, 10);
  assert.equal(s.$("#eb-res .eb-x"), null, "10 度以內不寫倍數");
});

test("算我家：打字 0.9 秒後自動存草稿（不算送出）；切回猜猜看再切回來，填的內容還在", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await fillMine(s, "電視", "120", "4"); // 0.48 度 0.96 元
  await s.tick(900);
  const draft = s.rpc.last("lesson_save");
  assert.equal(draft.p_send, false);
  assert.deepEqual(draft.p_value.mine, { name: "電視", w: 120, h: 4, kwh: 0.48, cost: 0.96 });
  await s.click('[data-op="tab"][data-v="guess"]');
  assert.match(s.text(), /哪一個電費比較高/);
  await s.click('[data-op="tab"][data-v="mine"]');
  assert.equal(s.$("#eb-name").value, "電視");
  assert.equal(s.$("#eb-w").value, "120");
  assert.equal(s.$("#eb-h").value, "4");
  assert.match(s.text("#eb-res"), /0\.48 度 × 2 元 = 0\.96 元/);
  assert.equal(sendBtn(s).disabled, false);
});

test("算我家：收件後欄位和送出都鎖起來", async () => {
  const room = open();
  const s = await openStudent({ room, seat: 3 });
  await fillMine(s, "電視", "120", "4");
  await s.blur();
  room.setPage(PAGE, { open: false, ended: true });
  await s.tick(1500);
  assert.equal(sendBtn(s).disabled, true);
  assert.deepEqual(["#eb-name", "#eb-w", "#eb-h"].map(q => s.$(q).disabled), [true, true, true]);
});

/* 目前的行為（疑似小錯，見回報）：畫面上的電費用沒四捨五入的度數算（0.025 度 × 2 = 0.05 元），
   存進資料的 cost 卻是先把度數四捨五入成 0.03 再乘（0.06 元），兩邊差一分錢。 */
test("算我家：很小的度數——畫面顯示 0.05 元，但存起來的 cost 是 0.06（目前行為）", async () => {
  const s = await openStudent({ room: open(), seat: 3 });
  await fillMine(s, "小夜燈", "5", "5"); // 5 × 5 ÷ 1000 = 0.025 度
  assert.match(s.text("#eb-res"), /5 W × 5 h ÷ 1000 = 0\.03 度 kWh/);
  assert.match(s.text("#eb-res"), /0\.03 度 × 2 元 = 0\.05 元/);
  await s.click(sendBtn(s));
  assert.deepEqual(s.rpc.last("lesson_save").p_value.mine, { name: "小夜燈", w: 5, h: 5, kwh: 0.03, cost: 0.06 });
});

const mine = (name, w, h) => ({ name, w, h, kwh: w * h / 1000, cost: w * h / 500 });
function sample() {
  const room = open({ pageState: { open: false, ended: true } });
  // 三題的正確答案都是 a
  room.answer("p1", PAGE, { guesses: [{ i: 0, pick: "a", ok: true }, { i: 1, pick: "a", ok: true }, { i: 2, pick: "b", ok: false }], mine: mine("吹風機", 1200, 0.2) });
  room.answer("p2", PAGE, { guesses: [{ i: 0, pick: "b", ok: false }, { i: 1, pick: "a", ok: true }], mine: mine("冷氣", 900, 6) });
  room.answer("p3", PAGE, { guesses: [{ i: 0, pick: "a", ok: true }], mine: mine("冰箱", 150, 24) });
  room.answer("p4", PAGE, { guesses: [{ i: 0, pick: "a", ok: true }], mine: mine("電暖器", 1500, 2) }, { sent: false }); // 只有草稿
  room.answer("p5", PAGE, { guesses: [], mine: { name: "亂填", w: 500, h: 25, kwh: 0, cost: 0 } }); // 超過 24 小時，不算
  return room;
}

test("電費投影：公布前只有猜過的人數，看不到答案、電費和排行", async () => {
  const screen = await openTeacher({ room: sample(), mode: "screen" });
  const qs = screen.$$(".eb-sq").map(q => screen.text(q));
  assert.match(qs[0], /4 人猜過/, "草稿裡的猜測也算人數");
  assert.match(qs[1], /2 人猜過/);
  assert.match(qs[2], /1 人猜過/);
  assert.equal(screen.$$(".eb-sq-app.win").length, 0);
  assert.doesNotMatch(qs.join(" "), /元|猜對/);
  assert.match(screen.text(), /已收到 3 \/ 6 人・等老師公布/, "只算已送出、填得合理的電器");
  assert.equal(screen.$(".eb-rank"), null);
  assert.doesNotMatch(screen.text(), /900W×6h|150W×24h/);
});

test("電費投影：公布後揭曉答案與猜對率；耗電排行照每月電費排（瓦數最大的吹風機反而最後）", async () => {
  const room = sample();
  room.patch(st => { st.pages[PAGE].published = true; });
  const screen = await openTeacher({ room, mode: "screen" });
  const qs = screen.$$(".eb-sq");
  // 第 1 題 4 人猜、3 人對 = 75%；第 2 題 2 / 2 = 100%；第 3 題 0 / 1 = 0%
  assert.match(screen.text(qs[0]), /猜對\s*75%/);
  assert.match(screen.text(qs[1]), /猜對\s*100%/);
  assert.match(screen.text(qs[2]), /猜對\s*0%/);
  assert.match(screen.text(qs[0]), /吹風機\s*1200W×0\.5h\s*1\.2 元/);
  assert.match(screen.text(qs[0]), /電風扇\s*60W×3h\s*0\.36 元/);
  assert.deepEqual(qs.map(q => screen.text(q.querySelector(".eb-sq-app.win b"))), ["吹風機", "冷氣", "電視"]);
  assert.equal(screen.$$(".eb-sq-app.win").length, 3, "每題只有比較貴的那一邊亮起來");

  // 每月：冷氣 900×6×30÷1000 = 162 度 324 元；冰箱 150×24×30÷1000 = 108 度 216 元；吹風機 1200×0.2×30÷1000 = 7.2 度 14.4 元
  const rows = screen.$$(".eb-rr").map(r => screen.text(r).replace(/\s+/g, " "));
  assert.equal(rows.length, 3);
  assert.match(rows[0], /^1\s*冷氣\s*900W×6h\s*324 元$/);
  assert.match(rows[1], /^2\s*冰箱\s*150W×24h\s*216 元$/);
  assert.match(rows[2], /^3\s*吹風機\s*1200W×0\.2h\s*14\.4 元$/);
  assert.match(screen.text(), /每月（30 天）電費・共 3 筆/);
  // 長條：第一名 100%，冰箱 108 / 162 = 66.67%
  const widths = screen.$$(".eb-rr .fill").map(f => parseFloat(f.getAttribute("style").match(/width:([\d.]+)%/)[1]));
  assert.equal(widths[0], 100);
  assert.ok(Math.abs(widths[1] - 66.667) < 0.01, `冰箱的長條是 ${widths[1]}%`);
  assert.equal(screen.$$(".eb-rr.top").length, 1);
});

test("電費投影：排行最多列 8 筆但筆數照實寫；公布了卻沒人送出時有說明；沒人猜的題目是 0%", async () => {
  const many = open({ seats: 10, pageState: { open: false, published: true } });
  for (let seat = 1; seat <= 10; seat++) many.answer("p" + seat, PAGE, { guesses: [], mine: mine("電器" + seat, seat * 100, 1) });
  const a = await openTeacher({ room: many, mode: "screen" });
  const rows = a.$$(".eb-rr").map(r => a.text(r));
  assert.equal(rows.length, 8);
  assert.match(rows[0], /電器10\s*1000W×1h\s*60 元/); // 1000 × 1 × 30 ÷ 1000 = 30 度 60 元
  assert.match(rows[7], /電器3\s*300W×1h\s*18 元/);
  assert.match(a.text(), /共 10 筆/);

  const none = await openTeacher({ room: open({ pageState: { open: false, published: true } }), mode: "screen" });
  assert.match(none.text(), /還沒有人送出自己家的電器。/);
  assert.equal(none.$$(".eb-sq").filter(q => /猜對\s*0%/.test(none.text(q))).length, 3);
});

test("電費：資料列的摘要寫出猜對幾題、每天與每月的度數和電費", async () => {
  const t = await openTeacher({ room: open() });
  const sum = d => t.run(`TOOLS.elecbill.summary(pageById(802, "${PAGE}"), ${JSON.stringify(d)})`);
  const guesses = [{ i: 0, pick: "a", ok: true }, { i: 1, pick: "b", ok: false }, { i: 2, pick: "a", ok: true }];
  assert.equal(sum({ guesses, mine: { name: "冷氣", w: 900, h: 6, kwh: 5.4, cost: 10.8 } }), "猜對 2/3・冷氣 900W×6h：每天 5.4 度 10.8 元，每月 162 度 324 元");
  assert.equal(sum({ guesses: guesses.slice(0, 1) }), "猜對 1/1");
  assert.equal(sum({ guesses: [], mine: { name: "", w: 0, h: 0, kwh: 0, cost: 0 } }), "");
});
