/* 共用測試環境（tests/helpers/env.cjs）本身的測試：
   載入順序真的來自 html、時間與計時器可控、rpc／fetch 的假回應、簡易 DOM、兩種頁面都開得起來，
   最後用「能源分類快打」這個工具頁，從學生作答、送出，到老師控制台與投影看到統計，實際走一遍。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createEnv, classroom, openStudent, openTeacher, pageScripts, deferred, NETWORK } = require("./helpers/env.cjs");

const ROOT = path.join(__dirname, "..");
/* 用另一種寫法（一行一行看）讀 html 的 <script src>，和 env.cjs 的讀法互相對照 */
const srcLines = file => fs.readFileSync(path.join(ROOT, file), "utf8").split("\n")
  .map(line => /^<script src="([^"?]+)/.exec(line)).filter(Boolean).map(m => m[1]);
const DEFAULT_SKIP = file => /^js\/vendor\//.test(file) || file === "js/sw-register.js";

/* ---------- 載入清單 ---------- */

test("載入清單來自 html 的 <script src>：順序相同，行內 script 裡 document.write 的不算", () => {
  for (const file of ["index.html", "teacher.html"]) {
    assert.deepEqual(pageScripts(file), srcLines(file), file);
    assert.ok(pageScripts(file).length > 10, file + " 讀得到載入清單");
    assert.ok(!pageScripts(file).some(src => /demo/.test(src) && !/sketch-demo/.test(src)), "示範模式的程式是行內 script 寫出來的，不在清單裡");
  }
  const student = createEnv({ page: "student" }), teacher = createEnv({ page: "teacher" });
  assert.deepEqual(student.scripts, srcLines("index.html").filter(f => !DEFAULT_SKIP(f)));
  assert.deepEqual(teacher.scripts, srcLines("teacher.html").filter(f => !DEFAULT_SKIP(f)));
  assert.ok(student.scripts.includes("js/student.js") && !student.scripts.includes("js/teacher.js"));
  assert.ok(teacher.scripts.includes("js/teacher.js") && !teacher.scripts.includes("js/student.js"));
});

