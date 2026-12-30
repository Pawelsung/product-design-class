/* 學生頁每一顆按鈕、欄位「按下去做了什麼」（js/student.js 的 click／input 處理）。
   6-8 要把 click 和 input 的 switch 改成動作表、之後拆檔；這裡把原本沒有測試保護的動作補上，改寫前後都要全過：
     按鈕 glove、glovec、swap、addneed、src、aidel、hand、wsqc、wsqo、wsqou；欄位 fsrc、swap。
   每一條看：存出去的請求和參數、畫面上看得到的結果、失敗時的提示。
   已經有測試的動作不重複寫：各題型送出（student-submit）、草稿（student-drafts）、登入（student-views、student-quick-wins）、
   補交與課後頁（makeup-student）、工具頁（tools-*）。按下去之前的檢查（忙碌、沒在上課中、換人了）在 click-guards。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, deferred, NETWORK } = require("./helpers/env.cjs");

const btn = (act, data = {}) => `[data-act="${act}"]` + Object.entries(data).map(([k, v]) => `[data-${k}="${v}"]`).join("");
const pressed = (s, sel) => s.$(sel).getAttribute("aria-pressed");
const canPress = (s, sel) => !s.$(sel).disabled;
const saves = s => s.rpc.of("lesson_save");
const flat = args => ({ page: args.p_page, kind: args.p_kind, part: args.p_part, value: args.p_value, send: args.p_send, slot: args.p_slot });
// 停下來 0.9 秒後自動存的草稿：回傳這段時間送出的那幾筆
async function drafts(s) { const n = saves(s).length; await s.tick(900); return saves(s).slice(n).map(flat); }
const open = async o => { const room = classroom({ seats: 6, pageState: { open: true }, ...o }); return { room, s: await openStudent({ room, seat: o.seat || 1 }) }; };

/* ---------- 2-2 手套挑戰 ---------- */
const GLOVE = { lesson: 2, page: "2-2", pageState: { open: true, round: 1, phase: "r1", ops: { 1: { 1: 1 } } } };
const glove = (i, v, r = 1) => btn("glove", { r, i, v }), why = (i, v, r = 1) => btn("glovec", { r, i, v });

test("手套挑戰：選「卡住了」才問原因，原因可以多選、照題目的順序存；改選別的就把原因拿掉", async () => {
  const { s } = await open({ ...GLOVE, seat: 2 });
  assert.equal(s.$(btn("glovec")), null);
  await s.click(glove(0, "卡住了"));
  assert.equal(pressed(s, glove(0, "卡住了")), "true");
  // 先點後面的原因，再點前面的
  await s.click(why(0, "其他"));
  await s.click(why(0, "卡片抽不出來"));
  assert.deepEqual(s.$$(btn("glovec")).filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.dataset.v), ["卡片抽不出來", "其他"]);
  assert.deepEqual(await drafts(s), [{ page: "2-2", kind: "p", part: null, value: { r1: { a0: "卡住了", c0: ["卡片抽不出來", "其他"] } }, send: false, slot: null }]);
  // 再點一次就取消那一個
  await s.click(why(0, "其他"));
  assert.equal(pressed(s, why(0, "其他")), "false");
  assert.deepEqual((await drafts(s)).map(d => d.value), [{ r1: { a0: "卡住了", c0: ["卡片抽不出來"] } }]);
  await s.click(glove(0, "順利完成"));
  assert.equal(s.$(btn("glovec")), null);
  assert.deepEqual((await drafts(s)).map(d => d.value), [{ r1: { a0: "順利完成" } }]);
});

