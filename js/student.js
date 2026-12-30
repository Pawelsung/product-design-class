/* 學生裝置 */
const qs = new URLSearchParams(location.search);
/* 課後頁（index.html#p=鑰匙，js/pass.js）：學生自己翻頁、補寫。平常上課是 null，下面有 AFTER 的地方都不會走到。
   課後頁不讀也不寫 lesson-code、lesson-class：同一台平板之後照常上課，不能被這個連結改掉。 */
const AFTER = typeof PASS !== "undefined" && PASS || null;
let CODE = AFTER ? "pass" : (qs.get("c") || "").replace(/\D/g, "");
let KEY = AFTER ? "" : (qs.get("k") || "").trim();
if (!AFTER) {
  if (KEY) LS.set("lesson-class", KEY); else KEY = qs.get("c") ? "" : LS.get("lesson-class", "");
  if (!CODE && !KEY) CODE = (LS.get("lesson-code", "") || "").replace(/\D/g, "");
}
let DEVICE = LS.get("lesson-device", null);
if (!DEVICE) { DEVICE = uid(); LS.set("lesson-device", DEVICE); }

const S = {
  phase: CODE || KEY ? "loading" : "code",
  msg: "", seatInput: "", codeInput: "",
  seat: null, group: null, session: null, mine: [], grp: [], voices: [],
  local: {}, status: {}, linger: null, net: true, lastPage: null, flip: {}
};
const app = document.getElementById("app");

/* 換人後即使又登入同一座號，也不能接受前一次登入尚未完成的回應。 */
let generation = 0, pollFlight = null, findSeq = 0;
let pollFailures = 0, findFailures = 0;
let pollTimer = null, findTimer = null, lastFind = 0;
/* 這台在這堂課登入上線過（四碼會重用，所以連課堂編號一起記）。課堂結束時用來分辨「下課了」和「代碼打錯」。 */
let joined = null;
let notActive = 0; // 登入過之後，連續幾次被伺服器回「這台沒在這堂課」（沒附課堂資料）
const pageHints = CLASSROOM_SYNC.stream && !window.DEMO && !AFTER && typeof createPageHints === "function"
  ? createPageHints(CLASSROOM_SYNC.stream, poll, () => S.session?.rev ?? -1, applyPageChange) : null;
function clearStudent() {
  pageHints?.stop();
  generation++; pollFlight = null; findSeq++;
  leanCache = null; recovered.clear(); bases.clear();
  clearTimeout(pollTimer);
  clearTimeout(findTimer);
  for (const job of pendingSaves.values()) cancelSave(job);
  for (const key of [...unsynced.keys()]) dropUnsynced(key);
  tried.clear();
  clearToolLocal(); // 工具頁只存在這台的進度、錄音
  Object.assign(S, {
    seat: null, seatInput: "", group: null, session: null, mine: [], grp: [], voices: [],
    local: {}, status: {}, linger: null, flip: {}, lastPage: null, lastRenderedPage: null, sortRequest: null, msg: ""
  });
  composing = pendingRender = false;
  lastHTML = ""; // 即使新舊畫面 HTML 相同，也要替換仍帶有輸入值的欄位。
}
function switchClass(code, message = "", ended = null) {
  if (AFTER) return; // 課後頁沒有課堂代碼可以換
  clearStudent();
  pollFailures = 0;
  S.net = true;
  if (joined && joined.code !== code) { joined = null; notActive = 0; }
  S.ended = ended; // 只有剛下課那一次才有，換代碼或重新連線就清掉
  CODE = code;
  if (CODE) LS.set("lesson-code", CODE); else LS.del("lesson-code");
  S.phase = CODE ? "loading" : KEY ? "waitclass" : "code";
  S.msg = message;
  render(true);
}

/* ---------- 固定的班級 QR code：找這個班目前正在上的課 ---------- */
async function findClass() {
  if (AFTER) return;
  clearTimeout(findTimer);
  const seq = ++findSeq;
  lastFind = Date.now();
  const r = await rpc("lesson_find", { p_key: KEY });
  if (seq !== findSeq) return;
  if (!r?.ok) {
    if (!CODE) { S.net = false; renderLive(); }
    findTimer = setTimeout(findClass, retryDelay(++findFailures));
    return;
  }
  findFailures = 0; S.net = true;
  if (r.code) {
    if (r.code !== CODE || S.phase === "loading") { switchClass(r.code); poll(); }
    return;
  }
  if (CODE || S.phase !== "waitclass") switchClass(""); else renderLive(); // 已經在等開課就不重畫
  findTimer = setTimeout(findClass, 3000);
}

/* ---------- 輪詢 ---------- */
// 同一登入只查一次。查詢途中送出或回到前景時，共用一次補查，
// 讓 await poll() 的送出者等到送出後才開始的查詢完成。
function poll() {
  if (pollFlight) {
    const current = pollFlight;
    if (!current.next) current.next = current.done.then(() => {
      if (current.login === generation) return poll();
    });
    return current.next;
  }
  const flight = { login: generation, saved: new Map() };
  pollFlight = flight;
  flight.done = readStudent(flight).finally(() => {
    if (pollFlight === flight) pollFlight = null;
  });
  return flight.done;
}

/* 「沒變就不傳」：把上次的指紋帶給伺服器，內容一樣就只回時間。開關在 CLASSROOM_SYNC.lean，預設關。
   伺服器還沒裝新函式、或回覆不合規格時，退回原本的查法，一分鐘後再試。 */
let leanCache = null, leanRetryAt = 0;
function leanReusable(cache) {
  return !!cache && cache.code === CODE && cache.gen === generation && S.phase === "active" && S.net &&
    cache.session === S.session && cache.mine === S.mine && cache.grp === S.grp && Date.now() - cache.at < 60000;
}
async function studentSnapshot() {
  const args = { p_code: CODE, p_device: DEVICE };
  if (!CLASSROOM_SYNC.lean || window.DEMO || Date.now() < leanRetryAt) { leanCache = null; return rpc("lesson_poll", args); }
  const cache = leanCache, reuse = leanReusable(cache);
  const r = await rpc("lesson_poll_v2", { ...args, p_etag: reuse ? cache.tag : null });
  if (!r || r.ok === false || r.error) {
    // 連不上、課堂結束、被登出：照原本的流程處理。只有伺服器不認得新函式才退回舊的。
    if (r?.error === "SERVER") { leanRetryAt = Date.now() + 60000; leanCache = null; return rpc("lesson_poll", args); }
    return r;
  }
  if (r.lean !== true) return r; // 這堂課沒開，回的是完整內容
  if (r.unchanged === true) {
    if (reuse && r.etag === cache.tag && r.session === undefined) {
      if (leanCache === cache && leanReusable(cache)) return { ...r, same: true };
      // 查詢途中這台自己換了頁或存了檔：回覆沒有錯，只是不能沿用，這一次改抓完整的，不必停用一分鐘
      leanCache = null;
      return rpc("lesson_poll", args);
    }
  } else if (/^[a-f0-9]{64}$/.test(r.etag || "") && r.session) {
    r.leanTag = r.etag;
    return r;
  }
  leanRetryAt = Date.now() + 60000; leanCache = null;
  return rpc("lesson_poll", args);
}
/* 下一次輪詢隔多久。背景 5 秒；idleMs 有設定時，停在沒開放作答、沒有倒數、沒有東西要存的頁可以慢一點。 */
function pollDelay() {
  if (AFTER && !pendingSaves.size && !unsynced.size) return 30000; // 課後頁沒有老師在換頁，只要偶爾看一下截止時間
  if (document.hidden) return 5000;
  const slow = CLASSROOM_SYNC.idleMs;
  if (!(slow > 1500) || S.phase !== "active" || pendingSaves.size || unsynced.size || S.linger) return 1500;
  const st = S.session?.state, p = curPage();
  if (!st || !p || isOpen(p) || (st.timer && st.timer.end) || adhocPage()) return 1500;
  return slow;
}
function endedClass() {
  return !KEY && joined && joined.code === CODE ? { lesson: joined.lesson, label: joined.label } : null;
}
async function readStudent(flight) {
  clearTimeout(pollTimer);
  if (!CODE) return;
  const login = generation;
  const r = await studentSnapshot();
  if (login !== generation) return;
  if (r?.same) {
    // 和上次一模一樣：只對時、補送草稿、排下一次，不重讀也不重畫
    const back = !S.net;
    S.net = true; pollFailures = 0; notActive = 0;
    Clock.sync(r.now, Date.now());
    if (leanCache) leanCache.at = Date.now();
    renderLive();
    if (S.phase === "active" && !document.hidden) pageHints?.open(CODE, DEVICE, pageBinding());
    if (back) resendDrafts(true);
    schedule(pollDelay());
    if (KEY && Date.now() - lastFind > 20000) findClass();
    return;
  }
  leanCache = null;
  // 課後頁：連結失效、還沒開放這些再試也一樣，改成說明畫面、不再查詢。已經打開之後的伺服器錯誤多半是暫時的，照斷線處理。
  if (AFTER && r?.ok === false && r.error !== "NETWORK" && !(r.error === "SERVER" && S.phase === "active")) { afterFail(r.error); return; }
  // 撤銷優先於網路恢復，回應即使缺少課堂資料也要立即清空前一人的畫面。
  if ((r?.status === "revoked" || r?.error === "NOT_ACTIVE") && !r.session) {
    // 被老師登出時，下一次查詢就會回到選座號。連續三次都還是 NOT_ACTIVE，才當成這堂課已經結束。
    const ended = r.error === "NOT_ACTIVE" && ++notActive >= 3 ? endedClass() : null;
    if (ended) { switchClass("", "", ended); return; }
    switchClass(CODE);
    schedule(1500);
    return;
  }
  notActive = 0;
  const receivedAt = Date.now();
  let loaded = true;
  if (r?.status === "active" && r.ok !== false && r.session?.state && r.seat && r.group &&
      typeof CourseLoader !== "undefined" && !CourseLoader.ready(r.session.lesson)) {
    loaded = await CourseLoader.ensure(r.session.lesson);
    if (login !== generation) return;
    if (!loaded && !pollFailures) toast("教材載入失敗，正在重試，若持續失敗請重新整理。");
  }
  // 暫時性的空白回應或非 JSON 回應不能清掉目前的登入與草稿。
  if (!loaded || !r || r.ok === false || !r.session ||
      (r.status === "active" && (!LESSONS[r.session.lesson] || !r.session.state || !r.seat || !r.group))) {
    if (r && r.error === "NO_SESSION") {
      // 這台剛剛還在這堂課上線：是老師結束課堂，不是代碼打錯。掃班級 QR 的照舊回去等開課。
      const ended = endedClass();
      switchClass("", KEY || ended ? "" : "找不到課堂代碼 " + CODE + "，請確認投影上的代碼。", ended);
      if (KEY) findClass();
      return;
    }
    S.net = false; renderLive(); schedule(retryDelay(++pollFailures)); return;
  }
  const back = !S.net; // 剛從斷線恢復：存檔失敗的草稿趁現在補送
  S.net = true;
  pollFailures = 0;
  // 四碼會重用。只比較同一堂課的版本，等版仍須讀取作答與權限。
  const id = sessionId(r.session);
  if (S.phase === "active" && r.status === "active" && S.seat === r.seat &&
      id && id === sessionId(S.session) && Number.isSafeInteger(r.session.rev) &&
      Number.isSafeInteger(S.session.rev) && r.session.rev < S.session.rev) {
    renderLive();
    if (back) resendDrafts(true);
    schedule(pollDelay());
    if (KEY && Date.now() - lastFind > 20000) findClass();
    return;
  }
  Clock.sync(r.now, receivedAt);
  const prevPhase = S.phase;
  const nextPhase = r.status === "active" || r.status === "pending" ? r.status : "seat";
  if (joined && (joined.code !== CODE || joined.id !== id)) joined = null;
  if (nextPhase === "active") joined = { code: CODE, id, lesson: r.session.lesson, label: r.session.label };
  const changed = prevPhase !== nextPhase || sessionKey(S.session) !== sessionKey(r.session)
    || (nextPhase !== "seat" && S.seat !== r.seat) || (nextPhase === "active" && S.group !== r.group);
  const oldPage = prevPhase === "active" ? curPage() : null;
  const oldKey = oldPage && dkey(oldPage);
  const oldAccess = oldPage && editAccess(oldPage);
  if (changed) clearStudent();
  S.phase = nextPhase;
  S.session = r.session;
  preloadLessonImages(r.session.lesson);
  if (nextPhase !== "seat") S.seat = r.seat;
  if (nextPhase === "active") {
    S.group = r.group;
    S.mine = r.mine || []; S.grp = r.grp || []; S.voices = r.voices || [];
    // 讀取出發後才確認的答案可能不在這次快照。只保留同一身分、同一重設版本
    // 的那一列，換頁與其他資料仍照常更新。下一次補查以伺服器為準。
    if (!changed && flight) {
      for (const [key, { p, part, row }] of flight.saved) {
        if (key !== dkey(p, part)) continue;
        const list = p.scope === "g" ? S.grp : S.mine;
        const i = list.findIndex(item => item.page === p.id);
        if (i < 0) list.push(row); else list[i] = row;
      }
    }
  } else if (r.status === "revoked" && (prevPhase === "active" || prevPhase === "pending")) {
    S.msg = "這台裝置已經被登出，請重新輸入座號。";
  }
  for (const job of pendingSaves.values()) {
    if (job.key !== dkey(job.p, job.part)) { cancelSave(job); continue; }
    if (isEditor(job.p, job.part)) continue;
    // 老師收票時，已經按下送出的那一筆等伺服器回覆，學生才看得到有沒有送成功。只取消還沒送的草稿。
    clearTimeout(job.timer); job.timer = null;
    if (!job.sending) cancelSave(job);
  }
  // 老師收票、換代表或重設後，存檔失敗的草稿不再補送
  for (const [key, u] of [...unsynced]) {
    if (S.phase === "active" && key === dkey(u.p, u.part) && isEditor(u.p, u.part)) continue;
    dropUnsynced(key);
    if (S.status[key] === "local") delete S.status[key];
  }
  const newer = adoptNewer();
  if (S.linger && !pstate(S.session.state, S.linger).open) {
    // 補到一半老師收件：畫面會馬上回到老師現在的頁，沒交出去的要講一聲。正在送的等伺服器回覆（save()）
    const lp = makeupOn("late") && S.phase === "active" ? pageOf(S.linger) : null;
    if (lp && (!lateDone(lp, server(lp)) || lateUnsent(lp)) && ![...pendingSaves.values()].some(job => job.p.id === lp.id && job.sending)) lateMissed(lp);
    S.linger = null;
  }
  // 老師又翻回正在補交的那一頁：就是跟著老師，不用再「回到老師現在的頁面」
  if (S.linger && makeupOn("late") && S.linger === ((r.session.state.hold && r.session.state.hold[S.group]) || r.session.state.page)) S.linger = null;
  const pg = S.phase === "active" ? effPageId() : null;
  const force = changed || newer || pg !== S.lastPage ||
    (oldPage && (oldKey !== dkey(oldPage) || oldAccess !== editAccess(oldPage)));
  S.lastPage = pg;
  if (AFTER && pg) afterSeen.add(pg);
  if (force) lastHTML = "";
  render(force);
  // 先顯示座號，再利用選座位的時間下載這堂課。取得授權時會重用同一份請求。
  if (changed && nextPhase === "seat" && typeof CourseLoader !== "undefined" && !CourseLoader.ready(r.session.lesson)) {
    void CourseLoader.ensure(r.session.lesson);
  }
  // 登入上課後在背景把畫板程式載好，老師臨時開畫板時不用等；沒載到的話之後每次輪詢再試。
  if (nextPhase === "active" && !AFTER) warmSketch();
  FocusStudent.sync();
  if (S.phase === "active" && !document.hidden) pageHints?.open(CODE, DEVICE, pageBinding());
  if (back) resendDrafts(true);
  syncRecovered();
  // 這次的內容有被本機補列過（存檔回覆比輪詢先到）：手上的不等於伺服器那一份，不能記指紋，下一次抓完整的
  if (r.leanTag && S.phase === "active" && !(flight && flight.saved.size)) leanCache = { code: CODE, gen: generation, tag: r.leanTag, session: S.session, mine: S.mine, grp: S.grp, at: Date.now() };
  schedule(pollDelay());
  if (KEY && Date.now() - lastFind > 20000) findClass();
}
function pageBinding() {
  const draftId = S.session?.state?.draftId;
  if (!CLASSROOM_SYNC.direct || typeof draftId !== "string" || !draftId) return;
  return { draftId, seat: S.seat, group: S.group, lesson: S.session.lesson };
}

// 只變更顯示頁和版號，保留正常輪詢的時程與所有作答。漏版或複合操作改抓完整快照。
function applyPageChange({ rev, from, page }, binding) {
  const active = pageBinding();
  if (!active || !binding || S.phase !== "active" || !S.net || document.hidden ||
      active.draftId !== binding.draftId || active.seat !== binding.seat ||
      active.group !== binding.group || active.lesson !== binding.lesson) return false;
  const { state } = S.session;
  if (!Number.isSafeInteger(S.session.rev) || rev !== S.session.rev + 1 ||
      typeof page !== "string" || page === from || state.page !== from ||
      S.lastPage !== from || S.linger || state.hold?.[S.group] ||
      pendingSaves.size || S.sortRequest?.busy || composing || isTyping()) return false;
  // 首批限一般講解與關閉中的便利貼牆。外掛、分組、已公布的結果另行驗證。
  const target = pageById(active.lesson, page);
  const dest = pstate(state, page);
  if (!target || !["info", "reveal", "wall"].includes(target.type) ||
      target.scope === "g" || dest.open || dest.published) return false;
  leanCache = null;
  S.session.rev = rev;
  state.page = S.lastPage = page;
  lastHTML = "";
  render(true);
  FocusStudent.sync();
  return true;
}

