/* 課程目錄：開課時依年級、雙語篩選課程，再選第幾節。
   - 每門課一筆；lessons 是 content.js（或之後各課程檔）裡 LESSONS 的編號。
   - 版本（publisher）目前都放翰林；雙語課加 bilingual: true。
   - 課程名稱可以在開課畫面改：改過的名稱存在資料庫（lesson_course_names），覆蓋這裡的 title；按「還原」回到這裡的名稱。
   新增一門課：在 COURSES 加一筆，課程內容放 js/courses/ 下的檔案，在兩個入口載入課程目錄，教材與工具變更後執行 node tools/build-course-index.cjs。 */

const SITE_NAME = "科技課互動教室";
const SITE_NAME_EN = "Tech Class Live";
const GRADE_ZH = { 7: "七年級", 8: "八年級", 9: "九年級" };

const COURSES = [
  { id: "g9-design", publisher: "翰林", grade: 9, title: "產品設計的流程", unit: "九上 第二章", bilingual: false, lessons: [1, 2, 11, 12] }
];

const COURSE_NAMES = {}; // 課程 id → 老師改過的名稱（從資料庫讀）
function setCourseNames(map) {
  Object.keys(COURSE_NAMES).forEach(k => delete COURSE_NAMES[k]);
  if (map && typeof map === "object") Object.entries(map).forEach(([k, v]) => { if (typeof v === "string" && v.trim()) COURSE_NAMES[k] = v.trim(); });
}
function courseById(id) { return COURSES.find(c => c.id === id) || null; }
function courseOfLesson(n) { return COURSES.find(c => c.lessons.includes(+n)) || null; }
function courseTitle(c) { return c ? (COURSE_NAMES[c.id] || c.title) : ""; }
/* 同一門課、同一個版本的下一節（舊版接舊版、新版接新版）；沒有就回 null */
function nextLessonOf(n) {
  const c = courseOfLesson(n); if (!c) return null;
  const next = c.lessons.slice(c.lessons.indexOf(+n) + 1).find(m => lessonV2(m) === lessonV2(n));
  return next === undefined ? null : next;
}
/* 課堂清單、控制台標頭用：課程名稱＋第幾節 */
function lessonFull(n) { const c = courseOfLesson(n); return (c ? courseTitle(c) + "｜" : "") + lessonName(n); }
/* 篩選：grade 空字串＝全部年級；bilingual 為 true 時只列雙語課 */
function coursesFor(filter) {
  const f = filter || {};
  return COURSES.filter(c => (!f.grade || c.grade === +f.grade) && (!f.bilingual || c.bilingual));
}

/* 圖片的寬高（網址 → [寬, 高]）。各節教材檔最前面用 registerImgSizes 登記，由 node tools/build-img-sizes.cjs 產生。
   imgSize(網址) 回傳要寫進 <img> 的 width／height；瀏覽器在圖載進來之前就先留好位置，下面的內容不會被擠開。
   用的地方 CSS 要有 height: auto（或自己指定高度），不然會照這裡的高度畫、圖被拉長。沒登記的圖回傳空字串。
   放在這個檔是因為教材檔一載入就會用到，而這個檔在所有教材檔之前載入。 */
const IMG_SIZES = {};
function registerImgSizes(map) { Object.assign(IMG_SIZES, map); }
function imgSize(src) { const d = IMG_SIZES[src]; return d ? ` width="${d[0]}" height="${d[1]}"` : ""; }
