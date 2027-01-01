/* 學習紀錄、課程成績表、跨班對照共用的資料層（js/records-data.js），以及「資料」分頁的接線（js/teacher-tabs.js 的 dataTab()）：
     - 開關全關時，所有課程的「資料」分頁和加開關之前一字不差；正式網站就算開了示範模式也不會出現新畫面
     - 課堂清單只抓一次、幾堂課的作答分批抓、抓不到的列出來
     - 誰該交、交了沒、缺席、離開次數，和控制台原本的算法一致 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openTeacher, deferred, NETWORK } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
const ALL_ON = 'Object.assign(REC_ON, { course: true, score: true, compare: true })';
// 開關打開前的 dataTab()，照原樣抄下來比對。要改「資料」分頁原有的內容時（老師同意後），這裡一起改
const BEFORE = `function dataTabBefore() {
  const p = basePage();
  return \`<div class="t-sec"><h3>下課後：學習紀錄（第 1、2 節合併）</h3>\${recPanel()}</div>
    <div class="t-sec"><h3>下課後：離開紀錄</h3>\${FocusTeacher.record()}</div>
    <div class="t-sec"><h3>下課後：下載作答資料（CSV，可用 Excel 開）</h3><div class="row"><button class="btn" data-act="csv" data-v="\${p.id}" \${dis(!REC.exporting)}>這一頁（\${p.id}）</button><button class="btn" data-act="csv" data-v="" \${dis(!REC.exporting)}>這一節全部</button></div>\${REC.exporting === "csv" ? \`<p class="small" role="status">讀取最新作答中…</p>\` : ""}\${REC.csvError ? \`<p class="small" role="alert">\${esc(REC.csvError)}</p>\` : ""}</div>\${overviewBox()}\${sketchOn() ? SKWALL.drive.panel(TAPI) : ""}\`;
}`;

/* 載好所有課程的老師頁，不接課堂；enter() 直接把某一節放進控制台的「資料」分頁 */
function allCourses(o) {
  const env = createEnv(Object.assign({ page: "teacher" }, o));
  env.rpc.fallback(NETWORK);
  env.loadAllCourses();
  env.lessons = plain(env.run("Object.keys(LESSONS).map(Number)"));
  env.enter = (lesson, more = {}) => {
    const T = env.run("T"), first = env.run(`LESSONS[${lesson}].pages[0].id`);
    Object.assign(T, {
      token: "token", sid: "s" + lesson, phase: "console", tab: "data", responses: more.responses || [], priv: { notes: {} }, ovOpen: null,
      session: { id: "s" + lesson, lesson, code: "1234", rev: 1, seats: 4, active: true, class_label: "測試班", created_at: "2026-01-05T04:00:00.000Z",
        groups: more.groups || { 1: 1, 2: 1, 3: 2, 4: 2 }, reps: {}, state: { page: first, pages: more.pages || {}, focus: { off: true } } }
    });
    env.run(`REC.list = [{ id: "s${lesson}", code: "1234", lesson: ${lesson}, label: "測試班", created_at: "2026-01-05T04:00:00.000Z" }]; REC.sel = { 1: "", 2: "" }`);
  };
  return env;
}

/* 同一班的好幾堂課，各是一間課堂；t 是最後一堂的控制台。課堂清單、作答、離開紀錄都分派到各自那一間 */
async function openMany(lessons, { more = () => ({}), on = "" } = {}) {
  const rooms = lessons.map((lesson, i) => {
    const room = classroom(Object.assign({ lesson, id: "room-" + i, code: String(1000 + i), seats: 6, label: "八年 1 班", state: { classKey: "k1" } }, more(i, lesson)));
    room.session.created_at = `2026-01-${String(i + 1).padStart(2, "0")}T04:00:00.000Z`;
    return room;
  });
  const t = await openTeacher({ room: rooms.at(-1) });
  const by = id => rooms.find(r => r.session.id === id);
  t.rpc.on("lesson_teacher_sessions", () => rooms.map(r => ({ id: r.session.id, code: r.session.code, lesson: r.session.lesson, label: r.session.class_label, created_at: r.session.created_at, active: true, classKey: r.session.state.classKey })));
  t.rpc.on("lesson_teacher_poll", a => by(a.p_id).handlers.lesson_teacher_poll(a));
  t.rpc.on("lesson_teacher_focus", a => by(a.p_id).handlers.lesson_teacher_focus(a));
  if (on) t.run(on);
  t.context.__items = rooms.map(r => ({ id: r.session.id, lesson: r.session.lesson }));
  t.rpc.clear();
  return { t, rooms, items: t.context.__items, fetch: opt => t.run("RD.fetch")(t.context.__items, opt) };
}
// 只算合併用的請求；控制台自己的輪詢會帶老師限定資料（p_with_private）或只問現在誰離開
const polls = t => t.rpc.of("lesson_teacher_poll").filter(a => a.p_with_private === false).map(a => a.p_id);

