/* 獨立研究課程的頁面工具（js/tools/research.js）：rquiz 小測、rform 表單、rdata 資料表、rchart 圖表、rshow 發表。
   測的是學生作答的判定（答對幾題、哪些欄位算填好、平均怎麼算、對答案的容許範圍）、什麼時候能送出、
   送出的參數，以及老師端（檢核、發下各組作答、輪到哪一組）和投影的統計。
   投影與控制台的小測答案顯示在 tests/quiz-console.test.cjs 已經測過，這裡不重複。
   平均、範圍等預期值都是手算的。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const sends = s => s.rpc.of("lesson_save").map(a => a.p_send);
const ans = (s, i, v) => s.click(`[data-op="ans"][data-i="${i}"][data-v="${v}"]`);
const sendBtn = s => s.$('[data-op="send"]');
const plain = v => JSON.parse(JSON.stringify(v));
/* 底部固定列會擋掉 0.65 秒內的連按，所以每按一次先等一下 */
const dock = async (t, sel) => { await t.tick(700); await t.click(`.nb-dock ${sel}`); };

/* ================= rquiz 小測 ================= */

test("自學小測：每題都選了才能送出；送出後馬上看到答對幾題與說明，不能再改", async () => {
  const room = classroom({ lesson: 7071, page: "r71-self", seats: 6 });
  const s = await openStudent({ room, seat: 2 });
  assert.equal(sendBtn(s).disabled, true);
  await ans(s, 0, 0);                                  // 平均 300：對
  await ans(s, 1, 0);                                  // 範圍選成 20：錯（答案是 40）
  await ans(s, 2, 0);                                  // 甲組比較穩定：對
  assert.equal(sendBtn(s).disabled, true, "還有一題沒選");
  await s.act("tool", null, { data: { op: "send" } });
  assert.equal(s.toasts().at(-1), "還有題目沒選");
  assert.equal(s.rpc.of("lesson_save").filter(a => a.p_send).length, 0);
  await ans(s, 3, 1);                                  // 寫 287：對
  assert.equal(sendBtn(s).disabled, false);
  assert.equal(s.$$("button.right, button.wrong").length, 0, "送出前看不到對錯");
  assert.doesNotMatch(s.text(), /320 − 280 = 40/);
  await s.click({ text: "送出" });
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "p");
  assert.deepEqual(saved.p_value, { a: { 0: 0, 1: 0, 2: 0, 3: 1 }, done: true });
  assert.match(s.text(), /答對 3／4 題。看一下錯的那一題下面的說明/);
  assert.match(s.text(), /先做完的人：算算看：乙組的平均是多少？/);
  assert.match(s.text(), /320 − 280 = 40。/);
  assert.deepEqual(s.$$("button.wrong").map(b => b.textContent), ["20"]);
  assert.deepEqual(s.$$('[data-i="1"].right').map(b => b.textContent), ["✓ 40"]);
  assert.equal(s.$$('[data-op="ans"]').length, 12);
  assert.ok(s.$$('[data-op="ans"]').every(b => b.disabled), "送出後不能改答案");
  assert.equal(sendBtn(s), null);
  await s.act("tool", "1", { data: { op: "ans", i: "1" } });
  await s.tick(2000);
  assert.deepEqual(sends(s).filter(Boolean), [true], "硬點也不會再存");
});

test("自學小測：全對時只說答對題數，不叫他看錯的那一題", async () => {
  const s = await openStudent({ room: classroom({ lesson: 7071, page: "r71-self", seats: 6 }), seat: 2 });
  for (const [i, v] of [[0, 0], [1, 1], [2, 0], [3, 1]]) await ans(s, i, v);
  await s.click({ text: "送出" });
  assert.match(s.text(), /答對 4／4 題。/);
  assert.doesNotMatch(s.text(), /看一下錯的那一題/);
  assert.ok(s.$(".banner.ok"));
});

