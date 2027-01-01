/* 學習紀錄（合併這門課的幾節）與課程成績表：「資料」分頁的一塊，只有老師頁載入。
   產品設計的學習紀錄仍在 js/records.js，這支只多給它一塊課程成績表（scorePanel）。
   點擊與下拉由這支自己監聽 data-rc，不經過 js/teacher.js。

   三種匯出都是按下當下才重抓每一節的最新作答，有任何一節讀不到就整份不匯出：
     sheet 整班分析表（CSV，每頁寫了什麼）、score 課程成績表（CSV，每頁幾分）、teacher／student 每組學習紀錄（列印）
   誰該交、交了沒看 js/records-data.js 的 RD，分數看 js/scores.js，這裡只負責排版。
   名詞同 RD：D＝一堂課的資料、p＝教材裡的一頁。 */

const RC = (() => {
  // sid、token 不同就整個重來。from、to＝從第幾節到第幾節（節次編號）；pick＝{ 節次: 課堂id，"" 是不使用 }
  const me = {};
  const blank = () => Object.assign(me, { sid: T.sid, token: T.token, list: null, capped: false, failed: false, job: null, from: null, to: null, pick: {}, busy: "", run: null, error: "" });
  const sync = () => { if (me.sid !== T.sid || me.token !== T.token) blank(); };
  const asked = new Set(), pending = new Set(); // 先載教材的節次：載過的、還在載的

  const name = n => lessonName(n).replace(/\s/g, "");  // 獨立研究是「第1週第1節」，不要自己組字
  const isDesign = () => courseOfLesson(T.session.lesson)?.id === "g9-design";
  const isGroup = p => scoreScope(p) === "g";
  const forStudents = p => answerable(p) && isGroup(p) && !p.private; // 發給學生的版本只列這些頁

  /* ---------- 選哪幾節、哪一堂 ---------- */
  const lessons = () => RD.courseLessons(T.session.lesson);
  const of = n => me.list.filter(s => +s.lesson === n);
  const range = () => lessons().filter((n, i, all) => i >= all.indexOf(me.from) && i <= all.indexOf(me.to));
  const chosen = () => range().filter(n => me.pick[n]).map(n => ({ id: me.pick[n], lesson: n }));

  async function load() {
    const job = me.job = {}, { session } = T, all = lessons();
    me.failed = false;
    const got = await Promise.resolve(RD.sessions({ lessons: all, classKey: (session.state || {}).classKey })).catch(() => null);
    if (me.job !== job) return; // 等的時候換了課堂，那邊會自己重抓
    me.job = null;
    if (!got) me.failed = true;
    else {
      const list = got.filter(s => all.includes(+s.lesson) && RD.sameClass(s));
      // 現在這一堂可能太舊、不在清單裡，補進去
      if (!list.some(s => s.id === me.sid)) list.push({ id: me.sid, code: session.code, lesson: session.lesson, label: session.class_label, created_at: session.created_at });
      me.list = list.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
      me.capped = RD.capped(got);
      all.forEach(n => { me.pick[n] = n === +session.lesson ? me.sid : (of(n)[0] || {}).id || ""; });
      const has = all.filter(n => of(n).length);
      me.from = has[0];
      me.to = isDesign() ? has.at(-1) : +session.lesson; // 產品設計只有兩節，一律兩節都算
    }
    if (T.sid === me.sid) render();
  }

  /* 老師頁一開始只載現在這一節的教材。先在背景載好選到的幾節，才知道有沒有小組頁，匯出也比較快。
     載不到不用提醒：匯出時會再載一次，那時載不到才列出來。 */
  function preload() {
    if (typeof CourseLoader === "undefined") return;
    chosen().forEach(({ lesson: n }) => {
      if (LESSONS[n]?.pages?.length || asked.has(n)) return;
      asked.add(n); pending.add(n);
      CourseLoader.ensure(n).catch(() => false).then(() => { pending.delete(n); if (T.session && T.sid === me.sid) render(); });
    });
  }
  // 選到的節次確定一個小組頁都沒有。教材還沒載好的先不算，按下去抓完再看
  const noGroups = () => chosen().every(({ lesson: n }) => LESSONS[n]?.pages?.length && !pending.has(n) && !LESSONS[n].pages.some(forStudents));

  function chooser() {
    const all = lessons(), has = all.filter(n => of(n).length), off = dis(!me.busy);
    const ends = (key, word) => `<label class="small">${word}<select id="rc-${key}" data-rc="${key}" ${off} style="margin-top:4px">${has.map(n => `<option value="${n}" ${me[key] === n ? "selected" : ""}>${esc(name(n))}</option>`).join("")}</select></label>`;
    const one = n => {
      const list = of(n);
      if (!list.length) return `<p class="small">${esc(name(n))}：這一節沒有課堂</p>`;
      return `<label class="small">${esc(name(n))}<select id="rc-pick-${n}" data-rc="pick" data-n="${n}" ${off} style="margin-top:4px"><option value="">不使用</option>${list.map(s => `<option value="${esc(s.id)}" ${me.pick[n] === s.id ? "selected" : ""}>${esc(s.label || "")}${lessonV2(s.lesson) ? "（新版）" : ""}｜${fmtDate(s.created_at)}｜代碼 ${esc(s.code)}${s.id === T.sid ? "（這一堂）" : ""}</option>`).join("")}</select></label>`;
    };
    return `${isDesign() ? "" : `<div class="row">${ends("from", "從第幾節")}${ends("to", "到第幾節")}</div>`}
      <details class="box" id="d-rc-pick"><summary>用哪一堂（已選 ${chosen().length} 節）</summary><div class="stack" style="margin-top:8px"><p class="small muted">預設用每一節最近的一堂，測試用的課堂可以換掉。改過班級名稱的舊課堂可能不會列在這裡。</p>${range().map(one).join("")}</div></details>
      ${me.capped ? `<p class="small muted">清單只有全部班級最近的 30 堂，更早的課堂不在裡面。</p>` : ""}
      ${me.busy ? `<p role="status">讀取最新作答中…</p>` : ""}${me.error ? `<p role="alert">${esc(me.error)}</p>` : ""}`;
  }
  // 清單還沒好的時候顯示什麼；好了回空字串
  function waiting() {
    sync();
    if (me.failed) return `<p role="alert">無法讀取課堂清單。</p><button class="btn" data-rc="reload">重新讀取清單</button>`;
    if (!me.list) { if (!me.job) load(); return `<p class="small muted">載入這一班的課堂中…</p>`; }
    preload();
    return "";
  }
  const button = (kind, text, ok = true) => `<button class="btn" data-rc="export" data-v="${kind}" ${dis(ok && !me.busy && chosen().length)}>${text}</button>`;
  const scoreBox = () => `${button("score", "下載課程成績表（Excel 可開）")}
    <p class="small muted">一個學生一列，只列有對錯可以算的頁。得分合計只加已交的頁，沒交不當 0 分，旁邊有已交和應交幾頁。Karel 是學生自測的結果，遊戲類是最佳成績，小組題全組同分。沒做完、沒登錄完的頁會先寫在「備註」。「老師評分」留給你填。</p>`;

  function panel() {
    const wait = waiting(), none = !wait && chosen().length > 0 && noGroups();
    return `<div class="t-sec"><h3>下課後：學習紀錄（合併這門課的幾節）</h3>${wait || `<p class="small muted">把同一班幾節課的作答合在一起。</p>${chooser()}
      ${button("sheet", "下載整班分析表（Excel 可開）")}
      <p class="small muted">一個學生一列、一頁一欄，依組別排序。小組題會填進每個組員那一列。草稿不計分。最後兩欄留給你填分數和備註，沒做完、沒登錄完的頁會先寫在「備註」。</p>
      ${recOn("score") ? scoreBox() : ""}
      <div class="row">${button("teacher", "每組學習紀錄（老師版）")}${button("student", "每組學習紀錄（發給學生）", !none)}</div>
      ${none ? `<p class="small">這幾節沒有小組作答，沒有發給學生的版本。</p>` : ""}
      <p class="small muted">一組一頁，可以列印或存成 PDF。老師版含每個組員的個人作答；組員不同時分開列印。學生版只含已送出的小組作答。</p>`}</div>`;
  }
  // 產品設計用：學習紀錄照舊在上面那一塊，這裡只有成績表
  function scorePanel() {
    return `<div class="t-sec"><h3>下課後：課程成績表</h3>${waiting() || `${chooser()}${scoreBox()}`}</div>`;
  }

  /* ---------- 兩張表共用 ---------- */
  const groupOf = (D, seat) => (D.session.groups || {})[seat];
  const title = (D, p) => `${name(D.session.lesson)} ${p.title}${isGroup(p) ? "（小組）" : ""}`;
  // 一筆看不懂的作答不能讓整份出不來
  function plainText(p, d) { try { return summarize(p, d); } catch { return JSON.stringify(d); } }

  /* 一個學生在一頁的分數 → { text, got, max, note }。text 是格子裡寫的：分數、已交（算不出分數）、未交、缺席。
     note 只有沒做完、沒登錄完時才有（分數會偏低），寫進最後的「備註」。
     競賽計分板（na）由老師登錄，沒有「交」這件事，沒登錄留白。 */
  function scoreCell(p, D, seat) {
    const c = RD.cell(p, D, seat), na = c.status === "na", done = !na && RD.done(p, D, c.owner);
    const r = c.owner && (na || done) ? scoreOf(p, D, c.owner) : null;
    if (r) return { text: r.got, got: r.got, max: r.max, note: r.partial ? r.note : "" };
    return { text: done ? "已交" : RD.absent(D, seat) ? "缺席" : na ? "" : "未交" };
  }
  /* 這一堂要列分數的頁 → [{ p, max, cells: { 座號: scoreCell } }]。只列有上到的。
     全班都還沒有分數時，分不出是沒人交還是本來就沒有對錯，看題目自己有沒有答案：
     投票只有 1-6 有；朗讀這種另外給加分（scoreExtra）的沒有。 */
  function scoreCols(D, seats) {
    const graded = p => p.type === "vote" ? p.id === "1-6" : p.type === "rquiz" ? p.items.some(it => it.ans != null)
      : !!(toolOf(p) ? toolOf(p).score && !toolOf(p).scoreExtra : SCORE_CORE[p.type]);
    return RD.pages(D).filter(p => RD.used(p, D)).map(p => {
      const cells = Object.fromEntries(seats.map(s => [s, scoreCell(p, D, s)]));
      return { p, cells, max: (Object.values(cells).find(c => c.max) || {}).max };
    }).filter(c => c.max || graded(c.p));
  }
  const full = c => c.max ? `（滿分 ${c.max}）` : "";
  // 「備註」欄先寫好的內容，例如「第6節 競賽計分板（小組）：還有 3 項沒登錄」。all＝[{ D, c }]，c 是 scoreCols 的一項
  const partNotes = (all, seat) => all.filter(({ c }) => c.cells[seat].note).map(({ D, c }) => `${title(D, c.p)}：${c.cells[seat].note}`).join("；");
  const fileName = (kind, list) => {
    const safe = v => String(v || "").replace(/[\s\\/:*?"<>|]/g, ""), ends = [list[0], list.at(-1)].map(D => name(D.session.lesson));
    return `${kind}_${safe(T.session.class_label)}_${safe(courseTitle(courseOfLesson(T.session.lesson)))}_${safe([...new Set(ends)].join("-"))}.csv`;
  };

  /* ---------- 整班分析表 ---------- */
  function sheet(list) {
    const team = seat => list.map(D => +groupOf(D, seat)).find(Boolean) || 99;
    const seats = RD.seats(list).sort((a, b) => team(a) - team(b) || a - b);
    const head = ["座號", ...list.map(D => `${name(D.session.lesson)}組別`)], cols = [], scored = [];
    const text = (p, D, seat) => {
      const { status, row } = RD.cell(p, D, seat);
      if (status === "absent") return "缺席";
      if (status === "none") return "";
      return (row.sent ? "" : "（草稿）") + (row.hidden ? "（已隱藏）" : "") + plainText(p, row.sent || row.data);
    };
    list.forEach(D => {
      const scores = scoreCols(D, seats);
      scored.push(...scores.map(c => ({ D, c })));
      RD.pages(D).forEach(p => {
        if (answerable(p)) { head.push(title(D, p)); cols.push(seat => text(p, D, seat)); }
        const c = scores.find(x => x.p === p);
        if (c) { head.push(`${title(D, p)} 得分${full(c)}`); cols.push(seat => c.cells[seat].text); }
      });
    });
    saveCSV(fileName("整班分析表", list), [[...head, "分數", "備註"],
      ...seats.map(seat => [seat, ...list.map(D => groupOf(D, seat) ? `第 ${groupOf(D, seat)} 組` : ""), ...cols.map(f => f(seat)), "", partNotes(scored, seat)])]);
  }

  /* ---------- 課程成績表 ---------- */
  function scoreSheet(list) {
    const seats = RD.seats(list), last = fullGroups(list.at(-1).session), sums = new Map(seats.map(s => [s, { got: 0, max: 0, done: 0, due: 0 }]));
    const head = ["座號", "組別"], cols = [], scored = [];
    list.forEach(D => scoreCols(D, seats).forEach(c => {
      scored.push({ D, c });
      const skip = SCORE_SKIP.has(c.p.id);
      head.push(title(D, c.p) + full(c) + (skip ? "（預測，不計入合計）" : ""));
      cols.push(seat => c.cells[seat].text);
      if (!skip) seats.forEach(s => { const x = c.cells[s]; if (x.max) { sums.get(s).got += x.got; sums.get(s).max += x.max; } });
    }));
    // 口說加分沒有滿分，另外列一欄，不加進合計
    list.forEach(D => RD.pages(D).filter(p => toolOf(p)?.scoreExtra).forEach(p => {
      const extra = seats.map(s => { const { owner } = RD.cell(p, D, s); return owner && !RD.absent(D, s) ? scoreExtraOf(p, D, owner) : null; }), any = extra.find(Boolean);
      if (any) { head.push(`${title(D, p)} ${any.label}（不計入合計）`); cols.push(seat => extra[seats.indexOf(seat)]?.value ?? ""); }
    }));
    // 每一節交了幾頁。缺席的不算應交，但缺席又有交的照算
    list.forEach(D => {
      const pages = RD.pages(D).filter(p => answerable(p) && RD.used(p, D)), count = new Map(seats.map(seat => {
        const absent = RD.absent(D, seat), done = pages.filter(p => RD.done(p, D, RD.cell(p, D, seat).owner)).length, due = absent ? done : pages.length;
        sums.get(seat).done += done; sums.get(seat).due += due;
        return [seat, absent && !done ? "缺席" : `${done} / ${due} 頁`]; // 要有「頁」字，只寫 2/3 會被 Excel 當成日期
      }));
      head.push(`${name(D.session.lesson)}已交`); cols.push(seat => count.get(seat));
    });
    saveCSV(fileName("課程成績表", list), [[...head, "得分合計", "滿分合計", "得分率(%)", "已交頁數", "應交頁數", "老師評分", "備註"],
      ...seats.map(seat => { const s = sums.get(seat); return [seat, last[seat] ? `第 ${last[seat]} 組` : "", ...cols.map(f => f(seat)), s.got, s.max, s.max ? Math.round(s.got / s.max * 1000) / 10 : "", s.done, s.due, "", partNotes(scored, seat)]; })]);
  }

  /* ---------- 每組學習紀錄（列印） ---------- */
  /* 只合併組員座號完全相同的組，規則和 lessonTeams（js/common.js）相同，但不限兩節。
     list＝[{ lesson, map: { 座號: 組別 } }] → [{ members: [座號], groups: { 節次: 組別 } }] */
  function teams(list) {
    const all = new Map();
    list.forEach(({ lesson, map }) => Object.entries(groupSeats(map)).forEach(([g, members]) => {
      const key = members.join(",");
      if (!all.has(key)) all.set(key, { members, groups: {} });
      all.get(key).groups[lesson] = +g;
    }));
    return [...all.values()];
  }
  function detail(p, r) {
    const d = r.sent || r.data;
    let html = "";
    try { html = toolOf(p)?.detail?.(p, d); } catch { /* 用下面的摘要 */ }
    return (r.sent ? "" : `<span class="m">（草稿，沒有送出）</span> `) + (html || esc(plainText(p, d)));
  }
  // 一組在一節裡的一頁；不用列就回空字串
  function question(p, D, g, members, student) {
    const box = (body, more = "") => `<div class="q"><h3>${esc(p.title)}${more}</h3>${body}</div>`;
    const row = owner => { const r = resp(D.responses, p.id, owner); return r && (r.sent || hasData(r.data)) ? r : null; };
    const hidden = r => r.hidden ? `<span class="m">（老師隱藏）</span> ` : "";
    if (!answerable(p)) { // 競賽計分板：老師登錄的成績
      const s = student ? null : scoreOf(p, D, "g" + g);
      return s ? box(`<p>得分 ${s.got} / ${s.max}${s.note ? `<span class="m">（${esc(s.note)}）</span>` : ""}</p>`) : "";
    }
    if (isGroup(p)) {
      const r = row("g" + g);
      if (student) return !forStudents(p) || r?.hidden || (!r?.sent && !RD.used(p, D)) ? "" : box(r?.sent ? detail(p, r) : `<span class="m">沒有送出</span>`);
      return r ? box(hidden(r) + detail(p, r)) : RD.used(p, D) ? box(`<span class="m">沒有作答</span>`) : "";
    }
    if (student) return "";
    const mine = members.map(s => ({ s, r: row("p" + s) })).filter(o => o.r);
    return mine.length ? box(mine.map(({ s, r }) => `<div class="p"><b>${s} 號</b>　${hidden(r)}${detail(p, r)}</div>`).join(""), `<span class="m">（個人）</span>`) : "";
  }
  /* 老師版最後一份：不在任何一組的學生。上課中先改成缺席、之後又重新分過組，fullGroups 只剩現在的分組，
     這些人不屬於任何一組；沒有另外列，他們交過的個人作答會整個不見。沒有這種人就回空字串 */
  function ungrouped(list, label, course) {
    const lost = list.map(D => { const map = fullGroups(D.session); return { D, seats: RD.seats([D]).filter(s => !map[s]) }; }).filter(x => x.seats.length);
    if (!lost.length) return "";
    const parts = lost.map(({ D, seats }) => {
      const items = RD.pages(D).filter(p => answerable(p) && !isGroup(p)).map(p => question(p, D, null, seats, false)).join(""), off = seats.filter(s => RD.absent(D, s));
      return `<h2>${esc(LESSONS[D.session.lesson].title)}</h2><p class="m">${fmtDate(D.session.created_at)}${off.length ? `｜請假：${off.join("、")}` : ""}</p>${items || `<p class="m">這一節沒有個人作答。</p>`}`;
    }).join("");
    const all = [...new Set(lost.flatMap(x => x.seats))].sort((a, b) => a - b);
    return `<section><h1>${esc(label)}　沒有分到組的學生　學習紀錄</h1><p class="m">${esc(course)}｜座號 ${all.join("、")}</p>${parts}</section>`;
  }
  function groupsHTML(mode, list) {
    const student = mode === "student", label = T.session.class_label || "", course = courseTitle(courseOfLesson(T.session.lesson));
    const body = teams(list.map(D => ({ lesson: D.session.lesson, map: fullGroups(D.session) }))).map(({ members, groups }) => {
      const mine = list.filter(D => groups[D.session.lesson]), ids = [...new Set(Object.values(groups))];
      const heading = mine.length === list.length && ids.length === 1 ? `第 ${ids[0]} 組` : mine.map(D => `${name(D.session.lesson)}第 ${groups[D.session.lesson]} 組`).join("、");
      const parts = mine.map(D => {
        const items = RD.pages(D).map(p => question(p, D, groups[D.session.lesson], members, student)).join("");
        if (student && !items) return ""; // 這一節沒有小組頁
        const came = members.filter(s => !RD.absent(D, s)), off = members.filter(s => RD.absent(D, s));
        return `<h2>${esc(LESSONS[D.session.lesson].title)}</h2><p class="m">${fmtDate(D.session.created_at)}｜出席：${came.join("、") || "—"}${off.length ? `｜請假：${off.join("、")}` : ""}</p>${items || `<p class="m">這一節沒有作答。</p>`}`;
      }).join("");
      return parts && `<section><h1>${esc(label)}　${esc(heading)}　學習紀錄</h1><p class="m">${esc(course)}｜組員座號 ${members.join("、")}</p>${parts}</section>`;
    }).join("") + (student ? "" : ungrouped(list, label, course));
    // 字體跟著全站設定（css 的 --font），不另外寫死；其他樣式和產品設計的列印頁相同，再加獨立研究作答要用的幾條
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || "sans-serif";
    return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(label)} 每組學習紀錄${student ? "" : "（老師版）"}</title>
<style>
body{font-family:${font};color:#1E2B25;margin:0;padding:16px;line-height:1.55;font-size:14px}
.bar{position:sticky;top:0;background:#fff;padding:8px 0;border-bottom:1px solid #D4DDD7;margin-bottom:12px}
.bar button{font:inherit;padding:8px 16px;border-radius:8px;border:0;background:#2C4A3C;color:#fff}
section{page-break-after:always;max-width:760px;margin:0 auto 32px}
h1{font-size:20px;margin:0}h2{font-size:16px;margin:18px 0 2px;color:#2C4A3C;border-bottom:2px solid #2C4A3C}h3{font-size:14px;margin:0 0 4px}
.q{border:1px solid #D4DDD7;border-radius:8px;padding:8px 10px;margin:8px 0;break-inside:avoid}
.p{margin:4px 0}.m{color:#5D6D65;font-size:12px;font-weight:400}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #D4DDD7;padding:4px 6px;vertical-align:top;text-align:left}
p{margin:2px 0}ol{margin:4px 0;padding-left:1.4em}
.rs-sum{margin:4px 0}.rs-sum b{display:block;font-size:13px}.rs-x{text-decoration:line-through;color:#5D6D65}svg{max-width:100%;height:auto;display:block}
@media print{.bar{display:none}body{padding:0}}
</style></head><body><div class="bar"><button onclick="print()">列印／存成 PDF</button>　<span class="m">${student ? "發給學生的版本：只含已送出的小組作答。組員不同時分開列印" : "老師版：含個人作答與課堂回饋，不要發給學生"}</span></div>${body || "<p>還沒有作答資料。</p>"}</body></html>`;
  }

  /* ---------- 匯出 ---------- */
  async function exportAs(kind) {
    sync();
    const items = me.list ? chosen() : [], print = kind === "teacher" || kind === "student";
    if (me.busy || !items.length) return;
    const run = me.run = {}, live = () => me.run === run && T.sid === me.sid && T.token === me.token;
    me.error = ""; me.busy = kind;
    let popup;
    try {
      // 手機瀏覽器只允許在點擊當下開啟新視窗。失敗時關閉空白頁
      if (print) { popup = window.open("", "_blank"); if (popup) popup.document.body.textContent = "讀取最新作答中…"; }
      render(true);
      const r = await RD.fetch(items);
      if (!r || !live() || popup?.closed) return;
      if (r.failed.length) {
        me.error = `無法讀取${items.filter(s => r.failed.includes(s.id)).map(s => name(s.lesson)).join("、")}的最新作答，未匯出。請再按一次匯出按鈕重試。`;
        return;
      }
      const list = items.map(s => r.ok[s.id]);
      if (kind === "sheet") sheet(list);
      else if (kind === "score") scoreSheet(list);
      else if (kind === "student" && !list.some(D => LESSONS[D.session.lesson].pages.some(forStudents))) me.error = "這幾節沒有小組作答，沒有發給學生的版本。";
      else {
        const url = URL.createObjectURL(new Blob([groupsHTML(kind, list)], { type: "text/html;charset=utf-8" }));
        if (popup) { popup.location.replace(url); popup = null; }
        else location.href = url;
      }
    } catch {
      if (live()) me.error = "匯出失敗，請再按一次匯出按鈕重試。";
    } finally {
      if (popup && !popup.closed) popup.close();
      if (me.run === run) { me.busy = ""; me.run = null; if (T.sid === me.sid) render(true); }
    }
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("button[data-rc]");
    if (!t || t.disabled) return;
    if (t.dataset.rc === "reload") { sync(); if (!me.job) { load(); render(true); } }
    if (t.dataset.rc === "export") exportAs(t.dataset.v);
  });
  document.addEventListener("change", e => {
    const t = e.target, key = t.dataset?.rc;
    if (!["from", "to", "pick"].includes(key)) return;
    sync();
    if (me.list && !me.busy) {
      me.error = "";
      if (key === "pick") me.pick[t.dataset.n] = t.value;
      else {
        me[key] = +t.value;
        // 選反了（從第 5 節到第 3 節）：另一頭跟著移到同一節
        if (!range().length) me[key === "from" ? "to" : "from"] = me[key];
      }
    }
    render(true);
  });

  return Object.assign(me, { panel, scorePanel, teams });
})();
