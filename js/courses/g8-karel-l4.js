/* Karel Lab 第 4 節（課程 8104）跨欄挑戰。順序照 SC001 第 2 講後半與填空講義：
   八個問句與 not、兩個 if、if 裡面的 if → 預測（題目自己重出，先教過才問）→ 把跨欄拆成三段、寫清楚前後狀態 → 小測 → 實作 Steeplechase → 不數牆高的好處。
   文字和例子自己重寫。三個函式只給名稱和前後狀態，往上爬該問哪一個問句、main() 怎麼安排都留給學生。
   實作頁的代號維持 kl4-1，已經繳交的程式不會不見。 */
Object.assign(LESSONS, {
  8104: {
    period: 4, title: "第 4 節｜跨欄挑戰", chip: "Karel · 感測與迴圈", book: "SC001・Python 程式設計",
    usesAI: false, slots: [],
    agenda: ["八個問句與 not", "預測：兩個 if 結果一樣嗎", "把跨欄拆成三段", "實作：跨欄挑戰"],
    pages: [
      { id: "kl4-0", type: "login", time: "上課前", title: "跨欄挑戰", sub: "SC001・Python 程式設計" },

      { id: "kl4-map", type: "rslides", time: "0–4 分", title: "一道一道跨過去", cards: [
        { h: "今天的地圖：跨欄挑戰", art: 8104,
          sub: "路上有高高低低的牆。Karel 要一道一道跨過去，停在最右邊的 (12, 1)，面向東。",
          note: "請學生用手指比一次跨第一道牆的路線：上去、過去、下來。" },
        { h: "先說出開始和結束", table: { cols: ["", "開始", "結束"], rows: [
          ["Karel", "(1, 1)，面向東", "(12, 1)，面向東"],
          ["Beeper", "地圖上沒有", "一個都不能留下"]] },
          sub: "中間每一道牆的高度都不一樣。" },
        { h: "先數好每道牆有多高？", big: "數好的數字，換一張地圖就錯了。",
          sub: "今天不數牆的高度，讓 Karel 自己去問牆在哪裡。" }
      ] },

      { id: "kl4-sense", type: "rslides", time: "4–10 分", title: "Karel 會回答的八個問句", cards: [
        { h: "Karel 會回答的八個問句", table: { cols: ["問句", "在問什麼"], rows: [
          ["front_is_clear()", "前面沒有牆嗎？"],
          ["left_is_clear()", "左手邊沒有牆嗎？"],
          ["right_is_clear()", "右手邊沒有牆嗎？"],
          ["on_beeper()", "腳下有 Beeper 嗎？"],
          ["facing_north()　facing_south()", "現在面向北（南）嗎？"],
          ["facing_east()　facing_west()", "現在面向東（西）嗎？"]] },
          note: "提醒學生：答案只有「是」和「不是」；問句只回答，不會讓 Karel 移動。" },
        { h: "左邊右邊，是 Karel 的左右", art: "kw-leftright", reveal: true, lines: [
          "Karel 面向東：左手邊是北，右手邊是南",
          "Karel 面向北：左手邊是西，右手邊是東",
          "Karel 一轉身，同一個問句問到的就是另一面牆"],
          note: "請一位學生站起來當 Karel，先面向黑板、再面向窗戶，各說一次左手邊是哪裡。" },
        { h: "加上 not，問相反的事", code: "while not facing_north():\n    turn_left()",
          sub: "還沒面向北，就再左轉一次。不管一開始面向哪裡，最後都會面向北。" },
        { h: "兩個 if：各問各的", code: "if facing_east():\n    turn_left()\nif facing_north():\n    turn_left()",
          sub: "兩個 if 對齊。第一個不管答「是」還是「不是」，都會接著問第二個。",
          note: "請一位學生站起來當 Karel，從面向東開始做一次。（左轉面向北，第二個 if 也答「是」，再左轉，最後面向西。）" },
        { h: "if 裡面還有 if", code: "if on_beeper():\n    turn_left()\n    if facing_north():\n        turn_left()",
          sub: "第二個 if 多縮一層，屬於第一個 if。外面答「不是」，裡面整段都跳過，連問都不問。",
          note: "請學生說說看：腳下沒有 Beeper，Karel 會轉嗎？（完全不動，裡面整段都跳過。）" }
      ] },

      { id: "kl4-guess", type: "rquiz", time: "10–14 分", title: "兩個 if，結果一樣嗎？", sub: "每個人自己選。老師公布後一起走一次。",
        items: [
          { q: "Karel 面向東，前面是牆，左手邊沒有牆。執行後 Karel 面向哪裡？",
            map: { w: 3, h: 3, k: [2, 2, "E"], walls: [[2, 2, "E"]], num: false },
            code: "if front_is_clear():\n    turn_left()\nif left_is_clear():\n    turn_left()",
            options: ["東", "北", "西", "南"], ans: 1,
            why: "兩個 if 各問各的。第一個答「不是」，跳過；第二個答「是」，左轉一次，面向北。" },
          { q: "同樣面向東，前面是牆，左手邊沒有牆。這次第二個 if 縮在第一個裡面，執行後面向哪裡？",
            map: { w: 3, h: 3, k: [2, 2, "E"], walls: [[2, 2, "E"]], num: false },
            code: "if front_is_clear():\n    turn_left()\n    if left_is_clear():\n        turn_left()",
            options: ["東", "北", "西", "南"], ans: 0,
            why: "第二個 if 是第一個 if 裡面的事。外面答「不是」，裡面整段都跳過，Karel 沒有動。" },
          { q: "換到一大片空地，四周都沒有牆，Karel 面向東。下面兩種寫法，結果一樣嗎？",
            map: { w: 3, h: 3, open: true, k: [2, 2, "E"], num: false },
            codes: [{ t: "寫法 A", code: "if front_is_clear():\n    turn_left()\nif left_is_clear():\n    turn_left()" },
              { t: "寫法 B", code: "if front_is_clear():\n    turn_left()\n    if left_is_clear():\n        turn_left()" }],
            options: ["一樣，都面向北", "一樣，都面向西", "不一樣"], ans: 1,
            why: "先左轉面向北，這時左手邊變成西邊，也沒有牆，再左轉一次。第一個條件成立時，兩種寫法做的事相同。" }
        ] },

      { id: "kl4-split", type: "rslides", time: "14–19 分", title: "把跨欄拆成三段", cards: [
        { h: "跨一道牆，拆成三段", art: "kw-hurdle", reveal: true, lines: [
          "往上爬：貼著牆往北走，走到比牆高",
          "跨過去：走到牆的另一邊",
          "走下來：往南走回地面，轉回面向東"] },
        { h: "每一段的開始和結束", art: "kw-hurdle", table: { cols: ["函式", "開始", "結束"], rows: [
          ["climb_up()", "牆的左邊、地面上，面向東", "剛好比牆高，面向北"],
          ["cross_over()", "比牆高，面向北", "牆的另一邊，面向南"],
          ["climb_down()", "牆的另一邊、半空中，面向南", "回到地面，面向東"]] },
          sub: "上一段的結束，要等於下一段的開始。函式的名字可以自己取。",
          note: "函式裡面的指令留給學生寫，這裡只對前後狀態。" },
        { h: "爬多高才夠？", big: "每一道牆高度不同，不能用 for 寫死次數。",
          map: { w: 6, h: 4, cell: 35, k: [2, 2, "N"], walls: [[2, 1, "E"], [2, 2, "E"], [2, 3, "E"], [4, 1, "E"]], num: false },
          sub: "往上爬的時候，Karel 要一直問哪一個問句？走下來的時候呢？",
          note: "先不說答案。卡住的學生，請他想：面向北往上爬時，牆在 Karel 的哪一隻手邊？" },
        { h: "main() 要決定三件事", reveal: true, lines: [
          "前面沒有牆的時候，要做什麼？",
          "前面是牆的時候，要做什麼？",
          "從第 1 格到第 12 格，一共要往東幾次？"],
          sub: "用前面學過的 for、while、if 和 else 來回答。",
          note: "最右邊的外牆也是牆，Karel 問 front_is_clear() 分不出那是要跨的牆還是終點，所以往東幾次要先想好。學生若自己想到別的停法，通過就算對。" }
      ] },

      { id: "kl4-check", type: "rquiz", time: "19–22 分", title: "檢查一下", sub: "自己答，送出就知道對錯。", instant: true,
        items: [
          { q: "Karel 面向北。這時候 right_is_clear() 問的是哪一邊有沒有牆？", map: { w: 3, h: 3, open: true, k: [2, 2, "N"], num: false },
            options: ["西邊", "東邊", "南邊", "北邊"], ans: 1,
            why: "面向北的時候，右手邊是東邊。問句照 Karel 當下的方向回答。" },
          { q: "Karel 一開始面向南。迴圈裡的 turn_left() 一共做了幾次？", map: { w: 3, h: 3, open: true, k: [2, 2, "S"], num: false }, code: "while not facing_east():\n    turn_left()",
            options: ["1 次", "2 次", "3 次", "停不下來"], ans: 0,
            why: "面向南時左轉一次就面向東。「還沒面向東」不再成立，迴圈結束。" },
          { q: "每一道牆的高度都不同。要讓 Karel 往上爬到夠高，該用哪一種寫法？",
            map: { w: 6, h: 4, k: [1, 1, "E"], walls: [[2, 1, "E"], [2, 2, "E"], [2, 3, "E"], [3, 1, "E"], [5, 1, "E"], [5, 2, "E"]], num: false },
            options: ["for：先數好要爬幾格", "if：問一次，可以走就走", "while：一直問，問到夠高為止"], ans: 2,
            why: "不知道要爬幾格，就用 while。if 只問一次，最多只爬一格；for 寫死的次數，換一道牆就錯。" }
        ] },

      { id: "kl4-1", type: "karel", time: "22–40 分", title: "跨欄挑戰", sub: "跨過所有障礙，抵達 (12, 1) 朝東。",
        question: "怎麼知道現在的高度夠跨過牆？", task: 3, art: 8104,
        // 做完基本題的人，在 Lab 裡還有兩個挑戰題（題目寫在 karel/course.js）；不算成績，控制台看得到誰過了
        challenges: 2 },

      { id: "kl4-wrap", type: "rslides", time: "40–42 分", title: "不數牆高的程式", cards: [
        { h: "你怎麼知道爬夠高了？", big: "請兩位同學說說看：你問了 Karel 哪一個問句？",
          sub: "同一件事可以有不同的問法。每一道牆都跨得過，就是對的。",
          note: "找兩位寫法不同的學生。還沒跨完的人，下課前先繳交目前的程式。" },
        { h: "不數牆高，有什麼好處？", reveal: true, lines: [
          "牆變高、變矮，程式不用改",
          "牆變多、變少，程式也不用改",
          "同一個函式，可以跨過每一道不一樣的牆"],
          sub: "讓 Karel 自己問、自己判斷，程式才能用在沒看過的地圖上。" }
      ] },

      { id: "kl4-exit", type: "rform", time: "42–45 分", title: "今天的出場券", sub: "自己寫，只有老師看得到。", private: true, mycode: "kl4-1",
        screenText: "寫完送出，就可以收拾了。",
        fields: [
          { key: "a", kind: "long", label: "你用哪一個問句知道 Karel 已經爬到牆頂？為什麼是它？", hint: "可以選的問句：front_is_clear()、left_is_clear()、right_is_clear()，前面都可以加 not。看圖想：Karel 面向北往上爬，牆在它的哪一邊？還沒寫到這裡的人，寫你打算用哪一個。",
            map: { w: 3, h: 4, k: [2, 2, "N"], walls: [[2, 1, "E"], [2, 2, "E"], [2, 3, "E"]], num: false }, rows: 3, max: 300 },
          { key: "b", kind: "long", label: "今天哪裡最卡？", hint: "例如：左手邊右手邊、not、兩個 if、什麼時候停止往上爬、走下來之後的方向。沒有卡住就寫你最有把握的一個。", rows: 2, max: 200 }
        ] }
    ]
  }
});
