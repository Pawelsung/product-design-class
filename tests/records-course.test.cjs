/* 學習紀錄（合併這門課的幾節）與課程成績表（js/records-course.js）：
     選哪幾節、每節用哪一堂；整班分析表、課程成績表（CSV）；每組學習紀錄（列印）。
   都從「資料」分頁真的按下去，看下載的檔案。開關（REC_ON）在測試裡自己打開。
   老師限定的答案是編的：這個 repo 是公開的，不可以換成真的答案。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openStudent, openTeacher, deferred, NETWORK } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
const row = r => ({ id: r.session.id, code: r.session.code, lesson: r.session.lesson, label: r.session.class_label, created_at: r.session.created_at, active: true, classKey: r.session.state.classKey });

/* 同一班的好幾堂課，一堂一天；老師在第 at 堂（預設最後一堂）的「資料」分頁。
   lessons 的每一項是節次，或 { lesson, …classroom 的選項 }。more：清單上多放幾堂。fill(rooms)：打開之前先填作答 */
async function open(lessons, { at = lessons.length - 1, more = [], fill, on = "REC_ON.course = REC_ON.score = true" } = {}) {
  const rooms = lessons.map((o, i) => {
    const { state, ...rest } = typeof o === "object" ? o : { lesson: o };
    const room = classroom({ id: "room-" + i, code: String(1000 + i), seats: 6, label: "八年 1 班", state: { classKey: "k1", ...state }, ...rest });
    room.session.created_at = `2026-01-${String(i + 1).padStart(2, "0")}T04:00:00.000Z`;
    return room;
  });
  if (fill) fill(rooms);
  const files = [], popups = [];
  const t = await openTeacher({
    room: rooms[at],
    before(e) {
      e.window.URL = class extends URL { static createObjectURL(blob) { files.push(blob); return "blob:test" + files.length; } static revokeObjectURL() {} };
      e.window.open = () => { const w = { document: { body: {} }, closed: false, close() { this.closed = true; }, location: { href: "", replace(href) { this.href = href; } } }; popups.push(w); return w; };
      e.rpc.on("lesson_teacher_sessions", () => [...rooms.map(row), ...more]);
      e.rpc.on("lesson_teacher_poll", a => rooms.find(r => r.session.id === a.p_id).handlers.lesson_teacher_poll(a));
    }
  });
  t.run(on);
  await t.click('[data-act="tab"][data-v="data"]');
  await t.flush();
  const btn = kind => t.$(`[data-rc="export"][data-v="${kind}"]`);
  return {
    t, rooms, files, popups, btn,
    // 合併用的請求（控制台自己的輪詢會帶別的參數）
    polls: () => t.rpc.of("lesson_teacher_poll").filter(a => a.p_with_private === false).map(a => a.p_id),
    async csv(kind) {
      const n = files.length;
      await t.click(`[data-rc="export"][data-v="${kind}"]`);
      assert.equal(files.length, n + 1, "下載一份：" + t.text());
      return { name: t.$$("a[download]").at(-1).download, ...table(await files.at(-1).text()) };
    },
    async print(kind) {
      const n = files.length;
      await t.click(`[data-rc="export"][data-v="${kind}"]`);
      assert.equal(files.length, n + 1, "產生一份列印頁：" + t.text());
      assert.equal(popups.at(-1).location.href, "blob:test" + files.length, "在預先打開的視窗裡顯示");
      return files.at(-1).text();
    },
    options: id => t.$$(`#${id} option`).map(o => o.textContent),
    picked: id => t.$$(`#${id} option`).filter(o => o.hasAttribute("selected")).map(o => o.getAttribute("value"))
  };
}
/* 把 CSV 拆成格子。at(座號, 欄名) 拿一格；欄名要剛好有一欄 */
function table(text) {
  const rows = [[""]];
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i], line = rows.at(-1);
    if (quoted) { if (c !== '"') line[line.length - 1] += c; else if (s[i + 1] === '"') { line[line.length - 1] += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") line.push("");
    else if (c === "\r" && s[i + 1] === "\n") { rows.push([""]); i++; }
    else line[line.length - 1] += c;
  }
  const [head, ...body] = rows;
  assert.equal(new Set(head).size, head.length, "欄名不重複：" + head.join("｜"));
  body.forEach(r => assert.equal(r.length, head.length, "每一列的格數和欄名一樣多"));
  return {
    head, seats: body.map(r => +r[0]),
    at(seat, col) { const i = head.indexOf(col); assert.ok(i >= 0, `沒有「${col}」這一欄：${head.join("｜")}`); return body.find(r => +r[0] === seat)[i]; }
  };
}
const SORT = "第1節 Energy Sort 能源分類快打", LAB = "第3節 Gear Lab 齒輪實驗室", ARCADE = "第3節 Energy Arcade 能量接力";
const opened = (...ids) => ({ state: { pages: Object.fromEntries(ids.map(id => [id, { ended: true }])) } });

