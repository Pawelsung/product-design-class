/* 課程：Spin to Win: The Energy Challenge（八年級雙語・能源與齒輪・逆風車）
   依〈Spin to Win － The Energy Challenge〉簡報與〈114雙語教案〉。設計者：宋沛寰、何欣怡。
   - 講解頁（type: "lesson"）是網頁卡，每節寫在 g8-energy-l1.js～l6.js；照片放在 img/energy/l2～l5/。
   - 互動頁的工具寫在 js/tools/，題目資料都放在這個檔案，改內容只要改這裡。
   - 課程編號 801–806（第 1–6 節），period 是顯示用的節次。 */

const ENERGY_COURSE = {
  id: "g8-energy", publisher: "翰林", grade: 8, title: "Spin to Win: The Energy Challenge", unit: "能源與齒輪・逆風車", bilingual: true,
  lessons: [801, 802, 803, 804, 805, 806],
  /* 課室英語（教案）：老師控制台的「課室英語」抽屜 */
  classroomEnglish: {
    teacher: [
      ["Greeting", "Let's begin today's lesson.", "我們開始今天的課。"],
      ["Review", "Who can recall what we did?", "誰記得我們上次做了什麼？"],
      ["Review", "Let's review our last lesson.", "我們複習上一堂課。"],
      ["Instruction", "Today, we're going to learn about…", "今天我們要學……"],
      ["Instruction", "If you have any questions, you can raise your hand.", "有問題可以舉手。"],
      ["Instruction", "Let me explain what I want you to do next.", "我說明接下來要做什麼。"],
      ["Instruction", "Let's take a look at the video clip.", "我們來看這段影片。"],
      ["Instruction", "You can use the sentence pattern to express your ideas.", "可以用句型說出你的想法。"],
      ["Activity", "Be careful when you operate the tools.", "操作工具要小心。"],
      ["Activity", "Are you with me?", "大家有跟上嗎？"],
      ["Activity", "Use hot glue carefully.", "熱熔膠要小心使用。"],
      ["Activity", "Work in groups.", "分組進行。"],
      ["Activity", "You still have five minutes.", "還有五分鐘。"],
      ["Activity", "Time's up!", "時間到！"],
      ["Activity", "Eyes to the front.", "眼睛看前面。"],
      ["Activity", "Tidy it up.", "收拾乾淨。"],
      ["Feedback", "You did a good job! Well done!", "做得很好！"],
      ["Feedback", "Try again.", "再試一次。"],
      ["End", "That's all for today.", "今天就到這裡。"],
      ["End", "It's time to take a break.", "下課休息。"],
      ["End", "We've run out of time, so we'll continue next class.", "時間到了，下次繼續。"]
    ],
    student: [
      ["What should we do?", "我們要做什麼？"],
      ["Could you repeat it again?", "可以再說一次嗎？"],
      ["Could you explain more about that?", "可以多解釋一點嗎？"],
      ["Could you show us how to assemble the materials?", "可以示範怎麼組裝嗎？"]
    ]
  }
};
COURSES.push(ENERGY_COURSE);

const EN_BOOK = "自編雙語課程・能源與齒輪";
const EN_VIDEO = {
  binocs: { url: "https://www.youtube.com/watch?v=Q0LBegPWzrg", label: "影片：Dr. Binocs – Energy" },
  what: { url: "https://www.youtube.com/watch?v=aFpC1vAIgNc", label: "影片：What is Energy?" },
  made: { url: "https://www.youtube.com/watch?v=0PpO-2mEO_0", label: "影片：How Electricity is Made" },
  fan: { url: "https://reurl.cc/3M81mX", label: "影片：逆風前行車－風扇製作" }
};
const enRange = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/* ---------- 第 1 節：能源卡（主關 13 張＋挑戰關 3 張） ----------
   primary: 初級（true）／次級（false）；renewable: 再生（true）／非再生（false）；次級能源不判斷再生（null） */
