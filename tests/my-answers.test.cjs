/* 學生「我的作答」的純邏輯（js/my-answers.js 的 MYANS）：哪些頁算交了、哪些算沒交，以及把作答整理成「題目／我的回答」。
   只測計算；目前還沒有畫面用到它。
   最重要的一條：學生這邊算出來的「沒交」，要和老師控制台的 nbProgress() 一樣，不然老師說有交、學生看到沒交。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openStudent, openTeacher, pageScripts } = require("./helpers/env.cjs");

const FILE = "js/my-answers.js";
const extra = pageScripts("index.html").includes(FILE) ? [] : [FILE]; // 網頁已經載了就不要再載一次
const plain = v => JSON.parse(JSON.stringify(v)); // 分頁裡的物件換成一般物件，才能 deepEqual

/* 學生頁的共用程式＋所有課程的教材與工具，不載 student.js（不登入、不連線）。畫板程式還沒載，和剛登入時一樣 */
let cached;
function base() {
  if (cached) return cached;
  const env = createEnv({ page: "student", random: 0.5, scripts: { skip: ["js/student.js"], extra } });
  env.loadAllCourses();
  const M = env.run("MYANS"), LESSONS = env.run("LESSONS");
  const page = (n, id) => { const p = LESSONS[n].pages.find(x => x.id === id); assert.ok(p, `第 ${n} 節沒有 ${id}`); return p; };
  const ofType = type => { for (const L of Object.values(LESSONS)) for (const p of L.pages) if (p.type === type) return p; throw new Error("沒有 " + type + " 這種頁"); };
  // 只看一頁的狀態：不管有沒有開放過都算得出來
  const one = (p, x, row, o = {}) => {
    const r = row ? [Object.assign({ page: p.id }, row)] : [];
    return M.status(p, Object.assign({ state: { pages: { [p.id]: x } }, mine: p.scope === "g" ? [] : r, grp: p.scope === "g" ? r : [], group: 1 }, o));
  };
  return cached = { env, M, LESSONS, page, ofType, one, rows: (p, d) => plain(M.rows(p, d)) };
}

/* 內建題型各一份「真的寫過」的作答 */
const SAMPLES = {
  vote: p => ({ choice: p.options[0] }),
  wall: () => ({ text: "蓋子打不開" }),
  sort: () => ({ order: ["2", "1", "3", "4", "5", "6"], desc: ["A", "B", "C", "D", "E", "F"] }),
  presort: () => ({ order: ["3", null, null, null, null, null] }),
  judge: () => ({ rows: [{ v: "錯", to: "細部設計", basis: "p.34", rewrite: "先畫草圖" }, { v: "對" }] }),
  form: p => Object.fromEntries(p.fields.map(f => [f.key, f.kind === "product" ? { choice: "水壺" } : f.kind === "text" ? "寫了一句" : ["第一格", "", "第三格"]])),
  feedback: () => ({ a: ["學到排序"] }),
  survey: p => Object.fromEntries(p.items.map(it => [it.key, it.kind === "check" ? it.options.slice(0, 2) : it.options ? it.options[0] : "問老師"])),
  wsq: p => Object.fromEntries(p.sections.flatMap(s => s.items).map(it => [it.key, it.kind === "order6" ? ["1", "2", null, null, null, null] : it.kind === "stagepair" ? { stage: "細部設計", text: "調數值" } : "我的回答"])),
  glove: () => ({ r1: { a0: "卡住了", c0: ["卡片抽不出來"], a1: "順利完成" } }),
  voice: () => ({ a: ["下午上課想喝水", "", "想要單手就能開"], product: "水壺", customProduct: false }),
  cards: () => ({ cards: [1, 2], needs: [{ who: "撐傘的人", when: "拿東西時", need: "一手就拉得開" }] }),
  aicompare: () => ({ ai: { raw: "要輕\n要便宜", lines: ["要輕", "要便宜"], handed: true }, judge: { 要輕: { t: "沒有", c: "yellow" } } }),
  tricolor: () => ({ c: "red", why: "把女生說成都一樣" }),
  pickone: () => ({ line: "要輕", c: "green", why: "心聲牆有三個人寫" }),
  rubric: p => ({ stars: p.items.map((_, i) => i ? 0 : 3), suggest: "寫得更具體" }),
  needcheck: () => ({ pick: 1, check: { c: [true, false, false], suggest: "情況寫清楚" } })
};