/* ---------- 選哪幾節、哪一堂 ---------- */
test("能源第 3 節：預設選第 1 到 3 節、每節最近一堂；同一節上過兩次可以改選，別班和別門課的課堂不出現", async () => {
  const other = { label: "八年 2 班", classKey: "k2", created_at: "2026-02-01T04:00:00.000Z", active: true };
  const p = await open([801, 801, 802, 803], { more: [{ ...other, id: "x1", code: "7001", lesson: 802 }, { ...other, id: "x2", code: "7002", lesson: 8101, label: "八年 1 班", classKey: "k1" }] });
  assert.match(p.t.text(), /下課後：學習紀錄（合併這門課的幾節）/);
  assert.match(p.t.text(), /已選 3 節/);
  assert.deepEqual([p.options("rc-from"), p.picked("rc-from"), p.picked("rc-to")], [["第1節", "第2節", "第3節"], ["801"], ["803"]]);
  assert.deepEqual(["rc-pick-801", "rc-pick-802", "rc-pick-803"].map(p.picked), [["room-1"], ["room-2"], ["room-3"]]);
  assert.equal(p.options("rc-pick-801").length, 3, "不使用、比較新的一堂、比較舊的一堂");
  assert.match(p.options("rc-pick-803")[1], /代碼 1003（這一堂）/);
  assert.doesNotMatch(p.t.html(), /7001|7002/);
  await p.t.choose("#rc-pick-801", "room-0");
  await p.csv("sheet");
  assert.deepEqual(p.polls().sort(), ["room-0", "room-2", "room-3"]);
  assert.equal(p.t.rpc.of("lesson_teacher_sessions").length, 1, "重畫很多次，課堂清單只抓一次");
});

test("現在這一節預設用現在這一堂，就算後來又開過一堂；現在這一堂不在清單裡（太舊）也照樣能用", async () => {
  const p = await open([801, 803, 803], { at: 1 });
  assert.deepEqual(p.picked("rc-pick-803"), ["room-1"]);
  const old = await open([801, 803], { on: "" });
  old.t.rpc.on("lesson_teacher_sessions", [row(old.rooms[0])]);
  old.t.run("REC_ON.course = true; render(true)");
  await old.t.flush();
  assert.deepEqual(old.picked("rc-pick-803"), ["room-1"]);
});

test("老師回到較早的一節：預設只到現在這一節，後面上過的不算進來", async () => {
  const p = await open([801, 803, 805], { at: 1 });
  assert.deepEqual([p.picked("rc-from"), p.picked("rc-to")], [["801"], ["803"]]);
  assert.match(p.t.text(), /已選 2 節/);
});

test("改範圍、只選一節、改成不使用；中間那一節沒有課堂時寫出來，不擋匯出", async () => {
  const p = await open([801, 803, 805]);
  assert.match(p.t.html(), /第2節：這一節沒有課堂/);
  assert.match(p.t.html(), /第4節：這一節沒有課堂/);
  const groups = async () => (await p.csv("sheet")).head.filter(h => h.endsWith("組別"));
  assert.deepEqual(await groups(), ["第1節組別", "第3節組別", "第5節組別"]);
  await p.t.choose("#rc-pick-803", "");
  assert.deepEqual(await groups(), ["第1節組別", "第5節組別"]);
  await p.t.choose("#rc-to", "801");
  assert.deepEqual(await groups(), ["第1節組別"]);
  // 選反了：另一頭跟著移到同一節
  await p.t.choose("#rc-from", "805");
  assert.deepEqual([p.picked("rc-from"), p.picked("rc-to")], [["805"], ["805"]]);
  const one = await p.csv("sheet");
  assert.deepEqual(one.head.filter(h => h.endsWith("組別")), ["第5節組別"]);
  assert.equal(one.name, "整班分析表_八年1班_SpintoWinTheEnergyChallenge_第5節.csv", "課程名稱裡檔名不能用的字（冒號）要拿掉");
  await p.t.choose("#rc-pick-805", "");
  assert.ok(["sheet", "score", "teacher", "student"].every(k => p.btn(k).disabled), "一堂都沒選就不能匯出");
});

test("課堂清單讀不到時可以重新讀取；剛好 30 堂才提醒可能沒列完", async () => {
  const p = await open([801, 803], { on: "REC_ON.course = false" });
  p.t.rpc.once("lesson_teacher_sessions", NETWORK);
  p.t.run("REC_ON.course = true; render(true)");
  await p.t.flush();
  assert.match(p.t.text(), /無法讀取課堂清單/);
  const far = Array.from({ length: 28 }, (_, i) => ({ id: "far" + i, code: "1", lesson: 1, label: "別班", classKey: "z", created_at: "2026-01-01T04:00:00.000Z" }));
  p.t.rpc.on("lesson_teacher_sessions", [...p.rooms.map(row), ...far]);
  await p.t.click('[data-rc="reload"]');
  assert.match(p.t.text(), /已選 2 節/);
  assert.match(p.t.text(), /只有全部班級最近的 30 堂/);
  assert.doesNotMatch((await open([801, 803])).t.text(), /30 堂/);
});

test("打開的「用哪一堂」在重畫後保持打開；換一堂課之後選過的都重來", async () => {
  const p = await open([801, 803]);
  p.t.$("#d-rc-pick").open = true;
  await p.t.choose("#rc-pick-801", "");
  assert.equal(p.t.$("#d-rc-pick").open, true);
  assert.match(p.t.text(), /已選 1 節/);
  p.t.run("RC.panel(); T.sid = 'room-0'; T.session = " + JSON.stringify(p.rooms[0].session));
  assert.match(p.t.run("RC.panel()"), /載入這一班的課堂中/);
  assert.equal(p.t.run("RC.error"), "");
});

/* ---------- 整班分析表 ---------- */
const energy = rooms => {
  const [first, , third] = rooms;
  first.answer("p1", "e1-sort", { best: { score: 5, total: 99, ms: 1000 } });
  first.answer("p2", "e1-sort", { best: { score: 0, ms: 1000 } });
  first.answer("p3", "e1-sort", { best: { score: 4, ms: 1000 } }, { sent: false });
  third.answer("p1", "e3-lab", { missions: { fast: { a: 1 }, strong: { a: 1 } } });
  third.answer("p4", "e3-lab", { missions: { fast: { a: 1 }, strong: { a: 1 }, turn: { a: 1 } } }).hidden = true;
};

