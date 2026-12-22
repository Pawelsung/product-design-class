/* 老師控制台「提詞本」：底部只有一個主動作、結束前列出還沒交的人、換頁前先收卷、公布後才寫入答案。
   用 teacher.html 實際載入的程式順序，跑過所有課程的每一頁。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

function classroom(page = "1-6", x = { open: true }, lesson = +page[0]) {
  const clicks = [], writes = [], empty = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const app = { ...empty }, window = { scrollY: 0, scrollTo(_, y) { this.scrollY = y; }, addEventListener() {} };
  const document = {
    ...empty, hasFocus: () => true, body: { classList: { add() {}, remove() {} }, appendChild() {} }, head: { appendChild() {} },
    createElement: () => ({ dataset: {}, setAttribute() {}, remove() {}, style: {}, classList: { add() {} } }),
    addEventListener(type, fn, capture) { if (type === "click" && !capture) clicks.push(fn); },
    getElementById: id => id === "app" ? app : null
  };
  const context = vm.createContext({
    document, window, URL, URLSearchParams, console, navigator: {}, location: { search: "", hostname: "example.invalid", pathname: "/teacher.html", href: "https://example.invalid/teacher.html" },
    setInterval() {}, setTimeout() {}, clearTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} })
  });
  const run = src => vm.runInContext(src, context);
  require("./course-fixture.cjs").allCourses(run);
  const hw = [];   // 課後任務的截止時間是另外一支資料庫函式寫的（換到課後任務頁會自動開放）
  context.rpc = (fn, args) => {
    if (fn === "lesson_teacher_hw_until") { hw.push(args); return { ok: true, until: 1e13, now: 1, rev: T.session.rev + 1 }; }
    if (fn === "lesson_teacher_reset") { writes.push(args.p_state); return { ok: true }; }
    assert.equal(fn, "lesson_teacher_update"); writes.push(args.p_state); return { ok: true, rev: args.p_rev + 1 };
  };
  const T = run("T");
  Object.assign(T, {
    token: "token", sid: "test", phase: "console",
    session: { lesson, code: "1234", rev: 1, seats: 3, active: true, class_label: "測試班", groups: { 1: 1, 4: 1, 7: 2 }, reps: {}, state: { page, pages: { [page]: x }, focus: { off: true } } },
    priv: { notes: { "1-6": ["<第一句>", "第二句", "第三句"] }, "1-6": { answer: "測試答案", why: "測試說明" } }
  });
  run("render(true)");
  document.press = async el => { for (const fn of clicks) await fn({ preventDefault() {}, target: { closest: q => q === "[data-act]" ? el : null } }); };
  const click = async (act, v, { dock = false, keepGuard = false, data = {} } = {}) => {
    if (!keepGuard) T.actionAfter = 0;
    const el = { dataset: { act, v, ...data } };
    for (const fn of clicks) await fn({ preventDefault() {}, target: { closest: q => q === "[data-act]" ? el : q === ".nb-dock" && dock ? {} : null } });
  };
  return { app, click, run, T, window, writes, hw };
}
const main = html => /<button class="btn nb-action"[^>]*data-act="(\w+)" data-v="([^"]*)"/.exec(html).slice(1);

test("提詞只在這台切換，重新整理資料時不跳走，換頁回到第一句並捲回最上面", async () => {
  const { app, click, run, T, window, writes } = classroom("1-6", {});
  assert.match(app.innerHTML, /&lt;第一句&gt;/);
  window.scrollY = 180;
  await click("cue", "1");
  T.responses.push({ page: "1-6", owner: "p1", sent: {} });
  run("render()");
  assert.equal(window.scrollY, 180);
  assert.match(app.innerHTML, /nb-cue[^>]*><span class="nc-">第二句/);
  assert.equal(writes.length, 0);
  await click("sheet", "menu");
  await click("go", "1-7");
  assert.equal(window.scrollY, 0);
  assert.equal(T.sheet, null);
  assert.equal(T.cue, 0);
  assert.doesNotMatch(JSON.stringify(writes), /第一句|第二句|測試答案/);
});

test("還有人沒交時先列出座號；結束後不公布，答案在公布時才寫入，收起和重開會移除", async () => {
  const { app, click, T, writes } = classroom();
  T.responses = [{ page: "1-6", owner: "p1", sent: {} }, { page: "1-6", owner: "p4", data: {} }];
  await click("end");
  assert.match(app.innerHTML, /4 號、7 號/);
  assert.equal(writes.length, 0);
  await click("confirmend");
  assert.equal(writes.length, 1);
  assert.match(app.innerHTML, /nb-action" data-act="publish"/);
  assert.doesNotMatch(JSON.stringify(writes), /測試答案|測試說明/);
  await click("publish");
  assert.equal(writes.at(-1).pages["1-6"].answer, "測試答案");
  await click("publish");
  assert.doesNotMatch(JSON.stringify(writes.at(-1)), /測試答案|測試說明/);
  await click("publish");
  await click("reopen");
  assert.doesNotMatch(JSON.stringify(writes.at(-1)), /測試答案|測試說明/);
});

test("作答中換頁要先收卷：取消就留在原頁，確認只寫入一次而且不公布", async () => {
  const { app, click, T, writes } = classroom();
  await click("go", "1-7");
  assert.match(app.innerHTML, /請先結束本頁投票/);
  await click("dismiss");
  assert.equal(writes.length, 0);
  await click("go", "1-7");
  await click("endgo", "1-7");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].page, "1-7");
  assert.equal(writes[0].pages["1-6"].open, false);
  assert.equal(writes[0].pages["1-6"].ended, true);
  assert.doesNotMatch(JSON.stringify(writes), /測試答案|測試說明/);
  assert.equal(T.sheet, null);
});

test("連按底部主按鈕只算一次，不會開始後馬上變成結束", async () => {
  const { click, writes } = classroom("1-6", {});
  await click("open", "", { dock: true });
  await click("end", "", { dock: true, keepGuard: true });
  await click("confirmend", "", { dock: true, keepGuard: true });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].pages["1-6"].open, true);
});

test("排序兩次用完算完成；AI 比較可以保留補交就換頁；倒數加時從原本的截止時間延長", async () => {
  const sort = classroom("1-5");
  sort.T.responses = [{ page: "1-5", owner: "g1", attempts: [{}, {}] }];
  await sort.click("sheet", "progress");
  assert.match(sort.app.innerHTML, /1 組未完成<\/h3><p>第 2 組<\/p>/);
  const ai = classroom("2-8"), end = Date.now() + 60000;
  ai.T.session.state.timer = { end, total: 60 };
  await ai.click("extend", "30");
  assert.equal(ai.writes.at(-1).timer.end, end + 30000);
  await ai.click("go", "2-9a");
  assert.equal(ai.writes.at(-1).page, "2-9a");
  assert.equal(ai.writes.at(-1).pages["2-8"].open, true);
});

test("手套挑戰：第二輪結束作答後才出現公布", async () => {
  const { app, click } = classroom("2-2", {});
  for (const phase of ["r1", "reset", "r2"]) {
    assert.deepEqual(main(app.innerHTML), ["glove", phase]);
    await click("glove", phase);
    assert.doesNotMatch(app.innerHTML, /nb-action" data-act="publish"/);
  }
  await click("confirmend");
  assert.match(app.innerHTML, /nb-action" data-act="publish"/);
});

test("同學回饋頁：只算台下的人對現在這一組的回饋", () => {
  const { run, T } = classroom("r22-talk", { open: true }, 7022);
  const stats = () => run("nbProgress(curP(), PS(curP().id))");
  assert.equal(stats().summary, "還沒有組上台");
  T.session.state.pages["r22-talk"].now = "1";
  T.responses = [{ page: "r22-talk", owner: "p7", sent: { 1: { good: "清楚", ask: "為什麼" } } }];
  assert.equal(stats().total, 1);
  assert.equal(stats().missing.length, 0);
});

test("別的裝置換頁時，正在編輯的提詞和便條不會被清掉", async () => {
  const { click, run, T } = classroom("1-6", {});
  await click("noteedit");
  T.noteEdit.lines[0].t = "打到一半";
  T.session.state.page = "1-7";
  run("render()");
  assert.equal(T.noteEdit.lines[0].t, "打到一半");
  assert.equal(T.sheet, "notes");
});

test("所有課程每一頁、每個階段都只有一個主動作，而且一路按下去走得到最後一頁", async () => {
  const { app, click, run, T } = classroom("1-1", {}, 1);
  for (const lesson of run("Object.keys(LESSONS).map(Number)")) {
    const pages = run(`LESSONS[${lesson}].pages.map(p => ({ id: p.id, optional: !!p.optional, ans: answerable(p) }))`);
    Object.assign(T.session, { lesson, state: { page: pages[0].id, pages: {}, focus: { off: true } } });
    for (const p of pages) for (const x of [{}, { open: true }, { ended: true }, { ended: true, published: true }]) {
      T.session.state = { page: p.id, pages: { [p.id]: x }, focus: { off: true } };
      for (const sheet of [null, "menu", "timer", "progress", "end", "jump", "notes", "pick"]) {
        T.viewKey = null; run("render(true)"); T.sheet = sheet; run("render(true)");
        assert.equal((app.innerHTML.match(/class="btn nb-action"/g) || []).length, 1, `${lesson} ${p.id} ${sheet}`);
        assert.doesNotMatch(app.innerHTML, /undefined|NaN|\[object Object\]/, `${lesson} ${p.id} ${JSON.stringify(x)} ${sheet}`);
      }
    }
    // 從第一頁開始，只按主動作（和公布）
    T.session.state = { page: pages[0].id, pages: {}, focus: { off: true } }; T.sheet = null; run("render(true)");
    const last = pages.filter(p => !p.optional).at(-1).id; let n = 0;
    while (n++ < 400) {
      const [act, v] = main(app.innerHTML);
      if (act === "tab") break;
      await click(act, v);
      if (T.sheet === "end") await click("confirmend");
    }
    assert.equal(T.session.state.page, last, `第 ${lesson} 課停在 ${T.session.state.page}`);
  }
});

test("四個分頁在上課頁也一直看得到；原本課堂工具和資料分頁的功能都還在", () => {
  const { app, run, T } = classroom("1-6", {});
  T.session.state.focus = {}; T.session.state.classStart = 1;
  assert.equal((app.innerHTML.match(/data-act="tab"/g) || []).length, 4);
  const has = (tab, ...acts) => { T.tab = tab; run("render(true)"); acts.forEach(a => assert.ok(app.innerHTML.includes(`data-act="${a}"`), `${tab} 少了 ${a}`)); };
  has("class", "focusfree", "focusshow", "focusoff", "classstart", "resetpage");
  has("login", "attend", "classqr", "sessions", "resetall", "close", "setpin");
  assert.match(app.innerHTML, /在這台開投影畫面[\s\S]*老師登入裝置/);
  has("data", "csv", "focuslog");
  assert.match(app.innerHTML, /學習紀錄/);
  assert.doesNotMatch(app.innerHTML, /data-act="(close|resetall|sessions)"/);
});

test("上課一直按的都在底部：揭曉、公布、換圖、分段、放大一組、上台組別、影片", () => {
  const { app, run, T } = classroom("1-6", {});
  const dock = (lesson, page, x = {}) => { Object.assign(T.session, { lesson, state: { page, pages: { [page]: x }, focus: { off: true } } }); run("render(true)"); return app.innerHTML.split('<footer class="nb-dock">')[1]; };
  assert.match(dock(2, "2-1", { step: 1 }), /class="main"[^>]*>下一行（1\/5）[\s\S]*全部揭曉[\s\S]*全部收回[\s\S]*nb-action/);
  assert.match(dock(2, "2-3"), /data-act="panel"/);
  assert.match(dock(2, "2-7"), /data-act="seg"/);
  assert.match(dock(2, "2-10"), /data-act="focus"/);
  assert.match(dock(7022, "r22-talk"), /data-op="now"[\s\S]*data-op="fb"/);
  assert.match(dock(806, "e6-show", { focus: 1 }), /data-op="prev"[\s\S]*data-op="next"/);
  assert.match(dock(801, "e1-sort"), /data-op="go10"/);
  assert.match(dock(801, "e1-prep", { step: 1 }), /上一步/);
});

test("下一句提詞在底部最上面，只有一句提詞時不出現", () => {
  const { app, run, T } = classroom("1-6", {});
  assert.match(app.innerHTML, /<footer class="nb-dock"><button class="nb-next" data-act="cue"/);
  assert.equal((app.innerHTML.match(/data-act="cue"/g) || []).length, 1);
  T.priv.notes["1-6"] = ["只有一句"]; run("render(true)");
  assert.doesNotMatch(app.innerHTML, /data-act="cue"/);
});

test("投影先顯示進度，收票後等待公布，私人提詞與答案不提前出現", () => {
  for (const lesson of [1, 11]) {
    const { run, T } = classroom("1-6", {}, lesson);
    const show = state => {
      T.session.state.pages["1-6"] = state;
      const html = run("screenView()");
      assert.doesNotMatch(html, /第一句|測試答案|測試說明/);
      return html;
    };
    assert.match(show({}), /等老師開始投票/);
    const live = show({ open: true });
    assert.match(live, /data-vote-count/);
    assert.match(live, /sc-progress/);
    assert.match(live, /<mark>包裝很難撕<\/mark>/);
    T.responses = [{ page: "1-6", owner: "p1", sent: { choice: "規劃" } }];
    assert.equal(show({ open: true }), live, "票數更新不應重建題圖與文字");
    const closed = show({ ended: true, answer: "規劃", why: "公開說明" });
    assert.match(closed, /已停止收票，等待老師公布/);
    assert.doesNotMatch(closed, /等老師開始投票|sc-bars|公開說明/);
    assert.doesNotMatch(show({ ended: true, published: true }), /sc-answer|✓/);
    const published = show({ ended: true, published: true, answer: "規劃", why: "公開說明" });
    assert.match(published, /共 1 人投票/);
    assert.match(published, /答案：規劃.*公開說明/);
    assert.doesNotMatch(published, /sc-progress/);
  }
});

/* ---------- 接著上下一節（規劃見 docs/next-period-plan.md） ---------- */
/* 走到第 lesson 節最後一頁；more：另外要放進課堂狀態的欄位；done：最後一頁做完了沒 */
function lastPage(lesson, more = {}, done = true) {
  const c = classroom("1-6", {}, 1), { run, T } = c;
  const id = run(`LESSONS[${lesson}].pages.filter(p => !p.optional).at(-1).id`);
  Object.assign(T.session, { lesson, state: { page: id, pages: { [id]: done ? { ended: true, published: true } : {} }, classKey: "K1", profileId: "c1", roster: [1, 4, 7], absent: [], focus: { off: true }, ...more } });
  run("render(true)");
  return { ...c, id };
}
const nextBtn = /<div class="nb-acts"><button class="main" data-act="sheet" data-v="nextperiod">([^<]*)<\/button><\/div>/;