/* ---------- 和老師控制台一致 ---------- */
test("每門課每個作答頁：沒寫、只有草稿、送出，學生算的「沒交」都和老師控制台一樣（只有上台報告的草稿刻意不同）", async () => {
  // 老師頁不會載這支檔，一律另外載。整個測試共用一個老師分頁，只換掉課堂和作答
  const t = await openTeacher({ room: classroom({ lesson: 1, page: "1-6", seats: 6 }), random: 0.5, scripts: { extra: [FILE] } });
  t.loadAllCourses();
  const M = t.run("MYANS"), LESSONS = t.run("LESSONS"), TOOLS = t.run("TOOLS");
  const teacher = t.run("(lesson, pages, responses, p) => { T.session.lesson = lesson; T.session.state = Object.assign({}, T.session.state, { page: p.id, pages }); T.responses = responses; return nbProgress(p, PS(p.id)).missing; }");
  const SEAT = 1, GROUP = 1, seen = new Set(), diff = [], expected = [];
  let n = 0;
  const compare = (lesson, p, label, x, row) => {
    const team = p.scope === "g", owner = team ? "g" + GROUP : "p" + SEAT;
    const rows = row ? [Object.assign({ page: p.id, owner }, row)] : [], pages = { [p.id]: x };
    const theirs = plain(teacher(lesson, pages, rows, p)).map(Number).includes(team ? GROUP : SEAT);
    const mine = M.list({ pages: [p], state: { pages }, mine: team ? [] : rows, grp: team ? rows : [], group: GROUP })[0];
    assert.ok(mine, `${lesson} ${p.id} 老師開放了，清單裡要有這一頁`);
    n++;
    if (mine.missing !== theirs) (p.type === "rshow" && label.startsWith("草稿") ? expected : diff).push(`${lesson} ${p.id}（${p.type}）${label}：學生 ${mine.missing}，老師 ${theirs}`);
    return mine;
  };
  for (const [no, L] of Object.entries(LESSONS)) for (const p of L.pages.filter(M.canAnswer)) {
    seen.add(p.type);
    const lesson = +no, on = { open: true };
    if (p.type === "sort") {
      assert.equal(p.id, "1-5", "老師端的 sortSummary() 只認 1-5");
      const wrong = { orderOk: false, descOk: true, ms: 9 }, right = { orderOk: true, descOk: true, ms: 9 }, d = SAMPLES.sort();
      compare(lesson, p, "沒寫", on, null);
      compare(lesson, p, "草稿", on, { data: d });
      compare(lesson, p, "錯一次", on, { data: d, sent: d, attempts: [wrong] });
      compare(lesson, p, "錯兩次", on, { data: d, sent: d, attempts: [wrong, wrong] });
      compare(lesson, p, "第一次就對", on, { data: d, sent: d, attempts: [right] });
      continue;
    }
    if (p.type === "glove") {
      const r1 = { r1: { a0: "順利完成" } }, both = { r1: { a0: "順利完成" }, r2: { a0: "卡住了" } };
      for (const round of [undefined, 1, 2]) for (const [label, row] of [["沒寫", null], ["第一輪草稿", { data: r1 }], ["第一輪送出", { data: r1, sent: r1 }], ["第二輪草稿", { data: both, sent: r1 }], ["兩輪送出", { data: both, sent: both }]])
        compare(lesson, p, `第 ${round} 輪開放、${label}`, { open: true, round }, row);
      continue;
    }
    if (p.type === "rshow") {
      const g2 = { 2: { good: "標題清楚", ask: "為什麼特別低？" } }, ask = { 2: { ask: "只寫了提問" } }, g1 = { 1: { good: "自己組" } };
      for (const x of [{ open: true }, { open: true, now: "2" }, { open: true, now: 2 }, { open: true, now: "3", done: ["2"] }, { open: true, now: "1", done: ["2"] }])
        for (const [label, row] of [["沒寫", null], ["草稿", { data: g2 }], ["送出", { data: g2, sent: g2 }], ["只寫提問就送出", { data: ask, sent: ask }], ["只有自己組", { data: g1, sent: g1 }]])
          compare(lesson, p, `${label}（台上 ${x.now}）`, x, row);
      continue;
    }
    const tool = TOOLS[p.type], d = p.peer ? { ["note@2"]: "給第 2 組的建議" } /* 互看頁的示範作答要先配對，這裡直接給一份 */ : tool ? plain(tool.demo(p, { seat: SEAT, g: GROUP, state: { pages: {} } })) : (assert.ok(SAMPLES[p.type], "新的內建題型 " + p.type + "：請在 SAMPLES 加一份作答"), SAMPLES[p.type](p));
    assert.equal(compare(lesson, p, "沒寫", on, null).answer, "empty", `${lesson} ${p.id} 沒寫`);
    assert.equal(compare(lesson, p, "草稿", on, { data: d }).answer, "draft", `${lesson} ${p.id} 只有草稿`);
    assert.equal(compare(lesson, p, "送出", on, { data: d, sent: d }).answer, "sent", `${lesson} ${p.id} 送出`);
    compare(lesson, p, "收件後沒交", { ended: true }, { data: d });
  }
  assert.deepEqual(diff, []);
  // 上台報告只寫了草稿時老師端算交了；學生端照事實說「寫了還沒送出」，才會去按送出
  assert.ok(expected.length > 0 && expected.every(s => /學生 true，老師 false$/.test(s)), expected.join("\n"));
  assert.ok(n > 500, "對照的情況數：" + n);
  for (const type of [...Object.keys(SAMPLES), "rshow", "rquiz", "arcade", "sketch"]) assert.ok(seen.has(type), "沒有對照到 " + type);
});

