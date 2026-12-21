/* 課堂活動內容｜第 1、2 節：舊版（依〈第1-2節_課堂活動內容.md〉）＋四學新版（依〈四節課教案_四學範例格式版〉）
   這個檔案是公開的，只放學生和投影看得到的內容。
   答案、老師提問、備用回答放在資料庫（lesson_private），只有老師登入後看得到。 */

const STAGES = ["規劃", "概念發展", "系統整體設計", "細部設計", "測試修正", "試產量產"];
const DESC_CARDS = {
  B: "找出使用者需要什麼，評估市場，決定產品要做給誰",
  E: "確認功能需求，看市面上有沒有類似產品，畫出草圖",
  F: "把功能設計完整，規劃產品家族和搭配的周邊",
  A: "決定零件的尺寸、材料和公差，畫出工作圖",
  C: "做出原型試用，看有沒有達到需求，再修改設計",
  D: "先少量生產給客戶試用，找出問題後再大量生產"
};
const DESC_ORDER = ["B", "E", "F", "A", "C", "D"]; // 只用來顯示課本定義（1-4），不是排序答案提示
const PRODUCTS = ["手搖飲杯", "無線耳機（含充電盒）", "水壺", "書包", "小卡卡冊", "遊戲手把"];
const ROLE_CARDS = [
  null,
  { name: "① 公車上的通勤族", say: "「公車很擠，我一手要抓吊環，只剩一隻手可以拿東西、滑手機。」", think: "只能用一隻手時，我們的產品哪裡不方便？" },
  { name: "② 手指沒什麼力氣的阿嬤", say: "「太小的扣子、太緊的蓋子、太硬的開關，我常常要請孫子幫忙。」", think: "力氣小的人，用我們的產品哪一步最吃力？" },
  { name: "③ 剛打完球的人", say: "「流了一身汗，手很滑，東西要一拿出來就能用。」", think: "手濕、手滑、很急的時候，我們的產品好用嗎？" },
  { name: "④ 剛上國一的新生", say: "「我個子比較小，東西太重、太大，或放太高，我就不好拿。」", think: "手比較小、力氣比較小的人，拿得動、拿得好嗎？" },
  { name: "⑤ 慣用左手的同學", say: "「有些東西的按鈕、開口是照右手的習慣做的，我有時要換個方式用。」", think: "用左手操作我們的產品，有哪裡不一樣？", img: "meme11" },
  { name: "⑥ 在暗處的追星族", say: "「演唱會、電影院裡很暗，我看不清楚按鈕和上面的字。」", think: "光線很暗的時候，我們的產品還看得清楚、找得到嗎？" }
];
const ROLE_NOTE = "這是設想的情境，幫我們想出要再確認的需求，不代表這類人都這樣。";
const IMAGES = {
  miniBottle: "img/mini-bottle.svg", meme1: "img/meme1.png", meme2: "img/meme2.png", meme3: "img/meme3.png", meme6: "img/meme6.png", meme6a: "img/meme6a.png",
  meme7: "img/meme7.png", meme8: "img/usb3.svg", usbc: "img/usbc.svg", meme9: "img/meme9.png", meme10: "img/meme10.png",
  meme11: "img/meme11.png", meme12: "img/meme12.png"
};
// 開始前：空的小夾鏈袋先壓緊；三個動作照順序做
const GLOVE_ACTIONS = [
  "從卡套抽出卡片，夾上紅色迴紋針，再插回卡套",
  "打開夾鏈袋，把卡套放進去",
  "拿起另一張卡片，夾上綠色和藍色迴紋針，放進夾鏈袋，把夾鏈壓緊封好"
];
const GLOVE_LABELS = ["卡套抽卡、夾紅色迴紋針", "打開夾鏈袋、放進卡套", "夾綠藍迴紋針、封好袋子"];   // 長條圖欄名
const GLOVE_CHOICES = ["順利完成", "卡住了", "時間到沒做完"];
const GLOVE_OTHER = "其他";
// 選「卡住了」時點的原因（可多選），每一步最後都有「其他」
const GLOVE_REASONS = [
  ["卡片抽不出來", "迴紋針拿不起來", "迴紋針夾不上卡片", "卡片插不回卡套", GLOVE_OTHER],
  ["夾鏈打不開", "袋口撐不開", "卡套放不進袋子", GLOVE_OTHER],
  ["卡片拿不起來", "迴紋針拿不起來", "迴紋針夾不上卡片", "卡片放不進袋子", "夾鏈對不準、壓不緊", GLOVE_OTHER]
];
const GLOVE_RESET = "小夾鏈袋裡的東西全部倒出來，拔掉 3 個迴紋針，卡片插回卡套，空的小夾鏈袋壓緊";
// 2-2 前的帶入頁：只發道具，不說要做什麼動作
const GLOVE_PREP = [
  "每組從大夾鏈袋拿出手套和小夾鏈袋",
  "把小夾鏈袋裡的東西全部倒在桌上：卡套（裡面有一張卡片）、另一張卡片、紅綠藍 3 個迴紋針",
  "把空的小夾鏈袋壓緊，放在桌上",
  "東西先不要動，等老師說明怎麼做"
];
const COLORS = {
  green: { label: "綠", name: "有根據", desc: "能對到我們看到或聽到的資料，而且說的範圍沒有比資料更大。" },
  yellow: { label: "黃", name: "要查證", desc: "聽起來可能對，但我們還沒有資料，要再觀察或問人。" },
  red: { label: "紅", name: "刻板印象", desc: "把一群人說成都一樣，或直接把某些人排除在外。" }
};

/* 頁面類型
   login 登入｜roles 本節組內角色｜vote 投票／單選（個人）｜wall 便利貼牆（個人、匿名）｜reveal 逐列揭曉｜info 講解
   wsq WSQ 自學單（個人；提問會貼到 Q 牆）｜qwall Q 牆（老師回答提問）｜presort 我先自己排（個人）
   sort 排序賽（小組）｜judge 判斷 AI 計畫（小組）｜form 小組表單｜rubric 量規互評（小組評隔壁組）
   feedback 課堂回饋（個人、只有老師看）｜survey 自主學習規劃單（個人、只有老師看）
   glove 手套挑戰觀察（個人）｜voice 心聲卡（個人、匿名）｜cards 唸卡抽卡整理需求（小組）
   needcheck 需求句互診（小組）｜aicompare AI 比對（小組）｜tricolor 三色牌（個人）｜pickone 最值得討論的一條（小組）

   四學版：每一頁標 mode（自學／共學／互學／導學）和 cycle（第幾個循環），依〈四節課教案_四學範例格式版〉。 */

