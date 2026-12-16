/* 學習紀錄：整班分析表（CSV）與每組學習紀錄（可列印、存 PDF）
   第 1、2 節是兩堂不同的課堂，這裡把同一班的兩堂合在一起看。 */

const REC = { loading: false, list: null, listFailed: false, sel: {}, data: {}, exporting: "", error: "", csvError: "" };

// 同一班的課堂：班級代號相同；舊課堂沒有代號時，用班級名稱比對
function recSameClass(s) {
  const me = T.session, key = (me.state || {}).classKey;
  if (key) return s.classKey === key;
  return (s.label || "").replace(/\s/g, "") === (me.class_label || "").replace(/\s/g, "");
}
async function recLoad() {
  if (REC.loading) return;
  REC.loading = true; REC.listFailed = false;
  try {
    const r = await rpc("lesson_teacher_sessions", { p_token: T.token });
    if (!Array.isArray(r)) { REC.listFailed = true; return; }
    REC.list = r.filter(recSameClass);
    [1, 2].forEach(n => {
      if (REC.sel[n] !== undefined) return;
      const cur = lessonCh(T.session.lesson) === n ? REC.list.find(s => s.id === T.sid) : null;
      // 預設用這一節最近的一堂，優先選和現在這堂同版本的（舊版配舊版、新版配新版）
      const all = REC.list.filter(s => lessonCh(s.lesson) === n).sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
      const latest = all.find(s => lessonV2(s.lesson) === lessonV2(T.session.lesson)) || all[0];
      REC.sel[n] = (cur || latest || {}).id || "";
    });
  } catch {
    REC.listFailed = true;
  } finally { REC.loading = false; render(true); }
}
function recPanel() {
  if (REC.listFailed) return `<p role="alert">無法讀取課堂清單。</p><button class="btn" data-act="recload">重新讀取清單</button>`;
  if (!REC.list) { if (!REC.loading) recLoad(); return `<p class="small muted">載入這一班的課堂中…</p>`; }
  const opt = n => {
    const list = REC.list.filter(s => lessonCh(s.lesson) === n);
    return `<label class="small">第 ${n} 節<select data-bind="recsel" data-v="${n}" ${dis(!REC.exporting)} style="margin-top:4px"><option value="">不使用</option>${list.map(s => `<option value="${s.id}" ${REC.sel[n] === s.id ? "selected" : ""}>${esc(s.label || "")}${lessonV2(s.lesson) ? "（新版）" : ""}｜${fmtDate(s.created_at)}｜代碼 ${esc(s.code)}${s.id === T.sid ? "（這一堂）" : ""}</option>`).join("")}</select></label>`;
  };
  const ok = (REC.sel[1] || REC.sel[2]) && !REC.exporting;
  return `<p class="small muted">把同一班第 1、2 節的作答合在一起。預設用每一節最近的一堂，測試用的課堂可以換掉。</p>${opt(1)}${opt(2)}
    ${REC.exporting && REC.exporting !== "csv" ? `<p role="status">讀取最新作答中…</p>` : ""}
    ${REC.error ? `<p role="alert">${esc(REC.error)}</p>` : ""}
    <button class="btn" data-act="recsheet" ${dis(ok)}>下載整班分析表（Excel 可開）</button>
    <p class="small muted">一個學生一列、一題一欄，依組別排序。小組題會填進每個組員那一列。1-5 依搶答紀錄，1-6、1-7 依最後送出的答案計分，草稿不計分。最後兩欄留給你填分數和備註。</p>
    <div class="row"><button class="btn" data-act="recgroups" data-v="teacher" ${dis(ok)}>每組學習紀錄（老師版）</button><button class="btn" data-act="recgroups" data-v="student" ${dis(ok)}>每組學習紀錄（發給學生）</button></div>
    <p class="small muted">一組一頁，可以列印或存成 PDF。老師版含每個組員的個人作答和課堂回饋；組員不同時分開列印。學生版只含已送出的小組作答、搶答結果及公布過的答案。</p>`;
}
function fmtDate(iso) { if (!iso) return ""; const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; }

