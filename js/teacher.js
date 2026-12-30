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
/* ---------- 上課分頁：提詞本 ----------
   上面是這一頁的提詞，下面固定列只放「現在最該按的那一個」；其他操作收在可以展開的列，
   目錄、進度、倒數從下方滑出（T.sheet）。 */
// 結束作答後要不要多一步「公布」
function canPublish(p) { return ["vote", "sort", "judge", "glove", "tricolor", "rubric", "needcheck"].includes(p.type) || !!(toolOf(p) && toolOf(p).publish); }
function nbIcon(name) { return `<i class="nb-icon nb-i-${name}" aria-hidden="true"></i>`; }
/* 誰交了、誰還沒：個人頁看座號，小組頁看組別。工具頁可以自己算（tally） */
function nbProgress(p, x) {
  const login = p.type === "login", group = p.scope === "g", vote = p.type === "vote", tool = toolOf(p);
  let all = group ? gids() : sessionSeatNumbers(T.session), done;
  const own = tool && tool.tally ? tool.tally(p, TAPI) : null;
  if (own) { all = own.all; done = own.done; }
  else if (login) done = activeSeats();
  else if (p.type === "sort") done = sortSummary(T.responses, groupsMap()).filter(r => r.okTry || r.att.length >= 2).map(r => r.g);
  else if (group) done = all.filter(g => (groupResponse(T.responses, p.id, g) || {}).sent);
  else done = personResponses(T.responses, p.id).filter(r => p.type === "glove" ? r.sent && r.sent["r" + (x.round || 1)] : r.sent).map(r => +r.owner.slice(1));
  const missing = all.filter(n => !done.includes(n)), total = all.length;
  const unit = group ? "組" : "人", verb = login ? "登入" : vote ? "投票" : p.type === "sort" ? "完成" : "交";
  const label = login ? "已登入" : vote ? "已投" : group ? "完成組數" : "已交";
  const summary = missing.length ? `${missing.length} ${unit}未${verb}` : total ? `全部已${verb}` : own ? own.empty : "尚未分組";
  return { all, verb, missing, summary, label, total, count: total - missing.length, list: missing.map(n => group ? `第 ${n} 組` : `${n} 號`).join("、") };
}
// 老師提詞的下一句：放在底部固定列最上面（學生看不到），和投影用的「下一行」分開
function cueButton(p) {
  const lines = T.priv ? noteLines(p.id).filter(l => l.t.trim()) : [];
  if (lines.length < 2) return "";
  const i = T.cue < lines.length ? T.cue : 0, next = lines[i + 1] || lines[0];
  return `<button class="nb-next" data-act="cue" data-v="${(i + 1) % lines.length}">${nbIcon("lock")}<small>${i + 1 === lines.length ? "提詞第一句" : "下一句提詞"}　${i + 1}/${lines.length}</small><span>${esc(next.t)}</span>${nbIcon("next")}</button>`;
}
function nbNotes(p) {
  const lines = T.priv ? noteLines(p.id).filter(l => l.t.trim()) : [];
  const i = T.cue < lines.length ? T.cue : 0, line = lines[i], len = line ? line.t.length : 0;
  return `<section class="nb-notes"><div class="nb-label"><span>${nbIcon("lock")}教師提詞・不投影</span>
    <button data-act="noteedit" aria-label="編輯教師提詞" ${dis(T.priv)}>${nbIcon("pencil")}</button></div>
    <div class="nb-cue${!line ? " none" : len > 60 ? " xlong" : len > 17 ? " long" : len > 13 ? " mid" : ""}" aria-live="polite"><span class="nc-${line ? line.c : ""}">${esc(line ? line.t : T.priv ? "這一頁沒有提詞，點鉛筆可以加" : "正在讀取提詞…")}</span></div>
    ${lines.length > 1 ? `<details class="nb-extra nb-all" id="allnotes-${p.id}"${T.allNotes ? " data-auto" : ""}><summary>全部提詞（${lines.length} 句）</summary>${lines.map(l => `<div class="note-line nc-${l.c}">${esc(l.t)}</div>`).join("")}</details>` : ""}</section>`;
}
// 頁名下面的一句話：這一頁現在的狀態，以及接下來按哪一個
function nextTip(p, x, { ans, publish, ready, label }) {
  if (p.type === "login") return "等大家登入後，按「下一頁」開始上課。";
  if (p.adhoc) return x.open ? "全班正在畫。交的作品會出現在下面的作品牆；收齊了按「結束作答」。" : "已結束收件。要公布就用下面的作品牆或底部那一列；看完按「結束並回到原本那一頁」。";
  if (p.kinTask) return "先介紹背景與限制，讓學生討論，再揭曉結果。";
  const done = "這一頁做完了，可以按「下一頁」。";
  if (p.type === "glove") {
    if (x.published) return done;
    if (!x.phase) return "還沒開始。按「第一輪」，投影開始倒數 45 秒。";
    if (x.phase === "r1") return "第一輪進行中。結束後按「道具復位」。";
    if (x.phase === "reset") return "道具復位中。準備好後按「第二輪」。";
    if (x.open) return "第二輪進行中。學生填完後按「結束作答」。";
    return "已結束作答。按「公布長條圖」，投影才會顯示統計。";
  }
  if (ans) {
    if (x.open) return `學生正在${p.type === "vote" ? "投票" : "作答"}。大家完成後，按「${label}」。`;
    if (!x.ended && !x.published) return `學生還不能${p.type === "vote" ? "投票" : "寫"}。按「${label}」開放。`;
    return ready ? "已結束，結果還沒公布。按「公布」，投影才會顯示。" : done;
  }
  const sp = stepInfo(p, x);
  if (sp && sp.n < sp.total) return sp.hint || (p.slides ? `還有 ${sp.total - sp.n} 張投影片。按「${sp.label}」。` : `投影還有 ${sp.total - sp.n} 行沒揭曉。按「${sp.label}」。`);
  return sp ? done : "這一頁學生只看投影，講完按「下一頁」。";
}
// 進到這一頁就先展開「活動操作」：操作本身就是這一頁的主要工作（計分、選組、互動示範…）
function extraOpen(p) {
  const tool = toolOf(p);
  // 小測和個人表單的「活動操作」放的是答案和每個人的作答，老師進到這頁就要看得到
  if (tool) return !!tool.controls && p.type !== "elecbill" && !(p.type === "rform" && !p.peer && (p.scope === "g" || p.verdict));
  return ["aicompare", "qwall"].includes(p.type);
}
function classTab(p) {
  const pages = L().pages, i = pages.indexOf(p), x = PS(p.id);
  // 備用頁（optional）不排進下一頁，要用時從課程目錄點進去
  const main = pages.filter(q => !q.optional), spare = pages.filter(q => q.optional);
  // 臨時畫板不在課程的頁面裡：沒有上一頁、下一頁，做完回原本那一頁
  const prevP = p.adhoc ? null : pages.slice(0, i).reverse().find(q => !q.optional), nextP = p.adhoc ? null : pages.slice(i + 1).find(q => !q.optional);
  const where = p.optional ? "備用頁" : `${main.indexOf(p) + 1} / ${main.length}`, back = p.adhoc ? basePage() : null;
  const stats = nbProgress(p, x), vote = p.type === "vote", race = p.type === "sort", ans = answerable(p);
  const publish = canPublish(p);
  const ready = publish && ans && x.ended && !x.open && !x.published && (p.type !== "glove" || gloveCanPublish(x));
  const key = privGet(T.priv, T.session.lesson, p.id);
  let h = `<section class="nb-title"><div><span class="nb-page">${p.adhoc ? `臨時畫板　<span>原本在 ${esc(back.id)}</span>` : `${esc(p.id)}　${where}　<span>${esc(p.time || "")}</span>`}</span><h1${p.title.length > 16 ? ' class="long"' : ""}>${esc(p.title)}</h1>
    ${p.mode ? `<span class="t-mode"><span class="mode m-${MODES[p.mode].key}">${esc(p.mode)}</span>${p.cycle && L().cycles ? `<span class="small">${esc(L().cycles[p.cycle - 1])}</span>` : ""}</span>` : ""}</div>
    ${p.img === "meme9" ? '<img class="nb-art" src="img/teacher-notebook/rice.webp" alt="">' : ""}</section>`;
  if (!classEnded() && st().classStart) h += `<div class="pace" data-pace></div>`;
  if (vote && x.published) {
    const votes = voteTally(T.responses, p.id, p.options);
    h += `<section class="nb-results"><h2>已公布・投票結果</h2>
      ${p.options.map((name, j) => `<div><span>${esc(name)}</span><progress aria-label="${esc(name)}" max="${votes.n || 1}" value="${votes.counts[j]}"></progress><b>${votes.counts[j]} 票</b></div>`).join("")}
      ${x.answer ? `<p>答案：${esc(x.answer)}</p>` : ""}</section>`;
  }
  h += "<!--tip-->" + (p.type === "login" ? attendanceBox() : "") + nbNotes(p);
  const extra = controls(p, x);
  if (extra) h += `<details class="nb-extra" id="extra-${p.id}"${extraOpen(p) ? " data-auto" : ""}><summary>活動操作</summary>${extra}</details>`;
  const hasReps = p.scope === "g" || p.type === "voice", refs = p.id === "1-7" || p.sample ? notesFor(p) : "";
  if (p.type !== "login") h += `<details class="nb-extra" id="memo-${p.id}"><summary>${hasReps ? "便條與代表" : "投影便條"}${x.memo ? "・便條投影中" : ""}</summary>${memoBox(p, x)}${hasReps ? repsBox(p) : ""}</details>`;
  if (refs) h += `<details class="nb-extra" id="refs-${p.id}"><summary>參考答案與全部提詞</summary>${refs}</details>`;
  h += classroomEnglishBox(T.session.lesson);
  // 不常用的放最後
  h += `<details class="nb-extra" id="d-focus"><summary>離開提醒</summary>${FocusTeacher.settings(p)}</details>`;
  if (st().classStart || !classEnded()) h += `<details class="nb-extra" id="d-clock"><summary>上課計時${st().classStart ? `（${fmtClock(st().classStart)} 開始）` : "（還沒開始）"}</summary><div class="stack">${st().classStart
    ? `<p class="small">按錯或要重來時可以重新計時。</p><div class="row"><button class="btn" data-act="classstart" data-v="1">從現在重新計時</button><button class="btn ghost" data-act="classstart" data-v="0">停止計時</button></div>`
    : `<button class="btn" data-act="classstart" data-v="1">開始上課計時</button><p class="small">從「上課前」按下一頁也會自動開始。</p>`}</div></details>`;
  if (answerable(p) && !p.adhoc) h += `<details class="nb-extra" id="d-reset-${p.id}"><summary>重設這一頁</summary><div class="stack"><p class="small">清空這一頁所有作答${p.type === "sort" ? "和搶答次數" : ""}，頁面回到「還沒開始」。學生不用重新登入。</p><button class="btn stop" data-act="resetpage">${confirmLabel("resetpage", "", `重設 ${esc(p.id)}`)}</button></div></details>`;
  if (window.DEMO_TOOLS) h += DEMO_TOOLS.panel(p);
  if (p.linger && x.open && nextP) h += `<button class="btn nb-linger" data-act="go" data-v="${nextP.id}">保留補交並前往下一頁</button>`;

  /* 底部固定列：狀態、倒數、進度、一個主動作 */
  const sp = stepInfo(p, x), more = sp && sp.n < sp.total;
  let status = p.type === "login" ? "等待登入" : !ans ? "講解中" : x.open ? (vote ? "投票中" : race ? "搶答中" : "作答中") : x.published ? "已公布" : x.ended ? "已結束" : "尚未開始";
  let action = nextP ? ["go", "下一頁", "next", nextP.id] : ["tab", "看課後資料", "next", "data"];
  let hint = nextP ? nextP.id + "　" + nextP.title : "已到最後一頁";
  if (p.adhoc) { action = ["skend", "結束並回到原本那一頁", "back"]; hint = "回到 " + back.id + "　" + back.title; }
  if (p.type === "glove" && !x.published && !ready && x.phase !== "r2") {
    status = x.phase === "reset" ? "道具復位" : x.phase === "r1" ? "第一輪" : status;
    action = !x.phase ? ["glove", "第一輪（45 秒）", "play", "r1"] : x.phase === "r1" ? ["glove", "道具復位（30 秒）", "next", "reset"] : ["glove", "第二輪（45 秒）", "play", "r2"];
    hint = x.phase === "r1" ? "第一輪結束後再按" : x.phase === "reset" ? "道具準備好後再按" : "按下後投影開始倒數";
  } else if (x.open && ans) {
    action = ["end", vote ? "結束投票" : race ? "結束搶答" : "結束作答", "stop"];
    hint = publish ? "結束後不會自動公布" : "結束後停止收件";
  } else if (ans && !x.ended && !x.published) {
    action = ["open", vote ? "開始投票" : race ? "開始搶答" : "開始作答", "play"];
    hint = p.adhoc ? hint : nextP ? "下一頁：" + nextP.id + "　" + nextP.title : "已到最後一頁";
  } else if (ready) action = ["publish", p.type === "glove" ? "公布長條圖" : race ? "公布答案" : vote ? (key && key.answer ? "公布答案與票數" : "公布票數") : "公布結果", "eye"];
  else if (p.kinTask && (x.step || 0) < 4) { action = ["step", "下一步", "next", (x.step || 0) + 1]; hint = `Kin 案例　${(x.step || 0) + 1} / 5`; }
  else if (!ans && more) { action = ["step", sp.label, "next", sp.n + 1]; hint = sp.hint || (p.slides ? `第 ${sp.n + 1} / ${sp.total + 1} 張` : `已揭曉 ${sp.n} / ${sp.total}`); }
  const [actName, label, icon, value] = action;
  h = h.replace("<!--tip-->", () => `<p class="nb-tip" role="status">${esc(nextTip(p, x, { ans, publish, ready, label }))}</p>`);
  const closed = ans && !x.open && (x.ended || x.published) && action[0] !== "glove";
  const sub = p.adhoc && x.open ? `<button data-act="skend">不等了，收件並回到原本那一頁</button>` : !closed ? `<span>${esc(hint)}</span>`
    : `<button data-act="reopen">重新開放</button>${ready ? (nextP ? `<button data-act="go" data-v="${nextP.id}">略過公布，下一頁</button>` : "") : (publish && x.published ? `<button data-act="publish">收起結果</button>` : "") + `<span>${esc(hint)}</span>`}`;
  h += `<footer class="nb-dock">${cueButton(p)}<div class="nb-status"><strong>${status}</strong>
    <button class="nb-timer" data-act="sheet" data-v="timer">${nbIcon("timer")}倒數<span data-timer></span></button>${canPick(p) ? `<button class="nb-timer" data-act="sheet" data-v="pick">點將</button>` : ""}${canSketch(p) ? `<button class="nb-timer" data-act="sheet" data-v="sketch">畫板</button>` : ""}</div>
    ${ans || p.type === "login" ? `<button class="nb-progress" data-act="sheet" data-v="progress"><div class="nb-count"><span>${stats.label}　${stats.count} / ${stats.total}</span><span>${stats.summary}${nbIcon("next")}</span></div><div class="nb-track"><i style="width:${stats.total ? stats.count * 100 / stats.total : 0}%"></i></div></button>` : ""}
    ${dockRow(p, x)}${nextPeriodRow(p, actName)}<div class="nb-go">${p.adhoc ? "" : `<button class="nb-side" data-act="go" data-v="${prevP ? prevP.id : ""}" ${dis(!!prevP)} aria-label="上一頁${prevP ? "：" + esc(prevP.title) : ""}">${nbIcon("back")}<small>上一頁</small></button>`}<button class="btn nb-action" data-act="${actName}" data-v="${value === undefined ? "" : value}">${nbIcon(icon)}<span>${esc(label)}</span></button>${actName === "go" || p.adhoc ? "" : `<button class="nb-side" data-act="go" data-v="${nextP ? nextP.id : ""}" ${dis(!!nextP)} aria-label="下一頁${nextP ? "：" + esc(nextP.title) : ""}">${nbIcon("next")}<small>下一頁</small></button>`}</div><div class="nb-hint">${sub}</div></footer>`;
  return h + (T.sheet && !T.sheet.startsWith("seat:") ? sheetView(p, x, { main, spare, prevP, nextP, stats, vote, publish }) : "");
}
/* 接著上下一節：只有走到這一節最後一頁、底部主按鈕已經是「看課後資料」時才出現（規劃見 docs/next-period-plan.md） */
function nextPeriodLabel(lesson = T.session.lesson) { const n = nextLessonOf(lesson), t = n === null ? "" : (lessonInfo(n) || {}).title || ""; return t ? t.split("｜")[0] : ""; }
function nextPeriodRow(p, actName) {
  if (p.adhoc || actName !== "tab" || classEnded() || !st().classKey || st().nextSession?.id || !nextPeriodLabel()) return "";
  return `<div class="nb-acts"><button class="main" data-act="sheet" data-v="nextperiod">接著上${esc(nextPeriodLabel())}</button></div>`;
}
/* 第 2 節要帶第 1 節的產品：哪幾組帶不到，先用和開課同一套算法（CM.carry、CM.nextPeriod 的完整分組）算給老師看 */
function nextPeriodSkipped(n) {
  if (lessonCh(n) !== 2) return [];
  const full = Object.assign({}, st().baseGroups || {}, T.session.groups);
  return CM.carry(n, T.session, T.responses, T.session.groups, full, { profileId: st().profileId, classKey: st().classKey }).skipped || [];
}
function nextPeriodSheet() {
  const n = nextLessonOf(T.session.lesson), skipped = nextPeriodSkipped(n), absent = (st().absent || []).slice().sort((a, b) => a - b), open = L().pages.filter(q => PS(q.id).open);
  return `<p><b>${esc(T.session.class_label)}</b>　接著上　<b>${esc(lessonFull(n))}</b></p>
    <ul class="small"><li>分組照現在這一節的分組（${gids().length} 組）。</li>
    <li>${!CM.sameDay(T.session) ? "這一節不是今天上的，新的一節先當作全員出席。" : absent.length ? "今天缺席：" + absent.join("、") + " 號，照樣沿用。" : "今天沒有人缺席。"}開始後可以在「登入」分頁改。</li>
    ${skipped.length ? `<li>第 ${skipped.join("、")} 組還沒送出產品，這幾組不帶入。</li>` : ""}
    <li>這一節會自動結束：學生不能再回來改，作答都留著，之後可以恢復。</li>
    <li>學生要重新點一次座號；投影會自己跳到新的一節。</li></ul>
    ${open.length ? `<p role="alert">${open.map(q => esc(q.id)).join("、")} 還在開放作答，接著上會一起收掉。</p>` : ""}
    <div class="row"><button class="btn" data-act="dismiss" ${dis(!CM.launching)}>先不要</button><button class="btn primary" data-act="nextperiod" ${dis(!CM.launching)}>${CM.launching ? "準備中…" : `開始${esc(nextPeriodLabel())}`}</button></div>
    ${T.nextPlain === T.sid && !CM.launching ? `<p class="small">上一節的內容帶不過來。可以再按一次，或是不帶入、直接開。</p><button class="btn" data-act="nextperiod" data-v="plain">不帶入，直接開</button>` : ""}`;
}
/* 從下方滑出的面板：目錄、倒數、進度、確認結束、換頁、提詞編輯 */
function sheetView(p, x, { main, spare, prevP, nextP, stats, vote, publish }) {
  let title, body;
  if (T.sheet === "menu") {
    title = "課程目錄";
    const plist = (list, cyc) => `<div class="plist">${list.map((q, i) => `${cyc && q.cycle && L().cycles && q.cycle !== (list[i - 1] || {}).cycle ? `<div class="plist-cyc">${esc(L().cycles[q.cycle - 1])}</div>` : ""}<button data-act="go" data-v="${q.id}" aria-current="${q.id === p.id}"><span class="n">${q.id}</span>${q.mode ? `<span class="mode sm m-${MODES[q.mode].key}">${esc(q.mode)}</span>` : ""}${esc(q.title)}${PS(q.id).open ? ' <span class="chip ok">作答中</span>' : ""}</button>`).join("")}</div>`;
    body = `<div class="row">${prevP ? `<button class="btn" data-act="go" data-v="${prevP.id}">‹ 上一頁</button>` : ""}${nextP ? `<button class="btn" data-act="go" data-v="${nextP.id}">下一頁 ›</button>` : ""}</div>${plist(main, true)}${spare.length ? `<h3>備用頁</h3><p class="small">按「下一頁」不會經過這幾頁，時間夠再點進去。</p>` + plist(spare) : ""}`;
  } else if (T.sheet === "timer") {
    title = "倒數計時";
    const win = /(\d+)\s*[–-]\s*(\d+)\s*分/.exec(p.time || ""), sug = win ? (+win[2] - +win[1]) * 60 : 0;
    body = `<div class="row"><b data-timer></b><button class="btn" data-act="extend" data-v="30">加 30 秒</button><button class="btn" data-act="extend" data-v="60">加 1 分</button></div>
      <h3>重新設定</h3><div class="pillset" role="group" aria-label="重新設定倒數時間">${[...new Set([sug, 30, 45, 60, 120, 180, 300, 360, 480].filter(Boolean))].map(v => `<button data-act="timer" data-v="${v}">${v < 60 ? v + " 秒" : v / 60 + " 分"}${v === sug ? "（本頁預估）" : ""}</button>`).join("")}<button data-act="timer" data-v="0">清除</button></div>`;
  } else if (T.sheet === "progress" || T.sheet === "end") {
    const ending = T.sheet === "end", tool = toolOf(p);
    title = ending ? (vote ? "確定結束投票？" : "確定結束作答？") : "班級進度";
    body = `<h3>${stats.summary}</h3>${stats.list ? `<p>${stats.list}</p>` : ""}`;
    if (ending) body += `<p>${publish ? "已收到的會保留，結果不會自動公布。" : "學生將停止作答，已收到的會保留。"}</p><div class="row"><button class="btn" data-act="dismiss">繼續等待</button><button class="btn stop" data-act="confirmend">確定結束</button></div>`;
    if (p.scope === "g" || (!ending && tool && tool.progress)) body += progress(p);
    if (!ending && p.scope !== "g") {
      const drafts = p.type === "glove" ? [] : personResponses(T.responses, p.id).filter(r => !r.sent && hasData(r.data)).map(r => +r.owner.slice(1));
      body += `<div class="nb-seats">${stats.all.map(n => {
        const missing = stats.missing.includes(n), draft = missing && drafts.includes(n);
        return `<span role="img" class="${draft ? "draft" : missing ? "missing" : "done"}" aria-label="${n} 號${missing ? "未" : "已"}${stats.verb}${draft ? "，作答中" : ""}">${n}</span>`;
      }).join("")}</div><p class="small">綠：已${stats.verb}${drafts.length ? "・藍：作答中" : ""}・黃：未${stats.verb}</p>`;
    }
  } else if (T.sheet === "pick") { title = "隨機點將"; body = pickBox(p, x); }
  else if (T.sheet === "notes") { title = "教師提詞・不投影"; body = notesBox(p); }
  else if (T.sheet === "sketch") { title = "臨時開一張畫板"; body = sketchSheet(p); }
  else if (T.sheet === "nextperiod") { title = "接著上" + nextPeriodLabel() + "？"; body = nextPeriodSheet(); }
  else if (T.sheet === "jump") {
    title = vote ? "投票中" : "作答中";
    const dest = L().pages.find(q => q.id === T.jumpTo);
    const late = makeupOn("late") && lateAllowed(p, x);
    body = `<p>${late ? "本頁還在" : "請先結束本頁"}${vote ? "投票" : "作答"}。${stats.summary}，已收到的內容會保留${publish ? "，結果不會自動公布" : ""}。</p>
      ${dest ? `<p>將前往 ${esc(dest.id)}　${esc(dest.title)}</p><button class="btn" data-act="endgo" data-v="${esc(dest.id)}">${vote ? "收票" : "收卷"}並換頁</button>${late ? `<button class="btn" data-act="golate" data-v="${esc(dest.id)}">留著讓沒交的人補交，換到${dest === nextP ? "下一頁" : " " + esc(dest.id)}</button><p class="small">留著補交的頁，之後在「資料」分頁收件${publish ? "；收件後才能公布結果" : ""}。</p>` : ""}` : ""}
      <button class="btn primary" data-act="dismiss">留在本頁</button>`;
  }
  return `<dialog class="nb-sheet" aria-labelledby="sheet-title"><div class="nb-sheet-head"><h2 id="sheet-title">${title}</h2><button data-act="dismiss" aria-label="關閉">${nbIcon("close")}</button></div><div class="nb-body">${body}</div></dialog>`;
}
// 投影上一行一行揭曉的頁：共幾行、揭曉到第幾行、按鈕怎麼寫
function stepInfo(p, x) {
  { const tool = toolOf(p); if (tool && tool.steps) { const s = tool.steps(p, x); return s ? { total: s.total, n: Math.min(s.total, x.step || 0), label: s.label, hint: s.hint } : null; } }
  const lines = p.slides ? p.slides.slice(1) : p.type === "reveal" ? p.rows : p.intro3 ? [...p.intro3, ...p.lines] : p.story ? p.lines.slice(1) : p.pair ? [...(p.imgFirst ? [p.imgFirst] : []), ...p.pair] : p.lines;
  if (!lines || !lines.length) return null;
  const n = x.step || 0;
  const label = p.slides ? "下一張投影片" : p.type === "reveal" ? "揭曉下一列" : p.id === "2-1" ? (n ? "下一行" : "揭曉") : p.id === "2-4" ? "揭曉下一個線索" : p.pair ? (p.imgFirst && !n ? "揭曉這兩個人是誰" : "揭曉下一個名詞") : "下一行";
  return { total: lines.length, n, label };
}
/* 手套挑戰各組操作者：2-2p 帶入頁和 2-2 都顯示，老師可以直接換人 */
function gloveOpsTable(x, or) {
  const G = groupSeats(groupsMap()), on = activeSeats(), saved = !!(x.ops && x.ops[or]);
  return `<div class="t-sec"><h3>${or === 1 ? "操作者（兩輪同一人）" : "第二輪操作者"}</h3><p class="small muted">${saved ? "已通知各組操作者的平板。要換人就直接改，平板會跟著更新；沒登入的人不會收到通知。" : `進到這一頁時，會從當下有登入的組員裡指定，並通知本人的平板。現在可以先改。`}</p>
    <div class="t-list">${Object.keys(G).map(Number).sort((a, b) => a - b).map(g => { const cur = gloveOpShown(x, or, g, G[g]);
      return `<div class="it"><span><b>第 ${g} 組</b></span><span class="row" style="gap:6px">${on.includes(cur) ? "" : `<span class="chip warn">未登入</span>`}<select data-bind="gloveop" data-g="${g}" data-r="${or}" style="width:auto" aria-label="第 ${g} 組第${or === 1 ? "一" : "二"}輪操作者">${G[g].map(s => `<option value="${s}" ${cur === s ? "selected" : ""}>${s} 號${on.includes(s) ? "" : "（未登入）"}</option>`).join("")}</select></span></div>`; }).join("")}</div></div>`;
}
/* 底部主按鈕上面那一列：這一頁上課時會一直按的（揭曉、換圖、分段、放大某一組、上一步）。
   rows 每一筆是 [這一列的名稱, 按鈕的 HTML]：名稱只給讀螢幕的軟體念，不會出現在畫面上 */
