/* 老師手機（控制台）與投影畫面 */
const tq = new URLSearchParams(location.search);
/* 老師登入憑證：一般裝置存在 localStorage（下次打開還在）；勾「教室公用電腦」就只存在
   sessionStorage，關掉瀏覽器就失效，下一位使用者拿不到老師權限。 */
const TOKEN_KEY = "lesson-teacher-token";
const TeacherToken = {
  get() { try { const v = sessionStorage.getItem(TOKEN_KEY); if (v !== null) return JSON.parse(v); } catch (e) {} return LS.get(TOKEN_KEY, null); },
  set(tok, shared) {
    try { if (shared) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(tok)); else sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
    if (shared) LS.del(TOKEN_KEY); else LS.set(TOKEN_KEY, tok);
  },
  del() { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} LS.del(TOKEN_KEY); }
};
/* 這台裝置的隨機碼：PIN 打錯的次數按裝置分開算；成功登入過的裝置，不會被別人一直打錯 PIN 鎖在外面。
   登出也保留（公用電腦一樣），資料庫只存它的雜湊。 */
let TEACHER_DEVICE = LS.get("lesson-teacher-device", null);
if (!TEACHER_DEVICE) { TEACHER_DEVICE = uid(); LS.set("lesson-teacher-device", TEACHER_DEVICE); }
const T = {
  token: TeacherToken.get(),
  sharedPc: LS.get("lesson-shared-pc", false),
  weakPin: LS.get("lesson-weak-pin", false),   // 登入時 PIN 不到 8 碼：提醒去改
  mode: tq.get("mode") === "screen" ? "screen" : "console",
  sid: tq.get("s") || null,
  phase: "login", tab: "class", msg: "",
  sessions: [], session: null, devices: [], responses: [], priv: null,
  net: true, pin: "", form: null, backupProduct: {}, busy: false,
  tokens: null, tokensAt: 0,
  cue: 0, sheet: null, jumpTo: null, actionAfter: 0, allNotes: !!LS.get("lesson-all-notes", false)   // 提詞本：第幾句、開著哪個面板、要換去哪一頁、幾毫秒後才能再按主按鈕
};
const app = document.getElementById("app");
if (T.mode === "screen") document.body.classList.add("screen");

// 備課試上（try.html，window.TRY 由 js/try.js 設定）的學生頁是另一張網頁，不會連到正式的學生頁
const STUDENT_URL = () => new URL(window.TRY ? "try-student.html" : "index.html", location.href).href.split("?")[0];
const L = () => LESSONS[T.session.lesson];
const st = () => T.session.state || {};
/* 老師臨時開的畫板（state.sketch，見 js/sketch-wall.js 的 SKWALL.live）：開著的時候「現在這一頁」就是那張畫板，
   原本那一頁（basePage）和它的狀態都留著不動，關掉就回去。 */
const sketchOn = () => typeof SKWALL !== "undefined" && !!SKWALL.live && !!TOOLS.sketch;
let adhocCache = null;
function adhocP() {
  const a = sketchOn() ? SKWALL.live.adhocPage(st()) : null;
  if (!a) return null;
  if (!adhocCache || adhocCache.id !== a.id || adhocCache.title !== a.title || adhocCache.prompt !== a.prompt) adhocCache = a;
  return adhocCache;
}
const basePage = () => pageById(T.session.lesson, st().page) || L().pages[0];
const curP = () => adhocP() || basePage();
const PS = id => pstate(st(), id);
const groupsMap = () => T.session.groups || {};
const gids = () => groupIds(groupsMap());
const repOf = (slot, g) => T.session.reps && T.session.reps[slot] && T.session.reps[slot][g];
const aiOf = g => T.session.ai_ops && T.session.ai_ops[g];
const activeSeats = () => [...new Set(T.devices.filter(d => d.status === "active" && sessionSeatNumbers(T.session).includes(d.seat)).map(d => d.seat))];
const studentLink = () => st().classKey ? STUDENT_URL() + "?k=" + encodeURIComponent(st().classKey) : STUDENT_URL() + "?c=" + T.session.code;
const productOf = g => (st().products && st().products[g]) || pickedProduct(T.responses, g) || "";

/* ---------- 啟動 ---------- */
async function boot() {
  if (!T.token) { T.phase = "login"; render(); return; }
  loadCourseNames();
  if (T.sid) { T.phase = T.mode; render(true); await refresh(true); return; }
  if (T.mode === "screen") { await waitForClass(); return; }
  await loadSessions();
}
/* 投影網址沒帶課堂編號（教室電腦的書籤）：停在「等老師開課」，每隔幾秒查一次課堂清單。
   今天開的、還在上的課堂剛好一堂就自己進去；不只一堂就列出來讓人點，不亂選。
   帶了課堂編號（?s=）不會走到這裡。 */
const WAIT_MS = 6000;
let waitT = null;
const waitingClasses = list => list.filter(s => s && s.id && s.active && CM.sameDay(s)).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
const screenLink = id => "?s=" + encodeURIComponent(id) + "&mode=screen";
async function waitForClass() {
  const token = T.token;
  clearTimeout(waitT); waitT = null;
  if (!token || T.sid || T.mode !== "screen") return;
  if (T.phase !== "wait") { T.phase = "wait"; T.waiting = []; T.net = true; render(true); }
  const r = await rpc("lesson_teacher_sessions", { p_token: token }).catch(() => null);
  if (token !== T.token || T.phase !== "wait") return;
  if (r && r.error === "TEACHER_AUTH") { logout(); return; }
  T.net = Array.isArray(r);
  if (T.net) {
    const live = waitingClasses(r);
    // 用 replace：按瀏覽器「上一頁」不會回到等待畫面又被帶進來
    if (live.length === 1) { location.replace(screenLink(live[0].id)); return; }
    T.waiting = live;
  }
  render();
  waitT = setTimeout(waitForClass, document.hidden ? WAIT_MS * 3 : WAIT_MS);
}
function waitView() {
  const live = T.waiting || [];
  const side = live.length
    ? `<div class="cv-agenda"><b>點要投影的那一堂</b><div class="t-list" style="display:grid;gap:.5em;margin-top:.5em">${live.map(s => `<a class="btn block" href="${screenLink(s.id)}" style="text-decoration:none">${esc(s.label)}　${esc(lessonFull(s.lesson))}　${fmtClock(Date.parse(s.created_at))} 開的</a>`).join("")}</div></div>`
    : `<div class="cv-agenda"><b>怎麼開始</b><ol><li>老師在自己的手機或電腦開課</li><li>這裡會自己換成那堂課的投影，不用再點</li></ol></div>`;
  return `<div class="sc sc-cover">
    <div class="cv-row"><span class="cv-chip">${SITE_NAME}</span><span class="cv-date">${todayZh()}</span></div>
    <div class="cv-main">
      <div class="cv-left"><h1 class="cv-title">等老師開課</h1><div class="cv-meta">${live.length ? `今天有 ${live.length} 堂課還沒結束，請點右邊要投影的那一堂。` : "還沒有今天開的課堂。"}</div></div>
      <div class="cv-right">${side}<a class="btn ghost" href="${esc(location.pathname)}" style="text-decoration:none">看全部課堂</a></div>
    </div>
  </div>
  <div class="sc-overlay err" id="netbar" ${T.net ? "hidden" : ""}>網路中斷，重新連線中…</div>`;
}
async function loadSessions() {
  const token = T.token;
  if (!token) return;
  const r = await rpc("lesson_teacher_sessions", { p_token: token });
  if (token !== T.token) return;
  if (r && r.error === "TEACHER_AUTH") { logout(); return; }
  T.sessions = Array.isArray(r) ? r : [];
  await CM.load();
  if (token !== T.token) return;
  T.phase = "sessions"; render(true);
  // 從課堂控制台按「開放與進度」過來（?w=班級代號）：直接打開那一班的作業
  const c = tq.get("w") && !T.work && CM.classes.find(x => x.class_key === tq.get("w") && !x.archived_at);
  if (c) WorkDesk.open(c);
}
/* 老師改過的課程名稱（課堂清單、控制台標頭、開課畫面都用）；讀不到就用 catalog.js 的原名 */
function loadCourseNames() {
  return rpc("lesson_course_names", { p_token: T.token }).then(n => { if (n && n.ok) { setCourseNames(n.names); render(true); } }).catch(() => {});
}
/* 離開一堂課（登出、課堂不存在）：停掉輪詢，並清掉畫面上的學生資料和老師筆記 */
function leaveSession() {
  responseCache = null; compactRetryAt = 0; nextWatch = null;
  clearTimeout(pollT); pollT = null; pollSeq++; pollN = 0; pollFails = 0;
  Object.assign(T, { session: null, devices: [], responses: [], priv: null, net: true, away: [], live: null,
    memoRev: undefined, noteEdit: null, memoEdit: null, backupProduct: {}, tab: "class" });
  CM.sessionEdit = null;
  liveAt = 0; livePage = liveStart = undefined;
}
function logout() {
  leaveSession(); if (typeof WorkDesk !== "undefined") WorkDesk.S = null;
  TeacherToken.del();
  Object.assign(T, { token: null, tokens: null, pin: "", phase: "login", sessions: [], form: null, work: false });
  render(true);
}
/* 等伺服器回應的期間可能已經登出或換了一堂課，回應只能用在原本那一堂 */
function canPoll(token, sid) { return token && sid && token === T.token && sid === T.sid && T.phase === T.mode; }

