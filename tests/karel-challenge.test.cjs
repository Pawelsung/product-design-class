// Karel 挑戰題：一頁裡有基本題和挑戰題，各自的程式、結果、繳交互不影響；舊資料照樣讀得到。
// 第一批是第 1 節，第二批是第 2–4 節（有幾題是好幾張地圖、同一份程式每張各自判定，還有一題有行數上限）。
// 這個檔案不能出現任何一題的解法：測判定時用的是自己編的小地圖和小程式，和真的題目無關。
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm"), fs = require("fs"), path = require("path");
const { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "../");
const read = f => fs.readFileSync(root + f, "utf8");

/* ---------- 平台端：js/tools/karel.js ---------- */
// 假的頁面環境：只留 Lab 視窗用得到的東西，Lab 傳來的訊息由測試直接丟給監聽函式。
function platform() {
  const posted = [], listeners = [];
  const frame = { contentWindow: { postMessage: m => posted.push(m) }, contentDocument: { body: { style: {} } } };
  const status = {}, box = { querySelector: s => s === "iframe" ? frame : s === "span" ? status : {}, remove() {}, showModal() {} };
  const ctx = vm.createContext({
    URLSearchParams, URL, TextEncoder, console, setTimeout, clearTimeout, setInterval: () => {},
    location: { search: "", href: "https://example.test/index.html", origin: "https://example.test" },
    localStorage: { getItem: () => null },
    MutationObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({ fontFamily: "" }),
    document: { getElementById: () => ({}), querySelector: () => ({}), addEventListener: () => {}, createElement: () => box, body: { classList: { add: () => {} }, appendChild: () => {} } },
    window: { addEventListener: (type, f) => { if (type === "message") listeners.push(f); } }
  });
  // Karel 的教材檔全部載入（之後哪一節搬到自己的檔案，這裡不用改）
  const karel = fs.readdirSync(root + "js/courses").filter(f => /^g8-karel-.*\.js$/.test(f)).sort().map(f => "courses/" + f.slice(0, -3));
  for (const f of ["content", "catalog", "courses/g8-karel", ...karel, "common", "tools", "makeup", "class-manager", "qr-desk", ...require("./helpers/env.cjs").partNames("teacher")]) vm.runInContext(read("js/" + f + ".js").replace(/\nboot\(\);/, ""), ctx);
  vm.runInContext(read("js/tools/karel.js"), ctx);
  const { LESSONS, TOOLS } = vm.runInContext("({ LESSONS, TOOLS })", ctx);
  return { LESSONS, K: TOOLS.karel, posted, status, send: data => listeners[0]({ origin: "https://example.test", source: frame.contentWindow, data }) };
}
const env = platform(), { LESSONS, K } = env;
// P1 是有兩個挑戰題的頁面（第 1 節）；P0 是沒有挑戰題的頁面（八節現在都有，拿第 5 節去掉 challenges 來測）
const P1 = LESSONS[8101].pages.find(p => p.id === "kl1-1"), P0 = { ...LESSONS[8105].pages.find(p => p.type === "karel"), challenges: undefined };
const copy = v => JSON.parse(JSON.stringify(v));
// 某一題已繳交的三樣東西：程式、結果、繳交時間
const handed = (sent, id) => { const s = K.sentOf(sent, id); return s && copy({ code: s.code, result: s.result, at: s.at }); };
// 一位學生的平板：row 是平台上那一列，local 是還沒存上去的草稿。save 照資料庫的做法，繳交就是整包變成已繳交。
function tablet(row) {
  const t = { row: row || null, local: null, drafts: 0 };
  t.api = {
    S: { phase: "active", seat: 2, session: { state: {} } }, isOpen: () => true, ps: () => ({}), statusBox: () => "",
    server: () => t.row, val: () => t.local || copy(t.row?.data || {}),
    setVal: (p, part, v) => { t.local = v; }, queueDraft: () => { t.drafts++; t.row = Object.assign({}, t.row, { data: copy(t.local) }); },
    save: async () => { const v = copy(t.local); t.row = { data: v, sent: copy(v), sent_ms: (t.row?.sent_ms || 1000) + 1 }; }
  };
  return t;
}
// 開 Lab、等它報到，回傳平台送進 Lab 的第一包資料
function open(p, t) {
  env.posted.length = 0;
  K.studentClick(p, { dataset: { op: "start" } }, t.api);
  env.send({ kind: "ready" });
  return env.posted.find(m => m.kind === "init");
}
const lastAck = () => env.posted.filter(m => m.kind === "ack").pop();
const tapi = rows => ({ people: () => rows, seats: () => [1, 2, 3, 4, 5], isOpen: () => true });

test("舊資料 {code, result} 就是基本題：讀得到、看得到、開 Lab 帶得回來", () => {
  const sent = { code: "def main():\n    move()", result: "1 / 1 通過" };
  assert.equal(K.sentOf(sent, "base").code, sent.code);
  assert.equal(K.sentOf(sent, "c1"), null);
  // 舊的草稿：交過之後又改，data 裡是新程式、結果是空的
  const t = tablet({ data: { code: "def main():\n    pass", result: "" }, sent, sent_ms: 5000 });
  const init = open(P1, t);
  assert.equal(init.code, "def main():\n    pass", "草稿帶回 Lab");
  assert.deepEqual(copy(init.work.base), { code: "def main():\n    pass", sent });
  assert.deepEqual(copy(init.work.c1), { sent: null });
  assert.match(K.student(P1, t.api), /已繳交 · 基本題 1 \/ 1 通過<\/p><p>下一題是「挑戰一」，進 Karel Lab 繼續挑戰。<\/p>/);
  assert.match(K.controls(P1, {}, tapi([{ owner: "p2", sent, sent_ms: 5000 }])), /全部通過 1 人<\/span> 2 號/);
  assert.equal(K.summary(P1, sent), "基本題 1 / 1 通過｜挑戰一 未繳交｜挑戰二 未繳交");
});