test("整班分析表：第 1 節和第 3 節的作答在同一列；草稿、隱藏、缺席照實寫，分數在作答的右邊", async () => {
  const p = await open([801, 802, { lesson: 803, groups: { 1: 1, 2: 1, 4: 2, 6: 3 }, state: { roster: [1, 2, 3, 4, 5, 6] } }], { fill: energy });
  const s = await p.csv("sheet"), max = p.t.run('pageById(801, "e1-sort").cards.filter(c => !c.challenge).length');
  assert.match(s.name, /^整班分析表_八年1班_[^\s]+_第1節-第3節\.csv$/);
  assert.deepEqual(s.head.slice(0, 5), ["座號", "第1節組別", "第2節組別", "第3節組別", SORT]);
  assert.equal(s.head[5], `${SORT} 得分（滿分 ${max}）`);
  assert.deepEqual(s.head.slice(-2), ["分數", "備註"]);
  assert.equal(s.at(1, `${SORT} 得分（滿分 ${max}）`), "5");
  assert.equal(s.at(1, `${LAB} 得分（滿分 3）`), "2");
  assert.notEqual(s.at(1, SORT), "");
  assert.doesNotMatch(s.at(1, SORT) + s.at(1, LAB), /草稿|隱藏/, "已送出、沒隱藏的不加標記");
  assert.match(s.at(3, SORT), /^（草稿）/);
  assert.equal(s.at(3, `${SORT} 得分（滿分 ${max}）`), "未交");
  assert.match(s.at(4, LAB), /^（已隱藏）/);
  assert.equal(s.at(4, SORT), "", "有出席沒有作答：留白");
  assert.equal(s.at(5, LAB), "缺席");
  assert.deepEqual([s.at(5, "第1節組別"), s.at(5, "第3節組別")], ["第 2 組", ""]);
  assert.ok(!s.head.some(h => h.startsWith(ARCADE + " 得分")), "沒上到的頁不列得分");
  assert.ok(s.head.includes(ARCADE));
});

test("整班分析表：依組別排序；上到一半才改成缺席的人，交過的作答還在", async () => {
  const p = await open([{ lesson: 801, groups: { 1: 2, 2: 1, 4: 2, 5: 1 }, state: { roster: [1, 2, 3, 4, 5] } }], { fill: ([r]) => r.answer("p3", "e1-sort", { best: { score: 2 } }) });
  const s = await p.csv("sheet");
  assert.deepEqual(s.seats, [2, 5, 1, 4, 3]);
  assert.notEqual(s.at(3, SORT), "缺席");
  assert.equal(s.at(3, s.head.find(h => h.startsWith(SORT + " 得分"))), "2");
});

test("匯出前重抓最新作答；有一節讀不到就整份不匯出，寫出是哪一節，重試就好", async () => {
  const p = await open([801, 802, 803], { fill: energy });
  p.rooms[0].answer("p1", "e1-sort", { best: { score: 7 } });
  assert.equal((await p.csv("sheet")).at(1, SORT + ` 得分（滿分 ${p.t.run('pageById(801, "e1-sort").cards.filter(c => !c.challenge).length')}）`), "7");
  const good = p.rooms[1].handlers.lesson_teacher_poll;
  p.rooms[1].handlers.lesson_teacher_poll = () => NETWORK;
  for (const kind of ["sheet", "score", "teacher", "student"]) {
    const n = p.files.length;
    if (p.btn(kind).disabled) continue;
    await p.t.click(`[data-rc="export"][data-v="${kind}"]`);
    assert.equal(p.files.length, n, kind);
    assert.match(p.t.text(), /無法讀取第2節的最新作答，未匯出/);
  }
  assert.equal(p.popups.at(-1).closed, true, "預先打開的視窗要關掉");
  p.rooms[1].handlers.lesson_teacher_poll = good;
  await p.csv("sheet");
  assert.doesNotMatch(p.t.text(), /未匯出/);
});

test("讀取中按鈕不能再按；等的時候換了課堂或關掉視窗就停下來，不下載", async () => {
  const p = await open([801, 803]), wait = deferred(), real = p.rooms[0].handlers.lesson_teacher_poll;
  p.rooms[0].handlers.lesson_teacher_poll = a => wait.promise.then(() => real(a));
  const click = p.t.click('[data-rc="export"][data-v="teacher"]');
  await p.t.flush();
  assert.match(p.t.text(), /讀取最新作答中/);
  assert.ok(["sheet", "score", "teacher", "student"].every(k => p.btn(k).disabled));
  p.popups[0].closed = true;
  wait.resolve();
  await click; await p.t.flush();
  assert.equal(p.files.length, 0);
  assert.equal(p.btn("sheet").disabled, false);

  const q = await open([801, 803]), hold = deferred(), again = q.rooms[0].handlers.lesson_teacher_poll;
  q.rooms[0].handlers.lesson_teacher_poll = a => hold.promise.then(() => again(a));
  const second = q.t.click('[data-rc="export"][data-v="teacher"]');
  await q.t.flush();
  q.t.run('T.sid = "別堂"');
  hold.resolve();
  await second; await q.t.flush();
  assert.equal(q.files.length, 0);
  assert.equal(q.popups[0].closed, true);
});