const ENERGY_CARDS = [
  { id: "solar", en: "Solar energy", zh: "太陽能", icon: "☀️", primary: true, renewable: true, why: "直接來自太陽（初級），用之不竭（再生）。" },
  { id: "wind", en: "Wind energy", zh: "風力能", icon: "🌬️", primary: true, renewable: true, why: "來自大氣流動（初級），是再生能源。" },
  { id: "hydro", en: "Hydropower", zh: "水力能", icon: "💧", primary: true, renewable: true, why: "來自水的位能與動能（初級），可循環利用（再生）。" },
  { id: "biomass", en: "Biomass energy", zh: "生質能", icon: "🌽", primary: true, renewable: true, why: "來自植物等有機物質，可以再長出來（再生），是初級能源。" },
  { id: "ocean", en: "Ocean energy", zh: "海洋能", icon: "🌊", primary: true, renewable: true, why: "潮汐、波浪是自然界的能量（初級），可持續利用（再生）。" },
  { id: "geo", en: "Geothermal energy", zh: "地熱能", icon: "♨️", primary: true, renewable: true, why: "來自地球內部的熱（初級），可持續利用（再生）。" },
  { id: "coal", en: "Coal", zh: "煤", icon: "🪨", primary: true, renewable: false, why: "古代植物遺骸變成的（初級），用完就沒有了（非再生）。" },
  { id: "oil", en: "Oil", zh: "石油", icon: "🛢️", primary: true, renewable: false, why: "古代生物遺骸變成的（初級），儲量有限（非再生）。" },
  { id: "gas", en: "Natural gas", zh: "天然氣", icon: "🔥", primary: true, renewable: false, why: "和石油一起埋在地底（初級），儲量有限（非再生）。" },
  { id: "elec", en: "Electricity", zh: "電", icon: "⚡", primary: false, renewable: null, why: "要用其他能源發電才有（次級）。" },
  { id: "gasoline", en: "Gasoline", zh: "汽油", icon: "⛽", primary: false, renewable: null, why: "由原油提煉出來（次級）。" },
  { id: "diesel", en: "Diesel", zh: "柴油", icon: "🚚", primary: false, renewable: null, why: "由原油提煉出來（次級）。" },
  { id: "alcohol", en: "Alcohol", zh: "酒精", icon: "🧪", primary: false, renewable: null, why: "由甘蔗、玉米等發酵提煉出來（次級）。" },
  { id: "uranium", en: "Uranium", zh: "鈾", icon: "☢️", primary: true, renewable: false, challenge: true, why: "地殼裡的礦物，用於核能發電（初級），儲量有限（非再生）。" },
  { id: "hydrogen", en: "Hydrogen", zh: "氫能", icon: "🫧", primary: false, renewable: null, challenge: true, why: "要用電分解水或用天然氣製造（次級）。" },
  { id: "lpg", en: "LPG", zh: "液化石油氣", icon: "🧯", primary: false, renewable: null, challenge: true, why: "由原油或天然氣加工而來（次級）。" }
];
/* 答對時念出的句子 */
function energySentence(c) {
  if (!c.primary) return { en: `${c.en} is a secondary energy.`, zh: `${c.zh}是一種次級能源。` };
  return c.renewable ? { en: `${c.en} is a primary and renewable energy.`, zh: `${c.zh}是一種初級且可再生的能源。` }
    : { en: `${c.en} is a primary and non-renewable energy.`, zh: `${c.zh}是一種初級且非再生的能源。` };
}

/* ---------- 第 1 節：例句朗讀（簡報 p.19） ---------- */
const READ_SENTENCES = [
  { id: "r1", en: "Solar energy is a primary and renewable energy.", zh: "太陽能是一種初級且可再生的能源。", tiles: ["Solar energy", "is a", "primary", "and", "renewable", "energy."] },
  { id: "r2", en: "Gasoline is a secondary energy.", zh: "汽油是一種次級能源。", tiles: ["Gasoline", "is a", "secondary", "energy."] },
  { id: "r3", en: "Coal is a non-renewable energy.", zh: "煤是一種非再生能源。", tiles: ["Coal", "is a", "non-renewable", "energy."] }
];

/* ---------- 第 2 節：電費（固定 2 元／度） ---------- */
const BILL_RATE = 2;
const BILL_PAIRS = [
  { a: { en: "Hair dryer", zh: "吹風機", icon: "💨", w: 1200, h: 0.5 }, b: { en: "Electric fan", zh: "電風扇", icon: "🌬️", w: 60, h: 3 } },
  { a: { en: "Air conditioner", zh: "冷氣", icon: "❄️", w: 900, h: 4 }, b: { en: "Rice cooker", zh: "電鍋", icon: "🍚", w: 800, h: 1 } },
  { a: { en: "TV", zh: "電視", icon: "📺", w: 100, h: 5 }, b: { en: "Microwave oven", zh: "微波爐", icon: "♨️", w: 1000, h: 0.25 } }
];