/* ---------- 開關與「資料」分頁的接線 ---------- */
test("開關全關：所有課程每一節的「資料」分頁，和加開關之前一字不差（匯出中、有錯誤訊息、一覽打開時也一樣）", () => {
  const env = allCourses();
  env.run(BEFORE);
  assert.deepEqual(plain(env.run("REC_ON")), { course: false, score: false, compare: false, history: false });
  for (const lesson of env.lessons) {
    env.enter(lesson);
    for (const [name, set] of [["平常", ""], ["匯出中", 'REC.exporting = "csv"'], ["匯出失敗", 'REC.exporting = ""; REC.csvError = "讀不到"'], ["清單還沒讀到", 'REC.csvError = ""; REC.list = null; REC.loading = true'], ["一覽打開", 'REC.loading = false; REC.list = []; T.ovOpen = { sid: T.sid, "d-ov": true }']]) {
      env.run(set);
      assert.equal(env.run("dataTab()"), env.run("dataTabBefore()"), `第 ${lesson} 節・${name}`);
    }
  }
});

test("正式網站就算把示範模式打開（window.DEMO），新畫面也不出現", () => {
  const env = allCourses();
  env.run(BEFORE);
  env.window.DEMO = true;
  for (const k of ["course", "score", "compare", "history"]) assert.equal(env.run(`recOn("${k}")`), false, k);
  for (const lesson of [1, 12, 803, 7081, 8101]) { env.enter(lesson); assert.equal(env.run("dataTab()"), env.run("dataTabBefore()"), `第 ${lesson} 節`); }
});

test("本機網址而且是示範模式才看得到新畫面；較長的課堂清單（history）要另外開", () => {
  for (const hostname of ["localhost", "127.0.0.1", "[::1]"]) {
    const env = createEnv({ page: "teacher", before(e) { Object.defineProperty(e.window.location, "hostname", { value: hostname }); } });
    const on = () => plain(env.run('["course", "score", "compare", "history"].map(recOn)'));
    assert.deepEqual(on(), [false, false, false, false], hostname + " 但不是示範模式");
    env.window.DEMO = true;
    assert.deepEqual(on(), [true, true, true, false], hostname);
  }
  const other = createEnv({ page: "teacher", before(e) { Object.defineProperty(e.window.location, "hostname", { value: "localhost.example.com" }); } });
  other.window.DEMO = true;
  assert.equal(other.run('recOn("course")'), false, "名字裡有 localhost 的別的網站不算");
});

test("開關打開：其他課程換成新的學習紀錄；產品設計那一塊不變，後面多一塊成績表；跨班對照排在各頁作答一覽前面", () => {
  const env = allCourses();
  env.run(ALL_ON);
  env.run('RC.panel = () => "[學習紀錄新]"; RC.scorePanel = () => "[成績表]"; RCMP.panel = () => "[跨班對照]"');
  const order = (html, list) => list.reduce((from, s) => { const at = html.indexOf(s, from); assert.ok(at >= from, "找不到或順序不對：" + s); return at + 1; }, 0);
  for (const lesson of env.lessons) {
    env.enter(lesson);
    const html = env.run("dataTab()"), design = env.run(`courseOfLesson(${lesson}).id`) === "g9-design";
    if (design) {
      assert.ok(html.startsWith(`<div class="t-sec"><h3>下課後：學習紀錄（第 1、2 節合併）</h3>${env.run("recPanel()")}</div>[成績表]`), `第 ${lesson} 節`);
      assert.ok(!html.includes("[學習紀錄新]"));
    } else {
      assert.ok(html.startsWith("[學習紀錄新]"), `第 ${lesson} 節`);
      assert.ok(!html.includes("第 1、2 節合併") && !html.includes("[成績表]"));
    }
    order(html, ["下課後：離開紀錄", "下課後：下載作答資料", "[跨班對照]", "各頁作答一覽"]);
  }
  // 一次只開一個
  env.enter(803);
  env.run("REC_ON.course = false");
  assert.ok(env.run("dataTab()").includes("第 1、2 節合併"));
  env.run("REC_ON.course = true; REC_ON.compare = false");
  assert.ok(!env.run("dataTab()").includes("[跨班對照]"));
  env.enter(1);
  env.run("REC_ON.score = false");
  assert.ok(!env.run("dataTab()").includes("[成績表]"));
});

