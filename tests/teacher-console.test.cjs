/* 老師控制台「提詞本」：底部只有一個主動作、結束前列出還沒交的人、換頁前先收卷、公布後才寫入答案。
   用 teacher.html 實際載入的程式順序，跑過所有課程的每一頁。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..");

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
  const html = fs.readFileSync(path.join(ROOT, "teacher.html"), "utf8");
  for (const [, file] of html.matchAll(/^<script src="(js\/[^"?]+)/gm)) if (!/vendor|sw-register|qr-desk/.test(file)) run(fs.readFileSync(path.join(ROOT, file), "utf8"));
  context.rpc = (fn, args) => { assert.equal(fn, "lesson_teacher_update"); writes.push(args.p_state); return { ok: true, rev: args.p_rev + 1 }; };
  const T = run("T");
  Object.assign(T, {
    token: "token", sid: "test", phase: "console",
    session: { lesson, code: "1234", rev: 1, seats: 3, active: true, class_label: "測試班", groups: { 1: 1, 4: 1, 7: 2 }, reps: {}, state: { page, pages: { [page]: x }, focus: { off: true } } },
    priv: { notes: { "1-6": ["<第一句>", "第二句", "第三句"] }, "1-6": { answer: "測試答案", why: "測試說明" } }
  });
  run("render(true)");
  const click = async (act, v, { dock = false, keepGuard = false } = {}) => {
    if (!keepGuard) T.actionAfter = 0;
    const el = { dataset: { act, v } };
    for (const fn of clicks) await fn({ preventDefault() {}, target: { closest: q => q === "[data-act]" ? el : q === ".nb-dock" && dock ? {} : null } });
  };
  return { app, click, run, T, window, writes };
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