/* ---------- 第 2 節：家電能量轉換（6 種） ---------- */
const HOUSE_INPUTS = [{ en: "Electricity", zh: "電力" }, { en: "Chemical energy", zh: "化學能" }];
const HOUSE_ITEMS = [
  { id: "dryer", icon: "💨", en: "Hair dryer", zh: "吹風機", input: "Electricity", output: { en: "heat and motion", zh: "熱與動能" }, wrong: [{ en: "light", zh: "光" }, { en: "cooling", zh: "冷卻" }] },
  { id: "fan", icon: "🌬️", en: "Electric fan", zh: "電風扇", input: "Electricity", output: { en: "motion", zh: "動能" }, wrong: [{ en: "heat", zh: "熱" }, { en: "light", zh: "光" }] },
  { id: "rice", icon: "🍚", en: "Rice cooker", zh: "電鍋", input: "Electricity", output: { en: "heat", zh: "熱" }, wrong: [{ en: "motion", zh: "動能" }, { en: "light", zh: "光" }] },
  { id: "fridge", icon: "🧊", en: "Refrigerator", zh: "冰箱", input: "Electricity", output: { en: "motion and cooling", zh: "動能與冷卻" }, wrong: [{ en: "heat", zh: "熱" }, { en: "light", zh: "光" }] },
  { id: "flash", icon: "🔦", en: "Flashlight (battery)", zh: "手電筒（電池）", input: "Chemical energy", output: { en: "light", zh: "光" }, wrong: [{ en: "heat", zh: "熱" }, { en: "motion", zh: "動能" }] },
  { id: "stove", icon: "🔥", en: "Gas stove", zh: "瓦斯爐", input: "Chemical energy", output: { en: "heat", zh: "熱" }, wrong: [{ en: "cooling", zh: "冷卻" }, { en: "motion", zh: "動能" }] }
];

/* ---------- 第 3 節：Energy Arcade（初級能源 → 轉換裝置 → 次級能源） ---------- */
const ARCADE_ITEMS = [
  { src: { en: "Sunlight", zh: "陽光", icon: "☀️" }, conv: { en: "Solar panel", zh: "太陽能板" }, out: { en: "Electricity", zh: "電" } },
  { src: { en: "Wind", zh: "風", icon: "🌬️" }, conv: { en: "Wind turbine", zh: "風力發電機" }, out: { en: "Electricity", zh: "電" } },
  { src: { en: "Falling water", zh: "落下的水", icon: "💧" }, conv: { en: "Hydro turbine", zh: "水力發電機" }, out: { en: "Electricity", zh: "電" } },
  { src: { en: "Coal", zh: "煤", icon: "🪨" }, conv: { en: "Power plant", zh: "火力發電廠" }, out: { en: "Electricity", zh: "電" } },
  { src: { en: "Natural gas", zh: "天然氣", icon: "🔥" }, conv: { en: "Power plant", zh: "火力發電廠" }, out: { en: "Electricity", zh: "電" } },
  { src: { en: "Crude oil", zh: "原油", icon: "🛢️" }, conv: { en: "Oil refinery", zh: "煉油廠" }, out: { en: "Gasoline", zh: "汽油" } },
  { src: { en: "Sugarcane", zh: "甘蔗", icon: "🌾" }, conv: { en: "Fermentation", zh: "發酵" }, out: { en: "Alcohol", zh: "酒精" } },
  { src: { en: "Hot rocks underground", zh: "地底的熱", icon: "♨️" }, conv: { en: "Geothermal plant", zh: "地熱發電廠" }, out: { en: "Electricity", zh: "電" } }
];