test("接著上下一節：最後一頁做完才出現；沒有下一節、沒有班級代號、已結束、已經接過都不出現", () => {
  assert.equal(nextBtn.exec(lastPage(1).app.innerHTML)[1], "接著上第 2 節");
  assert.equal(nextBtn.exec(lastPage(11).app.innerHTML)[1], "接著上第 2 節");
  assert.doesNotMatch(lastPage(1, {}, false).app.innerHTML, nextBtn, "最後一頁還沒做完");
  const mid = classroom("1-6", { ended: true, published: true });
  mid.T.session.state.classKey = "K1"; mid.run("render(true)");
  assert.doesNotMatch(mid.app.innerHTML, nextBtn, "還沒走到最後一頁");
  for (const n of [2, 12]) assert.doesNotMatch(lastPage(n).app.innerHTML, nextBtn, "第 2 節沒有下一節");
  assert.doesNotMatch(lastPage(1, { classKey: undefined }).app.innerHTML, nextBtn);
  assert.doesNotMatch(lastPage(1, { nextSession: { id: "B", lesson: 2 } }).app.innerHTML, nextBtn);
  const ended = lastPage(1); ended.T.session.active = false; ended.run("render(true)");
  assert.doesNotMatch(ended.app.innerHTML, nextBtn);
});

