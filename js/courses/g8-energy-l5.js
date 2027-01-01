/* ↓ 圖片寬高：node tools/build-img-sizes.cjs 依資料夾裡的檔案產生，請勿手改 */
registerImgSizes({"img/energy/l5/blade-length.webp":[870,1050],"img/energy/l5/fan-step1-stick.webp":[1050,1400],"img/energy/l5/fan-step2-hub.webp":[1050,1400],"img/energy/l5/knife-big.webp":[1400,990],"img/energy/l5/knife-small.webp":[1400,990]});
/* ↑ 圖片寬高 */
/* Spin to Win 第 5 節（課程 805）Fan Blades Design。共用資料（FAN_FACTORS…）在 g8-energy.js，這個檔要在它後面載入。
   講解頁是 type: "lesson"（js/tools/lesson.js），內容依簡報 p.104–115 與教案重寫：
   四個設計原理（p.108–111）畫成 SVG 對照圖，先問再揭曉；美工刀安全、葉片製作、扇葉組裝用老師的照片（img/energy/l5/）。 */
const E5_FAN_VIDEO = "JgL8PGFC0Dk";   // 逆風前行車－風扇製作（8:22）
const E5_IMG = "img/energy/l5/";

/* ---------- 講解卡用的小積木（html 卡裡的雙語字、🔊、扇葉圖） ---------- */
const e5q = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const e5bi = (en, zh) => `<span class="bi"><span class="en">${en}</span>${zh ? `<span class="zh">${zh}</span>` : ""}</span>`;
const e5spk = en => `<button class="ls-spk" data-act="toolsay" data-text="${e5q(en)}" aria-label="播放：${e5q(en)}" title="播放英文">🔊</button>`;
/* 扇葉正面圖：n 片葉片，blade 是一片朝上的葉片路徑；spin（秒／圈）＝揭曉後轉動的速度 */
const E5_BLADE = {
  wide: "M-7,-13 C-54,-38 -50,-96 0,-102 C50,-96 54,-38 7,-13 Z",
  mid: "M-5,-13 C-30,-40 -26,-96 0,-102 C26,-96 30,-40 5,-13 Z",
  thin: "M-4,-13 C-21,-40 -17,-96 0,-102 C17,-96 21,-40 4,-13 Z",
  narrow: "M-3,-13 C-12,-40 -9,-96 0,-102 C9,-96 12,-40 3,-13 Z",
  short: "M-5,-13 C-27,-28 -23,-58 0,-62 C23,-58 27,-28 5,-13 Z"
};
function e5Rotor(n, blade, spin) {
  let g = "";
  for (let i = 0; i < n; i++) g += `<path d="${E5_BLADE[blade]}" transform="rotate(${(360 / n * i).toFixed(1)})"/>`;
  return `<svg class="e5-rotor" viewBox="-110 -110 220 220" aria-hidden="true"><circle r="107" class="bg"/><g class="e5-rot" style="--spd:${spin || 0}s">${g}</g><circle r="15" class="hub"/></svg>`;
}
/* 往下的箭頭（風）：從 (x, y1) 到 (x, y2) */
const e5Down = (x, y1, y2) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2 - 12}" class="wind"/><path d="M${x - 9},${y2 - 14} L${x},${y2} L${x + 9},${y2 - 14}Z" class="windh"/>`;
/* 迎角側視圖：flat（葉面正對風，風被擋住）、steep（葉面和風平行，風從旁邊穿過） */
function e5Pitch(kind) {
  const blade = kind === "flat" ? `<rect x="40" y="118" width="160" height="18" rx="4" class="blade"/>` : `<rect x="111" y="58" width="18" height="150" rx="4" class="blade"/>`;
  const wind = kind === "flat" ? e5Down(90, 28, 116) + e5Down(150, 28, 116) + `<path d="M74,104 l-12,-10 M106,104 l12,-10 M134,104 l-12,-10 M166,104 l12,-10" class="splash"/>`
    : e5Down(78, 28, 214) + e5Down(162, 28, 214);
  return `<svg class="e5-pitch" viewBox="0 0 240 230" aria-hidden="true"><text x="120" y="18" class="wl">Wind 風</text>${wind}${blade}</svg>`;
}
/* 左右對照卡：先出問題和兩邊的圖，再依 data-r 揭曉兩邊的結果與結論 */
function e5Compare(o, student) {
  const eff = l => `<li>${l.dir ? `<b class="ar">${l.dir === "up" ? "▲" : l.dir === "down" ? "▼" : "→"}</b>` : ""}${e5bi(l.en, l.zh)}</li>`;
  const side = (s, cls) => `<div class="e5-side ${cls}"><h3>${e5bi(s.en, s.zh)}${s.sub ? `<small class="e5-sub">${s.sub}</small>` : ""}</h3><div class="e5-row">${s.pic}${student ? "" : `<div class="ls-r" data-r="${s.r}"><ul class="e5-eff">${s.lines.map(eff).join("")}</ul></div>`}</div></div>`;
  return `<div class="e5-cmp">
    <p class="e5-q">❓ ${e5bi(o.q.en, o.q.zh)}${o.legend ? `<span class="e5-leg">${o.legend}</span>` : ""}</p>
    <div class="e5-cols">${side(o.left, "a")}<div class="e5-vs">vs.</div>${side(o.right, "b")}</div>
    ${o.foot && !student ? `<div class="ls-r" data-r="${o.foot.r}"><div class="e5-foot"><p>${e5bi(o.foot.en, o.foot.zh)}${e5spk(o.foot.en)}</p></div></div>` : ""}
    ${student ? `<p class="e5-look">👀 看投影，老師會揭曉答案。</p>` : ""}
  </div>`;
}
const E5_SHAPE = { q: { en: "Wide or narrow: which one spins faster?", zh: "寬葉片還是窄葉片轉得比較快？" }, legend: "Push = 推力・RPM = 轉速",
  left: { en: "Wide", zh: "寬", r: 1, pic: e5Rotor(3, "wide", 2.6), lines: [{ dir: "up", en: "more push", zh: "推力大" }, { dir: "down", en: "less RPM", zh: "轉速慢" }] },
  right: { en: "Narrow", zh: "窄", r: 2, pic: e5Rotor(3, "narrow", 0.8), lines: [{ dir: "down", en: "less push", zh: "推力小" }, { dir: "up", en: "more RPM", zh: "轉速快" }] } };
