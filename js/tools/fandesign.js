/* 工具：扇葉設計師 Fan Designer（第 5 節，小組頁 scope "g"、slot "e5-fan"）
   一次調一個因素（形狀、數量、迎角、長度），每選一個就看到這個因素的規則（雙語）、
   「扭力」「轉速」兩條量表，和一個照轉速旋轉的扇葉圖。最後填材料與預測成績，送出代表按「送出設計」。
   小組資料：{ shape, number, pitch, length, material, predictDist, predictSpeed }
     shape: "narrow"|"medium"|"wide"；number: 2|4|6|8；pitch: 0|15|30|60（度）；length: 3|4.5|6（cm）
     material: 文字；predictDist: 120|90|60|30（cm，預測在幾 cm 處受風轉動）；predictSpeed: 數字（cm/s）
   第 6 節開課時可以把這份資料帶進課堂狀態 state.fan[組別]，競賽計分板（contest）和 Show Time（showtime）會讀。 */
(function () {
  /* ---------- 教學示意模型（不是物理模擬） ----------
     每個因素對「扭力（推力）」和「轉速」各乘上一個係數，係數照簡報 p.106–111 的規則排出大小：
       形狀：寬 → 扭力大、轉速慢；窄 → 相反
       數量：多 → 受風面積大（扭力大），但重、阻力大（轉速慢）
       迎角：0° 幾乎不轉；15–30° 最好；60° 太陡會失速，扭力、轉速都掉很多
       長度：長 → 推力大但啟動慢（轉速低）；短 → 相反
     扭力 = 100 × 四個係數相乘（最大 100）；轉速 = 300 × 四個係數相乘（示意的 RPM）。
     沒選的因素先用中間值（中、4 片、15°、4.5 cm）計算。 */
  const BASE = { shape: "medium", number: 4, pitch: 15, length: 4.5 };
  const COEF = {
    shape: { narrow: [0.7, 1.0], medium: [0.85, 0.85], wide: [1.0, 0.7] },
    number: { 2: [0.6, 1.0], 4: [0.8, 0.9], 6: [0.92, 0.75], 8: [1.0, 0.6] },
    pitch: { 0: [0.05, 0.03], 15: [0.85, 1.0], 30: [1.0, 0.85], 60: [0.4, 0.25] },
    length: { 3: [0.65, 1.0], 4.5: [0.85, 0.88], 6: [1.0, 0.72] }
  };
  const KEYS = ["shape", "number", "pitch", "length"];
  function model(d) {
    let t = 1, r = 1;
    KEYS.forEach(k => { const v = d && d[k] != null ? d[k] : BASE[k]; const c = COEF[k][String(v)] || COEF[k][String(BASE[k])]; t *= c[0]; r *= c[1]; });
    return { torque: Math.round(t * 100), rpm: Math.round(r * 300), r };
  }
  const level = n => n < 35 ? ["Low", "小"] : n < 65 ? ["Medium", "中"] : ["High", "大"];
  const MATERIALS = [["PP board", "PP 板"], ["card paper", "紙卡"], ["plastic bottle", "寶特瓶"], ["foam board", "珍珠板"]];
  const DISTS = [120, 90, 60, 30];

  /* ---------- 扇葉圖（正面看）：葉片數、寬窄、長度看得出來；迎角用葉片右半邊的深淺表示扭轉 ---------- */
  function fanSVG(d, cls) {
    const n = +(d.number || BASE.number), L = { 3: 62, 4.5: 80, 6: 98 }[String(d.length != null ? d.length : BASE.length)] || 80;
    const w = { narrow: 9, medium: 16, wide: 25 }[d.shape || BASE.shape] || 16;
    const pitch = d.pitch != null ? +d.pitch : BASE.pitch, shade = (0.08 + pitch / 90).toFixed(2);
    const blade = `M ${-w * .35} -11 C ${-w} ${-L * .4}, ${-w} ${-L * .85}, 0 ${-L} C ${w} ${-L * .85}, ${w} ${-L * .4}, ${w * .35} -11 Z`;
    const half = `M 0 -11 L 0 ${-L} C ${w} ${-L * .85}, ${w} ${-L * .4}, ${w * .35} -11 Z`;
    let blades = "";
    for (let i = 0; i < n; i++) blades += `<g transform="rotate(${(360 / n * i).toFixed(1)})"><path class="fd-blade" d="${blade}"/><path class="fd-twist" d="${half}" style="opacity:${shade}"/></g>`;
    return `<svg class="fd-fan ${cls || ""}" viewBox="0 0 220 220" aria-hidden="true"><circle class="fd-ring" cx="110" cy="110" r="104"/><g transform="translate(110 110)"><g data-rotor>${blades}<circle class="fd-hub" r="13"/><circle class="fd-axle" r="4"/></g></g></svg>`;
  }
  /* 側面看迎角：虛線是旋轉面，葉片和旋轉面夾的角就是迎角，風從左邊吹來 */
  function pitchSVG(pitch) {
    const a = (pitch != null ? +pitch : BASE.pitch) * Math.PI / 180, x = Math.sin(a) * 34, y = Math.cos(a) * 34;
    return `<svg class="fd-side" viewBox="0 0 120 90" aria-hidden="true"><line class="fd-plane" x1="70" y1="6" x2="70" y2="84"/><line class="fd-wing" x1="${(70 - x).toFixed(1)}" y1="${(45 + y).toFixed(1)}" x2="${(70 + x).toFixed(1)}" y2="${(45 - y).toFixed(1)}"/><path class="fd-windarrow" d="M6 45 H40 M32 38 L40 45 L32 52"/><text x="6" y="16">${pitch != null ? pitch : BASE.pitch}°</text></svg>`;
  }
  const optOf = (k, v) => { const f = FAN_FACTORS.find(f => f.key === k); return f && f.options.find(o => String(o.v) === String(v)); };
  const optZh = (k, v) => { const o = optOf(k, v); return o ? o.zh : "？"; };
  function missing(d) {
    const m = [];
    KEYS.forEach(k => { if (d[k] == null) m.push(FAN_FACTORS.find(f => f.key === k).zh); });
    if (!String(d.material || "").trim()) m.push("材料");
    if (!d.predictDist) m.push("預測距離");
    if (!(+d.predictSpeed > 0)) m.push("預測速度");
    return m;
  }

  const UI = toolLocal({});          // 每頁目前看哪個分頁（只在這台平板）
  const prevBars = toolLocal({});    // 上一次量表的值，重畫時從舊值滑到新值
  let spin = { raf: 0, angle: 0, last: 0 };

  registerTool("fandesign", {
    answerable: true,
    student(p, api) {
      const d = api.val(p) || {}, ed = api.isOpen(p) && api.iAmRep(p.slot), dis = ed ? "" : "disabled";
      const tab = UI[p.id] == null ? 0 : UI[p.id], F = p.factors || FAN_FACTORS, m = model(d);
      const tabs = F.map((f, i) => `<button data-act="tool" data-op="tab" data-v="${i}" aria-pressed="${tab === i}"><span class="no">${d[f.key] != null ? "✓" : i + 1}</span>${TT.bi(f.en, f.zh)}</button>`).join("")
        + `<button data-act="tool" data-op="tab" data-v="${F.length}" aria-pressed="${tab === F.length}"><span class="no">${missing(d).length ? "5" : "✓"}</span>${TT.bi("Predict", "預測")}</button>`;
      let panel;
      if (tab < F.length) {
        const f = F[tab];
        panel = `<h3 class="fd-h">${TT.bi(`${tab + 1}. ${f.en}`, f.zh)}</h3>
          <div class="fd-opts" role="group" aria-label="${esc(f.zh)}">${f.options.map(o => `<button data-act="tool" data-op="opt" data-k="${f.key}" data-v="${esc(String(o.v))}" aria-pressed="${String(d[f.key]) === String(o.v)}" ${dis}>${TT.bi(o.en, o.zh)}</button>`).join("")}</div>
          <div class="fd-rule">${TT.speakBtn(f.ruleEn, "")}<span>${TT.bi(f.ruleEn, f.rule)}</span></div>
          <button class="btn primary block" data-act="tool" data-op="tab" data-v="${tab + 1}">${TT.bi(tab + 1 < F.length ? "Next factor →" : "Next: Predict →", tab + 1 < F.length ? "下一個因素" : "下一步：預測")}</button>`;
      } else {
        const miss = missing(d);
        panel = `<h3 class="fd-h">${TT.bi("5. Material & Predict", "材料與預測")}</h3>
          <label class="fd-lab" for="fd-mat">${TT.bi("Material", "扇葉材料")}</label>
          <input id="fd-mat" class="fd-in" type="text" maxlength="30" placeholder="例如 PP board" value="${esc(d.material || "")}" ${dis}>
          <div class="fd-chips">${MATERIALS.map(([en, zh]) => `<button class="btn sm" data-act="tool" data-op="mat" data-v="${esc(en)}" ${dis}>${esc(en)}・${esc(zh)}</button>`).join("")}</div>
          <div class="fd-lab">${TT.bi("Our car will spin in the wind at…", "預測：在幾 cm 處受風就會轉？")}</div>
          <div class="fd-opts four" role="group" aria-label="預測在幾公分處受風就會轉">${DISTS.map(v => `<button data-act="tool" data-op="dist" data-v="${v}" aria-pressed="${+d.predictDist === v}" ${dis}><b>${v} cm</b></button>`).join("")}</div>
          <label class="fd-lab" for="fd-spd">${TT.bi("Speed (cm/s)", "預測行進速度（每秒幾公分）")}</label>
          <div class="fd-spd"><input id="fd-spd" class="fd-in" type="number" min="0" max="99" step="0.5" inputmode="decimal" placeholder="8" value="${d.predictSpeed != null ? esc(String(d.predictSpeed)) : ""}" ${dis}><span>cm/s</span><span class="small muted">A 等：10 以上・B：8–10・C：6–8</span></div>
          <button class="btn primary block" data-act="tool" data-op="send" ${ed && !miss.length ? "" : "disabled"}>${TT.bi("Send design", "送出設計")}</button>
          ${ed && miss.length ? `<p class="small muted">還差：${esc(miss.join("、"))}</p>` : ""}${api.statusBox(p)}`;
      }
      const [tl, rl] = [level(m.torque), level(m.rpm / 3)];
      const sum = KEYS.map(k => { const f = F.find(f => f.key === k); return `<span class="${d[k] != null ? "" : "unset"}">${esc(f.zh)} <b>${d[k] != null ? esc(optZh(k, d[k])) : "？"}</b></span>`; }).join("");
      return `<div class="fd">
        <div class="fd-tabs" role="group" aria-label="設計步驟">${tabs}</div>
        <div class="fd-main">
          <div class="fd-viz">
            <div class="fd-stage"><div class="fd-wind" aria-hidden="true"><i></i><i></i><i></i></div>${fanSVG(d)}${pitchSVG(d.pitch)}</div>
            <div class="fd-gauge"><div class="fd-gl">${TT.bi("Torque", "扭力（推力）")}<b>${esc(tl[0])}・${esc(tl[1])}</b></div><div class="fd-track"><div class="fd-fill t" data-bar="t" data-w="${m.torque}" style="width:${m.torque}%"></div></div></div>
            <div class="fd-gauge"><div class="fd-gl">${TT.bi("Speed", "轉速")}<b>≈ ${m.rpm} RPM</b></div><div class="fd-track"><div class="fd-fill r" data-bar="r" data-w="${Math.round(m.rpm / 3)}" style="width:${Math.round(m.rpm / 3)}%"></div></div></div>
            <p class="small muted fd-note">量表是教學示意，不是真的測量值。試試看：扭力和轉速能不能都不要太低？</p>
          </div>
          <div class="fd-panel">${panel}</div>
        </div>
        <div class="fd-sum">${sum}${d.material ? `<span>材料 <b>${esc(d.material)}</b></span>` : ""}${d.predictDist ? `<span>預測 <b>${+d.predictDist} cm・${d.predictSpeed != null && d.predictSpeed !== "" ? esc(String(d.predictSpeed)) : "?"} cm/s</b></span>` : ""}</div>
      </div>`;
    },
    studentMount(p, api) {
      // 量表：從上一次的值滑到新值
      const pb = prevBars[p.id] || {};
      document.querySelectorAll(".fd [data-bar]").forEach(el => {
        const k = el.dataset.bar, w = +el.dataset.w;
        if (pb[k] != null && pb[k] !== w) { el.style.transition = "none"; el.style.width = pb[k] + "%"; void el.offsetWidth; el.style.transition = ""; el.style.width = w + "%"; }
        pb[k] = w;
      });
      prevBars[p.id] = pb;
      // 扇葉照轉速旋轉（角度記在模組裡，重畫也接得上）
      cancelAnimationFrame(spin.raf);
      const rotor = document.querySelector(".fd [data-rotor]"); if (!rotor) return;
      const degPerSec = model(api.val(p) || {}).r * 900;
      spin.last = 0;
      const tick = ts => {
        if (!rotor.isConnected) return;
        if (spin.last) spin.angle = (spin.angle + degPerSec * Math.min(0.1, (ts - spin.last) / 1000)) % 360;
        spin.last = ts; rotor.setAttribute("transform", `rotate(${spin.angle.toFixed(1)})`);
        spin.raf = requestAnimationFrame(tick);
      };
      spin.raf = requestAnimationFrame(tick);
      // 文字輸入：打字時不重畫，直接存草稿
      const ed = api.isOpen(p) && api.iAmRep(p.slot);
      const bind = (id, key, num) => { const el = document.getElementById(id); if (!el || !ed) return; el.oninput = () => { const d = Object.assign({}, api.val(p) || {}); d[key] = num ? (el.value === "" ? null : +el.value) : el.value.slice(0, 30); api.setVal(p, null, d); api.queueDraft(p, null); }; };
      bind("fd-mat", "material"); bind("fd-spd", "predictSpeed", true);
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op;
      if (op === "tab") { UI[p.id] = +el.dataset.v; api.render(true); window.scrollTo(0, 0); return; }
      if (!(api.isOpen(p) && api.iAmRep(p.slot))) return;
      const d = Object.assign({}, api.val(p) || {});
      const mat = document.getElementById("fd-mat"), spd = document.getElementById("fd-spd");
      if (mat) d.material = mat.value.slice(0, 30);
      if (spd) d.predictSpeed = spd.value === "" ? null : +spd.value;
      if (op === "opt") { const k = el.dataset.k, o = optOf(k, el.dataset.v); if (!o) return; d[k] = o.v; }
      else if (op === "mat") d.material = el.dataset.v;
      else if (op === "dist") d.predictDist = +el.dataset.v;
      api.setVal(p, null, d);
      if (op === "send") { if (missing(d).length) return api.toast("還有欄位沒填"); await api.save(p, null, true); return; }
      api.queueDraft(p, null); api.render(true);
    },
    screen(p, x, api) {
      const G = api.gids(), sentN = G.filter(g => (api.group(p.id, g) || {}).sent).length;
      const cols = Math.max(1, Math.min(4, G.length));   // 一列最多 4 組，放不下的自動輪播（字才能維持 18pt 以上）
      const cards = G.map(g => {
        const r = api.group(p.id, g), d = (r && r.data) || {}, any = KEYS.some(k => d[k] != null);
        const tag = r && r.sent ? `<span class="sc-tag ok">已送出</span>` : any ? `<span class="sc-tag y">設計中</span>` : `<span class="sc-tag">還沒開始</span>`;
        if (!any) return `<div class="fd-card empty"><h3>第 ${g} 組 ${tag}</h3><div class="fd-wait">等待設計…</div></div>`;
        const m = model(d), dur = Math.min(30, 360 / Math.max(12, m.r * 900)).toFixed(2);
        return `<div class="fd-card ${r && r.sent ? "sent" : ""}"><h3>第 ${g} 組 ${tag}</h3>
          <div class="fd-card-b"><div class="fd-mini" style="--spin:${dur}s">${fanSVG(d)}</div>
          <div class="fd-params">${KEYS.map(k => `<span>${esc(FAN_FACTORS.find(f => f.key === k).zh)}<b>${d[k] != null ? esc(optZh(k, d[k])) : "？"}</b></span>`).join("")}
            <div class="fd-mbar"><i>扭力</i><span><b style="width:${m.torque}%"></b></span></div><div class="fd-mbar r"><i>轉速</i><span><b style="width:${Math.round(m.rpm / 3)}%"></b></span></div></div></div>
          <div class="fd-pred">${d.material ? `材料 <b>${esc(d.material)}</b>　` : ""}預測 <b>${d.predictDist ? +d.predictDist + " cm" : "？"}・${+d.predictSpeed > 0 ? esc(String(d.predictSpeed)) + " cm/s" : "？"}</b></div></div>`;
      });
      // 一排（最多 4 組）當一個輪播單位：某張卡字多一行時，最多是那一排緊一點，不會拆成一頁一張
      const rows = [];
      for (let i = 0; i < cards.length; i += cols) rows.push(`<div class="fd-row" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${cards.slice(i, i + cols).join("")}</div>`);
      return `<div class="sc-hint">已送出 ${sentN} / ${G.length} 組・紅＝扭力、藍＝轉速（教學示意）</div><div class="fd-grid" data-pager>${rows.join("")}</div>`;
    },
    demo() {
      const pick = a => a[Math.floor(Math.random() * a.length)];
      return { shape: pick(["narrow", "medium", "wide"]), number: pick([2, 4, 4, 6, 8]), pitch: pick([15, 15, 30, 30, 60]), length: pick([3, 4.5, 4.5, 6]), material: pick(["PP board", "card paper", "plastic bottle", "foam board"]), predictDist: pick([120, 90, 90, 60, 30]), predictSpeed: pick([5, 6, 7.5, 8, 9, 10, 12]) };
    },
    summary(p, d) {
      if (!d || !KEYS.some(k => d[k] != null)) return "";
      return `${KEYS.map(k => optZh(k, d[k])).join("・")}｜材料 ${d.material || "?"}｜預測 ${d.predictDist || "?"} cm、${d.predictSpeed != null && d.predictSpeed !== "" ? d.predictSpeed : "?"} cm/s`;
    },
    css: `
.fd { display: grid; gap: 12px; }
.fd-tabs { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.fd-tabs button { display: flex; flex-direction: column; align-items: center; gap: 2px; border: 2px solid var(--line); background: var(--white); border-radius: 12px; padding: 6px 4px; font-size: .88rem; color: var(--ink); }
.fd-tabs button[aria-pressed="true"] { border-color: var(--green); background: var(--chip); }
.fd-tabs .no { font-family: var(--mono); font-weight: 700; color: var(--green); }
.fd-main { display: grid; gap: 12px; grid-template-columns: 1fr; }
@media (min-width: 720px) { .fd-main { grid-template-columns: minmax(260px, 1fr) 1.2fr; align-items: start; } }
.fd-viz { background: var(--white); border: 1px solid var(--line); border-radius: 16px; padding: 12px; display: grid; gap: 8px; }
.fd-stage { position: relative; display: flex; justify-content: center; }
.fd-fan { width: min(220px, 60vw); height: auto; display: block; }
.fd-ring { fill: var(--card); stroke: var(--line); stroke-width: 2; }
.fd-blade { fill: var(--gold); stroke: var(--green); stroke-width: 2; stroke-linejoin: round; }
.fd-twist { fill: var(--green); }
.fd-hub { fill: var(--green); } .fd-axle { fill: var(--white); }
.fd-side { position: absolute; right: 0; bottom: 0; width: 84px; background: rgba(255,255,255,.9); border: 1px solid var(--line); border-radius: 10px; }
.fd-side .fd-plane { stroke: var(--muted); stroke-dasharray: 4 3; stroke-width: 1.5; }
.fd-side .fd-wing { stroke: var(--gold); stroke-width: 7; stroke-linecap: round; }
.fd-side .fd-windarrow { stroke: var(--blue); stroke-width: 3; fill: none; stroke-linecap: round; stroke-linejoin: round; }
.fd-side text { font: 700 14px var(--mono); fill: var(--green); }
.fd-wind { position: absolute; left: 0; top: 30%; width: 70px; height: 40%; pointer-events: none; }
.fd-wind i { position: absolute; left: 0; height: 3px; width: 34px; border-radius: 3px; background: var(--blue); opacity: 0; animation: fd-wind 1.6s linear infinite; }
.fd-wind i:nth-child(1) { top: 10%; } .fd-wind i:nth-child(2) { top: 50%; animation-delay: .5s; } .fd-wind i:nth-child(3) { top: 90%; animation-delay: 1s; }
@keyframes fd-wind { 0% { transform: translateX(-10px); opacity: 0; } 30% { opacity: .7; } 100% { transform: translateX(50px); opacity: 0; } }
.fd-gl { display: flex; justify-content: space-between; align-items: end; gap: 8px; margin-bottom: 4px; }
.fd-gl b { font-family: var(--mono); }
.fd-track { height: 16px; background: var(--card); border-radius: 999px; overflow: hidden; }
.fd-fill { height: 100%; border-radius: 999px; transition: width .5s cubic-bezier(.3,1.3,.5,1); }
.fd-fill.t { background: var(--red); } .fd-fill.r { background: var(--blue); }
.fd-note { margin: 0; }
.fd-panel { display: grid; gap: 10px; align-content: start; }
.fd-h { margin: 0; font-size: 1.1rem; }
.fd-opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr)); gap: 8px; }
.fd-opts.four { grid-template-columns: repeat(4, 1fr); }
.fd-opts button { border: 2px solid var(--line); background: var(--white); border-radius: 14px; padding: 14px 6px; font-size: 1.05rem; color: var(--ink); }
.fd-opts button[aria-pressed="true"] { border-color: var(--green); background: var(--green); color: #fff; }
.fd-opts button[aria-pressed="true"] .zh { color: #DCEAE1; }
.fd-opts button:disabled { opacity: .6; }
.fd-rule { display: flex; gap: 10px; align-items: center; background: var(--gold-soft); border-radius: 12px; padding: 10px 12px; }
.fd-lab { font-weight: 700; margin-top: 4px; display: block; }
.fd-in { width: 100%; font-size: 1.05rem; padding: 10px 12px; border: 2px solid var(--line); border-radius: 12px; background: var(--white); }
.fd-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.fd-spd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.fd-spd .fd-in { width: 110px; }
.fd-sum { display: flex; flex-wrap: wrap; gap: 6px; }
.fd-sum span { background: var(--card); border-radius: 999px; padding: 4px 10px; font-size: .9rem; }
.fd-sum span.unset { opacity: .55; }
.fd .bi .zh { font-size: max(.85em, 13px); }
.fd-grid { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: calc(1 * var(--u)); }
.fd-row { display: grid; gap: calc(1 * var(--u)); }
.fd-card { background: var(--white); border: 2px solid var(--line); border-radius: calc(1 * var(--u)); padding: calc(.6 * var(--u)) calc(.9 * var(--u)); display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: start; align-items: center; gap: calc(.3 * var(--u)) calc(.5 * var(--u)); min-height: 0; overflow: hidden; line-height: 1.2; }
.fd-card > * { grid-column: 1 / -1; }
.fd-card.sent { border-color: var(--ok); }
.fd-card > h3 { grid-column: 1; grid-row: 1; margin: 0; font-size: calc(1.6 * var(--u)); display: flex; flex-wrap: wrap; gap: 0 calc(.6 * var(--u)); align-items: center; }
.fd-card.empty { background: var(--card); }
.fd-wait { color: var(--muted); font-size: max(calc(1.3 * var(--u)), var(--f18, 0px)); justify-self: center; }
.fd-card-b { display: contents; }
.fd-mini { grid-column: 2; grid-row: 1; width: calc(5 * var(--u)); }
.fd-mini .fd-fan { width: 100%; }
.fd-mini [data-rotor] { animation: fd-spin var(--spin, 4s) linear infinite; }
@keyframes fd-spin { to { transform: rotate(360deg); } }
.fd-params { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr; gap: 0 calc(.8 * var(--u)); font-size: max(calc(1.2 * var(--u)), var(--f18, 0px)); flex: 1; }
.fd-params > span { color: var(--muted); display: flex; justify-content: space-between; gap: calc(.4 * var(--u)); }
.fd-params > span b { color: var(--ink); }
.fd-mbar { display: flex; align-items: center; gap: calc(.5 * var(--u)); }
.fd-mbar i { font-style: normal; color: var(--muted); width: 2.2em; }
.fd-mbar span { flex: 1; height: calc(.8 * var(--u)); background: var(--card); border-radius: 999px; overflow: hidden; }
.fd-mbar b { display: block; height: 100%; background: var(--red); border-radius: 999px; }
.fd-mbar.r b { background: var(--blue); }
.fd-pred { grid-column: 1 / -1; font-size: max(calc(1.25 * var(--u)), var(--f18, 0px)); background: var(--gold-soft); border-radius: calc(.6 * var(--u)); padding: calc(.3 * var(--u)) calc(.7 * var(--u)); }
`
  });
})();
