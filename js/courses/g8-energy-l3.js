/* ↓ 圖片寬高：node tools/build-img-sizes.cjs 依資料夾裡的檔案產生，請勿手改 */
registerImgSizes({"img/energy/l3/car-body-3d.webp":[1199,1199],"img/energy/l3/car-body-front.webp":[1107,1107],"img/energy/l3/car-body-side.webp":[1070,1070],"img/energy/l3/daily-bike.webp":[640,480],"img/energy/l3/daily-tape.webp":[360,270],"img/energy/l3/daily-watch.webp":[640,480],"img/energy/l3/gear-crown.webp":[423,422],"img/energy/l3/gear-double.webp":[422,422],"img/energy/l3/gear-spur.webp":[422,422],"img/energy/l3/gear-worm.webp":[422,422]});
/* ↑ 圖片寬高 */
/* Spin to Win 第 3 節（課程 803）Headwind Car 逆風車與齒輪。共用資料（ARCADE_ITEMS…）在 g8-energy.js，這個檔要在它後面載入。
   講解頁是 type: "lesson"（js/tools/lesson.js），內容依簡報 p.57–82 與教案時間軸重寫：
   - 逆風問題、能量路徑、三個關鍵因素、齒輪種類、主動輪／被動輪畫成 SVG（齒輪會轉：CSS 動畫，系統設定「減少動態」時不轉）
   - 照片取自簡報（齒輪零件、生活中的齒輪、車體圖），放在 img/energy/l3/
   - 原本 p.60–63 的 Arcade QR code、p.80 的 javalab 齒輪模擬，改成網站內的工具頁（e3-arcade、e3-lab），講解卡只說明規則 */
const E3_CAR_VIDEO = "wUetS5VpMW0";   // 逆風前行車－活動簡介與材料說明（簡報 p.67 播 1:16–1:41）
const E3_IMG = "img/energy/l3/";