test("接著上下一節：確認畫面列出缺席、帶不到產品的組別和還開著的頁；來源不能帶入時照樣開得起來", async () => {
  const { app, click, run, T } = lastPage(1, { roster: [1, 4, 7, 9, 12], absent: [12, 9], baseGroups: { 1: 1, 4: 1, 7: 2, 9: 1, 12: 2 } });
  const sheet = async () => { T.sheet = null; await click("sheet", "nextperiod"); return app.innerHTML.split("<dialog")[1]; };
  T.responses = [{ page: "1-8", owner: "g1", sent: { product: { choice: "水壺" } } }];
  let html = await sheet();
  assert.match(html, /測試班[\s\S]*第 2 節/);
  assert.match(html, /今天缺席：9、12 號/);
  assert.match(html, /第 2 組還沒送出產品，這幾組不帶入。/);
  assert.doesNotMatch(html, /還在開放作答/);
  T.responses = [];
  assert.match(await sheet(), /第 1、2 組還沒送出產品/);
  T.responses = [1, 2].map(g => ({ page: "1-8", owner: "g" + g, sent: { product: { choice: "水壺" } } }));
  T.session.state.pages["1-6"] = { open: true };
  html = await sheet();
  assert.doesNotMatch(html, /還沒送出產品/);
  assert.match(html, /1-6 還在開放作答/);
  run("CM.carry = () => ({ error: '無法確認' })");
  html = await sheet();
  assert.doesNotMatch(html, /還沒送出產品|undefined/);
  assert.match(html, /data-act="nextperiod" >開始第 2 節/);
  // 其他課程的下一節不帶產品，不列這一行
  const other = lastPage(801); await other.click("sheet", "nextperiod");
  assert.match(other.app.innerHTML, /開始第 2 節/);
  assert.doesNotMatch(other.app.innerHTML, /還沒送出產品/);
});