test("手套挑戰：三個動作都選了才能送；操作者自己填的那一輪會記下來，不是操作者就不記", async () => {
  const { room, s } = await open({ ...GLOVE, seat: 1 });
  const SEND = btn("send");
  await s.click(glove(0, "順利完成")); await s.click(glove(1, "時間到沒做完"));
  assert.equal(canPress(s, SEND), false);
  await s.click(glove(2, "卡住了")); await s.click(why(2, "其他"));
  await s.click(SEND);
  const r1 = { a0: "順利完成", a1: "時間到沒做完", a2: "卡住了", c2: ["其他"], op: true };
  assert.deepEqual(room.row("2-2", "p1").sent, { r1 });
  // 第二輪換 2 號操作：第一輪的紀錄留著，1 號第二輪填的不算操作者
  room.patch(st => { st.pages["2-2"] = { open: true, round: 2, phase: "r2", ops: { 1: { 1: 1 }, 2: { 1: 2 } } }; });
  await s.tick(1500);
  await s.click(glove(0, "順利完成", 2));
  assert.deepEqual((await drafts(s)).map(d => d.value), [{ r1, r2: { a0: "順利完成" } }]);
  // 第一輪的操作者後來改成別人：1 號再改第一輪，操作者的記號就拿掉
  room.patch(st => { st.pages["2-2"].ops[1][1] = 3; });
  await s.tick(1500);
  await s.click(why(2, "夾鏈對不準、壓不緊"));
  assert.deepEqual((await drafts(s))[0].value.r1, { a0: "順利完成", a1: "時間到沒做完", a2: "卡住了", c2: ["夾鏈對不準、壓不緊", "其他"] });
});

/* ---------- 2-7 抽角色卡、換卡、需求清單 ---------- */
const DRAW = "lesson_draw_cards";
const cardsPage = (seg, data) => ({ lesson: 2, page: "2-7", pageState: { open: true, seg }, reps: { "2-7a": { 1: 1 }, "2-7b": { 1: 1 } }, responses: data ? [{ page: "2-7", owner: "g1", data }] : [] });

test("抽卡：由唸卡的人抽，送出後畫面換成抽到的角色卡", async () => {
  const { room, s } = await open(cardsPage(1));
  s.rpc.on(DRAW, () => { room.answer("g1", "2-7", { cards: [1, 3] }, { sent: false }); return { ok: true }; });
  await s.click(btn("draw"));
  const { p_req, ...args } = s.rpc.last(DRAW);
  assert.ok(p_req.length >= 8, "要帶請求編號");
  assert.deepEqual(args, { p_code: "1234", p_device: "device-1", p_swap: null, p_reason: null });
  assert.deepEqual(s.$$(".rolecard h3").map(h => h.textContent.slice(0, 1)), ["①", "③"]);
  assert.equal(s.$(btn("draw")), null);
});

test("換卡：選好要換的卡和原因才能按；選「其他」要寫原因，送出時寫成「其他：…」；換過就不能再換", async () => {
  const { room, s } = await open(cardsPage(1, { cards: [1, 2] }));
  const SWAP = btn("swap");
  assert.equal(canPress(s, SWAP), false);
  await s.choose("#sw-card", "2");
  assert.equal(canPress(s, SWAP), false);
  await s.choose("#sw-reason", "這個情境不會用到這個產品");
  assert.equal(canPress(s, SWAP), true);
  assert.equal(s.$("#sw-other"), null);
  await s.choose("#sw-reason", "其他");
  assert.equal(canPress(s, SWAP), false);
  const box = s.$("#sw-other");
  await s.type("#sw-other", "我們沒有阿嬤可以問");
  assert.equal(s.$("#sw-other"), box, "打字時輸入框不能被換掉");
  assert.equal(canPress(s, SWAP), true);
  // 換卡的選擇只留在這台，不會當成作答存出去
  await s.tick(900);
  assert.deepEqual(saves(s), []);
  s.rpc.on(DRAW, () => { room.answer("g1", "2-7", { cards: [1, 4], swap: { from: 2, to: 4 } }, { sent: false }); return { ok: true }; });
  await s.blur(); // 真的平板按按鈕時游標會離開輸入框，畫面才會重畫
  await s.click(SWAP);
  const { p_req, ...args } = s.rpc.last(DRAW);
  assert.ok(p_req.length >= 8, "要帶請求編號");
  assert.deepEqual(args, { p_code: "1234", p_device: "device-1", p_swap: 2, p_reason: "其他：我們沒有阿嬤可以問" });
  assert.match(s.text(), /已換過一次卡/);
  assert.equal(s.$(SWAP), null);
});

