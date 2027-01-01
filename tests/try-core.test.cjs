/* 備課試上（js/try.js 加上 js/demo.js 的試上部分）：在正式網站的網址上，用假資料庫把整節課走一遍。
   最重要的三件事：不寫正式資料庫、不動到正式頁存在這台裝置的東西、結束後不留下任何試上資料。

   測試網域是 class.test，剛好代表正式網站。room 是「正式資料庫」：env.rpc 記到的就是真的連過去的呼叫。
   假資料庫每次等 60 毫秒，按鈕要用下面的 press()（一邊等一邊讓時間走），直接 await env.click() 會永遠等不到。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createEnv, classroom, pageScripts, FakeStorage, NETWORK, ROOT } = require("./helpers/env.cjs");

const DB = "pdc-try-db", DAY = 86400000;
const plain = v => JSON.parse(JSON.stringify(v));
const READ_ONLY = ["lesson_classes", "lesson_teacher_poll", "lesson_teacher_sessions"];
const REAL_CLASS = { id: "real-class", label: "八年 1 班", grade: 8, class_no: 1, max_seat: 7, roster: [1, 2, 3, 5, 6, 7], groups: { 1: 1, 2: 1, 3: 1, 5: 2, 6: 2, 7: 2 }, class_key: "REALKEY", rev: 4 };
const GONE_CLASS = { ...REAL_CLASS, id: "gone-class", label: "舊班", class_key: "GONEKEY", archived_at: "2026-01-01T00:00:00Z" };
const PRIV = {
  notes: { "e1-0": ["真的提詞甲"], "e1-prep": ["真的提詞乙"] },
  "1-5": { key: { order: ["規劃"], desc: ["x"] } }, "2-8": { backup: { 水壺: ["備用回答"] } }
};

const MY_NOTES = { "e1-prep": [{ t: "老師改過的乙", c: "" }], "memo-e1-0": [{ t: "真的便條", c: "" }] }; // 老師自己改過的提詞、便條

/* 瀏覽器的排隊鎖（navigator.locks）：同一台電腦的分頁共用一個，用 before 放進每個分頁。
   log 記每次要的鎖名；held 是現在被占住的鎖（結束後還在就是卡住了，別的分頁永遠輪不到） */
function fakeLocks() {
  const tail = new Map(), held = new Set(), log = [];
  const request = (name, fn) => {
    log.push(name);
    const job = (tail.get(name) || Promise.resolve()).then(async () => { held.add(name); try { return await fn(); } finally { held.delete(name); } });
    tail.set(name, job.catch(() => {}));
    return job;
  };
  return { held, log, before: e => { e.window.navigator.locks = { request }; } };
}

/* 一台電腦的瀏覽器：正式資料庫 room、共用的 localStorage；open() 開一個分頁 */
function computer(o = {}) {
  const room = classroom({ lesson: 801, priv: o.priv || PRIV, page: "e1-sort" });
  room.answer("p3", "e1-sort", { text: "真的學生作答" });
  room.notes = JSON.parse(JSON.stringify(MY_NOTES));
  room.handlers.lesson_classes = () => o.classes || [REAL_CLASS, GONE_CLASS];
  const ls = new FakeStorage({ "lesson-teacher-token": room.token, ...o.localStorage });
  if (o.token === null) ls.removeItem("lesson-teacher-token");
  const open = (page, search = "", more = {}) => createEnv({ page, search, localStorage: ls, now: room.now(), ...more, before(e) { room.attach(e); if (more.before) more.before(e); } });
  const pc = { room, ls, open, db: () => ls.getJSON(DB), tryKeys: () => ls.keys().filter(k => k.startsWith("pdc-try")) };
  pc.tick = ms => room.tick(ms);
  pc.press = async (env, target, ms = 700) => { const job = env.click(target); await room.tick(ms); await job; };
  // 在分頁裡呼叫 rpc（走網站自己的 rpc，也就是假資料庫）
  pc.ask = async (env, fn, args) => { let out; env.run("rpc")(fn, args).then(r => { out = r; }); await room.tick(200); return out === undefined ? undefined : JSON.parse(JSON.stringify(out)); };
  // 從班級清單開一堂課，回傳控制台分頁；desk.search 是它的網址參數
  pc.start = async (lesson = 801, more) => {
    const list = open("try.html", "", more); await room.tick(900);
    await pc.press(list, '[data-cm="open"]');
    list.run("T.form.lesson = " + lesson);
    await pc.press(list, '[data-cm="create"]', 1500);
    const search = list.location.navigations.at(-1);
    const desk = open("try.html", search, more); await room.tick(1200);
    return Object.assign(desk, { search, list });
  };
  pc.student = async (desk, seat, more) => { const s = open("try-student.html", `?c=${desk.run("T.session.code")}&seat=${seat}`, more); await room.tick(2500); return s; };
  pc.screen = async desk => { const s = open("try.html", desk.search + "&mode=screen"); await room.tick(1500); return s; };
  return pc;
}
// 直接用 fetch 連到資料庫的請求。同一個網站的檔案不算（例如 Karel 會預先下載 karel/ 底下的檔案）
const toDb = env => env.fetch.calls.map(c => c.url).filter(u => new URL(u, "https://class.test/").origin !== "https://class.test");
const names = env => [...new Set(env.rpc.names())].sort();

