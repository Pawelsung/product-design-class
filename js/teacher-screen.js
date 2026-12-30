/* 投影畫面：每一種頁面在投影上的樣子、換頁轉場、放不下時自動分頁輪播，以及心聲牆和手套挑戰統計圖。
   每秒檢查分頁的計時器在 js/teacher.js。
   載入當下只宣告；T、render、act 這些在 js/teacher.js（比這支晚載入），只能在函式裡用。 */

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
