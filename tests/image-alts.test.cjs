/* 產品設計課圖片的替代文字（js/content.js 的 IMAGE_ALTS、js/common.js 的 imageAlt）：
   每張圖都有；分格圖只說現在這一格；還沒揭曉的內容不會先從替代文字漏出來。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

const alt = env => env.$(".st-img, .meme-crop img, .sc-imgwrap img").getAttribute("alt");
async function student(lesson, page, pageState) {
  const room = classroom({ lesson, page, pageState, seats: 6 });
  return { room, s: await openStudent({ room, seat: 1 }) };
}

test("每個圖片代號都有替代文字，分格圖剛好兩段", async () => {
  const { s } = await student(1, "1-1a", { open: true });
  const images = JSON.parse(s.run("JSON.stringify(Object.keys(IMAGES))")), alts = JSON.parse(s.run("JSON.stringify(IMAGE_ALTS)"));
  assert.deepEqual(Object.keys(alts).sort(), images.sort());
  for (const [name, a] of Object.entries(alts)) {
    const parts = Array.isArray(a) ? a : [a];
    if (Array.isArray(a)) assert.equal(a.length, 2, `${name}：分格圖要左右各一段`);
    parts.forEach(t => assert.ok(typeof t === "string" && t.trim().length >= 10, `${name}：替代文字太短或空白`));
  }
  const pages = JSON.parse(s.run("JSON.stringify([1, 2, 11, 12].flatMap(n => LESSONS[n].pages).filter(p => p.img).map(p => [p.id, p.img, !!p.panels]))"));
  assert.ok(pages.length > 10);
  for (const [id, img, panels] of pages) assert.equal(Array.isArray(alts[img]), panels, `${id} 的 ${img}：一次看一格的圖才分兩段`);
});

test("分格圖：學生和投影都只說現在這一格，老師切過去才說下一格", async () => {
  for (const [lesson, page, name] of [[1, "1-1a", "meme7"], [11, "1-1e", "meme3"], [2, "2-3", "meme10"]]) {
    const { room, s } = await student(lesson, page, { open: true });
    const screen = await openTeacher({ room, mode: "screen" });
    const [left, right] = JSON.parse(s.run(`JSON.stringify(IMAGE_ALTS.${name})`));
    for (const env of [s, screen]) {
      assert.equal(alt(env), left, `${page} 第一格`);
      assert.ok(!env.html().includes(right), `${page}：第二格的內容先出現了`);
    }
    room.patch(state => { state.pages[page].panel = 1; });
    await room.tick(3000);
    for (const env of [s, screen]) {
      assert.equal(alt(env), right, `${page} 第二格`);
      assert.ok(!env.html().includes(left), `${page}：還留著第一格的內容`);
    }
  }
});

test("USB 和卡冊：揭曉前的替代文字不提後來的插頭和兩種人的名稱", async () => {
  const usb = await student(1, "1-1d", { open: true });
  assert.match(alt(usb.s), /轉過來，還是插不進去/);
  assert.doesNotMatch(alt(usb.s), /USB-C|正著插/);
  usb.room.patch(state => { state.pages["1-1d"].reveal2 = true; });
  await usb.room.tick(3000);
  assert.match(alt(usb.s), /USB-C/);

  // 2-11：揭曉前，學生頁和投影的整頁（不只圖）都不能先出現「追星的人」
  const cards = await student(2, "2-11", { step: 0 }), screen = await openTeacher({ room: cards.room, mode: "screen" });
  for (const env of [cards.s, screen]) assert.ok(!env.html().includes("追星的人"), "揭曉前就說出答案了");
  assert.match(alt(cards.s), /這是我的命/);
  assert.doesNotMatch(alt(cards.s), /追星/);
  cards.room.patch(state => { state.pages["2-11"].step = 1; });
  await cards.room.tick(3000);
  for (const env of [cards.s, screen]) assert.match(alt(env), /追星的人.*不追星的人/);
  assert.ok(screen.html().includes("追星的人"));
});