test("一般小測：送出後還看不到答案，老師公布才出現；公布前可以改答案再送", async () => {
  const room = classroom({ lesson: 7071, page: "r71-trust", seats: 6 });
  const s = await openStudent({ room, seat: 2 });
  for (const [i, v] of [[0, 0], [1, 0], [2, 1], [3, 1]]) await ans(s, i, v);
  await s.click({ text: "送出" });
  assert.deepEqual(room.row("r71-trust", "p2").sent, { a: { 0: 0, 1: 0, 2: 1, 3: 1 }, done: true });
  assert.equal(s.$$("button.right, button.wrong").length, 0);
  assert.doesNotMatch(s.text(), /「太低」不是理由/);
  await ans(s, 1, 1);                                  // 改第 2 題
  await s.click({ text: "送出" });
  assert.deepEqual(room.row("r71-trust", "p2").sent.a, { 0: 0, 1: 1, 2: 1, 3: 1 });
  room.patch(st => { st.pages["r71-trust"].published = true; });
  await s.tick(1500);
  assert.equal(s.$$("button.right").length, 4);
  assert.equal(s.$$("button.wrong").length, 0);
  assert.match(s.text(), /「太低」不是理由/);
});

test("一般小測：控制台的進度列出每題答對率（只算已送出的人）", async () => {
  const room = classroom({ lesson: 7071, page: "r71-trust", seats: 6 });
  room.answer("p1", "r71-trust", { a: { 0: 0, 1: 1, 2: 1, 3: 1 }, done: true });     // 全對
  room.answer("p2", "r71-trust", { a: { 0: 0, 1: 0, 2: 1, 3: 0 }, done: true });     // 第 2、4 題錯
  room.answer("p3", "r71-trust", { a: { 0: 1, 1: 0, 2: 1, 3: 0 }, done: true });     // 第 1、2、4 題錯
  room.answer("p4", "r71-trust", { a: { 0: 1, 1: 0, 2: 0, 3: 0 } }, { sent: false }); // 還沒送出，不算
  const t = await openTeacher({ room });
  await t.click('[data-act="sheet"][data-v="progress"]');   // 底部「已交幾人」那一顆：班級進度
  const text = t.text();
  assert.match(text, /班級進度/);
  assert.match(text, /1\. [^%]*67% 答對/);                      // 第 1 題 3 人裡 2 人對
  assert.match(text, /2\. [^%]*33% 答對/);             // 第 2 題 1 人對
  assert.match(text, /3\. [^%]*100% 答對/);
  assert.match(text, /已送出 3 人。答對率最低的那一題先講。/);
});

/* ================= rform 表單 ================= */

test("表單：清單欄位要填到最少條數才能送出，只打空白不算", async () => {
  const room = classroom({ lesson: 7041, page: "r41-unfair", seats: 6 });
  const s = await openStudent({ room, seat: 2 });
  const fill = (i, text) => s.type(`#rs-r41-unfair-list-${i}`, text);
  await fill(0, "丟的人不一樣");
  await fill(1, "飛機大小不一樣");
  await fill(2, "   ");
  await fill(4, "一個在室內一個在室外");
  await s.click({ text: "送出" });
  assert.equal(s.toasts().at(-1), "還沒填：不公平的地方（至少寫四個）");
  assert.equal(sends(s).filter(Boolean).length, 0, "只有三條有字，不能送");
  await fill(3, "丟的力道不一樣");
  await s.click({ text: "送出" });
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "p");
  assert.deepEqual(saved.p_value, { list: ["丟的人不一樣", "飛機大小不一樣", "   ", "丟的力道不一樣", "一個在室內一個在室外"] });
});

test("表單：數字欄位存成數字，0 也算有填；清空存成 null 而且不能送", async () => {
  const room = classroom({ lesson: 7051, page: "r51-meas", seats: 6 });
  const s = await openStudent({ room, seat: 2 });
  await s.type("#rs-r51-meas-how", "從起點線量到機頭");
  await s.click({ text: "送出" });
  assert.equal(s.toasts().at(-1), "還沒填：我量到的距離（公分）");
  await s.type("#rs-r51-meas-v", "0");
  await s.click({ text: "送出" });
  assert.deepEqual(s.rpc.last("lesson_save").p_value, { v: 0, how: "從起點線量到機頭" });
  assert.equal(s.rpc.last("lesson_save").p_send, true);
  await s.type("#rs-r51-meas-v", "203.5");
  await s.tick(900);
  assert.equal(s.rpc.last("lesson_save").p_value.v, 203.5);
  await s.type("#rs-r51-meas-v", "");
  await s.tick(900);
  assert.equal(s.rpc.last("lesson_save").p_value.v, null);
  const before = sends(s).filter(Boolean).length;
  await s.click({ text: "送出" });
  assert.equal(sends(s).filter(Boolean).length, before, "清空後不能再送");
});