/* 假的 CM.nextPeriod：和真的一樣，呼叫當下就鎖住 CM.launching，結果由測試決定 */
const flush = () => new Promise(done => setImmediate(done));
function fakeNext({ run }) {
  run("globalThis.asked = []; globalThis.told = []; toast = m => told.push(m); CM.nextPeriod = id => { if (CM.launching) return Promise.resolve({ busy: true }); asked.push(id); CM.launching = true; return new Promise(done => { globalThis.reply = r => { if (!r.id) CM.launching = false; done(r); }; }); }");
  const href = run("location.href");
  return { asked: () => [...run("asked")], told: () => [...run("told")], reply: r => { run("reply")(r); }, went: () => run("location.href") === href ? null : run("location.href") };
}

test("開始第 N 節：按下後鎖住，連按和關面板都沒用；成功就換頁，失敗留在確認畫面", async () => {
  for (const extra of [{}, { existed: true }]) {
    const c = lastPage(1), next = fakeNext(c);
    await c.click("sheet", "nextperiod");
    const job = c.click("nextperiod"); await flush();
    assert.match(c.app.innerHTML, /data-act="dismiss" disabled>先不要[\s\S]*data-act="nextperiod" disabled>準備中…/);
    await c.click("dismiss");
    assert.equal(c.T.sheet, "nextperiod");
    await c.click("nextperiod"); // 忙碌中：不理
    assert.deepEqual([next.asked(), next.told(), next.went()], [["test"], [], null]);
    next.reply({ id: "B 2", lesson: 2, ...extra }); await job;
    assert.equal(next.went(), "?s=B%202");
    assert.match(c.app.innerHTML, /準備中…/, "換頁前一直鎖著");
  }
  const c = lastPage(1), next = fakeNext(c);
  await c.click("sheet", "nextperiod");
  const job = c.click("nextperiod"); await flush();
  next.reply({ error: "讀不到這一節的資料" }); await job;
  assert.deepEqual([next.told(), next.went(), c.T.sheet], [["讀不到這一節的資料"], null, "nextperiod"]);
  assert.match(c.app.innerHTML, /data-act="nextperiod" >開始第 2 節/);
});