test("課程目錄裡沒有的舊課：開關打開也照舊用原本的學習紀錄，不會出錯", () => {
  const env = allCourses();
  env.run(ALL_ON);
  env.run('RC.panel = () => "[學習紀錄新]"; RC.scorePanel = () => "[成績表]"; RCMP.panel = () => ""; LESSONS[9999] = LESSONS[801]');
  env.enter(9999);
  const html = env.run("dataTab()");
  assert.ok(html.includes("第 1、2 節合併") && !html.includes("[學習紀錄新]") && !html.includes("[成績表]"));
  assert.deepEqual(plain(env.run("RD.courseLessons(9999)")), []);
});

test("開關全開時：雲端硬碟區仍在最下面，各頁作答一覽之後沒有會動到課堂或匯出的按鈕", () => {
  const env = allCourses();
  env.run(ALL_ON);
  for (const lesson of env.lessons) {
    env.enter(lesson);
    env.run('T.ovOpen = { sid: T.sid, "d-ov": true }');
    const html = env.run("dataTab()"), drive = env.run("sketchOn() ? SKWALL.drive.panel(TAPI) : ''");
    if (drive) assert.ok(html.endsWith(drive), `第 ${lesson} 節`);
    assert.doesNotMatch(html.slice(html.indexOf('id="d-ov"')), /data-(act|rc|rcmp)=/, `第 ${lesson} 節`);
  }
});

/* ---------- 課堂清單 ---------- */
test("同一門課的節次：只列同一個版本", () => {
  const env = createEnv({ page: "teacher" });
  const of = n => plain(env.run(`RD.courseLessons(${n})`));
  assert.deepEqual(of(1), [1, 2]);
  assert.deepEqual(of(12), [11, 12]);
  assert.deepEqual(of(803), [801, 802, 803, 804, 805, 806]);
  assert.equal(of(7081).length, 16);
});

test("三個區塊都打開，按「資料」分頁：課堂清單只抓一次；產品設計原本的學習紀錄自己另外抓，所以是兩次", async () => {
  for (const [lessons, want] of [[[801, 803], 1], [[1, 2], 2]]) { // js/records.js 的 recLoad() 不經過 RD，維持原樣
    const { t } = await openMany(lessons, { on: ALL_ON });
    await t.click('[data-act="tab"][data-v="data"]');
    await t.flush();
    for (const s of ["課程成績表", "跨班對照"]) assert.ok(t.text().includes(s), lessons + " " + s);
    t.run("render(true); render(true)"); await t.flush();
    assert.equal(t.rpc.of("lesson_teacher_sessions").length, want, lessons.join());
  }
});

test("課堂清單：同時要三次只抓一次，之後用抓過的；重新抓才再發一次；別人改了拿到的那一份不影響", async () => {
  const { t } = await openMany([801, 802, 803]);
  const out = await Promise.all([t.run("RD.sessions({ lessons: [801, 802, 803], classKey: 'k1' })"), t.run("RD.sessions({ lessons: [803] })"), t.run("RD.sessions()")]);
  assert.equal(t.rpc.of("lesson_teacher_sessions").length, 1);
  assert.deepEqual(plain(out.map(l => l.map(s => s.id))), Array(3).fill(["room-0", "room-1", "room-2"]));
  out[0].length = 0;
  assert.equal((await t.run("RD.sessions()")).length, 3);
  assert.equal(t.rpc.of("lesson_teacher_sessions").length, 1);
  assert.equal((await t.run("RD.sessions({ fresh: true })")).length, 3);
  assert.equal(t.rpc.of("lesson_teacher_sessions").length, 2);
  assert.ok(!t.rpc.names().includes("lesson_teacher_history"), "開關關著時不碰新的資料庫函式");
});

