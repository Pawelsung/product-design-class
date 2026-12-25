/* 跨班對照（js/records-compare.js）：「資料」分頁的一塊，比較各班上同一節課的完成率、正確率與離開次數。
     - 一班取一堂、同一個節次編號才比；按了按鈕才抓，之後重畫不會再抓
     - 數字用手算的對照；沒上到的頁不能變成 0%
     - 有一班讀不到，其他班照樣列，但不能下載 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openTeacher, deferred } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
const CSV_HEAD = "班級,上課日期,頁,標題,應交,已交,完成率(%),計分人數或組數,正確率(%)";

/* 好幾堂課，各是一間課堂。每一筆：{ id, label, key（班級代號）, day（一月幾日）, …classroom 選項 }；at 是老師現在開著的那一堂。
   課堂清單、作答、離開紀錄都分派到各自那一間 */
async function desk(defs, { at = 0, on = true, list } = {}) {
  const rooms = defs.map(({ key, day = 5, ...o }, i) => {
    const room = classroom({ lesson: 801, seats: 6, code: String(1000 + i), ...o, state: { classKey: key, ...o.state } });
    room.session.created_at = `2026-01-${String(day).padStart(2, "0")}T04:00:00.000Z`;
    return room;
  });
  const files = [], by = id => rooms.find(r => r.session.id === id);
  const sessions = list || (() => rooms.map(({ session: s }) => ({ id: s.id, code: s.code, lesson: s.lesson, label: s.class_label, created_at: s.created_at, active: true, classKey: s.state.classKey })));
  const t = await openTeacher({ room: rooms[at], before(e) {
    e.window.URL = class extends URL { static createObjectURL(blob) { files.push(blob); return "blob:test" + files.length; } static revokeObjectURL() {} };
  } });
  t.rpc.on("lesson_teacher_sessions", sessions);
  t.rpc.on("lesson_teacher_poll", a => by(a.p_id).handlers.lesson_teacher_poll(a));
  t.rpc.on("lesson_teacher_focus", a => by(a.p_id).handlers.lesson_teacher_focus(a));
  t.run(`REC_ON.compare = ${on}`);
  t.rpc.clear();
  await t.click('[data-act="tab"][data-v="data"]');
  await t.flush();
  return Object.assign(t, {
    rooms, by, files,
    // 「跨班對照」那一塊
    box: () => t.$$(".t-sec").find(x => /跨班對照/.test(x.querySelector("h3")?.textContent || "")),
    said: () => t.text(t.box()),
    picks: () => t.$$('[data-rcmp="pick"]').map(x => ({ name: t.text(x.closest("label")).split(/ \d+\/\d+｜| 不使用/)[0], options: x.querySelectorAll("option").map(o => o.getAttribute("value")), value: x.value })),
    rows: page => t.$$(`#d-rcmp-${page} .it`).map(x => t.text(x)),
    read: () => t.click('[data-rcmp="read"]'),
    stats: id => { t.context.__D = { session: by(id).session, responses: by(id).responses, focus: { log: [], end: null, at: 0 } }; return plain(t.run("RCMP.stats(__D)")); },
    async csv() {
      await t.click('[data-rcmp="csv"]');
      return { name: t.$$("a[download]").at(-1).download, lines: Buffer.from(await files.at(-1).arrayBuffer()).toString("utf8").replace(/^\uFEFF/, "").split("\r\n") };
    }
  });
}
// 對別班發出的作答請求（控制台自己的輪詢只問現在這一堂，也就是 "a"）、離開紀錄（p_log）的請求
const others = t => t.rpc.of("lesson_teacher_poll").map(a => a.p_id).filter(id => id !== "a").sort();
const asked = t => t.rpc.of("lesson_teacher_focus").filter(a => a.p_log).map(a => a.p_id).sort();
const A = { id: "a", label: "八年 1 班", key: "k1" }, B = { id: "b", label: "八年 2 班", key: "k2" }, C = { id: "c", label: "八年 3 班", key: "k3" };
const sort = score => ({ best: { score, total: 13, ms: 1000 } }); // 能源分類：滿分 13（挑戰題不算）
const opened = (...ids) => ({ pages: Object.fromEntries(ids.map(id => [id, { ended: true, openedAt: 1 }])) });