test("產生檔案時出錯：寫「匯出失敗」、關掉預先打開的視窗，再按一次就好", async () => {
  const p = await open([803], { fill: ([r]) => r.answer("p1", "e3-lab", { missions: { fast: { a: 1 } } }) });
  p.t.run("var __real = URL.createObjectURL; URL.createObjectURL = () => { throw new Error('壞掉'); }");
  await p.t.click('[data-rc="export"][data-v="teacher"]');
  assert.match(p.t.text(), /匯出失敗，請再按一次匯出按鈕重試/);
  assert.equal(p.popups[0].closed, true);
  assert.equal(p.btn("teacher").disabled, false);
  p.t.run("URL.createObjectURL = __real");
  await p.print("teacher");
  assert.doesNotMatch(p.t.text(), /匯出失敗/);
});

test("瀏覽器擋掉新視窗（iPad）：列印頁改在原本這一頁打開", async () => {
  const p = await open([803]);
  p.t.window.open = () => null;
  await p.t.click('[data-rc="export"][data-v="teacher"]');
  assert.equal(p.files.length, 1);
  assert.deepEqual(plain(p.t.location.navigations), ["blob:test1"]);
});

test("獨立研究：欄名和檔名用「第1週第1節」；只有列出答案的測驗才有得分欄", async () => {
  const p = await open([7011, 7012], { fill([a]) { a.answer("p1", "r11-vote", { a: { 0: 1 } }); } });
  const s = await p.csv("sheet");
  assert.ok(s.head.includes("第1週第1節組別") && s.head.includes("第1週第1節 老師說明之前") && s.head.includes("第1週第2節 小挑戰：哪一種飛得遠（小組）"), s.head.join("｜"));
  assert.match(s.name, /_第1週第1節-第1週第2節\.csv$/);
  assert.equal(s.head.filter(h => h.includes("得分")).length, 1);
});

test("沒有對錯的頁（沒列答案的測驗、自由填寫）就算有人交，兩張表都沒有得分欄", async () => {
  const p = await open([7012, 7022], { fill([a, b]) { a.answer("p1", "r12-why", { a: { 0: 1 } }); b.answer("g1", "r22-group", { q: "自由填寫" }); } });
  const { why, group } = plain(p.t.run(`({ why: pageById(7012, "r12-why").title, group: pageById(7022, "r22-group").title })`));
  const all = await p.csv("sheet"), s = await p.csv("score");
  for (const title of [why, group]) {
    assert.equal(all.head.filter(h => h.includes(title)).length, 1, title + "：只有作答那一欄");
    assert.equal(s.head.filter(h => h.includes(title)).length, 0, title);
  }
  assert.deepEqual([s.at(1, "第1週第2節已交"), s.at(1, "第2週第2節已交")], ["1 / 1 頁", "1 / 1 頁"], "真的有交，只是不計分");
});

/* ---------- 課程成績表 ---------- */
test("課程成績表：沒交不當 0 分，缺席寫「缺席」，得分率和已交頁數手算相同", async () => {
  const p = await open([801, { lesson: 803, groups: { 1: 1, 2: 1, 4: 2, 6: 3 }, state: { roster: [1, 2, 3, 4, 5, 6] } }], { fill: ([a, b]) => energy([a, null, b]) });
  const s = await p.csv("score"), max = p.t.run('pageById(801, "e1-sort").cards.filter(c => !c.challenge).length');
  assert.match(s.name, /^課程成績表_八年1班_[^\s]+_第1節-第3節\.csv$/);
  const sort = `${SORT}（滿分 ${max}）`, lab = `${LAB}（滿分 3）`;
  assert.deepEqual(s.head, ["座號", "組別", sort, lab, "第1節已交", "第3節已交", "得分合計", "滿分合計", "得分率(%)", "已交頁數", "應交頁數", "老師評分", "備註"]);
  assert.deepEqual(s.seats, [1, 2, 3, 4, 5, 6]);
  const line = seat => s.head.slice(1, -2).map(h => s.at(seat, h));
  const pct = (got, all) => String(Math.round(got / all * 1000) / 10);
  assert.deepEqual(line(1), ["第 1 組", "5", "2", "1 / 1 頁", "1 / 1 頁", "7", String(max + 3), pct(7, max + 3), "2", "2"]);
  assert.deepEqual(line(2), ["第 1 組", "0", "未交", "1 / 1 頁", "0 / 1 頁", "0", String(max), "0", "1", "2"], "交了 0 分是 0，不是未交");
  assert.deepEqual(line(3), ["", "未交", "缺席", "0 / 1 頁", "缺席", "0", "0", "", "0", "1"], "只有草稿不計分；缺席不算應交");
  assert.deepEqual(line(4).slice(1, 3), ["未交", "3"]);
});

test("課程成績表：上到一半才改成缺席、但已經交了的人，那一節照寫已交幾頁，不寫「缺席」", async () => {
  const p = await open([{ lesson: 801, groups: { 1: 2, 2: 1, 4: 2, 5: 1 }, state: { roster: [1, 2, 3, 4, 5, 6] } }], { fill: ([r]) => r.answer("p3", "e1-sort", { best: { score: 2 } }) });
  const s = await p.csv("score"), of = seat => ["第1節已交", "已交頁數", "應交頁數", "得分合計"].map(h => s.at(seat, h));
  assert.deepEqual([3, 6, 1].map(of), [["1 / 1 頁", "1", "1", "2"], ["缺席", "0", "0", "0"], ["0 / 1 頁", "0", "1", "0"]]);
});

