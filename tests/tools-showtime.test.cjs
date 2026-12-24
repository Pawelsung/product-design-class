/* 課堂工具「Show Time 提詞卡」（js/tools/showtime.js，第 6 節 e6-show，小組頁）：
   空格自動帶入（扇葉設計、競賽成績）、自己填的優先、組出來的講稿、什麼時候才能送出、送出的參數、
   提詞模式一句一句走、投影的總覽與大字提詞、老師換組與上下句。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const PAGE = "e6-show";
const REPS = { [PAGE]: { 1: 1, 2: 4 } };   // 第 1 組代表 1 號、第 2 組代表 4 號
/* 第 1 組帶入：扇葉 6 片、PP board、競賽 120 cm／9.5 秒；第 2 組什麼都沒有 */
const AUTO = { fan: { 1: { number: 6, material: "PP board" } }, race: { 1: { dist: 120, time: 9.5 } } };
function room6({ page = { open: true }, fan = AUTO.fan, race = AUTO.race, ...o } = {}) {
  return classroom({ lesson: 806, page: PAGE, seats: 6, reps: REPS, state: { fan, pages: { [PAGE]: page, "e6-race": { scores: race } } }, ...o });
}
const send = s => s.$('.stm-send [data-op="send"]');
const tog = (s, k) => s.click(`[data-op="tog"][data-k="${k}"]`);
const pickBtn = (k, v) => `[data-op="pick"][data-k="${k}"][data-v="${v}"]`;
const CORE4 = [
  { k: "car", text: "This is my headwind car." }, { k: "blades", text: "The fan has 6 blades." },
  { k: "fanmat", text: "I made the fan with PP board." }, { k: "result", text: "My car went 120 cm in 9.5 seconds." }
];

test("Show Time：核心四句預設勾選，空格自動帶入本組的扇葉設計與競賽成績，可以直接送出", async () => {
  const room = room6();
  const s = await openStudent({ room, seat: 1 });
  assert.match(s.text(), /已自動帶入（打勾 ✓ 的格子）：扇葉 6 片・材料 PP board・120 cm・9\.5 秒，可以再改。/);
  assert.deepEqual(s.$$(".stm-card.on .stm-tog").map(b => b.dataset.k), ["car", "blades", "fanmat", "result"]);
  assert.deepEqual(s.$$(".stm-in.auto").map(i => [i.id, i.value]), [["stm-blades-1", "6"], ["stm-fanmat-1", "PP board"], ["stm-result-1", "120"], ["stm-result-3", "9.5"]]);
  assert.equal(s.$$(".stm-card.todo").length, 0);
  assert.equal(send(s).disabled, false);
  await s.click({ text: "Send script送出講稿" });
  const saved = s.rpc.last("lesson_save");
  assert.equal(saved.p_send, true);
  assert.equal(saved.p_kind, "g");
  assert.equal(saved.p_page, PAGE);
  assert.equal(saved.p_slot, PAGE);
  assert.deepEqual(saved.p_value, { on: ["car", "blades", "fanmat", "result"], fill: {}, lines: CORE4 });
  assert.deepEqual(room.row(PAGE, "g1").sent, saved.p_value);
  assert.match(s.text(), /已送出/);
});

