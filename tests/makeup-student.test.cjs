/* 學生端的「收票後補交」和「課後頁」（js/student.js，規則在 js/makeup.js、連線的轉接在 js/pass.js）。
   兩個開關在正式網站都是關的，所以最前面先鎖住：關著的時候畫面和請求都和原本一樣。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, createEnv, FakeStorage, NETWORK, DEFAULT_NOW } = require("./helpers/env.cjs");

const BACK = "回到老師現在的頁面";
const lingers = s => s.$$(".linger").map(b => b.textContent);
const lateOn = s => s.run("MAKEUP.late = true");
const wait = s => s.tick(1500); // 等下一次輪詢

/* ---------- 開關關著：和原本一樣 ---------- */

test("開關關著：就算課堂狀態裡有補交的欄位，每一頁的畫面和請求都和沒有這些欄位時一樣", async () => {
  for (const lesson of [1, 2, 7011, 801]) {
    const open = () => openStudent({ lesson, page: "x", seat: 1, seats: 6 });
    const a = await open(), b = await open();
    const pages = a.run("LESSONS")[lesson].pages.filter(p => !p.linger);
    for (const p of pages) for (const x of [{ open: true }, { ended: true }]) {
      a.room.patch(st => { st.page = p.id; st.pages = { [p.id]: { ...x } }; });
      b.room.patch(st => {
        st.page = p.id; st.makeup = { at: 1, until: 9e15, pages: [p.id], review: true };
        st.pages = Object.fromEntries(pages.map(q => [q.id, { open: true, late: true, lateAt: 1, at: 1 }]));
        st.pages[p.id] = { ...x, late: true, lateAt: 1, at: 1 };
      });
      await wait(a); await wait(b);
      assert.equal(b.html(), a.html(), `${lesson} ${p.id}`);
    }
    assert.deepEqual(b.rpc.names(), a.rpc.names());
    assert.equal(a.fetch.calls.length + b.fetch.calls.length, 0);
  }
});

test("開關關著：2-8 的「還沒完成」按鈕一個字都沒變；其他還開著的舊頁不出現按鈕", async () => {
  const s = await openStudent({ lesson: 2, page: "2-9a", seat: 2, state: { pages: { "2-8": { open: true }, "2-1": { open: true, late: true } } } });
  assert.ok(s.html().includes('<div class="st-main"><button class="linger" data-act="linger" data-page="2-8">還沒完成：2-8 AI 也列一份，比比看（點這裡回去）</button><div class="st-head">'));
  assert.equal(s.$$(".linger").length, 1);
  s.room.answer("g1", "2-8", { ai: { handed: true, lines: ["a"] } });
  await wait(s);
  assert.deepEqual(lingers(s), []);
});

test("開關關著：老師翻回 2-8，補做中的人還是看到「回到老師現在的頁面」（維持原本的行為）", async () => {
  const s = await openStudent({ lesson: 2, page: "2-9a", seat: 2, state: { pages: { "2-8": { open: true } } } });
  await s.click(".linger");
  s.room.setPage("2-8", { open: true });
  await wait(s);
  assert.deepEqual(lingers(s), [BACK]);
  s.room.setPage("2-9a", { open: true }); s.room.patch(st => { st.pages["2-8"] = { ended: true }; });
  await wait(s);
  assert.deepEqual(lingers(s), []); assert.deepEqual(s.toasts(), [], "收件後安靜回到老師的頁");
});

test("開關關著：老師正停在開放中的 2-8 時，畫面上沒有「還沒完成：2-8」", async () => {
  const s = await openStudent({ lesson: 2, page: "2-8", seat: 2, pageState: { open: true } });
  assert.deepEqual(lingers(s), []);
});

test("開關關著：送出途中老師換頁收卷、伺服器說不收，不多跳提示", async () => {
  const s = await openStudent({ lesson: 1, page: "1-6", seat: 1, pageState: { open: true } });
  let reply; s.rpc.once("lesson_save", () => new Promise(r => { reply = r; }));
  const click = s.click(".big-choices button"); await s.flush();
  s.room.patch(st => { st.page = "1-7"; st.pages["1-6"] = { ended: true }; }); await wait(s);
  reply({ ok: false, error: "CLOSED" }); await click; await s.flush();
  assert.match(s.html(), /<b>1-7<\/b>/); assert.deepEqual(s.toasts(), []);
});

