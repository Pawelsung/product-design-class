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
  assert.match(app.innerHTML, /nb-publish[\s\S]*nb-action" disabled[\s\S]*尚未公布/);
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
    assert.doesNotMatch(app.innerHTML, /nb-publish/);
  }
  await click("confirmend");
  assert.match(app.innerHTML, /nb-publish/);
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

test("上一頁、下一頁、課堂代碼、全部提詞和完整提示都直接看得到", async () => {
  const { app, click, T, writes } = classroom("1-6", {});
  const dock = () => /<footer class="nb-dock">[\s\S]*<\/footer>/.exec(app.innerHTML)[0];
  assert.match(app.innerHTML, /nb-code">1234</);
  assert.match(app.innerHTML, /id="notes-1-6"[\s\S]*&lt;第一句&gt;[\s\S]*第二句[\s\S]*第三句[\s\S]*<\/details>/);
  assert.match(dock(), /data-v="1-5" >[\s\S]*上一頁[\s\S]*開始投票[\s\S]*data-v="1-7">[\s\S]*下一頁/);
  assert.match(dock(), /學生還不能投票，按「開始投票」才會開放。/);
  await click("open");
  assert.match(dock(), /投票中。大家投完後，按「結束投票」，結果不會自動公布。/);
  await click("go", "1-5"); // 作答中按上一頁也要先問
  assert.equal(T.sheet, "jump");
  await click("dismiss");
  await click("confirmend");
  assert.match(dock(), /按上面的「公布答案與票數」/);
  assert.match(dock(), /data-v="1-7">[\s\S]*下一頁/);
  await click("publish");
  assert.match(dock(), /這一頁做完了，可以按「下一頁」。/);
  assert.equal((dock().match(/data-act="go" data-v="1-7"/g) || []).length, 1);
  await click("go", "1-5");
  assert.equal(writes.at(-1).page, "1-5");
});

test("所有課程每一頁、每個階段都只有一個主動作，而且一路按下去走得到最後一頁", async () => {
  const { app, click, run, T } = classroom("1-1", {}, 1);
  for (const lesson of run("Object.keys(LESSONS).map(Number)")) {
    const pages = run(`LESSONS[${lesson}].pages.map(p => ({ id: p.id, optional: !!p.optional, ans: answerable(p) }))`);
    Object.assign(T.session, { lesson, state: { page: pages[0].id, pages: {}, focus: { off: true } } });
    for (const p of pages) for (const x of [{}, { open: true }, { ended: true }, { ended: true, published: true }]) {
      T.session.state = { page: p.id, pages: { [p.id]: x }, focus: { off: true } };
      for (const sheet of [null, "menu", "timer", "progress", "end", "tools", "jump", "notes"]) {
        T.viewKey = null; run("render(true)"); T.sheet = sheet; run("render(true)");
        assert.equal((app.innerHTML.match(/class="btn nb-action"/g) || []).length, 1, `${lesson} ${p.id} ${sheet}`);
        assert.match(app.innerHTML, /<p class="nb-tip">[^<]{5,}。?<\/p>/, `${lesson} ${p.id} 沒有提示`);
        assert.doesNotMatch(app.innerHTML, /undefined|NaN|\[object Object\]/, `${lesson} ${p.id} ${JSON.stringify(x)} ${sheet}`);
      }
    }
    // 從第一頁開始，只按主動作（和公布）
    T.session.state = { page: pages[0].id, pages: {}, focus: { off: true } }; T.sheet = null; run("render(true)");
    const last = pages.filter(p => !p.optional).at(-1).id; let n = 0;
    while (n++ < 400) {
      const [act, v] = main(app.innerHTML);
      if (act === "sheet") break;
      await click(act === "locked" ? "publish" : act, v);
      if (T.sheet === "end") await click("confirmend");
    }
    assert.equal(T.session.state.page, last, `第 ${lesson} 課停在 ${T.session.state.page}`);
  }
});
