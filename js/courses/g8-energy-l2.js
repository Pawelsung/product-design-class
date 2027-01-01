/* ↓ 圖片寬高：node tools/build-img-sizes.cjs 依資料夾裡的檔案產生，請勿手改 */
registerImgSizes({"img/energy/l2/chemical-digestion.webp":[640,640],"img/energy/l2/electrical-light-bulb.webp":[640,640],"img/energy/l2/gravitational-falling-apple.webp":[640,640],"img/energy/l2/mechanical-wrecking-ball.webp":[640,640]});
/* ↑ 圖片寬高 */
/* Spin to Win 第 2 節（課程 802）Where Energy Goes? 能源去哪了。共用資料（家電、電費題目…）在 g8-energy.js，這個檔要在它後面載入。
   講解頁是 type: "lesson"（js/tools/lesson.js），內容依簡報 p.37–56 與教案時間軸重寫：
   - 電器標籤、插座、各國電壓（國旗）、電源供應器、電價表都重畫成網頁，投影上字夠大，也能一步一步揭曉。
   - p.53 四種能量的配對用簡報原圖（img/energy/l2/）。
   - 影片：〈How Electricity is Made〉上傳者不允許嵌入，只給「在 YouTube 開啟」；Dr. Binocs 只播 2:09–3:28。
   這個檔裡的 E2_ 開頭常數與 e2 開頭函式只給第 2 節用。 */
const E2_BINOCS = "Q0LBegPWzrg";   // Dr. Binocs〈Energy〉
const E2_MADE = "0PpO-2mEO_0";     // Idaho Power〈How Electricity is Made〉：上傳者不允許嵌入

const e2bi = (en, zh) => `<span class="bi"><span class="en">${en}</span>${zh ? `<span class="zh">${zh}</span>` : ""}</span>`;
/* 投影：第 k 步才出現（lesson.js 只認得 class="ls-r" data-r="k" 這個寫法）；學生平板：直接全部顯示 */
const e2R = (stu, k, inner) => stu ? inner : `<div class="ls-r" data-r="${k}">${inner}</div>`;
/* 🔊 按鈕（投影、學生平板都能點；lesson.js 的 .ls-spk 樣式） */
const e2Spk = en => `<button class="ls-spk" data-act="toolsay" data-text="${en}" aria-label="播放：${en}" title="播放英文">🔊</button>`;
/* 標籤上的框線（電壓綠框、功率紅框）：投影第 k 步才框起來 */
const e2HL = (stu, k, kind, text) => `<span class="e2-hl ${kind}">${text}${stu ? "<i></i>" : `<i class="ls-r" data-r="${k}"></i>`}</span>`;