/* ---- 對錯 ---- */
/* REC 以「第幾節」為單位；選到的課堂可能是舊版或新版，答案和頁面都跟著那一堂的版本 */
const recLesson = n => (REC.data[n] && REC.data[n].session.lesson) || n;
const recKey = id => privGet(T.priv, recLesson(+String(id).split("-")[0]), id) || {};
function recSort(r) {
  // 1-5 用獨立的搶答流程，正式搶答可能只有 attempts，沒有 sent。
  const at = r?.attempts || [];
  if (!at.length) return "沒有搶答";
  const i = at.findIndex(a => a.orderOk && a.descOk);
  return i >= 0 ? `第 ${at[i].n || i + 1} 次答對（${fmtSec(at[i].ms)}）` : `${at.length} 次都有錯`;
}
const judgeLabel = a => !a || !a.v ? "沒有作答" : a.v === "對" ? "放對" : a.v === "錯" ? `放錯 → ${a.to || "？"}` : "太籠統";
const judgeHit = (r, a) => !!r && !!a && r.v === a.v && (a.v !== "錯" || r.to === a.to);
function recJudgeCount(d) {
  const ans = recKey("1-7").answers; if (!ans || !d || !d.rows) return "";
  return ans.filter((a, i) => judgeHit(d.rows[i], a)).length;
}

/* ---- 共用：取某個座號在某一節的作答 ---- */
function recSeats() {
  const seats = new Set();
  [1, 2].forEach(n => { const D = REC.data[n]; if (!D) return;
    Object.keys(D.session.groups || {}).forEach(s => seats.add(+s));
    D.responses.forEach(r => { if (r.owner[0] === "p") seats.add(+r.owner.slice(1)); }); });
  return [...seats].filter(Boolean);
}
const recGroupOf = (n, seat) => { const D = REC.data[n]; return D ? (D.session.groups || {})[seat] : undefined; };
function recRow(n, p, seat) {
  const D = REC.data[n]; if (!D) return null;
  const owner = p.scope === "g" ? "g" + recGroupOf(n, seat) : "p" + seat;
  return D.responses.find(r => r.page === p.id && r.owner === owner) || null;
}
const recData = r => r ? (r.sent || r.data) : null;
const recPages = n => (LESSONS[recLesson(n)] || LESSONS[n]).pages.filter(answerable);

