/* 接著上下一節：課程目錄找下一節、兩個開課入口共用的開課程式、上一節留記號再結束、示範模式走一遍。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const plain = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const FILES = ["content", "catalog", "courses/g8-energy", "courses/g7-research", "courses/g8-karel", "course-index", "common"];

function load(files, globals) {
  const ctx = vm.createContext(Object.assign({
    document: { addEventListener() {}, getElementById: () => null }, window: {}, location: {}, console, URL, URLSearchParams,
    setTimeout, clearTimeout, render() {}, toast() {}, T: { token: "t", sessions: [] }
  }, globals));
  const run = s => vm.runInContext(s, ctx);
  for (const f of files) run(fs.readFileSync(path.join(__dirname, "../js", f + ".js"), "utf8"));
  return { ctx, run };
}
/* 假資料庫：只記課堂和呼叫順序。before[函式名稱] 可以先攔下來回傳別的結果 */
function setup(sessions = [], responses = {}) {
  const { ctx, run } = load([...FILES, "class-manager"]), CM = run("CM");
  const db = new Map(sessions.map(s => [s.id, plain(s)])), calls = [], asked = [], before = {};
  let made = 0;
  ctx.confirm = m => { asked.push(m); return true; };
  ctx.rpc = async (fn, args) => {
    const a = plain(args); calls.push([fn, a]);
    const early = before[fn] && before[fn](a); if (early) return early;
    const s = db.get(a.p_id);
    switch (fn) {
      case "lesson_teacher_poll": return s ? { ok: true, session: plain(s), responses: plain(responses[a.p_id] || []) } : { ok: false, error: "NO_SESSION" };
      case "lesson_create": { const id = "new" + ++made; db.set(id, { id, code: "900" + made, lesson: a.p_lesson, class_label: a.p_label, groups: a.p_groups, state: a.p_state, rev: 1, active: true }); return { ok: true, id, code: "900" + made }; }
      case "lesson_teacher_live": return { ok: true };
      case "lesson_teacher_update": if (s.rev !== a.p_rev) return { ok: false, error: "CONFLICT" }; s.state = a.p_state; s.rev++; return { ok: true, rev: s.rev };
      case "lesson_teacher_close": s.active = a.p_active; return { ok: true };
    }
    throw Error("沒有準備 " + fn);
  };
  const args = fn => calls.filter(c => c[0] === fn).map(c => c[1]);
  return { ctx, run, CM, db, calls, asked, before, args, names: () => calls.map(c => c[0]) };
}
const sent = (g, choice) => ({ page: "1-8", owner: "g" + g, sent: { product: { choice } }, data: {} });

/* ---------- 課程目錄 ---------- */
test("下一節：舊版接舊版、新版接新版，最後一節和不在目錄裡的都沒有", () => {
  const { run } = setup(), next = run("nextLessonOf");
  assert.equal(next(1), 2); assert.equal(next(11), 12); assert.equal(next("11"), 12);
  for (const n of [2, 12, 806, 7082, 8108, 999, undefined, null]) assert.equal(next(n), null, "第 " + n + " 節");
  const chain = n => { const out = []; for (let k = n; k !== null; k = next(k)) out.push(k); return out; };
  assert.deepEqual(chain(801), [801, 802, 803, 804, 805, 806]);
  assert.deepEqual(chain(7011), plain(run("courseById('g7-research').lessons")));
  assert.deepEqual(chain(8101), plain(run("courseById('g8-karel').lessons")));
});
test("要帶入上一節的課，目錄裡的前一節就是它要的來源；開課需要的第一頁都查得到", () => {
  const { run } = setup();
  for (const n of plain(run("COURSES.flatMap(c => c.lessons)"))) {
    const next = run("nextLessonOf")(n); if (next === null) continue;
    const info = run("lessonInfo")(next);
    assert.ok(info?.pages?.[0]?.id, "第一頁 " + next);
    if (info.importFrom) assert.equal(info.importFrom.lesson, n, "來源 " + next);
  }
});

