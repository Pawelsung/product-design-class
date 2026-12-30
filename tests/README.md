# 測試

## 怎麼跑

```bash
node --test tests/*.cjs                      # 全部（Node 25；不要寫成 node --test tests/）
node --test tests/helpers-env.test.cjs       # 只跑一個檔
node --test --test-name-pattern="工具頁" tests/*.cjs   # 只跑名稱符合的
```

不用安裝任何套件（少數檢查 lint 設定的測試要先 `npm ci`，沒裝會自己跳過；GitHub 上跑測試的那個工作沒有裝，新測試不能直接 `require` 套件）。測試檔放在 `tests/<名稱>.test.cjs`；`tests/helpers/` 是共用的程式，不會被當成測試跑。

## 共用環境 `tests/helpers/env.cjs`

一個假的瀏覽器分頁：照 `index.html`／`teacher.html` 裡 `<script src>` 的順序載入**網站真正的程式**，
附上假的畫面（簡易 DOM）、`localStorage`、可以控制的時間、假的 `rpc`／`fetch`。完整說明在 `env.cjs` 檔頭。

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

test("能源分類：玩完一局會送出成績，投影看得到", async () => {
  const room = classroom({ lesson: 801, page: "e1-sort", pageState: { open: true }, seats: 6 });
  const s = await openStudent({ room, seat: 3 });      // 3 號已登入，畫面已經畫好
  await s.click({ text: "開始 Start" });               // 點畫面上真的有的按鈕
  assert.match(s.text(), /主關 1/);                    // 畫面上看得到的文字
  // …作答…
  assert.equal(s.rpc.last("lesson_save").p_send, true);  // 送出去的參數
  const screen = await openTeacher({ room, mode: "screen" });   // 同一間課堂的投影
  assert.match(screen.text(), /已完成 1 \/ 6 人/);
});
```

常用的：

| 要做什麼 | 怎麼寫 |
|---|---|
| 開一間課堂 | `classroom({ lesson, page, pageState, seats, groups, state, responses })` |
| 學生／老師／投影 | `openStudent({ room, seat })`、`openTeacher({ room })`、`openTeacher({ room, mode: "screen" })` |
| 只要環境，自己決定載什麼 | `createEnv({ page: "student", scripts: { until: "js/common.js" } })` |
| 在分頁裡執行程式 | `env.run("S.phase")`、`env.run('pageById(801, "e1-sort")')` |
| 看畫面 | `env.text()`、`env.html()`、`env.$(選擇器)`、`env.$$(選擇器)`、`env.toasts()` |
| 操作 | `await env.click(選擇器 或 { text })`、`env.type(選擇器, 文字)`、`env.choose`、`env.check`、`env.key`、`env.blur()` |
| 時間 | `await env.tick(1500)`（這個分頁的計時器照順序跑）、`await room.tick(1500)`（課堂裡所有分頁一起走）、`env.timers.fire(900)`（只觸發那一個） |
| 伺服器回應 | `env.rpc.on(名稱, 回應)`、`env.rpc.once(名稱, 回應)`、`env.rpc.queue(...回應)` |
| 送出了什麼 | `env.rpc.last("lesson_save")`、`env.rpc.of(名稱)`、`env.rpc.names()` |
| 別人已經交的作答 | `room.answer("p4", 頁, 資料)`（小組用 `"g2"`） |
| 老師換頁、收件 | `room.setPage(頁, 狀態)`、`room.patch(state => { … })`，學生 `await s.tick(1500)`（或 `await room.tick(1500)`）後就會看到 |

幾件容易踩到的事：

- **時間不會自己走。** 輪詢、草稿自動存檔（0.9 秒）、提示訊息消失都要 `tick()`。
- **同一間課堂開了好幾個分頁，用 `await room.tick(毫秒)`。** 它讓伺服器和所有分頁一起往前走，各分頁到期的計時器照時間先後執行。
  `env.tick()` 只會走那一個分頁：伺服器時間（`room.now()`）跟著走在最前面的分頁，其他分頁的時間和計時器停在原地，倒數、對戰計時這類「分頁時間減伺服器時間」的算法就會差掉。
  不用再自己寫 `for (const e of [...]) await e.tick(ms)`。後來才開的分頁，時間從課堂現在的時間開始。
- **`classroom()` 的 `state.pages` 和 `page`／`pageState` 是合併的。** `page: "a", pageState: { open: true }, state: { pages: { b: {…} } }` 兩頁都在；
  兩邊都寫了同一頁時，那一頁整個用 `state.pages` 的（不會逐欄合併，`pageState` 那份被丟掉），所以同一頁的狀態只寫在一邊。
- **學生打字時畫面不重畫**（網站本來就這樣）；要看重畫後的畫面先 `await env.blur()`。
- **`click()` 只能點畫面上有、而且沒被 disabled 的按鈕**，否則丟錯。要確認按鈕不能按，用 `env.$(選擇器).disabled`。
- **沒設定回應的 `rpc` 會丟「未預期的 RPC」**。用 `classroom()` 時常見的都接好了；要模擬失敗用 `env.rpc.once("lesson_save", { ok: false, error: "CLOSED" })` 或 `NETWORK`。
- **`console.error` 會讓測試失敗**：網站只在接住不該發生的例外時才印。
- **亂數**：工具會洗牌，要固定順序傳 `random: 0.5`（`openStudent({ room, seat, random: 0.5 })`）。
- **`classroom()` 的回應欄位照正式的來**：學生輪詢拿不到課堂 `id`、作答也沒有 `owner`、`hidden`、`updated_ms`；老師的作答沒有 `by`。
  學生頁靠狀態裡的 `draftId` 認課堂（沒有就不在平板留草稿），測試沒寫時會自動補；要測沒有的舊課堂寫 `state: { draftId: undefined }`。
- `classroom()` 是簡化的伺服器：不檢查「已收件」「不是代表」這類權限，要測被拒絕的情況請自己用 `rpc.once` 回錯誤。
- **行內 `<script>` 不會執行**，也沒有 `window.stop`、`navigator.locks`、`indexedDB`。要測的話自己用 `before(env)` 放替身，
  寫法看 `tests/try-core.test.cjs` 的 `fakeLocks()`、`fakeIndexedDB()` 和 `tests/try-pages.test.cjs` 的 `openBroken()`。
- **備課試上與示範模式的假資料庫每次等 60 毫秒**，直接 `await env.click()` 會永遠等不到。要先點、讓時間走、再等：
  `const job = env.click(目標); await room.tick(700); await job;`（`tests/try-core.test.cjs` 的 `press()`）。停住的分頁永遠不會回應，那時不要等 `job`。
- **試上頁的 `env.rpc` 記的是「真的連到正式資料庫」的呼叫**，走假資料庫的不會出現在裡面。`storage` 事件不會自動傳到別的分頁，
  要用 `env.fire(env.window, "storage", { key, newValue })`。
- 簡易 DOM 沒有版面、不會套 CSS；遇到不支援的選擇器會直接說。真的要看畫面請用 `tools/ui-check-run.cjs`。

## 真的開瀏覽器的檢查

不在 `node --test` 裡。先 `npm ci`，用電腦上的 Chrome：

```bash
npm run browser      # 流程：離線、作答與斷線、Karel 挑戰題
npm run ui-check     # 全課程畫面檢查，對照 tools/ui-check-known.json，只有新出現的問題算失敗
```

新的瀏覽器工具請用 `tools/helpers/playwright.cjs` 的 `launch()` 開瀏覽器，不要自己 `require` Playwright。GitHub 上跑什麼寫在 `.github/workflows/browser-check.yml`。

## 主檔拆成好幾支之後

老師頁是 `teacher-screen`（投影）、`teacher-tabs`（分組、登入、資料分頁）、`teacher-class`（上課分頁與底部固定列）、`teacher-actions`（按鈕動作表），
最後才是主檔 `teacher.js`；學生頁是 `student-views`（各題型畫面）和主檔 `student.js`。

- 用上面的共用環境開頁面，不必管有幾支檔。自己組環境時用 `pageParts("teacher")`（檔案路徑）或 `partNames("teacher")`（只有檔名），
  要查原始碼文字用 `partsSource("teacher")`；都是從網頁的 `<script>` 讀出來的，不要手寫檔名清單。
- **加一顆按鈕**：畫面寫 `data-act="名稱"`，動作寫進 `T_ACTIONS`（老師），或 `S_ENTRY`／`S_PAGE`／`S_ANSWER`（學生）。
  沒有人處理、名稱重複、直接寫在監聽裡，`tests/click-actions.test.cjs` 都會擋。
- **再拆一支檔**：檔名用 `js/teacher-*.js` 或 `js/student-*.js`，四張課堂網頁裡排在主檔前面，載入當下只宣告。`tests/split-files.test.cjs` 會檢查。
- `tests/html-snapshot.test.cjs` 比對每一頁的 HTML 是不是一字不差。畫面是故意改的才更新雜湊，做法在那支檔的開頭。

## 新測試怎麼寫

1. 載入真正的原始碼來跑（用上面的環境），不要把程式邏輯抄一份到測試裡。
2. 測試名稱和註解用繁體中文，寫「在什麼情況下，應該怎樣」。
3. 每個測試都要是「程式改壞就會失敗」的：先想這個測試會抓到哪一種改壞，再寫斷言。
4. 斷言寫在使用者看得到的結果上：畫面文字、按鈕能不能按、送出的參數；少碰內部變數。
5. 不要引用 `db/`、`backend/`、`tests/lesson-*.sql` 的內容（這個 repo 是公開的，見 `AGENTS.md`）。

示範：`tests/helpers-env.test.cjs`（環境本身與一個工具頁的完整流程）、
`tests/student-quick-wins.test.cjs`（學生頁、一筆一筆排回應）、`tests/teacher-console.test.cjs`（控制台、所有課程每一頁）。
