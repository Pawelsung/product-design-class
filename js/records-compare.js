/* 跨班對照：同一節課在各班的完成率、正確率與離開次數，「資料」分頁的一塊，只有老師頁載入。
   點擊與下拉由這支自己監聽 data-rcmp（data-rc 是 js/records-course.js 的），不經過 js/teacher.js。
   誰該交、交了沒、上到沒、離開幾次都問 RD（js/records-data.js），分數問 scoreOf（js/scores.js），這裡只加總和排版。
   只列事實：班級照名稱排，不排名次，也不用紅綠標好壞。 */
const RCMP = (() => {
  const MAX = 8; // 一次最多比幾班
  /* sid：這份狀態是哪一堂課的，換一堂就整個重來。
     classes：[{ label, list: [課堂], pick: 課堂id 或 ""（不使用） }]，null＝還沒讀到清單
     result：{ at: 讀取時間, items: [{ label, session, stats }] }，stats 是 null 表示那一班讀不到 */
  const fresh = sid => ({ sid, classes: null, capped: false, loading: false, failed: false, busy: false, error: "", result: null });
  let S = fresh(null);
  const bare = v => String(v || "").replace(/\s/g, "");
  const nameOf = s => (s.label || "").trim() || "沒有班級名稱";

  /* ---------- 哪幾班上過這一節 ---------- */
  /* 同一個節次編號的課堂，一班一筆（新版、舊版編號不同，不會混在一起）。
     分班看班級代號；和這一堂同班的用 RD.sameClass，跟學習紀錄的判斷一致。
     舊課堂沒有代號，用班級名稱找有代號的同名班級（先找這一班）併過去，找不到才自成一班，不然同一班會自己跟自己比 */
  function group(list) {
    const now = T.session, me = { id: T.sid, code: now.code, lesson: now.lesson, label: now.class_label, created_at: now.created_at, classKey: (now.state || {}).classKey };
    const all = list.filter(s => +s.lesson === +now.lesson);
    if (!all.some(s => s.id === me.id)) all.push(me); // 清單只有最近 30 堂，這一堂可能不在裡面
    all.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    const by = new Map(), known = new Map(); // known：班級名稱 → 有代號的那一班
    const keyOf = s => s.id === me.id || RD.sameClass(s) ? "me" : s.classKey ? "key " + s.classKey : "";
    [...all.filter(s => keyOf(s) === "me"), ...all].forEach(s => { const n = bare(s.label), key = keyOf(s); if (n && key && !known.has(n)) known.set(n, key); });
    all.forEach(s => {
      const n = bare(s.label), key = keyOf(s) || known.get(n) || "name " + n;
      if (!by.has(key)) by.set(key, { mine: key === "me", list: [] });
      by.get(key).list.push(s);
    });
    // 超過 8 班時，先選這一班和最近上課的 7 班，其他的可以改選
    const classes = [...by.values()].sort((a, b) => b.mine - a.mine);
    classes.forEach((c, i) => {
      const first = c.mine ? c.list.find(s => s.id === me.id) : c.list[0];
      c.label = nameOf(first); c.pick = i < MAX ? first.id : "";
    });
    return classes.sort((a, b) => a.label.localeCompare(b.label, "zh-Hant", { numeric: true }));
  }
  async function load(again) {
    const s = S;
    s.loading = true; s.failed = false;
    const list = await RD.sessions({ lessons: [T.session.lesson], fresh: !!again }).catch(() => null);
    s.loading = false;
    if (s !== S || s.sid !== T.sid || !T.session) return; // 等的時候換了一堂課
    if (list) { s.classes = group(list); s.capped = RD.capped(list); } else s.failed = true;
    render(true);
  }
  const chosen = s => (s.classes || []).filter(c => c.pick).map(c => ({ label: c.label, session: c.list.find(x => x.id === c.pick) }));

  /* ---------- 計算 ---------- */
  /* 一班的統計，D 是 RD.fetch() 抓回來的一堂課。只算出席的人（小組頁一組算一次）。
     pages 每一筆：used 有沒有上到；all 應交、done 已交、rate 完成率（0～1）；scored 幾人或幾組有分數、got／max 得分與滿分合計、pct 正確率（0～1）。
     沒上到的頁、沒有「交」這件事的競賽計分板、沒有人有分數時，對應的欄位是 null，不能寫成 0%。
     focus 是 null 表示讀不到離開紀錄。 */
  function stats(D) {
    const seats = sessionSeatNumbers(D.session).length, sum = RD.focusSum(D);
    const pages = RD.pages(D).map(p => {
      const used = RD.used(p, D), g = scoreScope(p) === "g", turnIn = answerable(p);
      const o = { id: p.id, title: p.title, group: g, turnIn, skip: SCORE_SKIP.has(p.id), used, all: null, done: null, rate: null, got: null, max: null, scored: null, pct: null };
      if (!used) return o;
      const owners = turnIn ? RD.owners(p, D) : g ? groupIds(D.session.groups || {}).map(n => "g" + n) : [];
      if (turnIn) {
        o.all = owners.length; o.done = owners.filter(w => RD.done(p, D, w)).length;
        o.rate = o.all ? o.done / o.all : null;
      }
      // 還沒算「交」的不計分（搶答只錯一次），和課程成績表一致
      const scores = owners.filter(w => !turnIn || RD.done(p, D, w)).map(w => scoreOf(p, D, w)).filter(Boolean);
      if (scores.length) {
        o.scored = scores.length;
        o.got = scores.reduce((n, s) => n + s.got, 0); o.max = scores.reduce((n, s) => n + s.max, 0);
        o.pct = o.got / o.max;
      }
      return o;
    });
    return {
      label: D.session.class_label || "", at: D.session.created_at, seats, pages,
      focus: sum && { off: sum.off, people: sum.people, times: sum.times, secs: sum.secs, perSeat: seats ? sum.times / seats : 0 }
    };
  }
  /* 只有按了按鈕才讀，不跟著輪詢重讀。有一班讀不到，其他班照樣列 */
  async function read() {
    const s = S, items = chosen(s);
    if (s.busy || items.length < 2 || items.length > MAX) return;
    s.busy = true; s.error = ""; render(true);
    try {
      const r = await RD.fetch(items.map(x => ({ id: x.session.id, lesson: x.session.lesson })), { focus: true });
      if (r && s === S && s.sid === T.sid) s.result = { at: Clock.now(), items: items.map(x => ({ ...x, stats: r.ok[x.session.id] ? stats(r.ok[x.session.id]) : null })) };
    } catch { s.error = "讀取失敗，請再按一次。"; }
    finally { s.busy = false; if (s === S) render(true); }
  }

  /* ---------- 畫面 ---------- */
  const pct = v => v === null ? "—" : Math.round(v * 100) + "%";
  const unit = o => o.group ? "組" : "人";
  // 這一節的頁，依教材順序；只要有一班列得出來就列（備用頁沒有人用就沒有）
  const pagesIn = result => {
    const all = result.items.flatMap(x => x.stats ? x.stats.pages : []);
    return LESSONS[T.session.lesson].pages.map(p => all.find(o => o.id === p.id)).filter(Boolean);
  };
  const pageOf = (x, id) => x.stats.pages.find(o => o.id === id);
  const titleOf = o => `${o.title}${o.group ? "（小組）" : ""}${o.skip ? "（預測）" : ""}`;
  function focusText(f) {
    if (!f) return "離開紀錄讀不到";
    if (f.off) return "沒有開離開提醒";
    if (!f.times) return "沒有人離開";
    return `離開 ${f.people} 人、${f.times} 次，平均每人 ${f.perSeat.toFixed(1)} 次，共 ${fmtAway(f.secs)}`;
  }
  // 競賽計分板不收學生作答，看不出有沒有上到，只知道老師有沒有登錄
  const unusedText = o => o && !o.turnIn ? "沒有登錄成績" : "沒上到";
  function pageText(o, scorable) {
    if (!o || !o.used) return unusedText(o);
    const done = o.turnIn ? `完成 ${o.done} / ${o.all} ${unit(o)}（${pct(o.rate)}）` : "完成率 —";
    return done + (scorable ? `・${o.turnIn ? "正確率" : "平均得分率"} ${pct(o.pct)}${o.scored ? `（${o.scored} ${unit(o)}）` : ""}` : "");
  }
  const row = (label, text) => `<div class="it"><span><b>${esc(label)}</b><br><span class="small">${text}</span></span></div>`;
  // 要下載成檔案的，作答和離開紀錄都要每一班讀到
  const complete = r => r.items.every(x => x.stats && x.stats.focus);

  function resultHTML(r) {
    const pages = pagesIn(r), ok = r.items.filter(x => x.stats);
    const sums = r.items.map(x => row(x.label, `${fmtDate(x.session.created_at)}・代碼 ${esc(x.session.code)}・${x.stats
      ? `${x.stats.seats} 人出席・上到 ${x.stats.pages.filter(o => o.used).length} / ${pages.length} 頁<br>${focusText(x.stats.focus)}` : "讀不到"}`)).join("");
    const each = pages.map(p => {
      const scorable = ok.some(x => pageOf(x, p.id)?.scored), used = ok.filter(x => pageOf(x, p.id)?.used).length;
      return `<details class="box" id="d-rcmp-${esc(p.id)}"><summary>${esc(p.id)} ${esc(titleOf(p))}　<span class="small muted">${used} 班上到</span></summary><div class="t-list">${r.items.map(x => row(x.label, x.stats ? pageText(pageOf(x, p.id), scorable) : "讀不到")).join("")}</div></details>`;
    }).join("");
    return `<div class="t-list">${sums}</div>${each}
      <p class="small muted">讀取時間 ${fmtClock(r.at)}。只算出席的人，小組題一組算一次。正確率只算有分數的人；標「預測」的頁是先猜再學，答錯很正常。允許的離開不算在離開次數裡。</p>
      ${complete(r) ? "" : `<p class="small" role="alert">有班級沒有讀完整，請再按一次「重新讀取各班資料」。全部讀到才能下載。</p>`}
      <button class="btn" data-rcmp="csv" ${dis(complete(r) && !S.busy)}>下載跨班對照（CSV，可用 Excel 開）</button>`;
  }
  function pickHTML(c, i) {
    return `<label class="small">${esc(c.label)}<select data-rcmp="pick" data-i="${i}" ${dis(!S.busy)} style="margin-top:4px"><option value="">不使用</option>${c.list.map(s => `<option value="${esc(s.id)}" ${c.pick === s.id ? "selected" : ""}>${fmtDate(s.created_at)}｜代碼 ${esc(s.code)}${s.id === T.sid ? "（這一堂）" : ""}</option>`).join("")}</select></label>`;
  }
  function body() {
    if (S.failed) return `<p role="alert">無法讀取課堂清單。</p><button class="btn" data-rcmp="reload">重新讀取清單</button>`;
    if (!S.classes) { if (!S.loading) load(); return `<p class="small muted">載入各班的課堂中…</p>`; }
    const capped = S.capped ? `<p class="small muted">清單只有全部班級最近的 30 堂，更早的課堂不在裡面。</p>` : "";
    if (S.classes.length < 2) return `<p class="small muted">這一節目前只有這一班上過。</p>${capped}`;
    const n = chosen(S).length;
    return `<p class="small muted">比較各班上同一節課的完成率、正確率與離開次數。預設用每一班最近的一堂。</p>
      <details class="box" id="d-rcmp-pick"><summary>用哪一堂（已選 ${n} 班）</summary><div class="stack" style="margin-top:8px">${S.classes.map(pickHTML).join("")}</div></details>${capped}
      ${n < 2 ? `<p class="small">至少選兩個班才能對照。</p>` : n > MAX ? `<p class="small">一次最多比 ${MAX} 班，請把幾班改成「不使用」。</p>` : ""}
      <button class="btn" data-rcmp="read" ${dis(n >= 2 && n <= MAX && !S.busy)}>${S.result ? "重新讀取各班資料" : "讀取各班資料"}</button>
      ${S.busy ? `<p class="small" role="status">讀取各班作答中…</p>` : ""}${S.error ? `<p class="small" role="alert">${esc(S.error)}</p>` : ""}
      ${S.result ? resultHTML(S.result) : ""}`;
  }
  // 每次重畫都會叫到：清單只在還沒有、也不在抓的時候才抓
  function panel() {
    if (S.sid !== T.sid) S = fresh(T.sid);
    return `<div class="t-sec"><h3>下課後：跨班對照（${esc(lessonName(T.session.lesson))}）</h3>${body()}</div>`;
  }

  /* ---------- CSV：一班一頁一列，每班最後一列是離開次數 ---------- */
  const num = v => v === null ? "" : String(Math.round(v * 1000) / 10);
  function day(iso) { // 寫出年份，Excel 才不會當成今年
    if (!iso) return "";
    const d = new Date(iso), two = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }
  // 產品設計的頁碼像「1-5」，直接寫會被 Excel 當成 1 月 5 日
  const pageNo = id => /^\d+-\d+$/.test(id) ? `第 ${id} 頁` : id;
  function rows(r) {
    const out = [["班級", "上課日期", "頁", "標題", "應交", "已交", "完成率(%)", "計分人數或組數", "正確率(%)"]], pages = pagesIn(r);
    r.items.forEach(x => {
      const head = [x.label, day(x.session.created_at)];
      pages.forEach(p => {
        const o = pageOf(x, p.id), name = [pageNo(p.id), titleOf(p) + (p.turnIn ? "" : "（平均得分率）")];
        if (!o || !o.used) out.push([...head, ...name, "", "", unusedText(o), "", ""]);
        else out.push([...head, ...name, o.all ?? "", o.done ?? "", o.turnIn ? num(o.rate) : "—", o.scored ?? "", num(o.pct)]);
      });
      out.push([...head, "離開次數", focusText(x.stats.focus), "", "", "", "", ""]);
    });
    return out;
  }
  function download() {
    if (!S.result || !complete(S.result)) return;
    const safe = v => bare(v).replace(/[\\/:*?"<>|]/g, ""), n = T.session.lesson;
    saveCSV(`跨班對照_${[courseTitle(courseOfLesson(n)), lessonName(n)].map(safe).filter(Boolean).join("_")}.csv`, rows(S.result));
  }

  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-rcmp]");
    if (!t || t.disabled || S.sid !== T.sid) return;
    if (t.dataset.rcmp === "read") read();
    if (t.dataset.rcmp === "csv") download();
    if (t.dataset.rcmp === "reload" && !S.loading) { load(true); render(true); }
  });
  document.addEventListener("change", e => {
    const t = e.target, c = t.dataset?.rcmp === "pick" && S.sid === T.sid && !S.busy && S.classes?.[+t.dataset.i];
    if (!c) return;
    c.pick = t.value; S.result = null; S.error = ""; // 換了課堂，舊的對照就不是選到的那幾堂了
    render(true);
  });

  return { panel, stats };
})();