test("開關關著：網址有 #p= 也當作沒看到，照平常上課", async () => {
  const s = await openStudent({ lesson: 1, page: "1-6", seat: 1, search: "?c=1234#p=KEY" });
  assert.equal(s.run("AFTER"), null);
  assert.equal(s.rpc.last("lesson_poll").p_code, "1234");
  assert.match(s.text(), /第 1 組・1 號/);
  assert.equal(s.$(".aft-nav"), null);
  await s.fire(s.window, "hashchange");
  assert.equal(s.location.reloads, 0);
});

/* ---------- 收票後補交 ---------- */

// 第 1 節：老師在 1-7，1-6（投票）和 1-9（回饋）留著補交，1-2 只是忘了收
const late = (seat, o = {}) => {
  const room = o.room || classroom({ lesson: 1, page: "1-7", pageState: {}, reps: { "1-8": { 1: 1 } },
    state: { pages: { "1-9": { open: true, late: true, lateAt: 1 }, "1-6": { open: true, late: true, lateAt: 1 }, "1-2": { open: true }, ...o.pages } } });
  return openStudent({ room, seat, before: o.before });
};

test("老師留兩頁補交：沒交的人看到兩顆按鈕，照課程順序；交完一頁那顆就消失，畫面停在原頁不自動跳走", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  assert.deepEqual(s.$$(".linger").map(b => b.dataset.page), ["1-6", "1-9"]);
  await s.click(".linger");
  assert.match(s.html(), /<b>1-6<\/b>/);
  assert.deepEqual(lingers(s), [BACK]);
  await s.click(".big-choices button");
  const sent = s.rpc.last("lesson_save");
  assert.equal(sent.p_page, "1-6"); assert.equal(sent.p_send, true);
  assert.match(s.text(), /已送出 ✓/);
  assert.match(s.html(), /<b>1-6<\/b>/, "送出後停在原頁");
  await s.click({ text: BACK });
  assert.match(s.html(), /<b>1-7<\/b>/);
  assert.deepEqual(s.$$(".linger").map(b => b.dataset.page), ["1-9"]);
});

test("已經交過的人看不到按鈕；老師收件後按鈕消失", async () => {
  const room = classroom({ lesson: 1, page: "1-7", pageState: {}, state: { pages: { "1-6": { open: true, late: true, lateAt: 1 } } } });
  room.answer("p2", "1-6", { choice: "A" });
  const done = await openStudent({ room, seat: 2 }), not = await openStudent({ room, seat: 3 });
  lateOn(done); lateOn(not); await room.tick(1500);
  assert.deepEqual(lingers(done), []); assert.equal(lingers(not).length, 1);
  room.patch(st => { st.pages["1-6"] = { ended: true, lateAt: 1 }; });
  await room.tick(1500);
  assert.deepEqual(lingers(not), []);
});

test("寫到一半老師收件：回到老師的頁、提示還沒有送出，草稿留在這台；重新開放後接得回來", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-9"]');
  s.rpc.once("lesson_save", { ok: false, error: "CLOSED" });
  await s.type("#fb-0", "寫到一半");
  s.room.patch(st => { st.pages["1-9"] = { ended: true, lateAt: 1 }; });
  await s.blur(); await wait(s);
  assert.match(s.html(), /<b>1-7<\/b>/);
  assert.deepEqual(s.toasts(), ["1-9 已經不收了，你還沒有送出。"]);
  assert.ok(s.storage.local.keys().some(k => k.startsWith("pending:") && s.storage.local.getItem(k).includes("寫到一半")));
  s.room.patch(st => { st.pages["1-9"] = { open: true, late: true, lateAt: 1 }; });
  await wait(s);
  await s.click('.linger[data-page="1-9"]');
  assert.equal(s.$("#fb-0").value, "寫到一半");
});

