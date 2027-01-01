/* 學生端的同步（里程碑 3）：
   (a)「沒變就不傳」的輪詢（CLASSROOM_SYNC.lean、lesson_poll_v2）與輪詢間隔（pollDelay、CLASSROOM_SYNC.idleMs）
   (b) 小組代表沒同步的修改，重新整理後救得回來
   (c) 救回的草稿自動補存一次
   (d) sweepDrafts：清掉放太久的草稿
   (e) 畫面在背景時，半秒一次的更新先停

   伺服器用 tests/helpers/env.cjs 的 classroom()；lesson_poll_v2 在這裡另外接一個照規格回的替身（leanServer）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createEnv, classroom, openStudent, deferred, NETWORK } = require("./helpers/env.cjs");

const DAY = 86400000;
const HEX64 = /^[a-f0-9]{64}$/;
const WALL = '#app [data-bind="wall"]';

/* 照規格回的 lesson_poll_v2：內容和上次的指紋一樣就只回時間，不一樣回完整內容加新的指紋。
   enabled: false ＝ 這堂課沒開，回完整內容加 lean:false。log 記每一次怎麼回的。要在 openStudent 之前呼叫。 */
function leanServer(room, { enabled = true } = {}) {
  const api = { enabled, log: [] };
  room.handlers.lesson_poll_v2 = a => {
    const full = room.handlers.lesson_poll(a);
    if (!full || full.ok === false) { api.log.push("error"); return full; }
    if (!api.enabled) { api.log.push("off"); return { ...full, lean: false }; }
    const { now, ...rest } = full;
    const etag = crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex");
    if (full.status === "active" && a.p_etag === etag) { api.log.push("unchanged"); return { ok: true, now, status: "active", lean: true, etag, unchanged: true }; }
    api.log.push("full");
    return { ...full, lean: true, etag };
  };
  return api;
}
/* 開一台學生平板。lean／idleMs／stream：一載入就是這個設定（接在 common.js 後面設，第一次輪詢就生效）。 */
function open(room, { seat = 1, lean, idleMs, stream, ...rest } = {}) {
  const tail = (lean ? "\n;CLASSROOM_SYNC.lean = true;" : "") + (idleMs ? "\n;CLASSROOM_SYNC.idleMs = " + idleMs + ";" : "") +
    (stream ? "\n;CLASSROOM_SYNC.stream = " + JSON.stringify(stream) + ";" : "");
  return openStudent({ room, seat, random: 0.5, scripts: { transform: (file, src) => file === "js/common.js" ? src + tail : src }, ...rest });
}
/* 一間開了「沒變就不傳」的課堂，1 號已登入，停在便利貼頁（開放作答） */
async function leanRoom(o = {}) {
  const room = classroom({ lesson: 1, page: "1-2", pageState: { open: true }, ...o });
  const server = leanServer(room);
  const s = await open(room, { lean: true });
  return { room, server, s };
}
const v2 = s => s.rpc.of("lesson_poll_v2");
const etags = s => v2(s).map(a => a.p_etag);
const count = (s, fn) => s.rpc.of(fn).length;
const draftKeys = s => s.storage.local.keys().filter(k => /^(pending|draft):/.test(k));
/* 這台儲存空間當下的內容，另外抄一份（給「這時候重新整理」的另一台用，之後原本那台再怎麼改都不影響） */
const storageCopy = s => Object.fromEntries(s.storage.local.keys().map(k => [k, s.storage.local.getJSON(k)]));
const netbarHidden = s => s.$("#netbar").hidden;
const unchangedReply = (s, etag, more = {}) => ({ ok: true, now: s.now(), status: "active", lean: true, etag, unchanged: true, ...more });

/* ====================== (a) 沒變就不傳 ====================== */

test("lean 沒開：只打 lesson_poll；開了以後第一次不帶指紋，之後帶伺服器給的那一個", async () => {
  const room = classroom({ lesson: 1, page: "1-2" });
  const server = leanServer(room);
  const s = await open(room);
  await s.tick(4500);
  assert.equal(count(s, "lesson_poll"), 4, "載入一次加三次輪詢");
  assert.equal(count(s, "lesson_poll_v2"), 0, "預設不打新的函式");
  s.run("CLASSROOM_SYNC.lean = true");
  await s.tick(1500);
  assert.deepEqual(etags(s), [null], "手上沒有指紋：帶 null");
  await s.tick(1500);
  assert.equal(etags(s).length, 2);
  assert.match(etags(s)[1], HEX64);
  assert.deepEqual(server.log, ["full", "unchanged"]);
  assert.equal(count(s, "lesson_poll"), 4, "開了以後不再打舊的");
});

test("一載入就開著 lean：第一次就打 lesson_poll_v2（不帶指紋），畫面照常畫出來", async () => {
  const { s, server } = await leanRoom();
  assert.deepEqual(s.rpc.names().filter(n => /poll/.test(n)), ["lesson_poll_v2"]);
  assert.deepEqual(etags(s), [null]);
  assert.deepEqual(server.log, ["full"]);
  assert.match(s.text(), /第 1 組・1 號/);
  assert.ok(s.$(WALL), "便利貼輸入框畫出來了");
});

test("伺服器回「沒變」：畫面不重畫、時間照樣對時、下一次輪詢照排", async () => {
  const { s, server } = await leanRoom();
  const box = s.$(WALL), top = s.$("#app").firstChild;
  // 這一次的回覆帶一個快 7 秒的伺服器時間
  s.rpc.once("lesson_poll_v2", a => unchangedReply(s, a.p_etag, { now: s.now() + 7000 }));
  await s.tick(1500);
  assert.equal(s.run("Clock.now() - Date.now()"), 7000, "沒變的回覆也要對時");
  assert.equal(s.$(WALL), box, "輸入框還是同一個節點");
  assert.equal(s.$("#app").firstChild, top, "整頁沒有被換掉");
  assert.equal(netbarHidden(s), true, "不能當成斷線");
  assert.equal(s.run("S.phase"), "active");
  assert.equal(s.timers.count(1500), 1, "排了下一次");
  await s.tick(3000);
  assert.deepEqual(server.log, ["full", "unchanged", "unchanged"]);
  assert.equal(new Set(etags(s).slice(1)).size, 1, "一直帶同一個指紋");
  assert.equal(count(s, "lesson_poll"), 0);
  assert.equal(count(s, "lesson_save"), 0);
});

test("學生正在打字時回「沒變」：輸入框和打到一半的字都還在", async () => {
  const { s } = await leanRoom();
  await s.type(WALL, "打到一半");
  const box = s.$(WALL);
  await s.tick(600); // 還沒到自動存檔的 0.9 秒；先讓輪詢時間到
  await s.tick(200);
  await s.tick(700); // 這裡輪詢過一次（1500），也存過草稿（900）
  assert.equal(s.$(WALL), box);
  assert.equal(box.value, "打到一半");
});

test("被登出再登入：重新登入後第一次不帶指紋，拿到完整內容後才又開始帶", async () => {
  const { room, s, server } = await leanRoom();
  await s.tick(1500);
  room.join("device-1", 1, "revoked");
  await s.tick(1500);
  assert.match(s.text(), /這台裝置已經被登出/);
  assert.equal(count(s, "lesson_poll"), 0, "被登出走原本的流程，不退回舊函式");
  room.join("device-1", 1);
  await s.tick(1500);
  assert.match(s.text(), /第 1 組・1 號/);
  await s.tick(1500);
  const sent = etags(s);
  // 0 載入、1 沒變、2 被登出（出發時還帶著）、3 重新登入（不帶）、4 又開始帶
  assert.equal(sent[3], null, "重新登入那一次不能帶上一個人的指紋");
  assert.match(sent[4], HEX64);
  assert.deepEqual(server.log, ["full", "unchanged", "full", "full", "unchanged"]);
});

test("斷線恢復：恢復那一次不帶指紋（拿完整內容），補送存檔失敗的草稿，之後才回到「沒變」", async () => {
  const { room, s, server } = await leanRoom();
  await s.type(WALL, "斷線時寫的");
  // 草稿存檔和它後面那一次補查都連不上
  s.rpc.once("lesson_save", NETWORK);
  s.rpc.once("lesson_poll_v2", NETWORK);
  await s.tick(900);
  assert.match(s.text(), /先存在這台，連上網後會再試著同步/);
  assert.equal(netbarHidden(s), false, "顯示網路中斷");
  assert.equal(count(s, "lesson_poll"), 0, "連不上不是「伺服器沒有新函式」，不退回舊的");
  assert.equal(s.timers.count(2000), 2, "輪詢和草稿補送都照退避時間重試（約 2 秒）");
  const before = etags(s).length;
  await s.tick(2000);
  assert.equal(etags(s)[before], null, "恢復那一次不帶指紋");
  assert.equal(netbarHidden(s), true);
  assert.deepEqual(s.rpc.of("lesson_save").map(a => [a.p_value.text, a.p_send]), [["斷線時寫的", false], ["斷線時寫的", false]], "草稿補送了");
  assert.equal(room.row("1-2", "p1").data.text, "斷線時寫的");
  await s.blur();
  assert.match(s.text(), /草稿（已自動儲存）/);
  await s.tick(3000);
  assert.equal(server.log.at(-1), "unchanged");
  assert.equal(count(s, "lesson_save"), 2, "之後不再重送");
});

test("輪詢一直回「沒變」、只有存檔連不上：草稿照自己的退避時間補送，不用等內容變動", async () => {
  const { room, s, server } = await leanRoom();
  await s.type(WALL, "只有存檔失敗");
  s.rpc.once("lesson_save", NETWORK);
  await s.tick(900);
  assert.match(s.text(), /先存在這台/);
  assert.equal(server.log.at(-1), "unchanged", "存檔失敗後那一次補查，伺服器說沒變");
  assert.equal(netbarHidden(s), true);
  assert.equal(s.timers.count(1500), 1, "有草稿沒同步：照 1.5 秒輪詢");
  await s.tick(2000);
  assert.equal(count(s, "lesson_save"), 2);
  assert.equal(room.row("1-2", "p1").data.text, "只有存檔失敗");
});