function schedule(ms) { clearTimeout(pollTimer); pollTimer = setTimeout(poll, ms); }
function reconnect() {
  if (S.phase === "passfail") return; // 課後頁打不開：等學生自己按「再試一次」
  if (CODE) poll();
  else if (KEY) findClass();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) reconnect(); else pageHints?.stop(); });
// 網路一恢復就馬上重抓，不必等退避時間
window.addEventListener("online", () => { pollFailures = findFailures = 0; reconnect(); resendDrafts(true); });

/* ---------- 目前頁面與身分 ---------- */
function lessonNo() { return S.session && S.session.lesson; }
/* 產品設計課（js/content.js 那四節）的圖先抓好，翻頁不用等。其他課用不到這些圖，就不抓。 */
let imagesPreloaded = false;
function preloadLessonImages(lesson) {
  if (imagesPreloaded || !LESSON_LIST.includes(+lesson)) return;
  imagesPreloaded = true;
  Object.values(IMAGES).forEach(src => { const i = new Image(); i.src = src; });
}
/* 老師臨時開的畫板（state.sketch = "sk-數字"）：開著的時候全班改看這一頁，關掉就回到原本那一頁。
   原本那一頁的作答、草稿都用自己的頁面代號存著，不會被動到。 */
let adhocCache = null;
/* 畫板程式（js/sketch.js 等）學生頁登入後才在背景載。還沒載好時不擋輪詢、不擋進課：
   老師臨時開的畫板先不換過去（留在原本那一頁），課程裡的畫板題先顯示「畫板載入中」，載好自己換上。 */
function sketchLoaded() { return typeof CourseLoader === "undefined" || CourseLoader.sketchReady(); }
/* 學生現在看的這一頁用不用得到畫板：老師臨時開了畫板，或目前這一頁就是畫板題 */
function needsSketch(session, group) {
  const st = session && session.state, L = session && LESSONS[session.lesson];
  if (!st) return false;
  if (typeof st.sketch === "string" && /^sk-\d+$/.test(st.sketch)) return true;
  const id = S.linger || (st.hold && st.hold[group]) || st.page;
  const p = L && ((L.pages || []).find(x => x.id === id) || (L.pages || [])[0]);
  return !!(p && p.type === "sketch");
}
let sketchWarming = false, sketchRetryAt = 0, sketchWarned = false;
function warmSketch() {
  if (sketchLoaded() || sketchWarming || Date.now() < sketchRetryAt) return;
  sketchWarming = true;
  CourseLoader.ensureSketch().then(ok => {
    sketchWarming = false;
    const wanted = S.phase === "active" && needsSketch(S.session, S.group);
    if (!ok) {
      sketchRetryAt = Date.now() + 3000;
      // 用得到才提示，而且只提示一次；沒用到的學生不必知道背景在重試
      if (wanted && !sketchWarned) { sketchWarned = true; toast("畫板載入失敗，正在重試，若持續失敗請重新整理。"); }
      return;
    }
    sketchWarned = false;
    if (wanted) { S.lastPage = effPageId(); lastHTML = ""; render(true); }
  });
}
function sketchWaitView() {
  return `<section class="card stack"><p class="small muted">畫板載入中，請稍候。</p></section>`;
}
function adhocPage() {
  const st = S.session && S.session.state, id = st && st.sketch;
  if (typeof id !== "string" || !/^sk-\d+$/.test(id) || !sketchLoaded() || !toolOf({ type: "sketch" })) return null;
  const x = pstate(st, id), title = x.title || "手寫畫板", prompt = x.prompt || "";
  if (!adhocCache || adhocCache.id !== id || adhocCache.title !== title || adhocCache.prompt !== prompt) adhocCache = { id, type: "sketch", adhoc: true, time: "臨時活動", title, prompt };
  return adhocCache;
}
function pageOf(id) { const a = adhocPage(); return a && a.id === id ? a : pageById(lessonNo(), id); }
function effPageId() {
  const st = S.session.state || {}, a = adhocPage();
  if (a) return a.id;
  if (S.linger) return S.linger;
  return (st.hold && st.hold[S.group]) || st.page || LESSONS[lessonNo()].pages[0].id;
}
function curPage() { return adhocPage() || pageById(lessonNo(), effPageId()) || LESSONS[lessonNo()].pages[0]; }
function ps(p) { return pstate(S.session?.state, p.id); } // 登出後工具的計時器可能還會再跑一次
function repSeat(slot) { return S.session.reps && S.session.reps[slot] && S.session.reps[slot][S.group]; }
function aiSeat() { return S.session.ai_ops && S.session.ai_ops[S.group]; }
function iAmRep(slot) { return repSeat(slot) === S.seat; }
function iAmAI() { return aiSeat() === S.seat; }
function product() { const pr = S.session.state && S.session.state.products; const saved = (S.grp.find(r => r.page === "1-8") || {}); return (pr && pr[S.group]) || pickedProduct(S.grp, S.group) || productText((saved.sent || saved.data || {}).product) || ""; }
function server(p) { const list = p.scope === "g" ? S.grp : S.mine; return list.find(r => r.page === p.id); }
function isOpen(p) { return !!ps(p).open; }
function mySeats() { return (groupSeats(S.session.groups || {})[S.group] || []); }
function curSlot() { const p = curPage(); return p.scope === "g" ? (p.type === "cards" && ps(p).seg === 2 ? p.slot2 : p.slot) : null; }
function myRoleMap() { return sessionGroupRoles(S.session, S.group, curSlot()); }
function myRoles() { return myRoleMap()[S.seat] || []; }

/* 四碼可能重複使用。舊課堂若缺少唯一 ID，就只在本次登入暫存。 */
function sessionId(s) { return s?.id || s?.state?.draftId; }
function sessionKey(s) {
  return JSON.stringify([CODE, sessionId(s), s?.lesson, s?.state?.classKey, s?.state?.resetAt || 0]);
}
function dkey(p, part) {
  return JSON.stringify([sessionKey(S.session), S.seat, S.group, p.id, part || null, ps(p).resetAt || 0]);
}
/* 本地草稿：編輯者用本地值，其他組員一律看伺服器的值 */
function isEditor(p, part) {
  if (!isOpen(p)) return false;
  if (p.scope !== "g") return true;
  if (p.type === "aicompare") {
    const ai = (server(p) || {}).data?.ai || {};
    if (part === "ai") return iAmAI() && !ai.handed;
    return iAmRep(p.slot) && !!ai.handed;
  }
  if (p.type === "cards") return part === "needs" ? iAmRep(p.slot2) && ps(p).seg === 2 : iAmRep(p.slot);
  return iAmRep(p.slot);
}
// 收票、代表換人或 AI 交接時，即使鍵盤開著也要更新可操作的欄位。
function editAccess(p) {
  return [isOpen(p), isEditor(p), isEditor(p, "needs"), isEditor(p, "ai")].join("/");
}
function serverValue(p, part) {
  const data = server(p)?.data || {};
  return part ? data[part] : data;
}
function val(p, part) {
  const key = dkey(p, part);
  const sv = serverValue(p, part);
  // 唯讀期間不把伺服器快照當成下一次開放時的編輯稿。
  if (!isEditor(p, part)) {
    delete S.local[key]; bases.delete(key);
    return JSON.parse(JSON.stringify(sv ?? (part ? null : {})));
  }
  if (!(key in S.local)) {
    const base = AFTER && baseOf(p, part);
    const stored = sessionId(S.session);
    const draft = stored && LS.get("pending:" + key, null);
    const legacy = stored && !draft && !hasContent(sv) && LS.get("draft:" + key, null);
    // 這台沒同步上去的修改，只在伺服器仍為編輯起點，或是這台先前寫入的內容時復原。
    // 小組題也一樣：鍵含座號，只有同一位代表在同一台才讀得到；別人已經改過（伺服器不是起點）就以伺服器為準。
    if (draft && typeof draft === "object" && "value" in draft && !same(draft.value, sv) &&
        (same(draft.base, sv) || (draft.tried || []).includes(mark(sv)))) {
      S.local[key] = draft.value;
      S.status[key] = "draft";
      recovered.set(key, { p, part });
      if (base) base.edited = true;
    } else if (base && draft && typeof draft === "object" && "value" in draft && !same(draft.value, sv)) {
      // 上次在這台寫到一半，之後別的地方又改過：兩份都不能自己丟掉，讓學生選
      S.local[key] = draft.value;
      S.status[key] = "error:STALE";
      base.edited = base.clash = true;
    } else if (legacy) {
      S.local[key] = legacy;
      S.status[key] = "draft";
      recovered.set(key, { p, part });
    } else {
      S.local[key] = JSON.parse(JSON.stringify(sv ?? (part ? null : {})));
    }
  }
  return S.local[key];
}
function hasContent(v) { return v !== null && v !== undefined && JSON.stringify(v) !== "{}" && JSON.stringify(v) !== "null"; }
function setVal(p, part, v) {
  const key = dkey(p, part);
  const base = AFTER && baseOf(p, part);
  if (base) base.edited = !same(v, base.value);
  S.local[key] = v;
  if (!sessionId(S.session)) return;
  LS.set("pending:" + key, { base: base ? base.value : serverValue(p, part), tried: tried.get(key), value: v, at: Date.now() });
}

/* ---------- 課後頁開在好幾個地方 ----------
   上課時一個座號只有一台平板；課後連結可以同時開在手機和電腦，或同一支手機的兩個分頁。
   所以課後頁要記「手上這份是從伺服器的哪一版開始改的」，存檔時一起送出，對不上伺服器就不收（STALE），不會蓋掉另一邊寫的。
   value 那一版的內容、at 那一版的時間（還沒有作答是 null）、edited 在這裡改過還沒存上去、clash 別的地方改過，等學生選要留哪一份。
   平常上課這張表一直是空的。 */
const bases = new Map(); // 草稿鍵 → { p, part, value, at, edited, clash }
function rowAt(p) { return server(p)?.updated_ms ?? null; }
function takeServer(b) { b.value = JSON.parse(JSON.stringify(serverValue(b.p, b.part) ?? (b.part ? null : {}))); b.at = rowAt(b.p); }
function baseOf(p, part) {
  const key = dkey(p, part);
  let b = bases.get(key);
  if (!b) { b = { p, part, edited: false, clash: false }; takeServer(b); bases.set(key, b); }
  return b;
}
/* 別的地方存了新的內容、這裡沒有改過：換成新的那一份。回傳現在這一頁有沒有換 */
function adoptNewer() {
  if (!bases.size || S.phase !== "active" || composing || document.querySelector("dialog")) return false; // Karel Lab 開著時裡面是舊的程式，不能只換外面
  const now = effPageId();
  let hit = false;
  for (const [key, b] of [...bases]) {
    if (key !== dkey(b.p, b.part)) { bases.delete(key); continue; } // 老師重設過
    if (b.edited || b.clash || pendingSaves.has(key) || unsynced.has(key) || !(rowAt(b.p) > (b.at || 0))) continue;
    takeServer(b);
    S.local[key] = JSON.parse(JSON.stringify(b.value));
    delete S.status[key];
    hit = hit || b.p.id === now;
  }
  return hit;
}
/* 伺服器回覆之後更新「從哪一版開始改」。回傳 true 代表其實沒有衝突，可以馬上再送一次 */
function checkVersion(job, args, r) {
  const b = bases.get(job.key);
  if (!b || !r) return false;
  if (r.ok) { b.value = args.p_value; b.at = r.updated_ms ?? b.at; return false; }
  if (r.error !== "STALE") return false;
  // 手上的那一筆先換成伺服器現在的，學生選「換成另一份」時才有得換
  const i = S.mine.findIndex(x => x.page === job.p.id);
  if (i >= 0) S.mine.splice(i, 1);
  if (r.row) S.mine.push(r.row);
  const now = serverValue(job.p, job.part);
  // 內容沒變（老師只是動了別的欄位），或是這裡上次存的、只是沒收到回覆：不算別的地方改過
  if (same(now ?? null, b.value) || (tried.get(job.key) || []).includes(mark(now))) { takeServer(b); return true; }
  b.clash = true;
  return false;
}
function clashOf(p) { return [...bases.values()].some(b => b.clash && b.p.id === p.id); }
/* 學生選好了。keep：留這裡寫的，蓋過另一份；不然就換成另一份 */
function settleClash(p, keep) {
  for (const [key, b] of [...bases]) {
    if (!b.clash || b.p.id !== p.id) continue;
    b.clash = false;
    delete S.status[key];
    takeServer(b);
    if (keep) { save(p, b.part, false); continue; }
    b.edited = false;
    S.local[key] = JSON.parse(JSON.stringify(b.value));
    LS.del("pending:" + key);
  }
  render(true);
}

function fillDefaults(p, v) {
  if (!v || typeof v !== "object") return;
  if (p.type === "voice" && product()) { v.product = product(); v.customProduct = false; }
  if (p.type === "sort" || p.type === "presort") { if (!Array.isArray(v.order)) v.order = [null, null, null, null, null, null]; if (p.type === "sort" && !Array.isArray(v.desc)) v.desc = ["", "", "", "", "", ""]; }
  if (p.type === "rubric" && !Array.isArray(v.stars)) v.stars = p.items.map(() => 0);
  if (p.type === "judge" && !Array.isArray(v.rows)) v.rows = p.rows.map(() => ({}));
}

/* ---------- 存檔 ---------- */
const pendingSaves = new Map();
/* 重新整理後從這台救回來的草稿（val() 裡記下）。畫面畫好後自動補存一次，老師才看得到，學生也不用再改一個字才會同步。
   救回的條件已經確認伺服器上還是當初的起點，補存不會蓋掉別人的新內容。 */
const recovered = new Map(); // 草稿鍵 → { p, part }
function syncRecovered() {
  for (const [key, { p, part }] of [...recovered]) {
    recovered.delete(key);
    if (S.phase !== "active" || key !== dkey(p, part) || S.status[key] !== "draft" || pendingSaves.has(key) || !isEditor(p, part)) continue;
    save(p, part, false, true);
  }
}
/* 這台寫過、伺服器可能已經收下的內容。回覆中斷時不知道有沒有存進去，重整後要認得出那是自己的舊稿。
   只記短短的指紋，斷線很久也不會塞滿儲存空間。 */
const tried = new Map();
function mark(v) {
  const s = canon(v);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return s.length + ":" + h;
}
function slotFor(p, part) { if (p.type === "cards" && part === "needs") return p.slot2; return p.slot || null; }
function saveJob(p, part) {
  const key = dkey(p, part);
  const job = pendingSaves.get(key) || { key, p, part };
  clearTimeout(job.timer);
  job.timer = null;
  pendingSaves.set(key, job);
  const u = unsynced.get(key); // 這一次存檔會接手，原本排的補送先停
  if (u) { clearTimeout(u.timer); u.timer = null; }
  return job;
}
/* 草稿自動存檔遇到網路錯誤：內容已經留在這台，之後照 retryDelay() 的間隔自己補送，網路一恢復也馬上補。
   只管「存檔失敗」的欄位；重新整理後救回、狀態是 draft 的草稿不在這裡（那是刻意不自動送的）。 */