/* ---------- 真的學生分頁：開放、收件、重設 ---------- */
const LIST = "MYANS.list({ pages: LESSONS[lessonNo()].pages, state: S.session.state, mine: S.mine, grp: S.grp, group: S.group, reps: S.session.reps })";
const live = s => plain(s.run(LIST)).map(x => [x.id, x.answer, x.open]);

test("還沒開放的頁不列；老師開放、收件後才列；重設這一頁之後又不列", async () => {
  const room = classroom({ lesson: 1, page: "1-0", seats: 6 }), s = await openStudent({ room, seat: 3, scripts: { extra } });
  assert.deepEqual(live(s), []);
  room.setPage("1-2", { open: true, openedAt: room.now() });
  await room.tick(1500);
  assert.deepEqual(live(s), [["1-2", "empty", true]], "1-1 那幾題投票沒有開放過，不列");
  await s.type("#w-1-2", "蓋子打不開");
  await s.click('[data-act="send"]');
  await room.tick(1500);
  assert.deepEqual(live(s), [["1-2", "sent", true]]);
  room.patch(state => { state.pages["1-2"] = { open: false, ended: true }; });
  await room.tick(1500);
  assert.deepEqual(live(s), [["1-2", "sent", false]]);
  // 重設：作答刪掉，頁面只剩重設時間
  room.responses.length = 0;
  room.patch(state => { state.pages["1-2"] = { resetAt: room.now() }; });
  await room.tick(1500);
  assert.deepEqual(live(s), []);
});

test("小組題看這一組的那一份：同組兩位學生結果相同，別組不受影響", async () => {
  const room = classroom({ lesson: 1, page: "1-8", seats: 6, reps: { "1-8": { 1: 3, 2: 5 } } });
  room.answer("g1", "1-8", SAMPLES.form({ fields: [{ key: "pain", kind: "text" }] }));
  const [a, b, c] = [await openStudent({ room, seat: 1, scripts: { extra } }), await openStudent({ room, seat: 2, scripts: { extra } }), await openStudent({ room, seat: 4, scripts: { extra } })];
  assert.deepEqual(live(a), [["1-8", "sent", true]]);
  assert.deepEqual(live(b), live(a));
  assert.deepEqual(live(c), [["1-8", "empty", true]]);
  assert.deepEqual([a, c].map(s => plain(s.run(LIST))[0].rep), [3, 5]);
});

