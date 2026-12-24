/* 學生送出作答（js/student.js 的通用題型）：送出按鈕什麼時候能按、送出去的參數、
   送出後的狀態文字、改答案再送、老師收件後不能再送、被伺服器拒絕時怎麼說。
   各狀態的說明文字在 student-views.test.cjs；草稿自動存檔與斷線補送在 student-drafts、student-quick-wins。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, NETWORK } = require("./helpers/env.cjs");

const STAGES = ["規劃", "概念發展", "系統整體設計", "細部設計", "測試修正", "試產量產"];
const SEND = '.st-main [data-act="send"]';

async function student(lesson, page, o = {}) {
  const room = o.room || classroom(Object.assign({ lesson, page, pageState: o.pageState || { open: true }, seats: 6 }, o.classroom));
  const s = await openStudent({ room, seat: o.seat || 1 });
  return { room, s };
}
async function teacherSets(room, s, page, pageState) {
  room.patch(state => { state.pages[page] = pageState; });
  await s.tick(1500);
}
const saves = s => s.rpc.of("lesson_save");
const sent = s => saves(s).filter(a => a.p_send);
const canSend = (s, sel = SEND) => !s.$(sel).disabled;
const status = (s, sel = ".status-line") => s.text(sel);
/* 送出的參數：請求編號每次不同，另外檢查；其餘逐欄比對 */
function assertSave(args, expected) {
  assert.equal(typeof args.p_req, "string");
  assert.ok(args.p_req.length >= 8, "送出要帶請求編號");
  assert.deepEqual({ ...args, p_req: "*" }, { p_code: "1234", p_device: "device-1", p_part: null, p_send: true, p_slot: null, p_kind: "p", p_req: "*", ...expected });
}

/* ---------- 投票：點了就送出 ---------- */

test("投票：點選項就直接送出；顯示已送出和時間；改選會再送一次，伺服器只留最後選的", async () => {
  const { room, s } = await student(1, "1-1a");
  assert.equal(status(s), "");
  await s.click({ text: "設計的問題" });
  assert.equal(saves(s).length, 1);
  assertSave(saves(s)[0], { p_page: "1-1a", p_value: { choice: "設計的問題" } });
  assert.match(status(s), /^已送出 ✓ \d\d:\d\d$/);
  assert.deepEqual(s.$$('[data-act="vote"]').map(b => b.getAttribute("aria-pressed")), ["false", "true"]);

  await s.click({ text: "使用者的問題" });
  assert.equal(saves(s).length, 2);
  assertSave(saves(s)[1], { p_page: "1-1a", p_value: { choice: "使用者的問題" } });
  assert.notEqual(saves(s)[1].p_req, saves(s)[0].p_req);
  assert.deepEqual(s.$$('[data-act="vote"]').map(b => b.getAttribute("aria-pressed")), ["true", "false"]);
  assert.match(status(s), /^已送出 ✓/);
  assert.deepEqual(room.responses.filter(r => r.page === "1-1a").map(r => [r.owner, r.sent]), [["p1", { choice: "使用者的問題" }]]);
});

test("投票：老師收件後選項鎖住，原本選的還在；這時就算點擊送到了也不會存檔", async () => {
  const { room, s } = await student(1, "1-1a");
  await s.click({ text: "設計的問題" });
  await teacherSets(room, s, "1-1a", { ended: true });
  assert.deepEqual(s.$$('[data-act="vote"]').map(b => [b.disabled, b.getAttribute("aria-pressed")]), [[true, "false"], [true, "true"]]);
  assert.match(status(s), /^已送出 ✓/);
  await s.act("vote", "使用者的問題");
  await s.tick(1500);
  assert.equal(saves(s).length, 1);
  assert.deepEqual(room.row("1-1a", "p1").sent, { choice: "設計的問題" });
  assert.deepEqual(s.$$('[data-act="vote"]').map(b => b.getAttribute("aria-pressed")), ["false", "true"]);
});

test("還沒開始作答：點擊送到了也不存檔", async () => {
  const { s } = await student(1, "1-1a", { pageState: {} });
  await s.act("vote", "設計的問題");
  await s.act("send");
  assert.deepEqual(saves(s), []);
});