/* ---------- 第 4 節：組裝步驟（簡報 p.88–102；photo＝老師實拍照片，組裝闖關平板優先顯示，沒有才用 slide 的簡報截圖） ---------- */
const ASSEMBLY_STEPS = [
  { id: "b1", part: "Car body・Part 1", slide: 88, photo: "img/energy/l4/part1-frame.webp", en: "Holes face in. Apply hot glue. Check the axis turns smoothly.", zh: "孔位朝內，上熱熔膠，確認轉軸順暢。" },
  { id: "b2", part: "Car body・Part 2", slide: 90, photo: "img/energy/l4/part2-parallel.webp", en: "Glue the ㄇ structure to the center. Use a ruler to keep it parallel.", zh: "把ㄇ型結構黏在中心線，用尺確認平行。" },
  { id: "b3", part: "Car body・Part 3", slide: 92, photo: "img/energy/l4/part3-extend.webp", en: "Mark a line and extend it with a square.", zh: "畫定位線，用直角尺延伸。" },
  { id: "b4", part: "Car body・Part 3", slide: 93, photo: "img/energy/l4/part3-stick.webp", en: "Put the axis in place, apply glue, and stick along the line.", zh: "放入軸定位，上膠，對線黏貼。" },
  { id: "b5", part: "Car body・Part 3", slide: 94, photo: "img/energy/l4/part3-check.webp", en: "Check the axis turns smoothly.", zh: "確認轉軸順暢。" },
  { id: "t1", part: "Transmission", slide: 96, photo: "img/energy/l4/trans-spur-back.webp", en: "Install the spur gear, facing the back side.", zh: "安裝平齒輪，平齒面朝後。" },
  { id: "t2", part: "Transmission", slide: 97, photo: "img/energy/l4/trans-wheels-1.webp", en: "Install the bead and the tire, then insert the axis through the holes.", zh: "裝珠子和輪胎，再把軸心穿過孔位。" },
  { id: "t3", part: "Transmission", slide: 99, photo: "img/energy/l4/trans-crown.webp", en: "Install the crown gear. Make sure the teeth face the right way.", zh: "安裝冠齒輪，確認齒的方向正確。" },
  { id: "t4", part: "Transmission", slide: 100, photo: "img/energy/l4/trans-mark.webp", en: "Place the crown gear against the spur gear and mark the stoppers.", zh: "冠齒靠著平齒（不能太緊），用鉛筆畫擋塊位置。" },
  { id: "t5", part: "Transmission", slide: 101, photo: "img/energy/l4/trans-lower-stopper.webp", en: "Glue the upper and lower stoppers.", zh: "黏上擋塊、下擋塊。" },
  { id: "t6", part: "Test", slide: 102, photo: "img/energy/l4/trans-test.webp", en: "Adjust the gears. Turn the upper axis — does the wheel axle turn?", zh: "調整咬合，轉上軸，看輪軸會不會跟著轉。" }
];

/* ---------- 第 5 節：扇葉設計（四個因素，簡報 p.106–111） ---------- */
const FAN_FACTORS = [
  { key: "shape", en: "Shape", zh: "形狀", options: [{ v: "narrow", en: "Narrow", zh: "窄" }, { v: "medium", en: "Medium", zh: "中" }, { v: "wide", en: "Wide", zh: "寬" }], rule: "寬 → 推力（扭力）大、轉速慢；窄 → 轉速快、推力小。", ruleEn: "Wide blades: more push, less RPM." },
  { key: "number", en: "Number", zh: "數量", options: [{ v: 2, en: "2", zh: "2 片" }, { v: 4, en: "4", zh: "4 片" }, { v: 6, en: "6", zh: "6 片" }, { v: 8, en: "8", zh: "8 片" }], rule: "多葉片 → 受風面積大，但重量、阻力也大，轉速慢；少葉片相反。", ruleEn: "More blades: more wind area, but heavier and slower." },
  { key: "pitch", en: "Pitch", zh: "迎角", options: [{ v: 0, en: "0°", zh: "0 度" }, { v: 15, en: "15°", zh: "15 度" }, { v: 30, en: "30°", zh: "30 度" }, { v: 60, en: "60°", zh: "60 度" }], rule: "0 度幾乎不轉；10–25 度最常見；太陡（超過 45 度）會失速。", ruleEn: "Too flat or too steep: the fan will not spin well." },
  { key: "length", en: "Length", zh: "長度", options: [{ v: 3, en: "3 cm", zh: "3 公分" }, { v: 4.5, en: "4.5 cm", zh: "4.5 公分" }, { v: 6, en: "6 cm", zh: "6 公分" }], rule: "長葉片 → 推力大但啟動慢；短葉片 → 啟動快但推力小。葉片長度要小於 6 公分。", ruleEn: "Long blades: more push, slower start." }
];