/* ---------- 走完一節 ---------- */
for (const [lesson, name] of [[801, "能源"], [7012, "獨立研究"], [8101, "Karel"], [1, "產品設計"]]) {
  test(`${name}：開課、全班登入、開始作答、模擬作答，控制台、投影、學生平板都看得到；正式資料庫一個字都沒寫`, async () => {
    const pc = computer(), desk = await pc.start(lesson), screen = await pc.screen(desk);
    const sent = () => pc.db().responses.filter(r => r.sent).length;
    assert.match(desk.text(), /八年 1 班（試上）/);
    await pc.press(desk, { text: "全班平板登入" });
    const kid = await pc.student(desk, 5);
    assert.equal(kid.run("S.phase"), "active");
    assert.equal(kid.run("S.seat"), 5);
    assert.match(kid.text(), /第 2 組・5 號/);
    assert.match(desk.text(), /已登入　?6 \/ 6|已登入 6 人/);

    // 一直按底部的主按鈕，走到第一個要作答、而且已經開放的頁
    for (let i = 0; i < 25 && !desk.run("answerable(curP()) && !!PS(curP().id).open"); i++) await pc.press(desk, ".nb-dock .nb-action", 1600);
    const page = desk.run("({ id: curP().id, title: curP().title, scope: curP().scope || 'p' })");
    assert.equal(desk.run("!!PS(curP().id).open"), true, "走到 " + page.id + " 還沒有開放作答");
    await pc.tick(3000);
    assert.equal(screen.run("curP().id"), page.id, "投影跟著換頁");
    assert.equal(kid.run("S.session.state.page"), page.id, "學生平板跟著換頁");

    await pc.press(desk, { text: "模擬全班作答這一頁" }, 3000);
    assert.equal(sent(), page.scope === "g" ? 2 : 6);
    assert.equal(kid.run(`!!(resp([...S.mine, ...S.grp], "${page.id}", "${page.scope === "g" ? "g2" : "p5"}") || {}).sent`), true, "學生平板拿到自己的作答");
    assert.equal(screen.run("T.responses.filter(r => r.sent).length"), sent(), "投影拿到全班的作答");

    for (const env of [desk.list, desk, screen]) {
      assert.deepEqual(names(env).filter(fn => !READ_ONLY.includes(fn)), []);
      assert.deepEqual(toDb(env), []);
      assert.ok(env.rpc.of("lesson_teacher_poll").every(a => a.p_id === "session-test"));
    }
    // 名單只在建立試上資料時抓一次，之後的分頁不再抓
    assert.equal(desk.list.rpc.of("lesson_classes").length, 1);
    for (const env of [desk, screen]) assert.deepEqual(env.rpc.names(), ["lesson_teacher_sessions", "lesson_teacher_poll"]);
    assert.deepEqual(kid.rpc.calls, []);
    assert.deepEqual(toDb(kid), []);
    // 真的那堂課原封不動
    assert.equal(pc.room.session.rev, 1);
    assert.equal(pc.room.responses.length, 1);
    assert.deepEqual(pc.room.devices, []);
  });
}

/* ---------- 不會接到真的班級 ---------- */
test("試上班級：從真名單複製座號與分組，但編號、班級代號都是新的；已移除的班級不複製", async () => {
  const two = { ...REAL_CLASS, id: "real-class-2", label: "九年 12 班", grade: 9, class_no: 12, max_seat: 30, roster: [4, 8], groups: { 4: 1, 8: 2 }, class_key: "REALKEY2" };
  const pc = computer({ classes: [REAL_CLASS, GONE_CLASS, two] }), desk = await pc.start(), classes = pc.db().classes;
  assert.equal(classes.length, 2);
  // 兩個班的編號、代號不能一樣，不然會接到同一堂課
  assert.equal(new Set(classes.map(c => c.id)).size, 2);
  assert.equal(new Set(classes.map(c => c.class_key)).size, 2);
  assert.deepEqual(classes.map(c => [c.label, c.grade, c.class_no, c.max_seat]), [["八年 1 班（試上）", 8, 1, 7], ["九年 12 班（試上）", 9, 12, 30]]);
  assert.deepEqual([classes[1].roster, classes[1].groups], [two.roster, two.groups]);
  assert.deepEqual(classes[0].roster, REAL_CLASS.roster);
  assert.deepEqual(classes[0].groups, REAL_CLASS.groups);
  assert.equal(classes[0].label, "八年 1 班（試上）");
  assert.match(classes[0].id, /^try-/);
  assert.match(classes[0].class_key, /^TRY/);
  assert.doesNotMatch(pc.ls.getItem(DB), /REALKEY|real-class|GONEKEY|session-test/);
  // 在試上裡另外建的班級也一樣
  const made = await pc.ask(desk, "lesson_class_save", { p_profile: { label: "新班", grade: 8, class_no: 2, max_seat: 2, roster: [1, 2], groups: { 1: 1, 2: 1 } } });
  assert.match(made.profile.id, /^try-/);
  assert.match(made.profile.class_key, /^TRY/);
});

test("還沒開過課時同時開著兩個班級清單，各開一堂：是同一個班，不會變成兩個", async () => {
  const pc = computer(), other = pc.open("try.html"); await pc.tick(900);
  await pc.start(801);
  await pc.press(other, '[data-cm="open"]');
  await pc.press(other, '[data-cm="create"]', 1500);
  assert.deepEqual(pc.db().classes.map(c => c.label), ["八年 1 班（試上）"]);
});

test("課堂代碼一律是 0 開頭的四位數（正式代碼從 1000 起）；學生網址是 try-student.html", async () => {
  for (const random of [0, 0.0372, 0.9999]) {
    const pc = computer(), desk = await pc.start(801, { random });
    assert.match(desk.run("T.session.code"), /^0\d{3}$/);
    assert.match(desk.run("studentLink()"), /^https:\/\/class\.test\/try-student\.html\?k=TRY/);
    const links = desk.$$(".demo-seats a").map(a => a.getAttribute("href"));
    assert.equal(links.length, 6);
    for (const href of links) assert.match(href, /^https:\/\/class\.test\/try-student\.html\?c=0\d{3}&seat=\d+$/);
  }
});

test("學生用班級固定網址（?k=）也進得了試上的課", async () => {
  const pc = computer(), desk = await pc.start();
  const kid = pc.open("try-student.html", new URL(desk.run("studentLink()")).search);
  await pc.tick(2500);
  assert.equal(kid.run("CODE"), desk.run("T.session.code"));
  assert.equal(kid.run("S.phase"), "seat");
  assert.deepEqual(kid.rpc.calls, []);
});

