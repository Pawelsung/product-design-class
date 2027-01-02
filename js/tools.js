/* 工具外掛：新的頁面類型（例如雙語小工具）各自寫在 js/tools/ 下的一個檔案，用 registerTool 登記。
   學生端（student.js）和老師端（teacher.js：控制台＋投影）遇到不認得的頁面類型，就交給這裡登記的外掛。
   現有課程（產品設計）的頁面類型不經過這裡，所以加外掛不會影響舊課。

   registerTool(type, {
     answerable: true,      // 學生要作答：老師有「開始作答／結束作答」，進度會列出誰送出了
     publish: true,         // 老師有「公布」按鈕（x.published）
     student(p, api)        // → 學生畫面 HTML（字串）。同樣的狀態要產生同樣的字串，畫面才不會一直重畫
     studentClick(p, el, api)   // 學生點了 data-act="tool" 的元素；用 el.dataset 自己分辨（建議 data-op）
     studentMount(p, api)   // 學生畫面每次重畫後呼叫：掛計時器、動畫、錄音
     screen(p, x, api)      // → 投影畫面 HTML（x＝這一頁的狀態 state.pages[id]）
     screenMount(p, x, api) // 投影每次重畫後呼叫
     controls(p, x, api)    // → 老師控制台額外的按鈕區 HTML
     dock(p, x, api)        // → 上課時一直按的按鈕（底部主按鈕上面那一列）：一列的 HTML，或幾列的陣列。
                            //   一列有好幾個選項時改給 { name: "放大哪一組", html }，name 是讀螢幕的軟體念的這一列名稱
     teacherClick(p, el, api)   // 老師（控制台或投影）點了 data-act="tool" 的元素
     tally(p, api)          // → { all, done, empty }：誰該交、誰交了（不給就看有沒有送出；empty 是 all 為空時的說明）
     progress(p, api)       // → 控制台「作答進度」HTML（不給就用預設）
     summary(p, data)       // → CSV 一格文字
     detail(p, d)           // 選填 → 學習紀錄列印用的 HTML（d＝作答，可能是草稿）；沒寫就用 esc(summary)
     score(p, ctx)          // 選填 → { got, max, note, partial }，或 null（沒有客觀分數、資料看不懂）。給課程成績表、跨班對照用
                            //   partial: true＝沒做完或沒登錄完，分數會偏低；note 會寫進成績表的備註
                            //   ctx = { data, row, owner, g, seat, x, session }：data＝已送出的那一份作答、row＝整列、owner＝"g組別" 或 "p座號"、
                            //   g＝組別、seat＝座號（算在組上時是 null）、x＝這一頁的 state.pages[id]（沒有就是 {}）、session＝那一堂課
                            //   還沒送出時不會呼叫。滿分從教材 p 算，不用學生資料裡的。只能用 ctx，不能用 T（這支學生頁也會載入）
     scoreBy: "g"           // 選填：分數算在組上，但頁面沒寫 scope: "g"（目前只有 contest）。不看有沒有作答，一律呼叫 score，data 可能是 null
     scoreExtra(p, ctx)     // 選填 → { label, value } 或 null：另外列一欄、不加進合計的加分（沒有滿分，例如口說加分）。不看有沒有交，data 可能是 null
     demo(p, { seat, g, state })  // → 示範模式「模擬全班作答」用的一份範例資料（個人頁有 seat；小組頁只有 g）
     css: "..."             // 這個工具的樣式（自動加進頁面一次）；class 名稱請用工具名稱開頭，避免撞名
   })

   學生端 api（SAPI，student.js 建立）：
     api.S（座號 S.seat、組別 S.group、課堂 S.session）、api.val(p, part)、api.setVal(p, part, v)、
     api.save(p, part, send)、api.queueDraft(p, part)、api.render(force)、api.isOpen(p)、api.ps(p)＝這頁狀態、
     api.solo（課後頁：學生自己看，沒有老師在換頁；講解頁要整頁給看）、
     api.statusBox(p, part)、api.iAmRep(slot)、api.repSeat(slot)、api.repName(seat)＝句子裡的「 3 號」，沒代表時是「代表」、
     api.mySeats()、api.toast(msg)、api.server(p)
     個人作答 p.scope 不設；小組作答 p.scope = "g"、p.slot = 頁面代號（只有代表能送出）。
   老師端 api（TAPI，teacher.js 建立）：
     api.T、api.PS(id)、api.st()、api.patchState(fn)、api.pg(s, id)、api.act（open/end/publish/step/timer…）、
     api.gids()、api.groupsMap()、api.people(id)＝個人作答列、api.group(id, g)＝小組作答、api.seats()、
     api.seatGroup(seat)、api.toast(msg)、api.render(force)、api.teacherWrite(page, owner, part, value)、api.isScreen */