test("表單：投影把全班量到的數字由小到大排，算出最小、最大與相差（只算已送出的）", async () => {
  const room = classroom({ lesson: 7051, page: "r51-meas", seats: 6 });
  room.answer("p1", "r51-meas", { v: 195, how: "a" });
  room.answer("p2", "r51-meas", { v: 203.5, how: "b" });
  room.answer("p3", "r51-meas", { v: 180, how: "c" });
  room.answer("p4", "r51-meas", { v: 999, how: "還沒送出" }, { sent: false });
  const screen = await openTeacher({ room, mode: "screen" });
  assert.deepEqual(screen.$$(".rs-nums span").map(e => e.textContent), ["180", "195", "203.5"]);
  assert.match(screen.text(), /已送出 3 人・最小 180・最大 203\.5・相差 23\.5/);
  const empty = await openTeacher({ room: classroom({ lesson: 7051, page: "r51-meas", seats: 6 }), mode: "screen" });
  assert.match(empty.text(), /已送出 0 人/);
  assert.doesNotMatch(empty.text(), /最小/);
});

test("表單（小組檢核）：五項都勾才能送出，再按一次取消；老師的檢核結果與評語會出現在學生和投影上", async () => {
  const PAGE = "r61-check";
  const room = classroom({ lesson: 7061, page: PAGE, seats: 6, reps: { [PAGE]: { 1: 1, 2: 4 } } });
  const s = await openStudent({ room, seat: 1 });
  assert.match(s.text(), /這一頁由你填寫、送出。/);
  const ticks = () => s.$$('[data-op="tick"]');
  for (const id of ["r1", "r2", "r3", "r4"]) await s.type(`#rs-${PAGE}-${id}`, id + " 號");
  for (let i = 0; i < 4; i++) await s.click(ticks()[i]);
  await s.click({ text: "送出" });
  assert.equal(s.toasts().at(-1), "還沒填：開工前檢查（全部做到才能送出）");
  await s.click(ticks()[4]);
  await s.click(ticks()[0]);                           // 第一項再按一次 → 取消
  assert.equal(ticks()[0].getAttribute("aria-pressed"), "false");
  await s.click({ text: "送出" });
  assert.equal(sends(s).filter(Boolean).length, 0, "少一項還是不能送");
  await s.click(ticks()[0]);
  await s.click({ text: "送出" });
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "g");
  assert.equal(saved.p_value.chk.length, 5);
  assert.equal(saved.p_value.chk.at(-1), "飛機摺好，而且每一架都編號了", "取消再勾的那一項排到最後");
  assert.equal(saved.p_value.r3, "r3 號");

  // 組員只能看
  const member = await openStudent({ room, seat: 2 });
  assert.match(member.text(), /這一頁由 1 號填寫和送出/);
  assert.equal(member.$$('[data-op="tick"], [data-rk]').length, 9);
  assert.ok(member.$$('[data-op="tick"], [data-rk]').every(e => e.disabled));
  assert.equal(sendBtn(member).disabled, true);

  // 老師檢核
  const t = await openTeacher({ room });
  await t.type(`#rsv-${PAGE}-1`, "起點線再貼直一點");
  await t.click('[data-op="no"][data-g="1"]');
  let vd = plain(room.session.state.pages[PAGE].verdict);
  assert.equal(vd[1].ok, false);
  assert.equal(vd[1].note, "起點線再貼直一點");
  assert.equal(typeof vd[1].t, "number");
  let screen = await openTeacher({ room, mode: "screen" });
  assert.deepEqual(screen.$$(".rs-lights span").map(e => e.textContent.replace(/\s+/g, " ")), ["第 1 組 再檢查", "第 2 組 填寫中"]);
  await s.blur();                                      // 游標還在輸入框裡時畫面不重畫
  await s.tick(1500);
  assert.match(s.text(), /老師檢核（[^）]*）：請再檢查。\s*起點線再貼直一點/);
  await t.click('[data-op="ok"][data-g="1"]');
  vd = plain(room.session.state.pages[PAGE].verdict);
  assert.equal(vd[1].ok, true);
  screen = await openTeacher({ room, mode: "screen" });
  assert.equal(screen.$(".rs-lights span").textContent.replace(/\s+/g, " "), "第 1 組 ✓ 通過");
  await s.tick(1500);
  assert.match(s.text(), /通過，可以開始。/);
});