test("換卡失敗：說明原因，選好的還在，按鈕可以再按；選現成的原因就原樣送出", async () => {
  for (const [reply, text] of [[{ ok: false, error: "NO_SWAP" }, "已經換過一次了。"], [NETWORK, "換卡失敗，請再按一次。"], [null, "換卡失敗，請再按一次。"]]) {
    const { s } = await open(cardsPage(1, { cards: [1, 2] }));
    await s.choose("#sw-card", "1"); await s.choose("#sw-reason", "這個情境不會用到這個產品");
    s.rpc.once(DRAW, reply);
    await s.click(btn("swap"));
    assert.equal(s.rpc.last(DRAW).p_swap, 1);
    assert.equal(s.rpc.last(DRAW).p_reason, "這個情境不會用到這個產品");
    assert.deepEqual(s.toasts(), [text]);
    assert.equal(canPress(s, btn("swap")), true);
    assert.equal(s.$("#sw-card").value, "1");
  }
});

test("需求清單：再加一條；送出時沒寫完的那幾條不送，由整理的人以小組名義送", async () => {
  const { room, s } = await open(cardsPage(2, { cards: [1, 2] }));
  const rows = () => s.$$(".needrow").length, SEND = btn("sendpart", { part: "needs" });
  assert.equal(rows(), 3);
  await s.click(btn("addneed"));
  assert.equal(rows(), 4);
  assert.deepEqual(await drafts(s), [{ page: "2-7", kind: "g", part: "needs", value: [{}, {}, {}, {}], send: false, slot: "2-7b" }]);
  assert.equal(canPress(s, SEND), false);
  await s.type("#n-3-who", "通勤的學生"); await s.type("#n-3-need", "單手就能打開");
  await s.type("#n-1-who", "只寫了誰");
  assert.equal(canPress(s, SEND), true);
  await s.click(SEND);
  assert.deepEqual(flat(saves(s).at(-1)), { page: "2-7", kind: "g", part: "needs", value: [{ who: "通勤的學生", need: "單手就能打開" }], send: true, slot: "2-7b" });
  assert.deepEqual(room.row("2-7", "g1").sent.needs, [{ who: "通勤的學生", need: "單手就能打開" }]);
  assert.deepEqual(room.row("2-7", "g1").sent.cards, [1, 2], "抽到的卡還在");
  // 送出之後再加一條，接在已經有的後面
  await s.click(btn("addneed"));
  assert.equal(rows(), 2);
});

test("需求的來源：心聲卡和角色卡可以複選、照號碼排；手套挑戰、自己猜的各自勾；取消就拿掉", async () => {
  const room = classroom({ seats: 6, ...cardsPage(2, { cards: [3, 1] }) });
  const poll = room.handlers.lesson_poll;
  room.handlers.lesson_poll = a => ({ ...poll(a), voices: [{ a: ["甲", "乙", "丙"] }, { a: ["丁", "戊", "己"] }] });
  const s = await openStudent({ room, seat: 1 });
  const src = (t, v, i = 0) => btn("src", v === undefined ? { i, t } : { i, t, v });
  const saved = async () => (await drafts(s)).map(d => [d.part, d.value[0].src, d.value[1].src]);
  await s.check(src("voice", 2)); await s.check(src("voice", 1));
  await s.check(src("role", 3)); await s.check(src("role", 1));
  await s.check(src("glove"));
  await s.check(src("guess", undefined, 1));
  assert.deepEqual(await saved(), [["needs", { voice: [1, 2], role: [1, 3], glove: true }, { guess: true }]]);
  await s.check(src("voice", 1), false); await s.check(src("glove"), false);
  assert.deepEqual(await saved(), [["needs", { voice: [2], role: [1, 3], glove: false }, { guess: true }]]);
  // 重新整理後照存好的勾
  const again = await openStudent({ room, seat: 1 });
  assert.deepEqual([src("voice", 1), src("voice", 2), src("role", 1), src("glove")].map(q => again.$(q).checked), [false, true, true, false]);
});

/* ---------- 2-8 AI 比對 ---------- */
const AI = { lesson: 2, page: "2-8", ai: { 1: 1 }, reps: { "2-8": { 1: 1 } }, state: { products: { 1: "水壺" } } };
const aiLines = s => s.$$(".ailine span").map(el => el.textContent);