/* ---------- 從班級清單開課（整理成共用之後要和以前一樣） ---------- */
function createForm(t, over) {
  t.CM.save = async f => { Object.assign(f, { id: "p1", rev: 3, classKey: "K1", error: "" }); return { id: "p1", class_key: "K1" }; };
  return Object.assign({ id: "p1", rev: 2, classKey: "K1", label: "九年 1 班", lesson: 1, from: "", roster: [1, 2, 3, 4, 5], absent: [5], map: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 2 }, error: "" }, over);
}
const LESSON1 = { id: "s1", lesson: 1, class_label: "九年 1 班", groups: { 1: 1, 2: 1, 3: 2, 4: 2 }, rev: 4, active: true, state: { classKey: "K1", profileId: "p1", baseGroups: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 2 } } };

test("班級清單開課：送出的每一個欄位", async () => {
  const t = setup(), f = createForm(t);
  await t.CM.create(f);
  assert.deepEqual(t.names(), ["lesson_create", "lesson_teacher_live"]);
  const a = t.args("lesson_create")[0], groups = { 1: 1, 2: 1, 3: 2, 4: 2 }, roles = plain(t.run("buildRoles")(groups, 1));
  assert.ok(a.p_state.draftId); delete a.p_state.draftId;
  assert.deepEqual(a, { p_token: "t", p_lesson: 1, p_label: "九年 1 班", p_seats: 4, p_groups: groups, p_reps: roles.reps, p_ai: roles.ai,
    p_state: { page: t.run("LESSONS[1].pages[0].id"), pages: {}, classKey: "K1", profileId: "p1", roster: [1, 2, 3, 4, 5], absent: [5], baseGroups: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 2 } } });
  assert.deepEqual(t.args("lesson_teacher_live"), [{ p_token: "t", p_id: "new1", p_mode: "force" }]);
  assert.equal(t.ctx.location.href, "?s=new1");
  assert.equal(t.CM.launching, true);
  assert.deepEqual([f.rev, f.classKey, f.error], [3, "K1", ""]);
});
test("班級清單開第 2 節：產品對到新組號；帶不到要問，按取消就不開課", async () => {
  const t = setup([LESSON1], { s1: [sent(1, "水壺")] }), f = createForm(t, { lesson: 2, from: "s1", map: { 1: 2, 2: 2, 3: 1, 4: 1, 5: 1 } });
  t.ctx.confirm = m => { t.asked.push(m); return false; };
  await t.CM.create(f);
  assert.match(t.asked[0], /^第 1 組的組員有變動或沒有已送出的產品/);
  assert.equal(t.args("lesson_create").length, 0);
  assert.equal(t.CM.launching, false); assert.equal(f.error, ""); assert.equal(t.ctx.location.href, undefined);
  t.ctx.confirm = () => true;
  await t.CM.create(f);
  assert.deepEqual(t.args("lesson_create")[0].p_state.products, { 2: "水壺" });
});
test("班級清單開第 2 節：不帶入就不讀來源，也沒有產品欄位", async () => {
  const t = setup([LESSON1]);
  await t.CM.create(createForm(t, { lesson: 2 }));
  assert.equal(t.args("lesson_teacher_poll").length, 0);
  assert.equal("products" in t.args("lesson_create")[0].p_state, false);
});
test("班級清單開課失敗：來源讀不到、來源不是這一班、建立失敗，訊息各自不同，都能再按", async () => {
  for (const [over, broken, message] of [
    [{ lesson: 2, from: "gone" }, null, "無法讀取第 1 節產品，請稍後再試或改選「不帶入」。"],
    [{ lesson: 806, from: "gone" }, null, "無法讀取上一節的資料，請稍後再試或改選「不帶入」。"],
    [{ lesson: 2, from: "other" }, null, "無法確認第 1 節的班級與分組，請重新選擇來源或改選「不帶入」。"],
    [{ lesson: 1 }, "lesson_create", "建立課堂失敗，班級名單已保存，請再試一次。"]
  ]) {
    const t = setup([{ ...LESSON1, id: "other", state: { classKey: "K9", profileId: "p9" } }]), f = createForm(t, over);
    if (broken) t.before[broken] = () => ({ ok: false, error: "SERVER" });
    await t.CM.create(f);
    assert.equal(f.error, message);
    assert.equal(t.args("lesson_teacher_live").length, 0);
    assert.equal(t.CM.launching, false); assert.equal(t.ctx.location.href, undefined);
  }
});
test("課程設定的帶入：只帶指定頁的小組作答；整堂帶入會疊在更早的資料上", async () => {
  const fan = setup([{ id: "s5", lesson: 805, state: {} }], { s5: [
    { page: "e5-fan", owner: "g1", sent: { blades: 3 }, data: { blades: 9 } }, { page: "e5-fan", owner: "g2", data: { blades: 4 } },
    { page: "e5-fan", owner: "g3", data: {} }, { page: "e5-fan", owner: "p1", sent: { blades: 7 } }, { page: "e5-x", owner: "g1", sent: { a: 1 } }] });
  await fan.CM.create(createForm(fan, { lesson: 806, from: "s5" }));
  assert.deepEqual(fan.args("lesson_create")[0].p_state.fan, { 1: { blades: 3 }, 2: { blades: 4 } });
  assert.equal(fan.asked.length, 0);

  const rs = setup([{ id: "r1", lesson: 7012, state: { rs: { 1: { old: { a: 1 }, both: { a: 1 } } } } }], { r1: [
    { page: "both", owner: "g1", sent: { a: 2 } }, { page: "r12-try", owner: "g2", data: { b: 3 } }, { page: "r12-try", owner: "p2", sent: { b: 4 } }] });
  await rs.CM.create(createForm(rs, { lesson: 7021, from: "r1" }));
  assert.deepEqual(rs.args("lesson_create")[0].p_state.rs, { 1: { old: { a: 1 }, both: { a: 2 } }, 2: { "r12-try": { b: 3 } } });
});

