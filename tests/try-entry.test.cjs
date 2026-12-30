/* 老師頁的「備課試上」入口（js/common.js 的 TRY_ENTRY）與學生網址。
   入口是新畫面，老師還沒同意：關著的時候，老師頁每個畫面的 HTML 要和沒有這段程式時一模一樣。
   這裡只開 teacher.html；試上的兩張網頁（try.html、try-student.html）在別的測試檔。
   執行：node --test tests/try-entry.test.cjs */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openTeacher, pageParts, partsSource, read } = require("./helpers/env.cjs");

// 改寫原始碼：找不到要改的那一段就失敗，不會悄悄變成沒改到
function swap(src, from, to) {
  assert.equal(src.split(from).length, 2, "原始碼裡應該剛好有一處：" + from);
  return src.replace(from, () => to);
}
// 把入口打開（老師同意之後的樣子）。之後 TRY_ENTRY 改成 true 時，這個檔的「入口關著」「預設關著」兩項要一起改
const entryOn = (file, src) => file === "js/common.js" ? swap(src, "const TRY_ENTRY = false;", "const TRY_ENTRY = true;") : src;
// 把和試上有關的程式整段拿掉（加入口之前的樣子）
const without = (file, src) => {
  if (file === "js/common.js") return swap(src, "const TRY_ENTRY = false;", "");
  // 這兩處在 teacher.js 或從它拆出來的檔裡，各剛好一處（連同檔案一起數，搬到別的檔也不用改這裡）
  if (!pageParts("teacher").includes(file)) return src;
  for (const [from, to] of [["  if (TRY_ENTRY && !window.TRY) h += tryEntry();\n", ""], ['window.TRY ? "try-student.html" : "index.html"', '"index.html"']]) {
    swap(partsSource("teacher"), from, to);
    if (src.includes(from)) src = swap(src, from, to);
  }
  return src;
};

const CLASS = { id: "c1", label: "801", grade: 8, class_key: "KEY801", roster: [1, 2, 3, 4, 5, 6], groups: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 }, max_seat: 6 };
const SESSIONS = [
  { id: "s2", code: "2345", lesson: 802, label: "801", created_at: "2026-01-05T01:00:00.000Z", active: true, classKey: "KEY801", profileId: "c1" },
  { id: "s1", code: "1234", lesson: 1, label: "舊課", created_at: "2025-12-29T01:00:00.000Z", active: false }
];
// 登入後的班級與課堂清單
async function list({ transform, before, classes = [CLASS], sessions = SESSIONS } = {}) {
  const env = createEnv({
    page: "teacher", random: 0.5, localStorage: { "lesson-teacher-token": "token", "lesson-teacher-device": "device" }, scripts: { transform },
    before(e) {
      e.rpc.on("lesson_teacher_sessions", sessions).on("lesson_classes", classes).on("lesson_course_names", { ok: true, names: {} });
      if (before) before(e);
    }
  });
  await env.flush();
  assert.match(env.text(), /我的班級/);
  return env;
}
const entry = env => env.$$('a[href="try.html"]');

/* 老師頁的每一種畫面，回傳 { 名稱: HTML } */
async function everyScreen(transform) {
  const out = {}, local = { "lesson-teacher-device": "device" };
  const guest = createEnv({ page: "teacher", random: 0.5, localStorage: local, scripts: { transform } });
  await guest.flush();
  out["登入"] = guest.html();

  out["清單：還沒有班級"] = (await list({ transform, classes: [], sessions: [] })).html();
  const env = await list({ transform });
  out["清單"] = env.html();
  env.run("T.weakPin = true; render(true)");
  out["清單：PIN 太短"] = env.html();
  await env.click('[data-cm="open"]');
  out["開課"] = env.html();

  const wait = createEnv({
    page: "screen", localStorage: { ...local, "lesson-teacher-token": "token" }, scripts: { transform },
    before(e) { e.rpc.on("lesson_teacher_sessions", []).on("lesson_course_names", { ok: true, names: {} }); }
  });
  await wait.flush();
  out["投影：等老師開課"] = wait.html();

  const desk = createEnv({ page: "teacher", random: 0.5, localStorage: local, scripts: { transform } });
  const screen = createEnv({ page: "screen", random: 0.5, localStorage: local, scripts: { transform } });
  const draw = (e, lesson, tab, state) => {
    Object.assign(e.run("T"), {
      token: "token", sid: "test", phase: "console", tab, viewKey: null,
      session: { id: "test", lesson, code: "1234", rev: 1, seats: 3, active: true, class_label: "測試班", groups: { 1: 1, 4: 1, 7: 2 }, reps: {}, state: { focus: { off: true }, ...state } },
      priv: { notes: {} }
    });
    e.run("render(true)");
    return e.html();
  };
  for (const e of [desk, screen]) { e.loadAllCourses(); e.rpc.fallback({ ok: false, error: "NETWORK" }); }
  for (const lesson of desk.run("Object.keys(LESSONS).map(Number)")) {
    const ids = desk.run(`LESSONS[${lesson}].pages.map(p => p.id)`);
    for (const id of ids) for (const x of [{}, { open: true }, { ended: true, published: true }]) {
      const state = { page: id, pages: { [id]: x } }, name = `第 ${lesson} 節 ${id} ${JSON.stringify(x)}`;
      out["控制台 " + name] = draw(desk, lesson, "class", state);
      out["投影 " + name] = draw(screen, lesson, "class", state);
    }
    for (const tab of ["groups", "login", "data"]) for (const more of [{}, { classKey: "KEY801" }])
      out[`控制台 第 ${lesson} 節 ${tab} 分頁 ${JSON.stringify(more)}`] = draw(desk, lesson, tab, { page: ids[0], pages: {}, ...more });
  }
  return out;
}