/* 老師登入裝置：登入時附上裝置說明，方便在清單裡認出是哪一台 */
function deviceLabel() {
  const ua = navigator.userAgent || "";
  const os = /iPad|Macintosh.*Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad"
    : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /CrOS/.test(ua) ? "Chromebook"
    : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "其他裝置";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\/|CriOS\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "瀏覽器";
  return os + "・" + br;
}
function fmtWhen(ms) {
  if (!ms) return "";
  const d = new Date(ms), now = new Date();
  const day = d.toDateString() === now.toDateString() ? "今天" : `${d.getMonth() + 1}/${d.getDate()}`;
  return day + " " + fmtClock(ms);
}
async function loadTokens(force) {
  if (T.tokensLoading || (!force && T.tokens && Date.now() - T.tokensAt < 30000)) return;
  T.tokensLoading = true; T.tokensAt = Date.now();
  const token = T.token, r = await rpc("lesson_teacher_tokens_list", { p_token: token });
  T.tokensLoading = false;
  if (token !== T.token) return;
  if (r && r.error === "TEACHER_AUTH") { logout(); return; }
  T.tokens = r && r.ok ? r.items : [];
  T.tokensErr = !(r && r.ok);
  render(true);
}

let pollT = null, pollN = 0, pollSeq = 0, pollFails = 0;
let responseCache = null, compactRetryAt = 0;
async function teacherSnapshot(args, seq) {
  const full = () => rpc("lesson_teacher_poll", args);
  if (!CLASSROOM_SYNC.compact || window.DEMO || Date.now() < compactRetryAt) return full();
  const cache = responseCache;
  const reuse = cache && cache.sid === args.p_id && cache.token === args.p_token &&
    T.net && cache.rows === T.responses && Date.now() - cache.at < 60000;
  const r = await rpc("lesson_teacher_poll_v2", { ...args, p_etag: reuse ? cache.tag : null });
  if (seq !== pollSeq || !canPoll(args.p_token, args.p_id)) return null;
  if (r?.error === "TEACHER_AUTH" || r?.error === "NO_SESSION") return r;
  const valid = r?.ok && r.session?.id === args.p_id;
  if (valid && r.compact === false && Array.isArray(r.responses)) return r;
  if (valid && r.compact === true && /^[a-f0-9]{64}$/.test(r.etag)) {
    if (r.unchanged === true && reuse && responseCache === cache && r.etag === cache.tag &&
        r.responses === undefined) return { ...r, responses: cache.rows };
    if (!r.unchanged && Array.isArray(r.responses)) return r;
  }
  // 舊伺服器或異常回覆立即退回原介面，避免每秒重試新版。
  compactRetryAt = Date.now() + 60000;
  responseCache = null;
  return full();
}
async function refresh(withPrivate) {
  const { token, sid } = T;
  if (!canPoll(token, sid)) return;
  // 切回前景或寫入後的重抓會取代原本的排程；只有最新一次的回應能更新畫面、安排下一次
  clearTimeout(pollT); pollT = null;
  const seq = ++pollSeq;
  // 離開提醒（js/focus.js）另外抓，不等它：它慢或失敗都不影響換頁和作答進度
  // 不用每次輪詢都抓：控制台約 3 秒一次、投影約 5 秒一次，上一趟還沒回來就不再發（FocusTeacher.poll）
  FocusTeacher.poll(token, sid);
  // 老師限定的內容每 15 次輪詢重抓一次：在手機改完筆記，教室電腦也會跟上
  const r = await teacherSnapshot({ p_token: token, p_id: sid, p_with_private: !!withPrivate || !T.priv || ++pollN % 15 === 0 }, seq);
  if (seq !== pollSeq || !canPoll(token, sid)) return;
  if (r && r.error === "TEACHER_AUTH") { logout(); return; }
  if (r && r.error === "NO_SESSION") { leaveSession(); T.sid = null; render(true); await loadSessions(); return; }
  const receivedAt = Date.now();
  let loaded = true;
  if (r?.session && r.ok !== false && typeof CourseLoader !== "undefined" && !CourseLoader.ready(r.session.lesson)) {
    loaded = await CourseLoader.ensure(r.session.lesson);
    if (seq !== pollSeq || !canPoll(token, sid)) return;
    if (!loaded && !pollFails) toast("教材載入失敗，正在重試，若持續失敗請重新整理。");
  }
  const ok = !!(loaded && r && r.ok !== false && r.session && LESSONS[r.session.lesson]);
  pollFails = ok ? 0 : pollFails + 1;
  pollT = setTimeout(() => refresh(), ok ? (document.hidden ? 4000 : 1000) : retryDelay(pollFails));
  if (!ok) { T.net = false; if (T.session) renderLive(); else render(true); return; }
  T.net = true;
  Clock.sync(r.now, receivedAt);
  if (T.session && r.session.rev < T.session.rev) { renderLive(); return; } // 比畫面上還舊的資料不要蓋回去
  T.session = r.session; T.devices = r.devices || []; T.responses = r.responses || [];
  if (followNext()) return;
  if (r.unchanged) {
    responseCache.changed = false;
  } else if (r.compact === true) {
    // 連續兩次都得傳完整作答，短暫跳過指紋計算，避免交卷尖峰多做工。
    const changed = !!responseCache && responseCache.sid === sid && responseCache.token === token &&
      responseCache.tag !== r.etag;
    if (changed && responseCache.changed) compactRetryAt = Date.now() + 10000;
    responseCache = { token, sid, rows:T.responses, tag:r.etag, at:Date.now(), changed };
  } else responseCache = null;
  if (r.private) T.priv = r.private;
  // 投影便條的文字放在老師限定資料裡：有人存過（memoRev 變了）就馬上重抓，投影不用等
  const mr = st().memoRev || 0, seen = T.memoRev;
  if (seen !== undefined && mr !== seen && !r.private && !withPrivate) return refresh(true);
  T.memoRev = mr;
  render();
  fillMissingReps();
  liveWatch();
}
/* 這堂課已經接著上下一節（state.nextSession，由 CM.nextPeriod 寫入）：投影和老師其他裝置自己換過去。
   nextWatch：這個分頁看過、當時還沒有記號的那一堂。打開時就有記號＝老師回來看舊課，不跳。
   自己按「開始第 N 節」的那一台由 startNextPeriod 換頁：太早離開，上一節會來不及結束。 */