/* ---------- 哪幾班、哪一堂 ---------- */
test("三個班各取最近一堂；這一班用現在這一堂；別節的課堂不列；沒有班級代號就用班級名稱分班", async () => {
  const t = await desk([
    { ...A, day: 5 }, { ...A, id: "a-new", day: 9 },
    { ...B, id: "b-old", day: 2 }, { ...B, day: 7 },
    { id: "c-old", label: "八年3班", day: 1 }, { id: "c", label: "八年 3 班", day: 3 },
    { id: "d", label: "八年 4 班", key: "k4", lesson: 802, day: 8 }
  ]);
  assert.match(t.said(), /已選 3 班/);
  const picks = t.picks();
  assert.deepEqual(picks.map(p => p.name), ["八年 1 班", "八年 2 班", "八年 3 班"]);
  assert.deepEqual(picks.map(p => p.value), ["a", "b", "c"]);
  assert.deepEqual(picks.map(p => p.options), [["", "a-new", "a"], ["", "b", "b-old"], ["", "c", "c-old"]]);
  assert.match(t.text(t.$$('[data-rcmp="pick"]')[0]), /1\/5｜代碼 1000（這一堂）/);
});

test("分班：班名不同、都沒有代號是兩班；班名相同、代號不同也是兩班", async () => {
  const t = await desk([A, { id: "b", label: "八年 2 班" }, { id: "c", label: "八年 3 班" }, { id: "d", label: "八年 4 班", key: "k4" }, { id: "e", label: "八年 4 班", key: "k5" }]);
  assert.deepEqual(t.picks().map(p => p.options), [["", "a"], ["", "b"], ["", "c"], ["", "d"], ["", "e"]]);
});

test("分班：沒有代號的舊課堂併進同名、有代號的那一班，不會自己跟自己比；沒有班級名稱的不亂併", async () => {
  const mine = await desk([{ ...A, day: 5 }, { id: "old", label: "八年1班", day: 1 }]);
  assert.match(mine.said(), /這一節目前只有這一班上過/);
  const t = await desk([A, { id: "a-old", label: "八年1班", day: 1 }, B, { id: "b-old", label: "八年2班", day: 9 }, { id: "x", label: " ", key: "k9", day: 3 }, { id: "y", label: " ", day: 2 }]);
  assert.deepEqual(t.picks().map(p => p.options.slice(1)).sort(), [["a", "a-old"], ["b-old", "b"], ["x"], ["y"]]);
  // 還有另一個同名、代號不同、比較新的班：沒有代號的先算這一班的
  const twin = await desk([A, { ...A, id: "z", key: "k7", day: 9 }, { id: "a-old", label: "八年1班", day: 1 }]);
  assert.deepEqual(twin.picks().map(p => p.options.slice(1)).sort(), [["a", "a-old"], ["z"]]);
  // 這一班改過名：舊名稱的課堂有代號，沒有代號的跟著它
  const renamed = await desk([{ ...A, label: "九年 1 班" }, { ...A, id: "a2", day: 2 }, { id: "a-old", label: "八年 1 班", day: 1 }, B]);
  assert.deepEqual(renamed.picks().map(p => p.options.slice(1)).sort(), [["a", "a2", "a-old"], ["b"]]);
});

test("產品設計的新版和舊版不混在一起比", async () => {
  const defs = [{ ...A, lesson: 11 }, { ...B, lesson: 1 }, { ...C, lesson: 11 }];
  assert.deepEqual((await desk(defs)).picks().map(p => p.value), ["a", "c"]);
  assert.match((await desk(defs, { at: 1 })).said(), /這一節目前只有這一班上過/);
});

