/* 計分（js/scores.js 與各工具的 score()）：課程成績表、跨班對照用的「得幾分、滿分幾分」。
   共同規則：沒有客觀分數、還沒送出、資料看不懂，都是 null，不可以變成 0 分。
   產品設計的答案（priv）全部是編的。這個 repo 是公開的，不可以換成真的答案。 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openTeacher } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v ?? null));

/* 所有課程的教材和工具都載好的老師頁（不開課堂）。priv＝老師限定的資料 */
let shared;
function desk(priv = {}) {
  if (!shared) { shared = createEnv({ page: "teacher", scripts: { until: "js/scores.js" } }); shared.loadAllCourses(); shared.run("var T = {}"); }
  shared.run("T").priv = priv;
  return shared;
}
/* 一堂課的資料：和 lesson_teacher_poll 回來的一樣 */
const D = (lesson, responses = [], state = {}) => ({ session: { lesson, groups: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 }, state }, responses });
const row = (page, owner, sent, more) => ({ page, owner, data: sent, sent, attempts: null, hidden: false, ...more });
/* 某一頁送出 sent 之後的分數 */
function score(lesson, id, sent, { owner = "p1", priv, state, more } = {}) {
  const t = desk(priv), p = t.run("pageById")(lesson, id);
  assert.ok(p, `第 ${lesson} 節沒有 ${id} 這一頁`);
  return plain(t.run("scoreOf")(p, D(lesson, [row(id, owner, sent, more)], state), owner));
}
const page = (lesson, id) => desk().run("pageById")(lesson, id);
const S = (got, max, note = "") => ({ got, max, note });
const part = (got, max, note) => ({ got, max, note, partial: true }); // 沒做完、沒登錄完：備註會寫進成績表

/* ---------- 各工具 ---------- */
test("能源分類：分數是主關最佳成績，滿分只算主關張數；挑戰關只寫在備註，學生資料裡的張數不採用", () => {
  const cards = page(801, "e1-sort").cards, main = cards.filter(c => !c.challenge).length, extra = cards.length - main;
  assert.ok(extra > 0, "這一頁要有挑戰題，這個測試才有意義");
  assert.deepEqual(score(801, "e1-sort", { best: { score: main, total: 99, ms: 1 } }), S(main, main));
  assert.deepEqual(score(801, "e1-sort", { best: { score: 5, total: 5, ms: 1 }, challenge: { score: 2, total: 99 } }), S(5, main, `挑戰關 2/${extra}`));
  assert.deepEqual(score(801, "e1-sort", { best: { score: 0, ms: 1 } }), S(0, main), "玩完一張都沒對是 0 分，不是沒有分數");
  assert.equal(score(801, "e1-sort", { challenge: { score: 2 } }), null, "沒有主關成績");
});

test("能量接力：滿分是一局的題數（perRound），不是題庫的題數；只打過對戰沒有分數", () => {
  const max = page(803, "e3-arcade").perRound, fn = desk().run("TOOLS.arcade.score"), items = Array(10).fill({});
  const full = p => fn({ items, ...p }, { data: { best: { score: 3 } } }).max;
  assert.deepEqual([full({ perRound: 8 }), full({ perRound: 12 }), full({})], [8, 10, 10], "題庫不夠一局、沒寫 perRound 時用題庫的題數");
  assert.deepEqual(score(803, "e3-arcade", { best: { score: max, ms: 9 }, tries: 2 }), S(max, max));
  assert.deepEqual(score(803, "e3-arcade", { best: { score: 3, ms: 9 } }), S(3, max));
  assert.equal(score(803, "e3-arcade", { duel: { id: "x", done: 4 } }), null);
});