test("課堂清單讀不到回 null，下一次會再抓；等的時候換了課堂就丟掉", async () => {
  const { t } = await openMany([801, 803]);
  t.rpc.once("lesson_teacher_sessions", NETWORK);
  assert.equal(await t.run("RD.sessions()"), null);
  assert.equal((await t.run("RD.sessions()")).length, 2);
  const wait = deferred();
  t.rpc.once("lesson_teacher_sessions", () => wait.promise);
  const job = t.run("RD.sessions({ fresh: true })");
  t.run('T.sid = "別堂"');
  wait.resolve([]);
  assert.equal(await job, null);
});

test("課堂清單：換了課堂或重新登入之後，不會沿用之前抓過的那一份", async () => {
  const { t } = await openMany([801, 803]), count = () => t.rpc.of("lesson_teacher_sessions").length;
  t.rpc.on("lesson_teacher_sessions", [{ id: "x", lesson: 803 }]); // 換掉 token 後共用環境會拒絕，這裡只看有沒有再問
  await t.run("RD.sessions()"); await t.run("RD.sessions()");
  assert.equal(count(), 1);
  t.run('T.sid = "別堂"');
  assert.equal((await t.run("RD.sessions()")).length, 1);
  assert.equal(count(), 2);
  t.run('T.token = "別的登入"');
  assert.equal((await t.run("RD.sessions()")).length, 1);
  assert.equal(count(), 3);
});

test("清單剛好 30 堂才標記可能沒列完，29、31 堂都不標", async () => {
  const { t } = await openMany([803]);
  for (const [n, want] of [[29, false], [30, true], [31, false]]) {
    t.rpc.on("lesson_teacher_sessions", Array.from({ length: n }, (_, i) => ({ id: "x" + i, lesson: 803 })));
    const list = await t.run("RD.sessions({ fresh: true })");
    assert.equal(t.run("RD.capped")(list), want, n + " 堂");
  }
});

test("同一班：用產品設計學習紀錄的同一個判斷（班級代號；沒有代號就比班級名稱）", async () => {
  const { t } = await openMany([803]);
  assert.equal(t.run('RD.sameClass({ classKey: "k1", label: "改過名" })'), true);
  assert.equal(t.run('RD.sameClass({ classKey: "k2", label: "八年 1 班" })'), false);
  t.run("delete T.session.state.classKey");
  assert.equal(t.run('RD.sameClass({ label: "八年1班" })'), true);
});

test("較長的課堂清單（history）：打開後只叫新函式，帶節次和班級", async () => {
  const { t } = await openMany([803], { on: "REC_ON.history = true" });
  t.rpc.on("lesson_teacher_history", Array.from({ length: 30 }, (_, i) => ({ id: "h" + i })));
  const list = await t.run('RD.sessions({ lessons: [801, 803], classKey: "k1" })');
  assert.equal(list.length, 30);
  assert.equal(t.run("RD.capped")(list), false, "新清單沒有 30 堂的限制");
  assert.deepEqual(t.rpc.last("lesson_teacher_history"), { p_token: "teacher-token", p_lessons: [801, 803], p_class_key: "k1" });
  assert.equal(t.rpc.of("lesson_teacher_sessions").length, 0);
});

test("較長的課堂清單：資料庫沒裝就退回舊清單，之後不再叫；只是連不上時下次還會再試；登入失效不退回", async () => {
  const { t } = await openMany([801, 803], { on: "REC_ON.history = true" });
  const long = () => t.rpc.of("lesson_teacher_history").length, old = () => t.rpc.of("lesson_teacher_sessions").length;
  t.rpc.once("lesson_teacher_history", { ok: false, error: "TEACHER_AUTH" }, NETWORK, { ok: false, error: "SERVER" });
  assert.equal(await t.run("RD.sessions()"), null);
  assert.deepEqual([long(), old()], [1, 0]);
  assert.equal((await t.run("RD.sessions()")).length, 2);
  assert.deepEqual([long(), old()], [2, 1]);
  assert.equal((await t.run("RD.sessions()")).length, 2);
  assert.deepEqual([long(), old()], [3, 1]);
  assert.equal((await t.run("RD.sessions({ fresh: true })")).length, 2);
  assert.deepEqual([long(), old()], [3, 2]);
});