function dockRow(p, x) {
  const b = (act, v, label, o = {}) => `<button data-act="${act}" data-v="${v}"${o.on === undefined ? "" : ` aria-pressed="${!!o.on}"`}${o.main ? ' class="main"' : ""}${o.off ? " disabled" : ""}${o.aria ? ` aria-label="${o.aria}"` : ""}>${label}</button>`;
  const rows = [], sp = stepInfo(p, x), tool = toolOf(p), row = ([name, html]) => `<div class="nb-acts" role="group" aria-label="${esc(name)}">${html}</div>`;
  if (p.kinTask) return row(["案例的步驟", b("step", (x.step || 0) - 1, "上一步", { off: !(x.step > 0) })]);
  if (p.panels) rows.push(["看圖的哪一格", p.panels.map((l, i) => b("panel", i, esc(l), { on: (x.panel || 0) === i })).join("")]);
  if (p.revealImg) rows.push(["換圖", b("reveal2", "", x.reveal2 ? "換回原本的圖" : "顯示" + esc(p.revealCaption))]);
  if (sp) {
    let r = "";
    if (answerable(p) && sp.n < sp.total) r += b("step", sp.n + 1, `${sp.label}（${sp.n}/${sp.total}）`, { main: true });
    if (sp.n < sp.total && !p.slides && !(tool && tool.steps)) r += b("step", sp.total, "全部揭曉");
    if (sp.n) r += b("step", 0, tool && tool.steps ? "回到開頭" : "全部收回");
    if (tool && tool.steps) r = b("step", sp.n - 1, "上一步", { off: !sp.n }) + r;
    if (r) rows.push(["投影的步驟", r]);
  }
  if (p.type === "cards") rows.push(["活動進行到第幾段", b("seg", 1, "第一段：抽角色卡", { on: (x.seg || 1) === 1 }) + b("seg", 2, "第二段：整理需求", { on: x.seg === 2 })]);
  if (p.type === "pickone" || p.type === "form") rows.push(["放大哪一組到投影", `<span>放大</span>` + gids().map(g => b("focus", g, g + " 組", { on: x.focus === g, aria: `放大第 ${g} 組到投影，再按一次收回` })).join("")]);
  if (tool && tool.dock) { const r = tool.dock(p, x, TAPI); if (r) rows.push(...[].concat(r).map(o => o.html ? [o.name, o.html] : ["這一頁的操作", o])); }
  // 投影有分頁時才出現（投影發現放不下會回報 paged，見 reportPaged）
  if (x.paged) { const hold = !!(x.pager && x.pager.hold); rows.push(["投影翻頁", b("pager", -1, "‹ 往前翻", { aria: "投影往前翻一頁" }) + b("pager", hold ? "auto" : "hold", hold ? "繼續自動翻頁" : "暫停翻頁", { on: hold }) + b("pager", 1, "往後翻 ›", { aria: "投影往後翻一頁" })]); }
  return rows.map(row).join("");
}
function controls(p, x) {
  let h = "";
  if (p.id === "2-2p") h += gloveOpsTable(PS("2-2"), 1);
  if (p.kinTask) {
    const n = Math.max(0, Math.min(4, Number(x.step) || 0));
    const labels = ["認識產品", "限制與成本", "討論任務", "揭曉結果", "帶回自己的產品"];
    return `<div class="t-sec"><h3>Kin 完整案例｜${n + 1}/5</h3><p>先介紹背景與限制，讓學生討論，再揭曉結果。</p><div class="row">${labels.map((label, i) => `<button class="btn ${n === i ? "primary" : ""}" data-act="step" data-v="${i}">${i + 1}. ${label}</button>`).join("")}</div></div>`;
  }
  if (p.type === "glove") {
    h += `<div class="t-sec"><h3>手套挑戰</h3><div class="row">
      <button class="btn ${x.phase === "r1" ? "primary" : ""}" data-act="glove" data-v="r1">第一輪（45 秒）</button>
      <button class="btn ${x.phase === "reset" ? "primary" : ""}" data-act="glove" data-v="reset">道具復位・準備第二輪（30 秒）</button>
      <button class="btn ${x.phase === "r2" ? "primary" : ""}" data-act="glove" data-v="r2">第二輪（45 秒）</button></div>
      ${x.open && x.phase !== "r2" ? `<div class="row"><button class="btn stop" data-act="end">結束作答</button></div>` : ""}</div>`;
    // 操作者：顯示「第二輪」的時機是復位或第二輪進行中，其他時候顯示第一輪
    h += gloveOpsTable(x, x.phase === "reset" || x.round === 2 ? 2 : 1);
    h += `<p class="small muted">第二輪結束後，先按「結束作答」，再公布統計。保留填寫與討論時間。</p>`;
    return h;
  }
  if (p.type === "aicompare") h += aiControls();
  { const tool = toolOf(p); if (tool && tool.controls) h += tool.controls(p, x, TAPI); }
  if (p.type === "wall" || p.type === "voice") h += moderation(p);
  if (p.type === "qwall") h += qwallControls(p, x);
  if (p.type === "rubric" || p.type === "needcheck") h += `<div class="t-sec"><h3>互評配對</h3><p class="small">${Object.entries(partnerGroups(gids())).map(([g, to]) => `第 ${g} 組 → 評第 ${to} 組`).join("、")}</p></div>`;
  return h;
}
/* Q 牆：點一題放大到投影，回答過的打勾 */
function qwallControls(p, x) {
  const items = qwallItems(T.responses, pageById(T.session.lesson, p.from)), done = x.done || [];
  if (!items.length) return `<div class="t-sec"><h3>Q 牆</h3><p class="small muted">${esc(p.from)} 還沒有人送出提問。</p></div>`;
  return `<div class="t-sec"><h3>Q 牆（${items.length} 題，問的人多的排前面）</h3><div class="t-list">${qByCount(items).map(q => { const id = q.id; return `<div class="it"><span class="small">${done.includes(id) ? "✓ " : ""}${q.n > 1 ? `<b>${q.n} 人問</b>　` : ""}${esc(q.text)}<br><span class="muted">${q.seats.slice().sort((a, b) => a - b).join("、")} 號</span></span><span class="row"><button class="btn sm ${x.focusQ === id ? "gold" : ""}" data-act="qfocus" data-v="${esc(id)}">${x.focusQ === id ? "收回" : "放大"}</button><button class="btn sm ghost" data-act="qdone" data-v="${esc(id)}">${done.includes(id) ? "取消打勾" : "回答過"}</button></span></div>`; }).join("")}</div></div>`;
}
/* 臨時畫板：任何一頁（教材、影片、作答頁）都能開一張空白畫板讓全班畫；結束後回到這一頁，這一頁的狀態不動。
   每開一次是一個新的編號（sk-時間），之前開過的都留著，可以再拿出來看。 */
function canSketch(p) { return sketchOn() && p.type !== "login" && !p.adhoc; }
function sketchSheet(p) {
  const f = T.skForm || {}, old = SKWALL.live.adhocList(st());
  return `${SKWALL.drive.warn(TAPI)}<p>全班的平板會馬上換成一張空白畫板，可以手寫、加照片。<b>${esc(p.id)}　${esc(p.title)}</b> 的作答和進度都不會動，結束後回到這一頁。</p>
    <label class="small" for="sk-title">標題（可以不填）</label><input type="text" id="sk-title" data-bind="skform" data-k="title" maxlength="40" value="${esc(f.title || "")}" placeholder="手寫畫板">
    <label class="small" for="sk-prompt">要學生畫什麼（可以不填）</label><textarea id="sk-prompt" data-bind="skform" data-k="prompt" rows="2" maxlength="200" placeholder="例如：把剛剛看到的電路畫出來">${esc(f.prompt || "")}</textarea>
    <button class="btn primary block" data-act="skopen">開空白畫板，全班開始畫</button>
    ${old.length ? `<h3>這堂課開過的畫板</h3><div class="t-list">${old.map(o => `<div class="it"><span><b>${esc(o.title)}</b><br><span class="small muted">${fmtClock(o.at)} 開的・收到 ${personResponses(T.responses, o.id).filter(r => r.sent).length} 份</span></span><button class="btn sm" data-act="skshow" data-v="${esc(o.id)}">再拿出來看</button></div>`).join("")}</div><p class="small muted">再拿出來看不會重新收件；要讓學生再交，進去後按「重新開放」。</p>` : ""}`;
}
/* 隨機點將：從已登入的座號抽一位；投影顯示，被抽到的平板跳提示 */
function canPick(p) { return p.type !== "login" && !!lessonV2(T.session.lesson); } // 隨機點將只有新版有
function pickBox(p, x) {
  const k = st().pick, on = k && k.page === p.id;
  let h = on ? `<h3>抽到：第 ${k.g} 組 ${k.seat} 號${k.help ? "（求救中）" : ""}</h3>` : "";
  h += `<div class="pillset" role="group" aria-label="從哪一組抽">${gids().map(g => `<button data-act="pick" data-g="${g}">第 ${g} 組</button>`).join("")}<button data-act="pick" data-g="0">全班</button></div>`;
  if (p.type === "tricolor" && x.published) h += `<div class="pillset" role="group" aria-label="從選哪個顏色的人抽">${Object.entries(COLORS).map(([c, o]) => `<button class="c-${c}" data-act="pick" data-c="${c}">從選${o.label}的人抽</button>`).join("")}</div>`;
  if (p.type === "sort" && x.published) h += `<div class="pillset" role="group" aria-label="依排序結果抽"><button data-act="pick" data-f="wrong">從排錯過的組抽</button><button data-act="pick" data-f="right">從一次就對的組抽</button></div>`;
  if (on) h += `<div class="row"><button class="btn ${k.help ? "" : "gold"}" data-act="pickhelp" ${dis(!k.help)}>求救：組員補充 30 秒</button><button class="btn ghost" data-act="pickclear">從投影收起</button></div>`;
  h += `<p class="small muted">優先從已登入的座號抽，連續抽不會抽到同一位。組員不能代答，被抽到的人可以喊一次「求救」。</p>`;
  return h;
}
function doPick(t) {
  const p = curP(), x = PS(p.id), G = groupSeats(groupsMap()), live = activeSeats(), last = st().pick;
  let cand;
  if (t.dataset.c) cand = personResponses(T.responses, p.id).filter(r => r.sent && r.sent.c === t.dataset.c).map(r => +r.owner.slice(1));
  else if (t.dataset.f) {
    const sm = sortSummary(T.responses, groupsMap());
    const gs = sm.filter(s2 => t.dataset.f === "right" ? s2.okTry === 1 : s2.att.some(a => !(a.orderOk && a.descOk))).map(s2 => s2.g);
    cand = gs.flatMap(g => G[g] || []);
  } else cand = +t.dataset.g ? (G[t.dataset.g] || []) : sessionSeatNumbers(T.session);
  let pool = cand.filter(s2 => live.includes(s2)); if (!pool.length) pool = cand.slice();
  if (pool.length > 1 && last && last.page === p.id) pool = pool.filter(s2 => s2 !== last.seat);
  if (!pool.length) { toast("沒有符合的人可以抽"); return; }
  const seat = pool[Math.floor(Math.random() * pool.length)];
  patchState(s2 => { s2.pick = { page: p.id, g: +groupsMap()[seat], seat, at: Clock.now(), color: t.dataset.c || null }; });
}
/* 老師限定：每一句可以改字、換顏色，也能加自己的話。
   改過的存在 lesson_private 的 my_notes[頁面]，原本的 notes 不動，隨時可以還原。 */