/* ---------- 有沒有真的寫 ---------- */
test("空白表單不算寫過", () => {
  const { ofType, one } = base();
  const blank = {
    judge: { rows: [{}, {}] }, cards: { needs: [{}, {}, {}] }, rubric: { stars: [0, 0, 0] }, sort: { order: [null, null, null, null, null, null], desc: ["", "", "", "", "", ""] },
    voice: { unused: false, a: ["", ""], product: "水壺", customProduct: false }, needcheck: { check: { c: [false, false, false], suggest: " " } }, wall: { text: "  " }, sketch: { text: "", sk: null }
  };
  for (const [type, data] of Object.entries(blank)) assert.equal(one(ofType(type), { open: true }, { data }).answer, "empty", type);
  // 只抽了角色卡：卡是抽到的，還沒寫字
  assert.equal(one(ofType("cards"), { open: true }, { data: { cards: [1, 2] } }).answer, "empty");
});

test("電費的「算我家」：打過字又全部清空不算寫過；有猜題，或名稱、瓦數、時數有一格就算", () => {
  const { ofType, one, rows } = base(), p = ofType("elecbill"), zero = { name: "", w: 0, h: 0, kwh: 0, cost: 0 };
  const at = data => one(p, { open: true }, { data }).answer;
  assert.deepEqual([{ mine: zero }, { mine: zero, guesses: [] }, {}].map(at), ["empty", "empty", "empty"]);
  assert.deepEqual(rows(p, { mine: zero }), []);
  assert.deepEqual([{ mine: { ...zero, name: "冷氣" } }, { mine: { ...zero, w: 900 } }, { mine: { ...zero, h: 4 } }, { guesses: [{ i: 0, pick: "a", ok: false }] }].map(at), Array(4).fill("draft"));
});

test("選第一個（數字 0）、勾了「沒用過」也算寫過", () => {
  const { ofType, one } = base();
  for (const [type, data] of [["needcheck", { pick: 0 }], ["rubric", { stars: [1, 0, 0] }], ["rubric", { suggest: "寫得更具體" }], ["rquiz", { a: { 0: 0 } }], ["voice", { unused: true, a: [] }], ["needcheck", { check: { c: [false, true, false] } }]])
    assert.equal(one(ofType(type), { open: true }, { data }).answer, "draft", type);
});

test("送出後又改是 changed，還是算交了；打字母的對戰成績只存草稿，不算改過；欄位順序不同也不算", () => {
  const { page, ofType, one } = base();
  const wall = one(page(1, "1-2"), { open: true }, { data: { text: "新的" }, sent: { text: "舊的" }, sent_ms: 77 });
  assert.deepEqual([wall.answer, wall.missing, wall.sent_ms], ["changed", false, 77]);
  const best = { best: { score: 8, ms: 9000 }, tries: 1 };
  assert.equal(one(ofType("arcade"), { open: true }, { data: Object.assign({ duel: { id: "d1", done: 5 } }, best), sent: best }).answer, "sent");
  // 做完自動交的工具都一樣：草稿和送出的不同，不算改過
  for (const type of ["arcade", "energysort", "gearlab", "household", "readaloud", "assembly", "rdata"])
    assert.equal(one(ofType(type), { open: true }, { data: { a: "新的" }, sent: { a: "舊的" } }).answer, "sent", type);
  assert.equal(one(ofType("tricolor"), { open: true }, { data: { c: "red", why: "甲" }, sent: { why: "甲", c: "red" } }).answer, "sent");
});

/* ---------- 有自己規則的題型 ---------- */
test("排序賽：錯一次是 retry、還算沒交；錯兩次或答對就算交了", () => {
  const { page, one } = base(), p = page(1, "1-5"), d = SAMPLES.sort();
  const at = attempts => { const s = one(p, { open: true }, { data: d, sent: d, attempts }); return [s.answer, s.missing]; };
  assert.deepEqual(at([{ orderOk: true, descOk: false }]), ["retry", true], "順序對、說明錯，不算答對");
  assert.deepEqual(at([{ orderOk: false, descOk: true }, { orderOk: false, descOk: false }]), ["sent", false]);
  assert.deepEqual(at([{ orderOk: true, descOk: true }]), ["sent", false]);
  assert.equal(one(p, { open: true }, { data: d }).answer, "draft");
});