const TOOLS = {};
function registerTool(type, def) {
  TOOLS[type] = def;
  if (def.css && typeof document !== "undefined" && document.head) {
    const s = document.createElement("style"); s.dataset.tool = type; s.textContent = def.css; document.head.appendChild(s);
  }
}
/* 只放在這台平板的進度、成績、錄音（不進資料庫）：換人登入時要清掉，下一位才不會看到、聽到上一位的。
   用法：const G = toolLocal({});  需要另外收尾的傳函式：toolLocal(() => { … }); */
const TOOL_LOCAL = [];
function toolLocal(o) { TOOL_LOCAL.push(o); return o; }
function clearToolLocal() {
  TOOL_LOCAL.forEach(o => {
    if (typeof o === "function") { o(); return; }
    Object.keys(o).forEach(k => { const v = o[k], rec = v && (v.rec || v); if (rec && typeof rec.stop === "function") rec.stop(); delete o[k]; });
  });
}
function toolOf(p) { return p && TOOLS[p.type] || null; }

/* ---------- 共用小工具 ---------- */
const TT = {
  shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; },
  /* 英文在上、中文在下的雙語字卡 */
  bi(en, zh, cls) { return `<span class="bi ${cls || ""}"><span class="en">${esc(en)}</span>${zh ? `<span class="zh">${esc(zh)}</span>` : ""}</span>`; },
  /* 挑最自然的語音：Chrome／Chromebook 的「Google US English」等 Google 語音最優先，
     其次是 Natural／Enhanced 等高品質語音；Albert、Bad News 這類玩具聲音排最後，
     整台只剩玩具聲音時才會用到（有聲音總比沒聲音好）。 */
  pickVoice(lang) {
    try {
      const L = (lang || "en-US").replace("_", "-");
      const toy = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Wobble|Fred|Good News|Jester|Junior|Organ|Superstar|Ralph|Trinoids|Whisper|Zarvox|Grandma|Grandpa|Kathy|Rocko|Eddy|Flo|Reed|Sandy|Shelley|eSpeak/i;
      const score = v => {
        const n = v.name || "", l = (v.lang || "").replace("_", "-"); let s = 0;
        if (/^Google/i.test(n)) s += 100;
        if (/Natural|Neural|Online|Premium|Enhanced/i.test(n)) s += 80;
        if (/Samantha|Ava|Allison|Susan|Zoe|Nicky|Karen|Daniel|Moira|Serena/i.test(n)) s += 40;
        if (l === L) s += 20;
        if (toy.test(n)) s -= 300;
        return s;
      };
      const vs = speechSynthesis.getVoices().filter(v => (v.lang || "").replace("_", "-").startsWith(L.slice(0, 2)));
      return vs.sort((a, b) => score(b) - score(a))[0] || null;
    } catch (e) { return null; }
  },
  /* 瀏覽器內建語音念英文（Chromebook 上是 Google 語音）；沒有語音時安靜失敗 */
  speak(text, opts) {
    try {
      const o = opts || {}, u = new SpeechSynthesisUtterance(text);
      u.lang = o.lang || "en-US"; u.rate = o.rate || 0.95;
      const pick = TT.pickVoice(u.lang); if (pick) { u.voice = pick; u.lang = pick.lang; }
      speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
    } catch (e) { return false; }
  },
  speakBtn(text, label) { return `<button class="btn sm tt-say" data-act="toolsay" data-text="${esc(text)}" aria-label="播放：${esc(text)}">🔊 ${esc(label || "Listen")}</button>`; },
  /* 錄音：只存在這台平板的記憶體（不上傳）。rec.start() → rec.stop() 得到可播放的網址 */
  recorder() {
    let mr = null, chunks = [], url = null;
    return {
      get url() { return url; },
      get recording() { return !!(mr && mr.state === "recording"); },
      async start() {
        if (!navigator.mediaDevices || !window.MediaRecorder) throw Error("NO_MIC");
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunks = []; mr = new MediaRecorder(stream);
        mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        mr.start();
      },
      stop() {
        return new Promise(res => {
          if (!mr || mr.state !== "recording") return res(url);
          mr.onstop = () => { mr.stream.getTracks().forEach(t => t.stop()); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || "audio/webm" })); res(url); };
          mr.stop();
        });
      }
    };
  },
  /* 投影片圖片 */
  slide(n) { return `img/energy/s${String(n).padStart(3, "0")}.webp`; },
  /* 各組排行（投影用）：rows = [{ g, score, note }]，分數高的在前 */
  rankBoard(rows, unit) {
    const r = rows.slice().sort((a, b) => b.score - a.score);
    const max = Math.max(1, ...r.map(x => x.score));
    return `<div class="tt-rank">${r.map((x, i) => `<div class="tt-rank-row ${i === 0 && x.score > 0 ? "top" : ""}"><span class="n">${i + 1}</span><b>第 ${x.g} 組</b><div class="track"><div class="fill" style="width:${x.score / max * 100}%"></div></div><span class="v">${esc(String(x.score))}${unit ? " " + esc(unit) : ""}</span>${x.note ? `<span class="note">${esc(x.note)}</span>` : ""}</div>`).join("")}</div>`;
  },
  /* 個人分數 → 各組平均（組人數不同也公平）。scoreOf(row) 回傳數字或 null */
  groupAvg(rows, groupsMap, scoreOf) {
    const by = {};
    rows.forEach(r => { const seat = +r.owner.slice(1), g = groupsMap[seat]; const v = scoreOf(r); if (g && typeof v === "number") (by[g] = by[g] || []).push(v); });
    return Object.keys(groupSeats(groupsMap)).map(Number).map(g => { const a = by[g] || []; return { g, score: a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length * 10) / 10 : 0, note: `${a.length} 人` }; });
  }
};

