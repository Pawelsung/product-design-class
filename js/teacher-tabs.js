/* 控制台「分組」「登入」「資料」三個分頁：出缺席、補交、補課與課後回看、各頁作答一覽、CSV 與重設前備份。
   載入當下只宣告；T、render、act 這些在 js/teacher.js（比這支晚載入），只能在函式裡用。 */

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