test("送出被伺服器拒絕：照原因說明，不顯示已送出", async () => {
  const cases = [
    [{ ok: false, error: "CLOSED" }, "老師已經結束作答，這次沒有送出。"],
    [{ ok: false, error: "NOT_REP" }, "這一題不是由你送出。"],
    [{ ok: false, error: "SOMETHING_NEW" }, "沒有送出成功，請再按一次。"],
    [{ ok: false }, "網路不穩，還沒送出，請再按一次。"],
    [null, "網路不穩，還沒送出，請再按一次。"]
  ];
  for (const [reply, text] of cases) {
    const { room, s } = await student(1, "1-1a");
    s.rpc.once("lesson_save", reply);
    await s.click({ text: "設計的問題" });
    assert.equal(status(s), text);
    assert.equal(s.$(".status-line .dirty").textContent, text);
    assert.equal(room.row("1-1a", "p1"), null);
    // 選項還能按，再按一次就送出去
    await s.click({ text: "設計的問題" });
    assert.match(status(s), /^已送出 ✓/);
    assert.deepEqual(room.row("1-1a", "p1").sent, { choice: "設計的問題" });
  }
});

/* ---------- 便利貼：寫了才送、改了再送 ---------- */

test("便利貼：空白或只有空格不能送；打字後不用離開輸入框按鈕就亮；送出的是輸入框裡的字", async () => {
  const { room, s } = await student(1, "1-2");
  assert.equal(s.$("#w-1-2").getAttribute("maxlength"), "80"); // 這一頁的教材設定最多 80 字
  assert.equal(canSend(s), false);
  await s.type("#w-1-2", "   \n ");
  assert.equal(canSend(s), false);
  await s.type("#w-1-2", "門把太滑");
  assert.equal(canSend(s), true);
  assert.equal(status(s), "草稿尚未同步");
  await s.click(SEND);
  assert.equal(sent(s).length, 1);
  assertSave(sent(s)[0], { p_page: "1-2", p_value: { text: "門把太滑" } });
  assert.match(status(s), /^已送出 ✓ \d\d:\d\d$/);
  assert.equal(room.row("1-2", "p1").sent.text, "門把太滑");
  // 全部刪掉：又不能送了
  await s.type("#w-1-2", "");
  assert.equal(canSend(s), false);
});

test("便利貼送出後又修改：顯示有修改還沒送出和上次送出的時間；草稿自動存檔不算送出；改回原樣就恢復已送出", async () => {
  const { room, s } = await student(1, "1-2");
  await s.type("#w-1-2", "門把太滑");
  await s.click(SEND);
  await s.type("#w-1-2", "門把太滑了");
  assert.match(status(s), /^有修改還沒送出 ?上次送出 \d\d:\d\d$/);
  // 0.9 秒後草稿自動存到伺服器：投影上的還是上次送出的那一版，狀態也還是「有修改還沒送出」
  await s.tick(900);
  assert.deepEqual(saves(s).map(a => [a.p_send, a.p_value.text]), [[true, "門把太滑"], [false, "門把太滑了"]]);
  assert.equal(saves(s)[1].p_req, null);
  assert.equal(room.row("1-2", "p1").data.text, "門把太滑了");
  assert.equal(room.row("1-2", "p1").sent.text, "門把太滑");
  assert.match(status(s), /^有修改還沒送出/);
  assert.equal(canSend(s), true);
  // 改回和送出的一樣
  await s.type("#w-1-2", "門把太滑");
  assert.match(status(s), /^已送出 ✓/);
  // 改了再送：投影換成新的
  await s.type("#w-1-2", "門把太滑，手濕打不開");
  await s.click(SEND);
  assert.match(status(s), /^已送出 ✓/);
  assert.equal(room.row("1-2", "p1").sent.text, "門把太滑，手濕打不開");
  assert.equal(room.responses.filter(r => r.page === "1-2").length, 1);
});

test("同樣的內容再按一次送出：會再送一次（新的請求編號），仍然只有一筆作答", async () => {
  const { room, s } = await student(1, "1-2");
  await s.type("#w-1-2", "門把太滑");
  await s.click(SEND);
  assert.equal(canSend(s), true);
  await s.click(SEND);
  assert.deepEqual(sent(s).map(a => a.p_value.text), ["門把太滑", "門把太滑"]);
  assert.notEqual(sent(s)[0].p_req, sent(s)[1].p_req);
  assert.match(status(s), /^已送出 ✓/);
  assert.equal(room.responses.filter(r => r.page === "1-2").length, 1);
});