/* ---------- 抓好幾堂課 ---------- */
test("抓好幾堂課的作答：先載那一節的教材，同時最多 3 堂，結果依課堂編號分開", async () => {
  const { t, rooms, fetch } = await openMany([801, 802, 803, 804, 805, 806, 801]);
  rooms[0].answer("p1", "e1-sort", { best: { score: 3 } });
  assert.equal(t.run("typeof LESSONS[804] === 'object' && !!LESSONS[804].pages"), false, "一開始只載現在這一節");
  let now = 0, most = 0;
  const waits = [], real = t.context.rpc;
  t.context.rpc = async (fn, args) => {
    if (fn !== "lesson_teacher_poll" || args.p_with_private !== false) return real(fn, args);
    most = Math.max(most, ++now);
    const w = deferred(); waits.push(w); await w.promise; now--;
    return real(fn, args);
  };
  const job = fetch();
  for (let i = 0; i < 7; i++) { await t.flush(); assert.ok(waits[i], "第 " + (i + 1) + " 堂有開始抓"); waits[i].resolve(); }
  const r = await job;
  assert.equal(most, 3);
  assert.deepEqual(plain(r.failed), []);
  assert.deepEqual(Object.keys(r.ok).sort(), rooms.map(x => x.session.id).sort());
  assert.equal(r.ok["room-0"].responses.length, 1);
  assert.equal(r.ok["room-3"].session.lesson, 804);
  assert.ok(t.run("LESSONS[804].pages.length") > 0);
  assert.equal(t.rpc.of("lesson_teacher_focus").filter(a => a.p_log).length, 0, "沒要離開紀錄就不抓");
});

test("有一堂讀不到、回應不對或教材載不到：列在 failed，其他堂照樣拿得到", async () => {
  const { t, rooms, fetch } = await openMany([801, 802, 803, 804, 805]);
  rooms[0].handlers.lesson_teacher_poll = () => NETWORK;
  rooms[1].handlers.lesson_teacher_poll = () => { throw new Error("壞掉了"); };
  const real = rooms[2].handlers.lesson_teacher_poll;
  rooms[2].handlers.lesson_teacher_poll = a => Object.assign({}, real(a), { session: { ...rooms[2].session, lesson: 801 } });
  t.run("{ const ensure = CourseLoader.ensure; CourseLoader.ensure = n => n === 804 ? Promise.resolve(false) : ensure(n); }");
  const r = await fetch();
  assert.deepEqual(plain(r.failed), ["room-0", "room-1", "room-2", "room-3"]);
  assert.deepEqual(Object.keys(r.ok), ["room-4"]);
  assert.ok(!polls(t).includes("room-3"), "教材載不到就不用抓作答");
});

test("等待中換了課堂或登出：結果丟掉，後面的也不再抓", async () => {
  for (const change of ['T.sid = "別堂"', 'T.token = "別的登入"']) {
    const { t, rooms, fetch } = await openMany([801, 802, 803, 804, 805]);
    const wait = deferred();
    for (const r of rooms) { const h = r.handlers.lesson_teacher_poll; r.handlers.lesson_teacher_poll = a => a.p_with_private === false ? wait.promise.then(() => h(a)) : h(a); }
    const job = fetch();
    await t.flush();
    const n = polls(t).length;
    t.run(change);
    wait.resolve();
    assert.equal(await job, null);
    assert.equal(polls(t).length, n);
  }
});