test("applyPageChange（換頁通知）之後：下一次輪詢不帶指紋", async () => {
  const room = classroom({ lesson: 1, page: "1-4", pageState: {}, state: { draftId: "draft-1" } });
  leanServer(room);
  const s = await open(room, { lean: true });
  s.run("CLASSROOM_SYNC.direct = true");
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64);
  assert.equal(s.run('applyPageChange({ rev: S.session.rev + 1, from: "1-4", page: "1-3" }, pageBinding())'), true);
  room.setPage("1-3"); // 伺服器也換到這一頁了
  await s.tick(1500);
  assert.equal(etags(s).at(-1), null, "本機的內容已經不是那個指紋對應的內容");
  assert.equal(s.run("effPageId()"), "1-3");
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64);
  assert.equal(count(s, "lesson_poll"), 0);
});

test("查詢出發後才收到換頁通知，伺服器卻回「沒變」：這一次改用 lesson_poll 重讀，但不停用 v2，下一次照樣打 v2（不帶指紋）", async () => {
  const room = classroom({ lesson: 1, page: "1-4", pageState: {}, state: { draftId: "draft-1" } });
  const server = leanServer(room);
  const s = await open(room, { lean: true });
  s.run("CLASSROOM_SYNC.direct = true");
  const d = deferred();
  s.rpc.once("lesson_poll_v2", d.promise);
  await s.tick(1500);
  const sent = etags(s).at(-1);
  assert.match(sent, HEX64);
  assert.equal(s.run('applyPageChange({ rev: S.session.rev + 1, from: "1-4", page: "1-3" }, pageBinding())'), true);
  room.setPage("1-3");
  d.resolve(unchangedReply(s, sent));
  await s.flush();
  assert.equal(count(s, "lesson_poll"), 1, "退回舊的查法拿完整內容");
  assert.equal(s.run("effPageId()"), "1-3");
  assert.equal(netbarHidden(s), true);
  assert.equal(etags(s).length, 2, "同一次沒有再打第二次 v2");
  // 回覆本身沒有錯，只是這台已經換頁：不算「不合規格」，不能停用 60 秒
  await s.tick(1500);
  assert.equal(etags(s).length, 3, "下一次輪詢照樣打 v2");
  assert.equal(etags(s)[2], null, "lesson_poll 拿回來的內容沒有指紋：不帶");
  assert.equal(count(s, "lesson_poll"), 1, "只有那一次用舊的查法");
  assert.equal(server.log.at(-1), "full");
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64, "拿到完整內容後又開始帶指紋");
  assert.equal(server.log.at(-1), "unchanged");
  await s.tick(57000);
  assert.equal(count(s, "lesson_poll"), 1, "之後一分鐘都沒有再退回舊的");
  assert.equal(s.run("effPageId()"), "1-3");
});

test("查詢途中草稿存好了、伺服器回的是存檔前算的「沒變」：不沿用，這一次改用 lesson_poll 重讀，剛存的內容還在，也不停用 v2", async () => {
  const { room, s, server } = await leanRoom();
  await s.tick(1000);
  await s.type(WALL, "查詢途中存的");
  // 0.5 秒後的輪詢先出發（伺服器這時算出「沒變」），回覆卡在路上；再 0.4 秒草稿存檔出發並存好
  const d = deferred();
  s.rpc.once("lesson_poll_v2", a => d.promise.then(() => unchangedReply(s, a.p_etag)));
  await s.tick(900);
  assert.equal(count(s, "lesson_save"), 1);
  assert.equal(room.row("1-2", "p1").data.text, "查詢途中存的");
  d.resolve();
  await s.flush();
  assert.equal(count(s, "lesson_poll"), 1, "手上的內容已經不是那個指紋對應的：改抓完整的");
  await s.blur();
  assert.equal(s.$(WALL).value, "查詢途中存的");
  assert.match(s.text(), /草稿（已自動儲存）/);
  assert.equal(netbarHidden(s), true);
  const n = etags(s).length;
  await s.tick(1500);
  assert.equal(etags(s).length, n + 1, "下一次照樣打 v2，沒有停用 60 秒");
  assert.equal(etags(s).at(-1), null);
  assert.equal(server.log.at(-1), "full");
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64);
  assert.equal(server.log.at(-1), "unchanged");
  assert.equal(s.$(WALL).value, "查詢途中存的");
  assert.equal(count(s, "lesson_save"), 1);
  assert.equal(count(s, "lesson_poll"), 1);
});

test("超過 60 秒沒有對過（例如平板休眠）：下一次不帶指紋", async () => {
  const { s, server } = await leanRoom();
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64);
  s.clock.advance(s.now() + 61000); // 時間直接跳過去，中間的計時器都沒跑
  await s.tick(0);
  assert.equal(etags(s).at(-1), null);
  assert.equal(server.log.at(-1), "full");
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64, "拿到完整內容後又開始帶");
});

test("連續 90 秒都回「沒變」：每次對過就算新的，不會因為第一次拿到內容已經超過 60 秒而重抓", async () => {
  const { s, server } = await leanRoom();
  await s.tick(90000);
  assert.equal(etags(s).length, 61);
  assert.equal(etags(s).filter(t => t === null).length, 1, "只有載入那一次不帶指紋");
  assert.deepEqual([...new Set(server.log.slice(1))], ["unchanged"]);
});

test("59 秒內的快照還能用：照樣帶指紋", async () => {
  const { s } = await leanRoom();
  await s.tick(1500);
  s.clock.advance(s.now() + 58000);
  await s.tick(0);
  assert.match(etags(s).at(-1), HEX64);
});

test("沒帶指紋，伺服器卻回「沒變」：手上沒有內容可以沿用，退回 lesson_poll，60 秒內不再打 v2", async () => {
  const room = classroom({ lesson: 1, page: "1-2" });
  leanServer(room);
  const s = await open(room, { lean: true, before: e => e.rpc.once("lesson_poll_v2", () => ({ ok: true, now: 1, status: "active", lean: true, etag: "a".repeat(64), unchanged: true })) });
  assert.deepEqual(s.rpc.names().filter(n => /poll/.test(n)), ["lesson_poll_v2", "lesson_poll"]);
  assert.match(s.text(), /第 1 組・1 號/, "用舊函式的內容畫出來");
  await s.tick(58500);
  assert.equal(etags(s).length, 1);
  assert.equal(count(s, "lesson_poll"), 40);
  await s.tick(1500);
  assert.deepEqual(etags(s), [null, null], "60 秒後再試一次，從沒有指紋開始");
});

const BAD_REPLIES = [
  ["完整內容的 etag 不是 64 位十六進位", (full, sent) => ({ ...full, lean: true, etag: "abc" })],
  ["完整內容的 etag 有大寫", (full, sent) => ({ ...full, lean: true, etag: "A".repeat(64) })],
  ["lean:true 卻沒有 etag", (full, sent) => ({ ...full, lean: true })],
  ["lean:true 卻沒有課堂內容", (full, sent) => ({ ok: true, now: full.now, status: "active", lean: true, etag: "b".repeat(64) })],
  ["unchanged 卻帶了 session", (full, sent) => ({ ok: true, now: full.now, status: "active", lean: true, etag: sent, unchanged: true, session: full.session })],
  ["unchanged 的 etag 和送出去的不一樣", (full, sent) => ({ ok: true, now: full.now, status: "active", lean: true, etag: "c".repeat(64), unchanged: true })]
];
for (const [name, make] of BAD_REPLIES) {
  test("回覆不合規格（" + name + "）：退回 lesson_poll，60 秒內不再打 v2，畫面不受影響", async () => {
    const { room, s } = await leanRoom();
    await s.tick(1500);
    assert.equal(etags(s).length, 2);
    s.rpc.once("lesson_poll_v2", a => make(room.handlers.lesson_poll(a), a.p_etag));
    room.setPage("1-4"); // 老師同時換了頁：要靠退回去的那一次拿到
    await s.tick(1500);
    assert.equal(etags(s).length, 3);
    assert.equal(count(s, "lesson_poll"), 1, "同一次就用舊函式重查");
    assert.equal(s.run("effPageId()"), "1-4");
    assert.equal(netbarHidden(s), true);
    await s.tick(58500);
    assert.equal(etags(s).length, 3, "60 秒內都打舊的");
    assert.equal(count(s, "lesson_poll"), 40);
    await s.tick(1500);
    assert.equal(etags(s).length, 4, "60 秒後再試");
    assert.equal(etags(s)[3], null, "退回期間的內容沒有指紋");
    assert.equal(count(s, "lesson_poll"), 40);
  });
}

test("伺服器沒有 lesson_poll_v2（error SERVER）：退回 lesson_poll，60 秒後才再試", async () => {
  const room = classroom({ lesson: 1, page: "1-2" });
  const s = await open(room, { lean: true, before: e => e.rpc.on("lesson_poll_v2", { ok: false, error: "SERVER" }) });
  assert.deepEqual(s.rpc.names().filter(n => /poll/.test(n)), ["lesson_poll_v2", "lesson_poll"]);
  assert.match(s.text(), /第 1 組・1 號/);
  assert.equal(netbarHidden(s), true);
  await s.tick(58500);
  assert.equal(etags(s).length, 1, "60 秒內不再試");
  assert.equal(count(s, "lesson_poll"), 40);
  await s.tick(1500);
  assert.equal(etags(s).length, 2, "滿 60 秒再試一次");
  assert.equal(count(s, "lesson_poll"), 41, "還是沒有：再退回");
  // 這段時間老師換頁照樣收得到
  room.setPage("1-4");
  await s.tick(1500);
  assert.equal(s.run("effPageId()"), "1-4");
});

test("連不上（NETWORK）：顯示網路中斷、照退避時間重試，不退回舊函式也不停用 v2", async () => {
  const { s } = await leanRoom();
  s.rpc.once("lesson_poll_v2", NETWORK);
  await s.tick(1500);
  assert.equal(netbarHidden(s), false);
  assert.match(s.text(), /網路中斷，正在重新連線/);
  assert.equal(count(s, "lesson_poll"), 0);
  assert.equal(s.timers.count(2000), 1, "退避約 2 秒");
  assert.equal(s.timers.count(1500), 0);
  await s.tick(2000);
  assert.equal(etags(s).length, 3, "重試還是打 v2");
  assert.equal(netbarHidden(s), true);
});

test("課堂結束（NO_SESSION）：照原本流程回到下課畫面，不退回舊函式", async () => {
  const { room, s } = await leanRoom();
  room.session.active = false;
  await s.tick(1500);
  assert.equal(s.run("S.phase"), "code");
  assert.equal(s.run("!!S.ended"), true, "剛剛還在線上：是下課，不是代碼打錯");
  assert.equal(count(s, "lesson_poll"), 0);
  assert.equal(s.timers.count(1500), 0, "不再輪詢");
});