test("最近的課堂：同一班還沒有更新的下一節時，才有「接著上第 N 節」", () => {
  const { app, run, T } = classroom();
  const row = (id, lesson, day, more) => ({ id, lesson, code: "1000", label: "甲班", created_at: `2026-12-${day}T01:00:00Z`, active: false, classKey: "K1", profileId: "c1", ...more });
  const list = (...rows) => { T.phase = "sessions"; T.sessions = rows; run("render(true)"); return [...app.innerHTML.matchAll(/data-act="nextfrom" data-id="(\w+)" >([^<]*)</g)].map(m => m[1] + m[2]); };
  assert.deepEqual(list(row("a", 1, 10)), ["a接著上第 2 節"]);
  assert.deepEqual(list(row("a", 2, 10), row("b", 12, 10)), [], "沒有下一節");
  assert.deepEqual(list(row("a", 1, 10, { classKey: null, profileId: null })), [], "舊課沒有班級代號");
  assert.deepEqual(list(row("b", 2, 11), row("a", 1, 10)), [], "已經接過");
  assert.deepEqual(list(row("a", 1, 10), row("b", 2, "09")), ["a接著上第 2 節"], "上學期的第 2 節比較舊");
  assert.deepEqual(list(row("b", 2, 11, { classKey: "K2", profileId: "c2" }), row("a", 1, 10)), ["a接著上第 2 節"], "別班的不算");
  assert.deepEqual(list(row("b", 12, 11), row("a", 1, 10)), ["a接著上第 2 節"], "新版的第 2 節不算舊版的下一節");
  // 原本的三顆都還在
  for (const s of ['href="?s=a">控制台', 'href="?s=a&mode=screen"', 'data-act="archive" data-id="a"']) assert.ok(app.innerHTML.includes(s), s);
});

