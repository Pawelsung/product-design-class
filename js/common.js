/* 共用：連線、工具函式、各頁的統計 */
const SB_URL = "https://zpvaccvsrjzoxaiehxiw.supabase.co";
const SB_KEY = "sb_publishable_SZQdb13HRuZPYzBvQTN1ow_YWJtfgUN";

// 部署時才填入受信任的 HTTPS 換頁端點。不可從網址參數讀入裝置憑證的目的地。
// lean：學生輪詢「沒變就不傳」（要先在資料庫裝好 lesson_poll_v2，並對那堂課開啟才有作用；沒裝會自動退回原本的做法）。
// idleMs：學生停在沒有開放作答、沒有倒數的頁時，輪詢間隔拉長成這個毫秒數；0 表示一律 1.5 秒。拉長會讓換頁晚一點到，預設不開。
const CLASSROOM_SYNC = { stream: "", direct: false, compact: false, lean: false, idleMs: 0 };

// 老師頁「我的班級」上面的「備課試上」按鈕（連到 try.html）。這是新畫面，老師看過、同意之後才改成 true；關著時老師頁和原本完全一樣。
const TRY_ENTRY = false;

/* 備課試上的兩張網頁（<html data-try>）少載到 js/try.js 或 js/demo.js 時（網路瞬斷、主機出錯），會變成連正式資料庫的真控制台，
   老師以為在試上，一按開課就動到真的班級。所以缺一支就完全不准連資料庫：rpc、離開提醒（rpcKeep）、畫板都用 fetch，一起在這裡擋。
   兩支都在時由 js/try.js 把關；正式的兩頁沒有 data-try，這一段不會執行。 */
if (typeof document !== "undefined" && document.documentElement?.dataset?.try) {
  const send = window.fetch;
  window.fetch = function (input, init) {
    if (!(window.TRY && window.DEMO) && String(input && input.url || input).startsWith(SB_URL)) return Promise.reject(new TypeError("試上沒有載好，不連正式資料庫"));
    return send.call(window, input, init);
  };
}

// ms：等多久算逾時（預設 12 秒）。老師按鈕的寫入用短一點的，逾時後會先確認有沒有送到再決定要不要重送。
async function rpc(fn, args, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms > 0 ? ms : 12000);
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(args || {}),
      signal: ctrl.signal
    });
    const txt = await r.text();
    let body; try { body = JSON.parse(txt); } catch (e) { body = txt; }
    if (!r.ok) {
      const msg = (body && body.message) || String(body);
      const res = { ok: false, error: /TEACHER_AUTH/.test(msg) ? "TEACHER_AUTH" : /NOT_ACTIVE/.test(msg) ? "NOT_ACTIVE" : /NO_SESSION/.test(msg) ? "NO_SESSION" : "SERVER", detail: msg };
      // 伺服器錯誤的細節記在這台裝置（js/error-log.js），只記函式名稱與訊息，不記送出的內容
      if (res.error === "SERVER") try { if (typeof ERRLOG !== "undefined") ERRLOG.add("server", { fn, message: msg }); } catch (e) {}
      return res;
    }
    return body;
  } catch (e) {
    return { ok: false, error: "NETWORK" };
  } finally { clearTimeout(t); }
}

/* 連不上時重試的間隔：2、4、8、10、10…秒，再加減 25% 亂數，避免全班平板同一秒一起重連 */
function retryDelay(fails) { return Math.min(2000 * 2 ** Math.max(0, fails - 1), 10000) * (0.75 + Math.random() * 0.5); }

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  keys() { try { return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(k => k !== null); } catch (e) { return []; } }
};
/* 清掉這台裝置上放太久的草稿。草稿的鍵含課堂編號，下課後就再也讀不到，只會一直留著。
   新的草稿自己帶時間（at）；舊格式沒有時間，第一次看到時記下來，從那時起算。 */
