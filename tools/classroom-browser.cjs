// 從專案根目錄執行 node tools/classroom-browser.cjs。需本機 Chrome 及可由 Node 載入的 Playwright。
// 所有網路請求都由測試攔截，使用虛構資料，不連線至實際課堂。
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await Promise.all(
      [
        [1366, 768],
        [390, 844],
        [820, 1180],
      ].map(async ([width, height]) => {
        const ctx = await browser.newContext({
          viewport: { width, height },
          isMobile: width < 1000,
          hasTouch: width < 1000,
          serviceWorkers: "block",
        });
        const errors = [];
        ctx.on("page", (p) => {
          p.setDefaultTimeout(6500);
          p.on("pageerror", (e) => errors.push(e.message));
        });
        let joined = false,
          closed = false,
          cards = false,
          draw = 0,
          sent = null,
          save = 0;
        let sort = false,
          requests = [];
        const session = () => ({
          lesson: cards ? 2 : 1,
          id: "a",
          seats: 2,
          label: "測試班",
          class_label: "測試班",
          code: "1234",
          groups: { 1: 1, 2: 1 },
          reps: { "1-5": { 1: 1 }, "2-7a": { 1: 1 }, "2-7b": { 1: 2 } },
          ai_ops: {},
          rev: 1,
          state: {
            draftId: "test",
            focus: { off: true },
            page: sort ? "1-5" : cards ? "2-7" : "1-2",
            pages: { "1-5": { open: true }, "1-2": { open: !closed, ended: closed }, "2-7": { open: true } },
          },
        });
        const row = () => ({
          page: "1-2",
          owner: "p1",
          data: sent || { text: "舊稿" },
          sent,
          sent_ms: sent ? Date.now() : null,
        });
        await ctx.route("**/*", async (r) => {
          const u = new URL(r.request().url()),
            path = u.pathname;
          if (u.host === "class.test") return r.fulfill({ path: "." + path });
          if (!path.includes("/rpc/")) return r.abort();
          const fn = path.split("/").pop(),
            args = r.request().postDataJSON();
          let json = { ok: true };
          if (fn === "lesson_join") joined = true;
          if (fn === "lesson_poll")
            json = {
              ok: true,
              status: joined ? "active" : "none",
              session: session(),
              seat: 1,
              group: 1,
              mine: [row()],
              grp:
                sort && requests.length > 1
                  ? [{ page: "1-5", data: {}, attempts: [{ orderOk: false, descOk: false }] }]
                  : draw > 1
                    ? [{ page: "2-7", data: { cards: [0, 1] } }]
                    : [],
            };
          if (fn === "lesson_save") {
            save++;
            if (!args.p_send) return r.abort();
            sent = args.p_value;
          }
          if (fn === "lesson_sort_submit") {
            requests.push(args.p_req);
            if (requests.length === 1) return r.abort();
          }
          if (fn === "lesson_draw_cards" && ++draw === 1) return r.abort();
          if (fn === "lesson_teacher_poll")
            json = { ok: true, session: session(), private: {}, devices: [], responses: [row()] };
          return r.fulfill({ json });
        });
        const p = await ctx.newPage();
        await p.goto("https://class.test/index.html?c=1234");
        await p.locator("#seat-in").fill("1");
        await p.locator("#seat-in").press("Enter");
        const box = p.locator("textarea");
        await box.fill("新稿測試");
        await p.getByText(/網路不穩/).waitFor();
        await p.reload();
        await p.getByText(/尚未同步/).waitFor();
        assert.equal(await box.inputValue(), "新稿測試");
        await box.focus();
        closed = true;
        await p.waitForSelector("textarea:disabled");
        closed = false;
        await p.waitForSelector("textarea:enabled");
        assert.equal(await box.inputValue(), "新稿測試");
        await p.locator("[data-act=send]").click();
        await p.locator(".sent").waitFor();
        assert.equal(sent.text, "新稿測試");
        assert.equal(save, 2);
        const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        assert.ok(await fits());
        {
          await p.evaluate(() => localStorage.setItem("lesson-teacher-token", '"demo"'));
          for (const mode of width === 1366 ? ["screen", "console"] : ["console"]) {
            const t = await ctx.newPage();
            await t.goto("https://class.test/teacher.html?s=a&mode=" + mode);
            await t
              .getByText(mode === "screen" ? "新稿測試" : "上課", { exact: true })
              .first()
              .waitFor();
            await t.close();
          }
        }
        sort = true;
        await p.locator(".namecard").first().waitFor();
        for (let i = 0; i < 6; i++) await p.locator(".namecard").first().click();
        for (let i = 0; i < 6; i++) await p.locator("#sd-" + i).selectOption({ index: i + 1 });
        const submit = p.locator("[data-act=sortsend]");
        await submit.click();
        await p.getByText(/送出結果尚未確認/).waitFor();
        await submit.click();
        await p.getByText(/還剩 1 次機會/).waitFor();
        assert.equal(requests.length, 2);
        assert.ok(requests[0] && requests[0] === requests[1]);
        sort = false;
        cards = true;
        const btn = p.locator("[data-act=draw]");
        await btn.click();
        await p.getByText(/抽卡失敗/).waitFor();
        await btn.click();
        await p.getByText("未知角色卡", { exact: true }).first().waitFor();
        assert.ok(await fits());
        assert.equal(draw, 2);
        assert.deepEqual(errors, []);
        console.log(width, height, "PASS", { save, draw, sortRequests: requests.length });
        await ctx.close();
      }),
    );
  } finally {
    await browser.close();
  }
})();
