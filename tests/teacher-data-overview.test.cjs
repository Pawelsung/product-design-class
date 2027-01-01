/* 里程碑 4 的兩項（老師控制台）：
   4-3「資料」分頁的「各頁作答一覽」：不換頁就能看別頁誰交了、寫了什麼，而且什麼都不送出。
   4-4「重設這一頁」「整堂課重來」之前先下載一份備份；下載不了就先不重設，再按一次才重設。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openTeacher, createEnv } = require("./helpers/env.cjs");

/* 第 1 節停在 1-6（投票，個人）。6 個座號、兩組。 */
async function open({ page = "1-6", responses = true, state } = {}) {
  const room = classroom({ lesson: 1, page, pageState: { open: true }, seats: 6, label: "七年 1 班", state });
  if (responses) {
    room.answer("p1", "1-6", { choice: "甲" }, { sent: true });
    room.answer("p2", "1-6", { choice: "乙" }, { sent: true });
    room.answer("p3", "1-6", { choice: "乙" }, { sent: false });   // 只選了還沒送出
    room.answer("p5", "1-2", { text: "<b>我的想法</b>" }, { sent: true });
  }
  const resets = [];
  room.handlers.lesson_teacher_reset = a => { resets.push(a); room.session.state = a.p_state; room.session.rev++; room.responses.splice(0, room.responses.length, ...room.responses.filter(r => a.p_page && r.page !== a.p_page)); return { ok: true }; };
  const t = await openTeacher({ room });
  t.rpc.on("lesson_teacher_reset", a => room.handlers.lesson_teacher_reset(a));
  // 記下每一次下載：檔名與內容
  const files = [];
  t.context.__files = files;
  t.run(`{ const make = URL.createObjectURL; URL.createObjectURL = blob => { const f = { blob }; __files.push(f); return globalThis.__failDownload ? (() => { throw new Error("不能下載"); })() : "blob:test" + __files.length; }; URL.revokeObjectURL = () => {}; void make; }`);
  // Excel 要靠開頭的 BOM 才認得中文；text() 會把它吃掉，所以另外記
  const saved = async () => Promise.all(files.map(async f => ({ bom: Buffer.from(await f.blob.arrayBuffer()).subarray(0, 3).toString("hex") === "efbbbf", text: await f.blob.text() })));
  const names = () => t.$$("a[download]").map(a => a.download);
  return { room, t, resets, files, saved, names };
}
const dataTab = t => t.click('[data-act="tab"][data-v="data"]');

/* ---------- 4-3 各頁作答一覽 ---------- */
/* 備份檔名裡的時間：照執行環境的時區（GitHub 上是 UTC，老師電腦是台灣時間） */
function stamp(ms) {
  const d = new Date(ms), two = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}

test("4-3 資料分頁有「各頁作答一覽」，預設收合：沒點開之前不列出任何一頁", async () => {
  const { t } = await open();
  await dataTab(t);
  assert.match(t.text(), /各頁作答一覽/);
  const box = t.$("#d-ov");
  assert.ok(box, "有一塊可以收合的區塊");
  assert.equal(box.open, false);
  assert.equal(t.$$('details[id^="d-ov-"]').length, 0, "還沒點開就不產生各頁的內容");
});

test("4-3 點開後列出這一節每個可以作答的頁，寫著已交幾人；不能作答的頁不列", async () => {
  const { t } = await open();
  await dataTab(t);
  await t.click("#d-ov > summary");
  const want = JSON.parse(t.run("JSON.stringify(L().pages.filter(p => answerable(p)).map(p => p.id))"));
  assert.deepEqual(t.$$('details[id^="d-ov-"]').map(d => d.id.slice(5)), want);
  assert.ok(!want.includes("1-0") && !want.includes("1-3") && want.includes("1-6"));
  assert.match(t.text('[id="d-ov-1-6"] > summary'), /^1-6 .+已投票 2 \/ 6 人$/);
  assert.match(t.text('[id="d-ov-1-2"] > summary'), /已交 1 \/ 6 人$/);
  // 小組頁算組數
  assert.match(t.text('[id="d-ov-1-5"] > summary'), /已完成 0 \/ 2 組$/);
  // 每一頁都還沒點開：裡面是空的
  assert.equal(t.$('[id="d-ov-1-2"]').children.length, 1);
});

