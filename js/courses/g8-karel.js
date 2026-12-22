/* 八年級 Karel Lab 這門課的目錄。
   八節的頁面各自寫在 g8-karel-l1.js 到 g8-karel-l8.js（進課堂才下載），這裡只登記課程和節次，不重複定義頁面。 */
(() => {
  const course = {id:"g8-karel", grade:8, publisher:"自編", title:"資訊科技｜Karel Lab", unit:"SC001・Python 程式設計", bilingual:false, lessons:[]};
  for (let n = 8101; n <= 8108; n++) course.lessons.push(n);
  COURSES.push(course);
})();