const unsynced = new Map(); // 草稿鍵 → { p, part, fails, timer }
function dropUnsynced(key) {
  const u = unsynced.get(key);
  if (!u) return;
  clearTimeout(u.timer);
  unsynced.delete(key);
}
function holdDraft(job) {
  const u = unsynced.get(job.key) || { p: job.p, part: job.part, fails: 0 };
  clearTimeout(u.timer);
  unsynced.set(job.key, u);
  u.timer = setTimeout(() => resendDraft(job.key), retryDelay(++u.fails));
}
function resendDraft(key) {
  const u = unsynced.get(key);
  if (!u) return;
  clearTimeout(u.timer); u.timer = null;
  // 換人、重設、老師已收票，或學生已經改按送出：都不補送
  if (S.phase !== "active" || key !== dkey(u.p, u.part) || S.status[key] !== "local" || !isEditor(u.p, u.part)) {
    dropUnsynced(key);
    if (S.status[key] === "local") delete S.status[key];
    return;
  }
  if (pendingSaves.has(key)) return; // 學生又在打字，那一次存檔會帶最新內容
  save(u.p, u.part, false, true);
}
function resendDrafts(now) {
  for (const [key, u] of [...unsynced]) { if (now) u.fails = 0; resendDraft(key); }
}
function cancelSave(job) {
  dropUnsynced(job.key);
  pendingSaves.delete(job.key);
  clearTimeout(job.timer);
  clearTimeout(job.retry);
  if (job.wake) job.wake();
  delete S.status[job.key];
}
function queueDraft(p, part) {
  const job = saveJob(p, part);
  S.status[job.key] = "draft"; renderLive();
  job.timer = setTimeout(() => {
    if (pendingSaves.get(job.key) === job) save(p, part, false, true);
  }, 900);
}
// auto：打字停下來的自動存檔（或它的補送）。學生自己按的、工具直接呼叫的都不算。
async function save(p, part, send, auto) {
  if (S.phase !== "active" || !isEditor(p, part)) return;
  if (AFTER && baseOf(p, part).clash) { // 學生還沒選要留哪一份：都不送
    const k = dkey(p, part), waiting = pendingSaves.get(k);
    if (waiting) cancelSave(waiting);
    S.status[k] = "error:STALE"; render(!!send);
    return;
  }
  const job = saveJob(p, part);
  const { key } = job;
  if (send) dropUnsynced(key);
  const value = JSON.parse(JSON.stringify(val(p, part)));
  const args = { p_code: CODE, p_device: DEVICE, p_page: p.id, p_kind: p.scope === "g" ? "g" : "p", p_part: part || null, p_value: value, p_send: !!send, p_req: send ? uid() : null, p_slot: slotFor(p, part) };
  S.status[key] = send ? "sending" : "saving"; render();
  // 同一題同一欄位依序送出，後續打字不會改到已排隊的內容。
  const request = job.last ? job.last.then(() => submit(job, args)) : submit(job, args);
  job.last = request; job.sending = job.sending || !!send;
  const r = await request;
  if (pendingSaves.get(key) !== job) return;
  if (r?.ok && sessionId(S.session)) {
    const draft = LS.get("pending:" + key, null);
    tried.set(key, [mark(value)]); // 伺服器現在就是這一筆，更早的不用再記
    LS.del("draft:" + key); // 舊格式的草稿：伺服器已經有內容，之後不會再讀它
    if (draft && same(draft.value, value)) {
      LS.del("pending:" + key);
    } else if (draft) {
      LS.set("pending:" + key, { base: value, tried: tried.get(key), value: draft.value, at: Date.now() });
    }
  }
  if (request !== job.last || job.timer) return;
  pendingSaves.delete(key);
  const ok = !!(r && r.ok);
  if (ok) {
    dropUnsynced(key);
    leanCache = null; // 伺服器的內容已經不同，手上的作答列也要就地改：舊指紋作廢
    S.status[key] = send ? "sent" : "saved";
    // 先把伺服器狀態更新成剛送出的內容，避免閃回舊資料
    const list = p.scope === "g" ? S.grp : S.mine;
    let row = list.find(x => x.page === p.id);
    if (!row) { row = { page: p.id, data: {} }; list.push(row); }
    row.data = part ? Object.assign({}, row.data, { [part]: value }) : value;
    if (send) { row.sent = JSON.parse(JSON.stringify(row.data)); row.sent_ms = r.sent_ms || Clock.now(); }
    const base = bases.get(key);
    if (base) { row.updated_ms = base.at; base.edited = !same(S.local[key], value); }
    if (pollFlight) pollFlight.saved.set(key, { p, part, row });
  } else {
    const err = r && r.error || "NETWORK";
    // 草稿沒存上去不是學生按的，不能叫他「再按一次」：網路錯誤排隊補送，其他原因只說明內容還在這台。
    if (send || DRAFT_ERRORS.includes(err) || (AFTER && AFTER_SAVE_TEXT[err])) { dropUnsynced(key); S.status[key] = "error:" + err; }
    else if (err === "NETWORK") { S.status[key] = "local"; holdDraft(job); }
    else { dropUnsynced(key); S.status[key] = "unsaved"; }
  }
  // 送出途中老師收件、畫面已經回到老師的頁：那一頁的「沒有送出」看不到，另外講一聲
  if (send && !ok && r?.error === "CLOSED" && makeupOn("late") && p.id !== effPageId()) lateMissed(p);
  // 自動存草稿時學生多半還在打字：不強制重畫，否則輸入框被換掉，鍵盤收起、注音選字中斷。
  // 狀態文字由 renderLive 更新；按「送出」是學生自己按的，才強制重畫。
  render(!!send);
  // 自動存草稿成功時，本機的資料已經更新好了，交給原本排好的輪詢，不另外多查一次。
  if (send || !ok || !auto) poll();
}
const DRAFT_ERRORS = ["CLOSED", "NOT_REP", "NOT_AI", "AI_LOCKED"]; // 這幾種原因本來就有明確的說明
async function submit(job, args) {
  for (let i = 0; pendingSaves.get(job.key) === job; i++) {
    const list = tried.get(job.key) || [], m = mark(args.p_value);
    if (!list.includes(m)) tried.set(job.key, [...list, m]);
    if (AFTER) args.p_seen = baseOf(job.p, job.part).at; // 排隊的時候前一筆可能才剛存好，送出前才看
    const r = await rpc("lesson_save", args);
    if (AFTER && checkVersion(job, args, r) && i < 3 && pendingSaves.get(job.key) === job) continue;
    if (pendingSaves.get(job.key) !== job || !args.p_send || r?.error !== "NETWORK" || i === 3) return r;
    await new Promise(resolve => {
      job.wake = resolve;
      job.retry = setTimeout(resolve, 1200);
    });
    job.wake = null;
  }
}
const STATUS_TEXT = {
  local: "先存在這台，連上網後會再試著同步。",
  unsaved: "草稿還沒同步，內容先留在這台。"
};
function statusHTML(p, part) {
  const key = dkey(p, part);
  const st = S.status[key] || "";
  const row = server(p);
  const local = S.local[key] ?? serverValue(p, part);
  const sentVal = row && row.sent ? (part ? row.sent[part] : row.sent) : null;
  if (st === "sending") return `<span>送出中…</span>`;
  if (st === "local") return `<span class="dirty">${STATUS_TEXT.local}</span>`;
  if (st === "unsaved") return `<span class="dirty">${STATUS_TEXT.unsaved}</span>`;
  if (st.startsWith("error:")) {
    const e = st.slice(6);
    const msg = (AFTER && AFTER_SAVE_TEXT[e]) || { CLOSED: "老師已經結束作答，這次沒有送出。", NOT_REP: "這一題不是由你送出。", NOT_AI: "只有 AI 操作員可以編輯這一區。", AI_LOCKED: "AI 回答已經交給全組判斷。", NETWORK: "網路不穩，還沒送出，請再按一次。" }[e] || "沒有送出成功，請再按一次。";
    return `<span class="dirty">${msg}</span>`;
  }
  if (row && row.sent_ms && sentVal !== null) {
    if (same(local, sentVal)) return `<span class="sent">已送出 ✓ ${fmtClock(row.sent_ms)}</span>`;
    return `<span class="dirty">有修改還沒送出</span><span>上次送出 ${fmtClock(row.sent_ms)}</span>`;
  }
  if (st === "draft") return `<span>草稿尚未同步</span>`;
  if (st === "saving") return `<span>儲存草稿…</span>`;
  if (hasContent(local)) return `<span>草稿（已自動儲存）</span>`;
  return "";
}

/* ---------- 畫面 ---------- */
function isTyping() {
  const a = document.activeElement;
  return a && app.contains(a) && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /text|search|number/.test(a.type)));
}
let composing = false, pendingRender = false, lastHTML = "";
document.addEventListener("compositionstart", () => composing = true);
document.addEventListener("compositionend", () => { composing = false; });
document.addEventListener("focusout", () => setTimeout(() => { if (pendingRender && !isTyping()) render(true); }, 50));

function render(force) {
  if (!force && (composing || isTyping())) { pendingRender = true; renderLive(); return; }
  pendingRender = false;
  const a = document.activeElement, id = a && a.id, sel = a && "selectionStart" in a ? [a.selectionStart, a.selectionEnd] : null;
  const y = window.scrollY;
  const notice = S.phase === "active" || S.phase === "code" ? "" :
    `<div id="netbar" role="status" class="banner bad" ${S.net ? "hidden" : ""}>連線暫時中斷，正在重試…</div>`;
  const html = notice + view();
  if (html === lastHTML) { renderLive(); if (recovered.size) syncRecovered(); return; }
  lastHTML = html;
  app.innerHTML = html;
  if (S.phase === "active") { const tp = curPage(), tool = toolOf(tp); if (tool && tool.studentMount) try { tool.studentMount(tp, SAPI); } catch (err) { console.error(err); } }
  const pageNow = S.phase === "active" ? effPageId() : S.phase;
  const samePage = S.lastRenderedPage === pageNow;
  window.scrollTo(0, samePage ? y : 0);
  S.lastRenderedPage = pageNow;
  // 重畫後只在同一頁找回原控制項，避免鍵盤操作跳回頁首。
  let target;
  if (samePage && id) target = document.getElementById(id);
  else if (samePage && a?.dataset?.act) {
    target = Array.from(app.querySelectorAll("[data-act]")).find(node =>
      Object.entries(a.dataset).every(([key, value]) => node.dataset[key] === value));
  } else if (!samePage && (pageNow === "code" || pageNow === "seat") && !S.ended) { // 下課畫面不自動跳出鍵盤
    target = document.getElementById(pageNow + "-in");
  }
  if (target && !target.disabled) {
    target.focus({ preventScroll: samePage });
    if (sel && sel[0] != null && target.setSelectionRange) target.setSelectionRange(...sel);
  }
  renderLive();
  // 這一次畫面救回了留在這台的草稿（重新整理後、或點「還沒完成」回到那一頁）：補存一次
  if (recovered.size) syncRecovered();
}
function renderLive() {
  const el = document.querySelector("[data-timer]");
  const t = S.session && S.session.state && S.session.state.timer;
  if (el && t && t.end) { const left = (t.end - Clock.now()) / 1000; el.textContent = fmtLeft(left); el.classList.toggle("low", left <= 30); el.hidden = left <= -2; }
  const nb = document.getElementById("netbar"); if (nb) nb.hidden = S.net;
  if (S.phase === "loading" && !slowShown && slowLoad()) { render(true); return; }
  document.querySelectorAll("[data-status]").forEach(el => {
    const p = pageOf(el.dataset.page);
    if (!p) return;
    const html = statusHTML(p, el.dataset.part || null);
    if (el.innerHTML !== html) el.innerHTML = html;
  });
}
setInterval(() => { if (!document.hidden) renderLive(); }, 500);

/* 「連線中…」停太久（約 8 秒）：補一句說明和重新整理的做法，學生不用舉手等老師。 */
const SLOW_MS = 8000;
let loadingAt = 0, slowShown = false;
function slowLoad() {
  if (S.phase !== "loading") { loadingAt = 0; slowShown = false; return false; }
  if (!loadingAt) loadingAt = Date.now();
  return Date.now() - loadingAt >= SLOW_MS;
}
function loadingView() {
  slowShown = slowLoad();
  return `<div class="st-main"><p class="muted">連線中…</p>${slowShown ? `<p class="muted small">網路比較慢，還在試。可以先看看 Wi-Fi 有沒有連上，或按下面的「重新整理」。</p><button class="btn ghost sm" data-act="reload">重新整理</button>` : ""}</div>`;
}