const E5_NUMBER = { q: { en: "More blades = faster?", zh: "葉片越多，轉得越快嗎？" },
  left: { en: "More blades", zh: "多葉片", r: 1, pic: e5Rotor(8, "thin", 2.8), lines: [{ dir: "up", en: "wind area", zh: "受風面積" }, { dir: "up", en: "weight & drag", zh: "重量與阻力" }, { dir: "res", en: "slower RPM", zh: "轉速慢" }] },
  right: { en: "Fewer blades", zh: "少葉片", r: 2, pic: e5Rotor(2, "thin", 0.8), lines: [{ dir: "down", en: "wind area", zh: "受風面積" }, { dir: "down", en: "weight & drag", zh: "重量與阻力" }, { dir: "res", en: "faster RPM", zh: "轉速快" }] } };
const E5_PITCH = { q: { en: "What happens to the wind?", zh: "風吹到葉片會怎麼樣？" },
  left: { en: "Too flat", zh: "太平", r: 1, pic: e5Pitch("flat"), sub: "風和葉面 90°", lines: [{ en: "The wind is blocked.", zh: "風被擋住了" }] },
  right: { en: "Too steep", zh: "太陡", r: 2, pic: e5Pitch("steep"), sub: "風和葉面 180°（平行）", lines: [{ en: "The wind passes by.", zh: "風直接穿過去" }] },
  foot: { r: 3, en: "Too flat or too steep: the fan will not spin well.", zh: "太平或太陡，扇葉都轉不好；要找中間剛好的角度。" } };