/* 雙語課：老師控制台的「課室英語」抽屜（課程目錄裡的 classroomEnglish） */
function classroomEnglishBox(lesson) {
  const c = typeof courseOfLesson === "function" && courseOfLesson(lesson), ce = c && c.classroomEnglish;
  if (!ce) return "";
  const groups = {}; ce.teacher.forEach(([k, en, zh]) => (groups[k] = groups[k] || []).push([en, zh]));
  const row = (en, zh) => `<div class="ce-row">${TT.speakBtn(en, "")}<span>${TT.bi(en, zh)}</span></div>`;
  return `<details class="box ce" id="d-ce"><summary>課室英語 Classroom English</summary>${Object.entries(groups).map(([k, list]) => `<h4>${esc(k)}</h4>${list.map(([en, zh]) => row(en, zh)).join("")}`).join("")}<h4>學生用語 Students</h4>${ce.student.map(([en, zh]) => row(en, zh)).join("")}</details>`;
}

/* 🔊 按鈕：學生端、老師端都通用 */
if (typeof document !== "undefined") document.addEventListener("click", e => {
  const b = e.target.closest('[data-act="toolsay"]'); if (!b) return;
  e.stopPropagation(); TT.speak(b.dataset.text);
}, true);

/* ---------- 投影片頁（type: "slides"）：照原簡報的圖播放，老師按「下一張」 ----------
   p.slides = [投影片頁碼...]；p.video = { url, label }（選填，投影右上角出現播放影片的按鈕）；p.say = 這頁的英文句子（選填，學生平板可以點來聽） */