test("按了送出，回覆還沒到老師就收件：等伺服器回覆才提示，而且只提示一次", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-6"]');
  let reply; s.rpc.once("lesson_save", () => new Promise(r => { reply = r; }));
  const click = s.click(".big-choices button"); await s.flush();
  s.room.patch(st => { st.pages["1-6"] = { ended: true, lateAt: 1 }; });
  await wait(s);
  assert.deepEqual(s.toasts(), [], "還不知道有沒有送成功");
  reply({ ok: false, error: "CLOSED" }); await click; await s.flush();
  assert.deepEqual(s.toasts(), ["1-6 已經不收了，你還沒有送出。"]);
});

test("已經送出、沒有再改，老師收件：安靜回到老師的頁，不會說「你還沒有送出」", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-6"]'); await s.click(".big-choices button");
  assert.match(s.text(), /已送出 ✓/);
  s.room.patch(st => { st.pages["1-6"] = { ended: true, lateAt: 1 }; }); await wait(s);
  assert.match(s.html(), /<b>1-7<\/b>/); assert.deepEqual(s.toasts(), []);
});

test("送出後又改了、還沒再送出，老師就收件：說清楚老師看到的是上一次送出的；改的有沒有存成草稿都一樣，改回原樣就不提示", async () => {
  const MISSED = ["1-9 已經不收了，你最後改的沒有送出，老師看到的是上一次送出的。"];
  for (const [text, stay, toasts] of [["改得更好", 1500, MISSED], ["改得更好", 0, MISSED], ["第一份", 1500, []], ["第一份", 0, []]]) {
    const s = await late(1); lateOn(s); await wait(s);
    await s.click('.linger[data-page="1-9"]');
    const boxes = s.$$("[data-bind=fb]").length;
    for (let i = 0; i < boxes; i++) await s.type("#fb-" + i, "第一份");
    await s.blur(); await s.click('[data-act="send"]'); assert.match(s.text(), /已送出 ✓/);
    await s.type("#fb-0", "改到一半"); await s.type("#fb-0", text); await s.blur(); await s.tick(stay);
    s.room.patch(st => { st.pages["1-9"] = { ended: true, lateAt: 1 }; }); await s.run("poll()"); await s.flush();
    assert.match(s.html(), /<b>1-7<\/b>/); assert.deepEqual(s.toasts(), toasts, text + stay);
  }
});

test("送出過、改了再按送出，回覆說已經不收：說的是「最後改的沒有送出」", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-6"]'); await s.click(".big-choices button");
  let reply; s.rpc.once("lesson_save", () => new Promise(r => { reply = r; }));
  const click = s.click(s.$$(".big-choices button")[1]); await s.flush();
  s.room.patch(st => { st.pages["1-6"] = { ended: true, lateAt: 1 }; }); await wait(s);
  reply({ ok: false, error: "CLOSED" }); await click; await s.flush();
  assert.deepEqual(s.toasts(), ["1-6 已經不收了，你最後改的沒有送出，老師看到的是上一次送出的。"]);
});

test("做完會自動交的工具頁：交過之後再玩一次，收件時不說沒有送出（那裡沒有「送出」可以按）", async () => {
  const room = classroom({ lesson: 801, page: "e1-0", pageState: {} });
  const s = await openStudent({ room, seat: 1 }); lateOn(s);
  const p = s.run("LESSONS")[801].pages.find(x => s.run("AUTO_SEND_TYPES").includes(x.type) && s.run("lateAllowed")(x) && !x.scope);
  room.patch(st => { st.pages[p.id] = { open: true, late: true, lateAt: 1 }; }); await wait(s);
  await s.click(`.linger[data-page="${p.id}"]`);
  Object.assign(room.row(p.id, "p1") || (room.answer("p1", p.id, { tries: 1 }), room.row(p.id, "p1")), { data: { tries: 2 } });
  await wait(s);
  room.patch(st => { st.pages[p.id] = { ended: true, lateAt: 1 }; }); await wait(s);
  assert.equal(s.run("S.linger"), null); assert.deepEqual(s.toasts(), []);
});