test("表單（互看）：老師發下後，每組看到下一組的作答（最後一組看第 1 組），欄位存成「代號@組別」", async () => {
  const PAGE = "r42-peer";
  const reps = { [PAGE]: { 1: 1, 2: 4, 3: 7 }, "r42-plan": { 1: 1, 2: 4, 3: 7 } };
  const room = classroom({ lesson: 7042, page: PAGE, seats: 9, reps });
  const plan = g => ({ iv: "機翼", q: `第 ${g} 組的問題？`, levels: ["甲", "乙"], dv: "距離（公分）", ctrl: ["a", "b", "c"] });
  room.answer("g1", "r42-plan", plan(1));
  room.answer("g2", "r42-plan", plan(2));
  const s3 = await openStudent({ room, seat: 7 });     // 第 3 組代表
  assert.match(s3.text(), /等老師發下別組的作答。/);
  assert.equal(sendBtn(s3), null);

  const t = await openTeacher({ room });
  await dock(t, '[data-op="share"]');
  assert.equal(t.toasts().at(-1), "已發下各組作答");
  const share = plain(room.session.state.pages[PAGE].share);
  assert.deepEqual(Object.keys(share), ["1", "2", "3"]);
  assert.deepEqual(share[2], plan(2));
  assert.deepEqual(share[3], {}, "沒寫計畫的組發下去是空的");

  await s3.tick(1500);
  assert.match(s3.text(), /第 1 組在「本組的研究計畫」的作答/, "最後一組繞回去看第 1 組");
  assert.match(s3.text(), /第 1 組的問題？/);
  assert.doesNotMatch(s3.text(), /第 2 組的問題？/);
  await s3.click('[data-op="pick"][data-k="isq@1"][data-v="是"]');
  await s3.type('[data-rk="miss@1"]', "都有");
  await s3.click({ text: "送出" });
  assert.equal(s3.toasts().at(-1), "還沒填：給他們一個具體的建議");
  await s3.type('[data-rk="tip@1"]', "條件名稱寫短一點");
  await s3.click({ text: "送出" });
  const saved = s3.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.deepEqual(saved.p_value, { "isq@1": "是", "miss@1": "都有", "tip@1": "條件名稱寫短一點" });

  const s1 = await openStudent({ room, seat: 1 });     // 第 1 組看第 2 組
  assert.match(s1.text(), /第 2 組在「本組的研究計畫」的作答/);
  assert.ok(s1.$('[data-rk="tip@2"]'));
  const s2 = await openStudent({ room, seat: 4 });     // 第 2 組看第 3 組（沒有作答）
  assert.match(s2.text(), /第 3 組在「本組的研究計畫」的作答\s*這一組還沒有作答。/);
});