/* ---------- 誰該交、交了沒 ---------- */
test("所有課程每個可以作答的頁：應交、已交的人數和控制台的作答進度相同（上台回饋除外）", () => {
  const env = allCourses();
  let checked = 0;
  // 手套挑戰分兩輪：老師還沒換過輪時沒有 round
  for (const round of [undefined, 1, 2]) for (const lesson of env.lessons) {
    if (round !== 2 && !env.run(`LESSONS[${lesson}].pages.some(p => p.id === "2-2")`)) continue; // 其他節和第幾輪無關，跑一次就好
    // 5 號缺席但交過一份；1 號與第 1 組送出、2 號與第 2 組只有草稿、3 號送出後又改
    const responses = env.run(`LESSONS[${lesson}].pages.filter(p => answerable(p)).map(p => p.id)`).flatMap(page => [
      { page, owner: "p1", data: { r1: {}, r2: {} }, sent: { r1: { a0: "順利完成" }, r2: { a0: "順利完成" } } },
      { page, owner: "p2", data: { text: "草稿" } },
      { page, owner: "p3", data: { text: "改過" }, sent: { r1: { a0: "順利完成" } } }, // 手套只交了第一輪
      { page, owner: "p5", data: {}, sent: { r1: {}, r2: {} } },
      { page, owner: "g1", data: {}, sent: { a: 1 }, attempts: [{ orderOk: false, descOk: true }, { orderOk: true, descOk: true }] },
      { page, owner: "g2", data: { a: 1 }, attempts: [{ orderOk: false, descOk: true }] }, // 順序錯、說明對
      { page, owner: "g3", data: {}, sent: { a: 1 }, attempts: [{ orderOk: true, descOk: true }] },
      { page, owner: "g4", data: { a: 1 }, attempts: [{ orderOk: true, descOk: false }] }  // 順序對、說明錯
    ]);
    env.enter(lesson, { responses, groups: { 1: 1, 2: 1, 3: 2, 4: 2, 6: 3, 7: 4 }, pages: { "2-2": round ? { round } : {} } });
    for (const x of plain(env.run(`(() => { const D = { session: T.session, responses: T.responses };
      return L().pages.filter(p => answerable(p) && p.type !== "rshow").map(p => {
        const n = nbProgress(p, PS(p.id)), o = RD.owners(p, D);
        return { id: p.id, all: o.length, done: o.filter(w => RD.done(p, D, w)).length, total: n.total, count: n.count };
      }); })()`))) {
      assert.deepEqual([x.all, x.done], [x.total, x.count], `第 ${lesson} 節 ${x.id}（round ${round}）`);
      if (x.id === "2-2") assert.equal(x.done, round === 2 ? 1 : 2, `手套第 ${round || 1} 輪`);
      assert.ok(x.done > 0 && x.done < x.all, `第 ${lesson} 節 ${x.id}：有人交、有人沒交`);
      checked++;
    }
  }
  assert.ok(checked > 100, "檢查了 " + checked + " 頁");
});

test("上台回饋：課後看有沒有送出過，不看現在輪到哪一組", () => {
  const env = allCourses();
  env.enter(7081);
  const r = plain(env.run(`(() => {
    const p = Object.values(LESSONS).flatMap(l => l.pages || []).find(p => p.type === "rshow");
    const D = { session: T.session, responses: [{ page: p.id, owner: "p1", data: {}, sent: { 2: { good: "好" } } }, { page: p.id, owner: "p2", data: { 2: { good: "好" } } }] };
    D.session.state.pages[p.id] = { now: "1" };
    return RD.owners(p, D).map(o => [o, RD.done(p, D, o)]);
  })()`));
  assert.deepEqual(r, [["p1", true], ["p2", false], ["p3", false], ["p4", false]]);
});

/* 一節課的資料，直接拿來問 RD。頁面用真正的教材 */
function lessonData(env, lesson, { groups = { 1: 1, 2: 1, 3: 2 }, pages = {}, responses = [], state = {} } = {}) {
  env.context.__D = { session: { id: "x", lesson, groups, seats: 3, state: { pages, ...state } }, responses };
  const page = id => `LESSONS[${lesson}].pages.find(p => p.id === "${id}")`;
  return {
    cell: (id, seat) => plain(env.run(`RD.cell(${page(id)}, __D, ${seat})`)),
    status: (id, seat) => env.run(`RD.cell(${page(id)}, __D, ${seat}).status`),
    used: id => env.run(`RD.used(${page(id)}, __D)`),
    owners: id => plain(env.run(`RD.owners(${page(id)}, __D)`)),
    pages: () => plain(env.run("RD.pages(__D).map(p => p.id)"))
  };
}

test("缺席不算應交；上到一半才改成缺席的人，交過的作答還在，不會變成「缺席」", () => {
  const env = allCourses();
  const d = lessonData(env, 1, {
    groups: { 1: 1, 2: 1, 3: 2, 4: 2 }, state: { roster: [1, 2, 3, 4, 5, 6, 7], absent: [5, 6, 7] },
    responses: [{ page: "1-6", owner: "p1", data: { choice: "甲" }, sent: { choice: "甲" } }, { page: "1-6", owner: "p2", data: { choice: "乙" } }, { page: "1-6", owner: "p3", data: {} },
      { page: "1-6", owner: "p5", data: { choice: "丙" }, sent: { choice: "丙" } }, { page: "1-6", owner: "p6", data: { choice: "丁" } },
      { page: "1-7", owner: "g1", data: { rows: [] }, sent: { rows: [] } }]
  });
  assert.deepEqual(d.owners("1-6"), ["p1", "p2", "p3", "p4"]);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(n => d.status("1-6", n)), ["ok", "draft", "none", "none", "ok", "draft", "absent"]);
  assert.equal(d.cell("1-6", 5).row.sent.choice, "丙");
  // 小組頁：組員拿到同一份，缺席的人沒有組別
  assert.deepEqual(d.owners("1-7"), ["g1", "g2"]);
  assert.deepEqual([1, 2, 3, 5].map(n => d.status("1-7", n)), ["ok", "ok", "none", "absent"]);
  assert.deepEqual(d.cell("1-7", 2).owner, "g1");
  assert.deepEqual(d.cell("1-7", 5), { status: "absent", row: null, owner: null });
});