test("便利貼寫到一半老師收件：輸入框鎖住，沒送出的不會被送出；之前送出的那一版保留", async () => {
  const { room, s } = await student(1, "1-2");
  await s.type("#w-1-2", "第一版");
  await s.click(SEND);
  await s.type("#w-1-2", "第二版還沒送");
  await teacherSets(room, s, "1-2", { ended: true });
  await s.tick(3000);
  assert.equal(s.$("#w-1-2").disabled, true);
  assert.equal(s.$(SEND).disabled, true);
  assert.equal(sent(s).length, 1);
  assert.equal(room.row("1-2", "p1").sent.text, "第一版");
  assert.match(s.text(), /老師已結束作答，內容不能再修改。/);
});

/* ---------- 個人題：三色牌、回饋、規劃單、自學單、自己排 ---------- */

test("三色牌：顏色和依據都要有才能送，依據只有空格不算；先寫依據再選顏色也可以", async () => {
  const { s } = await student(2, "2-9a");
  assert.equal(canSend(s), false);
  await s.click('[data-act="tri"][data-v="green"]');
  assert.equal(canSend(s), false);
  await s.type("#tri-why", "   ");
  assert.equal(canSend(s), false);
  await s.type("#tri-why", "手套挑戰有三組卡住");
  assert.equal(canSend(s), true);
  await s.click('[data-act="tri"][data-v="yellow"]'); // 改選：只留最後選的
  assert.deepEqual(s.$$('[data-act="tri"][aria-pressed="true"]').map(b => b.dataset.v), ["yellow"]);
  await s.click(SEND);
  assert.equal(sent(s).length, 1);
  assertSave(sent(s)[0], { p_page: "2-9a", p_value: { c: "yellow", why: "手套挑戰有三組卡住" } });

  const other = (await student(2, "2-9a", { seat: 2 })).s;
  await other.type("#tri-why", "還沒有資料");
  assert.equal(canSend(other), false);
  await other.click('[data-act="tri"][data-v="red"]');
  assert.equal(canSend(other), true);
});

test("課堂回饋：每一題都要寫才能送；送出的是照題號排的陣列", async () => {
  const { s } = await student(1, "1-9");
  assert.equal(s.$$("textarea").length, 2);
  await s.type("#fb-1", "第 3 列應該放在規劃");
  assert.equal(canSend(s), false); // 只寫了第 2 題
  await s.type("#fb-0", "  ");
  assert.equal(canSend(s), false);
  await s.type("#fb-0", "測試最常被跳過");
  assert.equal(canSend(s), true);
  await s.click(SEND);
  assertSave(sent(s)[0], { p_page: "1-9", p_value: { a: ["測試最常被跳過", "第 3 列應該放在規劃"] } });
  assert.equal(s.text(SEND), "送出回饋");
});

test("自主學習規劃單：單選、簡答、複選都要填；複選照題目上的順序存，不是照點的順序；全部取消就不能送", async () => {
  const { s } = await student(11, "1-plan");
  const how = i => `[data-act="svc"][data-k="how"][data-i="${i}"]`;
  await s.click('[data-act="svr"][data-k="conf"][data-v^="7 成"]');
  await s.type("#sv-verify", "問家人");
  await s.click('[data-act="svr"][data-k="role"][data-v="都可以"]');
  assert.equal(canSend(s), false); // 複選一個都沒勾
  await s.check(how(4));
  assert.equal(canSend(s), true);
  await s.check(how(1));
  await s.check(how(4), false);
  await s.check(how(1), false);
  assert.equal(canSend(s), false);
  await s.check(how(3));
  await s.check(how(0));
  await s.click(SEND);
  assertSave(sent(s)[0], { p_page: "1-plan", p_value: {
    conf: "7 成，我先備知識還不錯，但我對這次課程沒有信心。",
    verify: "問家人",
    role: "都可以",
    how: ["我下課會用 5–10 分鐘翻課本當節的頁數。", "我會觀察身邊的人怎麼使用我們這組的產品。"]
  } });
  assert.deepEqual(s.$$('[data-act="svc"]').map(el => el.checked), [true, false, false, true, false]);
});