test("Show Time：沒有帶入資料時空格要自己填，沒填完不能送出；填的字會進講稿", async () => {
  const s = await openStudent({ room: room6(), seat: 4 });        // 第 2 組沒有任何帶入資料
  assert.match(s.text(), /還沒有帶入的資料，空格請自己填。/);
  assert.equal(send(s).disabled, true);
  assert.match(s.text(), /還有 3 句有空格沒填/);
  assert.equal(s.$$(".stm-card.todo").length, 3);
  await s.type("#stm-blades-1", "4");
  await s.tick(900);
  const draft = s.rpc.last("lesson_save");
  assert.equal(draft.p_send, false);
  assert.deepEqual(draft.p_value.fill, { "blades.1": "4" });
  assert.deepEqual(draft.p_value.lines.map(l => l.text), ["This is my headwind car.", "The fan has 4 blades.", "I made the fan with ___.", "My car went ___ cm in ___ seconds."]);
  await s.type("#stm-fanmat-1", "card paper");
  await s.type("#stm-result-1", "80");
  await tog(s, "helps");                                          // 按一下別的按鈕，畫面才重畫
  assert.match(s.text(), /還有 1 句有空格沒填/, "成績那一句還差秒數");
  assert.equal(send(s).disabled, true);
  await s.type("#stm-result-3", "  12 ");
  await tog(s, "helps");
  assert.equal(send(s).disabled, false);
  assert.doesNotMatch(s.text(), /有空格沒填/);
  await s.click({ text: "Send script送出講稿" });
  assert.deepEqual(s.rpc.last("lesson_save").p_value.lines.map(l => l.text),
    ["This is my headwind car.", "The fan has 4 blades.", "I made the fan with card paper.", "My car went 80 cm in 12 seconds."]);
});

test("Show Time：硬按送出（還有空格）不會送，只提示", async () => {
  const s = await openStudent({ room: room6(), seat: 4 });
  await s.act("tool", null, { data: { op: "send" } });
  assert.deepEqual(s.toasts(), ["還有空格沒填"]);
  assert.equal(s.rpc.of("lesson_save").filter(a => a.p_send).length, 0);
});

test("Show Time：自己填的優先於自動帶入；清空就退回自動帶入的值；一格最多 24 個字", async () => {
  const s = await openStudent({ room: room6(), seat: 1 });
  await s.type("#stm-blades-1", "8");
  assert.equal(s.$("#stm-blades-1").classList.contains("auto"), false, "改過就不再標成自動帶入");
  await s.type("#stm-fanmat-1", "abcdefghijklmnopqrstuvwxyz");                // 26 個字
  await tog(s, "helps");
  assert.match(s.text(), /The fan has 8 blades\./);
  await s.tick(900);
  let v = s.rpc.last("lesson_save").p_value;
  assert.deepEqual(v.fill, { "blades.1": "8", "fanmat.1": "abcdefghijklmnopqrstuvwx" });
  assert.equal(v.lines[1].text, "The fan has 8 blades.");
  assert.equal(v.lines[2].text, "I made the fan with abcdefghijklmnopqrstuvwx.");
  await s.type("#stm-blades-1", "");
  await tog(s, "helps");
  assert.equal(s.$("#stm-blades-1").value, "6");
  assert.ok(s.$("#stm-blades-1").classList.contains("auto"));
  assert.equal(send(s).disabled, false, "清空後用帶入的 6 片，不算沒填");
  await s.tick(900);
  v = s.rpc.last("lesson_save").p_value;
  assert.equal(v.lines.find(l => l.k === "blades").text, "The fan has 6 blades.");
});

test("Show Time：空格只打空白不算自己填的——有帶入資料就退回帶入的值，沒有就還是沒填", async () => {
  // 第 1 組有帶入（6 片）：把格子改成幾個空白
  const s = await openStudent({ room: room6(), seat: 1 });
  await s.type("#stm-blades-1", "   ");
  await tog(s, "helps");
  assert.equal(s.$("#stm-blades-1").value, "6");
  assert.ok(s.$("#stm-blades-1").classList.contains("auto"), "還是標成自動帶入");
  assert.doesNotMatch(s.text(), /有空格沒填/);
  assert.equal(send(s).disabled, false);
  await s.tick(900);
  const v = s.rpc.last("lesson_save").p_value;
  assert.equal(v.lines.find(l => l.k === "blades").text, "The fan has 6 blades.");

  // 第 2 組沒有帶入：四格都只打空白，等於都沒填
  const none = await openStudent({ room: room6(), seat: 4 });
  for (const id of ["#stm-blades-1", "#stm-fanmat-1", "#stm-result-1", "#stm-result-3"]) await none.type(id, "  ");
  await tog(none, "helps");
  assert.match(none.text(), /還有 3 句有空格沒填/);
  assert.equal(none.$$(".stm-card.todo").length, 3);
  assert.equal(send(none).disabled, true);
  assert.equal(none.$("#stm-blades-1").value, "", "重畫後格子是空的，不留空白");
  await none.tick(900);
  assert.deepEqual(none.rpc.last("lesson_save").p_value.lines.map(l => l.text),
    ["This is my headwind car.", "The fan has ___ blades.", "I made the fan with ___.", "The fan helps the car move against the wind.", "My car went ___ cm in ___ seconds."]);
  await none.act("tool", null, { data: { op: "send" } });
  assert.equal(none.toasts().at(-1), "還有空格沒填");
  assert.equal(none.rpc.of("lesson_save").filter(a => a.p_send).length, 0);
});