test("4-3 點開別頁看得到那一頁的作答（內容照原樣顯示，不會被當成網頁語法），投影和學生留在原本那一頁，什麼都沒送出", async () => {
  const { t, room } = await open();
  await dataTab(t);
  await t.click("#d-ov > summary");
  const before = t.rpc.calls.length;
  await t.click('[id="d-ov-1-2"] > summary');
  const body = t.text('[id="d-ov-1-2"]');
  assert.match(body, /已送出 1 \/ 6/, "沿用上課分頁的作答進度");
  assert.match(body, /5 號\s*<b>我的想法<\/b>/);
  assert.doesNotMatch(t.html('[id="d-ov-1-2"]'), /<b>我的想法<\/b>/);
  // 別頁還是收著的
  assert.equal(t.$('[id="d-ov-1-6"]').children.length, 1);
  assert.equal(room.session.state.page, "1-6");
  assert.equal(t.run("curP().id"), "1-6");
  assert.equal(t.rpc.calls.length, before, "點開不會多連線，更不會寫入");
});

test("4-3 還沒送出的作答也列出來並標「還沒送出」；輪詢重畫後打開的那一頁維持打開，新交的馬上看得到", async () => {
  const { t, room } = await open();
  await dataTab(t);
  await t.click("#d-ov > summary");
  await t.click('[id="d-ov-1-6"] > summary');
  const row = n => t.$$('[id="d-ov-1-6"] .t-list .it').map(el => el.textContent.replace(/\s+/g, " ").trim()).find(s => s.startsWith(n + " 號"));
  assert.match(row(1), /甲$/);
  assert.match(row(3), /乙還沒送出$/);
  assert.equal(row(4), undefined);
  room.answer("p4", "1-6", { choice: "丙" }, { sent: true });
  await room.tick(1500);
  assert.equal(t.$('[id="d-ov-1-6"]').open, true);
  assert.match(row(4), /丙$/);
  assert.match(t.text('[id="d-ov-1-6"] > summary'), /已投票 3 \/ 6 人$/);
  // 收起來就不再產生內容
  await t.click('[id="d-ov-1-6"] > summary');
  assert.equal(t.$('[id="d-ov-1-6"]').children.length, 1);
});

test("4-3 沒有人作答的頁點開寫「這一頁還沒有人作答。」", async () => {
  const { t } = await open({ responses: false });
  await dataTab(t);
  await t.click("#d-ov > summary");
  await t.click('[id="d-ov-1-2"] > summary');
  assert.match(t.text('[id="d-ov-1-2"]'), /這一頁還沒有人作答。/);
});

test("4-3 所有課程的每一節：一覽整個點開都畫得出來，而且排在 Google 雲端硬碟連結區上面", () => {
  const env = createEnv({ page: "teacher" });
  env.loadAllCourses();
  const T = env.run("T");
  for (const lesson of env.run("Object.keys(LESSONS).map(Number)")) {
    const pages = env.run(`LESSONS[${lesson}].pages.filter(p => answerable(p)).map(p => ({ id: p.id, scope: p.scope }))`);
    if (!pages.length) continue;
    const first = env.run(`LESSONS[${lesson}].pages[0].id`);
    Object.assign(T, {
      token: "token", sid: "s" + lesson, phase: "console", tab: "data", responses: [],
      session: { lesson, code: "1234", rev: 1, seats: 4, active: true, class_label: "測試班", groups: { 1: 1, 2: 1, 3: 2, 4: 2 }, reps: {}, state: { page: first, pages: {}, focus: { off: true } } },
      priv: { notes: {} },
      ovOpen: Object.assign({ sid: "s" + lesson, "d-ov": true }, Object.fromEntries(pages.map(p => ["d-ov-" + p.id, true])))
    });
    const html = env.run("dataTab()");
    for (const p of pages) assert.ok(html.includes(`id="d-ov-${p.id}" open`), `第 ${lesson} 節 ${p.id}`);
    assert.equal((html.match(/這一頁還沒有人作答。/g) || []).length, pages.length, `第 ${lesson} 節`);
    assert.doesNotMatch(html.slice(html.indexOf('id="d-ov"')), /data-act=/, `第 ${lesson} 節：一覽裡沒有會動到課堂的按鈕`);
    const drive = env.run("sketchOn() ? SKWALL.drive.panel(TAPI) : ''");
    if (drive) assert.ok(html.endsWith(drive), `第 ${lesson} 節：雲端硬碟連結區仍在最下面`);
  }
});

const ovRows = (t, id) => t.$$(`[id="d-ov-${id}"] .t-list .it`).map(el => el.textContent.replace(/\s+/g, " ").trim());