test("表單（互看兩組）：照組別順序看後面兩組，繞回第 1 組；全班只有兩組時只看另一組，不會看到自己組", async () => {
  const WALK = "r72-walk";
  const chart = g => ({ type: "bar", title: `第 ${g} 組的圖`, x: "條件", y: "距離" });   // 發下去的內容；這裡只看「看到哪幾組」
  const seen = s => s.$$(".rs-ctx h4").map(h => h.textContent.match(/第 (\d+) 組/)[1]);
  const fields = s => s.$$("[data-rk]").map(el => el.dataset.rk);

  // 三組、每人看兩組
  const three = classroom({ lesson: 7072, page: WALK, seats: 9, pageState: { open: true, share: { 1: chart(1), 2: chart(2), 3: chart(3) } } });
  const g1 = await openStudent({ room: three, seat: 2 });
  assert.deepEqual(seen(g1), ["2", "3"]);
  assert.deepEqual(fields(g1), ["see@2", "ask@2", "see@3", "ask@3"]);
  const g3 = await openStudent({ room: three, seat: 8 });
  assert.deepEqual(seen(g3), ["1", "2"], "最後一組繞回去從第 1 組看起");
  const g2 = await openStudent({ room: three, seat: 5 });
  assert.deepEqual(seen(g2), ["3", "1"]);

  // 只有兩組：要看的組數（2）不比別組的數目（1）少，就只看另一組
  const two = classroom({ lesson: 7072, page: WALK, seats: 6, pageState: { open: true, share: { 1: chart(1), 2: chart(2) } } });
  const a = await openStudent({ room: two, seat: 2 });
  assert.deepEqual(seen(a), ["2"]);
  assert.deepEqual(fields(a), ["see@2", "ask@2"]);
  assert.match(a.text(), /第 2 組在「畫我們的圖」的作答/);
  assert.doesNotMatch(a.text(), /第 1 組在「/, "看不到自己組的作答");
  const b = await openStudent({ room: two, seat: 5 });
  assert.deepEqual(seen(b), ["1"]);
  // 只填看得到的那一組就能送出
  await b.type('[data-rk="see@1"]', "橫軸是條件");
  await b.type('[data-rk="ask@1"]', "單位是什麼");
  await b.click({ text: "送出" });
  const saved = b.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.deepEqual(saved.p_value, { "see@1": "橫軸是條件", "ask@1": "單位是什麼" });
});

/* ================= rdata 資料表 ================= */

const DATA61 = "r61-data";
function room61(o = {}) {
  // 上一堂的計畫帶進來：四個條件裡有一格空白
  const rs = { 1: { "r42-plan": { levels: ["0 個", "1 個", " ", "2 個"] } } };
  return classroom({ lesson: 7061, page: DATA61, seats: 6, reps: { [DATA61]: { 1: 1, 2: 4 } }, state: { rs }, ...o });
}

test("資料表：條件名稱從計畫帶入（空白的不要）；記一筆就送出，數字不能是空的或負的", async () => {
  const room = room61();
  const s = await openStudent({ room, seat: 1 });
  assert.deepEqual(s.$$("[data-cond]").map(i => i.value), ["0 個", "1 個", "2 個"]);
  const add = () => s.click({ text: "記下這一筆" });
  await add();
  assert.equal(s.toasts().at(-1), "先輸入量到的數字");
  await s.type(`#rs-${DATA61}-val`, "-5");
  await add();
  assert.equal(s.toasts().at(-1), "先輸入量到的數字");
  assert.equal(s.rpc.of("lesson_save").length, 0);

  await s.click('[data-op="selc"][data-v="1"]');
  await s.type(`#rs-${DATA61}-val`, "350");
  await s.type(`#rs-${DATA61}-note`, "撞到書包");
  await add();
  let saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true, "每記一筆就直接送出，不是草稿");
  assert.equal(saved.p_kind, "g");
  assert.deepEqual(saved.p_value.conds, ["0 個", "1 個", "2 個"]);
  assert.equal(saved.p_value.trials.length, 1);
  const { t, ...trial } = saved.p_value.trials[0];
  assert.deepEqual(trial, { c: 1, v: 350, n: "撞到書包" });
  assert.equal(t, s.now(), "記下當時的時間");
  assert.equal(s.$$("[data-cond]").length, 0, "開始記錄後條件就不能改");
  assert.deepEqual(s.$$('[data-op="selc"]').map(b => b.textContent), ["0 個（0／5）", "1 個（1／5）", "2 個（0／5）"]);

  await s.type(`#rs-${DATA61}-val`, "0");              // 0 公分是合法的數字
  await add();
  saved = s.rpc.last("lesson_save");
  assert.deepEqual(saved.p_value.trials.map(x => [x.c, x.v]), [[1, 350], [1, 0]]);
  assert.match(s.text(), /第 2 次\s*0 公分/);
});

