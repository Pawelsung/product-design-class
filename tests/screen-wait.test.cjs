/* 4-5 教室電腦的投影網址不帶課堂編號（teacher.html?mode=screen）：顯示「等老師開課」，
   今天開的、還在上的課堂剛好一堂就自己進去；不只一堂就列出來讓人點。帶了課堂編號的行為不變。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openTeacher, DEFAULT_NOW, NETWORK } = require("./helpers/env.cjs");

const HOUR = 3600000;
const at = ms => new Date(DEFAULT_NOW + ms).toISOString();
const session = (id, more = {}) => Object.assign({ id, code: "1234", lesson: 801, label: "八年 3 班", created_at: at(-600000), active: true, classKey: "K", profileId: "c8" }, more);

async function openWait({ sessions = [], token = "tok", search = "?mode=screen" } = {}) {
  const env = createEnv({
    page: "screen", search,
    localStorage: token ? { "lesson-teacher-token": token } : {},
    before(e) {
      // 記下每一次換頁是用哪一種方式（replace 不留返回紀錄；assign、href 會留）
      const loc = e.location, how = e.navigatedBy = [];
      for (const k of ["replace", "assign"]) { const real = loc[k]; loc[k] = function (v) { how.push(k); return real.call(this, v); }; }
      const href = Object.getOwnPropertyDescriptor(loc, "href");
      Object.defineProperty(loc, "href", { get: href.get, set(v) { how.push("href"); href.set.call(this, v); }, configurable: true });
      e.rpc.on("lesson_course_names", { ok: true, names: {} });
      e.rpc.on("lesson_teacher_sessions", () => sessions.slice());
    }
  });
  await env.flush();
  return env;
}
const links = env => env.$$(".cv-right a").map(a => [a.textContent.replace(/\s+/g, " ").trim(), a.getAttribute("href")]);

test("還沒有人開課：畫面是「等老師開課」，不換頁、不去抓班級名單", async () => {
  const env = await openWait();
  assert.match(env.text(), /等老師開課/);
  assert.match(env.text(), /還沒有今天開的課堂。/);
  assert.match(env.text(), /老師在自己的手機或電腦開課/);
  assert.deepEqual(env.location.navigations, []);
  assert.deepEqual(env.rpc.names().filter(n => n !== "lesson_course_names"), ["lesson_teacher_sessions"]);
  assert.ok(env.$(".sc.sc-cover"), "沿用投影封面的版面");
  assert.deepEqual(links(env), [["看全部課堂", "/teacher.html"]]);
});

test("等待中老師開了課：下一次查到就自己進那一堂的投影（網址帶課堂編號與 mode=screen）", async () => {
  const sessions = [];
  const env = await openWait({ sessions });
  sessions.push(session("abc 1"));
  await env.tick(6000);
  assert.deepEqual(env.location.navigations, ["?s=abc%201&mode=screen"]);
  // 已經要換頁了，不再繼續查
  const n = env.rpc.of("lesson_teacher_sessions").length;
  await env.tick(20000);
  assert.equal(env.rpc.of("lesson_teacher_sessions").length, n);
});

test("打開時已經有一堂今天開的課在上：直接進去", async () => {
  const env = await openWait({ sessions: [session("only"), session("ended", { active: false }), session("old", { created_at: at(-48 * HOUR) })] });
  assert.deepEqual(env.location.navigations, ["?s=only&mode=screen"]);
});

test("自動進入那一堂用的是 location.replace：等待畫面不留在返回紀錄裡，按「上一頁」不會回到等待畫面又被帶進來", async () => {
  // 打開時就有一堂
  const now = await openWait({ sessions: [session("only")] });
  assert.deepEqual(now.location.navigations, ["?s=only&mode=screen"]);
  assert.deepEqual(now.navigatedBy, ["replace"]);
  // 等了一陣子老師才開課
  const sessions = [];
  const later = await openWait({ sessions });
  assert.deepEqual(later.navigatedBy, []);
  sessions.push(session("abc"));
  await later.tick(6000);
  assert.deepEqual(later.location.navigations, ["?s=abc&mode=screen"]);
  assert.deepEqual(later.navigatedBy, ["replace"]);
});

test("今天有兩堂課還在上：不自己選，列出來讓人點（新的在上面），之後也不會自己跳", async () => {
  const sessions = [session("first", { label: "八年 3 班", created_at: at(-2 * HOUR) }), session("second", { label: "九年 1 班", lesson: 1, created_at: at(-600000) })];
  const env = await openWait({ sessions });
  assert.deepEqual(env.location.navigations, []);
  assert.match(env.text(), /今天有 2 堂課還沒結束，請點右邊要投影的那一堂。/);
  const l = links(env);
  assert.deepEqual(l.map(x => x[1]), ["?s=second&mode=screen", "?s=first&mode=screen", "/teacher.html"]);
  assert.match(l[0][0], /^九年 1 班 產品設計的流程｜第 1 節 \d\d:\d\d 開的$/);
  assert.match(l[1][0], /^八年 3 班 .*第 1 節 \d\d:\d\d 開的$/);
  await env.tick(13000);
  assert.deepEqual(env.location.navigations, []);
  // 其中一堂結束了，剩一堂：自己進去
  sessions[0].active = false;
  await env.tick(6000);
  assert.deepEqual(env.location.navigations, ["?s=second&mode=screen"]);
});

test("已經結束的課、不是今天開的課都不算：繼續等", async () => {
  const env = await openWait({ sessions: [session("ended", { active: false }), session("old", { created_at: at(-48 * HOUR) })] });
  assert.deepEqual(env.location.navigations, []);
  assert.match(env.text(), /還沒有今天開的課堂。/);
  assert.equal(links(env).length, 1);
});

test("查課堂清單的間隔至少 5 秒；分頁在背景時更久", async () => {
  const env = await openWait();
  const count = () => env.rpc.of("lesson_teacher_sessions").length;
  assert.equal(count(), 1);
  await env.tick(4999);
  assert.equal(count(), 1);
  await env.tick(1001);
  assert.equal(count(), 2);
  await env.tick(6000);
  assert.equal(count(), 3);
  await env.setHidden(true);
  await env.tick(6000);            // 這一次是切到背景之前排好的
  assert.equal(count(), 4);
  await env.tick(12000);
  assert.equal(count(), 4);
  await env.tick(6000);
  assert.equal(count(), 5);
});

test("網路斷了：顯示「網路中斷，重新連線中…」並繼續試，連上後照常自動進入", async () => {
  const sessions = [];
  const env = await openWait({ sessions });
  env.rpc.once("lesson_teacher_sessions", NETWORK);
  await env.tick(6000);
  assert.equal(env.$("#netbar").hidden, false);
  assert.match(env.text(), /等老師開課/);
  sessions.push(session("abc"));
  await env.tick(6000);
  assert.deepEqual(env.location.navigations, ["?s=abc&mode=screen"]);
});

test("這台還沒登入：先出現原本的老師登入，登入後開始等", async () => {
  const sessions = [];
  const env = await openWait({ sessions, token: null });
  assert.match(env.text(), /老師登入/);
  assert.equal(env.rpc.of("lesson_teacher_sessions").length, 0);
  env.rpc.on("lesson_teacher_login", { ok: true, token: "tok-2" });
  env.type("#pin", "12345678");
  await env.click({ text: "登入" });
  assert.match(env.text(), /等老師開課/);
  assert.equal(env.rpc.last("lesson_teacher_sessions").p_token, "tok-2");
  sessions.push(session("abc"));
  await env.tick(6000);
  assert.deepEqual(env.location.navigations, ["?s=abc&mode=screen"]);
});

test("登入過期：回到老師登入，不再繼續查", async () => {
  const env = await openWait();
  env.rpc.on("lesson_teacher_sessions", { ok: false, error: "TEACHER_AUTH" });
  await env.tick(6000);
  assert.match(env.text(), /老師登入/);
  const n = env.rpc.of("lesson_teacher_sessions").length;
  await env.tick(30000);
  assert.equal(env.rpc.of("lesson_teacher_sessions").length, n);
});

test("投影網址帶了課堂編號：和以前一樣直接投影那一堂，不出現等待畫面、不查課堂清單", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", pageState: { open: true }, seats: 6 });
  const screen = await openTeacher({ room, mode: "screen" });
  await room.tick(8000);
  assert.doesNotMatch(screen.text(), /等老師開課/);
  assert.equal(screen.rpc.of("lesson_teacher_sessions").length, 0);
  assert.deepEqual(screen.location.navigations, []);
  assert.equal(screen.run("T.phase"), "screen");
});

test("控制台網址不帶課堂編號：照舊是班級與課堂清單，不是等待畫面", async () => {
  const env = createEnv({
    page: "teacher", search: "", localStorage: { "lesson-teacher-token": "tok" },
    before(e) { e.rpc.on("lesson_course_names", { ok: true, names: {} }); e.rpc.on("lesson_teacher_sessions", () => [session("abc")]); e.rpc.on("lesson_classes", () => []); }
  });
  await env.flush();
  assert.match(env.text(), /我的班級/);
  assert.doesNotMatch(env.text(), /等老師開課/);
  assert.deepEqual(env.location.navigations, []);
});