test("4-3 兩頁都有人作答：點開其中一頁只列那一頁的作答，不會混進另一頁的內容", async () => {
  const { t } = await open();
  await dataTab(t);
  await t.click("#d-ov > summary");
  await t.click('[id="d-ov-1-2"] > summary');
  assert.deepEqual(ovRows(t, "1-2"), ["5 號 <b>我的想法</b>"], "1-2 只有 5 號那一筆，1-6 的三筆不在裡面");
  await t.click('[id="d-ov-1-6"] > summary');
  assert.deepEqual(ovRows(t, "1-6").map(s => s.split(" ").slice(0, 2).join(" ")), ["1 號", "2 號", "3 號"]);
  assert.doesNotMatch(t.text('[id="d-ov-1-6"]'), /我的想法/);
});

test("4-3 被老師隱藏的作答標「已隱藏」，沒隱藏的不標", async () => {
  const { t, room } = await open();
  room.row("1-6", "p2").hidden = true;
  await room.tick(1500);
  await dataTab(t);
  await t.click("#d-ov > summary");
  await t.click('[id="d-ov-1-6"] > summary');
  const row = n => ovRows(t, "1-6").find(s => s.startsWith(n + " 號"));
  assert.match(row(2), /乙已隱藏$/);
  assert.doesNotMatch(row(1), /已隱藏/);
  assert.equal(t.$$('[id="d-ov-1-6"] .chip.warn').length, 1);
});

test("4-3 作答照座號的數字排：2 號在 10 號、11 號前面（不是照字排成 10、11、2）", async () => {
  const room = classroom({ lesson: 1, page: "1-6", pageState: { open: true }, seats: 12, label: "七年 1 班" });
  for (const n of [11, 2, 10, 1]) room.answer("p" + n, "1-6", { choice: "甲" }, { sent: true });
  const t = await openTeacher({ room });
  await dataTab(t);
  await t.click("#d-ov > summary");
  await t.click('[id="d-ov-1-6"] > summary');
  assert.deepEqual(t.$$('[id="d-ov-1-6"] .t-list .it b').map(b => b.textContent), ["1 號", "2 號", "10 號", "11 號"]);
});