/* ---------- 電器小圖示（SVG，取代簡報上的素材圖） ---------- */
const E2_ICON = (() => {
  const S = (inner, label) => `<svg class="e2-ic" viewBox="0 0 64 64" role="img" aria-label="${label}" fill="none" stroke="#2C4A3C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  return {
    phone: S(`<rect x="20" y="5" width="24" height="54" rx="5" fill="#fff"/><rect x="24" y="12" width="16" height="36" rx="1.5" fill="#DFE9F2" stroke-width="2"/><path d="M29 53h6"/>`, "phone"),
    fan: S(`<circle cx="32" cy="26" r="20" fill="#DFE9F2"/><g fill="#3C6A90" stroke="none"><ellipse cx="32" cy="15" rx="5" ry="9"/><ellipse cx="32" cy="15" rx="5" ry="9" transform="rotate(120 32 26)"/><ellipse cx="32" cy="15" rx="5" ry="9" transform="rotate(240 32 26)"/></g><circle cx="32" cy="26" r="3.5" fill="#2C4A3C"/><path d="M32 46v10M20 58h24" stroke-width="4"/>`, "electric fan"),
    microwave: S(`<rect x="5" y="14" width="54" height="34" rx="4" fill="#fff"/><rect x="11" y="20" width="32" height="22" rx="2" fill="#DFE9F2" stroke-width="2.5"/><circle cx="51" cy="24" r="2.5" fill="#2C4A3C"/><circle cx="51" cy="32" r="2.5" fill="#2C4A3C"/><path d="M47 41h8M12 48v4M52 48v4"/>`, "microwave oven"),
    rice: S(`<path d="M12 30h40v18a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z" fill="#F7E1DB"/><path d="M9 30c0-10 10-16 23-16s23 6 23 16z" fill="#fff"/><path d="M26 14v-4h12v4"/><rect x="26" y="37" width="12" height="8" rx="2" fill="#C24F3A" stroke="none"/>`, "rice cooker"),
    dryer: S(`<path d="M26 12h26a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H26a12 12 0 0 1 0-24z" fill="#F7E1DB"/><circle cx="26" cy="24" r="5"/><path d="M22 36l-4 20h10l4-20" fill="#fff"/><path d="M59 16l3-2M59 24h4M59 32l3 2" stroke="#3C6A90"/>`, "hair dryer"),
    fridge: S(`<rect x="16" y="4" width="32" height="56" rx="4" fill="#DFE9F2"/><path d="M16 24h32M23 12v6M23 30v10"/>`, "refrigerator"),
    washer: S(`<rect x="10" y="5" width="44" height="54" rx="4" fill="#fff"/><path d="M10 16h44"/><circle cx="17" cy="10.5" r="1.8" fill="#2C4A3C"/><circle cx="24" cy="10.5" r="1.8" fill="#2C4A3C"/><circle cx="32" cy="37" r="14" fill="#DFE9F2"/><path d="M24 39c4-4 12 2 16-2" stroke="#3C6A90"/>`, "washing machine"),
    ac: S(`<rect x="4" y="12" width="56" height="22" rx="5" fill="#fff"/><path d="M10 28h44" stroke-width="2"/><circle cx="50" cy="19" r="2" fill="#2E7D57" stroke="none"/><path d="M18 40v12M32 40v16M46 40v12" stroke="#3C6A90" stroke-dasharray="3 5"/>`, "air conditioner"),
    kettle: S(`<path d="M19 20L15 52a4 4 0 0 0 4 4h26a4 4 0 0 0 4-4L45 20z" fill="#DFE9F2"/><path d="M17 30L6 22M45 24h6a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-4"/><path d="M22 20c4-7 16-7 20 0" fill="#fff"/><path d="M32 13v-3"/>`, "water kettle"),
    adapter: S(`<rect x="10" y="22" width="30" height="30" rx="5" fill="#fff"/><path d="M20 22V11M30 22V11"/><path d="M40 37c10 0 8 18 18 18" stroke-width="2.5"/><path d="M17 33h16M17 40h10" stroke-width="2"/>`, "power adapter")
  };
})();

/* ---------- 插座（p.42 課本圖、p.44 各國） ---------- */
const E2_OUTLET = (() => {
  const plate = `<rect x="3" y="3" width="58" height="58" rx="11" fill="#fff" stroke="#A9B5AE" stroke-width="2.5"/>`;
  const ring = `<circle cx="32" cy="32" r="24" fill="#F3F5F4" stroke="#A9B5AE" stroke-width="2"/>`;
  const gnd = (y) => `<path d="M28.5 ${y}v-4a3.5 3.5 0 0 1 7 0v4z"/>`;
  const S = (inner, label) => `<svg viewBox="0 0 64 64" role="img" aria-label="${label}">${plate}<g fill="#2B2B2B">${inner}</g></svg>`;
  return {
    a: S(`<rect x="21" y="23" width="4.5" height="17" rx="1"/><rect x="38.5" y="25" width="4.5" height="13" rx="1"/>`, "two flat slots"),
    b: S(`<rect x="21" y="16" width="4.5" height="15" rx="1"/><rect x="38.5" y="18" width="4.5" height="11" rx="1"/>${gnd(48)}`, "two flat slots and a ground hole"),
    t220: S(`${ring}<g fill="#2B2B2B"><rect x="19" y="19" width="4.5" height="14" rx="1"/><rect x="33" y="24" width="14" height="4.5" rx="1"/>${gnd(47)}</g>`, "220V outlet"),
    f: S(`${ring}<g fill="#2B2B2B"><circle cx="23" cy="32" r="3.6"/><circle cx="41" cy="32" r="3.6"/><rect x="29" y="8" width="6" height="3"/><rect x="29" y="53" width="6" height="3"/></g>`, "two round holes"),
    g: S(`${ring}<g fill="#2B2B2B"><rect x="29.5" y="14" width="5" height="12" rx="1"/><rect x="17" y="36" width="12" height="5" rx="1"/><rect x="35" y="36" width="12" height="5" rx="1"/></g>`, "three rectangular holes")
  };
})();

/* ---------- 國旗（p.44；重畫成 SVG，Windows 投影機也看得到，不靠國旗 emoji） ---------- */
const E2_FLAG = (() => {
  const pts = (cx, cy, n, R, r, rot) => Array.from({ length: n * 2 }, (_, k) => { const a = ((k * 180 / n) + (rot || -90)) * Math.PI / 180, d = k % 2 ? r : R; return `${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`; }).join(" ");
  const star = (cx, cy, R) => `<polygon points="${pts(cx, cy, 5, R, R * .382)}"/>`;
  const tri = (x, y, rot, pat) => `<g transform="translate(${x} ${y}) rotate(${rot})">${[...pat].map((b, i) => { const yy = ((i - 1) * 2.6 - .8).toFixed(1); return b === "1" ? `<rect x="-4.5" y="${yy}" width="9" height="1.6"/>` : `<rect x="-4.5" y="${yy}" width="3.9" height="1.6"/><rect x=".6" y="${yy}" width="3.9" height="1.6"/>`; }).join("")}</g>`;
  const F = (inner, label) => `<svg viewBox="0 0 60 40" role="img" aria-label="${label}">${inner}</svg>`;
  const stripes = Array.from({ length: 13 }, (_, i) => i % 2 ? `<rect y="${(i * 40 / 13).toFixed(2)}" width="60" height="${(40 / 13).toFixed(2)}" fill="#fff"/>` : "").join("");
  const usStars = Array.from({ length: 20 }, (_, i) => `<circle cx="${(2.6 + (i % 5) * 4.7 + (Math.floor(i / 5) % 2) * 2.3).toFixed(1)}" cy="${(2.8 + Math.floor(i / 5) * 5).toFixed(1)}" r=".9"/>`).join("");
  return {
    tw: F(`<rect width="60" height="40" fill="#FE0000"/><rect width="30" height="20" fill="#000095"/><polygon points="${pts(15, 10, 12, 7.5, 4.3)}" fill="#fff"/><circle cx="15" cy="10" r="4.25" fill="#000095"/><circle cx="15" cy="10" r="3.7" fill="#fff"/>`, "Taiwan"),
    cn: F(`<rect width="60" height="40" fill="#EE1C25"/><g fill="#FFDE00">${star(10, 10, 6)}${star(20, 4, 2)}${star(24, 8, 2)}${star(24, 14.5, 2)}${star(20, 18.5, 2)}</g>`, "China"),
    jp: F(`<rect width="60" height="40" fill="#fff"/><circle cx="30" cy="20" r="12" fill="#BC002D"/>`, "Japan"),
    kr: F(`<rect width="60" height="40" fill="#fff"/><circle cx="30" cy="20" r="10" fill="#0047A0"/><path d="M20 20A10 10 0 0 1 40 20A5 5 0 0 1 30 20A5 5 0 0 0 20 20Z" fill="#CD2E3A"/><g fill="#000">${tri(15.9, 10.6, -56.3, "111")}${tri(44.1, 10.6, 56.3, "010")}${tri(15.9, 29.4, 56.3, "101")}${tri(44.1, 29.4, -56.3, "000")}</g>`, "South Korea"),
    us: F(`<rect width="60" height="40" fill="#B22234"/>${stripes}<rect width="24" height="21.54" fill="#3C3B6E"/><g fill="#fff">${usStars}</g>`, "the USA"),
    uk: F(`<rect width="60" height="40" fill="#012169"/><path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/><path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="2.6"/><path d="M30 0v40M0 20h60" stroke="#fff" stroke-width="12"/><path d="M30 0v40M0 20h60" stroke="#C8102E" stroke-width="7"/>`, "the UK")
  };
})();

/* ---------- 講解卡的圖解（stu = true：學生平板版，全部直接顯示） ---------- */
/* p.38 暖身後：家裡的電器單字 */
function e2Apps() {
  const list = [["fan", "Electric fan", "電風扇"], ["microwave", "Microwave oven", "微波爐"], ["rice", "Rice cooker", "電鍋"], ["dryer", "Hair dryer", "吹風機"],
    ["fridge", "Refrigerator", "冰箱"], ["washer", "Washing machine", "洗衣機"], ["ac", "Air conditioner", "冷氣"], ["kettle", "Water kettle", "熱水壺"]];
  return `<div class="e2-appgrid">${list.map(([k, en, zh]) => `<button class="e2-app" data-act="toolsay" data-text="${en}" title="播放英文">${E2_ICON[k]}${e2bi(en, zh)}<span class="spk">🔊</span></button>`).join("")}</div>`;
}
/* p.39–41：電器標籤（第 1 步框電壓 V，第 2 步框功率 W） */
function e2Labels(stu) {
  const fan = `<figure class="e2-lbl"><figcaption>${E2_ICON.fan} ${e2bi("Electric fan", "電風扇")}</figcaption><div class="plate"><table>
    <tr><th>品　　名</th><td>18 吋伸縮立扇</td></tr>
    <tr><th>型　　號</th><td>ST-1811</td></tr>
    <tr><th>額定電壓及額定頻率</th><td>${e2HL(stu, 1, "v", "110V")} 60Hz</td></tr>
    <tr><th>總額定消耗電功率</th><td>${e2HL(stu, 2, "w", "95W")}</td></tr>
    <tr><th>製造年份</th><td>中華民國 103 年</td></tr>
    <tr><th>生 產 地</th><td>中華民國</td></tr></table></div></figure>`;
  const heater = `<figure class="e2-lbl"><figcaption>🔥 ${e2bi("Ceramic heater", "陶瓷暖風機（電暖器）")}</figcaption><div class="plate">
    <p class="ln">商品名稱：陶瓷暖風機（電暖器）</p>
    <p class="ln">型號：YN1213CB</p>
    <p class="ln">額定電壓／頻率：a.c. ${e2HL(stu, 1, "v", "110V")}／60Hz</p>
    <p class="ln">額定消耗電功率：${e2HL(stu, 2, "w", "1200W")}（室溫 20°C）</p>
    <p class="ln">淨重：2.7 kg　生產國別：中華民國</p>
    <p class="ln">製造年份：2005 年</p></div></figure>`;
  const tags = e2R(stu, 1, `<span class="e2-tag v"><b>V</b>Voltage <small>電壓</small>${e2Spk("Voltage")}</span>`) + e2R(stu, 2, `<span class="e2-tag w"><b>W</b>Watt <small>功率</small>${e2Spk("Watt")}</span>`);
  return `<div class="e2-lblwrap"><div class="e2-labels">${fan}${heater}</div><div class="e2-tags">${tags}</div></div>`;
}
/* p.42：台灣只用 110V 嗎？（第 1 步答案＋插座，第 2 步插座形狀不同） */
function e2Only110(stu) {
  const outs = [["a", "110V"], ["b", "110V"], ["t220", "220V"]];
  return `<div class="e2-only">
    <div class="e2-apps">${["fan", "microwave", "rice", "dryer", "fridge", "washer", "ac"].map(k => E2_ICON[k]).join("")}</div>
    ${e2R(stu, 1, `<div class="e2-ans"><b>No!</b> We use <b>110V</b> and <b>220V</b>.<small>不是！台灣有 110V，也有 220V。</small></div>`)}
    ${e2R(stu, 1, `<div class="e2-outlets">${outs.map(([k, v]) => `<figure>${E2_OUTLET[k]}<figcaption>${v}</figcaption></figure>`).join("")}</div>`)}
    ${e2R(stu, 2, `<p class="e2-cap">${e2bi("Different shapes, so we don't plug into the wrong one.", "110V 和 220V 的插座形狀不同，避免插錯插座弄壞電器。")}</p>`)}
  </div>`;
}
/* p.43：國外的熱水壺（第 1 步框電壓） */
function e2Kettle(stu) {
  return `<div class="e2-two k">
    <div class="e2-plate"><div class="ic">${E2_ICON.kettle}</div>
      <div class="tx"><b class="nm">WATER KETTLE</b><span>${e2HL(stu, 1, "v", "220–240V~")} 50–60Hz</span><span>1850–2200W</span><small>(Made in P.R.C.)</small></div>
      <div class="ce">CE</div></div>
    ${e2R(stu, 1, `<div class="e2-check"><p>So… first,</p><p>we have to check the</p><p class="big">Voltage${e2Spk("First, we have to check the voltage.")}</p><p class="zh">所以……首先要看電壓</p></div>`)}
  </div>`;
}
/* p.44：各國電壓（第 1 步電壓，第 2 步插座） */
const E2_COUNTRIES = [
  { id: "tw", en: "Taiwan", zh: "台灣", v: 110, out: "a" }, { id: "cn", en: "China", zh: "中國", v: 220, out: "a" },
  { id: "jp", en: "Japan", zh: "日本", v: 100, out: "a" }, { id: "kr", en: "South Korea", zh: "韓國", v: 220, out: "f" },
  { id: "us", en: "the USA", zh: "美國", v: 120, out: "b" }, { id: "uk", en: "the UK", zh: "英國", v: 230, out: "g" }
];
function e2World(stu) {
  return `<div class="e2-world">${E2_COUNTRIES.map(c => `<div class="e2-cty${c.id === "tw" ? " me" : ""}">
    <div class="e2-flag">${E2_FLAG[c.id]}</div>${e2bi(c.en, c.zh)}
    ${e2R(stu, 1, `<div class="e2-volt">${c.v}V</div>`)}${e2R(stu, 2, `<div class="e2-out">${E2_OUTLET[c.out]}</div>`)}</div>`).join("")}</div>`;
}
/* p.45：大部分不行！但是……電源供應器輸入 100–240V */
function e2Adapter(stu) {
  return `<div class="e2-mostly"><div class="e2-two">
    <div class="e2-not"><p class="big">Mostly <b>NOT!</b></p><p class="zh">大部分不行！</p>${e2R(stu, 1, `<p class="e2-but">But…<small>但是……</small></p>`)}</div>
    ${e2R(stu, 1, `<div class="e2-adp"><h5>${E2_ICON.adapter}<span>電源供應器 <small>Power adapter</small></span></h5>
      <p>輸入 INPUT：${e2HL(stu, 2, "v", "100–240V")} AC 50/60Hz</p><p>輸出 OUTPUT：24V ⎓ 2A</p></div>`)}
  </div>${e2R(stu, 3, `<div class="e2-okrow">${[100, 110, 120, 220, 230].map(v => `<span>${v}V ✓</span>`).join("")}<em>${e2bi("It works in all 6 countries!", "六個國家都能用！")}</em></div>`)}</div>`;
}
/* p.50：電從哪裡來、送到哪裡去（第 1–3 步一格一格出現，第 4 步出現完整句子） */
function e2Travel(stu) {
  const nodes = [["🏭", "Power plant", "發電廠"], ["⚡", "Power lines", "電線"], ["🏠", "Our home", "我們家"]];
  const sen = "The electricity travels from the power plant to our home.";
  const seg = (i, inner) => stu ? `<div class="seg">${inner}</div>` : e2R(stu, i + 1, inner);
  return `<div class="e2-travel"><div class="ls-flow">${nodes.map(([ic, en, zh], i) => seg(i, `${i ? `<span class="arr">→</span>` : ""}<div class="node"><div class="ic">${ic}</div>${e2bi(en, zh)}</div>`)).join("")}</div>
    ${e2R(stu, 4, `<p class="e2-sent">The electricity travels <b>from</b> the power plant <b>to</b> our home.${e2Spk(sen)}<small>電從發電廠傳到我們家。</small></p>`)}</div>`;
}
/* p.47：一度電多少錢？（台電住宅用電、非時間電價） */
function e2Rates() {
  const rows = [["120 度以下", "1.68", "1.68"], ["121–330 度", "2.45", "2.16"], ["331–500 度", "3.70", "3.03"], ["501–700 度", "5.04", "4.14"], ["701–1,000 度", "6.24", "5.07"], ["1,001 度以上", "8.46", "6.63"]];
  return `<div class="e2-rate"><p class="e2-rate-sub"><b>Use more, pay more for each kWh.</b> 累進用電：用越多，每度越貴</p>
    <table class="ls-table"><thead><tr><th>每月用電<small>kWh per month</small></th><th>☀️ 夏月 Summer<small>6/1–9/30</small></th><th>非夏月 Other months<small>10/1–5/31</small></th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r[0]}</td><td class="s">${r[1]} 元／度</td><td class="n">${r[2]} 元／度</td></tr>`).join("")}</tbody></table>
    <p class="e2-rate-note">以住宅用電、非時間電價為例；台電 2024/04/01 起的電價</p></div>`;
}
/* p.53：四種能量配對（一步揭曉一張） */
const E2_FORMS = [
  { src: "img/energy/l2/mechanical-wrecking-ball.webp", what: { en: "A wrecking ball", zh: "拆房子的大鐵球" }, en: "Mechanical", zh: "機械能" },
  { src: "img/energy/l2/gravitational-falling-apple.webp", what: { en: "A falling apple", zh: "掉下來的蘋果" }, en: "Gravitational", zh: "重力能" },
  { src: "img/energy/l2/chemical-digestion.webp", what: { en: "Digesting food", zh: "消化食物" }, en: "Chemical", zh: "化學能" },
  { src: "img/energy/l2/electrical-light-bulb.webp", what: { en: "A light bulb", zh: "燈泡" }, en: "Electrical", zh: "電能" }
];
function e2Forms(stu) {
  const bank = [["Mechanical", "機械能"], ["Electrical", "電能"], ["Gravitational", "重力能"], ["Chemical", "化學能"]];
  return `<div class="e2-forms"><div class="e2-bank">${bank.map(([en, zh]) => `<button data-act="toolsay" data-text="${en} energy" title="播放英文">${en} Energy<small>${zh}</small><i>🔊</i></button>`).join("")}</div>
    <div class="e2-pics">${E2_FORMS.map((f, i) => `<figure class="e2-pic"><img src="${f.src}" alt="${f.what.zh}"><figcaption class="what">${e2bi(f.what.en, f.what.zh)}</figcaption>
      ${stu ? "" : `<div class="slot">?${e2R(stu, i + 1, `<div class="e2-chip c${i}">${e2bi(f.en + " Energy", f.zh)}</div>`)}</div>`}</figure>`).join("")}</div></div>`;
}
/* 家電能量挑戰的活動說明（p.54–55），給 household 工具的 rulesHTML */
const E2_HOUSE_RULES = `<div class="e2-rules"><h4>Household Energy Challenge<small>家電能量挑戰</small></h4><ol>
  <li><b>Practice Time: 5 min</b><span>練習時間 5 分鐘。You still have… 看投影上的倒數。</span></li>
  <li><b>Each group sends one representative to present.</b><span>各組派一位代表（representative）上台念句子。</span></li></ol>
  <p class="e2-pattern">A <u>hair dryer</u> converts <span class="hh-in">electricity</span> into <span class="hh-out">heat and motion</span>.<small>吹風機把電力轉換成熱與動能。</small></p></div>`;

Object.assign(LESSONS, {
  802: {
    period: 2, title: "第 2 節｜Where Energy Goes? 能源去哪了", chip: "Spin to Win・第 2 節｜Where Energy Goes?", book: EN_BOOK,
    agenda: ["Appliance labels 電器標籤", "Which costs more? 電費猜猜看", "Where does electricity come from?", "Household Energy 家電能量轉換"],
    usesAI: false, slots: [],
    pages: [
      { id: "e2-0", type: "login", time: "上課前", title: "Spin to Win: Where Energy Goes?", sub: "八年級生活科技・雙語｜第 2 節 能源去哪了" },

      { id: "e2-warm", type: "lesson", time: "0–2 分", title: "Warm-up 暖身", cards: [
        { kind: "cover", num: "02", en: "Where Energy Goes?", zh: "能源去哪了" },
        { kind: "big", icon: "📱", en: "Besides your phone, what appliances did you use last night?", zh: "除了手機，你昨晚用了哪些電器用品？",
          say: [{ en: "Besides your phone, what appliances did you use last night?", zh: "除了手機，你昨晚用了哪些電器用品？" }, { en: "I used a rice cooker last night.", zh: "我昨晚用了電鍋。" }],
          note: "請 2–3 位學生用英文回答：I used a ___ last night. 說不出單字的話，翻到下一張的電器單字。" },
        { kind: "html", head: { en: "Appliances at Home", zh: "家裡的電器用品" }, html: e2Apps(), student: e2Apps(),
          note: "帶全班念一次電器單字，再請剛才沒回答的同學用句型說一次。" }
      ] },

      { id: "e2-label", type: "lesson", time: "2–8 分", title: "Appliance Labels 電器標籤", cards: [
        { kind: "html", head: { en: "What do you see from these labels?", zh: "你從這些標籤看到什麼？" }, html: e2Labels(false), reveal: 2, student: e2Labels(true),
          note: "先問 What do you see? 讓學生說出看到的數字。按一下框出電壓 V（綠框），再按一下框出功率 W（紅框）。上一節的作業就是查家裡電器的這兩個數字。" },
        { kind: "html", head: { en: "Do we use only 110V in Taiwan?", zh: "台灣只用 110V 嗎？" }, html: e2Only110(false), reveal: 2, student: e2Only110(true),
          say: [{ en: "Do we use only 110V in Taiwan?", zh: "台灣只用 110V 嗎？" }],
          note: "先讓學生猜，再揭曉：台灣有 110V，也有 220V。第二步問插座長得一樣嗎？形狀不同，就不會把電器插錯。可以問學生家裡哪個電器插的是 220V 的插座。" },
        { kind: "html", head: { en: "Can we use foreign appliances?", zh: "我們可以用國外的電器嗎？" }, html: e2Kettle(false), reveal: 1, student: e2Kettle(true),
          say: [{ en: "Can we use foreign appliances?", zh: "我們可以用國外的電器嗎？" }],
          note: "這是國外的熱水壺標籤。先問 Can we use it in Taiwan? 再揭曉：第一步要先看電壓（220–240V）。" },
        { kind: "html", head: { en: "Voltage Around the World", zh: "各國的電壓" }, html: e2World(false), reveal: 2, student: e2World(true),
          note: "先只出國旗，讓學生猜各國的電壓；按一下出現電壓，再按一下出現插座的樣子，請學生比較和台灣哪裡不一樣。" },
        { kind: "html", head: { en: "So… can we use them?", zh: "所以……國外的電器可以用嗎？" }, html: e2Adapter(false), reveal: 3, student: e2Adapter(true),
          say: [{ en: "Mostly not!", zh: "大部分不行！" }],
          note: "大部分國外電器不能直接用。按「But…」出現電源供應器的標籤，再按一下框出輸入電壓 100–240V；最後一步：所以上一張的 6 個國家都能用。" },
        { kind: "big", icon: "💰", en: "How much money do we need to pay for the electricity?", zh: "我們要付多少電費？",
          say: [{ en: "How much money do we need to pay for the electricity?", zh: "我們要付多少電費？" }],
          note: "先讓學生猜一個月的電費，再看下一張的電價表。" },
        { kind: "html", head: { en: "How Much Is 1 kWh?", zh: "一度電多少錢？" }, html: e2Rates(), student: e2Rates(),
          note: "電費是累進的：用越多，每一度越貴。下一頁「電費猜猜看」為了好算，固定用每度 2 元。" }
      ] },

      { id: "e2-bill", type: "elecbill", time: "8–18 分", title: "Which Costs More? 電費猜猜看", sub: `先猜哪個比較貴，再算自己家的電器。1 度 = 1000 W × 1 小時，每度 ${BILL_RATE} 元。`,
        rate: BILL_RATE, pairs: BILL_PAIRS },

      { id: "e2-source", type: "lesson", time: "18–26 分", title: "Where Does Electricity Come From?", cards: [
        { kind: "big", head: { en: "We use a lot of energy…", zh: "我們用了很多能源……" }, icon: "🔌", en: "But… where does it come from?", zh: "但是……它是從哪裡來的？",
          say: [{ en: "Where does it come from?", zh: "它是從哪裡來的？" }],
          note: "先讓學生猜電從哪裡來，再看影片。" },
        { kind: "youtube", head: { en: "How Electricity is Made", zh: "電是怎麼來的" }, yt: E2_MADE, noembed: true, label: "How Electricity is Made（Idaho Power）",
          ask: [{ en: "In one sentence, what is this video about?", zh: "用一句話說：這支影片在講什麼？" }, { en: "The electricity travels FROM? and TO?", zh: "電從哪裡來？送到哪裡去？" }],
          note: "上傳者不允許嵌入：點投影上的縮圖（或下面的連結）在 YouTube 開啟，看完切回這個分頁。播放前先念右邊兩個問題，請學生邊看邊想。" },
        { kind: "html", head: { en: "The electricity travels FROM? and TO?", zh: "電從哪裡來？送到哪裡去？" }, html: e2Travel(false), reveal: 4, student: e2Travel(true),
          note: "請學生用句型回答：The electricity travels from ___ to ___. 再一格一格揭曉，最後出現完整句子，全班跟著念。" },
        { kind: "big", icon: "🤔", en: "Besides electricity, do we use other energy?", zh: "除了電，我們還會用到其他能量嗎？",
          say: [{ en: "Besides electricity, do we use other energy?", zh: "除了電，我們還會用到其他能量嗎？" }],
          note: "先讓學生自由回答，再看 Dr. Binocs 的影片。" },
        { kind: "youtube", head: { en: "Other Kinds of Energy", zh: "其他種類的能量" }, yt: E2_BINOCS, start: 129, end: 208, cc: true, label: "Dr. Binocs（2:09–3:28）",
          ask: [{ en: "What kinds of energy do you see?", zh: "你看到哪些能量？" }],
          note: "只播 2:09–3:28。請學生記下聽到的能量名稱，下一張要配對。" },
        { kind: "html", head: { en: "Match! Which energy is it?", zh: "配對：這是哪一種能量？" }, html: e2Forms(false), reveal: 4, student: e2Forms(true),
          note: "上面四個詞可以點來聽。先請學生把四個詞配給四張圖（舉手或用手比），再一張一張揭曉。答案：大鐵球＝機械能、掉落的蘋果＝重力能、消化食物＝化學能、燈泡＝電能。" }
      ] },

      { id: "e2-house", type: "household", time: "26–40 分", title: "Household Energy 家電能量轉換", sub: "選輸入、選輸出，組成句子，再聽、跟讀、錄音。完成後各組派代表上台念。",
        inputs: HOUSE_INPUTS, items: HOUSE_ITEMS, rulesHTML: E2_HOUSE_RULES },

      { id: "e2-end", type: "lesson", time: "40–45 分", title: "Wrap-up", cards: [
        { kind: "points", head: { en: "What did we learn today?", zh: "今天學到什麼" }, reveal: true, items: [
          { icon: "🏷️", en: "Can we use foreign appliances? First, check the voltage (V).", zh: "我們可以用國外的電器嗎？先看標籤上的電壓（V）。" },
          { icon: "🏭", en: "The electricity travels from the power plant to our home.", zh: "電從發電廠傳到我們家。" },
          { icon: "🔄", en: "A hair dryer converts electricity into heat and motion.", zh: "吹風機把電力轉換成熱與動能。" }
        ], note: "教案的三個句型，一條一條揭曉，請全班跟著念。" },
        { kind: "end", en: "That's All for Today.", zh: "今天就到這裡，下課！" }
      ] }
    ]
  }
});

/* 第 2 節圖解的樣式：基本尺寸用 em（學生平板），投影上由 .ls-html 換成 --u 的大小 */
if (typeof document !== "undefined" && document.head && document.createElement) {
  const st = document.createElement("style");
  st.textContent = `
.e2-ic { width: 1em; height: 1em; display: inline-block; vertical-align: middle; flex: none; }
.e2-hl { position: relative; display: inline-block; white-space: nowrap; margin: 0 .3em; }
.e2-hl > i { position: absolute; inset: -.14em -.3em; border: .16em solid var(--ok); border-radius: .3em; pointer-events: none; }
.e2-hl.w > i { border-color: var(--red); }
/* 電器單字 */
.e2-appgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .8em; width: 100%; }
.e2-app { display: flex; align-items: center; gap: .6em; background: var(--white); border: 1px solid var(--line); border-radius: .8em; padding: .5em .8em; font: inherit; color: var(--ink); text-align: left; cursor: pointer; position: relative; }
.e2-app:hover { border-color: var(--green-2); }
.e2-app .e2-ic { font-size: 2.6em; }
.e2-app .spk { position: absolute; right: .5em; bottom: .35em; font-size: max(.7em, 13px, var(--f18, 0px)); opacity: .55; }
.ls-html .e2-appgrid { font-size: max(calc(2.3 * var(--u)), var(--f18, 0px)); }
@media (max-aspect-ratio: 3/2) {
  .ls-html .e2-appgrid .e2-app { flex-direction: column; justify-content: center; gap: .2em; padding: .5em .3em 1.2em; text-align: center; }
  .ls-html .e2-appgrid .e2-app .bi { align-items: center; }
}
/* 電器標籤 */
.e2-lblwrap { display: grid; gap: .8em; width: 100%; }
.e2-labels { display: grid; grid-template-columns: repeat(auto-fit, minmax(16em, 1fr)); gap: 1.4em; align-items: start; }
.e2-lbl { margin: 0; }
.e2-lbl figcaption { display: flex; align-items: center; gap: .4em; color: var(--green); margin-bottom: .35em; }
.e2-lbl figcaption .e2-ic { font-size: 1.8em; }
.e2-lbl .plate { background: linear-gradient(160deg, #F7F8F9, #DCE1E4); border-radius: .5em; padding: .55em .75em; box-shadow: inset 0 0 0 .1em #B9C1C6, 0 .1em .4em rgba(0,0,0,.12); color: #1d1d1d; }
.e2-lbl table { border-collapse: collapse; width: 100%; }
.e2-lbl th, .e2-lbl td { border: .08em solid #333; padding: .1em .45em; text-align: left; font-weight: 500; white-space: nowrap; }
.e2-lbl th { width: 1%; }
.e2-lbl .ln { margin: 0; line-height: 1.6; white-space: nowrap; }
.e2-tags { display: flex; gap: 1.2em; justify-content: center; flex-wrap: wrap; min-height: 2.2em; }
.e2-tag { display: inline-flex; align-items: center; gap: .45em; border-radius: 999px; padding: .2em 1em .2em .25em; font-weight: 700; background: var(--ok-soft); color: var(--ok); }
.e2-tag b { background: var(--ok); color: #fff; border-radius: 50%; width: 1.7em; height: 1.7em; display: grid; place-items: center; }
.e2-tag.w { background: var(--red-soft); color: var(--red); }
.e2-tag.w b { background: var(--red); }
.e2-tag small { font-weight: 500; color: var(--muted); }
.e2-tag .ls-spk { margin-left: .2em; }
.ls-html .e2-lblwrap { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); }
@media (max-aspect-ratio: 3/2) {
  .ls-html .e2-labels { grid-template-columns: auto auto; justify-content: center; gap: .6em; }
  .ls-html .e2-lbl .plate { padding: .5em .4em; }
  .ls-html .e2-lbl th, .ls-html .e2-lbl td { padding: .1em .25em; }
}
/* 台灣只用 110V 嗎 */
.e2-only { display: grid; gap: .4em; justify-items: center; width: 100%; }
.e2-apps { display: flex; gap: .45em; justify-content: center; flex-wrap: wrap; font-size: 2.4em; }
.e2-ans { font-size: 1.4em; font-weight: 700; color: var(--green); text-align: center; }
.e2-ans b { color: var(--red); }
.e2-ans small { display: block; font-size: max(.62em, var(--f18, 0px)); color: var(--muted); font-weight: 500; }
.e2-outlets { display: flex; gap: 2em; justify-content: center; }
.e2-outlets figure { margin: 0; text-align: center; }
.e2-outlets svg { width: 4.6em; height: 4.6em; display: block; margin: 0 auto .15em; }
.e2-outlets figcaption { font-family: var(--mono); font-weight: 700; font-size: max(1.1em, var(--f18, 0px)); }
.e2-cap { margin: 0; background: var(--gold-soft); border-radius: .6em; padding: .35em 1em; text-align: center; }
.e2-cap .bi { align-items: center; }
.ls-html .e2-only { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); }
/* 國外電器：水壺標籤、電源供應器 */
.e2-two { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 1.6em; align-items: center; width: 100%; }
.e2-plate { background: #fff; border: .14em solid #4BA3C3; border-radius: .4em; padding: .8em 1em; display: grid; grid-template-columns: auto 1fr auto; gap: 1em; align-items: center; color: #111; box-shadow: 0 .15em .6em rgba(0,0,0,.1); }
.e2-two.k { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
.e2-plate .ic { font-size: 3em; display: flex; }
.e2-plate .tx { display: grid; gap: .15em; font-family: Arial, Helvetica, sans-serif; font-weight: 700; white-space: nowrap; }
.e2-plate .nm { font-size: 1.2em; font-weight: 800; letter-spacing: .02em; }
.e2-plate small { font-weight: 500; color: #444; font-size: max(.85em, var(--f18, 0px)); }
.e2-plate .ce { font-family: Georgia, serif; font-size: 2em; letter-spacing: -.05em; }
.e2-check { text-align: center; color: var(--muted); font-size: 1.2em; }
.e2-check p { margin: 0; }
.e2-check .big { font-size: 2.2em; color: var(--red); font-weight: 800; line-height: 1.2; }
.e2-check .zh { font-size: .85em; margin-top: .3em; }
.ls-html .e2-two { font-size: calc(2.6 * var(--u)); }
.e2-mostly { width: 100%; display: grid; gap: .6em; }
.e2-not { text-align: center; }
.e2-not p { margin: 0; }
.e2-not .big { font-size: 2.4em; font-weight: 800; color: var(--ink); line-height: 1.45; }
.e2-not .big b { color: var(--red); }
.e2-not .zh { color: var(--muted); }
.e2-but { font-size: 2em; font-weight: 800; color: var(--green); margin-top: .4em !important; }
.e2-but small { font-size: max(.45em, var(--f18, 0px)); color: var(--muted); font-weight: 500; margin-left: .5em; }
.e2-adp { background: linear-gradient(160deg, #FAFAFA, #E3E6E8); border-radius: .6em; padding: .7em 1em; box-shadow: inset 0 0 0 .1em #BCC3C7; color: #111; }
.e2-adp h5 { margin: 0 0 .3em; font-size: 1.15em; display: flex; align-items: center; gap: .4em; }
.e2-adp h5 .e2-ic { font-size: 1.8em; }
.e2-adp h5 small { color: var(--muted); font-weight: 500; font-size: max(.85em, var(--f18, 0px)); }
.e2-adp p { margin: .2em 0; white-space: nowrap; }
.e2-okrow { display: flex; flex-wrap: wrap; gap: .5em; justify-content: center; align-items: center; }
.e2-okrow > span { background: var(--ok-soft); color: var(--ok); border-radius: 999px; padding: .15em .8em; font-family: var(--mono); font-weight: 700; }
.e2-okrow em { font-style: normal; margin-left: .4em; }
.ls-html .e2-mostly { font-size: max(calc(2.3 * var(--u)), var(--f18, 0px)); }
.ls-html .e2-mostly .e2-two { font-size: 1em; }
/* 各國電壓 */
.e2-world { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: .8em; width: 100%; }
.e2-cty { display: grid; justify-items: center; align-content: start; gap: .4em; text-align: center; padding: .7em .3em; border-radius: .8em; background: var(--card); }
.e2-cty.me { background: var(--gold-soft); box-shadow: 0 0 0 .15em var(--gold); }
.e2-cty .bi { align-items: center; }
.e2-flag { width: 78%; }
.e2-flag svg { display: block; width: 100%; height: auto; border-radius: .25em; box-shadow: 0 0 0 .06em #C9D2CC; }
.e2-volt { font-family: var(--mono); font-weight: 800; font-size: 1.8em; color: var(--green); line-height: 1.1; }
.e2-out svg { width: 3.6em; height: 3.6em; display: block; }
.e2-cty > .bi { font-size: 1.15em; }
.ls-html .e2-world { font-size: max(calc(1.9 * var(--u)), var(--f18, 0px)); }
/* 電從哪裡來 */
.e2-travel { display: grid; gap: 1.6em; justify-items: center; width: 100%; }
.e2-travel .ls-flow > div { display: flex; align-items: center; gap: calc(1.2 * var(--u)); }
.e2-sent { margin: 0; text-align: center; font-size: 1.25em; font-weight: 700; color: var(--green); background: var(--gold-soft); border-radius: .6em; padding: .4em 1em; }
.e2-sent b { color: var(--red); }
.e2-sent small { display: block; font-size: max(.7em, var(--f18, 0px)); color: var(--muted); font-weight: 500; }
.ls-html .e2-travel { font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); }
.ls-s .e2-travel .ls-flow { font-size: .9rem; }
.ls-s .e2-travel .ls-flow .node { font-size: .9rem; min-width: 0; padding: 6px 10px; }
.ls-s .e2-travel .ls-flow .node .ic { font-size: 1.6rem; }
.ls-s .e2-travel .ls-flow .arr { font-size: 1.4rem; }
/* 電價表 */
.e2-rate { width: 100%; display: grid; gap: .25em; }
.e2-rate-sub { margin: 0; text-align: center; }
.e2-rate-sub b { color: var(--red); margin-right: .4em; }
.e2-rate .ls-table { font-size: 1em; }
.e2-rate .ls-table th, .e2-rate .ls-table td { padding: .18em .7em; line-height: 1.3; }
.e2-rate th small { display: block; font-weight: 500; opacity: .85; font-size: max(.75em, 13px, var(--f18, 0px)); }
.e2-rate td { font-family: var(--mono); }
.e2-rate td:first-child { font-family: inherit; }
.e2-rate td.s { color: var(--red); font-weight: 700; }
.e2-rate td.n { color: var(--blue); font-weight: 700; }
.e2-rate-note { margin: 0; color: var(--muted); font-size: max(.72em, 13px, var(--f18, 0px)); text-align: right; }
.ls-html .e2-rate { font-size: max(calc(1.75 * var(--u)), var(--f18, 0px)); }
/* 四種能量配對 */
.e2-forms { width: 100%; display: grid; gap: .4em; }
.e2-bank { display: flex; gap: .6em; justify-content: center; flex-wrap: wrap; }
.e2-bank button { font: inherit; font-size: max(.9em, var(--f18, 0px)); border: .12em dashed var(--green-2); border-radius: 999px; padding: .15em .8em; font-weight: 700; color: var(--green); background: var(--white); cursor: pointer; white-space: nowrap; }
.e2-bank button i { font-style: normal; font-size: max(.75em, 13px, var(--f18, 0px)); margin-left: .4em; opacity: .7; }
.e2-bank small { font-weight: 500; color: var(--muted); margin-left: .35em; font-size: max(.85em, 13px, var(--f18, 0px)); }
.e2-pics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .9em; }
.e2-pic { margin: 0; display: grid; gap: .35em; text-align: center; justify-items: center; }
.e2-pic img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: .6em; display: block; }
.e2-pic .what { font-size: max(.85em, var(--f18, 0px)); line-height: 1.2; }
.e2-pic .what .bi { align-items: center; }
.e2-pic .slot { position: relative; width: 100%; min-height: 2.8em; border: .12em dashed var(--line); border-radius: .6em; display: grid; place-items: center; color: var(--muted); font-weight: 800; font-size: max(1em, var(--f18, 0px)); }
.e2-pic .slot > .ls-r { position: absolute; inset: -.12em; }
.e2-chip { height: 100%; border-radius: .6em; display: grid; place-items: center; color: #fff; line-height: 1.15; }
.e2-chip .bi .zh { color: rgba(255,255,255,.88); }
.e2-chip.c0 { background: #7A5634; } .e2-chip.c1 { background: var(--ok); } .e2-chip.c2 { background: var(--red); } .e2-chip.c3 { background: #B98309; }
.ls-html .e2-forms { font-size: max(calc(1.7 * var(--u)), var(--f18, 0px)); }
.ls-html .e2-pic img { width: auto; height: calc(16 * var(--u)); max-width: 100%; }
/* 家電能量挑戰的活動說明 */
.e2-rules h4 { margin: 0 0 .5em; color: var(--green); font-size: 1.25em; }
.e2-rules h4 small { color: var(--muted); font-weight: 500; font-size: max(.7em, var(--f18, 0px)); margin-left: .5em; }
.e2-rules ol { margin: 0; padding-left: 1.4em; display: grid; gap: .6em; }
.e2-rules li::marker { color: var(--red); font-weight: 800; }
.e2-rules li b { display: block; }
.e2-rules li span { color: var(--muted); font-size: max(.9em, var(--f18, 0px)); }
.e2-pattern { margin: .8em 0 0; background: var(--card); border-radius: .6em; padding: .5em .8em; font-weight: 700; }
.e2-pattern small { display: block; font-weight: 500; color: var(--muted); font-size: max(.8em, 13px, var(--f18, 0px)); }
/* 學生平板 */
.ls-s .e2-appgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ls-s .e2-world { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ls-s .e2-two { grid-template-columns: 1fr; }
.ls-s .e2-pics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ls-s .e2-lbl .plate { overflow-x: auto; }
.ls-s .e2-rate { font-size: .9rem; }
.ls-s .e2-lblwrap .ls-spk, .ls-s .e2-check .ls-spk, .ls-s .e2-travel .ls-spk { font-size: 1rem; width: 2.2rem; height: 2.2rem; }
.ls-s .e2-travel .ls-flow > div { gap: 6px; }`;
  document.head.appendChild(st);
}
