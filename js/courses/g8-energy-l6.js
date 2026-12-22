/* Spin to Win 第 6 節（課程 806）Contest。共用資料（CONTEST_RUBRIC…）在 g8-energy.js，這個檔要在它後面載入。
   講解頁是 type: "lesson"（js/tools/lesson.js），內容依簡報 p.116–121 與教案重寫：
   10 分鐘測試修正（p.117–118，附受風距離、行進速度兩項目標）、競賽前的評分標準表、收尾分享。
   Show Time（p.119–120）是 showtime 工具頁，投影畫面在 js/tools/showtime.js。 */

/* 簡報 p.117：受風距離、行進速度兩張評分小卡（等第文字取自 CONTEST_RUBRIC） */
const E6_LEVEL_EN = {
  wind: { A: "Spins at 120 cm", B: "Spins at 90 cm", C: "Spins at 60 cm", D: "Spins at 30 cm", E: "Does not spin" },
  speed: { A: "10 cm/s or more", B: "8–10 cm/s", C: "6–8 cm/s", D: "4–6 cm/s", E: "Under 4 cm/s" }
};
function e6Goals() {
  const card = (k, en, icon) => `<div class="e6-goal"><h4>${icon} <span class="bi"><span class="en">${en}</span><span class="zh">${CONTEST_RUBRIC[k].label}</span></span><span class="w">30%</span></h4>
    <ol>${CONTEST_RUBRIC[k].levels.map(([g, zh]) => `<li><i class="g${g}">${g}</i><span class="bi"><span class="en">${E6_LEVEL_EN[k][g]}</span>${zh !== E6_LEVEL_EN[k][g] ? `<span class="zh">${zh}</span>` : ""}</span></li>`).join("")}</ol></div>`;
  return card("wind", "Wind distance", "🌬️") + card("speed", "Speed", "🏎️");
}
function e6Fix(all) {
  const goals = `<div class="e6-goals">${e6Goals()}</div>`;
  return `<div class="e6-fix"><p class="e6-big">You have <b>10 mins</b> to try and fix….</p><p class="e6-zh">你們有 10 分鐘，測試並修正你的車……</p>${all ? goals : `<div class="ls-r" data-r="1">${goals}</div>`}</div>`;
}
/* 競賽前的評分標準表（四項 A–E，文字取自 CONTEST_RUBRIC）。用自訂表格（html 卡）才能控制欄寬，放得進一個投影畫面；
   受風距離只寫公分數，「在幾 cm 處受風轉動」寫在表頭 */
function e6Rubric() {
  const th = (en, zh, w) => `<th style="width:${w}%"><span class="bi"><span class="en">${en}</span><span class="zh">${zh}</span></span></th>`;
  const rows = ["A", "B", "C", "D", "E"].map((g, i) => `<tr><td><i class="g${g}">${g}</i></td>${["wind", "speed", "body", "fan"].map(k => {
    const lv = CONTEST_RUBRIC[k].levels[i];
    return `<td>${k === "wind" && lv[2] ? `${lv[2]} cm` : lv[1]}</td>`;
  }).join("")}</tr>`).join("");
  return `<table class="e6-rub"><thead><tr>${th("Grade", "等第", 9)}${th("Wind distance", "在幾 cm 處受風轉動・30%", 15)}${th("Speed", "行進速度・30%", 14)}${th("Car body", "車體結構", 29)}${th("Fan design", "風扇設計", 33)}</tr></thead><tbody>${rows}</tbody></table>`;
}