/* ---------- 第二道防線 ---------- */
// 網站程式（含示範模式的假資料庫）裡出現過的每一個 lesson_… 函式名稱
function databaseFunctions() {
  const files = ["js", "js/tools"].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith(".js")).map(f => path.join(ROOT, d, f)));
  return [...new Set(files.flatMap(f => fs.readFileSync(f, "utf8").match(/\blesson_[a-z0-9_]+\b/g) || []))].filter(n => n !== "lesson_private");
}
test("有人寫了直接連正式資料庫的程式：試上頁會擋下來並記一筆，別的網站不受影響", async () => {
  const pc = computer();
  for (const [page, allowed] of [["try.html", READ_ONLY], ["try-student.html", []]]) {
    const env = pc.open(page, "", { realRpc: true });
    env.fetch.on("supabase.co", { ok: true }).on("example.org", "外面的網站");
    await pc.tick(300);
    env.fetch.clear();
    const go = url => env.window.fetch(url, { method: "POST", body: "{}" }).then(r => r.text(), e => "擋下：" + e.message);
    const base = env.run("SB_URL");
    for (const fn of ["lesson_create", "lesson_save", "lesson_class_save", "lesson_teacher_update", "lesson_teacher_set_notes", "lesson_teacher_live", "lesson_poll", ...READ_ONLY]) {
      const out = await go(`${base}/rest/v1/rpc/${fn}`);
      assert.equal(out.startsWith("擋下"), !allowed.includes(fn), page + " " + fn);
    }
    // 網站裡用到的每一支資料庫函式都試一次：放行清單多放一支會寫入的，這裡會擋下來
    const all = databaseFunctions();
    assert.deepEqual(READ_ONLY.filter(fn => !all.includes(fn)), []);
    assert.ok(all.length > 25, "只掃到 " + all.length + " 支");
    const passed = [];
    for (const fn of all) if (!(await go(`${base}/rest/v1/rpc/${fn}`)).startsWith("擋下")) passed.push(fn);
    assert.deepEqual(passed.sort(), allowed);
    env.fetch.clear();
    for (const fn of allowed) await go(`${base}/rest/v1/rpc/${fn}`);
    for (const path of ["/functions/v1/sketch/upload", "/rest/v1/lesson_teacher_poll_v2", "/rest/v1/rpc/lesson_teacher_poll/../lesson_create", "/rest/v1/rpc/lesson_teacher_poll_v2"]) assert.match(await go(base + path), /^擋下/, path);
    assert.match(await env.window.fetch({ url: base + "/rest/v1/rpc/lesson_create" }).then(() => "放行", () => "擋下"), /擋下/);
    assert.equal(await go("https://example.org/a"), "外面的網站");
    assert.deepEqual(env.fetch.calls.filter(c => c.url.includes("supabase")).map(c => c.url.split("/").at(-1)), allowed.length ? ["lesson_teacher_sessions", "lesson_classes", "lesson_teacher_poll"].sort() : []);
    assert.ok(env.run("ERRLOG.list()").some(x => x.kind === "try" && x.fn === "lesson_create"));
  }
});

/* ---------- 和正式頁的儲存互不影響 ---------- */
test("走完並結束：正式頁存在這台裝置的東西一字不變，試上的東西全部清掉", async () => {
  const real = {
    "lesson-class": "REALKEY", "lesson-code": "4321", "lesson-device": "real-device", "lesson-class-last": { "real-class": { lesson: 802 } },
    "lesson-teacher-device": "real-teacher-device", "pending:4321:p3:e1-sort": { at: Date.UTC(2025, 1, 1), value: "很久以前的真草稿" }, "draft-seen": { a: 1 }
  };
  const pc = computer({ localStorage: real }), before = Object.fromEntries(pc.ls.keys().map(k => [k, pc.ls.getItem(k)]));
  const same = when => { for (const [k, v] of Object.entries(before)) assert.equal(pc.ls.getItem(k), v, when + "：" + k); };
  const desk = await pc.start(), kid = await pc.student(desk, 2);
  await pc.press(desk, { text: "全班平板登入" });
  assert.equal(kid.run("S.phase"), "active");
  assert.ok(pc.tryKeys().length > 2);
  same("走完");
  await pc.press(desk, { text: "結束試上" }, 3000);
  assert.match(desk.dialogs.at(-1).message, /結束試上/);
  assert.equal(desk.location.navigations.at(-1), "teacher.html");
  await pc.tick(6000);
  same("結束後");
  assert.deepEqual(pc.tryKeys(), []);
  assert.deepEqual(pc.ls.keys().sort(), Object.keys(before).sort());
});

test("結束試上會先問一次：按取消就什麼都不清", async () => {
  const pc = computer(), desk = await pc.start();
  desk.confirmAnswer = false;
  for (const text of ["結束試上", "清空，重新開始"]) await pc.press(desk, { text });
  assert.equal(pc.db().sessions.length, 1);
  assert.deepEqual(desk.location.navigations, []);
  await pc.tick(2000);
  assert.equal(desk.run("T.net"), true, "還能繼續用");
});

test("教室公用電腦（登入存在 sessionStorage）：在試上按登出是結束試上，真的登入還在", async () => {
  const pc = computer({ token: null }), session = new FakeStorage({ "lesson-teacher-token": pc.room.token });
  const list = pc.open("try.html", "", { sessionStorage: session }); await pc.tick(900);
  assert.match(list.text(), /八年 1 班（試上）/);
  await pc.press(list, { text: "登出" }, 1000);
  assert.equal(list.location.navigations.at(-1), "teacher.html");
  assert.equal(session.getJSON("lesson-teacher-token"), pc.room.token);
  assert.equal(pc.ls.getItem("lesson-teacher-token"), null, "也不會多存一份到 localStorage");
  assert.deepEqual(pc.tryKeys(), []);
});

/* ---------- 入場 ---------- */
const FOUR = ["", "?mode=screen", "?s=abc", "?s=abc&mode=screen"];
for (const [why, o, prepare] of [["沒有登入", { token: null }], ["登入過期", {}, pc => { pc.room.token = "換過了"; }]]) {
  test(`${why}：四種網址都看得到「請先在老師頁登入」，過 3 秒還在，也沒有生出試上資料`, async () => {
    const pc = computer(o); if (prepare) prepare(pc);
    for (const search of FOUR) {
      const env = pc.open("try.html", search); await pc.tick(3000);
      assert.match(env.text("#try-cover"), /請先在老師頁登入/, search);
      assert.equal(env.$("#try-cover a").getAttribute("href"), "teacher.html");
      assert.equal(env.$("#try-cover").parentNode, env.document.body, "不能放在會被重畫蓋掉的 #app 裡");
      assert.deepEqual(names(env), why === "沒有登入" ? [] : ["lesson_teacher_sessions"]);
    }
    assert.equal(pc.db(), null);
  });
}