/* ---- 整班分析表 ---- */
function recSheet() {
  const head = ["座號", "第1節組別", "第2節組別", "產品"];
  const cols = [];
  [1, 2].forEach(n => { if (!REC.data[n]) return;
    recPages(n).forEach(p => {
      cols.push({ n, p, kind: "text" }); head.push(`${p.id} ${p.title}${p.scope === "g" ? "（小組）" : ""}`);
      if (p.id === "1-5") { cols.push({ n, p, kind: "sort" }); head.push("1-5 搶答結果"); }
      if (p.id === "1-6" && recKey("1-6").answer) { cols.push({ n, p, kind: "vote" }); head.push("1-6 對錯"); }
      if (p.id === "1-7" && recKey("1-7").answers) { cols.push({ n, p, kind: "judge" }); head.push("1-7 答對列數（/6）"); }
    }); });
  head.push("分數", "備註");
  const seats = recSeats().sort((a, b) => ((recGroupOf(1, a) || recGroupOf(2, a) || 99) - (recGroupOf(1, b) || recGroupOf(2, b) || 99)) || a - b);
  const rows = [head];
  seats.forEach(seat => {
    const g1 = recGroupOf(1, seat), g2 = recGroupOf(2, seat);
    const prod = (REC.data[2] && ((REC.data[2].session.state || {}).products || {})[g2]) || (REC.data[1] && ((REC.data[1].session.state || {}).products || {})[g1]) || "";
    const line = [seat, g1 ? `第 ${g1} 組` : "", g2 ? `第 ${g2} 組` : "", prod];
    cols.forEach(c => {
      const r = recRow(c.n, c.p, seat);
      if (c.kind === "text") line.push(!r ? "" : (r.sent ? "" : "（草稿）") + (r.hidden ? "（已隱藏）" : "") + summarize(c.p, recData(r)));
      else if (c.kind === "sort") line.push(recSort(r));
      else if (!r?.sent) line.push("未交");
      else if (c.kind === "vote") line.push(!r.sent.choice ? "" : r.sent.choice === recKey("1-6").answer ? "對" : "錯");
      else if (c.kind === "judge") line.push(recJudgeCount(r.sent));
    });
    line.push("", "");
    rows.push(line);
  });
  const csv = "﻿" + rows.map(r => r.map(csvEscape).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `整班分析表_${(T.session.class_label || "").replace(/\s/g, "")}.csv`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---- 每組學習紀錄 ---- */
function recDetail(p, d, r, showAns = true) {
  if (p.type === "sort" && !d && r?.attempts?.length) return `<p><b>${esc(recSort(r))}</b></p>`;
  if (!d) return `<span class="m">沒有作答</span>`;
  showAns = showAns && !!r?.sent;
  const draft = r && !r.sent ? `<span class="m">（草稿，沒有送出）</span> ` : "";
  switch (p.type) {
    case "judge": {
      const ans = showAns && recKey("1-7").answers;
      return draft + `<table><tr><th>階段</th><th>AI 寫的</th><th>我們的判斷</th>${ans ? "<th>答案</th>" : ""}</tr>${p.rows.map(([s, t], i) => { const x = (d.rows || [])[i] || {}, a = ans && ans[i];
        return `<tr><td>${esc(s)}</td><td>${esc(t)}</td><td>${esc(judgeLabel(x))}${x.basis ? `<br><span class="m">依據 ${esc(x.basis)}</span>` : ""}${x.rewrite ? `<br><span class="m">改寫：${esc(x.rewrite)}</span>` : ""}</td>${a ? `<td class="${judgeHit(x, a) ? "ok" : "no"}">${judgeHit(x, a) ? "✓" : "✗"} ${esc(judgeLabel(a))}<br><span class="m">${esc(a.why || "")}</span></td>` : ""}</tr>`; }).join("")}</table>${ans ? `<p><b>六列答對 ${recJudgeCount(d)} 列</b></p>` : ""}`;
    }
    case "sort": return draft + `<p>順序：${esc((d.order || []).join(" → "))}</p><p>說明代號：${esc((d.desc || []).join("、"))}</p><p><b>${esc(recSort(r))}</b></p>`;
    case "form": return draft + p.fields.map(f => {
      if (f.kind === "product") return `<p><b>${esc(f.label)}</b>：${esc(productText(d.product))}</p>`;
      if (f.kind === "stages") return `<p><b>${esc(f.label)}</b></p><ol>${STAGES.map((s, i) => `<li>${esc(s)}：${esc((d[f.key] || [])[i] || "")}</li>`).join("")}</ol>`;
      if (Array.isArray(d[f.key])) return `<p><b>${esc(f.label)}</b></p><ol>${d[f.key].map((x, i) => `<li>${esc(x)}${f.kind === "list3src" && (d.needSrc || [])[i] ? `（${esc(srcText(d.needSrc[i]))}）` : ""}</li>`).join("")}</ol>`;
      return `<p><b>${esc(f.label)}</b>：${esc(d[f.key] || "")}</p>`;
    }).join("");
    case "cards": return draft + `<p><b>角色卡</b>：${esc((d.cards || []).map(c => ROLE_CARDS[c].name).join("、") || "沒有抽")}${d.swap ? `（換過一次：${esc(d.swap.reason)}）` : ""}</p><ol>${(d.needs || []).map(n => { const s = n.src || {}; const src = [(s.voice || []).map(v => "心聲卡 " + v).join("、"), (s.role || []).map(c => ROLE_CARDS[c].name).join("、"), s.glove ? "手套挑戰" : "", s.guess ? "自己猜的" : ""].filter(Boolean).join("、");
      return `<li>${esc(n.who || "")}，${esc(n.when || "")}，需要${esc(n.need || "")}${src ? `<br><span class="m">來源：${esc(src)}</span>` : ""}</li>`; }).join("")}</ol>`;
    case "aicompare": { const lines = (d.ai && d.ai.lines) || [], j = d.judge || {};
      return draft + `<ol>${lines.map(l => { const x = j[l] || {}; return `<li>${esc(l)}<br><span class="m">我們有想到嗎：${esc(x.t || "—")}｜${x.c ? COLORS[x.c].label + "（" + COLORS[x.c].name + "）" : "沒標"}</span></li>`; }).join("")}</ol>`; }
    case "feedback": return draft + `<ol>${(p.questions || []).map((q, i) => `<li><span class="m">${esc(q)}</span><br>${esc((d.a || [])[i] || "")}</li>`).join("")}</ol>`;
    case "vote": { const a = showAns && p.id === "1-6" && recKey("1-6").answer; return draft + esc(d.choice || "") + (a && d.choice ? `　<span class="${d.choice === a ? "ok" : "no"}">${d.choice === a ? "✓" : "✗ 答案：" + esc(a)}</span>` : ""); }
    default: return draft + esc(summarize(p, d));
  }
}
function recGroupsHTML(mode) {
  const teams = lessonTeams(fullGroups(REC.data[1]?.session), fullGroups(REC.data[2]?.session));
  const label = T.session.class_label || "";
  let body = "";
  teams.forEach(({members, groups}) => {
    const lessons = Object.keys(groups).map(Number);
    const title = lessons.length === 2 && groups[1] === groups[2]
      ? `第 ${groups[1]} 組`
      : lessons.map(n => `第 ${n} 節第 ${groups[n]} 組`).join("、");
    body += `<section><h1>${esc(label)}　${title}　學習紀錄</h1><p class="m">產品設計的流程｜組員座號 ${members.join("、")}</p>`;
    lessons.forEach(n => {
      const D = REC.data[n], g = groups[n];
      const came = members.filter(s => D.session.groups[s] !== undefined), off = members.filter(s => !came.includes(s));
      const prod = ((D.session.state || {}).products || {})[g];
      body += `<h2>${esc((LESSONS[D.session.lesson] || LESSONS[n]).title)}</h2><p class="m">${fmtDate(D.session.created_at)}｜出席：${came.join("、") || "—"}${off.length ? `｜請假：${off.join("、")}` : ""}${prod ? `｜產品：${esc(prod)}` : ""}</p>`;
      recPages(n).forEach(p => {
        if (p.scope === "g") {
          const row = D.responses.find(x => x.page === p.id && x.owner === "g" + g);
          // 搶答紀錄獨立於草稿。學生版可列搶答結果，但不附尚未送出的排序。
          const r = mode === "teacher" || row?.sent ? row
            : p.type === "sort" && row?.attempts?.length ? { attempts: row.attempts } : null;
          if (p.optional && !r) return; // 備用頁沒用到就不列
          // 發給學生的版本：老師在課堂上公布過的題目才附答案
          const shown = mode === "teacher" || !!(((D.session.state || {}).pages || {})[p.id] || {}).published;
          body += `<div class="q"><h3>${esc(p.id)} ${esc(p.title)}</h3>${recDetail(p, recData(r), r, shown)}</div>`;
        } else if (mode === "teacher") {
          const list = members.map(s => ({ s, r: D.responses.find(x => x.page === p.id && x.owner === "p" + s) })).filter(o => o.r);
          if (!list.length) return;
          body += `<div class="q"><h3>${esc(p.id)} ${esc(p.title)}<span class="m">（個人）</span></h3>${list.map(({ s, r }) => `<div class="p"><b>${s} 號</b>${r.hidden ? ` <span class="m">（老師隱藏）</span>` : ""}　${recDetail(p, recData(r), r)}</div>`).join("")}</div>`;
        }
      });
    });
    body += `</section>`;
  });
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(label)} 每組學習紀錄${mode === "teacher" ? "（老師版）" : ""}</title>
<style>
body{font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;color:#1E2B25;margin:0;padding:16px;line-height:1.55;font-size:14px}
.bar{position:sticky;top:0;background:#fff;padding:8px 0;border-bottom:1px solid #D4DDD7;margin-bottom:12px}
.bar button{font:inherit;padding:8px 16px;border-radius:8px;border:0;background:#2C4A3C;color:#fff}
section{page-break-after:always;max-width:760px;margin:0 auto 32px}
h1{font-size:20px;margin:0}h2{font-size:16px;margin:18px 0 2px;color:#2C4A3C;border-bottom:2px solid #2C4A3C}h3{font-size:14px;margin:0 0 4px}
.q{border:1px solid #D4DDD7;border-radius:8px;padding:8px 10px;margin:8px 0;break-inside:avoid}
.p{margin:4px 0}.m{color:#5D6D65;font-size:12px;font-weight:400}.ok{color:#2E7D57;font-weight:700}.no{color:#C24F3A;font-weight:700}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #D4DDD7;padding:4px 6px;vertical-align:top;text-align:left}
p{margin:2px 0}ol{margin:4px 0;padding-left:1.4em}
@media print{.bar{display:none}body{padding:0}}
</style></head><body><div class="bar"><button onclick="print()">列印／存成 PDF</button>　<span class="m">${mode === "teacher" ? "老師版：含個人作答與課堂回饋，不要發給學生" : "發給學生的版本：只含已送出的小組作答與公布過的答案。組員不同時分開列印"}</span></div>${body || "<p>還沒有作答資料。</p>"}</body></html>`;
}
// 匯出按下當下才讀取作答。每一節都成功後，才一起交給匯出程式。
async function recExport(mode, pageId) {
  if (REC.exporting) return;
  const { sid, token, session } = T;
  const raw = mode === "csv";
  const selected = raw ? { [session.lesson]: sid } : { ...REC.sel };
  // 每頁的 CSV 只抓現在這一堂（任何課程都可以）；學習紀錄才是第 1、2 節各一堂
  const lessons = raw ? [session.lesson] : [1, 2].filter(n => selected[n]);
  if (!lessons.length) return;
  const errorKey = raw ? "csvError" : "error";
  REC[errorKey] = ""; REC.exporting = mode;
  let popup;
  try {
    // 手機瀏覽器只允許在點擊當下開啟新視窗。失敗時關閉空白頁。
    if (mode === "teacher" || mode === "student") {
      popup = window.open("", "_blank");
      if (popup) popup.document.body.textContent = "讀取最新作答中…";
    }
    render(true);
    const data = {};
    await Promise.all(lessons.map(async n => {
      const r = await rpc("lesson_teacher_poll", { p_token: token, p_id: selected[n], p_with_private: false }).catch(() => null);
      if (r && r.ok !== false && r.session?.id === selected[n] && (raw ? r.session.lesson : lessonCh(r.session.lesson)) === n && Array.isArray(r.responses)) {
        data[n] = { session: r.session, responses: r.responses };
      }
    }));
    if (sid !== T.sid || token !== T.token || popup?.closed) return;
    const failed = lessons.filter(n => !data[n]);
    if (failed.length) {
      REC[errorKey] = `無法讀取${raw ? "這堂課" : failed.map(n => "第 " + n + " 節").join("、")}的最新作答，未匯出。請再按一次匯出按鈕重試。`;
      return;
    }
    if (raw) downloadCSV(pageId, data[session.lesson]);
    else {
      REC.data = data;
      if (mode === "sheet") recSheet();
      else {
        const url = URL.createObjectURL(new Blob([recGroupsHTML(mode)], { type: "text/html;charset=utf-8" }));
        if (popup) { popup.location.replace(url); popup = null; }
        else location.href = url;
      }
    }
  } catch {
    REC[errorKey] = "匯出失敗，請再按一次匯出按鈕重試。";
  } finally {
    if (popup && !popup.closed) popup.close();
    REC.exporting = ""; REC.data = {};
    render(true);
  }
}
