# 給所有在這個專案工作的 AI 與協作者（Claude、GPT／Codex…）

## 基本設計不能自己改（2026-12-16 老師規定）

> 「基本設計絕對不能動，動到一定要我同意。」

**動到下面任何一項之前，先問老師，給他看畫面，他明確同意才改。** 就算任務是「改版」「重新設計」「順手整理」也一樣；沒有同意就維持原樣。

| 項目 | 目前定案 | 在哪裡 |
|---|---|---|
| 字體 | 學生頁、老師控制台、投影都用**宙黑體**（`ZevHeiTC-N Web`，Zev Hei TC）；載不到才退回思源黑體。控制台的大字提詞用思源宋體，課程封面標題用霞鶩文楷 | `css/*.css` 的 `--font`、`--nb-serif`、`--hand` |
| 學生頁風格 | 暖白紙張、深綠墨水，和投影、控制台同一套：頂列是紙色加一條深綠橫線，題名下刷一筆淡黃，選到的選項是淡綠底加深綠框並寫「已選」（2026-12-18 老師同意） | `css/student-notebook.css`（只在 `index.html` 的 `html.st-paper` 底下生效） |
| 投影風格 | 暖白無紋講義、深綠標題線、淡黃重點，投票顯示進度，收票後等老師公布 | `css/projection.css`、`js/teacher-screen.js` |
| 投影的「學生畫面」 | 封面在日期旁、其他頁在頁尾中間有一顆「學生畫面」，按下去跳出目前這一頁的空白學生頁：可以點、可以打字示範，不存檔、不帶任何人的作答，老師換頁會跟著換；還沒按開始也顯示成可以作答的樣子（2026-12-29 老師同意） | `js/student-view.js`、`js/student-preview.js`、`css/projection.css` 的 `.sc-stview`、`.stview` |
| 控制台的「看他的畫面」 | 「登入」分頁點座號的選單最上面，顯示那位學生的頁面、已存的作答和平板有沒有連線；只能看、不能改，投影上不提供（2026-12-29 老師同意） | `js/teacher-tabs.js` 的 `seatSheet()`、`js/student-view.js` 的 `watch()`、`js/student-preview.js` |
| 控制台風格 | 暖白紙張、深綠墨水的筆記本 | `css/teacher-notebook*.css` |
| 控制台分頁 | 最上面固定四個：上課、分組、登入、資料；往下捲也一直看得到 | `js/teacher.js` 的 `tabs()`、`css/teacher-notebook*.css` 的 `.t-tabs` |
| 上課按鈕 | 上課時一直按的都在底部固定列（最上面一條是老師提詞的「下一句」），不收進選單或頁面中間。投影有分頁時多一排「往前翻／暫停翻頁／往後翻」（2026-12-22 老師同意） | `js/teacher-class.js` 的 `cueButton()`、`dockRow()`、各工具的 `dock()` |
| 畫板與作品牆 | 底部固定列的狀態那一行（倒數、點將旁邊）有一顆「畫板」，任何一頁都能臨時開；收件中「上課」分頁顯示作品牆，公布、撤下、匿名在底部固定列；結束後回到原本那一頁。「資料」分頁最下面是 Google 雲端硬碟連結區（2026-12-18 老師同意） | `js/teacher.js` 的 `adhocP()`、`js/sketch-wall.js`、`css/sketch-wall.css` |
| 接著上下一節 | 走到這一節最後一頁、主按鈕變成「看課後資料」時，底部固定列在主按鈕上面多一顆白底的「接著上第 N 節」，按下去先跳確認畫面；這門課沒有下一節就不出現（2026-12-22 老師同意） | `js/teacher-class.js` 的 `nextPeriodRow()`、`nextPeriodSheet()`，規劃在 `docs/next-period-plan.md` |
| Karel 題目的圖 | 題目、講解卡、出場券附黑板底的格子圖：白線是牆、黃色菱形是 Beeper、虛線的 Karel 是要到的樣子（或開始的樣子）；圖只畫題目給的條件，不畫答案（2026-12-29 老師同意） | `js/art.js` 的 `karelMap()`、`js/tools/research.js` 的 `askHTML()` |
| 投影的題目放不下時 | 小測頁單獨一題就比畫面高時才換排法，其他頁不動：先不用兩題並列；有程式的把圖和程式並排（圖最小七成）；再不行就上下排、把圖縮到剛好（最小六成）。字的大小不變。現在只有 Karel 第 2、3、4 節各一題會用到（2026-12-31 老師同意） | `js/tools/research.js` 的 `fitScreen()`、`fitBar()` 和 `.rs-bar.side` |
| 投影的「等老師開課」 | 教室電腦打開不帶課堂編號的投影網址時顯示：今天只有一堂還沒結束就自己進去，兩堂以上列在右邊讓老師點，不自己選；樣子和封面頁同一套（2027-01-01 老師同意） | `js/teacher.js` 的 `waitForClass()`、`waitView()`，`css/projection.css` 的 `.cv-agenda .btn` |
| 控制台的「各頁作答一覽」 | 「資料」分頁裡，平常收起來；打開後列出這一節每一頁幾人交了，再點一頁看誰交了、寫了什麼。只是看，學生和投影不會換頁（2027-01-01 老師同意） | `js/teacher-tabs.js` 的 `overviewBox()`、`overviewPage()` |
| 班級卡的「上次：第 N 節」 | 「我的班級」每一班的人數下面多一行，寫上次上到哪門課的第幾節；還沒上過的班不顯示（2027-01-01 老師同意） | `js/class-manager.js` 的 `lastOf()`、`lastLine()` |
| Karel Lab 的模擬世界 | 程式沒成功（撞牆、出錯、沒達成目標）時 Karel 反白、眼睛變 ×，撞到的牆變紅；腳下的 Beeper 畫在格子右下角；大地圖的座標字放大；左上角寫「第幾節」（2026-12-29 老師同意）；地圖右上角有一顆「看完成的樣子」，按下去畫出這一題完成時的地圖，再按回到現在的地圖；通過以後停在完成的樣子（2026-12-30 老師同意） | `karel/app.js` 的 `draw()`、`crash()`、`choose()`、`aim()`，目標在 `karel/course.js` 的 `goalOf()` |
| Karel 互動講義 | 八節同一個架構：觀念、常見的錯、動手試、自測、題目說明（開始和結束的圖、規定、一步一步試、交之前檢查）、回顧；不放任何一題的解答（2026-12-30 老師同意） | `karel/notes.js`、`karel/notes.css` |
| Karel 作業（學生的作業頁） | 回家掃 QR Code 或輸入任務碼打開，四題一張清單：還沒開放、還沒寫、寫了還沒交、通過，各題自己的截止時間；點進去分「題目說明」和「寫程式」兩頁，和課堂寫的是同一份程式（2026-12-30 老師同意） | `hw.html`、`js/hw.js`、`css/homework.css` |
| Karel 作業（平板上的作業卡） | 登入頁和實作頁有「Karel 作業一・N 號」：開放幾題、還有幾題沒通過、最近的截止時間；按了才顯示自己的 QR Code 和任務碼。老師一題都還沒開放時不出現（2026-12-30 老師同意） | `js/tools/karel.js` 的 `homework()`、`js/student.js` 的 `loginTool()` |
| Karel 作業（老師） | 從 Karel 課的控制台進去：第 1–8 節任何一堂的「資料」分頁最上面有「Karel 作業一」，另開分頁；「我的班級」不放按鈕，沒上 Karel 的班看不到。一題一個開關、各自截止，列出誰通過、誰還沒，可以看程式、印作業卡（一張 A4 十張），下課後也能進去（2026-12-30 老師同意） | `js/work-desk.js` 的 `entry()`、`js/teacher-tabs.js` 的 `dataTab()`、`css/teacher-notebook-pages.css` 的 `.wd-*` |
| Karel Lab 的作業題 | 第 5–8 節標「作業一第 N 題」，題目下面有會自己打勾的小步驟；第 5–7 節各一個挑戰題、第 8 節四個，基本題通過才打開；手機上的按鈕至少 44px 高（2026-12-30 老師同意） | `karel/course.js` 的 `steps`、`extra`，`karel/app.js`、`karel/class.css` |
| 學生頁的提示文字 | 還沒指定代表時寫「代表」，有代表時寫「3 號」；排序、判斷表、星等這類畫面先擺好空格的題目，學生還沒動之前不寫「草稿（已自動儲存）」；Q 牆把「送出的提問」和「寫了但沒送出的提問」分開列，沒送出的註明不會出現在 Q 牆上（2027-01-02 老師同意） | `js/student.js` 的 `repName()`、`memberNote()`、`statusHTML()`，`js/student-views.js` 的 `qwallView()` |
| 座號顏色 | 綠＝已登入、灰＝待登入、虛線透明＝缺席 | `css/teacher-notebook.css` 的 `.att` |