test("4-3 打開的狀態只算在那一堂課：換了一堂課，上一堂打開的那幾塊不會跟著打開", async () => {
  const { t } = await open();
  await dataTab(t);
  await t.click("#d-ov > summary");
  await t.click('[id="d-ov-1-2"] > summary');
  const html = () => t.run("dataTab()");
  assert.match(html(), /id="d-ov" open/);
  assert.match(html(), /id="d-ov-1-2" open/);
  // 同一個分頁換成另一堂課（同一節、同樣的頁）
  t.run(`T.sid = "another-class"`);
  assert.doesNotMatch(html(), /id="d-ov[^"]*" open/, "新的一堂課一覽是收著的");
  assert.doesNotMatch(html(), /id="d-ov-/, "收著就不產生各頁的內容");
  // 在新的一堂課點開一覽：上一堂點開的 1-2 不會跟著開
  t.$("#d-ov").open = true;
  await t.fire("#d-ov", "toggle");
  assert.match(html(), /id="d-ov" open/);
  assert.match(html(), /id="d-ov-1-2"><summary>/, "1-2 列出來了，但是收著的");
  assert.doesNotMatch(html(), /id="d-ov-[^"]+" open/);
});

/* ---------- 4-4 重設前先備份 ---------- */
const resetBtn = t => t.$('[data-act="resetpage"]');

test("4-4 重設這一頁：第一下只是確認，第二下先下載這一頁的備份再重設，並告訴老師", async () => {
  const { t, resets, saved, names } = await open();
  assert.equal(resetBtn(t).textContent, "重設 1-6");
  await t.click(resetBtn(t));
  assert.equal(resetBtn(t).textContent, "再按一次確定");
  assert.equal(resets.length, 0);
  assert.deepEqual(names(), [], "第一下還不下載");
  await t.click(resetBtn(t));
  assert.equal(resets.length, 1);
  assert.equal(resets[0].p_page, "1-6");
  const file = names();
  assert.equal(file.length, 1);
  // 檔名有班級、節次、課堂代碼、頁、時間（測試環境的時間在台灣是 2026-01-05 10:00；檔名用這台電腦的時區）
  assert.match(file[0], new RegExp("^重設前備份_七年1班_第1節_\\d+_1-6_" + stamp(t.now()) + "\\.csv$"));
  const [csv] = await saved();
  const lines = csv.text.split("\r\n");
  assert.equal(csv.bom, true);
  assert.equal(lines[0], "頁,標題,座號或組別,狀態,送出時間,內容摘要,原始資料");
  assert.equal(lines.length, 4, "只有 1-6 的三筆，別頁的不在裡面");
  assert.match(lines[1], /^1-6,.+,1 號,已送出,.+,甲,/);
  assert.match(lines[3], /^1-6,.+,3 號,草稿,,乙,/);
  assert.ok(t.toasts().includes("已先下載一份備份。1-6 已重設"), t.toasts().join("／"));
});

test("4-4 這一頁沒有作答：不下載，直接重設，提示和原本一樣", async () => {
  const { t, resets, names, files } = await open({ responses: false });
  await t.click(resetBtn(t));
  await t.click(resetBtn(t));
  assert.equal(resets.length, 1);
  assert.deepEqual(names(), []);
  assert.equal(files.length, 0);
  assert.deepEqual(t.toasts(), ["1-6 已重設"]);
});

test("4-4 備份下載不了：這一下不重設、提示沒有備份成功，按鈕留在「再按一次確定」，再按一下才重設（不再備份）", async () => {
  const { t, resets, room } = await open();
  t.context.__failDownload = true;
  await t.click(resetBtn(t));
  await t.click(resetBtn(t));
  assert.equal(resets.length, 0, "備份沒成功就先不重設");
  assert.ok(t.toasts().includes("沒有備份成功，還沒重設。再按一次就直接重設"), t.toasts().join("／"));
  assert.equal(resetBtn(t).textContent, "再按一次確定");
  assert.equal(resetBtn(t).disabled, false);
  assert.equal(room.responses.filter(r => r.page === "1-6").length, 3);
  await t.click(resetBtn(t));
  assert.equal(resets.length, 1);
  assert.ok(t.toasts().includes("1-6 已重設"));
});

test("4-4 備份下載不了之後放著不按：4 秒後按鈕變回原本的字，之後要重新按兩下，而且會再試一次備份", async () => {
  const { t, resets, names } = await open();
  t.context.__failDownload = true;
  await t.click(resetBtn(t));
  await t.click(resetBtn(t));
  await t.tick(4100);
  assert.equal(resetBtn(t).textContent, "重設 1-6");
  t.context.__failDownload = false;
  await t.click(resetBtn(t));
  assert.equal(resets.length, 0, "這一下只是確認");
  await t.click(resetBtn(t));
  assert.equal(resets.length, 1);
  assert.equal(names().length, 1);
});

test("4-4 整堂課重來：備份整節每一頁的作答，檔名寫「整堂課」；記在課堂狀態裡的計分也一起留", async () => {
  const { t, resets, saved, names } = await open({ state: { pages: { "1-2": { ended: true, scores: { 1: 3, 2: 5 } } } } });
  await t.click('[data-act="tab"][data-v="login"]');
  const btn = () => t.$('[data-act="resetall"]');
  assert.equal(btn().textContent, "整堂課重來");
  await t.click(btn());
  assert.equal(btn().textContent, "再按一次確定");
  await t.click(btn());
  assert.equal(resets.length, 1);
  assert.equal(resets[0].p_page, null);
  assert.equal(resets[0].p_logout, true);
  assert.match(names()[0], new RegExp("^重設前備份_七年1班_第1節_\\d+_整堂課_" + stamp(t.now()) + "\\.csv$"));
  const [csv] = await saved();
  const lines = csv.text.split("\r\n");
  assert.ok(lines.some(l => /^1-2,.+,5 號,已送出/.test(l)), "別頁的作答也在");
  assert.ok(lines.some(l => /^1-6,.+,2 號,已送出/.test(l)));
  const kept = lines.find(l => /^1-2,.+,老師端,/.test(l));
  assert.ok(kept && kept.includes('""scores"":{""1"":3,""2"":5}'), "計分一起留下來");
  // 只有開關（沒有計分）的頁不另外列
  assert.ok(!lines.some(l => /^1-6,.+,老師端,/.test(l)));
  assert.ok(t.toasts().includes("已先下載一份備份。整堂課已重設，請學生重新輸入座號"), t.toasts().join("／"));
});

test("4-4 重設沒有成功：照原本提示「沒有成功，請再按一次」，不會說已重設", async () => {
  const { t, room, names } = await open();
  room.handlers.lesson_teacher_reset = () => ({ ok: false });
  await t.click(resetBtn(t));
  await t.click(resetBtn(t));
  assert.equal(names().length, 1, "備份還是先下載了");
  assert.deepEqual(t.toasts().filter(m => /重設|成功/.test(m)), ["沒有成功，請再按一次"]);
});

test("4-4 資料分頁原本的下載不變：檔名和內容照舊", async () => {
  const { t, saved, names } = await open();
  await dataTab(t);
  await t.click({ text: "這一頁（1-6）" });
  assert.match(names()[0], /^第1節_\d+_1-6\.csv$/);
  const [csv] = await saved();
  assert.equal(csv.text.split("\r\n").length, 4);
  assert.doesNotMatch(csv.text, /老師端/);
});