test("只有這一班上過：說清楚，不出現按鈕和選單；開關關著時整塊都沒有", async () => {
  const t = await desk([A, { ...A, id: "a2", day: 2 }]);
  assert.match(t.said(), /跨班對照（第 1 節）.*這一節目前只有這一班上過/);
  assert.equal(t.$$("[data-rcmp]").length, 0);
  const off = await desk([A, B], { on: false });
  assert.equal(off.box(), undefined);
  assert.ok(!off.text().includes("跨班對照"));
});

test("現在這一堂不在課堂清單裡（只有最近 30 堂）：照樣拿來比，也提醒更早的課堂不在裡面", async () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ id: "x" + i, code: "9", lesson: i ? 802 : 801, label: "八年 2 班", created_at: "2026-02-01T04:00:00.000Z", active: true, classKey: "k2" }));
  const t = await desk([A, B], { list: () => list });
  assert.deepEqual(t.picks().map(p => p.value), ["a", "x0"]);
  assert.match(t.said(), /清單只有全部班級最近的 30 堂/);
});

test("超過 8 班：先選這一班和最近上課的 7 班；多選就不能讀，少於兩班也不能讀", async () => {
  const defs = [{ ...A, label: "八年 10 班", day: 1 }, ...Array.from({ length: 9 }, (_, i) => ({ id: "n" + i, label: `八年 ${i + 1} 班`, key: "n" + i, day: 20 - i }))];
  const t = await desk(defs);
  assert.deepEqual(t.picks().map(p => p.value), ["n0", "n1", "n2", "n3", "n4", "n5", "n6", "", "", "a"], "照班級名稱排，10 班在 9 班後面");
  assert.equal(t.$('[data-rcmp="read"]').disabled, false);
  await t.choose(t.$$('[data-rcmp="pick"]')[7], "n7");
  assert.match(t.said(), /已選 9 班.*一次最多比 8 班/);
  assert.equal(t.$('[data-rcmp="read"]').disabled, true);
  const two = await desk([A, B]);
  await two.choose(two.$$('[data-rcmp="pick"]')[1], "");
  assert.match(two.said(), /已選 1 班.*至少選兩個班/);
  assert.equal(two.$('[data-rcmp="read"]').disabled, true);
});

test("課堂清單讀不到：說明並可以重新讀取，不會每次重畫都再抓", async () => {
  let ok = false;
  const t = await desk([A, B], { list: () => ok ? [{ id: "b", code: "1001", lesson: 801, label: "八年 2 班", created_at: "2026-01-05T04:00:00.000Z", classKey: "k2" }] : { ok: false, error: "SERVER" } });
  assert.match(t.said(), /無法讀取課堂清單/);
  const n = t.rpc.of("lesson_teacher_sessions").length;
  t.run("render(true); render(true)"); await t.flush();
  assert.equal(t.rpc.of("lesson_teacher_sessions").length, n);
  ok = true;
  await t.click('[data-rcmp="reload"]'); await t.flush();
  assert.deepEqual(t.picks().map(p => p.value), ["a", "b"]);
});

/* ---------- 什麼時候抓 ---------- */
test("沒按讀取前不抓別班；按了每班抓一次；讀完後輪詢和重畫都不再抓，結果還在", async () => {
  const t = await desk([A, B, C]), idle = /至少選兩個班|一次最多比|30 堂|讀取各班作答中/; // 不該出現的提示
  assert.doesNotMatch(t.said(), idle);
  await t.choose(t.$$('[data-rcmp="pick"]')[2], "");
  assert.match(t.said(), /已選 2 班/);
  assert.doesNotMatch(t.said(), idle, "兩班就夠了");
  await t.choose(t.$$('[data-rcmp="pick"]')[2], "c");
  await t.tick(20000);
  assert.deepEqual(others(t), []);
  assert.deepEqual(asked(t), []);
  t.by("b").session.state.focus = {}; // 離開提醒開著才會問離開紀錄
  await t.read(); await t.flush();
  assert.deepEqual(others(t), ["b", "c"]);
  assert.deepEqual(asked(t), ["b"]);
  assert.match(t.said(), /讀取時間 \d\d:00/);
  assert.doesNotMatch(t.said(), idle);
  t.rpc.clear();
  await t.tick(20000); t.run("render(true)"); await t.flush();
  assert.deepEqual(others(t), []);
  assert.deepEqual(asked(t), []);
  assert.match(t.said(), /讀取時間 \d\d:00/);
  assert.equal(t.$('[data-rcmp="csv"]').disabled, false);
});