/* ---------- 第 3 節的 SVG 圖解（載入時產生字串；all = true 是學生平板版：不逐步揭曉，全部顯示） ---------- */
const E3K = (function () {
  let uid = 0;
  const f1 = v => String(Math.round(v * 10) / 10);
  const bi = (en, zh) => `<span class="bi"><span class="en">${en}</span>${zh ? `<span class="zh">${zh}</span>` : ""}</span>`;
  // 逐步揭曉：投影版包 class="ls-r" data-r="k"（lesson.js 只認這個寫法，不能再加別的 class 或 transform）
  const rg = (k, inner, all) => all ? inner : `<g class="ls-r" data-r="${k}">${inner}</g>`;
  const rd = (k, inner, all) => all ? inner : `<div class="ls-r" data-r="${k}">${inner}</div>`;
  const txt = (x, y, s, cls) => `<text x="${x}" y="${y}" class="e3-t ${cls || ""}">${s}</text>`;

  /* 齒輪外形：齒數 N、模數 m（節圓半徑 = N·m/2），第 0 齒朝右 */
  function gearPath(N, m) {
    const r = N * m / 2, ra = r + m, rr = r - 1.25 * m, st = 2 * Math.PI / N, pts = [];
    for (let i = 0; i < N; i++) {
      const t = i * st;
      [[rr, t - st * .30], [ra, t - st * .15], [ra, t + st * .15], [rr, t + st * .30]].forEach(([R, A]) => pts.push(f1(R * Math.cos(A)) + " " + f1(R * Math.sin(A))));
    }
    return "M" + pts.join(" L") + " Z";
  }
  /* 一個齒輪：o.T 轉一圈幾秒（沒有就不轉）、o.ccw 逆時針、o.phase 起始角度 */
  function gear(x, y, N, m, cls, o) {
    o = o || {};
    const r = N * m / 2;
    const body = `<g transform="rotate(${f1(o.phase || 0)})"><path class="${cls}" d="${gearPath(N, m)}"/><circle r="${f1(Math.max(5, r * .36))}" class="e3-hub"/><line x1="0" y1="0" x2="${f1(r - 1.7 * m)}" y2="0" class="e3-mark"/><circle r="${f1(Math.max(3, m * .5))}" class="e3-axle"/></g>`;
    return `<g transform="translate(${f1(x)} ${f1(y)})">${o.T ? `<g class="e3-spin${o.ccw ? " ccw" : ""}" style="animation-duration:${f1(o.T)}s">${body}</g>` : body}</g>`;
  }
  /* 兩個咬合的平齒輪：主動（左，順時針）＋被動（右，逆時針）；轉速依齒數比，方向相反 */
  function mesh(x1, y, N1, N2, m, T1, c1, c2) {
    const x2 = x1 + (N1 + N2) * m / 2;
    return gear(x1, y, N1, m, c1 || "e3-drv", { T: T1 }) + gear(x2, y, N2, m, c2 || "e3-dvn", { T: T1 * N2 / N1, ccw: true, phase: N2 % 2 ? 0 : 180 / N2 });
  }
  /* 圓弧箭頭（角度：0 = 右，90 = 下；a1 > a0 是順時針） */
  function arc(cx, cy, R, a0, a1, color) {
    const rad = a => a * Math.PI / 180, P = a => [cx + R * Math.cos(rad(a)), cy + R * Math.sin(rad(a))];
    const [x0, y0] = P(a0), [xe, ye] = P(a1), s = a1 > a0 ? 1 : -1;
    const t = [-Math.sin(rad(a1)) * s, Math.cos(rad(a1)) * s], n = [Math.cos(rad(a1)), Math.sin(rad(a1))];
    const pt = p => p.map(f1).join(" ");
    return `<path d="M${f1(x0)} ${f1(y0)} A${R} ${R} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${s > 0 ? 1 : 0} ${f1(xe)} ${f1(ye)}" class="e3-arc" stroke="${color}"/>`
      + `<path d="M${pt([xe + t[0] * 18, ye + t[1] * 18])} L${pt([xe + n[0] * 11, ye + n[1] * 11])} L${pt([xe - n[0] * 11, ye - n[1] * 11])} Z" fill="${color}"/>`;
  }
  const blades = (k) => `<g transform="scale(${k})">${[0, 90, 180, 270].map(a => `<path d="M0 0 C26 -26 84 -30 98 -4 C86 18 34 20 0 0Z" transform="rotate(${a})" class="e3-blade"/>`).join("")}</g>`;
  const fan = (x, y, k, T) => `<g transform="translate(${x} ${y})"><g class="e3-spin" style="animation-duration:${T}s">${blades(k)}</g><circle r="${f1(14 * k + 4)}" class="e3-axle"/></g>`;
  const CAR = `<path d="M600 300 L600 264 Q602 248 622 245 L676 240 L714 194 Q720 186 732 186 L848 186 Q860 186 867 196 L898 244 Q918 248 920 266 L920 300 Z" class="e3-car"/>
    <path d="M690 240 L724 200 L782 200 L782 240 Z M794 240 L794 200 L846 200 L872 240 Z" class="e3-win"/><rect x="603" y="258" width="16" height="12" rx="4" fill="#F2C863"/>
    <circle cx="668" cy="304" r="34" class="e3-tire"/><circle cx="668" cy="304" r="13" class="e3-rim"/><circle cx="852" cy="304" r="34" class="e3-tire"/><circle cx="852" cy="304" r="13" class="e3-rim"/>`;
  const svg = (vb, inner, label) => `<svg viewBox="${vb}" class="e3-svg" role="img" aria-label="${label}">${inner}</svg>`;

  /* p.58 逆風問題：風扇吹向車頭，車子能往風吹來的方向前進嗎？（第 1 步出現 forward／backward） */
  function windQ(all) {
    const wind = [128, 190, 252].map(y => `<path d="M300 ${y} q32 -22 64 0 t64 0 t64 0 t64 0" class="e3-wind"/>`).join("");
    return svg("0 0 1000 450", `
      <rect x="160" y="300" width="20" height="74" rx="6" class="e3-stand"/><ellipse cx="170" cy="380" rx="78" ry="14" class="e3-stand"/>
      <circle cx="170" cy="190" r="120" class="e3-guard"/>${fan(170, 190, 1, .9)}<circle cx="170" cy="190" r="84" class="e3-guard2"/>
      ${wind}${txt(430, 70, "Wind 風 →", "big b blue")}
      ${CAR}
      ${rg(1, `<path d="M900 128 L652 128" class="e3-arw" stroke="#3C6A90"/><path d="M612 128 L658 100 L658 156 Z" fill="#3C6A90"/>${txt(780, 98, "forward 前進", "big b blue")}
        <path d="M640 384 L866 384" class="e3-arw" stroke="#C24F3A"/><path d="M906 384 L860 356 L860 412 Z" fill="#C24F3A"/>${txt(760, 440, "backward 後退", "big b red")}`, all)}`,
      "風扇從左邊吹向車頭；往風吹來的方向是 forward 前進，往後是 backward 後退");
  }

  /* p.68 能量路徑：Wind → Fan (harvest) → Gears (transmit) → Wheels → Moving forward（第 1–4 步逐一出現） */
  function path(all) {
    const X = [90, 320, 600, 860, 1100], HW = [70, 72, 96, 64, 95];
    const lab = (i, en, zh, sub) => txt(X[i], 285, en, "mid big b") + txt(X[i], 325, zh, "mid zh") + (sub ? txt(X[i], 365, sub, "mid red sm") : "");
    const arrow = i => { const a = X[i] + HW[i] + 14, b = X[i + 1] - HW[i + 1] - 14; return `<path d="M${a} 150 L${b - 16} 150" class="e3-arw" stroke="#E3B544"/><path d="M${b + 6} 150 L${b - 20} 132 L${b - 20} 168 Z" fill="#E3B544"/>`; };
    const nodes = [
      [110, 150, 190].map(y => `<path d="M20 ${y} q17.5 -14 35 0 t35 0 t35 0 t35 0" class="e3-wind"/>`).join("") + lab(0, "Wind", "風"),
      fan(320, 150, .72, 1.2) + lab(1, "Fan", "扇葉", "(harvest 取能)"),
      mesh(560, 150, 8, 12, 8, 2.4) + lab(2, "Gears", "齒輪", "(transmit 傳動)"),
      `<g transform="translate(860 150)"><circle r="62" class="e3-tire"/><g class="e3-spin" style="animation-duration:2s"><circle r="32" class="e3-rim"/>${[0, 72, 144, 216, 288].map(a => `<line x1="0" y1="0" x2="30" y2="0" transform="rotate(${a})" class="e3-spoke"/>`).join("")}</g><circle r="7" class="e3-axle"/></g>` + lab(3, "Wheels", "輪子"),
      `<g class="e3-drive"><g transform="translate(1100 150) scale(-.55 .55) translate(-760 -262)">${CAR}</g></g>` + lab(4, "Moving forward", "前進")
    ];
    return svg("0 0 1240 380", nodes[0] + [1, 2, 3, 4].map(i => rg(i, arrow(i - 1) + nodes[i], all)).join(""), "能量路徑：風 → 扇葉取能 → 齒輪傳動 → 輪子 → 前進");
  }

  /* p.69 三個關鍵因素（一欄一欄揭曉） */
  function keys(all) {
    const icon = {
      w: `<path d="M44 42 a16 16 0 0 1 32 0" fill="none" stroke="#2C4A3C" stroke-width="9"/><path d="M26 46 h68 l12 60 h-92 z" fill="#5D6D65"/><text x="60" y="94" class="e3-kg">kg</text>`,
      g: gear(60, 60, 12, 8, "e3-drv", { T: 6 }),
      f: fan(60, 60, .55, 1.2)
    };
    const col = (k, ic, en, zh, q, qz) => rd(k, `<div class="e3-key"><svg viewBox="0 0 120 120" class="e3-ic" aria-hidden="true">${ic}</svg><h3>${en}<small>${zh}</small></h3><p>${q}<small>${qz}</small></p></div>`, all);
    return `<div class="e3-keys">${col(1, icon.w, "Weight", "重量", "Too light? or Too heavy?", "太輕？還是太重？")}${col(2, icon.g, "Gears", "齒輪", "Precise?", "裝得精確嗎？")}${col(3, icon.f, "Fan", "風扇", "Shape? Direction?", "形狀？方向？")}</div>`;
  }

  /* p.72 A gear is a wheel with teeth：輪子 ＋ 齒 ＝ 齒輪 */
  function word(all) {
    const spokes = [0, 60, 120, 180, 240, 300].map(a => `<line x1="0" y1="0" x2="86" y2="0" transform="rotate(${a})" class="e3-spoke2"/>`).join("");
    const teeth = [365, 415, 465].map(x => `<path d="M${x} 178 L${x + 10} 112 L${x + 32} 112 L${x + 42} 178 Z" class="e3-drv"/>`).join("");
    return svg("0 0 1000 330", `<g transform="translate(150 140)">${spokes}<circle r="92" class="e3-wheel"/><circle r="14" class="e3-axle"/></g>${txt(150, 300, "wheel 輪子", "mid big b")}
      ${rg(1, txt(292, 168, "+", "mid huge") + teeth + txt(435, 300, "teeth 齒", "mid big b"), all)}
      ${rg(2, txt(585, 168, "=", "mid huge") + gear(780, 140, 16, 11, "e3-drv", { T: 9 }) + txt(780, 300, "gear 齒輪", "mid big b"), all)}`,
      "輪子加上齒，就是齒輪");
  }

  /* 齒輪種類的圖 */
  function spur() {
    return svg("0 0 430 330", mesh(100, 180, 12, 20, 11, 4) + arc(100, 180, 98, 205, 335, "#3F6A55") + arc(276, 180, 140, 300, 230, "#A87C14"), "兩個平齒輪咬合，一起轉動，方向相反");
  }
  function dbl() {
    return svg("0 0 640 370", `
      <g transform="translate(190 185)"><g class="e3-spin" style="animation-duration:12s"><path class="e3-dvn" d="${gearPath(26, 10)}"/><path class="e3-dbl" d="${gearPath(10, 10)}"/><circle r="18" class="e3-hub"/><line x1="0" y1="0" x2="113" y2="0" class="e3-mark"/><circle r="6" class="e3-axle"/></g></g>
      <rect x="412" y="179" width="128" height="12" rx="4" class="e3-rod"/>
      <rect x="446" y="45" width="26" height="280" rx="5" class="e3-dvn"/><rect x="472" y="125" width="30" height="120" rx="5" class="e3-dbl"/>
      <path d="M472 75 L548 75" class="e3-lead"/>${txt(556, 84, "big 大", "b")}
      <path d="M502 150 L548 150" class="e3-lead"/>${txt(556, 159, "small 小", "b")}
      ${txt(190, 362, "front view 正面", "mid zh")}${txt(474, 362, "side view 側面", "mid zh")}`,
      "雙層齒輪：同一個齒輪上有一大一小兩層齒");
  }
  function crown() {
    const id = "e3cc" + (++uid), P = Math.PI * 10;   // 冠齒的齒距 = 平齒輪（模數 10）的齒距
    const teeth = Array.from({ length: 13 }, (_, j) => `<rect x="280" y="${f1(200 - 7.5 + (j - 6) * P)}" width="16" height="15" rx="2" class="e3-dvn"/>`).join("");
    return svg("0 0 600 400", `
      <defs><clipPath id="${id}"><rect x="278" y="70" width="22" height="260"/></clipPath></defs>
      <rect x="40" y="194" width="226" height="12" rx="4" class="e3-rod"/>
      <path d="M150 168 A12 32 0 1 0 150 232" class="e3-arc" stroke="#A87C14"/><path d="M166 232 L148 222 L148 242 Z" fill="#A87C14"/>
      <rect x="262" y="70" width="18" height="260" rx="4" class="e3-dvn"/>
      <g clip-path="url(#${id})"><g class="e3-slide">${teeth}</g></g>
      ${gear(348, 200, 12, 10, "e3-drv", { T: 7.2, ccw: true, phase: 15 })}
      ${arc(348, 200, 90, 330, 230, "#3F6A55")}
      ${txt(271, 362, "Crown gear 冠齒輪", "mid b")}${txt(271, 390, "(side view 側面看)", "mid zh sm")}
      ${txt(348, 312, "Spur gear 平齒輪", "mid b")}
      ${txt(510, 190, "↻ 90°", "mid huge red")}${txt(510, 232, "direction changes", "mid red sm")}${txt(510, 262, "方向轉 90 度", "mid red sm")}`,
      "冠齒輪和平齒輪咬合，兩根軸互相垂直，轉動方向轉了 90 度");
  }
  function worm() {
    const id = "e3wm" + (++uid), P = Math.PI * 9;
    const thread = Array.from({ length: 14 }, (_, j) => { const x = 140 + j * P; return `<path d="M${f1(x)} 346 L${f1(x + 18)} 284" class="e3-thread"/>`; }).join("");
    return svg("0 0 600 420", `
      ${txt(300, 40, "Driven gear 從動件（spur gear 平齒輪）", "mid b")}
      ${gear(300, 180, 24, 9, "e3-dvn", { T: 24 * .6, ccw: true, phase: 7.5 })}
      <rect x="110" y="309" width="380" height="12" rx="4" class="e3-rod"/>
      <defs><clipPath id="${id}"><rect x="170" y="288" width="260" height="54" rx="14"/></clipPath></defs>
      <rect x="170" y="288" width="260" height="54" rx="14" class="e3-drv"/>
      <g clip-path="url(#${id})"><g class="e3-slidex">${thread}</g></g>
      ${txt(300, 385, "Driving gear 主動件（worm gear 蝸桿）", "mid b")}
      ${txt(470, 150, "↺ slow 慢", "mid red b")}${txt(520, 300, "fast 快", "mid red b")}`,
      "蝸桿（主動件）轉很多圈，平齒輪（從動件）才轉一點點：減速，而且轉動方向改變");
  }
  /* 主動輪／被動輪（step 1 標主動、step 2 標被動；arrows：把方向箭頭也放進揭曉） */
  function dd(all, mode) {
    const g = mesh(110, 170, 10, 18, 12, 3.6);
    const a1 = arc(110, 170, 88, 205, 335, "#3F6A55"), a2 = arc(278, 170, 138, 300, 230, "#A87C14");
    const l1 = `${txt(110, 284, "Driving gear", "mid big b")}${txt(110, 318, "主動輪", "mid zh")}<path d="M14 70 L52 108" class="e3-arw thin" stroke="#C24F3A"/><path d="M64 120 L40 112 L56 96 Z" fill="#C24F3A"/>${txt(14, 56, "power 動力", "red b")}`;
    const l2 = `${txt(278, 330, "Driven gear", "mid big b")}${txt(278, 364, "被動輪", "mid zh")}`;
    const inner = mode === "q" ? g + l1 + l2 + rg(1, a1 + a2, all) : g + a1 + a2 + rg(1, l1, all) + rg(2, l2, all);
    return svg("0 0 430 380", inner, "主動輪（左）帶動被動輪（右），兩個齒輪的轉動方向相反");
  }
  /* 小帶大／大帶小的小圖（給 vs 卡當 icon） */
  function mini(small) {
    return `<svg viewBox="0 0 310 190" class="e3-mini" role="img" aria-label="${small ? "小齒輪帶大齒輪" : "大齒輪帶小齒輪"}">${small ? mesh(75, 95, 8, 16, 10, 2.4) : mesh(105, 95, 16, 8, 10, 4.8)}</svg>`;
  }

  /* p.81 小帶大 vs. 大帶小（第 1 步一起揭曉兩邊的觀察） */
  function sb(all) {
    const col = (cls, small, en, zh, lines) => `<div class="e3-sbc ${cls}">${mini(small)}<h3>${en}<small>${zh}</small></h3>${rd(1, lines.map(l => `<p class="e3-li">${bi(l[0], l[1])}</p>`).join(""), all)}</div>`;
    return `<div class="e3-sb">${col("a", true, "Small driving big", "小齒輪帶大齒輪", [["The driven gear turns slower.", "被動輪轉得比較慢"], ["More torque: stronger.", "扭力比較大（比較有力）"]])}<div class="e3-vsm">VS.</div>${col("b", false, "Big driving small", "大齒輪帶小齒輪", [["The driven gear turns faster.", "被動輪轉得比較快"], ["Less torque.", "扭力比較小"]])}</div>`;
  }
  /* p.79 這次會用到的齒輪：照片 and 照片 */
  function use(items) {
    return `<div class="e3-use">${items.map(it => `<figure><img src="${it.src}" alt="${it.zh}"><figcaption>${bi(it.en, it.zh)}</figcaption></figure>`).join(`<span class="and">and</span>`)}</div>`;
  }
  /* 圖＋右邊條列（條列逐條揭曉）：齒輪種類、主動／被動 */
  function split(fig, head, items, all) {
    const name = head ? `<div class="e3-name">${head.img ? `<img src="${head.img}" alt="">` : ""}${bi(head.en, head.zh)}</div>` : "";
    return `<div class="e3-split"><div class="e3-fig">${fig}</div><div class="e3-txt">${name}${items.map((it, i) => rd(i + 1, `<p class="e3-li">${it.icon ? `<span class="ic">${it.icon}</span>` : ""}${bi(it.en, it.zh)}</p>`, all)).join("")}</div></div>`;
  }
  /* 學生平板版：圖在上、文字在下 */
  function student(fig, items) {
    return `<div class="e3-s">${fig || ""}${(items || []).map(it => `<p class="e3-s-li">${it.icon ? `${it.icon} ` : ""}${bi(it.en, it.zh)}</p>`).join("")}</div>`;
  }
  return { windQ, path, keys, word, spur, dbl, crown, worm, dd, mini, sb, use, mesh, split, student, svg, bi };
})();

