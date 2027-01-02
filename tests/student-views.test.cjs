/* 學生畫面的文字（js/student-views.js 的通用題型、js/tools.js、js/tools/lesson.js）：
   登入與選座號、還沒開始／作答中／老師收件後／公布後各看到什麼、誰能操作、講解卡揭曉到哪裡。
   送出按鈕與送出的參數在 student-submit.test.cjs；草稿、斷線、換人在 student-drafts、student-quick-wins。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, createEnv, NETWORK } = require("./helpers/env.cjs");

const STAGES = ["規劃", "概念發展", "系統整體設計", "細部設計", "測試修正", "試產量產"];

/* 開一間課堂，seat 號學生已登入。回傳 { room, s } */
async function student(lesson, page, pageState, o = {}) {
  const room = o.room || classroom(Object.assign({ lesson, page, pageState: pageState || {}, seats: 6 }, o.classroom));
  const s = await openStudent({ room, seat: o.seat || 1 });
  return { room, s };
}
/* 老師改這一頁的狀態，學生下一次輪詢（1.5 秒）後看到 */
async function teacherSets(room, s, page, pageState) {
  room.patch(state => { state.pages[page] = pageState; });
  await s.tick(1500);
}
const disabledOf = (s, sel) => s.$$(sel).map(el => el.disabled);
/* 只載入程式、不連線的分頁：直接呼叫 TT、TOOLS 裡的函式 */
function bare() {
  const env = createEnv({ page: "student", before(e) { e.rpc.fallback(NETWORK); } });
  env.loadAllCourses();
  return env;
}

/* ---------- 登入前 ---------- */

test("輸入課堂代碼：只留數字、最多四碼，滿四碼才能按下一步；按 Enter 等於按下一步", async () => {
  const room = classroom({ lesson: 1, page: "1-0", seats: 6 });
  const s = await openStudent({ room, join: false, search: "" });
  assert.match(s.text(), /課堂登入/);
  assert.match(s.text(), /輸入投影上的課堂代碼（4 位數）/);
  await s.type("#code-in", "1a2");
  assert.equal(s.$("#code-in").value, "12");
  assert.equal(s.$('[data-act="code"]').disabled, true);
  // 不滿四碼按 Enter：按鈕不能按，所以不會去查課堂
  await s.key("#code-in", "Enter");
  assert.deepEqual(s.rpc.of("lesson_poll"), []);
  await s.type("#code-in", "12-345");
  assert.equal(s.$("#code-in").value, "1234");
  assert.equal(s.$('[data-act="code"]').disabled, false);
  await s.key("#code-in", "Enter");
  await s.flush();
  assert.equal(s.rpc.last("lesson_poll").p_code, "1234");
  assert.match(s.text(), /輸入你的座號/);
  assert.equal(s.storage.local.getJSON("lesson-code"), "1234");
});

test("選座號：只列今天出席的座號；打了不在名單上的座號不能登入；點座號或打字都會標出選到的那一個", async () => {
  const room = classroom({ lesson: 1, page: "1-0", groups: { 1: 1, 2: 1, 4: 2, 7: 2 } });
  const s = await openStudent({ room, join: false, device: "tablet-x" });
  assert.match(s.text(), /課堂代碼 1234・輸入座號後按 Enter/);
  assert.match(s.text(), /找不到座號？請老師確認今天的出席名單。/);
  assert.deepEqual(s.$$('[data-act="chooseseat"]').map(b => b.textContent), ["1", "2", "4", "7"]);
  assert.equal(s.$('[data-act="join"]').disabled, true);
  await s.type("#seat-in", "3"); // 3 號今天沒來
  assert.equal(s.$('[data-act="join"]').disabled, true);
  await s.type("#seat-in", "7號");
  assert.equal(s.$("#seat-in").value, "7");
  assert.equal(s.$('[data-act="join"]').disabled, false);
  assert.deepEqual(s.$$('[data-act="chooseseat"]').map(b => b.getAttribute("aria-pressed")), ["false", "false", "false", "true"]);
  await s.click('[data-act="chooseseat"][data-v="4"]');
  assert.equal(s.$("#seat-in").value, "4");
  assert.deepEqual(s.$$('[data-act="chooseseat"]').map(b => b.getAttribute("aria-pressed")), ["false", "false", "true", "false"]);
  // 在座號欄按 Enter 就登入
  await s.key("#seat-in", "Enter");
  await s.flush();
  assert.deepEqual(s.rpc.last("lesson_join"), { p_code: "1234", p_seat: 4, p_device: "tablet-x" });
  assert.match(s.text(), /第 2 組・4 號/);
  assert.match(s.text(), /登入成功：你是第 2 組 4 號/);
  assert.match(s.text(), /畫面會自動跟著老師換頁/);
});

test("打好座號還沒登入，老師把這個座號改成缺席：畫面更新後名單少一格，登入按鈕不能按", async () => {
  const room = classroom({ lesson: 1, page: "1-0", groups: { 1: 1, 2: 1, 4: 2, 7: 2 } });
  const s = await openStudent({ room, join: false });
  await s.type("#seat-in", "7");
  assert.equal(s.$('[data-act="join"]').disabled, false);
  delete room.session.groups[7];
  await s.tick(1500);
  await s.blur();   // 打字時不重畫，離開輸入框才補畫
  await s.tick(50);
  assert.deepEqual(s.$$('[data-act="chooseseat"]').map(b => b.textContent), ["1", "2", "4"]);
  assert.equal(s.$("#seat-in").value, "7");
  assert.equal(s.$('[data-act="join"]').disabled, true);
});

test("選座號畫面按「換一個課堂代碼」：回到輸入代碼，記住的代碼也清掉", async () => {
  const room = classroom({ lesson: 1, page: "1-0" });
  const s = await openStudent({ room, join: false });
  assert.equal(s.storage.local.getJSON("lesson-code"), null); // 網址帶的代碼要到這裡才記
  await s.click({ text: "換一個課堂代碼" });
  assert.match(s.text(), /課堂登入/);
  assert.doesNotMatch(s.text(), /輸入你的座號/);
  assert.equal(s.$("#code-in").value, "");
  assert.equal(s.storage.local.getItem("lesson-code"), null);
  // 不再繼續查原本那堂課
  const before = s.rpc.of("lesson_poll").length;
  await s.tick(5000);
  assert.equal(s.rpc.of("lesson_poll").length, before);
});

test("同一座號已經在別台登入：顯示等老師確認；老師允許後自動進到課堂", async () => {
  const room = classroom({ lesson: 1, page: "1-1a", pageState: { open: true } });
  room.join("device-3", 3, "pending");
  const s = await openStudent({ room, seat: 3, join: false });
  assert.match(s.text(), /等老師確認/);
  assert.match(s.text(), /3 號已經在另一台裝置登入。老師按「允許」後，這台就能開始用，之前送出的作答都還在。/);
  assert.match(s.text(), /如果你輸錯座號，請舉手請老師幫你登出這台。/);
  assert.equal(s.$('[data-act="vote"]'), null); // 還不能作答
  room.join("device-3", 3, "active");
  await s.tick(1500);
  assert.match(s.text(), /第 1 組・3 號/);
  assert.equal(s.$$('[data-act="vote"]').length, 2);
});

