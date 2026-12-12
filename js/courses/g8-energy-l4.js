/* Spin to Win 第 4 節（課程 804）。共用資料（能源卡、家電、句型…）在 g8-energy.js，這個檔要在它後面載入。 */
Object.assign(LESSONS, {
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
  }
});