const DRAFT_KEEP_MS = 14 * 86400000;
const DRAFT_EPOCH = Date.UTC(2025, 0, 1); // 比這更早的時間當成平板時鐘沒對好
function sweepDrafts(now) {
  now = now || Date.now();
  const seen = LS.get("draft-seen", {}) || {}, next = {};
  let removed = 0;
  LS.keys().forEach(k => {
    if (!/^(pending|draft):/.test(k)) return;
    const v = LS.get(k, null);
    // 草稿自己帶的時間只在看起來可信時才用（新格式、而且不是時鐘沒對好的年代）；否則從第一次看到起算
    const own = v && typeof v === "object" && "value" in v && Number.isFinite(v.at) && v.at > DRAFT_EPOCH && v.at <= now + 86400000;
    const at = own ? v.at : (Number.isFinite(seen[k]) ? seen[k] : now);
    if (now - at > DRAFT_KEEP_MS) { LS.del(k); removed++; return; }
    if (!own) next[k] = at;
  });
  if (Object.keys(next).length) LS.set("draft-seen", next); else LS.del("draft-seen");
  return removed;
}
function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}
function todayZh(d) {
  d = d || new Date(Clock.now());
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日（${"日一二三四五六"[d.getDay()]}）`;
}
// 舊紀錄裡的卡號可能不在目前的牌組，其他卡和需求仍可閱讀、匯出。
function roleCard(id) {
  return /^\d+$/.test(String(id)) && ROLE_CARDS[+id] ? ROLE_CARDS[+id] :
    { name: "未知角色卡", say: "找不到這張角色卡，請告訴老師。", think: "" };
}
function titleBreak(t) { return esc(t).replace(/，/g, "，<br>"); }
/* 每一節的首頁插圖卡（學生平板用） */
function coverCard(lesson, label, extra) {
  const L = lessonInfo(lesson);
  const first = L ? L.pages[0] : null;
  return `<section class="cover-card">
    <div class="cv-row"><span class="cv-chip">${esc(L ? L.chip : "產品設計的流程")}</span><span class="cv-date">${todayZh()}</span></div>
    <h1 class="cv-title">${first ? titleBreak(first.title) : "產品設計的流程"}</h1>
    <div class="cv-meta">${esc(label || "")}${label && L ? "｜" : ""}${L ? esc(L.book) : ""}</div>
    ${L && ART[lessonCh(lesson)] ? `<div class="cv-art">${ART[lessonCh(lesson)]}</div>` : ""}
    ${extra || ""}
  </section>`;
}
function fmtClock(ms) { if (!ms) return ""; const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function fmtLeft(sec) { sec = Math.max(0, Math.ceil(sec)); return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0"); }
function fmtSec(ms) { return (Math.round(ms / 100) / 10).toFixed(1) + " 秒"; }
// 資料庫（jsonb）會重排欄位，比對前先把欄位排成同一個順序。
const canon = v => JSON.stringify(v ?? null, (k, x) => x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
const same = (a, b) => canon(a) === canon(b);

/* 伺服器時間：用輪詢回來的 now 校正 */
const Clock = {
  offset: 0,
  sync(serverNow, receivedAt = Date.now()) { if (serverNow) this.offset = serverNow - receivedAt; },
  now() { return Date.now() + this.offset; }
};

/* 可重現的亂數順序（同一組每台平板看到的順序一樣） */
function seededShuffle(arr, seedStr) {
  let h = 2166136261;
  for (const ch of seedStr) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    const j = Math.abs(h) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* 分組 */
function groupSeats(groupsMap) {
  const G = {};
  Object.entries(groupsMap || {}).forEach(([seat, g]) => { (G[g] = G[g] || []).push(+seat); });
  Object.values(G).forEach(a => a.sort((x, y) => x - y));
  return G;
}
/* 一堂課的完整分組：開課時存的 baseGroups 含當天請假的人。
   上課中改過分組就以改過的為準；舊課堂沒有 baseGroups，只能用出席名單。 */
function fullGroups(session) {
  const now = (session && session.groups) || {}, base = session && session.state && session.state.baseGroups;
  return base && Object.keys(now).every(seat => +base[seat] === +now[seat]) ? base : now;
}
// 只合併組員座號完全相同的小組。組號可以不同，組員有變動就分開。
function lessonTeams(first, second) {
  const teams = new Map();
  [first, second].forEach((map, i) => {
    for (const [id, members] of Object.entries(groupSeats(map))) {
      const key = members.join(",");
      if (!teams.has(key)) teams.set(key, { members, groups: {} });
      teams.get(key).groups[i + 1] = Number(id);
    }
  });
  return [...teams.values()];
}
function groupIds(groupsMap) { return Object.keys(groupSeats(groupsMap)).map(Number).sort((a, b) => a - b); }
function defaultGroups(seats, sizes) {
  const m = {}; let s = 1;
  sizes.forEach((n, i) => { for (let k = 0; k < n && s <= seats; k++) m[s++] = i + 1; });
  while (s <= seats) m[s++] = sizes.length;
  return m;
}
/* 新版組內角色：只有兩個有實際作用的角色，依組內座號每節輪替。
   送出代表：拿平板操作、按送出（資料庫只讓他送出小組題）；AI 操作員：只在用 Gemini 的節次（usesAI），貼 AI 的回答。
   其他人都是「組員」，每一題靠「你負責第幾列／哪個階段」分工。只有 1 人的組，兩個角色同一人。
   回傳 { 座號: ["rep"], 座號: ["ai"], 座號: ["help"], ... } */
function groupRoles(seats, lesson) {
  const S = (seats || []).slice().sort((a, b) => a - b), n = S.length, out = {};
  if (!n) return out;
  const k = (Math.max(1, lessonCh(lesson) || 1) - 1) % n, R = S.slice(k).concat(S.slice(0, k));
  const usesAI = !!lessonInfo(lesson)?.usesAI;
  const plan = usesAI ? (n === 1 ? [["rep", "ai"]] : [["rep"], ["ai"]]) : [["rep"]];
  R.forEach((s, i) => { out[s] = plan[i] ? plan[i].slice() : ["help"]; });
  return out;
}
/* 實際上課用的角色：送出代表、AI 操作員以這堂課存的 reps／ai_ops 為準（老師可能手動換過人），
   其餘角色照輪替表。slot 是目前這一頁的送出欄位，沒有就用這節第一個。 */
function sessionGroupRoles(session, g, slot) {
  const lesson = session.lesson, S = groupSeats(session.groups || {})[g] || [], m = groupRoles(S, lesson), L = lessonInfo(lesson) || {};
  const move = (key, seat) => {
    if (!seat || !S.includes(seat)) return;
    Object.keys(m).forEach(s => { m[s] = m[s].filter(k => k !== key); });
    m[seat] = (m[seat] || []).filter(k => k !== "help").concat(key);
  };
  const reps = session.reps || {}, sl = slot && reps[slot] ? slot : (L.slots || []).find(x => reps[x]);
  if (sl) move("rep", +(reps[sl] || {})[g]);
  if (L.usesAI) move("ai", +(session.ai_ops || {})[g]);
  Object.keys(m).forEach(s => { if (!m[s].length) m[s] = ["help"]; });
  return m;
}
function roleSeat(seats, lesson, key) { const m = groupRoles(seats, lesson); const hit = Object.entries(m).find(([, r]) => r.includes(key)); return hit ? +hit[0] : null; }
function roleInfo(key) { return ROLE_DEFS[key] || ROLE_DEFS.help; }
function roleNames(keys, lesson) { return (keys || []).map(k => roleInfo(k, lesson).name).join("＋"); }

/* 新版：送出代表就是本節的「送出代表」角色；AI 操作員就是「AI 操作員」角色。
   舊版照原本的排法：AI 操作員一節一人；送出代表依活動順序輪流，跳過本節 AI 操作員。 */
function buildRoles(groupsMap, lesson) {
  const L = lessonInfo(lesson), G = groupSeats(groupsMap), reps = {}, ai = {};
  if (!L.v2) {
    Object.entries(G).forEach(([g, S]) => {
      const n = S.length; let aiSeat = null, ptr = 0;
      if (L.usesAI && n) { const k = (lesson - 1) % n; aiSeat = S[k]; ai[g] = aiSeat; ptr = k + 1; }
      L.slots.forEach(slot => {
        let s, guard = 0;
        do { s = S[ptr % n]; ptr++; guard++; } while (s === aiSeat && n > 1 && guard < 20);
        (reps[slot] = reps[slot] || {})[g] = s;
      });
    });
    return { reps, ai };
  }
  Object.entries(G).forEach(([g, S]) => {
    if (!S.length) return;
    if (L.usesAI) ai[g] = roleSeat(S, lesson, "ai");
    const rep = roleSeat(S, lesson, "rep");
    L.slots.forEach(slot => { (reps[slot] = reps[slot] || {})[g] = rep; });
  });
  return { reps, ai };
}

/* 組間互學的「隔壁組」：1↔2、3↔4、5↔6；組數是單數時，最後三組輪一圈（評 → 被評） */
function partnerGroups(gids) {
  const G = (gids || []).slice().sort((a, b) => a - b), n = G.length, m = {};
  if (n < 2) return m;
  const pairEnd = n % 2 ? n - 3 : n;
  for (let i = 0; i + 1 < pairEnd; i += 2) { m[G[i]] = G[i + 1]; m[G[i + 1]] = G[i]; }
  if (n % 2) { const t = G.slice(n - 3); t.forEach((g, i) => { m[g] = t[(i + 1) % 3]; }); }
  return m;
}
function reviewedBy(gids, target) { const m = partnerGroups(gids); return +(Object.keys(m).find(g => m[g] === target) || 0) || null; }

/* 拼圖分工：第 i 項給組內第 (i mod 人數) 位，回傳這個座號認領的項目（從 0 起算） */
function claimsOf(seats, total, seat) {
  const S = (seats || []).slice().sort((a, b) => a - b), k = S.indexOf(seat), out = [];
  if (k < 0 || !S.length) return out;
  for (let i = 0; i < total; i++) if (i % S.length === k) out.push(i);
  return out;
}
function claimTable(seats, total) { const S = (seats || []).slice().sort((a, b) => a - b); return S.map(s => [s, claimsOf(S, total, s)]); }

/* Q 牆：從 WSQ 頁收集「送到 Q 牆」的提問 */
function qwallItems(list, wsqPage) {
  const p = wsqPage; if (!p) return [];
  const keys = p.sections.flatMap(s => s.items.filter(i => i.qwall).map(i => i.key));
  const raw = personResponses(list, p.id).filter(r => r.sent && !r.hidden).flatMap(r => keys.map(k => ({ owner: r.owner, key: k, text: String(r.sent[k] || "").trim(), ms: r.sent_ms })).filter(x => x.text)).sort((a, b) => a.ms - b.ms);
  // 一樣的問題（忽略空白和標點）合成一題，記下幾個人問；id 用題目文字，不含座號（投影狀態學生也讀得到）
  const norm = t => t.replace(/[\s？?！!。，,、．.：:；;「」]/g, "").toLowerCase(), m = new Map();
  raw.forEach((q, i) => { const k = norm(q.text) || "#" + i, o = m.get(k); if (o) { o.n++; o.seats.push(+q.owner.slice(1)); } else m.set(k, Object.assign(q, { id: q.key + "|" + k, n: 1, seats: [+q.owner.slice(1)] })); });
  return [...m.values()];
}
const qByCount = items => items.slice().sort((a, b) => b.n - a.n || a.ms - b.ms);
/* 2-12 需求來源的文字：清單第幾條，或「不在清單上」 */
const srcText = v => v === "other" ? "不在清單上，要再查證" : v ? `清單第 ${v} 條` : "";
const STARS = n => "★".repeat(n || 0) + "☆".repeat(Math.max(0, 3 - (n || 0)));

function pstate(state, id) { return (state && state.pages && state.pages[id]) || {}; }

/* 回應整理 */
function resp(list, page, owner) { return (list || []).find(r => r.page === page && r.owner === owner); }
function personResponses(list, page) { return (list || []).filter(r => r.page === page && r.owner[0] === "p"); }
function groupResponse(list, page, g) { return resp(list, page, "g" + g); }

/* 1-5 排名規則：第一次就答對 → 依用時；第二次才答對 → 依用時；兩次都沒對不排名 */
function sortSummary(list, groupsMap) {
  const out = groupIds(groupsMap).map(g => {
    const r = groupResponse(list, "1-5", g);
    const att = (r && r.attempts) || [];
    const okIdx = att.findIndex(a => a.orderOk && a.descOk);
    return { g, att, okTry: okIdx >= 0 ? okIdx + 1 : 0, ms: okIdx >= 0 ? att[okIdx].ms : null, last: att[att.length - 1] || null };
  });
  const ranked = out.filter(x => x.okTry).sort((a, b) => a.okTry - b.okTry || a.ms - b.ms);
  ranked.forEach((x, i) => x.rank = i + 1);
  return out;
}

function voteTally(list, page, options) {
  const c = options.map(() => 0); let n = 0;
  personResponses(list, page).forEach(r => { const v = r.sent && r.sent.choice; const i = options.indexOf(v); if (i >= 0) { c[i]++; n++; } });
  return { counts: c, n };
}

/* 2-2 手套挑戰：以組為單位，組內有一人選「卡住了」或「時間到沒做完」就算卡住
   reasons[輪][動作][原因] = 有人點這個原因的組數（一組多人點同一個只算 1 組） */
function gloveStats(list, groupsMap) {
  const stats = { 1: [0, 0, 0], 2: [0, 0, 0] }, groupsStuck = { 1: {}, 2: {} };
  const reasons = { 1: GLOVE_ACTIONS.map(() => ({})), 2: GLOVE_ACTIONS.map(() => ({})) };
  const G = groupSeats(groupsMap);
  Object.entries(G).forEach(([g, seats]) => {
    [1, 2].forEach(round => {
      GLOVE_ACTIONS.forEach((_, ai) => {
        const rows = seats.map(s => { const r = resp(list, "2-2", "p" + s); return (r && r.sent && r.sent["r" + round]) || {}; });
        const stuck = rows.some(rv => rv["a" + ai] === "卡住了" || rv["a" + ai] === "時間到沒做完");
        if (stuck) { stats[round][ai]++; (groupsStuck[round][ai] = groupsStuck[round][ai] || []).push(+g); }
        const picked = new Set();
        rows.forEach(rv => { if (rv["a" + ai] === "卡住了") (rv["c" + ai] || []).forEach(c => picked.add(c)); });
        picked.forEach(c => { reasons[round][ai][c] = (reasons[round][ai][c] || 0) + 1; });
      });
    });
  });
  return { stats, groupsStuck, reasons, total: Object.keys(G).length };
}
// 某一動作兩輪合計的卡住原因，多的排前面：[{ c, n1, n2 }]
function gloveReasonRows(g, ai) {
  const keys = new Set([...Object.keys(g.reasons[1][ai]), ...Object.keys(g.reasons[2][ai])]);
  return [...keys].map(c => ({ c, n1: g.reasons[1][ai][c] || 0, n2: g.reasons[2][ai][c] || 0 }))
    .sort((a, b) => (b.n1 + b.n2) - (a.n1 + a.n2) || (GLOVE_REASONS[ai].indexOf(a.c) - GLOVE_REASONS[ai].indexOf(b.c)));
}
/* 誰戴手套：老師進到 2-2p 時，從當下有登入的組員挑座號最小的人；兩輪都是同一人（不用脫手套換人）。
   存在 2-2 頁面狀態的 ops[輪][組]；老師也可以在控制台改人（manual 記住是老師指定的，重按該輪不會被蓋掉）。
   舊的課堂沒有 ops，就照名單座號挑 */
function gloveOperator(seats) { return seats.length ? seats[0] : null; }
function gloveOpOf(x, seats, round, g) {
  const o = x && x.ops && x.ops[round] && +x.ops[round][g];
  if (o && seats.includes(o)) return o;
  return round === 2 ? gloveOpOf(x, seats, 1, g) : gloveOperator(seats);   // 第二輪沒另外指定，就沿用第一輪的人
}
/* 預設人選：有登入的人優先；第二輪沿用第一輪的人 */
function glovePickOp(seats, active, round, prev) {
  if (round === 2 && prev && seats.includes(prev)) return prev;
  const on = seats.filter(s => active.includes(s)), pool = on.length ? on : seats;
  return pool.length ? pool[0] : null;
}
function gloveOperators(groupsMap, round, x) {
  const G = groupSeats(groupsMap);
  return Object.keys(G).map(Number).sort((a, b) => a - b).map(g => ({ g, seat: gloveOpOf(x, G[g], round, g) }));
}

function voiceTexts(list) {
  return personResponses(list, "2-6").filter(r => !r.hidden && r.sent).map(r => (r.sent.a || []).filter(Boolean));
}

function parseAILines(raw) {
  return String(raw || "").split(/\r?\n/).map(s => s
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*#+\s*/, "")
    .replace(/^\s*(?:[-*•·・●○◦▪]+|\(?\d+[.)、．]|\d+\s*[.)、．]|[（(]\d+[）)])\s*/, "")
    .trim()).filter(s => s.length > 0);
}

/* 2-8 的「開啟 Gemini」：老師可指定 Google Classroom 作業裡的 Gemini／Gem 連結 */
function geminiLink(state) { const u = state && state.geminiUrl; return /^https:\/\/(gemini|classroom)\.google\.com\//.test(u || "") ? u : ""; }
function fillProduct(text, product) { return String(text).replace(/〔產品〕/g, product || "你們的產品"); }

// 學生打的字若以 = + - @ 開頭，Excel 會當成公式執行，前面加 ' 讓它保持文字
function csvEscape(v) { let s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

// 圖片代號的替代文字（js/content.js 的 IMAGE_ALTS）。分格圖要給 side（0 左、1 右），只回那一格的；沒給就是整張都看得到。
function imageAlt(name, side) {
  const a = IMAGE_ALTS[name];
  return (Array.isArray(a) ? (side === undefined ? a.join("") : a[side]) : a) || "";
}
// 只在視窗內呈現迷因的其中一欄，同時提供該欄的替代文字。
function panelImage(p, state) {
  const side = state.panel === 1 ? 1 : 0;
  return `<figure class="meme-panel"><div class="meme-crop side-${side}"><img src="${IMAGES[p.img]}" alt="${esc(imageAlt(p.img, side) || p.panels[side])}"></div><figcaption>${esc(p.panels[side])}（${side + 1}/2）</figcaption></figure>`;
}
function gloveCanPublish(x) { return x.round === 2 && x.phase === "r2" && x.ended && !x.open; }

/* plain：新版只有「送出代表」一種代表，把「唸卡代表、整理代表、判斷代表」都寫成送出代表；舊版照原字 */
function activityGuide(kind, plain) {
  // 每一步：[誰做, 做什麼]；投影排成三張步驟卡，平板依序往下排
  const guides = {
    voice: ["每人寫一張自己的使用經驗", [
      ["每個人", "寫你們這組的產品，回想一次自己用它的經驗。"],
      ["每個人", "各寫一句：什麼時候用？哪一步不方便？希望能做到什麼？"],
      ["每個人", "按「送出心聲卡」。沒用過就勾「我沒用過」，寫觀察或想問的問題。"]],
      "水壺：下午上課時 → 水喝完又不方便離座 → 希望座位上一直有水喝。"],
    cards1: ["先唸同組心聲卡，再抽兩張角色卡", [
      ["唸卡代表", "依序唸出組員的心聲卡，全組找出共同的困難。"],
      ["唸卡代表", "按「抽卡」，抽兩張角色卡唸出來；真的用不上可以換一次，要說原因。"],
      ["全組", "想一想：這些人在什麼情況下會卡住？等老師切到第二段再整理。"]],
      "心聲卡是同組同學真的寫的；角色卡是老師設想的情境，不是實際訪談證據。"],
    cards2: ["把討論變成需求，至少一條", [
      ["全組", "討論：誰？在什麼情況下？需要什麼？"],
      ["整理代表", "在平板寫至少 1 條，時間夠再多寫；每條勾來源：心聲卡、角色卡或手套挑戰。"],
      ["全組", "一起檢查：每條是「要達成的事」，還是已經指定了功能？沒問題再按「送出需求清單」。"]],
      "畚箕：掃地的值日生，在掃教室角落時，需要一次就把灰塵掃進去。"],
    ai: ["請 AI 補想法，再用你們的證據檢查它", [
      ["AI 操作員", "按「複製問法」→ 貼到 Gemini → 把回答貼回網站 → 按「交給全組判斷」。"],
      ["全組", "拿上一頁的需求清單逐條比：AI 說的，我們「有想到」還是「沒有想到」？"],
      ["判斷代表", "每條選綠（有根據）、黃（要查證）或紅（刻板印象），全部完成按「送出判斷」。"]],
      "AI 說「女生都喜歡粉紅水壺」：沒有資料，而且把所有女生說成一樣 → 紅。AI 多說一條，不代表它說對了。"]
  };
  const [title, steps, example] = guides[kind];
  return `<section class="activity-guide"><h2>${esc(title)}</h2><ol class="guide-steps">${steps.map(([who, t], i) => `<li><span class="gs-n">${i + 1}</span><span class="gs-who">${esc(plain && /代表$/.test(who) ? "送出代表" : who)}</span><span class="gs-t">${esc(t)}</span></li>`).join("")}</ol><div class="guide-example"><b>例</b>${esc(example)}</div></section>`;
}
function needStory(p, state) {
  const n = Math.min(p.lines.length - 1, state.step || 0);
  const i = n;
  const labels = ["先聽使用者說", "追問情境", "聽到真正的困難", "確認理解", "整理成需求", "再想解決方法"];
  return `<section class="need-story"><div class="story-label">${esc(labels[i])} · ${i + 1}/${p.lines.length}</div><blockquote>${esc(p.lines[i])}</blockquote><p>${n === 0 ? "先想一想：更大，是需求本身，還是一種做法？老師按「下一行」開始追問。" : i < 4 ? "先別急著決定功能，繼續問：為什麼？什麼情況下？" : "需求說明要達成什麼；功能是解決它的一種方法。"}</p></section>`;
}

function kinTask(state = {}) {
  const slides = [
    { tag: "① 認識產品｜2010 年的美國", title: "微軟想做一支「專門分享生活」的手機", cards: [
      ["想賣給誰？", "重視社交、常傳訊息和分享照片的年輕使用者。當時 iPhone 與 Android 手機已出現，手機能做什麼也成為購買時的比較重點。"],
      ["KIN ONE／KIN TWO 能做什麼？", "有實體鍵盤、相機和瀏覽器；把社群動態集中在一起，方便拍照、傳訊息與分享。"],
      ["它的特色", "Loop 整理朋友的動態；Spot 把照片等內容拖到一起分享；Studio 把照片、影片等資料備份到網路上。"]
    ], task: "先口頭回答：這些設計，想幫使用者把哪件事做得更方便？", note: "背景說明：這是當年的產品，不是把今天的手機規格直接套回 2010 年。" },
    { tag: "② 看完整條件｜特色之外，還有限制", title: "愛分享照片，就一定願意買嗎？", cards: [
      ["功能限制", "上市初期不能像一般智慧型手機那樣，自行下載第三方 App 或遊戲。它有內建社群功能，不代表能安裝想用的各種服務。"],
      ["買手機之外，還要付月租", "美國上市時 KIN ONE／TWO 的優惠機價約 50／100 美元，須符合退費及兩年合約條件；當時報導指出最低月費約 70 美元，其中約 30 美元是數據費。"],
      ["需要確認的購買條件", "使用者是否還需要其他 App？願意每月付多少？若由家長付款，家長在意的條件是否一樣？這些都不能只靠「年輕人愛社交」推定。"]
    ], task: "全組討論：如果你是目標使用者，哪一項條件最可能讓你放棄？請從上面選一項說理由。", note: "金額是 2010 年美國方案，用來理解總使用成本，不是現在的台灣售價。" },
    { tag: "③ 換你當設計師｜討論 60 秒", title: "上市以前，你最想先確認哪件事？", cards: [
      ["挑一個關鍵疑問", "例如：對這群人來說，方便分享照片，能不能取代使用其他 App 的需要？"],
      ["決定問誰、怎麼問", "找可能使用手機的人，也找實際付款的人。不要只問「你喜歡這支手機嗎？」要問最近怎麼用手機、哪些功能不能少、每月能負擔多少。"],
      ["各組完成一句話", "「我們要找＿＿，用＿＿方法，確認＿＿。」例：找會替孩子付月租的家長訪談，確認可接受的月費與原因。"]
    ], task: "每組口頭準備一句，老師邀請兩組分享。不需在平板送出；先討論再揭曉市場結果。", note: "這裡沒有唯一答案；要能說明你的調查如何影響產品決策。" },
    { tag: "④ 揭曉結果｜再檢查剛才的判斷", title: "推出不久，微軟就縮減了 Kin 計畫", cards: [
      ["發生什麼事？", "2010 年 5 月在美國開賣；6 月 30 日微軟宣布取消原定的歐洲上市，並將 Kin 團隊整併到 Windows Phone 7。美國當時仍繼續銷售現有手機。"],
      ["我們能從資料說什麼？", "當時評論指出功能限制與月費是疑慮。這些是值得驗證的產品條件；不能只憑這些資訊，認定所有人都因同一個原因不買。"],
      ["回看你們的問題", "你們剛才想查的事，能幫忙決定保留哪些功能、是否開放 App，或調整價格嗎？說出一個可能改變的決定。"]
    ], task: "請完成：有社群功能，不等於已滿足需求；我們還要確認＿＿。", note: "不能把結果簡化成「不能下載 App，所以一定失敗」，也不能把原計畫縮減說成當天所有商店立即停售。" },
    { tag: "⑤ 帶回你們的產品｜從案例變成方法", title: "調查不是補流程，是用來做決定", cards: [
      ["觀察實際使用", "看人怎麼操作、在哪一步卡住。Kin：看手機一天被拿來做什麼；你們的產品：看真實使用動作。"],
      ["訪談使用者與付款者", "問具體經驗、不可缺少的事、費用限制與原因；別只問喜不喜歡你預先想好的功能。"],
      ["整理資料再選方向", "把多人的紀錄放在一起，找出常見需求與差異。先說清楚要幫誰做到什麼，再比較功能、成本和使用限制。"]
    ], task: "每組說出：我們的產品是＿＿，還要找＿＿，確認＿＿。接著用心聲卡蒐集具體使用經驗。", note: "教學重點：產品特色是做法；使用者想達成的事與限制，才是需要確認的需求。" }
  ];
  const index = Math.max(0, Math.min(slides.length - 1, Number(state.step) || 0));
  const slide = slides[index];
  return `<section class="kin-case"><div class="kin-progress">${esc(slide.tag)}　${index + 1}/${slides.length}</div><h2>${esc(slide.title)}</h2><div class="kin-cards" data-pager data-pager-ms="12000">${slide.cards.map(([title, text]) => `<article><h3>${esc(title)}</h3><p>${esc(text)}</p></article>`).join("")}</div><div class="kin-task"><b>現在要做：</b>${esc(slide.task)}</div><p class="kin-note">${esc(slide.note)}</p><details class="kin-sources"><summary>案例資料來源（內容已整理在本頁）</summary><a href="https://news.microsoft.com/source/2010/04/12/microsoft-ushers-in-the-next-generation-of-the-social-phone-with-kin-a-new-windows-phone/" target="_blank" rel="noopener">Microsoft：產品發表與功能</a> · <a href="https://blogs.windows.com/windowsexperience/2010/05/05/kin-availability-and-pricing-announced/" target="_blank" rel="noopener">Microsoft：美國上市與機價</a> · <a href="https://www.computerworld.com/article/1588692/microsoft-verizon-defend-kin-s-monthly-pricing-noting-cloud-backup.html" target="_blank" rel="noopener">Computerworld：月費與 App 限制</a> · <a href="https://www.cbsnews.com/news/two-months-after-debut-microsoft-kills-kin/" target="_blank" rel="noopener">CBS：6 月 30 日計畫調整及微軟聲明</a></details></section>`;
}

const VOICE_EXAMPLES = {
  "水壺": ["下午上課想喝水", "水喝完了，但當時不方便離開座位補水", "希望下午在座位上也有足夠的水喝"],
  "書包": ["每天背課本走到教室", "找悠遊卡時，要把很多東西拿出來才找得到", "希望需要時能快速找到卡片"],
  "無線耳機（含充電盒）": ["搭公車聽音樂", "拿下耳機收起來時，一隻掉到座位底下", "希望拿取、收好時不容易掉落"],
  "手搖飲杯": ["走路時拿著飲料", "手上還有課本，很難同時拿穩飲料", "希望帶著其他東西時也能穩定攜帶飲料"],
  "小卡卡冊": ["想把新卡片放進卡冊", "卡片一直卡在袋口，擔心把卡片折到", "希望能順利放入卡片，又不傷到卡片"],
  "遊戲手把": ["玩需要同時按好幾個鍵的遊戲", "手比較小，有一個按鍵要換握法才按得到", "希望握穩時也能按到需要的按鍵"]
};

Object.assign(VOICE_EXAMPLES, {
  "雨傘": ["下雨天走進教室", "收傘後傘面一直滴水，地板和書包都濕了", "希望收起濕傘時不弄濕周圍物品"],
  "鉛筆盒": ["上課要拿橡皮擦", "文具堆在一起，要找很久才拿得到", "希望需要時能快速找到文具"],
  "餐盒": ["午餐後準備清洗餐盒", "角落的飯粒很難清乾淨", "希望能容易清潔每個角落"],
  "剪刀": ["做作品時剪厚紙板", "手很吃力，剪到一半紙板一直滑動", "希望能穩定又省力地剪開材料"],
  "手機支架": ["邊看教學影片邊做作品", "桌子一晃，手機就往下滑", "希望觀看時手機能保持穩定"],
  "充電線": ["坐在書桌前替裝置充電", "插座太遠，線拉得很緊，裝置不好擺放", "希望充電時能把裝置放在方便使用的位置"],
  "便當袋": ["提著午餐走到教室", "袋子傾斜，裡面的餐盒跟著翻倒", "希望攜帶時餐盒能維持平穩"],
  "運動鞋": ["體育課前準備跑步", "鞋帶一直鬆開，要停下來重新綁", "希望運動中鞋子能穩定固定在腳上"]
});
const VOICE_GUIDES = [
  ["回想一個場景：當時在哪裡、什麼時候？你想做什麼？", "想一想：哪個動作不順利？發生了什麼？造成什麼影響？", "如果這個困難被解決，你希望能順利做到什麼？先不用決定功能。"],
  ["你曾看過誰在什麼情況下使用？他當時在做什麼？", "你看到哪個動作不順利？如果沒看過，你最想問使用者什麼？", "你猜對方希望做到什麼？請把觀察到的事和猜測分開。"]
];

/* 這組在 2-6 由代表替全組選定的產品（老師沒有先設定時才會用到） */
function pickedProduct(list, g) { const r = (list || []).find(x => x.page === "2-6" && (x.owner === undefined || x.owner === "g" + g)); const d = r && (r.sent || r.data); return (d && d.groupProduct) || ""; }

/* 心聲卡每題的句型（學生平板的提示、投影的說明共用） */
const VOICE_STARTERS = [
  ["當時我在……，想要……", "操作到……時，發生……，讓我……", "我希望在這個情況下，能夠……"],
  ["例：我看過同學在……", "例：我想問使用者……", "例：我猜他在意……，但還沒確認"]
];

function sessionSeatNumbers(session) {
  if (session && session.groups && Object.keys(session.groups).length) return Object.keys(session.groups).map(Number).sort((a,b)=>a-b);
  if (Array.isArray(session?.validSeats)) return session.validSeats.map(Number).sort((a,b)=>a-b);
  return Array.from({length:session?.seats || 0},(_,i)=>i+1);
}