test("上課中被老師登出：回到選座號，說明這台已經被登出，原本的題目不再顯示", async () => {
  const { room, s } = await student(1, "1-1a", { open: true }, { seat: 2 });
  assert.match(s.text(), /第 1 組・2 號/);
  room.devices.find(d => d.device === "device-2").status = "revoked";
  await s.tick(1500);
  assert.match(s.text(), /這台裝置已經被登出，請重新輸入座號。/);
  assert.match(s.text(), /輸入你的座號/);
  assert.doesNotMatch(s.text(), /第 1 組・2 號/);
  assert.equal(s.$('[data-act="vote"]'), null);
});

/* ---------- 頂列 ---------- */

test("頂列：組別和座號；小組題標出由誰送出，沒指定代表就不標；個人題不標", async () => {
  const room = classroom({ lesson: 1, page: "1-8", pageState: { open: true }, seats: 6, reps: { "1-8": { 1: 2 } } });
  const rep = await openStudent({ room, seat: 2 }), member = await openStudent({ room, seat: 3 }), other = await openStudent({ room, seat: 5 });
  assert.equal(rep.text(".st-top"), "第 1 組・2 號這一題由你送出");
  assert.equal(member.text(".st-top"), "第 1 組・3 號這一題由 2 號送出");
  assert.equal(other.text(".st-top"), "第 2 組・5 號"); // 第 2 組還沒指定代表
  room.setPage("1-9", { open: true });
  await rep.tick(1500);
  assert.equal(rep.text(".st-top"), "第 1 組・2 號");
  // 頁面代號、時間、標題
  assert.equal(rep.text(".st-head"), "1-940–45 分 課堂回饋一");
});

test("倒數計時：老師設了才出現，剩 30 秒以內變色，超過兩秒後收起來", async () => {
  const room = classroom({ lesson: 1, page: "1-1a", pageState: { open: true } });
  const s = await openStudent({ room, seat: 1 });
  assert.equal(s.$("[data-timer]"), null);
  room.patch(state => { state.timer = { end: s.now() + 75000 + 1500 }; });
  await s.tick(1500);
  assert.equal(s.$("[data-timer]").textContent, "01:15");
  assert.equal(s.$("[data-timer]").classList.contains("low"), false);
  await s.tick(45000);
  assert.equal(s.$("[data-timer]").textContent, "00:30");
  assert.equal(s.$("[data-timer]").classList.contains("low"), true);
  await s.tick(30000);
  assert.equal(s.$("[data-timer]").textContent, "00:00");
  assert.equal(s.$("[data-timer]").hidden, false);
  await s.tick(2000);
  assert.equal(s.$("[data-timer]").hidden, true);
});

/* ---------- 還沒開始／作答中／老師收件後 ---------- */

test("作答頁的三種狀態：還沒開始只能看、開始後能按、老師結束後鎖住並說明", async () => {
  const { room, s } = await student(1, "1-1a", {});
  assert.match(s.text(), /等老師按「開始」 現在只能看，還不能作答。/);
  assert.deepEqual(disabledOf(s, '[data-act="vote"]'), [true, true]);

  await teacherSets(room, s, "1-1a", { open: true });
  assert.doesNotMatch(s.text(), /等老師按「開始」|老師已結束作答/);
  assert.deepEqual(disabledOf(s, '[data-act="vote"]'), [false, false]);

  await teacherSets(room, s, "1-1a", { ended: true });
  assert.match(s.text(), /老師已結束作答，內容不能再修改。/);
  assert.doesNotMatch(s.text(), /等老師按「開始」/);
  assert.deepEqual(disabledOf(s, '[data-act="vote"]'), [true, true]);

  // 只有公布、沒有 ended：一樣算結束，不能寫成「等老師按開始」
  await teacherSets(room, s, "1-1a", { published: true });
  assert.match(s.text(), /老師已結束作答，內容不能再修改。/);
  // 公布後老師又重新開放：以開放為準
  await teacherSets(room, s, "1-1a", { open: true, published: true });
  assert.doesNotMatch(s.text(), /老師已結束作答/);
  assert.deepEqual(disabledOf(s, '[data-act="vote"]'), [false, false]);
});

test("不用作答的頁（講解、揭曉、角色、Q 牆、講解卡）：不出現「等老師按開始」", async () => {
  for (const [lesson, page] of [[1, "1-4"], [1, "1-3"], [11, "1-0r"], [11, "1-6q"], [801, "e1-warm"]]) {
    const { s } = await student(lesson, page, {});
    assert.doesNotMatch(s.text(), /等老師按「開始」|老師已結束作答/, page);
    assert.match(s.text(), /第 1 組・1 號/, page);
  }
});

test("每一種作答題型：還沒開始時畫面上的按鈕和欄位全部不能動，開始後才能動", async () => {
  const reps = { "1-5": { 1: 1 }, "1-7": { 1: 1 }, "1-8": { 1: 1 }, "1-8r": { 1: 1 }, "2-7x": { 1: 1 }, "2-10": { 1: 1 } };
  const lines = { page: "2-8", owner: "g1", data: { ai: { lines: ["學生：要輕"], handed: true } } };
  const cases = [[1, "1-1a"], [1, "1-2"], [1, "1-5"], [1, "1-7"], [1, "1-8"], [1, "1-9"], [11, "1-plan"], [11, "1-5p"], [11, "1-8r"], [2, "2-9a"], [2, "2-10"], [12, "2-7x"]];
  for (const [lesson, page] of cases) {
    const room = classroom({ lesson, page, pageState: {}, seats: 6, reps, responses: [lines] });
    const s = await openStudent({ room, seat: 1 });
    const controls = () => s.$$(".st-main button, .st-main input, .st-main textarea, .st-main select");
    assert.ok(controls().length > 0, page + "：畫面上要有作答的欄位");
    assert.deepEqual(controls().filter(el => !el.disabled).map(el => el.outerHTML.slice(0, 80)), [], page + "：還沒開始就能動");
    await teacherSets(room, s, page, { open: true });
    assert.ok(controls().some(el => !el.disabled), page + "：開始後還是不能動");
    await teacherSets(room, s, page, { ended: true });
    assert.deepEqual(controls().filter(el => !el.disabled).map(el => el.outerHTML.slice(0, 80)), [], page + "：老師結束後還能動");
  }
});

test("WSQ 自學單還沒開始：翻卡可以翻（只是看），題目欄位不能動", async () => {
  const { s } = await student(11, "1-3w", {});
  assert.match(s.text(), /等老師按「開始」/);
  assert.equal(s.$("#wq-w3").disabled, true);
  assert.equal(s.$("#wq-s1").disabled, true);
  assert.equal(s.$('[data-act="send"]').disabled, true);
  assert.equal(s.$$(".gcard").length, 6);
  assert.deepEqual(s.$$(".gc-b").map(el => el.textContent), Array(6).fill("點我翻面"));
  await s.click('.gcard[data-i="3"]');
  assert.deepEqual(s.$$(".gc-b").map(el => el.textContent), ["點我翻面", "點我翻面", "點我翻面", "細部設計", "點我翻面", "點我翻面"]);
  await s.click('.gcard[data-i="3"]'); // 再點一次翻回去
  assert.deepEqual(s.$$(".gc-b").map(el => el.textContent), Array(6).fill("點我翻面"));
  assert.deepEqual(s.rpc.of("lesson_save"), []); // 翻卡不算作答
});