test("這堂課沒開 lean（回完整內容加 lean:false）：照常使用，下一次仍打 v2、不帶指紋", async () => {
  const room = classroom({ lesson: 1, page: "1-2" });
  const server = leanServer(room, { enabled: false });
  const s = await open(room, { lean: true });
  assert.match(s.text(), /第 1 組・1 號/);
  room.setPage("1-4");
  await s.tick(1500);
  assert.equal(s.run("effPageId()"), "1-4", "內容照常更新");
  await s.tick(1500);
  assert.deepEqual(etags(s), [null, null, null], "沒有指紋可帶");
  assert.equal(count(s, "lesson_poll"), 0, "不退回舊函式");
  // 老師中途開啟：下一次就拿到指紋
  server.enabled = true;
  await s.tick(3000);
  assert.match(etags(s).at(-1), HEX64);
  assert.deepEqual(server.log, ["off", "off", "off", "full", "unchanged"]);
});

test("草稿存好後舊指紋作廢：下一次不帶指紋、拿完整內容，畫面和狀態都對；再下一次帶新的指紋", async () => {
  const { room, s, server } = await leanRoom();
  await s.tick(1500);
  const first = etags(s).at(-1);
  await s.type(WALL, "我的便利貼");
  await s.tick(900);
  assert.equal(room.row("1-2", "p1").data.text, "我的便利貼");
  await s.tick(600);
  assert.equal(etags(s).at(-1), null, "存檔成功後，手上的指紋對不上伺服器的新內容：不帶");
  assert.equal(server.log.at(-1), "full");
  await s.blur();
  assert.equal(s.$(WALL).value, "我的便利貼");
  assert.match(s.text(), /草稿（已自動儲存）/);
  await s.tick(1500);
  assert.notEqual(etags(s).at(-1), first);
  assert.match(etags(s).at(-1), HEX64);
  assert.equal(server.log.at(-1), "unchanged");
  assert.equal(count(s, "lesson_save"), 1);
  assert.equal(count(s, "lesson_poll"), 0);
});

test("一直「沒變」之後老師收票：下一次拿到完整內容，輸入框鎖住、還沒存的草稿不再送", async () => {
  const { room, s, server } = await leanRoom();
  await s.tick(3000);
  assert.deepEqual(server.log, ["full", "unchanged", "unchanged"]);
  await s.tick(1000);
  await s.type(WALL, "來不及存");
  room.patch(state => { state.pages["1-2"] = { ended: true }; });
  await s.tick(500);
  assert.equal(server.log.at(-1), "full");
  assert.match(s.text(), /老師已結束作答，內容不能再修改/);
  assert.equal(s.$(WALL).disabled, true);
  await s.tick(3000);
  assert.equal(count(s, "lesson_save"), 0, "收票後不送草稿");
  assert.equal(server.log.at(-1), "unchanged", "鎖住之後又回到沒變");
});

test("一直「沒變」之後老師換頁：馬上換到新的一頁", async () => {
  const { room, s } = await leanRoom();
  await s.tick(3000);
  room.setPage("1-4");
  await s.tick(1500);
  assert.match(s.text(), /課本怎麼說/);
  assert.equal(s.$(WALL), null);
});

/* 第 2 節 2-8「AI 也列一份」：1 號是 AI 操作員、2 號是送出代表。AI 的回答已經交給全組判斷（handed）。 */
function judgeRoom() {
  const room = classroom({ lesson: 2, page: "2-8", pageState: { open: true }, ai: { 1: 1 }, reps: { "2-8": { 1: 2 } } });
  room.answer("g1", "2-8", { ai: { raw: "要好拿\n不會漏水", lines: ["要好拿", "不會漏水"], handed: true } }, { sent: false });
  return room;
}
const JUDGE = '[data-act="aij"][data-l="要好拿"][data-k="t"][data-v="有"]';

test("輪詢途中存檔回覆先到的那一次不記指紋：下一次輪詢不帶指紋、拿完整內容", async () => {
  const room = judgeRoom();
  const server = leanServer(room);
  const s = await open(room, { seat: 2, lean: true });
  await s.tick(1000);
  await s.click(JUDGE); // 0.9 秒後自動存檔
  room.patch(state => { state.timer = { end: room.now() + 600000 }; }); // 老師開了倒數：下一次輪詢會拿到完整內容和新的指紋
  // 0.5 秒後的輪詢先出發，回覆卡在路上（伺服器是在出發時算的：還沒有這一筆判斷）
  const d = deferred();
  s.rpc.once("lesson_poll_v2", a => { const r = room.handlers.lesson_poll_v2(a); return d.promise.then(() => r); });
  await s.tick(900);
  assert.equal(count(s, "lesson_save"), 1, "輪詢還在路上，存檔已經回來");
  assert.deepEqual(room.row("2-8", "g1").data.judge, { 要好拿: { t: "有" } });
  d.resolve();
  await s.flush();
  assert.equal(server.log.at(-1), "full", "這一次回的是完整內容（存檔前算的）");
  assert.ok(s.$("[data-timer]"), "倒數畫出來了：這一次的內容有收下");
  assert.equal(s.$(JUDGE).getAttribute("aria-pressed"), "true", "剛存的判斷還在，沒有被舊的回覆蓋掉");
  const n = etags(s).length;
  await s.tick(1500);
  assert.equal(etags(s).length, n + 1);
  assert.equal(etags(s).at(-1), null, "手上的內容是本機補過的，不等於那個指紋對應的內容：不帶");
  assert.equal(server.log.at(-1), "full");
  await s.tick(1500);
  assert.match(etags(s).at(-1), HEX64, "拿到完整內容後才又開始帶");
  assert.equal(server.log.at(-1), "unchanged");
  assert.equal(count(s, "lesson_poll"), 0);
  assert.equal(count(s, "lesson_save"), 1);
});

test("代表按了一個判斷、輪詢途中存檔回覆先到、老師這時重新開放 AI 回答區：下一次輪詢就看到判斷鈕不能按，不會一直停在舊的", async () => {
  const room = judgeRoom();
  const server = leanServer(room);
  const s = await open(room, { seat: 2, lean: true });
  assert.equal(s.$(JUDGE).disabled, false, "已交給全組：代表可以判斷");
  await s.tick(1000);
  await s.click(JUDGE);
  // 輪詢出發後卡在路上；伺服器要等老師重新開放之後才算這一次的內容
  const d = deferred();
  s.rpc.once("lesson_poll_v2", a => d.promise.then(() => room.handlers.lesson_poll_v2(a)));
  await s.tick(900); // 輪詢（第 1.5 秒）出發，存檔（第 1.9 秒）出發並存好
  assert.equal(count(s, "lesson_save"), 1);
  // 老師按「重新開放 AI 回答區」：伺服器上 handed 變回 false（判斷那一欄還在）
  const row = room.row("2-8", "g1");
  room.answer("g1", "2-8", { ...row.data, ai: { ...row.data.ai, handed: false } }, { sent: false });
  d.resolve();
  await s.flush();
  assert.equal(server.log.at(-1), "full", "這一次的回覆已經是老師重新開放之後的內容");
  // 這一次本機把剛存的那一列補了回去，畫面可能還是舊的；重點是不能把這份內容配上伺服器的新指紋記下來
  await s.tick(1500);
  assert.match(s.text(), /等 AI 操作員（1 號）問 Gemini/, "回到等 AI 操作員的畫面");
  assert.deepEqual(s.$$('[data-act="aij"]').filter(b => !b.disabled), [], "判斷鈕不能再按");
  assert.equal(s.$('[data-act="sendpart"]'), null, "也沒有「送出判斷」");
  assert.equal(etags(s).at(-1), null, "這一次沒帶指紋，所以拿得到完整內容");
  assert.equal(server.log.at(-1), "full");
  // 之後伺服器一直回「沒變」，畫面維持在新的狀態
  await s.tick(6000);
  assert.equal(server.log.at(-1), "unchanged");
  assert.match(s.text(), /等 AI 操作員（1 號）問 Gemini/);
  assert.equal(s.$$('[data-act="aij"]').length, 0);
  assert.equal(count(s, "lesson_save"), 1, "沒有再把判斷存上去");
});

/* ---------- 換頁推播（CLASSROOM_SYNC.stream） ---------- */

test("有設定換頁推播：切到背景時斷開，回到前景時伺服器回「沒變」也會重新連上", async () => {
  const STREAM = "https://hints.test/stream";
  const room = classroom({ lesson: 1, page: "1-2", pageState: { open: true } });
  const server = leanServer(room);
  // 推播的連線一直開著、沒有資料進來（回覆永遠不到）
  const s = await open(room, { lean: true, stream: STREAM, before: e => e.fetch.on("hints.test", () => new Promise(() => {})) });
  const hints = () => s.fetch.calls.filter(c => c.url === STREAM);
  assert.equal(hints().length, 1, "登入後連上一次");
  assert.deepEqual([hints()[0].method, hints()[0].body.code, hints()[0].body.device], ["POST", room.session.code, "device-1"]);
  await s.tick(4500);
  assert.equal(server.log.at(-1), "unchanged");
  assert.equal(hints().length, 1, "已經連著：每次輪詢不會重複連");
  await s.setHidden(true);
  await s.tick(12000);
  assert.equal(hints().length, 1, "在背景不連");
  assert.equal(server.log.at(-1), "unchanged", "背景這段時間伺服器一直說沒變");
  const polls = server.log.length;
  await s.setHidden(false);
  assert.equal(server.log.length, polls + 1, "回到前景馬上查一次");
  assert.equal(server.log.at(-1), "unchanged", "這一次走的是「沒變」的快速路徑");
  assert.equal(hints().length, 2, "推播重新連上");
  await s.tick(4500);
  assert.equal(hints().length, 2);
});

/* ---------- 輪詢間隔 ---------- */

test("idleMs 是 0（預設）：純講解頁也是 1.5 秒輪詢", async () => {
  const room = classroom({ lesson: 1, page: "1-4", pageState: {} });
  const s = await open(room);
  assert.equal(s.run("CLASSROOM_SYNC.idleMs"), 0);
  assert.equal(s.timers.count(1500), 1);
  await s.tick(1500);
  assert.equal(count(s, "lesson_poll"), 2);
  assert.equal(s.timers.count(1500), 1);
});

test("idleMs 設 3000：純講解頁 3 秒輪詢一次", async () => {
  const room = classroom({ lesson: 1, page: "1-4", pageState: {} });
  const s = await open(room, { idleMs: 3000 });
  assert.equal(s.timers.count(3000), 1);
  assert.equal(s.timers.count(1500), 0);
  await s.tick(1500);
  assert.equal(count(s, "lesson_poll"), 1, "1.5 秒時還沒查");
  await s.tick(1500);
  assert.equal(count(s, "lesson_poll"), 2);
});