const NOTE_COLORS = [["", "黑"], ["red", "紅"], ["green", "綠"], ["blue", "藍"], ["mark", "螢光"]];
const noteColor = c => NOTE_COLORS.some(x => x[0] === c) ? c : "";
// 新版的頁面代號前面加 v2-（privKey），和舊版的筆記分開
function customNotes(id) { const m = T.priv && T.priv.my_notes, k = privKey(T.session.lesson, id); return m && Array.isArray(m[k]) ? m[k] : null; }
function noteLines(id) {
  const mine = customNotes(id);
  if (mine) return mine.map(l => ({ t: String((l && l.t) || ""), c: noteColor(l && l.c) }));
  const base = privGet(T.priv, T.session.lesson, "notes");
  return ((base && base[id]) || []).map(t => ({ t: String(t), c: "" }));
}
function notesBox(p) {
  if (!T.priv) return "";
  const ed = T.noteEdit && T.noteEdit.page === p.id ? T.noteEdit : null;
  if (!ed) {
    const body = notesFor(p);
    return `<div class="t-notes"><div class="t-notes-head"><b>老師限定</b><button class="btn ghost sm" data-act="noteedit">編輯</button></div>${body || `<div class="small muted">這一頁還沒有筆記。按「編輯」可以加上自己的話。</div>`}</div>`;
  }
  let h = `<div class="t-notes editing"><div class="t-notes-head"><b>老師限定・編輯中</b></div>`;
  h += ed.lines.map((l, i) => `<div class="note-row">
      <textarea id="note-${i}" class="nc-${l.c}" data-bind="note" data-i="${i}" rows="2" maxlength="400" aria-label="第 ${i + 1} 句" placeholder="打上要提醒自己的話">${esc(l.t)}</textarea>
      <div class="note-tools"><div class="note-colors" role="group" aria-label="第 ${i + 1} 句的顏色">${NOTE_COLORS.map(([c, n]) => `<button class="sw sw-${c}" data-act="notecolor" data-i="${i}" data-v="${c}" aria-pressed="${l.c === c}" aria-label="${n}" title="${n}"></button>`).join("")}</div>
      <button class="btn ghost sm" data-act="notedel" data-i="${i}">刪除這句</button></div></div>`).join("");
  h += `<button class="btn sm" data-act="noteadd" ${dis(ed.lines.length < 40)}>＋ 加一句</button>`;
  h += `<div class="row"><button class="btn primary" data-act="notesave">儲存</button><button class="btn ghost" data-act="notecancel">取消</button><span class="spacer"></span>${customNotes(p.id) ? `<button class="btn ghost sm" data-act="notereset">${confirmLabel("notereset", "", "還原成原本內容")}</button>` : ""}</div>`;
  h += `<div class="small muted">只有老師控制台看得到，投影和學生平板不會顯示。</div>`;
  return h + `</div>`;
}
/* 投影便條：老師打一段字、選顏色，疊在這一頁的投影上（學生平板不顯示）。
   文字存在 my_notes 的 "memo-頁面代號"，每個班共用；要不要顯示記在這堂課的頁面狀態 memo。 */
function memoOf(id) { const l = customNotes("memo-" + id); return l && l[0] && String(l[0].t || "").trim() ? { t: String(l[0].t), c: noteColor(l[0].c) } : null; }
function memoBox(p, x) {
  if (!T.priv || p.type === "login") return "";
  const ed = T.memoEdit && T.memoEdit.page === p.id ? T.memoEdit : null, m = memoOf(p.id);
  if (ed) {
    return `<div class="t-memo editing"><div class="t-notes-head"><b>投影便條・編輯中</b></div>
      <textarea id="memo-text" class="nc-${ed.c}" data-bind="memo" rows="2" maxlength="120" aria-label="投影便條的文字" placeholder="打上要給全班看的一句話">${esc(ed.t)}</textarea>
      <div class="note-colors" role="group" aria-label="便條的顏色">${NOTE_COLORS.map(([c, n]) => `<button class="sw sw-${c}" data-act="memocolor" data-v="${c}" aria-pressed="${ed.c === c}" aria-label="${n}" title="${n}"></button>`).join("")}</div>
      <div class="row"><button class="btn primary" data-act="memosave" data-v="1">儲存並顯示</button><button class="btn" data-act="memosave" data-v="0">只儲存</button><button class="btn ghost" data-act="memocancel">取消</button><span class="spacer"></span>${m ? `<button class="btn ghost sm" data-act="memodel">${confirmLabel("memodel", "", "刪除便條")}</button>` : ""}</div>
      <div class="small muted">最多 120 字。只會疊在這一頁的投影上，學生平板不會顯示；其他班上到這一頁也能用同一張。</div></div>`;
  }
  if (!m) return `<div class="t-memo empty"><button class="btn sm" data-act="memoedit">＋ 寫一張投影便條</button><span class="small muted">打一段字疊在這一頁的投影上，學生平板不會顯示。</span></div>`;
  return `<div class="t-memo"><div class="t-notes-head"><b>投影便條</b>${x.memo ? `<span class="chip ok">投影顯示中</span>` : `<span class="small muted">還沒顯示</span>`}</div>
    <div class="note-line nc-${m.c}">${esc(m.t)}</div>
    <div class="row"><button class="btn ${x.memo ? "" : "gold"}" data-act="memoshow" data-v="${x.memo ? 0 : 1}">${x.memo ? "從投影收起" : "顯示在投影"}</button><button class="btn ghost sm" data-act="memoedit">編輯</button></div></div>`;
}
function notesFor(p) {
  if (!T.priv) return "";
  let h = noteLines(p.id).map(l => `<div class="note-line nc-${l.c}">${esc(l.t)}</div>`).join("");
  const a17 = privGet(T.priv, T.session.lesson, "1-7");
  if (p.id === "1-7" && a17) h += `<div class="t-list">${a17.answers.map((a, i) => `<div class="it"><span>${i + 1}．${p.rows[i][0]}</span><span class="small">${a.v === "對" ? "放對" : a.v === "錯" ? "放錯 → " + a.to : "太籠統"}</span></div>`).join("")}</div>`;
  if (p.sample) h += `<div class="small">※ 這是範例內容，上課前換成自己用 Gemini 問到的版本。</div>`;
  return h;
}
function moderation(p) {
  const rows = personResponses(T.responses, p.id).filter(r => r.sent);
  if (!rows.length) return "";
  return `<details class="box" id="d-mod-${p.id}"><summary>看座號、隱藏不當內容（${rows.length}）</summary><div class="t-list">${rows.map(r => {
    const txt = p.type === "voice" ? (r.sent.a || []).join("／") : r.sent.text;
    return `<div class="it"><span class="small"><b>${r.owner.slice(1)} 號</b>　${esc(txt)}</span><button class="btn sm ${r.hidden ? "" : "ghost"}" data-act="hide" data-o="${r.owner}" data-v="${r.hidden ? "0" : "1"}">${r.hidden ? "恢復顯示" : "隱藏"}</button></div>`;
  }).join("")}</div></details>`;
}
function aiControls() {
  const bk = (privGet(T.priv, T.session.lesson, "2-8") || {}).backup || {};
  const on = activeSeats();
  return `<div class="t-sec"><h3>各組 AI 狀況</h3><div class="t-list">${gids().map(g => {
    const r = groupResponse(T.responses, "2-8", g); const ai = (r && r.data && r.data.ai) || {};
    const prod = T.backupProduct[g] || productOf(g) || PRODUCTS[0];
    const held = st().hold && st().hold[g];
    return `<div class="it" style="flex-flow:column nowrap;align-items:stretch">
      <div class="row"><b>第 ${g} 組</b><span class="small muted">AI 操作員</span><select data-bind="aiop" data-g="${g}" style="width:auto" aria-label="第 ${g} 組 AI 操作員">${(groupSeats(groupsMap())[g] || []).map(s => `<option value="${s}" ${aiOf(g) === s ? "selected" : ""}>${s} 號${on.includes(s) ? "" : "（未登入）"}</option>`).join("")}</select><span class="spacer"></span>${ai.handed ? `<span class="chip ok">已交給全組</span>` : ai.raw || (ai.lines || []).length ? `<span class="chip warn">貼上中</span>` : `<span class="chip">還沒貼</span>`}${r && r.sent ? `<span class="chip ok">已送出判斷</span>` : ""}</div>
      <div class="row"><select data-bind="bkprod" data-g="${g}" style="flex:1;min-width:0" aria-label="第 ${g} 組備用回答的產品">${Object.keys(bk).map(k => `<option ${k === prod ? "selected" : ""}>${esc(k)}</option>`).join("")}</select><button class="btn sm" data-act="backup" data-g="${g}">貼上備用回答</button></div>
      <div class="row"><button class="btn sm ghost" data-act="aireopen" data-g="${g}" ${dis(ai.handed)}>重新開放 AI 回答區</button><button class="btn sm ${held ? "gold" : "ghost"}" data-act="hold" data-g="${g}">${held ? "取消暫留" : "讓這組暫留在這一頁"}</button></div></div>`;
  }).join("")}</div></div>`;
}
function repsBox(p) {
  const slots = p.type === "cards" ? [p.slot, p.slot2] : [p.slot];
  return `<details class="box" id="d-reps-${p.id}"><summary>送出代表（可以改）</summary>${slots.map(slot => `<div class="t-list">${slots.length > 1 ? `<div class="small muted" style="padding-top:6px">${slot === p.slot ? "第一段（唸卡、抽卡）" : "第二段（整理需求）"}</div>` : ""}${gids().map(g => {
    const S = groupSeats(groupsMap())[g];
    return `<div class="it"><span>第 ${g} 組</span><select data-bind="rep" data-slot="${slot}" data-g="${g}" style="width:auto" aria-label="第 ${g} 組${slots.length < 2 ? "" : slot === p.slot ? "第一段" : "第二段"}送出代表">${repOf(slot, g) ? "" : `<option value="" selected disabled>未指定</option>`}${S.map(s => `<option value="${s}" ${repOf(slot, g) === s ? "selected" : ""}>${s} 號${aiOf(g) === s ? "（AI 操作員）" : ""}</option>`).join("")}</select></div>`;
  }).join("")}</div>`).join("")}</details>`;
}
function progress(p) {
  const tool = toolOf(p); if (tool && tool.progress) return tool.progress(p, TAPI);
  const G = gids();
  if (p.type === "login") { const a = activeSeats(); return `<div class="banner info">已登入 ${a.length} / ${T.session.seats}</div>${missingList(a)}`; }
  if (!answerable(p)) return `<p class="small muted">這一頁學生只能看。</p>`;
  if (p.scope === "g") {
    return `<div class="t-list">${G.map(g => {
      const r = groupResponse(T.responses, p.id, g);
      let tag = `<span class="chip">還沒送出</span>`;
      if (p.type === "sort") {
        const sm = sortSummary(T.responses, groupsMap()).find(x => x.g === g);
        if (sm.okTry) tag = p.noSpeed ? `<span class="chip ok">${sm.okTry === 1 ? "一次就對" : "第二次答對"}</span>` : `<span class="chip ok">第 ${sm.rank} 名・${fmtSec(sm.ms)}</span>`;
        else if (sm.att.length >= 2) tag = `<span class="chip bad">兩次都沒對</span>`;
        else if (sm.att.length) tag = `<span class="chip bad">錯 1 次</span>`;
        else if (r && r.data && r.data.order && r.data.order.some(Boolean)) tag = `<span class="chip warn">作答中</span>`;
      } else if (p.type === "cards") {
        const d = (r && r.data) || {}; const needs = d.needs || [];
        const onlyGuess = needs.some(n => n.src && n.src.guess && !(n.src.voice || []).length && !(n.src.role || []).length && !n.src.glove);
        tag = `${r && r.sent ? `<span class="chip ok">需求 ${needs.length} 條</span>` : needs.length ? `<span class="chip warn">整理中</span>` : ""}${onlyGuess ? `<span class="chip warn">有只靠猜的</span>` : ""}`;
        if (!tag) tag = `<span class="chip">唸卡中</span>`;
      } else if (r && r.sent) tag = `<span class="chip ok">已送出 ${fmtClock(r.sent_ms)}</span>`;
      else if (r && hasData(r.data)) tag = `<span class="chip warn">作答中</span>`;
      return `<div class="it"><span>第 ${g} 組 <span class="small muted">代表 ${repOf(p.type === "cards" && PS(p.id).seg === 2 ? p.slot2 : p.slot, g) || "—"} 號</span></span><span class="row">${tag}</span></div>`;
    }).join("")}</div>`;
  }
  const rows = personResponses(T.responses, p.id);
  const done = rows.filter(r => r.sent).map(r => +r.owner.slice(1));
  if (p.type === "glove") {
    const round = PS(p.id).round || 1;
    const d2 = rows.filter(r => r.sent && r.sent["r" + round]).map(r => +r.owner.slice(1));
    return `<div class="banner info">第${round === 1 ? "一" : "二"}輪已送出 ${d2.length} 人</div>${seatProgress(d2, null)}`;
  }
  const draft = rows.filter(r => !r.sent && hasData(r.data)).map(r => +r.owner.slice(1));
  return `<div class="banner info">已送出 ${done.length} / ${T.session.seats}</div>${seatProgress(done, draft)}`;
}
/* 個人作答的座號格子：綠＝已送出、黃＝作答中、灰＝還沒動（格式和「登入」分頁的座號格一樣） */
function seatProgress(done, draft) {
  const all = sessionSeatNumbers(T.session);
  const cell = s => done.includes(s) ? ["on", "已送出"] : draft && draft.includes(s) ? ["warn", "作答中"] : ["", draft ? "還沒動" : "還沒送出"];
  return `<div class="seatgrid-t" style="margin-top:6px">${all.map(s => { const [c, t] = cell(s); return `<span class="${c}" title="${s} 號・${t}" aria-label="${s} 號，${t}">${s}</span>`; }).join("")}</div>
    <p class="small muted" style="margin-top:4px">${draft ? "綠：已送出・黃：作答中・灰：還沒動" : "綠：已送出・灰：還沒送出"}</p>`;
}
function hasData(d) { return d && JSON.stringify(d) !== "{}"; }
function missingList(a) {
  const miss = sessionSeatNumbers(T.session).filter(i => !a.includes(i));
  return miss.length ? `<div class="small">還沒登入：${miss.map(s => s + " 號").join("、")}</div>` : "";
}

/* ---------- 出缺席：上課中隨時能改 ----------
   出席的座號就是 session.groups 裡有的座號；缺席的座號留在 state.roster，原本的組別記在 state.baseGroups。 */
const rosterSeats = () => [...new Set([...(st().roster || []).map(Number), ...sessionSeatNumbers(T.session)])].sort((a, b) => a - b);
function attendanceBox() {
  const here = sessionSeatNumbers(T.session), on = activeSeats();
  return `<section class="t-sec att"><h3>出席 ${here.length} 人・已登入 ${on.length} 人</h3>
    <div class="att-grid">${rosterSeats().map(n => {
      const k = !here.includes(n) ? "off" : on.includes(n) ? "on" : "wait";
      const ask = seatDevices(n).some(d => d.status === "pending");
      return `<button data-act="attend" data-v="${n}" class="${k}${ask ? " ask" : ""}" aria-label="${n} 號，${k === "off" ? "缺席" : k === "on" ? "已登入" : "待登入"}${ask ? "，有平板等待允許" : ""}，${seatDevices(n).length ? "點一下開選單" : k === "off" ? "點一下改成出席" : "點一下改成缺席"}">${n}</button>`;
    }).join("")}</div>
    <p class="att-key small"><span><i class="on"></i>已登入</span><span><i class="wait"></i>待登入</span><span><i class="off"></i>缺席</span></p>
    <p class="small muted">點灰色或虛線：切換缺席、出席。<br>點綠色：看他的畫面、登出平板，或改成缺席。</p></section>${seatSheet()}`;
}
const seatDevices = n => T.devices.filter(d => d.seat === n && d.status !== "revoked");
// 點到有平板的座號：從下方滑出小選單
function seatSheet() {
  const n = +(/^seat:(\d+)$/.exec(T.sheet || "") || [])[1]; if (!n) return "";
  const devs = seatDevices(n), on = devs.find(d => d.status === "active"), here = sessionSeatNumbers(T.session).includes(n);
  const dev = (d, v, cls, label) => `<button class="btn ${cls}" data-act="dev" data-d="${esc(d.device)}" data-v="${v}">${label}</button>`;
  let body = `<p>${here ? `第 ${groupsMap()[n]} 組` : "缺席"}・${on ? `已登入，最後連線 ${fmtClock(on.seen_ms)}` : "還沒登入"}</p>`;
  devs.filter(d => d.status === "pending").forEach(d => { body += `<p><b>有另一台平板要用這個座號登入。</b></p><div class="row">${dev(d, "allow", "go", "允許，換成這台")}${dev(d, "deny", "ghost", "不允許")}</div>`; });
  if (devs.length && here) body += `<button class="btn block" data-student-view="${n}">看他的畫面</button><p class="small">看得到他在哪一頁、存了什麼，只能看。不要在投影上打開。</p>`;
  if (on) body += dev(on, "logout", "block", "登出平板") + `<p class="small">輸錯座號時用。登出後，學生可以重新輸入座號。</p>`;
  body += `<button class="btn block" data-act="setatt" data-v="${n}" data-on="${here ? "" : "1"}">${here ? "改成缺席" : "改成出席"}</button>${here ? `<p class="small">${on ? "會一起登出平板，" : ""}已經寫的作答會保留。</p>` : ""}`;
  return `<dialog class="nb-sheet" aria-labelledby="sheet-title"><div class="nb-sheet-head"><h2 id="sheet-title">${n} 號</h2><button data-act="dismiss" aria-label="關閉">${nbIcon("close")}</button></div><div class="nb-body">${body}</div></dialog>`;
}
/* 改一個座號的出缺席，算出新的分組和代表。只動那一組：缺席的人是代表才換人，回來的人不會搶走代表。 */
function attendanceChange(session, state, seat, present) {
  const groups = Object.assign({}, session.groups), reps = JSON.parse(JSON.stringify(session.reps || {})), ai = Object.assign({}, session.ai_ops);
  const base = Object.assign({}, state.baseGroups || groups);
  let g = +groups[seat];
  if (present && !g) {
    // 回原本的組；上課中重新分過組、原本的組已經不在，就補到人最少的組
    const G = groupSeats(groups), ids = Object.keys(G).map(Number), same = fullGroups({ groups, state }) === state.baseGroups;
    g = +base[seat];
    if (!g || (!same && !ids.includes(g))) g = ids.sort((a, b) => G[a].length - G[b].length || a - b)[0] || 1;
    groups[seat] = g;
  } else if (!present && g) delete groups[seat];
  if (g) base[seat] = g;
  const S = groupSeats(groups)[g] || [], made = buildRoles(groups, session.lesson);
  const pick = (want, avoid) => S.includes(want) && !avoid.includes(want) ? want : S.find(n => !avoid.includes(n)) || S[0];
  if (g) {
    if (made.ai[g] || ai[g]) {
      if (!S.length) delete ai[g];
      else if (!S.includes(+ai[g])) ai[g] = pick(made.ai[g], Object.values(reps).map(r => +r[g]).filter(n => S.includes(n)));
    }
    new Set([...Object.keys(reps), ...Object.keys(made.reps)]).forEach(slot => {
      const r = reps[slot] = reps[slot] || {};
      if (!S.length) delete r[g]; else if (!S.includes(+r[g])) r[g] = pick((made.reps[slot] || {})[g], [+ai[g]]);
    });
  }
  return { groups, base, reps, ai };
}
async function setAttendance(seat, present) {
  const here = sessionSeatNumbers(T.session), sid = T.sid;
  if (here.includes(seat) === present) return;
  if (!present && here.length === 1) { toast("至少要有一位學生出席"); return; }
  const roster = rosterSeats();
  let c;
  const ok = await patchState(s => {
    c = attendanceChange(T.session, s, seat, present);
    s.roster = [...new Set([...roster, ...Object.keys(c.groups).map(Number)])].sort((a, b) => a - b);
    s.absent = s.roster.filter(n => !c.groups[n]);
    s.baseGroups = c.base;
    if (!present && s.pick && +s.pick.seat === seat) s.pick = null; // 投影上正點到他，一起收起來
  }, () => ({ p_groups: c.groups, p_reps: c.reps, p_ai: c.ai, p_seats: Object.keys(c.groups).length }));
  if (!ok || T.sid !== sid) return;
  CM.sessionEdit = null; // 正在調整的分組還是舊名單，不能再存回去
  let left = 0;
  if (!present) {
    await refresh(); if (T.sid !== sid) return;
    for (const d of T.devices.filter(x => x.seat === seat && x.status !== "revoked")) {
      const r = await rpc("lesson_teacher_device", { p_token: T.token, p_id: sid, p_device: d.device, p_action: "logout" });
      if (!r || !r.ok) left++;
    }
  }
  toast(left ? `${seat} 號已改成缺席，但平板沒有登出，請再點一次號碼，按「登出平板」` : present ? `${seat} 號出席，在第 ${c.groups[seat]} 組，可以登入了` : `${seat} 號已改成缺席`);
  await refresh();
}