/* 齒輪種類：照片＋圖解＋說明（簡報 p.75–78） */
const E3_TYPES = {
  spur: { img: E3_IMG + "gear-spur.webp", en: "Spur gear", zh: "平齒輪", fig: () => E3K.spur(), items: [
    { icon: "⭐", en: "The most common gear.", zh: "最普遍的齒輪。" },
    { icon: "⚙️", en: "The teeth of two gears mesh to transmit power.", zh: "兩個齒輪的輪齒互相咬合，傳遞動力。" }] },
  double: { img: E3_IMG + "gear-double.webp", en: "Double gear", zh: "雙層齒輪", fig: () => E3K.dbl(), items: [
    { icon: "🔘", en: "One gear has a big gear and a small gear.", zh: "同一個齒輪中，同時有大小不同的齒輪。" },
    { icon: "⏩", en: "Use it with other gears to speed up or slow down.", zh: "搭配不同輪齒，達到增速或減速的效果。" }] },
  crown: { img: E3_IMG + "gear-crown.webp", en: "Crown gear", zh: "冠齒輪", fig: () => E3K.crown(), items: [
    { icon: "👑", en: "The shape is like a crown.", zh: "形狀像皇冠。" },
    { icon: "↪️", en: "It changes the direction of motion.", zh: "用來改變運動方向。" }] },
  worm: { img: E3_IMG + "gear-worm.webp", en: "Worm gear", zh: "蝸桿齒輪", fig: () => E3K.worm(), items: [
    { icon: "🌀", en: "Its teeth are spiral. It is often used to slow down.", zh: "輪齒是螺旋形，常用在減速的機構中。" },
    { icon: "⚙️", en: "Worm (driving) + spur gear (driven): slower, and the direction changes.", zh: "蝸桿（主動件）和平齒輪（從動件）咬合：減速、改變運動方向。" }] }
};
function e3TypeCard(k) {
  const t = E3_TYPES[k];
  return { kind: "html", head: { en: "Different Types of Gears", zh: `齒輪的種類：${t.zh}` }, html: E3K.split(t.fig(), t, t.items), reveal: t.items.length,
    student: E3K.student(`<p class="e3-s-name"><img src="${t.img}" alt="">${E3K.bi(t.en, t.zh)}</p>` + t.fig(), t.items),
    say: [{ en: `This is a ${t.en.toLowerCase()}.`, zh: `這是${t.zh}。` }] };
}