test("手套挑戰：第一輪交了，老師進到第二輪又變成沒交，而且是「還沒寫」不是「寫了沒送」", () => {
  const { page, one } = base(), p = page(2, "2-2"), r1 = { a0: "順利完成" }, r2 = { a0: "卡住了" };
  const at = (round, row) => { const s = one(p, { open: true, round }, row); return [s.answer, s.missing]; };
  assert.deepEqual(at(1, { data: { r1 }, sent: { r1 } }), ["sent", false]);
  assert.deepEqual(at(2, { data: { r1 }, sent: { r1 } }), ["empty", true]);
  assert.deepEqual(at(2, { data: { r1, r2 }, sent: { r1 } }), ["draft", true]);
  assert.deepEqual(at(2, { data: { r1, r2 }, sent: { r1, r2 } }), ["sent", false]);
});

test("上台報告：沒人上台或台上是自己組就不用交；換一組上台要重新給回饋；漏掉已經下台的組不算沒交", () => {
  const { M, ofType, one } = base(), p = ofType("rshow"), fb = { good: "標題清楚", ask: "為什麼？" };
  const at = (x, row) => { const s = one(p, Object.assign({ open: true }, x), row); return [s.answer, s.missing]; };
  assert.deepEqual(at({}, null), ["none", false]);
  assert.deepEqual(at({ now: "1" }, null), ["none", false], "台上是自己這一組（第 1 組）");
  assert.deepEqual(at({ now: "2" }, null), ["empty", true]);
  assert.deepEqual(at({ now: "2" }, { data: { 2: fb } }), ["draft", true]);
  assert.deepEqual(at({ now: "2" }, { data: { 2: fb }, sent: { 2: fb } }), ["sent", false]);
  assert.deepEqual(at({ now: "2" }, { data: { 2: { ask: "為什麼？" } }, sent: { 2: { ask: "為什麼？" } } }), ["draft", true], "沒寫優點不算交");
  assert.deepEqual(at({ now: "3", done: ["2"] }, { data: { 2: fb }, sent: { 2: fb } }), ["empty", true], "第 3 組上台，還沒寫給第 3 組的");
  assert.deepEqual(at({ now: "3", done: ["2"] }, { data: { 3: fb }, sent: { 3: fb } }), ["sent", false], "第 2 組已經下台，補不了，不算沒交");
  assert.deepEqual(plain(M.counts([one(p, { open: true }, null)])), { total: 0, sent: 0, missing: 0, fixable: 0 }, "不用交的不計入");
});

test("送出代表是老師指定的座號；角色卡第二段換成第二位代表；個人題沒有代表", () => {
  const { page, one } = base(), p = page(2, "2-7"), reps = { [p.slot]: { 1: 2 }, [p.slot2]: { 1: 3 } };
  assert.notEqual(p.slot, p.slot2);
  assert.equal(one(p, { open: true, seg: 1 }, null, { reps }).rep, 2);
  assert.equal(one(p, { open: true, seg: 2 }, null, { reps }).rep, 3);
  assert.equal(one(p, { open: true }, null).rep, null, "還沒指定");
  const solo = one(page(1, "1-2"), { open: true }, null, { reps: { undefined: { 1: 9 } } });
  assert.deepEqual([solo.team, solo.rep], [false, null]);
});

test("這台還有內容沒存上去：照傳進來的判斷標記，沒傳就是 false", () => {
  const { page, one } = base(), p = page(1, "1-2");
  assert.equal(one(p, { open: true }, null).unsynced, false);
  assert.equal(one(p, { open: true }, null, { unsynced: q => q.id === "1-2" }).unsynced, true);
  assert.equal(one(p, { open: true }, null, { unsynced: q => q.id === "1-6" }).unsynced, false);
});

/* ---------- 清單 ---------- */
test("課後任務（homework）的頁不列，就算老師開放過", () => {
  const { M, page } = base(), p = page(1, "1-2"), state = { pages: { "1-2": { open: true }, hw: { open: true } } };
  const ids = plain(M.list({ pages: [p, Object.assign({}, p, { id: "hw", homework: true })], state, mine: [], grp: [], group: 1 })).map(s => s.id);
  assert.deepEqual(ids, ["1-2"]);
});