/* ---------- 公布後 ---------- */

test("有標準答案的投票：老師公布後才看得到答案，答對、答錯、沒作答各有說明", async () => {
  const room = classroom({ lesson: 1, page: "1-6", pageState: { ended: true, answer: "測試修正", why: "試用後才發現很難撕。" }, seats: 6 });
  room.answer("p1", "1-6", { choice: "測試修正" });
  room.answer("p2", "1-6", { choice: "規劃" });
  const right = await openStudent({ room, seat: 1 }), wrong = await openStudent({ room, seat: 2 }), none = await openStudent({ room, seat: 3 });
  // 只是結束、還沒公布：答案和說明都不能先露出來
  for (const s of [right, wrong, none]) {
    assert.doesNotMatch(s.text(), /答案：|試用後才發現/);
    assert.equal(s.$('[data-act="vote"].right'), null);
    assert.equal(s.$$('[data-act="vote"]').length, 6);
    assert.ok(s.$$('[data-act="vote"]').every(b => !b.textContent.includes("✓")));
  }
  room.patch(state => { state.pages["1-6"].published = true; });
  for (const s of [right, wrong, none]) await s.tick(1500);

  assert.match(right.text(), /答案：測試修正 你答對了！/);
  assert.equal(right.$(".st-main .banner.ok").textContent.includes("你答對了"), true);
  assert.match(wrong.text(), /答案：測試修正 你選的是「規劃」/);
  assert.equal(wrong.$(".st-main .banner.bad").textContent.includes("你選的是"), true);
  assert.match(none.text(), /答案：測試修正 你這題沒有作答/);
  assert.match(none.text(".st-main .banner.bad"), /你這題沒有作答/); // 沒作答也算沒答對
  for (const s of [right, wrong, none]) {
    assert.match(s.text(), /試用後才發現很難撕。/);
    assert.deepEqual(s.$$('[data-act="vote"].right').map(b => b.textContent), ["✓ 測試修正"]);
    assert.equal(s.$$('[data-act="vote"]').length, 6);
    assert.ok(s.$$('[data-act="vote"]').every(b => b.disabled));
  }
  // 自己選的那一個維持選取
  assert.deepEqual(wrong.$$('[data-act="vote"][aria-pressed="true"]').map(b => b.textContent), ["規劃"]);
  assert.deepEqual(none.$$('[data-act="vote"][aria-pressed="true"]'), []);
});

test("投票頁的三種方法和結論：老師按幾步就出現幾條，結論要等三種方法都出現之後才開始", async () => {
  const { room, s } = await student(2, "2-4", { open: true, step: 0 });
  const shown = () => ["實地觀察", "訪談", "資料分析", "數字指出哪些操作常卡住", "綜合看到的動作"].map(t => s.text().includes(t));
  assert.deepEqual(shown(), [false, false, false, false, false]);
  await teacherSets(room, s, "2-4", { open: true, step: 2 });
  assert.deepEqual(shown(), [true, true, false, false, false]);
  await teacherSets(room, s, "2-4", { open: true, step: 3 });
  assert.deepEqual(shown(), [true, true, true, false, false]);
  await teacherSets(room, s, "2-4", { open: true, step: 4 });
  assert.deepEqual(shown(), [true, true, true, true, false]);
  await teacherSets(room, s, "2-4", { open: true, step: 5 });
  assert.deepEqual(shown(), [true, true, true, true, true]);
});

test("對照揭曉頁：老師揭曉到第幾列，學生就看到幾列的答案，其他是問號", async () => {
  const { room, s } = await student(1, "1-3", {});
  const answers = () => s.$$(".st-main .soft b").map(b => b.textContent);
  assert.deepEqual(answers(), ["？", "？", "？", "？", "？", "？"]);
  await teacherSets(room, s, "1-3", { step: 2 });
  assert.deepEqual(answers(), ["規劃", "概念發展", "？", "？", "？", "？"]);
  await teacherSets(room, s, "1-3", { step: 6 });
  assert.deepEqual(answers(), STAGES);
  await teacherSets(room, s, "1-3", { step: 99 }); // 步數超過列數也不會壞
  assert.deepEqual(answers(), STAGES);
});

test("講解頁的名詞對照：第一步只換圖，第二步起才一個一個揭曉定義", async () => {
  const { room, s } = await student(2, "2-11", { step: 0 });
  const waiting = () => s.$$(".st-main .soft").map(el => el.textContent.includes("等老師揭曉"));
  const first = s.run("IMAGES.meme6a"), full = s.run("IMAGES.meme6");
  assert.notEqual(first, full);
  assert.equal(s.$(".st-img").getAttribute("src"), first);
  assert.deepEqual(waiting(), [true, true]);
  assert.match(s.text(), /想一想 同一本卡冊，為什麼有人覺得是寶/);
  await teacherSets(room, s, "2-11", { step: 1 });
  assert.equal(s.$(".st-img").getAttribute("src"), full);
  assert.deepEqual(waiting(), [true, true]);
  await teacherSets(room, s, "2-11", { step: 2 });
  assert.deepEqual(waiting(), [false, true]);
  assert.match(s.text(), /使用者 範圍很廣，所有可能用到這個產品的人/);
  assert.doesNotMatch(s.text(), /你最想服務的那一群/);
  await teacherSets(room, s, "2-11", { step: 3 });
  assert.deepEqual(waiting(), [false, false]);
  assert.match(s.text(), /你最想服務的那一群/);
  assert.match(s.text(), /課本 p\.41/);
});

/* ---------- 小組題：代表與組員 ---------- */

test("小組題：代表看到「由你操作、送出」和組員座號；組員看到代表是誰、欄位都不能動，但看得到代表寫的內容", async () => {
  const room = classroom({ lesson: 1, page: "1-8", pageState: { open: true }, seats: 6, reps: { "1-8": { 1: 2 } } });
  room.answer("g1", "1-8", { product: { choice: "水壺" }, pain: "蓋子會漏" }, { sent: false });
  const rep = await openStudent({ room, seat: 2 }), member = await openStudent({ room, seat: 3 });
  assert.match(rep.text(), /這一題由你操作、送出 你的畫面會同步到組員的裝置。先問問 1、3 號的想法，大家同意再按送出。/);
  assert.doesNotMatch(rep.text(), /你是組員/);
  assert.equal(rep.$("#f-pain").disabled, false);

  assert.match(member.text(), /你是組員：畫面同步顯示 2 號的作答，選項都看得到。把你的想法說給 2 號聽，幫忙一起完成，由 2 號送出。/);
  assert.doesNotMatch(member.text(), /這一題由你操作、送出/);
  assert.equal(member.$("#f-pain").disabled, true);
  assert.equal(member.$("#f-pain").value, "蓋子會漏");
  assert.deepEqual(member.$$('[data-act="prod"][aria-pressed="true"]').map(b => b.textContent), ["水壺"]);
  assert.equal(member.$$(".st-main button, .st-main input").length, 15);
  assert.ok(member.$$(".st-main button, .st-main input").every(el => el.disabled));
  // 組員就算送出了點擊（例如畫面還沒更新），也不會存檔
  await member.act("send");
  assert.deepEqual(member.rpc.of("lesson_save"), []);

  // 老師中途換代表：原本的組員變成可以操作，原本的代表鎖住
  room.session.reps = { "1-8": { 1: 3 } };
  room.session.rev++;
  await member.tick(1500); await rep.tick(1500);
  assert.match(member.text(), /這一題由你操作、送出/);
  assert.equal(member.$("#f-pain").disabled, false);
  assert.match(rep.text(), /你是組員：畫面同步顯示 3 號的作答/);
  assert.equal(rep.$("#f-pain").disabled, true);
});