test("最近的課堂：再按一次確定才開；開課中鎖住，失敗解開", async () => {
  const c = classroom(), next = fakeNext(c), { app, T, run } = c;
  T.phase = "sessions"; T.sessions = [{ id: "a", lesson: 1, code: "1000", label: "甲班", created_at: "2026-12-10T01:00:00Z", active: false, classKey: "K1" }];
  run("render(true)");
  const el = { dataset: { act: "nextfrom", id: "a" }, textContent: "接著上第 2 節" };
  const press = () => run("document").press(el);
  await press();
  assert.equal(el.textContent, "再按一次確定");
  assert.deepEqual(next.asked(), []);
  let job = press(); await flush();
  assert.deepEqual(next.asked(), ["a"]);
  assert.match(app.innerHTML, /data-act="nextfrom" data-id="a" disabled>準備中…/);
  next.reply({ error: "請再試一次" }); await job;
  assert.deepEqual([next.told(), next.went()], [["請再試一次"], null]);
  assert.match(app.innerHTML, /data-id="a" >接著上第 2 節/);
  el.dataset.confirm = "1"; job = press(); await flush(); next.reply({ id: "B", lesson: 2 }); await job;
  assert.equal(next.went(), "?s=B");
});

test("上一節的內容帶不過來：確認畫面多一顆「不帶入，直接開」；開好了但上一節沒收乾淨會先提示再換頁", async () => {
  const c = lastPage(1), next = fakeNext(c);
  await c.click("sheet", "nextperiod");
  assert.doesNotMatch(c.app.innerHTML, /不帶入，直接開/);
  let job = c.click("nextperiod"); await flush();
  next.reply({ error: "無法讀取第 1 節產品。", canPlain: true }); await job;
  assert.match(c.app.innerHTML, /data-act="nextperiod" data-v="plain">不帶入，直接開/);
  // 一般的失敗（例如讀不到這一節）不出現這一顆
  job = c.click("nextperiod"); await flush();
  next.reply({ error: "讀不到這一節的資料" }); await job;
  assert.doesNotMatch(c.app.innerHTML, /不帶入，直接開/);
  c.run("globalThis.alerts = []; alert = m => alerts.push(m)");
  job = c.click("nextperiod", "plain"); await flush();
  next.reply({ id: "B2", lesson: 2, warn: "上一節沒有結束成功" }); await job;
  assert.deepEqual([...c.run("alerts")], ["上一節沒有結束成功"]);
  assert.equal(next.went(), "?s=B2");
});
test("恢復上一節：接著上的那一堂已經移除，記號拿掉，「接著上」再出現；那一堂還在就留著記號", async () => {
  for (const [alive, kept] of [[null, false], [{ id: "B2", lesson: 2 }, true]]) {
    const c = lastPage(1, { nextSession: { id: "B2", lesson: 2 } });
    c.T.session.active = false;
    c.run(`refresh = async () => { T.session.active = true; }; liveSync = () => {}; toast = () => {}; CM.nextAlive = async () => (${JSON.stringify(alive)});`);
    c.run("globalThis.realRpc = rpc"); c.run(`rpc = (fn, a) => fn === "lesson_teacher_close" ? { ok: true } : realRpc(fn, a)`);
    await c.click("reopenclass");
    assert.equal(!!c.T.session.state.nextSession, kept);
    assert.equal(nextBtn.test(c.app.innerHTML), !kept);
  }
});
test("其他裝置正在輸入框打字：先不跳到新的一節，打完才跳；投影不受影響", () => {
  const c = lastPage(1);
  c.run("followNext()"); // 先看過「還沒有記號」
  c.T.session.state.nextSession = { id: "B2", lesson: 2 };
  c.run(`globalThis.gone = []; location.replace = u => gone.push(u); document.activeElement = { tagName: "INPUT", type: "text" };`);
  assert.equal(c.run("followNext()"), false);
  c.run("T.mode = 'screen'"); assert.equal(c.run("followNext()"), true);
  c.run("T.mode = 'console'; document.activeElement = null; gone.length = 0");
  assert.equal(c.run("followNext()"), true);
  assert.deepEqual([...c.run("gone")], ["?s=B2"]);
});

