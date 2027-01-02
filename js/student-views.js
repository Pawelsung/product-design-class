/* 學生頁各題型的畫面（從 js/student.js 拆出來的）：投票、排序、小組表單、唸卡、AI 比對、量規互評…每一種一個 xxxView(p)，回傳 HTML。
   哪一種題型用哪一個，在 js/student.js 的 body(p)；按下去做什麼也在那裡的動作表。
   載入當下只宣告；S、val、dis 這些在 js/student.js（比這支晚載入），只能在函式裡用。
   和 js/student-view.js 不同：那支是投影的「學生畫面」，只有老師頁載入。 */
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
  h += `<div class="card stack"><h2 style="font-size:1.1rem">角色卡</h2><p class="small muted">由${repName(repA)}唸卡，唸完按「抽卡」，抽兩張角色卡。</p>`;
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
  if (seg < 2) { h += `<p class="muted small">等老師進到第二段，由${repName(repB)}整理需求。</p></div>`; return h; }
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
  const src = pageById(lessonNo(), p.from), row = S.mine.find(r => r.page === p.from);
  // 投影的 Q 牆只收送出的；寫了沒送出的另外列，不說成「送出的提問」
  const asked = d => src && d ? src.sections.flatMap(s => s.items.filter(i => i.qwall)).map(i => String(d[i.key] || "").trim()).filter(Boolean) : [];
  const mine = asked(row && row.sent), unsent = asked(row && row.data).filter(t => !mine.includes(t));
  let h = `<div class="banner info"><b>看投影</b>　老師正在回答 Q 牆上的提問。聽到跟你有關的，記下來。</div>`;
  h += mine.length ? `<div class="card stack"><b>你在 ${esc(p.from)} 送出的提問</b>${mine.map(t => `<div class="soft">${esc(t)}</div>`).join("")}</div>` : `<p class="small muted">你在 ${esc(p.from)} 沒有送出提問。</p>`;
  if (unsent.length) h += `<div class="card stack"><b>你在 ${esc(p.from)} 寫了但沒送出的提問</b><p class="small muted">沒送出的不會出現在 Q 牆上。</p>${unsent.map(t => `<div class="soft">${esc(t)}</div>`).join("")}</div>`;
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