test("斷線：說連不上、正在重試，網路好了自己進去", async () => {
  const pc = computer(), env = pc.open("try.html", "", { before: e => e.rpc.once("lesson_teacher_sessions", NETWORK, NETWORK) });
  await pc.tick(500);
  assert.match(env.text("#try-cover"), /連不上/);
  await pc.tick(12000);
  assert.equal(env.$("#try-cover"), null);
  assert.match(env.text(), /八年 1 班（試上）/);
});

test("沒有班級、班級名單讀不到：用 28 人的試上班，照樣能開課", async () => {
  for (const reply of [[], NETWORK]) {
    const pc = computer(); pc.room.handlers.lesson_classes = () => reply;
    const env = pc.open("try.html"); await pc.tick(2500);
    assert.match(env.text(), /試上班（九年 1 班）/);
    assert.equal(env.toasts().some(t => /讀不到班級名單/.test(t)), reply === NETWORK);
    await pc.press(env, '[data-cm="open"]');
    await pc.press(env, '[data-cm="create"]', 1500);
    assert.equal(pc.db().sessions.length, 1);
    assert.equal(pc.db().classes[0].roster.length, 28);
    assert.doesNotMatch(pc.ls.getItem(DB), /demo-class|DEMO01/);
  }
});

/* ---------- 老師限定資料（提詞、答案） ---------- */
test("提詞是真的那一份；只開課、換頁時只放在記憶體，這台電腦的儲存空間找不到提詞、答案、真的學生作答", async () => {
  const pc = computer(), desk = await pc.start();
  assert.match(desk.text(), /真的提詞甲/);
  assert.deepEqual(desk.rpc.of("lesson_teacher_poll"), [{ p_token: pc.room.token, p_id: "session-test", p_with_private: true }]);
  await pc.press(desk, ".nb-dock .nb-action", 1500);
  assert.match(desk.text(), /老師改過的乙/);
  const all = pc.ls.keys().map(k => pc.ls.getItem(k)).join("\n") + desk.storage.session.keys().map(k => desk.storage.session.getItem(k)).join("\n");
  assert.doesNotMatch(all, /真的提詞|老師改過的乙|真的便條|備用回答|真的學生作答/);
  assert.equal(desk.run("JSON.stringify(TRY)").includes(pc.room.token), false, "登入憑證不放到 window");
});

test("老師限定資料讀取失敗：畫面先能用、寫正在讀取，10 秒後再試就有", async () => {
  const pc = computer(), first = await pc.start();
  const desk = pc.open("try.html", first.search, { before: e => e.rpc.once("lesson_teacher_poll", NETWORK) });
  await pc.tick(1500);
  assert.match(desk.text(), /正在讀取提詞/);
  await pc.press(desk, { text: "全班平板登入" });
  assert.equal(pc.db().devices.length, 6);
  await pc.tick(11000);
  assert.match(desk.text(), /真的提詞甲/);
});

test("進去之後老師登入才過期：說明原因，不會一直停在讀取中，也不會一直去問正式資料庫", async () => {
  const pc = computer(), first = await pc.start();
  const desk = pc.open("try.html", first.search, { before: e => e.rpc.once("lesson_teacher_poll", { ok: false, error: "TEACHER_AUTH" }) });
  await pc.tick(1500);
  assert.ok(desk.toasts().some(t => /老師登入過期了，試上看不到提詞/.test(t)));
  await pc.tick(25000);
  assert.doesNotMatch(desk.text(), /正在讀取提詞/);
  assert.match(desk.text(), /這一頁沒有提詞/);
  assert.equal(desk.rpc.of("lesson_teacher_poll").length, 1);
});

test("最近那一堂已經不在了就讀下一堂；一堂課都沒有開過：只提示一次，不會一直停在讀取中", async () => {
  const pc = computer(), at = pc.room.handlers.lesson_teacher_sessions;
  pc.room.handlers.lesson_teacher_sessions = a => [...at(a), { id: "newer", lesson: 1, created_at: "2026-01-05T09:00:00.000Z" }];
  const desk = await pc.start();
  assert.deepEqual(desk.rpc.of("lesson_teacher_poll").map(a => a.p_id), ["newer", "session-test"]);
  assert.match(desk.text(), /真的提詞甲/);

  const empty = computer(); empty.room.handlers.lesson_teacher_sessions = () => [];
  const list = empty.open("try.html"); await empty.tick(700);
  assert.ok(list.toasts().some(t => /還沒有開過課，試上看不到提詞/.test(t)));
  const again = await empty.start();
  assert.ok(!again.toasts().some(t => /還沒有開過課/.test(t)));
  assert.match(again.text(), /這一頁沒有提詞/);
});

test("試上改提詞：不存回正式資料；別頁原有的自訂提詞與便條還在，重新整理後也看得到改過的", async () => {
  const pc = computer(), desk = await pc.start(), key = "e1-0";
  await pc.press(desk, '[data-act="noteedit"]');
  await desk.type("#note-0", "試上改的甲");
  await pc.press(desk, '[data-act="notesave"]');
  assert.match(desk.text(), /試上改的甲/);
  assert.equal(JSON.stringify(desk.run("T.priv.my_notes")["e1-prep"]), JSON.stringify(MY_NOTES["e1-prep"]));
  assert.equal(JSON.stringify(desk.run("T.priv.my_notes")["memo-" + key]), JSON.stringify(MY_NOTES["memo-" + key]));
  await pc.tick(2500);
  assert.ok(desk.toasts().some(t => /試上改的提詞和便條不會留下/.test(t)));
  assert.deepEqual(names(desk), ["lesson_teacher_poll", "lesson_teacher_sessions"]);
  assert.deepEqual(pc.room.notes, MY_NOTES);
  const again = pc.open("try.html", desk.search); await pc.tick(1500);
  assert.match(again.text(), /試上改的甲/);
  // 還原：回到真的那一份
  const r = await pc.ask(again, "lesson_teacher_set_notes", { p_page: "e1-prep", p_lines: null });
  assert.equal("e1-prep" in r.notes, false, "試上刪掉的，不會又露出原本的");
  assert.deepEqual(r.notes["memo-" + key], MY_NOTES["memo-" + key]);
  const third = pc.open("try.html", desk.search); await pc.tick(1500);
  assert.equal("e1-prep" in third.run("T.priv.my_notes"), false);
  // 便條也一樣：重新開的投影拿到試上改過的
  await pc.ask(third, "lesson_teacher_set_notes", { p_page: "memo-" + key, p_lines: [{ t: "試上便條", c: "" }] });
  const screen = await pc.screen(desk);
  assert.deepEqual(plain(screen.run("T.priv.my_notes")["memo-" + key]), [{ t: "試上便條", c: "" }]);
  assert.deepEqual(pc.room.notes, MY_NOTES);
});