test("排序搶答只有搶答紀錄、沒有送出：答對或試滿兩次算交了，只錯一次還算草稿", () => {
  const env = allCourses();
  const bad = { orderOk: false, descOk: true }, good = { orderOk: true, descOk: true };
  const bad2 = { orderOk: true, descOk: false };
  const d = lessonData(env, 1, { groups: { 1: 1, 2: 2, 3: 3, 4: 4 }, responses: [
    { page: "1-5", owner: "g1", data: null, attempts: [good] }, { page: "1-5", owner: "g2", data: null, attempts: [bad, bad] }, { page: "1-5", owner: "g3", data: null, attempts: [bad] }, { page: "1-5", owner: "g4", data: null, attempts: [bad2] }] });
  assert.deepEqual([1, 2, 3, 4].map(n => d.status("1-5", n)), ["ok", "ok", "draft", "draft"], "順序和說明只對一樣，都不算答對");
});

test("「整堂課重來」過、沒有名單的課堂：別節有的座號在這一節算缺席；座號清單把每一堂合起來", () => {
  const env = allCourses();
  const again = lessonData(env, 803, { groups: { 1: 1, 2: 1 } });
  const page = env.run("LESSONS[803].pages.find(p => answerable(p) && p.scope !== 'g').id");
  assert.equal(again.status(page, 9), "absent");
  assert.equal(again.status(page, 2), "none");
  const seats = plain(env.run(`RD.seats([
    { session: { lesson: 801, groups: { 10: 1, 2: 1 }, state: {} }, responses: [{ page: "x", owner: "p11", data: {} }, { page: "x", owner: "g77", data: {} }] },
    { session: { lesson: 803, groups: { 1: 1 }, state: { roster: ["3"], baseGroups: { 1: 1, 4: 2 } } }, responses: [] }])`));
  assert.deepEqual(seats, [1, 2, 3, 4, 10, 11]);
});

test("競賽計分板：沒有「交」這件事，不列應交、不寫未交；老師登錄過任何一組才算上到，清空的不算", () => {
  const env = allCourses();
  const at = scores => lessonData(env, 806, { groups: { 1: 1, 2: 2 }, pages: { "e6-race": { scores } } });
  const d = at({ 2: { wind: 0 } });
  assert.deepEqual(d.owners("e6-race"), []);
  assert.equal(d.status("e6-race", 1), "na");
  assert.equal(d.status("e6-race", 9), "na");
  assert.equal(d.used("e6-race"), true, "0（不轉）也是登錄過");
  assert.equal(at({ 1: {} }).used("e6-race"), false);
  assert.equal(at({ 1: { dist: null } }).used("e6-race"), false);
  assert.equal(at(undefined).used("e6-race"), false);
});

test("沒上到的頁：沒開放過也沒有人送出；重設過的、只有草稿的也算沒上到。備用頁沒用到就不列", () => {
  const env = allCourses();
  const d = pages => lessonData(env, 2, { pages });
  assert.equal(d({}).used("2-1"), false);
  assert.equal(d({ "2-1": { resetAt: 5 } }).used("2-1"), false);
  for (const x of [{ openedAt: 1 }, { open: true }, { ended: true }, { published: true }]) assert.equal(d({ "2-1": x }).used("2-1"), true, JSON.stringify(x));
  const row = r => lessonData(env, 2, { responses: [{ page: "2-1", owner: "p1", data: { text: "a" }, ...r }] });
  assert.equal(row({}).used("2-1"), false);
  assert.equal(row({ sent: { text: "a" } }).used("2-1"), true);
  // 2-10 是備用頁、2-1 不是
  assert.ok(d({}).pages().includes("2-1") && !d({}).pages().includes("2-10"));
  assert.ok(d({ "2-10": { ended: true } }).pages().includes("2-10"));
  assert.ok(!d({}).pages().includes("2-0"), "不用作答的頁不列");
});