test("補交頁按送出被拒，人還在那一頁：狀態列已經說了，不再多跳一次提示", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-6"]');
  s.rpc.once("lesson_save", { ok: false, error: "CLOSED" });
  await s.click(".big-choices button"); await s.flush();
  assert.match(s.text(".status-line"), /這次沒有送出/); assert.deepEqual(s.toasts(), []);
});

test("老師翻回正在補交的那一頁：不再顯示「回到老師現在的頁面」，打到一半的字還在；老師再走開時不會被留在那一頁", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-9"]');
  await s.type("#fb-0", "我覺得");
  s.room.patch(st => { st.page = "1-9"; delete st.pages["1-9"].late; });
  await wait(s); await s.blur(); await wait(s);
  assert.deepEqual(lingers(s).filter(t => t === BACK), []);
  assert.equal(s.$("#fb-0").value, "我覺得");
  s.room.patch(st => { st.page = "1-7"; st.pages["1-9"].late = true; });
  await wait(s);
  assert.match(s.html(), /<b>1-7<\/b>/);
});

test("老師把這一組停在某一頁（hold）：翻回去的判斷看這一組的頁，不看老師的頁", async () => {
  const s = await late(1); lateOn(s); await wait(s);
  await s.click('.linger[data-page="1-9"]');
  s.room.patch(st => { st.hold = { 2: "1-9" }; }); await wait(s);
  assert.deepEqual(lingers(s), [BACK], "停的是別組");
  s.room.patch(st => { st.hold = { 1: "1-9" }; }); await wait(s);
  assert.ok(!lingers(s).includes(BACK));
});

test("小組題補交：整組都看得到按鈕，只有代表能寫；代表交了，全組的按鈕一起消失", async () => {
  const room = classroom({ lesson: 1, page: "1-9", pageState: {}, reps: { "1-8": { 1: 1 } }, state: { pages: { "1-8": { open: true, late: true, lateAt: 1 } } } });
  const rep = await openStudent({ room, seat: 1 }), mate = await openStudent({ room, seat: 2 });
  lateOn(rep); lateOn(mate); await room.tick(1500);
  for (const s of [rep, mate]) await s.click('.linger[data-page="1-8"]');
  assert.equal(rep.$('[data-act="prod"]').disabled, false);
  assert.ok(mate.$$('[data-act="prod"]').every(b => b.disabled));
  room.answer("g1", "1-8", { product: { choice: "保溫瓶" }, pain: "漏水" });
  for (const s of [rep, mate]) await s.click({ text: BACK });
  await room.tick(1500);
  assert.deepEqual([lingers(rep), lingers(mate)], [[], []]);
});

/* ---------- 課後頁 ---------- */

const DAY = 86400000, UNTIL = DEFAULT_NOW + 3 * DAY;
/* 用鑰匙打開課後頁：真的 js/pass.js，伺服器回應在這裡假裝。srv 直接改就會反映在下一次查詢 */
async function after(o = {}) {
  const lesson = o.lesson ?? 1;
  const srv = {
    fail: null, saveFail: null, until: UNTIL, mine: [], pages: null, writable: o.writable, seat: 5, group: 2,
    state: { draftId: "draft-1", page: "1-9", pages: {}, ...o.state }, ...o.srv
  };
  const s = createEnv({
    page: "student", search: o.search ?? "#p=KEY", localStorage: o.localStorage,
    scripts: { transform: (file, src) => file === "js/makeup.js" ? src.replace("pass: false", "pass: true") : src },
    before(e) {
      e.rpc.on("lesson_pass_open", () => {
        if (srv.fail) return srv.fail;
        const writable = srv.writable || e.run("makeupPages")(e.run("LESSONS")[lesson]);
        return { ok: true, now: e.now(), seat: srv.seat, group: srv.group, until: srv.until, pages: srv.pages, writable, absent: true, mine: srv.mine, grp: [], voices: [],
          session: { lesson, label: "測試班", seats: 6, groups: srv.groups || { 4: 2, 6: 2 }, state: srv.state, rev: 1, ai_ops: srv.ai_ops } };
      });
      e.rpc.on("lesson_pass_save", a => {
        if (srv.saveFail) return srv.saveFail;
        let r = srv.mine.find(x => x.page === a.p_page); if (!r) srv.mine.push(r = { page: a.p_page });
        r.data = a.p_part ? { ...r.data, [a.p_part]: a.p_value } : a.p_value;
        if (a.p_send) { r.sent = r.data; r.sent_ms = e.now(); }
        return { ok: true, sent_ms: r.sent_ms };
      });
      if (o.before) o.before(e);
    }
  });
  await s.flush(); await s.flush();
  s.srv = srv;
  s.goto = async id => { assert.ok(s.run("PASS").go(id), "沒有這一頁 " + id); await s.run("poll()"); await s.flush(); };
  return s;
}