/* ---------- 課後頁（缺席補課、課後回看） ---------- */
const afterSeen = new Set(); // 這次打開之後看過的頁，只給進度列用
const AFTER_FAIL_TEXT = {
  NOT_FOUND: "這個連結已經不能用，請找老師重新拿。",
  CLOSED: "補交已經截止了。",
  IN_CLASS: "老師正在上這一頁，請到課堂上作答。",
  READ_ONLY: "這裡只能看，不能修改。",
  SERVER: "這個功能還沒開放，或是現在連不上。等一下再試，還是不行就問老師。"
};
const AFTER_SAVE_TEXT = {
  CLOSED: "已經截止，這次沒有送出。",
  IN_CLASS: "老師正在上這一頁，請到課堂上作答。這次沒有送出。",
  READ_ONLY: "這一頁不能再改，這次沒有送出。",
  NOT_FOUND: "這個連結已經不能用，這次沒有送出。請找老師重新拿。",
  STALE: "這一頁在別的地方改過，這裡寫的還沒有存上去。"
};
function afterFail(error) {
  clearStudent(); // 還沒存上去的草稿留在這台，之後打得開會自己接回來
  S.net = true; S.phase = "passfail"; S.passError = error;
  render(true);
}
function afterFailView() {
  return `<div class="st-main"><div class="login-box"><h1>課後頁打不開</h1><div class="banner bad" role="alert">${esc(AFTER_FAIL_TEXT[S.passError] || AFTER_FAIL_TEXT.SERVER)}</div><button class="btn primary block" data-act="passretry">再試一次</button></div></div>`;
}
function afterUntil() { return +(AFTER.info() || {}).until || 0; }
function afterOver() { return !!(AFTER.info() || {}).closed; }
function fmtDue(ms) { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${fmtClock(ms)}`; }
function afterPages() { return AFTER.pages().map(id => pageById(lessonNo(), id)).filter(Boolean); }
/* 進度列：第幾頁、每頁一格、截止時間。深綠＝看過（要補寫的頁是交了才算）、黃底＝現在這一頁、灰＝還沒、虛線＝上課才做 */
function afterBar(p) {
  const pages = afterPages(), at = pages.findIndex(x => x.id === p.id), t = afterUntil();
  const write = pages.filter(x => passKind(x) === "write"), sent = x => !!(server(x) || {}).sent;
  const cell = x => passKind(x) === "skip" ? "skip" : (passKind(x) === "write" ? sent(x) : afterSeen.has(x.id)) ? "done" : "";
  return `<div class="aft-bar"><b>第 ${at + 1}／${pages.length} 頁</b><span class="aft-cells" aria-hidden="true">${pages.map(x => `<i class="${cell(x)}${x.id === p.id ? " now" : ""}"></i>`).join("")}</span>${write.length ? `<span>要寫的 ${write.length} 頁，交了 ${write.filter(sent).length} 頁</span>` : ""}${t ? `<span>${afterOver() ? "已截止" : `截止 ${fmtDue(t)}`}</span>` : ""}</div>`;
}
function afterNav(p) {
  const pages = afterPages(), at = pages.findIndex(x => x.id === p.id), prev = pages[at - 1], next = pages[at + 1];
  return `<nav class="aft-nav" aria-label="翻頁"><button class="btn ghost" data-act="passgo" data-to="prev" data-page="${prev ? prev.id : ""}" ${dis(prev)}>上一頁</button><button class="btn go" data-act="passgo" data-to="next" data-page="${next ? next.id : ""}" ${dis(next)}>${next ? "下一頁" : "已經是最後一頁"}</button></nav>`;
}
function afterGate(p) {
  if (!answerable(p) || passKind(p) === "skip") return "";
  const s = ps(p), over = afterOver();
  if (s.open && !over) val(p); // 上次留在這台的草稿也可能和伺服器的不一樣，先比對過才知道要不要問
  if (s.open && !over && clashOf(p)) return `<div class="banner bad" role="alert"><p><b>這一頁在別的地方改過</b>（另一台裝置或另一個分頁）。這裡寫的還沒有存上去，請選要留哪一份，另一份會不見。</p><div class="row"><button class="btn" data-act="passkeep">留這裡寫的</button><button class="btn" data-act="passtake">換成另一份</button></div></div>`;
  if (s.open && !over) return afterUntil() ? `<div class="banner info">補交到 ${fmtDue(afterUntil())} 為止。</div>` : "";
  if (s.published && (server(p) || {}).sent) return `<div class="banner info">這一頁已經交出，答案也公布了，不能再改。</div>`;
  return `<div class="banner info">${over ? "已截止，只能看。" : "這一頁上課時一起做，這裡只能看。"}</div>`;
}
function afterSkip(p) {
  const why = p.homework ? "這一頁是課後任務，請用老師給你的任務連結打開，不在這裡交。"
    : p.scope === "g" ? "這一頁是小組上課時一起做的，不能一個人補。" : "這一頁是全班上課時一起做的，不能一個人補。";
  return `<div class="banner info"><b>${why}</b>　想知道做了什麼，可以問老師或同組的同學。</div>`;
}
function afterBody(p) {
  if (passKind(p) === "skip") return afterSkip(p); // 畫板也在這裡：沒有登入，畫板程式用不了
  if (p.type === "login") return coverCard(lessonNo(), S.session.label, `<div class="cv-ok">這是 ${S.seat} 號的課後頁<br><span>按下面的「下一頁」自己翻，可以補寫的頁寫完記得送出</span></div>`);
  return body(p);
}

function view() {
  if (S.phase !== "loading") slowLoad(); // 離開「連線中」就歸零，下次重新計時
  if (S.phase === "code") return codeView();
  if (S.phase === "waitclass") return `<div class="st-main">${coverCard(null, "", `<div class="cv-ok">老師開始上課後會自動進入，不用重新掃描。<br><span>班級代號 ${esc(KEY)}</span></div>`)}</div>`;
  if (S.phase === "loading") return loadingView();
  if (S.phase === "passfail") return afterFailView();
  if (S.phase === "seat") return seatView();
  if (S.phase === "pending") return `<div class="st-main">${coverCard(S.session && S.session.lesson, S.session && S.session.label)}<div class="login-box" style="margin-top:0"><h1>等老師確認</h1><p>${S.seat} 號已經在另一台裝置登入。老師按「允許」後，這台就能開始用，之前送出的作答都還在。</p><p class="muted small">如果你輸錯座號，請舉手請老師幫你登出這台。</p></div></div>`;
  const p = curPage();
  const st = S.session.state || {};
  const t = st.timer;
  // 課後頁只寫座號：缺席的人不一定有組別，組內角色和代表也用不到
  let h = `<div class="st-top"><span class="who">${AFTER ? "" : `第 ${S.group} 組・`}<b>${S.seat} 號</b></span>`;
  if (AFTER) h += `<span class="tag me">課後</span>`;
  const roles = lessonV2(lessonNo()) && !AFTER ? myRoles().filter(k => k !== "help") : []; // 組內角色只有新版有；一般組員不顯示
  if (roles.length) h += `<span class="tag role">本節：${esc(roleNames(roles, lessonNo()))}</span>`;
  else if (LESSONS[lessonNo()].usesAI && !AFTER && iAmAI()) h += `<span class="tag me">本節 AI 操作員</span>`;
  if (p.scope === "g" && !AFTER) {
    const slot = p.type === "cards" && ps(p).seg === 2 ? p.slot2 : p.slot;
    const rs = repSeat(slot);
    h += rs === S.seat ? `<span class="tag me">這一題由你送出</span>` : rs ? `<span class="tag">這一題由 ${rs} 號送出</span>` : "";
  }
  h += t && t.end ? `<span class="timer" data-timer></span>` : "";
  h += `</div><div id="netbar" role="status" class="banner bad" style="border-radius:0" ${S.net ? "hidden" : ""}>網路中斷，正在重新連線…你寫的內容會先存在這台裝置。</div>`;
  h += FocusStudent.note();
  h += AFTER ? `<div class="st-main aft${isOpen(p) ? "" : " aft-ro"}">${afterBar(p)}` : `<div class="st-main">`;
  h += lingerBanner(p);
  h += pickBanner(p);
  if (p.type !== "login") h += `<div class="st-head"><span class="pg"><b>${esc(p.adhoc ? "畫板" : p.id)}</b>${esc(p.time)}</span><h1>${esc(p.title)}</h1>${p.sub ? `<span class="muted">${esc(p.sub)}</span>` : ""}</div>`;
  h += gate(p);
  h += AFTER ? afterBody(p) + afterNav(p) : body(p);
  h += `</div>`;
  return h;
}
/* 老師換頁後還能補交的頁（2-8，或老師按了「留著讓沒交的人補交」）：自己或自己這一組還沒交完的，各一顆按鈕 */
function lingerBanner(p) {
  if (AFTER) return "";
  if (p.adhoc) return ""; // 臨時畫板開著時大家都在這一頁，結束後才回去補做
  if (S.linger) return `<button class="linger" data-act="unlinger">回到老師現在的頁面</button>`;
  return latePages(LESSONS[lessonNo()], S.session.state).filter(x => x.id !== p.id && !lateDone(x, server(x)))
    .map(x => `<button class="linger" data-act="linger" data-page="${x.id}">還沒完成：${x.id} ${esc(x.title)}（點這裡回去）</button>`).join("");
}
function lateMissed(p) {
  const who = p.scope === "g" ? "你們這組" : "你";
  toast(`${p.id} 已經不收了，${who}${lateDone(p, server(p)) ? "最後改的沒有送出，老師看到的是上一次送出的。" : "還沒有送出。"}`);
}
/* 交過之後又改了、還沒再送出：看存上去的草稿，和還留在這台沒存上去的。做完會自動交的工具頁不算，那裡沒有「送出」可以按 */
function lateUnsent(p) {
  const row = server(p);
  if (!row || !row.sent || AUTO_SEND_TYPES.includes(p.type)) return false;
  return !same(row.data, row.sent) || Object.keys(S.local).some(key => {
    const [, , , page, part] = JSON.parse(key), draft = page === p.id && LS.get("pending:" + key, null);
    return !!draft && !same(draft.value, part ? row.sent[part] : row.sent);
  });
}
/* 隨機點將：被點到的人和同組組員看到提示 */
function pickBanner(p) {
  const k = (S.session.state || {}).pick;
  if (!k || k.page !== p.id || +k.g !== +S.group) return "";
  if (k.seat === S.seat) return `<div class="banner pick me"><b>你被點到了！</b>　請你說說看${k.color ? `為什麼選${COLORS[k.color] ? COLORS[k.color].label : ""}` : ""}。說不出來可以喊一次「求救」，讓組員補充 30 秒。</div>`;
  return `<div class="banner pick"><b>${k.seat} 號被點到了</b>　組員先不要代答；${k.seat} 號喊「求救」時，才可以補充 30 秒。</div>`;
}
/* 拼圖分工：組內每人認領幾項，先自己想，再輪流報告 */
function claimNote(total, unit, extra, labels) {
  const seats = mySeats(), mine = claimsOf(seats, total, S.seat);
  if (!total || !seats.length) return "";
  const name = i => labels ? labels[i] : `第 ${i + 1} ${unit}`;
  const tbl = claimTable(seats, total).map(([s, c]) => `<span class="${s === S.seat ? "me" : ""}">${s} 號：${c.map(name).join("、") || "—"}</span>`).join("");
  return `<div class="banner claim"><b>你認領：${mine.length ? mine.map(name).join("、") : "（這次沒有分到，幫忙查證）"}</b>　${esc(extra)}<div class="claim-tbl">${tbl}</div></div>`;
}
function gate(p) {
  if (AFTER) return afterGate(p);
  if (!answerable(p)) return "";
  const s = ps(p);
  if (s.open) return "";
  if (s.ended || s.published) return `<div class="banner info">老師已結束作答，內容不能再修改。</div>`;
  return `<div class="banner wait"><b>等老師按「開始」</b>　現在只能看，還不能作答。</div>`;
}
function statusBox(p, part) { return `<div class="status-line" role="status" data-status data-page="${p.id}" ${part ? `data-part="${part}"` : ""}>${statusHTML(p, part)}</div>`; }
function memberNote(p, slot) {
  if (p.scope !== "g") return "";
  const rs = repSeat(slot || p.slot);
  const others = (groupSeats(S.session.groups || {})[S.group] || []).filter(n => n !== S.seat);
  if (rs === S.seat) return `<div class="banner rep"><b>這一題由你操作、送出</b>　你的畫面會同步到組員的裝置。先問問${others.length ? " " + others.join("、") + " 號" : "組員"}的想法，大家同意再按送出。</div>`;
  return `<div class="banner info"><b>你是組員：</b>畫面同步顯示 ${rs || "代表"} 號的作答，選項都看得到。把你的想法說給 ${rs || "代表"} 號聽，幫忙一起完成，由 ${rs || "代表"} 號送出。</div>`;
}
const dis = ok => ok ? "" : "disabled";
/* 組員看不到下拉選單裡的選項：不能編輯時改成顯示已選的完整文字 */
function roField(text, empty) { return `<div class="ro-field ${text ? "" : "empty"}">${text ? esc(text) : esc(empty)}</div>`; }
/* 組員畫面：把所有說明卡攤開，大家都能看、一起討論 */
function descRef(codes, used, title) {
  return `<details class="box ref" open><summary>${esc(title)}</summary><div class="stack" style="margin-top:8px">${codes.map(c => { const at = used ? used.indexOf(c) : -1; return `<div class="soft small"><b>${c}</b>　${esc(DESC_CARDS[c])}${at >= 0 ? `<span class="chip">放在第 ${at + 1} 格</span>` : ""}</div>`; }).join("")}</div></details>`;
}

/* 登入頁也能放工具的東西：這門課的工具有「作業」（Karel），就把自己的作業連結放在登入成功的下面 */
function loginTool() { return typeof TOOLS !== "undefined" && LESSONS[lessonNo()].pages.some(p => p.type === "karel") && TOOLS.karel && TOOLS.karel.homework ? TOOLS.karel : null; }
function body(p) {
  switch (p.type) {
    case "login": return coverCard(lessonNo(), S.session.label, `<div class="cv-ok">登入成功：你是第 ${S.group} 組 ${S.seat} 號<br><span>畫面會自動跟著老師換頁</span></div>`) + (loginTool() ? loginTool().homework(SAPI) : "");
    case "vote": return voteView(p);
    case "wall": return wallView(p);
    case "reveal": return revealView(p);
    case "info": return infoView(p);
    case "sort": return sortView(p);
    case "judge": return judgeView(p);
    case "form": return formView(p);
    case "feedback": return feedbackView(p);
    case "glove": return gloveView(p);
    case "voice": return voiceView(p);
    case "cards": return cardsView(p);
    case "aicompare": return aiView(p);
    case "tricolor": return triView(p);
    case "pickone": return pickView(p);
    case "roles": return rolesView(p);
    case "wsq": return wsqView(p);
    case "qwall": return qwallView(p);
    case "presort": return presortView(p);
    case "rubric": return rubricView(p);
    case "needcheck": return needcheckView(p);
    case "survey": return surveyView(p);
  }
  if (p.type === "sketch" && !sketchLoaded()) return sketchWaitView();
  const tool = toolOf(p);
  return tool && tool.student ? tool.student(p, SAPI) : "";
}
/* 工具外掛（js/tools.js）用的介面 */
const SAPI = {
  get S() { return S; }, solo: !!AFTER, val, setVal, save, queueDraft, render, isOpen, ps, statusBox, iAmRep, repSeat, mySeats, toast, server
};
function img(name) { return name ? `<img class="st-img" src="${IMAGES[name]}" alt="${esc(imageAlt(name))}">` : ""; }

/* 有圖的作答頁：寬螢幕時圖在左、題目和作答在右，第一屏就看得到按鈕；窄螢幕維持上下排 */
function split(media, side) { return media ? `<div class="st-split"><div class="st-media">${media}</div><div class="st-side">${side}</div></div>` : side; }

function voteView(p) {
  const v = val(p), ed = isEditor(p);
  let media = p.panels ? panelImage(p, ps(p)) : img(ps(p).reveal2 && p.revealImg ? p.revealImg : p.img);
  if (media && p.caption) media += `<p class="muted">${esc(p.caption)}</p>`;
  let h = !media && p.caption ? `<p class="muted">${esc(p.caption)}</p>` : "";
  if (p.intro) h += `<div class="soft small">${esc(p.intro)}</div>`;
  if (p.intro3) h += `<div class="stack">${p.intro3.slice(0, ps(p).step || 0).map(([a, b]) => `<div class="soft"><b>${esc(a)}</b>　${esc(b)}</div>`).join("")}</div>`;
  if (p.question) h += `<h2 style="font-size:1.15rem">${esc(p.question)}</h2>`;
  const s = ps(p), ans = s.published && s.answer;
  h += `<div class="big-choices" role="group" aria-label="${esc(p.question || p.title)}">${p.options.map(o => `<button data-act="vote" data-v="${esc(o)}" aria-pressed="${v.choice === o}" ${ans && o === ans ? `class="right"` : ""} ${dis(ed)}>${ans && o === ans ? "✓ " : ""}${esc(o)}</button>`).join("")}</div>`;
  h += statusBox(p);
  // 有標準答案的題目（1-6）：老師按公布後才顯示答案和說明
  if (ans) h += `<div class="banner ${v.choice === ans ? "ok" : "bad"}">答案：${esc(ans)}　${v.choice ? (v.choice === ans ? "你答對了！" : `你選的是「${esc(v.choice)}」`) : "你這題沒有作答"}</div>${s.why ? `<div class="soft">${esc(s.why)}</div>` : ""}`;
  if (p.lines && s.step) h += `<div class="stack">${p.lines.slice(0, p.intro3 ? Math.max(0, s.step - p.intro3.length) : s.step).map(l => `<div class="banner ok">${esc(l)}</div>`).join("")}</div>`;

  return split(media, h);
}
function wallView(p) {
  const v = val(p), ed = isEditor(p);
  let media = img(p.img);
  if (media && p.source) media += `<p class="small muted">出處：${esc(p.source)}</p>`;
  let h = !media && p.source ? `<p class="small muted">出處：${esc(p.source)}</p>` : "";
  h += `<label class="lab" for="w-${p.id}">${esc(p.prompt)}</label><textarea id="w-${p.id}" data-bind="wall" maxlength="${p.max || 100}" placeholder="${esc(p.placeholder || "")}" ${dis(ed)}>${esc(v.text || "")}</textarea>`;
  h += `<div class="row"><button class="btn primary" data-act="send" ${dis(ed && (v.text || "").trim())}>貼到投影</button>${statusBox(p)}</div>`;
  h += `<p class="small muted">投影上不會顯示你的座號，但是老師看得到。</p>`;
  const s = ps(p);
  if (p.lines && s.step) h += `<div class="stack"><b>${esc(p.revealTitle || "")}</b>${p.lines.slice(0, s.step).map((l, i) => `<div class="soft">${i + 1}. ${esc(l)}</div>`).join("")}</div>`;
  return split(media, h);
}
function revealView(p) {
  const n = ps(p).step || 0;
  return `<div class="stack">${p.rows.map(([a, b], i) => `<div class="soft row"><span style="flex:1">${esc(a)}</span><b style="color:var(--green)">${i < n ? esc(b) : "？"}</b></div>`).join("")}</div>`;
}
function defsHTML() { return `<div class="stack">${STAGES.map((s, i) => `<div class="soft"><b style="color:var(--green)">${i + 1}　${s}</b><br>${esc(DESC_CARDS[DESC_ORDER[i]])}</div>`).join("")}</div>`; }
function infoView(p) {
  if (p.kinTask) return kinTask(ps(p));
  if (p.story) return needStory(p, ps(p));
  let h = "";
  // 2-2p 帶入頁：老師一進這頁就指定了第一輪操作者，輪到的人大字提醒，其他人知道是誰
  if (p.id === "2-2p" && !AFTER) {
    const x = pstate(S.session.state, "2-2"), seats = mySeats();
    if (x.ops && x.ops[1] && seats.length) {
      const op = gloveOpOf(x, seats, 1, S.group);
      h += op === S.seat ? `<div class="banner claim glove-op"><b>接下來的手套挑戰由你戴手套操作（兩輪都是你）</b><span>先不要動道具，等老師說明。其他組員會在旁邊觀察。</span></div>`
        : `<div class="banner info glove-op"><b>手套挑戰由 ${op} 號戴手套操作（兩輪同一人）</b><span>你是觀察員，等一下要看清楚哪一步卡住。</span></div>`;
    }
  }
  if (p.defs) h += defsHTML();
  h += p.panels ? panelImage(p, ps(p)) : img(p.imgFirst && !ps(p).step ? p.imgFirst : p.img);
  if (p.ask) h += `<div class="banner info"><b>想一想　</b>${esc(p.ask)}</div>`;
  if (p.pair) { const k = (ps(p).step || 0) - (p.imgFirst ? 1 : 0); h += `<div class="stack">${p.pair.map(([a, b], i) => `<div class="soft"><b style="color:var(--green)">${esc(a)}</b><br>${i < k ? esc(b) : `<span class="muted">等老師揭曉</span>`}</div>`).join("")}</div>`; }
  const n = ps(p).step || 0;
  if (p.lines && n) h += `<div class="stack">${p.lines.slice(0, n).map(l => `<div class="soft">${esc(l)}</div>`).join("")}</div>`;
  if (p.foot) h += `<p class="small muted">${esc(p.foot)}</p>`;
  return h;
}

/* 1-5 排序 */
function sortView(p) {
  const row = server(p) || {}, att = row.attempts || [];
  const last = att[att.length - 1];
  const won = att.some(a => a.orderOk && a.descOk);
  const left = 2 - att.length;
  const ed = isEditor(p) && !won && left > 0;
  const v = val(p);
  if (!v.order) v.order = [null, null, null, null, null, null];
  if (!v.desc) v.desc = ["", "", "", "", "", ""];
  const seed = CODE + ":g" + S.group;
  const pool = seededShuffle(STAGES, seed + ":n").filter(n => !v.order.includes(n));
  const codes = seededShuffle(Object.keys(DESC_CARDS), seed + ":d");
  let h = `<p>${esc(p.help)}</p>` + memberNote(p);
  if (won) h += `<div class="banner ok">全部答對！看投影等老師公布排名。</div>`;
  else if (last) h += `<div class="banner ${last.orderOk && last.descOk ? "ok" : "bad"}">順序：${last.orderOk ? "對" : "錯"}｜說明：${last.descOk ? "對" : "錯"}${left > 0 ? `，還剩 ${left} 次機會` : "，兩次機會用完了，等老師公布答案"}</div>`;
  if (!ed && !won && left > 0) h += descRef(codes, v.desc, "六張說明卡（組員也看得到，幫代表一起想）");
  h += `<div class="small muted">${ed ? "點名稱卡放進下一格；點已放好的卡可以拿回來。" : "下面是代表目前排的樣子，會自動同步。"}</div>`;
  h += `<div class="sort-pool" role="group" aria-label="還沒放的名稱卡">${pool.length ? pool.map(n => `<button class="namecard" data-act="pick" data-n="${n}" ${dis(ed)}>${n}</button>`).join("") : `<span class="muted small">名稱卡都放好了</span>`}</div>`;
  h += `<div class="sort-slots">${v.order.map((n, i) => `<div class="sort-slot"><span class="n">${i + 1}</span><div class="box">
    <button class="nm ${n ? "filled" : ""}" data-act="unpick" data-i="${i}" ${n ? `aria-label="第 ${i + 1} 格：${esc(n)}"` : ""} ${dis(ed && n)}>${n ? esc(n) : `第 ${i + 1} 個階段`}</button>
    ${ed ? `<select id="sd-${i}" data-bind="sortdesc" data-i="${i}" aria-label="第 ${i + 1} 格的說明"><option value="">選說明…</option>${codes.map(c => `<option value="${c}" ${v.desc[i] === c ? "selected" : ""}>${c}　${esc(DESC_CARDS[c])}</option>`).join("")}</select>` : roField(v.desc[i] ? `${v.desc[i]}　${DESC_CARDS[v.desc[i]]}` : "", "還沒選說明")}
  </div></div>`).join("")}</div>`;
  if (S.sortRequest?.busy) return `<fieldset disabled style="border:0;margin:0;padding:0;min-width:0">${h}</fieldset><p role="status">送出中…</p>`;
  if (!won && left > 0) h += `<button class="btn go block" data-act="sortsend" ${dis(ed && v.order.every(Boolean) && v.desc.every(Boolean))}>送出（第 ${att.length + 1} 次，共 2 次）</button>`;
  return h;
}

/* 1-7 判斷 AI 計畫 */
function judgeView(p) {
  const v = val(p), ed = isEditor(p);
  if (!v.rows) v.rows = p.rows.map(() => ({}));
  // 老師按公布後，對照答案：判斷一樣才算對；放錯的列，改去的階段也要對
  const s = ps(p), ans = s.published && Array.isArray(s.answers) ? s.answers : null;
  const label = a => a.v === "對" ? "放對" : a.v === "錯" ? `放錯 → ${a.to || "？"}` : a.v === "籠統" ? "太籠統" : "沒有作答";
  const hit = (r, a) => r.v === a.v && (a.v !== "錯" || r.to === a.to);
  let h = memberNote(p);
  const mineRows = p.claim ? claimsOf(mySeats(), p.rows.length, S.seat) : [];
  if (p.claim && !ans) h += claimNote(p.rows.length, "列", `先自己判斷 ${p.claim.minutes || 2} 分鐘，再輪流說給組員聽；每一列都要說出依據是課本哪一句。`);
  if (ans) { const n = p.rows.filter((_, i) => hit(v.rows[i] || {}, ans[i] || {})).length; h += `<div class="banner ${n === p.rows.length ? "ok" : "info"}">老師公布答案了：你們六列答對 ${n} 列</div>`; }
  else h += `<p class="small muted">每一列選「放對／放錯／太籠統」，依據從課本定義（1-5 的說明）選一條。選放錯要再選應該在哪個階段；選太籠統要寫一句改寫。</p>`;
  if (!ed && !ans) h += descRef(DESC_ORDER, null, "課本定義（判斷的依據）");
  h += p.rows.map(([stage, text], i) => {
    const r = v.rows[i] || {}, a = ans && ans[i];
    const result = a ? `<div class="jans ${hit(r, a) ? "right" : "wrong"}"><b>${hit(r, a) ? "✓ 答對" : "✗ 再想想"}</b>　答案：${esc(label(a))}${hit(r, a) ? "" : `｜你們：${esc(label(r))}`}<div class="small">${esc(a.why || "")}</div></div>` : "";
    return `<div class="jrow ${mineRows.includes(i) ? "mine" : ""}"><div><span class="stage">${i + 1}．${stage}</span>　${esc(text)}${mineRows.includes(i) ? `<span class="chip claim">你認領</span>` : ""}</div>${result}
      <div class="seg3" role="group" aria-label="第 ${i + 1} 列的判斷">${[["對", "放對", "v-ok"], ["錯", "放錯", "v-bad"], ["籠統", "太籠統", "v-vague"]].map(([k, l, c]) => `<button class="${c}" data-act="jv" data-i="${i}" data-v="${k}" aria-pressed="${r.v === k}" ${dis(ed)}>${l}</button>`).join("")}</div>
      ${ed ? `<select id="jb-${i}" data-bind="jbasis" data-i="${i}" aria-label="第 ${i + 1} 列的依據"><option value="">依據：選一條課本定義…</option>${DESC_ORDER.map(c => `<option value="${c}" ${r.basis === c ? "selected" : ""}>${c}　${esc(DESC_CARDS[c])}</option>`).join("")}</select>` : roField(r.basis ? `依據 ${r.basis}　${DESC_CARDS[r.basis]}` : "", "依據：還沒選")}
      ${r.v === "錯" ? (ed ? `<select id="jt-${i}" data-bind="jto" data-i="${i}" aria-label="第 ${i + 1} 列應該在哪個階段"><option value="">應該放在哪個階段？</option>${STAGES.map(s => `<option ${r.to === s ? "selected" : ""}>${s}</option>`).join("")}</select>` : roField(r.to ? `應該放在：${r.to}` : "", "應該放在哪個階段：還沒選")) : ""}
      ${r.v === "籠統" ? `<input type="text" id="jr-${i}" aria-label="第 ${i + 1} 列改寫成具體的一句" data-bind="jrew" data-i="${i}" placeholder="改寫成具體的一句，例如寫出尺寸、材料" value="${esc(r.rewrite || "")}" ${dis(ed)}>` : ""}
    </div>`;
  }).join("");
  const complete = v.rows.length === p.rows.length && v.rows.every(r => r.v && r.basis && (r.v !== "錯" || r.to) && (r.v !== "籠統" || (r.rewrite || "").trim()));
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && complete)}>送出六列判斷</button>${statusBox(p)}</div>`;
  if (ed && !complete) h += `<p class="small muted">六列都要選完才能送出。</p>`;
  return h;
}