test("上鎖：前一題已繳交而且全部通過才開；只看平台上已繳交的那一包", () => {
  assert.ok(K.unlocked(P1, null, "base"));
  assert.ok(!K.unlocked(P1, null, "c1"), "還沒交基本題");
  assert.ok(!K.unlocked(P1, { code: "x", result: "0 / 1 通過" }, "c1"), "交了但沒過");
  assert.ok(K.unlocked(P1, { code: "x", result: "1 / 1 通過" }, "c1"));
  assert.ok(!K.unlocked(P1, { code: "x", result: "1 / 1 通過" }, "c2"), "挑戰一還沒過");
  assert.ok(!K.unlocked(P1, { code: "x", result: "1 / 1 通過", extra: { c1: { code: "y", result: "1 / 1 通過" } } }, "c2"), "沒有繳交時間的只是草稿");
  assert.ok(K.unlocked(P1, { code: "x", result: "1 / 1 通過", extra: { c1: { code: "y", result: "1 / 1 通過", at: 9 } } }, "c2"));
  assert.ok(!K.unlocked(P0, { code: "x", result: "1 / 1 通過" }, "c1"), "沒有挑戰題的頁面沒有 c1");

  // 草稿那一包寫著通過也沒用：平台只認已繳交的
  const t = tablet({ data: { code: "x", result: "1 / 1 通過" } });
  open(P1, t);
  env.send({ kind: "send", id: "c1", code: "c1 的程式", result: "1 / 1 通過" });
  assert.equal(lastAck().ok, false);
  assert.match(lastAck().message, /前一題/);
  assert.equal(t.row.sent, undefined, "沒有存成已繳交");
});

test("繳交一題不會改到其他題：已繳交的程式、結果、時間都原封不動，草稿也都還在", async () => {
  const t = tablet();
  open(P1, t);
  env.send({ kind: "draft", id: "base", code: "基本題第一版" });
  assert.deepEqual(copy(t.row.data), { code: "基本題第一版", result: "" }, "還沒交過，存成舊格式的草稿");
  await env.send({ kind: "send", id: "base", code: "基本題第一版", result: "1 / 1 通過" });
  assert.deepEqual(lastAck(), { kind: "ack", id: "base", message: "已繳交 · 基本題 1 / 1 通過", ok: true, sent: true });
  const base = handed(t.row.sent, "base");
  assert.equal(typeof base.at, "number");

  // 挑戰一寫到一半（草稿）、基本題又改了幾個字（草稿）：已繳交的基本題不能變
  env.send({ kind: "draft", id: "c1", code: "挑戰一草稿" });
  env.send({ kind: "draft", id: "base", code: "基本題改到一半" });
  assert.deepEqual(copy(t.row.sent), base, "存草稿不動已繳交的版本");
  assert.deepEqual(copy(t.row.data), { ...base, draft: "基本題改到一半", extra: { c1: { code: "挑戰一草稿", result: "" } } });

  // 繳交挑戰一：基本題已繳交的那一份一個字都不變，基本題的草稿也還在
  await env.send({ kind: "send", id: "c1", code: "挑戰一完成", result: "1 / 1 通過" });
  assert.equal(lastAck().message, "已繳交 · 挑戰一 1 / 1 通過");
  assert.deepEqual(handed(t.row.sent, "base"), base);
  assert.deepEqual(base, { code: "基本題第一版", result: "1 / 1 通過", at: base.at });
  assert.equal(t.row.sent.draft, "基本題改到一半");
  const c1 = handed(t.row.sent, "c1");
  assert.equal(c1.code, "挑戰一完成");

  // 重開 Lab：三題各自的草稿和已繳交結果都帶得回來
  const init = open(P1, t);
  assert.equal(init.work.base.code, "基本題改到一半");
  assert.deepEqual(copy(init.work.base.sent), { code: "基本題第一版", result: "1 / 1 通過" });
  assert.deepEqual(copy(init.work.c1), { code: "挑戰一完成", sent: { code: "挑戰一完成", result: "1 / 1 通過" } });

  // 挑戰二交了一份沒過的，再回頭把基本題重交：挑戰一、挑戰二已繳交的都不變
  await env.send({ kind: "send", id: "c2", code: "挑戰二沒過", result: "0 / 1 通過" });
  const c2 = handed(t.row.sent, "c2");
  assert.deepEqual([handed(t.row.sent, "base"), handed(t.row.sent, "c1")], [base, c1]);
  await env.send({ kind: "send", id: "base", code: "基本題第二版", result: "1 / 1 通過" });
  assert.deepEqual(handed(t.row.sent, "c1"), c1);
  assert.deepEqual(handed(t.row.sent, "c2"), c2);
  assert.equal(K.sentOf(t.row.sent, "base").code, "基本題第二版");
  assert.equal(K.sentOf(t.row.sent, "base").draft, undefined, "交出去的就是最新的，不留草稿");
  assert.equal(K.summary(P1, t.row.sent), "基本題 1 / 1 通過｜挑戰一 1 / 1 通過｜挑戰二 0 / 1 通過");
  assert.match(K.student(P1, t.api), /已繳交 · 基本題 1 \/ 1 通過・挑戰一 1 \/ 1 通過・挑戰二 0 \/ 1 通過/);
});

