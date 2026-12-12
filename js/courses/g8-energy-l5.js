/* Spin to Win 第 5 節（課程 805）。共用資料（能源卡、家電、句型…）在 g8-energy.js，這個檔要在它後面載入。 */
Object.assign(LESSONS, {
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
  }
});