/* 圖片本身是整張簡報，只說得出是哪一頁的第幾張 */
function slideAlt(p, n) { return `${p.title ? p.title + "：" : ""}投影片第 ${p.slides.indexOf(n) + 1} 張`; }
registerTool("slides", {
  student(p, api) {
    const now = p.slides[Math.min(p.slides.length - 1, api.ps(p).step || 0)];
    return `${(api.solo ? p.slides : [now]).map(n => `<img class="sl-img" src="${TT.slide(n)}" alt="${esc(slideAlt(p, n))}">`).join("")}${p.say ? `<div class="sl-say">${p.say.map(s => `<div class="sl-line">${TT.speakBtn(s.en, "")}<span>${TT.bi(s.en, s.zh)}</span></div>`).join("")}</div>` : ""}<p class="small muted">${api.solo ? "這是上課講過的內容。" : "跟著投影看，老師會換下一張。"}</p>`;
  },
  screen(p, x) {
    const i = Math.min(p.slides.length - 1, x.step || 0), n = p.slides[i];
    return `<div class="sl-wrap"><img class="sl-big" src="${TT.slide(n)}" alt="${esc(slideAlt(p, n))}">${p.video ? `<a class="sl-video" href="${esc(p.video.url)}" target="_blank" rel="noopener">▶ ${esc(p.video.label || "播放影片")}</a>` : ""}</div>`;
  },
  screenMount(p, x) {
    // 先載入下一張，換頁不會等
    const i = (x.step || 0) + 1; if (p.slides[i]) { const im = new Image(); im.src = TT.slide(p.slides[i]); }
  },
  controls(p, x) {
    const i = Math.min(p.slides.length - 1, x.step || 0);
    return `<div class="t-sec"><h3>投影片 ${i + 1} / ${p.slides.length}</h3><div class="sl-thumbs" role="group" aria-label="投影片">${p.slides.map((n, k) => `<button data-act="step" data-v="${k}" aria-pressed="${k === i}"><img src="${TT.slide(n)}" alt="第 ${k + 1} 張" loading="lazy"></button>`).join("")}</div>${p.video ? `<p class="small"><a href="${esc(p.video.url)}" target="_blank" rel="noopener">▶ ${esc(p.video.label || "播放影片")}（在這台開）</a></p>` : ""}</div>`;
  },
  css: `
.sl-img { width: 100%; border-radius: 12px; border: 1px solid var(--line); background: #fff; display: block; }
.sl-say { display: grid; gap: 8px; margin: 12px 0; }
.sl-line { display: flex; gap: 10px; align-items: center; background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; }
.sl-wrap { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
.sl-big { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: calc(.6 * var(--u)); box-shadow: 0 2px 12px rgba(0,0,0,.12); }
.sl-video { position: absolute; top: calc(1 * var(--u)); right: calc(1 * var(--u)); background: var(--red); color: #fff; text-decoration: none; font-weight: 700; border-radius: 999px; padding: calc(.5 * var(--u)) calc(1.2 * var(--u)); font-size: calc(1.2 * var(--u)); }
.sl-thumbs { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
.sl-thumbs button { flex: 0 0 auto; border: 2px solid transparent; border-radius: 8px; padding: 0; background: none; }
.sl-thumbs button[aria-pressed="true"] { border-color: var(--green); }
.sl-thumbs img { width: 96px; height: 54px; object-fit: cover; border-radius: 6px; display: block; }
.bi { display: inline-flex; flex-direction: column; line-height: 1.25; }
.bi .en { font-weight: 700; }
.bi .zh { font-size: .85em; color: var(--muted); }
.tt-say { white-space: nowrap; }
.ce h4 { margin: 10px 0 4px; color: var(--muted); font-size: .85rem; }
.ce-row { display: flex; gap: 8px; align-items: center; padding: 3px 0; }
.tt-rank { display: grid; gap: calc(.6 * var(--u)); }
.tt-rank-row { display: grid; grid-template-columns: calc(2.4 * var(--u)) calc(7 * var(--u)) 1fr auto auto; gap: calc(1 * var(--u)); align-items: center; font-size: calc(1.5 * var(--u)); }
.tt-rank-row .n { font-family: var(--mono); color: var(--muted); }
.tt-rank-row .track { background: var(--card); border-radius: 999px; height: calc(1.4 * var(--u)); overflow: hidden; }
.tt-rank-row .fill { background: var(--green-2); height: 100%; border-radius: 999px; transition: width .4s; }
.tt-rank-row.top .fill { background: var(--gold); }
.tt-rank-row .v { font-family: var(--mono); font-weight: 700; }
.tt-rank-row .note { color: var(--muted); font-size: .7em; }
`
});

/* 語音清單是非同步載入的：先叫一次，第一次按「播放」就能選到 Google 語音 */
try { speechSynthesis.getVoices(); speechSynthesis.addEventListener("voiceschanged", () => speechSynthesis.getVoices()); } catch (e) {}