/* 小組表單：1-8、2-12 */
function formView(p) {
  const v = val(p), ed = isEditor(p);
  let h = memberNote(p);
  if (p.lead) h += `<div class="banner info">${esc(p.lead)}</div>`;
  // 2-12：欄位文字裡的〔產品〕換成這組在 2-6 選的產品；還沒選時字面寫「產品」，並提醒請老師設定
  const prod = product(), lab = f => fillProduct(f.label, prod || "產品");
  if (!prod && p.fields.some(f => /〔產品〕/.test(f.label))) h += `<div class="banner wait"><b>還不知道你們這組的產品</b>　請舉手請老師在控制台設定，設定好這裡會自動更新。</div>`;
  const mineSt = p.claim ? claimsOf(mySeats(), STAGES.length, S.seat) : [];
  if (p.claim) h += claimNote(STAGES.length, "階段", "先想好你認領的階段要做什麼，輪流說給組員聽；送出代表念一遍，大家同意再送出。", STAGES.map((s, i) => `${i + 1} ${s}`));
  p.fields.forEach(f => {
    if (f.kind === "product") {
      const pr = v.product || {};
      h += `<div><label class="lab" id="f-${f.key}-lab">${esc(lab(f))}</label><div class="pillset" role="group" aria-labelledby="f-${f.key}-lab">${[...PRODUCTS, "其他"].map(x => `<button data-act="prod" data-v="${esc(x)}" aria-pressed="${pr.choice === x}" ${dis(ed)}>${esc(x)}</button>`).join("")}</div>
        ${pr.choice === "其他" ? `<input type="text" id="f-other" aria-label="自己輸入產品" data-bind="f" data-k="product.other" placeholder="自己輸入產品" value="${esc(pr.other || "")}" ${dis(ed)} style="margin-top:8px">` : ""}</div>`;
    } else if (f.kind === "text") {
      h += `<div><label class="lab" for="f-${f.key}">${esc(lab(f))}</label><input type="text" id="f-${f.key}" data-bind="f" data-k="${f.key}" placeholder="${esc(f.placeholder || "")}" value="${esc(v[f.key] || "")}" ${dis(ed)}></div>`;
    } else if (f.kind === "stages") {
      const a = v[f.key] || [];
      h += `<div><label class="lab" id="f-${f.key}-lab">${esc(lab(f))}</label><p class="small muted" style="margin:0 0 6px">${f.note ? esc(f.note) + " " : ""}後面幾節還會再修改。</p><div class="stack" role="group" aria-labelledby="f-${f.key}-lab">${STAGES.map((s, i) => { const hint = f.hints && f.hints[i]; return `<div class="stagebox ${mineSt.includes(i) ? "mine" : ""}"><label for="f-st${i}"><b>${i + 1}　${s}</b>${hint ? `<span>${esc(hint[0])}</span>` : ""}</label><input type="text" id="f-st${i}" data-bind="f" data-k="${f.key}.${i}" placeholder="${esc(hint ? hint[1] : "")}" value="${esc(a[i] || "")}" ${dis(ed)}></div>`; }).join("")}</div></div>`;
    } else if (f.kind === "list3src") {
      const a = v[f.key] || [], src = v.needSrc || [];
      const own = S.grp.find(r => r.page === "2-7"), list = (own && (own.sent || own.data) && (own.sent || own.data).needs) || [];
      h += `<div><label class="lab" id="f-${f.key}-lab">${esc(lab(f))}</label><div class="stack" role="group" aria-labelledby="f-${f.key}-lab">${[0, 1, 2].map(i => `<div class="needsrc"><input type="text" id="f-l${i}" aria-label="需求 ${i + 1}" data-bind="f" data-k="${f.key}.${i}" placeholder="需求 ${i + 1}" value="${esc(a[i] || "")}" ${dis(ed)}>
        ${ed ? `<select id="f-s${i}" data-bind="fsrc" data-i="${i}" aria-label="需求 ${i + 1} 的來源"><option value="">來源：清單第幾條？</option>${list.map((n, k) => `<option value="${k + 1}" ${String(src[i]) === String(k + 1) ? "selected" : ""}>清單第 ${k + 1} 條：${esc(n.who || "")}・${esc(n.need || "")}</option>`).join("")}<option value="other" ${src[i] === "other" ? "selected" : ""}>不在清單上（要再查證）</option></select>` : roField(src[i] ? (src[i] === "other" ? "來源：不在清單上（要再查證）" : `來源：清單第 ${src[i]} 條`) : "", "來源：還沒選")}</div>`).join("")}</div>${list.length ? "" : `<p class="small muted">找不到你們組 2-7 的需求清單，來源可以先選「不在清單上」。</p>`}</div>`;
    } else if (f.kind === "list3") {
      const a = v[f.key] || [];
      h += `<div><label class="lab" id="f-${f.key}-lab">${esc(lab(f))}</label><div class="stack" role="group" aria-labelledby="f-${f.key}-lab">${[0, 1, 2].map(i => `<input type="text" id="f-l${i}" aria-label="需求 ${i + 1}" data-bind="f" data-k="${f.key}.${i}" placeholder="需求 ${i + 1}" value="${esc(a[i] || "")}" ${dis(ed)}>`).join("")}</div></div>`;
    }
  });
  const ok = p.id === "1-8" ? v.product && v.product.choice && (v.product.choice !== "其他" || (v.product.other || "").trim()) && (v.pain || "").trim()
    : (v.target || "").trim();
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && ok)}>送出</button>${statusBox(p)}</div>`;
  return h;
}
function feedbackView(p) {
  const v = val(p), ed = isEditor(p);
  const a = v.a || [];
  let h = `<div class="banner info">每人自己寫，只有老師看得到。你的想法可以跟小組不一樣，說得出理由就好。</div>`;
  // 1-9：把 1-7 AI 寫的六列放在題目上方
  if (p.ref === "1-7") {
    const rp = pageById(S.session.lesson, "1-7");
    h += `<div class="card stack"><b>AI 寫的應援棒計畫（1-7）</b>${rp.rows.map(([stage, text], i) => `<div class="small">第 ${i + 1} 列　<b>${esc(stage)}</b>：${esc(text)}</div>`).join("")}</div>`;
  }
  // 2-13：把這組在 2-8 的 AI 條列和顏色放在題目上方，學生不用回想
  else if (p.ref) {
    const row = S.grp.find(r => r.page === p.ref), d = (row && (row.sent || row.data)) || {};
    const lines = (d.ai && d.ai.lines) || [], j = d.judge || {};
    h += lines.length ? `<div class="card stack"><b>AI 幫你們組列的需求（${esc(p.ref)}），和你們當時標的顏色</b>${lines.map((l, i) => { const c = j[l] && COLORS[j[l].c] ? j[l].c : null; return `<div class="small">${i + 1}．${esc(l)}　${c ? `<span class="chip" style="background:var(--c-${c});color:#fff">${COLORS[c].label}</span>` : `<span class="chip">沒標</span>`}</div>`; }).join("")}</div>`
      : `<p class="small muted">找不到你們組在 ${esc(p.ref)} 的紀錄，請回想 AI 列的需求來寫。</p>`;
  }
  h += p.questions.map((q, i) => `<div><label class="lab" for="fb-${i}">${i + 1}. ${esc(q)}</label>${p.examples && p.examples[i] ? `<p class="small muted">${esc(p.examples[i])}</p>` : ""}<textarea id="fb-${i}" data-bind="fb" data-i="${i}" placeholder="${esc((p.hints && p.hints[i]) || "")}" ${dis(ed)}>${esc(a[i] || "")}</textarea></div>`).join("");
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && p.questions.every((_, i) => (a[i] || "").trim()))}>送出回饋</button>${statusBox(p)}</div>`;
  return h;
}

/* 2-2 手套挑戰 */
function gloveView(p) {
  const v = val(p), ed = isEditor(p), s = ps(p), round = s.round || 1;
  const seats = mySeats(), opSeat = gloveOpOf(s, seats, round, S.group), isOp = opSeat === S.seat;
  let h = `<div class="soft"><b>三個動作</b>（開始前，空的小夾鏈袋已經壓緊）<ol style="margin:6px 0 0 1.2em;padding:0">${GLOVE_ACTIONS.map(a => `<li>${esc(a)}</li>`).join("")}</ol></div>`;
  h += `<div class="banner info">${s.phase === "reset" ? `道具復位・準備第二輪（30 秒）：${GLOVE_RESET}` : round === 1 ? "第一輪：戴手套，45 秒" : "第二輪：同一人，一樣戴手套，一隻手抓著椅背，只能用單手，45 秒"}</div>`;
  if (!(s.ops && s.ops[round])) h += `<div class="banner wait"><b>還沒指定操作者</b>　老師按下開始時，輪到的人平板會顯示「由你戴手套操作」。</div>`;
  else h += `<div class="banner ${isOp ? "claim" : "info"}"><b>${isOp ? `第${round === 1 ? "一" : "二"}輪由你戴手套操作` : `第${round === 1 ? "一" : "二"}輪操作者：${opSeat} 號`}</b>　${isOp ? "照三個動作做。做完後，也選一選你覺得哪一步卡住、卡在哪裡。" : "其他人照分工觀察，不要出手幫忙。"}</div>`;
  // 觀察分工在「扣掉本輪操作者」的人裡分：4 人以上時前三位各盯一個動作、第 4 位計時、再多的人補盯；3 人以下不設計時員
  const others = seats.filter(x => x !== opSeat), k = others.indexOf(S.seat);
  const timerAt = others.length >= 4 ? 3 : -1, actOf = i => i === timerAt ? null : timerAt >= 0 && i > timerAt ? (i - 1) % 3 : i % 3;
  const mine = p.assign ? (isOp || actOf(k) === null ? [] : [actOf(k)]) : [0, 1, 2];
  if (p.assign) h += `<div class="banner claim"><b>${isOp ? "你這一輪是操作者" : mine.length ? `你負責觀察：動作 ${mine[0] + 1}` : "你是計時員"}</b>　${isOp ? "你負責的動作由組員幫忙看。" : mine.length ? "只盯這一個動作，替它選「順利、卡住、時間到沒做完」；其他動作有看到也可以填。" : "幫忙看倒數、提醒時間；有看到哪個動作卡住也可以填。"}<div class="claim-tbl">${seats.map(x => { const i = others.indexOf(x); return `<span class="${x === S.seat ? "me" : ""}">${x} 號：${x === opSeat ? "操作者" : actOf(i) === null ? "計時員" : "動作 " + (actOf(i) + 1)}</span>`; }).join("")}</div></div>`;
  else h += `<p class="small muted">你是觀察員：每個動作都要選。選「卡住了」的，再點卡在哪裡（可以多選）。這一頁每個人都可以送出。</p>`;
  [1, 2].forEach(r => {
    if (r === 2 && round < 2) return;
    const rv = v["r" + r] || {};
    h += `<div class="card stack"><h2 style="font-size:1.1rem">第${r === 1 ? "一" : "二"}輪觀察</h2>`;
    GLOVE_ACTIONS.forEach((a, i) => {
      const cs = rv["c" + i] || [];
      h += `<div class="${p.assign && mine.includes(i) ? "glove-mine" : ""}"><div class="small" style="font-weight:700">${i + 1}. ${esc(a)}${p.assign && mine.includes(i) ? `<span class="chip claim">你負責</span>` : ""}</div><div class="pillset" style="margin-top:4px" role="group" aria-label="第${r === 1 ? "一" : "二"}輪，動作 ${i + 1} 的結果">${GLOVE_CHOICES.map(c => `<button data-act="glove" data-r="${r}" data-i="${i}" data-v="${c}" aria-pressed="${rv["a" + i] === c}" ${dis(ed)}>${c}</button>`).join("")}</div>
        ${rv["a" + i] === "卡住了" ? `<div class="small muted" style="margin-top:6px">卡在哪裡？可以多選</div><div class="pillset" style="margin-top:4px" role="group" aria-label="動作 ${i + 1} 卡住的原因">${GLOVE_REASONS[i].map(c => `<button data-act="glovec" data-r="${r}" data-i="${i}" data-v="${esc(c)}" aria-pressed="${cs.includes(c)}" ${dis(ed)}>${esc(c)}</button>`).join("")}</div>` : ""}</div>`;
    });
    h += `</div>`;
  });
  const rv = v["r" + round] || {};
  const filled = p.assign && !mine.length ? [0, 1, 2].some(i => rv["a" + i]) : mine.every(i => rv["a" + i]);
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && filled)}>送出第${round === 1 ? "一" : "二"}輪${isOp ? "紀錄" : "觀察"}</button>${statusBox(p)}</div>`;
  return h;
}

/* 2-6 心聲卡 */
function voiceView(p) {
  // 心聲卡寫本組產品，2-7 整理需求時才對得上來源；老師沒先設定時，由這組的代表替全組選一次，選好全組才開始寫
  const v = val(p), gp = product(), prod = gp, ed = isEditor(p);
  const qs2 = VOICE_GUIDES[v.unused ? 1 : 0];
  const a = v.a || [], example = VOICE_EXAMPLES[prod];
  let h = "";
  if (!gp) {
    const rs = repSeat(p.slot);
    if (!rs) return `<div class="banner wait"><b>等老師設定你們這組的產品</b>　設定好就可以開始寫。</div>`;
    if (rs !== S.seat) return `<div class="banner info"><b>等 ${rs} 號替全組選產品</b>　先跟組員確認第 1 節選的是哪一個；${rs} 號選好後，全組一起開始寫。</div>`;
    return `<section class="card stack"><div class="banner rep"><b>由你替全組選產品</b>　先問組員：第 1 節我們選的是哪一個？大家確認了再按。選好後全組都會寫這個產品，不能自己改。</div><div class="pillset" role="group" aria-label="全組的產品">${PRODUCTS.map(name => `<button data-act="groupproduct" data-v="${esc(name)}" ${dis(isOpen(p))}>${esc(name)}</button>`).join("")}</div>${isOpen(p) ? "" : `<p class="small muted">老師按「開始」後才能選。</p>`}</section>`;
  }
  h += `<div class="banner info"><b>這張心聲卡寫的是：${esc(prod)}</b></div>`;
  h += `<p>請寫自己的經驗，不要照抄例子。每題一句即可；投影不顯示座號。</p>`;
  if (example) h += `<details class="soft"><summary>看「${esc(prod)}」的完整填寫例子</summary><ol>${example.map(t => `<li>${esc(t)}</li>`).join("")}</ol></details>`;
  h += `<label class="row"><input type="checkbox" id="v-unused" data-act="unused" ${v.unused ? "checked" : ""} ${dis(ed)}> 我沒用過「${esc(prod)}」，改寫觀察或想問的問題</label>`;
  h += qs2.map((q, i) => `<div><label class="lab" for="v-${i}">${i + 1}. ${esc(q)}${v.unused && i === 2 ? `<span class="chip warn">這一題是猜測，還要查證</span>` : ""}</label><textarea id="v-${i}" data-bind="voice" data-i="${i}" placeholder="${esc(VOICE_STARTERS[v.unused ? 1 : 0][i])}" ${dis(ed)}>${esc(a[i] || "")}</textarea></div>`).join("");
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && [0, 1, 2].every(i => (a[i] || "").trim()))}>送出「${esc(prod)}」心聲卡</button>${statusBox(p)}</div>`;
  return h;
}