test("舊版交的基本題，之後交挑戰題：基本題補上原本的繳交時間，其他不變", async () => {
  const sent = { code: "舊版交的", result: "1 / 1 通過" };
  const t = tablet({ data: copy(sent), sent: copy(sent), sent_ms: 7777 });
  open(P1, t);
  env.send({ kind: "draft", id: "base", code: "舊版交的" });
  assert.deepEqual(copy(t.row.data), sent, "沒改內容，草稿和已繳交的一樣");
  await env.send({ kind: "send", id: "c1", code: "挑戰一", result: "1 / 1 通過" });
  assert.deepEqual(handed(t.row.sent, "base"), { ...sent, at: 7777 });
  assert.equal(handed(t.row.sent, "c1").code, "挑戰一");
});

test("程式太長不存：單題 30,000 字，整包不超過資料庫一次能收的大小", () => {
  const row = { sent: { code: "x", result: "1 / 1 通過" }, sent_ms: 1 };
  assert.match(K.receive(P1, row, {}, { kind: "draft", id: "c1", code: "a".repeat(30001) }, 1).error, /30,000/);
  assert.ok(K.receive(P1, row, {}, { kind: "draft", id: "c1", code: "a".repeat(30000) }, 1).value);
  const big = K.receive(P1, row, { extra: { c1: { code: "a".repeat(30000), result: "" } } }, { kind: "draft", id: "c2", code: "中".repeat(12000) }, 1);
  assert.match(big.error, /加起來太長/);
  assert.equal(K.receive(P1, row, {}, { kind: "draft", id: "c9", code: "x" }, 1), null, "不認得的題目代號不收");
  assert.equal(K.receive(P0, row, {}, { kind: "draft", id: "c1", code: "x" }, 1), null, "沒有挑戰題的頁面不收挑戰題");
});

test("控制台：多兩行挑戰題通過名單，點開座號看得到每一題的程式與結果", () => {
  const pass = "1 / 1 通過";
  const rows = [
    { owner: "p3", sent: { code: "三號基本", result: pass, at: 1, extra: { c1: { code: "三號挑戰一", result: pass, at: 2 }, c2: { code: "三號挑戰二", result: pass, at: 3 } } } },
    { owner: "p1", sent: { code: "一號基本", result: pass, at: 1, extra: { c1: { code: "一號挑戰一", result: pass, at: 2 }, c2: { code: "一號挑戰二草稿", result: "" } } } },
    { owner: "p4", sent: { code: "四號基本", result: pass, extra: { c1: { code: "四號挑戰一", result: "0 / 1 通過", at: 2 } } } },
    { owner: "p5", sent: { code: "五號基本", result: "0 / 1 通過" } }
  ];
  const h = K.controls(P1, {}, tapi(rows));
  assert.match(h, /全部通過 3 人<\/span> 1、3、4 號/);
  assert.match(h, /還沒通過 1 人<\/span> 5 號/);
  assert.match(h, /還沒交 1 人<\/span> 2 號/);
  assert.match(h, /挑戰一通過 2 人<\/span> 1、3 號/);
  assert.match(h, /挑戰二通過 1 人<\/span> 3 號/);
  assert.match(h, /<summary>✓ 3 號 · 1 \/ 1 通過 · 挑戰一 ✓ · 挑戰二 ✓<\/summary>/);
  assert.match(h, /<summary>✓ 4 號 · 1 \/ 1 通過 · 挑戰一 未過<\/summary>/);
  for (const code of ["三號基本", "三號挑戰一", "三號挑戰二", "四號挑戰一"]) assert.ok(h.includes("<pre>" + code + "</pre>"), code);
  assert.ok(!h.includes("一號挑戰二草稿"), "沒繳交的草稿不列出來");
  // 匿名投影核對的是每個座號的第一個 <pre>，一定要是基本題
  for (const d of h.split("<details>").slice(1)) assert.match(d, /^<summary>[^]*?<\/summary><p class="kl-part"><strong>基本題<\/strong>[^]*?<\/p><pre>.號基本<\/pre><button[^>]*data-op="share"/);

  const screen = K.screen(P1, {}, tapi(rows));
  assert.match(screen, /已繳交 4 \/ 5　挑戰一通過 2 人　挑戰二通過 1 人　<button/);
  assert.ok(!/號/.test(screen.replace(/<button[^]*$/, "")), "投影只有人數，沒有座號");
});

test("示範模式的模擬作答：每個座號做到不同的地方，沒有挑戰題的頁面維持原樣", () => {
  assert.deepEqual(copy(K.demo(P0, { seat: 3 })), { code: "def main():\n    move()", result: "示範作答" });
  const rows = [1, 2, 3, 4].map(seat => ({ owner: "p" + seat, sent: K.demo(P1, { seat }) }));
  const h = K.controls(P1, {}, tapi(rows));
  assert.match(h, /全部通過 3 人<\/span> 1、2、3 號/);
  assert.match(h, /挑戰一通過 2 人<\/span> 2、3 號/);
  assert.match(h, /挑戰二通過 1 人<\/span> 3 號/);
});

