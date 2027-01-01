/* 無障礙掃描：走過每一門課的每一頁（學生畫面、老師控制台、投影），檢查讀螢幕的軟體讀不讀得出來：
     - 圖片有替代文字；真的是裝飾、可以空白的，寫在 DECORATIVE 並說明原因
     - 輸入欄位、下拉選單、錄音播放器有名稱；placeholder 不算（打了字就不見，也不是每種軟體都會念）
     - 按鈕、連結讀得出名稱；只有圖示（🔊、✕…）的要另外寫 aria-label
     - 一排互斥或可複選的按鈕（有 aria-pressed）、選項容器（.pillset、.srcset…）外面要有 role="group" 和名稱
     - 有 aria-label 或 aria-labelledby 的 div、span 要有 role，不然多半念不出來
     - label 的 for、aria-labelledby 指到的東西真的存在
   只看標籤和屬性，看不到顏色、大小。新增一門課、一個工具都會自動掃到，不必改這個檔。
   作答用的是示範模式「模擬全班作答」的那一份（js/demo.js），學生是第 1 組 1 號：小組題的送出代表、2-8 的 AI 操作員都是他。
   沒有掃到的：控制台的作品牆（js/sketch-wall.js，要有真的圖）、錄好音或畫好圖之後才有的播放器與預覽、影片播不出來時的畫面、只有開關打開才會出現的成績表、跨班對照與補課區塊、
   試上頁的入場畫面、qr.html、Karel Lab 本身、印出來的學習紀錄。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, openStudent, openTeacher, NETWORK } = require("./helpers/env.cjs");
const { Document } = require("./helpers/dom.cjs");
const { openDemo } = require("../tools/check-rpc-contract.cjs");

/* ---------- 掃描規則 ---------- */
/* 可以沒有替代文字的圖：[圖檔, 原因]。新的內容圖請寫替代文字（lesson 講解卡的照片寫 caption，會自動帶進來），不要加進來 */
const DECORATIVE = [
  [/^img\/teacher-notebook\/rice\.webp$/, "控制台提詞本角落的插圖，純裝飾"],
  [/^img\/energy\/l3\/gear-(spur|double|crown|worm)\.webp$/, "第 803 節齒輪名稱旁的小圖，名稱就寫在旁邊"],
  [/^img\/energy\/l4\/(strips-stack|part[123]-parts)\.webp$/, "第 804 節材料照片，標題和旁邊的數量表就是圖上的東西"],
  [/^img\/energy\/l5\/fan-step(1-stick|2-hub)\.webp$/, "第 805 節扇葉組裝照片，標題和旁邊的步驟寫了在做什麼"]
];

const attr = (el, name) => el.getAttribute(name);
const hiddenEl = el => el.hasAttribute("hidden") || attr(el, "aria-hidden") === "true" || /display:\s*none/.test(attr(el, "style") || "");
const upTo = (el, ok) => { for (let e = el; e && e.nodeType === 1; e = e.parentNode) if (ok(e)) return e; return null; };
/* 念得出來的名稱至少要有一個字母、數字或中文字；「🔊」「✕」「←」不算 */
const readable = s => /[\p{L}\p{N}]/u.test(s || "");
/* 元素裡面會被念出來的字：略過 aria-hidden，圖片算替代文字，有 aria-label 的算它的 aria-label */
function spokenText(node) {
  if (node.nodeType === 3) return node.data;
  if (node.nodeType !== 1 || hiddenEl(node) || /^(style|script|template|input|textarea|select)$/.test(node.localName)) return "";
  if (attr(node, "aria-label")) return " " + attr(node, "aria-label") + " ";
  if (node.localName === "img") return " " + (attr(node, "alt") || "") + " ";
  return node.childNodes.map(spokenText).join("");
}
/* 裡面放的一定是一組選項的容器 */
const CHOICES = /(^|\s)(pillset|sort-pool|seg3|color3|srcset)(\s|$)/;
const isGroup = el => /^(group|radiogroup)$/.test(attr(el, "role"));
const signature = el => `<${el.localName}${["id", "class", "type", "data-act", "data-op", "data-k", "data-v", "src"].filter(k => el.hasAttribute(k)).map(k => ` ${k}="${attr(el, k)}"`).join("")}>`;