test("讀取中按鈕和選單都不能按；改選課堂後，舊的對照收掉", async () => {
  const t = await desk([A, B, { ...B, id: "b-old", day: 1 }]), wait = deferred(), real = t.by("b").handlers.lesson_teacher_poll;
  t.by("b").handlers.lesson_teacher_poll = a => wait.promise.then(() => real(a));
  await t.read();
  assert.match(t.said(), /讀取各班作答中/);
  assert.equal(t.$('[data-rcmp="read"]').disabled, true);
  assert.ok(t.$$('[data-rcmp="pick"]').every(x => x.disabled));
  wait.resolve(); await t.flush();
  assert.match(t.said(), /讀取時間/);
  await t.choose(t.$$('[data-rcmp="pick"]')[1], "b-old");
  assert.doesNotMatch(t.said(), /讀取時間/);
  t.rpc.clear();
  await t.read(); await t.flush();
  assert.deepEqual(others(t), ["b-old"]);
});

test("讀取中換了一堂課：結果丟掉，不會出現在另一堂的畫面", async () => {
  const t = await desk([A, B]), wait = deferred(), real = t.by("b").handlers.lesson_teacher_poll;
  t.by("b").handlers.lesson_teacher_poll = a => wait.promise.then(() => real(a));
  await t.read();
  t.run('T.sid = "b"; T.session = Object.assign({}, T.session, { id: "b" }); RCMP.panel()');
  wait.resolve(); await t.flush();
  assert.doesNotMatch(t.run("RCMP.panel()"), /讀取時間|讀取各班作答中/);
});

/* ---------- 數字 ---------- */
test("完成率與正確率：手算對照；缺席不算應交；草稿不算；沒上到的頁不是 0%", async () => {
  const t = await desk([
    { ...A, state: opened("e1-sort", "e1-read") },
    { ...B, groups: { 1: 1, 2: 1, 3: 2, 4: 2 }, state: opened("e1-sort") }, // 5、6 號缺席
    { ...C, state: opened("e1-sort") }
  ]);
  [13, 10, 3].forEach((n, i) => t.by("a").answer("p" + (i + 1), "e1-sort", sort(n)));   // 26 / 39，3 / 6 人
  t.by("a").answer("p4", "e1-sort", sort(13), { sent: false });
  t.by("b").answer("p1", "e1-sort", sort(13)); t.by("b").answer("p2", "e1-sort", sort(0)); // 13 / 26，2 / 4 人
  t.by("b").answer("p5", "e1-sort", sort(13));                                              // 缺席的人不算
  const a = t.stats("a"), b = t.stats("b");
  const pick = o => [o.used, o.all, o.done, o.rate, o.scored, o.got, o.max, o.pct];
  assert.equal(a.seats, 6); assert.equal(b.seats, 4);
  assert.deepEqual(pick(a.pages.find(p => p.id === "e1-sort")), [true, 6, 3, 0.5, 3, 26, 39, 26 / 39]);
  assert.deepEqual(pick(b.pages.find(p => p.id === "e1-sort")), [true, 4, 2, 0.5, 2, 13, 26, 0.5]);
  assert.deepEqual(pick(b.pages.find(p => p.id === "e1-read")), [false, null, null, null, null, null, null, null]);

  await t.read(); await t.flush();
  assert.deepEqual(t.rows("e1-sort"), [
    "八年 1 班 完成 3 / 6 人（50%）・正確率 67%（3 人）",
    "八年 2 班 完成 2 / 4 人（50%）・正確率 50%（2 人）",
    "八年 3 班 完成 0 / 6 人（0%）・正確率 —"
  ]);
  // 朗讀沒有對錯，不寫正確率；開放過沒人交是 0%，沒上到要寫沒上到
  assert.deepEqual(t.rows("e1-read"), ["八年 1 班 完成 0 / 6 人（0%）", "八年 2 班 沒上到", "八年 3 班 沒上到"]);
  assert.match(t.said(), /八年 1 班 1\/5・代碼 1000・6 人出席・上到 2 \/ 2 頁/);
  assert.match(t.said(), /八年 2 班 1\/5・代碼 1001・4 人出席・上到 1 \/ 2 頁/);
});

