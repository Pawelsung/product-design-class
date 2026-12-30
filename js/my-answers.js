/* 學生「我的作答」：算出這一節每一頁交了沒，並把作答整理成「題目／我的回答」。
   純計算：不碰畫面、不連線、不讀 S，資料都由參數傳進來。目前只有這一層，還沒有任何入口或畫面用到它
   （畫面要老師先看過示意圖、同意才做）。
   交了沒的規則和老師控制台的 nbProgress()（js/teacher-class.js）一致；tests/my-answers.test.cjs 逐頁對照。
   只回純文字，畫到畫面上要先 esc()；只回學生自己寫的，不附正確答案。

   MYANS.list(o)      老師開放過的作答頁，照課程順序，臨時畫板排最後
     o = { pages, state, mine, grp, group, reps, unsynced }：LESSONS[節次].pages、S.session.state、S.mine、S.grp、
         S.group、S.session.reps，以及選填的 unsynced(p)（這台還有內容沒存到伺服器就回 true）
     每一項的 answer：sent 已送出｜changed 送出後又改過｜retry 排序賽錯一次、還沒完成｜draft 寫了還沒送｜
                      empty 沒寫｜none 現在不用交
   MYANS.counts(清單)  { total, sent, missing, fixable }；fixable 是沒交、而且老師還在收的頁數
   MYANS.rows(p, 作答) [{ q 題目, a 我的回答 }]；q 可能是空字串 */