test("排序賽的組員畫面：六張說明卡攤開給大家看，下拉選單換成唯讀文字，看得到代表排到哪裡", async () => {
  const room = classroom({ lesson: 1, page: "1-5", pageState: { open: true }, seats: 6, reps: { "1-5": { 1: 1 } } });
  room.answer("g1", "1-5", { order: ["規劃", null, null, null, null, null], desc: ["B", "", "", "", "", ""] }, { sent: false });
  const member = await openStudent({ room, seat: 2 });
  assert.match(member.text(), /六張說明卡（組員也看得到，幫代表一起想）/);
  assert.match(member.text(), /下面是代表目前排的樣子，會自動同步。/);
  assert.equal(member.$("select"), null);
  assert.deepEqual(member.$$(".ro-field").map(el => el.textContent), ["B　找出使用者需要什麼，評估市場，決定產品要做給誰", "還沒選說明", "還沒選說明", "還沒選說明", "還沒選說明", "還沒選說明"]);
  assert.match(member.text(".ref"), /B 找出使用者需要什麼，評估市場，決定產品要做給誰放在第 1 格/);
  assert.equal(member.$$('[data-act="pick"]').length, 5); // 「規劃」已經被代表放進去了
  assert.equal(member.$$(".st-main button").length, 12);
  assert.ok(member.$$(".st-main button").every(b => b.disabled));
  const rep = await openStudent({ room, seat: 1 });
  assert.match(rep.text(), /點名稱卡放進下一格；點已放好的卡可以拿回來。/);
  assert.doesNotMatch(rep.text(), /六張說明卡（組員也看得到/);
  assert.equal(rep.$$("select").length, 6);
});

test("隨機點將：被點到的人、同組組員看到不同的提示；別組和別頁看不到", async () => {
  const room = classroom({ lesson: 2, page: "2-9a", pageState: { open: true }, seats: 6, state: { pick: { page: "2-9a", g: 1, seat: 2, color: "yellow" } } });
  const picked = await openStudent({ room, seat: 2 }), mate = await openStudent({ room, seat: 1 }), other = await openStudent({ room, seat: 4 });
  assert.match(picked.text(), /你被點到了！ 請你說說看為什麼選黃。說不出來可以喊一次「求救」，讓組員補充 30 秒。/);
  assert.match(mate.text(), /2 號被點到了 組員先不要代答；2 號喊「求救」時，才可以補充 30 秒。/);
  assert.doesNotMatch(mate.text(), /你被點到了/);
  assert.doesNotMatch(other.text(), /被點到了/);
  // 老師換到下一句：上一頁的點將不帶過去
  room.setPage("2-9b", { open: true });
  await picked.tick(1500);
  assert.match(picked.text(), /三色牌・第 2 句/);
  assert.doesNotMatch(picked.text(), /被點到了/);
});