/* ---------- 接著上下一節 ---------- */
/* 上課中的樣子：5 號被標缺席、2 號從第 1 組換到第 2 組（baseGroups 還是開課時的） */
const LIVE1 = { id: "s1", lesson: 1, class_label: "九年 1 班", rev: 7, active: true, groups: { 1: 1, 2: 2, 3: 2, 4: 2, 6: 3, 7: 3 },
  state: { page: "1-9", pages: { "1-8": { open: true } }, classStart: 5, timer: { x: 1 }, classKey: "K1", profileId: "p1", roster: [7, 1, 2, 3, 4, 5, 6], absent: [5], baseGroups: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 1, 6: 3, 7: 3 } } };

test("接著上：班級、現在的分組、出缺席、產品都帶好，不跳視窗", async () => {
  const t = setup([LIVE1], { s1: [sent(1, "水壺"), sent(2, "書包")] });
  const out = await t.CM.nextPeriod("s1");
  assert.deepEqual(plain(out), { id: "new1", code: "9001", lesson: 2 });
  assert.equal(t.asked.length, 0);
  const a = t.args("lesson_create")[0], roles = plain(t.run("buildRoles")(LIVE1.groups, 2));
  assert.ok(a.p_state.draftId); delete a.p_state.draftId;
  assert.deepEqual(a, { p_token: "t", p_lesson: 2, p_label: "九年 1 班", p_seats: 6, p_groups: LIVE1.groups, p_reps: roles.reps, p_ai: roles.ai,
    p_state: { page: t.run("LESSONS[2].pages[0].id"), pages: {}, classKey: "K1", profileId: "p1", roster: [1, 2, 3, 4, 5, 6, 7], absent: [5],
      baseGroups: { 1: 1, 2: 2, 3: 2, 4: 2, 5: 1, 6: 3, 7: 3 }, prevSession: "s1", products: { 1: "水壺", 2: "書包" } } });
  assert.deepEqual(t.args("lesson_teacher_live"), [{ p_token: "t", p_id: "new1", p_mode: "force" }]);
});
test("接著上：新版接新版；要帶入的課從剛剛那一堂帶", async () => {
  const v2 = setup([{ ...LIVE1, lesson: 11 }], { s1: [sent(3, "水壺")] });
  assert.equal((await v2.CM.nextPeriod("s1")).lesson, 12);
  assert.deepEqual(v2.args("lesson_create")[0].p_state.products, { 3: "水壺" });
  const fan = setup([{ ...LIVE1, lesson: 805 }], { s1: [{ page: "e5-fan", owner: "g2", sent: { blades: 4 } }] });
  assert.equal((await fan.CM.nextPeriod("s1")).lesson, 806);
  assert.deepEqual(fan.args("lesson_create")[0].p_state.fan, { 2: { blades: 4 } });
});
test("接著上：先在上一節留記號再結束，原本的狀態都還在", async () => {
  const t = setup([LIVE1]);
  await t.CM.nextPeriod("s1");
  assert.deepEqual(t.names().slice(-4), ["lesson_create", "lesson_teacher_live", "lesson_teacher_update", "lesson_teacher_close"]);
  const old = t.db.get("s1");
  assert.deepEqual(old.state, { ...LIVE1.state, nextSession: { id: "new1", lesson: 2 } });
  assert.deepEqual(old.groups, LIVE1.groups);
  assert.equal(old.active, false); assert.equal(t.db.get("new1").active, true);
});
test("接著上：留記號時剛好有人改了上一節，重讀再寫，不蓋掉對方的修改", async () => {
  const t = setup([LIVE1]); let n = 0;
  t.before.lesson_teacher_update = () => { if (!n++) { const s = t.db.get("s1"); s.rev++; s.state.memo = "另一台剛改的"; } };
  await t.CM.nextPeriod("s1");
  assert.deepEqual(t.args("lesson_teacher_update").map(a => a.p_rev), [7, 8]);
  assert.equal(t.db.get("s1").state.memo, "另一台剛改的");
  assert.deepEqual(t.db.get("s1").state.nextSession, { id: "new1", lesson: 2 });
  assert.equal(t.names().at(-1), "lesson_teacher_close");
});
test("接著上：上一節已經接過了，直接回傳那一堂，不再開課", async () => {
  const marked = { ...LIVE1, state: { ...LIVE1.state, nextSession: { id: "s2", lesson: 2 } } }, s2 = { id: "s2", lesson: 2, groups: LIVE1.groups, state: {}, rev: 1, active: true };
  const t = setup([marked, s2]);
  assert.deepEqual(plain(await t.CM.nextPeriod("s1")), { id: "s2", lesson: 2, existed: true });
  assert.deepEqual(t.names(), ["lesson_teacher_poll", "lesson_teacher_poll"]);
  assert.equal(t.CM.launching, true);
});
test("接著上：接過的那一堂已經從清單移除（按錯重來），當作沒接過，重新開一堂", async () => {
  const marked = { ...LIVE1, state: { ...LIVE1.state, nextSession: { id: "s2", lesson: 2 } } };
  for (const gone of [[{ id: "s2", lesson: 2, groups: LIVE1.groups, state: { archived: true }, rev: 1, active: false }], []]) {
    const t = setup([marked, ...gone]), out = await t.CM.nextPeriod("s1");
    assert.equal(out.id, "new1"); assert.equal(out.existed, undefined);
    assert.deepEqual(t.db.get("s1").state.nextSession, { id: "new1", lesson: 2 });
  }
  // 下一節只是一時讀不到：不能當成已移除，否則會多開一堂
  const t = setup([marked]); let n = 0;
  t.before.lesson_teacher_poll = () => ++n === 2 ? { ok: false, error: "NETWORK" } : null;
  assert.match((await t.CM.nextPeriod("s1")).error, /讀不到下一節/);
  assert.equal(t.args("lesson_create").length, 0); assert.equal(t.CM.launching, false);
});
test("接著上：另一台裝置同時按而且先留了記號，收掉自己開的那一堂，改去對方那一堂", async () => {
  const t = setup([LIVE1]);
  t.before.lesson_teacher_update = a => { // 第一次寫記號前，對方已經開好並寫入
    if (t.db.has("other")) return null;
    t.db.set("other", { id: "other", lesson: 2, groups: LIVE1.groups, state: {}, rev: 1, active: true });
    const s = t.db.get("s1"); s.state = { ...s.state, nextSession: { id: "other", lesson: 2 } }; s.rev++;
    return { ok: false, error: "CONFLICT" };
  };
  t.before.lesson_teacher_archive = a => { t.db.get(a.p_id).state.archived = true; return { ok: true }; };
  assert.deepEqual(plain(await t.CM.nextPeriod("s1")), { id: "other", lesson: 2, existed: true });
  assert.equal(t.db.get("new1").state.archived, true);
  assert.deepEqual(t.db.get("s1").state.nextSession, { id: "other", lesson: 2 });
  assert.deepEqual(t.args("lesson_teacher_live").at(-1), { p_token: "t", p_id: "other", p_mode: "force" });
});
test("接著上：上一節的內容帶不過來時可以不帶入直接開", async () => {
  const t = setup([LIVE1]); let n = 0;
  t.before.lesson_teacher_poll = () => ++n === 2 ? { ok: false, error: "NETWORK" } : null; // 第 2 次是開課時讀來源
  const fail = await t.CM.nextPeriod("s1");
  assert.equal(fail.canPlain, true); assert.doesNotMatch(fail.error, /不帶入/); assert.equal(t.args("lesson_create").length, 0);
  const out = await t.CM.nextPeriod("s1", { plain: true });
  assert.equal(out.id, "new1"); assert.equal(t.args("lesson_create")[0].p_state.products, undefined);
});
test("接著上失敗：沒有下一節、不是從班級開的課、讀不到、建立失敗；上一節不會被結束，還能再按", async () => {
  const noKey = { ...LIVE1.state }; delete noKey.classKey;
  for (const [session, broken, message] of [
    [{ ...LIVE1, lesson: 2 }, null, /沒有可以接著上/], [{ ...LIVE1, lesson: 12 }, null, /沒有可以接著上/],
    [{ ...LIVE1, state: noKey }, null, /沒有可以接著上/], [{ ...LIVE1, groups: {} }, null, /沒有可以接著上/],
    [LIVE1, "lesson_teacher_poll", /讀不到這一節/], [LIVE1, "lesson_create", /^建立課堂失敗，請再試一次。$/]
  ]) {
    const t = setup([session]);
    if (broken) t.before[broken] = () => ({ ok: false, error: "NETWORK" });
    const out = await t.CM.nextPeriod("s1");
    assert.match(out.error, message); assert.equal(out.id, undefined);
    assert.equal(t.CM.launching, false);
    assert.equal(t.db.get("s1").active, true); assert.equal(t.db.get("s1").state.nextSession, undefined);
  }
});
test("接著上：連按兩次只開一堂，成功後停在準備開課；開課和儲存中也不能按", async () => {
  const t = setup([LIVE1]);
  const [a, b] = await Promise.all([t.CM.nextPeriod("s1"), t.CM.nextPeriod("s1")]);
  assert.equal(a.id, "new1"); assert.deepEqual(plain(b), { busy: true });
  assert.equal(t.CM.launching, true);
  assert.deepEqual(plain(await t.CM.nextPeriod("s1")), { busy: true });
  assert.equal(t.args("lesson_create").length, 1);
  t.CM.launching = false; t.CM.saving = true;
  assert.deepEqual(plain(await t.CM.nextPeriod("s1")), { busy: true });
});
test("接著上：重新分組後原本的組不在了，缺席的人改放到人最少的組；整組請假而沒有重新分組就留著", async () => {
  const base = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3 }, state = { ...LIVE1.state, roster: [1, 2, 3, 4, 5, 6], absent: [6], baseGroups: base };
  const moved = setup([{ ...LIVE1, state, groups: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 1 } }]);
  await moved.CM.nextPeriod("s1");
  assert.deepEqual(moved.args("lesson_create")[0].p_state.baseGroups, { 1: 1, 2: 1, 3: 2, 4: 2, 5: 1, 6: 2 });
  assert.deepEqual(moved.args("lesson_create")[0].p_state.absent, [6]);
  const away = setup([{ ...LIVE1, state, groups: { 1: 1, 2: 1, 3: 2, 4: 2 } }]);
  await away.CM.nextPeriod("s1");
  assert.deepEqual(away.args("lesson_create")[0].p_state.baseGroups, base);
  assert.deepEqual(away.args("lesson_create")[0].p_state.absent, [5, 6]);
});