/* 2-7 唸卡、抽卡、整理需求 */
function cardsView(p) {
  const s = ps(p), seg = s.seg || 1, row = server(p) || {}, d = row.data || {};
  const cards = Array.isArray(d.cards) ? d.cards.map(c => /^\d+$/.test(String(c)) ? Number(c) : 0) : [];
  let h = activityGuide(seg === 1 ? "cards1" : "cards2", lessonV2(lessonNo()));
  if (seg === 2) h += `<details><summary>查看同組心聲卡與抽到的角色卡（參考資料）</summary>`;
  h += `<div class="card stack"><h2 style="font-size:1.1rem">我們組的心聲卡（${S.voices.length} 張）</h2>`;
  h += S.voices.length ? S.voices.map((vc, i) => `<div class="voicecard"><b>卡 ${i + 1}</b>${vc.unused ? `<span class="chip warn" style="margin-left:6px">沒用過</span>` : ""}<br>${(vc.a || []).map((x, k) => `${esc(x)}${vc.unused && k === 2 ? `<span class="chip warn">猜的</span>` : ""}`).join("<br>")}</div>`).join("")
    : `<p class="muted small">還沒有心聲卡。</p>`;
  h += `</div>`;
  const repA = repSeat(p.slot), canA = isOpen(p) && iAmRep(p.slot) && seg === 1;
  h += `<div class="card stack"><h2 style="font-size:1.1rem">角色卡</h2><p class="small muted">由 ${repA} 號唸卡，唸完按「抽卡」，抽兩張角色卡。</p>`;
  if (!cards.length) h += seg === 1 ? `<button class="btn gold" data-act="draw" ${dis(canA)}>抽卡</button>` : `<p class="muted small">這組沒有抽角色卡。</p>`;
  else {
    h += `<div class="rolecards">${cards.map(c => { const rc = roleCard(c); return `<div class="rolecard"><h3>${esc(rc.name)}</h3><div>${esc(rc.say)}</div><div class="small"><b>想一想：</b>${esc(rc.think)}</div>${rc.img ? img(rc.img) : ""}<div class="note">${ROLE_NOTE}</div></div>`; }).join("")}</div>`;
    if (d.swap) h += `<p class="small muted">已換過一次卡（${esc(roleCard(d.swap.from).name)} → ${esc(roleCard(d.swap.to).name)}）</p>`;
    else if (canA) {
      const sw = S.local[dkey(p, "swap")] || { card: "", reason: "", other: "" };
      h += `<details class="box"><summary>真的用不上？換一張（每組限一次）</summary><div class="stack" style="margin-top:8px">
        <select id="sw-card" aria-label="要換掉的角色卡" data-bind="swap" data-k="card"><option value="">要換掉哪一張？</option>${cards.map(c => `<option value="${c}" ${String(sw.card) === String(c) ? "selected" : ""}>${esc(roleCard(c).name)}</option>`).join("")}</select>
        <select id="sw-reason" aria-label="換卡原因" data-bind="swap" data-k="reason"><option value="">換卡原因</option>${["這個情境不會用到這個產品", "其他"].map(r => `<option ${sw.reason === r ? "selected" : ""}>${r}</option>`).join("")}</select>
        ${sw.reason === "其他" ? `<input type="text" id="sw-other" aria-label="其他換卡原因" data-bind="swap" data-k="other" placeholder="其他原因" value="${esc(sw.other)}">` : ""}
        <button class="btn" data-act="swap" ${dis(sw.card && sw.reason && (sw.reason !== "其他" || sw.other.trim()))}>換一張</button></div></details>`;
    }
  }
  h += `</div>`;
  if (seg === 2) h += `</details>`;
  // 第二段：整理需求
  const repB = repSeat(p.slot2);
  h += `<div class="card stack"><h2 style="font-size:1.1rem">需求清單（至少 1 條）</h2>`;
  if (seg < 2) { h += `<p class="muted small">等老師進到第二段，由 ${repB} 號整理需求。</p></div>`; return h; }
  const ed = isEditor(p, "needs");
  if (p.claim) { const labels = [...S.voices.map((_, i) => `心聲卡 ${i + 1}`), ...cards.map(c => roleCard(c).name.split(" ")[0] + " 角色卡")]; if (labels.length) h += claimNote(labels.length, "", "每人至少把一張卡轉寫成一條需求：誰、在什麼情況下、需要什麼，標出來源。輪流念出來，大家一起問「這條是哪張卡說的？還是我們猜的？」送出代表打進清單。", labels); }
  h += memberNote(p, p.slot2);
  const needs = val(p, "needs") || [];
  const list = needs.length ? needs : [{}, {}, {}];
  // 只是先擺三條空白給代表填：不寫進這台的草稿，否則沒打字也會被當成沒同步的修改存上去
  if (!needs.length && ed) S.local[dkey(p, "needs")] = list;
  h += list.map((n, i) => {
    const src = n.src || {};
    return `<div class="needrow"><b>第 ${i + 1} 條</b>
      <input type="text" id="n-${i}-who" aria-label="需求 ${i + 1}，誰" data-bind="need" data-i="${i}" data-k="who" placeholder="誰：例如 上課一整天的學生" value="${esc(n.who || "")}" ${dis(ed)}>
      <input type="text" id="n-${i}-when" aria-label="需求 ${i + 1}，在什麼情況下" data-bind="need" data-i="${i}" data-k="when" placeholder="在什麼情況下：例如 下午在座位上" value="${esc(n.when || "")}" ${dis(ed)}>
      <input type="text" id="n-${i}-need" aria-label="需求 ${i + 1}，需要什麼" data-bind="need" data-i="${i}" data-k="need" placeholder="需要什麼：寫需要，不要只寫功能名稱" value="${esc(n.need || "")}" ${dis(ed)}>
      <div class="small muted">來源（可複選）</div>
      <div class="srcset" role="group" aria-label="需求 ${i + 1} 的來源，可以複選">
        ${S.voices.map((_, k) => `<label><input type="checkbox" data-act="src" data-i="${i}" data-t="voice" data-v="${k + 1}" ${(src.voice || []).includes(k + 1) ? "checked" : ""} ${dis(ed)}>心聲卡 ${k + 1}</label>`).join("")}
        ${cards.map(c => `<label><input type="checkbox" data-act="src" data-i="${i}" data-t="role" data-v="${c}" ${(src.role || []).includes(c) ? "checked" : ""} ${dis(ed)}>${esc(roleCard(c).name)}</label>`).join("")}
        <label><input type="checkbox" data-act="src" data-i="${i}" data-t="glove" ${src.glove ? "checked" : ""} ${dis(ed)}>手套挑戰</label>
        <label><input type="checkbox" data-act="src" data-i="${i}" data-t="guess" ${src.guess ? "checked" : ""} ${dis(ed)}>自己猜的</label>
      </div></div>`;
  }).join("");
  if (ed) h += `<button class="btn ghost" data-act="addneed">＋ 再加一條</button>`;
  const filled = list.filter(n => (n.who || "").trim() && (n.need || "").trim());
  h += `<div class="row"><button class="btn go" data-act="sendpart" data-part="needs" ${dis(ed && filled.length >= 1)}>送出需求清單</button>${statusBox(p, "needs")}</div></div>`;
  return h;
}

/* 2-8 AI 比對 */
function aiView(p) {
  const row = server(p) || {}, d = row.data || {}, prod = product();
  const sai = d.ai || {};
  let h = "";
  h += activityGuide("ai", lessonV2(lessonNo()));
  const own = S.grp.find(r => r.page === "2-7");
  const ownNeeds = own && own.data && own.data.needs || [];
  if (ownNeeds.length) h += `<details open><summary>我們上一頁整理的需求（拿來比對）</summary>${ownNeeds.map(n => `<div class="soft">${esc(n.who)}・${esc(n.when)}：${esc(n.need)}</div>`).join("")}</details>`;
  const aiS = aiSeat();
  if (iAmAI() && !sai.handed) {
    const ai = val(p, "ai") || {};
    const prompt = fillProduct(p.prompt, prod);
    const gurl = geminiLink(S.session.state);
    if (!prod) h += `<div class="banner wait"><b>還不知道你們這組的產品</b>　問法裡的〔產品〕要先換成你們的產品。請舉手請老師在控制台設定，設定好這裡會自動更新。</div>`;
    const lines = ai.lines || parseAILines(ai.raw);
    h += `<div class="card stack"><h2 style="font-size:1.1rem">AI 操作員（你）</h2>
      <div class="soft" id="ai-prompt">${esc(prompt)}</div>
      <div class="row"><button class="btn" data-act="copy" data-text="${esc(prompt)}" ${dis(!!prod)}>複製問法</button><a class="btn primary" href="${esc(gurl || "https://gemini.google.com/app")}" target="_blank" rel="noopener" style="text-decoration:none">${gurl ? "開啟老師指定的 Gemini" : "開啟 Gemini"}（新分頁）</a></div>
      <p class="small muted">在 Gemini 貼上問法 → 複製回答 → 按上方分頁切回這裡，貼進下面。不要在 Gemini 輸入姓名、座號、照片。</p>
      <label class="lab" for="ai-raw">AI 回答區</label><textarea id="ai-raw" data-bind="airaw" style="min-height:140px" placeholder="把 Gemini 的回答貼在這裡" ${dis(isEditor(p, "ai"))}>${esc(ai.raw || "")}</textarea>
      ${lines.length ? `<div class="small muted">網站拆成 ${lines.length} 條。刪掉不是需求的行（例如開頭說明、總結句）：</div>${lines.map((l, i) => `<div class="ailine"><span>${esc(l)}</span><button class="btn ghost sm" data-act="aidel" data-i="${i}" aria-label="刪掉第 ${i + 1} 條" ${dis(isEditor(p, "ai"))}>刪掉</button></div>`).join("")}` : ""}
      <div class="sticky-act"><button class="btn go block" data-act="hand" ${dis(isEditor(p, "ai") && lines.length)}>交給全組判斷</button></div>
      ${statusBox(p, "ai")}</div>`;
  } else if (!sai.handed) {
    const lines = sai.lines || parseAILines(sai.raw);
    h += `<div class="banner wait">等 AI 操作員（${aiS} 號）問 Gemini，再把回答貼回來。</div>`;
    if (p.claim) h += `<div class="banner claim"><b>先預測</b>　AI 會多列哪一條我們沒想到的？說給組員聽，等一下對對看。</div>`;
    if (lines.length) h += `<div class="stack">${lines.map(l => `<div class="soft small">${esc(l)}</div>`).join("")}</div>`;
    if (sai.backup) h += `<p class="small muted">老師已貼上備用回答。</p>`;
  }
  if (sai.handed) {
    const lines = sai.lines || [];
    const ed = isEditor(p, "judge");
    const j = val(p, "judge") || {};
    h += memberNote(p);
    if (p.claim) h += claimNote(lines.length, "條", "自己先判斷有沒有想到、有沒有根據，再全組合議，由送出代表標上去。");
    if (sai.backup) h += `<p class="small muted">這是老師貼上的備用回答${prod ? "" : "，請先把產品名稱換成你們的產品再判斷"}。</p>`;
    h += lines.map((l, i) => {
      const r = j[l] || {};
      return `<div class="jrow"><div>${i + 1}．${esc(l)}</div>
        <div class="row small"><span style="min-width:8em">我們有想到嗎</span><div class="pillset" role="group" aria-label="第 ${i + 1} 條，我們有想到嗎">${["有", "沒有"].map(x => `<button data-act="aij" data-l="${esc(l)}" data-k="t" data-v="${x}" aria-pressed="${r.t === x}" ${dis(ed)}>${x}</button>`).join("")}</div></div>
        <div class="row small"><span style="min-width:8em">有根據嗎</span></div>
        <div class="color3" role="group" aria-label="第 ${i + 1} 條，有根據嗎">${Object.entries(COLORS).map(([k, c]) => `<button class="c-${k}" data-act="aij" data-l="${esc(l)}" data-k="c" data-v="${k}" aria-pressed="${r.c === k}" ${dis(ed)}>${c.label}　${c.name}</button>`).join("")}</div></div>`;
    }).join("");
    const complete = lines.length && lines.every(l => j[l] && j[l].t && j[l].c);
    h += `<div class="row"><button class="btn go" data-act="sendpart" data-part="judge" ${dis(ed && complete)}>送出判斷</button>${statusBox(p, "judge")}</div>`;
  }
  return h;
}

/* 2-9 三色牌 */
function colorsLegend() { return `<div class="stack small">${Object.entries(COLORS).map(([k, c]) => `<div><span class="dot ${k}"></span> <b>${c.label}（${c.name}）</b>：${esc(c.desc)}</div>`).join("")}<div class="muted">兩種顏色都說得通時，選一個並寫出理由。顏色不是重點，說得出依據才是。</div></div>`; }
function triView(p) {
  const v = val(p), ed = isEditor(p);
  let h = `<div class="banner info">每個人各自選一個顏色，寫一句理由，再送出。先自己判斷，再聽同學的想法。</div>`;
  h += `<div class="soft" style="font-size:1.1rem"><b>待判斷的句子：</b>「${esc(p.quote)}」</div>`;
  h += `<div class="banner wait small"><b>證據：</b>${esc(p.evidence.text)}（看投影）</div>`;
  h += colorsLegend();
  h += `<div class="color3" role="group" aria-label="選一個顏色">${Object.entries(COLORS).map(([k, c]) => `<button class="c-${k}" data-act="tri" data-v="${k}" aria-pressed="${v.c === k}" ${dis(ed)}>${c.label}　${c.name}</button>`).join("")}</div>`;
  h += `<label class="lab" for="tri-why">依據（一句）</label><textarea id="tri-why" data-bind="triwhy" ${dis(ed)}>${esc(v.why || "")}</textarea>`;
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && v.c && (v.why || "").trim())}>送出</button>${statusBox(p)}</div>`;
  return h;
}
/* 2-10 最值得討論的一條 */
function pickView(p) {
  const v = val(p), ed = isEditor(p);
  const ai = ((S.grp.find(r => r.page === "2-8") || {}).data || {}).ai || {};
  const lines = ai.lines || [];
  let h = memberNote(p);
  if (!lines.length) return h + `<div class="banner wait">你們組在 2-8 還沒有 AI 的條列。</div>`;
  h += `<div class="stack" role="radiogroup" aria-label="${esc(p.title)}">${lines.map((l, i) => `<label class="soft row" style="cursor:pointer"><input type="radio" name="pick" data-act="pickl" data-v="${esc(l)}" ${v.line === l ? "checked" : ""} ${dis(ed)}> <span style="flex:1">${esc(l)}</span></label>`).join("")}</div>`;
  h += `<div class="color3" role="group" aria-label="選一個顏色">${Object.entries(COLORS).map(([k, c]) => `<button class="c-${k}" data-act="pickc" data-v="${k}" aria-pressed="${v.c === k}" ${dis(ed)}>${c.label}　${c.name}</button>`).join("")}</div>`;
  h += `<label class="lab" for="pick-why">依據</label><textarea id="pick-why" data-bind="pickwhy" ${dis(ed)}>${esc(v.why || "")}</textarea>`;
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && v.line && v.c && (v.why || "").trim())}>送到投影</button>${statusBox(p)}</div>`;
  return h;
}

/* ---------- 四學版新增的頁面 ---------- */
/* 本節組內角色 */
function rolesView(p) {
  const seats = mySeats(), m = myRoleMap(), mine = m[S.seat] || [];
  let h = `<section class="role-me"><span>你這節的角色</span><h2>${esc(roleNames(mine, lessonNo()))}</h2>${mine.map(k => `<p><b>${esc(roleInfo(k, lessonNo()).name)}</b>　${esc(roleInfo(k, lessonNo()).job)}</p>`).join("")}</section>`;
  h += `<div class="card stack"><b>第 ${S.group} 組的角色</b>${seats.map(s => `<div class="role-row ${s === S.seat ? "me" : ""}"><b>${s} 號</b><span>${esc(roleNames(m[s], lessonNo()))}</span></div>`).join("")}</div>`;
  h += `<p class="small muted">小組題都由送出代表按送出，其他人是組員，每一題都有自己負責的部分。下一節換人。</p>`;
  return h;
}