test("AI 回答區：貼上後拆成一條一條，刪掉不是需求的，再交給全組；交出去算存檔、不算送出", async () => {
  const { room, s } = await open(AI);
  const HAND = btn("hand");
  assert.equal(canPress(s, HAND), false);
  await s.type("#ai-raw", "以下是需求\n1. 要輕\n2. 好開\n希望有幫助", { inputType: "insertFromPaste" });
  assert.deepEqual(aiLines(s), ["以下是需求", "要輕", "好開", "希望有幫助"]);
  await s.blur();
  await s.click(btn("aidel", { i: 3 }));
  await s.click(btn("aidel", { i: 0 }));
  assert.deepEqual(aiLines(s), ["要輕", "好開"]);
  assert.deepEqual((await drafts(s)).map(d => [d.part, d.value.lines, d.value.handed, d.send]), [["ai", ["要輕", "好開"], undefined, false]]);
  await s.click(HAND);
  assert.deepEqual(flat(saves(s).at(-1)), { page: "2-8", kind: "g", part: "ai", value: { raw: "以下是需求\n1. 要輕\n2. 好開\n希望有幫助", lines: ["要輕", "好開"], handed: true }, send: false, slot: "2-8" });
  assert.equal(room.row("2-8", "g1").sent, undefined);
  // 畫面換成全組判斷，不能再改 AI 回答
  assert.equal(s.$("#ai-raw"), null);
  assert.equal(s.$$(btn("aij", { k: "t", v: "有" })).length, 2);
});

test("AI 回答只存了原文、還沒拆過（例如舊的草稿）：刪一條或直接交出去，都會先拆好", async () => {
  const raw = [{ page: "2-8", owner: "g1", data: { ai: { raw: "- 要輕\n- 好開" } } }];
  const a = await open({ ...AI, responses: raw });
  await a.s.click(btn("aidel", { i: 0 }));
  assert.deepEqual(aiLines(a.s), ["好開"]);
  const b = await open({ ...AI, responses: raw });
  await b.s.click(btn("hand"));
  assert.deepEqual(b.room.row("2-8", "g1").data.ai, { raw: "- 要輕\n- 好開", lines: ["要輕", "好開"], handed: true });
});

/* ---------- 自學單、目標客群 ---------- */
test("自學單的選擇題：選了就標出來、存成草稿，改選換成新的，兩題互不影響", async () => {
  const { s } = await open({ lesson: 12, page: "2-4w" });
  const pick = (k, v) => btn("wsqc", { k, v });
  await s.click(pick("w2", "訪談")); await s.click(pick("w3", "資料分析")); await s.click(pick("w2", "實地觀察"));
  assert.deepEqual([pick("w2", "訪談"), pick("w2", "實地觀察"), pick("w3", "資料分析")].map(q => pressed(s, q)), ["false", "true", "true"]);
  assert.deepEqual(await drafts(s), [{ page: "2-4w", kind: "p", part: null, value: { w2: "實地觀察", w3: "資料分析" }, send: false, slot: null }]);
});

test("自學單的排順序：放進第一個空格，點格子拿回來，再放會補回那一格；六格滿了不再動", async () => {
  // 目前的教材沒有用到這種題目（程式還在），借 2-4w 加一題
  const { s } = await open({ lesson: 12, page: "2-4w" });
  s.run('LESSONS[12].pages.find(p => p.id === "2-4w").sections[0].items.push({ key: "ord", kind: "order6", label: "排排看" }); render(true)');
  const STAGES = ["規劃", "概念發展", "系統整體設計", "細部設計", "測試修正", "試產量產"];
  const put = n => s.click(btn("wsqo", { k: "ord", n })), slots = () => s.$$(btn("wsqou")).map(b => b.textContent.slice(1));
  await put("規劃"); await put("細部設計"); await put("概念發展");
  assert.deepEqual(slots(), ["規劃", "細部設計", "概念發展", "？", "？", "？"]);
  await s.click(btn("wsqou", { k: "ord", i: 1 }));
  assert.deepEqual(slots(), ["規劃", "？", "概念發展", "？", "？", "？"]);
  assert.ok(s.$(btn("wsqo", { n: "細部設計" })), "拿回來的卡回到上面");
  await put("系統整體設計");
  assert.deepEqual((await drafts(s)).map(d => d.value), [{ ord: ["規劃", "系統整體設計", "概念發展", null, null, null] }]);
  for (const n of STAGES.filter(x => s.$(btn("wsqo", { n: x })))) await put(n);
  const full = slots();
  assert.deepEqual([...full].sort(), [...STAGES].sort());
  await s.act("wsqo", null, { data: { k: "ord", n: "規劃" } });
  assert.deepEqual(slots(), full);
});