test("課後頁：不讀也不改 lesson-code、lesson-class；之後正常打開還是原來的課堂", async () => {
  const store = new FakeStorage({ "lesson-code": "1234", "lesson-class": "7A", "lesson-device": "d" });
  const s = await after({ localStorage: store, search: "?c=9999&k=8B#p=KEY" });
  assert.match(s.text(), /5 號的課後頁/);
  await s.act("changecode"); await s.act("code");
  s.srv.fail = { ok: false, error: "NOT_FOUND" }; await s.tick(60000);
  assert.equal(store.getJSON("lesson-code"), "1234"); assert.equal(store.getJSON("lesson-class"), "7A");
  assert.deepEqual([...new Set(s.rpc.names())], ["lesson_pass_open"], "沒有找班級、沒有查課堂");
  const next = createEnv({ page: "student", localStorage: store, before(e) { e.rpc.fallback(NETWORK); } });
  await next.flush();
  assert.equal(next.run("KEY"), "7A");
});

test("課後頁的頂列只有座號、「課後」和截止時間，沒有組別；第一頁不能再往前，最後一頁不能再往後", async () => {
  const s = await after({ srv: { pages: ["1-6", "1-9"] } });
  assert.match(s.text(".st-top"), /^5 號 ?課後/); assert.doesNotMatch(s.text(".st-top"), /組/);
  assert.match(s.text(".aft-bar"), /第 1／3 頁/); assert.match(s.text(".aft-bar"), /截止 1\/8 \d\d:00/);
  const nav = () => s.$$(".aft-nav button").map(b => [b.textContent, b.disabled]);
  assert.deepEqual(nav(), [["上一頁", true], ["下一頁", false]]);
  await s.click({ text: "下一頁" }); await s.click({ text: "下一頁" });
  assert.match(s.html(), /<b>1-9<\/b>/);
  assert.deepEqual(nav(), [["上一頁", false], ["已經是最後一頁", true]]);
  await s.click({ text: "上一頁" });
  assert.match(s.html(), /<b>1-6<\/b>/);
  assert.equal(s.rpc.of("lesson_pass_open").length, 1, "翻頁不重新查詢");
});

test("課後頁：可以補寫的頁送得出去，進度列跟著變；翻頁時打到一半的字照樣存上去", async () => {
  const s = await after();
  await s.goto("1-6");
  assert.match(s.text(), /補交到 1\/8 \d\d:00 為止。/);
  await s.click(".big-choices button");
  const save = s.rpc.last("lesson_pass_save");
  assert.equal(save.p_page, "1-6"); assert.equal(save.p_send, true); assert.equal(save.p_key, "KEY");
  assert.match(s.text(), /已送出 ✓/); assert.match(s.text(".aft-bar"), /交了 1 頁/);
  await s.goto("1-9");
  await s.type("#fb-0", "在家寫的");
  await s.click({ text: "上一頁" });
  assert.doesNotMatch(s.html(), /<b>1-9<\/b>/);
  await s.tick(1000);
  assert.deepEqual(s.rpc.last("lesson_pass_save").p_value, { a: ["在家寫的"] });
  await s.goto("1-9");
  assert.equal(s.$("#fb-0").value, "在家寫的");
});

