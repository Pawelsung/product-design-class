/* 示範工具的兩顆補課堂按鈕：「補齊這門課前面幾節」「加兩個班上同一節」。
   補出來的課堂要有作答可以看，但不能影響現在這一堂：已結束、日期較早、不搶班級固定網址。
   不依賴 js/demo-private.js（老師電腦才有）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
const LATER = ["js/demo.js", "js/qr-desk.js", "js/class-manager.js", "js/records.js", "js/scores.js", "js/records-data.js", "js/records-course.js", "js/records-compare.js", ...require("./helpers/env.cjs").pageParts("teacher")];

/* 本機網址的老師頁：示範模式（js/demo.js）由網頁用 document.write 載入，共用環境不會載，所以自己排進去 */
async function desk(o = {}) {
  const env = createEnv(Object.assign({
    page: "teacher", scripts: { until: "js/tools/sketch.js", extra: LATER },
    before(e) { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); }
  }, o));
  await env.tick(500);
  return env;
}
// 示範的 rpc 每次等 60 毫秒，要讓時間走才會回
async function ask(env, fn, args) {
  let out; env.run("rpc")(fn, args).then(r => { out = r; });
  await env.tick(100);
  assert.notEqual(out, undefined, fn + " 沒有回應");
  return plain(out);
}
const dbOf = env => env.storage.local.getJSON("pdc-demo-db");

/* 建一堂 lesson 的課（班級是示範班），打開它的控制台。change(state, groups) 可以改課堂狀態與分組 */
async function open(lesson, change) {
  const first = await desk(), cls = plain((await ask(first, "lesson_classes"))[0]);
  const groups = { ...cls.groups }, state = { page: first.run(`lessonInfo(${lesson}).pages[0].id`), pages: {}, classKey: cls.class_key, profileId: cls.id, roster: [...cls.roster], absent: [], baseGroups: { ...cls.groups } };
  if (change) change(state, groups);
  const made = await ask(first, "lesson_create", { p_lesson: lesson, p_label: cls.label, p_seats: Object.keys(groups).length, p_groups: groups, p_state: state });
  const env = await desk({ search: "?s=" + made.id, localStorage: first.storage.local, now: first.now() });
  env.cur = made; env.classKey = cls.class_key;
  env.old = () => dbOf(env).sessions.filter(s => s.id !== made.id);
  return env;
}
async function press(env, kind) { await env.click(`[data-demo="${kind}"]`); await env.tick(300); }
const rowsOf = (env, s) => dbOf(env).responses.filter(r => r.session_id === s.id);
// 這一節每一個要作答的頁
const pagesOf = (env, n) => plain(env.run(`LESSONS[${n}].pages.filter(answerable).map(p => ({ id: p.id, scope: p.scope || "p" }))`));

test("補齊前面幾節：能源第 3 節補上第 1、2 節，每一頁都有作答，班級資料和現在這一堂相同", async () => {
  const env = await open(803);
  await press(env, "past");
  const old = env.old();
  assert.deepEqual(old.map(s => s.lesson), [801, 802]);
  for (const s of old) {
    assert.equal(s.state.classKey, env.classKey);
    assert.equal(s.class_label, "示範班（九年 1 班）");
    assert.equal(s.state.roster.length, 28);
    assert.deepEqual(s.state.absent, []);
    assert.deepEqual(s.state.baseGroups, s.groups);
    const pages = pagesOf(env, s.lesson), rows = rowsOf(env, s);
    assert.ok(pages.length > 0);
    for (const p of pages) {
      const mine = rows.filter(r => r.page === p.id && r.sent);
      assert.equal(mine.length, p.scope === "g" ? 6 : 28, `${s.lesson} ${p.id} 要全部交了`);
      assert.ok(s.state.pages[p.id].open === false && s.state.pages[p.id].ended && s.state.pages[p.id].openedAt, p.id + " 要看得出上過而且已收件");
    }
  }
});

test("補出來的課堂已結束、時間較早，班級固定網址仍然接到現在這一堂", async () => {
  const env = await open(803), now = dbOf(env).sessions.find(s => s.id === env.cur.id);
  await press(env, "past");
  await press(env, "classes");
  const old = env.old();
  assert.equal(old.length, 4);
  for (const s of old) {
    assert.equal(s.active, false);
    assert.ok(s.created_at < now.created_at);
    const t0 = Date.parse(s.created_at), t1 = t0 + 60 * 60000;
    for (const r of rowsOf(env, s)) assert.ok(r.sent_ms > t0 && r.sent_ms < t1 && r.updated_ms >= r.sent_ms && r.updated_ms < t1, "作答時間要落在那一堂上課的時候");
  }
  const past = old.filter(s => s.state.classKey === env.classKey);
  assert.ok(past[0].created_at < past[1].created_at, "第 1 節比第 2 節早");
  assert.equal((await ask(env, "lesson_find", { p_key: env.classKey })).code, env.cur.code);
  const list = await ask(env, "lesson_teacher_sessions");
  assert.equal(list[0].id, env.cur.id, "這一班最近的一堂還是現在這一堂");
  assert.equal(list.filter(s => s.active).length, 1);
  // 現在這一堂本身沒有被動到
  assert.deepEqual(dbOf(env).sessions.find(s => s.id === env.cur.id), now);
  assert.equal(rowsOf(env, now).length, 0);
});