Object.assign(LESSONS, {
  803: {
    period: 3, title: "第 3 節｜Headwind Car 逆風車與齒輪", chip: "Spin to Win・第 3 節｜Headwind Car", book: EN_BOOK,
    agenda: ["Energy Arcade 能量接力", "How does a headwind car move? 逆風車原理", "Types of gears 齒輪種類", "Gear Lab 齒輪實驗室"],
    usesAI: false, slots: [],
    pages: [
      { id: "e3-0", type: "login", time: "上課前", title: "Spin to Win: Headwind Car", sub: "八年級生活科技・雙語｜第 3 節 逆風車與齒輪" },

      { id: "e3-warm", type: "lesson", time: "0–3 分", title: "Can it move against the wind?", cards: [
        { kind: "cover", num: "03", en: "Headwind Car", zh: "逆風車與齒輪" },
        { kind: "html", head: { en: "When wind blows against a car, can it move forward?", zh: "風迎面吹來，車子能往前走嗎？" }, html: E3K.windQ(), reveal: 1,
          student: E3K.student(E3K.windQ(true), [{ en: "forward", zh: "前進（往風吹來的方向）" }, { en: "backward", zh: "後退" }]),
          say: [{ en: "When wind blows against a car, can it move forward?", zh: "風迎面吹來，車子能前進嗎？" }],
          note: "先讓學生猜：Yes or No? 這一節最後會看影片揭曉。按一下出現 forward／backward 的方向。" },
        { kind: "flow", reveal: true, head: { en: "Review: Energy is to do work.", zh: "複習第 1 節：能量可以做功" }, items: [
          { icon: "☀️", en: "Sunlight", zh: "陽光（初級能源）" },
          { icon: `<svg viewBox="0 0 100 100" width="1em" height="1em" aria-hidden="true"><path d="M22 18 H90 L78 66 H10 Z" fill="#3C6A90"/><path d="M45 18 L33 66 M68 18 L56 66 M16 42 H84" stroke="#DFE9F2" stroke-width="3"/><rect x="44" y="66" width="10" height="24" fill="#5D6D65"/><rect x="28" y="88" width="42" height="6" rx="3" fill="#5D6D65"/></svg>`, en: "Solar panel (harvest)", zh: "太陽能板：取能" },
          { icon: "⚡", en: "Electricity", zh: "電（次級能源）" }
        ], say: [{ en: "Solar panels harvest energy from sunlight and produce electricity.", zh: "太陽能板從陽光取得能量，產生電。" }],
          note: "接著玩 Energy Arcade：每一題都是接一條「初級能源 → 轉換裝置 → 次級能源」的鏈，和這張的太陽能板一樣。" },
        { kind: "vs", reveal: true, head: { en: "Energy Arcade Game", zh: "能量接力：怎麼玩" },
          left: { en: "🎮 Solo mode", zh: "單人模式", lines: [{ en: "Practice time: 5 min", zh: "練習時間 5 分鐘" }, { en: "Play again for your best score.", zh: "可以重玩，取最佳成績" }] },
          right: { en: "⚔️ Versus mode", zh: "對戰模式", lines: [{ en: "One player from each group.", zh: "每組派一位同學參賽" }, { en: "Draw lots for the order. Knockout rounds.", zh: "抽籤決定上場順序，採淘汰賽" }] },
          note: "簡報原本的 QR code 和鍵盤按鍵（A/S/D、J/K/L）不用了：下一頁就是網站裡的 Energy Arcade。對戰時，老師在控制台選兩個座號，兩人用自己的平板比，投影顯示兩條進度條。" }
      ] },

      { id: "e3-arcade", type: "arcade", time: "3–11 分", title: "Energy Arcade 能量接力", sub: "初級能源 → 轉換裝置 → 次級能源。單人練習 5 分鐘，再派代表對戰。",
        items: ARCADE_ITEMS, seconds: 60, lives: 3, perRound: 8 },

      { id: "e3-car", type: "lesson", time: "11–19 分", title: "How It Works 逆風車原理", cards: [
        { kind: "big", head: { en: "Let's back to the question.", zh: "回到一開始的問題" }, icon: "🤔",
          en: "When wind blows against a car, can it move forward?", zh: "風迎面吹來，車子能往前走嗎？",
          say: [{ en: "When wind blows against a car, can it move forward?", zh: "風迎面吹來，車子能前進嗎？" }],
          note: "請學生舉手：Yes or No? 再播下一張的影片。" },
        { kind: "youtube", head: { en: "Let's see…", zh: "看看逆風車怎麼走" }, yt: E3_CAR_VIDEO, start: 76, end: 101, label: "逆風前行車－活動簡介與材料說明（1:16–1:41）",
          ask: [{ en: "Can it move forward?", zh: "它能往前走嗎？" }, { en: "What makes it move?", zh: "是什麼讓它前進？" }],
          note: "影片只播 1:16–1:41。看完問：Which part catches the wind?（扇葉）再翻下一張。" },
        { kind: "html", head: { en: "How does a headwind car move?", zh: "逆風車怎麼前進：能量的路徑" }, html: E3K.path(), reveal: 4,
          student: E3K.student(E3K.path(true), [
            { en: "Wind", zh: "風" }, { en: "Fan (harvest)", zh: "扇葉：取能" }, { en: "Gears (transmit)", zh: "齒輪：傳動" }, { en: "Wheels", zh: "輪子" }, { en: "Moving forward", zh: "前進" }]),
          say: [{ en: "The fan harvests the wind, the gears transmit the power, and the wheels move forward.", zh: "扇葉採集風力，齒輪傳動，輪子前進。" }],
          note: "一步一步揭曉，每出現一個就問：What does it do?（harvest 取能／transmit 傳動）" },
        { kind: "html", head: { en: "3 key factors", zh: "三個關鍵因素" }, html: E3K.keys(), reveal: 3,
          student: E3K.keys(true),
          say: [{ en: "Weight, gears, and fan are the 3 key factors.", zh: "重量、齒輪、風扇是三個關鍵因素。" }],
          note: "一欄一欄揭曉，先問學生再揭曉：車子太輕或太重會怎樣？齒輪要裝得多精確？扇葉的形狀和方向？" },
        { kind: "gallery", head: { en: "Car Body", zh: "車體：我們要做的逆風車" }, items: [
          { src: E3_IMG + "car-body-3d.webp", en: "3D view", zh: "立體圖" },
          { src: E3_IMG + "car-body-front.webp", en: "Front view", zh: "正面" },
          { src: E3_IMG + "car-body-side.webp", en: "Side view", zh: "側面" }
        ], note: "下一節（第 4 節）要組裝這台車：木條、ㄇ型結構、齒輪和輪子。" },
        { kind: "big", icon: "🌬️", en: "Wind powers the car. The gears transmit the power and move the car forward.",
          zh: "本活動透過風力作為逆風車的動力來源，並透過齒輪機構傳動使車子前進。",
          say: [{ en: "The fan harvests the wind, the gears transmit the power, and the wheels move forward.", zh: "扇葉採集風力，齒輪傳動，輪子前進。" }] }
      ] },

      { id: "e3-gears", type: "lesson", time: "19–27 分", title: "Types of Gears 齒輪種類", cards: [
        { kind: "html", head: { en: "What is a gear?", zh: "齒輪是什麼？" }, html: E3K.word(), reveal: 2,
          student: E3K.student(E3K.word(true), [{ en: "A gear is a wheel with teeth.", zh: "齒輪是有齒的輪子。" }]),
          say: [{ en: "A gear is a wheel with teeth.", zh: "齒輪是有齒的輪子。" }] },
        { kind: "html", head: { en: "How do gears work?", zh: "齒輪怎麼運作" }, reveal: 2,
          html: E3K.split(E3K.svg("0 0 460 310", E3K.mesh(110, 160, 12, 18, 10, 3.6), "兩個齒輪咬合轉動"), null, [
            { icon: "🔗", en: "A gear has interlocking teeth that connect with and move each other.", zh: "齒輪的齒互相咬合，帶動彼此轉動。" },
            { icon: "↪️", en: "It helps transmit movement and directions in objects.", zh: "齒輪幫助物體傳遞運動和方向。" }]),
          student: E3K.student(E3K.svg("0 0 460 310", E3K.mesh(110, 160, 12, 18, 10, 3.6), "兩個齒輪咬合轉動"), [
            { en: "A gear has interlocking teeth that connect with and move each other.", zh: "齒輪的齒互相咬合，帶動彼此轉動。" },
            { en: "It helps transmit movement and directions in objects.", zh: "齒輪幫助物體傳遞運動和方向。" }]) },
        { kind: "big", icon: "🔍", head: { en: "Gears in daily life", zh: "生活中的齒輪" }, en: "Where do we find gears in daily life?", zh: "生活中哪裡找得到齒輪？",
          say: [{ en: "Where do we find gears in daily life?", zh: "生活中哪裡找得到齒輪？" }],
          note: "先讓學生舉例（腳踏車、時鐘……），再翻下一張看照片。" },
        { kind: "gallery", head: { en: "Gears in daily life", zh: "生活中的齒輪" }, items: [
          { src: E3_IMG + "daily-tape.webp", en: "Correction tape", zh: "修正帶" },
          { src: E3_IMG + "daily-bike.webp", en: "Bicycle", zh: "腳踏車" },
          { src: E3_IMG + "daily-watch.webp", en: "Watch", zh: "手錶" }
        ], say: [{ en: "We can find gears in a bicycle.", zh: "我們可以在腳踏車裡找到齒輪。" }] },
        { kind: "gallery", head: { en: "Different Types of Gears", zh: "齒輪的種類" }, items: [
          { src: E3_IMG + "gear-spur.webp", en: "Spur gear", zh: "平齒輪" },
          { src: E3_IMG + "gear-double.webp", en: "Double gear", zh: "雙層齒輪" },
          { src: E3_IMG + "gear-crown.webp", en: "Crown gear", zh: "冠齒輪" },
          { src: E3_IMG + "gear-worm.webp", en: "Worm gear", zh: "蝸桿齒輪" }
        ], say: [{ en: "spur gear", zh: "平齒輪" }, { en: "double gear", zh: "雙層齒輪" }, { en: "crown gear", zh: "冠齒輪" }, { en: "worm gear", zh: "蝸桿齒輪" }],
          note: "帶全班念四個英文名稱，接下來一種一種介紹。" },
        e3TypeCard("spur"), e3TypeCard("double"), e3TypeCard("crown"), e3TypeCard("worm"),
        { kind: "html", head: { en: "Driving gear & driven gear", zh: "主動輪與被動輪" }, reveal: 2,
          html: E3K.split(E3K.dd(), null, [
            { icon: "⚡", en: "Driving gear: it gets the power and turns the other gear.", zh: "主動輪：接到動力，帶動另一個齒輪。" },
            { icon: "⚙️", en: "Driven gear: it is turned by the driving gear.", zh: "被動輪：被主動輪帶著轉。" }]),
          student: E3K.student(E3K.dd(true), [
            { en: "Driving gear: it gets the power and turns the other gear.", zh: "主動輪：接到動力，帶動另一個齒輪。" },
            { en: "Driven gear: it is turned by the driving gear.", zh: "被動輪：被主動輪帶著轉。" }]),
          say: [{ en: "The driving gear turns the driven gear.", zh: "主動輪帶動被動輪。" }],
          note: "蝸桿那一張已經出現 Driving／Driven，這裡整理一次；等一下的齒輪實驗室和下課前的問題都會用到。" },
        { kind: "html", head: { en: "In this activity, we will use…", zh: "這次活動會用到的齒輪" },
          html: E3K.use([{ src: E3_IMG + "gear-spur.webp", en: "Spur gear", zh: "平齒輪" }, { src: E3_IMG + "gear-crown.webp", en: "Crown gear", zh: "冠齒輪" }]),
          student: E3K.use([{ src: E3_IMG + "gear-spur.webp", en: "Spur gear", zh: "平齒輪" }, { src: E3_IMG + "gear-crown.webp", en: "Crown gear", zh: "冠齒輪" }]), say: [{ en: "In this activity, we will use spur gears and crown gears.", zh: "這次活動會用到平齒輪和冠齒輪。" }] },
        { kind: "points", reveal: true, head: { en: "Gear Lab: words to know", zh: "齒輪實驗室：先認識三個詞" }, items: [
          { icon: "🦷", en: "Number of teeth", zh: "齒數" },
          { icon: "🔄", en: "Rotational speed (rpm)", zh: "轉速（每分鐘轉幾圈）" },
          { icon: "💪", en: "Torque", zh: "扭力" }
        ], note: "簡報原本用 javalab 齒輪模擬，改成下一頁網站內的齒輪實驗室：調兩個齒輪的齒數，完成三個任務。" }
      ] },

      { id: "e3-lab", type: "gearlab", time: "27–42 分", title: "Gear Lab 齒輪實驗室", sub: "調兩個齒輪的齒數，完成三個任務。",
        sentences: [{ en: "The gear ratio is 1:3.", zh: "齒輪比是 1:3。" }, { en: "A larger driven gear increases torque but reduces speed.", zh: "被動輪越大，扭力越大、速度越慢。" }] },

      { id: "e3-end", type: "lesson", time: "42–45 分", title: "Wrap-up", cards: [
        { kind: "html", head: { en: "When two gears mesh (咬合), how does the driven gear turn?", zh: "兩個齒輪咬合時，被動輪怎麼轉？" }, reveal: 1,
          html: E3K.split(E3K.dd(false, "q"), null, [{ icon: "🔁", en: "It turns the opposite way.", zh: "被動輪的轉動方向相反。" }]),
          student: E3K.student(E3K.dd(true, "q"), [{ en: "It turns the opposite way.", zh: "被動輪的轉動方向相反。" }]),
          say: [{ en: "The driven gear turns the opposite way.", zh: "被動輪的轉動方向相反。" }],
          note: "先讓各組討論、回答，再揭曉。" },
        { kind: "html", reveal: 1, head: { en: "Small driving big VS. big driving small", zh: "小帶大 vs. 大帶小：你看到什麼？" }, html: E3K.sb(),
          student: E3K.sb(true),
          say: [{ en: "A larger driven gear increases torque but reduces speed.", zh: "被動輪越大，扭力越大、速度越慢。" }],
          note: "對照齒輪實驗室的任務：Faster（被動輪比較小）、Stronger（被動輪比較大）。先問 What do you see? 再揭曉。" },
        { kind: "end", en: "That's All for Today.", zh: "今天就到這裡，下課！" }
      ] }
    ]
  }
});