test("Show Time：加入的句子照固定順序排；括號選項要選了才算填好，再按一次取消", async () => {
  const s = await openStudent({ room: room6(), seat: 1 });
  assert.equal(s.$$('[data-op="pick"]').length, 12);
  assert.ok(s.$$('[data-op="pick"]').every(b => b.disabled), "還沒加入的句子，選項不能按");
  await tog(s, "better");
  await tog(s, "feel");
  assert.equal(send(s).disabled, true);
  assert.match(s.text(), /還有 2 句有空格沒填/);
  await s.click(pickBtn("feel", "proud"));
  await s.click(pickBtn("better", "gear"));
  assert.equal(s.$(pickBtn("feel", "proud")).getAttribute("aria-pressed"), "true");
  assert.equal(send(s).disabled, false);
  await s.tick(900);
  let v = s.rpc.last("lesson_save").p_value;
  assert.deepEqual(v.on, ["car", "blades", "fanmat", "result", "feel", "better"], "先加 better 再加 feel，講稿還是照句型原本的順序");
  assert.deepEqual(v.lines.slice(4), [{ k: "feel", text: "I feel proud about my car." }, { k: "better", text: "I can make it better by changing the gear." }]);
  assert.deepEqual(v.fill, { "feel.1": "proud", "better.1": "gear" });
  await s.click(pickBtn("feel", "proud"));                        // 再按一次 → 取消
  assert.equal(s.$(pickBtn("feel", "proud")).getAttribute("aria-pressed"), "false");
  assert.equal(send(s).disabled, true);
  await s.tick(900);
  v = s.rpc.last("lesson_save").p_value;
  assert.equal(v.lines[4].text, "I feel (happy/proud/excited) about my car.");
  await tog(s, "feel");                                           // 把這一句拿掉就又可以送
  assert.equal(send(s).disabled, false);
});

test("Show Time：全部句子都拿掉時不能送出、不能播放、不能開提詞", async () => {
  const s = await openStudent({ room: room6(), seat: 1 });
  for (const k of ["car", "blades", "fanmat", "result"]) await tog(s, k);
  assert.equal(s.$$(".stm-card.on").length, 0);
  assert.equal(send(s).disabled, true);
  assert.equal(s.$('[data-op="all"]').disabled, true);
  assert.equal(s.$('[data-op="prompt"]').disabled, true);
  await s.tick(900);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.on, []);
  assert.deepEqual(s.rpc.last("lesson_save").p_value.lines, []);
});

test("Show Time：🔊 念組好的句子；全部播放照順序念", async () => {
  const s = await openStudent({ room: room6(), seat: 1 });
  await s.click('[data-op="say"][data-k="result"]');
  assert.deepEqual([...s.spoken], ["My car went 120 cm in 9.5 seconds."]);
  await s.click('[data-op="all"]');
  assert.deepEqual(s.spoken.slice(1), CORE4.map(l => l.text));
  assert.equal(s.rpc.of("lesson_save").length, 0, "只是聽，不會存檔");
});