test("競賽計分板：一組算一次，只有平均得分率，完成率寫「—」；小組頁的應交是組數", async () => {
  const best = { wind: 120, dist: 1000, time: 1, body: "A", fan: "A" };
  const state = scores => ({ pages: { "e6-race": { scores }, "e6-show": { openedAt: 1, ended: true } } });
  const t = await desk([
    { ...A, lesson: 806, state: state({ 1: best, 2: { body: "A", fan: "C" } }) }, // 20＋（5＋3）＝28 / 40
    { ...B, lesson: 806, state: state({ 1: {} }) }                                // 登錄後又清空：等於沒有登錄
  ]);
  const race = t.stats("a").pages.find(p => p.id === "e6-race");
  assert.deepEqual([race.all, race.done, race.rate, race.scored, race.got, race.max, race.pct], [null, null, null, 2, 28, 40, 0.7]);
  await t.read(); await t.flush();
  assert.deepEqual(t.rows("e6-race"), ["八年 1 班 完成率 —・平均得分率 70%（2 組）", "八年 2 班 沒有登錄成績"]);
  assert.deepEqual(t.rows("e6-show"), ["八年 1 班 完成 0 / 2 組（0%）", "八年 2 班 完成 0 / 2 組（0%）"]);
  const { lines } = await t.csv();
  assert.ok(lines.includes("八年 1 班,2026-01-05,e6-race,Contest Board 競賽計分板（小組）（平均得分率）,,,—,2,70"));
});

test("先預測的頁照列，標「預測」", async () => {
  const t = await desk([{ ...A, lesson: 8101, state: opened("kl1-guess", "kl1-check") }, { ...B, lesson: 8101 }]);
  t.by("a").answer("p1", "kl1-guess", { a: { 0: 0, 1: 1 } }); // 兩題對一題
  await t.read(); await t.flush();
  assert.match(t.text("#d-rcmp-kl1-guess summary"), /（預測）　?\s*1 班上到/);
  assert.doesNotMatch(t.text("#d-rcmp-kl1-check summary"), /預測/);
  assert.equal(t.rows("kl1-guess")[0], "八年 1 班 完成 1 / 6 人（17%）・正確率 50%（1 人）");
});

test("產品設計有標準答案的頁：用老師限定的答案算正確率；沒有用到的備用頁不列", async () => {
  const t = await desk([{ ...A, lesson: 1, priv: { "1-6": { answer: "甲" } }, state: opened("1-6") }, { ...B, lesson: 1, state: opened("1-6") }]);
  ["甲", "乙", "甲"].forEach((choice, i) => t.by("b").answer("p" + (i + 1), "1-6", { choice }));
  await t.read(); await t.flush();
  assert.deepEqual(t.rows("1-6"), ["八年 1 班 完成 0 / 6 人（0%）・正確率 —", "八年 2 班 完成 3 / 6 人（50%）・正確率 67%（3 人）"]);
  const { lines } = await t.csv(), row = lines.find(l => l.startsWith("八年 2 班") && l.includes("第 1-6 頁"));
  assert.match(row, /^八年 2 班,2026-01-05,第 1-6 頁,.*,6,3,50,3,66\.7$/, "頁碼不能只寫 1-6，會被 Excel 當成日期");
  const two = await desk([{ ...A, lesson: 2 }, { ...B, lesson: 2 }]);
  await two.read(); await two.flush();
  const spare = plain(two.run("LESSONS[2].pages.filter(p => p.optional).map(p => p.id)"));
  assert.ok(spare.length > 0);
  for (const id of spare) assert.equal(two.$("#d-rcmp-" + id), null, id);
});