test("WSQ 自學單：標「可不寫」的不用寫；階段要選、也要寫內容才算；沒寫完時說明為什麼不能送", async () => {
  const { room, s } = await student(11, "1-3w");
  const hint = /標「可不寫」以外的題目都寫了，才能送出。/;
  assert.match(s.text(), hint);
  await s.type("#wq-w3", "先小量做才知道哪裡有問題");
  assert.equal(canSend(s), false);
  await s.choose("#wq-s1", "細部設計");
  assert.equal(canSend(s), false); // 選了階段但還沒寫要做什麼
  await s.type("#wq-s1-t", "   ");
  assert.equal(canSend(s), false);
  await s.type("#wq-s1-t", "決定尺寸和材料");
  assert.equal(canSend(s), true);
  // 打字時不重畫整頁，說明要等離開輸入框、下一次更新畫面才收起來
  await s.blur();
  await s.tick(1500);
  assert.doesNotMatch(s.text(), hint);
  await s.click(SEND);
  assertSave(sent(s)[0], { p_page: "1-3w", p_value: { w3: "先小量做才知道哪裡有問題", s1: { stage: "細部設計", text: "決定尺寸和材料" } } });
  // 想問的問題之後再補：算修改，要再送一次才會上 Q 牆
  await s.type("#wq-q1", "為什麼要試產？");
  assert.match(status(s), /^有修改還沒送出/);
  await s.click(SEND);
  assert.equal(room.row("1-3w", "p1").sent.q1, "為什麼要試產？");
});

test("自己排順序：名稱卡放進第一個空格；六格都放了才能送；拿回一張再放，會回到原本那一格", async () => {
  const { s } = await student(11, "1-5p");
  const slots = () => s.$$('[data-act="unpick"]').map(b => b.textContent);
  const pick = n => s.click(`[data-act="pick"][data-n="${n}"]`);
  assert.equal(s.$$('[data-act="pick"]').length, 6);
  for (const n of ["概念發展", "規劃", "系統整體設計", "細部設計", "測試修正"]) await pick(n);
  assert.deepEqual(slots(), ["概念發展", "規劃", "系統整體設計", "細部設計", "測試修正", "第 6 個階段"]);
  assert.equal(canSend(s), false);
  await pick("試產量產");
  assert.equal(canSend(s), true);
  assert.match(s.text(), /名稱卡都放好了/);
  // 前兩格排反了：都拿回來，照對的順序再放
  await s.click('[data-act="unpick"][data-i="1"]');
  assert.equal(canSend(s), false);
  assert.deepEqual(s.$$('[data-act="pick"]').map(b => b.textContent), ["規劃"]);
  await s.click('[data-act="unpick"][data-i="0"]');
  assert.deepEqual(slots().slice(0, 2), ["第 1 個階段", "第 2 個階段"]);
  await pick("規劃");
  await pick("概念發展");
  assert.deepEqual(slots(), STAGES);
  await s.click(SEND);
  assert.equal(sent(s).length, 1);
  assertSave(sent(s)[0], { p_page: "1-5p", p_value: { order: STAGES } });
  assert.match(s.text(), /送出後不會告訴你對錯。/);
});

/* ---------- 小組題：只有代表能送 ---------- */