test("模擬作答用真的答案；拿不到老師限定資料時，用公開的階段順序", async () => {
  for (const [priv, order] of [[{ "1-5": { key: { order: ["甲", "乙"], desc: ["a", "b", "c", "d"] } } }, ["甲", "乙"]], [{}, null]]) {
    const pc = computer({ priv }), desk = await pc.start(1);
    const jobs = desk.run(`patchState(s => { s.page = "1-5"; s.pages["1-5"] = { open: true }; })`); await pc.tick(1500); await jobs;
    await pc.press(desk, { text: "模擬全班作答這一頁" }, 1500);
    const rows = pc.db().responses.filter(r => r.page === "1-5");
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0].data.order, order || [...desk.run("STAGES")]);
  }
});

test("1-7 模擬作答用這個版本自己的答案（新版是 v2- 開頭那份）；答案會寫進試上資料，結束試上就清掉", async () => {
  const answers = to => ({ answers: Array.from({ length: 6 }, () => ({ v: "放錯", to })) });
  for (const [lesson, mine, other] of [[1, "舊版答案", "新版答案"], [11, "新版答案", "舊版答案"]]) {
    // 每一格 7 成照答案填，固定亂數才一定用得到
    const pc = computer({ priv: { "1-7": answers("舊版答案"), "v2-1-7": answers("新版答案") } }), desk = await pc.start(lesson, { random: 0.5 });
    const job = desk.run(`patchState(s => { s.page = "1-7"; s.pages["1-7"] = { open: true }; })`); await pc.tick(1500); await job;
    assert.doesNotMatch(pc.ls.getItem(DB), /版答案/, "還沒模擬就不該有答案");
    await pc.press(desk, { text: "模擬全班作答這一頁" }, 1500);
    assert.match(pc.ls.getItem(DB), new RegExp(mine), "第 " + lesson + " 節");
    assert.doesNotMatch(pc.ls.getItem(DB), new RegExp(other), "第 " + lesson + " 節");
    assert.match(desk.text("#d-demo"), /用完請按「結束試上」/);
    await pc.press(desk, { text: "結束試上" }, 1000);
    assert.deepEqual(pc.tryKeys(), []);
  }
});

test("學生自己送出 1-5 搶答：學生平板拿不到老師的答案，用公開的階段順序判斷對錯", async () => {
  const pc = computer({ priv: {} }), desk = await pc.start(1);
  const job = desk.run(`patchState(s => { s.page = "1-5"; s.pages["1-5"] = { open: true }; })`); await pc.tick(1500); await job;
  const s = pc.db().sessions[0], seat = +s.reps["1-5"][1], kid = await pc.student(desk, seat);
  const order = [...kid.run("STAGES")], desc = [...kid.run("DESC_ORDER")];
  const send = (o, d) => pc.ask(kid, "lesson_sort_submit", { p_code: s.code, p_device: kid.run(`LS.get("lesson-device")`), p_order: o, p_desc: d });
  const wrong = await send(order.slice().reverse(), desc);
  assert.deepEqual([wrong.ok, wrong.orderOk, wrong.descOk, wrong.left], [true, false, true, 1]);
  const right = await send(order, desc);
  assert.deepEqual([right.ok, right.orderOk, right.descOk], [true, true, true]);
  assert.deepEqual(kid.rpc.calls, []);
});

/* ---------- 擋下的按鈕與例外 ---------- */
test("改 PIN、登出裝置、雲端硬碟、桌卡、Gemini 連結：只出提示，什麼都沒改", async () => {
  const pc = computer(), desk = await pc.start(), list = pc.open("try.html"); await pc.tick(900);
  const said = async (env, sel, attrs) => {
    const el = env.document.createElement("button"); Object.assign(el.dataset, attrs);
    env.document.body.appendChild(el);
    const before = pc.ls.getItem(DB), n = env.toasts().length;
    await pc.press(env, el, 300);
    el.remove();
    assert.equal(pc.ls.getItem(DB), before, sel);
    assert.equal(env.toasts().length, n + 1, sel + " 要有提示");
    return env.toasts().at(-1);
  };
  assert.match(await said(desk, "setpin", { act: "setpin" }), /試上不能改 PIN/);
  assert.match(await said(desk, "tokrevoke", { act: "tokrevoke", me: "1" }), /不能登出其他裝置/);
  assert.match(await said(desk, "skdrive", { act: "skdrive", v: "connect" }), /雲端硬碟/);
  assert.match(await said(desk, "classqr", { act: "classqr" }), /沒有桌卡/);
  assert.match(await said(desk, "savegemini", { act: "savegemini" }), /Gemini/);
  assert.match(await said(list, "qr", { cm: "qr" }), /沒有桌卡/);
  assert.equal(list.$("#qr-dialog"), null);
  await pc.press(list, '[data-cm="open"]');
  assert.match(await said(list, "saveqr", { cm: "saveqr" }), /儲存班級名單與分組/);
  assert.equal(pc.ls.getItem("lesson-gemini-url"), null);
  assert.equal(desk.run("T.phase"), "console", "沒有被登出");
  // 就算繞過按鈕，假資料庫也不會說 PIN 改好了
  assert.equal((await pc.ask(desk, "lesson_teacher_set_pin", { p_new: "12345678" })).ok, false);
  await pc.press(desk, '[data-act="tab"][data-v="login"]');
  // 老師登入裝置：打開才會去讀清單
  const box = desk.$("#d-devices"); box.open = true;
  const job = desk.fire(box, "toggle"); await pc.tick(500); await job;
  assert.match(desk.text("#d-devices"), /老師登入裝置（0）/);
  assert.doesNotMatch(desk.text(), /讀不到清單/);
  assert.equal(desk.run("T.tokensErr"), false);
});

