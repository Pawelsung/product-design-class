/* 控制台「上課」分頁：提詞本、底部固定列、從下方滑出的面板、投影便條、隨機點將、作答進度。
   載入當下只宣告；T、render、act 這些在 js/teacher.js（比這支晚載入），只能在函式裡用。 */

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
