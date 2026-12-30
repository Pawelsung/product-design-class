/* HTML 對照：把每一門課每一頁的學生頁、控制台、投影畫一遍，輸出的 HTML 要和 tests/fixtures/html-hash.json 記的一字不差。
   用來確認「只改寫、只搬移程式，畫面不變」（改成動作表、拆檔）。這段期間 fixture 不准更新：測試失敗就是程式改壞了。

   走到的畫面：還沒進課堂的畫面、學生頁（代表與組員、各種階段、每一步、課後頁）、控制台（四個分頁、每個面板、提詞與便條的編輯）、
   投影、臨時畫板、備課試上，以及現在關著的新功能（REC_ON、MAKEUP、TRY_ENTRY）打開之後的樣子。
   只畫，不按按鈕；按下去會發生什麼事由別的測試管。沒有走到的：作品牆裡真的圖、錄好音才有的播放器、印出來的學習紀錄、QR code（測試不載 js/vendor/）。
   時區、時間、亂數、toLocaleString 都固定，在台灣或 UTC 的電腦上、不同版本的 Node 結果都一樣。

   fixture：每一頁一行，每個畫面 3 個字（sha256 的開頭），照走的順序接在一起；acts 是走的時候看到的按鈕名稱（data-act），
   tests/click-actions.test.cjs 用它檢查每顆按鈕都有人處理，包含名稱是組出來的那幾顆（例如底部主按鈕）。

   失敗時看到底哪裡不同：把舊版和新版的 HTML 各寫到一個資料夾再比（HTML_SNAPSHOT_ONLY 選填，只寫名稱有這幾個字的）
     git worktree add /tmp/old <舊版的 commit>          # 舊版沒有這個測試檔就複製一份過去
     (cd /tmp/old && HTML_SNAPSHOT_DIR=/tmp/a HTML_SNAPSHOT_ONLY="控制台 801" node --test tests/html-snapshot.test.cjs)
     HTML_SNAPSHOT_DIR=/tmp/b HTML_SNAPSHOT_ONLY="控制台 801" node --test tests/html-snapshot.test.cjs
     diff -r /tmp/a /tmp/b

   真的要改畫面、教材或這裡的走法時，重新產生 fixture（先確認不同的地方都是自己要改的）：
     HTML_SNAPSHOT_UPDATE=1 node --test tests/html-snapshot.test.cjs */
process.env.TZ = "Asia/Taipei"; // 要在載入任何東西之前：畫面上的時刻用的是本地時間
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { createEnv, classroom, openStudent, openTeacher, FakeStorage, NETWORK } = require("./helpers/env.cjs");
const { openDemo } = require("../tools/check-rpc-contract.cjs");

const FIXTURE = path.join(__dirname, "fixtures/html-hash.json");
const { HTML_SNAPSHOT_UPDATE: UPDATE, HTML_SNAPSHOT_DIR: DIR, HTML_SNAPSHOT_ONLY: ONLY } = process.env;
const HASH = 3; // 每個畫面留幾個字：3 個字是 18 個位元，改了卻剛好一樣的機會是 26 萬分之一
const plain = v => JSON.parse(JSON.stringify(v));