/* 掃一塊畫面，回傳 [{ rule, at }]；at 是給人看的標籤 */
function scan(root, decorative = DECORATIVE) {
  const all = root.querySelectorAll("*"), out = [], add = (rule, el) => out.push({ rule, at: signature(el) });
  const byId = new Map();
  for (const e of all) if (e.id) byId.set(e.id, [...(byId.get(e.id) || []), e]);
  const refs = el => (attr(el, "aria-labelledby") || "").split(/\s+/).filter(Boolean).map(id => byId.get(id) || []);
  // aria-labelledby 指到的字，沒有才看 aria-label
  const ariaName = el => el.hasAttribute("aria-labelledby") ? refs(el).map(hit => hit[0] ? spokenText(hit[0]) : "").join(" ") : attr(el, "aria-label") || "";
  const labels = all.filter(e => e.localName === "label");
  const fieldName = el => {
    if (readable(ariaName(el))) return ariaName(el);
    const label = (el.id && labels.find(l => attr(l, "for") === el.id)) || el.closest("label");
    return label ? spokenText(label) : "";
  };
  for (const el of all) {
    const tag = el.localName, field = /^(textarea|select)$/.test(tag) || (tag === "input" && !/^(hidden|button|submit)$/.test(el.type));
    if (el.hasAttribute("aria-labelledby") && refs(el).some(hit => hit.length !== 1 || !readable(spokenText(hit[0])))) add("aria-labelledby 指到的東西不存在、重複或沒有字", el);
    if (tag === "label" && el.hasAttribute("for") && !(byId.get(attr(el, "for")) || []).some(f => /^(input|select|textarea)$/.test(f.localName))) add("label 的 for 指不到欄位", el);
    if (upTo(el, hiddenEl)) continue;
    if (tag === "img") {
      if (!el.hasAttribute("alt")) add("圖片沒有 alt", el);
      else if (!readable(attr(el, "alt")) && !decorative.some(([src]) => src.test(attr(el, "src")))) add("圖片的替代文字是空的", el);
    }
    if (tag === "svg" && !readable(ariaName(el))) add("svg 沒有名稱，也沒有標成裝飾", el);
    if (tag === "iframe" && !readable(attr(el, "title") || ariaName(el))) add("iframe 沒有名稱", el);
    if (((tag === "audio" && el.hasAttribute("controls")) || tag === "video") && !readable(ariaName(el))) add("播放器沒有名稱", el);
    if (field && !readable(fieldName(el))) add("欄位沒有名稱", el);
    if ((tag === "button" || (tag === "a" && el.hasAttribute("href")) || tag === "summary") && !readable(ariaName(el) || spokenText(el))) add("按鈕或連結讀不出名稱", el);
    if (isGroup(el) && !readable(ariaName(el))) add("群組沒有名稱", el);
    const pressed = el.children.filter(c => c.hasAttribute("aria-pressed") && !hiddenEl(c)).length;
    const options = CHOICES.test(attr(el, "class")) ? el.querySelectorAll('button, input[type="checkbox"], input[type="radio"]').filter(c => !upTo(c, hiddenEl)).length : 0;
    if (Math.max(pressed, options) > 1 && !upTo(el, isGroup)) add("一排選項按鈕沒有群組名稱", el);
    if (/^(div|span|p|b|i|em|strong|small)$/.test(tag) && (el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby")) && !el.hasAttribute("role")) add("有 aria-label 卻沒有 role", el);
  }
  return out;
}

/* ---------- 走過每一頁 ---------- */
const STATES = [{}, { open: true }, { ended: true }, { ended: true, published: true }];
const GROUPS = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 };
const plain = v => JSON.parse(JSON.stringify(v));

/* 收集問題：同一種只記第一次出現的地方，並數出現在幾個畫面。ids 是掃到的畫面裡出現過的 id，用來確認真的有走到 */
function collector() {
  const found = new Map(), seen = new Set(), ids = new Set();
  return {
    ids,
    get looked() { return seen.size; },
    look(root, where) {
      const html = root.innerHTML;
      if (seen.has(html)) return;
      seen.add(html);
      for (const m of html.matchAll(/ id="([^"]+)"/g)) ids.add(m[1]);
      for (const { rule, at } of scan(root)) {
        const key = rule + "｜" + at.replace(/\d+/g, "#");
        if (found.has(key)) found.get(key).n++; else found.set(key, { rule, at, where, n: 1 });
      }
    },
    list: () => [...found.values()].map(f => `${f.rule}：${f.at}（${f.where}，共 ${f.n} 個畫面）`)
  };
}

/* 每一節的全班作答：在示範模式開一堂、按「模擬全班作答」，再用老師的輪詢讀出來。亂數固定，每次都一樣 */
let samples;
const answers = () => samples ||= (async () => {
  let a = 7;
  const desk = openDemo({ random: () => (a = (a * 16807) % 2147483647) / 2147483647 }), out = {};
  desk.loadAllCourses();
  const { LESSONS, PRODUCTS } = desk.run("({ LESSONS, PRODUCTS })"), products = { 1: PRODUCTS[0], 2: PRODUCTS[1] };
  for (const n of Object.keys(LESSONS)) {
    const s = await desk.call("lesson_create", { p_lesson: +n, p_label: "測試班", p_seats: 6, p_groups: GROUPS, p_reps: {}, p_ai: {}, p_state: { products, pages: {} } });
    desk.run("DEMO_SIM").fill(s.id);
    out[n] = (await desk.call("lesson_teacher_poll", { p_id: s.id })).responses;
  }
  return { rows: out, products };
})();
/* 這一頁發下去給大家互評的作答（老師按「發下各組作答」寫進課堂狀態的那一份） */
const shareOf = (p, rows) => p.peer ? { share: Object.fromEntries([1, 2].map(g => [g, (rows.find(r => r.page === p.peer.from && r.owner === "g" + g) || {}).sent || {}])) } : {};

/* 這一頁老師最多要按幾次「下一步」。內建頁面用最多的那一種估，多按的畫面不變，不會重複掃 */
function stepsOf(tool, p) {
  const s = tool && tool.steps && tool.steps(p, {});
  return s ? s.total : Math.max(0, ...[p.lines, p.rows, p.pair, p.intro3, p.slides].map(a => Array.isArray(a) ? a.length + 3 : 0));
}

/* 只改 open、ended、step 走不到的狀態。x：這一頁的狀態；edit：改這一頁的作答 */
const MORE = {
  cards: [{ x: { seg: 2 } }],                                                       // 2-7 第二段：整理需求
  aicompare: [{ edit: d => { d.ai.handed = false; delete d.judge; } }],             // 2-8 AI 操作員還沒交給全組
  glove: [{ x: { round: 1, phase: "reset" } }, { x: { round: 2, phase: "r2" } }],   // 2-2 復位、第二輪
  rshow: [{ x: { now: "2" } }]                                                      // 別組上台，台下寫回饋
};

/* 學生平板：一個分頁走完所有課程。直接換 S 裡的課堂狀態，不等輪詢 */
async function walkStudent(c) {
  const { rows, products } = await answers();
  const room = classroom({ lesson: 1, page: "1-1", groups: GROUPS });
  const s = await openStudent({ room, seat: 1, random: 0.5 });
  s.loadAllCourses(); s.rpc.fallback(NETWORK);
  const { S, LESSONS, TOOLS } = s.run("({ S, LESSONS, TOOLS })");
  const app = s.$("#app"), reset = s.run("() => { S.local = {}; clearToolLocal(); }");
  for (const n of Object.keys(LESSONS)) for (const p of LESSONS[n].pages) {
    const tool = TOOLS[p.type], at = `學生頁 ${n} 節 ${p.id} ${p.type}`;
    /* have："" 什麼都還沒有、"before" 別頁都寫好了只差這一頁、"all" 這一頁也交了 */
    const put = (x, have, edit) => {
      reset();
      const all = plain(rows[n]).filter(r => have === "all" || (have && r.page !== p.id));
      if (edit) all.filter(r => r.page === p.id).forEach(r => { edit(r.data); edit(r.sent); });
      S.mine = all.filter(r => r.owner === "p1"); S.grp = all.filter(r => r.owner === "g1");
      S.voices = all.filter(r => r.page === "2-6" && /^p[123]$/.test(r.owner)).map(r => r.sent);
      Object.assign(S.session, {
        lesson: +n, ai_ops: { 1: 1 }, reps: Object.fromEntries([p.slot || p.id, p.slot2].filter(Boolean).map(k => [k, { 1: 1 }])),
        state: { page: p.id, pages: { [p.id]: { ...(have ? shareOf(p, rows[n]) : {}), ...x } }, focus: { off: true }, ...(have ? { products } : {}) }
      });
      s.run("render(true)");
    };
    for (const x of STATES) for (const have of ["", "before", "all"]) { put({ ...x }, have); c.look(app, `${at} ${JSON.stringify(x)} ${have}`); }
    // 老師一步一步講：每一步都掃
    for (let step = 1; step <= stepsOf(tool, p); step++) { put({ open: true, step }, ""); c.look(app, `${at} 第 ${step} 步`); }
    // 畫面上的按鈕、勾選框、下拉選單各按一次：展開的欄位、換到的分頁也要掃
    const from = [[{}, ""], [{}, "before"], [{}, "all"], ...(MORE[p.type] || []).flatMap(m => m.edit ? [[m.x, "all", m.edit]] : [[m.x, "before"], [m.x, "all"]])];
    for (const [x, have, edit] of from) {
      put({ open: true, ...x }, have, edit); c.look(app, `${at} ${JSON.stringify(x || {})} ${have}`);
      const tried = new Set();
      for (let i = 0; i < 80; i++) {
        const el = s.$$("#app button[data-act], #app input, #app select").find(b => !b.disabled && !tried.has(signature(b)) &&
          (b.localName === "button" ? !/^(logout|reload|toolsay)$/.test(b.dataset.act) : b.localName === "select" || /^(checkbox|radio)$/.test(b.type)));
        if (!el) break;
        const sig = signature(el); tried.add(sig);
        if (el.localName === "button") await s.click(el);
        else if (el.localName === "select") await s.choose(el, el.querySelectorAll("option").at(-1).value); // 最後一項多半是「其他」，會多一個欄位
        else await s.check(el, true);
        s.run("render(true)"); c.look(app, `${at} 按了 ${sig}`);
      }
    }
  }
  // 確認真的走到「代表才有」和「要先有前面的作答才有」的欄位；以前座號放錯位置，這些一個都沒掃到，測試照樣過
  const need = { "1-5 排序說明": "sd-0", "1-7 依據": "jb-0", "1-7 應該在哪個階段": "jt-0", "1-7 改寫": "jr-0", "1-8 其他產品": "f-other", "2-12 需求的來源": "f-s0",
    "2-6 心聲卡": "v-0", "2-7 換卡": "sw-card", "2-7 其他換卡原因": "sw-other", "2-7 需求清單": "n-0-who", "2-8 AI 回答區": "ai-raw", "2-10 依據": "pick-why" };
  assert.deepEqual(Object.entries(need).filter(([, id]) => !c.ids.has(id)).map(x => x.join("：")), [], "這些欄位沒有掃到，走法壞了");
}

/* 老師端：mode 是 "console"（控制台）或 "screen"（投影）。直接換 T 裡的課堂狀態，寫回去的連線都當成成功 */
async function openRoom(mode) {
  const room = classroom({ lesson: 1, page: "1-1", groups: GROUPS });
  const t = await openTeacher({ room, mode, random: 0.5 });
  t.loadAllCourses(); t.rpc.fallback(() => ({ ok: true }));
  return Object.assign({ t, app: t.$("#app") }, await answers(), t.run("({ T, LESSONS, TOOLS })"));
}
/* 把這一頁的課堂狀態和全班的範例作答放進 T */
function putPage({ T, rows, products }, n, p, x, answered) {
  T.responses = answered ? plain(rows[n]) : [];
  Object.assign(T.session, { lesson: +n, reps: {}, state: { page: p.id, pages: { [p.id]: { ...(answered ? shareOf(p, rows[n]) : {}), ...x } }, focus: { off: true }, ...(answered ? { products } : {}) } });
  Object.assign(T, { sheet: null, tab: "class" });
}
async function walkConsole(c) {
  const env = await openRoom("console"), { t, app, T, LESSONS } = env, draw = () => t.run("render(true)");
  for (const n of Object.keys(LESSONS)) {
    for (const p of LESSONS[n].pages) for (const answered of [false, true]) {
      const at = `控制台 ${n} 節 ${p.id} ${p.type}`;
      const states = [...STATES, { open: true, paged: true }, ...(MORE[p.type] || []).filter(m => m.x).map(m => m.x)];
      for (const x of states) { putPage(env, n, p, { ...x }, answered); T.viewKey = null; draw(); c.look(app, `${at} ${JSON.stringify(x)}${answered ? " 有作答" : ""}`); }
      for (const sheet of ["menu", "timer", "progress", "end", "pick", "notes", "sketch", "jump", "nextperiod"]) { T.sheet = sheet; draw(); c.look(app, `${at} 打開 ${sheet}`); }
      // 已經公布、已經抽到人之後的點將
      putPage(env, n, p, { ended: true, published: true }, answered); T.session.state.pick = { page: p.id, g: 1, seat: 1 }; T.sheet = "pick"; draw(); c.look(app, `${at} 抽到人的點將`);
      // 工具自己的按鈕各按一次：控制台裡換到的分頁、登錄成績的欄位也要掃
      putPage(env, n, p, { open: true }, answered); draw();
      const tried = new Set();
      for (let i = 0; i < 60; i++) {
        const el = t.$$('#app button[data-act="tool"]').find(b => !b.disabled && !tried.has(signature(b)));
        if (!el) break;
        const sig = signature(el); tried.add(sig);
        await t.click(el); T.session.state.page = p.id; draw(); c.look(app, `${at} 按了 ${sig}`);
      }
      if (answered) continue;
      // 正在改提詞、正在寫投影便條
      putPage(env, n, p, {}, false);
      T.sheet = "notes"; T.noteEdit = { page: p.id, lines: [{ t: "先問問看", c: "red" }, { t: "", c: "" }] }; draw(); c.look(app, `${at} 改提詞`);
      T.sheet = T.noteEdit = null; T.memoEdit = { page: p.id, t: "記得帶尺", c: "" }; draw(); c.look(app, `${at} 寫投影便條`);
      T.memoEdit = null;
    }
    T.session.state.focus = { free: {} }; draw(); c.look(app, `控制台 ${n} 節 開著離開提醒`);
    for (const tab of ["groups", "login", "data"]) { T.sheet = null; T.tab = tab; draw(); c.look(app, `控制台 ${n} 節 ${tab} 分頁`); }
  }
  // 「登入」分頁點座號：有平板登入中、另一台在等，和缺席的人
  T.devices = [{ device: "a", seat: 1, status: "active", seen_ms: t.now() }, { device: "b", seat: 1, status: "pending" }, { device: "c", seat: 9, status: "active", seen_ms: t.now() }];
  T.tab = "login"; T.sheet = null; draw();
  for (const seat of [1, 9]) { T.sheet = "seat:" + seat; draw(); c.look(app, `控制台 ${seat} 號的視窗`); assert.equal(t.text("#sheet-title"), seat + " 號"); }
  assert.deepEqual(["note-1", "memo-text"].filter(id => !c.ids.has(id)), [], "提詞或便條的編輯畫面沒有掃到");
}
async function walkScreen(c) {
  const env = await openRoom("screen"), { t, app, LESSONS, TOOLS } = env;
  for (const n of Object.keys(LESSONS)) for (const p of LESSONS[n].pages) for (const answered of [false, true]) {
    const at = `投影 ${n} 節 ${p.id} ${p.type}${answered ? " 有作答" : ""}`;
    const states = [...STATES, { open: true, focus: 1 }, { ended: true, published: true, focus: 1 }, ...(MORE[p.type] || []).filter(m => m.x).map(m => m.x)];
    for (const x of states) { putPage(env, n, p, { ...x }, answered); t.run("render(true)"); c.look(app, `${at} ${JSON.stringify(x)}`); }
    for (let step = 1; step <= stepsOf(TOOLS[p.type], p); step++) { putPage(env, n, p, { open: true, step }, answered); t.run("render(true)"); c.look(app, `${at} 第 ${step} 步`); }
  }
}

/* 手寫畫板：作答區和全螢幕的畫板。學生登入後才載，所以照網站的方式真的載一次 */
async function walkSketch(c) {
  const room = classroom({ lesson: 1, page: "1-6", state: { sketch: "sk-1", pages: { "sk-1": { open: true, title: "畫電路", prompt: "畫出來" } } } });
  const s = await openStudent({ room, seat: 1 });
  await s.tick(3000);
  c.look(s.$("#app"), "手寫畫板的作答區");
  await s.click({ text: "打開畫板手寫或加照片" });
  assert.ok(s.$(".sk-full"), "畫板沒有打開");
  c.look(s.$(".sk-full"), "全螢幕畫板");
  s.$(".sk-sel").hidden = false; c.look(s.$(".sk-full"), "選到照片時的按鈕");
  await s.click('.sk-full [data-sk="cancel"]');
  room.patch(state => { state.pages["sk-1"] = { ended: true, title: "畫電路" }; });
  await s.tick(3000); c.look(s.$("#app"), "老師收件後的畫板");
}

/* 課後頁：缺席的人在家用連結打開。開關在正式網站還關著，這裡先打開 */
async function walkAfter(c) {
  const { rows, products } = await answers();
  const open = async (lesson, mine) => {
    const s = createEnv({
      page: "student", search: "#p=KEY", random: 0.5,
      scripts: { transform: (file, src) => file === "js/makeup.js" ? src.replace("pass: false", "pass: true") : src },
      before(e) {
        const until = e.now() + 3 * 86400000;
        e.rpc.fallback(NETWORK).on("lesson_pass_open", () => ({
          ok: true, now: e.now(), seat: 1, group: 1, until, pages: null, writable: e.run("makeupPages")(e.run("LESSONS")[lesson]), absent: true, mine, grp: [], voices: [],
          session: { lesson, label: "測試班", seats: 6, groups: GROUPS, reps: {}, ai_ops: {}, rev: 1, state: { draftId: "d1", page: "x", pages: {}, products } }
        }));
      }
    });
    await s.flush(); // 這一節的教材由課後頁自己載
    return s;
  };
  for (const n of Object.keys(rows)) for (const answered of [false, true]) {
    const s = await open(+n, answered ? plain(rows[n]).filter(r => r.owner === "p1") : []), PASS = s.run("PASS");
    for (const id of [...PASS.pages()]) {
      PASS.go(id); await s.run("poll()"); await s.flush();
      c.look(s.$("#app"), `課後頁 ${n} 節 ${id}${answered ? " 已經寫過" : ""}`);
    }
    assert.ok(s.$(".aft-nav"), `第 ${n} 節沒有進到課後頁`);
  }
}

/* 還沒進課堂的畫面：學生的代碼與座號、老師的登入、課堂清單、建立班級與開課 */
async function walkEntrance(c) {
  const room = classroom({ lesson: 1, page: "1-1", groups: GROUPS });
  const open = async (o, where) => { const s = await openStudent(Object.assign({ room, join: false }, o)); c.look(s.$("#app"), where); };
  await open({ search: "" }, "學生輸入課堂代碼");
  await open({}, "學生選座號");
  room.join("device-wait", 2, "pending");
  await open({ device: "device-wait" }, "學生等老師允許換平板");
  const { t, app, T } = await openRoom("console"), CM = t.run("CM"), draw = where => { t.run("render(true)"); c.look(app, where); };
  T.devices = [{ device: "new", seat: 2, status: "pending" }]; T.tab = "login"; draw("控制台有人要換平板");
  T.phase = "login"; draw("老師登入");
  T.phase = "sessions"; T.sessions = [{ id: "a", code: "1234", lesson: 1, label: "測試班", created_at: "2026-01-05T02:00:00Z", active: true }]; T.form = null;
  CM.classes = [{ id: "k", label: "甲班", roster: [1, 2], groups: { 1: 1, 2: 1 }, max_seat: 2 }, { id: "z", label: "乙班", roster: [1], groups: { 1: 1 }, max_seat: 1, archived_at: "2026-01-01T00:00:00Z" }];
  draw("課堂清單");
  T.form = CM.form(); draw("建立班級");
  for (const cgrade of ["7", "8", "9"]) { T.form.cgrade = cgrade; T.form.lesson = { 7: 7011, 8: 801, 9: 11 }[cgrade]; draw("開課選 " + cgrade + " 年級的課程"); }
  CM.renaming = t.$(".course-pick").dataset.id; draw("改課程名稱");
}

/* ---------- 測試 ---------- */
/* 已知、先放著的問題：掃描結果開頭要完全一樣才算。修好了這裡會失敗，提醒把那一行刪掉 */
const KNOWN = {
};
const WALKS = [["還沒進課堂的畫面", walkEntrance, 8], ["每一門課每一頁的學生畫面", walkStudent, 2000], ["每一門課每一頁的老師控制台", walkConsole, 2000], ["每一門課每一頁的投影", walkScreen, 1000], ["手寫畫板", walkSketch, 4], ["課後頁", walkAfter, 150]];
const stillThere = new Set();
for (const [name, walk, least] of WALKS) test(`${name}：圖片、欄位、按鈕、按鈕組都讀得出名稱`, async () => {
  const c = collector();
  await walk(c);
  assert.ok(c.looked >= least, `只掃到 ${c.looked} 個不同的畫面，走法可能壞了`);
  const list = c.list(), known = line => Object.keys(KNOWN).find(k => line.startsWith(k + "（"));
  list.forEach(line => stillThere.add(known(line)));
  assert.deepEqual(list.filter(line => !known(line)), []);
});
test("已知清單上的問題都還在；修好的要從 KNOWN 刪掉", () => assert.deepEqual(Object.keys(KNOWN).filter(k => !stillThere.has(k)), []));

/* 規則自己要抓得到：每一條都給一個好的和一個壞的 */
const check = (html, decorative) => { const d = new Document(), box = d.createElement("div"); box.innerHTML = html; return scan(box, decorative).map(x => x.rule); };
test("掃描規則：名稱寫好的不會誤報", () => {
  for (const html of [
    `<img src="a.png" alt="一扇門"><svg aria-hidden="true"></svg><svg role="img" aria-label="長條圖"></svg><iframe title="實驗室"></iframe>`,
    `<label for="a">名稱</label><input id="a"><label>距離 <input type="number"> cm</label><textarea aria-label="心得"></textarea><input type="hidden">`,
    `<p id="q">第 1 題</p><div role="group" aria-labelledby="q"><button aria-pressed="true">甲</button><button aria-pressed="false">乙</button></div>`,
    `<div role="group" aria-label="來源"><div class="srcset"><input type="checkbox" aria-label="甲"><input type="checkbox" aria-label="乙"></div></div><div class="pillset"><button>只有一顆</button></div>`,
    `<span role="img" aria-label="3 號，已送出">3</span>`,
    `<button aria-label="播放">🔊</button><a href="x"><img src="a.png" alt="影片：能量"></a><audio controls aria-label="我的錄音"></audio>`,
    `<div hidden><input><button>✕</button></div><button aria-pressed="true">只有一顆</button>`
  ]) assert.deepEqual(check(html), [], html);
  assert.deepEqual(check(`<img src="deco.png" alt="">`, [[/deco/, "裝飾"]]), []);
});
test("掃描規則：少了名稱、for 或 aria-labelledby 指錯時抓得到", () => {
  for (const [html, rule] of [
    [`<img src="a.png">`, "圖片沒有 alt"],
    [`<img src="a.png" alt="">`, "圖片的替代文字是空的"],
    [`<svg></svg>`, "svg 沒有名稱，也沒有標成裝飾"],
    [`<iframe></iframe>`, "iframe 沒有名稱"],
    [`<audio controls></audio>`, "播放器沒有名稱"],
    [`<input placeholder="距離">`, "欄位沒有名稱"],
    [`<select><option>1 號</option></select>`, "欄位沒有名稱"],
    [`<label for="b">名稱</label><input id="a" aria-label="名稱">`, "label 的 for 指不到欄位"],
    [`<label for="a">名稱</label><div id="a"></div>`, "label 的 for 指不到欄位"],
    [`<button>✕</button>`, "按鈕或連結讀不出名稱"],
    [`<button><span aria-hidden="true">關閉</span></button>`, "按鈕或連結讀不出名稱"],
    [`<a href="x"><img src="deco.png" alt=""></a>`, "按鈕或連結讀不出名稱"],
    [`<div><button aria-pressed="true">甲</button><button aria-pressed="false">乙</button></div>`, "一排選項按鈕沒有群組名稱"],
    [`<div role="group"><button>甲</button></div>`, "群組沒有名稱"],
    [`<div role="radiogroup"><button>甲</button></div>`, "群組沒有名稱"],
    [`<div class="pillset"><button>30 秒</button><button>1 分</button></div>`, "一排選項按鈕沒有群組名稱"],
    [`<div class="srcset"><label><input type="checkbox">甲</label><label><input type="checkbox">乙</label></div>`, "一排選項按鈕沒有群組名稱"],
    [`<div class="pillset" aria-label="倒數時間"><button>30 秒</button></div>`, "有 aria-label 卻沒有 role"],
    [`<b id="q">三個需求</b><div aria-labelledby="q"><input aria-label="需求 1"></div>`, "有 aria-label 卻沒有 role"],
    [`<div role="group" aria-label="選項" aria-labelledby="none"><button>甲</button></div>`, "aria-labelledby 指到的東西不存在、重複或沒有字"],
    [`<b id="q">甲</b><b id="q">乙</b><input aria-labelledby="q">`, "aria-labelledby 指到的東西不存在、重複或沒有字"]
  ]) assert.ok(check(html, [[/deco/, "裝飾"]]).includes(rule), `${html} 應該要抓到「${rule}」，實際是 ${check(html).join("、") || "沒抓到"}`);
});

/* ---------- 掃描看不出來的 ---------- */
test("控制台登錄成績：選到哪一組、哪個等第，除了顏色也讀得出來", async () => {
  const env = await openRoom("console"), { t, T, LESSONS } = env;
  const [n, p] = Object.keys(LESSONS).flatMap(k => LESSONS[k].pages.filter(q => q.type === "contest").map(q => [k, q]))[0];
  putPage(env, n, p, { open: true, scores: { 1: { wind: 90, body: "B", fan: "A" } } }, false); T.viewKey = null; t.run("render(true)");
  const on = label => t.$$(`[aria-label="${label}"] button`).filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent);
  assert.match(on("登錄哪一組").join(), /^第 1 組/);
  assert.deepEqual([on("受風距離"), on("車體結構等第"), on("風扇設計等第")], [["90 cm"], ["B"], ["A"]]);
  for (const b of t.$$(".ct-ctl button[aria-pressed]")) assert.equal(b.getAttribute("aria-pressed") === "true", b.classList.contains("primary"), b.textContent);
});
test("工具的底部固定列：aria-pressed 會讓按鈕變深綠色，只有原本就有的那幾種可以用", async () => {
  const env = await openRoom("console"), { t, T, LESSONS } = env, seen = new Set();
  for (const n of Object.keys(LESSONS)) for (const p of LESSONS[n].pages) for (const answered of [false, true]) {
    putPage(env, n, p, { open: true }, answered); T.viewKey = null; t.run("render(true)");
    for (const b of t.$$('.nb-dock .nb-acts [data-act="tool"][aria-pressed]')) seen.add(p.type + " " + b.dataset.op);
  }
  assert.deepEqual([...seen].sort(), ["household rules", "rshow now", "showtime focus", "sketch anon"]);
});
test("投影片頁：替代文字說得出是哪一頁的第幾張；選圖的那一排有名稱", () => {
  const env = createEnv({ page: "student", scripts: { until: "js/tools.js" } }), tool = env.run("TOOLS.slides"), p = { title: "能源", slides: [12, 30] };
  const at = step => ({ ps: () => ({ step }) });
  assert.match(tool.student(p, at(1)), /alt="能源：投影片第 2 張"/);
  assert.match(tool.screen(p, { step: 0 }), /alt="能源：投影片第 1 張"/);
  assert.match(tool.student({ slides: [12] }, at(0)), /alt="投影片第 1 張"/);
  assert.match(tool.controls(p, {}), /class="sl-thumbs" role="group" aria-label="投影片"/);
});