test("scripts 選項：只載到某一支、排除、追加、載入前改寫", () => {
  const upTo = createEnv({ page: "student", scripts: { until: "js/common.js" } });
  const all = srcLines("index.html");
  assert.deepEqual(upTo.scripts, all.slice(0, all.indexOf("js/common.js") + 1));
  assert.equal(upTo.run("typeof esc"), "function");
  assert.equal(upTo.run("typeof S"), "undefined", "student.js 沒有載入");

  const picked = createEnv({ page: "student", scripts: { until: "js/tools.js", skip: ["js/focus.js", /^js\/courses\//], extra: ["js/tools/energysort.js"] } });
  assert.ok(!picked.scripts.includes("js/focus.js") && !picked.scripts.some(f => f.startsWith("js/courses/")));
  assert.equal(picked.scripts.at(-1), "js/tools/energysort.js");
  assert.equal(picked.run("typeof TOOLS.energysort.student"), "function", "追加的工具真的登記了");

  const seen = [];
  const changed = createEnv({ page: "student", scripts: { until: "js/common.js", transform(file, src) { seen.push(file); return file === "js/common.js" ? src + "\nvar ADDED_BY_TEST = 7;" : src; } } });
  assert.deepEqual(seen, changed.scripts);
  assert.equal(changed.run("ADDED_BY_TEST"), 7);

  assert.deepEqual(createEnv({ scripts: false }).scripts, []);
  assert.throws(() => createEnv({ page: "student", scripts: { until: "js/teacher.js" } }), /index\.html 沒有載入 js\/teacher\.js/);
  const everything = createEnv({ page: "teacher", scripts: { all: true, until: "js/vendor/qrcode-1.4.4.min.js" } });
  assert.ok(everything.scripts.includes("js/vendor/qrcode-1.4.4.min.js"), "all: true 連平常略過的也載");
});

/* ---------- 時間 ---------- */

test("時間只有 tick() 會動：Date、setTimeout、setInterval、clearTimeout 都跟著假時間", async () => {
  const env = createEnv({ scripts: false, now: 1_000_000 });
  assert.equal(env.run("Date.now()"), 1_000_000);
  assert.equal(env.run("new Date().getTime()"), 1_000_000);
  assert.equal(env.run("new Date(5).getTime()"), 5, "有給參數的 Date 不受影響");
  env.run(`var log = [];
    setTimeout(() => log.push("b@" + Date.now()), 200);
    setTimeout(() => log.push("a@" + Date.now()), 100);
    var cancelled = setTimeout(() => log.push("x"), 150); clearTimeout(cancelled);
    var every = setInterval(() => log.push("i@" + Date.now()), 300);
    setTimeout(() => { setTimeout(() => log.push("nested@" + Date.now()), 50); }, 400);`);
  const log = () => [...env.run("log")];
  await env.tick(99);
  assert.deepEqual(log(), []);
  await env.tick(1);
  assert.deepEqual(log(), ["a@1000100"]);
  await env.tick(500);
  assert.deepEqual(log(), ["a@1000100", "b@1000200", "i@1000300", "nested@1000450", "i@1000600"]);
  assert.equal(env.now(), 1_000_600);
  env.run("clearInterval(every)");
  await env.tick(1000);
  assert.equal(log().length, 5, "停掉的 setInterval 不再跑");
});

test("timers：看得到排了哪些計時器，也能直接觸發某一個而不動時間", () => {
  const env = createEnv({ scripts: false });
  env.run("var hit = 0; setTimeout(() => { hit += 1; }, 900); setTimeout(() => { hit += 10; }, 2000);");
  assert.deepEqual(env.timers.pending().map(t => t.delay), [900, 2000]);
  assert.equal(env.timers.count(900), 1);
  const before = env.now();
  env.timers.fire(900);
  assert.equal(env.run("hit"), 1);
  assert.equal(env.timers.count(900), 0);
  assert.equal(env.now(), before);
  assert.throws(() => env.timers.fire(900), /沒有 900 毫秒的計時器/);
});

/* ---------- rpc 與 fetch ---------- */

test("rpc 假回應：once 先於 queue 先於 on；呼叫記成一般物件；沒設定的會丟錯", async () => {
  const env = createEnv({ page: "student", scripts: { until: "js/common.js" } });
  env.rpc.on("lesson_poll", args => ({ ok: true, echo: args.p_code }));
  env.rpc.once("lesson_poll", { ok: true, first: true });
  const call = code => env.run(`rpc("lesson_poll", { p_code: "${code}", skip: undefined })`);
  assert.deepEqual({ ...(await call("1111")) }, { ok: true, first: true });
  assert.deepEqual({ ...(await call("2222")) }, { ok: true, echo: "2222" });
  env.rpc.queue(NETWORK, { ok: true, n: 2 });
  assert.equal((await env.run('rpc("anything")')).error, "NETWORK", "queue 不分名稱，照順序回");
  assert.equal((await call("3333")).n, 2);
  assert.equal((await call("4444")).echo, "4444");
  assert.deepEqual(env.rpc.of("lesson_poll"), ["1111", "2222", "3333", "4444"].map(p_code => ({ p_code })));
  assert.deepEqual(env.rpc.last("anything"), {});
  assert.deepEqual(env.rpc.names(), ["lesson_poll", "lesson_poll", "anything", "lesson_poll", "lesson_poll"]);
  await assert.rejects(env.run('rpc("lesson_save", {})'), /未預期的 RPC lesson_save/);
  env.rpc.fallback(NETWORK);
  assert.equal((await env.run('rpc("lesson_save", {})')).error, "NETWORK");
});

test("rpc 的回應每次都是新的物件，回應也可以晚一點才給", async () => {
  const env = createEnv({ page: "student", scripts: { until: "js/common.js" } });
  const reply = { ok: true, list: [1] };
  env.rpc.on("a", reply);
  await env.run('rpc("a").then(r => { r.list.push(2); })');
  assert.deepEqual(reply.list, [1], "頁面改了拿到的回應，不會改到測試手上的");
  const gate = deferred();
  env.rpc.on("slow", () => gate.promise);
  env.run('var got = null; rpc("slow").then(r => { got = r.v; })');
  await env.flush();
  assert.equal(env.run("got"), null);
  gate.resolve({ v: 5 });
  await env.flush();
  assert.equal(env.run("got"), 5);
});

test("fetch：沒設定的網址等於斷網，真的 rpc() 會回 NETWORK；設定後照 status 回", async () => {
  const env = createEnv({ page: "student", scripts: { until: "js/common.js" }, realRpc: true });
  assert.deepEqual({ ...(await env.run('rpc("lesson_poll", { p_code: "1234" })')) }, { ok: false, error: "NETWORK" });
  env.fetch.on("/rest/v1/rpc/lesson_poll", { ok: true, status: "none" });
  assert.equal((await env.run('rpc("lesson_poll", { p_code: "1234" })')).status, "none");
  const sent = env.fetch.calls.at(-1);
  assert.match(sent.url, /\/rest\/v1\/rpc\/lesson_poll$/);
  assert.equal(sent.method, "POST");
  assert.deepEqual(sent.body, { p_code: "1234" });
  env.fetch.on(/lesson_save$/, { message: "NOT_ACTIVE" }, { status: 400 });
  assert.deepEqual({ ...(await env.run('rpc("lesson_save", {})')) }, { ok: false, error: "NOT_ACTIVE", detail: "NOT_ACTIVE" });
});

/* ---------- 儲存、console ---------- */

test("localStorage：一開始的內容照 LS.set 的格式存；兩個分頁可以共用同一份", () => {
  const first = createEnv({ page: "student", scripts: { until: "js/common.js" }, localStorage: { "lesson-code": "1234" } });
  assert.equal(first.run('LS.get("lesson-code", "")'), "1234");
  first.run('LS.set("draft:x", { text: "寫到一半" })');
  assert.deepEqual(first.storage.local.getJSON("draft:x"), { text: "寫到一半" });
  const second = createEnv({ page: "student", scripts: { until: "js/common.js" }, localStorage: first.storage.local });
  assert.equal(second.run('LS.get("draft:x", null).text'), "寫到一半");
  const other = createEnv({ page: "student", scripts: { until: "js/common.js" } });
  assert.equal(other.run('LS.get("draft:x", null)'), null, "沒共用的分頁各自獨立");
});

test("console.error 直接丟錯；console.warn 只記錄", () => {
  const env = createEnv({ scripts: false });
  env.run('console.warn("教材載入逾時")');
  assert.deepEqual(env.logs.map(l => [l.level, ...l.args]), [["warn", "教材載入逾時"]]);
  assert.throws(() => env.run('console.error(new Error("畫面掛載失敗"))'), /畫面掛載失敗/);
});

/* ---------- 簡易 DOM ---------- */

test("DOM：innerHTML 解析、選擇器、dataset、表單欄位、看得到的文字", () => {
  const env = createEnv({ scripts: false });
  const box = env.$("#app"); // index.html 本來就有的那一塊
  box.innerHTML = `<section class="card big" data-page-id="p1">
    <h2>標題 &amp; 說明</h2>
    <p hidden>看不到</p><style>.x { color: red }</style>
    <details><summary>提示</summary><p>收起來的內容</p></details>
    <input id="name" data-bind="f" data-k="who" value="小明"><textarea id="note">第一行</textarea>
    <select id="pick"><option value="a">甲</option><option value="b" selected>乙</option></select>
    <label><input type="checkbox" id="agree" checked> 同意</label>
    <button class="btn primary" data-act="send" data-v="" disabled>送出</button>
    <ul><li>一<li>二</ul><svg viewBox="0 0 1 1"><path d="M0 0"/><circle r="1"/></svg>
  </section>`;
  assert.equal(env.html(), box.innerHTML);
  assert.equal(env.text(), "標題 & 說明 提示 小明 第一行 乙 同意 送出 一 二", "hidden、style、收起來的 details 不算；輸入框算值，選單只算選到的");
  assert.equal(env.$("section.card.big > h2").textContent, "標題 & 說明");
  assert.equal(env.$('[data-act="send"]'), env.$("button.primary[disabled]"));
  assert.equal(env.$(".card [data-bind=f]").dataset.k, "who");
  assert.deepEqual(Object.entries(env.$("section").dataset), [["pageId", "p1"]]);
  assert.equal(env.$("#name").closest("[data-page-id]"), env.$("section"));
  assert.equal(env.$("button").dataset.v, "");
  assert.deepEqual(env.$$("li").map(li => li.textContent.trim()), ["一", "二"], "沒寫 </li> 也分得開");
  assert.deepEqual(env.$$("svg > *").map(n => n.localName), ["path", "circle"]);
  assert.equal(env.$$("input:not([type=checkbox]), textarea").length, 2);
  assert.equal(env.$("p:not([hidden])").textContent, "收起來的內容");
  assert.deepEqual([env.$("#name").value, env.$("#note").value, env.$("#pick").value, env.$("#agree").checked, env.$("button").disabled], ["小明", "第一行", "b", true, true]);
  // 改屬性之後 innerHTML 跟著變；沒動過的保持原字串
  env.$("button").disabled = false;
  env.$("section").classList.toggle("big", false);
  assert.match(env.html(), /<section class="card" data-page-id="p1">/);
  assert.match(env.html(), /<button class="btn primary" data-act="send" data-v="">送出<\/button>/, "動過的標籤重新組字串，其他照原樣");
  assert.throws(() => env.$("div:hover"), /不支援這個選擇器/);
  assert.equal(env.$("#nothing"), null);
  assert.throws(() => env.text("#nothing"), /畫面上找不到 #nothing/);
});

test("操作：click 會冒泡到 document、等 async 處理完；disabled 和不存在的按鈕點了會丟錯；打字、勾選、選單、按鍵", async () => {
  const env = createEnv({ scripts: false });
  env.document.body.innerHTML = `<div id="app"><button data-act="go" data-v="2"><span>下一頁</span></button><button data-act="no" disabled>不能按</button>
    <input id="t" data-bind="txt"><input type="checkbox" id="c"><select id="s"><option>甲</option><option>乙</option></select></div>`;
  env.run(`var seen = [];
    document.addEventListener("click", async e => { const t = e.target.closest("[data-act]"); if (!t) return; await Promise.resolve(); seen.push("click:" + t.dataset.act + ":" + t.dataset.v + ":" + e.target.tagName); });
    document.addEventListener("click", e => seen.push("capture"), true);
    document.addEventListener("input", e => seen.push("input:" + e.target.id + ":" + (e.target.type === "checkbox" ? e.target.checked : e.target.value) + ":" + (document.activeElement === e.target)));
    document.addEventListener("change", e => seen.push("change:" + e.target.id));
    document.addEventListener("keydown", e => seen.push("key:" + e.key + ":" + e.target.id));
    window.addEventListener("online", () => seen.push("online"));
    document.addEventListener("visibilitychange", () => seen.push("hidden:" + document.hidden));`);
  const seen = () => env.run("seen.splice(0)").join(" | ");
  await env.click("button span");
  assert.equal(seen(), "capture | click:go:2:SPAN");
  await env.click({ text: "下一頁" });
  assert.equal(seen(), "capture | click:go:2:BUTTON");
  await assert.rejects(env.click({ text: "不能按" }), /disabled/);
  await assert.rejects(env.click({ text: "沒有這顆" }), /找不到按鈕「沒有這顆」/);
  await env.type("#t", "打了字");
  assert.equal(seen(), "input:t:打了字:true");
  await env.blur();
  assert.equal(env.document.activeElement, env.document.body);
  await env.check("#c");
  assert.equal(seen(), "capture | input:c:true:false | change:c");
  await env.check("#c");
  assert.equal(seen(), "", "已經勾了就不再點");
  await env.choose("#s", "乙");
  assert.equal(seen(), "input:s:乙:false | change:s");
  await assert.rejects(env.choose("#s", "丙"), /沒有「丙」這個選項/);
  await env.key("#t", "Enter");
  assert.equal(seen(), "key:Enter:t");
  await env.act("go", "9", { within: ".nb-dock" });
  assert.equal(seen(), "capture | click:go:9:BUTTON", "act 不需要畫面上真的有那顆按鈕");
  await env.setOnline(true);
  await env.setHidden(true);
  assert.equal(seen(), "online | hidden:true");
});

/* ---------- 兩種頁面 ---------- */

test("學生頁：畫出輸入代碼的第一個畫面，打完四碼才能按下一步，按了就去查課堂", async () => {
  const env = createEnv({ page: "student" });
  assert.match(env.text(), /輸入投影上的課堂代碼（4 位數）/);
  assert.equal(env.$('[data-act="code"]').disabled, true);
  await env.type("#code-in", "12a34");
  assert.equal(env.$("#code-in").value, "1234", "只留數字");
  assert.equal(env.$('[data-act="code"]').disabled, false);
  env.rpc.on("lesson_poll", { ok: false, error: "NO_SESSION" });
  await env.click({ text: "下一步" });
  assert.equal(env.rpc.last("lesson_poll").p_code, "1234");
  assert.equal(env.rpc.last("lesson_poll").p_device, env.storage.local.getJSON("lesson-device"));
  assert.match(env.text(), /找不到課堂代碼 1234/);
});

test("控制台與投影：沒登入時畫出老師登入畫面；網址的 mode=screen 會進投影模式", () => {
  const consoleEnv = createEnv({ page: "teacher" });
  assert.match(consoleEnv.text(), /老師登入/);
  assert.equal(consoleEnv.run("T.mode"), "console");
  assert.ok(consoleEnv.$('[data-act="login"]'));
  const screen = createEnv({ page: "screen" });
  assert.equal(screen.run("T.mode"), "screen");
  assert.equal(screen.document.body.classList.contains("screen"), true);
  assert.deepEqual(consoleEnv.rpc.calls, [], "沒登入不會連線");
});

/* ---------- 走一遍：能源分類快打（js/tools/energysort.js） ---------- */

/* 這一局現在輪到哪一張卡（遊戲進度只放在工具自己的 toolLocal 裡） */
const currentCard = s => s.run('(() => { const g = TOOL_LOCAL.map(o => o["e1-sort"]).find(Boolean); return pageById(801, "e1-sort").cards.find(c => c.id === g.order[g.i]); })()');
async function answerRight(s) {
  const card = currentCard(s);
  await s.click(`[data-op="ans"][data-v="${card.primary ? "primary" : "secondary"}"]`);
  if (card.primary) await s.click(`[data-op="ans"][data-v="${card.renewable ? "renewable" : "non"}"]`);
}

test("工具頁走一遍：學生作答並送出，rpc 參數正確；老師控制台和投影看到統計；老師結束作答後學生不能再玩", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", seats: 6 });
  const s = await openStudent({ room, seat: 3 });
  assert.deepEqual(s.rpc.names(), ["lesson_poll"]);
  assert.ok(s.scripts.includes("js/tools/energysort.js"), "這一節的教材和工具是網站自己的 CourseLoader 載進來的");
  assert.match(s.text(), /第 1 組・3 號/);
  assert.match(s.text(), /Energy Sort 能源分類快打/);

  await s.click({ text: "開始 Start" });
  const total = s.run('pageById(801, "e1-sort").cards.filter(c => !c.challenge).length');
  assert.match(s.text(), new RegExp(`主關 1 / ${total}`));
  // 第一張先故意答錯：顯示再想想，這張就不算分
  const first = currentCard(s);
  await s.click(`[data-op="ans"][data-v="${first.primary ? "secondary" : "primary"}"]`);
  assert.match(s.text(), /再想想/);
  assert.equal(s.rpc.of("lesson_save").length, 0, "還沒玩完不會送出");
  await s.tick(4200); // 這一局花了 4.2 秒
  for (let i = 0; i < total; i++) await answerRight(s);

  assert.match(s.text(), new RegExp(`完成！ ${total - 1} / ${total}`));
  assert.match(s.text(), /用時 4\.2 秒/);
  assert.equal(s.spoken.length, total, "每答對一張念一句英文");
  const saves = s.rpc.of("lesson_save");
  assert.equal(saves.length, 1);
  const { p_req, ...sent } = saves[0];
  assert.deepEqual(sent, {
    p_code: "1234", p_device: "device-3", p_page: "e1-sort", p_kind: "p", p_part: null, p_send: true, p_slot: null,
    p_value: { tries: 1, best: { score: total - 1, total, ms: 4200 } }
  });
  assert.equal(typeof p_req, "string");
  assert.deepEqual(room.row("e1-sort", "p3").sent, sent.p_value, "假的課堂收到了這筆作答");
  assert.match(s.text(), /最佳成績 Best：\d+ \/ \d+/);
  assert.match(s.text(), /已送出/);

  // 另一位同學直接塞一筆成績
  room.answer("p4", "e1-sort", { tries: 2, best: { score: 5, total, ms: 60000 } });
  const t = await openTeacher({ room });
  assert.equal(t.run("T.phase"), "console");
  assert.match(t.text(), /代碼 1234/);
  assert.match(t.text(), /已交\s*2 \/ 6/);
  assert.match(t.text(), /4 人未交/);

  const screen = await openTeacher({ room, mode: "screen" });
  assert.match(screen.text(), /已完成 2 \/ 6 人/);
  assert.match(screen.text(), new RegExp(`第 1 組 ${total - 1} / ${total}\\s*1 人`));
  assert.match(screen.text(), new RegExp(`第 2 組 5 / ${total}\\s*1 人`));

  // 老師按「結束作答」→ 先列出沒交的人 → 確定結束，寫回課堂狀態
  await t.click({ text: "結束作答" });
  assert.match(t.text(), /確定結束作答？/);
  assert.match(t.text(), /1 號、2 號、5 號、6 號/);
  assert.equal(t.rpc.of("lesson_teacher_update").length, 0);
  await t.click({ text: "確定結束" });
  const update = t.rpc.last("lesson_teacher_update");
  assert.equal(update.p_id, room.session.id);
  assert.equal(update.p_state.pages["e1-sort"].open, false);
  assert.equal(room.session.state.pages["e1-sort"].ended, true);
  assert.equal(room.session.rev, 2);

  // 學生平板下一次輪詢（1.5 秒後）就知道收件了
  assert.equal(s.$('[data-op="start"]').disabled, false);
  await s.tick(1500);
  assert.equal(s.$('[data-op="start"]').disabled, true);
  await assert.rejects(s.click({ text: "再玩一次 Play again" }), /disabled/);
});

test("openStudent 的 join: false 停在選座號；按了座號和登入才進到課堂", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", seats: 6 });
  const s = await openStudent({ room, join: false, device: "new-tablet" });
  assert.equal(s.run("S.phase"), "seat");
  assert.equal(room.devices.length, 0);
  await s.click('[data-act="chooseseat"][data-v="5"]');
  await s.click('[data-act="join"]');
  assert.deepEqual(s.rpc.last("lesson_join"), { p_code: "1234", p_seat: 5, p_device: "new-tablet" });
  assert.equal(s.run("S.phase"), "active");
  assert.match(s.text(), /第 2 組・5 號/);
  // 老師換頁，學生下一次輪詢跟著換
  room.setPage("e1-read", {});
  await s.tick(1500);
  assert.equal(s.run("curPage().id"), "e1-read");
  assert.ok(s.scripts.includes("js/tools/readaloud.js"));
});

/* ---------- 課堂的時鐘與狀態 ---------- */

test("room.tick：伺服器和所有分頁一起往前走，各分頁的計時器照時間先後執行，執行當下伺服器時間也對得上", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", seats: 6 });
  const a = await openStudent({ room, seat: 1 }), b = await openStudent({ room, seat: 4 }), t = await openTeacher({ room });
  const start = room.now(), order = [];
  const at = (env, name, ms) => env.window.setTimeout(() => order.push([name, ms, env.now() - start, room.now() - start]), ms);
  at(t, "老師", 300); at(a, "1 號", 100); at(b, "4 號", 200); at(a, "1 號", 400);
  room.setPage("e1-read", {});
  await room.tick(1500);
  // 每一筆：誰、排在幾毫秒後、執行時那個分頁的時間、執行時伺服器的時間
  assert.deepEqual(order, [["1 號", 100, 100, 100], ["4 號", 200, 200, 200], ["老師", 300, 300, 300], ["1 號", 400, 400, 400]]);
  assert.deepEqual([a.now(), b.now(), t.now(), room.now()].map(ms => ms - start), [1500, 1500, 1500, 1500]);
  // 三個分頁的輪詢都跑到了：不用一個一個 tick
  assert.equal(a.run("curPage().id"), "e1-read");
  assert.equal(b.run("curPage().id"), "e1-read");
  assert.equal(t.run("T.session.state.page"), "e1-read");
  // 伺服器蓋的時間戳記用的是課堂的時間
  assert.equal(room.devices.find(d => d.seat === 4).seen_ms - start, 1500);
  await room.tick(); // 不給毫秒：時間不動，只把到期的跑完
  assert.equal(room.now() - start, 1500);
});

test("只 tick 一個分頁：只有那個分頁的計時器會跑，伺服器跟著最前面的分頁；room.tick 會把落後的分頁補上", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", seats: 6 });
  const a = await openStudent({ room, seat: 1 }), b = await openStudent({ room, seat: 4 });
  const start = room.now(), ran = [];
  b.window.setTimeout(() => ran.push(b.now() - start), 500);
  // 先接上的分頁自己走，伺服器也要跟上（以前只認最後接上的那個分頁）
  await a.tick(2000);
  assert.equal(room.now() - start, 2000);
  assert.equal(b.now() - start, 0, "別的分頁不動");
  assert.deepEqual(ran, [], "別的分頁的計時器沒跑");
  // 落後的分頁自己走一小段，伺服器時間不會倒退
  await b.tick(100);
  assert.equal(room.now() - start, 2000);
  // 一起走：落後的分頁先對到伺服器時間，過期的計時器補跑
  await room.tick(1000);
  assert.deepEqual(ran, [2000]);
  assert.deepEqual([a.now(), b.now(), room.now()].map(ms => ms - start), [3000, 3000, 3000]);
  // 這時候才開的分頁，時間從課堂現在的時間開始
  const t = await openTeacher({ room });
  assert.equal(t.now() - start, 3000);
  assert.equal(new Date(t.run("Date.now()")).getTime() - start, 3000);
});

test("沒有分頁的課堂也有自己的時間：now 決定起點，room.tick 照樣往前", async () => {
  const room = classroom({ now: 1000 });
  assert.equal(room.join("d1", 1).seen_ms, 1000);
  await room.tick(250);
  assert.equal(room.now(), 1250);
  assert.equal(room.answer("p1", "x", { a: 1 }).sent_ms, 1250);
});

test("classroom 的 state.pages 和 page／pageState 合併：別頁的狀態留著，同一頁以 state.pages 為準", async () => {
  const merged = classroom({ lesson: 801, page: "e1-sort", pageState: { open: true, round: 2 }, state: { fan: 1, pages: { "e1-read": { ended: true } } } });
  assert.deepEqual(merged.session.state.pages, { "e1-sort": { open: true, round: 2 }, "e1-read": { ended: true } });
  assert.equal(merged.session.state.fan, 1, "state 其他欄位照舊併進去");
  assert.equal(merged.session.state.page, "e1-sort");
  // 只給 page、沒給 pageState：預設開放作答，一樣不會被 state.pages 蓋掉
  assert.deepEqual(classroom({ page: "e1-sort", state: { pages: { "e1-read": {} } } }).session.state.pages, { "e1-sort": { open: true }, "e1-read": {} });
  // 兩邊都寫了同一頁：state.pages 整個取代那一頁（不是逐欄合併）
  const same = classroom({ page: "e1-sort", pageState: { open: true, round: 2 }, state: { pages: { "e1-sort": { open: false } } } });
  assert.deepEqual(same.session.state.pages, { "e1-sort": { open: false } });
  // 學生平板真的拿到合併後的狀態：這一頁開放作答，開始鈕可以按
  const s = await openStudent({ room: merged, seat: 3 });
  assert.equal(s.$('[data-op="start"]').disabled, false);
  assert.deepEqual(JSON.parse(s.run("JSON.stringify(S.session.state.pages)")), merged.session.state.pages);
});

/* ---------- 假的課堂伺服器：回應的欄位 ---------- */

test("classroom 給學生和給老師的欄位不同：學生拿不到課堂 id、owner、hidden、updated_ms，老師的作答沒有 by", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", seats: 6 });
  const s = await openStudent({ room, seat: 3 }), t = await openTeacher({ room });
  const save = { p_code: "1234", p_device: "device-3", p_page: "e1-sort", p_value: { a: 1 }, p_send: true };
  room.handlers.lesson_save({ ...save, p_kind: "p" });
  room.handlers.lesson_save({ ...save, p_kind: "g" });
  const poll = room.handlers.lesson_poll({ p_code: "1234", p_device: "device-3" });
  const fields = row => Object.keys(JSON.parse(JSON.stringify(row))).sort();
  assert.deepEqual(poll.mine.map(fields), [["data", "page", "sent", "sent_ms"]]);
  assert.deepEqual(poll.grp.map(fields), [["by", "data", "page", "sent", "sent_ms"]]);
  assert.equal(poll.grp[0].by, 3);
  assert.equal("id" in poll.session, false);
  const desk = room.handlers.lesson_teacher_poll({ p_token: room.token, p_id: room.session.id });
  assert.deepEqual(desk.responses.map(fields), Array(2).fill(["data", "owner", "page", "sent", "sent_ms", "updated_ms"]));
  assert.equal(desk.session.id, "session-test");
  // 還沒登入的平板也一樣沒有 id
  assert.equal("id" in room.handlers.lesson_poll({ p_code: "1234", p_device: "別台" }).session, false);
  await s.tick(1500); await t.tick(3000);
  assert.equal(s.run("S.phase"), "active");
});