test("電費猜猜看：先送出「算我家」、再回頭補猜，補猜的題也算進成績；還沒猜完的在備註寫出來", async () => {
  const p = await open([{ lesson: 802, page: "e2-bill" }]), room = p.rooms[0];
  const s = await openStudent({ room, seat: 3 }), pick = i => s.click(`[data-op="q"][data-i="${i}"]`).then(() => s.click('[data-op="pick"][data-v="a"]')); // 三題的正確答案都是 a
  await pick(0);
  await s.click('[data-op="tab"][data-v="mine"]');
  for (const [id, v] of [["#eb-name", "冷氣"], ["#eb-w", "900"], ["#eb-h", "4"]]) await s.type(id, v);
  await s.click('[data-op="send"]');
  const col = "第2節 Which Costs More? 電費猜猜看（滿分 3）", get = async () => { const c = await p.csv("score"); return [c.at(3, col), c.at(3, "備註")]; };
  assert.deepEqual(await get(), ["1", "第2節 Which Costs More? 電費猜猜看：只猜 1 題"]);
  await s.click('[data-op="tab"][data-v="guess"]');
  await pick(1); await pick(2);
  await s.tick(900);
  assert.equal(room.row("e2-bill", "p3").sent.guesses.length, 1, "補猜的只存成草稿");
  assert.deepEqual(await get(), ["3", ""]);
});

test("競賽成績只登錄一部分：分數照算，兩張表的備註都寫還有幾項沒登錄；登錄齊的和沒登錄的留白", async () => {
  const p = await open([{ lesson: 806, groups: { 1: 1, 2: 2, 3: 3, 4: 4 }, state: { pages: { "e6-race": { scores: { 1: { dist: 300 }, 2: { wind: 0 }, 3: { wind: 120, dist: 100, time: 12, body: "C", fan: "D" } } } } } }]);
  for (const kind of ["score", "sheet"]) {
    const s = await p.csv(kind), notes = [1, 2, 3, 4].map(n => s.at(n, "備註"));
    assert.deepEqual(notes, ["第6節 Contest Board 競賽計分板（小組）：還有 4 項沒登錄", "第6節 Contest Board 競賽計分板（小組）：還有 3 項沒登錄", "", ""], kind);
  }
});

test("課程成績表：先預測的頁照列、不進合計；改過沒重交用上次送出的", async () => {
  const p = await open([8101], { fill([r]) {
    const quiz = id => r.answer("p1", id, { a: {} });
    quiz("kl1-guess"); quiz("kl1-check");
    r.answer("p1", "kl1-1", { code: "x", result: "3 / 4 通過" });
    r.row("kl1-1", "p1").data = { code: "y", result: "0 / 4 通過" };
    r.answer("p2", "kl1-1", { code: "x", result: "示範作答" });
  } });
  const s = await p.csv("score"), guess = s.head.find(h => h.includes("先預測，再執行"));
  assert.match(guess, /（預測，不計入合計）$/);
  assert.equal(s.at(1, guess), "0");
  const karel = s.head.find(h => h.includes("登上階梯"));
  assert.equal(s.at(1, karel), "3");
  assert.equal(s.at(2, karel), "已交", "認不得的結果不當 0 分");
  const check = +/滿分 (\d+)/.exec(s.head.find(h => h.includes("檢查一下")))[1];
  assert.equal(s.at(1, "滿分合計"), String(4 + check));
  assert.equal(s.at(1, "得分合計"), "3");
  assert.equal(s.at(1, "已交頁數"), "3");
});

test("課程成績表：小組分數只給那一節出席的組員；競賽成績計入得分，不算進已交和應交；沒登錄留白", async () => {
  const p = await open([
    { lesson: 804, groups: { 1: 1, 2: 1, 4: 2 }, state: { roster: [1, 2, 3, 4], baseGroups: { 1: 1, 2: 1, 3: 1, 4: 2 } } },
    { lesson: 806, groups: { 1: 1, 3: 1, 4: 2 }, state: { roster: [1, 2, 3, 4], baseGroups: { 1: 1, 2: 1, 3: 1, 4: 2 }, pages: { "e6-race": { scores: { 1: { wind: 0 } } } } } }
  ], { fill([a]) { a.answer("g1", "e4-build", { done: ["不存在的步驟"], at: 1 }); } });
  p.rooms[0].row("e4-build", "g1").sent.done = plain(p.t.run('pageById(804, "e4-build") ? pageById(804, "e4-build").steps.slice(0, 2).map(s => s.id) : []'));
  const s = await p.csv("score"), build = s.head.find(h => h.includes("組裝闖關（小組）")), race = s.head.find(h => h.includes("競賽計分板（小組）（滿分 20）"));
  assert.deepEqual([1, 2, 3, 4].map(n => s.at(n, build)), ["2", "2", "缺席", "未交"]);
  const got = s.at(1, race);
  assert.match(got, /^\d+$/);
  assert.deepEqual([1, 2, 3, 4].map(n => s.at(n, race)), [got, "缺席", got, ""]);
  assert.equal(s.at(1, "得分合計"), String(2 + +got));
  assert.deepEqual([s.at(1, "已交頁數"), s.at(1, "應交頁數")], ["1", "1"]);
  assert.equal(s.at(2, "組別"), "第 1 組", "組別看最後一節的完整分組");
  // 整班分析表：競賽只有得分欄，不寫未交
  const all = await p.csv("sheet");
  assert.equal(all.head.filter(h => h.includes("競賽計分板")).length, 1);
  assert.equal(all.at(4, all.head.find(h => h.includes("競賽計分板"))), "");
});