Object.assign(LESSONS, {
  806: {
    period: 6, title: "第 6 節｜Contest 逆風車競賽", chip: "Spin to Win・第 6 節｜Contest", book: EN_BOOK,
    agenda: ["Test & fix 測試修正", "Contest 競賽", "Show Time 用英文介紹作品"],
    usesAI: false, slots: ["e6-show"],
    /* 開課時可以帶入同一班第 5 節各組的扇葉設計（存進課堂狀態 state.fan[組別]），競賽計分板和 Show Time 會用到 */
    importFrom: { lesson: 805, page: "e5-fan", key: "fan", label: "帶入第 5 節的扇葉設計" },
    pages: [
      { id: "e6-0", type: "login", time: "上課前", title: "Spin to Win: Contest", sub: "八年級生活科技・雙語｜第 6 節 逆風車競賽" },

      { id: "e6-fix", type: "lesson", time: "0–12 分", title: "Test & Fix 測試修正", cards: [
        { kind: "cover", num: "06", en: "Contest", zh: "逆風車競賽" },
        { kind: "html", head: { en: "Test & Fix", zh: "測試修正" }, html: e6Fix(), reveal: 1, student: e6Fix(true),
          say: [{ en: "You have 10 minutes to try and fix your car.", zh: "有 10 分鐘測試和修正。" }],
          note: "先說任務，再揭曉兩項測試目標：受風距離、行進速度（簡報標示各加權 30%）。測試時朝 A 級努力。" },
        { kind: "big", head: { en: "Time starts now!", zh: "開始計時" }, icon: "⏱️",
          en: "10:00 — Try and fix your car.", zh: "10 分鐘：測試並修正你的車。",
          say: [{ en: "I can make it better by changing the fan.", zh: "我可以改扇葉讓它更好。" }],
          note: "按控制台底部「倒數」，投影右上角會出現紅底倒數。教案：巡視時提醒測試規格（風扇距離、齒輪比、扇葉角度、高度），並示範故障排除。" },
        { kind: "html", head: { en: "Contest Rules: How We Score", zh: "競賽評分標準" }, html: e6Rubric(), student: e6Rubric(),
          note: "競賽前說明規則。受風距離在 120／90／60／30 cm 處測；行進速度＝距離 ÷ 秒數。下一頁計分板把四項等第換成分數（A=5…E=1）加總排名。" }
      ] },

      { id: "e6-race", type: "contest", time: "12–35 分", title: "Contest Board 競賽計分板", sub: "老師登錄各組成績，自動換算等第並排名。",
        rubric: CONTEST_RUBRIC },
      { id: "e6-show", type: "showtime", time: "35–43 分", title: "Show Time 介紹我們的車", sub: "用句型介紹作品並錄一段短影片。空格大多已經自動帶入本組資料。",
        scope: "g", slot: "e6-show", contestPage: "e6-race" },

      { id: "e6-end", type: "lesson", time: "43–45 分", title: "Wrap-up 總結", cards: [
        { kind: "big", head: { en: "Share your feelings", zh: "分享心得" }, icon: "💬",
          en: "How do you feel about your car?", zh: "你對你的車有什麼感覺？",
          say: [{ en: "I feel proud about my car.", zh: "我對我的車感到驕傲。" }, { en: "I can make it better by changing the gear.", zh: "我可以改齒輪讓它更好。" }],
          note: "教案：請學生用簡單英文分享心得，再總評競賽結果（可以回到「競賽計分板」頁看排名）。" },
        { kind: "end", en: "That's All for Today.", zh: "大家做得很好！今天就到這裡，下課！" }
      ] }
    ]
  }
});

