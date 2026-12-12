/* 課程：Spin to Win: The Energy Challenge（八年級雙語・能源與齒輪・逆風車）
   依〈Spin to Win － The Energy Challenge〉簡報與〈114雙語教案〉。設計者：宋沛寰、何欣怡。
   - 講解頁（type: "slides"）直接放原簡報的圖：img/energy/sNNN.webp。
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

/* ---------- 第 4 節：組裝步驟（簡報 p.88–102） ---------- */
const ASSEMBLY_STEPS = [
  { id: "b1", part: "Car body・Part 1", slide: 88, en: "Holes face in. Apply hot glue. Check the axis turns smoothly.", zh: "孔位朝內，上熱熔膠，確認轉軸順暢。" },
  { id: "b2", part: "Car body・Part 2", slide: 90, en: "Glue the ㄇ structure to the center. Use a ruler to keep it parallel.", zh: "把ㄇ型結構黏在中心線，用尺確認平行。" },
  { id: "b3", part: "Car body・Part 3", slide: 92, en: "Mark a line and extend it with a square.", zh: "畫定位線，用直角尺延伸。" },
  { id: "b4", part: "Car body・Part 3", slide: 93, en: "Put the axis in place, apply glue, and stick along the line.", zh: "放入軸定位，上膠，對線黏貼。" },
  { id: "b5", part: "Car body・Part 3", slide: 94, en: "Check the axis turns smoothly.", zh: "確認轉軸順暢。" },
  { id: "t1", part: "Transmission", slide: 96, en: "Install the spur gear, facing the back side.", zh: "安裝平齒輪，平齒面朝後。" },
  { id: "t2", part: "Transmission", slide: 97, en: "Install the bead and the tire, then insert the axis through the holes.", zh: "裝珠子和輪胎，再把軸心穿過孔位。" },
  { id: "t3", part: "Transmission", slide: 99, en: "Install the crown gear. Make sure the teeth face the right way.", zh: "安裝冠齒輪，確認齒的方向正確。" },
  { id: "t4", part: "Transmission", slide: 100, en: "Place the crown gear against the spur gear and mark the stoppers.", zh: "冠齒靠著平齒（不能太緊），用鉛筆畫擋塊位置。" },
  { id: "t5", part: "Transmission", slide: 101, en: "Glue the upper and lower stoppers.", zh: "黏上擋塊、下擋塊。" },
  { id: "t6", part: "Test", slide: 102, en: "Adjust the gears. Turn the upper axis — does the wheel axle turn?", zh: "調整咬合，轉上軸，看輪軸會不會跟著轉。" }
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

Object.assign(LESSONS, {
  801: {
    period: 1, title: "第 1 節｜Meet Energy 認識能源", chip: "Spin to Win・第 1 節｜Meet Energy", book: EN_BOOK,
    agenda: ["What is energy? 能源是什麼", "Primary / Secondary・Renewable / Non-renewable", "能源分類快打 Energy Sort", "例句朗讀 Read Aloud"],
    usesAI: false, slots: [],
    pages: [
      { id: "e1-0", type: "login", time: "上課前", title: "Spin to Win: Meet Energy", sub: "八年級生活科技・雙語｜第 1 節 認識能源" },
      { id: "e1-prep", type: "slides", time: "上課前", title: "Class Preparation 課前準備", slides: [1, 2, 3, 4] },
      { id: "e1-warm", type: "slides", time: "0–4 分", title: "Warm-up: What do you see?", slides: [5, 6], say: [{ en: "What do you see?", zh: "你看到什麼？" }, { en: "Did you hear the music?", zh: "你有聽到音樂嗎？" }] },
      { id: "e1-what", type: "slides", time: "4–10 分", title: "What is Energy? 能源是什麼？", slides: [7, 8, 9], video: EN_VIDEO.binocs, say: [{ en: "Energy is the ability to do work or cause change.", zh: "能量是做功或造成改變的能力。" }] },
      { id: "e1-types", type: "slides", time: "10–17 分", title: "Types of Energy 能源的種類", slides: enRange(10, 15), video: EN_VIDEO.what },
      { id: "e1-sort", type: "energysort", time: "17–27 分", title: "Energy Sort 能源分類快打", sub: "每張卡分兩步：先判斷初級／次級，再判斷再生／非再生。10 分鐘內可以重玩，取最佳成績。",
        rulesSlide: 16, minutes: 10, cards: ENERGY_CARDS },
      { id: "e1-read", type: "readaloud", time: "27–35 分", title: "Read Aloud 例句朗讀", sub: "排句子 → 聽示範 → 錄自己的聲音。各組派一位上台朗讀：黃 +1、綠 +2、粉 +3，自願加讀分數 ×2。",
        sentences: READ_SENTENCES },
      { id: "e1-review", type: "slides", time: "35–40 分", title: "Conversion 轉換", slides: enRange(20, 25), say: [{ en: "Primary energy → conversion → secondary energy.", zh: "初級能源 → 轉換 → 次級能源。" }] },
      { id: "e1-quiz", type: "slides", time: "40–43 分", title: "Primary or Secondary?", slides: enRange(26, 34) },
      { id: "e1-end", type: "slides", time: "43–45 分", title: "Homework & Wrap-up 作業", slides: [35, 36], say: [{ en: "Check an appliance label at home.", zh: "查看家中電器的標示（瓦數、電壓）。" }, { en: "Take a photo or note it down.", zh: "拍照或記錄下來。" }] }
    ]
  },
  802: {
    period: 2, title: "第 2 節｜Where Energy Goes? 能源去哪了", chip: "Spin to Win・第 2 節｜Where Energy Goes?", book: EN_BOOK,
    agenda: ["Appliance labels 電器標籤", "Which costs more? 電費猜猜看", "Where does electricity come from?", "Household Energy 家電能量轉換"],
    usesAI: false, slots: [],
    pages: [
      { id: "e2-0", type: "login", time: "上課前", title: "Spin to Win: Where Energy Goes?", sub: "八年級生活科技・雙語｜第 2 節 能源去哪了" },
      { id: "e2-warm", type: "slides", time: "0–2 分", title: "Warm-up 暖身", slides: [37, 38], say: [{ en: "Besides your phone, what appliances did you use last night?", zh: "除了手機，你昨晚用了哪些電器？" }] },
      { id: "e2-label", type: "slides", time: "2–8 分", title: "Appliance Labels 電器標籤", slides: enRange(39, 45), say: [{ en: "Can we use foreign appliances?", zh: "我們可以用國外的電器嗎？" }, { en: "First, we have to check the voltage.", zh: "首先要看電壓。" }] },
      { id: "e2-bill", type: "elecbill", time: "8–18 分", title: "Which Costs More? 電費猜猜看", sub: `先猜哪個比較貴，再算自己家的電器。1 度 = 1000 W × 1 小時，每度 ${BILL_RATE} 元。`,
        rate: BILL_RATE, pairs: BILL_PAIRS },
      { id: "e2-source", type: "slides", time: "18–26 分", title: "Where Does Electricity Come From?", slides: enRange(46, 53).filter(n => n !== 47), video: EN_VIDEO.made, say: [{ en: "The electricity travels from the power plant to our home.", zh: "電從發電廠傳到我們家。" }] },
      { id: "e2-house", type: "household", time: "26–40 分", title: "Household Energy 家電能量轉換", sub: "選輸入、選輸出，組成句子，再聽、跟讀、錄音。完成後各組派代表上台念。",
        inputs: HOUSE_INPUTS, items: HOUSE_ITEMS, rulesSlide: 54 },
      { id: "e2-end", type: "slides", time: "40–45 分", title: "Wrap-up", slides: [56] }
    ]
  },
  803: {
    period: 3, title: "第 3 節｜Headwind Car 逆風車與齒輪", chip: "Spin to Win・第 3 節｜Headwind Car", book: EN_BOOK,
    agenda: ["Energy Arcade 能量接力", "How does a headwind car move? 逆風車原理", "Types of gears 齒輪種類", "Gear Lab 齒輪實驗室"],
    usesAI: false, slots: [],
    pages: [
      { id: "e3-0", type: "login", time: "上課前", title: "Spin to Win: Headwind Car", sub: "八年級生活科技・雙語｜第 3 節 逆風車與齒輪" },
      { id: "e3-warm", type: "slides", time: "0–3 分", title: "Can it move against the wind?", slides: [57, 58, 59], say: [{ en: "When wind blows against a car, can it move forward?", zh: "風迎面吹來，車子能前進嗎？" }] },
      { id: "e3-arcade", type: "arcade", time: "3–11 分", title: "Energy Arcade 能量接力", sub: "初級能源 → 轉換裝置 → 次級能源。單人練習 5 分鐘，再派代表對戰。",
        items: ARCADE_ITEMS, seconds: 60, lives: 3, perRound: 8 },
      { id: "e3-car", type: "slides", time: "11–19 分", title: "How It Works 逆風車原理", slides: enRange(64, 71), say: [{ en: "The fan harvests the wind, the gears transmit the power, and the wheels move forward.", zh: "扇葉採集風力，齒輪傳動，輪子前進。" }] },
      { id: "e3-gears", type: "slides", time: "19–27 分", title: "Types of Gears 齒輪種類", slides: enRange(72, 79), say: [{ en: "A gear is a wheel with teeth.", zh: "齒輪是有齒的輪子。" }, { en: "In this activity, we will use spur gears and crown gears.", zh: "這次活動會用到平齒輪和冠齒輪。" }] },
      { id: "e3-lab", type: "gearlab", time: "27–42 分", title: "Gear Lab 齒輪實驗室", sub: "調兩個齒輪的齒數，完成三個任務。",
        sentences: [{ en: "The gear ratio is 1:3.", zh: "齒輪比是 1:3。" }, { en: "A larger driven gear increases torque but reduces speed.", zh: "被動輪越大，扭力越大、速度越慢。" }] },
      { id: "e3-end", type: "slides", time: "42–45 分", title: "Wrap-up", slides: [81, 82] }
    ]
  },
  804: {
    period: 4, title: "第 4 節｜Assemble 車體與齒輪組裝", chip: "Spin to Win・第 4 節｜Assemble", book: EN_BOOK,
    agenda: ["Classroom English 課室用語", "Car body 車體組裝", "Transmission 齒輪組裝", "Tell your steps 說出組裝步驟"],
    usesAI: false, slots: ["e4-build"],
    pages: [
      { id: "e4-0", type: "login", time: "上課前", title: "Spin to Win: Assemble", sub: "八年級生活科技・雙語｜第 4 節 車體與齒輪組裝" },
      { id: "e4-talk", type: "slides", time: "0–3 分", title: "Classroom English 課室用語", slides: [83, 84] },
      { id: "e4-parts", type: "slides", time: "3–8 分", title: "Materials 材料", slides: [85, 86, 87, 89, 91] },
      { id: "e4-build", type: "assembly", time: "8–43 分", title: "Assembly Quest 組裝闖關", sub: "每完成一步，由這一題的送出代表按「完成」。投影會顯示各組進度。",
        scope: "g", slot: "e4-build", steps: ASSEMBLY_STEPS,
        say: { en: "To make this headwind car, my first step is to ___, the second step is ___, and then ___.", zh: "做這台逆風車，我的第一步是＿，第二步是＿，接著＿。" } },
      { id: "e4-end", type: "slides", time: "43–45 分", title: "Wrap-up", slides: [103] }
    ]
  },
  805: {
    period: 5, title: "第 5 節｜Fan Blades Design 扇葉設計", chip: "Spin to Win・第 5 節｜Fan Blades Design", book: EN_BOOK,
    agenda: ["How to harvest the wind? 怎麼有效採集風", "4 key factors 四個設計因素", "Fan Designer 扇葉設計師", "Blade making 製作扇葉"],
    usesAI: false, slots: ["e5-fan"],
    pages: [
      { id: "e5-0", type: "login", time: "上課前", title: "Spin to Win: Fan Blades Design", sub: "八年級生活科技・雙語｜第 5 節 扇葉設計" },
      { id: "e5-warm", type: "slides", time: "0–2 分", title: "Harvest the Wind", slides: [104, 105], say: [{ en: "How can we make our car harvest the wind efficiently?", zh: "怎麼讓車子更有效地採集風力？" }] },
      { id: "e5-rules", type: "slides", time: "2–7 分", title: "Design Principles 設計原理", slides: enRange(106, 111) },
      { id: "e5-fan", type: "fandesign", time: "7–17 分", title: "Fan Designer 扇葉設計師", sub: "一次調一個因素，看扭力和轉速怎麼變，最後決定本組的設計並預測成績。",
        scope: "g", slot: "e5-fan", factors: FAN_FACTORS,
        say: { en: "Our fan has ___ blades. We made it with ___.", zh: "我們的扇葉有＿片，用＿做的。" } },
      { id: "e5-make", type: "slides", time: "17–43 分", title: "Safety & Blade Making 安全與製作", slides: [112, 113, 114], video: EN_VIDEO.fan },
      { id: "e5-end", type: "slides", time: "43–45 分", title: "Wrap-up", slides: [115] }
    ]
  },
  806: {
    period: 6, title: "第 6 節｜Contest 逆風車競賽", chip: "Spin to Win・第 6 節｜Contest", book: EN_BOOK,
    agenda: ["Test & fix 測試修正", "Contest 競賽", "Show Time 用英文介紹作品"],
    usesAI: false, slots: ["e6-show"],
    /* 開課時可以帶入同一班第 5 節各組的扇葉設計（存進課堂狀態 state.fan[組別]），競賽計分板和 Show Time 會用到 */
    importFrom: { lesson: 805, page: "e5-fan", key: "fan", label: "帶入第 5 節的扇葉設計" },
    pages: [
      { id: "e6-0", type: "login", time: "上課前", title: "Spin to Win: Contest", sub: "八年級生活科技・雙語｜第 6 節 逆風車競賽" },
      { id: "e6-fix", type: "slides", time: "0–12 分", title: "Test & Fix 測試修正", slides: [116, 117, 118], say: [{ en: "You have 10 minutes to try and fix your car.", zh: "有 10 分鐘測試和修正。" }] },
      { id: "e6-race", type: "contest", time: "12–35 分", title: "Contest Board 競賽計分板", sub: "老師登錄各組成績，自動換算等第並排名。",
        rubric: CONTEST_RUBRIC },
      { id: "e6-show", type: "showtime", time: "35–43 分", title: "Show Time 介紹我們的車", sub: "用句型介紹作品並錄一段短影片。空格大多已經自動帶入本組資料。",
        scope: "g", slot: "e6-show", contestPage: "e6-race" },
      { id: "e6-end", type: "slides", time: "43–45 分", title: "That's all", slides: [121] }
    ]
  }
});