test("沒有挑戰題的節：學生頁、控制台、投影、CSV、送進 Lab 的資料都和原來一樣", async () => {
  const sent = { code: "def main():\n    move()", result: "3 / 3 通過" };
  const rows = [{ owner: "p1", sent, sent_ms: 11 }, { owner: "p3", sent: { code: "x", result: "0 / 3 通過" }, sent_ms: 12 }];
  const act = (op, title, extra = "") => '<button class="btn sm" data-act="tool" data-op="' + op + '" ' + extra + ">" + title + "</button>";
  assert.equal(K.controls(P0, {}, tapi(rows)),
    '<div class="t-sec kl-page" data-kl-page="' + P0.id + '"><strong>程式檢閱 · 2 份</strong>' +
    '<p class="kl-sum"><span class="chip ok">全部通過 1 人</span> 1 號<br><span class="chip warn">還沒通過 1 人</span> 3 號<br><span class="chip">還沒交 3 人</span> 2、4、5 號</p>' +
    "<p>投影前請確認程式與註解沒有個人資訊。成績來自學生自測。</p>" +
    "<details><summary>✓ 1 號 · 3 / 3 通過</summary><pre>def main():\n    move()</pre>" + act("share", "匿名投影此版本", 'data-index="0"') + "</details>" +
    "<details><summary>3 號 · 0 / 3 通過</summary><pre>x</pre>" + act("share", "匿名投影此版本", 'data-index="1"') + "</details></div>");
  assert.equal(K.screen(P0, {}, tapi(rows)),
    '<section class="kl-page" data-kl-page="' + P0.id + '"><p>' + P0.question + "</p><p>已繳交 2 / 5　" + act("notes", "互動講義") + act("demo", "開啟示範") + "</p></section>");
  assert.equal(K.summary(P0, sent), "3 / 3 通過");
  assert.equal(K.summary(P0, { code: "x", result: "" }), "未測試");

  const t = tablet({ data: copy(sent), sent: copy(sent), sent_ms: 11 });
  assert.equal(K.student(P0, t.api),
    '<section class="kl-page" data-kl-page="' + P0.id + '"><p>' + P0.question + "</p>" + act("notes", "講義與我的程式") + "　" + act("start", "開啟 Karel Lab") + "<p>已繳交 · 3 / 3 通過</p></section>");
  const init = open(P0, t);
  assert.deepEqual(copy(init), { kind: "init", demo: false, task: P0.task, code: sent.code }, "沒有 work，Lab 就不會出現分頁");
  // 舊版的 Lab 不會帶題目代號：當成基本題
  await env.send({ kind: "send", code: "新的一版", result: "3 / 3 通過" });
  assert.deepEqual(lastAck(), { kind: "ack", id: "base", message: "已繳交 · 3 / 3 通過", ok: true, sent: true });
  assert.equal(t.row.sent.code, "新的一版");
  assert.equal(t.row.sent.extra, undefined);
});

/* ---------- 題目資料：karel/course.js ---------- */
const course = vm.createContext({});
vm.runInContext(read("karel/course.js") + "\nthis.lessons = lessons; this.parse = parse;", course);
const worlds = JSON.parse(read("karel/worlds.json"));

// 每一題每張地圖各自的過關條件（和 karel/app.js 送給判定程式的一樣：整題一份就每張都用同一份，陣列就是一張一份）
const checksOf = c => c.maps.map((m, j) => Array.isArray(c.check) ? c.check[j] : c.check);
const pages = Object.values(LESSONS).flatMap(l => l.pages).filter(p => p.type === "karel");
const challenges = course.lessons.flatMap((l, task) => (l.extra || []).map(c => ({ ...c, task, lesson: l.title })));

test("題目資料：每個實作頁的 challenges 和 Lab 那一節的挑戰題數目一致（掃全部課程，不寫死哪幾節）", () => {
  assert.deepEqual([...new Set(pages.map(p => p.task))].sort(), [0, 1, 2, 3, 4, 5, 6, 7], "八節都有實作頁");
  for (const p of pages) {
    const extra = course.lessons[p.task].extra || [];
    assert.ok(extra.length <= 4, "平台的代號只有 c1 到 c4");
    // 寫了 challenges 就一定要和 Lab 那一節的題數一樣：多寫，平台會收 Lab 沒有的題目；少寫，後面的題目永遠打不開
    if (p.challenges != null) assert.equal(p.challenges, extra.length, p.id + "（第 " + (p.task + 1) + " 節）的 challenges 要等於 karel/course.js 那一節的挑戰題數目");
    assert.equal(K.ids(p).length, 1 + (p.challenges || 0));
  }
  // Lab 那一節有挑戰題，平台就要有一頁打開它；同一節另外的實作頁（例如熱身）可以不寫
  course.lessons.forEach((l, task) => {
    const open = pages.filter(p => p.task === task && p.challenges);
    assert.equal(open.length, (l.extra || []).length ? 1 : 0, "第 " + (task + 1) + " 節「" + l.title + "」有 " + (l.extra || []).length + " 個挑戰題，平台要剛好有一個實作頁寫 challenges");
  });
  assert.equal(P1.challenges, 2);
  assert.equal(pages.find(p => p.id === "kl2-1").challenges, 4, "第 2 節：老師說前兩題太簡單，另外加了兩題");
  assert.deepEqual([5, 6, 7, 8].map(n => pages.find(p => p.id === "kl" + n + "-1").challenges), [1, 1, 1, 4], "作業一：每題一個進階題，找中點可以再交四種方法");
  assert.ok(challenges.length >= 8, "第 1–4 節各兩題");
});

