/* Karel Lab 第 3 節（課程 8103）沿路補點。順序照 SC001 第 2 講前半與填空講義：
   for 和 while → 先預測走幾步、放幾個 → while 三種常見錯誤 → if、else 與 not → 小測 → 實作 BeeperRowAdv → 換圖測試與最後一格。
   文字和例子自己重寫。程式例子都換成別的地圖和目標；實作題「沒有才放」加上「最後一格」的整段寫法留給學生。
   實作頁的代號維持 kl3-1，已經繳交的程式不會不見。 */
Object.assign(LESSONS, {
  8103: {
    period: 3, title: "第 3 節｜沿路補點", chip: "Karel · 條件與迴圈", book: "SC001・Python 程式設計",
    usesAI: false, slots: [],
    agenda: ["預測：走幾步、放幾個", "while、if、else 與 not", "實作：沿路補點", "換圖測試，照顧最後一格"],
    pages: [
      { id: "kl3-0", type: "login", time: "上課前", title: "沿路補點", sub: "SC001・Python 程式設計" },

      { id: "kl3-loop", type: "rslides", time: "0–5 分", title: "不知道要走幾步", cards: [
        { h: "今天的地圖：沿路補點", art: 8103,
          sub: "一條 8 格的路，有些格子已經有 Beeper。結束時每一格都要剛好一個，已經有的不能再放。",
          note: "先問學生：哪幾格要放？哪幾格不能放？等一下會換三張圖測試。" },
        { h: "知道幾次，用 for", code: "for i in range(4):\n    move()",
          sub: "走 4 步。可是路如果換成 6 格、20 格呢？" },
        { h: "不知道幾次，用 while", code: "while front_is_clear():\n    move()",
          sub: "前面沒有牆，就再走一步。路多長都能走到底。",
          note: "想示範的話，到實作頁再按投影上的「開啟示範」，換到地圖 3（整條空路）跑這兩行。" },
        { h: "while 後面接一個問句", reveal: true, lines: [
          "front_is_clear() 是在問：前面沒有牆嗎？",
          "答案是「是」：做一次縮排裡的事，再回來問一次",
          "答案是「不是」：離開迴圈，接著做下面的程式",
          "on_beeper() 也是問句：腳下有 Beeper 嗎？"],
          sub: "這種問句叫做「條件」，答案只有「是」和「不是」。" }
      ] },

      { id: "kl3-guess", type: "rquiz", time: "5–9 分", title: "先預測，再執行", sub: "每個人自己選。老師公布後一起數一次。",
        items: [
          { q: "一條 6 格的空路，Karel 在第 1 格、面向東，第 6 格的東邊是牆。執行後 move() 一共做了幾次？",
            map: { w: 6, h: 1, k: [1, 1, "E"] }, code: "while front_is_clear():\n    move()",
            options: ["5 次", "6 次", "7 次", "停不下來"], ans: 0,
            why: "從第 1 格走到第 6 格只要 5 步。到了第 6 格，前面是牆，迴圈就結束。" },
          { q: "一樣是 6 格的空路，Karel 在第 1 格、面向東。只要前面沒有牆，就再做一輪；每一輪「先放一個 Beeper，再走一步」。停下來以後，路上有幾個 Beeper？",
            map: { w: 6, h: 1, k: [1, 1, "E"] },
            options: ["6 個", "5 個", "4 個", "1 個"], ans: 1,
            why: "迴圈只做 5 輪，所以只放了 5 個。Karel 停在第 6 格時迴圈已經結束，這一格沒有放到。" }
        ] },

      { id: "kl3-bugs", type: "rslides", time: "9–14 分", title: "while 常見的三種錯", cards: [
        { h: "錯一：問一次，卻走兩步", code: "while front_is_clear():\n    move()\n    move()",
          sub: "問一次只保證前面那一格能走。路如果是 6 格，走到第 5 格再走兩步就撞牆。",
          note: "請學生用手指在 6 格的路上走一次：1 → 3 → 5，接下來呢？" },
        { h: "錯二：停不下來", code: "while on_beeper():\n    turn_left()",
          sub: "如果腳下有 Beeper，它一直都在，問句永遠答「是」，Karel 轉個不停。迴圈裡要有一行會改變答案。",
          note: "Karel Lab 遇到停不下來的迴圈會自己停止，並提醒檢查停止條件。" },
        { h: "錯三：少做一次", art: "kw-fence", reveal: true, lines: [
          "6 格的路，從頭走到尾只走 5 步",
          "迴圈只轉 5 輪，每一輪做的事也只做了 5 次",
          "停下來的那一格，迴圈沒有照顧到",
          "迴圈結束以後，還有沒有事要補做？"],
          note: "先不講怎麼補，留到實作讓學生自己發現。" }
      ] },

      { id: "kl3-if", type: "rslides", time: "14–18 分", title: "只問一次：if", cards: [
        { h: "while 問很多次，if 只問一次", code: "if front_is_clear():\n    move()",
          sub: "前面沒有牆就走一步，有牆就什麼都不做。不管哪一種，都接著做下一行。" },
        { h: "二選一：if 和 else", code: "if front_is_clear():\n    move()\nelse:\n    turn_left()",
          sub: "能走就走，不能走就左轉，兩件事只會做其中一件。else 後面也要有冒號。" },
        { h: "把問句反過來：not", code: "if not front_is_clear():\n    turn_left()",
          sub: "not 把「是」變成「不是」。這兩行的意思是：前面是牆，就左轉。" },
        { h: "動手之前，先用中文說一遍", reveal: true, lines: [
          "走到一格，要先問什麼？",
          "答案是「是」要做什麼？「不是」呢？",
          "這一格處理完，怎麼到下一格？",
          "什麼時候該停？停下來的那一格處理了嗎？"],
          note: "請兩位學生口頭回答，先不寫程式。提醒：if 可以放在 while 裡面，要再往右縮一層。" }
      ] },

      { id: "kl3-check", type: "rquiz", time: "18–22 分", title: "檢查一下", sub: "自己答，送出就知道對錯。", instant: true,
        items: [
          { q: "一條 6 格的空路，Karel 在第 1 格、面向東。執行後 Karel 在第幾格？", map: { w: 6, h: 1, k: [1, 1, "E"] }, code: "if front_is_clear():\n    move()",
            options: ["第 1 格", "第 2 格", "第 6 格", "撞牆"], ans: 1,
            why: "if 只問一次，所以只走一步。要一直走到底，要用 while。" },
          { q: "Karel 面向東，前面就是牆，北邊沒有牆。執行後會怎樣？",
            map: { w: 3, h: 3, k: [2, 1, "E"], walls: [[2, 1, "E"]], num: false },
            code: "if front_is_clear():\n    move()\nelse:\n    turn_left()\nmove()",
            options: ["撞牆", "只左轉，沒有走", "左轉後往北走一格", "往東走一格"], ans: 2,
            why: "前面是牆，所以做 else 裡的左轉。最後一行沒有縮在 if 或 else 裡面，一定會做。" },
          { q: "Karel 站在一大片空地的中間，四周都沒有牆。執行後會怎樣？", map: { w: 5, h: 3, open: true, k: [3, 2, "E"], num: false }, code: "while front_is_clear():\n    turn_left()",
            options: ["左轉一次就停", "轉四次就停", "轉個不停", "完全不動"], ans: 2,
            why: "不管轉向哪一邊，前面都沒有牆，問句永遠答「是」。迴圈裡沒有任何一行會改變答案。" }
        ] },

      { id: "kl3-1", type: "karel", time: "22–39 分", title: "沿路補點", sub: "通過三種路況，讓每格剛好有一個 Beeper。",
        question: "前面是牆時，腳下的格子檢查過了嗎？", task: 2, art: 8103,
        // 做完基本題的人，在 Lab 裡還有兩個挑戰題（題目寫在 karel/course.js）；不算成績，控制台看得到誰過了
        challenges: 2 },

      { id: "kl3-wrap", type: "rslides", time: "39–42 分", title: "換一張圖還對嗎", cards: [
        { h: "你的程式過了幾張圖？", art: "kw-3maps", table: { cols: ["地圖", "特別的地方"], rows: [
          ["地圖 1", "中間有幾格已經有 Beeper"],
          ["地圖 2", "最後一格本來就有 Beeper"],
          ["地圖 3", "整條路都是空的"]] },
          sub: "只在一張圖上對，不算對。換了圖就錯的地方，通常就是漏想的情況。" },
        { h: "最後一格，誰來照顧？", big: "迴圈停下來的那一格，還沒有問過。", map: { w: 8, h: 1, k: [8, 1, "E"], b: [1, 2, 3, 4, 5, 6, 7].map(x => [x, 1]), dir: false },
          sub: "請同學說說看：迴圈結束之後，你多做了什麼？",
          note: "請一位三張圖都通過的學生說做法，再請一位卡在最後一格的學生說他看到什麼。" },
        { h: "今天的三個工具", table: { cols: ["寫法", "什麼時候用"], rows: [
          ["for i in range(4):", "知道要做幾次"],
          ["while 問句:", "不知道幾次，做到答案變成「不是」"],
          ["if 問句:", "只問一次；加上 else: 就是二選一"]] } }
      ] },

      { id: "kl3-exit", type: "rform", time: "42–45 分", title: "今天的出場券", sub: "自己寫，只有老師看得到。", private: true, mycode: "kl3-1",
        screenText: "寫完送出，就可以收拾了。",
        fields: [
          { key: "a", kind: "long", label: "走到最後一格時，為什麼那一格容易漏掉？你怎麼補？", hint: "看圖：Karel 走到第 8 格，前面是牆，while 就停了。第 8 格處理過了嗎？還沒寫完的人，寫你打算怎麼補。",
            map: { w: 8, h: 1, k: [8, 1, "E"], b: [1, 2, 3, 4, 5, 6, 7].map(x => [x, 1]), dir: false }, rows: 3, max: 300 },
          { key: "b", kind: "long", label: "今天哪裡最卡？", hint: "例如：while 什麼時候停、if 和 else、not、縮排、最後一格。沒有卡住就寫你最有把握的一個。", rows: 2, max: 200 }
        ] }
    ]
  }
});