/* ---------- 記錄與比對 ---------- */
const views = {};                                        // 哪裡（"控制台 801"）→ 哪一頁 → [[狀態, 雜湊]]
const acts = { teacher: new Set(), student: new Set() }; // 畫面上出現過的 data-act
const safe = s => s.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 80);
function take(where, page, state, html, role) {
  const list = (views[where] ||= {})[page] ||= [];
  assert.ok(!list.some(([name]) => name === state), `${where} ${page} 有兩個畫面都叫「${state}」，失敗時會分不出來`);
  list.push([state, createHash("sha256").update(html).digest("base64url").slice(0, HASH)]);
  for (const m of html.matchAll(/ data-act="([^"]*)"/g)) acts[role].add(m[1]);
  if (DIR && (!ONLY || `${where} ${page}`.includes(ONLY))) {
    const dir = path.join(DIR, safe(where), safe(page));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${String(list.length).padStart(3, "0")}_${safe(state)}.html`), html.replaceAll("><", ">\n<")); // 標籤之間換行，diff 才看得懂
  }
}
const joined = list => list.map(([, hash]) => hash).join("");
const saved = () => JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
/* 和 fixture 比，回傳不同的地方。now：{ 頁 → [[狀態, 雜湊]] }，old：{ 頁 → 接起來的雜湊 } */
function differences(where, now, old) {
  if (!old) return [`${where}：fixture 裡沒有`];
  const out = Object.keys(old).filter(page => !now[page]).map(page => `${where} ${page}：這一頁沒有畫到`);
  for (const [page, list] of Object.entries(now)) {
    const was = old[page], had = (was || "").length / HASH;
    if (was === joined(list)) continue;
    if (was === undefined) out.push(`${where} ${page}：fixture 裡沒有這一頁`);
    else if (had !== list.length) out.push(`${where} ${page}：原本 ${had} 個畫面，現在 ${list.length} 個`);
    else list.forEach(([state, hash], i) => { if (was.slice(i * HASH, (i + 1) * HASH) !== hash) out.push(`${where} ${page}：${state}`); });
  }
  return out;
}

/* ---------- 固定的資料 ---------- */
const GROUPS = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 };
const STATES = [["還沒開始", {}], ["開放", { open: true }], ["已結束", { ended: true }], ["已公布", { ended: true, published: true }]];
/* 只改開放、結束、公布走不到的階段。x：這一頁的狀態；edit：改這一頁的作答 */
const MORE = {
  cards: [["第二段", { seg: 2 }]],
  aicompare: [["還沒交給全組", {}, d => { d.ai.handed = false; delete d.judge; }]],
  glove: [["第一輪", { round: 1, phase: "r1" }], ["復位", { round: 1, phase: "reset" }], ["第二輪", { round: 2, phase: "r2" }]],
  rshow: [["第 2 組上台", { now: "2" }]]
};
/* 這一頁老師最多要按幾次「下一步」。內建的頁用最多的那一種估，多按的畫面不變 */
function stepsOf(tool, p) {
  const s = tool && tool.steps && tool.steps(p, {});
  return s ? s.total : Math.max(0, ...[p.lines, p.rows, p.pair, p.intro3, p.slides].map(a => Array.isArray(a) ? a.length + 3 : 0));
}
/* 每一節的全班作答：示範模式的「模擬全班作答」，亂數固定 */
let samples;
const answers = () => samples ||= (async () => {
  let a = 7;
  const desk = openDemo({ random: () => (a = (a * 16807) % 2147483647) / 2147483647 }), rows = {};
  desk.loadAllCourses();
  const { LESSONS, PRODUCTS } = desk.run("({ LESSONS, PRODUCTS })"), products = { 1: PRODUCTS[0], 2: PRODUCTS[1] };
  for (const n of Object.keys(LESSONS)) {
    const s = await desk.call("lesson_create", { p_lesson: +n, p_label: "測試班", p_seats: 6, p_groups: GROUPS, p_reps: {}, p_ai: {}, p_state: { products, pages: {} } });
    desk.run("DEMO_SIM").fill(s.id);
    rows[n] = (await desk.call("lesson_teacher_poll", { p_id: s.id })).responses;
  }
  return { rows, products };
})();
/* 發下去給大家互評的作答（老師按「發下各組作答」寫進課堂狀態的那一份） */
const shareOf = (p, rows) => p.peer ? { share: Object.fromEntries([1, 2].map(g => [g, (rows.find(r => r.page === p.peer.from && r.owner === "g" + g) || {}).sent || {}])) } : {};
/* toLocaleString 的格式每一版 Node 不一定一樣：換成固定的寫法 */
const fixLocale = env => env.run(`Date.prototype.toLocaleString = function () { return [this.getFullYear(), this.getMonth() + 1, this.getDate()].join("/") + " " + this.toTimeString().slice(0, 8); }`);
/* 網站自己組的字串（render 記下來的 lastHTML）和放進畫面之後的樣子都要一樣：後者多了展開哪幾塊、倒數、進場動畫這些 */
const htmlOf = (env, app) => env.run("lastHTML") + "\n----\n" + app.innerHTML;

/* ---------- 學生頁 ---------- */
async function walkStudent() {
  const { rows, products } = await answers();
  const s = await openStudent({ room: classroom({ lesson: 1, page: "1-1", groups: GROUPS }), seat: 1, random: 0.5 });
  s.loadAllCourses(); s.rpc.fallback(NETWORK); fixLocale(s);
  const { S, LESSONS, TOOLS } = s.run("({ S, LESSONS, TOOLS })"), app = s.$("#app");
  const reset = s.run("() => { S.local = {}; S.status = {}; clearToolLocal(); }");
  /* have："" 什麼都還沒有、"before" 別頁都寫好了只差這一頁、"all" 這一頁也交了。rep：這一組誰是代表（也是 AI 操作員） */
  const put = (n, p, x, have, { rep = 1, edit, state } = {}) => {
    reset();
    const all = plain(rows[n]).filter(r => have === "all" || (have && r.page !== p.id));
    if (edit) all.filter(r => r.page === p.id).forEach(r => { edit(r.data); edit(r.sent); });
    S.mine = all.filter(r => r.owner === "p1"); S.grp = all.filter(r => r.owner === "g1");
    S.voices = all.filter(r => r.page === "2-6" && /^p[123]$/.test(r.owner)).map(r => r.sent);
    Object.assign(S.session, {
      lesson: +n, ai_ops: { 1: rep }, reps: Object.fromEntries([p.slot || p.id, p.slot2].filter(Boolean).map(k => [k, { 1: rep }])),
      state: { page: p.id, pages: { [p.id]: { ...(have ? shareOf(p, rows[n]) : {}), ...x } }, focus: { off: true }, ...(have ? { products } : {}), ...state }
    });
    s.run("render(true)");
  };
  const WHO = { "": "什麼都沒有", before: "只差這一頁", all: "這一頁也交了" };
  for (const n of Object.keys(LESSONS)) for (const p of LESSONS[n].pages) {
    const shot = state => take("學生頁 " + n, p.id, state, htmlOf(s, app), "student");
    for (const [name, x] of STATES) for (const have of ["", "before", "all"]) { put(n, p, x, have); shot(`${name}・${WHO[have]}`); }
    for (const [name, x, edit] of MORE[p.type] || []) for (const have of ["before", "all"]) { put(n, p, { open: true, ...x }, have, { edit }); shot(`${name}・${WHO[have]}`); }
    for (const have of ["before", "all"]) { put(n, p, { open: true }, have, { rep: 2 }); shot(`不是代表・${WHO[have]}`); }
    for (let step = 1; step <= stepsOf(TOOLS[p.type], p); step++) { put(n, p, { open: true, step }, ""); shot(`第 ${step} 步`); }
  }
  // 和課程無關的提示：倒數、點將、離開提醒、補交按鈕、送出的各種結果、斷線
  const [p, q] = ["1-6", "1-9"].map(id => LESSONS[1].pages.find(x => x.id === id)), shot = state => take("學生頁 提示", p.id, state, htmlOf(s, app), "student");
  const open = (x, o) => put(1, p, { open: true, ...x }, "", o), now = s.now();
  open({}, { state: { timer: { end: now + 25000, total: 60 } } }); shot("倒數剩 25 秒");
  for (const [name, pick] of [["點到我", { seat: 1, g: 1, color: "green" }], ["點到同組的人", { seat: 2, g: 1 }], ["點到別組", { seat: 4, g: 2 }]]) { open({}, { state: { pick: { page: p.id, ...pick } } }); shot(name); }
  open({}, { state: { focus: { show: "seat", free: {} } } }); shot("開著離開提醒");
  open({}, { state: { focus: { show: "seat", free: { [p.id]: true } } } }); shot("這一頁可以離開");
  s.run("MAKEUP.late = true");
  const late = { pages: { [p.id]: { open: true }, [q.id]: { open: true, late: true, lateAt: 1 } } };
  open({}, { state: late }); shot("別頁還能補交");
  S.linger = q.id; s.run("render(true)"); shot("正在補交別頁");
  S.linger = null; s.run("MAKEUP.late = false");
  for (const st of ["draft", "saving", "sending", "local", "unsaved", ...["CLOSED", "NOT_REP", "NOT_AI", "AI_LOCKED", "NETWORK", "其他"].map(e => "error:" + e)]) {
    open(); S.status[s.run("dkey(curPage())")] = st; s.run("render(true)"); shot("狀態 " + st);
  }
  S.net = false; open(); shot("斷線"); S.net = true;
}
/* 課後頁（缺席補課、課後回看）：開關還關著，這裡先打開 */
async function walkAfter() {
  const { rows, products } = await answers();
  const open = async (n, mine, { over, refuse } = {}) => {
    const s = createEnv({
      page: "student", search: "#p=KEY", random: 0.5, localStorage: { "lesson-device": "device-1" },
      scripts: { transform: (file, src) => file === "js/makeup.js" ? src.replace("pass: false", "pass: true") : src },
      before(e) {
        const until = e.now() + (over ? -1 : 3 * 86400000);
        e.rpc.fallback(NETWORK).on("lesson_pass_open", () => refuse ? { ok: false, error: refuse } : {
          ok: true, now: e.now(), seat: 1, group: 1, until, pages: null, writable: e.run("makeupPages")(e.run("LESSONS")[n]), absent: true, mine, grp: [], voices: [],
          session: { lesson: +n, label: "測試班", seats: 6, groups: GROUPS, reps: {}, ai_ops: {}, rev: 1, state: { draftId: "d1", page: "x", pages: {}, products } }
        });
      }
    });
    await s.flush(); fixLocale(s);
    const PASS = s.run("PASS");
    s.go = async id => { PASS.go(id); await s.run("poll()"); await s.flush(); };
    s.shot = (where, id, state) => take(where, id, state, htmlOf(s, s.$("#app")), "student");
    s.ids = () => [...PASS.pages()];
    return s;
  };
  for (const n of Object.keys(rows)) {
    const wrote = plain(rows[n]).filter(r => r.owner === "p1");
    for (const [who, mine, more] of [["沒寫過", [], {}], ["寫過了", wrote, {}], ["已經截止", wrote, { over: true }]]) {
      const s = await open(n, mine, more), ids = s.ids();
      assert.ok(ids.length, `第 ${n} 節沒有進到課後頁`);
      for (const id of ids) { await s.go(id); s.shot("課後頁 " + n, id, who); }
    }
  }
  const s = await open(1, []);
  await s.go("1-9");
  s.rpc.on("lesson_pass_save", { ok: false, error: "STALE", row: { page: "1-9", data: { a: ["另一台寫的"] }, updated_ms: s.now() + 1 } });
  await s.type("#fb-0", "這台寫的"); await s.tick(1500); await s.blur(); s.run("render(true)");
  s.shot("課後頁 提示", "1-9", "別的地方改過，選要留哪一份");
  for (const refuse of ["NOT_FOUND", "CLOSED", "SERVER"]) (await open(1, [], { refuse })).shot("課後頁 提示", "1-9", "打不開 " + refuse);
}

/* ---------- 老師端 ---------- */
/* 老師限定的資料：真的只在資料庫裡，這裡用一看就知道是假的內容，只求走到會用到它的畫面 */
function privFor(run, n) {
  const { LESSONS, STAGES, DESC_ORDER, PRODUCTS, privKey } = run("({ LESSONS, STAGES, DESC_ORDER, PRODUCTS, privKey })"), { pages } = LESSONS[n];
  const each = fn => Object.fromEntries(pages.map(p => fn(p)));
  const judge = pages.find(p => p.type === "judge");
  return {
    notes: each(p => [p.id, [`${p.id} 的假提詞`, "第二句假提詞，寫得比較長，換行也要看得清楚", "第三句"]]),
    "1-5": { key: { order: [...STAGES].reverse(), desc: [...DESC_ORDER].reverse() } }, "1-6": { answer: "假答案", why: "假說明" },
    "1-7": { answers: (judge ? judge.rows : []).map((_, i) => [{ v: "對" }, { v: "錯", to: STAGES[0] }, { v: "籠統" }][i % 3]) },
    "2-8": { backup: { [PRODUCTS[0]]: [["假的備用回答一"], ["假的備用回答二"]], [PRODUCTS[1]]: [["假的備用回答三"]] } },
    my_notes: each(p => [privKey(+n, "memo-" + p.id), [{ t: `${p.id} 的便條`, c: "red" }]])
  };
}
/* mode 是 "console"（控制台）或 "screen"（投影）。直接換 T 裡的課堂狀態，不等輪詢；寫回去的連線都當成成功 */
async function openRoom(mode) {
  const t = await openTeacher({ room: classroom({ lesson: 1, page: "1-1", groups: GROUPS }), mode, random: 0.5, localStorage: { "lesson-teacher-device": "teacher-1" } });
  return { t, ...await ready(t) };
}
async function ready(t) {
  // 照網站的方式載教材（不用 loadAllCourses）：跨班對照會再問一次 CourseLoader，它不知道載過就會重複載
  for (const n of Object.keys(t.run("LESSON_BUNDLE"))) await t.loadLesson(+n);
  t.rpc.fallback(() => ({ ok: true })); fixLocale(t);
  const { rows, products } = await answers(), app = t.$("#app"), now = t.now(), { T, LESSONS, TOOLS, REC } = t.run("({ T, LESSONS, TOOLS, REC })");
  const sessions = n => [{ id: "s" + n, code: "1234", lesson: +n, label: "測試班", created_at: "2026-01-05T02:00:00.000Z", active: true, classKey: "K1" }];
  /* 把這一頁放進 T。full：有作答、有班級代號、有提詞、正在計時；沒有的話是剛開課、資料都還沒到的樣子 */
  const put = (n, p, x, full, state) => {
    Object.assign(T, {
      sid: "s" + n, phase: T.mode, sheet: null, jumpTo: null, tab: "class", noteEdit: null, memoEdit: null, cue: 0, viewKey: null, live: null, away: [], ovOpen: null, skForm: null, confirm: null, mk: null,
      responses: full ? plain(rows[n]) : [], priv: full ? privFor(t.run, n) : null, devices: [1, 2, 3, 4].map(seat => ({ device: "d" + seat, seat, status: "active", created_ms: now, seen_ms: now }))
    });
    Object.assign(T.session, {
      id: "s" + n, lesson: +n, active: true, reps: full ? Object.fromEntries((LESSONS[n].slots || []).map(k => [k, { 1: 1, 2: 4 }])) : {}, ai_ops: full ? { 1: 2, 2: 5 } : {},
      state: { page: p.id, pages: { [p.id]: { ...(full ? shareOf(p, rows[n]) : {}), ...x } }, focus: { off: true }, ...(full ? { products, classKey: "K1", classStart: now - 600000, timer: { end: now + 8000, total: 60 } } : {}), ...state }
    });
    Object.assign(REC, { list: sessions(n), sel: { 1: "s" + n, 2: "" }, exporting: "", error: "", csvError: "", loading: false, listFailed: false });
  };
  const draw = () => t.run("render(true)");
  return { app, now, T, LESSONS, TOOLS, REC, sessions, put, draw, shot: (where, page, state) => take(where, page, state, htmlOf(t, app), "teacher") };
}
const FULL = [["剛開課", false], ["有作答", true]];

async function walkConsole() {
  const { t, now, T, LESSONS, TOOLS, REC, put, draw, shot } = await openRoom("console");
  for (const n of Object.keys(LESSONS)) {
    const { pages } = LESSONS[n], first = pages[0];
    for (const [i, p] of pages.entries()) {
      const other = (pages[i + 1] || pages[i - 1]).id;
      for (const [who, full] of FULL) {
        const s = state => { draw(); shot("控制台 " + n, p.id, `${who}・${state}`); };
        for (const [name, x] of [...STATES, ["投影有分頁", { open: true, paged: true }], ["暫停翻頁", { open: true, paged: true, pager: { hold: true }, memo: true, panel: 1, reveal2: true, focus: 1 }],
          ...(MORE[p.type] || []).map(([name, x]) => [name, { open: true, ...x }])]) { put(n, p, x, full); s(name); }
        // 面板：要先畫過這一頁，換頁的第一次重畫會把面板收起來
        put(n, p, { open: true }, full); draw();
        for (const sheet of ["menu", "timer", "progress", "end", "pick", "notes", "sketch", "jump", "nextperiod"]) { T.sheet = sheet; T.jumpTo = other; s("面板 " + sheet); }
        for (const tab of ["groups", "login", "data"]) { T.sheet = null; T.tab = tab; s("分頁 " + tab); }
      }
      const s = state => { draw(); shot("控制台 " + n, p.id, state); };
      put(n, p, { ended: true, published: true }, true, { pick: { page: p.id, g: 1, seat: 1 } }); draw(); T.sheet = "pick"; s("公布後抽到人的點將");
      put(n, p, { open: true }, true); draw(); T.cue = 2; s("提詞最後一句");
      T.sheet = "notes"; T.noteEdit = { page: p.id, lines: [{ t: "先問問看", c: "red" }, { t: "", c: "" }] }; s("改提詞");
      T.sheet = T.noteEdit = null; T.memoEdit = { page: p.id, t: "記得帶尺", c: "blue" }; s("寫便條"); T.memoEdit = null;
      T.session.active = false; s("已結束的課");
      for (let step = 1; step <= stepsOf(TOOLS[p.type], p); step++) { put(n, p, { step }, true); s(`第 ${step} 步`); }
    }
    // 整節一次就夠的
    const s = state => { draw(); shot("控制台 " + n, "整節", state); };
    put(n, first, {}, true, { focus: { show: "seat", free: { [first.id]: true } }, geminiUrl: "https://gemini.google.com/x", hold: { 1: "2-8" }, absent: [7], roster: [1, 2, 3, 4, 5, 6, 7], baseGroups: { ...GROUPS, 7: 2 } });
    T.devices.push({ device: "new", seat: 1, status: "pending", created_ms: now, seen_ms: now }); T.devices[3].seen_ms = now - 600000;
    T.away = [{ seat: 2, since_ms: now - 60000, kind: "hidden", page: first.id, free: false }, { seat: 3, since_ms: now - 90000, kind: "gemini", page: first.id, free: false }];
    s("有人離開、斷線、要換平板");
    T.tab = "login"; s("登入分頁・有缺席"); for (const seat of [1, 4, 6, 7]) { T.sheet = "seat:" + seat; s(`點 ${seat} 號`); }
    T.sheet = null; T.live = { key: "K1", active: true, mine: false, code: "9999", lesson: 1, busy: true, online: 3 }; s("學生網址接到另一堂");
    T.live = null; T.tab = "groups"; s("分組分頁・有缺席"); T.session.state.focus = { off: true };
    put(n, first, {}, true); draw(); T.tab = "data"; draw(); T.ovOpen = { sid: T.sid, "d-ov": true, ...Object.fromEntries(pages.map(p => ["d-ov-" + p.id, true])) }; s("資料分頁・作答一覽全部打開");
  }
  // 換頁提示、再按一次、登入裝置、離開紀錄、調整分組、斷線
  const p = LESSONS[1].pages.find(x => x.id === "1-6"), s = state => { draw(); shot("控制台 其他", p.id, state); };
  put(1, p, { ended: true }, true); draw();
  for (const a of ["resetpage", "memodel", "notereset"]) { t.run(`T.confirm = { key: confirmKey("${a}", ""), until: Date.now() + 1000 }`); if (a === "memodel") T.memoEdit = { page: p.id, t: "x", c: "" }; if (a === "notereset") { T.memoEdit = null; T.priv.my_notes[t.run('privKey(1, "1-6")')] = [{ t: "改過的", c: "mark" }]; T.sheet = "notes"; T.noteEdit = { page: p.id, lines: [{ t: "改過的", c: "mark" }] }; } s("再按一次 " + a); }
  put(1, p, {}, true, { focus: { free: {} } }); draw(); T.tab = "login"; T.tokensAt = now;
  T.tokens = [{ id: "a", label: "Mac・Chrome", me: true, created_ms: now - 3600000, seen_ms: now }, { id: "b", label: "", shared: true, created_ms: now - 5 * 86400000 }]; T.weakPin = true; s("老師登入裝置"); T.weakPin = false;
  for (const a of ["resetall", "close"]) { t.run(`T.confirm = { key: confirmKey("${a}", ""), until: Date.now() + 1000 }`); s("再按一次 " + a); }
  T.tab = "groups"; draw(); await t.click('[data-cm="sessionedit"]'); s("調整分組"); t.run("CM.sessionEdit = null");
  T.tab = "data"; REC.listFailed = true; s("讀不到課堂清單"); REC.listFailed = false; T.focusLogBusy = true; s("離開紀錄讀取中"); T.focusLogBusy = false;
  Object.assign(T, { focusLogSid: T.sid, focusLogAt: now, focusLogEnd: null, focusLog: [{ seat: 1, page: "1-6", kind: "hidden", since_ms: now - 90000, end_ms: now - 30000 }, { seat: 2, page: "1-6", kind: "gemini", since_ms: now - 40000, end_ms: null }] }); s("離開紀錄");
  T.net = false; s("斷線"); T.net = true;
  const session = T.session; T.session = null; T.tab = "class"; s("還沒連上"); T.session = session;
}

/* 現在關著的新功能，打開之後的樣子 */
async function walkSwitches() {
  const env = await openRoom("console"), { t, now, T, LESSONS, put, draw, shot, sessions } = env, { rows } = await answers();
  // 同一班上過的各節和另一班的同一節，學習紀錄和跨班對照才有東西可以選
  const all = Object.keys(LESSONS).flatMap(sessions), more = all.map(s => ({ ...s, id: "x" + s.id, label: "隔壁班", classKey: "K2", code: "5678" }));
  t.rpc.on("lesson_teacher_sessions", () => [...all, ...more]);
  t.rpc.on("lesson_teacher_poll", a => { const one = [...all, ...more].find(s => s.id === a.p_id); return { ok: true, now, private: null, devices: [], responses: rows[one.lesson], session: { ...plain(T.session), id: one.id, lesson: one.lesson, class_label: one.label, state: { page: LESSONS[one.lesson].pages.at(-1).id, pages: {}, classKey: one.classKey } } }; });
  t.rpc.on("lesson_teacher_focus", { ok: true, now, class_end_ms: null, away: [], log: [{ seat: 1, page: "1-6", kind: "hidden", since_ms: now - 90000, end_ms: now - 30000 }] });
  const issue = () => t.rpc.on("lesson_teacher_pass_issue", a => ({ ok: true, list: a.p_seats.map(seat => ({ seat, key: "鑰匙" + seat, code: "CODE" + seat })) }));
  issue();
  t.run("Object.assign(REC_ON, { course: true, score: true, compare: true }); Object.assign(MAKEUP, { late: true, pass: true })");
  for (const n of Object.keys(LESSONS)) {
    const { pages } = LESSONS[n], last = pages.at(-1), where = "開關打開 " + n, s = state => { draw(); shot(where, "資料分頁", state); };
    const late = Object.fromEntries(pages.slice(0, -1).map(p => [p.id, { open: true, late: true, lateAt: now - 1000, at: now - 9000 }]));
    const makeup = { at: now - 5000, until: now + 86400000, pages: [...t.run("makeupPages")(LESSONS[n])], review: true };
    const data = async (state, name) => { put(n, last, {}, true, { roster: [1, 2, 3, 4, 5, 6, 7], absent: [7], baseGroups: { ...GROUPS, 7: 2 }, ...state }); draw(); T.tab = "data"; draw(); await t.flush(); s(name); };
    await data({ pages: late }, "還有頁面在補交、還沒開放補課");
    if (t.$('[data-rcmp="read"]')) { await t.click('[data-rcmp="read"]'); s("跨班對照的結果"); }
    await data({ makeup }, "開放補課"); T.ovOpen = { sid: T.sid, "d-mk-rest": true }; s("開放補課・其他學生打開");
    await data({ makeup: { ...makeup, until: now - 1, all: true } }, "補課截止"); await data({ makeup: { ...makeup, review: false } }, "補課全部關閉");
    if (n === "1") { t.rpc.on("lesson_teacher_pass_issue", NETWORK); await data({ makeup }, "開放補課・連結拿不到"); issue(); }
    for (const p of pages) for (const [who, full] of FULL) { put(n, p, { open: true }, full); draw(); T.sheet = "jump"; T.jumpTo = last.id; draw(); shot(where, p.id, `${who}・換頁面板`); }
  }
}

async function walkScreen() {
  const { t, T, LESSONS, TOOLS, put, draw, shot } = await openRoom("screen");
  const anew = () => t.run("scPage = null; scKeys = new Map()"); // 當成剛換到這一頁：前一個畫面不一樣，不會連帶影響這一個
  for (const n of Object.keys(LESSONS)) for (const p of LESSONS[n].pages) for (const [who, full] of FULL) {
    const s = state => { draw(); shot("投影 " + n, p.id, `${who}・${state}`); };
    for (const [name, x] of [...STATES, ["放大第 1 組", { open: true, focus: 1 }], ["公布後放大第 1 組", { ended: true, published: true, focus: 1, answer: "假答案", why: "假說明", answers: [] }],
      ["便條和換圖", { open: true, memo: true, panel: 1, reveal2: true }], ...(MORE[p.type] || []).map(([name, x]) => [name, { open: true, ...x }])]) { if (p.type === "judge") delete x.answers; anew(); put(n, p, x, full); s(name); }
    // 一步一步揭曉：不當成剛換頁，新出現的那一行要有進場的記號
    anew(); put(n, p, { open: true }, full); draw();
    for (let step = 1; step <= stepsOf(TOOLS[p.type], p); step++) { put(n, p, { open: true, step }, full); s(`第 ${step} 步`); }
    if (!full) continue;
    for (const [name, pick] of [["點將", { g: 1, seat: 1, color: "green" }], ["點將求救", { g: 2, seat: 5, help: true }]]) { anew(); put(n, p, {}, full, { pick: { page: p.id, ...pick } }); s(name); }
  }
  const p = LESSONS[1].pages[0], s = state => { anew(); draw(); shot("投影 其他", p.id, state); };
  put(1, p, {}, true); T.live = { key: "K1", active: true, mine: false, code: "9999", lesson: 1 }; s("學生網址接到另一堂");
  for (const show of ["seat", "count", "off"]) { put(1, LESSONS[1].pages[1], {}, true, { focus: { show, free: {} } }); T.away = [{ seat: 2, since_ms: t.now() - 60000, kind: "hidden", page: p.id, free: false }]; s("有人離開・" + show); }
  T.net = false; s("斷線"); T.net = true;
}

/* ---------- 臨時畫板、還沒進課堂、備課試上 ---------- */
async function walkSketch() {
  const { T, LESSONS, put, draw, shot } = await openRoom("console"), p = LESSONS[1].pages.find(x => x.id === "1-6");
  const board = x => ({ sketch: "sk-1", pages: { "1-6": { open: true }, "sk-1": { openedAt: 1767578400000, title: "畫電路", prompt: "畫出來", from: "1-6", ...x }, "sk-0": { ended: true, openedAt: 1767578000000, title: "舊的畫板" } } });
  const screen = await openRoom("screen");
  for (const [name, x] of STATES) {
    put(1, p, {}, true, board(x)); draw(); shot("臨時畫板", "控制台", name);
    screen.put(1, p, {}, true, board(x)); screen.draw(); screen.shot("臨時畫板", "投影", name);
  }
  put(1, p, {}, true, { ...board({ ended: true }), sketch: null }); draw(); T.sheet = "sketch"; draw(); shot("臨時畫板", "控制台", "開過的畫板");
  const room = classroom({ lesson: 1, page: "1-6", state: { sketch: "sk-1", pages: board({ open: true }).pages } });
  const s = await openStudent({ room, seat: 1, random: 0.5 }), one = state => take("臨時畫板", "學生頁", state, htmlOf(s, s.$("#app")), "student");
  one("畫板程式還沒載好"); await s.tick(3000); one("開放");
  room.patch(state => { state.pages["sk-1"] = { ended: true, title: "畫電路" }; }); await s.tick(3000); one("已結束");
}
async function walkEntrance() {
  const room = classroom({ lesson: 1, page: "1-1", groups: GROUPS });
  const student = async (o, state) => { const s = await openStudent({ room, join: false, ...o }); take("還沒進課堂", "學生頁", state, htmlOf(s, s.$("#app")), "student"); return s; };
  await student({ search: "" }, "輸入課堂代碼");
  const seat = await student({}, "選座號"); await seat.click('[data-act="chooseseat"][data-v="3"]'); take("還沒進課堂", "學生頁", "點了 3 號", htmlOf(seat, seat.$("#app")), "student");
  room.join("device-wait", 2, "pending"); await student({ device: "device-wait" }, "等老師允許換平板");
  const slow = seat.run("S"), phase = async (name, set, ms) => { Object.assign(slow, set); seat.run("render(true)"); if (ms) await seat.tick(ms); take("還沒進課堂", "學生頁", name, htmlOf(seat, seat.$("#app")), "student"); };
  seat.rpc.fallback(NETWORK); for (const name of ["lesson_poll", "lesson_find"]) seat.rpc.on(name, () => new Promise(() => {}));
  await phase("等老師開課", { phase: "waitclass" }); await phase("連線中", { phase: "loading" }); await phase("連線很久", {}, 9000);
  const { t, app, T, put, draw } = await openRoom("console"), CM = t.run("CM"), s = state => { draw(); take("還沒進課堂", "老師頁", state, htmlOf(t, app), "teacher"); };
  put(1, t.run("LESSONS[1].pages[0]"), {}, false);
  T.phase = "login"; T.msg = ""; s("登入"); T.msg = "PIN 不對。"; s("PIN 打錯");
  Object.assign(T, { phase: "sessions", form: null, sessions: [] }); CM.classes = []; s("沒有班級也沒有課堂");
  T.sessions = [["a", 1, true], ["b", 801, false], ["c", 7011, true]].map(([id, lesson, active]) => ({ id, code: "1234", lesson, label: "測試班", created_at: "2026-01-05T02:00:00Z", active, classKey: "K" + id }));
  CM.classes = [{ id: "k", label: "甲班", roster: [1, 2], groups: { 1: 1, 2: 1 }, max_seat: 2, class_key: "K1", rev: 1 }, { id: "z", label: "乙班", roster: [1], groups: { 1: 1 }, max_seat: 1, archived_at: "2026-01-01T00:00:00Z" }];
  T.weakPin = true; s("課堂清單"); T.weakPin = false;
  t.run('T.confirm = { key: confirmKey("archive", "a"), until: Date.now() + 1000 }'); s("再按一次移除"); T.confirm = null;
  T.form = CM.form(); s("建立班級");
  for (const cgrade of ["7", "8", "9"]) { T.form.cgrade = cgrade; T.form.lesson = { 7: 7011, 8: 801, 9: 11 }[cgrade]; s(`開課選 ${cgrade} 年級的課程`); }
  // 投影網址沒帶課堂編號：等老師開課
  for (const [state, list] of [["沒有課堂", []], ["有兩堂", ["a", "b"]]]) {
    const w = await openTeacher({ room, mode: "screen", search: "?mode=screen", before(e) { e.rpc.on("lesson_teacher_sessions", list.map(id => ({ id, code: "1234", lesson: 1, label: "班 " + id, created_at: "2026-01-05T02:00:00Z", active: true }))); } });
    take("還沒進課堂", "投影", "等老師開課・" + state, htmlOf(w, w.$("#app")), "teacher");
  }
  // 「備課試上」入口的開關打開
  const e = await openTeacher({ room, search: "", random: 0.5, scripts: { transform: (file, src) => file === "js/common.js" ? src.replace("const TRY_ENTRY = false", "const TRY_ENTRY = true") : src } });
  fixLocale(e); e.run("render(true)"); assert.match(e.text(), /備課試上/, "TRY_ENTRY 沒有打開");
  take("還沒進課堂", "老師頁", "有備課試上的入口", htmlOf(e, e.$("#app")), "teacher");
}
/* 備課試上的老師頁：和正式頁同一套程式，多了試上工具，學生網址是另一張網頁 */
async function walkTry() {
  const room = classroom({ lesson: 1, page: "1-1", groups: GROUPS });
  const t = createEnv({ page: "try.html", random: 0.5, localStorage: new FakeStorage({ "lesson-teacher-token": room.token }), before(e) { room.attach(e); } });
  await t.tick(1000);
  t.run("T").session = plain(room.session);
  const { T, LESSONS, put, draw, shot } = await ready(t);
  assert.ok(t.run("window.TRY && window.DEMO_TOOLS"), "試上頁沒有載好");
  for (const n of Object.keys(LESSONS)) {
    const p = LESSONS[n].pages.find(x => x.type !== "login");
    put(n, p, { open: true }, true); T.mode = "console"; T.phase = "console"; draw();
    for (const tab of ["class", "groups", "login", "data"]) { T.tab = tab; draw(); shot("備課試上 " + n, p.id, "分頁 " + tab); }
  }
}

/* ---------- 測試 ---------- */
/* 名稱、走法、這幾種 where 開頭的、至少要有幾個不同的畫面（走法壞掉時每一頁都一樣，比對照樣會過） */
const WALKS = [["還沒進課堂的畫面", walkEntrance, ["還沒進課堂"], 18], ["學生頁", walkStudent, ["學生頁"], 1500], ["課後頁", walkAfter, ["課後頁"], 300], ["控制台", walkConsole, ["控制台"], 5000],
  ["新功能的開關打開", walkSwitches, ["開關打開"], 400], ["投影", walkScreen, ["投影"], 2500], ["臨時畫板", walkSketch, ["臨時畫板"], 10], ["備課試上", walkTry, ["備課試上"], 100]];
let walked = 0;
for (const [name, walk, heads, least] of WALKS) test(`${name}：每一個畫面的 HTML 和改寫之前一字不差`, async () => {
  assert.equal(new Date(Date.UTC(2026, 0, 5, 2)).getHours(), 10, "時區沒有固定在台灣");
  await walk();
  const mine = Object.keys(views).filter(where => heads.some(h => where.startsWith(h)));
  const kinds = new Set(mine.flatMap(where => Object.values(views[where]).flatMap(list => list.map(x => x[1])))).size;
  assert.ok(kinds >= least, `只畫出 ${kinds} 種不同的畫面，走法可能壞了`);
  walked++;
  if (UPDATE) return;
  const old = saved().views;
  const diff = [...mine.flatMap(where => differences(where, views[where], old[where])), ...Object.keys(old).filter(w => heads.some(h => w.startsWith(h)) && !views[w]).map(w => w + "：整節都沒有畫到")];
  assert.equal(diff.length, 0, `有 ${diff.length} 個地方和 fixture 不同（怎麼看差在哪裡，寫在這個檔案開頭）：\n${diff.slice(0, 20).join("\n")}${diff.length > 20 ? "\n…" : ""}`);
});

test("畫面上出現過的按鈕名稱和 fixture 記的一樣（tests/click-actions.test.cjs 靠它檢查每顆都有人處理）", { skip: UPDATE ? "正在重新產生" : false }, t => {
  if (walked < WALKS.length) { t.skip("前面有沒走完的，名稱不齊"); return; }
  assert.deepEqual({ teacher: [...acts.teacher].sort(), student: [...acts.student].sort() }, saved().acts);
});

test("比對自己要抓得到：差一個字、少一頁、多一個畫面，都說得出是哪裡", () => {
  const now = { a: [["開放", "AAA"], ["公布", "BBB"]] };
  assert.deepEqual(differences("控制台 1", now, { a: "AAABBB" }), []);
  assert.deepEqual(differences("控制台 1", now, { a: "AAACCC" }), ["控制台 1 a：公布"]);
  assert.deepEqual(differences("控制台 1", now, { a: "AAA", b: "AAA" }), ["控制台 1 b：這一頁沒有畫到", "控制台 1 a：原本 1 個畫面，現在 2 個"]);
  assert.deepEqual(differences("控制台 1", now, undefined), ["控制台 1：fixture 裡沒有"]);
});

if (UPDATE) test.after(() => {
  assert.equal(walked, WALKS.length, "沒有全部走完，fixture 沒有更新（不要和 --test-name-pattern 一起用）");
  const list = o => Object.entries(o).map(([page, shots]) => `${JSON.stringify(page)}: ${JSON.stringify(joined(shots))}`).join(",\n");
  const names = role => `${JSON.stringify(role)}: ${JSON.stringify([...acts[role]].sort())}`;
  fs.writeFileSync(FIXTURE, `{\n"說明": "由 tests/html-snapshot.test.cjs 產生，不要手改；怎麼重新產生寫在那個檔案開頭",\n"acts": {\n${names("teacher")},\n${names("student")}\n},\n"views": {\n${Object.entries(views).map(([where, o]) => `${JSON.stringify(where)}: {\n${list(o)}\n}`).join(",\n")}\n}\n}\n`);
});