const MODES = {
  "自學": { key: "self", hint: "學生自學：先自己讀、自己寫" },
  "共學": { key: "team", hint: "組內共學：每個人都有任務" },
  "互學": { key: "peer", hint: "組間互學：看別組、給回饋" },
  "導學": { key: "lead", hint: "教師導學：提問、收斂、釐清" }
};

/* 新版組內角色（每節輪替）：只留有實際作用的兩個，其他人是組員。分派規則在 common.js groupRoles */
const ROLE_DEFS = {
  rep: { name: "送出代表", job: "拿平板操作、按送出。送出前把全組的答案念一遍，大家同意再送出。" },
  ai: { name: "AI 操作員", job: "把網站給的問法貼給 Gemini，再把回答貼回網站；對不對由全組一起判斷。" },
  help: { name: "組員", job: "做好自己負責的那一部分，說出你的想法和課本依據。" }
};

const GAME_CARDS = [
  ["遊戲企劃：要做給誰玩？玩家想要什麼？", "規劃"],
  ["畫角色、畫面的概念圖", "概念發展"],
  ["規劃遊戲系統：關卡、商城、連線", "系統整體設計"],
  ["調每一關的難度、數值", "細部設計"],
  ["封測：找人試玩、抓 bug、修改", "測試修正"],
  ["先小規模開放試玩，修好問題，再正式上線給所有人", "試產量產"]
];
const METHODS = ["實地觀察", "訪談", "資料分析"];

/* 舊版（lesson 1、2）和四學新版（lesson 11、12）並存：舊班級的紀錄照舊，開課時老師選要上哪一版。
   ch 是第幾節（角色輪替、插圖、帶入產品都看 ch）；v2 是新版，老師限定資料用 v2- 開頭的代號。 */