function groupsTab() {
  const G = groupSeats(groupsMap());
  // 一、這堂課的分組：名單、AI 操作員、調整
  let h = `<div class="t-sec"><h3>這堂課的分組</h3><div class="t-list">${Object.entries(G).map(([g, S]) => `<div class="it"><span><b>第 ${g} 組</b>　${S.join("、")} 號</span>${L().usesAI ? `<label class="small row" style="gap:4px">AI 操作員<select data-bind="aiop" data-g="${g}" style="width:auto" aria-label="第 ${g} 組 AI 操作員">${aiOf(g) ? "" : `<option value="" selected disabled>未指定</option>`}${S.map(s => `<option value="${s}" ${aiOf(g) === s ? "selected" : ""}>${s} 號</option>`).join("")}</select></label>` : ""}</div>`).join("")}</div>
    ${CM.sessionEdit ? CM.grouping(CM.sessionEdit, 'session') + `<div class="row"><button class="btn primary" data-cm="sessionsave">儲存這堂課的分組並重新排代表</button><button class="btn ghost" data-cm="sessioncancel">取消</button></div>` : `<div class="row"><button class="btn" data-cm="sessionedit">調整分組</button><button class="btn ghost" data-act="rerole">${confirmLabel("rerole", "", `重新排代表${L().usesAI ? "和 AI 操作員" : ""}`)}</button></div>`}
    <p class="small muted">只改這堂課；固定的班級分組請回「我的班級」設定。</p></div>`;
  // 二、各組產品（第 2 節）
  if (lessonCh(T.session.lesson) === 2) {
    h += `<div class="t-sec"><h3>各組產品（心聲卡、AI 問法會自動帶入）</h3>${Object.keys(G).map(g => `<div class="row"><span style="width:4.5em">第 ${g} 組</span><input type="text" id="prod-${g}" data-bind="prod" data-g="${g}" aria-label="第 ${g} 組產品" value="${esc(productOf(g))}" style="flex:1;min-width:0"></div>`).join("")}<button class="btn primary" data-act="saveprod">儲存產品</button></div>`;
  }
  // 三、一學期設定一次的，收起來
  if (L().usesAI) {
    const cur = geminiLink(st());
    let last = ""; try { last = localStorage.getItem("lesson-gemini-url") || ""; } catch (e) {}
    h += `<details class="box" id="d-gemini"><summary>2-8 的 Gemini 連結（目前：${cur ? "已設定" : "一般 Gemini"}）</summary><div class="stack" style="margin-top:8px"><p class="small muted">貼上 Google Classroom 作業裡的 Gemini（或 Gem）網址，學生按「開啟 Gemini」就會開這個；空白則開一般的 Gemini。</p><input type="url" id="gemini-url" aria-label="2-8 的 Gemini 連結" placeholder="https://gemini.google.com/… 或 https://classroom.google.com/…" value="${esc(cur || last)}"><button class="btn primary" data-act="savegemini">儲存連結</button></div></details>`;
  }
  return h;
}
function loginTab() {
  let h = attendanceBox();
  const v = T.live, fixed = !!st().classKey;
  const where = !fixed || !v ? "" : !v.active ? `<br><b>這堂課已結束，學生網址不會接到這裡。要接著上，按上面的「恢復這堂課」。</b>`
    : v.mine ? `<br><b>學生網址目前接到這堂課。</b>` : `<br><b>學生網址目前接到另一堂：${esc(lessonName(v.lesson))}（代碼 ${esc(v.code)}）。</b>`;
  h += `<div class="soft small">${fixed ? "學生網址（這個班每堂課都用同一個）" : "學生網址"}：<span class="mono">${esc(studentLink())}</span>${where}<br>也可以打開學生網址，輸入課堂代碼 <b class="mono">${T.session.code}</b>。</div>`;
  h += `<div class="t-sec"><h3>上課前準備</h3><a class="btn primary block" href="?s=${encodeURIComponent(T.sid)}&mode=screen" target="_blank" rel="opener" style="text-align:center;text-decoration:none">在這台開投影畫面</a>
    <p class="small muted">在教室電腦打開老師網址、登入後點這裡，按 F11 全螢幕。</p>
    <button class="btn block" data-act="classqr">顯示班級 QR Code／下載桌卡 PDF</button><p class="small muted">一張 A4 六張，附裁切線。同一班可重複使用。</p></div>`;
  h += `<div class="t-sec t-lesson"><h3>這堂課</h3><button class="btn block" data-act="sessions">回課堂清單</button>
    <details class="box" id="d-danger"><summary>重來或結束這堂課</summary><div class="stack" style="margin-top:8px">
      <p class="small">整堂課重來：清空這堂課所有作答，學生要重新輸入座號，頁面回到第一頁。分組、產品、Gemini 連結和課堂代碼保留。</p><button class="btn stop" data-act="resetall">${confirmLabel("resetall", "", "整堂課重來")}</button>
      <p class="small">結束這堂課：學生不能再登入，作答資料保留。</p><button class="btn stop" data-act="close">${confirmLabel("close", "", "結束這堂課（學生不能再登入）")}</button></div></details></div>`;
  h += `<div class="t-sec t-lesson"><h3>老師帳號</h3>
    ${tokensBox()}
    <details class="box" id="d-pin" ${T.weakPin ? "open" : ""}><summary>更改老師 PIN</summary>${T.weakPin ? `<div class="banner wait" style="margin-top:8px">目前的 PIN 不到 8 碼，比較好猜，請改成 8 碼以上。</div>` : ""}<div class="row" style="margin-top:8px"><input type="password" id="newpin" inputmode="numeric" aria-label="新 PIN（至少 8 碼）" placeholder="新 PIN（至少 8 碼）" style="flex:1;min-width:0"><button class="btn" data-act="setpin">更改</button></div><p class="small muted">不能是同一個數字或連號（例如 12345678）。改了之後，這台以外的老師裝置都會登出，要用新 PIN 重新登入。</p></details></div>`;
  return h;
}
function tokensBox() {
  const list = T.tokens;
  const others = list ? list.filter(x => !x.me).length : 0;
  let body;
  if (!list) body = `<p class="small muted">讀取中…</p>`;
  else if (T.tokensErr) body = `<p class="small muted">讀不到清單，請收起再打開一次。</p>`;
  else body = `<div class="t-list">${list.map(x => `<div class="it"><span><b>${esc(x.label || "舊的登入（不明裝置）")}</b>${x.me ? ` <span class="chip ok">這台</span>` : ""}${x.shared ? ` <span class="chip warn">公用電腦</span>` : ""}<br><span class="small muted">登入 ${fmtWhen(x.created_ms)}${x.seen_ms ? "・最後使用 " + fmtWhen(x.seen_ms) : ""}</span></span>
    <span class="row"><button class="btn ghost sm" data-act="tokrevoke" data-id="${esc(x.id)}" data-me="${x.me ? 1 : ""}">登出這台</button></span></div>`).join("")}</div>
    ${others ? `<button class="btn stop" data-act="tokrevoke" data-id="">登出這台以外的 ${others} 台裝置</button>` : `<p class="small muted">只有這台登入。</p>`}`;
  return `<details class="box" id="d-devices"><summary>老師登入裝置${list ? `（${list.length}）` : ""}</summary><div class="stack" style="margin-top:8px"><p class="small">用老師 PIN 登入過、還沒失效的裝置。看到不認得的，按「登出這台」。</p>${body}</div></details>`;
}
function dataTab() {
  const p = basePage(); // 臨時畫板開著時，「這一頁」指的還是課程裡原本那一頁
  // 產品設計（和課程目錄裡沒有的舊課）照舊用 recPanel()；其他課程等開關打開才換成新的（開關在 js/records-data.js）
  const course = courseOfLesson(T.session.lesson), design = course?.id === "g9-design";
  const record = course && !design && recOn("course") ? RC.panel() : `<div class="t-sec"><h3>下課後：學習紀錄（第 1、2 節合併）</h3>${recPanel()}</div>`;
  return `${typeof WorkDesk !== "undefined" ? WorkDesk.entry(T.session) : ""}${makeupOn("pass") ? makeupBox() : ""}${record}${design && recOn("score") ? RC.scorePanel() : ""}
    <div class="t-sec"><h3>下課後：離開紀錄</h3>${FocusTeacher.record()}</div>
    <div class="t-sec"><h3>下課後：下載作答資料（CSV，可用 Excel 開）</h3><div class="row"><button class="btn" data-act="csv" data-v="${p.id}" ${dis(!REC.exporting)}>這一頁（${p.id}）</button><button class="btn" data-act="csv" data-v="" ${dis(!REC.exporting)}>這一節全部</button></div>${REC.exporting === "csv" ? `<p class="small" role="status">讀取最新作答中…</p>` : ""}${REC.csvError ? `<p class="small" role="alert">${esc(REC.csvError)}</p>` : ""}</div>${recOn("compare") ? RCMP.panel() : ""}${makeupOn("late") ? lateBox() : ""}${overviewBox()}${sketchOn() ? SKWALL.drive.panel(TAPI) : ""}`;
}
/* ---------- 收票後補交：還留著補交的頁，在這裡一頁一頁收件 ----------
   老師正在上的那一頁不列，它有底部的「結束作答」。 */
const lateList = () => latePages(L(), st()).filter(p => p.id !== st().page);
function lateBox() {
  const pages = lateList();
  if (!pages.length) return "";
  return `<div class="t-sec"><h3>補交中</h3><div class="t-list">${pages.map(p => {
    const group = p.scope === "g", all = group ? gids() : sessionSeatNumbers(T.session);
    const left = all.filter(n => !lateDone(p, T.responses.find(r => r.page === p.id && r.owner === (group ? "g" : "p") + n))).length;
    return `<div class="it"><span><b>${esc(p.id)}</b>　${esc(p.title)}<br><span class="small muted">${left ? `還有 ${left} ${group ? "組" : "人"}沒交` : "全部都交了"}</span></span><span class="row"><button class="btn sm" data-act="lateend" data-id="${esc(p.id)}">${confirmLabel("lateend", p.id, "收件")}</button></span></div>`;
  }).join("")}</div><p class="small muted">收件之後，學生就不能再補交這一頁。</p></div>`;
}
/* ---------- 補課與課後回看 ----------
   老師按「開放」：先替整份名單（含缺席）拿連結，拿到了才寫進課堂狀態，不會只開一半。
   state.makeup：at 第一次開放的時間（判斷補交用，關閉再開也不變）、until 補寫截止、pages 可以補寫的頁、
   review 是 false 代表全部關閉、all 沒教到的頁也給看。
   連結不進課堂狀態，記在 T.mk；名單或課堂變了就重拿。已結束的課堂也能開放。 */