test("idleMs 設 3000、lean 也開著：回「沒變」時也照 3 秒排", async () => {
  const room = classroom({ lesson: 1, page: "1-4", pageState: {} });
  const server = leanServer(room);
  const s = await open(room, { lean: true, idleMs: 3000 });
  await s.tick(3000);
  assert.deepEqual(server.log, ["full", "unchanged"]);
  assert.equal(s.timers.count(3000), 1);
  assert.equal(s.timers.count(1500), 0);
});

test("idleMs 設 3000：開放作答的頁仍是 1.5 秒", async () => {
  const room = classroom({ lesson: 1, page: "1-2", pageState: { open: true } });
  const s = await open(room, { idleMs: 3000 });
  assert.equal(s.timers.count(1500), 1);
  assert.equal(s.timers.count(3000), 0);
  // 老師收票後這一頁不再開放：可以慢下來
  room.patch(state => { state.pages["1-2"] = { ended: true }; });
  await s.tick(1500);
  assert.equal(s.timers.count(3000), 1);
});

test("idleMs 設 3000：有倒數時仍是 1.5 秒，倒數拿掉才變 3 秒", async () => {
  const room = classroom({ lesson: 1, page: "1-4", pageState: {} });
  room.session.state.timer = { end: room.now() + 60000 };
  const s = await open(room, { idleMs: 3000 });
  assert.equal(s.timers.count(1500), 1);
  assert.equal(s.timers.count(3000), 0);
  room.patch(state => { delete state.timer; });
  await s.tick(1500);
  assert.equal(s.timers.count(3000), 1);
});

test("idleMs 設 3000：老師換到講解頁時還有草稿沒存完，先維持 1.5 秒，存好才變 3 秒", async () => {
  const room = classroom({ lesson: 1, page: "1-2", pageState: { open: true }, state: { pages: { "1-4": {} } } });
  const s = await open(room, { idleMs: 3000 });
  await s.tick(1000);
  await s.type(WALL, "還沒存");
  room.setPage("1-4"); // 1-2 還開著，只是老師翻到講解頁
  await s.tick(500);
  assert.equal(s.run("effPageId()"), "1-4");
  assert.equal(count(s, "lesson_save"), 0);
  assert.equal(s.timers.count(1500), 1, "草稿還在排隊：不能慢");
  assert.equal(s.timers.count(3000), 0);
  await s.tick(1500);
  assert.equal(count(s, "lesson_save"), 1);
  assert.equal(s.timers.count(3000), 1, "存好了，講解頁可以慢");
});

test("idleMs 設 3000：草稿存檔失敗、等著補送時也維持 1.5 秒", async () => {
  const room = classroom({ lesson: 1, page: "1-2", pageState: { open: true }, state: { pages: { "1-4": {} } } });
  const s = await open(room, { idleMs: 3000 });
  await s.type(WALL, "存不上去");
  s.rpc.on("lesson_save", NETWORK);
  await s.tick(900);
  room.setPage("1-4");
  await s.tick(1500);
  assert.equal(s.run("effPageId()"), "1-4");
  assert.equal(s.run("unsynced.size"), 1);
  assert.equal(s.timers.count(1500), 1);
  assert.equal(s.timers.count(3000), 0);
});

test("畫面在背景：不管 idleMs，5 秒輪詢一次；回到前景馬上查", async () => {
  for (const idleMs of [0, 3000]) {
    const room = classroom({ lesson: 1, page: "1-4", pageState: {} });
    const s = await open(room, { idleMs });
    await s.setHidden(true);
    await s.tick(3000); // 原本排好的那一次查完，之後照背景的間隔
    const n = count(s, "lesson_poll");
    assert.equal(s.timers.count(5000), 1);
    assert.equal(s.timers.count(1500) + s.timers.count(3000), 0);
    const left = s.timers.pending().find(t => t.delay === 5000).at - s.now();
    assert.ok(left > 100 && left <= 5000);
    await s.tick(left - 100);
    assert.equal(count(s, "lesson_poll"), n);
    await s.tick(100);
    assert.equal(count(s, "lesson_poll"), n + 1);
    await s.setHidden(false);
    assert.equal(count(s, "lesson_poll"), n + 2, "回到前景立刻查一次");
    assert.equal(s.timers.count(idleMs || 1500), 1);
  }
});

test("lean 開著、畫面在背景：回「沒變」時也照 5 秒排", async () => {
  const { s, server } = await leanRoom();
  await s.setHidden(true);
  await s.tick(1500);
  assert.equal(server.log.at(-1), "unchanged");
  assert.equal(s.timers.count(5000), 1);
  assert.equal(s.timers.count(1500), 0);
});

/* ====================== (b) 小組代表的草稿 ====================== */

const PAIN = "#f-pain";
/* 第 1 組（1、2、3 號），1-8 小組表單由 2 號送出 */
const groupRoom = () => classroom({ lesson: 1, page: "1-8", pageState: { open: true }, reps: { "1-8": { 1: 2 } } });
const reopen = (room, old, o = {}) => open(room, { seat: 2, localStorage: old.storage.local, ...o });

test("小組代表打字：內容用 pending: 存在這台（帶時間），不再用舊的 draft:", async () => {
  const room = groupRoom();
  const s = await open(room, { seat: 2 });
  assert.match(s.text(), /這一題由你送出/);
  await s.type(PAIN, "畚箕不貼地");
  const keys = draftKeys(s);
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^pending:/);
  const saved = s.storage.local.getJSON(keys[0]);
  assert.deepEqual(saved.value, { pain: "畚箕不貼地" });
  assert.deepEqual(saved.base, {});
  assert.equal(saved.at, s.now());
  // 存成功就清掉
  await s.tick(900);
  assert.equal(room.row("1-8", "g1").data.pain, "畚箕不貼地");
  assert.deepEqual(draftKeys(s), []);
});

test("小組代表：存檔遇到網路錯誤，重新整理後內容還在，並自動補存一次", async () => {
  const room = groupRoom();
  const s = await open(room, { seat: 2 });
  await s.type(PAIN, "畚箕不貼地");
  s.rpc.once("lesson_save", NETWORK);
  await s.tick(900);
  assert.match(s.text(), /先存在這台，連上網後會再試著同步/);
  assert.equal(room.row("1-8", "g1"), null, "伺服器沒收到");
  assert.equal(draftKeys(s).length, 1, "內容還留在這台");

  const again = await reopen(room, s);
  assert.equal(again.$(PAIN).value, "畚箕不貼地");
  const saves = again.rpc.of("lesson_save");
  assert.equal(saves.length, 1, "自動補存一次");
  assert.deepEqual([saves[0].p_kind, saves[0].p_page, saves[0].p_send, saves[0].p_req, saves[0].p_slot], ["g", "1-8", false, null, "1-8"]);
  assert.deepEqual(saves[0].p_value, { pain: "畚箕不貼地" });
  assert.equal(room.row("1-8", "g1").data.pain, "畚箕不貼地");
  assert.equal(room.row("1-8", "g1").sent, undefined, "只是存草稿，不是送出");
  assert.deepEqual(draftKeys(again), [], "存上去就清掉這台的草稿");
  assert.match(again.text(), /草稿（已自動儲存）/);
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 1, "之後不再重送");
  // 同組組員看得到了
  const mate = await open(room, { seat: 1 });
  assert.match(mate.text(), /畚箕不貼地/);
});

test("小組代表：伺服器已經被別人改過，重新整理後以伺服器為準，不補存", async () => {
  const room = groupRoom();
  const s = await open(room, { seat: 2 });
  await s.type(PAIN, "我寫的");
  s.rpc.once("lesson_save", NETWORK);
  await s.tick(900);
  room.answer("g1", "1-8", { pain: "老師幫忙改的" }, { sent: false });

  const again = await reopen(room, s);
  assert.equal(again.$(PAIN).value, "老師幫忙改的");
  assert.doesNotMatch(again.html(), /我寫的/);
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0);
  assert.equal(room.row("1-8", "g1").data.pain, "老師幫忙改的");
});

test("小組代表：上一筆其實存進去了只是回覆斷掉，之後又改了字，重新整理認得出那是自己的舊稿，救回新的並補存", async () => {
  const room = groupRoom();
  const s = await open(room, { seat: 2 });
  await s.type(PAIN, "第一版");
  s.rpc.once("lesson_save", a => { room.handlers.lesson_save(a); return NETWORK; }); // 伺服器收下了，回覆沒到
  s.rpc.on("lesson_poll", NETWORK); // 之後也一直連不上：這台不知道伺服器已經是「第一版」
  await s.tick(900);
  assert.equal(room.row("1-8", "g1").data.pain, "第一版");
  await s.type(PAIN, "第二版");
  assert.deepEqual(s.storage.local.getJSON(draftKeys(s)[0]).base, {}, "這台記得的起點還是空的");

  const again = await reopen(room, s);
  assert.equal(again.$(PAIN).value, "第二版");
  assert.deepEqual(again.rpc.of("lesson_save").map(a => a.p_value.pain), ["第二版"]);
  assert.equal(room.row("1-8", "g1").data.pain, "第二版");
});

test("小組：換了代表（這台不再是代表），重新整理後不救回也不存", async () => {
  const room = groupRoom();
  const s = await open(room, { seat: 2 });
  await s.type(PAIN, "前任代表寫的");
  s.rpc.once("lesson_save", NETWORK);
  await s.tick(900);
  room.patch(() => { room.session.reps["1-8"][1] = 3; });

  const again = await reopen(room, s);
  assert.match(again.text(), /這一題由 3 號送出/);
  assert.doesNotMatch(again.html(), /前任代表寫的/);
  assert.equal(again.$(PAIN).disabled, true);
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0);
  assert.equal(room.row("1-8", "g1"), null);
});

test("小組：同一台換別的座號登入，讀不到上一位代表留下的草稿", async () => {
  const room = groupRoom();
  const s = await open(room, { seat: 2 });
  await s.type(PAIN, "2 號寫的");
  s.rpc.once("lesson_save", NETWORK);
  await s.tick(900);
  // 老師把這台改成 3 號，代表也換成 3 號
  room.join("device-2", 3);
  room.patch(() => { room.session.reps["1-8"][1] = 3; });

  const again = await reopen(room, s, { join: false });
  assert.match(again.text(), /第 1 組・3 號/);
  assert.equal(again.$(PAIN).disabled, false);
  assert.equal(again.$(PAIN).value, "");
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0);
});