test("Show Time：提詞模式一次一句，點畫面往下；最後一句之後是完成畫面，再點一下回到講稿", async () => {
  const s = await openStudent({ room: room6(), seat: 1 });
  await s.click('[data-op="prompt"]');
  const line = () => s.$(".stm-pline b").textContent;
  const pos = () => s.$(".stm-ptop > span").textContent;
  assert.equal(pos(), "1 / 4");
  assert.equal(line(), "This is my headwind car.");
  assert.equal(s.$(".stm-pnext").textContent, "Next：The fan has 6 blades.");
  assert.equal(s.$('[data-op="pprev"]').disabled, true, "第一句沒有上一句");
  await s.click(".stm-prompt");
  await s.click(".stm-prompt");
  await s.click(".stm-prompt");
  assert.equal(pos(), "4 / 4");
  assert.equal(line(), "My car went 120 cm in 9.5 seconds.");
  assert.equal(s.$(".stm-pnext").textContent, "", "最後一句沒有下一句的預告");
  await s.click('[data-op="pprev"]');
  assert.equal(pos(), "3 / 4");
  await s.click(".stm-prompt");
  await s.click(".stm-prompt");
  assert.equal(pos(), "完成");
  assert.equal(line(), "🎉 Great job!");
  await s.click(".stm-prompt");
  assert.equal(s.$(".stm-prompt"), null);
  assert.ok(s.$(".stm-list"), "回到講稿");
  // 中途按關閉也回到講稿，下次從第一句開始
  await s.click('[data-op="prompt"]');
  await s.click(".stm-prompt");
  await s.click('[data-op="pclose"]');
  assert.equal(s.$(".stm-prompt"), null);
  await s.click('[data-op="prompt"]');
  assert.equal(pos(), "1 / 4");
});

test("Show Time：不是代表、或老師還沒開始／已結束時只能看和聽，不能改不能送", async () => {
  const room = room6();
  const member = await openStudent({ room, seat: 2 });
  assert.equal(member.$$(".stm-in, .stm-tog, [data-op=\"pick\"]").length, 28);
  assert.ok(member.$$(".stm-in, .stm-tog, [data-op=\"pick\"]").every(e => e.disabled));
  assert.equal(send(member).disabled, true);
  assert.equal(member.$('[data-op="prompt"]').disabled, false, "組員還是可以開提詞練習");
  await member.act("tool", "feel", { data: { op: "tog", k: "feel" } });
  await member.tick(2000);
  assert.equal(member.rpc.of("lesson_save").length, 0);

  const closed = await openStudent({ room: room6({ page: { open: false, ended: true } }), seat: 1 });
  assert.equal(closed.$$(".stm-in, .stm-tog").length, 16);
  assert.ok(closed.$$(".stm-in, .stm-tog").every(e => e.disabled));
  assert.equal(send(closed).disabled, true);
  await closed.act("tool", null, { data: { op: "send" } });
  await closed.tick(2000);
  assert.equal(closed.rpc.of("lesson_save").length, 0);
});

test("Show Time：投影總覽列出核心句型與各組狀態（已送出幾句、編寫中、還沒開始）", async () => {
  const room = room6({ seats: 9 });
  room.answer("g1", PAGE, { on: ["car", "blades", "feel"], fill: { "feel.1": "happy" }, lines: [] });
  room.answer("g2", PAGE, { on: ["car"], fill: {}, lines: [{ k: "car", text: "This is my headwind car." }] }, { sent: false });
  const screen = await openTeacher({ room, mode: "screen" });
  assert.deepEqual(screen.$$(".stm-sc-core li").map(li => li.textContent),
    ["This is my headwind car.", "The fan has ___ blades.", "I made the fan with ___.", "My car went ___ cm in ___ seconds."]);
  assert.match(screen.text(), /已送出 1 \/ 3 組/);
  assert.deepEqual(screen.$$(".stm-sc-g").map(c => c.textContent.replace(/\s+/g, "")), ["第1組已送出・3句", "第2組編寫中", "第3組還沒開始"]);
});