test("classroom 會補 draftId：學生頁靠它認課堂，草稿才留在平板；測試自己寫的優先，舊課堂可以沒有", async () => {
  const opened = async state => (await openStudent({ lesson: 801, page: "e1-sort", seat: 3, state })).run("sessionId(S.session)");
  assert.equal(await opened(), "session-test");
  assert.equal(await opened({ draftId: "自己寫的" }), "自己寫的");
  assert.ok(!await opened({ draftId: undefined }));
});

test("classroom 的班級網址：查得到現在哪一堂；結束後就沒有，控制台也知道沒有接著", () => {
  const room = classroom({ lesson: 801, page: "e1-sort", state: { classKey: "K1", profileId: "p1" } }), h = room.handlers, who = { p_token: room.token, p_id: room.session.id };
  assert.deepEqual(h.lesson_find({ p_key: "K1" }), { ok: true, code: "1234", lesson: 801, label: "測試班" });
  assert.equal(h.lesson_teacher_sessions(who)[0].profileId, "p1");
  const live = h.lesson_teacher_live({ ...who, p_mode: "read" });
  assert.deepEqual([live.key, live.mine, live.code, live.lesson, live.busy], ["K1", true, "1234", 801, false]);
  room.session.active = false;
  assert.deepEqual(h.lesson_find({ p_key: "K1" }), { ok: true, code: null });
  assert.deepEqual([h.lesson_teacher_live(who).mine, h.lesson_teacher_live(who).code], [false, null]);
  assert.equal(h.lesson_teacher_live({ ...who, p_id: "別堂" }).error, "NO_SESSION");
  assert.equal(classroom().handlers.lesson_teacher_live(who).key, null, "沒有選班級的課堂沒有固定網址");
});