test("課程成績表：口說加分另外一欄，不進合計；朗讀沒有對錯，不列分數欄", async () => {
  const p = await open([{ lesson: 801, groups: { 1: 1, 2: 2 }, state: { pages: { "e1-read": { ended: true, scores: { 1: [{ c: "y", vol: false }, { c: "p", vol: false }] } } } } }],
    { fill([r]) { r.answer("p1", "e1-read", { done: [], tries: {} }); } });
  const s = await p.csv("score"), cols = s.head.filter(h => h.includes("例句朗讀"));
  assert.deepEqual(cols, ["第1節 Read Aloud 例句朗讀 口說加分（不計入合計）"]);
  assert.deepEqual([s.at(1, cols[0]), s.at(2, cols[0])], ["4", ""]);
  assert.deepEqual([s.at(1, "得分合計"), s.at(1, "滿分合計"), s.at(1, "得分率(%)"), s.at(1, "第1節已交")], ["0", "0", "", "1 / 1 頁"]);
});

test("全班都還沒交的頁也列在成績表（寫未交）；課程成績表的按鈕跟著自己的開關", async () => {
  const p = await open([{ lesson: 803, ...opened("e3-lab") }]);
  const s = await p.csv("score");
  assert.equal(s.at(1, LAB), "未交");
  p.t.run("REC_ON.score = false; render(true)");
  assert.equal(p.btn("score"), null);
  assert.ok(p.btn("sheet"));
});

/* ---------- 產品設計的課程成績表 ---------- */
test("產品設計：學習紀錄照舊，後面多一塊課程成績表；對錯和整班分析表一致，沒有答案時寫「已交」", async () => {
  const rows = v => Array.from({ length: 6 }, () => ({ v }));
  const priv = { "1-6": { answer: "編的甲" }, "1-7": { answers: [...rows("對").slice(0, 4), ...rows("籠統").slice(0, 2)] } };
  for (const key of [priv, {}]) {
    const p = await open([{ lesson: 1, priv: key }, { lesson: 2, priv: key }], { at: 0, fill([a]) {
      a.answer("g1", "1-5", {}, { sent: false }).attempts = [{ n: 1, orderOk: false, descOk: true, ms: 1 }, { n: 2, orderOk: true, descOk: true, ms: 1 }];
      a.answer("g2", "1-5", {}, { sent: false }).attempts = [{ n: 1, orderOk: false, descOk: true, ms: 1 }];
      a.answer("p1", "1-6", { choice: "編的甲" }); a.answer("p2", "1-6", { choice: "編的乙" });
      a.answer("g1", "1-7", { rows: rows("對") });
      a.answer("p1", "1-1a", { choice: "沒有對錯的投票" });
    } });
    assert.match(p.t.text(), /學習紀錄（第 1、2 節合併）.*下課後：課程成績表.*下課後：離開紀錄/s);
    assert.equal(p.btn("sheet"), null, "整班分析表仍是原本那一塊的");
    assert.match(p.t.text(), /已選 2 節/);
    const s = await p.csv("score"), cols = s.head.filter(h => h.startsWith("第1節 "));
    assert.match(s.name, /^課程成績表_八年1班_產品設計的流程_第1節-第2節\.csv$/);
    assert.equal(cols.length, 3, "只有 1-5、1-6、1-7：" + cols.join("｜"));
    const get = seat => cols.map(c => s.at(seat, c));
    if (key === priv) { assert.deepEqual([get(1), get(2), get(4)], [["1", "1", "4"], ["1", "0", "4"], ["未交", "未交", "未交"]]); assert.equal(s.at(1, "得分合計"), "6"); }
    else { assert.deepEqual(get(1), ["1", "已交", "已交"]); assert.equal(s.at(1, "滿分合計"), "1"); }
  }
});

/* ---------- 每組學習紀錄 ---------- */
test("合併同一組：組員完全相同才合成一份，組號可以不同；第三節換了組就分開", () => {
  const env = createEnv({ page: "teacher" });
  const teams = plain(env.run(`RC.teams([{ lesson: 801, map: { 1: 1, 2: 1, 3: 2, 4: 2 } }, { lesson: 802, map: { 1: 2, 2: 2, 3: 1, 4: 1 } }, { lesson: 803, map: { 1: 1, 2: 1, 3: 1, 4: 2 } }])`));
  assert.deepEqual(teams, [
    { members: [1, 2], groups: { 801: 1, 802: 2 } }, { members: [3, 4], groups: { 801: 2, 802: 1 } },
    { members: [1, 2, 3], groups: { 803: 1 } }, { members: [4], groups: { 803: 2 } }]);
  // 兩節時和產品設計用的 lessonTeams 相同
  const two = plain(env.run("lessonTeams({ 1: 1, 2: 1, 3: 2 }, { 1: 2, 2: 2, 3: 3 })"));
  assert.deepEqual(plain(env.run("RC.teams([{ lesson: 1, map: { 1: 1, 2: 1, 3: 2 } }, { lesson: 2, map: { 1: 2, 2: 2, 3: 3 } }])")), two);
});

const research = [
  { lesson: 7021 },
  { lesson: 7022, groups: { 1: 1, 2: 1, 4: 2, 5: 2, 6: 2 }, state: { baseGroups: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 }, pages: { "r22-group": { ended: true } } } }
];
async function openResearch() {
  return open(research, { fill([a, b]) {
    a.answer("p1", "r21-grid", { grid: ["個人作答甲"] });
    b.answer("g1", "r22-group", { q: "小組作答甲<script>alert(1)</script>" });
    b.answer("g2", "r22-group", { q: "小組草稿乙" }, { sent: false });
    b.answer("g1", "r22-peer", { "tip@2": "被隱藏的作答" }).hidden = true;
    b.answer("p4", "r22-fb", { a: "私人回饋丙" });
  } });
}