const LESSONS = {
  /* ===== 舊版 ===== */
  1: {
    title: "第 1 節｜挑戰一 產品設計流程",
    chip: "第 1 節・挑戰一｜產品設計流程",
    book: "課本 p.32–36",
    agenda: ["梗圖投票：這是誰的問題？", "排序搶答賽", "找出 AI 計畫的錯", "選定要改造的產品"],
    usesAI: false,
    slots: ["1-5", "1-7", "1-8"],
    pages: [
      { id: "1-0", type: "login", time: "上課前", title: "你每天用的東西，是怎麼被設計出來的？", sub: "九年級生活科技｜第二章 產品設計的流程・第 1 節 挑戰一（課本 p.32–36）" },
      { id: "1-1a", type: "vote", time: "0–4 分", title: "這是誰的問題？", caption: "珍珠卡在吸管裡", img: "meme7", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1b", type: "vote", time: "0–4 分", title: "這是誰的問題？", caption: "手搖飲：期望 vs 現實", img: "meme1", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1c", type: "vote", time: "0–4 分", title: "這是誰的問題？", caption: "無線耳機又掉一隻", img: "meme2", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1d", type: "vote", time: "0–4 分", title: "這是誰的問題？", caption: "USB 為什麼要轉三次？", img: "meme8", revealImg: "usbc", revealCaption: "後來的 USB-C：正反都能插", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1e", type: "vote", time: "0–4 分", title: "這是誰的問題？", caption: "這扇門到底要推還是拉？", img: "meme3", options: ["使用者的問題", "設計的問題"] },
      { id: "1-2", type: "wall", time: "4–6 分", title: "你最崩潰的一次使用經驗", sub: "課本 p.32：如果可以改造它，你會怎麼設計？",
        prompt: "寫一句你用東西最崩潰的一次", placeholder: "例如：什麼東西、發生什麼事", max: 80 },
      { id: "1-3", type: "reveal", time: "6–14 分", title: "做一款遊戲 ≈ 設計一個產品", sub: "只是比喻，最後要回到課本定義",
        left: "做遊戲", right: "課本階段",
        rows: [
          ["遊戲企劃：要做給誰玩？玩家想要什麼？", "規劃"],
          ["畫角色、畫面的概念圖", "概念發展"],
          ["規劃遊戲系統：關卡、商城、連線", "系統整體設計"],
          ["調每一關的難度、數值", "細部設計"],
          ["封測：找人試玩、抓 bug、修改", "測試修正"],
          ["先小規模開放試玩，修好問題，再正式上線給所有人", "試產量產"]
        ] },
      { id: "1-4", type: "info", time: "6–14 分", title: "課本怎麼說：以手機為例", foot: "課本 p.34–36", defs: true },
      { id: "1-5", type: "sort", time: "14–20 分", title: "排序搶答賽", scope: "g", slot: "1-5", publish: true,
        help: "把六個階段排好，再把說明配到對的階段。每組有兩次機會。" },
      { id: "1-6", type: "vote", time: "20–24 分", title: "改良案例：御飯糰的切線", img: "meme9", publish: true,
        intro: "先看課本 p.35 改造畚箕：發現畚箕不貼地、灰塵掃不起來的問題 → 畫草圖、查有沒有類似產品 → 想能不能搭配掃把 → 確認尺寸與材料 → 做原型試用再修改 → 小量生產找缺點。",
        question: "設計新包裝時，發現「包裝很難撕」，是哪個階段要做的事？", options: STAGES },
      { id: "1-7", type: "judge", time: "24–32 分", title: "AI 寫的應援棒設計計畫", sub: "應援棒：演唱會時粉絲手上的發光棒",
        scope: "g", slot: "1-7", publish: true, sample: true,
        rows: [
          ["規劃", "先決定應援棒的燈要用哪一種 LED 零件。"],
          ["概念發展", "畫出造型草圖，看看市面上的應援棒長什麼樣子。"],
          ["系統整體設計", "調查粉絲在演唱會上，拿應援棒最常遇到什麼困擾。"],
          ["細部設計", "讓應援棒變得很好用。"],
          ["測試修正", "請粉絲試用，看握感和亮度，有問題就修改。"],
          ["試產量產", "設計手機 App，讓應援棒跟著音樂一起變色。"]
        ] },
      { id: "1-8", type: "form", time: "32–40 分", title: "選一個你們要改造的產品", scope: "g", slot: "1-8",
        fields: [
          { key: "product", kind: "product", label: "1. 我們要改造的產品" },
          { key: "pain", kind: "text", label: "2. 這個產品最不方便的情況是（一句）", placeholder: "例（畚箕）：掃教室角落時，畚箕不貼地，灰塵一直跑到底下" },
          { key: "stages", kind: "stages", label: "3. 六個階段，我們各打算做什麼（每格一句）",
            // 例子用課本 p.35 的畚箕（1-6 剛講過、不在可選產品裡），避免選水壺的組照抄
            note: "格子裡的灰字例子是課本 p.35 的畚箕，請換成你們自己的產品來寫。",
            hints: [
              ["要找出誰用、哪裡不方便？要問誰？", "例（畚箕）：問家人掃地時哪一步最煩，發現畚箕不貼地"],
              ["可以想出哪些點子？市面上有類似的嗎？", "例（畚箕）：畫 3 種畚箕前緣的草圖，查有沒有類似產品"],
              ["除了產品本身，還要搭配什麼？", "例（畚箕）：要不要能和掃把扣在一起收納"],
              ["要決定哪些尺寸、材料？", "例（畚箕）：決定前緣要多薄、用哪一種塑膠"],
              ["做出樣品後，找誰試？看什麼？", "例（畚箕）：請值日生掃教室角落，看灰塵會不會跑到底下"],
              ["先做多少個？給誰試用？", "例（畚箕）：先做 20 個給各班試用一週，再修改"]
            ] }
        ], card: ["product", "pain"] },
      { id: "1-9", type: "feedback", time: "40–45 分", title: "課堂回饋一", private: true,
        questions: [
          "如果把設計產品比喻成做遊戲，哪一個階段最常被跳過？會發生什麼事？",
          "上面是 AI 寫的應援棒計畫。挑一列 AI 放錯階段的，說說它應該放在哪個階段，為什麼。"
        ],
        hints: ["", "第＿列，AI 放在＿＿，應該放在＿＿，因為……"],
        ref: "1-7" }
    ]
  },
  2: {
    title: "第 2 節｜挑戰二 重視同理心的需求分析",
    chip: "第 2 節・挑戰二｜重視同理心的需求分析",
    book: "課本 p.37–41",
    agenda: ["手套挑戰", "匿名心聲卡與角色卡", "AI 也列一份，比比看", "三色牌：這句有根據嗎？", "決定目標客群"],
    usesAI: true,
    slots: ["2-6", "2-7a", "2-7b", "2-8", "2-10", "2-12"],
    pages: [
      { id: "2-0", type: "login", time: "上課前", title: "為什麼會有人買這個？", sub: "九年級生活科技｜第二章 產品設計的流程・第 2 節 挑戰二（課本 p.37–41）" },
      { id: "2-1", type: "wall", time: "0–2 分", title: "迷你保溫瓶「喝２口就沒了」到底誰會買？",
        source: "食尚玩家（TVBS），〈迷你保溫瓶「喝２口就沒了」到底誰會買？過來人曝超強用途：在台灣用很適合〉，2025 年 10 月 27 日",
        img: "miniBottle", sub: "只能裝 120 毫升（約半杯水）", prompt: "你覺得誰會買？寫一句", placeholder: "＿＿＿的人，在＿＿＿的時候會用", max: 60,
        revealTitle: "揭曉：網友說的用途",
        lines: [
          "出國帶著用，旅館的杯子不知道乾不乾淨",
          "冬天裝熱水，小口小口喝剛剛好",
          "洗腎的長輩要限制喝水，口乾時喝一點潤喉",
          "有人的媽媽上班用它帶冰塊，因為公司沒有冰箱",
          "台灣飲水機很多，隨時可以補水，不用扛一、兩公升"
        ] },
      { id: "2-2p", type: "info", time: "2 分", title: "手套挑戰：先把道具準備好", sub: "每組一套道具", lines: GLOVE_PREP },
      { id: "2-2", type: "glove", time: "2–8 分", title: "手套挑戰", publish: true },
      { id: "2-3", type: "info", time: "2–8 分", title: "換到使用者的位置看", img: "meme10", panels: ["設計師看到的", "躺著的寶寶看到的"] },
      { id: "2-4", type: "vote", time: "8–11 分", title: "設計者怎麼知道使用者要什麼？", publish: true,
        intro3: [["實地觀察", "看剛才卡住的動作：手指怎麼捏？卡片有沒有滑掉？"], ["訪談", "問操作的人：哪一步最吃力？當時想怎麼做？"], ["資料分析", "整理兩輪卡住的組數和觀察紀錄，找出常見困難。"]],
        foot: "課本 p.38–39",
        question: "長條圖統計了卡住的組數。只看數字，就知道卡套該怎麼修改嗎？", options: ["知道怎麼改", "還要觀察、問人"],
        lines: ["數字指出哪些操作常卡住，卻不能直接告訴我們原因或修改方法。", "綜合看到的動作、聽到的感受和紀錄，才能提出有根據的需求。"] },
      { id: "2-4-kin", type: "info", time: "備用案例", optional: true, title: "Microsoft Kin：有社群功能，為什麼還不夠？", kinTask: true },
      { id: "2-5", type: "info", time: "11–12 分", title: "想要的功能 ≠ 需求", story: true,
        lines: [
          "使用者說：「我要更大的水壺。」",
          "追問：「為什麼要更大？什麼時候會不夠？」",
          "他說：「下午常常沒水喝，又不想一直離開座位去裝水。」",
          "確認：「所以你是希望一整天在座位上都有水喝，對嗎？」「對！」",
          "需求：上課一整天的學生，在座位上也能隨時喝到足夠的水。",
          "先確認一天需要喝多少水、何時能補水，再比較加大容量或安排補水時機。做法要能解決剛才確認的困難。"
        ] },
      { id: "2-6", type: "voice", time: "12–15 分", title: "匿名心聲卡", sub: "投影只顯示內容，不顯示座號", slot: "2-6",
        used: ["我什麼時候會用〔產品〕？", "回想一次使用〔產品〕不方便的經驗：你當時要做什麼？哪個動作卡住？", "當時你希望能順利做到什麼？"],
        unused: ["我看過別人用〔產品〕的時候，遇到什麼麻煩？", "如果可以問使用者，我最想問什麼？", "我猜他們會在意什麼？"] },
      { id: "2-7", type: "cards", time: "15–19 分", title: "唸心聲卡、抽角色卡、整理需求", scope: "g", slot: "2-7a", slot2: "2-7b" },
      { id: "2-8", type: "aicompare", time: "19–25 分", title: "AI 也列一份，比比看", scope: "g", slot: "2-8", linger: true,
        prompt: "我們想改良〔產品〕。不同的人使用〔產品〕時，各會有什麼需求？只列 6 條，每條格式是「誰：需要什麼」，不要開頭和結尾的說明。" },
      { id: "2-9a", type: "tricolor", time: "25–31 分", title: "三色牌・第 1 句", publish: true, sample: true,
        quote: "只能用一隻手的人，需要能自己把卡片從卡套抽出來、夾上迴紋針，再插回去，不用別人幫忙。", evidence: { kind: "glove", text: "本班手套挑戰：「卡套抽卡、夾紅色迴紋針」第一輪、第二輪各有幾組卡住，卡在哪裡" } },
      { id: "2-9b", type: "tricolor", time: "25–31 分", title: "三色牌・第 2 句", publish: true, sample: true,
        quote: "女生都喜歡粉紅色、有可愛圖案的水壺。", evidence: { kind: "wall", text: "本班心聲牆：有沒有人提到顏色、圖案？", words: ["顏色", "色", "圖案", "粉", "可愛", "外觀", "造型", "樣式", "樣子", "好看", "醜"] } },
      { id: "2-9c", type: "tricolor", time: "25–31 分", title: "三色牌・第 3 句", publish: true, sample: true,
        quote: "上班族比較喜歡大容量的水壺。", evidence: { kind: "text", text: "2-1 的新聞：有人的媽媽上班用 120 毫升的小保溫瓶帶冰塊；我們班沒有上班族的心聲卡。" } },
      { id: "2-9d", type: "tricolor", time: "備用句", title: "三色牌・備用句", publish: true, sample: true, optional: true,
        quote: "長輩不太會用新東西，所以不用考慮他們。", evidence: { kind: "text", text: "2-1 的新聞：洗腎的長輩也在用小保溫瓶。" } },
      { id: "2-10", type: "pickone", time: "25–31 分（彈性）", title: "最值得討論的一條", scope: "g", slot: "2-10", optional: true },
      { id: "2-11", type: "info", time: "31–40 分", title: "使用者和目標客群", img: "meme6", imgFirst: "meme6a",   // imgFirst：還沒揭曉前先放沒有標籤的圖，第一步才換成有標籤的
        ask: "同一本卡冊，為什麼有人覺得是寶，有人覺得很貴？如果你們要改造卡冊，要做給誰？",
        pair: [["使用者", "範圍很廣，所有可能用到這個產品的人"], ["目標客群", "依年齡、使用情境、習慣等特性分類後，你最想服務的那一群"]], foot: "課本 p.41" },
      { id: "2-12", type: "form", time: "31–40 分", title: "我們的目標客群", scope: "g", slot: "2-12",
        fields: [
          { key: "target", kind: "text", label: "1. 我們的〔產品〕主要做給", placeholder: "例如：每天騎腳踏車上學的國中生" },
          { key: "basis", kind: "text", label: "2. 我們是依什麼特性分的", placeholder: "例如使用情境、年齡、習慣" },
          { key: "needs", kind: "list3", label: "3. 下節問卷想確認的 3 個需求" }
        ], card: ["target", "basis", "needs"] },
      { id: "2-13", type: "feedback", time: "40–45 分", title: "課堂回饋二", private: true,
        questions: [
          "我發現的一個使用者需求，以及我怎麼知道的（哪一張卡、手套挑戰，還是其他？）",
          "上面是 AI 幫你們組列的需求。挑一條你相信的、一條你還不相信的，各說為什麼。",
          "這節我用 AI 做了什麼？"
        ],
        // 灰字只給句型，不給內容；2-8 的 AI 條列和顏色會顯示在題目上方
        hints: ["＿＿的人，在＿＿的時候，需要＿＿。我是從＿＿知道的。", "我相信第＿條，因為……\n我還不相信第＿條，因為……", "我們請 AI ＿＿，然後我們＿＿。"],
        // 題目下方固定顯示的範例：故意換成卡冊以外的情境，看得懂格式但抄不到答案
        examples: ["例：一手撐著傘的人，在從書包拿東西的時候，需要拉鍊一手就拉得開。我是從心聲卡知道的。"],
        ref: "2-8" }
    ]
  },
  /* ===== 四學新版（依〈四節課教案_四學範例格式版〉） ===== */
  11: {
    ch: 1, v2: true,
    title: "第 1 節｜挑戰一 產品設計流程（新版）",
    chip: "第 1 節・挑戰一｜產品設計流程",
    book: "課本 p.32–36",
    cycles: ["循環一　六個階段是什麼（0–20 分）", "循環二　評估 AI，規劃自己的產品（20–45 分）"],
    agenda: ["梗圖投票：這是誰的問題？", "自己讀：做一款遊戲的六張卡", "排序賽：先自己排，再組內比對", "找出 AI 計畫的錯", "選定要改造的產品"],
    usesAI: false,
    slots: ["1-5", "1-7", "1-8", "1-8r"],
    pages: [
      { id: "1-0", type: "login", time: "上課前", title: "你每天用的東西，是怎麼被設計出來的？", sub: "九年級生活科技｜第二章 產品設計的流程・第 1 節 挑戰一（課本 p.32–36）" },
      { id: "1-0r", type: "roles", time: "備用（說明送出代表）", optional: true, title: "這節的送出代表", sub: "每節換人；其他人是組員，每一題都有自己負責的部分" },
      { id: "1-plan", type: "survey", time: "課前", optional: true, title: "自主學習規劃單", private: true,
        sub: "單元開始前填，約 3 分鐘；只有老師看得到",
        items: [
          { key: "conf", kind: "radio", label: "1. 根據七、八年級學過設計流程的經驗，你對於完成本單元的信心程度有多少？",
            options: ["5 成，我覺得我之前沒有學好；我會找機會趕快跟上。", "7 成，我先備知識還不錯，但我對這次課程沒有信心。", "9 成，我覺得這部分我應該有能力可以自己學好。"] },
          { key: "verify", kind: "text", label: "2. 本單元會用 Gemini 幫忙列需求、擬問卷、分析產品系統。除了課本和課堂網站，你打算用哪些方法確認 AI 說的對不對？", placeholder: "例如：問家人、自己觀察、上網找兩個來源比對……" },
          { key: "how", kind: "check", label: "3. 你會採用哪些方法進行預習或複習呢？（可複選）",
            options: ["我下課會用 5–10 分鐘翻課本當節的頁數。", "我會回課堂網站，看自己和別組的作答。", "我會檢視 WSQ 學習單填寫狀況，並參考 Q 牆上同學的提問。", "我會觀察身邊的人怎麼使用我們這組的產品。", "遇到不懂的地方，我會詢問老師或組員。"] },
          { key: "role", kind: "radio", label: "4. 這四節課你最想試試哪一個組內角色？", options: ["送出代表（拿平板操作、送出）", "AI 操作員（第 2 節起把問題貼給 Gemini）", "都可以"] }
        ] },
      // ── 循環一　六個階段是什麼（0–21 分）
      { id: "1-1a", type: "vote", cycle: 1, mode: "導學", time: "0–4 分", title: "這是誰的問題？", caption: "珍珠卡在吸管裡", img: "meme7", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1b", type: "vote", cycle: 1, mode: "導學", time: "0–4 分", title: "這是誰的問題？", caption: "手搖飲：期望 vs 現實", img: "meme1", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1c", type: "vote", cycle: 1, mode: "導學", time: "0–4 分", title: "這是誰的問題？", caption: "無線耳機又掉一隻", img: "meme2", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1d", type: "vote", cycle: 1, mode: "導學", time: "0–4 分", title: "這是誰的問題？", caption: "USB 為什麼要轉三次？", img: "meme8", revealImg: "usbc", revealCaption: "後來的 USB-C：正反都能插", options: ["使用者的問題", "設計的問題"] },
      { id: "1-1e", type: "vote", cycle: 1, mode: "導學", time: "0–4 分", title: "這是誰的問題？", caption: "這扇門到底要推還是拉？", img: "meme3", options: ["使用者的問題", "設計的問題"] },
      { id: "1-3w", type: "wsq", cycle: 1, mode: "自學", time: "4–8 分", title: "自己讀：做一款遊戲 ≈ 設計一個產品", sub: "翻六張卡，對照課本 p.33–36 的手機例子",
        cards: GAME_CARDS, defs: true, book: "課本 p.33–36",
        // 2026-12-12 精簡：六個階段的順序留給 1-5p、1-5 排；原本的 w1、w2、s2、s3、q2 拿掉，保留的欄位代號不變，舊作答對得上
        sections: [
          { tag: "W", title: "看一看", task: "翻下面六張卡，對照課本 p.33–36 的手機例子。",
            items: [
              { key: "w3", kind: "text", label: "實體產品為什麼要先「試產」，再「量產」？", placeholder: "因為……" }
            ] },
          { tag: "S", title: "寫一寫", task: "選一個你最有把握的階段，用自己的話寫它要做什麼。",
            items: [
              { key: "s1", kind: "stagepair", label: "我最有把握的階段" }
            ] },
          { tag: "Q", title: "問一問", task: "有看不懂的地方，可以寫下來問老師。",
            items: [
              { key: "q1", kind: "area", qwall: true, optionalItem: true, label: "你還想問什麼？（會貼到 Q 牆，不顯示座號）", placeholder: "例如：為什麼……？" }
            ] }
        ] },
      { id: "1-3", type: "reveal", cycle: 1, mode: "導學", optional: true, time: "備用（全班對答案）", title: "做一款遊戲 ≈ 設計一個產品", sub: "只是比喻，最後要回到課本定義",
        left: "做遊戲", right: "課本階段", rows: GAME_CARDS },
      { id: "1-4", type: "info", cycle: 1, mode: "導學", optional: true, time: "備用（全班對答案）", title: "課本怎麼說：以手機為例", foot: "課本 p.34–36", defs: true },
      { id: "1-5p", type: "presort", cycle: 1, mode: "共學", time: "8–16 分", title: "排序賽・第一步：我先自己排", sub: "每人先自己排 1 分鐘，再和組員比對",
        help: "點名稱卡放進下一格。排好按「送出」，只有你和老師看得到；等一下拿平板和組員比對，排得不一樣的位置要說出課本依據。" },
      { id: "1-5", type: "sort", cycle: 1, mode: "共學", time: "8–16 分", title: "排序賽・第二步：全組比對", scope: "g", slot: "1-5", publish: true, noSpeed: true,
        help: "把剛才每個人排的拿出來比。排得不一樣的位置，每個人都要說出課本哪一句，全組同意了，送出代表再送出。不比速度；每組兩次機會。" },
      { id: "1-6q", type: "qwall", cycle: 1, mode: "導學", optional: true, time: "備用（回答 Q 牆）", title: "Q 牆：回答大家最想問的", from: "1-3w", sub: "先回答最多人問的 1～2 題" },
      { id: "1-6", type: "vote", cycle: 1, mode: "導學", time: "16–20 分", title: "改良案例：御飯糰的切線", img: "meme9", publish: true,
        intro: "先看課本 p.35 改造畚箕：發現畚箕不貼地、灰塵掃不起來的問題 → 畫草圖、查有沒有類似產品 → 想能不能搭配掃把 → 確認尺寸與材料 → 做原型試用再修改 → 小量生產找缺點。",
        question: "設計新包裝時，發現「包裝很難撕」，是哪個階段要做的事？", options: STAGES },
      // ── 循環二　評估 AI，規劃自己的產品（21–45 分）
      { id: "1-7", type: "judge", cycle: 2, mode: "共學", time: "20–30 分", title: "找出 AI 的錯：應援棒設計計畫", sub: "應援棒：演唱會時粉絲手上的發光棒",
        scope: "g", slot: "1-7", publish: true, sample: true, claim: { what: "列", minutes: 2 },
        rows: [
          ["規劃", "先決定應援棒的燈要用哪一種 LED 零件。"],
          ["概念發展", "畫出造型草圖，看看市面上的應援棒長什麼樣子。"],
          ["系統整體設計", "調查粉絲在演唱會上，拿應援棒最常遇到什麼困擾。"],
          ["細部設計", "讓應援棒變得很好用。"],
          ["測試修正", "請粉絲試用，看握感和亮度，有問題就修改。"],
          ["試產量產", "設計手機 App，讓應援棒跟著音樂一起變色。"]
        ] },
      { id: "1-2", type: "wall", cycle: 2, mode: "共學", time: "30–41 分", title: "便利貼牆：你最崩潰的一次", sub: "等一下直接當選產品的素材",
        prompt: "寫一句你用東西最崩潰的一次", placeholder: "例如：什麼東西、發生什麼事", max: 80 },
      { id: "1-8", type: "form", cycle: 2, mode: "共學", time: "30–41 分", title: "選一個你們要改造的產品", scope: "g", slot: "1-8", claim: { what: "階段" },
        fields: [
          { key: "product", kind: "product", label: "1. 我們要改造的產品" },
          { key: "pain", kind: "text", label: "2. 這個產品最不方便的情況是（一句）", placeholder: "例（畚箕）：掃教室角落時，畚箕不貼地，灰塵一直跑到底下" },
          { key: "stages", kind: "stages", label: "3. 六個階段，我們各打算做什麼（每格一句）",
            // 例子用課本 p.35 的畚箕（1-6 剛講過、不在可選產品裡），避免選水壺的組照抄
            note: "每人認領 1～2 個階段先想好，輪流說給組員聽；送出代表把六格念一遍，大家同意再送出。格子裡的灰字例子是課本 p.35 的畚箕，請換成你們自己的產品來寫。",
            hints: [
              ["要找出誰用、哪裡不方便？要問誰？", "例（畚箕）：問家人掃地時哪一步最煩，發現畚箕不貼地"],
              ["可以想出哪些點子？市面上有類似的嗎？", "例（畚箕）：畫 3 種畚箕前緣的草圖，查有沒有類似產品"],
              ["除了產品本身，還要搭配什麼？", "例（畚箕）：要不要能和掃把扣在一起收納"],
              ["要決定哪些尺寸、材料？", "例（畚箕）：決定前緣要多薄、用哪一種塑膠"],
              ["做出樣品後，找誰試？看什麼？", "例（畚箕）：請值日生掃教室角落，看灰塵會不會跑到底下"],
              ["先做多少個？給誰試用？", "例（畚箕）：先做 20 個給各班試用一週，再修改"]
            ] }
        ], card: ["product", "pain"] },
      { id: "1-8r", type: "rubric", cycle: 2, mode: "互學", optional: true, time: "備用（時間夠再做）", title: "幫隔壁組看六階段計畫", scope: "g", slot: "1-8r", target: "1-8", publish: true,
        sub: "只用來回饋、不計分；收到的組自己決定要不要改",
        items: ["階段放對", "說得具體", "對準問題"],
        suggest: "如果是我，我會把……改成……" },
      { id: "1-9", type: "feedback", cycle: 2, mode: "自學", time: "41–45 分", title: "課堂回饋一", private: true,
        questions: [
          "如果把設計產品比喻成做遊戲，哪一個階段最常被跳過？會發生什麼事？",
          "上面是 AI 寫的應援棒計畫。挑一列 AI 放錯階段的，說說它應該放在哪個階段，為什麼。"
        ],
        hints: ["", "第＿列，AI 放在＿＿，應該放在＿＿，因為……"],
        ref: "1-7" }
    ]
  },
  12: {
    ch: 2, v2: true,
    title: "第 2 節｜挑戰二 重視同理心的需求分析（新版）",
    chip: "第 2 節・挑戰二｜重視同理心的需求分析",
    book: "課本 p.37–41",
    cycles: ["循環一　從使用者身上找需求（0–24 分）", "循環二　用證據評估 AI，訂出目標客群（24–45 分）"],
    agenda: ["手套挑戰與自己讀課本", "心聲卡、整理需求", "AI 也列一份，比比看", "三色牌：這句有根據嗎？", "決定目標客群"],
    usesAI: true,
    slots: ["2-6", "2-7a", "2-7b", "2-7x", "2-8", "2-10", "2-12"],
    pages: [
      { id: "2-0", type: "login", time: "上課前", title: "為什麼會有人買這個？", sub: "九年級生活科技｜第二章 產品設計的流程・第 2 節 挑戰二（課本 p.37–41）" },
      { id: "2-0r", type: "roles", time: "備用（說明送出代表）", optional: true, title: "這節的送出代表和 AI 操作員", sub: "每個人都要說一次自己的想法" },
      // ── 循環一　從使用者身上找需求（0–23 分）
      { id: "2-1", type: "wall", cycle: 1, mode: "導學", time: "0–2 分", title: "迷你保溫瓶「喝２口就沒了」到底誰會買？",
        source: "食尚玩家（TVBS），〈迷你保溫瓶「喝２口就沒了」到底誰會買？過來人曝超強用途：在台灣用很適合〉，2025 年 10 月 27 日",
        img: "miniBottle", sub: "只能裝 120 毫升（約半杯水）", prompt: "你覺得誰會買？寫一句", placeholder: "＿＿＿的人，在＿＿＿的時候會用", max: 60,
        revealTitle: "揭曉：網友說的用途",
        lines: [
          "出國帶著用，旅館的杯子不知道乾不乾淨",
          "冬天裝熱水，小口小口喝剛剛好",
          "洗腎的長輩要限制喝水，口乾時喝一點潤喉",
          "有人的媽媽上班用它帶冰塊，因為公司沒有冰箱",
          "台灣飲水機很多，隨時可以補水，不用扛一、兩公升"
        ] },
      { id: "2-2p", type: "info", cycle: 1, mode: "共學", time: "2 分", title: "手套挑戰：先把道具準備好", sub: "每組一套道具", lines: GLOVE_PREP },
      { id: "2-2", type: "glove", cycle: 1, mode: "共學", time: "2–9 分", title: "手套挑戰", publish: true, assign: true },
      { id: "2-3", type: "info", cycle: 1, mode: "導學", time: "2–9 分", title: "換到使用者的位置看", img: "meme10", panels: ["設計師看到的", "躺著的寶寶看到的"] },
      { id: "2-4w", type: "wsq", cycle: 1, mode: "自學", time: "9–13 分", title: "自己讀：設計者怎麼知道使用者要什麼？", sub: "讀課本 p.38–39，自己判斷，再看投影對答案",
        book: "課本 p.38–39",
        sections: [
          { tag: "W", title: "看一看", task: "閱讀課本 p.38–39，找出解答。",
            items: [
              { key: "w1", kind: "text", label: "1. 了解使用者需求的三種方法", placeholder: "＿＿、＿＿、＿＿" },
              { key: "w2", kind: "choice", label: "2. 手套挑戰中，觀察員做的是哪一種方法？", options: METHODS },
              { key: "w3", kind: "choice", label: "3. 把各組結果統計成長條圖，屬於哪一種方法？", options: METHODS }
            ] },
          { tag: "S", title: "寫一寫", task: "用自己的話回答，時間不夠可以先不寫。",
            items: [
              { key: "s1", kind: "area", optionalItem: true, label: "1. 「同理心」在產品設計裡是什麼意思？" },
              { key: "s2", kind: "area", optionalItem: true, label: "2. 長條圖只告訴我們「哪個動作常卡住」。要知道為什麼卡住、要怎麼改，還需要用哪一種方法？為什麼？" }
            ] },
          { tag: "Q", title: "問一問", task: "有看不懂的地方，可以寫下來問老師。",
            items: [
              { key: "q1", kind: "area", qwall: true, optionalItem: true, label: "你還想問的一個問題（會貼到 Q 牆，不顯示座號）", placeholder: "例如：如果使用者自己也說不清楚，要怎麼……？" }
            ] }
        ] },
      { id: "2-4", type: "vote", cycle: 1, mode: "導學", time: "9–13 分", title: "設計者怎麼知道使用者要什麼？", publish: true,
        intro3: [["實地觀察", "看剛才卡住的動作：手指怎麼捏？卡片有沒有滑掉？"], ["訪談", "問操作的人：哪一步最吃力？當時想怎麼做？"], ["資料分析", "整理兩輪卡住的組數和觀察紀錄，找出常見困難。"]],
        foot: "課本 p.38–39",
        question: "長條圖統計了卡住的組數。只看數字，就知道卡套該怎麼修改嗎？", options: ["知道怎麼改", "還要觀察、問人"],
        lines: ["數字指出哪些操作常卡住，卻不能直接告訴我們原因或修改方法。", "綜合看到的動作、聽到的感受和紀錄，才能提出有根據的需求。"] },
      { id: "2-4q", type: "qwall", cycle: 1, mode: "導學", optional: true, time: "備用（回答 Q 牆）", title: "Q 牆：大家想問的", from: "2-4w" },
      { id: "2-4-kin", type: "info", time: "備用案例", optional: true, title: "Microsoft Kin：有社群功能，為什麼還不夠？", kinTask: true },
      { id: "2-5", type: "info", cycle: 1, mode: "導學", time: "13–15 分", title: "想要的功能 ≠ 需求", story: true,
        lines: [
          "使用者說：「我要更大的水壺。」",
          "追問：「為什麼要更大？什麼時候會不夠？」",
          "他說：「下午常常沒水喝，又不想一直離開座位去裝水。」",
          "確認：「所以你是希望一整天在座位上都有水喝，對嗎？」「對！」",
          "需求：上課一整天的學生，在座位上也能隨時喝到足夠的水。",
          "先確認一天需要喝多少水、何時能補水，再比較加大容量或安排補水時機。做法要能解決剛才確認的困難。"
        ] },
      { id: "2-6", type: "voice", cycle: 1, mode: "自學", time: "15–18 分", title: "匿名心聲卡", sub: "投影只顯示內容，不顯示座號", slot: "2-6",
        used: ["我什麼時候會用〔產品〕？", "回想一次使用〔產品〕不方便的經驗：你當時要做什麼？哪個動作卡住？", "當時你希望能順利做到什麼？"],
        unused: ["我看過別人用〔產品〕的時候，遇到什麼麻煩？", "如果可以問使用者，我最想問什麼？", "我猜他們會在意什麼？"] },
      { id: "2-7", type: "cards", cycle: 1, mode: "共學", time: "18–24 分", title: "唸心聲卡、抽角色卡、整理需求", scope: "g", slot: "2-7a", slot2: "2-7b", claim: { what: "卡" } },
      { id: "2-7x", type: "needcheck", cycle: 1, mode: "互學", optional: true, time: "備用（時間夠再做）", title: "需求句互相檢查", scope: "g", slot: "2-7x", publish: true,
        sub: "選一條最有把握的需求給隔壁組檢查，也幫隔壁組檢查一條",
        checks: ["有寫「誰」和「什麼情況」", "是需求，不是做法", "有標來源"],
        suggest: "給對方一句建議" },
      // ── 循環二　用證據評估 AI，訂出目標客群（23–45 分）
      { id: "2-8", type: "aicompare", cycle: 2, mode: "共學", time: "24–29 分", title: "AI 也列一份，比比看", scope: "g", slot: "2-8", linger: true, claim: { what: "條" },
        prompt: "我們想改良〔產品〕。不同的人使用〔產品〕時，各會有什麼需求？只列 6 條，每條格式是「誰：需要什麼」，不要開頭和結尾的說明。" },
      { id: "2-9a", type: "tricolor", cycle: 2, mode: "互學", time: "29–34 分", title: "三色牌・第 1 句", publish: true, sample: true,
        quote: "只能用一隻手的人，需要能自己把卡片從卡套抽出來、夾上迴紋針，再插回去，不用別人幫忙。", evidence: { kind: "glove", text: "本班手套挑戰：「卡套抽卡、夾紅色迴紋針」第一輪、第二輪各有幾組卡住，卡在哪裡" } },
      { id: "2-9b", type: "tricolor", cycle: 2, mode: "互學", time: "29–34 分", title: "三色牌・第 2 句", publish: true, sample: true,
        quote: "女生都喜歡粉紅色、有可愛圖案的水壺。", evidence: { kind: "wall", text: "本班心聲牆：有沒有人提到顏色、圖案？", words: ["顏色", "色", "圖案", "粉", "可愛", "外觀", "造型", "樣式", "樣子", "好看", "醜"] } },
      { id: "2-9c", type: "tricolor", cycle: 2, mode: "互學", time: "時間夠再做", optional: true, title: "三色牌・第 3 句", publish: true, sample: true,
        quote: "上班族比較喜歡大容量的水壺。", evidence: { kind: "text", text: "2-1 的新聞：有人的媽媽上班用 120 毫升的小保溫瓶帶冰塊；我們班沒有上班族的心聲卡。" } },
      { id: "2-9d", type: "tricolor", cycle: 2, mode: "互學", time: "備用句", title: "三色牌・備用句", publish: true, sample: true, optional: true,
        quote: "長輩不太會用新東西，所以不用考慮他們。", evidence: { kind: "text", text: "2-1 的新聞：洗腎的長輩也在用小保溫瓶。" } },
      { id: "2-10", type: "pickone", cycle: 2, mode: "共學", time: "備用（彈性）", title: "最值得討論的一條", scope: "g", slot: "2-10", optional: true },
      { id: "2-11", type: "info", cycle: 2, mode: "導學", time: "34–36 分", title: "使用者和目標客群", img: "meme6", imgFirst: "meme6a",   // imgFirst：還沒揭曉前先放沒有標籤的圖，第一步才換成有標籤的
        ask: "同一本卡冊，為什麼有人覺得是寶，有人覺得很貴？如果你們要改造卡冊，要做給誰？",
        pair: [["使用者", "範圍很廣，所有可能用到這個產品的人"], ["目標客群", "依年齡、使用情境、習慣等特性分類後，你最想服務的那一群"]], foot: "課本 p.41" },
      { id: "2-12", type: "form", cycle: 2, mode: "共學", time: "36–42 分", title: "我們的目標客群", scope: "g", slot: "2-12",
        lead: "每人先提一個分群特性（例如使用情境、通勤方式、用多久），組員互相檢查「這是特性，還是刻板印象？」；3 個需求都要指得出 2-7 清單上的來源。",
        fields: [
          { key: "target", kind: "text", label: "1. 我們的〔產品〕主要做給", placeholder: "例如：每天騎腳踏車上學的國中生" },
          { key: "basis", kind: "text", label: "2. 我們是依什麼特性分的", placeholder: "例如使用情境、年齡、習慣" },
          { key: "needs", kind: "list3src", label: "3. 下節問卷想確認的 3 個需求（每條選出清單上的來源）" }
        ], card: ["target", "basis", "needs"] },
      { id: "2-13", type: "feedback", cycle: 2, mode: "自學", time: "42–45 分", title: "課堂回饋二", private: true,
        questions: [
          "我發現的一個使用者需求，以及我怎麼知道的（哪一張卡、手套挑戰，還是其他？）",
          "上面是 AI 幫你們組列的需求。挑一條你相信的、一條你還不相信的，各說為什麼。",
          "這節我用 AI 做了什麼？"
        ],
        // 灰字只給句型，不給內容；2-8 的 AI 條列和顏色會顯示在題目上方
        hints: ["＿＿的人，在＿＿的時候，需要＿＿。我是從＿＿知道的。", "我相信第＿條，因為……\n我還不相信第＿條，因為……", "我們請 AI ＿＿，然後我們＿＿。"],
        // 題目下方固定顯示的範例：故意換成卡冊以外的情境，看得懂格式但抄不到答案
        examples: ["例：一手撐著傘的人，在從書包拿東西的時候，需要拉鍊一手就拉得開。我是從心聲卡知道的。"],
        ref: "2-8" }
    ]
  }
};

/* 開課時列出的順序：舊版在前，新版在後 */
const LESSON_LIST = [1, 2, 11, 12];
// 選課、登入與分組可用摘要。上課頁與匯出仍只讀完整的 LESSONS。
function lessonInfo(n) { return LESSONS[n] || (typeof COURSE_INFO !== "undefined" ? COURSE_INFO[n] : undefined); }
function lessonCh(n) { const L = lessonInfo(n); return (L && L.ch) || n; }
function lessonV2(n) { return !!lessonInfo(n)?.v2; }
function lessonName(n) { const L = lessonInfo(n); return `第 ${(L && L.period) || lessonCh(n)} 節${lessonV2(n) ? "（新版）" : ""}`; }
/* 老師限定資料（lesson_private）：新版有自己的一份（v2- 開頭）就用新版的，沒有就和舊版共用（例如 1-5 排序答案）。
   notes 和老師自己改的 my_notes 也分開：新版的頁面代號前面加 v2-。 */
function privKey(n, id) { return lessonV2(n) ? "v2-" + id : id; }
function privGet(priv, n, id) {
  if (!priv) return undefined;
  if (lessonV2(n) && priv["v2-" + id] !== undefined) return priv["v2-" + id];
  return priv[id];
}

function pageById(lesson, id) { return (LESSONS[lesson]?.pages || []).find(p => p.id === id); }
function answerable(p) { if (typeof TOOLS !== "undefined" && TOOLS[p.type]) return !!TOOLS[p.type].answerable; return ["vote", "wall", "sort", "presort", "judge", "form", "rubric", "feedback", "survey", "wsq", "glove", "voice", "cards", "needcheck", "aicompare", "tricolor", "pickone"].includes(p.type); }
function productText(prod) { return prod ? (prod.choice === "其他" ? (prod.other || "其他") : prod.choice) : ""; }

// 雙欄迷因先看一側，由老師切換另一側；不提前顯示結論。
for (const p of [...LESSONS[1].pages, ...LESSONS[11].pages]) {
  if (["meme1", "meme2", "meme7"].includes(p.img)) p.panels = ["期望", "現實"];
  if (p.img === "meme3") p.panels = ["原本的門", "改良後的門"];
}
