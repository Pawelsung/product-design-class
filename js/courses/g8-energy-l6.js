/* Spin to Win 第 6 節（課程 806）。共用資料（能源卡、家電、句型…）在 g8-energy.js，這個檔要在它後面載入。 */
Object.assign(LESSONS, {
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