test("電費猜猜看：滿分固定是全部題數，沒猜完的不算對並註明；完全沒猜就送出沒有分數", () => {
  const n = page(802, "e2-bill").pairs.length, all = ok => Array.from({ length: n }, (_, i) => ({ i, pick: "a", ok: ok(i) }));
  assert.deepEqual(score(802, "e2-bill", { guesses: all(() => true) }), S(n, n));
  assert.deepEqual(score(802, "e2-bill", { guesses: all(() => false) }), S(0, n));
  assert.deepEqual(score(802, "e2-bill", { guesses: [{ i: 1, pick: "a", ok: true }], mine: { w: 1 } }), part(1, n, "只猜 1 題"));
  assert.deepEqual(score(802, "e2-bill", { guesses: [{ i: 0, ok: true }, { i: 0, ok: true }, { i: 99, ok: true }] }), part(1, n, "只猜 1 題"), "重複的、教材裡沒有的題不算");
  assert.equal(score(802, "e2-bill", { guesses: [], mine: { w: 1 } }), null);
});

test("電費猜猜看：先送出「算我家」、再回頭補猜，補猜的只存成草稿，也要算分；沒送出過就還是不計分", () => {
  const n = page(802, "e2-bill").pairs.length, g = (i, ok = true) => ({ i, pick: "a", ok }), mine = { name: "冷氣", w: 900, h: 4 };
  const late = (sent, data) => score(802, "e2-bill", sent && { guesses: sent, mine }, { more: { data: data && { guesses: data, mine } } });
  assert.deepEqual(late([g(0)], [g(0), g(1), g(2, false)]), S(2, n));
  assert.deepEqual(late([], [g(1)]), part(1, n, "只猜 1 題"), "送出前一題都沒猜");
  assert.deepEqual(late([g(0, false)], [g(0)]), part(0, n, "只猜 1 題"), "同一題以送出的為準");
  assert.deepEqual(late([g(0)], null), part(1, n, "只猜 1 題"), "草稿是空的時候照送出的算");
  assert.equal(late(null, [g(0), g(1), g(2)]), null);
});

test("家電能量轉換：一次就對才算分，選錯過再改對的不算", () => {
  const p = desk().run("LESSONS")[802].pages.find(x => x.type === "household"), items = p.items;
  const answers = ok => Object.fromEntries(items.map((it, i) => [it.id, { ok: ok(i), tries: ok(i) ? 0 : 1 }]));
  assert.deepEqual(score(802, p.id, { answers: answers(() => true) }), S(items.length, items.length));
  assert.deepEqual(score(802, p.id, { answers: answers(i => i > 1) }), S(items.length - 2, items.length));
  assert.deepEqual(score(802, p.id, { answers: answers(() => false) }), S(0, items.length));
  assert.equal(score(802, p.id, { answers: {} }), null);
  const two = Object.fromEntries(items.slice(0, 2).map(it => [it.id, { ok: true, tries: 0 }]));
  assert.deepEqual(score(802, p.id, { answers: two }), part(2, items.length, "只完成 2 台"), "沒做完：滿分還是全部，備註寫出來");
});

test("齒輪實驗室：完成幾個任務就是幾分，滿分 3", () => {
  const id = desk().run("LESSONS")[803].pages.find(x => x.type === "gearlab").id;
  assert.deepEqual(score(803, id, { missions: { fast: { a: 24, b: 12 }, strong: { a: 12, b: 24 }, turn: true } }), S(3, 3));
  assert.deepEqual(score(803, id, { missions: { turn: true, other: true } }), S(1, 3));
  assert.deepEqual(score(803, id, { missions: {} }), S(0, 3));
});

test("組裝闖關：小組頁，完成的步數除以全部步數；不認得或重複的步驟不算", () => {
  const steps = page(804, "e4-build").steps.map(s => s.id), at = { owner: "g2" };
  assert.deepEqual(score(804, "e4-build", { done: steps }, at), S(steps.length, steps.length));
  assert.deepEqual(score(804, "e4-build", { done: [steps[0], steps[1], steps[1], "沒有這一步"] }, at), S(2, steps.length));
  assert.deepEqual(score(804, "e4-build", { done: [] }, at), S(0, steps.length));
});