test("重按不會重複建立；清單裡已移除的那一節可以再補", async () => {
  const env = await open(803);
  await press(env, "past");
  assert.equal(env.location.reloads, 1, "補好要重新開控制台，課堂清單才會更新");
  await press(env, "past");
  assert.equal(env.old().length, 2);
  assert.equal(env.location.reloads, 1);
  assert.ok(env.toasts().includes("前面幾節都已經有課堂了"));
  await press(env, "classes");
  await press(env, "classes");
  assert.equal(env.old().length, 4);
  assert.ok(env.toasts().includes("這兩個班都已經有這一節的課堂了"));
  await ask(env, "lesson_teacher_archive", { p_id: env.old()[0].id });
  await press(env, "past");
  assert.deepEqual(env.old().filter(s => !s.archived && s.state.classKey === env.classKey).map(s => s.lesson).sort(), [801, 802]);
});

test("補好之後重新開控制台，畫面上會說補了幾節", async () => {
  const env = await open(803);
  await press(env, "past");
  const again = await desk({ search: "?s=" + env.cur.id, localStorage: env.storage.local, sessionStorage: env.storage.session, now: env.now() });
  await again.fire(again.window, "load");
  assert.ok(again.toasts().includes("已補上前面 2 節（都已結束）"));
  assert.equal(again.storage.session.getItem("pdc-demo-msg"), null, "訊息只顯示一次");
});

test("加兩個班：班級代號不同、各有作答和離開紀錄，其中一班有 2 人缺席", async () => {
  const env = await open(806);
  await press(env, "classes");
  const old = env.old(), away = [];
  assert.equal(old.length, 2);
  assert.deepEqual(old.map(s => s.lesson), [806, 806]);
  assert.equal(new Set([env.classKey, ...old.map(s => s.state.classKey)]).size, 3);
  assert.equal(new Set(old.map(s => s.class_label)).size, 2);
  assert.deepEqual(old.map(s => s.state.absent.length), [0, 2]);
  const s3 = old[1];
  for (const seat of s3.state.absent) {
    assert.ok(!(seat in s3.groups) && seat in s3.state.baseGroups && s3.state.roster.includes(seat), "缺席的人留在名單，不在出席分組");
    assert.ok(!rowsOf(env, s3).some(r => r.owner === "p" + seat), "缺席的人沒有作答");
  }
  for (const s of old) {
    for (const p of pagesOf(env, 806)) assert.ok(rowsOf(env, s).some(r => r.page === p.id && r.sent), p.id + " 要有作答");
    const f = await ask(env, "lesson_teacher_focus", { p_id: s.id, p_log: true }), t0 = Date.parse(s.created_at);
    assert.equal(f.class_end_ms, t0 + 45 * 60000);
    assert.ok(f.log.length >= 3);
    for (const x of f.log) assert.ok(String(x.seat) in s.groups && x.since_ms > t0 && (x.end_ms === null || x.end_ms - x.since_ms >= 5000) && x.since_ms < f.class_end_ms);
    away.push(...f.log);
  }
  assert.ok(away.some(x => x.end_ms === null), "要有一筆到下課都沒回來");
  assert.ok(away.some(x => x.free) && away.some(x => x.kind === "gemini"), "要有不算離開的紀錄");
});

test("競賽計分板 e6-race：每一組都有成績，而且沒有多出學生作答", async () => {
  const env = await open(806);
  await press(env, "classes");
  for (const s of env.old()) {
    const x = s.state.pages["e6-race"];
    assert.deepEqual(Object.keys(x.scores).map(Number), [1, 2, 3, 4, 5, 6]);
    assert.ok(x.openedAt && x.ended);
    assert.equal(rowsOf(env, s).filter(r => r.page === "e6-race").length, 0);
  }
});

test("產品設計新版只補新版的第 1 節；第一節沒有前面可以補，按鈕不能按", async () => {
  const env = await open(12);
  await press(env, "past");
  assert.deepEqual(env.old().map(s => s.lesson), [11]);
  const first = await open(801);
  assert.equal(first.$('[data-demo="past"]').disabled, true);
  assert.equal(first.$('[data-demo="classes"]').disabled, false);
});

test("獨立研究最後一節：一次補 15 節，互評頁也有作答", async () => {
  const env = await open(7082);
  await press(env, "past");
  const old = env.old();
  assert.equal(old.length, 15);
  for (const s of old) for (const p of pagesOf(env, s.lesson)) assert.ok(rowsOf(env, s).some(r => r.page === p.id && r.sent && JSON.stringify(r.sent) !== "{}"), `${s.lesson} ${p.id} 要有作答`);
  assert.ok(env.storage.local.getItem("pdc-demo-db").length < 4.5e6, "瀏覽器的儲存空間大約 5 MB，要放得下");
});

test("現在這一堂有人缺席、又重新分過組：補出來的課堂每個人都有還在的組別", async () => {
  // 28 號缺席，原本在第 6 組；第 6 組其他人上課中併到第 5 組
  const env = await open(802, (state, groups) => {
    delete groups[28]; state.absent = [28];
    for (const seat of Object.keys(groups)) if (groups[seat] === 6) groups[seat] = 5;
  });
  await press(env, "past");
  const [s] = env.old();
  assert.equal(Object.keys(s.groups).length, 28);
  assert.deepEqual([...new Set(Object.values(s.groups))].sort(), [1, 2, 3, 4, 5]);
});

test("有一節教材載不到就整批不建，並說是哪一節", async () => {
  const env = await open(803);
  env.run("CourseLoader.ensure = async n => n !== 802");
  await press(env, "past");
  assert.equal(env.old().length, 0);
  assert.equal(env.location.reloads, 0);
  assert.ok(env.toasts().some(t => t.includes("第 2 節的教材載不到")));
});
