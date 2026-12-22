/* Karel Lab 第 2 節（課程 8102）修補坑洞。順序照 SC001 第 1 講後半與填空講義：
   先算要寫幾行 → 拆解成小函式、寫清楚前後狀態 → 實作 PotholeFilling → 用 for 讓 main() 變短。
   文字自己重寫；函式的內容留給學生寫，這裡只給名稱和前後狀態。實作頁的代號維持 kl2-1，另有兩個挑戰題（challenges: 2）。 */
Object.assign(LESSONS, {
  8102: {
    period: 2, title: "第 2 節｜修補坑洞", chip: "Karel · 函式分解", book: "SC001・Python 程式設計",
    usesAI: false, slots: [],
    agenda: ["預測：補三個坑要寫幾行", "拆解，寫清楚開始和結束", "實作：修補坑洞", "用 for 讓 main() 變短"],
    pages: [
      { id: "kl2-0", type: "login", time: "上課前", title: "修補坑洞", sub: "SC001・Python 程式設計" },

      { id: "kl2-guess", type: "rquiz", time: "0–6 分", title: "先算算看", sub: "每個人自己選。老師公布後一起算一次。",
        lead: "補一個坑的走法：前進到坑的上方 → 右轉 → 下去 → 放一個 Beeper → 向後轉 → 上來 → 右轉 → 再前進一格。Karel 只會左轉。",
        items: [
          { q: "照上面的走法，只用四個基本指令，補一個坑要寫幾行？", options: ["5 行", "9 行", "13 行", "21 行"], ans: 2,
            why: "前進 1、右轉 3、下去 1、放 1、向後轉 2、上來 1、右轉 3、前進 1，一共 13 行。" },
          { q: "三個坑都這樣補，全部寫在 main() 裡要幾行？", options: ["13 行", "26 行", "39 行", "3 行"], ans: 2,
            why: "同樣的 13 行要抄三次，很容易抄錯。同樣的事要做很多次，就該寫成函式。" }
        ] },

      { id: "kl2-split", type: "rslides", time: "6–14 分", title: "把大問題拆小", cards: [
        { h: "今天的地圖：修補坑洞", art: 8102,
          sub: "路面在第 2 列，三個坑在第 2、4、6 欄。補完要停在 (7, 2)，面向東。" },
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
            options: ["第二個坑的左上方", "第二個坑的正上方", "第二個坑裡", "離第二個坑還有兩格"], ans: 0,
            why: "坑和坑之間剛好隔一格，所以可以直接再做一次 go_in()。" },
          { q: "如果 go_out() 最後忘了轉回面向東，下一次 go_in() 會怎樣？",
            options: ["照常補好下一個坑", "Karel 走錯方向或撞牆", "程式完全不能執行", "同一個坑會放兩個 Beeper"], ans: 1,
            why: "go_in() 是照「開始時面向東」寫的。前置條件不成立，後面就全錯。" }
        ] },

      { id: "kl2-1", type: "karel", time: "18–36 分", title: "修補坑洞", sub: "補好第 2、4、6 格的坑，回到 (7, 2) 朝東。",
        question: "把修一個坑寫成函式。它開始與結束時應該朝哪裡？", task: 1,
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

      { id: "kl2-exit", type: "rform", time: "41–45 分", title: "今天的出場券", sub: "自己寫，只有老師看得到。", private: true,
        screenText: "寫完送出，就可以收拾了。",
        fields: [
          { key: "a", kind: "long", label: "寫出你其中一個函式的名字，還有它的開始狀態和結束狀態。", rows: 3, max: 300 },
          { key: "b", kind: "long", label: "今天哪裡最卡？", rows: 2, max: 200 }
        ] },

      // 課後任務：老師翻到這一頁，每台平板顯示自己的回家連結（QR code）和任務碼；題目在 karel/course.js 的 homework
      { id: "kl2-hw", type: "karel", homework: true, time: "下課後", title: "課後任務：坑不一樣遠", sub: "回家寫、回家交，截止前都可以再改再交。",
        question: "兩個坑在第 2 格和第 5 格，各補一個 Beeper，最後停在 (6, 2) 朝東。", task: 1 }
    ]
  }
});