test("還沒完成的 AI 比對：別頁出現「回去補做」的按鈕，點了回到那一頁，再點回老師的頁面；老師收件後自動回來", async () => {
  const room = classroom({ lesson: 2, page: "2-9a", pageState: { open: true }, seats: 6, ai: { 1: 2 }, reps: { "2-8": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  assert.equal(s.$(".linger"), null); // 2-8 沒開放就不提醒
  await teacherSets(room, s, "2-8", { open: true });
  assert.equal(s.$(".linger").textContent, "還沒完成：2-8 AI 也列一份，比比看（點這裡回去）");
  await s.click(".linger");
  assert.match(s.text(".st-head"), /2-8/);
  assert.match(s.text(), /等 AI 操作員（2 號）問 Gemini，再把回答貼回來。/);
  assert.equal(s.$(".linger").textContent, "回到老師現在的頁面");
  await s.click(".linger");
  assert.match(s.text(".st-head"), /2-9a/);
  // 回去補做的途中老師收件：自動回到老師的頁面，也不再提醒
  await s.click(".linger");
  assert.match(s.text(".st-head"), /2-8/);
  await teacherSets(room, s, "2-8", { ended: true });
  assert.match(s.text(".st-head"), /2-9a/);
  assert.equal(s.$(".linger"), null);
});

test("AI 比對已經交出去也送出判斷的組：不再提醒回去補做", async () => {
  const room = classroom({ lesson: 2, page: "2-9a", pageState: { open: true }, seats: 6, state: { pages: { "2-9a": { open: true }, "2-8": { open: true } } } });
  room.answer("g1", "2-8", { ai: { lines: ["學生：要輕"], handed: true }, judge: { "學生：要輕": { t: "有", c: "green" } } });
  room.answer("g2", "2-8", { ai: { lines: ["學生：要輕"], handed: true } }, { sent: false }); // 交出去了但還沒送出判斷
  const done = await openStudent({ room, seat: 1 }), half = await openStudent({ room, seat: 4 });
  assert.equal(done.$(".linger"), null);
  assert.match(half.$(".linger").textContent, /還沒完成：2-8/);
});

/* ---------- 四學版的頁面 ---------- */

test("本節角色：自己的角色大字顯示，組內每個人的角色都列出來；一般組員頂列不掛角色標籤", async () => {
  const room = classroom({ lesson: 11, page: "1-0r", pageState: {}, seats: 6 });
  const s1 = await openStudent({ room, seat: 1 }), s2 = await openStudent({ room, seat: 2 });
  assert.equal(s1.text(".role-me h2"), "送出代表");
  assert.match(s1.text(".role-me"), /拿平板操作、按送出。送出前把全組的答案念一遍，大家同意再送出。/);
  assert.deepEqual(s1.$$(".role-row").map(el => el.textContent), ["1 號送出代表", "2 號組員", "3 號組員"]);
  assert.deepEqual(s1.$$(".role-row.me").map(el => el.textContent), ["1 號送出代表"]);
  assert.equal(s1.text(".st-top"), "第 1 組・1 號本節：送出代表");
  assert.equal(s2.text(".role-me h2"), "組員");
  assert.deepEqual(s2.$$(".role-row.me").map(el => el.textContent), ["2 號組員"]);
  assert.equal(s2.text(".st-top"), "第 1 組・2 號");
});

test("Q 牆：列出自己在自學單寫的提問（去掉前後空白）；沒寫或只有空白就說沒有提問", async () => {
  const room = classroom({ lesson: 11, page: "1-6q", pageState: {}, seats: 6 });
  room.answer("p1", "1-3w", { w3: "先小量試", s1: { stage: "規劃", text: "找需求" }, q1: "  為什麼不能直接量產？ " });
  room.answer("p2", "1-3w", { w3: "先小量試", s1: { stage: "規劃", text: "找需求" }, q1: "   " });
  const asked = await openStudent({ room, seat: 1 }), blank = await openStudent({ room, seat: 2 }), none = await openStudent({ room, seat: 3 });
  assert.match(asked.text(), /看投影 老師正在回答 Q 牆上的提問。/);
  assert.match(asked.text(), /你在 1-3w 送出的提問/);
  assert.deepEqual(asked.$$(".card .soft").map(el => el.textContent), ["為什麼不能直接量產？"]);
  assert.doesNotMatch(asked.text(), /先小量試/); // 不是 Q 牆的題目不列
  assert.match(blank.text(), /你在 1-3w 沒有送出提問。/);
  assert.match(none.text(), /你在 1-3w 沒有送出提問。/);
});

test("量規互評的說明：兩組互評、三組輪流評、只有一組沒得評；自己組的計畫列給對方看", async () => {
  const two = classroom({ lesson: 11, page: "1-8r", pageState: { open: true }, seats: 6, reps: { "1-8r": { 1: 1 } } });
  two.answer("g1", "1-8", { product: { choice: "其他", other: "鉛筆盒" }, pain: "拉鍊卡住", stages: ["問同學", "", "配筆袋"] });
  let s = await openStudent({ room: two, seat: 1 });
  assert.match(s.text(), /你們評第 2 組 兩組交換平板，看 1-8 的六階段計畫，三項各給 1～3 顆星，再留一句建議。/);
  assert.match(s.text(), /我們的計畫（給第 2 組看） 鉛筆盒 拉鍊卡住 1 規劃 問同學 2 概念發展 （沒寫） 3 系統整體設計 配筆袋 4 細部設計 （沒寫）/);
  assert.equal(s.text('[data-act="send"]'), "送出給第 2 組");

  // 三組：1 評 2、2 評 3、3 評 1
  const three = classroom({ lesson: 11, page: "1-8r", pageState: { open: true }, seats: 9 });
  s = await openStudent({ room: three, seat: 1 });
  assert.match(s.text(), /你們評第 2 組 第 3 組會來看你們的計畫；你們去看第 2 組的/);
  assert.match(s.text(), /我們的計畫（給第 3 組看） 你們組還沒有送出 1-8。/);
  s = await openStudent({ room: three, seat: 9 });
  assert.match(s.text(), /你們評第 1 組 第 2 組會來看你們的計畫；你們去看第 1 組的/);

  const one = classroom({ lesson: 11, page: "1-8r", pageState: { open: true }, seats: 3 });
  s = await openStudent({ room: one, seat: 1 });
  assert.match(s.text(), /這堂課只有一組，沒有隔壁組可以互評。/);
  assert.equal(s.$('[data-act="send"]'), null);
  assert.equal(s.$('[data-act="star"]'), null);
});

test("量規互評公布後：多一句請學生看投影上收到的星星和建議", async () => {
  const { room, s } = await student(11, "1-8r", { open: true }, { classroom: { reps: { "1-8r": { 1: 1 } } } });
  assert.doesNotMatch(s.text(), /老師公布了/);
  await teacherSets(room, s, "1-8r", { ended: true, published: true });
  assert.match(s.text(), /老師公布了：看投影上你們組收到的星星和建議，自己決定要不要改。/);
  assert.match(s.text(), /老師已結束作答，內容不能再修改。/);
});

test("最值得討論的一條：這組在 AI 比對還沒有條列時，只說明原因，不出現送出按鈕", async () => {
  const { s } = await student(2, "2-10", { open: true }, { classroom: { reps: { "2-10": { 1: 1 } } } });
  assert.match(s.text(), /你們組在 2-8 還沒有 AI 的條列。/);
  assert.equal(s.$('[data-act="send"]'), null);
});

test("心聲卡：還不知道這組的產品時，代表、組員、沒有代表的組各看到不同的說明", async () => {
  const room = classroom({ lesson: 2, page: "2-6", pageState: {}, seats: 6, reps: { "2-6": { 1: 2 } } });
  const rep = await openStudent({ room, seat: 2 }), member = await openStudent({ room, seat: 1 }), noRep = await openStudent({ room, seat: 4 });
  assert.match(rep.text(), /由你替全組選產品 先問組員：第 1 節我們選的是哪一個？/);
  assert.match(rep.text(), /老師按「開始」後才能選。/);
  assert.ok(rep.$$('[data-act="groupproduct"]').length === 6 && rep.$$('[data-act="groupproduct"]').every(b => b.disabled));
  assert.match(member.text(), /等 2 號替全組選產品 先跟組員確認第 1 節選的是哪一個；2 號選好後，全組一起開始寫。/);
  assert.equal(member.$('[data-act="groupproduct"]'), null);
  assert.match(noRep.text(), /等老師設定你們這組的產品 設定好就可以開始寫。/);
  await teacherSets(room, rep, "2-6", { open: true });
  assert.doesNotMatch(rep.text(), /老師按「開始」後才能選。/);
  assert.equal(rep.$$('[data-act="groupproduct"]').length, 6);
  assert.ok(rep.$$('[data-act="groupproduct"]').every(b => !b.disabled));
  // 老師在控制台設定了產品：全組直接開始寫
  room.patch(state => { state.products = { 1: "水壺" }; });
  await member.tick(1500);
  assert.match(member.text(), /這張心聲卡寫的是：水壺/);
  assert.equal(member.text('[data-act="send"]'), "送出「水壺」心聲卡");
});

/* ---------- 講解卡（js/tools/lesson.js）與投影片（js/tools.js） ---------- */

test("講解卡的問答：老師每按一步揭曉一題，學生看到答案和那一句英文；步數超出範圍停在頭尾", async () => {
  const { room, s } = await student(801, "e1-quiz", {});
  const marks = () => s.$$(".ls-s-q b").map(b => b.textContent);
  assert.deepEqual(marks(), ["?", "?", "?", "?", "?"]);
  assert.doesNotMatch(s.text(), /Sunlight is a primary energy\./);
  assert.match(s.text(), /跟著投影看，老師會換下一步。/);
  await teacherSets(room, s, "e1-quiz", { step: 3 });
  assert.deepEqual(marks(), ["Primary", "Primary", "Secondary", "?", "?"]);
  assert.match(s.text(), /Electricity is a secondary energy\.電是次級能源。/);
  assert.doesNotMatch(s.text(), /Gasoline is a secondary energy\./);
  assert.equal(s.$$('[data-act="toolsay"]').length, 3); // 揭曉的三句各有一顆 🔊
  await teacherSets(room, s, "e1-quiz", { step: 5 });
  assert.deepEqual(marks(), ["Primary", "Primary", "Secondary", "Secondary", "Secondary"]);
  await teacherSets(room, s, "e1-quiz", { step: 40 });
  assert.deepEqual(marks(), ["Primary", "Primary", "Secondary", "Secondary", "Secondary"]);
  await teacherSets(room, s, "e1-quiz", { step: -2 });
  assert.deepEqual(marks(), ["?", "?", "?", "?", "?"]);
});

test("講解卡：封面、影片、左右對照依老師的步數換卡；對照的說明要等揭曉那一步才出現", async () => {
  // e1-types：三段影片（第 0–2 步）、對照一（第 3 步出標題、第 4 步出說明）、對照二（第 5、6 步）
  const { room, s } = await student(801, "e1-types", { step: 2 });
  assert.match(s.text(), /Watch the video on the screen\.看投影上的影片/);
  assert.match(s.text(), /Which energy comes from nature\?哪一種能源直接來自大自然？/);
  assert.doesNotMatch(s.text(), /Which energy can finish\?/);
  await teacherSets(room, s, "e1-types", { step: 3 });
  assert.deepEqual(s.$$(".ls-s-side h3").map(el => el.textContent.trim()), ["♾️ Renewable再生能源", "⏳ Non-renewable非再生能源"]);
  assert.doesNotMatch(s.text(), /Energy that never finishes\.|Limited/);
  await teacherSets(room, s, "e1-types", { step: 4 });
  assert.match(s.text(), /Energy that never finishes\.用不完的能源/);
  assert.match(s.text(), /Energy that can finish\.會用完的能源/);
  await teacherSets(room, s, "e1-types", { step: 5 });
  assert.deepEqual(s.$$(".ls-s-side h3").map(el => el.textContent.trim()), ["🌍 Primary初級能源", "🏭 Secondary次級能源"]);
  assert.doesNotMatch(s.text(), /Energy from nature\./);

  const warm = await student(801, "e1-warm", {});
  assert.equal(warm.s.text(".ls-s-cover"), "01Meet Energy認識能源");
  await teacherSets(warm.room, warm.s, "e1-warm", { step: 1 });
  assert.equal(warm.s.$(".ls-s-cover"), null);
  assert.match(warm.s.text(), /What do you see\?你看到什麼？/);
});

test("講解卡的條列：一條一條揭曉，還沒揭曉的學生平板上看不到", async () => {
  const { room, s } = await student(805, "e5-rules", {});
  const lines = () => s.$$(".ls-s-line .en").map(el => el.textContent);
  assert.deepEqual(lines(), []);
  await teacherSets(room, s, "e5-rules", { step: 1 });
  assert.deepEqual(lines(), ["Shape"]);
  await teacherSets(room, s, "e5-rules", { step: 3 });
  assert.deepEqual(lines(), ["Shape", "Number", "Pitch"]);
  await teacherSets(room, s, "e5-rules", { step: 4 });
  assert.deepEqual(lines(), ["Shape", "Number", "Pitch", "Length"]);
});

test("講解卡的步數：每張卡的步數＝1＋要揭曉的段數；按鈕文字照「還有沒有沒揭曉的」決定", () => {
  const env = bare();
  env.run(`globalThis.__p = { id: "x", cards: [
    { kind: "points", reveal: true, items: [{ en: "One" }, { en: "Two" }] },
    { kind: "big", en: "Big idea" },
    { kind: "quiz", options: ["A", "B"], items: [{ en: "Q1", ans: "A" }, { en: "Q2", ans: "B" }] },
    { kind: "flow", items: [{ en: "S1" }, { en: "S2" }] } ] }`);
  const steps = n => JSON.parse(env.run(`JSON.stringify(TOOLS.lesson.steps(__p, { step: ${n} }))`));
  // 條列 3 步（出現＋2 條）、重點 1 步、問答 3 步（出現＋2 題）、不揭曉的流程 1 步：共 8 步，最後一步是第 7
  assert.equal(steps(0).total, 7);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(n => steps(n).label), ["揭曉下一段", "揭曉下一段", "下一張", "下一張", "揭曉答案", "揭曉答案", "下一張", "下一張"]);
  assert.match(steps(0).hint, /^第 1／4 張：One。按「揭曉下一段」/);
  assert.match(steps(2).hint, /^第 1／4 張：One。下一張是「Big idea」/);
  assert.match(steps(3).hint, /^第 2／4 張：Big idea。下一張是「Q1」/);
  assert.match(steps(6).hint, /^第 3／4 張：Q1。下一張是「S1」/);
  assert.match(steps(7).hint, /^第 4／4 張：S1。（投影上也可以按 → 或簡報筆）/);
  assert.deepEqual(steps(99), steps(7)); // 超過最後一步就停在最後一步

  // 學生端：同一份步數。流程卡不逐步揭曉時一次全出
  const view = n => env.run(`TOOLS.lesson.student(__p, { ps: () => ({ step: ${n} }) })`);
  assert.ok(!view(0).includes("One") && !view(0).includes("Two"));
  assert.ok(view(1).includes("One") && !view(1).includes("Two"));
  assert.ok(view(2).includes("Two") && !view(2).includes("Big idea"));
  assert.ok(view(3).includes("Big idea"));
  assert.ok(view(7).includes("S1") && view(7).includes("S2"));
});

test("講解卡的流程圖逐步揭曉：第 k 步只出現前 k 個", () => {
  const env = bare();
  env.run(`globalThis.__p = { id: "x", cards: [{ kind: "flow", reveal: true, items: [{ en: "Wind" }, { en: "Blade" }, { en: "Motor" }] }] }`);
  const names = n => [...env.run(`TOOLS.lesson.student(__p, { ps: () => ({ step: ${n} }) })`).matchAll(/class="en">([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(names(0), []);
  assert.deepEqual(names(1), ["Wind"]);
  assert.deepEqual(names(2), ["Wind", "Blade"]);
  assert.deepEqual(names(3), ["Wind", "Blade", "Motor"]);
  assert.equal(env.run(`TOOLS.lesson.steps(__p, { step: 0 }).total`), 3);
});

test("講解卡的自訂圖解（html 卡）：要揭曉幾段就多佔幾步；學生平板從頭到尾顯示同一份完整的圖，走完才換下一張", () => {
  const env = bare();
  env.run(`globalThis.__p = { id: "x", cards: [
    { kind: "html", head: { en: "Diagram A" }, reveal: 3, student: "<p>完整的甲圖</p>",
      html: '<i class="ls-r" data-r="1">一</i><i class="ls-r" data-r="2">二</i><i class="ls-r" data-r="3">三</i><b>底圖</b>' },
    { kind: "html", head: { en: "Diagram B" }, html: "<b>乙圖</b>" },
    { kind: "big", en: "After" } ] }`);
  const steps = n => JSON.parse(env.run(`JSON.stringify(TOOLS.lesson.steps(__p, { step: ${n} }))`));
  const view = n => env.run(`TOOLS.lesson.student(__p, { ps: () => ({ step: ${n} }) })`);
  // 甲圖 4 步（出現＋3 段）、乙圖 1 步、重點 1 步：共 6 步，最後一步是第 5
  assert.equal(steps(0).total, 5);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => steps(n).label), ["揭曉下一段", "揭曉下一段", "揭曉下一段", "下一張", "下一張", "下一張"]);
  assert.match(steps(2).hint, /^第 1／3 張：Diagram A。按「揭曉下一段」/);
  assert.match(steps(3).hint, /^第 1／3 張：Diagram A。下一張是「Diagram B」/);
  assert.match(steps(4).hint, /^第 2／3 張：Diagram B。下一張是「After」/);
  // 學生：第 0–3 步都是甲圖的學生版（整張圖，不跟著一段一段出現），投影版的內容不會出現在平板上
  for (const n of [0, 1, 2, 3]) {
    assert.ok(view(n).includes("Diagram A") && view(n).includes("<p>完整的甲圖</p>"), `第 ${n} 步還在甲圖`);
    assert.ok(!view(n).includes("Diagram B") && !view(n).includes("底圖") && !view(n).includes("ls-r"), `第 ${n} 步`);
  }
  assert.equal(view(0), view(3), "揭曉到第幾段，學生看到的都一樣");
  // 第 4 步換乙圖：沒有學生版就請他看投影
  assert.ok(view(4).includes("Diagram B") && view(4).includes("看投影上的圖。"));
  assert.ok(!view(4).includes("Diagram A") && !view(4).includes("乙圖") && !view(4).includes("After"));
  assert.ok(view(5).includes("After") && !view(5).includes("Diagram B"));
  assert.equal(view(99), view(5));

  // 投影：第 k 步時 data-r ≤ k 的出現，剛出現的那一個另外標 fresh；沒標 data-r 的底圖一直都在
  const shown = n => [...env.run(`TOOLS.lesson.screen(__p, { step: ${n} }, { isScreen: true })`).matchAll(/class="ls-r( on)?( fresh)?" data-r="(\d)"/g)].map(m => m[3] + (m[1] ? "出現" : "藏") + (m[2] ? "＊" : ""));
  assert.deepEqual(shown(0), ["1藏", "2藏", "3藏"]);
  assert.deepEqual(shown(1), ["1出現＊", "2藏", "3藏"]);
  assert.deepEqual(shown(2), ["1出現", "2出現＊", "3藏"]);
  assert.deepEqual(shown(3), ["1出現", "2出現", "3出現＊"]);
  for (const n of [0, 3]) assert.ok(env.run(`TOOLS.lesson.screen(__p, { step: ${n} }, { isScreen: true })`).includes("<b>底圖</b>"));
  assert.deepEqual(shown(4), [], "第 4 步已經換到乙圖");
  assert.ok(env.run(`TOOLS.lesson.screen(__p, { step: 4 }, { isScreen: true })`).includes("<b>乙圖</b>"));
});

test("講解卡的自訂圖解（實際教材）：老師一段一段揭曉四格圖時，學生平板一直是完整的四格圖和跟著說的句子；揭曉完再按才換下一張", async () => {
  // e1-types：三段影片（第 0–2 步）、兩張對照（第 3–6 步）、四格圖（第 7 步出現，第 8–10 步揭曉三段）
  const { room, s } = await student(801, "e1-types", { step: 6 });
  assert.doesNotMatch(s.text(), /能源分類四格圖/);
  assert.match(s.text(), /Energy from nature\./);
  let first = null;
  for (const step of [7, 8, 9, 10, 40]) {
    await teacherSets(room, s, "e1-types", { step });
    assert.match(s.text(".ls-s-head"), /Primary・Secondary・Renewable・Non-renewable\s*能源分類四格圖/, `第 ${step} 步`);
    assert.match(s.text(".ls-s-say"), /Say it 跟著說.*Solar energy is a primary and renewable energy\.\s*太陽能是一種初級且可再生的能源。/);
    assert.doesNotMatch(s.text(), /看投影上的圖。|Energy from nature\./);
    assert.equal(s.$(".ls-s .ls-r"), null, "學生版不逐步揭曉");
    first = first ?? s.html(".ls-s");
    assert.equal(s.html(".ls-s"), first, `第 ${step} 步和剛出現時一模一樣`);
  }
  assert.ok(first.length > 500, "四格圖真的畫出來了");

  // e1-review：圖解只有 1 段要揭曉 → 第 0、1 步是圖解，第 2 步才換成條列
  const rev = await student(801, "e1-review", {});
  for (const step of [0, 1]) {
    await teacherSets(rev.room, rev.s, "e1-review", { step });
    assert.match(rev.s.text(".ls-s-head"), /Primary → Conversion → Secondary/, `第 ${step} 步`);
    assert.match(rev.s.text(), /Primary energy → conversion → secondary energy\./);
  }
  await teacherSets(rev.room, rev.s, "e1-review", { step: 2 });
  assert.match(rev.s.text(".ls-s-head"), /What did we learn\?\s*今天學到什麼/);
  assert.deepEqual(rev.s.$$(".ls-s-line .en").map(el => el.textContent), [], "條列卡剛出現，一條都還沒揭曉");
  await teacherSets(rev.room, rev.s, "e1-review", { step: 3 });
  assert.deepEqual(rev.s.$$(".ls-s-line .en").map(el => el.textContent), ["Energy = the ability to do work or cause change."]);
});

test("投影片頁：照老師的步數換圖，檔名補成三位數；步數超過最後一張就停在最後一張", () => {
  const env = bare();
  env.run(`globalThis.__p = { slides: [3, 12, 105], say: [{ en: "Look at this.", zh: "看這裡" }] }`);
  const student = step => env.run(`TOOLS.slides.student(__p, { ps: () => (${JSON.stringify(step === undefined ? {} : { step })}) })`);
  assert.match(student(undefined), /src="img\/energy\/s003\.webp" alt="投影片第 1 張"/);
  assert.match(student(1), /src="img\/energy\/s012\.webp" alt="投影片第 2 張"/);
  assert.match(student(2), /src="img\/energy\/s105\.webp"/);
  assert.match(student(9), /src="img\/energy\/s105\.webp"/);
  assert.match(student(0), /data-act="toolsay" data-text="Look at this\."/);
  assert.match(student(0), /跟著投影看，老師會換下一張。/);
  assert.match(env.run(`TOOLS.slides.screen(__p, { step: 9 })`), /src="img\/energy\/s105\.webp"/);
  assert.match(env.run(`TOOLS.slides.controls(__p, { step: 1 })`), /投影片 2 \/ 3/);
});

test("🔊 按鈕：點了念出那一句英文", async () => {
  const { s } = await student(801, "e1-quiz", { step: 1 });
  await s.click('[data-act="toolsay"]');
  assert.deepEqual([...s.spoken], ["Sunlight is a primary energy."]);
});

/* ---------- js/tools.js 的共用計算 ---------- */

test("各組平均：只算有成績的人，四捨五入到小數一位；沒人交的組是 0 分 0 人；不在名單上的座號不算", () => {
  const env = bare();
  const out = JSON.parse(env.run(`JSON.stringify(TT.groupAvg(
    [{ owner: "p1", v: 5 }, { owner: "p2", v: 8 }, { owner: "p3", v: null }, { owner: "p4", v: 1 }, { owner: "p5", v: 1 }, { owner: "p6", v: 2 }, { owner: "p9", v: 100 }],
    { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 3 }, r => r.v))`));
  assert.deepEqual(out, [
    { g: 1, score: 6.5, note: "2 人" },   // (5 + 8) / 2，3 號沒有成績不拉低平均
    { g: 2, score: 1.3, note: "3 人" },   // (1 + 1 + 2) / 3 = 1.333…
    { g: 3, score: 0, note: "0 人" }
  ]);
  // 0 分也是成績，要算進去
  const zero = JSON.parse(env.run(`JSON.stringify(TT.groupAvg([{ owner: "p1", v: 0 }, { owner: "p2", v: 9 }], { 1: 1, 2: 1 }, r => r.v))`));
  assert.deepEqual(zero, [{ g: 1, score: 4.5, note: "2 人" }]);
});

test("各組排行：分數高的在前，長條依最高分的比例；全部 0 分時沒有第一名、長條是 0", () => {
  const env = bare();
  const board = rows => {
    const html = env.run(`TT.rankBoard(${JSON.stringify(rows)}, "pts")`);
    return {
      order: [...html.matchAll(/第 (\d+) 組/g)].map(m => +m[1]),
      width: [...html.matchAll(/width:([\d.]+)%/g)].map(m => +m[1]),
      top: [...html.matchAll(/class="tt-rank-row ([a-z]*)"/g)].map(m => m[1]),
      value: [...html.matchAll(/class="v">([^<]*)</g)].map(m => m[1])
    };
  };
  assert.deepEqual(board([{ g: 1, score: 3 }, { g: 2, score: 12 }, { g: 3, score: 0 }]),
    { order: [2, 1, 3], width: [100, 25, 0], top: ["top", "", ""], value: ["12 pts", "3 pts", "0 pts"] });
  assert.deepEqual(board([{ g: 1, score: 0 }, { g: 2, score: 0 }]),
    { order: [1, 2], width: [0, 0], top: ["", ""], value: ["0 pts", "0 pts"] });
});

test("挑語音：Google 語音優先，其次是比較自然的系統語音；別的語言不選", () => {
  const env = bare();
  const pick = voices => env.run(`speechSynthesis.getVoices = () => ${JSON.stringify(voices)}; (TT.pickVoice("en-US") || {}).name`);
  const albert = { name: "Albert", lang: "en-US" }, sam = { name: "Samantha", lang: "en-US" }, google = { name: "Google US English", lang: "en-US" };
  const uk = { name: "Google UK English Female", lang: "en-GB" }, zh = { name: "Google 國語（臺灣）", lang: "zh-TW" };
  assert.equal(pick([albert, sam, zh, google]), "Google US English");
  assert.equal(pick([albert, uk, google]), "Google US English"); // 同樣是 Google，語言完全相同的優先
  assert.equal(pick([albert, sam, zh]), "Samantha");
  assert.equal(pick([zh]), undefined);
  // 玩具聲音只是排最後：整台只有玩具聲音時還是會用它（有聲音總比沒聲音好）
  assert.equal(pick([albert, zh]), "Albert");
});

/* ---------- 里程碑 6 補測試時找到、後來修掉的三個文字問題 ---------- */

test("小組題：還沒指定代表時，組員的提示寫「代表」，不會出現「代表 號」", async () => {
  const room = classroom({ lesson: 1, page: "1-8", pageState: { open: true }, seats: 6, reps: {} });
  const member = await openStudent({ room, seat: 3 });
  assert.match(member.text(), /你是組員：畫面同步顯示代表的作答，選項都看得到。把你的想法說給代表聽，幫忙一起完成，由代表送出。/);
  assert.doesNotMatch(member.text(), /代表 號/);
  // 有代表時照舊寫座號
  const named = await openStudent({ room: classroom({ lesson: 1, page: "1-8", pageState: { open: true }, seats: 6, reps: { "1-8": { 1: 2 } } }), seat: 3 });
  assert.match(named.text(), /你是組員：畫面同步顯示 2 號的作答，選項都看得到。把你的想法說給 2 號聽，幫忙一起完成，由 2 號送出。/);
});

test("還沒指定代表：抽角色卡、組裝闖關、獨立研究的小組頁也寫「代表」，不會出現「代表 號」或「undefined 號」", async () => {
  const see = async (lesson, page, reps = {}) => (await openStudent({ room: classroom({ lesson, page, pageState: { open: true }, seats: 6, reps }), seat: 3 })).text();
  const cards = await see(12, "2-7");
  assert.match(cards, /由代表唸卡，唸完按「抽卡」/);
  assert.match(cards, /等老師進到第二段，由代表整理需求。/);
  const build = await see(804, "e4-build"), research = await see(7012, "r12-try");
  assert.match(build, /由代表按完成，畫面會自動跟著換。/);
  assert.match(research, /這一頁由代表填寫和送出，你的畫面會跟著更新。/);
  for (const text of [cards, build, research]) assert.doesNotMatch(text, /代表 號|undefined/);
  // 有代表時照舊寫座號
  assert.match(await see(12, "2-7", { "2-7a": { 1: 1 }, "2-7b": { 1: 2 } }), /由 1 號唸卡[\s\S]*由 2 號整理需求/);
  assert.match(await see(804, "e4-build", { "e4-build": { 1: 1 } }), /由 1 號按完成/);
  assert.match(await see(7012, "r12-try", { "r12-try": { 1: 1 } }), /這一頁由 1 號填寫和送出/);
});

test("判斷 AI 計畫：代表剛打開、一格都還沒選時，狀態列不寫「草稿（已自動儲存）」", async () => {
  const room = classroom({ lesson: 1, page: "1-7", pageState: { open: true }, seats: 6, reps: { "1-7": { 1: 1 } } });
  const rep = await openStudent({ room, seat: 1 });
  assert.equal(rep.text("[data-status]"), "");
  assert.doesNotMatch(rep.text(), /草稿/);
  // 選了一格就是草稿
  await rep.click({ text: "放對" });
  await rep.tick(3000);
  assert.match(rep.text("[data-status]"), /草稿（已自動儲存）/);
});

test("Q 牆：寫了但沒送出的提問另外列，並說明不會出現在 Q 牆上；送出的才算「送出的提問」", async () => {
  const room = classroom({ lesson: 11, page: "1-6q", pageState: {}, seats: 6 });
  room.answer("p1", "1-3w", { w3: "先小量試", q1: "只寫了草稿的問題" }, { sent: false });
  const draft = await openStudent({ room, seat: 1 });
  assert.match(draft.text(), /你在 1-3w 沒有送出提問。/);
  assert.doesNotMatch(draft.text(), /你在 1-3w 送出的提問/);
  assert.match(draft.text(), /你在 1-3w 寫了但沒送出的提問 沒送出的不會出現在 Q 牆上。/);
  assert.deepEqual(draft.$$(".card .soft").map(el => el.textContent), ["只寫了草稿的問題"]);
  // 送出過、後來又改：送出的和改了還沒送的分開列
  room.answer("p2", "1-3w", { w3: "先小量試", q1: "送出的問題" });
  room.answer("p2", "1-3w", { w3: "先小量試", q1: "後來改的問題" }, { sent: false });
  const both = await openStudent({ room, seat: 2 });
  assert.deepEqual(both.$$(".card.stack").map(el => [el.querySelector("b").textContent, el.querySelector(".soft").textContent]), [["你在 1-3w 送出的提問", "送出的問題"], ["你在 1-3w 寫了但沒送出的提問", "後來改的問題"]]);
});