test("老師版：一組一份，個人、草稿、隱藏、請假都列；作答裡的 <script> 照文字顯示", async () => {
  const p = await openResearch(), html = await p.print("teacher");
  assert.equal(html.match(/<section>/g).length, 2);
  assert.match(html, /<h1>八年 1 班　第 1 組　學習紀錄<\/h1>/);
  assert.match(html, /出席：1、2｜請假：3/);
  for (const s of ["個人作答甲", "小組草稿乙", "被隱藏的作答", "私人回饋丙", "（草稿，沒有送出）", "（老師隱藏）"]) assert.ok(html.includes(s), s);
  assert.ok(html.includes("小組作答甲&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("<script>alert(1)"));
  assert.match(html, /<div class="rs-sum">/, "用各題自己的排版，不是一行摘要");
  assert.match(html, /\.rs-sum b\{display:block/);
  assert.ok(html.includes('<b>1 號</b>　<div class="rs-sum">'), "已送出、沒隱藏的作答前面沒有標記");
  assert.equal(html.match(/（草稿，沒有送出）/g).length, 1);
  assert.equal(html.match(/（老師隱藏）/g).length, 1);
});

test("送出後又改、還沒重交：列印和整班分析表都用送出的那一份，不會把沒交的草稿印出來", async () => {
  const p = await openResearch();
  p.rooms[1].row("r22-group", "g1").data = { q: "送出後又改的草稿" };
  for (const text of [await p.print("student"), await p.print("teacher")]) {
    assert.ok(text.includes("小組作答甲"));
    assert.ok(!text.includes("又改的草稿"));
  }
  await p.csv("sheet");
  const csv = await p.files.at(-1).text();
  assert.ok(csv.includes("小組作答甲") && !csv.includes("又改的草稿"));
});

const sections = html => html.split("<section>").slice(1);
const count = (s, what) => s.split(what).length - 1;

test("標題和節次：兩節組號相同只寫一次；組號不同就兩節都寫；只在一節出現的組只印那一節", async () => {
  const p = await open([{ lesson: 7021, groups: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 5 } }, { lesson: 7022, groups: { 1: 2, 2: 2, 3: 1, 4: 3, 5: 5 } }]);
  const list = sections(await p.print("teacher")).map(s => [/<h1>八年 1 班　(.+?)　學習紀錄<\/h1>/.exec(s)[1], /組員座號 ([\d、]+)/.exec(s)[1], count(s, "<h2>")]);
  assert.deepEqual(list, [
    ["第2週第1節第 1 組、第2週第2節第 2 組", "1、2", 2], ["第2週第1節第 2 組", "3、4", 1], ["第 5 組", "5", 2],
    ["第2週第2節第 1 組", "3", 1], ["第2週第2節第 3 組", "4", 1]]);
});

test("沒上到的頁不列；上到但這一組沒作答，老師版寫「沒有作答」、學生版寫「沒有送出」", async () => {
  const p = await open([research[1]]), of = async (kind, text) => sections(await p.print(kind)).map(s => [count(s, 'class="q"'), count(s, text)]);
  assert.deepEqual(await of("student", "沒有送出"), [[1, 1], [1, 1]], "7022 有好幾個小組頁，只上到 r22-group");
  assert.deepEqual(await of("teacher", "沒有作答"), [[1, 1], [1, 1]]);
  p.rooms[0].answer("g1", "r22-group", { q: "寫了" });
  assert.deepEqual(await of("student", "沒有送出"), [[1, 0], [1, 1]]);
  assert.deepEqual(await of("teacher", "沒有作答"), [[1, 0], [1, 1]]);
});

test("先改成缺席、之後又重新分過組：不屬於任何一組的學生另外列一份，交過的個人作答還在；學生版沒有這一份", async () => {
  // 開課時 3 號在第 1 組；現在的分組和 baseGroups 不同，fullGroups 只回現在的分組
  const base = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 }, moved = { groups: { 1: 2, 2: 1, 4: 2, 5: 1, 6: 2 }, state: { roster: [1, 2, 3, 4, 5, 6], absent: [3], baseGroups: base } };
  const p = await open([{ lesson: 7021, ...moved }, { lesson: 7022 }], { fill([a, b]) {
    a.answer("p3", "r21-grid", { grid: ["缺席的人交過的"] }); a.answer("p1", "r21-grid", { grid: ["一號的"] });
    b.answer("g1", "r22-group", { q: "小組的" });
  } });
  const html = await p.print("teacher"), last = sections(html).at(-1);
  assert.match(last, /<h1>八年 1 班　沒有分到組的學生　學習紀錄<\/h1><p class="m">[^<]*｜座號 3<\/p>/);
  assert.match(last, /｜請假：3<\/p>/);
  assert.match(last, /<b>3 號<\/b>[\s\S]*缺席的人交過的/);
  assert.equal(count(last, "<h2>"), 1, "只列他沒有組的那一節");
  assert.equal(count(html, "缺席的人交過的"), 1);
  assert.ok(!last.includes("一號的"));
  assert.ok(!(await p.print("student")).includes("沒有分到組"));
  // 沒有重新分組時照舊：缺席的人留在原本那一組，不多一份
  const same = await open([{ lesson: 7021, groups: { 1: 1, 2: 1, 4: 2, 5: 2, 6: 2 }, state: moved.state }], { fill: ([a]) => a.answer("p3", "r21-grid", { grid: ["缺席的人交過的"] }) });
  const old = await same.print("teacher");
  assert.equal(sections(old).length, 2);
  assert.match(sections(old)[0], /缺席的人交過的/);
  assert.ok(!old.includes("沒有分到組"));
});

test("學生版：小組頁標成只給老師看（private）時不列", async () => {
  const p = await openResearch();
  p.t.run('pageById(7022, "r22-group").private = true'); // 現在的教材沒有這種頁，先擋著
  assert.ok(!(await p.print("student")).includes("小組作答甲"));
  assert.ok((await p.print("teacher")).includes("小組作答甲"));
});

test("學生版：只有已送出的小組作答，沒有草稿、隱藏的、個人頁", async () => {
  const p = await openResearch(), html = await p.print("student");
  assert.ok(html.includes("小組作答甲"));
  for (const s of ["個人作答甲", "小組草稿乙", "被隱藏的作答", "私人回饋丙", "今天的回饋", " 號</b>", "（老師版）"]) assert.ok(!html.includes(s), s);
  assert.match(html, /沒有送出/);
  assert.ok(!html.includes(p.t.run("LESSONS[7021].title")), "沒有小組頁的那一節不列");
});

test("列印頁的字體跟著全站的 --font，不另外寫死", async () => {
  const p = await open([803]);
  p.t.window.getComputedStyle = () => ({ getPropertyValue: k => k === "--font" ? ' "ZevHeiTC-N Web", sans-serif' : "" });
  p.t.run('getComputedStyle = window.getComputedStyle');
  assert.match(await p.print("teacher"), /body\{font-family:"ZevHeiTC-N Web", sans-serif;/);
});

test("老師版列出競賽成績；學生版不列", async () => {
  const p = await open([{ lesson: 806, state: { pages: { "e6-race": { scores: { 1: { wind: 0 } } } } } }], { fill([r]) { r.answer("g1", "e6-show", { lines: [{ text: "This is our car." }] }); } });
  const teacher = await p.print("teacher");
  assert.match(teacher, /競賽計分板<\/h3><p>得分 \d+ \/ 20<span class="m">（還有 3 項沒登錄）/);
  assert.match(teacher, /This is our car\./);
  const student = await p.print("student");
  assert.match(student, /This is our car\./);
  assert.doesNotMatch(student, /競賽計分板/);
});

test("選到的節次都沒有小組頁（Karel、能源第 1 到 3 節）：發給學生的按鈕不能按，寫出原因；加進有小組頁的一節就可以", async () => {
  for (const list of [[8101, 8102], [801, 802, 803]]) {
    const p = await open(list);
    assert.equal(p.btn("student").disabled, true, list.join());
    assert.equal(p.btn("teacher").disabled, false);
    assert.match(p.t.text(), /這幾節沒有小組作答/);
  }
  const p = await open([803, 804]);
  assert.equal(p.btn("student").disabled, false);
  await p.t.choose("#rc-to", "803");
  assert.equal(p.btn("student").disabled, true);
});

test("教材在背景載不到：按鈕先留著，抓完才發現沒有小組頁，就關掉視窗並寫出原因", async () => {
  const p = await open([801, 803], { on: "{ REC_ON.course = true; const real = CourseLoader.ensure; let n = 0; CourseLoader.ensure = x => n++ ? real(x) : Promise.resolve(false); }" });
  assert.equal(p.btn("student").disabled, false);
  await p.t.click('[data-rc="export"][data-v="student"]');
  assert.equal(p.files.length, 0);
  assert.equal(p.popups[0].closed, true);
  assert.match(p.t.text(), /這幾節沒有小組作答/);
});

/* ---------- 所有課程 ---------- */
test("所有課程：每一頁都用示範作答填滿，四種匯出都做得出來；學生版不會有附答案的測驗", async () => {
  for (const lessons of [[801, 802, 803, 804, 805, 806], [7011, 7012, 7021, 7022, 7031, 7032, 7041, 7042, 7051, 7052, 7061, 7062, 7071, 7072, 7081, 7082], [8101, 8102, 8103, 8104, 8105, 8106, 8107, 8108]]) {
    const p = await open(lessons);
    for (const [i, n] of lessons.entries()) {
      await p.t.loadLesson(n);
      for (const page of plain(p.t.run(`LESSONS[${n}].pages.filter(answerable).map(p => [p.id, scoreScope(p), p.type, !!p.private])`))) {
        const [id, scope, type, priv] = page;
        assert.ok(!(scope === "g" && type === "rquiz" && !priv), `${n} ${id}：小組測驗會把答案印給學生，要先擋掉`);
        p.t.context.__room = p.rooms[i].session;
        const data = p.t.run(`(() => { const p = pageById(${n}, "${id}"); try { return toolOf(p)?.demo?.(p, { g: 1, seat: 1, state: __room.state, session: __room, groups: __room.groups }) || null; } catch { return null; } })()`);
        p.rooms[i].answer(scope === "g" ? "g1" : "p1", id, data && !(data instanceof Promise) ? data : { text: "看不懂的作答" });
      }
    }
    const s = await p.csv("score");
    assert.ok(+s.at(1, "已交頁數") > 0);
    assert.equal(s.at(1, "已交頁數"), s.at(1, "應交頁數"));
    assert.ok(+s.at(1, "得分合計") <= +s.at(1, "滿分合計"));
    const all = await p.csv("sheet");
    assert.ok(!all.head.concat(s.head).some(h => /undefined|null|NaN/.test(h)));
    const html = await p.print("teacher");
    assert.doesNotMatch(html, /undefined|\[object|NaN/);
    if (!p.btn("student").disabled) assert.doesNotMatch(await p.print("student"), /undefined|\[object|NaN/);
  }
});