let nextWatch = null;
function followNext() {
  const next = st().nextSession?.id;
  if (!next) { nextWatch = T.sid; return false; }
  if (nextWatch !== T.sid || CM.launching) return false;
  if (T.noteEdit || T.memoEdit || (T.mode !== "screen" && isTyping())) return false; // 提詞、便條或別的欄位打到一半：打完後，下一次輪詢再換
  clearTimeout(pollT); pollT = null;
  // 用 replace：按瀏覽器「上一頁」不會回到舊的那一節又被帶走
  location.replace("?s=" + encodeURIComponent(next) + (T.mode === "screen" ? "&mode=screen" : ""));
  return true;
}
/* 開好下一節就換過去（控制台的確認畫面、課堂清單共用）。按下後鎖到換頁為止，失敗才解開 */
async function startNextPeriod(id, plain) {
  const job = CM.nextPeriod(id, { plain: !!plain }); // 呼叫當下就鎖住（CM.launching），接著重畫，按鈕變成「準備中…」
  T.nextFrom = id; render(true);
  const r = await job.catch(() => null);
  if (r && r.busy) return;
  if (r && r.id) { if (r.warn) alert(r.warn); location.href = "?s=" + encodeURIComponent(r.id); return; }
  T.nextPlain = !!(r && r.canPlain) && id; // 上一節的內容帶不過來：確認畫面多一顆「不帶入，直接開」
  toast(r && r.error || "沒有成功，請再按一次"); render(true);
}

/* ---------- 班級固定網址接到哪一堂（資料庫規則見 db/class_live.sql） ----------
   打開控制台、換頁：那堂沒有學生在用才改接到這堂（auto）
   開始上課計時、按「改接到這堂」、開新課：一定改接到這堂（force） */
let liveAt = 0, liveBusy = false, livePage, liveStart;
async function liveSync(mode) {
  if (!T.sid || !T.session || !st().classKey) return;
  if (liveBusy && mode !== "force") return;
  liveBusy = true; liveAt = Date.now();
  const { token, sid } = T;
  const r = await rpc("lesson_teacher_live", { p_token: token, p_id: sid, p_mode: mode || "read" });
  liveBusy = false;
  if (!canPoll(token, sid)) return;
  if (!r || !r.ok) return;
  T.live = r;
  if (mode === "force" && r.claimed) toast("學生網址已改接到這堂課");
  render();
}
function liveWatch() {
  if (!st().classKey) return;
  const page = st().page, start = st().classStart || null;
  const moved = livePage !== undefined && page !== livePage, started = liveStart !== undefined && start && start !== liveStart;
  livePage = page; liveStart = start;
  if (!liveAt) liveSync("auto"); // 剛打開控制台或投影
  else if (T.mode === "console" && started) liveSync("force");
  else if (T.mode === "console" && moved) liveSync("auto");
  else if (Date.now() - liveAt > 15000) liveSync("read");
}
/* 已結束的課：頂端標出來，可以按「恢復這堂課」接著上（資料庫 lesson_teacher_close 帶 p_active = true） */
const classEnded = () => !!(T.session && T.session.active === false);
function endedAlert() {
  if (!classEnded()) return "";
  return `<div class="t-alert"><b>這堂課已結束，學生不能登入</b><span class="small">要接著上這堂課，按「恢復這堂課」。作答資料都還在；學生的班級網址會改接到這堂，平板約 20 秒內會自動進來。</span>
    <div class="row"><button class="btn gold sm" data-act="reopenclass">恢復這堂課</button></div></div>`;
}
const liveElsewhere = () => !!(T.live && T.live.key && T.live.active && !T.live.mine && T.live.code);
function liveAlert() {
  if (!liveElsewhere()) return "";
  const v = T.live;
  return `<div class="t-alert"><b>學生網址現在接到另一堂：${esc(lessonName(v.lesson))}（代碼 ${esc(v.code)}）</b><span class="small">${v.busy ? `那堂課還有 ${v.online} 台平板在線上，所以沒有自動換過來。` : ""}要讓學生用固定網址或桌卡 QR code 進這堂課，請按「改接到這堂」，平板約 20 秒內會自動換過來。</span>
    <div class="row"><button class="btn gold sm" data-act="livehere">改接到這堂</button></div></div>`;
}
/* 新增的送出活動（例如 2-6 選產品）在舊課堂沒有代表：只補缺的，不動已經排好或老師改過的 */
let repFillTried = null;
async function fillMissingReps() {
  if (T.mode !== "console" || !T.session || repFillTried === T.sid) return;
  const have = T.session.reps || {};
  const missing = (L().slots || []).filter(slot => !have[slot] || gids().some(g => !have[slot][g]));
  if (!missing.length) return;
  repFillTried = T.sid;
  const roles = buildRoles(groupsMap(), T.session.lesson);
  const reps = JSON.parse(JSON.stringify(have));
  missing.forEach(slot => { reps[slot] = Object.assign({}, roles.reps[slot], reps[slot]); });
  const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_reps: reps });
  if (r && r.ok) await refresh();
}

/* ---------- 寫入 ---------- */
/* 這一頁進行到哪個階段：開放、收票、公布、手套第幾輪、重設過幾次 */
const pageStage = x => JSON.stringify([!!x.open, !!x.ended, !!x.published, x.round, x.phase, x.resetAt]);
// more(s)：要和狀態一起存的分組、代表、人數（改出缺席用），同一次寫入，不會只存到一半
/* 上一個動作還在送出時老師又按了：出一行短提示，不要靜靜地沒反應。
   只在老師剛按過（tapAt）才出，輪詢或自動動作不出；3 秒內不重複，連按也不會洗版。 */