/* WSQ 自學單 */
function gameCards(p) {
  const f = S.flip[p.id] || [];
  return `<section class="gcards"><h2>做一款遊戲的六張卡<span class="small muted">　點卡片翻面，看它對應課本的哪個階段</span></h2><div class="gcard-grid" role="group" aria-label="做一款遊戲的六張卡">${p.cards.map(([a, b], i) => `<button class="gcard ${f.includes(i) ? "flipped" : ""}" data-act="flip" data-i="${i}" aria-pressed="${f.includes(i)}"><span class="gc-n">${i + 1}</span><span class="gc-a">${esc(a)}</span><span class="gc-b">${f.includes(i) ? esc(b) : "點我翻面"}</span></button>`).join("")}</div><p class="small muted">只是比喻：遊戲上線後還能一直更新，實體產品量產後就很難改。最後要回到課本定義。</p></section>`;
}
function wsqFilled(it, x) {
  if (it.kind === "order6") return Array.isArray(x) && x.length === 6 && x.every(Boolean);
  if (it.kind === "stagepair") return !!(x && x.stage && String(x.text || "").trim());
  return !!String(x || "").trim();
}
function wsqComplete(p, v) { return p.sections.every(sec => sec.items.every(it => it.optionalItem || wsqFilled(it, v[it.key]))); }
function wsqItem(p, it, v, ed) {
  const x = v[it.key], id = `wq-${it.key}`;
  const lab = `<label class="lab" for="${id}">${esc(it.label)}${it.optionalItem ? `<span class="chip">可不寫</span>` : ""}${it.qwall ? `<span class="chip qw">Q 牆</span>` : ""}</label>`;
  if (it.kind === "text") return `<div>${lab}<input type="text" id="${id}" data-bind="wsq" data-k="${it.key}" placeholder="${esc(it.placeholder || "")}" value="${esc(x || "")}" ${dis(ed)}></div>`;
  if (it.kind === "area") return `<div>${lab}<textarea id="${id}" data-bind="wsq" data-k="${it.key}" placeholder="${esc(it.placeholder || "")}" ${dis(ed)}>${esc(x || "")}</textarea></div>`;
  if (it.kind === "choice") return `<div>${lab.replace(`for="${id}"`, `id="${id}-lab"`)}<div class="pillset" role="group" aria-labelledby="${id}-lab">${it.options.map(o => `<button data-act="wsqc" data-k="${it.key}" data-v="${esc(o)}" aria-pressed="${x === o}" ${dis(ed)}>${esc(o)}</button>`).join("")}</div></div>`;
  if (it.kind === "order6") {
    const a = Array.isArray(x) ? x : [null, null, null, null, null, null];
    const pool = seededShuffle(STAGES, CODE + ":w" + S.seat + it.key).filter(n => !a.includes(n));
    return `<div role="group" aria-labelledby="${id}-lab">${lab.replace(`for="${id}"`, `id="${id}-lab"`)}<div class="sort-pool">${pool.length ? pool.map(n => `<button class="namecard" data-act="wsqo" data-k="${it.key}" data-n="${n}" ${dis(ed)}>${n}</button>`).join("") : `<span class="muted small">都放好了，點格子可以拿回來</span>`}</div>
      <div class="order6">${a.map((n, i) => `<button class="nm ${n ? "filled" : ""}" data-act="wsqou" data-k="${it.key}" data-i="${i}" aria-label="第 ${i + 1} 格：${n || "還沒放"}" ${dis(ed && n)}><i>${i + 1}</i>${n || "？"}</button>`).join("<span>→</span>")}</div></div>`;
  }
  if (it.kind === "stagepair") {
    const o = x || {};
    return `<div class="stagepair"><select id="${id}" data-bind="wsqsp" data-k="${it.key}" data-f="stage" aria-label="${esc(it.label)}：選階段" ${dis(ed)}><option value="">選一個階段…</option>${STAGES.map(s => `<option ${o.stage === s ? "selected" : ""}>${s}</option>`).join("")}</select><input type="text" id="${id}-t" aria-label="${esc(it.label)}：這個階段要做什麼" data-bind="wsqsp" data-k="${it.key}" data-f="text" placeholder="這個階段要做什麼（用自己的話）" value="${esc(o.text || "")}" ${dis(ed)}></div>`;
  }
  return "";
}
function wsqView(p) {
  const v = val(p), ed = isEditor(p);
  let h = `<div class="banner info"><b>先自己做</b>　自己讀${p.book ? `${esc(p.book)}` : "課本"}、自己寫，寫完按「送出」。想問的問題會貼到 Q 牆（不顯示座號）。</div>`;
  if (p.cards) h += gameCards(p);
  if (p.defs) h += `<details class="box ref"><summary>課本怎麼說：以手機為例（p.34–36）</summary>${defsHTML()}</details>`;
  p.sections.forEach((sec, si) => {
    h += `<section class="wsq-sec"><h2><span class="wsq-tag t-${sec.tag}">${si + 1}</span>${esc(sec.title)}</h2><p class="small muted">${esc(sec.task)}</p><div class="stack">${sec.items.map(it => wsqItem(p, it, v, ed)).join("")}</div></section>`;
  });
  const ok = wsqComplete(p, v);
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && ok)}>送出</button>${statusBox(p)}</div>`;
  if (ed && !ok) h += `<p class="small muted">標「可不寫」以外的題目都寫了，才能送出。</p>`;
  return h;
}

/* Q 牆：學生看投影；自己的提問列在這裡 */
function qwallView(p) {
  const src = pageById(lessonNo(), p.from), row = S.mine.find(r => r.page === p.from), d = (row && (row.sent || row.data)) || {};
  const mine = src ? src.sections.flatMap(s => s.items.filter(i => i.qwall)).map(i => String(d[i.key] || "").trim()).filter(Boolean) : [];
  let h = `<div class="banner info"><b>看投影</b>　老師正在回答 Q 牆上的提問。聽到跟你有關的，記下來。</div>`;
  h += mine.length ? `<div class="card stack"><b>你在 ${esc(p.from)} 送出的提問</b>${mine.map(t => `<div class="soft">${esc(t)}</div>`).join("")}</div>` : `<p class="small muted">你在 ${esc(p.from)} 沒有送出提問。</p>`;
  return h;
}

/* 排序賽第一步：每人先自己排 */
function presortView(p) {
  const v = val(p), ed = isEditor(p);
  const order = Array.isArray(v.order) ? v.order : [null, null, null, null, null, null];
  const pool = seededShuffle(STAGES, CODE + ":p" + S.seat).filter(n => !order.includes(n));
  let h = `<p>${esc(p.help)}</p>`;
  h += `<div class="sort-pool" role="group" aria-label="還沒放的名稱卡">${pool.length ? pool.map(n => `<button class="namecard" data-act="pick" data-n="${n}" ${dis(ed)}>${n}</button>`).join("") : `<span class="muted small">名稱卡都放好了</span>`}</div>`;
  h += `<div class="sort-slots">${order.map((n, i) => `<div class="sort-slot"><span class="n">${i + 1}</span><div class="box"><button class="nm ${n ? "filled" : ""}" data-act="unpick" data-i="${i}" ${n ? `aria-label="第 ${i + 1} 格：${esc(n)}"` : ""} ${dis(ed && n)}>${n || `第 ${i + 1} 個階段`}</button></div></div>`).join("")}</div>`;
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && order.every(Boolean))}>送出我排的順序</button>${statusBox(p)}</div>`;
  h += `<p class="small muted">送出後不會告訴你對錯。拿平板跟組員比，排得不一樣的位置，說得出課本依據才能改。</p>`;
  return h;
}