test("畫板程式還沒載好時，課程裡的畫板頁仍在清單，內容照文字顯示", () => {
  const { env, M, LESSONS, page, rows } = base(), p = page(7012, "r12-draw");
  assert.equal(env.run("!!TOOLS.sketch"), false, "這個環境沒有載畫板程式");
  const list = M.list({ pages: LESSONS[7012].pages, state: { pages: { "r12-draw": { ended: true } } }, mine: [], grp: [], group: 1 });
  assert.deepEqual(plain(list).map(s => [s.id, s.missing]), [["r12-draw", true]]);
  assert.deepEqual(rows(p, { text: "機翼寬一點", sk: { v: 1 } }), [{ q: "", a: "機翼寬一點" }]);
  assert.deepEqual(rows(p, { text: "", sk: null }), []);
});

test("臨時畫板排在課程頁後面、照開的先後，標題用老師打的；重設前的舊作答（頁~時間）不會出現", () => {
  const { M, LESSONS } = base();
  const state = { pages: { "sk-200": { ended: true, openedAt: 200, title: "" }, "sk-100": { open: true, openedAt: 100, title: "畫出你的水壺" }, "1-2": { ended: true }, "1-6": { resetAt: 5 } } };
  const mine = [{ page: "1-6~170000", data: { choice: "甲" }, sent: { choice: "甲" } }, { page: "1-2~170000", data: { text: "舊的" }, sent: { text: "舊的" } }, { page: "sk-100", data: { text: "圓的" }, sent: { text: "圓的" } }];
  const list = plain(M.list({ pages: LESSONS[1].pages, state, mine, grp: [], group: 1 }));
  assert.deepEqual(list.map(s => [s.id, s.title, s.adhoc, s.answer]), [
    ["1-2", LESSONS[1].pages.find(p => p.id === "1-2").title, false, "empty"], ["sk-100", "畫出你的水壺", true, "sent"], ["sk-200", "手寫畫板", true, "empty"]]);
});

test("清單照課程順序；沒開放過但已經有作答的頁也列；沒有課堂資料時是空清單", () => {
  const { M, LESSONS } = base();
  const list = M.list({ pages: LESSONS[1].pages, state: { pages: { "1-9": { ended: true }, "1-2": { published: true } } }, mine: [{ page: "1-6", data: { choice: "甲" } }], grp: [], group: 1 });
  assert.deepEqual(plain(list).map(s => [s.id, s.answer]), [["1-2", "empty"], ["1-6", "draft"], ["1-9", "empty"]]);
  assert.deepEqual(plain(M.list({})), []);
  assert.deepEqual(plain(M.list({ pages: LESSONS[1].pages, state: null, mine: null, grp: null })), []);
});

test("counts()：交了、沒交加起來是要交的頁數；fixable 只算老師還在收的", () => {
  const { M, LESSONS } = base();
  const state = { pages: { "1-1a": { ended: true }, "1-2": { ended: true }, "1-6": { open: true }, "1-9": { open: true } } };
  const mine = [{ page: "1-1a", data: { choice: "設計的問題" }, sent: { choice: "設計的問題" } }, { page: "1-6", data: { choice: "甲" } }, { page: "1-9", data: { a: ["新"] }, sent: { a: ["舊"] } }];
  const list = M.list({ pages: LESSONS[1].pages, state, mine, grp: [], group: 1 });
  assert.deepEqual(plain(M.counts(list)), { total: 4, sent: 2, missing: 2, fixable: 1 }); // 1-2 收件了補不了，1-6 還能送；1-9 改過也算交了
});