test("排序搶答賽：六格名稱和六個說明都選了才能送；送出的是 lesson_sort_submit，帶順序、說明和請求編號", async () => {
  const room = classroom({ lesson: 1, page: "1-5", pageState: { open: true }, seats: 6, reps: { "1-5": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  s.rpc.on("lesson_sort_submit", a => {
    const r = room.row("1-5", "g1", true);
    r.data = { order: a.p_order, desc: a.p_desc };
    r.attempts = [...(r.attempts || []), { orderOk: true, descOk: false }];
    return { ok: true };
  });
  const SORT = '[data-act="sortsend"]';
  assert.equal(s.text(SORT), "送出（第 1 次，共 2 次）");
  for (const n of STAGES) await s.click(`[data-act="pick"][data-n="${n}"]`);
  assert.equal(canSend(s, SORT), false); // 說明還沒選
  const desc = ["B", "E", "F", "A", "C", "C"];
  for (let i = 0; i < 5; i++) await s.choose("#sd-" + i, desc[i]);
  assert.equal(canSend(s, SORT), false); // 還差一格
  await s.choose("#sd-5", desc[5]);
  assert.equal(canSend(s, SORT), true);
  await s.click(SORT);
  const calls = s.rpc.of("lesson_sort_submit");
  assert.equal(calls.length, 1);
  assert.ok(typeof calls[0].p_req === "string" && calls[0].p_req.length >= 8);
  assert.deepEqual({ ...calls[0], p_req: "*" }, { p_code: "1234", p_device: "device-1", p_order: STAGES, p_desc: desc, p_req: "*" });
  assert.deepEqual(sent(s), []); // 不走一般的送出
  // 第一次：順序對、說明錯
  assert.match(s.text(), /順序：對｜說明：錯，還剩 1 次機會/);
  assert.equal(s.text(SORT), "送出（第 2 次，共 2 次）");
  assert.equal(canSend(s, SORT), true);
});

test("排序搶答賽的結果：兩次都沒全對就不能再送；全對就恭喜、不用再送", async () => {
  const open = async attempts => {
    const room = classroom({ lesson: 1, page: "1-5", pageState: { open: true }, seats: 6, reps: { "1-5": { 1: 1 } } });
    room.answer("g1", "1-5", { order: STAGES, desc: ["B", "E", "F", "A", "C", "D"] }, { sent: false }).attempts = attempts;
    return openStudent({ room, seat: 1 });
  };
  let s = await open([{ orderOk: false, descOk: true }]);
  assert.match(s.text(), /順序：錯｜說明：對，還剩 1 次機會/);
  assert.equal(s.$(".st-main .banner.bad").textContent.startsWith("順序：錯"), true);
  assert.equal(canSend(s, '[data-act="sortsend"]'), true);

  s = await open([{ orderOk: true, descOk: false }, { orderOk: false, descOk: false }]);
  assert.match(s.text(), /順序：錯｜說明：錯，兩次機會用完了，等老師公布答案/);
  assert.equal(s.$('[data-act="sortsend"]'), null);
  assert.equal(s.$$(".st-main button").length, 6);
  assert.ok(s.$$(".st-main button").every(b => b.disabled));
  assert.equal(s.$("select"), null);

  // 第一次錯、第二次全對：算贏，不顯示上一次的錯
  s = await open([{ orderOk: false, descOk: false }, { orderOk: true, descOk: true }]);
  assert.match(s.text(), /全部答對！看投影等老師公布排名。/);
  assert.doesNotMatch(s.text(), /順序：|還剩|用完了/);
  assert.equal(s.$('[data-act="sortsend"]'), null);

  // 第一次就全對：還有一次機會也不能再送
  s = await open([{ orderOk: true, descOk: true }]);
  assert.match(s.text(), /全部答對！/);
  assert.equal(s.$('[data-act="sortsend"]'), null);
  assert.equal(s.$$(".st-main button").length, 6);
  assert.ok(s.$$(".st-main button").every(b => b.disabled));
});

test("排序搶答賽送出失敗：照原因跳提示，按鈕恢復可以再按", async () => {
  const cases = [[{ ok: false, error: "CLOSED" }, "老師已經結束作答。"], [{ ok: false, error: "NO_TRIES" }, "兩次機會已經用完。"], [NETWORK, "送出結果尚未確認，請再按一次。"]];
  for (const [reply, text] of cases) {
    const room = classroom({ lesson: 1, page: "1-5", pageState: { open: true }, seats: 6, reps: { "1-5": { 1: 1 } } });
    room.answer("g1", "1-5", { order: STAGES, desc: ["B", "E", "F", "A", "C", "D"] }, { sent: false });
    const s = await openStudent({ room, seat: 1 });
    s.rpc.on("lesson_sort_submit", reply);
    await s.click('[data-act="sortsend"]');
    assert.deepEqual(s.toasts(), [text]);
    assert.equal(canSend(s, '[data-act="sortsend"]'), true);
    assert.doesNotMatch(s.text(), /送出中…/);
  }
});

test("判斷 AI 計畫：六列都要選判斷和依據；選放錯要再選階段、選太籠統要寫改寫，才能送；由代表以小組名義送出", async () => {
  const room = classroom({ lesson: 1, page: "1-7", pageState: { open: true }, seats: 6, reps: { "1-7": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  const jv = (i, v) => s.click(`[data-act="jv"][data-i="${i}"][data-v="${v}"]`);
  assert.match(s.text(), /六列都要選完才能送出。/);
  for (let i = 0; i < 6; i++) await jv(i, "對");
  assert.equal(canSend(s), false); // 依據還沒選
  for (let i = 0; i < 6; i++) await s.choose("#jb-" + i, "BEFACD"[i]);
  assert.equal(canSend(s), true);
  assert.doesNotMatch(s.text(), /六列都要選完才能送出。/);

  await jv(0, "錯");
  assert.equal(canSend(s), false); // 放錯：還沒選應該在哪個階段
  await s.choose("#jt-0", "細部設計");
  assert.equal(canSend(s), true);
  await jv(3, "籠統");
  assert.equal(canSend(s), false); // 太籠統：還沒改寫
  await s.type("#jr-3", "  ");
  assert.equal(canSend(s), false);
  await s.type("#jr-3", "握把直徑 3 公分");
  assert.equal(canSend(s), true);

  await s.click(SEND);
  assert.equal(sent(s).length, 1);
  assertSave(sent(s)[0], { p_page: "1-7", p_kind: "g", p_slot: "1-7", p_value: { rows: [
    { v: "錯", basis: "B", to: "細部設計" }, { v: "對", basis: "E" }, { v: "對", basis: "F" },
    { v: "籠統", basis: "A", rewrite: "握把直徑 3 公分" }, { v: "對", basis: "C" }, { v: "對", basis: "D" }
  ] } });
  assert.deepEqual(room.row("1-7", "g1").sent.rows.map(r => r.v), ["錯", "對", "對", "籠統", "對", "對"]);
  assert.equal(room.row("1-7", "p1"), null); // 存在小組名下，不是個人
});

test("判斷 AI 計畫公布答案：判斷一樣才算對，放錯的還要階段也對；逐列標出答對或再想想", async () => {
  const answers = [
    { v: "錯", to: "細部設計", why: "選零件是細部設計。" }, { v: "對" }, { v: "錯", to: "規劃" },
    { v: "籠統" }, { v: "錯", to: "測試修正" }, { v: "錯", to: "系統整體設計" }
  ];
  const room = classroom({ lesson: 1, page: "1-7", pageState: { ended: true, answers }, seats: 6, reps: { "1-7": { 1: 1, 2: 4 } } });
  // 第 1 組：第 1、2、4 列對；第 3 列判斷對但階段錯；第 5 列判斷錯；第 6 列沒作答 → 3 列
  room.answer("g1", "1-7", { rows: [
    { v: "錯", to: "細部設計", basis: "A" }, { v: "對", basis: "E" }, { v: "錯", to: "概念發展", basis: "B" },
    { v: "籠統", rewrite: "x", basis: "A" }, { v: "對", basis: "C" }, {}
  ] });
  // 第 2 組：六列全對
  room.answer("g2", "1-7", { rows: answers.map(a => ({ v: a.v, to: a.to, basis: "B" })) });
  const s = await openStudent({ room, seat: 2 }), all = await openStudent({ room, seat: 4 });
  // 老師還沒按公布：不能先看到答案
  assert.doesNotMatch(s.text(), /老師公布答案了|答案：/);
  room.patch(state => { state.pages["1-7"].published = true; });
  await s.tick(1500); await all.tick(1500);

  assert.match(s.text(), /老師公布答案了：你們六列答對 3 列/);
  assert.equal(s.$(".st-main .banner.info").textContent, "老師已結束作答，內容不能再修改。");
  assert.deepEqual(s.$$(".jans").map(el => el.classList.contains("right")), [true, true, false, true, false, false]);
  const rows = s.$$(".jans").map(el => el.textContent.replace(/\s+/g, " "));
  assert.match(rows[0], /^✓ 答對 答案：放錯 → 細部設計選零件是細部設計。$/);
  assert.match(rows[2], /^✗ 再想想 答案：放錯 → 規劃｜你們：放錯 → 概念發展$/);
  assert.match(rows[3], /^✓ 答對 答案：太籠統$/);
  assert.match(rows[4], /^✗ 再想想 答案：放錯 → 測試修正｜你們：放對$/);
  assert.match(rows[5], /^✗ 再想想 答案：放錯 → 系統整體設計｜你們：沒有作答$/);

  assert.match(all.text(), /老師公布答案了：你們六列答對 6 列/);
  assert.equal(all.$$(".jans").length, 6);
  assert.ok(all.$$(".jans").every(el => el.classList.contains("right")));
  assert.equal(all.$$(".st-main .banner.ok").length, 1);
});

test("選產品的小組表單：要選產品、寫最不方便的情況；選「其他」要自己輸入產品名稱；六階段可以先不寫", async () => {
  const room = classroom({ lesson: 1, page: "1-8", pageState: { open: true }, seats: 6, reps: { "1-8": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  await s.type("#f-pain", "拉鍊常常卡住");
  assert.equal(canSend(s), false); // 還沒選產品
  await s.click('[data-act="prod"][data-v="水壺"]');
  assert.equal(canSend(s), true);
  assert.equal(s.$("#f-other"), null);
  await s.click('[data-act="prod"][data-v="其他"]');
  assert.equal(canSend(s), false);
  await s.type("#f-other", "  ");
  assert.equal(canSend(s), false);
  await s.type("#f-other", "鉛筆盒");
  assert.equal(canSend(s), true);
  await s.type("#f-st2", "搭配筆袋");
  await s.click(SEND);
  assert.equal(sent(s).length, 1);
  assertSave(sent(s)[0], { p_page: "1-8", p_kind: "g", p_slot: "1-8", p_value: { pain: "拉鍊常常卡住", product: { choice: "其他", other: "鉛筆盒" }, stages: [null, null, "搭配筆袋"] } });
  // 產品寫了、但把最不方便的情況清掉：不能送
  await s.type("#f-pain", " ");
  assert.equal(canSend(s), false);
});

test("量規互評：三項都給星、也寫了建議才能送；點第 n 顆就是 n 顆星，可以改少", async () => {
  const room = classroom({ lesson: 11, page: "1-8r", pageState: { open: true }, seats: 6, reps: { "1-8r": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  const star = (i, n) => s.click(`[data-act="star"][data-i="${i}"][data-v="${n}"]`);
  const shown = () => s.$$(".stars").map(el => el.textContent);
  assert.deepEqual(shown(), ["☆☆☆", "☆☆☆", "☆☆☆"]);
  await s.type("#rb-sug", "把測試寫得更具體");
  await star(0, 3); await star(1, 2);
  assert.equal(canSend(s), false); // 第三項還沒給
  await star(2, 1);
  assert.deepEqual(shown(), ["★★★", "★★☆", "★☆☆"]);
  assert.equal(canSend(s), true);
  await star(0, 1);
  assert.deepEqual(shown(), ["★☆☆", "★★☆", "★☆☆"]);
  await s.type("#rb-sug", "   ");
  assert.equal(canSend(s), false);
  await s.type("#rb-sug", "把測試寫得更具體");
  await s.click(SEND);
  assertSave(sent(s)[0], { p_page: "1-8r", p_kind: "g", p_slot: "1-8r", p_value: { stars: [1, 2, 1], suggest: "把測試寫得更具體" } });
});

test("需求句互診：兩個部分各自送出；選第一條（編號 0）也算選了；檢查要寫建議才能送", async () => {
  const room = classroom({ lesson: 12, page: "2-7x", pageState: { open: true }, seats: 6, reps: { "2-7x": { 1: 1 } } });
  room.answer("g1", "2-7", { needs: [{ who: "學生", when: "下午", need: "座位上有水喝" }, { who: "老師", when: "上課", need: "不用一直裝水" }] });
  const s = await openStudent({ room, seat: 1 });
  const PICK = '[data-act="sendpart"][data-part="pick"]', CHECK = '[data-act="sendpart"][data-part="check"]';
  assert.match(s.text(), /① 選一條我們最有把握的需求（給第 2 組檢查） 學生・下午：座位上有水喝 老師・上課：不用一直裝水/);
  assert.equal(canSend(s, PICK), false);
  assert.equal(canSend(s, CHECK), false);
  await s.click('[data-act="ncpick"][data-i="0"]');
  assert.equal(canSend(s, PICK), true);
  assert.equal(canSend(s, CHECK), false);
  await s.click(PICK);
  assertSave(sent(s)[0], { p_page: "2-7x", p_kind: "g", p_slot: "2-7x", p_part: "pick", p_value: 0 });

  await s.check('[data-act="ncchk"][data-i="1"]');
  assert.equal(canSend(s, CHECK), false); // 只勾不寫建議
  await s.type("#nc-sug", "情況可以更具體");
  assert.equal(canSend(s, CHECK), true);
  await s.click(CHECK);
  assert.equal(sent(s).length, 2);
  assertSave(sent(s)[1], { p_page: "2-7x", p_kind: "g", p_slot: "2-7x", p_part: "check", p_value: { c: [false, true, false], suggest: "情況可以更具體" } });
  // 兩部分存在同一筆小組作答裡，互不蓋掉
  assert.deepEqual(room.row("2-7x", "g1").sent, { pick: 0, check: { c: [false, true, false], suggest: "情況可以更具體" } });
  assert.match(status(s, '[data-status][data-part="pick"]'), /^已送出 ✓/);
  assert.match(status(s, '[data-status][data-part="check"]'), /^已送出 ✓/);
});

test("需求句互診：這組還沒有需求清單時，沒得選也不能送", async () => {
  const room = classroom({ lesson: 12, page: "2-7x", pageState: { open: true }, seats: 6, reps: { "2-7x": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  assert.match(s.text(), /你們組在 2-7 還沒有需求清單。/);
  assert.equal(s.$('[data-act="ncpick"]'), null);
  assert.equal(canSend(s, '[data-act="sendpart"][data-part="pick"]'), false);
});

test("最值得討論的一條：選一條、選顏色、寫依據，三樣都有才能送到投影", async () => {
  const room = classroom({ lesson: 2, page: "2-10", pageState: { open: true }, seats: 6, reps: { "2-10": { 1: 1 } } });
  room.answer("g1", "2-8", { ai: { lines: ["學生：要輕", "老人：字要大"], handed: true } });
  const s = await openStudent({ room, seat: 1 });
  assert.equal(s.text(SEND), "送到投影");
  await s.click('[data-act="pickl"][data-v="老人：字要大"]');
  await s.click('[data-act="pickc"][data-v="red"]');
  assert.equal(canSend(s), false);
  await s.type("#pick-why", "把老人說成都一樣");
  assert.equal(canSend(s), true);
  await s.click(SEND);
  assertSave(sent(s)[0], { p_page: "2-10", p_kind: "g", p_slot: "2-10", p_value: { line: "老人：字要大", c: "red", why: "把老人說成都一樣" } });
  assert.deepEqual(s.$$('[data-act="pickl"]').map(el => el.checked), [false, true]);
});

test("心聲卡：三題都寫才能送，送出時帶上這組的產品；勾「沒用過」換成另一組題目", async () => {
  const room = classroom({ lesson: 2, page: "2-6", pageState: { open: true }, seats: 6, state: { products: { 1: "水壺" } } });
  const s = await openStudent({ room, seat: 1 });
  assert.match(s.text(), /1\. 回想一個場景：當時在哪裡、什麼時候？你想做什麼？/);
  await s.type("#v-0", "體育課後");
  await s.type("#v-1", "單手打不開蓋子");
  assert.equal(canSend(s), false);
  await s.type("#v-2", "希望單手就能喝到水");
  assert.equal(canSend(s), true);
  await s.click(SEND);
  assertSave(sent(s)[0], { p_page: "2-6", p_slot: "2-6", p_value: { a: ["體育課後", "單手打不開蓋子", "希望單手就能喝到水"], product: "水壺", customProduct: false } });

  const other = await openStudent({ room, seat: 2 });
  await other.check("#v-unused");
  assert.match(other.text(), /1\. 你曾看過誰在什麼情況下使用？他當時在做什麼？/);
  assert.match(other.text(), /3\. 你猜對方希望做到什麼？請把觀察到的事和猜測分開。這一題是猜測，還要查證/);
  assert.equal(other.text(SEND), "送出「水壺」心聲卡");
});

test("代表替全組選產品：先跳確認，取消就不送；確定後以小組名義送出選的產品", async () => {
  const room = classroom({ lesson: 2, page: "2-6", pageState: { open: true }, seats: 6, reps: { "2-6": { 1: 1 } } });
  const s = await openStudent({ room, seat: 1 });
  s.confirmAnswer = false;
  await s.click('[data-act="groupproduct"][data-v="書包"]');
  assert.match(JSON.stringify(s.dialogs), /確定全組都寫「書包」嗎？選好後不能自己改。/);
  assert.deepEqual(saves(s), []);
  s.confirmAnswer = true;
  await s.click('[data-act="groupproduct"][data-v="書包"]');
  assert.equal(saves(s).length, 1);
  assertSave(saves(s)[0], { p_page: "2-6", p_kind: "g", p_slot: "2-6", p_value: { groupProduct: "書包" } });
  // 選好後全組（含代表自己）開始寫這個產品
  assert.match(s.text(), /這張心聲卡寫的是：書包/);
  const member = await openStudent({ room, seat: 3 });
  assert.match(member.text(), /這張心聲卡寫的是：書包/);
});

test("代表替全組選產品失敗：照原因跳提示", async () => {
  const cases = [[{ ok: false, error: "CLOSED" }, "老師還沒按開始。"], [{ ok: false, error: "NOT_REP" }, "產品要由代表選。"], [NETWORK, "沒有選成功，請再按一次。"]];
  for (const [reply, text] of cases) {
    const room = classroom({ lesson: 2, page: "2-6", pageState: { open: true }, seats: 6, reps: { "2-6": { 1: 1 } } });
    const s = await openStudent({ room, seat: 1 });
    s.rpc.once("lesson_save", reply);
    await s.click('[data-act="groupproduct"][data-v="書包"]');
    assert.deepEqual(s.toasts(), [text]);
    assert.equal(s.$('[data-act="groupproduct"][data-v="書包"]').disabled, false);
  }
});