test("入口關著：老師頁每個畫面的 HTML 都和沒有這段程式時一模一樣", async () => {
  const now = await everyScreen(), before = await everyScreen(without), names = Object.keys(before);
  assert.deepEqual(Object.keys(now), names);
  assert.ok(names.length > 300, "要真的畫過每一節每一頁，現在只有 " + names.length + " 個畫面");
  assert.ok(names.some(n => now[n].includes("https://class.test/index.html?k=KEY801")), "登入分頁有畫出學生網址");
  for (const n of names) {
    assert.ok(now[n].length > 50, n + " 沒有畫出來");
    assert.equal(now[n], before[n], n);
    assert.doesNotMatch(now[n], /備課試上|try\.html|try-student/, n);
  }
});

test("入口預設關著：程式裡是 false，班級清單看不到「備課試上」", async () => {
  const env = await list();
  assert.equal(env.run("TRY_ENTRY"), false);
  assert.equal(entry(env).length, 0);
  assert.doesNotMatch(env.text(), /備課試上/);
});

test("入口打開：班級清單多一顆「備課試上」，同一個分頁開 try.html；原本的內容一個都不少", async () => {
  const off = await list(), on = await list({ transform: entryOn });
  const [a, ...more] = entry(on);
  assert.ok(a && !more.length, "只有一顆");
  assert.equal(a.textContent, "備課試上");
  assert.equal(a.getAttribute("target"), null);
  // 程式裡排在後面，畫面上靠 order 提到「我的班級」上面（外層要是 flex 才有用）
  assert.match(a.getAttribute("style"), /(^|;)\s*order:\s*-1/);
  assert.equal(a.parentNode, on.$(".t-wrap"));
  assert.match(read("css/style.css"), /\.t-wrap\s*\{[^}]*display:\s*flex/);
  assert.equal(on.html().replace(a.outerHTML, ""), off.html(), "拿掉這一顆就和原本一樣");
  assert.equal(on.$(".t-wrap").firstElementChild.querySelector("h2").textContent, "我的班級", "大標的樣式只給第一個區塊，程式裡入口不能排在它前面");
});

test("入口打開：只在班級清單出現，登入、開課、控制台、投影都沒有", async () => {
  const guest = createEnv({ page: "teacher", scripts: { transform: entryOn } });
  await guest.flush();
  assert.match(guest.text(), /老師登入/);
  assert.equal(entry(guest).length, 0);
  const env = await list({ transform: entryOn });
  await env.click('[data-cm="open"]');
  assert.ok(env.run("!!T.form"));
  assert.equal(entry(env).length, 0);
  const room = classroom({ lesson: 1, page: "1-1" });
  for (const mode of ["console", "screen"]) {
    const t = await openTeacher({ room, mode, scripts: { transform: entryOn } });
    assert.ok(t.run("!!T.session"));
    assert.equal(entry(t).length, 0, mode);
  }
});

test("已經在試上（有 window.TRY）：入口打開也不出現", async () => {
  const env = await list({ transform: entryOn, before: e => { e.window.TRY = { role: "teacher" }; } });
  assert.equal(env.run("TRY_ENTRY"), true);
  assert.equal(entry(env).length, 0);
});

test("學生網址：正式頁連到 index.html，試上連到 try-student.html", async () => {
  const open = async (tried, state) => {
    const room = classroom({ lesson: 1, page: "1-1", state });
    const env = await openTeacher({ room, before: e => { if (tried) e.window.TRY = { role: "teacher" }; } });
    await env.click('[data-act="tab"][data-v="login"]');
    return env;
  };
  for (const [tried, file] of [[false, "index.html"], [true, "try-student.html"]]) {
    const byCode = await open(tried), byClass = await open(tried, { classKey: "KEY801" });
    assert.equal(byCode.run("studentLink()"), `https://class.test/${file}?c=1234`);
    assert.equal(byClass.run("studentLink()"), `https://class.test/${file}?k=KEY801`);
    assert.ok(byCode.html().includes(`https://class.test/${file}?c=1234`), "登入分頁寫的也是這個網址");
  }
});

test("正式網站的試上（window.TRY 加示範模式）：資料分頁不會露出還沒同意的學習紀錄新區塊", async () => {
  const data = async tried => {
    const room = classroom({ lesson: 801, page: "e1-sort" });
    const env = await openTeacher({ room, before: e => { if (tried) Object.assign(e.window, { TRY: { role: "teacher" }, DEMO: true }); } });
    await env.click('[data-act="tab"][data-v="data"]');
    return env;
  };
  const real = await data(false), tried = await data(true);
  assert.equal(tried.run('["course", "score", "compare", "history"].some(k => recOn(k))'), false);
  assert.match(tried.text(), /下課後：學習紀錄/);
  // 最下面的雲端硬碟連結狀態本來就不同（示範模式不連網路），其他區塊要一樣
  const [a, b] = [real, tried].map(e => e.$$(".t-wrap > .t-sec:not(.skw-drive)").map(x => x.outerHTML));
  assert.ok(a.length >= 3);
  assert.deepEqual(b, a);
});