test("離開提醒預設關閉；這時按「模擬 3 人離開」會說要先打開，打開之後才模擬", async () => {
  const pc = computer(), desk = await pc.start();
  assert.equal(desk.run("focusConf(st()).off"), true);
  await pc.press(desk, { text: "全班平板登入" });
  await pc.press(desk, { text: "模擬 3 人離開" });
  assert.match(desk.toasts().at(-1), /先在「離開提醒」打開/);
  assert.equal(pc.db().focus, undefined);
  await pc.press(desk, '[data-act="focusoff"][data-v="0"]', 1500);
  await pc.press(desk, { text: "模擬 3 人離開" });
  assert.ok(pc.db().focus.length > 0);
});

test("瀏覽器空間滿了：不會壞掉，提示一次；清出空間後照常用", async () => {
  const pc = computer(), desk = await pc.start();
  pc.ls.full = true;
  for (let i = 0; i < 2; i++) await pc.press(desk, { text: "全班平板登入" });
  assert.equal(desk.toasts().filter(t => /空間滿了/.test(t)).length, 1);
  assert.ok(!desk.toasts().some(t => /object|undefined/.test(t)));
  assert.equal(pc.db().devices.length, 0);
  assert.equal((await pc.ask(desk, "lesson_create", { p_lesson: 801, p_groups: { 1: 1 } })).error, "SERVER");
  pc.ls.full = false;
  await pc.press(desk, { text: "全班平板登入" });
  assert.equal(pc.db().devices.length, 6);
});

test("瀏覽器空間滿了時按「補齊這門課前面幾節」：不會說補好了，也不重新整理", async () => {
  const pc = computer(), desk = await pc.start(803);
  pc.ls.full = true;
  await pc.press(desk, '[data-demo="past"]', 2000);
  assert.equal(desk.location.reloads, 0);
  assert.equal(desk.storage.session.getItem("pdc-demo-msg"), null);
  assert.deepEqual(desk.toasts().filter(t => /object|undefined|已補上/.test(t)), []);
  assert.ok(desk.toasts().some(t => /空間滿了/.test(t)));
  assert.equal(pc.db().sessions.length, 1);
});

test("補齊前面幾節：在試上也能用，補出來的課堂在試上的清單裡，正式資料庫沒有", async () => {
  const pc = computer(), desk = await pc.start(803);
  await pc.press(desk, '[data-demo="past"]', 2000);
  assert.equal(desk.location.reloads, 1);
  assert.deepEqual(pc.db().sessions.map(s => s.lesson).sort(), [801, 802, 803]);
  assert.ok(pc.db().sessions.every(s => /^0\d{3}$/.test(s.code)));
  assert.ok(names(desk).every(fn => READ_ONLY.includes(fn)));
});

/* ---------- 結束之後 ---------- */
test("結束後，還開著的投影、控制台、學生分頁都不會把試上資料生回來（沒收到 storage 事件也一樣），並說明已經結束", async () => {
  const pc = computer(), desk = await pc.start(), screen = await pc.screen(desk), other = pc.open("try.html", desk.search), kid = await pc.student(desk, 2), list = pc.open("try.html");
  await pc.tick(1500);
  await pc.press(desk, { text: "結束試上" }, 1000);
  await pc.tick(6000);
  assert.equal(pc.db(), null);
  assert.deepEqual(pc.tryKeys(), []);
  for (const env of [screen, other, kid]) assert.match(env.text("#try-cover"), /試上已經結束或重新開始/);
  // 停住的分頁就算還有程式要記東西，也不會再寫出試上的鍵
  for (const env of [desk, screen, other, kid]) env.run(`LS.set("x", 1)`);
  assert.deepEqual(pc.tryKeys(), []);
  // 班級清單不會自己輪詢：按了按鈕才發現，一樣不會生回來
  const job = pc.press(list, '[data-cm="new"]'); await pc.tick(1000); await job;
  assert.equal(await pc.ask(list, "lesson_course_names", {}), undefined, "停住之後不再回應");
  assert.equal(pc.db(), null);
  assert.match(list.text("#try-cover"), /試上已經結束/);
});

test("結束後重新整理殘留的學生分頁、投影、控制台：不會又寫出一份試上資料；再進試上照樣抓真名單", async () => {
  const pc = computer(), desk = await pc.start(), c = desk.run("T.session.code");
  await pc.press(desk, { text: "結束試上" }, 1000);
  pc.open("try-student.html", `?c=${c}&seat=2`); await pc.tick(6000);
  assert.equal(pc.db(), null, "學生");
  assert.deepEqual(pc.tryKeys(), []);
  for (const search of [desk.search + "&mode=screen", "?mode=screen", desk.search]) {
    pc.open("try.html", search); await pc.tick(6000);
    assert.equal(pc.db(), null, search);
  }
  const list = pc.open("try.html"); await pc.tick(900);
  assert.match(list.text(), /八年 1 班（試上）/);
});

test("好幾個分頁共用試上資料：每次讀寫都用同一把鎖排隊；結束時也排，結束後沒有人占著鎖", async () => {
  const pc = computer(), locks = fakeLocks(), desk = await pc.start(801, locks);
  const second = pc.open("try.html", desk.search, locks), kid = await pc.student(desk, 2, locks);
  await pc.press(desk, { text: "全班平板登入" });
  assert.equal(pc.db().devices.length, 6);
  assert.equal(kid.run("S.phase"), "active");
  assert.ok(locks.log.length > 10);
  // 別的分頁正在讀寫時按結束：要排在後面，不能直接清
  let release; const n = locks.log.length;
  desk.window.navigator.locks.request(DB, () => new Promise(done => { release = done; }));
  const job = desk.click({ text: "結束試上" }); await pc.tick(50);
  assert.ok(pc.db(), "還輪不到就不能清");
  release(); await pc.tick(1000); await job;
  assert.ok(locks.log.length > n + 1);
  assert.equal(pc.db(), null);
  assert.equal(desk.location.navigations.at(-1), "teacher.html");
  await pc.tick(6000);
  for (const env of [second, kid]) assert.match(env.text("#try-cover"), /試上已經結束/);
  assert.deepEqual([...new Set(locks.log)], [DB]);
  assert.deepEqual([...locks.held], [], "停住的分頁不能占著鎖，不然別的分頁會一起卡住");
  assert.equal(pc.db(), null);
  const again = pc.open("try.html", "", locks); await pc.tick(900);
  assert.match(again.text(), /八年 1 班（試上）/);
});