test("競賽計分板：分數算在組上、從課堂狀態讀，不需要作答列，而且和投影的總分相同", async () => {
  const scores = {
    1: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" }, // 5＋4＋3＋2
    2: { wind: 0, body: "A" },                                  // 1＋5，還差速度和風扇
    3: {}                                                       // 登錄後又清空
  };
  const room = classroom({ lesson: 806, page: "e6-race", seats: 12, pageState: { scores } });
  const t = await openTeacher({ room, mode: "screen" }), p = t.run('pageById(806, "e6-race")');
  assert.equal(p.scope, undefined, "頁面沒有寫 scope，所以要靠 scoreBy");
  assert.equal(t.run("scoreScope")(p), "g");
  const of = owner => plain(t.run("scoreOf")(p, { session: room.session, responses: [] }, owner));
  assert.deepEqual(of("g1"), S(14, 20));
  assert.deepEqual(of("g2"), part(6, 20, "還有 2 項沒登錄"));
  assert.equal(of("g3"), null, "清空過的視同沒登錄");
  assert.equal(of("g4"), null, "沒登錄");
  for (const tr of t.$$(".ct-board tbody tr")) {
    const s = of("g" + /第 (\d+) 組/.exec(t.text(tr))[1]);
    assert.equal(t.text(tr.querySelector(".ct-tot")), s ? String(s.got) : "—", t.text(tr));
  }
});

test("例句朗讀：沒有得分；老師給的口說分另外列，三色和自願加倍算法不變，沒給過分的組是空的", () => {
  const t = desk(), p = t.run("LESSONS")[801].pages.find(x => x.type === "readaloud");
  assert.equal(score(801, p.id, { done: p.sentences.map(s => s.id), tries: {} }), null);
  const extra = (owner, scores) => plain(t.run("scoreExtraOf")(p, D(801, [], { pages: { [p.id]: { scores } } }), owner));
  const given = { 1: [{ c: "y" }, { c: "g", vol: true }, { c: "p" }], 2: [] }; // 1＋2×2＋3
  assert.deepEqual(extra("g1", given), { label: "口說加分", value: 8 });
  assert.deepEqual(extra("p3", given), { label: "口說加分", value: 8 }, "給座號時用他那一組的分數");
  assert.equal(extra("p4", given), null, "加分後又全部復原");
  assert.equal(extra("p9", given), null, "這個座號沒有分組");
  assert.equal(extra("p1"), null, "還沒給過分");
  assert.equal(t.run("scoreExtraOf")(page(801, "e1-sort"), D(801), "p1"), null, "沒有加分的工具");
});

test("Karel：基本題通過幾張地圖就是幾分；挑戰題只寫備註；認不得的結果沒有分數", () => {
  const pages = desk().run("LESSONS"), all = Object.values(pages).flatMap(L => L.pages).filter(p => p.type === "karel");
  const hard = all.find(p => p.challenges === 2);
  assert.ok(hard, "要有一頁有兩個挑戰題");
  const lessonOf = p => +Object.keys(pages).find(n => pages[n].pages.includes(p));
  const karel = (p, d) => score(lessonOf(p), p.id, { code: "x", ...d });
  // 現在每一節都有挑戰題，拿掉挑戰題的那一頁自己做
  const easy = d => plain(desk().run("scoreOf")({ ...hard, challenges: 0 }, D(lessonOf(hard), [row(hard.id, "p1", { code: "x", ...d })]), "p1"));
  assert.deepEqual(easy({ result: "3 / 4 通過" }), S(3, 4));
  assert.deepEqual(easy({ result: "0 / 4 通過" }), S(0, 4));
  assert.equal(easy({ result: "示範作答" }), null);
  assert.equal(easy({ result: "" }), null);
  assert.equal(easy({ result: "0 / 0 通過" }), null);
  const done = { code: "x", result: "1 / 1 通過", at: 1 };
  assert.deepEqual(karel(hard, { result: "1 / 1 通過", extra: { c1: done, c2: { ...done, result: "0 / 1 通過" } } }), S(1, 1, "挑戰通過 1/2"));
  assert.deepEqual(karel(hard, { result: "1 / 1 通過", extra: { c1: { code: "只有草稿", result: "1 / 1 通過" } } }), S(1, 1, "挑戰通過 0/2"), "還沒繳交的挑戰題不算");
});