let tapAt = 0, busyHintAt = 0;
function busyHint() {
  const now = Date.now();
  // 投影畫面不出這種提示：那是對老師說的話，不給全班看
  if (T.mode === "screen" || now - tapAt > 1500 || now - busyHintAt < 3000) return;
  busyHintAt = now; toast("上一個動作還在送出，請稍等");
}
const WRITE_MS = 7000; // 老師按鈕的寫入等這麼久就算逾時（一般查詢是 12 秒）
async function patchState(fn, more) {
  if (T.busy) busyHint();
  if (T.busy || !T.session) return false;
  const { token, sid } = T, page = curP().id, before = pageStage(PS(page));
  T.busy = true; document.body.classList.add("busy");
  try {
    for (let i = 0; i < 3; i++) {
      // 另一台控制台剛換頁、收票、公布或重設：舊按鈕的動作不能套到新的階段上
      if (i && (curP().id !== page || pageStage(PS(page)) !== before)) { toast("課堂狀態已更新，請確認後再操作"); return false; }
      const s = JSON.parse(JSON.stringify(T.session.state || {}));
      s.pages = s.pages || {};
      fn(s);
      const extra = more ? more(s) : null;
      const sentRev = T.session.rev;
      const args = Object.assign({ p_token: token, p_id: sid, p_rev: sentRev, p_state: s }, extra);
      let r = await rpc("lesson_teacher_update", args, WRITE_MS);
      if (!canPoll(token, sid) || !T.session) return false;
      if (r && r.error === "NETWORK") {
        // 連線斷掉或逾時：不知道有沒有送到。把「一模一樣的那一筆」（同一個版號、同一份內容）再送一次：
        // 伺服器只收版號對得上的寫入，前一筆若已經送到（或晚一點才到），這一筆會被擋下來，不會做兩次。
        // 不能重新算一次再送：「加 30 秒」「下一步」重算會變成做兩次。
        r = await rpc("lesson_teacher_update", args, WRITE_MS);
        if (!canPoll(token, sid) || !T.session) return false;
        if (r && !r.ok) {
          // 被擋下來（多半是前一筆其實送到了）或還是連不上：重抓課堂狀態，內容已經是要寫的那一份就算成功
          for (let k = 0; k < 2; k++) {
            await refresh();
            if (!canPoll(token, sid) || !T.session) return false;
            if (same(T.session.state, s)) { render(true); return true; }
            if (T.session.rev !== sentRev) break; // 已經拿到新的狀態，而且不是我們要寫的
          }
          toast(r.error === "CONFLICT" ? "課堂狀態已更新，請確認後再操作" : "沒有成功，請再按一次（" + (r.error || "網路") + "）");
          return false;
        }
      }
      if (r && r.ok) {
        if (!(r.rev < T.session.rev)) {
          T.session.state = s; T.session.rev = r.rev;
          if (extra) Object.assign(T.session, { groups: extra.p_groups, reps: extra.p_reps, ai_ops: extra.p_ai, seats: extra.p_seats });
          render(true);
        } // 輪詢可能已經先拿到更新的狀態
        return true;
      }
      if (r && r.error === "CONFLICT") { await refresh(); if (!canPoll(token, sid) || !T.session) return false; continue; }
      toast("沒有成功，請再按一次（" + (r && r.error || "網路") + "）"); return false;
    }
    toast("沒有成功，請再按一次");
  } finally { T.busy = false; document.body.classList.remove("busy"); }
  return false;
}
function pg(s, id) { s.pages[id] = s.pages[id] || {}; return s.pages[id]; }
/* 手套挑戰操作者：還沒指定、或指定的人沒登入（而組裡有別人登入）的組，依「現在有登入的人」挑，存進頁面狀態，學生平板照這份顯示 */
function fillGloveOps(x, round) {
  const G = groupSeats(groupsMap()), on = activeSeats();
  x.ops = Object.assign({}, x.ops); x.ops[round] = Object.assign({}, x.ops[round]);
  const manual = (x.opsManual && x.opsManual[round]) || {};
  Object.keys(G).forEach(g => {
    const cur = +x.ops[round][g];
    if (G[g].includes(cur) && (manual[g] || on.includes(cur) || !G[g].some(s => on.includes(s)))) return;   // 老師指定的、或已指定且有登入的，不換人
    x.ops[round][g] = glovePickOp(G[g], on, round, round === 2 ? gloveOpOf(x, G[g], 1, g) : null);
  });
}
/* 控制台顯示用：已經存了就用存的，還沒按該輪就先預覽「現在按下去會挑到誰」 */
function gloveOpShown(x, round, g, seats) {
  const o = x.ops && x.ops[round] && +x.ops[round][g];
  return o && seats.includes(o) ? o : glovePickOp(seats, activeSeats(), round, round === 2 ? gloveOpShown(x, 1, g, seats) : null);
}
/* 收起結果或重新開放作答：公布時寫進課堂狀態的答案也要拿掉，不然學生平板還讀得到 */
function clearAnswer(x) { delete x.answer; delete x.answers; delete x.why; }
/* 留著補交的頁（規則在 js/makeup.js）：open 不動，記 late 和老師第一次離開的時間 lateAt，之後才送出的算補交 */
function keepLate(s, id) { const x = pg(s, id); x.late = true; x.lateAt = x.lateAt || Clock.now(); }
// 收卷：不再是補交中，但 lateAt 留著，之後公布、下載 CSV 還分得出誰是補交
function endPage(x) { x.open = false; x.ended = true; delete x.late; }
/* 換頁要改的狀態，act.go 和 act.goLate 共用 */
function goState(s, id) {
  if (s.sketch && sketchOn()) SKWALL.live.adhocClose(s); // 換頁就收掉臨時畫板
  const from = pageById(T.session.lesson, s.page);
  if (!s.classStart && from && from.type === "login" && id !== s.page) s.classStart = Clock.now();
  // 2-8 這種標 linger 的頁離開時不問，本來就留著補交；在這裡記時間，從哪一顆按鈕離開都記得到
  if (makeupOn("late") && from && from.linger && id !== s.page && pg(s, from.id).open) keepLate(s, from.id);
  s.page = id;
  if (s.pages && s.pages[id]) { delete s.pages[id].pager; /* 換到新的一頁，投影回到自動翻頁 */ delete s.pages[id].late; /* 翻回補交中的頁，全班又一起作答了 */ }
  if (makeupOn("pass")) { const x = pg(s, id); x.at = x.at || Clock.now(); } // 教過哪些頁：課後頁只列教過的
  // 進到手套挑戰帶入頁（或直接跳到 2-2）就先指定第一輪操作者，學生平板馬上看得到
  if ((id === "2-2p" || id === "2-2") && pageById(T.session.lesson, "2-2")) { const x = pg(s, "2-2"); if (!x.round || x.round === 1) fillGloveOps(x, 1); }
}
const act = {
  // 從「上課前」頁按下一頁時，若還沒開始計時就自動開始
  // endId：先把那一頁收卷再換頁，同一次寫入，學生不會看到兩頁同時開放
  go: (id, endId) => patchState(s => { if (endId) endPage(pg(s, endId)); goState(s, id); }),
  // 換頁，但 from 那一頁留著讓沒交的人補交
  goLate: (id, from) => patchState(s => { keepLate(s, from); goState(s, id); }),
  open: id => patchState(s => { const x = pg(s, id); x.open = true; x.ended = false; x.openedAt = x.openedAt || Clock.now(); }),
  end: id => patchState(s => endPage(pg(s, id))),
  reopen: id => patchState(s => { const x = pg(s, id), tool = toolOf(curP()); x.open = true; x.ended = false; if (!(tool && tool.reopenKeepsPublished)) { x.published = false; clearAnswer(x); } x.openedAt = x.openedAt || Clock.now(); delete x.late; delete x.lateAt; }),
  publish: id => patchState(s => {
    const x = pg(s, id); if (id === "2-2" && !x.published && !gloveCanPublish(x)) return;
    if (!x.published && (x.open || !x.ended)) return; // 還在作答就不能公布：先按「結束作答」
    if (x.published) clearAnswer(x);
    x.published = !x.published; if (x.published) endPage(x);
    // 有標準答案的頁（1-6 投票、1-7 判斷）：答案平時放在老師限定資料，按公布才寫進課堂狀態，學生和投影才看得到
    const key = privGet(T.priv, T.session.lesson, id), type = pageById(T.session.lesson, id).type;
    if (x.published && key && key.answer && type === "vote") { x.answer = key.answer; x.why = key.why || ""; }
    if (x.published && key && key.answers && type === "judge") x.answers = key.answers;
  }),
  classStart: on => patchState(s => { s.classStart = on ? Clock.now() : null; }),
  step: (id, n) => patchState(s => { pg(s, id).step = n; }),
  // 投影分頁：move 是累計翻了幾次，投影照差額翻；自己翻過就停在那一頁，按「繼續自動翻頁」才會再自己動
  pager: (id, v) => patchState(s => { const x = pg(s, id), o = x.pager || {}; x.pager = v === "hold" || v === "auto" ? { hold: v === "hold", move: o.move || 0 } : { hold: true, move: (o.move || 0) + Number(v) }; }),
  timer: sec => patchState(s => { s.timer = sec ? { end: Clock.now() + sec * 1000, total: sec } : null; }),
  extend: sec => patchState(s => {
    const now = Clock.now(), on = s.timer && s.timer.end > now;
    s.timer = { end: (on ? s.timer.end : now) + sec * 1000, total: (on ? s.timer.total : 0) + sec };
  }),
  glove: phase => patchState(s => {
    const x = pg(s, "2-2"); x.published = false;
    if (phase === "r1" || phase === "r2") fillGloveOps(x, phase === "r1" ? 1 : 2);
    if (phase === "r1") { x.open = true; x.ended = false; x.round = 1; x.phase = "r1"; s.timer = { end: Clock.now() + 45000, total: 45 }; }
    if (phase === "reset") { x.phase = "reset"; s.timer = { end: Clock.now() + 30000, total: 30 }; }
    if (phase === "r2") { x.open = true; x.ended = false; x.round = 2; x.phase = "r2"; s.timer = { end: Clock.now() + 45000, total: 45 }; }
  }),
  seg: n => patchState(s => { pg(s, "2-7").seg = n; }),
  hold: (g, id) => patchState(s => { s.hold = s.hold || {}; if (id) s.hold[g] = id; else delete s.hold[g]; }),
  focus: (id, g) => patchState(s => { const x = pg(s, id); x.focus = x.focus === g ? null : g; })
};
async function teacherWrite(page, owner, part, value, extra) {
  const { token, sid } = T;
  const r = await rpc("lesson_teacher_write", Object.assign({ p_token: token, p_id: sid, p_page: page, p_owner: owner, p_part: part, p_value: value, p_set_sent: false, p_hidden: null }, extra || {}));
  if (!canPoll(token, sid)) return false;
  const ok = !!(r && r.ok);
  if (!ok) toast("沒有成功，請再按一次");
  await refresh(); return ok;
}