test("排序搶答只錯一次、還沒完成的組：不算已交，也不算進正確率（和課程成績表一致）", async () => {
  const t = await desk([{ ...A, lesson: 1 }, { ...B, lesson: 1 }]);
  const tries = (g, ...attempts) => { t.by("a").answer(g, "1-5", {}, { sent: false }).attempts = attempts; };
  const bad = { orderOk: true, descOk: false, ms: 1 }, good = { orderOk: true, descOk: true, ms: 1 };
  tries("g1", good); tries("g2", bad);
  const got = () => { const o = t.stats("a").pages.find(p => p.id === "1-5"); return [o.done, o.all, o.scored, o.got, o.max]; };
  assert.deepEqual(got(), [1, 2, 1, 1, 1]);
  tries("g2", bad, bad);
  assert.deepEqual(got(), [2, 2, 2, 1, 2], "錯滿兩次就完成了，算 0 分");
});

test("離開次數：幾人、幾次、平均每人、共多久；允許的離開不算；沒有開和沒有人離開分開寫", async () => {
  const t = await desk([{ ...A, state: { focus: {} } }, { ...B, state: { focus: {} } }, C]);
  t.by("a").handlers.lesson_teacher_focus = a => ({ ok: true, away: [], class_end_ms: 400000, log: a.p_log ? [
    { seat: 1, kind: "hidden", since_ms: 100000, end_ms: 120000 },
    { seat: 1, kind: "blur", since_ms: 200000, end_ms: 210000 },
    { seat: 2, kind: "hidden", since_ms: 340000, end_ms: null },            // 到下課 60 秒
    { seat: 3, kind: "gemini", since_ms: 100000, end_ms: 200000 }           // 允許
  ] : null });
  await t.read(); await t.flush();
  assert.match(t.said(), /八年 1 班 [^八]*離開 2 人、3 次，平均每人 0\.5 次，共 1 分 30 秒/);
  assert.match(t.said(), /八年 2 班 [^八]*沒有人離開/);
  assert.match(t.said(), /八年 3 班 [^八]*沒有開離開提醒/);
});

/* ---------- 讀不到、下載 ---------- */
test("有一班讀不到：其他班照樣列，寫「讀不到」，不能下載；再讀一次成功就可以", async () => {
  const t = await desk([{ ...A, state: opened("e1-sort") }, { ...B, state: opened("e1-sort") }]), real = t.by("b").handlers.lesson_teacher_poll;
  t.by("b").handlers.lesson_teacher_poll = () => ({ ok: false, error: "SERVER" });
  await t.read(); await t.flush();
  assert.deepEqual(t.rows("e1-sort"), ["八年 1 班 完成 0 / 6 人（0%）", "八年 2 班 讀不到"]);
  assert.equal(t.$('[data-rcmp="csv"]').disabled, true);
  assert.match(t.said(), /全部讀到才能下載/);
  t.by("b").handlers.lesson_teacher_poll = real;
  await t.read(); await t.flush();
  assert.equal(t.$('[data-rcmp="csv"]').disabled, false);
  assert.doesNotMatch(t.said(), /讀不到|全部讀到才能下載/);
});