test("課後頁：小組題、全班一起做的頁、畫板只有說明，沒有可以按的作答；也不會去載畫板程式", async () => {
  const s = await after();
  await s.goto("1-8");
  assert.match(s.text(), /這一頁是小組上課時一起做的，不能一個人補。/);
  assert.equal(s.$$(".st-main [data-act]").filter(b => b.dataset.act !== "passgo").length, 0);
  s.loadAllCourses();
  const L = s.run("LESSONS"), n = Object.keys(L).find(k => L[k].pages.some(p => p.type === "sketch"));
  const id = L[n].pages.find(p => p.type === "sketch").id;
  const d = await after({ lesson: +n });
  await d.goto(id);
  assert.match(d.text(), /上課時一起做的，不能一個人補。/); assert.doesNotMatch(d.text(), /畫板載入中/);
  assert.ok(!d.scripts.some(f => /sketch/.test(f)), d.scripts.filter(f => /sketch/.test(f)).join());
});

test("課後頁：所有課程每一頁都畫得出來，沒有「等老師開始」「跟著投影看」，也不會停在載入中", async () => {
  const first = await after(); first.loadAllCourses();
  for (const n of Object.keys(first.run("LESSONS"))) {
    const s = await after({ lesson: +n });
    for (const id of [...s.run("PASS").pages()]) {
      await s.goto(id);
      const at = `${n} ${id}`, text = s.text();
      assert.equal(s.run("effPageId()"), id, at);
      assert.ok(s.text(".aft-nav") && s.$(".st-main").children.length >= 3, at);
      assert.doesNotMatch(text, /等老師按「開始」|跟著投影看|老師已結束作答|連線中|undefined/, at);
    }
  }
});

test("課後頁的講解頁：整頁的卡和每一段都看得到，並寫明是上課講過的內容；平常上課還是一張一張跟著老師", async () => {
  const env = createEnv({ page: "student", before(e) { e.rpc.fallback(NETWORK); } }); env.loadAllCourses();
  const { TOOLS, L } = env.run("({ TOOLS, L: LESSONS })"), of = type => Object.values(L).flatMap(x => x.pages).filter(p => p.type === type && p.cards.length > 1);
  const show = (p, solo) => TOOLS[p.type].student(p, { solo, ps: () => ({ step: 0 }) });
  for (const type of ["lesson", "rslides"]) for (const p of of(type)) {
    const count = html => (html.match(/class="(ls-s|rsl rsl-s)"/g) || []).length;
    assert.equal(count(show(p, true)), p.cards.length, p.id); assert.equal(count(show(p, false)), 1, p.id);
    assert.match(show(p, true), /這是上課講過的內容。/); assert.match(show(p, false), /跟著投影看，老師會換下一步。/);
  }
  // 逐段揭曉的內容也要全部打開：缺席的人最需要的就是答案。至少要真的檢查到每一種
  const seen = {}, all = type => Object.values(L).flatMap(x => x.pages).filter(p => p.type === type);
  for (const p of all("lesson")) for (const c of p.cards) {
    const html = TOOLS.lesson.student({ ...p, cards: [c] }, { solo: true, ps: () => ({ step: 0 }) });
    if (c.kind === "quiz") assert.ok(!html.includes("<b>?</b>") && c.items.every(it => html.includes(`<b>${env.run("esc")(it.ans)}</b>`)), p.id);
    else if (c.reveal && ["points", "flow", "vs"].includes(c.kind)) {
      const lines = c.kind === "vs" ? [c.left, c.right].flatMap(x => x.lines || []) : c.items;
      for (const it of lines) assert.ok(html.includes(env.run("esc")(it.en || it.zh)), p.id + " " + (it.en || it.zh));
    } else continue;
    seen[c.kind] = true;
  }
  assert.ok(seen.quiz, "有檢查到小測驗"); assert.ok(seen.points || seen.flow || seen.vs, "有檢查到逐段揭曉的卡");
  for (const p of all("rslides")) for (const c of p.cards) {
    const one = { ...p, cards: [c] }, card = html => html.split('<p class="small muted">這是上課')[0].split('<p class="small muted">跟著投影')[0];
    assert.equal(card(TOOLS.rslides.student(one, { solo: true, ps: () => ({ step: 0 }) })), card(TOOLS.rslides.student(one, { ps: () => ({ step: 999 }) })), p.id);
  }
  const deck = { type: "slides", slides: [3, 4, 5] };
  assert.equal(show(deck, true).match(/<img/g).length, 3); assert.match(show(deck, true), /這是上課講過的內容。/);
  assert.equal(show(deck, false).match(/<img/g).length, 1); assert.match(show(deck, false), /老師會換下一張。/);
});