/* 工具外掛（js/tools.js）用的介面 */
const TAPI = {
  get T() { return T; }, PS, st, patchState, pg, act, gids, groupsMap, toast, render, teacherWrite,
  people: id => personResponses(T.responses, id), group: (id, g) => groupResponse(T.responses, id, g),
  seats: () => sessionSeatNumbers(T.session), seatGroup: seat => groupsMap()[seat],
  get isScreen() { return T.mode === "screen"; }
};
/* ---------- 畫面 ---------- */
/* 下拉選單：只有「正在選」的那幾秒才算（重畫會把展開的選單關掉）。選完之後游標還停在上面，不能讓整個控制台一直不更新。 */
let selectAt = 0;
const SELECT_MS = 8000;
["pointerdown", "keydown", "focusin"].forEach(type => document.addEventListener(type, e => { if (e.target && e.target.tagName === "SELECT") selectAt = Date.now(); }, true));
document.addEventListener("change", e => { if (e.target && e.target.tagName === "SELECT") selectAt = 0; }, true);
function isTyping() {
  const a = document.activeElement;
  if (!a) return false;
  if (a.tagName === "SELECT") return Date.now() - selectAt < SELECT_MS;
  return a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /text|number|password/.test(a.type));
}
let lastHTML = "";
/* 工具自己管的畫面（例如畫板的作品牆，不能每秒整塊重畫）：每次重畫或輪詢之後叫工具的 live()，讓它把那一塊接回去、餵新資料 */
function toolLive() {
  if (!T.session || T.phase !== T.mode) return;
  const tp = curP(), tool = toolOf(tp);
  if (tool && tool.live) try { tool.live(tp, PS(tp.id), TAPI); } catch (err) { console.error(err); }
}
function render(force) { renderMain(force); toolLive(); if (typeof StudentView !== "undefined") StudentView.sync(); }
function renderMain(force) {
  if (CM.dragging && !force) { renderLive(); return; }
  if (T.mode === "screen" && T.phase === "screen") {
    const html = screenView();
    if (html !== lastHTML) { screenSwap(html); lastHTML = html; const tp = T.session && curP(), tool = toolOf(tp); if (tool && tool.screenMount) try { tool.screenMount(tp, PS(tp.id), TAPI); } catch (err) { console.error(err); } }
    // 投票進行時，畫面骨架不含即時票數，輪詢只更新數字和進度。
    const count = app.querySelector("[data-vote-count]");
    if (count) {
      const p = curP(), { n } = voteTally(T.responses, p.id, p.options);
      if (count.textContent !== String(n)) {
        count.textContent = n;
        const fill = app.querySelector(".sc-progress i");
        if (fill) fill.style.width = Math.min(100, n / Math.max(1, T.session.seats) * 100) + "%";
      }
    }
    renderLive(); return;
  }
  // 換頁、換分頁：提詞回到第一句、收起面板、捲回最上面
  const key = T.phase === "console" && T.session ? [T.sid, T.tab, curP().id].join("/") : null, changed = key !== T.viewKey;
  // 正在改提詞或便條時，別的裝置換頁也先不重畫，打到一半的字才不會不見
  if (!force && (isTyping() || T.sheet === "notes" || (changed && (T.noteEdit || T.memoEdit)))) { renderLive(); return; }
  if (changed) Object.assign(T, { viewKey: key, cue: 0, sheet: null, jumpTo: null, noteEdit: null, memoEdit: null });
  const html = T.phase === "login" ? loginView() : T.phase === "wait" ? waitView() : T.phase === "sessions" ? sessionsView() : consoleView();
  if (html === lastHTML && !force) { renderLive(); return; }
  const a = document.activeElement, id = a && a.id;
  const btnAt = !force && !changed && a && a.tagName === "BUTTON" ? [...app.querySelectorAll("button")].indexOf(a) : -1;
  const y = changed ? 0 : window.scrollY;
  const was = app.querySelector(".nb-sheet"), keep = was && was.dataset.kind === T.sheet, bodyY = keep ? was.querySelector(".nb-body").scrollTop : 0;
  // 重畫時，已經打開的收合區維持打開；剛換頁就照這一頁的預設（data-auto）
  const opened = changed ? null : [...app.querySelectorAll("details[id][open]")].map(d => d.id);
  app.innerHTML = html; lastHTML = html;
  if (opened) opened.forEach(i => { const d = document.getElementById(i); if (d) d.open = true; });
  else app.querySelectorAll("details[data-auto]").forEach(d => { d.open = true; });
  toolLive(); // 先接回去再捲回原位，頁面高度才對
  const sheet = app.querySelector(".nb-sheet");
  if (sheet) openSheet(sheet, bodyY);
  window.scrollTo(0, y);
  if (id && !changed) { const n = document.getElementById(id); if (n) n.focus({ preventScroll: true }); }
  if (btnAt >= 0) { const n = app.querySelectorAll("button")[btnAt]; if (n && n.dataset.act === a.dataset.act && n.dataset.v === a.dataset.v) n.focus({ preventScroll: true }); }
  renderLive();
}
function openSheet(sheet, bodyY) {
  sheet.dataset.kind = T.sheet;
  sheet.addEventListener("cancel", e => { e.preventDefault(); dismissSheet(); });
  // 點面板外面就關掉
  sheet.addEventListener("click", e => {
    if (e.target !== sheet) return;
    const r = sheet.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismissSheet();
  });
  sheet.showModal(); sheet.querySelector(".nb-body").scrollTop = bodyY;
}
function dismissSheet() { if (T.sheet === "nextperiod" && CM.launching) return; /* 下一節正在開，關掉面板也停不下來 */ T.sheet = null; T.jumpTo = null; T.noteEdit = null; render(true); }
function renderLive() {
  const t = T.session && st().timer;
  document.querySelectorAll("[data-timer]").forEach(el => {
    if (!t || !t.end) { el.hidden = true; return; }
    const left = (t.end - Clock.now()) / 1000; el.hidden = left < -3; el.textContent = fmtLeft(left); el.classList.toggle("low", left <= 30);
    // 最後 10 秒跳動提醒；重畫後接著同一個節拍跳，不會從頭開始
    const last = left <= 10 && left > 0; el.classList.toggle("last", last);
    if (last && !el.style.animationDelay) el.style.animationDelay = -(Date.now() % 1000) + "ms";
  });
  const nb = document.getElementById("netbar"); if (nb) nb.hidden = T.net;
  document.querySelectorAll("[data-away]").forEach(el => { el.textContent = fmtAway((Clock.now() - +el.dataset.away) / 1000); });
  renderPace();
}
// 已上課時間，對照目前這一頁的預估時段（例如「20–24 分」）
function renderPace() {
  const start = T.session && !classEnded() && st().classStart; // 按了「結束這堂課」就不再算已上多久
  const el = document.querySelector("[data-elapsed]"), pe = document.querySelector("[data-pace]");
  if (el) { el.hidden = !start; if (start) el.textContent = "已上 " + fmtLeft((Clock.now() - start) / 1000); }
  if (!pe || !start) return;
  const p = curP(), m = (Clock.now() - start) / 60000;
  const r = /(\d+)\s*[–-]\s*(\d+)\s*分/.exec(p.time || "");
  const now = `已上 <b>${Math.floor(m)}</b> 分`;
  let cls = "", msg = "";
  if (!r) { msg = `${now}・這一頁沒有預估時間`; }
  else {
    const a = +r[1], b = +r[2];
    if (m < a - 0.5) { cls = "fast"; msg = `${now}・這頁預估 ${a}–${b} 分，比預估快 ${Math.round(a - m)} 分`; }
    else if (m <= b) { const left = b - m; cls = left < 1 ? "near" : "ok"; msg = `${now}・這頁預估 ${a}–${b} 分，${left < 1 ? "這段快結束了" : `時間剛好，這段還有 ${Math.floor(left)} 分`}`; }
    else { cls = "late"; msg = `${now}・這頁預估 ${a}–${b} 分，超過 ${Math.max(1, Math.round(m - b))} 分`; }
  }
  const html = msg;
  if (pe.innerHTML !== html) pe.innerHTML = html;
  pe.className = "pace " + cls;
}
setInterval(renderLive, 500);
function toast(msg) { const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }
const dis = ok => ok ? "" : "disabled";
/* ---------- 再按一次確定 ----------
   待確認的動作記在 T.confirm（{ key, until }），不記在按鈕上：畫面每秒可能整塊重畫，按鈕會被換成新的，
   記在按鈕上的話學生一交卷、一登入，老師的第一下就白按了。畫按鈕時用 confirmLabel() 決定文字，
   按下去時用 askTwice() 比對。換了分頁（重設這一頁、提詞、便條還要同一頁）就不算數。 */