test("Show Time：投影大字提詞用最新的帶入資料重新組句；句數超過時停在最後一句；沒講稿的組有提示", async () => {
  // 第 1 組送出時成績還是 100 cm／10 秒，之後競賽計分板改成 120 cm／9.5 秒
  const stale = [{ k: "car", text: "This is my headwind car." }, { k: "result", text: "My car went 100 cm in 10 seconds." }];
  const room = room6({ page: { open: true, focus: 1, line: 1 } });
  room.answer("g1", PAGE, { on: ["car", "result"], fill: {}, lines: stale });
  let screen = await openTeacher({ room, mode: "screen" });
  assert.equal(screen.$(".stm-sc-line b").textContent, "My car went 120 cm in 9.5 seconds.");
  assert.equal(screen.$(".stm-sc-line span").textContent, "我的車在＿秒內走了＿公分。");
  assert.equal(screen.$(".stm-sc-prev").textContent, "This is my headwind car.");
  assert.equal(screen.$(".stm-sc-next").textContent, "🎉 最後一句");
  assert.match(screen.$(".stm-sc-h").textContent, /第 1 組 Show Time.*2 \/ 2/);
  assert.equal(screen.$('[data-op="next"]').disabled, true);
  assert.equal(screen.$('[data-op="prev"]').disabled, false);

  room.patch(st => { st.pages[PAGE].line = 7; });
  screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.$(".stm-sc-h").textContent, /2 \/ 2/, "第幾句超過句數時停在最後一句");

  room.patch(st => { st.pages[PAGE].focus = 2; st.pages[PAGE].line = 0; });
  screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /第 2 組還沒有講稿/);
});

test("Show Time：老師選一組就從第一句開始；下一句、上一句不會超出範圍；學生看到輪到自己的提示", async () => {
  const room = room6();
  room.answer("g1", PAGE, { on: ["car", "blades", "fanmat"], fill: {}, lines: CORE4.slice(0, 3) });
  const t = await openTeacher({ room });
  const st = () => room.session.state.pages[PAGE];
  const dock = async sel => { await t.tick(700); await t.click(`.nb-dock ${sel}`); };   // 底部固定列會擋掉 0.65 秒內的連按
  assert.deepEqual(t.$$('.nb-dock [data-op="focus"]').map(b => b.textContent), ["1 組 ✓", "2 組", "總覽"]);
  assert.equal(t.$('.nb-dock [data-op="next"]'), null, "還沒選組，沒有上下句");
  await dock('[data-op="focus"][data-v="1"]');
  assert.equal(st().focus, 1);
  assert.equal(st().line, 0);
  await dock('[data-op="prev"]');
  assert.equal(st().line, 0, "第一句再往前還是第一句");
  await dock('[data-op="next"]');
  assert.equal(st().line, 1);
  assert.equal(t.$('.nb-dock [data-op="next"]').textContent, "下一句（第 2 句）");
  const s = await openStudent({ room, seat: 2 });
  assert.match(s.text(), /投影正在顯示你們組的講稿（第 2 句）/);
  const other = await openStudent({ room, seat: 4 });
  assert.doesNotMatch(other.text(), /投影正在顯示你們組的講稿/);
  await dock('[data-op="next"]');
  await dock('[data-op="next"]');
  await dock('[data-op="next"]');
  assert.equal(st().line, 2, "三句講稿，最多到第 3 句");
  await dock('[data-op="focus"][data-v="2"]');
  assert.equal(st().focus, 2);
  assert.equal(st().line, 0, "換組從第一句開始");
  await dock('[data-op="focus"][data-v=""]');
  assert.equal(st().focus, null);
  assert.equal(st().open, true);
});

test("Show Time：匯出用的摘要把講稿用斜線接起來", async () => {
  const s = await openStudent({ room: room6(), seat: 1 });
  const sum = d => s.run(`TOOLS.showtime.summary(pageById(806, "e6-show"), ${JSON.stringify(d)})`);
  assert.equal(sum({ lines: CORE4.slice(0, 2) }), "This is my headwind car. / The fan has 6 blades.");
  assert.equal(sum({ on: ["car"] }), "");
  assert.equal(sum(null), "");
});