test("按到一半才發現試上已經結束：畫面停在送出中，但「再開一次試上」還是按得到", async () => {
  const pc = computer(), desk = await pc.start(), other = pc.open("try.html", desk.search); await pc.tick(1500);
  pc.ls.removeItem(DB); // 別的分頁剛清掉，這個分頁還不知道
  other.run("void patchState(s => { s.page = 'e1-prep'; })"); await pc.tick(400); // 不等它做完：停住之後永遠不會完成
  assert.match(other.text("#try-cover"), /試上已經結束/);
  assert.equal(other.document.body.classList.contains("busy"), true, "停住之後不會有人把 busy 拿掉");
  assert.match(other.$("#try-cover a").getAttribute("style"), /pointer-events:\s*auto/);
});

test("結束後按瀏覽器的「上一頁」：還原的分頁蓋著說明，不會看起來還能用", async () => {
  for (const text of ["結束試上", "清空，重新開始"]) {
    const pc = computer(), desk = await pc.start();
    await pc.press(desk, { text }, 1000);
    await desk.fire(desk.window, "pageshow", { persisted: true });
    assert.match(desk.text("#try-cover"), /試上已經結束或重新開始/, text);
    assert.equal(desk.$("#try-cover a").getAttribute("href"), "try.html");
    // 之前離開的班級清單沒有收到 storage 事件，還原時自己發現
    assert.equal(desk.list.$("#try-cover"), null);
    await desk.list.fire(desk.list.window, "pageshow", { persisted: false });
    assert.equal(desk.list.$("#try-cover"), null);
    await desk.list.fire(desk.list.window, "pageshow", { persisted: true });
    assert.match(desk.list.text("#try-cover"), /試上已經結束/, text);
    assert.equal(pc.db(), null);
  }
});

test("收到 storage 事件：馬上說試上已經結束；別的鍵、別的改動不影響", async () => {
  const pc = computer(), desk = await pc.start(), kid = await pc.student(desk, 2);
  for (const env of [desk, kid]) {
    await env.fire(env.window, "storage", { key: "lesson-class", newValue: null });
    await env.fire(env.window, "storage", { key: DB, newValue: "{}" });
    assert.equal(env.$("#try-cover"), null);
    await env.fire(env.window, "storage", { key: DB, newValue: null });
    assert.match(env.text("#try-cover"), /試上已經結束/);
  }
});

test("清空，重新開始：清掉課堂，重新抓一次班級名單", async () => {
  const pc = computer(), desk = await pc.start();
  await pc.press(desk, { text: "清空，重新開始" }, 1000);
  assert.equal(desk.location.navigations.at(-1), "/try.html");
  assert.deepEqual(pc.tryKeys(), []);
  pc.room.handlers.lesson_classes = () => [{ ...REAL_CLASS, label: "八年 9 班" }];
  const list = pc.open("try.html"); await pc.tick(900);
  assert.match(list.text(), /八年 9 班（試上）/);
  assert.deepEqual(await pc.ask(list, "lesson_teacher_sessions", {}), []);
});

test("超過 7 天沒用：下次進來先清掉，上一輪交的圖也清；7 天以內留著接著用", async () => {
  for (const [days, left] of [[6, 1], [8, 0]]) {
    const data = { "pdc-sketch-demo": { f: new Map([["idx|a|p1", 1]]) }, "pdc-sketch": { drafts: new Map() } };
    const pc = computer(); await pc.start();
    const list = pc.open("try.html", "", { now: pc.room.now() + days * DAY, before: e => { e.window.indexedDB = fakeIndexedDB(data); } });
    await list.tick(900);
    assert.equal((pc.db() || { sessions: [] }).sessions.length, left, days + " 天");
    assert.equal(data["pdc-sketch-demo"].f.size, left, days + " 天，圖");
    assert.match(list.text(), /八年 1 班（試上）/);
  }
});

test("7 天從最後一次用起算：老師頁、學生分頁、本機開發打開都算有用", async () => {
  const local = { before: e => { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); } };
  for (const [page, more] of [["try.html"], ["try-student.html"], ["try.html", local]]) {
    const pc = computer(); await pc.start();
    const mid = pc.open(page, "", { ...more, now: pc.room.now() + 5 * DAY }); await mid.tick(900);
    const list = pc.open("try.html", "", { now: pc.room.now() + 5 * DAY }); // 上面那次之後又過 5 天，前後共 10 天
    await list.tick(900);
    assert.equal(pc.db().sessions.length, 1, page + (more ? "（本機）" : ""));
  }
});

/* 簡單的 IndexedDB：{ 資料庫: { 物件倉: Map } }。只有 js/try.js 用到的那幾個動作 */
function fakeIndexedDB(data) {
  const later = fn => setImmediate(fn);
  return {
    deleteDatabase() { throw new Error("不能刪整個資料庫：別的分頁開著時會卡住"); },
    open(name) {
      const q = {}, fresh = !data[name], stores = data[name] = data[name] || {};
      q.result = {
        createObjectStore(s) { stores[s] = new Map(); }, close() {},
        transaction(s) {
          const t = {}; let waiting = 0;
          const done = () => later(() => { if (!waiting) t.oncomplete(); });
          t.objectStore = () => ({
            clear: () => stores[s].clear(), delete: k => stores[s].delete(k),
            getAllKeys() { const r = { result: [...stores[s].keys()] }; waiting++; later(() => { r.onsuccess(); waiting--; done(); }); return r; }
          });
          done(); return t;
        }
      };
      later(() => { if (fresh) q.onupgradeneeded(); q.onsuccess(); });
      return q;
    }
  };
}
test("結束試上：試上交的圖清空；畫板草稿只刪試上那幾堂的，正式學生頁的草稿留著", async () => {
  const data = { "pdc-sketch-demo": { f: new Map([["img|a|p1|1|full", 1], ["idx|a|p1", 2]]) }, "pdc-sketch": { drafts: new Map() } };
  const pc = computer(), idb = { before: e => { e.window.indexedDB = fakeIndexedDB(data); } }, desk = await pc.start(801, idb);
  const s = pc.db().sessions[0], keyOf = desk.run("SKT.draftArgs"), page = { id: "e1-sort", scope: "p" };
  const key = (code, id) => { const a = keyOf({ code, sessionId: id, page, seat: 2, group: 1 }); return ["sk", a.session, a.owner, a.page, a.part, a.activity].map(encodeURIComponent).join("|"); };
  const mine = key(s.code, s.state.draftId), real = key("4321", "real-draft"), odd = "不認得的鍵";
  for (const k of [mine, real, odd]) data["pdc-sketch"].drafts.set(k, {});
  await pc.press(desk, { text: "結束試上" }, 1000);
  assert.equal(desk.location.navigations.at(-1), "teacher.html");
  assert.equal(data["pdc-sketch-demo"].f.size, 0);
  assert.deepEqual([...data["pdc-sketch"].drafts.keys()], [real, odd]);
});