const MAKEUP_DAY = 86400000, MAKEUP_DAYS = 7, MAKEUP_BATCH = 60; // 開放幾天；一次最多拿幾個座號
function makeupKeys() {
  const seats = makeupRoster(T.session).map(r => r.seat), want = [T.sid, seats].join("|");
  if (!T.mk || T.mk.want !== want) T.mk = { want, seats, busy: false, keys: null, error: "" };
  return T.mk;
}
async function makeupIssue() {
  const mk = makeupKeys(), { token, sid } = T, keys = {};
  if (mk.busy) return false;
  mk.busy = true; mk.error = "";
  for (let i = 0; i < mk.seats.length && !mk.error; i += MAKEUP_BATCH) {
    const r = await rpc("lesson_teacher_pass_issue", { p_token: token, p_id: sid, p_seats: mk.seats.slice(i, i + MAKEUP_BATCH) });
    if (r && r.ok) (r.list || []).forEach(k => { keys[k.seat] = k; });
    else mk.error = !r || r.error === "NETWORK" ? "網路連不上，請再試一次。" : r.error === "SERVER" ? "這個功能現在不能用，可能是資料庫還沒裝好。" : `沒有成功，請再試一次（${r.error}）。`;
  }
  mk.busy = false;
  if (!mk.error) mk.keys = keys;
  if (!canPoll(token, sid) || !T.session) return false;
  render();
  return !mk.error;
}
async function makeupOpen() {
  const job = makeupIssue();
  render(true); // 按鈕換成「準備中…」
  if (!await job) return;
  const pages = makeupPages(L());
  if (await patchState(s => {
    const now = Clock.now(), old = s.makeup || {};
    s.makeup = Object.assign({}, old, { at: old.at || now, until: now + MAKEUP_DAYS * MAKEUP_DAY, pages, review: true });
  })) toast("已開放，學生用自己的 QR code 就能打開");
}
// 改已經開放的設定；別台控制台剛好清掉（整堂課重來）就不動
const makeupSet = fn => patchState(s => { if (s.makeup) fn(s.makeup, Clock.now()); });
const makeupQRs = new Map(); // 同一個連結只畫一次，不用每次重畫都重算
function makeupQR(url) {
  if (!makeupQRs.has(url)) {
    let svg = "";
    try { const q = qrcode(0, "M"); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { /* 畫不出來就只留連結 */ }
    makeupQRs.set(url, svg);
  }
  return makeupQRs.get(url);
}
function makeupRow({ seat, g }, m, keys) {
  const k = keys[seat], pages = m.pages || [];
  const sent = pages.filter(id => T.responses.some(r => r.page === id && r.owner === "p" + seat && lateDone(pageById(T.session.lesson, id) || {}, r))).length;
  const url = k && k.key ? STUDENT_URL() + "#p=" + encodeURIComponent(k.key) : "";
  return `<div class="it mk-row"><span><b>${seat} 號</b>　${g ? `第 ${g} 組` : "沒有組別"}<br><span class="small muted">${pages.length ? `已交 ${sent} / ${pages.length} 頁` : "這一節沒有要補寫的頁"}${k && k.code ? `<br>任務碼 <span class="mono">${esc(k.code)}</span>` : ""}</span></span>${url ? `<a class="mk-qr" href="${esc(url)}" target="_blank" rel="noopener" aria-label="打開 ${seat} 號的補課頁">${makeupQR(url) || "打開連結"}</a>` : ""}</div>`;
}
function makeupBox() {
  const m = st().makeup, mk = makeupKeys(), roster = makeupRoster(T.session), away = roster.filter(r => r.absent), rest = roster.filter(r => !r.absent);
  const head = `<div class="t-sec"><h3>補課與課後回看</h3>`, error = mk.error ? `<p class="small" role="alert">${esc(mk.error)}</p>` : "";
  if (!m || m.review === false) {
    const n = makeupPages(L()).length;
    return head + `<p class="small">開放之後，每個學生有自己的 QR code，不用登入就能看這一節教過的頁和自己寫的內容${n ? `，還可以補寫 ${n} 頁，${MAKEUP_DAYS} 天後截止` : "。這一節沒有可以自己補寫的頁"}。</p>
      <p class="small">${away.length ? `缺席：${away.map(r => r.seat + " 號").join("、")}` : "這堂課沒有人缺席。"}</p>
      ${classEnded() ? "" : `<p class="small muted">建議快下課時再開放：開放之後才交的作答，都會標成補交。</p>`}${error}
      <button class="btn primary" data-act="mkopen" ${dis(!mk.busy)}>${mk.busy ? "準備中…" : m ? "重新開放補課與課後回看" : "開放補課與課後回看"}</button></div>`;
  }
  if (!mk.keys && !mk.busy && !mk.error) makeupIssue(); // 重新整理過，或名單多了人：連結再拿一次
  const over = !(m.until > Clock.now()), list = who => `<div class="t-list">${who.map(r => makeupRow(r, m, mk.keys || {})).join("")}</div>`, open = ovOpen("d-mk-rest");
  return head + `<p>${over ? "補寫已經截止，學生只能看。" : `開放中，可以補寫到 <b>${fmtWhen(m.until)}</b>。`}</p>
    <div class="row"><button class="btn sm" data-act="mkday">${over ? "再開放一天" : "延長一天"}</button>${over ? "" : `<button class="btn sm" data-act="mkend">現在截止</button>`}<button class="btn sm ghost" data-act="mkoff">全部關閉</button></div>
    <label class="row small"><input type="checkbox" data-bind="mkall" ${m.all ? "checked" : ""}> 整節都給看（沒教到的頁也看得到）</label>
    ${error ? error + `<button class="btn sm" data-act="mkkeys">再拿一次連結</button>` : mk.keys ? "" : `<p class="small" role="status">正在準備 QR code…</p>`}
    ${away.length ? `<h4>缺席的學生</h4>${list(away)}` : `<p class="small">這堂課沒有人缺席。</p>`}
    ${rest.length ? `<details class="box" id="d-mk-rest"${open ? " open" : ""}><summary>其他 ${rest.length} 位學生</summary>${open ? list(rest) : ""}</details>` : ""}
    <p class="small muted">QR code 是每個人自己的，拿到的人可以替他作答，請只給本人。</p></div>`;
}
/* ---------- 各頁作答一覽：不換頁就能看別頁誰交了、寫了什麼 ----------
   只讀手上已經有的作答（T.responses 是整節每一頁的），不送出任何東西。
   哪幾塊打開記在 T.ovOpen（換一堂課就不算）；沒打開的那一塊不產生內容。 */
const ovOpen = id => !!T.ovOpen && T.ovOpen.sid === T.sid && !!T.ovOpen[id];
function overviewBox() {
  const pages = L().pages.filter(p => answerable(p));
  if (!pages.length) return "";
  const open = ovOpen("d-ov");
  return `<div class="t-sec"><h3>各頁作答一覽</h3><details class="box" id="d-ov"${open ? " open" : ""}><summary>這一節 ${pages.length} 頁的作答</summary>${open ? `<div class="stack" style="margin-top:8px"><p class="small muted">點一頁看誰交了、寫了什麼。只是看，學生和投影不會換頁。</p>${pages.map(overviewPage).join("")}</div>` : ""}</details></div>`;
}
function overviewPage(p) {
  const id = "d-ov-" + p.id, open = ovOpen(id), n = nbProgress(p, PS(p.id));
  return `<details class="box" id="${esc(id)}"${open ? " open" : ""}><summary>${esc(p.id)} ${esc(p.title)}　<span class="small muted">已${n.verb} ${n.count} / ${n.total} ${p.scope === "g" ? "組" : "人"}</span></summary>${open ? `<div class="stack" style="margin-top:8px">${progress(p)}${overviewAnswers(p)}</div>` : ""}</details>`;
}
function overviewAnswers(p) {
  const tried = r => !!(r.attempts && r.attempts.length);
  const rows = T.responses.filter(r => r.page === p.id && (r.sent || hasData(r.data) || tried(r))).sort((a, b) => a.owner.localeCompare(b.owner, "en", { numeric: true }));
  if (!rows.length) return `<p class="small muted">這一頁還沒有人作答。</p>`;
  return `<div class="t-list">${rows.map(r => {
    const text = [summarize(p, r.sent || r.data), p.type === "sort" && tried(r) ? recSort(r) : ""].filter(Boolean).join("｜");
    return `<div class="it"><span class="small"><b>${r.owner[0] === "g" ? `第 ${esc(r.owner.slice(1))} 組` : `${esc(r.owner.slice(1))} 號`}</b>　${esc(text)}</span><span class="row">${r.sent ? "" : `<span class="chip">還沒送出</span>`}${r.hidden ? `<span class="chip warn">已隱藏</span>` : ""}</span></div>`;
  }).join("")}</div>`;
}

/* ---------- CSV ---------- */
function summarize(p, d) {
  if (!d) return "";
  switch (p.type) {
    case "vote": return d.choice || "";
    case "wall": return d.text || "";
    case "sort": return `順序：${(d.order || []).join("→")}｜說明：${(d.desc || []).join("")}`;
    case "judge": return (d.rows || []).map((r, i) => `${i + 1}.${r.v === "對" ? "放對" : r.v === "錯" ? "放錯→" + (r.to || "") : r.v === "籠統" ? "太籠統" : ""}（依據 ${r.basis || ""}）${r.rewrite ? "改寫：" + r.rewrite : ""}`).join("；");
    case "form": return p.fields.map(f => f.kind === "product" ? productText(d.product) : f.kind === "list3src" && Array.isArray(d[f.key]) ? d[f.key].map((x, i) => x + ((d.needSrc || [])[i] ? `（${srcText(d.needSrc[i])}）` : "")).join("／") : Array.isArray(d[f.key]) ? d[f.key].join("／") : (d[f.key] || "")).join("｜");
    case "feedback": return (d.a || []).map((x, i) => `${i + 1}. ${x}`).join("｜");
    case "glove": return [1, 2].map(r => { const o = d["r" + r]; if (!o) return ""; const why = i => [...(o["c" + i] || []), o["w" + i]].filter(Boolean).join("、"); return `第${r}輪${o.op ? "（操作者）" : ""}：` + [0, 1, 2].map(i => `${o["a" + i] || "未填"}${why(i) ? "（" + why(i) + "）" : ""}`).join("、"); }).filter(Boolean).join("｜");
    case "voice": return d.groupProduct ? "全組選定產品：" + d.groupProduct : (d.unused ? "［沒用過］" : "") + (d.a || []).join("｜");
    case "cards": return `角色卡：${(d.cards || []).map(c => roleCard(c).name).join("、")}${d.swap ? "（換卡：" + d.swap.reason + "）" : ""}｜需求：${(d.needs || []).map(n => `${n.who || ""}／${n.when || ""}／${n.need || ""}`).join("；")}`;
    case "aicompare": return `AI：${((d.ai || {}).lines || []).join("；")}｜判斷：${Object.entries(d.judge || {}).map(([k, v]) => `${k}=${v.t || ""}${v.c ? COLORS[v.c].label : ""}`).join("；")}`;
    case "tricolor": return `${d.c ? COLORS[d.c].label : ""}｜${d.why || ""}`;
    case "pickone": return `${d.line || ""}｜${d.c ? COLORS[d.c].label : ""}｜${d.why || ""}`;
    case "presort": return (d.order || []).join("→");
    case "wsq": return p.sections.flatMap(sec => sec.items.map(it => { const v = d[it.key]; const t = it.kind === "order6" ? (v || []).join("→") : it.kind === "stagepair" ? (v ? `${v.stage || ""}：${v.text || ""}` : "") : (v || ""); return `${sec.tag}${it.key.slice(1)} ${t}`; })).join("｜");
    case "survey": return p.items.map((it, i) => `${i + 1}. ${Array.isArray(d[it.key]) ? d[it.key].join("／") : (d[it.key] || "")}`).join("｜");
    case "rubric": return p.items.map((it, i) => `${it} ${(d.stars || [])[i] || 0} 星`).join("、") + `｜${d.suggest || ""}`;
    case "needcheck": return `選第 ${typeof d.pick === "number" ? d.pick + 1 : "？"} 條｜檢查：${p.checks.map((c, i) => (((d.check || {}).c || [])[i] ? "✓" : "✗") + c).join("、")}｜${(d.check || {}).suggest || ""}`;
  }
  const tool = toolOf(p); if (tool && tool.summary) return tool.summary(p, d);
  return JSON.stringify(d);
}
// 作答資料排成一列一列（第一列是欄名）。pageId 空白＝這一節全部
function csvRows(pageId, { session, responses }) {
  const pages = LESSONS[session.lesson].pages.filter(p => answerable(p) && (!pageId || p.id === pageId));
  const rows = [["頁", "標題", "座號或組別", "狀態", "送出時間", "內容摘要", "原始資料"]];
  pages.forEach(p => {
    responses.filter(r => r.page === p.id).sort((a, b) => a.owner.localeCompare(b.owner, "en", { numeric: true })).forEach(r => {
      const d = r.sent || r.data;
      rows.push([p.id, p.title, r.owner[0] === "g" ? `第 ${r.owner.slice(1)} 組` : `${r.owner.slice(1)} 號`, r.sent ? isLate(session.state, p.id, r) ? "已送出（補交）" : "已送出" : "草稿", r.sent_ms ? new Date(r.sent_ms).toLocaleString("zh-TW") : "", summarize(p, d), JSON.stringify(d)]);
      if (p.type === "sort" && r.attempts && r.attempts.length) r.attempts.forEach((a, i) => rows.push([p.id, "排序第 " + (a.n || i + 1) + " 次", `第 ${r.owner.slice(1)} 組`, a.orderOk && a.descOk ? "答對" : "有錯", fmtSec(a.ms), `順序${a.orderOk ? "對" : "錯"}、說明${a.descOk ? "對" : "錯"}`, JSON.stringify(a)]));
    });
  });
  return rows;
}
function saveCSV(name, rows) {
  const csv = "﻿" + rows.map(r => r.map(csvEscape).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function downloadCSV(pageId, data) {
  saveCSV(`${lessonName(data.session.lesson).replace(/\s/g, "")}_${data.session.code}${pageId ? "_" + pageId : ""}.csv`, csvRows(pageId, data));
}
/* 重設之前先留一份：把會被清掉的作答下載成 CSV（格式和「資料」分頁下載的一樣）。pageId 空白＝整堂課。
   計分、名次這類記在課堂狀態裡的東西重設後也會不見，接在最後面一起留。
   回傳有沒有下載；沒有東西可留就不下載。下載不了會丟錯，由呼叫的地方決定怎麼辦。 */
function backupBeforeReset(pageId) {
  const session = T.session, rows = csvRows(pageId, { session, responses: T.responses });
  const kept = v => !!v && typeof v === "object" && Object.keys(v).length > 0;
  LESSONS[session.lesson].pages.filter(p => !pageId || p.id === pageId).forEach(p => {
    const x = ((session.state || {}).pages || {})[p.id];
    if (x && Object.values(x).some(kept)) rows.push([p.id, p.title, "老師端", "", "", "這一頁的課堂紀錄（計分、名次等）", JSON.stringify(x)]);
  });
  if (rows.length < 2) return false;
  const d = new Date(Clock.now()), two = n => String(n).padStart(2, "0"), safe = v => String(v || "").replace(/[\s\\/:*?"<>|]/g, "");
  const when = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
  saveCSV(`重設前備份_${[safe(session.class_label), safe(lessonName(session.lesson)), session.code, pageId || "整堂課", when].filter(Boolean).join("_")}.csv`, rows);
  return true;
}

/* ---------- 投影 ---------- */
const stViewBtn = () => typeof StudentView !== "undefined" ? StudentView.button() : ""; // js/student-view.js
function screenView() {
  if (!T.session) return `<div class="sc"><p>${T.net ? "連線中…" : "網路中斷，重新連線中…"}</p></div>`;
  const p = curP(), x = PS(p.id);
  if (p.type === "login") return loginScreen(p);
  let h = `<div class="sc"><div class="sc-top"><span class="sc-pid">${p.adhoc ? "畫板" : esc(p.id)}</span><h1>${esc(p.title)}</h1>`;
  if (answerable(p)) h += `<span class="sc-state ${x.open ? "live" : ""}">${x.open ? "作答中" : x.published ? "已公布" : x.ended ? (p.type === "vote" ? "已收票" : "已結束") : "尚未開始"}</span>`;
  h += `<span class="sc-count" data-timer hidden></span><span class="sc-time">${esc(p.time)}</span></div>`;
  if (p.sub && p.type !== "wall") h += `<div class="sc-sub">${esc(p.sub)}</div>`;
  const memo = x.memo && memoOf(p.id);
  if (memo) h += `<div class="sc-memo nc-${memo.c}">${esc(memo.t)}</div>`;
  h += `<div class="sc-body">${screenBody(p, x)}</div>`;
  const k = st().pick;
  if (k && k.page === p.id) h += `<div class="sc-pick ${k.help ? "help" : ""}"><span>隨機點將${k.color && COLORS[k.color] ? `・選${COLORS[k.color].label}的人` : ""}</span><b>第 ${k.g} 組　${k.seat} 號</b><small>${k.help ? "求救中：組員可以補充 30 秒" : "組員不能代答，可以喊一次「求救」"}</small></div>`;
  h += `<div class="sc-foot"><span>${esc(L().title)}　${esc(L().book)}</span>${FocusTeacher.screen()}${stViewBtn()}<span>${esc(T.session.class_label)}　${todayZh()}</span></div></div>`;
  h += `<div class="sc-overlay err" id="netbar" ${T.net ? "hidden" : ""}>網路中斷，重新連線中…</div>`;
  return h;
}
function loginScreen(p) {
  // 班級網址現在接到別堂時，投影改放這堂的代碼網址：掃投影上的 QR code 一定進這堂
  const url = liveElsewhere() ? STUDENT_URL() + "?c=" + T.session.code : studentLink();
  const a = activeSeats();
  let qr = "";
  try { const q = qrcode(0, "M"); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); } catch (e) { qr = ""; }
  const Lx = L();
  return `<div class="sc sc-cover">
    <div class="cv-row"><span class="cv-chip">${esc(Lx.chip)}</span>${stViewBtn()}<span class="cv-date">${todayZh()}</span></div>
    <div class="cv-main">
      <div class="cv-left">
        <h1 class="cv-title">${titleBreak(p.title)}</h1>
        <div class="cv-meta">${esc(T.session.class_label)}｜${esc(Lx.book)}</div>
        <div class="cv-art">${ART[lessonCh(T.session.lesson)] || ""}</div>
      </div>
      <div class="cv-right">
        <div class="cv-qr"><div class="qr">${qr}</div><div class="qr-txt"><b>掃描 QR code</b><span>用 Chromebook 掃描，再輸入自己的座號</span><span class="code">課堂代碼 <i>${T.session.code}</i></span></div></div>
        <div class="cv-agenda"><b>今天要做的事</b><ol>${Lx.agenda.map(x => `<li>${esc(x)}</li>`).join("")}</ol></div>
      </div>
    </div>
    <div class="cv-seats"><span>已登入 <b>${a.length}</b> / ${T.session.seats}</span><div class="sc-seats">${sessionSeatNumbers(T.session).map(s => `<span class="${a.includes(s) ? "on" : ""}">${s}</span>`).join("")}</div></div>
  </div>
  <div class="sc-overlay err" id="netbar" ${T.net ? "hidden" : ""}>網路中斷，重新連線中…</div>`;
}
function bars(options, counts, n, answer) {
  const max = Math.max(1, ...counts);
  return `<div class="sc-bars">${options.map((o, i) => `<div class="sc-bar ${answer === o ? "right" : ""}"><span>${answer === o ? "✓ " : ""}${esc(o)}</span><div class="track"><div class="fill" style="width:${counts[i] / max * 100}%"></div></div><b>${counts[i]}</b></div>`).join("")}<div class="muted">共 ${n} 人投票</div></div>`;
}
function screenBody(p, x) {
  const G = gids();
  switch (p.type) {
    case "vote": {
      const t = x.published && voteTally(T.responses, p.id, p.options);
      const waiting = x.open ? "投票中，結果等老師公布" : x.ended ? "已停止收票，等待老師公布" : "等老師開始投票";
      const answer = x.published && x.answer ? `<div class="sc-answer"><b>答案：${esc(x.answer)}</b>${x.why ? `<span>${esc(x.why)}</span>` : ""}</div>` : "";
      const votes = x.published ? bars(p.options, t.counts, t.n, x.answer)
        : `<div class="sc-vcount"><div><b data-vote-count></b> / ${T.session.seats} 人已投票</div>${p.intro3 ? "" : '<div class="sc-progress"><i></i></div>'}<span>${waiting}</span></div>`;
      if (p.intro && p.img && p.question && p.options.length > 2) {
        const parts = p.intro.split("：");
        const label = parts.length > 1 ? `<b>${esc(parts.shift()).replace(" 改造", "<br>改造")}</b>` : "";
        const question = esc(p.question).replace(/，/g, "，<br>").replace(/「([^」]+)」/, "「<mark>$1</mark>」");
        const context = `<div class="sc-context">${label}<div>${esc(parts.join("："))}</div></div>`;
        return `<section class="sc-case${x.published ? " published" : ""}"><img src="${IMAGES[p.img]}" alt="${esc(imageAlt(p.img))}">
          <div><div class="sc-question">${question}</div>${votes}</div>${x.published ? answer : context}</section>`;
      }
      const result = x.published ? votes + answer : `<div class="sc-opts">${p.options.length <= 2 ? p.options.map(o => `<span>${esc(o)}</span>`).join("") : ""}</div>${votes}`;
      if (p.intro3) {
        const concl = x.step ? p.lines.slice(0, Math.max(0, x.step - p.intro3.length)) : [];
        // 公布後長條和答案左右並排，省下的高度留給統計圖
        const row = `<div class="${x.published ? "sc-pubrow" : "sc-optrow"}">${result}</div>`;
        if (concl.length) return `<div class="sc-hint">${esc(p.question)}</div>${x.published ? row : result}<section class="sc-conclude"><h3>結論</h3><ol>${concl.map(l => `<li>${esc(l)}</li>`).join("")}</ol></section>`;
        const defs = p.intro3.slice(0, x.step || 0).map(([a, b]) => `<div class="sc-def"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join("");
        // 統計圖和三種方法放不下時（4:3 投影公布後）自動輪播，不縮字
        return `<div class="sc-evpage" data-pager data-pager-new>${evidenceChart()}${defs ? `<div class="sc-defs">${defs}</div>` : ""}</div><div class="sc-hint">${esc(p.question)}</div>${row}`;
      }
      const showReveal = p.revealImg && x.reveal2;
      const mainImg = showReveal ? p.revealImg : p.img;
      return `<div class="sc-imgwrap">${p.panels ? panelImage(p, x) : mainImg ? `<img src="${IMAGES[mainImg]}" alt="${esc(imageAlt(mainImg))}">` : ""}<div class="side">${p.caption ? `<div class="sc-big">${esc(showReveal ? p.revealCaption : p.caption)}</div>` : ""}${p.intro && !x.published ? `<div class="sc-hint">${esc(p.intro)}</div>` : ""}${p.question ? `<div class="sc-big">${esc(p.question)}</div>` : ""}${result}</div></div>`;
    }
    case "wall": {
      const notes = personResponses(T.responses, p.id).filter(r => r.sent && !r.hidden && (r.sent.text || "").trim()).sort((a, b) => a.sent_ms - b.sent_ms);
      let h = "";
      const revealing = !!(p.lines && x.step);
      if (p.img && !revealing) h += `<img src="${IMAGES[p.img]}" alt="${esc(imageAlt(p.img))}" style="height:20vh;object-fit:contain">`;
      if (p.source && !revealing) h += `<div class="sc-src">出處：${esc(p.source)}</div>`;
      if (p.sub) h += `<div class="sc-hint"><b>${esc(p.sub)}</b>　已貼上 ${notes.length} 張</div>`;
      if (p.lines && x.step) return h + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:calc(2 * var(--u));flex:1;min-height:0"><div class="sc-notes" data-pager>${notes.slice(-12).map(r => `<div class="sc-note">${esc(r.sent.text)}</div>`).join("")}</div><div class="sc-col"><div class="sc-big">${esc(p.revealTitle)}</div><ul class="sc-lines" data-pager="tail" style="padding:0">${p.lines.slice(0, x.step).map((l, i) => `<li>${i + 1}. ${esc(l)}</li>`).join("")}</ul></div></div>`;
      return h + `<div class="sc-notes" data-pager>${notes.length ? notes.slice(-30).map(r => `<div class="sc-note">${esc(r.sent.text)}</div>`).join("") : `<div class="muted">老師按「開始作答」後，大家寫的會貼在這裡（不顯示座號）。</div>`}</div>`;
    }
    case "reveal": return `<div class="sc-map"><b class="muted">${esc(p.left)}</b><span></span><b class="muted">${esc(p.right)}</b>${p.rows.map(([a, b], i) => `<span class="l">${esc(a)}</span><span class="arr">→</span><span class="r ${i < (x.step || 0) ? "" : "hid"}">${i < (x.step || 0) ? `${i + 1}　${esc(b)}` : "？"}</span>`).join("")}</div>`;
    case "info": {
      let h = "";
      if (p.kinTask) return kinTask(x);
      if (p.story) return needStory(p, x);
      if (p.panels) return `<div class="sc-imgwrap">${panelImage(p, x)}</div>`;
      if (p.lines && !p.img) h += `<ul class="sc-lines" data-pager="tail">${p.lines.slice(0, x.step || 0).map(l => `<li>${esc(l)}</li>`).join("")}</ul>`;
      if (p.defs) h += `<div class="sc-defs">${STAGES.map((s, i) => `<div class="sc-def"><b><i>${i + 1}</i>${s}</b><span>${esc(DESC_CARDS[DESC_ORDER[i]])}</span></div>`).join("")}</div>`;
      if (p.img && p.lines) return `<div class="sc-imgwrap"><img src="${IMAGES[p.img]}" alt="${esc(imageAlt(p.img))}" style="max-width:45%"><ul class="sc-lines" data-pager="tail" style="flex:1;padding:0">${p.lines.slice(0, x.step || 0).map(l => `<li>${esc(l)}</li>`).join("")}</ul></div>`;
      if (p.img && p.pair) { const s = x.step || 0, n = p.imgFirst ? s - 1 : s, pic = p.imgFirst && !s ? p.imgFirst : p.img; return `<div class="sc-imgwrap"><img src="${IMAGES[pic]}" alt="${esc(imageAlt(pic))}" style="max-width:50%"><div class="side" style="flex:1">${p.ask ? `<div class="sc-quote" style="margin-bottom:calc(1 * var(--u))">${esc(p.ask)}</div>` : ""}<div class="sc-pair" style="grid-template-columns:1fr">${p.pair.map(([a, b], i) => i < n ? `<div><b>${esc(a)}</b>${esc(b)}</div>` : `<div class="muted"><b>${esc(a)}</b>？</div>`).join("")}</div></div></div>`; }
      if (p.img) h += `<div class="sc-imgwrap" style="justify-content:center"><img src="${IMAGES[p.img]}" alt="${esc(imageAlt(p.img))}"></div>`;
      return h;
    }
    case "sort": return sortScreen(x, p);
    case "roles": return rolesScreen(p);
    case "wsq": return wsqScreen(p, x);
    case "qwall": return qwallScreen(p, x);
    case "presort": return presortScreen(p, x);
    case "rubric": return rubricScreen(p, x);
    case "needcheck": return needcheckScreen(p, x);
    case "survey": { const n = personResponses(T.responses, p.id).filter(r => r.sent).length; return `<ol style="display:flex;flex-direction:column;gap:calc(1 * var(--u))">${p.items.map(it => `<li>${esc(it.label.replace(/^\d+\.\s*/, ""))}</li>`).join("")}</ol><div class="sc-big" style="margin-top:auto">已交 ${n} / ${T.session.seats}　<span class="muted" style="font-weight:400">內容只有老師看得到</span></div>`; }
    case "judge": return judgeScreen(p, x);
    case "form": {
      if (x.focus) return formFocus(p, x.focus);
      return `<div class="sc-groups" data-pager>${G.map(g => { const r = groupResponse(T.responses, p.id, g); const d = r && r.sent;
        const tag = p.id !== "1-8" && productOf(g) ? `<span class="sc-tag sc-prod">${esc(productOf(g))}</span>` : "";
        if (!d) return `<div class="sc-g wait"><h3><span class="sc-gname">第 ${g} 組</span>${tag}</h3><span>${PS(p.id).open ? "討論中…" : "等待開始"}</span></div>`;
        if (p.id === "1-8") return `<div class="sc-g"><h3>第 ${g} 組</h3><b style="font-size:max(calc(2 * var(--u)), var(--f18))">${esc(productText(d.product))}</b><span>${esc(d.pain || "")}</span><span class="muted">六個階段已寫 ${(d.stages || []).filter(x => (x || "").trim()).length} / 6 格</span></div>`;
        return `<div class="sc-g"><h3><span class="sc-gname">第 ${g} 組</span>${tag}</h3><b>${esc(d.target || "")}</b><span class="muted">依 ${esc(d.basis || "")}</span><span>${(d.needs || []).filter(Boolean).map((n, i) => `${i + 1}. ${esc(n)}`).join("<br>")}</span></div>`; }).join("")}</div>`;
    }
    case "feedback": {
      const n = personResponses(T.responses, p.id).filter(r => r.sent).length;
      return `<ol style="display:flex;flex-direction:column;gap:calc(1 * var(--u))">${p.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ol><div class="sc-big" style="margin-top:auto">已交 ${n} / ${T.session.seats}　<span class="muted" style="font-weight:400">內容只有老師看得到</span></div>`;
    }
    case "glove": return gloveScreen(x);
    case "voice": {
      const v = personResponses(T.responses, p.id).filter(r => r.sent && !r.hidden).sort((a, b) => a.sent_ms - b.sent_ms);
      const col = (k, title, sub) => `<div class="vg-col"><h3>${title}</h3><p>${sub}</p><ol>${VOICE_GUIDES[k].map((q, i) => `<li><b>${esc(q)}</b><span>${esc(VOICE_STARTERS[k][i])}</span></li>`).join("")}</ol></div>`;
      const undecided = G.some(g => !productOf(g));
      return (undecided ? `<div class="vg-choices"><b>從這六種產品選一個</b>${PRODUCTS.map(x => `<span>${esc(x)}</span>`).join("")}</div>` : "") + `<div class="vg-layout"><section class="voice-guide" data-pager data-pager-fit data-pager-ms="12000">${col(0, "用過這個產品", "回想一次自己用它的經驗，每題寫一句")}${col(1, "沒用過：勾「我沒用過」", "改寫看過別人用的情況，或想問的問題；第 3 題是猜的，網站會標「還要查證」")}<div class="vg-col"><h3>寫你們這組的產品</h3><p>${undecided ? "未定的組由代表在平板上選" : "每個人寫自己的經驗，不要照抄別人"}</p><div class="vg-prods">${G.map(g => `<span><b>${g} 組</b>${esc(productOf(g) || "未定")}</span>`).join("")}</div></div></section>
        <section class="vg-wall"><div class="sc-hint">心聲牆・已交 ${v.length} 張・依小組排・不顯示座號</div>${voiceWall(v, G)}</section></div>`;
    }
    case "cards": {
      const seg = x.seg || 1;
      return `<div class="sc-seg"><span class="${seg === 1 ? "on" : ""}">第一段　唸卡、抽角色卡</span><span class="${seg === 2 ? "on" : ""}">第二段　整理需求</span></div>` + activityGuide(seg === 1 ? "cards1" : "cards2") + `<div class="sc-groups compact" data-pager>${G.map(g => { const r = groupResponse(T.responses, p.id, g); const d = (r && r.data) || {}; const needs = d.needs || [];
        const onlyGuess = needs.filter(n => n.src && n.src.guess && !(n.src.voice || []).length && !(n.src.role || []).length && !n.src.glove).length;
        return `<div class="sc-g"><h3>第 ${g} 組 ${onlyGuess ? `<span class="sc-tag y">${onlyGuess} 條只靠猜</span>` : r && r.sent ? `<span class="sc-tag ok">需求 ${needs.length} 條</span>` : ""}</h3>${seg === 1 ? `<span>同組心聲卡 ${personResponses(T.responses, "2-6").filter(r => r.sent && !r.hidden && groupsMap()[r.owner.slice(1)] == g).length} 張</span><span>${(d.cards || []).length ? "角色卡：" + d.cards.map(c => esc(roleCard(c).name)).join("、") : "還沒抽角色卡"}</span>` : (needs.length ? needs.slice(0, 2).map(n => `<span class="clip"><b>${esc(n.who || "誰？")}</b>・${esc(n.when || "情境待補")}：${esc(n.need || "需求待補")}</span>`).join("") + (needs.length > 2 ? `<span class="muted">…另 ${needs.length - 2} 條</span>` : "") : `<span class="muted">等待整理代表填寫至少三條需求</span>`)}</div>`; }).join("")}</div>`;
    }
    case "aicompare": return activityGuide("ai", lessonV2(T.session.lesson)) + `<div class="sc-groups compact tight" data-pager>${G.map(g => { const r = groupResponse(T.responses, p.id, g); const ai = (r && r.data && r.data.ai) || {}; const j = (r && r.data && r.data.judge) || {}; const lines = ai.lines || [];
        const done = lines.filter(l => j[l] && j[l].t && j[l].c).length;
        const cs = { green: 0, yellow: 0, red: 0 }; lines.forEach(l => { if (j[l] && cs[j[l].c] !== undefined) cs[j[l].c]++; });
        return `<div class="sc-g ${r && r.sent ? "ok" : ""}"><h3>第 ${g} 組 <span class="sc-tag ${r && r.sent ? "ok" : ai.handed ? "y" : ""}">${r && r.sent ? "已送出" : ai.handed ? `判斷中 ${done}/${lines.length}` : lines.length ? "貼上中" : "問 AI 中"}</span></h3>${ai.handed ? `<span><span class="dot green"></span> ${cs.green}　<span class="dot yellow"></span> ${cs.yellow}　<span class="dot red"></span> ${cs.red}</span>` : ""}</div>`; }).join("")}</div>`;
    case "tricolor": return triScreen(p, x);
    case "pickone": {
      const list = G.map(g => ({ g, r: groupResponse(T.responses, p.id, g) })).filter(o => o.r && o.r.sent);
      if (!list.length) return `<div class="sc-big muted">各組從 2-8 的條列挑一條最值得討論的，送到這裡。</div>`;
      return `<div class="sc-groups compact" data-pager>${list.map(({ g, r }) => { const d = r.sent; return `<div class="sc-g ${x.focus === g ? "focus" : ""}"><h3>第 ${g} 組 <span class="dot ${COLORS[d.c] ? d.c : ""}" style="width:calc(1.6 * var(--u));height:calc(1.6 * var(--u))"></span></h3><b class="clip2">「${esc(d.line)}」</b><span class="clip2">${COLORS[d.c] ? COLORS[d.c].label + "（" + COLORS[d.c].name + "）" : ""}：${esc(d.why)}</span></div>`; }).join("")}</div>`;
    }
  }
  const tool = toolOf(p);
  return tool && tool.screen ? tool.screen(p, x, TAPI) : "";
}
/* ---------- 投影：四學版新增的頁面 ---------- */
function rolesScreen(p) {
  const G = groupSeats(groupsMap()), lesson = T.session.lesson;
  const keys = L().usesAI ? ["rep", "ai", "help"] : ["rep", "help"];
  return `<div class="sc-rolelegend">${keys.map(k => `<div><b>${esc(roleInfo(k, lesson).name)}</b><span>${esc(roleInfo(k, lesson).job)}</span></div>`).join("")}</div>
    <div class="sc-groups compact" data-pager>${Object.entries(G).map(([g, S]) => { const m = sessionGroupRoles(T.session, g); return `<div class="sc-g sc-role-g"><h3>第 ${g} 組</h3>${S.map(s => `<span><b>${s} 號</b>　${esc(roleNames(m[s], lesson))}</span>`).join("")}</div>`; }).join("")}</div>`;
}
function wsqScreen(p, x) {
  const n = personResponses(T.responses, p.id).filter(r => r.sent).length;
  const qs = qwallItems(T.responses, p);
  const tasks = `<section class="sc-wsq">${p.cards ? `<div class="sc-hint"><b>先翻平板上的六張卡</b>　對照${esc(p.book || "課本")}，自己找答案</div>` : `<div class="sc-hint"><b>自己讀${esc(p.book || "課本")}</b>，在平板上寫</div>`}${p.sections.map((sec, si) => `<div class="sc-wsq-row"><span class="wsq-tag t-${sec.tag}">${si + 1}</span><div><b>${esc(sec.title)}</b><span>${esc(sec.task)}</span></div></div>`).join("")}<div class="sc-big">已交 ${n} / ${T.session.seats}</div></section>`;
  return `<div class="sc-two">${tasks}<section class="sc-col"><div class="sc-hint">Q 牆・${qs.length} 題・不顯示座號</div><div class="sc-notes" data-pager>${qs.length ? qs.slice(-12).map(q => `<div class="sc-note q">${esc(q.text)}</div>`).join("") : `<div class="muted">學生想問的問題會貼在這裡。</div>`}</div></section></div>`;
}
function qwallScreen(p, x) {
  const items = qwallItems(T.responses, pageById(T.session.lesson, p.from)), done = x.done || [];
  const f = x.focusQ && items.find(q => q.id === x.focusQ);
  if (f) return `<div class="sc-qfocus"><span class="sc-tag gold">大家想問</span><b>${esc(f.text)}</b></div><div class="sc-notes small" data-pager>${items.filter(q => q !== f).slice(-8).map(q => `<div class="sc-note q ${done.includes(q.id) ? "done" : ""}">${esc(q.text)}</div>`).join("")}</div>`;
  return `<div class="sc-hint">${items.length} 題・問的人多的排前面・回答過的會打勾</div><div class="sc-notes" data-pager>${items.length ? qByCount(items).map(q => `<div class="sc-note q ${done.includes(q.id) ? "done" : ""}">${done.includes(q.id) ? "✓ " : ""}${esc(q.text)}${q.n > 1 ? `<span class="q-n">${q.n} 人問</span>` : ""}</div>`).join("") : `<div class="muted">${esc(p.from)} 還沒有人送出提問。</div>`}</div>`;
}
function presortScreen(p, x) {
  const G = groupSeats(groupsMap()), rows = personResponses(T.responses, p.id).filter(r => r.sent);
  return `<div class="sc-hint">已排好 ${rows.length} / ${T.session.seats} 人・只有自己和老師看得到，不公布對錯</div><div class="sc-groups compact" data-pager>${Object.entries(G).map(([g, S]) => { const d = S.filter(s => rows.some(r => +r.owner.slice(1) === s)); return `<div class="sc-g ${d.length === S.length ? "ok" : ""}"><h3>第 ${g} 組 <span class="sc-tag ${d.length === S.length ? "ok" : ""}">${d.length} / ${S.length}</span></h3><span>${S.map(s => `<i class="seatdot ${d.includes(s) ? "on" : ""}">${s}</i>`).join("")}</span></div>`; }).join("")}</div>`;
}
function rubricScreen(p, x) {
  const P = partnerGroups(gids());
  if (!x.published) return `<div class="sc-hint">兩組交換看 ${esc(p.target)} 的計畫：${p.items.map(esc).join("、")}，各給 1～3 顆星，再留一句「${esc(p.suggest)}」。</div><div class="sc-groups compact" data-pager>${gids().map(g => { const r = groupResponse(T.responses, p.id, g); return `<div class="sc-g ${r && r.sent ? "ok" : ""}"><h3>第 ${g} 組 → 評第 ${P[g] || "—"} 組 <span class="sc-tag ${r && r.sent ? "ok" : ""}">${r && r.sent ? "已送出" : PS(p.id).open ? "討論中" : "等待開始"}</span></h3></div>`; }).join("")}</div>`;
  return `<div class="sc-groups" data-pager>${gids().map(to => { const from = reviewedBy(gids(), to), r = from && groupResponse(T.responses, p.id, from), d = r && r.sent; return `<div class="sc-g"><h3>第 ${to} 組收到</h3><span class="muted">第 ${from || "—"} 組給的</span>${d ? `${p.items.map((it, i) => `<span class="sc-stars"><b>${STARS((d.stars || [])[i])}</b> ${esc(it)}</span>`).join("")}<span class="clip2">${esc(d.suggest || "")}</span>` : `<span class="muted">還沒收到</span>`}</div>`; }).join("")}</div>`;
}
function needcheckScreen(p, x) {
  const G = gids(), P = partnerGroups(G);
  return `<div class="sc-hint">每組選一條最有把握的需求，隔壁組用三個勾檢查：${p.checks.map(esc).join("・")}</div><div class="sc-groups" data-pager>${G.map(g => {
    const r = groupResponse(T.responses, p.id, g), d = (r && (r.sent || {})) || {};
    const need = typeof d.pick === "number" ? (((groupResponse(T.responses, "2-7", g) || {}).sent || (groupResponse(T.responses, "2-7", g) || {}).data || {}).needs || [])[d.pick] : null;
    const by = reviewedBy(G, g), cr = by && groupResponse(T.responses, p.id, by), ck = cr && cr.sent && cr.sent.check;
    return `<div class="sc-g ${need ? "ok" : ""}"><h3>第 ${g} 組的需求句</h3><span class="muted">第 ${by || "—"} 組檢查</span>${need ? `<b class="clip2">${esc(need.who || "")}・${esc(need.when || "")}：${esc(need.need || "")}</b>` : `<span class="muted">還沒選</span>`}${x.published && ck ? `<span>${p.checks.map((c, i) => `${(ck.c || [])[i] ? "✓" : "✗"} ${esc(c)}`).join("　")}</span><span class="clip2">建議：${esc(ck.suggest || "")}</span>` : ""}</div>`; }).join("")}</div>`;
}
function formFocus(p, g) {
  const r = groupResponse(T.responses, p.id, g); const d = (r && (r.sent || r.data)) || {};
  if (p.id === "1-8") {
    return `<div class="sc-focus"><div class="sc-focus-head"><span class="sc-tag gold">第 ${g} 組</span><b>${esc(productText(d.product) || "還沒選產品")}</b></div>
      <div class="sc-hint"><b>最不方便的情況　</b>${esc(d.pain || "（還沒寫）")}</div>
      <div class="sc-stages">${STAGES.map((s, i) => `<div><b><i>${i + 1}</i>${s}</b><span>${esc((d.stages || [])[i] || "（還沒寫）")}</span></div>`).join("")}</div></div>`;
  }
  const prod = productOf(g);
  return `<div class="sc-focus"><div class="sc-focus-head"><span class="sc-tag gold">第 ${g} 組</span>${prod ? `<span class="sc-tag">${esc(prod)}</span>` : ""}<b>${esc(d.target || "（還沒寫）")}</b></div>
    <div class="sc-hint"><b>依什麼特性分　</b>${esc(d.basis || "")}</div>
    <ul class="sc-lines" data-pager="tail" style="padding:0">${(d.needs || []).filter(Boolean).map((n, i) => `<li>下節想確認的需求 ${i + 1}：${esc(n)}</li>`).join("")}</ul></div>`;
}
function sortScreen(x, p) {
  const noSpeed = p && p.noSpeed;
  const sm = sortSummary(T.responses, groupsMap());
  const key = (privGet(T.priv, T.session.lesson, "1-5") || {}).key;
  if (!x.published) {
    return `<div class="sc-hint">${noSpeed ? "先比對每個人排的，排得不一樣的位置要說出課本依據。不比速度，比對；每組兩次機會。" : "把六個階段排好，再把說明配到對的階段。每組兩次機會，送出後只會知道對或錯。"}</div><div class="sc-groups" data-pager>${sm.map(s => {
      const r = groupResponse(T.responses, "1-5", s.g); const working = r && r.data && r.data.order && r.data.order.some(Boolean);
      let tag = s.okTry ? `<span class="sc-tag ok">答對</span>` : s.att.length >= 2 ? `<span class="sc-tag bad">兩次都沒對</span>` : s.att.length ? `<span class="sc-tag bad">錯，還有 1 次</span>` : working ? `<span class="sc-tag y">作答中</span>` : `<span class="sc-tag">${x.open ? "作答中" : "等待開始"}</span>`;
      return `<div class="sc-g ${s.okTry ? "ok" : s.att.length >= 2 ? "bad" : ""}"><h3>第 ${s.g} 組 ${tag}</h3><span>送出 ${s.att.length} 次</span></div>`; }).join("")}</div>`;
  }
  const ranked = sm.filter(s => s.okTry).sort((a, b) => noSpeed ? a.okTry - b.okTry || a.g - b.g : a.rank - b.rank), others = sm.filter(s => !s.okTry);
  return `<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:calc(2 * var(--u));flex:1;min-height:0">
    <div class="stack sc-rank" data-pager style="gap:calc(.8 * var(--u))">${ranked.map(s => `<div class="sc-g ${s.rank <= 2 ? "first" : "ok"}" style="min-height:0"><h3>${noSpeed ? "" : `第 ${s.rank} 名・`}第 ${s.g} 組 <span class="sc-tag">${s.okTry === 1 ? "一次就對" : "第二次答對"}${noSpeed ? "" : "・" + fmtSec(s.ms)}</span></h3>${s.okTry === 2 ? `<span>第一次：${errText(s.att[0], key)}</span>` : ""}</div>`).join("")}
      ${others.map(s => `<div class="sc-g bad" style="min-height:0"><h3>第 ${s.g} 組 <span class="sc-tag bad">${s.att.length ? "再看一次正確答案" : "沒有送出"}</span></h3>${s.att.map((a, i) => `<span>第 ${i + 1} 次：${errText(a, key)}</span>`).join("")}</div>`).join("")}</div>
    <div class="sc-defs" style="grid-template-columns:1fr 1fr;align-content:start">${STAGES.map((s, i) => `<div class="sc-def"><b><i>${i + 1}</i>${s}</b><span>${key ? key.desc[i] + "　" : ""}${esc(DESC_CARDS[key ? key.desc[i] : DESC_ORDER[i]])}</span></div>`).join("")}</div></div>`;
}
function errText(a, key) {
  if (!a || !key) return "";
  const pos = []; const dpos = [];
  a.order.forEach((n, i) => { if (n !== key.order[i]) pos.push(i + 1); });
  a.desc.forEach((d, i) => { if (d !== key.desc[i]) dpos.push(i + 1); });
  return `順序${pos.length ? "錯在第 " + pos.join("、") + " 格" : "對"}；說明${dpos.length ? "錯在第 " + dpos.join("、") + " 格" : "對"}`;
}
function judgeScreen(p, x) {
  const sent = gids().map(g => ({ g, r: groupResponse(T.responses, p.id, g) })).filter(o => o.r && o.r.sent);
  const ans = x.answers || (privGet(T.priv, T.session.lesson, "1-7") || {}).answers;
  let h = `<div class="sc-tablewrap" data-pager data-pager-items="tbody tr"><table class="sc-table"><thead><tr><th>階段</th><th>AI 寫的</th>${x.published ? "<th>各組判斷</th><th>答案</th>" : ""}</tr></thead><tbody>`;
  p.rows.forEach(([stage, text], i) => {
    h += `<tr><td class="stage">${stage}</td><td>${esc(text)}</td>`;
    if (x.published) {
      const c = { 對: [], 錯: [], 籠統: [] };
      sent.forEach(({ g, r }) => { const v = r.sent.rows && r.sent.rows[i] && r.sent.rows[i].v; if (Object.prototype.hasOwnProperty.call(c, v)) c[v].push(g); });
      h += `<td><div class="sc-mini"><span class="ok">放對 ${c.對.length}</span><span class="bad">放錯 ${c.錯.length}</span><span class="vague">太籠統 ${c.籠統.length}</span></div></td>`;
      const a = ans && ans[i];
      h += `<td>${a ? `<span class="${a.v === "對" ? "v-ok" : a.v === "錯" ? "v-bad" : "v-vague"}">${a.v === "對" ? "放對" : a.v === "錯" ? "放錯 → " + a.to : "太籠統"}</span><br><span>${esc(a.why)}</span>` : ""}</td>`;
    }
    h += `</tr>`;
  });
  h += `</tbody></table></div>`;
  if (!x.published) h += `<div class="sc-big" style="margin-top:auto">${sent.length} / ${gids().length} 組已送出　<span class="muted" style="font-weight:400">每個判斷都要說出依據的課本定義</span></div>`;
  return h;
}
function gloveScreen(x) {
  const round = x.round || 1;
  let h = `<div style="display:grid;grid-template-columns:${x.published ? "minmax(0,1fr) minmax(0,1fr)" : "1fr"};gap:calc(2 * var(--u));flex:1;min-height:0"><div class="stack" style="gap:calc(1 * var(--u));min-height:0">`;
  h += `<div class="sc-hint"><b>${x.phase === "reset" ? "道具復位・準備第二輪（30 秒）" : round === 1 ? "第一輪：戴手套，45 秒" : "第二輪：同一人，一樣戴手套，一隻手抓著椅背，只能用單手，45 秒"}</b></div>`;
  if (x.published) {
    // 公布時左欄改放卡住的原因：數字之外，看得出卡套要往哪裡改
    const g = gloveStats(T.responses, groupsMap());
    h += `<div class="sc-big">卡在哪裡？（點這個原因的組數）</div><div class="sc-legend"><span><i style="background:var(--green-2)"></i>第一輪</span><span><i style="background:var(--gold)"></i>第二輪</span></div><div class="glove-why" data-pager>${GLOVE_LABELS.map((l, i) => { const rows = gloveReasonRows(g, i);
      return `<div class="gw"><b>${i + 1}. ${esc(l)}</b>${rows.length ? rows.map(r => `<span>${esc(r.c)}<em class="r1" role="img" aria-label="第一輪 ${r.n1} 組">${r.n1}</em><em class="r2" role="img" aria-label="第二輪 ${r.n2} 組">${r.n2}</em></span>`).join("") : `<span class="muted">沒有人選原因</span>`}</div>`; }).join("")}</div>`;
  } else {
    h += `<ul class="sc-lines" data-pager="tail" style="padding:0">${GLOVE_ACTIONS.map((a, i) => `<li>${i + 1}. ${esc(a)}</li>`).join("")}</ul>`;
    if (x.phase === "reset") h += `<div class="sc-hint">${esc(GLOVE_RESET)}。讓兩輪從相同狀態開始。</div>`;
  }
  h += `</div>`;
  if (x.published) {
    const g = gloveStats(T.responses, groupsMap()); const max = Math.max(1, g.total);
    h += `<div class="stack"><div class="sc-hint">同組任一觀察員回報卡住或未完成，就計 1 組；未回報不代表順利。兩輪是同一人，第二輪會比較熟練，結果只作討論線索，不能證明單手是唯一原因。</div><div class="sc-big">哪些操作讓使用者卡住？（組數，最多 ${g.total} 組）</div><div class="sc-legend"><span><i style="background:var(--green-2)"></i>第一輪：戴手套</span><span><i style="background:var(--gold)"></i>第二輪：戴手套＋單手</span></div>
      <div class="sc-chart">${GLOVE_LABELS.map((l, i) => `<div class="col"><div class="bars2"><div class="b r1" style="height:${g.stats[1][i] / max * 100}%"><span>${g.stats[1][i]}</span></div><div class="b r2" style="height:${g.stats[2][i] / max * 100}%"><span>${g.stats[2][i]}</span></div></div><div class="cap">${esc(l)}</div></div>`).join("")}</div></div>`;
  }
  return h + `</div>`;
}
function triScreen(p, x) {
  const ev = p.evidence;
  let evh = esc(ev.text);
  if (ev.kind === "glove") { const g = gloveStats(T.responses, groupsMap()), top = gloveReasonRows(g, 0).slice(0, 3);
    const max = Math.max(1, g.total);
    evh += `<div class="sc-evbars"><div>${esc(GLOVE_LABELS[0])}・卡住的組數（共 ${g.total} 組）</div>${[1, 2].map(n => `<div class="evidence-bar"><span>第 ${n} 輪</span><span class="trk"><i style="width:${g.stats[n][0] / max * 100}%;background:${n === 1 ? "#2d6952" : "#e3ad34"}"></i></span><strong>${g.stats[n][0]} 組</strong></div>`).join("")}</div>${top.length ? `<div>卡在：${top.map(r => `${esc(r.c)}（第一輪 ${r.n1}・第二輪 ${r.n2} 組）`).join("、")}</div>` : ""}`; }
  if (ev.kind === "wall") {
    const texts = voiceTexts(T.responses).flat();
    const hits = texts.filter(t => ev.words.some(w => t.includes(w)));
    evh += `<div class="sc-evbars"><div>心聲卡共 ${texts.length} 句</div><div class="evidence-bar"><span>提到顏色、圖案、外觀</span><span class="trk"><i style="width:${hits.length / Math.max(1, texts.length) * 100}%;background:#e3ad34"></i></span><strong>${hits.length} 句</strong></div></div>${hits.slice(0, 3).map(t => `<div>「${esc(t)}」</div>`).join("")}`;
  }
  let h = `<div class="sc-quote">待判斷的句子：「${esc(p.quote)}」</div><div class="sc-evid"><b>證據　</b>${evh}</div>`;
  // 公布後要留位置給各組理由，顏色的說明改成每一欄標題上的名稱
  if (!x.published) h += `<div class="sc-colors">${Object.entries(COLORS).map(([k, c]) => `<div style="background:var(--c-${k})"><b>${c.label}（${c.name}）</b>　${esc(c.desc)}</div>`).join("")}</div>`;
  const sent = personResponses(T.responses, p.id).filter(r => r.sent && !r.hidden);
  if (!x.published) h += `<div class="sc-big">每人作答：${sent.length} / ${T.session.seats} 人已送出。選一色，寫一句理由。</div>`;
  else h += `<div class="sc-groups fill">${Object.keys(COLORS).map(k => `<div class="sc-g" style="border-top: calc(.6 * var(--u)) solid var(--c-${k})"><h3>${COLORS[k].label}（${COLORS[k].name}）・${sent.filter(r => r.sent.c === k).length} 人</h3><div class="sc-reasons" data-pager>${sent.filter(r => r.sent.c === k && (r.sent.why || "").trim()).slice(0, 12).map(r => `<span>${esc(r.sent.why)}</span>`).join("")}</div></div>`).join("")}</div>`;
  return h;
}

/* ---------- 投影：換頁轉場、新內容進場、長條伸長、放不下時自動分頁輪播 ----------
   投影只要有變化就整頁重畫，所以要記住上一次畫面上有哪些項目（scKeys）。
   換頁：整頁加 .sc-enter，內容依序進場。同一頁：只有新出現的項目加 .is-new；長條從上一次的長度長到新的長度。
   動畫都寫在 style.css。 */
const SC_ANIM = ".sc-memo, .sc-pick, .sc-qfocus, .sc-role-g, .sc-note, .sc-lines li, .sc-conclude, .sc-conclude li, .sc-answer, .sc-bar.right, .sc-bar b, .sc-vcount b, .sc-map .r:not(.hid), .sc-pair > div:not(.muted), .sc-tag, .sc-def, .sc-g, .sc-focus, .sc-body img, .sc-seats span.on, .kin-cards article, .need-story blockquote";
const PAGER = { idx: {}, timer: null, every: 7000 };
let scPage = null, scKeys = new Map();
function enterKey(el) {
  // 同一張圖換一格（迷因圖逐格揭曉）也算新的
  if (el.tagName === "IMG") return "img|" + el.getAttribute("src") + "|" + el.parentElement.className;
  // 各組的卡：內容常常在變（例如「判斷中 2/5」），只在狀態改變時才算新的
  if (el.matches(".sc-g")) { const h = el.querySelector("h3"); return "g|" + el.className + "|" + (h && h.firstChild ? h.firstChild.textContent : ""); }
  if (el.matches(".sc-focus")) { const t = el.querySelector(".sc-tag"); return "focus|" + (t ? t.textContent : ""); }
  if (el.matches(".sc-conclude")) return "conclude";
  return el.tagName + "|" + el.className + "|" + el.textContent;
}
function screenSwap(html) {
  const growSel = ".sc-bar .fill, .sc-chart .b, .evidence-row i, .sc-evbars i";
  const grow = [...app.querySelectorAll(growSel)].map(e => e.style.width || e.style.height);
  const page = T.session ? curP().id : null, entering = page !== scPage; scPage = page;
  app.innerHTML = html;
  const sc = app.querySelector(".sc");
  if (sc && entering) { sc.classList.add("sc-enter"); PAGER.idx = {}; }
  // 先算完所有項目的 key 再加 class（class 會改到 key）；同樣內容的項目用數量比對，第二張一樣的便利貼也會動
  const keys = new Map(), fresh = [];
  app.querySelectorAll(SC_ANIM).forEach(el => {
    // 放大某一組時，裡面的字會跟著那組打字一直變，不逐項動
    if (!el.matches(".sc-focus") && el.closest(".sc-focus")) return;
    const k = enterKey(el); keys.set(k, (keys.get(k) || 0) + 1);
    if (entering) return;
    const left = scKeys.get(k) || 0;
    if (left > 0) scKeys.set(k, left - 1); else fresh.push(el);
  });
  scKeys = keys;
  // 整張卡是新的時，卡裡面的小項目不再各自動一次
  fresh.forEach(el => { if (!fresh.some(o => o !== el && o.contains(el))) el.classList.add("is-new"); });
  const bars = [...app.querySelectorAll(growSel)];
  bars.forEach((e, i) => {
    const prop = e.style.height ? "height" : "width", to = e.style[prop], from = entering || grow.length !== bars.length ? "0%" : grow[i];
    if (!to || from === to) return;
    e.style.transition = "none"; e.style[prop] = from; void e.offsetWidth; e.style.transition = ""; e.style[prop] = to;
  });
  runPagers();
}
// 清單放不下時：一次只顯示放得下的幾項，每隔幾秒換下一批；data-pager="tail" 只顯示最後一批（逐行揭示用）
/* 投影第一次發現這一頁要分頁時，在頁面狀態記一次 paged，控制台才會出現翻頁按鈕。
   只寫這一次；和老師的操作撞在一起就放棄，過一會兒再試，不跳提示。 */
async function reportPaged() {
  if (T.mode !== "screen" || T.busy || !T.session || PS(curP().id).paged || Clock.now() < (PAGER.retry || 0)) return;
  PAGER.retry = Clock.now() + 5000;
  const { token, sid } = T, s = JSON.parse(JSON.stringify(st()));
  s.pages = s.pages || {}; pg(s, curP().id).paged = true;
  const r = await rpc("lesson_teacher_update", { p_token: token, p_id: sid, p_rev: T.session.rev, p_state: s });
  if (r && r.ok && canPoll(token, sid)) refresh();
}
function runPagers(flip) {
  const px = T.session && PS(curP().id).pager || {}, now = T.session ? curP().id : null, hold = !!px.hold;
  if (PAGER.page !== now) { PAGER.page = now; PAGER.move = px.move || 0; }   // 剛換到這一頁：之前翻過幾次不重算
  const delta = (px.move || 0) - PAGER.move; PAGER.move = px.move || 0;
  document.querySelectorAll(".sc [data-pager]").forEach((box, bi) => {
    const key = bi, sel = box.dataset.pagerItems;
    const items = sel ? [...box.querySelectorAll(sel)] : [...box.children].filter(c => !c.classList.contains("pg-dots"));
    let dots = box.querySelector(":scope > .pg-dots");
    items.forEach(c => { c.hidden = false; c.removeAttribute("data-pager-hidden"); c.classList.remove("pg-in"); c.style.zoom = ""; });
    // 單獨一項就比框還高（加了投影便條後的 2-6 說明卡）：分頁救不了，把那一項等比縮小到放得下。
    // 只在標了 data-pager-fit 的清單做，其他頁維持原本的排法
    const fitOne = (c, reserve) => {
      if (!("pagerFit" in box.dataset)) return;
      const r = c.getBoundingClientRect(), room = box.getBoundingClientRect().bottom - reserve - r.top;
      if (r.height <= room + 1 || room <= 0) return;
      // 縮小後每行能放的字變多，高度掉得比比例快，所以往回找放得下的最大倍率
      let lo = Math.max(.55, room / r.height), hi = 1;
      for (let k = 0; k < 5; k++) { const mid = (lo + hi) / 2; c.style.zoom = mid.toFixed(3); if (c.getBoundingClientRect().height <= room) lo = mid; else hi = mid; }
      c.style.zoom = lo.toFixed(3);
    };
    if (dots) dots.hidden = true;
    if (!items.length) { box.dataset.pages = 1; return; }
    const split = reserve => {
      const bottom = box.getBoundingClientRect().bottom - reserve, pages = []; let cur = [], start = null;
      items.forEach(c => { const r = c.getBoundingClientRect(); if (start === null) start = r.top; if (cur.length && r.bottom - start > bottom - items[0].getBoundingClientRect().top + 1) { pages.push(cur); cur = []; start = r.top; } cur.push(c); });
      if (cur.length) pages.push(cur); return pages;
    };
    let pages = split(0);
    if (pages.length > 1) { const u = parseFloat(getComputedStyle(box).fontSize) * 1.5; pages = split(u); }
    box.dataset.pages = pages.length;
    if (pages.length < 2) { if (items.length === 1) fitOne(items[0], 0); return; }
    const tail = box.dataset.pager === "tail";
    // data-pager-new：剛揭曉的項目在別批時，直接翻到那一批
    const fresh = !flip && "pagerNew" in box.dataset ? pages.findIndex(pg => pg.some(c => c.querySelector(".is-new"))) : -1;
    if (fresh >= 0) PAGER.idx[key] = fresh;
    const due = flip && !hold && !tail && PAGER.t % (+box.dataset.pagerMs || PAGER.every) < 1000;
    if (due) PAGER.idx[key] = (PAGER.idx[key] || 0) + 1;
    if (delta && !tail) PAGER.idx[key] = (PAGER.idx[key] || 0) + delta;
    const n0 = (PAGER.idx[key] || 0) % pages.length, i = tail ? pages.length - 1 : n0 < 0 ? n0 + pages.length : n0;
    if (!tail) setTimeout(reportPaged, 0);
    pages.forEach((pg, n) => pg.forEach(c => { if (n !== i) { c.hidden = true; c.setAttribute("data-pager-hidden", ""); } else if (due) c.classList.add("pg-in"); }));
    if (pages[i].length === 1) fitOne(pages[i][0], parseFloat(getComputedStyle(box).fontSize) * 1.5);
    if (!dots) { dots = document.createElement("div"); dots.className = "pg-dots"; box.appendChild(dots); }
    dots.hidden = false;
    dots.innerHTML = tail ? `<span>只顯示最新的幾行</span>` : pages.map((_, n) => `<i class="${n === i ? "on" : ""}"></i>`).join("") + `<span>${hold ? "暫停　" : ""}${i + 1} / ${pages.length}</span>`;
  });
}
if (T.mode === "screen") {
  PAGER.timer = setInterval(() => { PAGER.t = (PAGER.t || 0) + 1000; if (document.querySelector('.sc [data-pager]:not([data-pages="1"])')) runPagers(true); }, 1000);
  addEventListener("resize", () => runPagers());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => runPagers());
}

/* ---------- 事件 ---------- */
// 提詞的儲存／還原，用 x.a 分辨
async function saveNotes(x) {
  const { a, t, token, sid } = x;
  if (!T.noteEdit) return;
  if (a === "notereset" && askTwice(t)) return;
  const page = T.noteEdit.page;
  const lines = a === "notereset" ? null : T.noteEdit.lines.map(l => ({ t: l.t.trim(), c: l.c })).filter(l => l.t);
  t.disabled = true;
  const r = await rpc("lesson_teacher_set_notes", { p_token: T.token, p_page: privKey(T.session.lesson, page), p_lines: lines });
  if (!canPoll(token, sid) || !T.priv) return;
  if (r && r.ok) { T.priv.my_notes = r.notes || {}; Object.assign(T, { noteEdit: null, sheet: null, cue: 0 }); toast(a === "notereset" ? "已還原成原本內容" : "已儲存"); }
  else toast(r && r.error === "TOO_LARGE" ? "內容太長，請刪掉一些再儲存" : "沒有存成功，請再按一次");
  render(true);
}
// 便條的儲存／刪除，用 x.a 分辨
async function saveMemo(x) {
  const { a, t, token, sid } = x;
  if (!T.memoEdit) return;
  if (a === "memodel" && askTwice(t)) return;
  const page = T.memoEdit.page, text = T.memoEdit.t.trim(), del = a === "memodel" || !text, show = !del && t.dataset.v === "1";
  t.disabled = true;
  const r = await rpc("lesson_teacher_set_notes", { p_token: T.token, p_page: privKey(T.session.lesson, "memo-" + page), p_lines: del ? null : [{ t: text, c: T.memoEdit.c }] });
  if (!canPoll(token, sid) || !T.priv) return;
  if (!r || !r.ok) { toast("沒有存成功，請再按一次"); render(true); return; }
  T.priv.my_notes = r.notes || {}; T.memoEdit = null;
  // memoRev 讓投影那一台馬上重抓文字；刪掉就一併收起，「儲存並顯示」就一併顯示
  const ok = await patchState(s => { s.memoRev = Clock.now(); if (del) pg(s, page).memo = false; else if (show) pg(s, page).memo = true; });
  toast(del ? "已刪除便條" : !ok ? "便條已儲存，但投影還沒更新，請再按一次顯示" : show ? "已顯示在投影" : "已儲存");
  render(true);
}
// 重設這一頁／整堂重來／從清單移除：共用「再按一次確定」，用 x.a 分辨
async function resetOrArchive(x) {
  const { a, t, p } = x;
  // 上一下備份沒成功、按鈕還停在「再按一次確定」：這一下不再備份，直接重設
  const skipBackup = a !== "archive" && confirmOn(a, t.dataset.id) && !!T.confirm.noBackup;
  if (askTwice(t)) return;
  t.disabled = true;
  let r;
  if (a === "archive") { r = await rpc("lesson_teacher_archive", { p_token: T.token, p_id: t.dataset.id }); if (r && r.ok) CM.forget(t.dataset.id); toast(r && r.ok ? "已從清單移除" : "沒有成功"); await loadSessions(); return; }
  // 重設之前先下載一份備份。下載不了就先不重設，按鈕留在「再按一次確定」，再按一下才重設
  let saved = false;
  if (!skipBackup) {
    try { saved = backupBeforeReset(a === "resetpage" ? p.id : ""); }
    catch {
      const mine = T.confirm = { key: confirmKey(a, t.dataset.id), until: Date.now() + CONFIRM_MS, noBackup: true };
      setTimeout(() => { if (T.confirm === mine) { T.confirm = null; render(); } }, CONFIRM_MS);
      toast("沒有備份成功，還沒重設。再按一次就直接重設");
      render(true); return;
    }
  }
  const s2 = JSON.parse(JSON.stringify(T.session.state || {})); s2.pages = s2.pages || {};
  if (a === "resetpage") { const { at } = s2.pages[p.id] || {}; s2.pages[p.id] = Object.assign({ resetAt: Clock.now() }, at && { at }); /* 教過這一頁的紀錄留著，課後頁才看得到 */ if (p.id === "2-2" || p.type === "glove") s2.timer = null; }
  else { const keep = { products: s2.products, classKey: s2.classKey, geminiUrl: s2.geminiUrl, draftId: s2.draftId };   /* Gemini 連結是一學期設定一次的，重來也保留 */ Object.keys(s2).forEach(k => delete s2[k]); Object.assign(s2, keep, { page: L().pages[0].id, pages: {}, resetAt: Clock.now() }); }
  r = await rpc("lesson_teacher_reset", { p_token: T.token, p_id: T.sid, p_page: a === "resetpage" ? p.id : null, p_state: s2, p_logout: a === "resetall" });
  toast(r && r.ok ? (saved ? "已先下載一份備份。" : "") + (a === "resetpage" ? `${p.id} 已重設` : "整堂課已重設，請學生重新輸入座號") : "沒有成功，請再按一次");
  await refresh();
}
const hasAct = (table, name) => Object.prototype.hasOwnProperty.call(table, name);
/* 按鈕 data-act="名稱" 對到這裡的同名函式。x = { a, t, e, p, token, sid, settle }，都是按下當下的值。
   函式體裡才查全域名稱，不把全域函式存成參照；沒寫 await 的是刻意不等 */
const T_ACTIONS = {
  // 導覽與面板
  sessions() { location.href = location.pathname; },
  tab({ t }) { T.sheet = null; T.tab = t.dataset.v; render(true); },
  cue({ t }) { T.cue = +t.dataset.v; render(true); },
  sheet({ t }) { T.sheet = t.dataset.v; render(true); },
  dismiss() { dismissSheet(); },
  // 出缺席、分組、資料、CSV
  async mkopen() { await makeupOpen(); },
  async mkkeys() { const job = makeupIssue(); render(true); await job; },
  async mkday() { await makeupSet((m, now) => { m.until = Math.max(now, m.until || 0) + MAKEUP_DAY; }); },
  async mkend() { await makeupSet((m, now) => { m.until = now; }); },
  async mkoff() { if (await makeupSet(m => { m.review = false; })) toast("已全部關閉，QR code 打不開了"); },
  async recload() { REC.list = null; await recLoad(); },
  async recsheet() { await recExport("sheet"); },
  async recgroups({ t }) { await recExport(t.dataset.v); },
  async attend({ t }) {
    const n = +t.dataset.v;
    if (seatDevices(n).length) { T.sheet = "seat:" + n; render(true); } else await setAttendance(n, !sessionSeatNumbers(T.session).includes(n));
  },
  async setatt({ t }) { T.sheet = null; render(true); await setAttendance(+t.dataset.v, !!t.dataset.on); },
  async dev({ t }) {
    const r = await rpc("lesson_teacher_device", { p_token: T.token, p_id: T.sid, p_device: t.dataset.d, p_action: t.dataset.v });
    if (!r || !r.ok) toast("沒有成功，請再按一次");
    else if ((T.sheet || "").startsWith("seat:")) { toast({ allow: "已允許新的平板登入", logout: "平板已登出" }[t.dataset.v] || "已拒絕"); dismissSheet(); }
    await refresh();
  },
  async hide({ t, p }) { await teacherWrite(p.id, t.dataset.o, null, null, { p_hidden: t.dataset.v === "1" }); },
  async savegemini() {
    const u = (document.getElementById("gemini-url").value || "").trim();
    if (u && !geminiLink({ geminiUrl: u })) { toast("請貼 gemini.google.com 或 classroom.google.com 開頭的網址"); return; }
    try { localStorage.setItem("lesson-gemini-url", u); } catch (e) {}
    if (await patchState(s => { s.geminiUrl = u; })) toast(u ? "已儲存 Gemini 連結" : "已改回一般 Gemini");
  },
  async saveprod() {
    const pr = Object.assign({}, st().products);
    document.querySelectorAll('[data-bind="prod"]').forEach(el => { pr[el.dataset.g] = el.value.trim(); });
    if (await patchState(s => { s.products = pr; })) toast("已儲存產品");
  },
  async regroup({ token, sid }) {
    const parsed = parseRoster(document.getElementById("regroup").value, sessionSeatNumbers(T.session));
    if (parsed.error) { toast(parsed.error); return; }
    const roles = buildRoles(parsed.map, T.session.lesson);
    const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_reps: roles.reps, p_ai: roles.ai, p_groups: parsed.map });
    if (!canPoll(token, sid) || !T.session) return;
    if (r && r.ok) { toast("已更新分組"); LS.set("lesson-roster", { seats: T.session.seats, text: document.getElementById("regroup").value }); } else toast("沒有成功");
    await refresh();
  },
  async rerole({ t }) {
    if (askTwice(t)) return;
    const roles = buildRoles(groupsMap(), T.session.lesson);
    const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_reps: roles.reps, p_ai: roles.ai });
    toast(r && r.ok ? "已重新排代表" : "沒有成功"); await refresh();
  },
  async csv({ t }) { await recExport("csv", t.dataset.v); },
  // 便條與提詞
  noteedit({ p }) {
    T.sheet = "notes";
    const lines = noteLines(p.id);
    T.noteEdit = { page: p.id, lines: lines.length ? lines : [{ t: "", c: "" }] }; render(true);
  },
  notecancel() { dismissSheet(); },
  noteadd() {
    if (!T.noteEdit) return;
    T.noteEdit.lines.push({ t: "", c: "" }); render(true);
    const el = document.getElementById("note-" + (T.noteEdit.lines.length - 1)); if (el) el.focus();
  },
  notedel({ t }) { if (T.noteEdit) { T.noteEdit.lines.splice(+t.dataset.i, 1); render(true); } },
  notecolor({ t }) { if (T.noteEdit && T.noteEdit.lines[+t.dataset.i]) { T.noteEdit.lines[+t.dataset.i].c = noteColor(t.dataset.v); render(true); } },
  notesave: x => saveNotes(x),
  notereset: x => saveNotes(x),
  memoedit({ p }) { const m = memoOf(p.id); T.memoEdit = { page: p.id, t: m ? m.t : "", c: m ? m.c : "" }; render(true); const el = document.getElementById("memo-text"); if (el) el.focus(); },
  memocancel() { T.memoEdit = null; render(true); },
  memocolor({ t }) { if (T.memoEdit) { T.memoEdit.c = noteColor(t.dataset.v); render(true); } },
  memoshow({ t, p }) { patchState(s => { pg(s, p.id).memo = t.dataset.v === "1"; }); },
  memosave: x => saveMemo(x),
  memodel: x => saveMemo(x),
  // 畫板、點將、Q 牆、AI
  async tool({ t, p }) { const tool = toolOf(p); if (tool && tool.teacherClick) await tool.teacherClick(p, t, TAPI); },
  async skopen({ p, settle }) {
    if (!canSketch(p)) return;
    const f = T.skForm || {}, now = Clock.now();
    if (await settle(patchState(s => { SKWALL.live.adhocOpen(s, { title: f.title, prompt: f.prompt, now }); }))) { T.skForm = null; toast("畫板開了，學生的平板會換成畫板"); }
  },
  async skshow({ t, p, settle }) { const id = t.dataset.v; if (canSketch(p)) await settle(patchState(s => { SKWALL.live.adhocShow(s, id); })); },
  async skend({ p, settle }) { if (p.adhoc && await settle(patchState(s => { SKWALL.live.adhocClose(s); }))) window.scrollTo(0, 0); },
  async skdrive({ t }) { if (sketchOn()) await SKWALL.drive.click(t, TAPI); },
  pick({ t }) { doPick(t); },
  pickhelp() { patchState(s => { if (s.pick) s.pick.help = true; if (!(s.timer && s.timer.end > Clock.now())) s.timer = { end: Clock.now() + 30000, total: 30 }; }); },
  pickclear() { patchState(s => { s.pick = null; }); },
  qfocus({ t, p }) { patchState(s => { const x = pg(s, p.id); x.focusQ = x.focusQ === t.dataset.v ? null : t.dataset.v; }); },
  qdone({ t, p }) { patchState(s => { const x = pg(s, p.id), d = (x.done || []).filter(v => v !== t.dataset.v); if (d.length === (x.done || []).length) d.push(t.dataset.v); x.done = d; }); },
  hold({ t }) { const g = +t.dataset.g; act.hold(g, st().hold && st().hold[g] ? null : "2-8"); },
  async backup({ t }) {
    const g = +t.dataset.g; const prod = T.backupProduct[g] || productOf(g) || PRODUCTS[0];
    const list = ((privGet(T.priv, T.session.lesson, "2-8") || {}).backup || {})[prod]; if (!list) { toast("找不到這個產品的備用回答"); return; }
    const lines = list.map(x => x[0]);
    if (await teacherWrite("2-8", "g" + g, "ai", { raw: lines.join("\n"), lines, handed: false, backup: prod })) toast(`已把「${prod}」的備用回答貼到第 ${g} 組`);
  },
  async aireopen({ t }) {
    const g = +t.dataset.g; const r = groupResponse(T.responses, "2-8", g); const ai = Object.assign({}, (r && r.data && r.data.ai) || {}, { handed: false });
    if (await teacherWrite("2-8", "g" + g, "ai", ai)) toast(`第 ${g} 組的 AI 回答區已重新開放`);
  },
  // 離開提醒
  focusfree({ e, p }) { const id = p.id; e.preventDefault(); patchState(s => { s.focus = s.focus || {}; s.focus.free = s.focus.free || {}; if (s.focus.free[id]) delete s.focus.free[id]; else s.focus.free[id] = true; }); },
  focusshow({ t }) { patchState(s => { s.focus = s.focus || {}; s.focus.show = t.dataset.v; }); },
  focusoff({ t }) { patchState(s => { s.focus = s.focus || {}; s.focus.off = t.dataset.v === "1"; }); },
  focuslog() { FocusTeacher.loadLog(); },
  focuscsv() { FocusTeacher.csv(); },
  // 帳號與課堂清單
  async login() {
    const r = await rpc("lesson_teacher_login", { p_pin: T.pin, p_label: deviceLabel(), p_shared: !!T.sharedPc, p_device: TEACHER_DEVICE });
    if (r && r.ok) {
      T.pin = ""; T.token = r.token; TeacherToken.set(r.token, T.sharedPc); T.msg = "";
      T.weakPin = !!r.weak; LS.set("lesson-weak-pin", T.weakPin); boot();
    } else {
      const min = r && r.until ? Math.max(1, Math.ceil((Date.parse(r.until) - Clock.now()) / 60000)) : 5;
      T.msg = !r || r.error !== "LOCKED" ? "PIN 不對。"
        : r.scope === "all" ? `有人一直打錯 PIN，登入暫停約 ${min} 分鐘。登入過的裝置（例如你的手機）不受影響。`
        : `這台錯太多次，請約 ${min} 分鐘後再試。`;
      render(true);
    }
  },
  logout() { logout(); },
  newform() { CM.open(); },
  cancelform() { T.form = null; render(true); },
  flesson({ t }) { T.form.lesson = +t.dataset.v; if (T.form.id) T.form.from = CM.defaultFrom(T.form); render(true); },
  async create() { if (T.form) await CM.create(T.form); },
  classqr() {
    if (!st().classKey) { toast("這堂舊課沒有固定班級代號。請回班級清單建立班級後產生桌卡。"); return; }
    QRDesk.open({label:T.session.class_label,class_key:st().classKey,groups:st().baseGroups || groupsMap()});
  },
  async setpin() {
    const v = document.getElementById("newpin").value;
    const r = await rpc("lesson_teacher_set_pin", { p_token: T.token, p_new: v, p_device: TEACHER_DEVICE });
    toast(r && r.ok ? (r.revoked ? `已更改 PIN，其他 ${r.revoked} 台裝置已登出` : "已更改 PIN")
      : r && r.error === "SHORT" ? "PIN 至少 8 碼"
      : r && r.error === "WEAK" ? "太好猜了（同一個數字或連號），請換一組"
      : "沒有成功");
    if (r && r.ok) { T.weakPin = false; LS.set("lesson-weak-pin", false); await loadTokens(true); render(true); }
  },
  async tokrevoke({ t }) {
    const id = t.dataset.id || null, me = !!t.dataset.me;
    const r = await rpc("lesson_teacher_tokens_revoke", { p_token: T.token, p_id: id });
    if (!r || !r.ok) { toast("沒有成功，請再按一次"); return; }
    if (me) { logout(); return; }
    toast(id ? "已登出那台裝置" : `已登出其他 ${r.count} 台裝置`);
    await loadTokens(true);
  },
  // 上課流程
  async nextperiod({ t }) { await startNextPeriod(T.sid, t.dataset.v === "plain"); },
  async nextfrom({ t }) {
    if (askTwice(t)) return;
    await startNextPeriod(t.dataset.id);
  },
  async go({ t, p, settle }) {
    if (p.adhoc && t.dataset.v === st().page) { T.sheet = null; await settle(patchState(s => { SKWALL.live.adhocClose(s); })); } // 從目錄點原本那一頁＝結束臨時畫板
    else if (!t.dataset.v || t.dataset.v === p.id) dismissSheet();
    else if (answerable(p) && PS(p.id).open && !p.linger) { T.jumpTo = t.dataset.v; T.sheet = "jump"; render(true); }
    else await settle(act.go(t.dataset.v));
  },
  async endgo({ t, p, settle }) {
    const dest = t.dataset.v;
    if (T.jumpTo !== dest || !PS(p.id).open) { dismissSheet(); return; }
    await settle(act.go(dest, p.id));
  },
  async golate({ t, p, settle }) {
    const dest = t.dataset.v, x = PS(p.id);
    if (T.jumpTo !== dest || !x.open || !makeupOn("late") || !lateAllowed(p, x)) { dismissSheet(); return; }
    await settle(act.goLate(dest, p.id));
  },
  async lateend({ t }) {
    const id = t.dataset.id;
    if (!lateList().some(q => q.id === id)) { render(true); return; } // 別台控制台剛收掉，或已經翻回那一頁
    if (askTwice(t)) return;
    if (await act.end(id)) toast(`${id} 已收件`);
  },
  classstart({ t }) { act.classStart(t.dataset.v === "1"); },
  livehere() { liveSync("force"); },
  async reopenclass({ t }) {
    t.disabled = true;
    const r = await rpc("lesson_teacher_close", { p_token: T.token, p_id: T.sid, p_active: true });
    if (r && r.ok) {
      toast("這堂課已恢復"); await refresh(); liveSync("force");
      // 按錯重來：接著上的那一堂已經從清單移除，上一節留的記號就拿掉，「接著上」才會再出現
      if (st().nextSession && await CM.nextAlive(st()) === null) await patchState(s => { delete s.nextSession; });
    }
    else { t.disabled = false; toast(r && r.error === "CODE_IN_USE" ? "這個課堂代碼已經被另一堂課使用，請開新的一堂" : "沒有成功，請再按一次"); }
  },
  async open({ p, settle }) { await settle(act.open(p.id)); },
  async end(x) { // 還有人沒交就先列出座號，問一次
    const { p } = x;
    if (PS(p.id).open && nbProgress(p, PS(p.id)).missing.length) { T.sheet = "end"; render(true); return; }
    await T_ACTIONS.confirmend(x); // 沒有要問的就直接結束
  },
  async confirmend({ p, settle }) {
    if (!PS(p.id).open) { dismissSheet(); return; }
    if (await settle(act.end(p.id))) { dismissSheet(); window.scrollTo(0, 0); }
  },
  async reopen({ p, settle }) { await settle(act.reopen(p.id)); },
  async publish({ p, settle }) { await settle(act.publish(p.id)); },
  step({ t, p }) { act.step(p.id, +t.dataset.v); },
  pager({ t, p }) { act.pager(p.id, t.dataset.v); },
  panel({ t, p }) { patchState(s => { pg(s, p.id).panel = Number(t.dataset.v); }); },
  reveal2({ p }) { patchState(s => { pg(s, p.id).reveal2 = !pg(s, p.id).reveal2; }); },
  async timer({ t }) { if (await act.timer(+t.dataset.v)) dismissSheet(); },
  async extend({ t }) { if (await act.extend(+t.dataset.v)) dismissSheet(); },
  glove({ t }) { act.glove(t.dataset.v); },
  seg({ t }) { act.seg(+t.dataset.v); },
  focus({ t, p }) { act.focus(p.id, +t.dataset.v); },
  resetpage: x => resetOrArchive(x),
  resetall: x => resetOrArchive(x),
  archive: x => resetOrArchive(x),
  async close({ t }) {
    if (askTwice(t)) return;
    const r = await rpc("lesson_teacher_close", { p_token: T.token, p_id: T.sid, p_active: false });
    if (r && r.ok && T.session) { T.session.active = false; render(true); } // 計時和離開提醒馬上停，不等下一次輪詢
    toast(r && r.ok ? "這堂課已結束" : "沒有成功");
  }
};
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

/* 心聲牆：每組一區（組別、產品、張數＋該組的卡），放不下時一次顯示一兩組、自動輪播 */
function voiceWall(v, G) {
  const gm = groupsMap(), inG = (r, g) => String(gm[r.owner.slice(1)]) === String(g);
  const secs = G.map(g => ({ g, cards: v.filter(r => inG(r, g)) }));
  const rest = v.filter(r => !G.some(g => inG(r, g)));
  if (rest.length) secs.push({ g: null, cards: rest });
  const card = r => `<div class="sc-note v">${(r.sent.a || []).map(t => `<div>${esc(t)}</div>`).join("")}</div>`;
  return `<div class="vg-gwall" data-pager data-pager-fit data-pager-ms="10000">${secs.map(c => {
    const prod = c.g === null ? "" : productOf(c.g) || (c.cards[0] && c.cards[0].sent.product) || "";
    return `<section class="vg-gsec"><h4><b>${c.g === null ? "未分組" : `第 ${c.g} 組`}</b>${prod ? `<span>${esc(prod)}</span>` : ""}<em>已交 ${c.cards.length} 張</em></h4><div class="vg-gcards">${c.cards.slice().reverse().map(card).join("") || `<p class="muted">還沒有人送出</p>`}</div></section>`;
  }).join("")}</div>`;
}
function evidenceChart() {
  const x = PS("2-2");
  if (!gloveCanPublish(x) && !x.published) return `<div class="sc-hint">手套挑戰第二輪尚未結束：請先完成操作及觀察紀錄，再回來看統計。</div>`;
  const g = gloveStats(T.responses, groupsMap());
  if (!personResponses(T.responses, "2-2").some(r => r.sent && (r.sent.r1 || r.sent.r2))) return `<div class="sc-hint">尚未收到手套挑戰的觀察紀錄，暫無統計圖。請先送出兩輪紀錄。</div>`;
  return `<section class="evidence-chart"><h3>本班手套挑戰｜卡住的組數（全班 ${g.total} 組）</h3><p>第一輪：戴手套　／　第二輪：戴手套＋單手</p>${GLOVE_LABELS.map((l, i) => { const why = gloveReasonRows(g, i); return `<div class="evidence-row"><b>${esc(l)}</b>${[1,2].map(n => `<div class="evidence-bar"><span>第 ${n} 輪</span><span class="trk"><i style="width:${g.stats[n][i] / Math.max(1,g.total) * 100}%;background:${n === 1 ? "#2d6952" : "#e3ad34"}"></i></span><strong>${g.stats[n][i]} 組</strong></div>`).join("")}${why.length ? `<p>卡在：${why.slice(0, 2).map(r => `${esc(r.c)}（第一輪 ${r.n1}・第二輪 ${r.n2} 組）`).join("、")}</p>` : ""}</div>`; }).join("")}<p>同組任一人回報卡住或未完成就計 1 組；未回報不等於順利。原因是組員點選的，還要配合觀察或詢問確認。</p></section>`;
}