if (typeof document !== "undefined" && document.head && document.createElement) {
  const st = document.createElement("style");
  st.textContent = `
.e3-svg { display: block; width: 100%; height: auto; max-height: 100%; overflow: visible; }
.e3-t { font-family: var(--font); font-size: 30px; fill: var(--ink); }
.e3-t.mid { text-anchor: middle; } .e3-t.b { font-weight: 700; } .e3-t.big { font-size: 36px; } .e3-t.huge { font-size: 64px; font-weight: 800; } .e3-t.sm { font-size: 24px; }
.e3-t.zh { fill: var(--muted); font-size: 28px; } .e3-t.blue { fill: var(--blue); } .e3-t.red { fill: var(--red); }
.e3-kg { font-size: 26px; font-weight: 700; fill: #fff; text-anchor: middle; font-family: var(--mono); }
.e3-drv { fill: #7FB79A; stroke: var(--green); stroke-width: 2; }
.e3-dvn { fill: #F1CF7A; stroke: #A87C14; stroke-width: 2; }
.e3-dbl { fill: #E0A23B; stroke: #8A5F0B; stroke-width: 2; }
.e3-hub { fill: rgba(255,255,255,.6); }
.e3-mark { stroke: var(--red); stroke-width: 4; stroke-linecap: round; }
.e3-axle { fill: var(--ink); }
.e3-rod { fill: #9AA7A0; }
.e3-lead { stroke: var(--muted); stroke-width: 2; stroke-dasharray: 5 4; }
.e3-arc { fill: none; stroke-width: 6; stroke-linecap: round; }
.e3-arw { fill: none; stroke-width: 14; stroke-linecap: round; } .e3-arw.thin { stroke-width: 7; }
.e3-blade { fill: #BFD9C6; stroke: var(--green-2); stroke-width: 3; }
.e3-guard { fill: #F5F8F6; stroke: var(--muted); stroke-width: 6; } .e3-guard2 { fill: none; stroke: var(--muted); stroke-width: 2; opacity: .35; }
.e3-stand { fill: #C9D3CD; }
.e3-wind { fill: none; stroke: var(--blue); stroke-width: 8; stroke-linecap: round; stroke-dasharray: 38 26; animation: e3-flow .8s linear infinite; }
.e3-car { fill: var(--blue); } .e3-win { fill: var(--blue-soft); }
.e3-tire { fill: var(--ink); } .e3-rim { fill: #D9E1DC; } .e3-spoke { stroke: var(--muted); stroke-width: 6; }
.e3-wheel { fill: none; stroke: var(--muted); stroke-width: 14; } .e3-spoke2 { stroke: #9AA7A0; stroke-width: 6; }
.e3-thread { stroke: var(--green); stroke-width: 7; stroke-linecap: round; }
.e3-spin { animation: e3-rot linear infinite; transform-origin: 0 0; }
.e3-spin.ccw { animation-direction: reverse; }
.e3-slide { animation: e3-down .6s linear infinite; }
.e3-slidex { animation: e3-right .6s linear infinite; }
.e3-drive { animation: e3-bob 1.6s ease-in-out infinite alternate; }
@keyframes e3-rot { to { transform: rotate(360deg); } }
@keyframes e3-flow { to { stroke-dashoffset: -64; } }
@keyframes e3-down { to { transform: translateY(31.4px); } }
@keyframes e3-right { to { transform: translateX(28.3px); } }
@keyframes e3-bob { to { transform: translateX(10px); } }
@media (prefers-reduced-motion: reduce) { .e3-spin, .e3-wind, .e3-slide, .e3-slidex, .e3-drive { animation: none; } }
/* 投影：三個關鍵因素 */
.e3-keys { width: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: calc(2.4 * var(--u)); }
.e3-key { background: var(--white); border: 1px solid var(--line); border-radius: calc(1.6 * var(--u)); padding: calc(1.6 * var(--u)) calc(1.6 * var(--u)); display: grid; gap: calc(1 * var(--u)); justify-items: center; text-align: center; }
.e3-ic { width: calc(10 * var(--u)); height: calc(10 * var(--u)); }
.e3-key h3 { font-size: calc(3.3 * var(--u)); color: var(--green); margin: 0; line-height: 1.2; }
.e3-key h3 small, .e3-key p small { display: block; font-size: .6em; color: var(--muted); font-weight: 500; }
.e3-key p { margin: 0; font-size: calc(2.6 * var(--u)); font-weight: 700; line-height: 1.3; }
.e3-key p small { font-size: max(.8em, var(--f18, 0px)); }
.e3-key h3 small { font-size: max(.6em, var(--f18, 0px)); }
/* 投影：圖在左、說明在右 */
.e3-split { width: 100%; height: 100%; display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: calc(3 * var(--u)); align-items: center; }
.e3-fig { min-height: 0; height: 100%; display: flex; align-items: center; justify-content: center; }
.e3-txt { display: grid; gap: calc(1.2 * var(--u)); align-content: center; }
.e3-name { display: flex; align-items: center; gap: calc(1.4 * var(--u)); font-size: calc(3 * var(--u)); }
.e3-name img { width: calc(8.5 * var(--u)); height: calc(8.5 * var(--u)); border-radius: 50%; object-fit: cover; flex: none; box-shadow: 0 calc(.2 * var(--u)) calc(.8 * var(--u)) rgba(0,0,0,.2); }
.e3-name .en { color: var(--green); }
.e3-li { display: flex; gap: calc(1.2 * var(--u)); align-items: center; margin: 0; background: var(--white); border: 1px solid var(--line); border-radius: calc(1.2 * var(--u)); padding: calc(1 * var(--u)) calc(1.4 * var(--u)); font-size: max(calc(2.1 * var(--u)), var(--f18, 0px)); line-height: 1.3; }
.e3-li .ic { font-size: 1.4em; flex: none; }
/* 投影：小帶大 vs. 大帶小 */
.e3-sb { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: calc(2 * var(--u)); align-items: stretch; }
.e3-sbc { border-radius: calc(1.6 * var(--u)); padding: calc(1.2 * var(--u)) calc(2 * var(--u)); display: grid; gap: calc(.8 * var(--u)); justify-items: center; align-content: start; text-align: center; }
.e3-sbc.a { background: var(--ok-soft); } .e3-sbc.b { background: var(--gold-soft); }
.e3-sbc h3 { margin: 0; font-size: calc(2.8 * var(--u)); color: var(--green); line-height: 1.2; }
.e3-sbc h3 small { display: block; font-size: max(.65em, var(--f18, 0px)); color: var(--muted); font-weight: 500; }
.e3-sbc .ls-r { display: grid; gap: calc(.8 * var(--u)); width: 100%; }
.e3-sbc .e3-li { justify-content: center; }
.e3-mini { height: calc(9.5 * var(--u)); width: auto; }
.e3-vsm { align-self: center; font-weight: 800; font-size: calc(3 * var(--u)); color: var(--red); }
/* 投影：這次會用到的齒輪 */
.e3-use { display: flex; align-items: center; justify-content: center; gap: calc(5 * var(--u)); }
.e3-use figure { margin: 0; display: grid; gap: calc(1 * var(--u)); justify-items: center; text-align: center; font-size: calc(2.8 * var(--u)); }
.e3-use img { width: calc(26 * var(--u)); height: calc(26 * var(--u)); border-radius: 50%; object-fit: cover; box-shadow: 0 calc(.3 * var(--u)) calc(1.2 * var(--u)) rgba(0,0,0,.2); }
.e3-use .and { font-size: calc(4 * var(--u)); font-weight: 800; color: var(--gold); }
/* 學生平板 */
.e3-s { display: grid; gap: 8px; }
.e3-s .e3-svg { max-height: 260px; }
.e3-s-li { margin: 0; background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; }
.e3-s-name { display: flex; gap: 10px; align-items: center; margin: 0; font-size: 1.15rem; }
.e3-s-name img { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; }
.ls-s .e3-key h3 small, .ls-s .e3-key p small, .ls-s .e3-sbc h3 small { font-size: max(.8em, 13px); }
.ls-s .e3-keys { --u: 6px; }
.ls-s .e3-key { padding: 10px; }
.ls-s .e3-sb, .ls-s .e3-use { --u: 6px; }`;
  document.head.appendChild(st);
}