test("小組：不是代表的組員不能打字，這台也不會留下 pending", async () => {
  const room = groupRoom();
  room.answer("g1", "1-8", { pain: "代表寫的" }, { sent: false });
  const s = await open(room, { seat: 1 });
  assert.match(s.text(), /這一題由 2 號送出/);
  assert.equal(s.$(PAIN).disabled, true);
  await s.tick(3000);
  assert.deepEqual(draftKeys(s), []);
  assert.equal(count(s, "lesson_save"), 0);
});

/* ====================== (c) 救回後自動補存 ====================== */

const wallRoom = (o = {}) => classroom({ lesson: 1, page: "1-2", pageState: { open: true }, ...o });

test("個人頁：打到一半就重新整理，內容救回來並自動補存一次（不是送出）", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "寫到一半");
  assert.equal(draftKeys(s).length, 1);

  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(again.$(WALL).value, "寫到一半");
  const saves = again.rpc.of("lesson_save");
  assert.equal(saves.length, 1);
  assert.deepEqual([saves[0].p_kind, saves[0].p_page, saves[0].p_part, saves[0].p_send, saves[0].p_req], ["p", "1-2", null, false, null]);
  assert.deepEqual(saves[0].p_value, { text: "寫到一半" });
  assert.equal(room.row("1-2", "p1").data.text, "寫到一半");
  assert.equal(room.row("1-2", "p1").sent, undefined, "老師還沒看到「已送出」");
  assert.match(again.text(), /草稿（已自動儲存）/);
  assert.doesNotMatch(again.text(), /草稿尚未同步/);
  assert.deepEqual(draftKeys(again), []);
  assert.equal(count(again, "lesson_poll"), 1, "補存成功不另外多查一次");
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 1, "只補存一次");
});

test("個人頁：lean 開著時救回的草稿一樣會補存", async () => {
  const room = wallRoom();
  leanServer(room);
  const s = await open(room, { lean: true });
  await s.type(WALL, "寫到一半");
  const again = await open(room, { lean: true, localStorage: s.storage.local });
  assert.deepEqual(again.rpc.of("lesson_save").map(a => [a.p_value.text, a.p_send]), [["寫到一半", false]]);
  assert.equal(room.row("1-2", "p1").data.text, "寫到一半");
});

for (const lean of [false, true]) {
  test("救回後補存不會變成存→重畫→又存的循環（lean " + (lean ? "開著" : "沒開") + "）：跑 30 秒只存一次，輪詢次數也照常", async () => {
    const room = wallRoom();
    const server = leanServer(room);
    const s = await open(room, { lean });
    await s.type(WALL, "只能存一次");
    const again = await open(room, { lean, localStorage: s.storage.local });
    assert.equal(count(again, "lesson_save"), 1);
    const poll = lean ? "lesson_poll_v2" : "lesson_poll";
    assert.equal(count(again, poll), 1, "補存成功不另外多查");
    await again.tick(30000);
    assert.equal(count(again, "lesson_save"), 1, "30 秒內沒有再存");
    assert.equal(count(again, poll), 21, "照 1.5 秒輪詢 20 次，沒有被存檔多觸發");
    assert.equal(count(again, lean ? "lesson_poll" : "lesson_poll_v2"), 0);
    if (lean) assert.deepEqual([...new Set(server.log.slice(-18))], ["unchanged"], "存好之後伺服器一直回沒變，也沒有再存");
    // 學生離開輸入框、畫面整個重畫，也不會再存
    await again.blur();
    again.run('lastHTML = ""; render(true)');
    await again.tick(3000);
    assert.equal(count(again, "lesson_save"), 1);
    assert.equal(again.$(WALL).value, "只能存一次");
    assert.match(again.text(), /草稿（已自動儲存）/);
    assert.equal(room.row("1-2", "p1").sent, undefined);
  });
}

test("個人頁：沒有草稿、或草稿和伺服器一樣，重新整理不會多存一次", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "已經存好的");
  await s.tick(900);
  assert.equal(count(s, "lesson_save"), 1);
  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(again.$(WALL).value, "已經存好的");
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0);
});

test("個人頁：存檔其實已經存進去、只是回覆沒到（這台還留著 pending:，內容和伺服器一樣），重新整理不會再存一次同樣的內容", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "已經存進去的");
  s.rpc.once("lesson_save", a => { room.handlers.lesson_save(a); return NETWORK; }); // 伺服器收下了，回覆沒到
  s.rpc.on("lesson_poll", NETWORK); // 之後也連不上：這台不知道伺服器已經有這一筆
  await s.tick(900);
  assert.equal(room.row("1-2", "p1").data.text, "已經存進去的");
  assert.equal(s.storage.local.getJSON(draftKeys(s)[0]).value.text, "已經存進去的", "這台以為沒存到，草稿還留著");

  const again = await open(room, { localStorage: storageCopy(s) });
  assert.equal(again.$(WALL).value, "已經存進去的");
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 0, "內容和伺服器一樣：不用救回，也不用再存");
  assert.doesNotMatch(again.text(), /先存在這台|草稿還沒同步/);

  // 學生在斷線時又動了一下再改回原樣：這台的草稿記得「這一筆送過」，內容仍和伺服器一樣，一樣不再存
  await s.type(WALL, "已經存進去的，多打幾個字");
  await s.type(WALL, "已經存進去的");
  const draft = s.storage.local.getJSON(draftKeys(s)[0]);
  assert.equal(draft.value.text, "已經存進去的");
  assert.equal(draft.tried.length, 1, "草稿帶著送過的那一筆的記號");
  const third = await open(room, { localStorage: storageCopy(s) });
  assert.equal(third.$(WALL).value, "已經存進去的");
  await third.tick(4500);
  assert.equal(count(third, "lesson_save"), 0);
  assert.doesNotMatch(third.text(), /先存在這台|草稿還沒同步/);
});

test("個人頁：打了字又改回原樣（這台留著和伺服器一樣的 pending:），重新整理不會多存一次", async () => {
  const room = wallRoom();
  room.answer("p1", "1-2", { text: "原本的" }, { sent: false });
  const s = await open(room);
  await s.type(WALL, "原本的，加一句");
  await s.type(WALL, "原本的");
  assert.equal(draftKeys(s).length, 1);
  const again = await open(room, { localStorage: storageCopy(s) });
  assert.equal(again.$(WALL).value, "原本的");
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 0);
});

/* ---------- 第 2 節 2-7 整理需求（cards 頁第二段） ---------- */

/* 第 1 組：1 號負責第一段（2-7a），2 號負責第二段整理需求（2-7b）。老師已經進到第二段。 */
const needsRoom = () => classroom({ lesson: 2, page: "2-7", pageState: { open: true, seg: 2 }, reps: { "2-7a": { 1: 1 }, "2-7b": { 1: 2 } } });
const WHO = "#n-0-who";

test("整理需求：代表只看不打字，預設的三條空白不會留在這台、也不會存上去；老師收票再開、重新整理都一樣", async () => {
  const room = needsRoom();
  const s = await open(room, { seat: 2 });
  assert.equal(s.$$('[data-bind="need"][data-k="who"]').length, 3, "先擺三條空白給代表填");
  assert.equal(s.$(WHO).disabled, false);
  await s.tick(4500);
  assert.deepEqual(draftKeys(s), [], "沒打字：這台不留草稿");
  assert.equal(count(s, "lesson_save"), 0);
  // 老師收票再重新開放
  room.patch(state => { state.pages["2-7"] = { ended: true, seg: 2 }; });
  await s.tick(1500);
  assert.equal(s.$(WHO).disabled, true);
  room.patch(state => { state.pages["2-7"] = { open: true, seg: 2 }; });
  await s.tick(4500);
  assert.equal(s.$(WHO).disabled, false);
  assert.equal(s.$$('[data-bind="need"][data-k="who"]').length, 3);
  assert.deepEqual(draftKeys(s), []);
  assert.equal(count(s, "lesson_save"), 0, "重新開放後沒有把三條空白存上去");
  // 重新整理
  const again = await open(room, { seat: 2, localStorage: s.storage.local });
  assert.equal(again.$$('[data-bind="need"][data-k="who"]').length, 3);
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 0, "重新整理後也沒有");
  assert.equal(room.row("2-7", "g1"), null, "伺服器上沒有這一組的需求");
  assert.doesNotMatch(again.text(), /先存在這台|草稿還沒同步/);
});

test("整理需求：代表真的打了字才留草稿、才存上去；沒存到就重新整理也救得回來", async () => {
  const room = needsRoom();
  const s = await open(room, { seat: 2 });
  await s.type(WHO, "上課一整天的學生");
  assert.equal(draftKeys(s).length, 1, "打了字：留在這台");
  assert.deepEqual(s.storage.local.getJSON(draftKeys(s)[0]).value, [{ who: "上課一整天的學生" }, {}, {}]);
  // 還沒存到就重新整理
  const again = await open(room, { seat: 2, localStorage: storageCopy(s) });
  assert.equal(again.$(WHO).value, "上課一整天的學生");
  assert.deepEqual(again.rpc.of("lesson_save").map(a => [a.p_page, a.p_kind, a.p_part, a.p_slot, a.p_send]), [["2-7", "g", "needs", "2-7b", false]]);
  assert.deepEqual(room.row("2-7", "g1").data.needs, [{ who: "上課一整天的學生" }, {}, {}]);
  // 原本那一台照常 0.9 秒後自動存
  await s.tick(900);
  assert.deepEqual(s.rpc.of("lesson_save").map(a => [a.p_part, a.p_value[0].who, a.p_send]), [["needs", "上課一整天的學生", false]]);
  assert.deepEqual(draftKeys(s), []);
});

test("個人頁：補存被拒（CLOSED）時，狀態說明老師已經結束作答，內容還留在這台", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "來不及");
  const again = await open(room, { localStorage: s.storage.local, before: e => e.rpc.once("lesson_save", { ok: false, error: "CLOSED" }) });
  assert.equal(count(again, "lesson_save"), 1);
  assert.match(again.text(), /老師已經結束作答，這次沒有送出。/);
  assert.equal(again.$(WALL).value, "來不及");
  assert.equal(draftKeys(again).length, 1, "沒存上去：這台的草稿不能清");
  assert.equal(count(again, "lesson_poll"), 2, "存檔被拒後補查一次");
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 1, "被拒之後不再自己重送");
});