/* 第 6 節講解卡的樣式 */
if (typeof document !== "undefined" && document.head && document.createElement) {
  const st = document.createElement("style");
  st.textContent = `
.e6-fix { width: 100%; display: flex; flex-direction: column; gap: calc(1 * var(--u)); }
.e6-big { margin: 0; font-size: calc(4.6 * var(--u)); font-weight: 800; line-height: 1.4; color: var(--ink); }
.e6-big b { color: var(--red); }
.e6-zh { margin: 0; font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); color: var(--muted); }
.e6-goals { display: grid; grid-template-columns: 1fr 1fr; gap: calc(2.4 * var(--u)); margin-top: calc(.8 * var(--u)); }
.e6-goal { background: var(--white); border: 1px solid var(--line); border-radius: calc(1.4 * var(--u)); padding: calc(1.2 * var(--u)) calc(2 * var(--u)); box-shadow: 0 calc(.3 * var(--u)) calc(1.2 * var(--u)) rgba(0,0,0,.08); }
.e6-goal h4 { margin: 0 0 calc(.8 * var(--u)); font-size: calc(2.6 * var(--u)); display: flex; align-items: center; gap: calc(.8 * var(--u)); color: var(--green); }
.e6-goal h4 .bi { flex-direction: row; align-items: baseline; gap: calc(.8 * var(--u)); }
.e6-goal .w { margin-left: auto; background: var(--blue-soft); color: var(--blue); border-radius: 999px; padding: calc(.1 * var(--u)) calc(1 * var(--u)); font-size: max(.75em, 13px, var(--f18, 0px)); }
.e6-goal ol { list-style: none; margin: 0; padding: 0; display: grid; gap: calc(.6 * var(--u)); }
.e6-goal li { display: flex; align-items: center; gap: calc(1 * var(--u)); font-size: max(calc(2.1 * var(--u)), var(--f18, 0px)); }
.e6-goal li .bi { flex-direction: row; align-items: baseline; gap: calc(.8 * var(--u)); }
.e6-goal i, .e6-rub i { font-style: normal; font-weight: 800; color: #fff; width: calc(3 * var(--u)); height: calc(3 * var(--u)); border-radius: 50%; display: grid; place-items: center; flex: none; }
.e6-goal i.gA, .e6-rub i.gA { background: #2EAE5A; } .e6-goal i.gB, .e6-rub i.gB { background: #3B7DDD; } .e6-goal i.gC, .e6-rub i.gC { background: #E3B21E; } .e6-goal i.gD, .e6-rub i.gD { background: #EE7A28; } .e6-goal i.gE, .e6-rub i.gE { background: #E0443A; }
.e6-rub { width: 100%; table-layout: fixed; border-collapse: collapse; background: var(--white); font-size: max(calc(2 * var(--u)), var(--f18, 0px)); line-height: 1.25; }
.e6-rub th { background: var(--green); color: #fff; text-align: left; font-size: max(.95em, var(--f18, 0px)); }
.e6-rub th .bi .zh { color: #CFE3D7; }
.e6-rub th, .e6-rub td { padding: calc(.35 * var(--u)) calc(1 * var(--u)); border: 1px solid var(--line); vertical-align: middle; }
.e6-rub td:first-child { text-align: center; }
.e6-rub td:first-child i { margin: 0 auto; width: calc(3.2 * var(--u)); height: calc(3.2 * var(--u)); }
.e6-rub tbody tr:nth-child(even) td { background: #F6F9F7; }
@media (max-aspect-ratio: 3/2) {
  .e6-rub th, .e6-rub td { padding: calc(.2 * var(--u)) calc(.5 * var(--u)); line-height: 1.15; }
  .e6-rub th:nth-child(2), .e6-rub th:nth-child(3) { width: 19%; }
  .e6-rub th:first-child { width: 10%; }
}
/* 學生平板 */
.ls-s .e6-big { font-size: 1.4rem; }
.ls-s .e6-zh { font-size: 1rem; }
.ls-s .e6-goals { grid-template-columns: 1fr; gap: 10px; }
.ls-s .e6-goal { border-radius: 12px; padding: 10px 12px; }
.ls-s .e6-goal h4 { font-size: 1.05rem; }
.ls-s .e6-goal li { font-size: .95rem; }
.ls-s .e6-goal li .bi { flex-direction: column; gap: 0; }
.ls-s .e6-goal i, .ls-s .e6-rub td:first-child i { width: 26px; height: 26px; }
.ls-s .e6-rub { font-size: .85rem; }
.ls-s .e6-rub th, .ls-s .e6-rub td { padding: 4px 5px; }`;
  document.head.appendChild(st);
}