test("資料表：條件名稱沒填完不能記；加註要有內容，會接在原本的備註後面，數字本身不變", async () => {
  const room = classroom({ lesson: 7061, page: DATA61, seats: 6, reps: { [DATA61]: { 1: 1, 2: 4 } } });
  const s = await openStudent({ room, seat: 1 });
  assert.deepEqual(s.$$("[data-cond]").map(i => i.value), ["", "", ""], "沒有計畫可帶，先給三格空的");
  assert.equal(s.$('[data-op="add"]').disabled, true);
  await s.click('[data-op="delc"]');
  assert.equal(s.$$("[data-cond]").length, 2);
  assert.equal(s.$('[data-op="delc"]').disabled, true, "至少要兩個條件");
  await s.type(`#rs-${DATA61}-cond-0`, "短翼");
  await s.type(`#rs-${DATA61}-cond-1`, "長翼");
  assert.equal(s.$('[data-op="add"]').disabled, true, "打字時畫面不重畫");
  await s.click('[data-op="addc"]');                  // 多一個空的條件 → 又不能記了
  assert.equal(s.$$("[data-cond]").length, 3);
  assert.equal(s.$('[data-op="add"]').disabled, true);
  await s.click('[data-op="delc"]');
  assert.equal(s.$('[data-op="add"]').disabled, false);
  await s.type(`#rs-${DATA61}-val`, "412");
  await s.type(`#rs-${DATA61}-note`, "手滑");
  await s.click({ text: "記下這一筆" });
  await s.click('[data-op="note"][data-i="0"]');
  assert.equal(s.toasts().at(-1), "先寫要加註的內容");
  await s.type(`#rs-${DATA61}-rn-0`, "其實是 421");
  await s.click('[data-op="note"][data-i="0"]');
  const trial = s.rpc.last("lesson_save").p_value.trials[0];
  assert.equal(trial.n, "手滑；其實是 421");
  assert.equal(trial.v, 412);
  assert.equal(s.$$('[data-op="exc"]').length, 0, "這一頁不能標不採用");
});

const DATA71 = "r71-data";
/* 上一堂帶進來的原始資料：0 個迴紋針 300、310、290、100（撞到牆）；1 個迴紋針 400、421 */
const SEED = {
  conds: ["0 個", "1 個"],
  trials: [{ c: 0, v: 300, n: "", t: 1 }, { c: 0, v: 310, n: "", t: 2 }, { c: 1, v: 400, n: "", t: 3 }, { c: 0, v: 290, n: "", t: 4 }, { c: 0, v: 100, n: "撞到牆", t: 5 }, { c: 1, v: 421, n: "", t: 6 }]
};
const room71 = () => classroom({ lesson: 7071, page: DATA71, seats: 6, reps: { [DATA71]: { 1: 1, 2: 4 } }, state: { rs: { 1: { "r62-data": SEED } } } });
const statRows = (s, table = ".rs-tb") => s.$(table).querySelectorAll("tbody tr").map(tr => tr.querySelectorAll("td").map(td => td.textContent).join(" "));

test("整理資料：先自己算平均，差 1 以內算對；算對才看得到摘要表（平均、最大、最小、範圍）", async () => {
  const room = room71();
  const s = await openStudent({ room, seat: 1 });
  assert.equal(s.$('[data-op="add"]'), null, "這一頁不能再新增資料");
  assert.match(s.text(), /先自己算：「0 個」的平均是多少？/);
  assert.doesNotMatch(s.text(), /資料摘要表/);
  const check = async v => { await s.type(`#rs-${DATA71}-calc`, v); await s.click({ text: "對答案" }); };
  await s.click({ text: "對答案" });
  assert.equal(s.toasts().at(-1), "先輸入你們算的平均");
  // 0 個：(300 + 310 + 290 + 100) ÷ 4 = 250
  await check("252");
  assert.match(s.text(), /你們算的是 252，不太對。/);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.calc, { v: 252, ok: false });
  assert.doesNotMatch(s.text(), /資料摘要表/);
  await check("251");
  assert.deepEqual(s.rpc.last("lesson_save").p_value.calc, { v: 251, ok: true });
  assert.equal(s.rpc.last("lesson_save").p_send, true);
  assert.match(s.text(), /資料摘要表/);
  // 條件 次數 平均 最大 最小 最大−最小；1 個：(400 + 421) ÷ 2 = 410.5 → 四捨五入 411
  assert.deepEqual(statRows(s), ["0 個 4 250 310 100 210", "1 個 2 411 421 400 21"]);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.trials, SEED.trials, "帶進來的原始資料原封不動");
});

