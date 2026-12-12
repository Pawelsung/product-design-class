/* Spin to Win 第 3 節（課程 803）。共用資料（能源卡、家電、句型…）在 g8-energy.js，這個檔要在它後面載入。 */
Object.assign(LESSONS, {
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
  }
});