/* ---------- 第 6 節：評分標準 ---------- */
const CONTEST_RUBRIC = {
  wind: { label: "受風距離", levels: [["A", "在 120 cm 處受風轉動", 120], ["B", "在 90 cm 處受風轉動", 90], ["C", "在 60 cm 處受風轉動", 60], ["D", "在 30 cm 處受風轉動", 30], ["E", "無法受風轉動", 0]] },
  speed: { label: "行進速度", levels: [["A", "10 cm/s 以上", 10], ["B", "8–10 cm/s", 8], ["C", "6–8 cm/s", 6], ["D", "4–6 cm/s", 4], ["E", "4 cm/s 以下", 0]] },
  body: { label: "車體結構", levels: [["A", "加工無誤差，尺寸正確，傳動順暢"], ["B", "有些微誤差，不影響傳動"], ["C", "有幾處誤差，稍微影響傳動"], ["D", "有多處誤差，傳動不佳"], ["E", "加工粗糙，無法傳動"]] },
  fan: { label: "風扇設計", levels: [["A", "充分運用理論，外觀精美，選材極富創意"], ["B", "妥善運用理論，外觀佳，選材新穎"], ["C", "適度運用理論，外觀尚可，選材普通"], ["D", "運用少許理論，外觀不佳"], ["E", "未運用理論，外觀粗糙"]] }
};

/* 各節的頁面在 g8-energy-l1.js～l6.js（一節一個檔） */

/* ---------- 能源四格圖（簡報 p.15、p.20–22）：講解卡和能源分類的說明共用 ----------
   mode "build"：第 1–3 步依序出現 再生／非再生／次級；"conv"：全部顯示，第 1 步出現「Conversion 轉換」箭頭；"all"：全部顯示 */
function energyQuad(mode) {
  const icons = f => ENERGY_CARDS.filter(c => !c.challenge && f(c)).map(c => `<span title="${c.en}">${c.icon}</span>`).join("");
  const wrap = (k, inner) => mode === "build" ? `<div class="ls-r" data-r="${k}">${inner}</div>` : inner;
  const conv = `<div class="eq-conv"><span class="arr">➜</span><b>Conversion</b><small>轉換</small></div>`;
  return `<div class="eq">
    <div class="eq-col"><h4>Primary <small>初級能源</small></h4>
      ${wrap(1, `<div class="eq-cell r"><b>Renewable <small>再生</small></b><div class="ics">${icons(c => c.primary && c.renewable)}</div></div>`)}
      ${wrap(2, `<div class="eq-cell n"><b>Non-renewable <small>非再生</small></b><div class="ics">${icons(c => c.primary && !c.renewable)}</div></div>`)}
    </div>
    ${mode === "conv" ? `<div class="ls-r" data-r="1">${conv}</div>` : mode === "build" ? "<div></div>" : conv}
    <div class="eq-col"><h4>Secondary <small>次級能源</small></h4>
      ${wrap(3, `<div class="eq-cell s"><b>Made from other energy <small>由其他能源轉換</small></b><div class="ics">${icons(c => !c.primary)}</div></div>`)}
    </div>
  </div>`;
}
if (typeof document !== "undefined" && document.head && document.createElement) {
  const st = document.createElement("style");
  st.textContent = `
.eq { display: grid; grid-template-columns: minmax(0, 1.2fr) auto minmax(0, 1fr); gap: 1.2em; align-items: center; width: 100%; font-size: 1em; }
.ls-html .eq { font-size: calc(2 * var(--u)); }
.eq h4 { margin: 0 0 .4em; font-size: max(1.3em, var(--f18, 0px)); color: var(--green); }
.eq h4 small, .eq b small { font-weight: 500; color: var(--muted); font-size: max(.75em, 13px, var(--f18, 0px)); margin-left: .3em; }
.eq-col { display: grid; gap: .6em; }
.eq-cell { border-radius: .8em; padding: .7em .9em; }
.eq-cell.r { background: var(--ok-soft); } .eq-cell.n { background: var(--gold-soft); } .eq-cell.s { background: var(--blue-soft); min-height: 7em; }
.eq-cell .ics { font-size: 1.9em; letter-spacing: .15em; margin-top: .2em; line-height: 1.3; }
.eq-conv { display: flex; flex-direction: column; align-items: center; color: var(--red); }
.eq-conv .arr { font-size: 2.6em; line-height: 1; }
.eq-conv small { color: var(--muted); font-size: max(.85em, 13px, var(--f18, 0px)); }`;
  document.head.appendChild(st);
}
