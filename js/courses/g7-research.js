/* 課程：獨立研究（七上）實驗基本功・第 4–8 週。光榮國中資優班自編課程。
   全班用「紙飛機」共做一次完整的實驗研究。每週兩堂、每堂 45 分鐘，一堂一個課程編號：
   70WK → 第 W 週第 K 堂（例如 7041＝第 4 週第 1 堂）。每週內容在 g7-research-w4.js～w8.js。
   - 頁面工具在 js/tools/research.js（rslides、rquiz、rform、rdata、rchart、rshow），改題目只要改各週的檔案。
   - 每週第 1 堂的第一頁是「自學頁」：自己讀、自己答、馬上知道對錯，老師看全班答對率再講。
   - 學習單全部在平板上作答；控制台每一頁下方的「輸出 PDF」可以印各組的學習紀錄，學生也能印自己的。
   - 開課時選「帶入上一堂各組的作答」，上一堂（和更早）的小組作答會跟著過來（state.rs[組別][頁面代號]）。 */

const RESEARCH_COURSE = {
  id: "g7-research", publisher: "自編", grade: 7, title: "獨立研究（七上）", unit: "實驗基本功・第 4–8 週", bilingual: false,
  lessons: [7041, 7042, 7051, 7052, 7061, 7062, 7071, 7072, 7081, 7082]
};
COURSES.push(RESEARCH_COURSE);

const RS_BOOK = "光榮國中資優班・獨立研究";
/* 開課畫面「帶入」選單：每一堂都接前一堂 */
const rsFrom = n => ({ lesson: n, key: "rs", all: true, label: "帶入上一堂各組的作答（計畫、資料、圖都會跟著過來）" });

/* 全班共同的研究：四個可以選的自變項 */
const RS_IV = [
  ["機頭迴紋針數量", "0、1、2、3 個", "折線圖"],
  ["紙張種類", "影印紙、圖畫紙、報紙", "長條圖"],
  ["機翼寬度", "原寬、剪掉 1 公分、剪掉 2 公分", "折線圖"],
  ["摺法", "全班指定的兩種摺法", "長條圖"]
];
/* 每堂課最後一頁：自己寫的回饋（只有老師看得到），並可以印自己這堂課的學習單 */
const rsExit = (id, time, q1, q2) => ({
  id, type: "rform", time, title: "今天的回饋", sub: "自己寫，只有老師看得到。", private: true, pdf: true,
  screenText: "寫完送出，就可以收拾了。",
  fields: [
    { key: "a", kind: "long", label: q1, rows: 2, max: 200 },
    { key: "b", kind: "long", label: q2, rows: 2, max: 200 }
  ]
});