test("整理資料：不採用一定要寫理由；不採用的那一筆不進平均，原始數字還留著，也可以改回採用", async () => {
  const room = room71();
  room.answer("g1", DATA71, { ...SEED, calc: { v: 250, ok: true } });
  const s = await openStudent({ room, seat: 1 });
  assert.deepEqual(statRows(s), ["0 個 4 250 310 100 210", "1 個 2 411 421 400 21"]);
  await s.click('[data-op="exc"][data-i="4"]');
  assert.equal(s.toasts().at(-1), "不採用一定要寫理由，而且理由要是當時記下的狀況");
  assert.equal(room.row(DATA71, "g1").sent.trials[4].x, undefined);
  await s.type(`#rs-${DATA71}-rn-4`, "備註有寫撞到牆");
  await s.click('[data-op="exc"][data-i="4"]');
  const saved = s.rpc.last("lesson_save").p_value;
  assert.deepEqual(saved.trials[4], { c: 0, v: 100, n: "撞到牆", t: 5, x: "備註有寫撞到牆" });
  assert.equal(saved.trials.length, 6, "不採用不是刪掉");
  // 0 個剩 300、310、290：平均 300、範圍 20
  assert.deepEqual(statRows(s), ["0 個 3 300 310 290 20", "1 個 2 411 421 400 21"]);
  assert.match(s.text(), /不含標成「不採用」的資料/);
  assert.match(s.text(), /不採用：備註有寫撞到牆/);
  assert.deepEqual(statRows(s, "details .rs-tb"), ["0 個 4 250 310 100 210", "1 個 2 411 421 400 21"], "另外看得到全部都採用時的結果");

  // 投影：各組筆數、每個條件幾次、平均（不含不採用的）
  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /第 1 組\s*共 6 筆/);
  assert.deepEqual(screen.$(".rs-card").querySelectorAll("tr").map(tr => tr.textContent.replace(/\s+/g, " ")), ["0 個●●●●○平均 300", "1 個●●○○○平均 411"]);

  await s.click('[data-op="inc"][data-i="4"]');
  assert.equal("x" in s.rpc.last("lesson_save").p_value.trials[4], false);
  assert.deepEqual(statRows(s), ["0 個 4 250 310 100 210", "1 個 2 411 421 400 21"]);
});

/* ================= rchart 圖表 ================= */

const CHART = "r72-chart";
const room72 = rs => classroom({ lesson: 7072, page: CHART, seats: 6, reps: { [CHART]: { 1: 1, 2: 4 } }, state: { rs } });

test("圖表：圖的種類、標題、兩個軸名稱都有才能送出；圖用平均值畫（不含不採用的資料）", async () => {
  const data = { conds: SEED.conds, trials: SEED.trials.map((t, i) => i === 4 ? { ...t, x: "撞到牆" } : t) };
  const room = room72({ 1: { "r71-data": data } });
  const s = await openStudent({ room, seat: 1 });
  assert.match(s.text(), /先選圖的種類。/);
  await s.type(`[data-rk="title"]`, "迴紋針數量對飛行距離的影響");
  await s.type(`[data-rk="x"]`, "迴紋針數量（個）");
  await s.click({ text: "送出" });
  assert.equal(s.toasts().at(-1), "圖的種類、標題和兩個軸的名稱都要有");
  await s.click('[data-op="type"][data-v="line"]');
  await s.click({ text: "送出" });
  assert.equal(s.toasts().at(-1), "圖的種類、標題和兩個軸的名稱都要有", "還差縱軸名稱");
  assert.equal(sends(s).filter(Boolean).length, 0);
  assert.ok(s.$("svg.rs-chart polyline"), "折線圖");
  await s.type(`[data-rk="y"]`, "平均飛行距離（公分）");
  await s.click('[data-op="chk"][data-v="3"]');
  await s.click({ text: "送出" });
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "g");
  assert.deepEqual(saved.p_value, {
    type: "line", title: "迴紋針數量對飛行距離的影響", x: "迴紋針數量（個）", y: "平均飛行距離（公分）",
    checks: [null, null, null, true],
    // 0 個：(300 + 310 + 290) ÷ 3 = 300；1 個：(400 + 421) ÷ 2 = 410.5
    snap: { conds: ["0 個", "1 個"], means: [300, 410.5], ns: [3, 2], unit: "公分" }
  });
  const labels = s.$("svg.rs-chart").querySelectorAll("text").map(e => e.textContent);
  assert.ok(labels.includes("411") && labels.includes("300"), "圖上的數字四捨五入到整數");
  assert.ok(labels.includes("每個條件 3、2 次的平均"));
  await s.click('[data-op="type"][data-v="bar"]');
  assert.equal(s.$$("svg.rs-chart rect[rx]").length, 2, "長條圖：一個條件一條");
  assert.equal(s.$("svg.rs-chart polyline"), null);
});