/* ---------- 示範模式：用真的 js/demo.js 走一遍 ---------- */
test("示範模式：接著上之後，學生的班級網址接到新的一節，上一節不能再登入", async () => {
  const box = () => { const o = {}; return { getItem: k => k in o ? o[k] : null, setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } }; };
  const { ctx, run } = load([...FILES, "demo", "class-manager"], { location: { search: "", hostname: "localhost", href: "http://localhost/teacher.html", pathname: "/teacher.html" },
    localStorage: box(), sessionStorage: box(), addEventListener() {}, T: { token: "demo", sessions: [] } });
  const CM = run("CM"), rpc = (fn, a) => ctx.rpc(fn, a).then(plain);
  ctx.confirm = () => { throw Error("不該跳視窗"); };
  const first = await CM.start({ lesson: 1, label: "示範班", map: { 1: 1, 2: 1, 3: 2 }, fullMap: { 1: 1, 2: 1, 3: 2, 4: 2 }, roster: [1, 2, 3, 4], absent: [4], classKey: "DEMO01", profileId: "demo-class" });
  await rpc("lesson_join", { p_code: first.code, p_seat: 3, p_device: "d3" });
  await rpc("lesson_teacher_write", { p_id: first.id, p_page: "1-8", p_owner: "g2", p_value: { product: { choice: "水壺" } }, p_set_sent: true });
  // 接著上的途中另一台換了頁：真的走一次版本衝突
  const real = ctx.rpc; let bumped = false, conflicts = 0;
  ctx.rpc = async (fn, a) => {
    if (fn === "lesson_teacher_update" && !bumped) { bumped = true; await real(fn, { p_id: a.p_id, p_rev: null, p_state: { ...plain(a.p_state), nextSession: undefined, page: "1-9" } }); }
    const r = await real(fn, a); if (r.error === "CONFLICT") conflicts++; return r;
  };
  const out = plain(await CM.nextPeriod(first.id));
  assert.equal(out.lesson, 2); assert.equal(conflicts, 1); assert.notEqual(out.code, first.code);

  const old = (await rpc("lesson_teacher_poll", { p_id: first.id })).session, now = (await rpc("lesson_teacher_poll", { p_id: out.id })).session;
  assert.deepEqual(old.state.nextSession, { id: out.id, lesson: 2 }); assert.equal(old.state.page, "1-9"); assert.equal(old.active, false);
  assert.deepEqual([now.active, now.state.prevSession, now.state.products, now.state.absent], [true, first.id, { 2: "水壺" }, [4]]);
  const list = await rpc("lesson_teacher_sessions", {});
  assert.deepEqual(list.map(s => [s.id, s.active, s.classKey, s.lesson]).sort((a, b) => a[3] - b[3]), [[first.id, false, "DEMO01", 1], [out.id, true, "DEMO01", 2]]);

  assert.equal((await rpc("lesson_find", { p_key: "DEMO01" })).code, out.code);
  assert.equal((await rpc("lesson_poll", { p_code: first.code, p_device: "d3" })).error, "NO_SESSION");
  const seat = await rpc("lesson_poll", { p_code: out.code, p_device: "d3" });
  assert.deepEqual([seat.status, seat.session.validSeats], ["none", [1, 2, 3]]);
  await rpc("lesson_join", { p_code: out.code, p_seat: 3, p_device: "d3" });
  const active = await rpc("lesson_poll", { p_code: out.code, p_device: "d3" });
  assert.deepEqual([active.status, active.group, active.session.lesson], ["active", 2, 2]);
});

