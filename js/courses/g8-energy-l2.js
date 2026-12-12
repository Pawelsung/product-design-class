/* Spin to Win 第 2 節（課程 802）。共用資料（能源卡、家電、句型…）在 g8-energy.js，這個檔要在它後面載入。 */
Object.assign(LESSONS, {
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
  }
});