const E5_LENGTH = { q: { en: "Long or short: which one starts faster?", zh: "長葉片還是短葉片比較快開始轉？" },
  left: { en: "Long", zh: "長葉", r: 1, pic: e5Rotor(4, "mid"), lines: [{ dir: "up", en: "more push", zh: "推力大" }, { dir: "res", en: "slower start", zh: "啟動慢" }] },
  right: { en: "Short", zh: "短葉", r: 2, pic: e5Rotor(4, "short"), lines: [{ dir: "down", en: "less push", zh: "推力小" }, { dir: "res", en: "faster start", zh: "啟動快" }] },
  foot: { r: 3, en: "Remember: each blade must be shorter than 6 cm.", zh: "記得：每片葉片長度都要小於 6 公分。" } };

/* 葉片製作（簡報 p.113 左半）：10 cm × 10 cm 的材料怎麼分、怎麼畫。揭曉 1–5 = Step 2–6 */
const E5_STEPS = [
  { en: "Decide the number of blades.", zh: "決定葉片數量" },
  { en: "Divide the material.", zh: "等分材料" },
  { en: "Draw one blade shape.", zh: "畫出一片葉片" },
  { en: "Cut out the blade.", zh: "切下這片葉片" },
  { en: "Trace it to make more.", zh: "用這片葉子描出其他葉片" },
  { en: "Cut out the rest of the blades.", zh: "切下剩餘的葉片" }
];
function e5Sheet(all) {
  const R = k => all ? "" : ` class="ls-r" data-r="${k}"`;
  const leaf = (y, cls) => `<path d="M95,${y} Q205,${y - 80} 315,${y} Q205,${y + 80} 95,${y} Z" class="${cls}"/>`;
  return `<svg class="e5-sheet" viewBox="0 0 610 470" aria-hidden="true">
    <line x1="70" y1="28" x2="470" y2="28" class="dim"/><path d="M70,28 l12,-7 v14Z M470,28 l-12,-7 v14Z" class="dimh"/><text x="270" y="20" class="dt">10 cm</text>
    <line x1="40" y1="50" x2="40" y2="450" class="dim"/><path d="M40,50 l-7,12 h14Z M40,450 l-7,-12 h14Z" class="dimh"/><text x="0" y="0" class="dt" transform="translate(28 250) rotate(-90)">10 cm</text>
    <rect x="70" y="50" width="400" height="400" class="mat"/>
    <g${R(1)}><path d="M70,150 H470 M70,250 H470 M70,350 H470" class="cut"/><text x="540" y="240" class="big">÷ 4</text><text x="540" y="276" class="eg">例：4 片</text></g>
    <g${R(2)}>${leaf(100, "draw")}</g>
    <g${R(3)}>${leaf(100, "done")}</g>
    <g${R(4)}>${leaf(200, "trace")}${leaf(300, "trace")}${leaf(400, "trace")}</g>
    <g${R(5)}>${leaf(200, "done")}${leaf(300, "done")}${leaf(400, "done")}</g>
    <g${R(2)}><line x1="103" y1="100" x2="307" y2="100" class="len"/><path d="M95,100 l14,-8 v16Z M315,100 l-14,-8 v16Z" class="lenh"/><text x="330" y="112" class="lt">&lt; 6 cm</text></g>
  </svg>`;
}
function e5Making(all) {
  return `<div class="e5-make"><div class="e5-make-pic">${e5Sheet(all)}</div><ol class="e5-steps">${E5_STEPS.map((s, i) => {
    const li = `${e5bi(s.en, s.zh)}${e5spk(s.en)}`;
    return i && !all ? `<li class="ls-r" data-r="${i}">${li}</li>` : `<li>${li}</li>`;
  }).join("")}</ol></div>`;
}