test("個人頁：補存遇到網路錯誤，走原本的「先存在這台」和自動補送", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "網路不好");
  const again = await open(room, { localStorage: s.storage.local, before: e => e.rpc.once("lesson_save", NETWORK) });
  assert.match(again.text(), /先存在這台，連上網後會再試著同步/);
  assert.equal(room.row("1-2", "p1"), null);
  await again.tick(2000);
  assert.equal(count(again, "lesson_save"), 2, "照退避時間補送");
  assert.equal(room.row("1-2", "p1").data.text, "網路不好");
  assert.deepEqual(draftKeys(again), []);
});

test("個人頁：老師已經收票，重新整理後不補存、輸入框鎖住", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "收票前沒存到");
  room.patch(state => { state.pages["1-2"] = { ended: true }; });

  const again = await open(room, { localStorage: s.storage.local });
  assert.match(again.text(), /老師已結束作答/);
  assert.equal(again.$(WALL).disabled, true);
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0);
  assert.equal(room.row("1-2", "p1"), null);
  assert.equal(draftKeys(again).length, 1, "草稿還留在這台（老師重新開放時救得回來）");
});

test("個人頁：老師收票後重新開放，留在這台的草稿救回來並補存", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "重新開放後要回來");
  room.patch(state => { state.pages["1-2"] = { ended: true }; });
  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(count(again, "lesson_save"), 0);
  room.patch(state => { state.pages["1-2"] = { open: true }; });
  await again.tick(1500);
  assert.equal(again.$(WALL).value, "重新開放後要回來");
  assert.deepEqual(again.rpc.of("lesson_save").map(a => [a.p_value.text, a.p_send]), [["重新開放後要回來", false]]);
});

test("個人頁：救回後補存還沒回來學生就又打字，接著只再送一次最新的內容，舊的不重複送", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "舊的");
  const d = deferred();
  const again = await open(room, { localStorage: s.storage.local, before: e => e.rpc.once("lesson_save", a => d.promise.then(() => room.handlers.lesson_save(a))) });
  assert.equal(count(again, "lesson_save"), 1, "補存已經出發");
  await again.type(WALL, "舊的再加幾個字");
  d.resolve();
  await again.flush();
  assert.equal(again.$(WALL).value, "舊的再加幾個字", "補存回來不能把剛打的字蓋掉");
  assert.equal(draftKeys(again).length, 1, "新的內容還沒存：草稿要留著");
  await again.tick(900);
  assert.deepEqual(again.rpc.of("lesson_save").map(a => a.p_value.text), ["舊的", "舊的再加幾個字"]);
  assert.equal(room.row("1-2", "p1").data.text, "舊的再加幾個字");
  assert.deepEqual(draftKeys(again), []);
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 2);
});

test("個人頁：舊格式（draft:）的草稿也救得回來並補存", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "舊版留下的");
  const [key] = draftKeys(s);
  const store = s.storage.local;
  store.removeItem(key);
  store.setJSON(key.replace(/^pending:/, "draft:"), { text: "舊版留下的" });

  const again = await open(room, { localStorage: store });
  assert.equal(again.$(WALL).value, "舊版留下的");
  assert.deepEqual(again.rpc.of("lesson_save").map(a => [a.p_value.text, a.p_send]), [["舊版留下的", false]]);
  assert.equal(room.row("1-2", "p1").data.text, "舊版留下的");
  assert.deepEqual(draftKeys(again), [], "存上去了：舊格式的 draft: 也刪掉（這時這台沒有 pending:）");
  // 再重新整理一次：沒有東西可救，也不會再存
  const third = await open(room, { localStorage: store });
  assert.equal(third.$(WALL).value, "舊版留下的");
  await third.tick(3000);
  assert.equal(count(third, "lesson_save"), 0);
});

test("個人頁：舊格式（draft:）的草稿補存沒成功時先留著，補送成功才刪", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "舊版留下的");
  const [key] = draftKeys(s);
  const store = s.storage.local, legacyKey = key.replace(/^pending:/, "draft:");
  store.removeItem(key);
  store.setJSON(legacyKey, { text: "舊版留下的" });

  const again = await open(room, { localStorage: store, before: e => e.rpc.once("lesson_save", NETWORK) });
  assert.equal(count(again, "lesson_save"), 1);
  assert.match(again.text(), /先存在這台，連上網後會再試著同步/);
  assert.deepEqual(draftKeys(again), [legacyKey], "沒存上去：這是這台唯一的一份，不能刪");
  await again.tick(2000);
  assert.equal(count(again, "lesson_save"), 2);
  assert.equal(room.row("1-2", "p1").data.text, "舊版留下的");
  assert.deepEqual(draftKeys(again), []);
});

test("個人頁：伺服器已經有內容時不讀舊格式的 draft:；之後存檔成功就把它刪掉，被拒的那一次不刪", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "已經存好的");
  await s.tick(900);
  assert.deepEqual(draftKeys(s), []);
  const store = s.storage.local, legacyKey = "draft:" + s.run("dkey(curPage())");
  store.setJSON(legacyKey, { text: "很久以前的舊稿" });

  const again = await open(room, { localStorage: store });
  assert.equal(again.$(WALL).value, "已經存好的", "以伺服器為準");
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0);
  assert.deepEqual(draftKeys(again), [legacyKey], "還沒存過檔：先不動它");
  // 存檔被拒：兩份都留著
  again.rpc.once("lesson_save", { ok: false, error: "SERVER" });
  await again.type(WALL, "已經存好的，再補一句");
  await again.tick(900);
  assert.equal(count(again, "lesson_save"), 1);
  assert.deepEqual(draftKeys(again).map(k => k.slice(0, 6)).sort(), ["draft:", "pendin"]);
  // 再打字、存成功：新舊兩種格式都清掉
  await again.type(WALL, "已經存好的，再補兩句");
  await again.tick(900);
  assert.equal(room.row("1-2", "p1").data.text, "已經存好的，再補兩句");
  assert.deepEqual(draftKeys(again), []);
});

/* ---------- 老師重設這一頁 ---------- */

/* 老師按「重設這一頁」：這一頁的作答清掉、resetAt 換新的；open 表示重設後又開放作答 */
function resetPage(room, page, more = {}) {
  for (let i = room.responses.length - 1; i >= 0; i--) if (room.responses[i].page === page) room.responses.splice(i, 1);
  room.patch(state => { state.pages[page] = { resetAt: room.now(), ...more }; });
}

test("老師重設後才重新整理：上一輪留在這台的草稿不救回、不補存", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "上一輪寫的");
  assert.equal(draftKeys(s).length, 1, "還沒存上去，只留在這台");
  resetPage(room, "1-2", { open: true });

  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(again.$(WALL).value, "");
  assert.doesNotMatch(again.html(), /上一輪寫的/);
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 0);
  assert.equal(room.row("1-2", "p1"), null);
});

test("救回後補存的回覆還沒回來，老師就重設並重新開放這一頁：新的一輪是空的，舊內容不會再存一次", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "上一輪寫的");
  // 伺服器在重設前就收下了這一筆，只是回覆晚到
  const d = deferred();
  const again = await open(room, { localStorage: s.storage.local, before: e => e.rpc.once("lesson_save", a => { const r = room.handlers.lesson_save(a); return d.promise.then(() => r); }) });
  assert.equal(count(again, "lesson_save"), 1, "補存已經出發");
  assert.equal(room.row("1-2", "p1").data.text, "上一輪寫的");
  await again.tick(1000);
  resetPage(room, "1-2", { open: true });
  await again.tick(1500);
  assert.equal(again.$(WALL).value, "", "新的一輪從空白開始");
  d.resolve();
  await again.flush();
  await again.tick(6000);
  assert.equal(again.$(WALL).value, "");
  assert.doesNotMatch(again.html(), /上一輪寫的/);
  assert.equal(count(again, "lesson_save"), 1, "沒有把舊內容存到新的一輪");
  assert.equal(room.row("1-2", "p1"), null);
  assert.equal(again.$(WALL).disabled, false);
  // 新的一輪照常作答
  await again.type(WALL, "新的一輪");
  await again.tick(900);
  assert.deepEqual(again.rpc.of("lesson_save").map(a => a.p_value.text), ["上一輪寫的", "新的一輪"]);
  assert.equal(room.row("1-2", "p1").data.text, "新的一輪");
});

test("救回後補存遇到網路錯誤、等著補送時老師重設並重新開放這一頁：不補送舊內容", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "上一輪寫的");
  const again = await open(room, { localStorage: s.storage.local, before: e => e.rpc.once("lesson_save", NETWORK) });
  assert.equal(count(again, "lesson_save"), 1);
  assert.match(again.text(), /先存在這台/);
  await again.tick(500);
  resetPage(room, "1-2", { open: true });
  await again.tick(10000); // 補送（約 2 秒）和幾次輪詢都過了
  assert.equal(count(again, "lesson_save"), 1, "重設後不補送");
  assert.equal(room.row("1-2", "p1"), null);
  assert.equal(again.$(WALL).value, "");
  assert.doesNotMatch(again.text(), /先存在這台/);
});

test("救回後補存完成，老師才重設（沒有重新開放）：輸入框清空鎖住，之後重新開放也不會把上一輪的內容存回去", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "上一輪寫的");
  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(room.row("1-2", "p1").data.text, "上一輪寫的");
  await again.tick(1000);
  resetPage(room, "1-2");
  await again.tick(1500);
  assert.equal(again.$(WALL).value, "");
  assert.equal(again.$(WALL).disabled, true);
  room.patch(state => { state.pages["1-2"].open = true; });
  await again.tick(6000);
  assert.equal(again.$(WALL).value, "");
  assert.equal(again.$(WALL).disabled, false);
  assert.equal(count(again, "lesson_save"), 1);
  assert.equal(room.row("1-2", "p1"), null);
});

/* ---------- 同一個畫面救回兩個欄位 ---------- */

/* 第 12 節 2-7x 需求句互相檢查：同一個畫面有「選一條」（pick）和「檢查隔壁組」（check）兩個欄位，都由 1 號負責 */
async function twoDrafts() {
  const room = classroom({ lesson: 12, page: "2-7x", pageState: { open: true }, reps: { "2-7x": { 1: 1 } } });
  room.answer("g1", "2-7", { needs: [{ who: "學生", when: "下午", need: "水不要灑出來" }, { who: "老師", when: "下課", need: "一手就能拿" }] });
  const s = await open(room);
  await s.check('[data-act="ncpick"][data-i="1"]');
  await s.type("#nc-sug", "情況可以寫得更具體");
  assert.equal(draftKeys(s).length, 2, "兩個欄位各有一份草稿留在這台");
  assert.equal(count(s, "lesson_save"), 0);
  return { room, s };
}
const partSaves = s => s.rpc.of("lesson_save").map(a => [a.p_part, JSON.stringify(a.p_value), a.p_send]);

