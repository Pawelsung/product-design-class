/* 開發用：投影畫面檢查工具（不會連到資料庫）。
   用法：在本機開 teacher.html，於主控台載入本檔後執行 screenCheck()。
   會用假資料把兩節課每一頁、每個狀態都畫一次，回報：
   - 最小字級（換算成 16:9 簡報的 pt；門檻：內容 18、副標 24、標題 32）
   - 有沒有東西超出畫面或被切掉 */
(function () {
  const G = {}; for (let i = 1; i <= 30; i++) G[i] = Math.ceil(i / 4) > 8 ? 8 : Math.ceil(i / 4);   // 8 組
  const R = { 1: buildRoles(G, 1), 2: buildRoles(G, 2) };
  const now = Date.now();
  const P = (page, seat, sent, extra) => Object.assign({ page, owner: "p" + seat, data: sent, sent, sent_ms: now + seat * 1000 }, extra || {});
  const Gr = (page, g, sent, extra) => Object.assign({ page, owner: "g" + g, data: sent, sent, sent_ms: now + g * 1000 }, extra || {});
  const seats = Array.from({ length: 26 }, (_, i) => i + 1), groups = [1, 2, 3, 4, 5, 6, 7, 8];
  const longNote = ["趕時間的上班族，在通勤的時候會用", "小孩，在上學的時候裝一點點水", "包包很小的人，在逛街的時候用", "吃藥的人，在外面要配溫水的時候用", "登山的人，在想減輕重量的時候", "嬰兒的爸媽，在泡奶粉的時候會用"];
  const needs = [["左撇子的學生", "上美術課剪紙時", "需要一把左手也好握的剪刀"], ["戴手套的人", "冬天騎車等紅燈時", "需要不用脫手套就能打開的蓋子"], ["低年級小朋友", "自己裝水的時候", "需要不容易打翻的瓶口"], ["阿公阿嬤", "手沒力的時候", "需要輕輕一按就開的設計"]];
  const aiLines = ["學生：需要一手就能打開的蓋子", "老人：需要輕一點的壺身", "小孩：需要不會燙手的把手", "上班族：需要放進包包不漏水", "運動員：需要大容量又好握", "女生：需要粉紅色的外觀"];

  function responses(lesson) {
    const out = [];
    const pages = LESSONS[lesson].pages;
    pages.forEach(p => {
      if (p.type === "vote") seats.slice(0, 24).forEach(s => out.push(P(p.id, s, { choice: p.options[s % p.options.length] })));
      if (p.type === "wall") seats.slice(0, 24).forEach(s => out.push(P(p.id, s, { text: longNote[s % longNote.length] })));
      if (p.type === "sort") groups.forEach(g => out.push(Gr(p.id, g, null, { data: { order: [0, 1, 2, 3, 4, 5] }, sent: g < 7 ? {} : null, attempts: g === 8 ? [] : g % 3 === 0 ? [{ orderOk: false, descOk: true, ms: 90000, order: [1, 0, 2, 3, 4, 5], desc: [0, 1, 2, 3, 4, 5] }, { orderOk: g !== 6, descOk: true, ms: 150000 + g * 1000, order: g !== 6 ? [0, 1, 2, 3, 4, 5] : [1, 0, 2, 3, 5, 4], desc: [0, 1, 2, 3, 4, 5] }] : [{ orderOk: true, descOk: true, ms: 60000 + g * 7000, order: [0, 1, 2, 3, 4, 5], desc: [0, 1, 2, 3, 4, 5] }] })));
      if (p.type === "judge") groups.forEach(g => out.push(Gr(p.id, g, { rows: p.rows.map((_, i) => ({ v: ["對", "錯", "籠統"][(g + i) % 3], why: "課本說這個階段要先找問題" })) })));
      if (p.type === "form" && p.id === "1-8") groups.forEach(g => out.push(Gr(p.id, g, { product: PRODUCTS[g % PRODUCTS.length], pain: "下雨天一手撐傘、一手拿東西的時候很難打開", stages: ["訪問十個同學怎麼用", "畫三種不同的草圖", "決定整體的結構和材料", "畫出每個零件的尺寸", "做原型請同學試用再修改", "先做一小批看看哪裡有問題"] })));
      if (p.type === "form" && p.id !== "1-8") groups.forEach(g => out.push(Gr(p.id, g, { target: "常常戴手套工作的人", basis: "使用時的情境", needs: needs.slice(0, 3).map(n => n[2]) })));
      if (p.type === "feedback") seats.slice(0, 20).forEach(s => out.push(P(p.id, s, { a: ["有"] })));
      if (p.type === "glove") seats.forEach(s => out.push(P(p.id, s, { r1: { a0: s % 3 ? "順利" : "卡住了", a1: s % 5 ? "順利" : "卡住了", a2: "順利" }, r2: { a0: s % 2 ? "卡住了" : "順利", a1: s % 3 ? "順利" : "時間到沒做完", a2: s % 4 ? "順利" : "卡住了" } })));
      if (p.type === "voice") seats.slice(0, 22).forEach(s => out.push(P(p.id, s, { product: PRODUCTS[G[s] % PRODUCTS.length], a: ["我在體育課後想喝水的時候用", "蓋子太緊，手濕濕的打不開", "希望可以單手就打開"] })));
      if (p.type === "cards") groups.forEach(g => out.push(Gr(p.id, g, g < 7 ? {} : null, { data: { cards: [1, 2], needs: needs.slice(0, g % 2 ? 4 : 3).map((n, i) => ({ who: n[0], when: n[1], need: n[2], src: i === 2 && g % 3 === 0 ? { guess: true, voice: [], role: [] } : { voice: [1], role: [], guess: false } })) } })));
      if (p.type === "aicompare") groups.forEach(g => { const judge = {}; aiLines.forEach((l, i) => { if (g < 6 || i < 3) judge[l] = { t: "有想到", c: ["green", "yellow", "red"][(g + i) % 3] }; }); out.push(Gr(p.id, g, g < 5 ? {} : null, { data: { ai: { lines: g === 8 ? [] : aiLines, handed: g < 7 }, judge } })); });
      if (p.type === "tricolor") seats.slice(0, 24).forEach(s => out.push(P(p.id, s, { c: ["green", "yellow", "red"][s % 3], why: ["我們的心聲卡有三張都提到這件事", "只有一個人這樣說，還要再問問看", "沒有資料，而且把所有人說成一樣"][s % 3] })));
      if (p.type === "pickone") groups.forEach(g => out.push(Gr(p.id, g, { line: aiLines[g % aiLines.length], c: ["green", "yellow", "red"][g % 3], why: "我們訪問的時候沒有人提到這一點，所以還要再查證" })));
    });
    return out;
  }

  function states(p) {
    const s = [["open", { open: true }]];
    const stepMax = p.intro3 ? p.intro3.length + (p.lines || []).length : p.lines ? p.lines.length : p.rows && p.type === "reveal" ? p.rows.length : p.pair ? p.pair.length + (p.imgFirst ? 1 : 0) : 0;
    if (stepMax) { s.push(["step-mid", { open: true, step: Math.ceil(stepMax / 2) }]); s.push(["step-all", { ended: true, step: stepMax }]); }
    if (p.intro3) s.push(["step-intro", { open: true, step: p.intro3.length }]);
    if (["vote", "sort", "judge", "tricolor"].includes(p.type)) s.push(["published", { published: true, ended: true, answer: p.options && p.options[1], why: "做出原型試用後發現問題再修改，這是測試修正階段要做的事。", step: stepMax, answers: p.rows && p.type === "judge" ? p.rows.map((_, i) => ({ v: ["對", "錯", "籠統"][i % 3], to: "概念發展", why: "這是在比較不同的想法，不是在決定尺寸" })) : undefined }]);
    if (p.type === "glove") { s.push(["reset", { round: 1, phase: "reset", ended: true }]); s.push(["published", { round: 2, phase: "r2", ended: true, published: true }]); }
    if (p.panels) s.push(["panel2", { open: true, panel: 1 }]);
    if (p.revealImg) s.push(["reveal2", { open: true, reveal2: true }]);
    if (p.type === "form" || p.type === "pickone") s.push(["focus", { open: true, focus: 2 }]);
    if (p.type === "cards") s.push(["seg2", { open: true, seg: 2 }]);
    if (p.kinTask) [1, 2, 3].forEach(i => s.push(["kin" + i, { step: i }]));
    return s;
  }

  function show(lesson, page, ps, opt) {
    opt = opt || {};
    const pages = { [page]: ps || {} };
    if (lesson === 2) pages["2-2"] = pages["2-2"] || { round: 2, phase: "r2", ended: true, published: true };
    T.token = null; T.sid = "x"; // 沒有憑證就不會輪詢，檢查到一半不會被換掉
    T.session = { id: "x", code: "0000", lesson, label: "示範班", class_label: "九年 16 班", seats: 30, groups: G, reps: R[lesson].reps, ai_ops: R[lesson].ai, rev: 1,
      state: { page, pages, products: opt.noProducts ? {} : { 1: "水壺", 2: "書包", 3: "遊戲手把", 4: "雨傘", 5: "鉛筆盒", 6: "耳機", 7: "水壺", 8: "書包" } } };
    T.devices = seats.map(s => ({ seat: s, device: "d" + s, status: "active", seen_ms: Date.now() }));
    T.responses = opt.empty ? [] : (show.cache[lesson] = show.cache[lesson] || responses(lesson));
    T.priv = { "1-5": { key: { order: [0, 1, 2, 3, 4, 5], desc: [0, 1, 2, 3, 4, 5] } }, "1-7": {} };
    T.net = true; T.mode = "screen"; T.phase = "screen"; document.body.classList.add("screen");
    render(true);
    return "ok";
  }
  show.cache = {};

  const PT = px => px / innerHeight * 540;
  function measure() {
    const sc = document.querySelector(".sc"); if (!sc) return { err: "no .sc" };
    const small = {}; let min = 999;
    const tw = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) {
      const n = tw.currentNode; if (!n.nodeValue.trim()) continue;
      const el = n.parentElement; if (!el.getClientRects().length || el.closest("[hidden], svg, .sc-foot, .sc-seats, .qr")) continue;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.color === "rgba(0, 0, 0, 0)") continue;
      const pt = PT(parseFloat(cs.fontSize)); if (pt < min) min = pt;
      if (pt < 17.9) { const k = (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : el.tagName.toLowerCase()) + "<" + ((el.parentElement.className || "").toString().split(" ")[0] || el.parentElement.tagName.toLowerCase()); small[k] = Math.round(pt * 10) / 10; }
    }
    const h1 = sc.querySelector(".sc-top h1, .cv-title"), sub = sc.querySelector(".sc-sub");
    const off = [];
    sc.querySelectorAll("*").forEach(el => {
      if (el.closest("svg") && el.tagName !== "svg") return;
      if (el.closest(".meme-crop")) return;
      if (el.closest("[data-pager-hidden]") || !el.getClientRects().length) return;
      const r = el.getBoundingClientRect();
      if (r.bottom > innerHeight + 1.5 || r.right > innerWidth + 1.5) off.push((el.className || el.tagName).toString().split(" ")[0] + "@" + Math.round(r.bottom - innerHeight) + "," + Math.round(r.right - innerWidth));
      else if (el.scrollHeight > el.clientHeight + 3 && getComputedStyle(el).overflowY === "hidden" && !el.matches("[data-pager], .clip, .clip2, .sc, .meme-crop")) off.push("clip:" + (el.className || el.tagName).toString().split(" ")[0] + "+" + (el.scrollHeight - el.clientHeight));
    });
    // 內容互相重疊：.sc-body 的直接子元素超出 .sc-body
    const body = sc.querySelector(".sc-body"), foot = sc.querySelector(".sc-foot");
    if (body && foot && body.scrollHeight > body.clientHeight + 3) off.push("body+" + (body.scrollHeight - body.clientHeight));
    return { min: Math.round(min * 10) / 10, h1: h1 ? Math.round(PT(parseFloat(getComputedStyle(h1).fontSize)) * 10) / 10 : null, sub: sub ? Math.round(PT(parseFloat(getComputedStyle(sub).fontSize)) * 10) / 10 : null, small, off: [...new Set(off)].slice(0, 6), pager: [...sc.querySelectorAll("[data-pager]")].map(e => e.dataset.pages || "1").join("/") };
  }

  // 等字型、圖片與排版就緒，僅在測試中將有限次動畫推進到結尾。
  async function settle() {
    const sc = document.querySelector(".sc");
    await Promise.all([...sc.querySelectorAll("img")].map(img => img.decode()));
    await document.fonts.ready;
    for (const animation of sc.getAnimations({subtree: true})) {
      if (Number.isFinite(animation.effect.getComputedTiming().endTime)) animation.finish();
    }
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  async function checkPages() {
    await settle();
    const result = measure();
    const boxes = [...document.querySelectorAll(".sc [data-pager]")];
    const count = Math.max(1, ...boxes.map(box => +box.dataset.pages || 1));
    for (let page = 0; page < count; page++) {
      if (page) {
        boxes.forEach((_, i) => { PAGER.idx[i] = page; });
        runPagers();
        await settle();
      }
      for (const box of boxes) {
        const dots = box.querySelector(":scope > .pg-dots:not([hidden])");
        const bottom = dots ? dots.getBoundingClientRect().top : box.getBoundingClientRect().bottom;
        const items = box.querySelectorAll(box.dataset.pagerItems || ":scope > :not(.pg-dots)");
        for (const item of items) {
          if (item.hidden || !item.getClientRects().length) continue;
          const over = item.getBoundingClientRect().bottom - bottom;
          if (over > 1.5) {
            result.off.push(box.className + " 第" + (page + 1) + "頁+" + Math.ceil(over));
            break;
          }
        }
      }
    }
    if (count > 1) { PAGER.idx = {}; runPagers(); }
    return result;
  }

  window.screenShow = show;
  window.screenMeasure = measure;
  window.screenStates = states;
  window.screenCheck = async function (only) {
    const rows = [];
    for (const lesson of [1, 2]) for (const p of LESSONS[lesson].pages) {
      if (only && !p.id.startsWith(only)) continue;
      for (const [name, ps] of states(p)) {
        let m;
        try { show(lesson, p.id, ps); m = await checkPages(); } catch (e) { m = { err: e.message }; }
        const bad = m.err || m.min < 17.9 || (m.h1 && m.h1 < 31.9) || (m.sub && m.sub < 23.9) || (m.off && m.off.length);
        if (!bad) { rows.ok = (rows.ok || 0) + 1; continue; }
        rows.push((bad ? "✗ " : "✓ ") + p.id + " " + name + " | min " + m.min + " h1 " + m.h1 + " sub " + m.sub + (m.pager ? " | 分頁 " + m.pager : "") + (m.err ? " | ERR " + m.err : "") + (m.off && m.off.length ? " | 超出 " + m.off.join(" ") : "") + (m.small && Object.keys(m.small).length ? " | 小字 " + Object.entries(m.small).slice(0, 4).map(([k, v]) => k + "=" + v).join(" ") : ""));
      }
    }
    return (rows.ok || 0) + " 項通過；未通過 " + rows.length + " 項\n" + rows.join("\n");
  };
})();