/* 美工刀安全（簡報 p.112）：兩張圖依序揭曉 */
const E5_KNIFE = [
  { src: E5_IMG + "knife-big.webp", en: "Big things: index finger on top, small angle.", zh: "切大東西：食指抵住、傾斜小角度" },
  { src: E5_IMG + "knife-small.webp", en: "Small things: hold it like a pen, small angle.", zh: "切小東西：拿筆姿勢、傾斜小角度" }
];
function e5Safety(all) {
  const fig = (k, i) => { const f = `<figure class="e5-kf"><img src="${k.src}"${all ? imgSize(k.src) + ' loading="lazy" decoding="async"' : ""} alt="${k.zh}"><figcaption>${e5bi(k.en, k.zh)}${e5spk(k.en)}</figcaption></figure>`; return all ? f : `<div class="ls-r" data-r="${i + 1}">${f}</div>`; };
  return `<div class="e5-safe"><p class="e5-warn">⚠️ ${e5bi("Safety first: using a utility knife", "安全第一：美工刀的安全使用")}</p><div class="e5-kg">${E5_KNIFE.map(fig).join("")}</div></div>`;
}

Object.assign(LESSONS, {
  805: {
    period: 5, title: "第 5 節｜Fan Blades Design 扇葉設計", chip: "Spin to Win・第 5 節｜Fan Blades Design", book: EN_BOOK,
    agenda: ["How to harvest the wind? 怎麼有效採集風", "4 key factors 四個設計因素", "Fan Designer 扇葉設計師", "Blade making 製作扇葉"],
    usesAI: false, slots: ["e5-fan"],
    pages: [
      { id: "e5-0", type: "login", time: "上課前", title: "Spin to Win: Fan Blades Design", sub: "八年級生活科技・雙語｜第 5 節 扇葉設計" },

      { id: "e5-warm", type: "lesson", time: "0–2 分", title: "Harvest the Wind 採集風力", cards: [
        { kind: "cover", num: "05", en: "Fan Blades Design", zh: "扇葉設計" },
        { kind: "big", head: { en: "Fan Blades Design", zh: "扇葉設計" }, icon: "🌬️",
          en: "How can we make our car harvest the wind efficiently?", zh: "怎麼讓我們的車更有效地採集風力？",
          say: [{ en: "How can we make our car harvest the wind efficiently?", zh: "怎麼讓我們的車更有效地採集風力？" }],
          note: "先讓學生自由猜：扇葉要大一點？多幾片？斜一點？harvest＝採集、收集。答案留到下一頁的四個設計原理。" }
      ] },

      { id: "e5-rules", type: "lesson", time: "2–7 分", title: "Design Principles 設計原理", cards: [
        { kind: "points", head: { en: "Key Factors", zh: "四個關鍵因素" }, reveal: true, items: [
          { icon: "1️⃣", en: "Shape", zh: "形狀" },
          { icon: "2️⃣", en: "Number", zh: "數量" },
          { icon: "3️⃣", en: "Pitch", zh: "迎角" },
          { icon: "4️⃣", en: "Length", zh: "長度" }
        ], note: "一個一個揭曉。接下來四張卡都是先問、再揭曉：讓學生先舉手猜，再按「揭曉下一段」。" },
        { kind: "html", head: { en: "① Shape: Wide vs. Narrow", zh: "形狀：寬 vs. 窄" }, html: e5Compare(E5_SHAPE), reveal: 2, student: e5Compare(E5_SHAPE, true),
          note: "先問 Which one spins faster? 再依序揭曉左右兩邊；揭曉後扇葉會照快慢轉起來。Push＝推力、RPM＝轉速。" },
        { kind: "html", head: { en: "② Number: More vs. Fewer", zh: "數量：多葉片 vs. 少葉片" }, html: e5Compare(E5_NUMBER), reveal: 2, student: e5Compare(E5_NUMBER, true),
          note: "很多學生以為葉片越多越快。多葉片受風面積大，但重量和阻力也大，所以轉速慢；少葉片相反。" },
        { kind: "html", head: { en: "③ Pitch: Too flat vs. Too steep", zh: "迎角：太平 vs. 太陡" }, html: e5Compare(E5_PITCH), reveal: 3, student: e5Compare(E5_PITCH, true),
          note: "簡報的 90°／180° 指「風和葉面」的夾角。下一頁 Fan Designer 的迎角是「葉面和旋轉面」的夾角：0° 太平、60° 太陡，15–30° 最好，可以提醒學生兩種說法方向相反。" },
        { kind: "html", head: { en: "④ Length: Long vs. Short", zh: "長度：長葉 vs. 短葉" }, html: e5Compare(E5_LENGTH), reveal: 3, student: e5Compare(E5_LENGTH, true),
          note: "長葉推力大但啟動慢；短葉啟動快但推力小。最後一段提醒：葉片長度要小於 6 公分（下一個活動做葉片時會用到）。" },
        { kind: "points", head: { en: "4 Key Factors: Remember!", zh: "四個設計原理整理" }, reveal: true, items: [
          { icon: "1️⃣", en: "Wide blades: more push, less RPM.", zh: "寬葉片：推力大、轉速慢。" },
          { icon: "2️⃣", en: "More blades: more wind area, but heavier and slower.", zh: "葉片多：受風面積大，但比較重、轉得慢。" },
          { icon: "3️⃣", en: "Too flat or too steep: the fan will not spin well.", zh: "迎角太平或太陡：扇葉都轉不好。" },
          { icon: "4️⃣", en: "Long blades: more push, slower start.", zh: "長葉片：推力大、啟動慢。" }
        ], note: "可以先念因素名稱讓學生說出規則，再揭曉。學生平板上每句都能點 🔊 聽。" },
        { kind: "big", head: { en: "Try it out!", zh: "動手試試看" }, icon: "🧪",
          en: "Design your fan on the Chromebook.", zh: "在 Chromebook 上設計你們這一組的扇葉。",
          note: "原簡報 p.107 用 QR code 連到協作平台的扇葉設計頁；網站版直接接下一頁「Fan Designer 扇葉設計師」：一次調一個因素，看扭力和轉速怎麼變。" }
      ] },

      { id: "e5-fan", type: "fandesign", time: "7–17 分", title: "Fan Designer 扇葉設計師", sub: "一次調一個因素，看扭力和轉速怎麼變，最後決定本組的設計並預測成績。",
        scope: "g", slot: "e5-fan", factors: FAN_FACTORS,
        say: { en: "Our fan has ___ blades. We made it with ___.", zh: "我們的扇葉有＿片，用＿做的。" } },

      { id: "e5-make", type: "lesson", time: "17–43 分", title: "Safety & Blade Making 安全與製作", cards: [
        // 紅色安全橫幅就是這張卡的標題（en 只給控制台的卡片列表顯示）
        { kind: "html", en: "⚠️ Safety: utility knife", html: e5Safety(), reveal: 2, student: e5Safety(true),
          say: [{ en: "Be careful when you operate the tools.", zh: "操作工具要小心。" }],
          note: "動刀前一定先講這張，最好拿美工刀實際示範兩種握法。圖片來源：黃信惠的瘋狂教室（圖上有標示）。" },
        { kind: "youtube", head: { en: "Fan Making", zh: "逆風前行車－風扇製作" }, yt: E5_FAN_VIDEO, label: "逆風前行車－風扇製作（全片 8:22）",
          ask: [{ en: "Watch carefully: how do they make the fan?", zh: "仔細看：扇葉是怎麼做出來的？" }],
          note: "這支影片沒有分段可以直接對應簡報，預設播全片（8:22）。可以邊播邊暫停，對照後面的製作步驟講解。" },
        { kind: "html", head: { en: "Blade Making", zh: "葉片製作" }, html: e5Making(), reveal: 5, student: e5Making(true),
          note: "Step 1 的葉片數量用剛才 Fan Designer 決定的。材料是 10 cm × 10 cm：幾片就等分成幾條（圖是 4 片的例子），每片長度要小於 6 cm。" },
        { kind: "photo", head: { en: "Blade length < 6 cm", zh: "葉片長度小於 6 公分" }, src: E5_IMG + "blade-length.webp",
          caption: { en: "One finished blade", zh: "做好的一片葉片" },
          steps: [{ en: "Each blade must be shorter than 6 cm.", zh: "每片葉片長度都要小於 6 公分。" }],
          note: "畫好第一片先量長度再切，其他葉片照它描，大小才會一樣。" },
        { kind: "photo", head: { en: "Fan Making: Step 1", zh: "扇葉組裝 第 1 步" }, src: E5_IMG + "fan-step1-stick.webp",
          steps: [{ en: "Mark the stick and cut it off.", zh: "畫記竹籤長度並剪下。" }, { en: "Glue the stick to the blade.", zh: "將竹籤黏貼到扇葉上。" }],
          say: [{ en: "Use hot glue carefully.", zh: "熱熔膠要小心使用。" }] },
        { kind: "photo", head: { en: "Fan Making: Step 2", zh: "扇葉組裝 第 2 步" }, src: E5_IMG + "fan-step2-hub.webp",
          steps: [{ en: "Adjust the pitch of the blade.", zh: "調整扇葉仰角。" }, { en: "Glue the blade to the round wooden slice.", zh: "將扇葉黏上圓形木片。" }, { en: "Don't glue the center hole!", zh: "＊注意不要黏到中心孔" }],
          say: [{ en: "Use hot glue carefully.", zh: "熱熔膠要小心使用。" }],
          note: "仰角就是剛才的 Pitch：太平、太陡都轉不好。中心孔要穿軸，黏到就裝不上去。" }
      ] },

      { id: "e5-end", type: "lesson", time: "43–45 分", title: "Wrap-up 總結", cards: [
        { kind: "points", head: { en: "Today's Progress", zh: "今天的進度" }, items: [
          { icon: "🌀", en: "Finish your fan blades.", zh: "完成扇葉。" },
          { icon: "🚗", en: "Put the fan on your car.", zh: "把扇葉裝到車上。" },
          { icon: "🧹", en: "Tidy it up.", zh: "收拾乾淨。" },
          { icon: "🏁", en: "Next lesson: Contest!", zh: "下節課：逆風車競賽！" }
        ], note: "教案：總結課程內容並交代須完成的進度。還沒做完的組，下節課一開始有 10 分鐘測試修正。" },
        { kind: "end", en: "That's All for Today.", zh: "今天就到這裡，下課！" }
      ] }
    ]
  }
});