test("題目資料：每個挑戰題都有題名、題意、提示、過關條件；用到的地圖都在，條件寫的格子都在地圖裡", () => {
  for (const l of course.lessons) (l.extra || []).forEach((c, i) => assert.equal(c.id, "c" + (i + 1), l.title));
  for (const c of challenges) {
    const name = "第 " + (c.task + 1) + " 節 " + c.id + "「" + c.title + "」";
    for (const k of ["title", "file", "goal", "hint", "code"]) assert.ok(c[k], name + " 要有 " + k);
    assert.ok(!/[<>&]/.test(c.title + c.goal + c.hint), name + "：題意和提示會直接放進畫面，不能有 HTML 符號");
    assert.ok(c.maps.length >= 1 && new Set(c.maps).size === c.maps.length, name + " 的地圖");
    assert.ok(c.check, name + " 要有過關條件 check");
    if (Array.isArray(c.check)) assert.equal(c.check.length, c.maps.length, name + "：check 寫成陣列時，要一張地圖一份");
    checksOf(c).forEach((k, j) => {
      assert.ok(worlds[c.maps[j]], name + " 沒有這張地圖：" + c.maps[j]);
      const { W, H, x, y } = course.parse(worlds[c.maps[j]], c.maps[j]);
      const inside = (a, b) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= W && b >= 1 && b <= H;
      assert.ok(inside(x, y), name + " 的起點在地圖裡");
      assert.ok(k && k.beepers && typeof k.beepers === "object", name + " 地圖 " + (j + 1) + " 要寫 beepers");
      for (const [cell, n] of Object.entries(k.beepers)) {
        assert.match(cell, /^\d+,\d+$/);
        assert.ok(inside(...cell.split(",").map(Number)), name + " 地圖 " + (j + 1) + "：" + cell + " 不在 " + W + " × " + H + " 的地圖裡");
        assert.ok(Number.isInteger(n) && n > 0, name + "：個數要是正整數");
      }
      if (k.end) assert.ok([2, 3].includes(k.end.length) && inside(k.end[0], k.end[1]) && (k.end.length < 3 || [0, 1, 2, 3].includes(k.end[2])), name + " 的終點");
      if (k.maxLines != null) assert.ok(Number.isInteger(k.maxLines) && k.maxLines > 0, name + " 的行數上限");
      assert.deepEqual(Object.keys(k).filter(key => !["beepers", "end", "maxLines", "noVars"].includes(key)), [], name + "：判定程式只認得 beepers、end、maxLines、noVars");
    });
    // 行數上限要寫在題意裡，學生才知道
    const max = checksOf(c).map(k => k.maxLines).filter(Boolean);
    if (max.length) assert.ok(max.every(n => n === max[0]) && max.length === c.maps.length && c.goal.includes(max[0] + " 行"), name + " 的題意要寫出行數上限");
  }
  const size = n => { const { W, H } = course.parse(worlds[n], n); return W + " × " + H; };
  assert.equal(size("3x3"), "3 × 3", "3x3 要畫成 3 × 3");
  // 外牆畫在地圖檔裡的幾張，畫出來的大小要照牆，不是照檔案開頭的數字
  assert.deepEqual(["1x8RandomBeepers", "1x8RandomBeepers2", "RegularPotholes", "AllPotholes1", "AllPotholes2"].map(size), ["8 × 1", "8 × 1", "11 × 4", "8 × 4", "7 × 4"]);
  // 原本八題的地圖大小不能被這次的修改動到
  assert.deepEqual(course.lessons.map(l => l.maps.map(size).join("｜")), ["6 × 4", "7 × 4", "8 × 1｜8 × 1｜8 × 1", "12 × 13", "7 × 7", "13 × 8｜17 × 8",
    "8 × 8｜5 × 3｜5 × 6｜7 × 7｜8 × 1｜1 × 8｜1 × 1｜40 × 40", "5 × 5｜1 × 1｜2 × 2｜8 × 8"]);
});

test("起始程式只有 def main()：題目資料裡不放任何一題的解法", () => {
  const starter = "def main():\n    # 把 pass 刪掉，在這裡寫下你的指令\n    pass\n";
  for (const l of course.lessons) for (const item of [l, ...(l.extra || [])]) assert.equal(item.code, starter, item.title);
  assert.ok(!/(move|turn_left|pick_beeper|put_beeper)\(\)\\n/.test(read("karel/course.js")), "course.js 不能有成段的指令");
});