/* ---------- 題目／我的回答 ---------- */
test("rows()：每種內建題型的題目和回答對得上，沒寫的題目不列", () => {
  const { env, page, ofType, rows } = base(), guides = plain(env.run("VOICE_GUIDES")), acts = plain(env.run("GLOVE_ACTIONS")), roleName = env.run("i => roleCard(i).name");
  const vote = page(1, "1-6"), wall = page(1, "1-2"), judge = page(1, "1-7"), rubric = ofType("rubric"), need = ofType("needcheck"), tri = ofType("tricolor"), fb = page(1, "1-9");
  const same = (p, d, want) => assert.deepEqual(rows(p, d), want.map(([q, a]) => ({ q, a })), p.type);
  same(vote, { choice: vote.options[1] }, [[vote.question, vote.options[1]]]);
  same(page(1, "1-1a"), { choice: "設計的問題" }, [["珍珠卡在吸管裡", "設計的問題"]]); // 沒有題目的投票用圖說
  same(wall, SAMPLES.wall(), [[wall.prompt, "蓋子打不開"]]);
  same(page(1, "1-5"), { order: ["2", null, "3", null, null, null], desc: ["", "", "", "", "", ""] }, [["我們排的順序", "2 → ？ → 3 → ？ → ？ → ？"]]);
  same(page(1, "1-5"), SAMPLES.sort(), [["我們排的順序", "2 → 1 → 3 → 4 → 5 → 6"], ["我們選的說明", "A → B → C → D → E → F"]]);
  same(ofType("presort"), SAMPLES.presort(), [["我排的順序", "3 → ？ → ？ → ？ → ？ → ？"]]);
  same(judge, { rows: [{ v: "錯", to: "細部設計", basis: "p.34", rewrite: "先畫草圖" }, {}, { v: "籠統" }, { v: "錯" }, { v: "對" }] }, [
    [`1．${judge.rows[0][0]}`, "放錯，應該在：細部設計；依據 p.34；改寫：先畫草圖"], [`3．${judge.rows[2][0]}`, "太籠統"], [`4．${judge.rows[3][0]}`, "放錯，應該在：還沒選"], [`5．${judge.rows[4][0]}`, "放對"]]);
  same(page(1, "1-8"), { product: { choice: "其他", other: "畚箕" }, pain: "不貼地", stages: ["訪問同學", "", "畫圖"] }, [
    ["1. 我們要改造的產品", "畚箕"], ["2. 這個產品最不方便的情況是（一句）", "不貼地"], ["1 規劃", "訪問同學"], ["3 系統整體設計", "畫圖"]]);
  same(page(12, "2-12"), { target: "國中生", needs: ["單手能開", "", "不漏水"], needSrc: ["2", "", "other"] }, [
    ["1. 我們的產品主要做給", "國中生"], ["3. 下節問卷想確認的 3 個需求（每條選出清單上的來源）（1）", "單手能開（清單第 2 條）"], ["3. 下節問卷想確認的 3 個需求（每條選出清單上的來源）（3）", "不漏水（不在清單上，要再查證）"]]);
  same(fb, { a: ["", "排序很難"] }, [[fb.questions[1], "排序很難"]]);
  same(page(2, "2-2"), { r1: { a0: "卡住了", c0: ["卡片抽不出來", "其他"] }, r2: { a2: "順利完成", op: true } }, [[`第一輪　${acts[0]}`, "卡住了（卡片抽不出來、其他）"], [`第二輪　${acts[2]}`, "順利完成"]]);
  same(page(2, "2-2"), { r1: { a0: "卡住了", c0: ["其他"], w0: "手套太厚" } }, [[`第一輪　${acts[0]}`, "卡住了（其他、手套太厚）"]]); // 自己填的原因
  same(page(2, "2-6"), SAMPLES.voice(), [[guides[0][0], "下午上課想喝水"], [guides[0][2], "想要單手就能開"]]);
  same(page(2, "2-6"), { unused: true, a: ["看過媽媽用"] }, [[guides[1][0], "看過媽媽用"]]); // 沒用過的人看到的是另一套題目
  same(page(2, "2-7"), SAMPLES.cards(), [["抽到的角色卡", [1, 2].map(roleName).join("、")], ["需求 1", "撐傘的人，拿東西時，一手就拉得開"]]);
  same(page(2, "2-8"), SAMPLES.aicompare(), [["1．要輕", "我們沒有想到，黃"], ["2．要便宜", "還沒判斷"]]);
  same(page(2, "2-8"), { ai: { lines: ["要輕"] }, judge: { 要輕: { t: "有", c: "red" } } }, [["1．要輕", "我們有想到，紅"]]);
  same(tri, SAMPLES.tricolor(), [[tri.quote, "紅：把女生說成都一樣"]]);
  same(page(2, "2-10"), SAMPLES.pickone(), [["我們選的一條", "要輕"], ["判斷", "綠：心聲牆有三個人寫"]]);
  same(rubric, SAMPLES.rubric(rubric), [[rubric.items[0], "3 顆星"], [rubric.suggest, "寫得更具體"]]);
  same(need, SAMPLES.needcheck(), [["我們選的需求", "第 2 條"], [need.checks[0], "有"], [need.suggest, "情況寫清楚"]]);
  same(need, { pick: 0 }, [["我們選的需求", "第 1 條"]]);
  const survey = ofType("survey"), check = survey.items.find(it => it.kind === "check");
  same(survey, { [check.key]: check.options.slice(0, 2) }, [[check.label, check.options.slice(0, 2).join("、")]]);
  const wsq = page(11, "1-3w"), items = wsq.sections.flatMap(s => s.items), pair = items.find(i => i.kind === "stagepair"), text = items.find(i => i.kind === "text");
  // 排順序的自學題現在沒有課程在用，但學生頁認得，給一頁假的
  same({ type: "wsq", sections: [{ items: [{ key: "o1", kind: "order6", label: "排六個階段" }] }] }, { o1: ["1", null, null, null, null, null] }, [["排六個階段", "1 → ？ → ？ → ？ → ？ → ？"]]);
  same(wsq, { [pair.key]: { stage: "細部設計", text: "調數值" } }, [[pair.label, "細部設計：調數值"]]);
  same(wsq, { [text.key]: "先小量做" }, [[text.label, "先小量做"]]);
});