- **不能少功能**：重新排版可以討論，但原有功能一個都不能不見。
- 新的樣式檔不要另外寫死字體，會蓋掉全站設定（12/16 的控制台改版就是這樣把宙黑體蓋掉的）。`tests/design-rules.test.cjs` 會檢查。
- 老師同意更動後，同一次修改要更新這張表。

## 不能上傳的檔案（2026-12-18 老師規定）

這個 repo 是**公開的**。下面這些檔案只放在老師電腦的專案資料夾，**不能 commit、不能 push、不能貼到 PR、issue 或任何公開的地方**：

| 檔案 | 內容 |
|---|---|
| `db/schema.sql`、`db/functions.sql`、`db/grants.sql`、`db/restore.sql`、`db/README.md` | 整個課堂資料庫的結構與權限檢查 |
| `db/sketch*.sql` | 手寫畫板的資料表與權限檢查 |
| `db/homework.sql` | 課後任務（回家繳交）的資料表與權限檢查 |
| `db/makeup*.sql` | 補課與課後回看的資料庫函式與權限檢查 |
| `backend/` | 後端小程式（把作品存進 Google Drive）與它的測試 |
| `tests/lesson-*.sql` | 資料庫測試 |

- 這些已經寫進 `.gitignore`。**不要用 `git add -A`、`git add .`、`git add -f`**，要加檔案就一個一個指名。
- 密碼、金鑰、Google 憑證、Supabase 的 service_role 一律不進任何檔案，只放在 Supabase 後台。
- 要改公開範圍（例如想把某個檔案放上 GitHub），先問老師。