test("課後頁：投票沒交以前看不到老師最後揭曉的內容，交出後才看得到", async () => {
  const probe = await after(); probe.loadAllCourses();
  const [n, p] = Object.entries(probe.run("LESSONS")).flatMap(([k, l]) => l.pages.map(x => [+k, x])).find(([, x]) => x.type === "vote" && x.lines && !x.scope);
  const s = await after({ lesson: n, state: { pages: { [p.id]: { ended: true, step: 9, reveal2: true, duel: { on: true } } } } });
  await s.goto(p.id);
  assert.ok(!s.text().includes(p.lines[0]));
  await s.click(".big-choices button"); await s.flush();
  assert.ok(s.text().includes(p.lines[0]));
  // 揭曉圖：上課時老師沒按過揭曉，交出後也要看得到
  const d = await after(), src = d.run("IMAGES.usbc");
  await d.goto("1-1d"); assert.ok(!d.html().includes(src));
  await d.click(".big-choices button"); await d.flush(); assert.ok(d.html().includes(src));
});

test("課後頁的進度列：要寫的頁交了才算完成，只存草稿、只看過都不算；講解頁看過就算；小組頁是虛線", async () => {
  const s = await after(), cell = id => s.$$(".aft-cells i")[s.run("PASS").pages().indexOf(id)].className.trim();
  await s.goto("1-6"); assert.equal(cell("1-6"), "now");
  await s.goto("1-4"); await s.goto("1-9");
  assert.deepEqual([cell("1-6"), cell("1-4"), cell("1-8"), cell("1-1d"), cell("1-9")], ["", "done", "skip", "", "now"]);
  await s.type("#fb-0", "草稿"); await s.tick(1000); await s.blur();
  await s.goto("1-6"); assert.equal(cell("1-9"), "", "只存草稿");
  await s.click(".big-choices button"); await s.goto("1-9");
  assert.equal(cell("1-6"), "done");
});

test("課後頁：老師沒開放補寫的頁寫明只能看；小組頁只有一種說明，不重複寫；頂列沒有組內角色", async () => {
  const s = await after({ writable: ["1-9"] });
  await s.goto("1-6"); assert.match(s.text(), /這一頁上課時一起做，這裡只能看。/); assert.ok(s.$$(".big-choices button").every(b => b.disabled));
  await s.goto("1-8"); assert.doesNotMatch(s.text(), /這裡只能看/); assert.doesNotMatch(s.text(".st-top"), /送出/);
  for (const lesson of [2, 12]) { const d = await after({ lesson, srv: { groups: { 5: 2 }, ai_ops: { 2: 5 } } }); assert.match(d.text(".st-top"), /課後/); assert.doesNotMatch(d.text(".st-top"), /本節/, String(lesson)); }
});

test("課後頁：Karel Lab 這種視窗開著時，別的地方存了新內容也先不換；關掉後才換", async () => {
  const s = await after(); await s.goto("1-9");
  s.srv.mine = [{ page: "1-9", data: { a: ["另一台寫的"] }, updated_ms: s.now() }];
  const box = s.document.createElement("dialog"); s.document.body.appendChild(box);
  await s.tick(31000); assert.equal(s.$("#fb-0").value, "");
  box.remove(); await s.tick(31000); assert.equal(s.$("#fb-0").value, "另一台寫的");
});

test("課後頁：交出而且公布答案的頁不能再改；截止後全部只能看", async () => {
  const s = await after({ srv: { mine: [{ page: "1-6", data: { choice: "A" }, sent: { choice: "A" }, sent_ms: 1 }] }, state: { pages: { "1-6": { published: true, ended: true, answer: "A" } } } });
  await s.goto("1-6");
  assert.match(s.text(), /已經交出，答案也公布了，不能再改。/);
  assert.ok(s.$$(".big-choices button").every(b => b.disabled));
  s.srv.until = s.now() - 1; await s.tick(31000); await s.goto("1-9");
  assert.match(s.text(), /已截止，只能看。/); assert.match(s.text(".aft-bar"), /已截止/);
  assert.equal(s.$("#fb-0").disabled, true);
});