const CONFIRM_MS = 4000;
const CONFIRM_TEXT = { nextfrom: "再按一次確定", archive: "再按一次確定", resetpage: "再按一次確定", resetall: "再按一次確定",
  rerole: "再按一次確定重排", close: "再按一次確定結束", notereset: "再按一次確定還原", memodel: "再按一次確定刪除", lateend: "再按一次確定收件" };
function confirmKey(a, id) {
  const inClass = T.phase === "console" && !!T.session;
  return [a, id || "", inClass ? T.sid : "", inClass ? T.tab : "", inClass && ["resetpage", "notereset", "memodel"].includes(a) ? curP().id : ""].join("|");
}
const confirmOn = (a, id) => !!T.confirm && T.confirm.key === confirmKey(a, id) && Date.now() < T.confirm.until;
// normal：平常的按鈕文字（已經 esc 過的）
const confirmLabel = (a, id, normal) => confirmOn(a, id) ? CONFIRM_TEXT[a] : normal;
/* 第一下：記下來、按鈕改成「再按一次確定…」，回傳 true（呼叫的地方就先不做）；4 秒內同一顆再按一下回傳 false，可以做了。
   逾時不靠 clearTimeout：每次第一下都是一個新的 T.confirm 物件，計時器醒來時只認自己那一個。 */
function askTwice(t) {
  const a = t.dataset.act, id = t.dataset.id;
  if (confirmOn(a, id)) { T.confirm = null; return false; }
  const old = t.textContent, armed = CONFIRM_TEXT[a];
  const mine = T.confirm = { key: confirmKey(a, id), until: Date.now() + CONFIRM_MS };
  t.textContent = armed;
  setTimeout(() => {
    if (T.confirm !== mine) return; // 已經按了第二下，或改按別顆
    T.confirm = null;
    // 這一顆（或重畫後換上來的那一顆）改回原本的字
    if (t.textContent === armed) t.textContent = old;
    app.querySelectorAll(`[data-act="${a}"]`).forEach(el => { if ((el.dataset.id || "") === (id || "") && el.textContent === armed) el.textContent = old; });
    render();
  }, CONFIRM_MS);
  return true;
}