test("課後任務頁：換過去自動開放一次；控制台看得到截止時間、延長和提早截止；重來這一頁不會清掉截止時間", async () => {
  const { app, click, run, T, writes, hw } = classroom("kl1-exit", {}, 8101);
  const page = run(`LESSONS[8101].pages.find(p => p.homework).id`);
  await click("go", page);
  assert.equal(T.session.state.page, page);
  assert.deepEqual(hw.map(a => [a.p_page, a.p_mode, a.p_ms]), [[page, "open", null]]);
  assert.equal(T.session.state.pages[page].hwUntil, 1e13);
  // 已經開放過：回來這一頁不會再開一次
  await click("go", "kl1-exit"); await click("go", page);
  assert.equal(hw.length, 1);
  run("render(true)");
  assert.match(app.innerHTML, /課後任務截止時間[\s\S]*開放到[\s\S]*data-op="hw-extend"[\s\S]*data-op="hw-close"/);
  // 上方提示說截止時間，不叫老師按「開始作答」才開放
  assert.match(app.innerHTML, /回家用自己平板上的 QR code/);
  assert.doesNotMatch(app.innerHTML, /學生還不能寫/);
  // 現在截止：要再按一次才算
  await click("tool", "", { data: { op: "hw-close" } });
  assert.equal(hw.length, 1);
  await click("tool", "", { data: { op: "hw-close", confirm: "1" } });
  assert.deepEqual(hw.map(a => a.p_mode), ["open", "close"]);
  // 已截止：只剩重新開放一天
  T.session.state.pages[page].hwUntil = 1; run("render(true)");
  assert.match(app.innerHTML, /已截止[\s\S]*重新開放一天/);
  assert.doesNotMatch(app.innerHTML, /data-op="hw-close"/);
  // 重來這一頁：作答狀態清掉，截止時間留著
  T.session.state.pages[page] = { hwUntil: 1e13, open: true };
  let reset = null;
  run("f => rpc = f")((fn, args) => { if (fn === "lesson_teacher_reset") { reset = args.p_state; return { ok: true }; } return Promise.resolve(null); });
  await click("resetpage", "", { data: { confirm: "1" } });
  assert.equal(reset.pages[page].hwUntil, 1e13);
  assert.equal(reset.pages[page].open, undefined);
});