test("目標客群：每條需求選清單上的來源，選了就存；第幾條對第幾個，沒選的留空", async () => {
  const { s } = await open({ lesson: 12, page: "2-12", reps: { "2-12": { 1: 1 } }, responses: [{ page: "2-7", owner: "g1", data: {}, sent: { needs: [{ who: "學生", need: "要輕" }, { who: "阿嬤", need: "好開" }] } }] });
  assert.match(s.$("#f-s2").textContent, /清單第 2 條：阿嬤・好開/);
  await s.choose("#f-s2", "2");
  await s.choose("#f-s0", "other");
  assert.deepEqual([0, 1, 2].map(i => s.$("#f-s" + i).value), ["other", "", "2"]);
  assert.deepEqual(await drafts(s), [{ page: "2-12", kind: "g", part: null, value: { needSrc: ["other", null, "2"] }, send: false, slot: "2-12" }]);
});

/* ---------- 等不等回應 ---------- */
test("哪些按鈕會等伺服器回應、哪些不等，和原本一樣", async () => {
  // 回傳「伺服器還沒回，這一下就算處理完了嗎」
  const early = async (s, fn, target, reply = NETWORK) => {
    const wait = deferred(), n = s.rpc.of(fn).length; let done = false;
    s.rpc.once(fn, wait.promise);
    const job = s.click(target).then(() => { done = true; });
    await s.flush(); await s.flush();
    const r = done;
    assert.equal(s.rpc.of(fn).length, n + 1, target + " 要送出一次");
    wait.resolve(reply); await job; await s.flush();
    return r;
  };
  // 存作答：不等，畫面先顯示傳送中
  assert.equal(await early((await open({ lesson: 1, page: "1-1a" })).s, "lesson_save", btn("vote")), true, "vote");
  const wall = (await open({ lesson: 1, page: "1-2" })).s;
  await wall.type("#w-1-2", "門把太滑");
  assert.equal(await early(wall, "lesson_save", btn("send")), true, "send");
  const ai = (await open({ ...AI, responses: [{ page: "2-8", owner: "g1", data: { ai: { raw: "- 要輕" } } }] })).s;
  assert.equal(await early(ai, "lesson_save", btn("hand")), true, "hand");
  const needs = (await open(cardsPage(2, { needs: [{ who: "學生", need: "要輕" }] }))).s;
  assert.equal(await early(needs, "lesson_save", btn("sendpart", { part: "needs" })), true, "sendpart");
  // 登入、抽卡、換卡、選產品：要等回應才知道結果
  const draw = (await open(cardsPage(1))).s;
  assert.equal(await early(draw, DRAW, btn("draw")), false, "draw");
  const swap = (await open(cardsPage(1, { cards: [1, 2] }))).s;
  await swap.choose("#sw-card", "1"); await swap.choose("#sw-reason", "這個情境不會用到這個產品");
  assert.equal(await early(swap, DRAW, btn("swap")), false, "swap");
  // 失敗之後補查一次課堂狀態，那一次不等
  const hang = deferred(), n = draw.rpc.of("lesson_poll").length;
  draw.rpc.once(DRAW, NETWORK); draw.rpc.once("lesson_poll", hang.promise);
  await draw.click(btn("draw"));
  assert.equal(draw.rpc.of("lesson_poll").length, n + 1);
  hang.resolve(NETWORK);
  const product = (await open({ lesson: 2, page: "2-6", reps: { "2-6": { 1: 1 } } })).s;
  assert.equal(await early(product, "lesson_save", btn("groupproduct", { v: "書包" })), false, "groupproduct");
  const join = await openStudent({ lesson: 1, page: "1-2", seats: 6 });
  await join.type("#seat-in", "3");
  assert.equal(await early(join, "lesson_join", btn("join")), false, "join");
});