test("rows()：工具頁用工具自己的一行摘要；空白作答不會寫出「任務 0/3」這種字", () => {
  const { env, ofType, rows } = base();
  const d = { best: { score: 8, ms: 9000, total: 10 }, tries: 2 }, p = ofType("energysort");
  assert.deepEqual(rows(p, d), [{ q: "", a: env.run("TOOLS.energysort").summary(p, d) }]);
  assert.match(rows(p, d)[0].a, /最佳 8\/10/);
  assert.notEqual(env.run("TOOLS.gearlab").summary(ofType("gearlab"), {}), "", "這個工具對空白作答也會回字");
  assert.deepEqual(rows(ofType("gearlab"), {}), []);
});

test("rows() 回純文字：學生打的 < > 原樣留著（畫面要自己跳脫）", () => {
  const { page, rows } = base();
  assert.equal(rows(page(1, "1-2"), { text: "<b>\"蓋子\"</b>" })[0].a, "<b>\"蓋子\"</b>");
});

test("不洩漏答案：小測只回學生選的那一個，沒有對錯記號，也沒有正確選項", () => {
  const { LESSONS, rows } = base();
  let n = 0;
  for (const L of Object.values(LESSONS)) for (const p of L.pages.filter(q => q.type === "rquiz")) p.items.forEach((it, i) => {
    if (typeof it.ans !== "number") return;
    const wrong = it.options.findIndex((_, k) => k !== it.ans), got = rows(p, { a: { [i]: wrong }, done: true });
    assert.deepEqual(got, [{ q: it.q, a: it.options[wrong] }], p.id);
    n++;
  });
  assert.ok(n > 10, "有答案的小測題數：" + n);
});

test("所有課程每一頁餵空的或格式不對的作答都不丟錯，回來的一定是文字", () => {
  const { M, LESSONS } = base();
  const bad = [undefined, null, {}, [], "字串", 7, true, { rows: 5, a: 3, needs: "x", stars: "abc", order: 9 }, { rows: [null], needs: [null], a: { 0: 99 }, order: [{}], cards: [999], judge: [], ai: { lines: "x" } },
    { r1: null, r2: 5, check: 3, pick: "x", ai: null, product: 5, trials: [null], conds: [null], missions: null, best: null, lines: [null] }, { answers: null, done: "x", tries: null, 2: null, sk: 5, text: {} }];
  let n = 0;
  for (const L of Object.values(LESSONS)) for (const p of L.pages.filter(M.canAnswer)) for (const data of bad) {
    const out = M.rows(p, data);
    assert.ok(Array.isArray(plain(out)) && [...out].every(r => typeof r.q === "string" && typeof r.a === "string" && r.a !== ""), p.id);
    const row = { page: p.id, data, sent: data, attempts: null };
    assert.equal(M.list({ pages: [p], state: { pages: { [p.id]: { open: true, now: "2", round: 2 } } }, mine: [row], grp: [row], group: 1 }).length, 1, p.id);
    n++;
  }
  assert.ok(n > 1500, "試過的組合數：" + n);
});
