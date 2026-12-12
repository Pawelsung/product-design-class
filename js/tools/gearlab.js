/* 工具：齒輪實驗室 Gear Lab（第 3 節）
   兩個平齒輪（主動輪 Driver、被動輪 Driven），用 −／＋ 或滑桿調齒數（8–40，步進 4），requestAnimationFrame 轉動：
   被動輪轉速＝主動輪 × 主動齒數／被動齒數，方向相反。齒輪比＝被動：主動（化簡）。
   三個任務：① Faster 被動輪比主動輪小 ② Stronger 被動輪比主動輪大 ③ Change direction 切到「冠齒輪」看轉 90 度。
   學生資料（個人）：{ missions: { fast: {a,b}, strong: {a,b}, turn: true }, ratio: "3:1" }，每完成一項存草稿，三項都完成就送出。
   投影：老師在控制台調齒數（課堂狀態 x.demo = { a, b, mode }），投影的大齒輪跟著轉＋全班任務完成人數。 */
(function () {
  const MIN = 8, MAX = 40, STEP = 4, M = 4.6;  // M：齒輪模數（SVG 單位）
  const L = {};               // 每頁這台平板目前的齒數與模式
  const loc = p => L[p.id] || (L[p.id] = { a: 12, b: 24, mode: "spur" });
  const clamp = n => Math.max(MIN, Math.min(MAX, n));
  const gcd = (x, y) => y ? gcd(y, x % y) : x;
  const ratioOf = (a, b) => { const g = gcd(a, b); return `${b / g}:${a / g}`; };
  const num = v => (Math.round(v * 100) / 100).toString();

  /* ---------- 齒輪圖 ---------- */
  function gearPath(N, m) {
    const r = N * m / 2, ra = r + m, rr = r - 1.25 * m, st = 2 * Math.PI / N, pts = [];
    for (let i = 0; i < N; i++) {
      const t = i * st;
      [[rr, t - st * .30], [ra, t - st * .15], [ra, t + st * .15], [rr, t + st * .30]].forEach(([R, A]) => pts.push((R * Math.cos(A)).toFixed(1) + " " + (R * Math.sin(A)).toFixed(1)));
    }
    return "M" + pts.join(" L") + " Z";
  }
  function gear(id, N, m, cls) {
    const r = N * m / 2;
    return `<g id="${id}"><path class="gl-${cls}" d="${gearPath(N, m)}"/><circle r="${Math.max(6, r * .45).toFixed(1)}" class="gl-hub"/><line x1="0" y1="0" x2="${(r - 1.6 * m).toFixed(1)}" y2="0" class="gl-mark"/><circle r="3.5" class="gl-axle"/></g>`;
  }
  /* 兩個平齒輪：viewBox 400×230，齒數最多 40＋40 也放得下 */
  function spurSVG(pre, a, b) {
    const W = (a + b) * M + 2 * M, x1 = (400 - W) / 2 + (a / 2 + 1) * M, x2 = x1 + (a + b) * M / 2, y = 120;
    return `<svg class="gl-svg" viewBox="0 0 400 230" role="img" aria-label="主動輪 ${a} 齒，被動輪 ${b} 齒">
      <g transform="translate(${x1.toFixed(1)} ${y})">${gear(pre + "ga", a, M, "drv")}</g>
      <g transform="translate(${x2.toFixed(1)} ${y})">${gear(pre + "gb", b, M, "dvn")}</g>
      <text x="${x1.toFixed(1)}" y="${(y - (a / 2 + 1) * M - 6).toFixed(1)}" class="gl-lab">${a}</text><text x="${x2.toFixed(1)}" y="${(y - (b / 2 + 1) * M - 6).toFixed(1)}" class="gl-lab">${b}</text></svg>`;
  }
  /* 冠齒輪側視圖：扇葉軸（左右方向）→ 冠齒輪（側面看是一條直條，齒朝右）→ 平齒輪（輪軸朝向你） */
  function crownSVG(pre) {
    return `<svg class="gl-svg" viewBox="0 0 400 230" role="img" aria-label="冠齒輪把扇葉軸的轉動轉 90 度傳到輪軸">
      <rect x="58" y="111" width="132" height="8" rx="3" class="gl-rod"/>
      <g transform="translate(58 115)"><ellipse id="${pre}f1" rx="8" ry="70" class="gl-blade"/><ellipse id="${pre}f2" rx="8" ry="70" class="gl-blade b2"/><circle r="6" class="gl-axle"/></g>
      <rect x="186" y="35" width="14" height="160" rx="3" class="gl-dvn"/>
      <path id="${pre}cb" class="gl-ct back" d=""/><path id="${pre}ct" class="gl-ct" d=""/>
      <g transform="translate(236 115)"><g id="${pre}cs"><path class="gl-drv2" d="${gearPath(10, M)}"/><line x1="0" y1="0" x2="16" y2="0" class="gl-mark"/></g><circle r="5" class="gl-axle"/><circle r="2" fill="#fff"/></g>
      <text x="120" y="140" class="gl-lab">Fan axle 扇葉軸 ⟷</text>
      <text x="193" y="214" class="gl-lab">Crown gear 冠齒輪</text>
      <text x="318" y="100" class="gl-lab">Spur gear 平齒輪</text><text x="318" y="118" class="gl-lab small">⊙ wheel axle 輪軸</text><text x="318" y="134" class="gl-lab small">（朝向你 points at you）</text>
      <text x="300" y="186" class="gl-lab big">↻ 90°</text></svg>`;
  }

  /* ---------- 動畫（一個 rAF 迴圈；每格用 id 找元素，畫面重畫也不會斷） ---------- */
  let raf = null, last = 0, theta = 0, spec = null;
  function animate(fn) { spec = fn; if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    const s = spec && spec();
    if (!s) { raf = null; return; }
    theta += dt * 50;                                  // 主動輪：每秒 50 度
    const $ = id => document.getElementById(s.pre + id);
    if (s.mode === "crown") {
      const ct = $("ct"); if (!ct) { raf = null; return; }
      const ph = theta * Math.PI / 180 * .6, N = 24, R = 80, cy = 115, w = 2 * Math.PI * R / N * .5;
      let front = "", back = "";
      for (let k = 0; k < N; k++) {
        const f = ph + k * 2 * Math.PI / N, c = Math.cos(f), y = cy + R * Math.sin(f), h = Math.max(1, w * Math.abs(c));
        const d = `M200 ${(y - h / 2).toFixed(1)} h12 v${h.toFixed(1)} h-12 Z`;
        if (c > 0) front += d; else back += d;
      }
      ct.setAttribute("d", front); const cb = $("cb"); if (cb) cb.setAttribute("d", back);
      const f1 = $("f1"), f2 = $("f2");
      if (f1) f1.setAttribute("transform", `scale(1 ${Math.sin(ph).toFixed(3)})`);
      if (f2) f2.setAttribute("transform", `scale(1 ${Math.cos(ph).toFixed(3)})`);
      const cs = $("cs"); if (cs) cs.setAttribute("transform", `rotate(${(-ph * 180 / Math.PI * R / 23).toFixed(1)})`);
    } else {
      const ga = $("ga"), gb = $("gb"); if (!ga || !gb) { raf = null; return; }
      ga.setAttribute("transform", `rotate(${theta.toFixed(1)})`);
      gb.setAttribute("transform", `rotate(${(-theta * s.a / s.b + 180 + 180 / s.b).toFixed(1)})`);
    }
    raf = requestAnimationFrame(frame);
  }

  /* ---------- 學生畫面 ---------- */
  const bar = v => Math.max(4, Math.min(100, 50 + 50 * Math.log(v) / Math.log(5)));
  function says(a, b) {
    const r = ratioOf(a, b);
    const tail = b < a ? ["The driven gear turns faster.", "被動輪轉得比較快。"] : b > a ? ["The driven gear turns slower, but with more torque.", "被動輪轉得比較慢，但扭力比較大。"] : ["Both gears turn at the same speed.", "兩個齒輪轉得一樣快。"];
    return { en: `The gear ratio is ${r}. ${tail[0]}`, zh: `齒輪比是 ${r}。${tail[1]}` };
  }
  const MISSIONS = [
    { k: "fast", en: "Faster", zh: "讓被動輪轉得比主動輪快", hint: "被動輪要比主動輪小" },
    { k: "strong", en: "Stronger", zh: "讓扭力變大（更有力）", hint: "被動輪要比主動輪大" },
    { k: "turn", en: "Change direction", zh: "用冠齒輪把轉動轉 90 度", hint: "按上面的「冠齒輪 Crown gear」" }
  ];
  function missionList(ms) {
    return `<div class="gl-ms">${MISSIONS.map((m, i) => { const d = ms[m.k]; return `<div class="gl-m ${d ? "done" : ""}"><span class="ck">${d ? "✓" : i + 1}</span><span>${TT.bi(m.en, m.zh)}${d ? (d.a ? `<span class="small muted">主動 ${d.a} → 被動 ${d.b}</span>` : "") : `<span class="small muted">提示：${m.hint}</span>`}</span></div>`; }).join("")}</div>`;
  }
  function stepper(which, v, open) {
    return `<div class="gl-step"><span class="gl-name ${which === "a" ? "drv" : "dvn"}">${which === "a" ? TT.bi("Driver", "主動輪") : TT.bi("Driven", "被動輪")}</span>
      <button class="btn sm" data-act="tool" data-op="dec" data-w="${which}" id="gl-dec-${which}" ${open && v > MIN ? "" : "disabled"} aria-label="減少齒數">−</button>
      <input type="range" min="${MIN}" max="${MAX}" step="${STEP}" value="${v}" id="gl-r-${which}" aria-label="${which === "a" ? "主動輪" : "被動輪"}齒數" ${open ? "" : "disabled"}>
      <button class="btn sm" data-act="tool" data-op="inc" data-w="${which}" id="gl-inc-${which}" ${open && v < MAX ? "" : "disabled"} aria-label="增加齒數">＋</button>
      <b class="gl-n" id="gl-n-${which}">${v}</b></div>`;
  }
  function readout(a, b) {
    const sp = a / b, tq = b / a, s = says(a, b);
    return `<div class="gl-ratio">${TT.bi("Gear ratio", "齒輪比（被動：主動）")}<b id="gl-ratio">${ratioOf(a, b)}</b><span id="gl-say">${TT.speakBtn(s.en, "")}</span></div>
      <div class="gl-meter"><span>${TT.bi("Speed", "速度")}</span><div class="track"><div class="fill sp" id="gl-sp" style="width:${bar(sp)}%"></div><i></i></div><b id="gl-spv">×${num(sp)}</b></div>
      <div class="gl-meter"><span>${TT.bi("Torque", "扭力")}</span><div class="track"><div class="fill tq" id="gl-tq" style="width:${bar(tq)}%"></div><i></i></div><b id="gl-tqv">×${num(tq)}</b></div>
      <p class="gl-sent" id="gl-sent">${TT.bi(s.en, s.zh)}</p>`;
  }
  // 拖滑桿時只改 DOM（不整頁重畫，拖曳才不會斷）
  //（拖曳中的值放在 l.live；學生畫面 HTML 只用確定的值，輪詢重畫時才不會打斷拖曳）
  function paint(p) {
    const l = loc(p), v = l.live || l, st = document.getElementById("gl-stage"); if (!st) return;
    st.innerHTML = spurSVG("gl-", v.a, v.b);
    const ro = document.getElementById("gl-readout"); if (ro) ro.innerHTML = readout(v.a, v.b);
    ["a", "b"].forEach(w => { const n = document.getElementById("gl-n-" + w); if (n) n.textContent = v[w]; });
  }
  function checkMissions(p, api) {
    if (!api.isOpen(p)) return;
    const l = loc(p), mine = Object.assign({}, api.val(p) || {}), ms = Object.assign({}, mine.missions || {});
    let got = null;
    if (l.mode === "spur" && l.b < l.a && !ms.fast) { ms.fast = { a: l.a, b: l.b }; got = "Faster"; }
    if (l.mode === "spur" && l.b > l.a && !ms.strong) { ms.strong = { a: l.a, b: l.b }; got = "Stronger"; }
    if (l.mode === "crown" && !ms.turn) { ms.turn = true; got = "Change direction"; }
    if (!got) return;
    mine.missions = ms; mine.ratio = ratioOf(l.a, l.b);
    api.setVal(p, null, mine);
    const all = MISSIONS.every(m => ms[m.k]);
    api.toast(all ? "三個任務都完成了！Mission complete!" : `任務完成：${got} ✓`);
    if (all) api.save(p, null, true); else api.queueDraft(p, null);
  }

  registerTool("gearlab", {
    answerable: true,
    student(p, api) {
      const l = loc(p), open = api.isOpen(p), mine = api.val(p) || {}, ms = mine.missions || {};
      const all = MISSIONS.every(m => ms[m.k]);
      const tabs = `<div class="gl-tabs" role="tablist"><button class="btn ${l.mode === "spur" ? "primary" : ""}" data-act="tool" data-op="mode" data-v="spur" role="tab" aria-selected="${l.mode === "spur"}" ${open ? "" : "disabled"}>${TT.bi("Spur gears", "平齒輪")}</button><button class="btn ${l.mode === "crown" ? "primary" : ""}" data-act="tool" data-op="mode" data-v="crown" role="tab" aria-selected="${l.mode === "crown"}" ${open ? "" : "disabled"}>${TT.bi("Crown gear", "冠齒輪")}</button></div>`;
      const main = l.mode === "spur"
        ? `<div id="gl-stage" class="gl-stage">${spurSVG("gl-", l.a, l.b)}</div>${stepper("a", l.a, open)}${stepper("b", l.b, open)}<div id="gl-readout">${readout(l.a, l.b)}</div>`
        : `<div id="gl-stage" class="gl-stage">${crownSVG("gl-")}</div>
           <div class="gl-crown"><div class="row">${TT.speakBtn("The crown gear turns the motion 90 degrees.", "")}${TT.bi("The crown gear turns the motion 90°.", "冠齒輪把轉動的方向轉 90 度。")}</div>
           <p class="small">逆風車的扇葉裝在前後方向的軸上，輪子的軸是左右方向。冠齒輪把扇葉的轉動轉 90 度，傳給輪軸上的平齒輪，車子就能前進。</p></div>`;
      const ex = (p.sentences || []).map(s => `<div class="gl-ex">${TT.speakBtn(s.en, "")}<span>${TT.bi(s.en, s.zh)}</span></div>`).join("");
      return `${all ? `<div class="banner ok">三個任務都完成了！Mission complete! 可以繼續玩，試試最大和最小的齒輪比。</div>` : ""}${tabs}${main}
        <h3 class="gl-h">${TT.bi("Missions", "任務")}</h3>${missionList(ms)}${ex ? `<details class="gl-more"><summary>例句 Sentences</summary>${ex}</details>` : ""}${api.statusBox(p)}`;
    },
    async studentClick(p, el, api) {
      const l = loc(p), op = el.dataset.op;
      if (!api.isOpen(p)) return;
      l.live = null;
      if (op === "mode") l.mode = el.dataset.v === "crown" ? "crown" : "spur";
      if (op === "inc" || op === "dec") { const w = el.dataset.w === "b" ? "b" : "a"; l[w] = clamp(l[w] + (op === "inc" ? STEP : -STEP)); }
      checkMissions(p, api);
      api.render(true);
      if (op === "mode" && l.mode === "crown") TT.speak("The crown gear turns the motion 90 degrees.");
    },
    studentMount(p, api) {
      const l = loc(p);
      ["a", "b"].forEach(w => {
        const r = document.getElementById("gl-r-" + w); if (!r) return;
        r.addEventListener("input", () => { l.live = Object.assign({ a: l.a, b: l.b }, l.live || {}, { [w]: clamp(+r.value) }); paint(p); });
        r.addEventListener("change", () => { l[w] = clamp(+r.value); l.live = null; checkMissions(p, api); api.render(true); });
      });
      animate(() => { const v = l.live || l; return document.getElementById("gl-stage") ? { pre: "gl-", a: v.a, b: v.b, mode: l.mode } : null; });
    },

    /* ---------- 投影 ---------- */
    screen(p, x, api) {
      const d = Object.assign({ a: 12, b: 36, mode: "spur" }, x.demo || {});
      const rows = api.people(p.id), ms = r => (r.data && r.data.missions) || {};
      const c = k => rows.filter(r => ms(r)[k]).length, all = rows.filter(r => r.sent && MISSIONS.every(m => (r.sent.missions || {})[m.k])).length;
      const s = says(d.a, d.b);
      return `<div class="gl-sc">
        <div class="gl-sc-stage">${d.mode === "crown" ? crownSVG("gs-") : spurSVG("gs-", d.a, d.b)}</div>
        <div class="gl-sc-side">
          ${d.mode === "crown" ? `<div class="gl-sc-ratio">${TT.bi("The crown gear turns the motion 90°.", "冠齒輪把轉動轉 90 度")}</div>` : `<div class="gl-sc-ratio">${TT.bi("Gear ratio", "齒輪比（被動：主動）")}<b>${ratioOf(d.a, d.b)}</b></div>
          <div class="gl-sc-meter"><span>速度 Speed</span><div class="track"><div class="fill sp" style="width:${bar(d.a / d.b)}%"></div><i></i></div><b>×${num(d.a / d.b)}</b></div>
          <div class="gl-sc-meter"><span>扭力 Torque</span><div class="track"><div class="fill tq" style="width:${bar(d.b / d.a)}%"></div><i></i></div><b>×${num(d.b / d.a)}</b></div>`}
        </div>
        ${d.mode === "crown" ? "" : `<div class="gl-sc-sent">${TT.bi(s.en, s.zh)}</div>`}
        <div class="gl-sc-prog"><div class="sc-hint">全班任務完成人數（共 ${api.T.session.seats} 人）</div>
          <div class="gl-sc-ms">${MISSIONS.map((m, i) => `<div class="gl-sc-m"><span>${i + 1}. ${TT.bi(m.en, m.zh)}</span><b>${c(m.k)}</b></div>`).join("")}
          <div class="gl-sc-m all"><span>🏅 三項都完成</span><b>${all}</b></div></div></div>
      </div>`;
    },
    screenMount(p, x) {
      const d = Object.assign({ a: 12, b: 36, mode: "spur" }, x.demo || {});
      animate(() => document.getElementById(d.mode === "crown" ? "gs-ct" : "gs-ga") ? { pre: "gs-", a: d.a, b: d.b, mode: d.mode } : null);
    },
    controls(p, x) {
      const d = Object.assign({ a: 12, b: 36, mode: "spur" }, x.demo || {});
      const row = (w, label) => `<div class="row"><span style="min-width:5.5em">${label}</span><button class="btn sm" data-act="tool" data-op="d-${w}" data-v="-${STEP}" ${d[w] > MIN ? "" : "disabled"}>−</button><b class="mono" style="min-width:2em;text-align:center">${d[w]}</b><button class="btn sm" data-act="tool" data-op="d-${w}" data-v="${STEP}" ${d[w] < MAX ? "" : "disabled"}>＋</button></div>`;
      return `<div class="t-sec"><h3>投影示範齒輪　齒輪比 ${ratioOf(d.a, d.b)}</h3>${row("a", "主動輪 Driver")}${row("b", "被動輪 Driven")}
        <div class="row"><button class="btn sm ${d.mode === "spur" ? "primary" : ""}" data-act="tool" data-op="d-mode" data-v="spur">平齒輪</button><button class="btn sm ${d.mode === "crown" ? "primary" : ""}" data-act="tool" data-op="d-mode" data-v="crown">冠齒輪（轉 90 度）</button>${TT.speakBtn(says(d.a, d.b).en, "念齒輪比")}</div></div>`;
    },
    async teacherClick(p, el, api) {
      const op = el.dataset.op; if (!/^d-/.test(op)) return;
      await api.patchState(s => {
        const x = api.pg(s, p.id), d = x.demo = Object.assign({ a: 12, b: 36, mode: "spur" }, x.demo || {});
        if (op === "d-mode") d.mode = el.dataset.v === "crown" ? "crown" : "spur";
        else { const w = op === "d-a" ? "a" : "b"; d[w] = clamp(d[w] + +el.dataset.v); d.mode = "spur"; }
      });
    },
    demo() {
      const pick = a => a[Math.floor(Math.random() * a.length)];
      const ms = {};
      if (Math.random() < .9) { const a = pick([20, 24, 32, 40]); ms.fast = { a, b: pick([8, 12]) }; }
      if (Math.random() < .8) { const a = pick([8, 12]); ms.strong = { a, b: pick([24, 36, 40]) }; }
      if (Math.random() < .7) ms.turn = true;
      const last = ms.strong || ms.fast || { a: 12, b: 24 };
      return { missions: ms, ratio: ratioOf(last.a, last.b) };
    },
    summary(p, d) {
      const ms = d.missions || {}, n = MISSIONS.filter(m => ms[m.k]).length;
      return `任務 ${n}/3` + (ms.fast ? `・快：主動 ${ms.fast.a}→被動 ${ms.fast.b}` : "") + (ms.strong ? `・力：主動 ${ms.strong.a}→被動 ${ms.strong.b}` : "") + (ms.turn ? "・轉向 ✓" : "") + (d.ratio ? `・最後齒輪比 ${d.ratio}` : "");
    },
    css: `
.gl-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
.gl-tabs .btn:not(.primary) { background: var(--white); border: 1px solid var(--line); }
.gl-stage { background: var(--white); border: 1px solid var(--line); border-radius: 14px; padding: 4px; }
.gl-svg { width: 100%; height: auto; display: block; }
.gl-stage .gl-svg { max-height: 300px; }
.gl-tabs .btn.primary .zh { color: rgba(255,255,255,.85); }
.gl-drv { fill: #7FB79A; stroke: var(--green); stroke-width: 1.5; }
.gl-drv2 { fill: #7FB79A; stroke: var(--green); stroke-width: 1.5; }
.gl-dvn { fill: #F1CF7A; stroke: #A87C14; stroke-width: 1.5; }
.gl-hub { fill: rgba(255,255,255,.55); }
.gl-mark { stroke: var(--red); stroke-width: 3; stroke-linecap: round; }
.gl-axle { fill: var(--ink); }
.gl-lab { font-size: 13px; text-anchor: middle; fill: var(--ink); font-weight: 700; }
.gl-lab.small { font-size: 11px; font-weight: 400; fill: var(--muted); }
.gl-lab.big { font-size: 20px; fill: var(--red); }
.gl-rod { fill: #9AA7A0; }
.gl-blade { fill: #9CC3E0; stroke: var(--blue); stroke-width: 1.2; }
.gl-blade.b2 { fill: #C2DAEC; }
.gl-ct { fill: #F1CF7A; stroke: #A87C14; stroke-width: 1; }
.gl-ct.back { opacity: .45; }
.gl-step { display: grid; grid-template-columns: 5.2em auto 1fr auto 2.2em; gap: 8px; align-items: center; margin-top: 8px; }
.gl-step input[type=range] { width: 100%; height: 28px; min-height: 28px; margin: 0; accent-color: var(--green); }
.gl-name.drv { color: var(--green); } .gl-name.dvn { color: #8A6410; }
.gl-n { font-family: var(--mono); font-size: 1.2rem; text-align: right; }
.gl-ratio { display: flex; align-items: center; gap: 12px; margin: 12px 0 6px; }
.gl-ratio b { font-family: var(--mono); font-size: 1.8rem; color: var(--green); }
.gl-meter { display: grid; grid-template-columns: 4.5em 1fr 4em; gap: 8px; align-items: center; margin: 4px 0; }
.gl-meter .track, .gl-sc-meter .track { position: relative; height: 12px; background: var(--card); border-radius: 999px; overflow: hidden; }
.gl-meter .track i, .gl-sc-meter .track i { position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; background: var(--muted); opacity: .5; }
.fill.sp { height: 100%; background: var(--blue); border-radius: 999px; transition: width .3s; }
.fill.tq { height: 100%; background: var(--red); border-radius: 999px; transition: width .3s; }
.gl-meter b { font-family: var(--mono); text-align: right; }
.gl-sent { margin: 8px 0 0; }
.gl-crown { display: grid; gap: 6px; margin-top: 10px; }
.gl-h { margin: 16px 0 6px; font-size: 1rem; }
.gl-ms { display: grid; gap: 6px; }
.gl-m { display: flex; gap: 10px; align-items: center; background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; }
.gl-m .ck { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--card); font-weight: 700; flex: 0 0 auto; }
.gl-m.done { background: var(--ok-soft); border-color: var(--ok); }
.gl-m.done .ck { background: var(--ok); color: #fff; }
.gl-m .small { display: block; }
.gl-more { margin-top: 10px; }
.gl-ex { display: flex; gap: 8px; align-items: center; padding: 4px 0; }
/* 投影 */
.gl-sc { display: grid; grid-template-columns: 1.4fr 1fr; grid-template-rows: minmax(0, 1fr); grid-auto-rows: auto; gap: calc(1 * var(--u)) calc(2 * var(--u)); flex: 1; min-height: 0; }
.gl-sc-stage { background: var(--white); border-radius: calc(1 * var(--u)); border: 1px solid var(--line); height: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.gl-sc-stage .gl-svg { max-height: 100%; }
.gl-sc-side { display: grid; gap: calc(.8 * var(--u)); font-size: var(--f18); align-content: center; min-height: 0; }
.gl-sc-ratio { display: flex; align-items: center; gap: calc(1.4 * var(--u)); font-size: var(--f21); }
.gl-sc-ratio b { font-family: var(--mono); font-size: calc(5 * var(--u)); color: var(--green); }
.gl-sc-meter { display: grid; grid-template-columns: 5.6em minmax(0, 1fr) 3.6em; gap: calc(.8 * var(--u)); align-items: center; }
.gl-sc-meter .track { height: calc(1.4 * var(--u)); }
.gl-sc-meter b { font-family: var(--mono); text-align: right; }
.gl-sc-sent { grid-column: 1 / -1; background: var(--gold-soft); border-radius: calc(.6 * var(--u)); padding: calc(.4 * var(--u)) calc(1 * var(--u)); font-size: var(--f18); }
.gl-sc-prog { grid-column: 1 / -1; display: grid; gap: calc(.6 * var(--u)); }
.gl-sc-ms { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: calc(.8 * var(--u)); }
.gl-sc-m { display: flex; justify-content: space-between; align-items: center; gap: calc(.6 * var(--u)); background: var(--card); border-radius: calc(.6 * var(--u)); padding: calc(.3 * var(--u)) calc(1 * var(--u)); font-size: var(--f18); line-height: 1.25; }
.gl-sc-m b { font-family: var(--mono); font-size: var(--f24); }
.gl-sc-m.all { background: var(--ok-soft); }
`
  });
})();
