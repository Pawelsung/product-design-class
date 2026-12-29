/* Karel Lab 第 2 節（課程 8102）修補坑洞。順序照 SC001 第 1 講後半與填空講義：
   看地圖和補一個坑的走法 → 先算要寫幾行 → 拆解成小函式、寫清楚前後狀態 → 實作 PotholeFilling → 用 for 讓 main() 變短。
   文字自己重寫；函式的內容留給學生寫，這裡只給名稱和前後狀態。實作頁的代號維持 kl2-1，另有兩個挑戰題（challenges: 2）。 */
Object.assign(LESSONS, {
  8102: {
    period: 2, title: "第 2 節｜修補坑洞", chip: "Karel · 函式分解", book: "SC001・Python 程式設計",
    usesAI: false, slots: [],
    agenda: ["看地圖，算算要寫幾行", "拆解，寫清楚開始和結束", "實作：修補坑洞", "用 for 讓 main() 變短"],
    pages: [
      { id: "kl2-0", type: "login", time: "上課前", title: "修補坑洞", sub: "SC001・Python 程式設計" },

      { id: "kl2-map", type: "rslides", time: "0–3 分", title: "路上有三個坑", cards: [
        { h: "今天的地圖：修補坑洞", art: 8102,
          sub: "路面在第 2 列，三個坑在第 2、4、6 欄。補完要停在 (7, 2)，面向東。" },
        { h: "補一個坑，要走這幾步", table: { cols: ["順序", "做什麼"], rows: [
          ["1、2、3", "前進到坑的上方，右轉（左轉三次），下到坑裡"],
          ["4", "放一個 Beeper"],
          ["5～8", "向後轉（左轉兩次），走回路面，右轉，再前進一格"]] },
          map: { maps: [{ t: "開始", w: 3, h: 2, cell: 32, k: [1, 2, "E"], solid: [[1, 1], [3, 1]] }, { t: "結束", w: 3, h: 2, cell: 32, k: [3, 2, "E"], b: [[2, 1]], solid: [[1, 1], [3, 1]] }] },
          note: "請一位學生當 Karel，照八個步驟在走道上走一次。先不要說一共幾行。" }
      ] },

      { id: "kl2-guess", type: "rquiz", time: "3–8 分", title: "先算算看", sub: "每個人自己選。老師公布後一起算一次。",
        items: [
          { q: "補一個坑：前進、右轉、前進（下到坑裡）、放一個 Beeper、向後轉、前進（回到路面）、右轉、前進。右轉要左轉三次，向後轉要左轉兩次。一個指令寫一行，一共幾行？",
            map: { w: 3, h: 2, cell: 30, k: [1, 2, "E"], g: [3, 2, "E"], solid: [[1, 1], [3, 1]] },
            options: ["5 行", "9 行", "13 行", "21 行"], ans: 2,
            why: "前進 1、右轉 3、下去 1、放 1、向後轉 2、上來 1、右轉 3、前進 1，一共 13 行。" },
          { q: "路上有三個坑，每個坑都用第 1 題的走法補，全部寫在 main() 裡。行數是第 1 題的幾倍？",
            map: { w: 7, h: 2, k: [1, 2, "E"], solid: [[1, 1], [3, 1], [5, 1], [7, 1]], cell: 34, dir: false },
            options: ["一樣多", "2 倍", "3 倍", "比第 1 題少"], ans: 2,
            why: "同樣的 13 行要抄三次，一共 39 行，很容易抄錯。同樣的事要做很多次，就該寫成函式。" }
        ] },

      { id: "kl2-split", type: "rslides", time: "8–14 分", title: "把大問題拆小", cards: [
        { h: "39 行太長了", big: "把大問題拆成小問題，一次只解決一個。", sub: "這個做法叫「拆解」（decomposition）。" },
        { h: "補一個坑，拆成三段", art: "kw-pothole", reveal: true, lines: [
          "下坑：從坑的左上方走到坑裡",
          "放一個 Beeper",
          "回到路面：從坑裡走到坑的右上方，面向東"] },
        { h: "每個函式都寫清楚開始和結束", code: "def go_in():\n    \"\"\"\n    開始：Karel 在坑的左上方，面向東\n    結束：Karel 在坑裡，面向南\n    \"\"\"",
          sub: "開始的狀態叫前置條件，結束的狀態叫後置條件。",
          note: "函式裡面的指令留給學生寫，這裡只示範怎麼寫說明。" },
        { h: "三段接得起來嗎？", art: "kw-pothole", table: { cols: ["函式", "開始", "結束"], rows: [
          ["go_in()", "坑的左上方，面向東", "坑裡，面向南"],
          ["put_beeper()", "坑裡", "坑裡，多一個 Beeper"],
          ["go_out()", "坑裡，面向南", "坑的右上方，面向東"]] },
          sub: "上一段的結束，要等於下一段的開始。" }
      ] },

      { id: "kl2-check", type: "rquiz", time: "14–18 分", title: "接得上嗎？", sub: "每個人自己選。老師公布後討論。",
        items: [
          { q: "go_out() 結束時，Karel 在第一個坑的右上方、面向東。這個位置對第二個坑來說是？",
            map: { w: 7, h: 2, k: [3, 2, "E"], b: [[2, 1]], solid: [[1, 1], [3, 1], [5, 1], [7, 1]], cell: 34 },
            options: ["第二個坑的左上方", "第二個坑的正上方", "第二個坑裡", "第二個坑的右上方"], ans: 0,
            why: "坑和坑之間剛好隔一格，所以可以直接再做一次 go_in()。" },
          { q: "go_in() 是照「開始時面向東」寫的，第一步就是往前走。如果 go_out() 最後忘了轉回面向東，像圖上這樣，下一次 go_in() 會怎樣？",
            map: { w: 7, h: 2, k: [3, 2, "N"], b: [[2, 1]], solid: [[1, 1], [3, 1], [5, 1], [7, 1]], cell: 34 },
            options: ["照常補好下一個坑", "Karel 走錯方向或撞牆", "程式完全不能執行", "同一個坑會放兩個 Beeper"], ans: 1,
            why: "go_in() 是照「開始時面向東」寫的。前置條件不成立，後面就全錯。" }
        ] },

      { id: "kl2-1", type: "karel", time: "18–36 分", title: "修補坑洞", sub: "補好第 2、4、6 格的坑，回到 (7, 2) 朝東。",
        question: "把修一個坑寫成函式。它開始與結束時應該朝哪裡？", task: 1, art: 8102,
        // 做完基本題的人，在 Lab 裡還有兩個挑戰題（題目寫在 karel/course.js）；不算成績，控制台看得到誰過了
        challenges: 2 },

      { id: "kl2-loop", type: "rslides", time: "36–41 分", title: "讓 main() 變短", cards: [
        { h: "主程式先寫成這樣", code: "def main():\n    go_in()\n    put_beeper()\n    go_out()\n    go_in()\n    put_beeper()\n    go_out()\n    go_in()\n    put_beeper()\n    go_out()",
          sub: "同樣的三行出現了三次。" },
        { h: "用 for 收起來", code: "def main():\n    for i in range(3):\n        go_in()\n        put_beeper()\n        go_out()",
          sub: "range(3) 做 3 次。要重複的三行再往右縮一層。" },
        { h: "函式裡也可以有迴圈", code: "def put_99():\n    for i in range(99):\n        put_beeper()",
          sub: "把 put_beeper() 換成 put_99()，每個坑就放 99 個。今天的任務每個坑只要 1 個。",
          note: "還有時間的話，請學生把自己的 main() 改成 for 的寫法再執行一次。" }
      ] },

      { id: "kl2-exit", type: "rform", time: "41–45 分", title: "今天的出場券", sub: "自己寫，只有老師看得到。", private: true, mycode: "kl2-1",
        screenText: "寫完送出，就可以收拾了。",
        fields: [
          { key: "a", kind: "long", label: "寫出你其中一個函式的名字，還有它的開始狀態和結束狀態。", hint: "格式像這樣：turn_around()。開始：面向東；結束：站在同一格，面向西。狀態要說 Karel 在哪裡、面向哪裡。", rows: 3, max: 300 },
          { key: "b", kind: "long", label: "今天哪裡最卡？", hint: "例如：轉彎的方向、函式怎麼拆、開始和結束接不起來、for。沒有卡住就寫你最有把握的一個。", rows: 2, max: 200 }
        ] }
    ]
  }
});