/* ---------- 判定：karel/engine.py 的 check 路徑（自己編的小地圖和小程式） ---------- */
const python = spawnSync("python3", ["--version"]).status === 0;
function judge(request) {
  const driver = "import sys\nexec(open(sys.argv[1], encoding='utf-8').read())\nprint(evaluate(sys.stdin.read()))";
  const r = spawnSync("python3", ["-I", "-B", "-c", driver, root + "karel/engine.py"], { input: JSON.stringify(request), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
// 一條 3 格的走道，(2, 1) 有一個 Beeper
const hall = { W: 3, H: 1, x: 1, y: 1, walls: [], points: { "2,1": 1 } };
const carry = "def main():\n    move()\n    pick_beeper()\n    move()\n    put_beeper()\n";
const run = (code, check, extra) => judge({ task: 0, code, worlds: [hall], check, ...extra })[0];

test("判定：題目帶 check 就照它判（哪幾格有幾個、停在哪裡、面向哪裡）", { skip: !python && "這台電腦沒有 python3" }, () => {
  const check = { beepers: { "3,1": 1 }, end: [3, 1, 0] };
  assert.deepEqual([run(carry, check).ok, run(carry, check).message], [true, "通過！所有目標條件皆已達成。"]);
  assert.equal(run("def main():\n    move()\n    pick_beeper()\n    move()\n", check).message, "座標 (3,1) 應有 1 個 Beeper，目前有 0 個。");
  assert.equal(run("def main():\n    move()\n    move()\n    put_beeper()\n", check).message, "座標 (2,1) 應有 0 個 Beeper，目前有 1 個。");
  assert.equal(run(carry + "    turn_left()\n", check).message, "請停在 (3, 1) 並面向東方。");
  assert.equal(run(carry + "    turn_left()\n    turn_left()\n    move()\n", { ...check, end: [1, 1, 2] }).message, "請停在 (1, 1) 並面向西方。");
  assert.ok(run(carry + "    turn_left()\n    turn_left()\n    move()\n    move()\n", { ...check, end: [1, 1, 2] }).ok, "終點可以指定別的方向");
  assert.ok(run(carry + "    turn_left()\n", { ...check, end: [3, 1] }).ok, "end 只寫位置就不管方向");
  assert.equal(run(carry + "    turn_left()\n    turn_left()\n    move()\n", { ...check, end: [3, 1] }).message, "請停在 (3, 1)。");
  assert.ok(run(carry + "    turn_left()\n    turn_left()\n    move()\n", { beepers: check.beepers }).ok, "不寫 end 就不管停在哪裡");
  const crashed = run(carry + "    move()\n", check);
  assert.match(crashed.message, /^第 6 行 · Karel 撞牆了/);
  assert.equal(crashed.crash, "wall", "撞牆：畫面要畫撞上去、牆變紅、Karel 反白打叉");
  assert.ok(!/front_is_clear/.test(crashed.message), "第 1、2 節還沒教 front_is_clear()，提示不能叫學生用");
  assert.match(judge({ task: 2, code: carry + "    move()\n", worlds: [hall], check })[0].message, /front_is_clear\(\)/);
  assert.ok(run("def main():\n    move()\n    pick_beeper()\n", { beepers: {} }).ok, "beepers 是空的：地圖上不能留 Beeper");
});

test("判定：行數上限不算註解、空行和三引號說明；一行擠好幾個指令，每個指令各算一行", { skip: !python && "這台電腦沒有 python3" }, () => {
  const check = { beepers: { "3,1": 1 }, maxLines: 5 };
  assert.ok(run("# 搬過去\n\n" + carry, check).ok);
  assert.equal(run(carry + "    turn_left()\n", check).message, "目標都達成了，但程式有 6 行。這一題最多 5 行（不算註解和空行）。");
  // 課堂上教的三引號說明（寫開始和結束的狀態）不算行數，寫再多行都一樣
  const doc = 'def main():\n    """\n    開始：(1, 1) 面向東\n\n    結束：(3, 1) 面向東\n    """\n' + carry.split("\n").slice(1).join("\n");
  assert.ok(run(doc, check).ok, "三引號說明不算");
  assert.match(run(doc + "    turn_left()\n", check).message, /程式有 6 行/);
  // 沒達成目標時先講目標，不講行數
  assert.equal(run("def main():\n    move()\n", { ...check, maxLines: 1 }).message, "座標 (2,1) 應有 0 個 Beeper，目前有 1 個。");
  // 用分號把指令擠在同一行、或冒號後面不換行，都照指令數算，並且說明為什麼
  const packed = "def main():\n    move(); pick_beeper(); move(); put_beeper(); turn_left(); turn_left()\n";
  assert.equal(run(packed, check).message, "目標都達成了，但程式有 7 行。這一題最多 5 行（不算註解和空行）。一行寫好幾個指令的地方，每個指令各算一行。");
  assert.ok(run(packed, { ...check, maxLines: 7 }).ok);
  const loop = "def main():\n    move()\n    pick_beeper()\n    move()\n    put_beeper()\n    for i in range(4): turn_left()\n";
  assert.match(run(loop, { ...check, maxLines: 6 }).message, /程式有 7 行。這一題最多 6 行（不算註解和空行）。一行寫好幾個指令/);
  assert.ok(run(loop.replace("for i in range(4): turn_left()", "for i in range(4):\n        turn_left()"), { ...check, maxLines: 7 }).ok);
  // 在指令前面塞一個空字串，那一行還是要算
  assert.match(run('def main():\n    "";move()\n    "";pick_beeper()\n    "";move()\n    "";put_beeper()\n    "";turn_left()\n', check).message, /程式有 6 行/);
  assert.match(read("karel/engine.py"), /^CHECK=3/m, "worker.js 靠這個數字知道判定程式是哪一版");
  assert.match(read("karel/app.js"), /needs\(label\(\)\.check\)>canCheck/, "有行數上限的題目，平板還留著舊的判定程式時先不判");
});

test("判定：好幾張地圖時每張各自判定，同一份程式要每張都過", { skip: !python && "這台電腦沒有 python3" }, () => {
  // 兩條走道：Beeper 放的地方不一樣，要搬到的地方也不一樣
  const far = { W: 4, H: 1, x: 1, y: 1, walls: [], points: { "3,1": 1 } };
  const maps = [{ ...hall, check: { beepers: { "3,1": 1 } } }, { ...far, check: { beepers: { "4,1": 1 }, end: [4, 1] } }];
  // 照第一張寫死的程式：第一張過，第二張不過
  const fixed = judge({ task: 0, code: carry, worlds: maps });
  assert.deepEqual(fixed.map(r => r.ok), [true, false]);
  assert.equal(fixed[1].message, "第 3 行 · Karel 撞壞了！這一格沒有 Beeper 可以撿。");
  assert.equal(fixed[1].crash, "beeper", "沒有 Beeper 還去撿：Karel 也撞壞");
  // 會自己判斷的程式：兩張都過
  const smart = "def main():\n    while not on_beeper():\n        move()\n    pick_beeper()\n    move()\n    put_beeper()\n";
  assert.deepEqual(judge({ task: 0, code: smart, worlds: maps }).map(r => r.ok), [true, true]);
  // 地圖自己帶的條件優先；地圖沒帶的才用整題那一份
  const mixed = judge({ task: 0, code: carry, worlds: [{ ...hall, check: { beepers: { "2,1": 1 } } }, hall], check: { beepers: { "3,1": 1 } } });
  assert.deepEqual(mixed.map(r => r.ok), [false, true]);
  assert.match(read("karel/app.js"), /check:Array\.isArray\(l\.check\)\?l\.check\[j\]:l\.check/, "Lab 要把每張地圖自己的條件一起送給判定程式");
  // 平板上還是舊版的畫面時，會把整包條件原封不動送來：不判定，請學生重開
  const stale = judge({ task: 0, code: carry, worlds: [hall, far], check: maps.map(m => m.check) });
  assert.deepEqual(stale.map(r => [r.ok, r.message]), [[false, "Karel Lab 剛更新，請關掉 Karel Lab，再開一次。"], [false, "Karel Lab 剛更新，請關掉 Karel Lab，再開一次。"]]);
});

test("每個挑戰題：什麼都沒寫的起始程式，每一張地圖都不能過", { skip: !python && "這台電腦沒有 python3" }, () => {
  for (const c of challenges) {
    const maps = c.maps.map((n, j) => ({ ...course.parse(worlds[n], n), check: checksOf(c)[j] }));
    const runs = judge({ task: c.task, code: c.code, worlds: maps });
    assert.deepEqual(runs.map(r => r.ok), maps.map(() => false), "第 " + (c.task + 1) + " 節 " + c.id + "「" + c.title + "」");
    for (const r of runs) assert.match(r.message, /^(座標 \(\d+,\d+\) 應有 \d+ 個 Beeper，目前有 \d+ 個。|請停在 |Karel 沒有動。)/);
  }
});

test("判定：沒帶 check 的照原本八題的條件，一點都沒變", { skip: !python && "這台電腦沒有 python3" }, () => {
  const walk = "def main():\n    move()\n    move()\n";
  const old = (task, code, w) => judge({ task, code, worlds: [w || { ...hall, points: {} }] })[0];
  assert.ok(old(3, walk).ok, "第 4 題：走到底列最右邊、面向東");
  assert.equal(old(3, "def main():\n    move()\n").message, "請停在 (3, 1) 並面向東方。");
  assert.equal(old(0, walk).message, "座標 (4,2) 應有 1 個 Beeper，目前有 0 個。");
  assert.equal(old(8, walk).message, "執行完畢 · 自由練習不計分。");
  assert.equal(old(7, "def main():\n    for i in range(2):\n        move()\n").message, "第 2 行用了 for。這一題不能用變數和 for，函式的括號裡也不能放東西。請用地上的 Beeper 當記號。");
  assert.ok(judge({ task: 7, code: "def main():\n    for i in range(2):\n        move()\n", worlds: [{ ...hall, points: {} }], check: { beepers: {}, end: [3, 1, 0] } })[0].ok, "帶 check 的題目不套用第 8 題的限制");
});

/* ---------- 看完成的樣子（2026-12-30）---------- */
test("完成的樣子：每一題都畫得出目標，挑戰題就是過關條件，基本題和判定程式說的一樣", { skip: !python && "這台電腦沒有 python3" }, () => {
  const goalOf = vm.runInContext("goalOf", course);
  for (const [task, l] of course.lessons.entries()) for (const item of [l, ...(l.extra || [])]) item.maps.forEach((n, j) => {
    const world = course.parse(worlds[n], n), check = item.check && (Array.isArray(item.check) ? item.check[j] : item.check);
    const g = goalOf(task, check ? { ...world, check } : world), where = l.title + "／" + item.title + " 地圖 " + (j + 1);
    if (check) return assert.equal(g, check, where);
    for (const cell of Object.keys(g.beepers)) { const [a, b] = cell.split(",").map(Number); assert.ok(a >= 1 && a <= world.W && b >= 1 && b <= world.H, where + "：" + cell); }
    // 什麼都沒寫的程式會被退回，退回的理由要和畫出來的目標說同一件事
    const r = judge({ task, code: l.code, worlds: [world] })[0], m = /^座標 \((\d+),(\d+)\) 應有 (\d+) 個/.exec(r.message);
    if (m) assert.equal(g.beepers[m[1] + "," + m[2]] || 0, +m[3], where + "：" + r.message);
  });
  assert.equal(goalOf(8, course.parse(worlds["3x3"], "3x3")), null, "自由練習沒有目標");
});

test("畫面：通過之後停在完成的樣子；看完成圖時不會動到程式", () => {
  const app = read("karel/app.js");
  assert.match(app, /else if\(!fail\)\{[\s\S]*?runs\[\+el\('map'\)\.value\]\?\.last/, "全部通過時畫出最後的樣子");
  assert.match(app, /function execute\(mode\)\{\n if\(aiming\)aim\(false\)/, "執行前先離開完成圖");
  assert.match(read("karel/index.html"), /id="aim"/);
  assert.match(app, /pending=\{id:part\|\|'base',code,result,why:/, "交出去但沒通過時，原因要留在畫面上");
});

test("錯誤訊息：Python 的英文錯誤換成中文，說得出是哪一行、怎麼改", { skip: !python && "這台電腦沒有 python3" }, () => {
  const say = code => { const r = run(code, { beepers: { "3,1": 1 } }); assert.equal(r.ok, false); assert.equal(r.crash, "error"); return r.message; };
  assert.equal(say("def main()\n    move()\n"), "第 1 行 · 這一行最後少了冒號 :");
  assert.match(say("def main():\nmove()\n"), /^第 2 行 · 冒號下面的指令要往右縮 4 格/);
  assert.match(say("def main():\n    move()\n      move()\n"), /^第 3 行 · 這一行前面多了空格/);
  assert.match(say("def main():\n    put_beepers()\n"), /^第 2 行 · 找不到 put_beepers。看看有沒有拼錯/);
  assert.match(say("def main():\n    move（）\n"), /^第 2 行 · 這一行有全形符號/);
  assert.match(say("def main():\n    for i in 3:\n        move()\n"), /range\(3\)/);
  assert.match(say("def main():\n    move(2)\n"), /^第 2 行 · 括號裡放的東西數量不對/);
  assert.match(say("def main():\n    move\n"), /move 後面少了括號，要寫成 move\(\)。$/);
  assert.match(say("def main():\n    if front_is_clear:\n        move()\n"), /front_is_clear 後面少了括號/);
  assert.match(say("def go():\n    move()\ndef main():\n    go\n"), /go 後面少了括號/);
  // 變數還沒有數字就拿來用：說得出是哪一個變數；拼錯的函式還是照原本的說法
  assert.equal(say("def main():\n    n = n + 1\n"), "第 2 行 · n 還沒有數字。在同一個函式裡，用它之前先寫 n = 0。");
  assert.match(say("def main():\n    if on_beeper():\n        k = 1\n    for i in range(k):\n        move()\n"), /^第 4 行 · k 還沒有數字/);
  assert.match(say("def go():\n    n = 2\ndef main():\n    go()\n    for i in range(n):\n        move()\n"), /^第 5 行 · n 還沒有數字。在同一個函式裡/);
  assert.match(say("def main():\n    while true:\n        move()\n"), /^第 2 行 · 找不到 true/);
  for (const code of ["def main(:\n    move()\n", "def main():\n    move()\n   move()\n", "def main():\n    move(\n", "def main():\n    move())\n", "def main():\n    main()\n", "def main():\n    1()\n"])
    assert.ok(!/[a-z]{3,}/.test(say(code).replace(/main|move|def|range|Karel|Beeper|Python/g, "")), "不能有英文訊息：" + say(code));
});

test("錯誤訊息：多放的先說；從最下面一列、最左邊開始", { skip: !python && "這台電腦沒有 python3" }, () => {
  const w = { W: 4, H: 3, x: 1, y: 1, walls: [], points: { "4,3": 1, "2,2": 1 } }, check = { beepers: { "1,1": 1, "3,1": 1, "1,3": 1 } };
  const first = (code, world) => judge({ task: 0, code, worlds: [world], check })[0].message;
  assert.match(first("def main():\n    move()\n", w), /^座標 \(2,2\) 應有 0 個/);
  assert.match(first("def main():\n    move()\n", { ...w, points: {} }), /^座標 \(1,1\) 應有 1 個/);
});

test("找中點：寬度是偶數時，完成圖要說另一格也可以", () => {
  const goalOf = vm.runInContext("goalOf", course), world = n => course.parse(worlds[n], n);
  assert.deepEqual([...goalOf(7, world("Midpoint8")).also], [5, 1]);
  assert.equal(goalOf(7, world("MidpointKarel")).also, undefined);
});

/* ---------- 作業一：小步驟和進階題（2026-12-30）---------- */
test("作業小步驟：每題都有，起始程式一步都不會打勾；進階題的不能用變數由判定程式擋", { skip: !python && "這台電腦沒有 python3" }, () => {
  course.lessons.forEach((l, task) => {
    assert.equal(!!l.steps, task >= 4, l.title + "：小步驟只有作業的四題有");
    if (!l.steps) return;
    assert.ok(l.steps.length >= 4 && l.steps.length <= 5, l.title);
    for (const s of l.steps) assert.equal(s.done([]), false, l.title + "：還沒跑過不能打勾，也不能出錯：" + s.text);
    const maps = l.maps.map(n => course.parse(worlds[n], n));
    for (const code of [l.code, "def main():\n    move()\n", "def main():\n    turn_left()\n    turn_left()\n    move()\n"]) {
      const r = judge({ task, code, worlds: maps });
      for (const s of l.steps) assert.equal(!!s.done(r), false, l.title + "：沒做到不能打勾：" + s.text);
    }
  });
  // 每一題的挑戰題都要多一個新想法，所以把基本題常見的寫法直接交上去不能過（2026-12-30 學生說太簡單）
  const c5 = course.lessons[4].extra[0]; assert.ok(new Set(c5.maps.map(n => { const m = course.parse(worlds[n], n); return m.x + "," + m.y; })).size === 3, "三間房子的出發位置都不同，步數不能寫死");
  const task = 7, c = course.lessons[7].extra[0], maps = c.maps.map((n, j) => ({ ...course.parse(worlds[n], n), check: c.check[j] }));
  for (const code of ["def main():\n    n = 1\n", "def main():\n    for i in range(2):\n        move()\n", "def go(n):\n    move()\n\ndef main():\n    go(1)\n"])
    assert.match(judge({ task, code, worlds: maps })[0].message, /不能用變數和 for/);
});

test("畫面：Karel Lab 的檔案帶同一個版本號，小步驟的位置和更新時機都在", () => {
  const html = read("karel/index.html"), app = read("karel/app.js"), v = /app\.js(\?v=\d{8}-\d+)/.exec(html)[1];
  for (const f of ["style.css", "class.css", "course.js", "app.js"]) assert.ok(html.includes("./" + f + v), f);
  assert.ok(read("index.html").includes(v), "和課堂網頁同一個版本號");
  assert.match(app, /new Worker\('\.\/worker\.js'\+version\)/);
  assert.match(read("karel/worker.js"), /engine\.py'\+self\.location\.search/);
  assert.match(html, /<ol id="steps"[^>]*hidden>/);
  assert.equal((app.match(/track\(/g) || []).length, 3, "執行完、全部測試完都要記下結果");
});