test("圖表：找不到本組的資料表時說明原因，不出現送出按鈕", async () => {
  const s = await openStudent({ room: room72({ 2: { "r71-data": SEED } }), seat: 1 });   // 只有第 2 組有帶入
  assert.match(s.text(), /找不到你們的資料表。/);
  assert.equal(sendBtn(s), null);
});

/* ================= rshow 發表 ================= */

test("發表：老師點一組上台，投影換成那一組的作答；台下寫優點和問題都要有才能送；上台的組不用寫", async () => {
  const PAGE = "r42-talk";
  const room = classroom({ lesson: 7042, page: PAGE, seats: 6, reps: { "r42-plan": { 1: 1, 2: 4 } } });
  room.answer("g2", "r42-plan", { iv: "機翼", q: "機翼長度會不會影響飛行距離？", levels: ["短", "長"], dv: "距離", ctrl: ["a", "b", "c"] });
  const s1 = await openStudent({ room, seat: 2 });     // 第 1 組，台下
  const s2 = await openStudent({ room, seat: 5 });     // 第 2 組，等一下上台
  assert.match(s1.text(), /等老師點第一組上台。/);

  const t = await openTeacher({ room });
  assert.equal(t.$('.nb-dock [data-op="fb"]').disabled, true, "還沒有組上台，不能收回饋");
  await dock(t, '[data-op="now"][data-g="2"]');
  const st = () => plain(room.session.state.pages[PAGE]);
  assert.equal(st().now, "2");
  assert.equal(st().cur["r42-plan"].q, "機翼長度會不會影響飛行距離？");
  let screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /第 2 組報告/);
  assert.match(screen.text(), /機翼長度會不會影響飛行距離？/);

  await s1.tick(1500);
  await s2.tick(1500);
  assert.match(s2.text(), /輪到你們上台。/);
  assert.equal(sendBtn(s2), null);
  assert.match(s1.text(), /現在報告：第 2 組/);
  await s1.type('[data-fb="good"]', "問題寫成問句");
  await s1.click({ text: "送出給第 2 組的回饋" });
  assert.equal(s1.toasts().at(-1), "優點和問題都要寫");
  assert.equal(sends(s1).filter(Boolean).length, 0);
  await s1.type('[data-fb="ask"]', "誰負責丟？");
  await s1.click({ text: "送出給第 2 組的回饋" });
  const saved = s1.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "p");
  assert.deepEqual(saved.p_value, { 2: { good: "問題寫成問句", ask: "誰負責丟？" } });
  assert.match(s1.text(), /已經給過回饋的組：2/);

  // 另一位只寫了問題、沒寫優點：不算一則回饋
  room.answer("p3", PAGE, { 2: { ask: "為什麼選機翼？" } }, { sent: false });
  await dock(t, '[data-op="fb"]');
  assert.deepEqual(st().fbs, { 2: [{ good: "問題寫成問句", ask: "誰負責丟？" }] });
  assert.equal(st().showFb, true);
  screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /給第 2 組的回饋/);
  assert.match(screen.text(), /👍 問題寫成問句\s*❓ 誰負責丟？/);
  await s2.tick(1500);
  assert.match(s2.text(), /同學給你們的回饋\s*👍 問題寫成問句\s*❓ 誰負責丟？/);

  // 換第 1 組上台：第 2 組記成報告過，投影回到作答
  await dock(t, '[data-op="now"][data-g="1"]');
  await s1.blur();
  assert.equal(st().now, "1");
  assert.deepEqual(st().done, ["2"]);
  assert.equal(st().showFb, false);
  assert.equal(t.$('.nb-dock [data-op="now"][data-g="2"]').textContent, "2 組 ✓");
  await s1.tick(1500);
  assert.match(s1.text(), /輪到你們上台。/);
});