/* 登入與課堂清單 */
function loginView() {
  return `<div class="t-wrap" style="padding-top:40px"><h1>老師登入</h1><p class="muted">${SITE_NAME}｜${SITE_NAME_EN}</p>
    <input type="password" inputmode="numeric" id="pin" data-bind="pin" aria-label="老師 PIN" placeholder="老師 PIN" autocomplete="current-password">
    <label class="row small"><input type="checkbox" data-bind="sharedpc" ${T.sharedPc ? "checked" : ""}> 這是教室公用電腦（關掉瀏覽器就自動登出）</label>
    ${T.msg ? `<div class="banner bad">${esc(T.msg)}</div>` : ""}
    <button class="btn primary block" data-act="login">登入</button></div>`;
}
function sessionsView() {
  let h = `<div class="t-head"><b>${SITE_NAME}</b><span class="spacer"></span><button class="btn ghost sm" data-act="logout">登出</button></div><div class="t-wrap">`;
  if (T.form) return h + CM.view(T.form) + `</div>`;
  if (T.work && WorkDesk.S) return h + WorkDesk.view() + `</div>`;
  if (T.weakPin) h += `<div class="banner wait" style="margin-bottom:12px">目前的 PIN 不到 8 碼，比較好猜。請進任一堂課的「登入」分頁，在「更改老師 PIN」改成 8 碼以上。</div>`;
  h += CM.tiles();
  if (TRY_ENTRY && !window.TRY) h += tryEntry();
  h += `<section class="t-sec"><h3>最近的課堂</h3><div class="t-list">${T.sessions.length ? T.sessions.map(s => `<div class="it"><span><b class="mono">${s.code}</b>　${esc(lessonFull(s.lesson))}　${esc(s.label)}<br><span class="small muted">${new Date(s.created_at).toLocaleString("zh-TW")}${s.active ? "" : "・已結束"}</span></span><span class="row">${nextFromList(s)}<a class="btn sm" href="?s=${s.id}">控制台</a><a class="btn sm ghost" href="?s=${s.id}&mode=screen" target="_blank" rel="opener">投影</a><button class="btn sm ghost" data-act="archive" data-id="${s.id}">${confirmLabel("archive", s.id, "移除")}</button></span></div>`).join("") : `<p class="muted small">還沒有課堂。</p>`}</div></section>`;
  return h + `</div>`;
}
/* 「備課試上」入口（開關是 js/common.js 的 TRY_ENTRY）。畫面上排在「我的班級」上面；
   程式裡放在後面再用 order 提上來，因為大標的樣式只給 .t-wrap 的第一個區塊。 */
function tryEntry() { return `<a class="btn ghost" href="try.html" style="order:-1;text-decoration:none">備課試上</a>`; }
/* 最近的課堂：隔週接著上從這裡按。沒有班級代號的舊課、最後一節、同一班已經有更新的下一節，都不出現 */
function nextFromList(s) {
  const n = nextLessonOf(s.lesson), label = nextPeriodLabel(s.lesson);
  if (!s.classKey || !label || T.sessions.some(o => o.lesson === n && CM.sameClass(o, { id: s.profileId, classKey: s.classKey }) && new Date(o.created_at) > new Date(s.created_at))) return "";
  return `<button class="btn sm" data-act="nextfrom" data-id="${s.id}" ${dis(!CM.launching)}>${CM.launching && T.nextFrom === s.id ? "準備中…" : confirmLabel("nextfrom", s.id, `接著上${esc(label)}`)}</button>`;
}
function parseRoster(text, seats) {
  const allowed = Array.isArray(seats) ? seats : Array.from({length: seats}, (_,i)=>i+1);
  const map = {}; const lines = String(text || "").split(/\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) return { error: "請填分組" };
  for (let i = 0; i < lines.length; i++) {
    const nums = lines[i].split(/[,，、\s]+/).filter(Boolean).map(Number);
    for (const n of nums) {
      if (!Number.isInteger(n) || n < 1 || !allowed.includes(n)) return { error: `第 ${i + 1} 組有不在班級名單內的座號：${n}` };
      if (map[n]) return { error: `座號 ${n} 重複出現` };
      map[n] = i + 1;
    }
  }
  const missing = allowed.filter(s => !map[s]);
  if (missing.length) return { error: `這些座號沒有分組：${missing.join("、")}` };
  return { map };
}
function rosterText(map) { return Object.values(groupSeats(map)).map(a => a.join(", ")).join("\n"); }

/* ---------- 控制台 ---------- */
function tabs() {
  return `<div class="t-tabs" role="group" aria-label="控制台分頁">${[["class", "上課"], ["groups", "分組"], ["login", "登入"], ["data", "資料"]].map(([k, l]) => `<button data-act="tab" data-v="${k}" aria-pressed="${T.tab === k}">${l}</button>`).join("")}</div>`;
}
function consoleView() {
  if (!T.session) return `<div class="t-wrap"><p class="muted" role="status">${T.net ? "連線中…" : "網路中斷，重新連線中…"}</p></div>`;
  const p = curP(), s = T.session;
  const alerts = endedAlert() + pendingAlerts() + liveAlert() + FocusTeacher.alert();
  // 上課分頁是提詞本；四個分頁在每一頁的同一個位置
  if (T.tab === "class") return `<div class="t-wrap t-console notebook">
    <header class="nb-head"><button class="nb-menu" data-act="sheet" data-v="menu">${nbIcon("menu")}課程目錄</button>
    <div class="nb-tools" title="${esc(lessonFull(s.lesson))}・${esc(s.class_label)}">${FocusTeacher.badge()}<span class="nb-id"><b>代碼 <span class="mono">${esc(s.code)}</span></b><small>${esc(lessonName(s.lesson))}・${esc(s.class_label)}</small></span></div></header>${tabs()}
    <div id="netbar" class="banner bad" ${T.net ? "hidden" : ""}>網路中斷，重新連線中…</div>${alerts}${classTab(p)}</div>`;
  let h = `<div class="t-head t-console-head"><span class="code">${s.code}</span><b>${esc(lessonName(s.lesson))}</b><span class="small t-class-label" title="${esc(s.class_label)}">${esc(s.class_label)}</span>${FocusTeacher.badge()}<span class="mono t-elapsed" data-elapsed hidden></span><span class="mono" data-timer></span></div>
  <div id="netbar" class="banner bad" style="border-radius:0" ${T.net ? "hidden" : ""}>網路中斷，重新連線中…</div><div class="t-wrap t-console">`;
  h += alerts + tabs();
  if (T.tab === "groups") h += groupsTab();
  if (T.tab === "login") h += loginTab();
  if (T.tab === "data") h += dataTab();
  return h + `</div>`;
}
function pendingAlerts() {
  const pend = T.devices.filter(d => d.status === "pending");
  if (!pend.length) return "";
  return pend.map(d => `<div class="t-alert"><b>${esc(d.seat)} 號要在新平板登入</b><span class="small">允許後，舊平板會自動登出，已送出的作答和草稿都還在。</span>
    <div class="row"><button class="btn go sm" data-act="dev" data-d="${esc(d.device)}" data-v="allow">允許</button><button class="btn ghost sm" data-act="dev" data-d="${esc(d.device)}" data-v="deny">不允許</button></div></div>`).join("");
}
if (T.mode === "screen") {
  PAGER.timer = setInterval(() => { PAGER.t = (PAGER.t || 0) + 1000; if (document.querySelector('.sc [data-pager]:not([data-pages="1"])')) runPagers(true); }, 1000);
  addEventListener("resize", () => runPagers());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => runPagers());
}