test("只有離開紀錄讀不到：完成率照樣看得到，但不能下載", async () => {
  const t = await desk([A, { ...B, state: { focus: {}, ...opened("e1-sort") } }]);
  t.by("b").handlers.lesson_teacher_focus = () => ({ ok: false, error: "SERVER" });
  await t.read(); await t.flush();
  assert.equal(t.rows("e1-sort")[1], "八年 2 班 完成 0 / 6 人（0%）");
  assert.match(t.said(), /離開紀錄讀不到/);
  assert.equal(t.$('[data-rcmp="csv"]').disabled, true);
});

test("下載的 CSV：一班一頁一列，每班最後一列是離開次數；沒上到不寫 0", async () => {
  const t = await desk([{ ...A, state: opened("e1-sort") }, { ...B, day: 6, state: { focus: {} } }]);
  t.by("a").answer("p1", "e1-sort", sort(10)); t.by("a").answer("p2", "e1-sort", sort(13));
  await t.read(); await t.flush();
  const { name, lines } = await t.csv();
  assert.equal(name, "跨班對照_SpintoWinTheEnergyChallenge_第1節.csv");
  assert.deepEqual(lines, [
    CSV_HEAD,
    "八年 1 班,2026-01-05,e1-sort,Energy Sort 能源分類快打,6,2,33.3,2,88.5",
    "八年 1 班,2026-01-05,e1-read,Read Aloud 例句朗讀,,,沒上到,,",
    "八年 1 班,2026-01-05,離開次數,沒有開離開提醒,,,,,",
    "八年 2 班,2026-01-06,e1-sort,Energy Sort 能源分類快打,,,沒上到,,",
    "八年 2 班,2026-01-06,e1-read,Read Aloud 例句朗讀,,,沒上到,,",
    "八年 2 班,2026-01-06,離開次數,沒有人離開,,,,,"
  ]);
});

test("班級名稱裡有網頁標籤時照文字顯示", async () => {
  const t = await desk([A, { ...B, label: '<img src=x onerror="1">' }]);
  await t.read(); await t.flush();
  assert.equal(t.box().querySelectorAll("img").length, 0);
  assert.ok(t.said().includes('<img src=x onerror="1">'));
});

test("所有課程每一節：用示範作答算一遍，不出錯而且數字合理", async () => {
  const t = await desk([A, B]);
  t.loadAllCourses();
  let scored = 0;
  for (const lesson of plain(t.run("Object.keys(LESSONS).map(Number)"))) {
    t.context.__n = lesson;
    const s = plain(t.run(`(() => {
      const groups = { 1: 1, 2: 1, 3: 2, 4: 2 }, state = { pages: {}, focus: { off: true } }, responses = [];
      LESSONS[__n].pages.forEach(p => {
        state.pages[p.id] = { openedAt: 1, ended: true };
        const own = p.scope === "g" ? [["g1", 1], ["g2", 2]] : Object.entries(groups).map(([seat, g]) => ["p" + seat, g]);
        own.forEach(([owner, g]) => { const d = toolOf(p)?.demo?.(p, { seat: owner[0] === "p" ? +owner.slice(1) : undefined, g, state }); if (d && answerable(p)) responses.push({ page: p.id, owner, data: d, sent: d }); });
      });
      return RCMP.stats({ session: { id: "x", lesson: __n, class_label: "甲", created_at: "", groups, state }, responses, focus: null });
    })()`));
    for (const p of s.pages) {
      if (p.scored) scored++;
      assert.ok(p.rate === null || (p.rate >= 0 && p.rate <= 1), `${lesson} ${p.id} 完成率`);
      assert.ok(p.pct === null || (p.pct >= 0 && p.pct <= 1), `${lesson} ${p.id} 正確率`);
      assert.ok(p.scored === null || p.scored <= (p.group ? 2 : 4), `${lesson} ${p.id} 計分人數`);
    }
  }
  assert.ok(scored > 20, "大部分課程要有算得出分數的頁");
});