test("獨立研究的選擇題：分母只算有答案的題；整頁沒有答案的投票沒有分數", () => {
  const p = page(7011, "r11-vote"), key = Object.fromEntries(p.items.map((it, i) => [i, it.ans])), n = p.items.length;
  assert.deepEqual(score(7011, "r11-vote", { a: key }), S(n, n));
  assert.deepEqual(score(7011, "r11-vote", { a: { ...key, 0: (key[0] + 1) % 3 } }), S(n - 1, n));
  assert.deepEqual(score(7011, "r11-vote", { a: {} }), S(0, n));
  const fn = desk().run("TOOLS.rquiz.score"), items = [{ ans: 0 }, {}, { ans: 2 }];
  assert.deepEqual(plain(fn({ items }, { data: { a: { 0: 0, 1: 1, 2: 1 } } })), { got: 1, max: 2 }, "答案是第 0 個選項也算有答案");
  assert.equal(fn({ items: [{}, {}] }, { data: { a: { 0: 0 } } }), null);
});

/* ---------- 產品設計 ---------- */
const PRIV = {
  "1-6": { answer: "編的選項甲" }, "1-7": { answers: [{ v: "對" }, { v: "錯", to: "編的階段甲" }, { v: "籠統" }] },
  "v2-1-6": { answer: "編的選項乙" }
};
const miss = { orderOk: true, descOk: false, ms: 1000 }, miss2 = { orderOk: false, descOk: true, ms: 1000 }, hit = { orderOk: true, descOk: true, ms: 2000 };

test("產品設計 1-5 搶答：第幾次答對都是 1 分，搶過但都錯是 0 分，沒搶答沒有分數；不需要先有送出的作答", () => {
  const sort = attempts => score(1, "1-5", null, { owner: "g1", more: { attempts, data: { order: [] } } });
  assert.deepEqual(sort([{ ...hit, n: 1 }]), S(1, 1, "第 1 次答對"));
  assert.deepEqual(sort([miss, hit]), S(1, 1, "第 2 次答對"));
  assert.deepEqual(sort([miss, miss]), S(0, 1), "順序對、說明錯");
  assert.deepEqual(sort([miss2, miss2]), S(0, 1), "說明對、順序錯");
  assert.equal(sort([]), null);
  assert.equal(sort(null), null);
});

test("產品設計 1-6、1-7：答案跟著那一堂的版本；沒有答案時沒有分數，不是 0 分", () => {
  const vote = (lesson, choice, priv = PRIV) => score(lesson, "1-6", { choice }, { priv });
  assert.deepEqual(vote(1, "編的選項甲"), S(1, 1));
  assert.deepEqual(vote(1, "編的選項乙"), S(0, 1));
  assert.deepEqual(vote(11, "編的選項乙"), S(1, 1), "新版用新版的答案");
  assert.equal(vote(1, ""), null);
  assert.equal(vote(1, "編的選項甲", {}), null);
  const judge = (rows, priv = PRIV) => score(1, "1-7", { rows }, { owner: "g1", priv });
  assert.deepEqual(judge([{ v: "對" }, { v: "錯", to: "編的階段甲" }, { v: "籠統" }]), S(3, 3));
  assert.deepEqual(judge([{ v: "對" }, { v: "錯", to: "放到別的階段" }]), S(1, 3), "放錯階段、沒作答的列不算對");
  assert.equal(judge([{ v: "對" }], {}), null);
  assert.equal(score(1, "1-1a", { choice: "設計的問題" }, { priv: PRIV }), null, "其他投票頁沒有對錯");
});