/* 第 5 節講解卡的樣式（投影用 var(--u) 跟著畫面縮放；學生平板在 .ls-s 裡用 px） */
if (typeof document !== "undefined" && document.head && document.createElement) {
  const st = document.createElement("style");
  st.textContent = `
.e5-cmp { width: 100%; display: flex; flex-direction: column; gap: calc(.8 * var(--u)); }
.e5-q { margin: 0; font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); display: flex; align-items: center; gap: calc(1 * var(--u)); flex-wrap: wrap; }
.e5-q .bi { flex-direction: row; align-items: baseline; gap: calc(1 * var(--u)); }
.e5-leg { margin-left: auto; color: var(--red); font-size: max(.75em, 13px, var(--f18, 0px)); font-weight: 700; }
.e5-cols { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: calc(1.6 * var(--u)); align-items: stretch; }
.e5-side { border-radius: calc(1.6 * var(--u)); padding: calc(1.4 * var(--u)) calc(2 * var(--u)); display: flex; flex-direction: column; gap: calc(.8 * var(--u)); }
.e5-side.a { background: var(--ok-soft); } .e5-side.b { background: var(--gold-soft); }
.e5-side h3 { margin: 0; font-size: calc(3 * var(--u)); color: var(--green); }
.e5-side.b h3 { color: #8A5F0B; }
.e5-side h3 .bi { flex-direction: row; align-items: baseline; gap: calc(1 * var(--u)); }
.e5-row { display: flex; align-items: center; gap: calc(1.6 * var(--u)); }
.e5-row > svg { flex: none; width: calc(16 * var(--u)); height: calc(16 * var(--u)); }
.e5-row > svg.e5-pitch { width: calc(19 * var(--u)); height: calc(18 * var(--u)); }
.e5-side h3 { display: flex; align-items: baseline; gap: calc(1 * var(--u)); }
.e5-sub { margin-left: auto; color: var(--muted); font-size: max(calc(1.6 * var(--u)), var(--f18, 0px)); font-weight: 500; }
.e5-eff { list-style: none; margin: 0; padding: 0; display: grid; gap: calc(.8 * var(--u)); font-size: max(calc(2.3 * var(--u)), var(--f18, 0px)); }
.e5-eff li { display: flex; align-items: center; gap: calc(.8 * var(--u)); }
.e5-eff .ar { color: var(--red); width: 1.1em; text-align: center; }
.e5-vs { align-self: center; font-weight: 800; font-size: calc(2.8 * var(--u)); color: var(--red); }
.e5-foot { display: flex; align-items: center; justify-content: center; gap: calc(1.6 * var(--u)); background: var(--white); border: calc(.25 * var(--u)) solid var(--green-2); border-radius: calc(1.2 * var(--u)); padding: calc(.8 * var(--u)) calc(2 * var(--u)); font-size: max(calc(2.3 * var(--u)), var(--f18, 0px)); }
.e5-foot p { margin: 0; display: flex; align-items: center; }
.e5-rotor .bg { fill: rgba(255,255,255,.75); }
.e5-rotor path { fill: #fff; stroke: var(--green); stroke-width: 3; }
.e5-rotor .hub { fill: var(--gold); stroke: #8A5F0B; stroke-width: 2; }
.e5-rot { transform-box: view-box; transform-origin: 0 0; }
.e5-side:has(.ls-r.on) .e5-rot[style*="--spd"]:not([style*="--spd:0s"]) { animation: e5-spin var(--spd) linear infinite; }
@keyframes e5-spin { to { transform: rotate(360deg); } }
.e5-pitch .blade { fill: #fff; stroke: var(--green); stroke-width: 4; }
.e5-pitch .wind, .e5-pitch .splash { stroke: #2E9C6A; stroke-width: 5; fill: none; stroke-linecap: round; stroke-linejoin: round; }
.e5-pitch .splash { stroke-width: 4; }
.e5-pitch .windh { fill: #2E9C6A; }
.e5-pitch .wl { font-size: 17px; fill: #2E9C6A; text-anchor: middle; font-weight: 700; }
/* 葉片製作 */
.e5-make { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: calc(2.4 * var(--u)); align-items: center; }
.e5-make-pic svg { width: 100%; height: auto; max-height: calc(40 * var(--u)); display: block; }
.e5-steps { margin: 0; padding-left: calc(3.2 * var(--u)); display: grid; gap: calc(.7 * var(--u)); font-size: max(calc(2.1 * var(--u)), var(--f18, 0px)); }
.e5-steps li::marker { color: var(--red); font-weight: 800; }
.e5-steps li .bi { vertical-align: middle; }
.e5-sheet .mat { fill: #fff; stroke: #2C4A8C; stroke-width: 3; }
.e5-sheet .dim { stroke: #2C4A8C; stroke-width: 2; } .e5-sheet .dimh { fill: #2C4A8C; }
.e5-sheet .dt { font-size: 26px; font-weight: 700; text-anchor: middle; fill: var(--ink); }
.e5-sheet .cut { stroke: var(--red); stroke-width: 5; fill: none; }
.e5-sheet .big { font-size: 46px; font-weight: 800; fill: var(--red); text-anchor: middle; }
.e5-sheet .eg { font-size: 22px; fill: var(--muted); text-anchor: middle; }
.e5-sheet .draw { fill: none; stroke: var(--ink); stroke-width: 4; stroke-dasharray: 10 7; }
.e5-sheet .trace { fill: none; stroke: #C98A0B; stroke-width: 4; stroke-dasharray: 10 7; }
.e5-sheet .done { fill: #9CCBAE; stroke: var(--green); stroke-width: 3; }
.e5-sheet .len { stroke: var(--red); stroke-width: 4; } .e5-sheet .lenh { fill: var(--red); }
.e5-sheet .lt { font-size: 34px; font-weight: 800; fill: var(--red); }
/* 美工刀安全 */
.e5-safe { width: 100%; display: flex; flex-direction: column; gap: calc(1.4 * var(--u)); }
.e5-warn { margin: 0; background: var(--red); color: #fff; border-radius: calc(1.2 * var(--u)); padding: calc(.8 * var(--u)) calc(2 * var(--u)); font-size: calc(3 * var(--u)); display: flex; align-items: center; gap: calc(1 * var(--u)); }
.e5-warn .bi { flex-direction: row; align-items: baseline; gap: calc(1.2 * var(--u)); }
.e5-warn .bi .zh { color: #FFE3E0; }
.e5-kg { display: grid; grid-template-columns: 1fr 1fr; gap: calc(2 * var(--u)); }
.e5-kf { margin: 0; display: flex; flex-direction: column; gap: calc(.8 * var(--u)); background: var(--white); border: calc(.3 * var(--u)) solid var(--red); border-radius: calc(1.2 * var(--u)); padding: calc(1 * var(--u)); }
.e5-kf img { width: 100%; max-height: calc(25 * var(--u)); object-fit: contain; }
.e5-kf figcaption { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); display: flex; align-items: center; justify-content: space-between; gap: calc(.8 * var(--u)); }
/* 照片卡：版型預設的照片高度（60u）在 16:9 投影會超出畫面，第 5 節的直式照片限制在 33u */
.ls-photo img[src*="energy/l5/"] { max-height: calc(31.8 * var(--u)); }
/* 組裝第 2 步：「不要黏到中心孔」用紅字 */
.ls-photo:has(img[src*="fan-step2-hub"]) .ls-steps li:last-child { color: var(--red); background: var(--red-soft, #FDECEA); border-radius: calc(.8 * var(--u)); padding: calc(.4 * var(--u)) calc(.8 * var(--u)); }
.ls-photo:has(img[src*="fan-step2-hub"]) .ls-steps li:last-child .zh { color: var(--red); }
@media (prefers-reduced-motion: reduce) { .e5-rot { animation: none !important; } }
/* 學生平板 */
.ls-s .e5-cmp, .ls-s .e5-safe { gap: 10px; }
.ls-s .e5-q { font-size: 1.05rem; }
.ls-s .e5-cols { grid-template-columns: 1fr auto 1fr; gap: 8px; }
.ls-s .e5-side { padding: 10px; border-radius: 12px; }
.ls-s .e5-side h3 { font-size: 1.05rem; }
.ls-s .e5-row > svg { width: 100%; height: auto; max-width: 140px; margin: 0 auto; }
.ls-s .e5-sub { font-size: .82rem; }
.ls-s .e5-vs { font-size: 1rem; }
.ls-s .e5-look { margin: 0; color: var(--muted); font-size: .9rem; }
.ls-s .e5-make { grid-template-columns: 1fr; gap: 10px; }
.ls-s .e5-make-pic svg { max-height: 260px; }
.ls-s .e5-steps { font-size: 1rem; padding-left: 26px; gap: 6px; }
.ls-s .e5-warn { font-size: 1.05rem; border-radius: 12px; padding: 8px 12px; }
.ls-s .e5-kg { grid-template-columns: 1fr; gap: 10px; }
.ls-s .e5-kf { border-width: 2px; border-radius: 12px; padding: 8px; }
.ls-s .e5-kf img { max-height: none; height: auto; }
.ls-s .e5-kf figcaption { font-size: .95rem; }
.ls-s .ls-spk { width: 34px; height: 34px; font-size: 1rem; margin-left: 6px; }`;
  document.head.appendChild(st);
}