/* ---------- 事件 ---------- */
const hasAct = (table, name) => Object.prototype.hasOwnProperty.call(table, name);
document.addEventListener("click", async e => {
  const t = e.target.closest("[data-act]");
  if (!t || t.disabled) return;
  tapAt = Date.now();
  // 底部主按鈕按完會換成下一個動作：擋掉連按，才不會「開始」馬上變「結束」
  if (!["sheet", "cue"].includes(t.dataset.act) && e.target.closest(".nb-dock")) {
    // 連點的第二下一律安靜（主按鈕按完會換成下一個動作，不能提示老師「再按」）；超過這段時間還在忙才提示
    if (Date.now() < T.actionAfter) return;
    if (T.busy) { busyHint(); return; }
    T.actionAfter = Date.now() + 650;
  }
  const settle = async job => { const ok = await job; if (ok) T.actionAfter = Date.now() + 500; return ok; };
  const a = t.dataset.act, p = T.session ? curP() : null;
  const { token, sid } = T;
  if (hasAct(T_ACTIONS, a)) await T_ACTIONS[a]({ a, t, e, p, token, sid, settle });
});
// 打開「老師登入裝置」才去抓清單（重畫時維持打開也會觸發，loadTokens 會略過 30 秒內的重複讀取）
// 「全部提詞」展開過就記住，換頁也維持展開
document.addEventListener("toggle", e => {
  if (!/^allnotes-/.test(e.target.id || "") || !e.target.isConnected || e.target.open === T.allNotes) return;
  T.allNotes = e.target.open; LS.set("lesson-all-notes", T.allNotes);
}, true);
document.addEventListener("toggle", e => { if (e.target.id === "d-devices" && e.target.open) loadTokens(); }, true);
// 「各頁作答一覽」和補課的「其他學生」：打開哪一塊才產生那一塊的內容
document.addEventListener("toggle", e => {
  const id = e.target.id || "";
  if (!/^d-(ov(-|$)|mk-rest$)/.test(id) || !e.target.isConnected || ovOpen(id) === e.target.open) return;
  if (!T.ovOpen || T.ovOpen.sid !== T.sid) T.ovOpen = { sid: T.sid };
  T.ovOpen[id] = e.target.open; render();
}, true);
document.addEventListener("input", e => {
  const t = e.target, b = t.dataset.bind;
  if (b === "pin") T.pin = t.value;
  if (b === "form") { T.form[t.dataset.k] = t.value; if (t.tagName === "SELECT") render(true); else { const el = document.querySelector('[data-act="create"]'); const ok = !parseRoster(T.form.groupsText, +T.form.seats).error; if (el) el.disabled = !ok; } }
  if (b === "note" && T.noteEdit && T.noteEdit.lines[+t.dataset.i]) T.noteEdit.lines[+t.dataset.i].t = t.value;
  if (b === "memo" && T.memoEdit) T.memoEdit.t = t.value;
  if (b === "skform") { T.skForm = T.skForm || {}; T.skForm[t.dataset.k] = t.value; }
  if (b === "bkprod") T.backupProduct[t.dataset.g] = t.value;
});
document.addEventListener("change", async e => {
  const t = e.target;
  tapAt = Date.now();
  if (t.dataset.bind === "sharedpc") { T.sharedPc = t.checked; LS.set("lesson-shared-pc", T.sharedPc); return; }
  if (t.dataset.bind === "mkall") { const on = t.checked; await makeupSet(m => { if (on) m.all = true; else delete m.all; }); render(true); return; }
  if (t.dataset.bind === "recsel") { if (!REC.exporting) { REC.sel[t.dataset.v] = t.value; REC.error = ""; } render(true); return; }
  if (t.dataset.bind === "rep") {
    const reps = JSON.parse(JSON.stringify(T.session.reps || {})); reps[t.dataset.slot] = reps[t.dataset.slot] || {}; reps[t.dataset.slot][t.dataset.g] = +t.value;
    const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_reps: reps });
    toast(r && r.ok ? `第 ${t.dataset.g} 組改由 ${t.value} 號送出` : "沒有成功"); await refresh();
  }
  if (t.dataset.bind === "gloveop") {
    const g = t.dataset.g, r = +t.dataset.r, seat = +t.value;
    const ok = await patchState(s => { const x = pg(s, "2-2");
      // 其他組也一併存下現在預覽的人選，學生平板和控制台才會一致
      fillGloveOps(x, r); x.ops[r][g] = seat;
      x.opsManual = Object.assign({}, x.opsManual); x.opsManual[r] = Object.assign({}, x.opsManual[r], { [g]: true }); });
    toast(ok ? `第 ${g} 組第${r === 1 ? "一" : "二"}輪改由 ${seat} 號操作` : "沒有成功"); return;
  }
  if (t.dataset.bind === "aiop") {
    const ai = Object.assign({}, T.session.ai_ops || {}); ai[t.dataset.g] = +t.value;
    const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_ai: ai });
    toast(r && r.ok ? `第 ${t.dataset.g} 組的 AI 操作員改成 ${t.value} 號` : "沒有成功"); await refresh();
  }
  if (t.dataset.bind === "form" && t.tagName === "SELECT") render(true);
});
let stepHintAt = 0;
function stepDoneHint() {
  const now = Date.now();
  if (T.mode === "screen" || now - stepHintAt < 3000) return;
  stepHintAt = now; toast("這一頁已經全部揭曉了。要換頁請在控制台按「下一頁」");
}
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.id === "pin") document.querySelector('[data-act="login"]')?.click();
  // 講解頁：投影上可以用鍵盤或簡報筆翻頁（→／PageDown 下一步，←／PageUp 上一步）
  if (!T.session || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
  const fwd = ["ArrowRight", "PageDown", " "].includes(e.key), back = ["ArrowLeft", "PageUp"].includes(e.key);
  if (!fwd && !back) return;
  // 焦點在按鈕或連結上時，空白鍵是「按下那一顆」，不拿來翻頁
  if (e.key === " " && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName)) return;
  // 所有一行一行揭曉的頁都能用（stepInfo 有回傳就算，不再只限工具自己有步驟的頁）
  const p = curP(); if (!p) return;
  const sp = stepInfo(p, PS(p.id)); if (!sp) return;
  // 控制台上空白鍵是用來往下捲的：只有原本就能用鍵盤翻的講解頁（工具自己有步驟）才收空白鍵；
  // 其他逐行揭曉的頁，控制台只收方向鍵與 PageDown／PageUp（簡報筆送的鍵），投影視窗則全部都收
  const tool = toolOf(p), old = !!(tool && tool.steps);
  if (e.key === " " && !old && T.mode !== "screen") return;
  const n = Math.max(0, Math.min(sp.total, sp.n + (fwd ? 1 : -1)));
  // 已經到頭（或到底）：這些頁不攔按鍵，控制台才能照常用鍵盤捲動
  if (n === sp.n && !old) { if (fwd && !e.repeat) { tapAt = Date.now(); stepDoneHint(); } return; }
  e.preventDefault();
  tapAt = Date.now();
  if (n !== sp.n) { act.step(p.id, n); return; }
  // 已經全部揭曉還往下按：不換頁（簡報筆多按一下不會把全班帶走），只提醒一次
  if (fwd && !e.repeat) stepDoneHint();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) { responseCache = null; refresh(); } });
window.addEventListener("online", () => { responseCache = null; pollFails = 0; return refresh(); });
// 從控制台按瀏覽器「上一頁」回到快取的開課畫面時，解除「準備開課」；回到剛接過的那一節是要看資料，不再自動跳走
window.addEventListener("pageshow", e => {
  if (!e.persisted) return;
  nextWatch = null;
  if (CM.launching) { CM.launching = false; if (T.sheet === "nextperiod") T.sheet = null; render(true); }
});
boot();