test("畫板的資料庫打不開、或一直沒回應：不擋老師離開，3 秒內回到老師頁", async () => {
  const broken = { 打不開: () => { const q = {}; setImmediate(() => q.onerror()); return q; }, 沒回應: () => ({}) };
  for (const [why, open] of Object.entries(broken)) {
    const pc = computer(), desk = await pc.start(801, { before: e => { e.window.indexedDB = { open }; } });
    desk.run("void TRY.end()"); await pc.tick(3000); // 不等它做完：改壞時會永遠等不到
    assert.equal(desk.location.navigations.at(-1), "teacher.html", why);
    assert.deepEqual(pc.tryKeys(), []);
  }
});

test("從沒用過畫板的瀏覽器：結束試上後物件倉有建好，正式學生頁之後存草稿不會失敗", async () => {
  const data = {}, pc = computer(), desk = await pc.start(801, { before: e => { e.window.indexedDB = fakeIndexedDB(data); } });
  await pc.press(desk, { text: "結束試上" }, 1000);
  assert.ok(data["pdc-sketch"].drafts instanceof Map);
  assert.ok(data["pdc-sketch-demo"].f instanceof Map);
});

test("每個試上畫面都標「試上中」", async () => {
  const pc = computer(), desk = await pc.start(), screen = await pc.screen(desk), kid = await pc.student(desk, 2);
  for (const env of [desk.list, desk, screen, kid]) {
    await env.fire(env.window, "load");
    assert.equal(env.text(".demo-badge"), "試上中・不接學生、不留紀錄");
  }
});

test("本機開發：不用登入就能試上，也不連正式資料庫", async () => {
  const pc = computer({ token: null });
  const local = { before: e => { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); } };
  const desk = await pc.start(801, local);
  assert.match(desk.text(), /試上班（九年 1 班）/);
  assert.match(desk.text(), /這一頁沒有提詞/, "沒有 demo-private.js 時不會一直停在讀取中");
  assert.deepEqual(desk.rpc.calls, []);
  assert.equal(pc.ls.getItem("pdc-demo-db"), null, "和本機示範的資料分開");
});

/* ---------- 本機示範（沒有 window.TRY） ---------- */
test("本機示範模式不受試上影響：沒有「結束試上」、離開提醒照開、刪提詞就是刪掉、標記和按鈕的字都是原本的", async () => {
  const ls = new FakeStorage(), all = pageScripts("teacher.html"), at = all.indexOf("js/tools/sketch.js");
  // 示範程式由網頁用 document.write 載入，共用環境不會跑，所以照同樣的位置自己排進去
  const open = async search => {
    const env = createEnv({
      page: "teacher", search, localStorage: ls, scripts: { until: all[at], extra: ["js/demo.js", ...all.slice(at + 1)] },
      before(e) { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); }
    });
    await env.tick(500);
    return env;
  };
  const press = async (env, target) => { const job = env.click(target); await env.tick(1500); await job; };
  const db = () => ls.getJSON("pdc-demo-db");
  const list = await open("");
  assert.equal(list.run("window.TRY"), undefined);
  await press(list, '[data-cm="open"]');
  await press(list, '[data-cm="create"]');
  const desk = await open(list.location.navigations.at(-1));
  assert.match(db().sessions[0].code, /^[1-9]\d{3}$/);
  assert.equal(db().sessions[0].state.focus, undefined, "離開提醒維持預設（開著）");

  assert.equal(desk.text("#d-demo summary"), "示範工具（只在本機預覽）");
  const buttons = desk.$$("#d-demo button").map(b => b.textContent);
  assert.ok(buttons.includes("清空示範資料"));
  assert.ok(buttons.includes("加兩個班上同一節"));
  assert.doesNotMatch(desk.text("#d-demo"), /試上/);
  assert.match(desk.$(".demo-seats a").getAttribute("href"), /\/index\.html\?c=/);
  await desk.fire(desk.window, "load");
  assert.equal(desk.text(".demo-badge"), "示範模式・資料只存在這台電腦，不會上線");

  await press(desk, { text: "全班平板登入" });
  await press(desk, { text: "模擬 3 人離開" });
  assert.match(desk.toasts().at(-1), /已模擬：兩人離開/);
  assert.equal(db().focus.length, 4);

  const ask = async (fn, args) => { let out; desk.run("rpc")(fn, args).then(r => { out = r; }); await desk.tick(200); return plain(out); };
  await ask("lesson_teacher_set_notes", { p_page: "1-0", p_lines: [{ t: "示範提詞", c: "" }] });
  assert.deepEqual(Object.keys(db().my_notes), ["1-0"]);
  assert.deepEqual((await ask("lesson_teacher_set_notes", { p_page: "1-0", p_lines: null })).notes, {});
  assert.deepEqual(db().my_notes, {}, "是真的刪掉，不是記成空的");
  await desk.tick(1500);
  await desk.tick(1500);
  assert.ok(!desk.toasts().some(t => /試上/.test(t)));
  assert.equal((await ask("lesson_teacher_set_pin", { p_new: "12345678" })).ok, true);
  assert.deepEqual(ls.keys().filter(k => k.startsWith("pdc-try")), []);
});