/* ---------- 離開紀錄 ---------- */
const LOG = [
  { seat: 1, kind: "hidden", page: "e1-sort", free: false, since_ms: 1000000, end_ms: 1020000 },
  { seat: 1, kind: "blur", page: "e1-sort", free: false, since_ms: 1100000, end_ms: 1190400 },
  { seat: 2, kind: "hidden", page: "e1-sort", free: true, since_ms: 1000000, end_ms: 1060000 },
  { seat: 3, kind: "gemini", page: "e1-sort", free: false, since_ms: 1000000, end_ms: 1500000 },
  { seat: 4, kind: "link", page: "e1-sort", free: false, since_ms: 1000000, end_ms: 1100000 },
  { seat: 5, kind: "link", page: "e1-sort", free: false, since_ms: 1000000, end_ms: 1200000 },
  { seat: 6, kind: "hidden", page: "e1-sort", free: false, since_ms: 1300000, end_ms: null }
];

test("離開次數：和「離開紀錄」畫面的合計相同；還沒回來的算到課堂結束；之後才打開「可以離開」不影響", async () => {
  const { t, rooms, fetch } = await openMany([801], { more: () => ({ state: { classKey: "k1", focus: { free: { "e1-sort": true } } } }) });
  rooms[0].handlers.lesson_teacher_focus = a => ({ ok: true, away: [], log: a.p_log ? LOG : null, class_end_ms: 1330000 });
  const r = await fetch({ focus: true });
  t.context.__D = r.ok["room-0"];
  const sum = plain(t.run("RD.focusSum(__D)"));
  // 1 號 20＋90 秒、5 號開連結超過 3 分鐘 200 秒、6 號到下課 30 秒；2、3、4 號是允許的
  assert.deepEqual(sum, { off: false, people: 3, times: 4, secs: 340, okTimes: 3 });
  await t.run("FocusTeacher.loadLog()");
  const lines = [...t.run("FocusTeacher.record()").matchAll(/<b>(\d+) 號<\/b>　(?:離開 (\d+) 次・共 (?:(\d+) 分)? ?(?:(\d+) 秒)?)?/g)].filter(m => m[2]);
  assert.equal(lines.length, sum.people);
  assert.equal(lines.reduce((n, m) => n + +m[2], 0), sum.times);
  assert.equal(lines.reduce((n, m) => n + (+m[3] || 0) * 60 + (+m[4] || 0), 0), sum.secs);
});

test("離開紀錄：抓完不會改到「離開紀錄」那一塊；沒有課堂結束時間就算到讀取的時間", async () => {
  const { t, rooms, fetch } = await openMany([801], { more: () => ({ state: { classKey: "k1", focus: {} } }) });
  const now = rooms[0].now();
  rooms[0].handlers.lesson_teacher_focus = a => ({ ok: true, away: [], log: a.p_log ? [{ seat: 2, kind: "hidden", since_ms: now - 12000, end_ms: null }] : null, class_end_ms: null });
  t.context.__D = (await fetch({ focus: true })).ok["room-0"];
  assert.equal(t.run("RD.focusSum(__D).secs"), 12);
  await t.tick(60000);
  assert.equal(t.run("RD.focusSum(__D).secs"), 12, "之後再看也不會一直加");
  assert.equal(t.run("T.focusLog"), undefined);
});

test("離開提醒關著的課堂標「沒有開」，不去問；讀不到離開紀錄時作答照樣能用", async () => {
  const { t, rooms, fetch } = await openMany([801, 802], { more: i => ({ state: { classKey: "k1", focus: { off: i === 0 } } }) });
  rooms[1].handlers.lesson_teacher_focus = () => ({ ok: false, error: "SERVER" });
  const r = await fetch({ focus: true });
  assert.deepEqual(plain(r.failed), []);
  assert.deepEqual(t.rpc.of("lesson_teacher_focus").filter(a => a.p_log).map(a => a.p_id), ["room-1"]);
  const sum = id => { t.context.__D = r.ok[id]; return plain(t.run("RD.focusSum(__D)")); };
  assert.equal(sum("room-0").off, true);
  assert.equal(r.ok["room-1"].focus, null);
  assert.equal(sum("room-1"), null);
  assert.ok(Array.isArray(r.ok["room-1"].responses));
});