const MYANS = (() => {
  // 做完自動交的工具，和有自己規則的題型：草稿和送出的內容不同，不代表學生改過沒送（例如打字母的對戰成績只存草稿）
  const AUTO = ["sort", "arcade", "energysort", "gearlab", "household", "readaloud", "assembly", "rdata", "rshow"];
  // 畫板程式登入後才在背景載，還沒載好時 answerable() 會說不用作答。課後任務看截止時間、不看開放狀態，不列
  const canAnswer = p => !!p && !p.homework && (p.type === "sketch" || answerable(p));
  const str = v => v === null || v === undefined ? "" : String(v).trim();
  const isCore = p => !TOOLS[p.type] && p.type !== "sketch";

  /* 有沒有真的寫東西。數字 0 是「選第一個」，要算；內建題型的 false 是沒勾，不算 */
  function filled(v, core) {
    if (v === null || v === undefined) return false;
    if (typeof v === "string") return v.trim() !== "";
    if (typeof v === "boolean") return v || !core;
    if (typeof v === "number") return true;
    return Object.values(v).some(x => filled(x, core));
  }
  function wrote(p, data) {
    if (p.type === "rubric") return Object.values((data && data.stars) || []).some(n => n > 0) || !!str(data && data.suggest);
    if (p.type === "voice") return !!data && (!!data.unused || filled(data.a, true)); // 產品是程式補上的，不算
    if (p.type === "cards") return filled(data && data.needs, true); // 只抽了角色卡不算寫過
    if (p.type === "elecbill") { const m = (data && data.mine) || {}; return filled(data && data.guesses) || !!str(m.name) || m.w > 0 || m.h > 0; } // 打過字又清空，會留下一組 0
    return filled(data, isCore(p));
  }

  /* 上台報告：只看現在上台的那一組，和老師端的 tally() 一樣。還沒有人上台、或台上就是自己這一組，就不用交 */
  function showTarget(x, group) { return x.now && String(x.now) !== String(group) ? String(x.now) : null; }
  /* 手套分兩輪、上台報告分組別：現在要交的只有其中一格，之前交過的不能算成「這一次寫了還沒送」 */
  function slotKey(p, x, group) { return p.type === "glove" ? "r" + (x.round || 1) : p.type === "rshow" ? showTarget(x, group) : null; }
  function sentOK(p, x, row, group) {
    const sent = row && row.sent;
    if (p.type === "sort") { const a = (row && row.attempts) || []; return a.length >= 2 || a.some(t => t.orderOk && t.descOk); }
    if (p.type === "rshow") { const g = showTarget(x, group); return !!g && !!str(sent && sent[g] && sent[g].good); }
    if (p.type === "glove") return !!(sent && sent[slotKey(p, x, group)]);
    return !!sent;
  }
  function status(p, o) {
    const x = pstate(o.state, p.id), team = p.scope === "g";
    const row = ((team ? o.grp : o.mine) || []).find(r => r.page === p.id) || null; // 頁名要完全相等：重設過的舊作答是「頁~時間」
    const tries = !!(row && row.attempts && row.attempts.length), key = slotKey(p, x, o.group);
    const has = !!row && (wrote(p, row.data) || !!row.sent || tries);
    const hasNow = key ? !!row && wrote(p, (row.data || {})[key]) : has;
    const reached = !!(x.open || x.ended || x.published || x.openedAt) || has; // 還沒上到的頁不列，也不算沒交
    const none = p.type === "rshow" && !key;
    const sent = !none && sentOK(p, x, row, o.group);
    const changed = sent && !AUTO.includes(p.type) && !same(row.data, row.sent);
    const slot = p.type === "cards" && x.seg === 2 ? p.slot2 : p.slot;
    return {
      id: p.id, title: p.title, adhoc: !!p.adhoc, optional: !!p.optional, page: p, row,
      team, rep: team ? +(((o.reps || {})[slot] || {})[o.group]) || null : null,
      reached, open: !!x.open,
      answer: none ? "none" : sent ? (changed ? "changed" : "sent") : p.type === "sort" && tries ? "retry" : hasNow ? "draft" : "empty",
      missing: reached && !none && !sent, unsynced: !!(o.unsynced && o.unsynced(p)), sent_ms: (row && row.sent_ms) || null
    };
  }
  /* 老師臨時開過的畫板，照開的先後 */
  function adhocPages(state) {
    const pages = (state && state.pages) || {};
    return Object.keys(pages).filter(id => /^sk-\d+$/.test(id)).sort((a, b) => +a.slice(3) - +b.slice(3))
      .map(id => ({ id, type: "sketch", adhoc: true, title: (pages[id] && pages[id].title) || "手寫畫板" }));
  }
  function list(o) {
    return [...(o.pages || []).filter(canAnswer), ...adhocPages(o.state)].map(p => status(p, o)).filter(s => s.reached);
  }
  function counts(items) {
    const missing = items.filter(s => s.missing), need = items.filter(s => s.answer !== "none");
    return { total: need.length, sent: need.length - missing.length, missing: missing.length, fixable: missing.filter(s => s.open).length };
  }

  /* 作答整理成 [{ q 題目, a 我的回答 }]；沒寫的題目不列 */
  function build(p, d) {
    const out = [], add = (q, a) => { if (str(a)) out.push({ q: str(q), a: str(a) }); };
    if (!d || typeof d !== "object") return out;
    const color = c => COLORS[c] ? COLORS[c].label : "";
    const chain = a => (a || []).some(Boolean) ? a.map(n => n || "？").join(" → ") : ""; // 排順序的題：空格用「？」
    switch (p.type) {
      case "vote": add(p.question || p.caption, d.choice); break;
      case "wall": add(p.prompt, d.text); break;
      case "sort": add("我們排的順序", chain(d.order)); add("我們選的說明", chain(d.desc)); break;
      case "presort": add("我排的順序", chain(d.order)); break;
      case "judge": p.rows.forEach(([stage], i) => {
        const r = (d.rows || [])[i] || {};
        add(`${i + 1}．${stage}`, [r.v === "對" ? "放對" : r.v === "錯" ? `放錯，應該在：${r.to || "還沒選"}` : r.v ? "太籠統" : "", r.basis ? `依據 ${r.basis}` : "", r.rewrite ? `改寫：${r.rewrite}` : ""].filter(Boolean).join("；"));
      }); break;
      case "form": p.fields.forEach(f => {
        const v = d[f.key], label = String(f.label || "").replace(/〔產品〕/g, "產品");
        if (f.kind === "product") add(label, productText(d.product));
        else if (f.kind === "stages") STAGES.forEach((s, i) => add(`${i + 1} ${s}`, (v || [])[i]));
        else if (Array.isArray(v)) v.forEach((t, i) => { const src = f.kind === "list3src" && str(t) ? srcText((d.needSrc || [])[i]) : ""; add(`${label}（${i + 1}）`, str(t) + (src ? `（${src}）` : "")); });
        else add(label, v);
      }); break;
      case "feedback": p.questions.forEach((q, i) => add(q, (d.a || [])[i])); break;
      case "survey": p.items.forEach(it => add(it.label, Array.isArray(d[it.key]) ? d[it.key].join("、") : d[it.key])); break;
      case "wsq": p.sections.forEach(sec => sec.items.forEach(it => {
        const v = d[it.key];
        add(it.label, it.kind === "order6" ? chain(v) : it.kind === "stagepair" ? (v ? [v.stage, v.text].filter(Boolean).join("：") : "") : v);
      })); break;
      case "glove": [1, 2].forEach(n => GLOVE_ACTIONS.forEach((act, i) => {
        const r = d["r" + n] || {}, why = [...(r["c" + i] || []), r["w" + i]].filter(Boolean);
        add(`第${n === 1 ? "一" : "二"}輪　${act}`, r["a" + i] ? r["a" + i] + (why.length ? `（${why.join("、")}）` : "") : "");
      })); break;
      case "voice": VOICE_GUIDES[d.unused ? 1 : 0].forEach((q, i) => add(q, (d.a || [])[i])); break;
      case "cards":
        add("抽到的角色卡", (d.cards || []).map(c => roleCard(c).name).join("、"));
        (d.needs || []).forEach((n, i) => add(`需求 ${i + 1}`, [n.who, n.when, n.need].filter(Boolean).join("，")));
        break;
      case "aicompare": ((d.ai || {}).lines || []).forEach((l, i) => {
        const j = (d.judge || {})[l] || {};
        add(`${i + 1}．${l}`, [j.t ? `我們${j.t === "有" ? "有" : "沒有"}想到` : "", color(j.c)].filter(Boolean).join("，") || "還沒判斷");
      }); break;
      case "tricolor": add(p.quote, [color(d.c), d.why].filter(Boolean).join("：")); break;
      case "pickone": add("我們選的一條", d.line); add("判斷", [color(d.c), d.why].filter(Boolean).join("：")); break;
      case "rubric": p.items.forEach((it, i) => add(it, (d.stars || [])[i] ? `${d.stars[i]} 顆星` : "")); add(p.suggest, d.suggest); break;
      case "needcheck": {
        const c = d.check || {};
        add("我們選的需求", typeof d.pick === "number" ? `第 ${d.pick + 1} 條` : "");
        p.checks.forEach((t, i) => add(t, (c.c || [])[i] ? "有" : "")); add(p.suggest, c.suggest); break;
      }
      // 小測不能用工具的投影摘要，那裡會附上對錯和正確答案
      case "rquiz": p.items.forEach((it, i) => { const k = (d.a || {})[i]; add(it.q, k === null || k === undefined ? "" : it.options[k]); }); break;
      default: {
        if (!wrote(p, d)) break; // 有些工具對空白作答也會寫「任務 0/3」「未測試」
        const tool = TOOLS[p.type], text = tool && tool.summary ? tool.summary(p, d) : "";
        add("", text || (p.type === "sketch" && d.text) || "");
      }
    }
    return out;
  }
  /* 內容格式對不上（舊資料、教材改過題目）就不列內容，只顯示狀態，不能讓整個清單壞掉 */
  function rows(p, d) { try { return build(p, d); } catch (err) { return []; } }
  return { canAnswer, wrote, status, list, counts, rows };
})();