test("同一個畫面救回兩個欄位：各補存一次，內容各自是各自的，都不是送出", async () => {
  const { room, s } = await twoDrafts();
  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(again.$('[data-act="ncpick"][data-i="1"]').checked, true);
  assert.equal(again.$("#nc-sug").value, "情況可以寫得更具體");
  assert.deepEqual(partSaves(again).sort(), [["check", '{"suggest":"情況可以寫得更具體"}', false], ["pick", "1", false]]);
  assert.deepEqual(room.row("2-7x", "g1").data, { pick: 1, check: { suggest: "情況可以寫得更具體" } });
  assert.equal(room.row("2-7x", "g1").sent, undefined);
  assert.deepEqual(draftKeys(again), []);
  await again.tick(30000);
  assert.equal(count(again, "lesson_save"), 2, "之後不再存");
  assert.deepEqual(room.row("2-7x", "g1").data, { pick: 1, check: { suggest: "情況可以寫得更具體" } });
});

test("同一個畫面救回兩個欄位：其中一個補存遇到網路錯誤，另一個照樣存好；失敗的那個之後自己補送", async () => {
  const { room, s } = await twoDrafts();
  const again = await open(room, { localStorage: s.storage.local, before: e => e.rpc.once("lesson_save", NETWORK) });
  const first = partSaves(again);
  assert.equal(first.length, 2, "兩個都試了");
  const [failed, saved] = first.map(x => x[0]);
  assert.deepEqual(Object.keys(room.row("2-7x", "g1").data), [saved], "沒失敗的那個已經存好");
  assert.equal(draftKeys(again).length, 1, "只剩失敗的那個欄位留在這台");
  await again.tick(2000);
  assert.deepEqual(partSaves(again).map(x => x[0]), [failed, saved, failed], "只補送失敗的那一個");
  assert.deepEqual(room.row("2-7x", "g1").data, { pick: 1, check: { suggest: "情況可以寫得更具體" } });
  assert.deepEqual(draftKeys(again), []);
  await again.tick(10000);
  assert.equal(count(again, "lesson_save"), 3);
});

test("同一個畫面救回兩個欄位：其中一個伺服器已經被改過，只補存另一個", async () => {
  const { room, s } = await twoDrafts();
  room.answer("g1", "2-7x", { pick: 0 }, { sent: false }); // 「選一條」已經有別的內容
  const again = await open(room, { localStorage: s.storage.local });
  assert.equal(again.$('[data-act="ncpick"][data-i="0"]').checked, true, "這一欄以伺服器為準");
  assert.deepEqual(partSaves(again), [["check", '{"suggest":"情況可以寫得更具體"}', false]]);
  assert.deepEqual(room.row("2-7x", "g1").data, { pick: 0, check: { suggest: "情況可以寫得更具體" } });
  await again.tick(4500);
  assert.equal(count(again, "lesson_save"), 1);
});

/* 第 2 節：1 號是第 1 組的 AI 操作員，在 2-8 貼了 AI 的回答還沒存就重新整理；這時老師已經翻到 2-9a（2-8 還開著，畫面上有「還沒完成」可以點回去）。
   回傳點回去之前各種請求的次數，用來確認補存不是靠輪詢帶出來的。beforeClick：點回去之前要先安排的事（例如讓存檔連不上）。 */
async function lingerDraft(lean, beforeClick) {
  const room = classroom({ lesson: 2, page: "2-8", pageState: { open: true }, ai: { 1: 1 }, state: { pages: { "2-9a": {} } } });
  const server = leanServer(room);
  const s = await open(room, { lean });
  await s.type("#ai-raw", "AI 的回答");
  room.setPage("2-9a");
  const again = await open(room, { lean, localStorage: s.storage.local });
  assert.equal(again.run("effPageId()"), "2-9a");
  assert.equal(count(again, "lesson_save"), 0, "不在那一頁：還沒救回");
  await again.tick(3000);
  assert.equal(count(again, "lesson_save"), 0, "輪詢幾次也不會存：畫面上沒有那一頁");
  const before = { poll: count(again, "lesson_poll"), v2: count(again, "lesson_poll_v2"), log: server.log.length };
  if (beforeClick) beforeClick(again);
  await again.click(".linger"); // 「還沒完成：2-8 …（點這裡回去）」
  assert.equal(again.$("#ai-raw").value, "AI 的回答", "點回去時救回來了");
  return { room, server, again, before };
}
const lingerSaves = s => s.rpc.of("lesson_save").map(a => [a.p_page, a.p_kind, a.p_part, a.p_value.raw, a.p_send]);

test("點「還沒完成」回去才救回的草稿（lean 沒開）：畫面一畫好就補存一次，不用等下一次輪詢", async () => {
  const { room, again, before } = await lingerDraft(false);
  assert.deepEqual(lingerSaves(again), [["2-8", "g", "ai", "AI 的回答", false]]);
  assert.equal(count(again, "lesson_poll"), before.poll, "中間沒有輪詢");
  assert.equal(room.row("2-8", "g1").data.ai.raw, "AI 的回答", "老師那邊看得到了");
  assert.equal(room.row("2-8", "g1").sent, undefined);
  assert.match(again.text(), /草稿（已自動儲存）/);
  assert.doesNotMatch(again.text(), /草稿尚未同步/);
  assert.deepEqual(draftKeys(again), []);
});

test("點「還沒完成」回去才救回的草稿（lean 開著）：伺服器一直回「沒變」也馬上補存，不用等課堂內容有變動", async () => {
  const { room, server, again, before } = await lingerDraft(true);
  assert.equal(server.log.at(-1), "unchanged", "點回去之前，伺服器一直說沒變");
  assert.deepEqual(lingerSaves(again), [["2-8", "g", "ai", "AI 的回答", false]]);
  assert.equal(count(again, "lesson_poll_v2"), before.v2, "中間沒有輪詢");
  assert.equal(server.log.length, before.log, "也沒有靠完整回覆帶出來");
  assert.equal(count(again, "lesson_poll"), 0);
  assert.equal(room.row("2-8", "g1").data.ai.raw, "AI 的回答");
  assert.match(again.text(), /草稿（已自動儲存）/);
  assert.deepEqual(draftKeys(again), []);
});

for (const lean of [false, true]) {
  test("點「還沒完成」回去救回的草稿只補存一次（lean " + (lean ? "開著" : "沒開") + "）：之後的輪詢、來回切頁重畫都不會再存", async () => {
    const { room, again } = await lingerDraft(lean);
    assert.equal(count(again, "lesson_save"), 1);
    await again.tick(30000); // 20 次輪詢
    assert.equal(count(again, "lesson_save"), 1, "輪詢不會再存");
    // 回老師那一頁再點回來：同一頁重畫一次
    await again.click({ text: "回到老師現在的頁面" });
    assert.equal(again.run("effPageId()"), "2-9a");
    await again.tick(3000);
    await again.click(".linger");
    assert.equal(again.$("#ai-raw").value, "AI 的回答");
    await again.tick(6000);
    assert.equal(count(again, "lesson_save"), 1, "已經存好的內容，重畫不會再存");
    assert.equal(room.row("2-8", "g1").data.ai.raw, "AI 的回答");
    assert.equal(room.row("2-8", "g1").sent, undefined);
  });
}

test("點「還沒完成」回去救回的草稿：補存遇到網路錯誤就照原本的補送，補上去以後不再存", async () => {
  const { room, again } = await lingerDraft(false, e => e.rpc.once("lesson_save", NETWORK));
  assert.equal(count(again, "lesson_save"), 1, "點回去就試了一次");
  assert.equal(room.row("2-8", "g1"), null);
  assert.match(again.text(), /先存在這台，連上網後會再試著同步/);
  await again.tick(2000);
  assert.equal(count(again, "lesson_save"), 2, "照退避時間補送");
  assert.equal(room.row("2-8", "g1").data.ai.raw, "AI 的回答");
  assert.deepEqual(draftKeys(again), []);
  await again.tick(10000);
  assert.equal(count(again, "lesson_save"), 2);
});

/* ====================== (d) sweepDrafts ====================== */

function sweepEnv(localStorage) {
  return createEnv({ page: "student", scripts: { until: "js/common.js" }, localStorage });
}

test("sweepDrafts：超過 14 天的草稿清掉，沒超過的留著，其他的鍵不碰", () => {
  const env = sweepEnv();
  const now = env.now(), st = env.storage.local;
  st.setJSON("pending:old", { base: {}, value: { text: "a" }, at: now - 15 * DAY });
  st.setJSON("draft:old", { text: "a", at: now - 15 * DAY });
  st.setJSON("pending:new", { base: {}, value: { text: "b" }, at: now - 13 * DAY });
  st.setJSON("pending:edge", { base: {}, value: { text: "c" }, at: now - 14 * DAY });
  st.setJSON("lesson-device", "device-1");
  st.setJSON("lesson-code", "1234");
  st.setJSON("pendingX", { at: 1 });
  st.setJSON("my-draft:1", { at: 1 });
  st.setJSON("sketch:1", { at: 1 });
  assert.equal(env.run("sweepDrafts()"), 1, "回傳清掉幾個");
  // draft:old 是舊格式（沒有 value），裡面的 at 不算數：從這一次看到起算，先留著
  assert.deepEqual(st.keys().sort(), ["draft-seen", "draft:old", "lesson-code", "lesson-device", "my-draft:1", "pending:edge", "pending:new", "pendingX", "sketch:1"]);
  assert.deepEqual(st.getJSON("draft-seen"), { "draft:old": now });
  assert.deepEqual(st.getJSON("pending:new").value, { text: "b" }, "留下的內容沒被動到");
  // 剛好 14 天不算超過；再多 1 毫秒才清
  assert.equal(env.run("sweepDrafts")(now + 1), 1);
  assert.equal(st.getItem("pending:edge"), null);
  assert.ok(st.getItem("pending:new"));
});

