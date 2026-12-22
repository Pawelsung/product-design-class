/* 每一節一個可獨立派送的任務。task 對應 Karel Lab 原有的題序。
   第 1–4 節另有講解、預測、小測和出場券，寫在 g8-karel-l1.js 到 g8-karel-l4.js（進課堂才下載），這裡不重複定義。
   第 5–8 節還沒補課，維持登入加實作兩頁。 */
(() => {
  const lessons = [
    ["登上階梯", "基本指令", "撿起 Beeper，送到階梯上的 (4, 2)，停在 (5, 2) 朝東。", "Karel 只能左轉，你能讓它朝右嗎？"],
    ["修補坑洞", "函式分解", "補好第 2、4、6 格的坑，回到 (7, 2) 朝東。", "把修一個坑寫成函式。它開始與結束時應該朝哪裡？"],
    ["沿路補點", "條件與迴圈", "通過三種路況，讓每格剛好有一個點。", "前面是牆時，腳下的格子檢查過了嗎？"],
    ["跨欄挑戰", "感測與迴圈", "跨過所有障礙，抵達 (12, 1) 朝東。", "怎麼知道現在的高度夠跨過牆？"],
    ["取回報紙", "作業一・第 1 題", "分別用函式完成去程和回程，將報紙帶回 (3, 4) 朝東。", "你會怎麼為去程和回程命名？"],
    ["修復石柱", "作業一・第 2 題", "補齊每根石柱，最後回到底列最右端朝東。", "如何判斷最後一根柱子已修好？"],
    ["棋盤鋪點", "作業一・第 3 題", "從左下角起交錯鋪點，測試不同寬高的棋盤。", "只剩一欄時，你的換列方法還有效嗎？"],
    ["尋找中點", "作業一・第 4 題", "不用變數，只在底列中央留下一點並停在該處。", "在兩端留下記號，如何看出兩個記號相遇了？"]
  ];
  const course = {id:"g8-karel", grade:8, publisher:"自編", title:"資訊科技｜Karel Lab", unit:"SC001・Python 程式設計", bilingual:false, lessons:[]};
  lessons.forEach(([title, chip, sub, question], task) => {
    const n = 8101 + task, period = task + 1, id = "kl" + period;
    course.lessons.push(n);
    if (task < 4) return;
    LESSONS[n] = {period, title:"第 "+period+" 節｜"+title, chip:"Karel · "+chip, book:course.unit,
      usesAI:false, slots:[], agenda:["讀圖預測",title,"測試與討論"],
      pages:[
        {id:id+"-0",type:"login",time:"上課前",title,sub:course.unit},
        {id:id+"-1",type:"karel",time:"實作",title,sub,question,task}
      ]};
  });
  COURSES.push(course);
})();
