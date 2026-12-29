/* Karel Lab 第 1 節（課程 8101）登上階梯。順序照 SC001 第 1 講與填空講義：
   Karel 的世界（含東西南北）→ 四個指令 → 預測（先教過指令才問）→ main() 與縮排 → 實作 StepUp → 自己定義 turn_right() 與 for。
   文字和圖都是自己重寫的；講解頁用 rslides、預測和檢查用 rquiz、出場券用 rform（js/tools/research.js）。
   實作頁的代號維持 kl1-1，已經繳交的程式不會不見。實作頁另有兩個挑戰題（challenges: 2），通過基本題才會打開。 */
Object.assign(LESSONS, {
  8101: {
    period: 1, title: "第 1 節｜登上階梯", chip: "Karel · 基本指令", book: "SC001・Python 程式設計",
    usesAI: false, slots: [],
    agenda: ["Karel 的世界和四個指令", "先預測再執行，main() 與縮排", "實作：登上階梯", "自己做一招：turn_right()"],
    pages: [
      { id: "kl1-0", type: "login", time: "上課前", title: "登上階梯", sub: "SC001・Python 程式設計" },

      { id: "kl1-world", type: "rslides", time: "0–5 分", title: "Karel 的世界", cards: [
        { h: "Karel 住在格子世界", art: "kw-world", reveal: true, lines: [
          "橫的一排叫「列」，直的一排叫「欄」",
          "位置寫成（欄, 列）：先往右數，再往上數；左下角是 (1, 1)",
          "方向和地圖一樣：上北、下南、左西、右東",
          "粗線是牆，Karel 穿不過去；菱形是 Beeper，可以撿、可以放"] },
        { h: "今天的地圖：登上階梯", art: 8101,
          sub: "實心菱形是 Beeper 現在的位置，虛線菱形是它該去的地方，虛線方塊是 Karel 最後要停的位置。",
          note: "請學生用手指在投影上比一次路線，先不要說指令。" },
        { h: "先說出開始和結束", table: { cols: ["", "開始", "結束"], rows: [
          ["Karel", "(1, 1)，面向東", "(5, 2)，面向東"],
          ["Beeper", "在 (2, 1)", "在 (4, 2)"]] },
          sub: "寫程式之前，先講清楚開始是什麼樣子、結束要變成什麼樣子。" }
      ] },

      { id: "kl1-moves", type: "rslides", time: "5–10 分", title: "Karel 只會四招", cards: [
        { h: "Karel 只會四招", art: "kw-moves", table: { cols: ["指令", "做什麼", "什麼時候會出錯"], rows: [
          ["move()", "向前走一格", "前面是牆"],
          ["turn_left()", "原地左轉 90 度", "不會出錯"],
          ["pick_beeper()", "撿起腳下的一個 Beeper", "腳下沒有 Beeper"],
          ["put_beeper()", "在腳下放一個 Beeper", "不會出錯，Beeper 用不完"]] } },
        { h: "指令要一字不差", reveal: true, lines: [
          "全部小寫，字和字之間用底線：turn_left",
          "後面一定要有一對括號：move()",
          "寫成 turnLeft() 或 Move()，Python 會說它不認識這個名字"],
          note: "可以在示範程式裡故意打錯一次，讓學生看錯誤訊息。" },
        { h: "沒有右轉怎麼辦？", big: "只用 turn_left()，怎麼讓 Karel 從面向東變成面向南？", sub: "先想，等一下實作會用到。",
          map: { maps: [{ t: "開始", w: 1, h: 1, num: false, cell: 64, k: [1, 1, "E"] }, { t: "要變成", w: 1, h: 1, num: false, cell: 64, g: [1, 1, "S"] }] } }
      ] },

      { id: "kl1-guess", type: "rquiz", time: "10–14 分", title: "先預測，再執行", sub: "每個人自己選。老師公布後再一起看 Karel 實際怎麼走。",
        items: [
          { q: "Karel 在 (1, 1)，面向東。執行這三行之後，它在哪一格、面向哪裡？",
            map: { w: 3, h: 3, k: [1, 1, "E"] }, code: "move()\nturn_left()\nmove()",
            options: ["(2, 2)，面向北", "(2, 2)，面向東", "(3, 1)，面向東", "(1, 2)，面向北"], ans: 0,
            why: "先向東走到 (2, 1)，左轉後面向北，再走一格到 (2, 2)。" },
          { q: "Karel 在 (2, 2)，面向東。連續左轉兩次，Karel 會怎樣？",
            map: { w: 3, h: 3, k: [2, 2, "E"] }, code: "turn_left()\nturn_left()",
            options: ["留在原地，面向相反的方向", "留在原地，方向和原來一樣", "往後退一格", "變成向右轉"], ans: 0,
            why: "每次左轉 90 度，兩次是 180 度。轉向不會改變位置。" }
        ] },

      { id: "kl1-code", type: "rslides", time: "14–19 分", title: "程式長什麼樣", cards: [
        { h: "一個最小的程式", code: "def main():\n    # 先向東，再向北\n    move()\n    turn_left()\n    move()",
          sub: "Karel Lab 會從 main() 開始，由上往下一行一行做。" },
        { h: "三個要看懂的地方", reveal: true, lines: [
          "def main(): 是定義一個叫 main 的函式，最後的冒號不能少",
          "冒號下面往右縮四格的每一行，都屬於 main",
          "# 後面是寫給人看的註解，Karel 不會執行"] },
        { h: "註解有兩種寫法", code: "# 單行註解：寫在這一行的後面\n\n\"\"\"\n多行註解：用三個引號包起來，\n常用來說明整個程式要做什麼。\n\"\"\"",
          sub: "好的註解是寫給三個月後的自己看的。" },
        { h: "縮排錯了會怎樣？", code: "def main():\n    move()\nturn_left()",
          sub: "第三行沒有往右縮，就不屬於 main()，程式不會照你想的順序做。",
          note: "在 Karel Lab 裡這樣寫，Karel 只會左轉，main() 不會被執行。" }
      ] },

      { id: "kl1-1", type: "karel", time: "19–34 分", title: "登上階梯", sub: "撿起 Beeper，送到階梯上的 (4, 2)，停在 (5, 2) 朝東。",
        question: "Karel 只能左轉，你能讓它朝右嗎？", task: 0, art: 8101,
        // 做完基本題的人，在 Lab 裡還有兩個挑戰題（題目寫在 karel/course.js）；不算成績，控制台看得到誰過了
        challenges: 2 },

      { id: "kl1-right", type: "rslides", time: "34–40 分", title: "自己做一招", cards: [
        { h: "你剛才怎麼右轉的？", art: "kw-right", big: "左轉三次。", sub: "同樣的三行，如果整個程式要寫很多次呢？" },
        { h: "把三行包成自己的指令", code: "def turn_right():\n    turn_left()\n    turn_left()\n    turn_left()\n\n\ndef main():\n    move()\n    turn_right()",
          sub: "用 def 定義一次，之後寫 turn_right() 就能用。兩個 def 之間空兩行。" },
        { h: "重複的事交給 for", code: "def turn_right():\n    for i in range(3):\n        turn_left()",
          sub: "range(3) 就是做 3 次。被重複的那一行要再往右縮一層。" },
        { h: "次數再多也是兩行", code: "for i in range(99):\n    put_beeper()",
          sub: "這樣就放了 99 個 Beeper。今天的任務只要放 1 個。",
          note: "還有時間的話，請學生回到 Karel Lab，把右轉改寫成 turn_right() 再執行一次。" }
      ] },

      { id: "kl1-check", type: "rquiz", time: "40–43 分", title: "檢查一下", sub: "自己答，送出就知道對錯。", instant: true,
        items: [
          { q: "要讓 Karel 轉向正後方，空格要填多少？",
            map: { maps: [{ t: "開始", w: 1, h: 1, num: false, cell: 56, k: [1, 1, "E"] }, { t: "要變成", w: 1, h: 1, num: false, cell: 56, g: [1, 1, "W"] }] }, code: "def turn_around():\n    for i in range(___):\n        turn_left()",
            options: ["1", "2", "3", "4"], ans: 1, why: "每次左轉 90 度，兩次剛好 180 度。" },
          { q: "哪一行會讓 Karel 左轉？", options: ["turnLeft()", "turn_left", "turn_left()", "Turn_Left()"], ans: 2,
            why: "turn_left 少了括號，Python 不會報錯，但 Karel 也不會動。另外兩個名字 Python 不認識。" },
          { q: "Karel 從 (1, 1)、面向東出發，最後在哪裡？", map: { w: 3, h: 2, k: [1, 1, "E"] }, code: "def main():\n    move()\n    # turn_left()\n    move()",
            options: ["(3, 1)，面向東", "(2, 2)，面向北", "(2, 1)，面向北"], ans: 0, why: "# 開頭的那一行是註解，不會執行。" }
        ] },

      { id: "kl1-exit", type: "rform", time: "43–45 分", title: "今天的出場券", sub: "自己寫，只有老師看得到。", private: true, mycode: "kl1-1",
        screenText: "寫完送出，就可以收拾了。",
        fields: [
          { key: "a", kind: "long", label: "今天哪一行程式或哪一個觀念最卡？", hint: "今天學了：四個指令、def main():、縮排、# 註解、用 def 做自己的指令、for。沒有卡住就寫你最有把握的一個。", rows: 2, max: 200 },
          { key: "b", kind: "long", label: "用自己的話說：縮排在 Python 裡是做什麼的？", hint: "看這段程式：move() 有往右縮，turn_left() 沒有。哪一行屬於 main()？",
            code: "def main():\n    move()\nturn_left()", rows: 2, max: 200 }
        ] }
    ]
  }
});
