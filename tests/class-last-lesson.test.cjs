/* 4-1 開課預設成這個班上次那門課的下一節；班級卡顯示「上次：第 N 節」。
   來源先看課堂清單（伺服器），清單裡沒有這個班才用這台電腦開課時記下的。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, DEFAULT_NOW, FakeStorage } = require("./helpers/env.cjs");

const HOUR = 3600000;
const at = ms => new Date(DEFAULT_NOW + ms).toISOString();
const klass = (id, more = {}) => Object.assign({ id, label: id === "c9" ? "九年 1 班" : "八年 3 班", grade: id === "c9" ? 9 : 8, class_no: 1, max_seat: 6,
  roster: [1, 2, 3, 4, 5, 6], groups: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 }, class_key: "KEY-" + id, rev: 1 }, more);
const session = (id, lesson, cls, more = {}) => Object.assign({ id, code: "1234", lesson, label: "某班", created_at: at(-24 * HOUR), active: false, classKey: "KEY-" + cls, profileId: cls }, more);

async function openList({ sessions = [], classes = [klass("c9")], localStorage = {} } = {}) {
  const env = createEnv({
    page: "teacher", search: "",
    localStorage: localStorage instanceof FakeStorage ? localStorage : Object.assign({ "lesson-teacher-token": "tok" }, localStorage),   // 傳另一個分頁的 storage＝同一台電腦
    before(e) {
      e.rpc.on("lesson_course_names", { ok: true, names: {} });
      e.rpc.on("lesson_teacher_sessions", () => sessions);
      e.rpc.on("lesson_classes", () => classes);
    }
  });
  await env.flush();
  return env;
}
const tile = (env, label) => env.$$(".class-tile").find(t => t.textContent.includes(label));
const picked = env => env.$$('[data-act="flesson"]').filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent);

test("班級卡：這個班上過課，多一行「上次：第 N 節」；沒上過的班不顯示", async () => {
  const env = await openList({ classes: [klass("c9"), klass("c8")], sessions: [session("s1", 1, "c9")] });
  assert.match(tile(env, "九年 1 班").textContent, /上次：第 1 節・產品設計的流程/);
  assert.doesNotMatch(tile(env, "八年 3 班").textContent, /上次/);
});

test("班級卡：同一班有好幾堂，用最近的那一堂（不管清單的順序）", async () => {
  const env = await openList({ sessions: [session("old", 11, "c9", { created_at: at(-72 * HOUR) }), session("new", 12, "c9", { created_at: at(-2 * HOUR) }), session("mid", 1, "c9", { created_at: at(-30 * HOUR) })] });
  assert.match(tile(env, "九年 1 班").textContent, /上次：第 2 節（新版）/);
});

test("開課：預設選上次那門課的下一節，並寫出是接在哪一節後面；老師改選別節就照老師的", async () => {
  const env = await openList({ sessions: [session("s1", 801, "c8")], classes: [klass("c8")] });
  await env.click({ text: "設定／開課" });
  assert.deepEqual(picked(env), [env.run("lessonInfo(802).title")]);
  assert.match(env.text(), /上次上到第 1 節，先幫你選好下一節。要換直接點別節。/);
  await env.click({ text: env.run("lessonInfo(804).title") });
  assert.deepEqual(picked(env), [env.run("lessonInfo(804).title")]);
  assert.doesNotMatch(env.text(), /先幫你選好下一節/);
  assert.equal(env.run("T.form.lesson"), 804);
});

test("開課：預設的下一節有設定要帶入上一節的內容時，帶入來源也跟著選好", async () => {
  const env = await openList({ sessions: [session("s5", 805, "c8")], classes: [klass("c8")] });
  await env.click({ text: "設定／開課" });
  assert.equal(env.run("T.form.lesson"), 806);
  assert.equal(env.run("T.form.from"), "s5");
});

test("開課：上次已經是這門課的最後一節，維持原本的預設（第 1 節），班級卡仍寫上次上到哪", async () => {
  const env = await openList({ sessions: [session("s6", 806, "c8")], classes: [klass("c8")] });
  assert.match(tile(env, "八年 3 班").textContent, /上次：第 6 節/);
  await env.click({ text: "設定／開課" });
  assert.equal(env.run("T.form.lesson"), 1);
  assert.doesNotMatch(env.text(), /先幫你選好下一節/);
});

test("開課：沒有上過課的班維持原本的預設；建立新班級也一樣", async () => {
  const env = await openList({ sessions: [session("s1", 801, "c8")], classes: [klass("c9"), klass("c8")] });
  await env.click(tile(env, "九年 1 班").querySelector('[data-cm="open"]'));
  assert.equal(env.run("T.form.lesson"), 1);
  await env.click({ text: "取消" });
  await env.click({ text: "＋ 建立新班級" });
  assert.equal(env.run("T.form.lesson"), 1);
});

test("開課：上次上的是別的年級的課，課程清單改列全部年級，看得到已經選好的那一節", async () => {
  const env = await openList({ sessions: [session("s1", 801, "c9")] });   // 九年級的班上了八年級的課
  await env.click({ text: "設定／開課" });
  assert.deepEqual(picked(env), [env.run("lessonInfo(802).title")]);
  assert.equal(env.$('[data-cm="cgrade"][data-v=""]').getAttribute("aria-pressed"), "true");
});

test("課堂清單裡沒有這個班：用這台電腦開課時記下的；清單裡有就以清單為準", async () => {
  const mem = { "lesson-class-last": { c9: { lesson: 11, id: "gone", at: at(-900 * HOUR) } } };
  const local = await openList({ localStorage: mem });
  assert.match(tile(local, "九年 1 班").textContent, /上次：第 1 節（新版）/);
  await local.click({ text: "設定／開課" });
  assert.equal(local.run("T.form.lesson"), 12);

  const both = await openList({ localStorage: mem, sessions: [session("s1", 1, "c9")] });
  assert.match(tile(both, "九年 1 班").textContent, /上次：第 1 節・/);
  assert.doesNotMatch(tile(both, "九年 1 班").textContent, /新版/);
});

test("這台電腦記下的節次已經不存在（課程下架或改了編號）：當成沒有紀錄，班級卡不寫「上次」，開課維持原本的預設", async () => {
  const mem = { "lesson-class-last": { c9: { lesson: 987654, id: "gone", at: at(-900 * HOUR) } } };
  const env = await openList({ localStorage: mem });
  assert.equal(env.run("lessonInfo(987654)") ?? null, null, "這一節真的不存在");
  assert.match(tile(env, "九年 1 班").textContent, /九年 1 班/);
  assert.doesNotMatch(tile(env, "九年 1 班").textContent, /上次/);
  assert.equal(env.run("CM.lastOf(CM.classes[0])"), null);
  await env.click({ text: "設定／開課" });
  assert.equal(env.run("T.form.lesson"), 1);
  assert.doesNotMatch(env.text(), /先幫你選好下一節/);
});

test("開課成功：把這個班上到哪一節記在這台電腦；從清單移除那一堂就跟著忘掉", async () => {
  const sessions = [];
  const env = await openList({ sessions });
  env.rpc.on("lesson_class_save", a => ({ ok: true, profile: Object.assign(klass("c9"), a.p_profile, { id: "c9", class_key: "KEY-c9", rev: 2 }) }));
  env.rpc.on("lesson_create", { ok: true, id: "new-1", code: "5678" });
  env.rpc.on("lesson_teacher_live", { ok: true });
  await env.click({ text: "設定／開課" });
  await env.click({ text: "儲存並開始上課" });
  assert.equal(env.rpc.last("lesson_create").p_lesson, 1);
  assert.deepEqual(env.location.navigations, ["?s=new-1"]);
  const saved = env.storage.local.getJSON("lesson-class-last");
  assert.equal(saved.c9.lesson, 1);
  assert.equal(saved.c9.id, "new-1");

  // 另一個分頁（同一台電腦）回到班級清單，把那一堂移除
  sessions.push(session("new-1", 1, "c9", { active: true, created_at: at(0) }));
  const back = await openList({ sessions, localStorage: env.storage.local });
  assert.equal(back.storage.local.getJSON("lesson-class-last").c9.id, "new-1");
  back.rpc.on("lesson_teacher_archive", () => { sessions.length = 0; return { ok: true }; });
  await back.click('[data-act="archive"]');
  await back.click('[data-act="archive"]');
  assert.equal(back.rpc.of("lesson_teacher_archive").length, 1);
  assert.deepEqual(back.storage.local.getJSON("lesson-class-last"), {});
  assert.doesNotMatch(tile(back, "九年 1 班").textContent, /上次/);
});

test("開課失敗：不記", async () => {
  const env = await openList();
  env.rpc.on("lesson_class_save", a => ({ ok: true, profile: Object.assign(klass("c9"), a.p_profile, { id: "c9", class_key: "KEY-c9", rev: 2 }) }));
  env.rpc.on("lesson_create", { ok: false, error: "SERVER" });
  await env.click({ text: "設定／開課" });
  await env.click({ text: "儲存並開始上課" });
  assert.equal(env.storage.local.getJSON("lesson-class-last") ?? null, null);
  assert.match(env.text(), /建立課堂失敗/);
});