test("產品設計 1-5、1-6、1-7 的分數和整班分析表的對錯一致", async () => {
  const room = classroom({ lesson: 1, page: "1-6", seats: 9, priv: PRIV });
  const t = await openTeacher({ room });
  const responses = [
    { ...row("1-5", "g1", null), attempts: [miss, hit] }, { ...row("1-5", "g2", null), attempts: [miss, miss] },
    row("1-6", "p1", { choice: "編的選項甲" }), row("1-6", "p2", { choice: "編的選項乙" }), row("1-6", "p3", null, { data: { choice: "編的選項甲" } }),
    row("1-7", "g1", { rows: [{ v: "對" }, { v: "對" }, { v: "籠統" }] }), row("1-7", "g2", null, { data: { rows: [{ v: "對" }] } })
  ];
  const data = { session: room.session, responses };
  t.run("REC").data = { 1: data };
  let blob;
  t.window.URL = class extends URL { static createObjectURL(b) { blob = b; return "blob:test"; } static revokeObjectURL() {} };
  t.run("recSheet()");
  const table = (await blob.text()).slice(1).split("\r\n").map(l => l.split(",")), head = table[0];
  const cell = (seat, name) => { const i = head.findIndex(h => h.startsWith(name)); assert.ok(i > 0, "整班分析表沒有「" + name + "」欄"); return table.find(l => l[0] === String(seat))[i]; };
  const of = (id, owner) => t.run("scoreOf")(t.run("pageById")(1, id), data, owner);
  for (let seat = 1; seat <= 9; seat++) {
    const g = "g" + room.session.groups[seat], sort = of("1-5", g), vote = of("1-6", "p" + seat), judge = of("1-7", g);
    const s = cell(seat, "1-5 搶答結果");
    if (sort) assert.ok(sort.got ? s.startsWith(sort.note) : s === "2 次都有錯", `${seat} 號 1-5：${s}`); else assert.equal(s, "沒有搶答");
    assert.equal(cell(seat, "1-6 對錯"), vote ? (vote.got ? "對" : "錯") : "未交", seat + " 號 1-6");
    assert.equal(cell(seat, "1-7 答對列數"), judge ? String(judge.got) : "未交", seat + " 號 1-7");
  }
  assert.deepEqual([of("1-5", "g1").got, of("1-6", "p1").got, of("1-7", "g1").got], [1, 1, 2]);
});

/* ---------- 共同規則 ---------- */
test("沒送出的草稿不計分；送出後又改、還沒重交的，用上次送出的那一份", () => {
  const best = n => ({ best: { score: n, ms: 1 } }), max = page(803, "e3-arcade").perRound;
  assert.equal(score(803, "e3-arcade", null, { more: { data: best(5) } }), null);
  assert.deepEqual(score(803, "e3-arcade", best(3), { more: { data: best(5) } }), S(3, max));
  const t = desk();
  assert.equal(t.run("scoreOf")(page(803, "e3-arcade"), D(803, [row("e3-arcade", "p2", best(3))]), "p1"), null, "別人的作答不能算到自己身上");
  assert.equal(t.run("scoreOf")(page(803, "e3-arcade"), D(803, [row("e1-sort", "p1", best(3))]), "p1"), null, "別頁的作答也不能");
});

test("算出來的數字不合理（超過滿分、負的、不是數字、滿分 0）一律沒有分數，工具丟錯也不影響整張表", () => {
  const t = desk(), tool = t.run("TOOLS"), p = { id: "x", type: "計分測試" };
  const of = fn => { tool[p.type] = { score: fn }; try { return plain(t.run("scoreOf")(p, D(1, [row("x", "p1", {})]), "p1")); } finally { delete tool[p.type]; } };
  assert.deepEqual(of(() => ({ got: 1, max: 2 })), S(1, 2), "沒有備註時補空字串");
  for (const r of [{ got: 3, max: 2 }, { got: -1, max: 2 }, { got: "1", max: 2 }, { got: NaN, max: 2 }, { got: 1, max: Infinity }, { got: 0, max: 0 }, {}, null, undefined])
    assert.equal(of(() => r), null, JSON.stringify(r));
  assert.equal(of(() => { throw new Error("壞掉"); }), null);
});