test("課後頁：不能存的原因照實說明，不說「老師已經結束作答」；草稿留在這台", async () => {
  for (const [error, text] of [["CLOSED", /已經截止，這次沒有送出。/], ["IN_CLASS", /老師正在上這一頁，請到課堂上作答。/], ["READ_ONLY", /這一頁不能再改，這次沒有送出。/], ["NOT_FOUND", /這個連結已經不能用，這次沒有送出。請找老師重新拿。/]]) {
    const s = await after(); await s.goto("1-9");
    s.srv.saveFail = { ok: false, error };
    await s.type("#fb-0", "晚了一步"); await s.tick(1000);
    assert.match(s.text(".status-line"), text, error);
    assert.ok(s.storage.local.keys().some(k => k.startsWith("pending:") && s.storage.local.getItem(k).includes("晚了一步")), error);
  }
});

test("課後頁打不開：每種原因都有說明，不會一直重試；切回來、恢復連線也不會自己查；按「再試一次」才查", async () => {
  const cases = { NOT_FOUND: /這個連結已經不能用，請找老師重新拿。/, CLOSED: /補交已經截止了。/, IN_CLASS: /老師正在上這一頁，請到課堂上作答。/, SERVER: /這個功能還沒開放/ };
  for (const [error, text] of Object.entries(cases)) {
    const s = await after({ srv: { fail: { ok: false, error } } });
    assert.match(s.text(), text, error);
    await s.tick(120000); await s.setHidden(true); await s.setHidden(false); await s.setOnline(true);
    assert.equal(s.rpc.of("lesson_pass_open").length, 1, error);
    s.srv.fail = null;
    await s.click({ text: "再試一次" }); await s.flush();
    assert.match(s.text(), /5 號的課後頁/, error);
  }
});

test("課後頁：連不上網會自己重試；已經打開之後伺服器偶爾出錯，不會把學生趕出畫面", async () => {
  const s = await after({ srv: { fail: { ...NETWORK } } });
  assert.match(s.text(), /連線/);
  s.srv.fail = null; await s.tick(5000);
  assert.match(s.text(), /5 號的課後頁/);
  await s.goto("1-9");
  s.srv.fail = { ok: false, error: "SERVER" }; await s.tick(31000);
  assert.match(s.html(), /<b>1-9<\/b>/); assert.equal(s.$("#netbar").hidden, false);
  s.srv.fail = null; await s.tick(15000);
  assert.equal(s.$("#netbar").hidden, true);
});

test("課後頁：沒事做時 30 秒才查一次；離開頁面不送離開提醒", async () => {
  const s = await after(), n = () => s.rpc.of("lesson_pass_open").length;
  await s.tick(29000); assert.equal(n(), 1);
  await s.setHidden(true); await s.tick(61000); await s.setHidden(false);
  assert.ok(n() <= 4, String(n()));
  await s.fire(s.window, "pagehide");
  assert.equal(s.fetch.calls.length, 0); assert.deepEqual(s.rpc.of("lesson_focus"), []);
  assert.equal(s.$(".focus-note"), null); assert.equal(s.$(".focus-back"), null);
});

test("課後頁：缺席、連原本的組別都找不到的人也打得開，畫面不會寫他是哪一組", async () => {
  for (const group of [2, null]) {
    const s = await after({ srv: { group } });
    assert.match(s.text(), /5 號的課後頁/);
    await s.goto("1-6"); assert.doesNotMatch(s.text(".st-top"), /組/);
    assert.equal(s.$(".big-choices button").disabled, false);
  }
});

test("課後頁：同一個分頁換另一把鑰匙會重新載入", async () => {
  const s = await after();
  await s.fire(s.window, "hashchange");
  assert.equal(s.location.reloads, 1);
});
