/* Spin to Win 第 1 節（課程 801）Meet Energy。共用資料（能源卡、例句、energyQuad…）在 g8-energy.js，這個檔要在它後面載入。
   講解頁是 type: "lesson"（js/tools/lesson.js），內容依簡報 p.1–36 與教案時間軸重寫；影片嵌入 YouTube 官方版，只播原本選的片段。 */
const E1_BINOCS = "Q0LBegPWzrg";   // Dr. Binocs〈Energy〉
const E1_MV = "btPv0-d3NbE";       // Energy〈星期五晚上 Friday Night〉官方 MV

Object.assign(LESSONS, {
  801: {
    period: 1, title: "第 1 節｜Meet Energy 認識能源", chip: "Spin to Win・第 1 節｜Meet Energy", book: EN_BOOK,
    agenda: ["What is energy? 能源是什麼", "Primary / Secondary・Renewable / Non-renewable", "能源分類快打 Energy Sort", "例句朗讀 Read Aloud"],
    usesAI: false, slots: [],
    pages: [
      { id: "e1-0", type: "login", time: "上課前", title: "Spin to Win: Meet Energy", sub: "八年級生活科技・雙語｜第 1 節 認識能源" },

      { id: "e1-prep", type: "lesson", time: "上課前", title: "Class Preparation 課前準備", cards: [
        { kind: "points", head: { en: "Class Preparation", zh: "課前準備" }, items: [
          { icon: "🪑", en: "Please settle down.", zh: "請安靜就座。" },
          { icon: "📄", en: "Take one learning sheet from the table.", zh: "從桌上拿一份學習單。" },
          { icon: "✏️", en: "Prepare your pen and pencil.", zh: "準備好你的原子筆和鉛筆。" },
          { icon: "💻", en: "Do NOT open your Chromebook yet.", zh: "先不要打開 Chromebook。" }
        ] },
        { kind: "cover", en: "Spin to Win", zh: "The Energy Challenge 能源挑戰", sub: "Living Technology 生活科技｜宋沛寰" },
        { kind: "flow", head: { en: "START. What we are going to learn", zh: "這六節課我們要學什麼" }, items: [
          { icon: "⚡", en: "01 Meet Energy", zh: "認識能源" },
          { icon: "🏠", en: "02 Where Energy Goes?", zh: "能源去哪了" },
          { icon: "🚗", en: "03 Headwind Car", zh: "逆風車與齒輪" },
          { icon: "🔧", en: "04 Assemble", zh: "組裝" },
          { icon: "🌀", en: "05 Fan Design", zh: "扇葉設計" },
          { icon: "🏁", en: "06 Contest", zh: "競賽" }
        ] }
      ] },

      { id: "e1-warm", type: "lesson", time: "0–4 分", title: "Warm-up: What do you see?", cards: [
        { kind: "cover", num: "01", en: "Meet Energy", zh: "認識能源" },
        { kind: "youtube", yt: E1_MV, music: true, label: "Energy〈星期五晚上〉官方 MV",
          ask: [{ en: "What do you see?", zh: "你看到什麼？" }, { en: "Did you hear the music?", zh: "你有聽到音樂嗎？" }],
          note: "放一小段 MV 就暫停，請學生用英文說看到、聽到什麼。最後揭曉：這個樂團的名字就叫 Energy！" }
      ] },

      { id: "e1-what", type: "lesson", time: "4–10 分", title: "What is Energy? 能源是什麼？", cards: [
        { kind: "big", head: { en: "So…… What is Energy?", zh: "所以……能量是什麼？" }, icon: "🤔",
          en: "Can you think of something that uses energy?", zh: "你能想到什麼東西會用到能量嗎？",
          note: "先讓學生舉例（手機、汽車、跑步的人……），再播影片。" },
        { kind: "youtube", head: { en: "Meet Energy", zh: "Dr. Binocs 告訴你能量是什麼" }, yt: E1_BINOCS, cc: true, label: "Dr. Binocs: Energy",
          ask: [{ en: "What is energy?", zh: "能量是什麼？" }],
          note: "開英文字幕播放；要中文字幕可以在影片右下角的設定裡選「自動翻譯」。" },
        { kind: "big", head: { en: "Meet Energy", zh: "能量的定義" }, icon: "⚡",
          en: "Energy is the ability to do work or cause change.", zh: "能量是做功或造成改變的能力。",
          say: [{ en: "Energy is the ability to do work or cause change.", zh: "能量是做功或造成改變的能力。" }] }
      ] },

      { id: "e1-types", type: "lesson", time: "10–17 分", title: "Types of Energy 能源的種類", cards: [
        { kind: "youtube", head: { en: "Renewable VS. Non-renewable", zh: "再生能源 vs. 非再生能源" }, yt: E1_BINOCS, start: 0, end: 56, cc: true, label: "Dr. Binocs（0:00–0:56）",
          ask: [{ en: "Which energy never runs out?", zh: "哪一種能源用不完？" }] },
        { kind: "youtube", head: { en: "Renewable VS. Non-renewable", zh: "再生能源 vs. 非再生能源" }, yt: E1_BINOCS, start: 158, end: 208, cc: true, label: "Dr. Binocs（2:38–3:28）",
          ask: [{ en: "Which energy can finish?", zh: "哪一種能源會用完？" }] },
        { kind: "youtube", head: { en: "Primary VS. Secondary", zh: "初級能源 vs. 次級能源" }, yt: E1_BINOCS, start: 57, end: 154, cc: true, label: "Dr. Binocs（0:57–2:34）",
          ask: [{ en: "Which energy comes from nature?", zh: "哪一種能源直接來自大自然？" }] },
        { kind: "vs", reveal: true,
          left: { icon: "♾️", en: "Renewable", zh: "再生能源", lines: [{ en: "Energy that never finishes.", zh: "用不完的能源" }, { en: "Unlimited", zh: "無限的" }] },
          right: { icon: "⏳", en: "Non-renewable", zh: "非再生能源", lines: [{ en: "Energy that can finish.", zh: "會用完的能源" }, { en: "Limited", zh: "有限的" }] },
          note: "先問學生：太陽能、煤，哪個會用完？再揭曉定義。" },
        { kind: "vs", reveal: true,
          left: { icon: "🌍", en: "Primary", zh: "初級能源", lines: [{ en: "Energy from nature.", zh: "直接來自大自然的能源" }] },
          right: { icon: "🏭", en: "Secondary", zh: "次級能源", lines: [{ en: "Energy we make from other energy.", zh: "由其他能源轉換製造出來的能源" }] } },
        { kind: "html", head: { en: "Primary・Secondary・Renewable・Non-renewable", zh: "能源分類四格圖" }, html: energyQuad("build"), reveal: 3,
          student: energyQuad("all"),
          note: "一格一格揭曉，邊揭曉邊問：Is the sun primary or secondary? Renewable or non-renewable?",
          say: [{ en: "Solar energy is a primary and renewable energy.", zh: "太陽能是一種初級且可再生的能源。" }] }
      ] },

      { id: "e1-sort", type: "energysort", time: "17–27 分", title: "Energy Sort 能源分類快打", sub: "每張卡分兩步：先判斷初級／次級，再判斷再生／非再生。10 分鐘內可以重玩，取最佳成績。",
        minutes: 10, cards: ENERGY_CARDS,
        rulesHTML: energyQuad("all") + `<p class="es-score">名次加分（取最佳成績）：<span><b>1–5 名</b> +5</span><span><b>6–10 名</b> +3</span><span><b>11–20 名</b> +2</span><span><b>20 名以後</b> +1</span></p>` },
      { id: "e1-read", type: "readaloud", time: "27–35 分", title: "Read Aloud 例句朗讀", sub: "排句子 → 聽示範 → 錄自己的聲音。各組派一位上台朗讀：黃 +1、綠 +2、粉 +3，自願加讀分數 ×2。",
        sentences: READ_SENTENCES },

      { id: "e1-review", type: "lesson", time: "35–40 分", title: "Conversion 轉換", cards: [
        { kind: "html", head: { en: "Primary → Conversion → Secondary", zh: "初級能源經過轉換，變成次級能源" }, html: energyQuad("conv"), reveal: 1,
          student: energyQuad("all"),
          say: [{ en: "Primary energy → conversion → secondary energy.", zh: "初級能源 → 轉換 → 次級能源。" }],
          note: "問：Coal → ? → Electricity（煤要經過發電廠才變成電）。" },
        { kind: "points", head: { en: "What did we learn?", zh: "今天學到什麼" }, reveal: true, items: [
          { icon: "⚡", en: "Energy = the ability to do work or cause change.", zh: "能量＝做功或造成改變的能力" },
          { icon: "🔁", en: "Primary → Conversion → Secondary", zh: "初級 → 轉換 → 次級" },
          { icon: "♻️", en: "Renewable VS. Non-renewable", zh: "再生 vs. 非再生" }
        ] }
      ] },

      { id: "e1-quiz", type: "lesson", time: "40–43 分", title: "Primary or Secondary?", cards: [
        { kind: "quiz", head: { en: "Primary or Secondary?", zh: "初級還是次級？" }, options: ["Primary", "Secondary"],
          note: "先讓全班舉手猜，再按「揭曉答案」，投影會念出答案句。", items: [
            { icon: "☀️", en: "Sunlight", zh: "陽光", ans: "Primary", say: { en: "Sunlight is a primary energy.", zh: "陽光是初級能源。" } },
            { icon: "🪨", en: "Coal", zh: "煤", ans: "Primary", say: { en: "Coal is a primary energy.", zh: "煤是初級能源。" } },
            { icon: "⚡", en: "Electricity", zh: "電", ans: "Secondary", say: { en: "Electricity is a secondary energy.", zh: "電是次級能源。" } },
            { icon: "⛽", en: "Gasoline", zh: "汽油", ans: "Secondary", say: { en: "Gasoline is a secondary energy.", zh: "汽油是次級能源。" } },
            { icon: "🫧", en: "Hydrogen (H₂)", zh: "氫氣", ans: "Secondary", say: { en: "Hydrogen is a secondary energy.", zh: "氫氣是次級能源。" } }
          ] }
      ] },

      { id: "e1-end", type: "lesson", time: "43–45 分", title: "Homework & Wrap-up 作業", cards: [
        { kind: "points", head: { en: "Next Lesson Preview: Homework", zh: "下節預告：回家作業" }, items: [
          { icon: "🏷️", en: "Check an appliance label at home.", zh: "查看家中電器的標示：瓦數／電壓" },
          { icon: "📸", en: "Take a photo or note it down.", zh: "拍照或記錄下來" }
        ] },
        { kind: "end", en: "That's All for Today.", zh: "今天就到這裡，下課！" }
      ] }
    ]
  }
});