test("每一種會計分的頁，作答缺欄位或亂寫都不丟錯，而且不會算出超過滿分的成績", () => {
  const t = desk(PRIV), junk = [{}, [], "亂寫", 7, true];
  for (const k of ["a", "best", "guesses", "answers", "missions", "done", "result", "rows", "choice"]) for (const v of [null, "亂寫", 99, [null], {}, { score: "多" }]) junk.push({ [k]: v });
  junk.push({ best: { score: 9999 } }, { code: "x", result: "9 / 3 通過" });
  let n = 0;
  for (const [lesson, L] of Object.entries(t.run("LESSONS"))) for (const p of L.pages) {
    const owner = t.run("scoreScope")(p) + "1";
    for (const d of junk) {
      const s = t.run("scoreOf")(p, D(+lesson, [row(p.id, owner, d, { attempts: [{}] })], { pages: { [p.id]: { scores: { 1: d } } } }), owner);
      if (s === null) continue;
      n++;
      assert.ok(s.got >= 0 && s.got <= s.max && s.max > 0 && !/undefined|NaN|null/.test(s.note), `${lesson} ${p.id} ${JSON.stringify(d)} → ${JSON.stringify(s)}`);
    }
  }
  assert.ok(n > 0);
});

test("所有課程每一頁：示範作答拿去計分不會丟錯；該有分數的工具都算得出來，沒有對錯的工具都沒有分數", () => {
  const t = desk(), scored = new Set(), none = new Set();
  for (const [lesson, L] of Object.entries(t.run("LESSONS"))) for (const p of L.pages) {
    const tool = t.run("TOOLS")[p.type]; if (!tool?.demo) continue;
    const owner = t.run("scoreScope")(p) + "1", state = { pages: {} };
    const sent = plain(tool.demo(p, { seat: 1, g: 1, state }));
    const s = t.run("scoreOf")(p, D(+lesson, [row(p.id, owner, sent)], state), owner);
    (s ? scored : none).add(p.type);
    if (s) assert.ok(Number.isInteger(s.got) && Number.isInteger(s.max) && s.got <= s.max, lesson + " " + p.id);
  }
  assert.deepEqual([...scored].sort(), ["arcade", "assembly", "contest", "elecbill", "energysort", "gearlab", "household", "karel", "rquiz"]);
  assert.deepEqual([...none].filter(x => !scored.has(x)).sort(), ["fandesign", "rchart", "rdata", "readaloud", "rform", "rshow", "showtime", "sketch"]);
});

test("不計入合計的預測頁：每個代號都真的有這一頁，而且算得出分數；Karel 每一節的第一題都在名單裡", () => {
  const t = desk(), all = Object.values(t.run("LESSONS")).flatMap(L => L.pages), skip = [...t.run("SCORE_SKIP")];
  assert.ok(skip.length);
  for (const id of skip) assert.ok(all.some(p => p.id === id && p.type === "rquiz" && p.items.some(it => it.ans != null)), id);
  assert.deepEqual(skip.filter(id => id.startsWith("kl")).sort(), all.map(p => p.id).filter(id => /^kl\d+-guess$/.test(id)).sort());
});

test("獨立研究的列印內容：五種作答頁都有 detail，學生打的標籤會照文字顯示", () => {
  const T = desk().run("TOOLS");
  for (const type of ["rquiz", "rform", "rdata", "rchart", "rshow"]) assert.equal(typeof T[type].detail, "function", type);
  const p = { type: "rform", fields: [{ key: "q", kind: "long", label: "我們的問題" }] };
  const html = T.rform.detail(p, { q: "<script>壞</script>" });
  assert.match(html, /我們的問題/); assert.match(html, /&lt;script&gt;壞/); assert.doesNotMatch(html, /<script/);
  assert.match(T.rshow.detail({ type: "rshow" }, { 2: { good: "標題清楚", ask: "為什麼？" } }), /給第 2 組.*標題清楚.*為什麼？/);
});