test("接著上：上一節不是今天上的（隔週從清單按），新的一節當作全員出席；今天上的才沿用缺席", async () => {
  const state = { ...LIVE1.state, roster: [1, 2, 3, 4, 5, 6, 7], absent: [5], baseGroups: { ...LIVE1.groups, 5: 3 } };
  for (const [created_at, absent, seats] of [["2020-01-06T02:00:00Z", [], 7], [new Date().toISOString(), [5], 6]]) {
    const t = setup([{ ...LIVE1, state, created_at }]); await t.CM.nextPeriod("s1");
    const a = t.args("lesson_create")[0];
    assert.deepEqual(a.p_state.absent, absent); assert.equal(a.p_seats, seats);
    assert.equal(a.p_groups[5], absent.length ? undefined : 3); assert.equal(a.p_state.baseGroups[5], 3);
  }
});
test("接著上：開好新的一節後斷線，會多試幾次；還是不行就照樣開好，並回傳要老師補做的提示", async () => {
  let t = setup([LIVE1]), n = 0;
  t.before.lesson_teacher_close = () => ++n < 3 ? { ok: false, error: "NETWORK" } : null; // 前兩次失敗，第三次成功
  let out = await t.CM.nextPeriod("s1");
  assert.equal(out.id, "new1"); assert.equal(out.warn, undefined); assert.equal(t.db.get("s1").active, false);
  t = setup([LIVE1]);
  t.before.lesson_teacher_close = () => ({ ok: false, error: "NETWORK" });
  out = await t.CM.nextPeriod("s1");
  assert.equal(out.id, "new1"); assert.match(out.warn, /上一節沒有結束成功/); assert.equal(t.CM.launching, true);
  t = setup([LIVE1]);
  t.before.lesson_teacher_update = () => ({ ok: false, error: "NETWORK" });
  out = await t.CM.nextPeriod("s1");
  assert.equal(out.id, "new1"); assert.match(out.warn, /投影不會自己跳/); assert.equal(t.db.get("s1").active, false);
});