/* 量規互評：評隔壁組，也被另一組評 */
function rubricView(p) {
  const v = val(p), ed = isEditor(p), G = groupIds(S.session.groups || {});
  const to = partnerGroups(G)[S.group], from = reviewedBy(G, S.group);
  const stars = Array.isArray(v.stars) ? v.stars : p.items.map(() => 0);
  let h = memberNote(p);
  if (!to) return h + `<div class="banner wait">這堂課只有一組，沒有隔壁組可以互評。</div>`;
  h += `<div class="banner claim"><b>你們評第 ${to} 組</b>　${from === to ? `兩組交換平板` : `第 ${from} 組會來看你們的計畫；你們去看第 ${to} 組的`}，看 ${esc(p.target)} 的六階段計畫，三項各給 1～3 顆星，再留一句建議。只用來回饋、不計分。</div>`;
  const own = S.grp.find(r => r.page === p.target), d = (own && (own.sent || own.data)) || {};
  h += `<details class="box" open><summary>我們的計畫（給第 ${from} 組看）</summary>${d.product ? `<div class="stack" style="margin-top:8px"><div class="soft"><b>${esc(productText(d.product))}</b>　${esc(d.pain || "")}</div>${STAGES.map((s, i) => `<div class="small"><b>${i + 1} ${s}</b>　${esc((d.stages || [])[i] || "（沒寫）")}</div>`).join("")}</div>` : `<p class="small muted">你們組還沒有送出 ${esc(p.target)}。</p>`}</details>`;
  h += `<div class="card stack"><h2 style="font-size:1.1rem">給第 ${to} 組的星星</h2>${p.items.map((it, i) => `<div class="star-row"><span>${esc(it)}</span><div class="stars" role="group" aria-label="${esc(it)}">${[1, 2, 3].map(n => `<button data-act="star" data-i="${i}" data-v="${n}" aria-pressed="${stars[i] >= n}" aria-label="${n} 顆星" ${dis(ed)}>${stars[i] >= n ? "★" : "☆"}</button>`).join("")}</div></div>`).join("")}
    <label class="lab" for="rb-sug">${esc(p.suggest)}</label><textarea id="rb-sug" data-bind="rsug" placeholder="${esc(p.suggest)}" ${dis(ed)}>${esc(v.suggest || "")}</textarea></div>`;
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && stars.every(n => n > 0) && (v.suggest || "").trim())}>送出給第 ${to} 組</button>${statusBox(p)}</div>`;
  if (ps(p).published) h += `<div class="banner ok">老師公布了：看投影上你們組收到的星星和建議，自己決定要不要改。</div>`;
  return h;
}

/* 需求句互診：先選我們最有把握的一條，再檢查隔壁組的一條 */
function needcheckView(p) {
  const G = groupIds(S.session.groups || {}), to = partnerGroups(G)[S.group], from = reviewedBy(G, S.group);
  const ed = isEditor(p, "pick");
  const own = S.grp.find(r => r.page === "2-7"), needs = ((own && (own.sent || own.data)) || {}).needs || [];
  const pk = val(p, "pick"), ck = val(p, "check") || {}, c = ck.c || [];
  let h = memberNote(p);
  if (!to) return h + `<div class="banner wait">這堂課只有一組，沒有隔壁組可以互診。</div>`;
  h += `<div class="card stack" role="group" aria-labelledby="nc-pick-lab"><h2 id="nc-pick-lab" style="font-size:1.1rem">① 選一條我們最有把握的需求（給第 ${from} 組檢查）</h2>`;
  h += needs.length ? needs.map((n, i) => `<label class="soft row" style="cursor:pointer"><input type="radio" name="ncp" data-act="ncpick" data-i="${i}" ${pk === i ? "checked" : ""} ${dis(ed)}> <span style="flex:1">${esc(n.who || "")}・${esc(n.when || "")}：${esc(n.need || "")}</span></label>`).join("")
    : `<p class="small muted">你們組在 2-7 還沒有需求清單。</p>`;
  h += `<div class="row"><button class="btn go" data-act="sendpart" data-part="pick" ${dis(ed && typeof pk === "number")}>送到投影</button>${statusBox(p, "pick")}</div></div>`;
  h += `<div class="card stack" role="group" aria-labelledby="nc-check-lab"><h2 id="nc-check-lab" style="font-size:1.1rem">② 檢查第 ${to} 組的需求句（看投影上第 ${to} 組那一條）</h2>${p.checks.map((t, i) => `<label class="row"><input type="checkbox" data-act="ncchk" data-i="${i}" ${c[i] ? "checked" : ""} ${dis(ed)}> ${esc(t)}</label>`).join("")}
    <label class="lab" for="nc-sug">${esc(p.suggest)}</label><input type="text" id="nc-sug" data-bind="ncsug" placeholder="例如：「什麼情況」可以寫得更具體" value="${esc(ck.suggest || "")}" ${dis(ed)}>
    <div class="row"><button class="btn go" data-act="sendpart" data-part="check" ${dis(ed && (ck.suggest || "").trim())}>送出檢查</button>${statusBox(p, "check")}</div></div>`;
  if (ps(p).published) h += `<div class="banner ok">老師公布了：看投影上隔壁組給你們的勾和建議。</div>`;
  return h;
}

/* 自主學習規劃單（個人，只有老師看） */
function surveyView(p) {
  const v = val(p), ed = isEditor(p);
  let h = `<div class="banner info">每人自己填，只有老師看得到，沒有對錯。</div>`;
  h += p.items.map(it => {
    const x = v[it.key];
    if (it.kind === "radio") return `<div><div class="lab" id="sv-${it.key}-lab">${esc(it.label)}</div><div class="stack" role="group" aria-labelledby="sv-${it.key}-lab">${it.options.map(o => `<button class="opt" data-act="svr" data-k="${it.key}" data-v="${esc(o)}" aria-pressed="${x === o}" ${dis(ed)}>${esc(o)}</button>`).join("")}</div></div>`;
    if (it.kind === "check") { const a = x || []; return `<div><div class="lab" id="sv-${it.key}-lab">${esc(it.label)}</div><div class="stack" role="group" aria-labelledby="sv-${it.key}-lab">${it.options.map((o, i) => `<label class="soft row" style="cursor:pointer"><input type="checkbox" data-act="svc" data-k="${it.key}" data-i="${i}" ${a.includes(o) ? "checked" : ""} ${dis(ed)}> <span style="flex:1">${esc(o)}</span></label>`).join("")}</div></div>`; }
    return `<div><label class="lab" for="sv-${it.key}">${esc(it.label)}</label><textarea id="sv-${it.key}" data-bind="svt" data-k="${it.key}" placeholder="${esc(it.placeholder || "")}" ${dis(ed)}>${esc(x || "")}</textarea></div>`;
  }).join("");
  const ok = p.items.every(it => it.kind === "check" ? (v[it.key] || []).length : String(v[it.key] || "").trim());
  h += `<div class="row"><button class="btn go" data-act="send" ${dis(ed && ok)}>送出規劃單</button>${statusBox(p)}</div>`;
  return h;
}

/* ---------- 登入畫面 ---------- */
function codeView() {
  // 剛下課：沿用封面卡說明這堂課結束了，下面照樣可以輸入下一堂的代碼
  const ended = S.ended ? coverCard(S.ended.lesson, S.ended.label, `<div class="cv-ok">這堂課結束了<br><span>已經送出的作答都留在老師那邊。要再進課堂，請輸入投影上的代碼。</span></div>`) : "";
  return `<div class="st-main">${ended}<div class="login-box"${ended ? ` style="margin-top:0"` : ""}><h1>課堂登入</h1>
    <label class="lab" for="code-in">輸入投影上的課堂代碼（4 位數）</label>
    <input type="text" inputmode="numeric" id="code-in" data-bind="code" maxlength="4" value="${esc(S.codeInput)}" autocomplete="off">
    ${S.msg ? `<div class="banner bad" role="alert">${esc(S.msg)}</div>` : ""}
    <button class="btn primary block" data-act="code" ${dis(S.codeInput.length === 4)}>下一步</button></div></div>`;
}
function seatView() {
  const allowed = sessionSeatNumbers(S.session);
  return `<div class="st-main st-seat">${coverCard(S.session.lesson, S.session.label)}<div class="login-box">
    <h1><label for="seat-in">輸入你的座號</label></h1>
    <p class="muted small">課堂代碼 ${esc(CODE)}・輸入座號後按 Enter，或點選下方座號再登入。</p>
    <div class="seat-entry">
      <input type="text" inputmode="numeric" id="seat-in" data-bind="seat" maxlength="3" value="${esc(S.seatInput)}" autocomplete="off" placeholder="座號">
      <button class="btn primary" data-act="join" ${dis(allowed.includes(+S.seatInput))}>登入</button>
    </div>
    ${S.msg ? `<div class="banner bad" role="alert">${esc(S.msg)}</div>` : ""}
    <div class="roster-grid" role="group" aria-label="點選座號">${allowed.map(n=>`<button data-act="chooseseat" data-v="${n}" aria-pressed="${+S.seatInput===n}">${n}</button>`).join("")}</div>
    <p class="small muted">找不到座號？請老師確認今天的出席名單。</p>
    <button class="btn ghost sm" data-act="changecode">換一個課堂代碼</button></div></div>`;
}

/* 登入沒成功：照原因告訴學生下一步（自己再按一次，或找老師） */
function joinError(r) {
  const e = r && r.error || "NETWORK";
  if (e === "BAD_SEAT") return "這個座號不在今天的出席名單，請確認或請老師協助。";
  if (e === "NETWORK") return "網路不穩，還沒登入。等幾秒再按一次「登入」。";
  return "登入沒有成功。再按一次「登入」，還是不行就舉手找老師。";
}
/* 自動複製不成功：幫學生把問法選起來，平板長按就能複製 */
function selectPrompt() {
  const el = document.getElementById("ai-prompt");
  if (!el) return false;
  try {
    const rg = document.createRange(); rg.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
    return true;
  } catch (err) { return false; }
}

/* ---------- 事件 ---------- */
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" || composing || e.isComposing || e.repeat) return;
  const action = e.target.id === "code-in" ? "code" : e.target.id === "seat-in" ? "join" : null;
  if (!action) return;
  e.preventDefault();
  document.querySelector(`[data-act="${action}"]`)?.click();
});
/* 按鈕 data-act="名稱" 對到動作表裡的同名函式。按下去依序查三張：不必上課中的 S_ENTRY、不讀草稿的 S_PAGE、會讀寫作答的 S_ANSWER。
   參數都是按下當下的值；只認表裡自己的名稱，constructor 這類物件本來就有的不算。 */
const hasAct = (table, name) => Object.prototype.hasOwnProperty.call(table, name);
const S_ENTRY = {
  // 斷網時整頁重整可能連原本的畫面都沒了：改成重新連一次
  reload() { if (typeof navigator !== "undefined" && navigator.onLine === false) { loadingAt = 0; slowShown = false; poll(); render(true); return; } location.reload(); },
  passretry() { S.phase = "loading"; render(true); poll(); },
  code() { switchClass(S.codeInput); poll(); },
  changecode() { KEY = ""; LS.del("lesson-class"); switchClass(""); },
  chooseseat({ t }) {
    S.seatInput = t.dataset.v;
    S.msg = "";
    lastHTML = "";
    render(true);
    document.querySelector('[data-act="join"]')?.focus();
  },
  async join({ t, login }) {
    t.disabled = true;
    const r = await rpc("lesson_join", { p_code: CODE, p_seat: +S.seatInput, p_device: DEVICE });
    if (login !== generation) return;
    if (r && r.ok) {
      // 登入成功後，登入前查到的座號狀態已不適用。
      generation++; pollFlight = null;
      S.msg = ""; poll();
    }
    else { lastHTML = ""; S.msg = joinError(r); render(true); }
  }
};
const S_PAGE = {
  linger({ t }) { S.linger = t.dataset.page; S.lastPage = S.linger; render(true); window.scrollTo(0, 0); },
  // 課後頁翻頁：換頁走原本輪詢的路，打到一半的字照樣會存
  async passgo({ t }) { AFTER.go(t.dataset.page); await poll(); },
  passkeep({ p }) { settleClash(p, true); },
  passtake({ p }) { settleClash(p, false); },
  unlinger() { S.linger = null; S.lastPage = effPageId(); render(true); window.scrollTo(0, 0); },
  async copy({ t }) {
    const txt = t.dataset.text;
    try { await navigator.clipboard.writeText(txt); toast("已複製問法"); }
    catch (err) { toast(selectPrompt() ? "已經幫你選好文字。平板長按選起來的字再點「複製」；有鍵盤就按 Ctrl＋C。" : "沒有複製成功。請把上面的問法選起來：平板長按再點「複製」，有鍵盤就按 Ctrl＋C。"); }
  },
  async tool({ t, p }) { const tool = p.type === "login" ? loginTool() : toolOf(p); if (tool && tool.studentClick) await tool.studentClick(p, t, SAPI); }
};
// 手套挑戰的紀錄（glove）和卡住的原因（glovec）共用
function gloveAnswer({ a, t, p, v }) {
  // 本輪操作者填的紀錄自動記 op: true，老師和統計分得出是操作者自己說的
  const r = +t.dataset.r, k = "r" + r, i = t.dataset.i, o = Object.assign({}, v[k]);
  if (a === "glove") { o["a" + i] = t.dataset.v; if (t.dataset.v !== "卡住了") delete o["c" + i]; }
  else { const cs = (o["c" + i] || []).filter(c => c !== t.dataset.v); if (cs.length === (o["c" + i] || []).length) cs.push(t.dataset.v); o["c" + i] = GLOVE_REASONS[+i].filter(c => cs.includes(c)); }
  if (gloveOpOf(ps(p), mySeats(), r, S.group) === S.seat) o.op = true; else delete o.op;
  v[k] = o; setVal(p, null, v); queueDraft(p); render(true);
}
const S_ANSWER = {
  vote({ t, p }) { setVal(p, null, { choice: t.dataset.v }); save(p, null, true); },
  send({ p }) { save(p, null, true); },
  sendpart({ t, p }) {
    // 需求清單只送寫了的那幾條，沒填的空格不要變成空白需求
    if (t.dataset.part === "needs") { const ns = (val(p, "needs") || []).filter(n => (n.who || "").trim() && (n.need || "").trim()); if (ns.length) setVal(p, "needs", ns); }
    save(p, t.dataset.part, true);
  },
  pick({ t, p, v }) { const i = v.order.indexOf(null); if (i >= 0) { v.order[i] = t.dataset.n; setVal(p, null, v); queueDraft(p); render(true); } },
  unpick({ t, p, v }) { v.order[+t.dataset.i] = null; setVal(p, null, v); queueDraft(p); render(true); },
  async sortsend({ p, v, key, login, stale }) {
    // 排序只有兩次機會。先等已出發的草稿，避免它晚到而清掉伺服器的 last_req。
    if (S.sortRequest?.busy) return;
    const attempt = server(p)?.attempts?.length || 0;
    const signature = JSON.stringify([key, attempt, v.order, v.desc]);
    const req = S.sortRequest?.signature === signature ? S.sortRequest.id : uid();
    const args = { p_code: CODE, p_device: DEVICE, p_order: v.order.slice(), p_desc: v.desc.slice(), p_req: req };
    S.sortRequest = { signature, id: req, busy: true };
    render(true);
    const draft = pendingSaves.get(key);
    if (draft) {
      clearTimeout(draft.timer);
      draft.timer = null;
      if (draft.last) await draft.last;
      else cancelSave(draft);
    }
    if (login !== generation) return;
    if (stale() || !isEditor(p) || (server(p)?.attempts?.length || 0) !== attempt) {
      S.sortRequest = null;
      render(true);
      return;
    }
    const r = await rpc("lesson_sort_submit", args);
    if (login !== generation) return;
    if (r?.ok && !stale()) await poll();
    if (login !== generation) return;
    S.sortRequest.busy = false;
    render(true);
    if (stale() || r?.ok) return;
    toast(r?.error === "CLOSED" ? "老師已經結束作答。" : r?.error === "NO_TRIES" ? "兩次機會已經用完。" : "送出結果尚未確認，請再按一次。");
    poll();
  },
  jv({ t, p, v }) { v.rows = v.rows || []; v.rows[+t.dataset.i] = Object.assign({}, v.rows[+t.dataset.i], { v: t.dataset.v }); setVal(p, null, v); queueDraft(p); render(true); },
  prod({ t, p, v }) { v.product = Object.assign({}, v.product, { choice: t.dataset.v }); setVal(p, null, v); queueDraft(p); render(true); },
  glove(x) { gloveAnswer(x); },
  glovec(x) { gloveAnswer(x); },
  async groupproduct({ t, p, stale }) {
    if (!confirm(`確定全組都寫「${t.dataset.v}」嗎？選好後不能自己改。`)) return;
    t.disabled = true;
    const r = await rpc("lesson_save", { p_code: CODE, p_device: DEVICE, p_page: p.id, p_kind: "g", p_part: null, p_value: { groupProduct: t.dataset.v }, p_send: true, p_req: uid(), p_slot: p.slot });
    if (stale()) return;
    if (!r || !r.ok) { t.disabled = false; toast(r && r.error === "CLOSED" ? "老師還沒按開始。" : r && r.error === "NOT_REP" ? "產品要由代表選。" : "沒有選成功，請再按一次。"); }
    poll();
  },
  unused({ t, p, v }) { v.unused = t.checked; setVal(p, null, v); queueDraft(p); render(true); },
  async draw({ t, stale }) {
    t.disabled = true;
    const r = await rpc("lesson_draw_cards", { p_code: CODE, p_device: DEVICE, p_swap: null, p_reason: null, p_req: uid() });
    if (stale()) return;
    if (!r || !r.ok) { t.disabled = false; toast("抽卡失敗，請再按一次。"); }
    poll();
  },
  async swap({ t, p, stale }) {
    const sw = S.local[dkey(p, "swap")] || {};
    t.disabled = true;
    const r = await rpc("lesson_draw_cards", { p_code: CODE, p_device: DEVICE, p_swap: +sw.card, p_reason: sw.reason === "其他" ? "其他：" + sw.other : sw.reason, p_req: uid() });
    if (stale()) return;
    if (!r || !r.ok) { t.disabled = false; toast(r && r.error === "NO_SWAP" ? "已經換過一次了。" : "換卡失敗，請再按一次。"); }
    poll();
  },
  addneed({ p }) { const n = (val(p, "needs") || []).slice(); n.push({}); setVal(p, "needs", n); queueDraft(p, "needs"); render(true); },
  src({ t, p }) {
    const n = (val(p, "needs") || []).slice(); const i = +t.dataset.i; const row = Object.assign({}, n[i]); const src = Object.assign({}, row.src);
    if (t.dataset.t === "voice" || t.dataset.t === "role") {
      const arr = (src[t.dataset.t] || []).slice(); const x = +t.dataset.v; const k = arr.indexOf(x);
      if (t.checked && k < 0) arr.push(x); if (!t.checked && k >= 0) arr.splice(k, 1); src[t.dataset.t] = arr.sort((a, b) => a - b);
    } else src[t.dataset.t] = t.checked;
    row.src = src; n[i] = row; setVal(p, "needs", n); queueDraft(p, "needs");
  },
  aidel({ t, p }) { const ai = Object.assign({}, val(p, "ai")); const lines = (ai.lines || parseAILines(ai.raw)).slice(); lines.splice(+t.dataset.i, 1); ai.lines = lines; setVal(p, "ai", ai); queueDraft(p, "ai"); render(true); },
  hand({ p }) { const ai = Object.assign({}, val(p, "ai")); ai.lines = ai.lines || parseAILines(ai.raw); ai.handed = true; setVal(p, "ai", ai); save(p, "ai", false); },
  aij({ t, p }) { const j = Object.assign({}, val(p, "judge")); const l = t.dataset.l; j[l] = Object.assign({}, j[l], { [t.dataset.k]: t.dataset.v }); setVal(p, "judge", j); queueDraft(p, "judge"); render(true); },
  tri({ t, p, v }) { v.c = t.dataset.v; setVal(p, null, v); queueDraft(p); render(true); },
  pickl({ t, p, v }) { v.line = t.dataset.v; setVal(p, null, v); queueDraft(p); render(true); },
  pickc({ t, p, v }) { v.c = t.dataset.v; setVal(p, null, v); queueDraft(p); render(true); },
  /* 四學版 */
  flip({ t, p }) { const f = (S.flip[p.id] || []).slice(), i = +t.dataset.i, k = f.indexOf(i); if (k >= 0) f.splice(k, 1); else f.push(i); S.flip[p.id] = f; render(true); },
  wsqc({ t, p, v }) { v[t.dataset.k] = t.dataset.v; setVal(p, null, v); queueDraft(p); render(true); },
  wsqo({ t, p, v }) { const a = Array.isArray(v[t.dataset.k]) ? v[t.dataset.k].slice() : [null, null, null, null, null, null]; const i = a.indexOf(null); if (i >= 0) { a[i] = t.dataset.n; v[t.dataset.k] = a; setVal(p, null, v); queueDraft(p); render(true); } },
  wsqou({ t, p, v }) { const a = (v[t.dataset.k] || []).slice(); a[+t.dataset.i] = null; v[t.dataset.k] = a; setVal(p, null, v); queueDraft(p); render(true); },
  star({ t, p, v }) { const a = (v.stars || p.items.map(() => 0)).slice(); a[+t.dataset.i] = +t.dataset.v; v.stars = a; setVal(p, null, v); queueDraft(p); render(true); },
  ncpick({ t, p }) { setVal(p, "pick", +t.dataset.i); queueDraft(p, "pick"); render(true); },
  ncchk({ t, p }) { const ck = Object.assign({}, val(p, "check")); const c = (ck.c || [false, false, false]).slice(); c[+t.dataset.i] = t.checked; ck.c = c; setVal(p, "check", ck); queueDraft(p, "check"); render(true); },
  svr({ t, p, v }) { v[t.dataset.k] = t.dataset.v; setVal(p, null, v); queueDraft(p); render(true); },
  svc({ t, p, v }) { const it = p.items.find(x => x.key === t.dataset.k), o = it.options[+t.dataset.i]; const a = (v[t.dataset.k] || []).filter(x => x !== o); if (t.checked) a.push(o); v[t.dataset.k] = it.options.filter(x => a.includes(x)); setVal(p, null, v); queueDraft(p); render(true); }
};
document.addEventListener("click", async e => {
  const t = e.target.closest("[data-act]");
  if (!t || t.disabled) return;
  const a = t.dataset.act;
  const login = generation;
  if (AFTER && (a === "code" || a === "changecode")) return; // 會動到上課用的代碼
  if (hasAct(S_ENTRY, a)) { await S_ENTRY[a]({ t, login }); return; }
  if (S.phase !== "active") return;
  const p = curPage();
  const key = dkey(p);
  const stale = () => login !== generation || key !== dkey(p);
  if (hasAct(S_PAGE, a)) { await S_PAGE[a]({ t, p }); return; }
  const v = val(p);
  fillDefaults(p, v);   // 這兩行會補預設值，不認得的動作也要走到
  if (hasAct(S_ANSWER, a)) await S_ANSWER[a]({ a, t, p, v, key, login, stale });
});
/* 欄位 data-bind="名稱"。回傳 true 表示自己存好了；其他的改完 v，由監聽最後存成草稿。不能寫成 async：Promise 不等於 true，會多存一次 */
const S_INPUT = {
  wall({ t, v }) { v.text = t.value; },
  sortdesc({ t, v }) { v.desc[+t.dataset.i] = t.value; },
  jbasis({ t, v }) { v.rows[+t.dataset.i] = Object.assign({}, v.rows[+t.dataset.i], { basis: t.value }); },
  jto({ t, v }) { v.rows[+t.dataset.i] = Object.assign({}, v.rows[+t.dataset.i], { to: t.value }); },
  jrew({ t, v }) { v.rows[+t.dataset.i] = Object.assign({}, v.rows[+t.dataset.i], { rewrite: t.value }); },
  f({ t, v }) {
    const [k, sub] = t.dataset.k.split(".");
    if (k === "product") v.product = Object.assign({}, v.product, { other: t.value });
    else if (sub !== undefined) { const arr = (v[k] || []).slice(); arr[+sub] = t.value; v[k] = arr; }
    else v[k] = t.value;
  },
  fb({ t, v }) { const a = (v.a || []).slice(); a[+t.dataset.i] = t.value; v.a = a; },
  voice({ t, v }) { const a = (v.a || []).slice(); a[+t.dataset.i] = t.value; v.a = a; },
  need({ t, p }) { const n = (val(p, "needs") || []).slice(); n[+t.dataset.i] = Object.assign({}, n[+t.dataset.i], { [t.dataset.k]: t.value }); setVal(p, "needs", n); queueDraft(p, "needs"); refreshButtons(); return true; },
  airaw({ e, t, p }) { const ai = Object.assign({}, val(p, "ai")); ai.raw = t.value; ai.lines = parseAILines(t.value); setVal(p, "ai", ai); queueDraft(p, "ai"); if (!composing && /^insertFrom(Paste|Drop)/.test(e.inputType || "")) render(true); else { pendingRender = true; refreshButtons(); } return true; },
  triwhy({ t, v }) { v.why = t.value; },
  wsq({ t, v }) { v[t.dataset.k] = t.value; },
  wsqsp({ t, v }) { v[t.dataset.k] = Object.assign({}, v[t.dataset.k], { [t.dataset.f]: t.value }); },
  rsug({ t, v }) { v.suggest = t.value; },
  svt({ t, v }) { v[t.dataset.k] = t.value; },
  fsrc({ t, v }) { const a = (v.needSrc || []).slice(); a[+t.dataset.i] = t.value; v.needSrc = a; },
  ncsug({ t, p }) { const ck = Object.assign({}, val(p, "check"), { suggest: t.value }); setVal(p, "check", ck); queueDraft(p, "check"); refreshButtons(); return true; },
  pickwhy({ t, v }) { v.why = t.value; }
};
document.addEventListener("input", e => {
  const t = e.target, b = t.dataset.bind;
  if (!b) return;
  if (b === "code") { S.codeInput = t.value.replace(/\D/g, "").slice(0, 4); if (t.value !== S.codeInput) t.value = S.codeInput; const btn = document.querySelector('[data-act="code"]'); if (btn) btn.disabled = S.codeInput.length !== 4; return; }
  if (b === "seat") { S.seatInput = t.value.replace(/\D/g, "").slice(0, 3); if (t.value !== S.seatInput) t.value = S.seatInput; const btn = document.querySelector('[data-act="join"]'); const n = +S.seatInput; if (btn) btn.disabled = !sessionSeatNumbers(S.session).includes(n);
    document.querySelectorAll('[data-act="chooseseat"]').forEach(el => el.setAttribute("aria-pressed", +el.dataset.v === n));
    return; }
  if (S.phase !== "active") return;
  const p = curPage();
  if (b === "swap") { const key = dkey(p, "swap"); const sw = Object.assign({ card: "", reason: "", other: "" }, S.local[key]); sw[t.dataset.k] = t.value; S.local[key] = sw; if (t.tagName === "SELECT") render(true); else refreshButtons(); return; }
  const v = val(p);
  fillDefaults(p, v);
  if (hasAct(S_INPUT, b) && S_INPUT[b]({ e, t, p, v }) === true) return;
  setVal(p, null, v);
  queueDraft(p, null);
  if (t.tagName === "SELECT") render(true); else refreshButtons();
});
document.addEventListener("change", e => { if (e.target.tagName === "SELECT" && e.target.dataset.bind) { /* input 已處理 */ } });
/* 打字時不重畫整頁，只更新送出按鈕能不能按 */
function refreshButtons() {
  if (composing) return;
  const p = curPage();
  const html = document.createElement("div"); html.innerHTML = body(p);
  html.querySelectorAll("button[data-act]").forEach(nb => {
    const sel = `button[data-act="${nb.dataset.act}"]${nb.dataset.part ? `[data-part="${nb.dataset.part}"]` : ""}`;
    const cur = document.querySelector(".st-main " + sel);
    if (cur && ["send", "sendpart", "sortsend", "hand", "swap"].includes(nb.dataset.act)) cur.disabled = nb.disabled;
  });
}
function toast(msg) { const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }

// 離開提醒（js/focus.js）：已登入上課中才記錄
FocusStudent.init({ ok: () => !AFTER && S.phase === "active" && !!S.session, state: () => S.session?.state, page: () => effPageId(), code: () => CODE, device: () => DEVICE });
// 同一個分頁換成（另一把）課後鑰匙：網址只變 # 後面，瀏覽器不會自己重新載入
window.addEventListener("hashchange", () => { if (AFTER || (makeupOn("pass") && /^#p=/.test(location.hash))) location.reload(); });
sweepDrafts();
render(true);
if (KEY) findClass(); else if (CODE) poll();