test("sweepDrafts：草稿自己帶的時間不可信（平板時鐘沒對好的年代、或比現在晚超過一天）就不用它，從第一次看到起算", () => {
  const env = sweepEnv();
  const now = env.now(), st = env.storage.local, sweep = env.run("sweepDrafts");
  st.setJSON("pending:1970", { base: {}, value: { text: "時鐘沒對好時寫的" }, at: 1000 });
  st.setJSON("pending:2024", { base: {}, value: { text: "x" }, at: Date.UTC(2024, 11, 31) });
  st.setJSON("pending:future", { base: {}, value: { text: "x" }, at: now + 2 * DAY });
  st.setJSON("pending:soon", { base: {}, value: { text: "x" }, at: now + DAY / 2 });
  assert.equal(sweep(now), 0, "看起來很舊的不能一開頁就刪：可能是學生剛寫的");
  assert.deepEqual(st.getJSON("draft-seen"), { "pending:1970": now, "pending:2024": now, "pending:future": now }, "差不到一天的時間照用，不另外記");
  assert.equal(sweep(now + 14 * DAY), 0);
  assert.equal(sweep(now + 14 * DAY + 1), 2, "從第一次看到起算滿 14 天才刪");
  // 當初「比現在晚兩天」的那一筆，到這時已經不算未來：改用它自己的時間，所以還留著，也不用再記
  assert.deepEqual(st.keys().sort(), ["pending:future", "pending:soon"]);
  assert.equal(sweep(now + 14 * DAY + DAY / 2 + 1), 1);
  assert.deepEqual(st.keys(), ["pending:future"]);
  assert.equal(sweep(now + 16 * DAY), 0);
  assert.equal(sweep(now + 16 * DAY + 1), 1);
  assert.deepEqual(st.keys(), []);
});

test("sweepDrafts：舊格式（draft:）的內容剛好有數字欄位 at，不當成時間：從第一次看到起算滿 14 天才刪", () => {
  const env = sweepEnv();
  const now = env.now(), st = env.storage.local, sweep = env.run("sweepDrafts");
  st.setJSON("draft:tiny", { text: "學生填的數字", at: 5 });
  st.setJSON("draft:stale", { text: "看起來像一個月前的時間", at: now - 30 * DAY });
  st.setJSON("draft:list", [{ at: now - 30 * DAY }]);
  assert.equal(sweep(now), 0, "第一次看到：一個都不刪");
  assert.deepEqual(st.getJSON("draft-seen"), { "draft:tiny": now, "draft:stale": now, "draft:list": now });
  assert.deepEqual(st.getJSON("draft:stale"), { text: "看起來像一個月前的時間", at: now - 30 * DAY }, "內容原封不動");
  assert.equal(sweep(now + 14 * DAY), 0);
  assert.equal(sweep(now + 14 * DAY + 1), 3);
  assert.deepEqual(st.keys(), []);
});

test("平板時鐘很慢（停在 2020 年）時寫的草稿：對時後重新整理不會被當成過期刪掉，救得回來並補存", async () => {
  const room = wallRoom();
  const slow = await open(room, { now: Date.UTC(2020, 0, 1) });
  await slow.type(WALL, "時鐘沒對好時寫的");
  const [key] = draftKeys(slow);
  assert.equal(slow.storage.local.getJSON(key).at, Date.UTC(2020, 0, 1), "草稿帶的是平板當時的時間");

  // 平板對好時間後重新整理（差了六年，遠超過 14 天）
  const store = storageCopy(slow);
  const again = await open(room, { localStorage: store, before: e => e.rpc.once("lesson_save", NETWORK) });
  assert.equal(again.$(WALL).value, "時鐘沒對好時寫的", "沒有被開頁時的清理刪掉");
  assert.equal(again.storage.local.getJSON("draft-seen")[key], again.now(), "從這一次看到起算");
  assert.equal(count(again, "lesson_save"), 1);
  await again.tick(2000);
  assert.equal(room.row("1-2", "p1").data.text, "時鐘沒對好時寫的");
  // 一直沒存上去的話：從第一次看到起算滿 14 天才清
  const sweep = createEnv({ page: "student", scripts: { until: "js/common.js" }, localStorage: store });
  const seen = sweep.now();
  assert.equal(sweep.run("sweepDrafts")(seen), 0);
  assert.equal(sweep.run("sweepDrafts")(seen + 14 * DAY), 0);
  assert.ok(sweep.storage.local.getItem(key));
  assert.equal(sweep.run("sweepDrafts")(seen + 14 * DAY + 1), 1);
  assert.equal(sweep.storage.local.getItem(key), null);
});

test("sweepDrafts：沒有時間的舊格式，第一次只記下看到的時間不刪，之後超過 14 天才刪", () => {
  const env = sweepEnv();
  const now = env.now(), st = env.storage.local, sweep = env.run("sweepDrafts");
  st.setJSON("draft:legacy", { text: "舊格式" });
  st.setJSON("pending:noat", { base: {}, value: { text: "沒有時間" } });
  st.setJSON("pending:text", "只有字串");
  st.setItem("pending:broken", "{{{不是 JSON");
  assert.equal(sweep(now), 0, "第一次看到：不刪");
  assert.deepEqual(st.getJSON("draft-seen"), { "draft:legacy": now, "pending:noat": now, "pending:text": now, "pending:broken": now });
  assert.deepEqual(st.getJSON("draft:legacy"), { text: "舊格式" });
  // 13 天後再看：還沒到，記下的時間不能被改成今天
  assert.equal(sweep(now + 13 * DAY), 0);
  assert.equal(st.getJSON("draft-seen")["draft:legacy"], now);
  assert.equal(st.keys().filter(k => /^(pending|draft):/.test(k)).length, 4);
  // 這時才出現的另一筆舊格式，從這時起算
  st.setJSON("draft:later", { text: "晚到的" });
  assert.equal(sweep(now + 13 * DAY), 0);
  assert.equal(st.getJSON("draft-seen")["draft:later"], now + 13 * DAY);
  // 第 15 天：第一批刪掉，晚到的留著
  assert.equal(sweep(now + 15 * DAY), 4);
  assert.deepEqual(st.keys().sort(), ["draft-seen", "draft:later"]);
  assert.deepEqual(st.getJSON("draft-seen"), { "draft:later": now + 13 * DAY }, "已經刪掉的不用再記");
  assert.equal(sweep(now + 28 * DAY), 1);
  assert.deepEqual(st.keys(), [], "沒有舊格式了，紀錄本身也清掉");
});

test("sweepDrafts：舊格式的草稿自己不見了（存成功被清掉），紀錄跟著拿掉；有時間的新格式不進紀錄", () => {
  const env = sweepEnv();
  const now = env.now(), st = env.storage.local, sweep = env.run("sweepDrafts");
  st.setJSON("draft:gone", { text: "x" });
  st.setJSON("pending:with-at", { value: {}, at: now });
  sweep(now);
  assert.deepEqual(st.getJSON("draft-seen"), { "draft:gone": now });
  st.removeItem("draft:gone");
  sweep(now + DAY);
  assert.equal(st.getItem("draft-seen"), null);
  assert.ok(st.getItem("pending:with-at"));
});

test("sweepDrafts：localStorage 壞掉（讀不到、寫不進去、整個不能用）不丟錯", () => {
  // 寫不進去（空間滿了）
  const full = sweepEnv();
  full.storage.local.setJSON("draft:legacy", { text: "x" });
  full.storage.local.setJSON("pending:old", { value: {}, at: full.now() - 20 * DAY });
  full.storage.local.full = true;
  assert.equal(full.run("sweepDrafts()"), 1, "刪還是刪得掉");
  assert.equal(full.storage.local.getItem("draft-seen"), null);
  assert.ok(full.storage.local.getItem("draft:legacy"));
  // 列不出有哪些鍵
  const nokeys = sweepEnv({ "pending:old": { value: {}, at: 1 } });
  nokeys.storage.local.key = () => { throw new Error("SecurityError"); };
  assert.equal(nokeys.run("sweepDrafts()"), 0);
  assert.ok(nokeys.storage.local.getItem("pending:old"));
  // 讀、刪都丟錯
  const dead = sweepEnv({ "pending:old": { value: {}, at: 1 } });
  dead.storage.local.getItem = () => { throw new Error("SecurityError"); };
  dead.storage.local.removeItem = () => { throw new Error("SecurityError"); };
  dead.storage.local.setItem = () => { throw new Error("SecurityError"); };
  assert.equal(dead.run("sweepDrafts()"), 0);
});

test("學生頁一開就清：超過 14 天的草稿不見了，這堂課剛寫的草稿還在並救回來", async () => {
  const room = wallRoom();
  const s = await open(room);
  await s.type(WALL, "今天寫的");
  const store = s.storage.local;
  store.setJSON("pending:上學期的課", { base: {}, value: { text: "很久以前" }, at: s.now() - 30 * DAY });
  store.setJSON("draft:更舊的", { text: "沒有時間" });

  const again = await open(room, { localStorage: store });
  assert.equal(store.getItem("pending:上學期的課"), null, "開頁時清掉");
  assert.ok(store.getItem("draft:更舊的"), "舊格式第一次看到先留著");
  assert.equal(store.getJSON("draft-seen")["draft:更舊的"], again.now());
  assert.equal(again.$(WALL).value, "今天寫的");
});

/* ====================== (e) 背景時不跑半秒一次的更新 ====================== */

test("畫面在背景：半秒一次的計時不更新倒數和狀態文字；回到前景恢復", async () => {
  const room = wallRoom();
  room.session.state.timer = { end: room.now() + 300000 };
  const s = await open(room);
  const clock = () => s.$("[data-timer]").textContent;
  const status = () => s.text("[data-status]");
  await s.tick(1000);
  const t0 = clock();
  await s.tick(1000); // 兩次半秒的更新（1500 那一次輪詢在更後面）
  assert.notEqual(clock(), t0, "在前景：倒數每半秒更新");

  await s.setHidden(true);
  await s.tick(1000); // 原本排好的輪詢在這裡查完，之後 5 秒才再查
  const hiddenAt = clock();
  s.run('S.status[dkey(curPage())] = "local"'); // 狀態變了，只有半秒一次的更新會把它畫上去
  await s.tick(4000);
  assert.equal(count(s, "lesson_poll"), 3, "這 4 秒內沒有輪詢，畫面只可能被半秒的計時更新");
  assert.equal(clock(), hiddenAt, "背景時倒數停著不動");
  assert.doesNotMatch(status(), /先存在這台/, "背景時狀態文字不更新");

  await s.setHidden(false);
  assert.notEqual(clock(), hiddenAt, "回到前景馬上跟上");
  assert.match(status(), /先存在這台/);
  const front = clock();
  await s.tick(1000);
  assert.notEqual(clock(), front, "半秒一次的更新恢復了");
});
