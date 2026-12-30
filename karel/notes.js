// Karel 互動講義：八節各一份，順序照 SC001 第 1、2 講與作業一，文字、例子和圖都是自己重寫的。
// 改了這個檔案或 notes.css，要把 notes.html 裡的 ?v= 一起換掉，平板才會拿到新的。
//
// 這裡不放任何一題（基本題、挑戰題、作業）的解法。例子都換成別的情境；
// tests/karel-notes.test.cjs 會用 engine.py 跑每個例子，也會確認例子拿去當正式題目不會過。
//
// 內容用「段」組成，一段是一個物件：
//   {p:'文字'}　{list:[…]}　{cols:[…],rows:[[…]]}　{figs:[圖…]}
//   {ask:'問題',figs,code,a:'答案'}　　先想再看的小問題，答案收起來
//   {code:'…',map:圖,to:{k,b},end:'說明'}　例子程式，旁邊自動畫開始和結果
//     crash:'wall'／'beeper'／'error' 是跑到一半出錯，loop:true 是停不下來；沒有 map 就只印程式
// 文字裡用 ` ` 包起來的會變成程式字。
//
// 圖：{W,H,k:[欄,列,方向],b:{'欄,列':幾個},w:[[欄,列,邊]],t:'圖說',q:[[欄,列]],path:[[欄,列]…],dead:true,hit:[欄,列,邊]}
//   方向 0 東 1 北 2 西 3 南。w 和 Karel Lab 一樣：邊是 0 的牆在那一格右側，1 的牆在那一格上側。
const HOLES=[[1,1,0],[1,1,1],[2,1,0],[3,1,0],[3,1,1],[4,1,0],[5,1,0],[5,1,1],[6,1,0],[7,1,0],[7,1,1]]
const PIT=[[1,1,0],[1,1,1],[2,1,0],[3,1,1]]
const HOUSE=[[3,4,1],[4,4,1],[5,4,1],[2,2,0],[2,3,0],[2,4,0],[3,1,1],[4,1,1],[5,1,1],[5,2,0],[5,4,0]]
const ARCH=[[1,5,1],[2,6,1],[3,7,1],[4,6,1],[5,5,1],[6,6,1],[7,7,1],[8,6,1],[9,5,1],[10,6,1],[11,7,1],[12,6,1],[13,5,1],[1,6,0],[2,7,0],[3,7,0],[4,6,0],[5,6,0],[6,7,0],[7,7,0],[8,6,0],[9,6,0],[10,7,0],[11,7,0],[12,6,0],[13,1,0],[13,2,0],[13,3,0],[13,4,0],[13,5,0]]
const up=(x,n)=>Array.from({length:n},(_,i)=>[x,i+1,0])
const HURDLES=[...up(12,12),...up(2,5),...up(4,10),...up(6,4),...up(7,3),...up(8,12),...up(10,1),...up(11,1)]
// 依條件把 Beeper 排進圖裡
const fill=(W,H,f)=>{const b={};for(let y=1;y<=H;y++)for(let x=1;x<=W;x++)if(f(x,y))b[x+','+y]=1;return b}
const chess=(x,y)=>(x+y)%2===0
const HOMEWORK='課堂上寫的和回家寫的是同一份程式。上次寫到哪裡，打開就從那裡接著寫。基本題通過以後，Lab 會打開挑戰題，想再練習就繼續做。'
const STYLE=['程式最上面，用一兩句話寫了這份程式在做什麼','每個函式都寫了開始和結束的樣子','函式的名字，別人一看就知道它在做什麼']

const units=[
{title:'登上階梯',file:'StepUp',concept:'讀懂 main() 與縮排',
 goal:'這一節學會看 Karel 的地圖，用四個指令指揮它，並且把指令寫進 `main()` 裡執行。',
 teach:[
  {h:'先看懂地圖',body:[
   {figs:[{W:5,H:3,k:[2,1,0],b:{'4,2':1},w:[[3,1,0]],t:'Karel 在 (2, 1)，面向東'}]},
   {list:['直的一排叫「欄」，橫的一排叫「列」。','位置寫成 (欄, 列)。先往右數第幾欄，再往上數第幾列。左下角是 (1, 1)。','方向和地圖一樣：上面是北，下面是南，左邊是西，右邊是東。','紫色的是 Karel。它身上突出來的尖角，指著它面向的方向。','粗黑線是牆，Karel 穿不過去。','黃色菱形是 Beeper，可以撿起來，也可以放下。菱形裡的數字是這一格有幾個。']},
   {ask:'上面那張圖，Beeper 在哪一格？粗黑線的牆在哪兩格中間？',a:'Beeper 在 (4, 2)。牆在 (3, 1) 和 (4, 1) 中間。'}]},
  {h:'Karel 只會四個指令',body:[
   {cols:['指令','做什麼','什麼時候會出錯'],rows:[['`move()`','朝著面向的方向走一格','前面是牆'],['`turn_left()`','站在原地，向左轉 90 度','不會出錯'],['`pick_beeper()`','撿起腳下的一個 Beeper','腳下沒有 Beeper'],['`put_beeper()`','在腳下放一個 Beeper','不會出錯，Beeper 用不完']]},
   {figs:[{W:3,H:1,k:[1,1,0],t:'開始'},{W:3,H:1,k:[2,1,0],t:'做了 move()：換了一格，方向不變'},{W:3,H:1,k:[2,1,1],t:'再做 turn_left()：方向變了，位置不變'}]},
   {p:'指令要一字不差：全部小寫，字和字中間用底線，最後有一對括號。'}]},
  {h:'程式從 main() 開始',body:[
   {p:'把很多行指令包在一起，取一個名字，就叫做「函式」。`main` 是最主要的函式。在 Karel Lab 按「執行」，電腦會從 `main()` 的第一行開始，由上往下一行一行做。'},
   {code:'def main():\n    # 先向東，再向北\n    move()\n    turn_left()\n    move()',map:{W:3,H:3,k:[1,1,0]},to:{k:[2,2,1]},end:'停在 (2, 2)，面向北'},
   {list:['`def` 的意思是「定義一個函式」。最後的冒號 `:` 不能少。','冒號下面，往右縮四格的每一行都屬於 `main()`。往右縮叫做「縮排」，按一次 Tab 鍵就會縮四格。','`#` 後面的字叫「註解」，是寫給人看的。Karel 不會執行。']},
   {ask:'把上面最後一行的 `move()` 換成 `put_beeper()`。Karel 會停在哪裡？地上會多什麼？',a:'停在 (2, 1)，面向北。(2, 1) 會多一個 Beeper。'}]},
  {h:'只會左轉，怎麼向右轉？',body:[
   {p:'每次左轉 90 度，轉四次就回到原來的方向。'},
   {figs:[{W:1,H:1,k:[1,1,0],t:'開始，面向東'},{W:1,H:1,k:[1,1,1],t:'左轉 1 次，北'},{W:1,H:1,k:[1,1,2],t:'左轉 2 次，西'},{W:1,H:1,k:[1,1,3],t:'左轉 3 次，南'}]},
   {p:'本來面向東，向右轉應該面向南。所以左轉三次，就等於右轉一次。'}]},
  {h:'做一個自己的指令',body:[
   {p:'右轉每次都要寫三行。用 `def` 把三行包起來，取名叫 `turn_right`，之後只要寫一行 `turn_right()`。'},
   {code:'def turn_right():\n    turn_left()\n    turn_left()\n    turn_left()\n\n\ndef main():\n    move()\n    turn_right()\n    move()',map:{W:3,H:3,k:[1,3,0]},to:{k:[2,2,3]},end:'停在 (2, 2)，面向南'},
   {p:'上面那段 `def turn_right():` 只是教 Karel 這個新指令。真的轉彎，是在 `main()` 做到 `turn_right()` 那一行的時候。'}]},
  {h:'同樣的事做很多次，用 for',body:[
   {code:'def main():\n    for i in range(3):\n        put_beeper()',map:{W:2,H:1,k:[1,1,0]},to:{k:[1,1,0],b:{'1,1':3}},end:'同一格放了 3 個'},
   {p:'`range(3)` 就是做 3 次。要重複的那一行，比 `for` 再往右縮一層。`i` 是電腦用來數次數的，先照抄就好。'},
   {ask:'Karel 面向東。把 `turn_left()` 放在 `for i in range(2):` 裡面，做完面向哪裡？',figs:[{W:1,H:1,k:[1,1,0],t:'開始'}],a:'左轉兩次，面向西。站的位置沒有變。'}]}],
 bugs:[
  {h:'撞牆',body:[{code:'def main():\n    move()\n    move()\n    move()',map:{W:3,H:1,k:[1,1,0]},to:{k:[3,1,0]},crash:'wall',end:'第三個 move() 撞牆，程式停下來'},{p:'3 格的路，從第 1 格走到第 3 格只要 2 步。寫之前先在圖上數「要走幾步」。'}]},
  {h:'腳下沒有 Beeper 就去撿',body:[{code:'def main():\n    pick_beeper()\n    move()',map:{W:3,H:1,k:[1,1,0],b:{'2,1':1}},to:{k:[1,1,0],b:{'2,1':1}},crash:'beeper',end:'腳下是空的，出錯停下來'},{p:'Beeper 在前面那一格。要先走過去，站在它上面，才撿得起來。'}]},
  {h:'縮排不對',body:[{code:'def main():\n    move()\nturn_left()',map:{W:3,H:1,k:[1,1,0]},to:{k:[1,1,1]},end:'只有左轉，沒有往前走'},{p:'最後一行沒有往右縮，就不屬於 `main()`。Karel Lab 只做了外面這一行，`main()` 沒有被執行。'}]},
  {h:'名字打錯',body:[{cols:['寫成這樣','會怎樣'],rows:[['`turnLeft()` 或 `Move()`','Python 說它不認識這個名字'],['`turn_left`（少了括號）','不會報錯，可是 Karel 不會動'],['`def main()`（少了冒號）','程式不能執行']]}]}],
 try:{map:{W:4,H:3,b:{'2,1':1}},text:'依序按：`move()`、`pick_beeper()`、`turn_left()`、`move()`、`put_beeper()`。每按一次之前，先猜 Karel 會變成什麼樣子。最後它會在 (2, 2)，面向北，腳下有 1 個。'},
 quiz:{q:'def main___:\n    move()\nmain 後面、冒號前面，還要補上什麼？',a:['()'],hint:'要放一對空括號。'},
 task:{text:'把階梯下面的 Beeper 撿起來，送到階梯上面，再往前走一格。',
  rows:[['Karel','(1, 1)，面向東','(5, 2)，面向東'],['Beeper','(2, 1) 有一個','(4, 2) 有一個，(2, 1) 空了']],
  start:{W:6,H:4,k:[1,1,0],b:{'2,1':1},w:[[3,1,0],[4,1,1],[5,1,1],[6,1,1]]},end:{k:[5,2,0],b:{'4,2':1}},
  steps:['用手指在「開始」圖上比一次路線。遇到牆的時候，要往哪邊走才過得去？','`main()` 裡先只寫到「撿起 Beeper」。按「執行」，看 Karel 是不是在 (2, 1)、Beeper 是不是不見了。','接著寫到「站上階梯」，再按「執行」。看它停在哪一格、面向哪裡。','最後寫放下和往前走。','和你想的不一樣，就按「單步」。一次只做一個指令，看是從哪一行開始走錯。'],
  checks:['Beeper 在 (4, 2)，數字是 1','Karel 停在 (5, 2)，面向東','每一行都縮排，指令後面都有括號']},
 reflect:'四個指令裡，哪一個會改變 Karel 的位置？哪一個會改變方向？哪兩個會改變地上的 Beeper？'},

{title:'修補坑洞',file:'PotholeFilling',concept:'讓一個函式只做一件事',
 goal:'這一節學會把一個大問題拆成幾個小函式，寫清楚每個函式的開始和結束，再用 `for` 重複使用。',
 teach:[
  {h:'函式寫一次，可以用很多次',body:[
   {code:'def step_and_put():\n    move()\n    put_beeper()\n\n\ndef main():\n    step_and_put()\n    step_and_put()',map:{W:4,H:1,k:[1,1,0]},to:{k:[3,1,0],b:{'2,1':1,'3,1':1}},end:'走了兩步，放了兩個'},
   {p:'寫出函式的名字和括號，叫做「呼叫」這個函式。電腦執行的順序是這樣：'},
   {list:['從 `main()` 的第一行開始。','看到 `step_and_put()`，就跳進那個函式，把裡面兩行做完。','做完回到 `main()`，接著做下一行。']},
   {ask:'如果 `main()` 裡呼叫三次 `step_and_put()`，Karel 會停在第幾格？放了幾個 Beeper？',figs:[{W:4,H:1,k:[1,1,0],t:'開始'}],a:'停在第 4 格，放了 3 個。第 1 格是空的，因為每次都先走再放。'}]},
  {h:'把大問題拆小',body:[
   {p:'補一個坑要做很多動作。全部寫在一起很長，也不容易找錯。先切成幾段，一段只做一件事，這叫做「拆解」。'},
   {figs:[{W:3,H:2,k:[1,2,0],w:PIT,t:'開始：坑的左上方，面向東'},{W:3,H:2,k:[2,1,3],w:PIT,t:'下到坑裡，面向南'},{W:3,H:2,k:[2,1,3],b:{'2,1':1},w:PIT,t:'放一個 Beeper'},{W:3,H:2,k:[3,2,0],b:{'2,1':1},w:PIT,t:'回到路面：坑的右上方，面向東'}]},
   {p:'從第一張變到第二張，可以寫成一個函式，例如叫 `go_in()`。從第三張變到第四張，可以寫成另一個，例如叫 `go_out()`。名字可以自己取。'}]},
  {h:'寫清楚開始和結束',body:[
   {p:'函式開始的樣子叫「前置條件」，結束的樣子叫「後置條件」。兩個都要說 Karel 在哪裡、面向哪裡。寫在三個引號 `"""` 中間，這也是給人看的說明，Karel 不會執行。'},
   {code:'def turn_around():\n    """\n    開始：面向任何一個方向\n    結束：站在同一格，面向相反的方向\n    """\n    turn_left()\n    turn_left()\n\n\ndef main():\n    move()\n    turn_around()',map:{W:3,H:1,k:[1,1,0]},to:{k:[2,1,2]},end:'在 (2, 1) 轉向西邊'}]},
  {h:'上一段的結束，要等於下一段的開始',body:[
   {cols:['函式','開始','結束'],rows:[['`go_in()`','坑的左上方，面向東','坑裡，面向南'],['`put_beeper()`','坑裡，面向南','坑裡，面向南，多一個 Beeper'],['`go_out()`','坑裡，面向南','坑的右上方，面向東']]},
   {p:'第一個坑的右上方，剛好就是第二個坑的左上方。只要最後面向東，下一次 `go_in()` 就接得上。'},
   {ask:'Karel 補完第一個坑，像圖上這樣站著。它可以馬上再做一次 `go_in()` 嗎？為什麼？',figs:[{W:7,H:2,k:[3,2,0],b:{'2,1':1},w:HOLES,t:'補完第一個坑'}],a:'可以。它在第二個坑的左上方，面向東，和 `go_in()` 要的開始一模一樣。'}]},
  {h:'for 重複一整段',body:[
   {code:'def main():\n    for i in range(3):\n        move()\n        put_beeper()',map:{W:5,H:1,k:[1,1,0]},to:{k:[4,1,0],b:{'2,1':1,'3,1':1,'4,1':1}},end:'兩行都重複 3 次'},
   {code:'def main():\n    for i in range(3):\n        move()\n    put_beeper()',map:{W:5,H:1,k:[1,1,0]},to:{k:[4,1,0],b:{'4,1':1}},end:'只有 move() 重複，最後放一次'},
   {p:'兩份程式只差在最後一行的縮排。縮在 `for` 下面的會重複，和 `for` 對齊的要等重複全部做完才做一次。`for` 裡面也可以放自己寫的函式。'},
   {ask:'用第一種寫法，把 `range(3)` 改成 `range(2)`。Karel 會停在第幾格？哪幾格有 Beeper？',figs:[{W:5,H:1,k:[1,1,0],t:'開始'}],a:'停在第 3 格。第 2 格和第 3 格各有一個。'}]}],
 bugs:[
  {h:'寫了函式，忘了呼叫',body:[{code:'def turn_right():\n    for i in range(3):\n        turn_left()\n\n\ndef main():\n    move()',map:{W:3,H:1,k:[1,1,0]},to:{k:[2,1,0]},end:'只走一步，沒有轉彎'},{p:'`main()` 裡沒有寫 `turn_right()`，所以那個函式從來沒有做過。'}]},
  {h:'結束時忘了轉回東邊',body:[{figs:[{W:7,H:2,k:[3,2,1],b:{'2,1':1},w:HOLES,t:'補完第一個坑，卻面向北'}]},{p:'`go_in()` 是照「開始時面向東」寫的。Karel 現在面向北，下一次會往上走，後面全部走歪。'}]},
  {h:'一次寫完全部才測試',body:[{p:'三個函式一起寫完才按「執行」，很難知道錯在哪一個。寫完一個就測一個，`main()` 裡先只呼叫它。'}]}],
 try:{map:{W:4,H:3,b:{'2,1':1}},text:'按一次「執行 99 次放置」，再按一次，看腳下的數量怎麼變。那個按鈕就是把 `put_beeper()` 放在 `for i in range(99):` 裡面。今天的基本題，每個坑只放 1 個。'},
 quiz:{q:'for i in range(___):\n    turn_left()\n最少左轉幾次，會和右轉一次相同？',figs:[{W:1,H:1,k:[1,1,0],t:'開始'},{W:1,H:1,k:[1,1,3],t:'要變成'}],a:['3'],hint:'每次轉 90 度。東 → 北 → 西 → 南，數數看轉了幾次。'},
 task:{text:'路面在第 2 列，路上有三個坑。每個坑放一個 Beeper，最後站在路的最右邊。',
  rows:[['Karel','(1, 2)，面向東','(7, 2)，面向東'],['Beeper','地圖上沒有','(2, 1)、(4, 1)、(6, 1) 各一個']],
  start:{W:7,H:4,k:[1,2,0],w:HOLES},end:{k:[7,2,0],b:{'2,1':1,'4,1':1,'6,1':1}},
  steps:['先寫「下到坑裡」的函式。`main()` 只呼叫它，按「執行」，看 Karel 是不是在 (2, 1)。','再寫「回到路面」的函式。執行以後，Karel 應該在 (3, 2)，面向東。','第一個坑完全正確以後，才處理三個坑。同樣的一段要做幾次？','對照「結束」圖，看每個坑裡的數字是不是 1。'],
  checks:['三個坑各有 1 個 Beeper，路面上沒有','Karel 停在 (7, 2)，面向東','每個函式都寫了開始和結束','三個坑用的是同一組函式，沒有抄三遍']},
 reflect:'三個坑，每個坑放 99 個，一共放幾個？寫成程式時，哪一個 `for` 管「三個坑」，哪一個 `for` 管「放 99 個」？'},

{title:'沿路補點',file:'BeeperRowAdv',concept:'判斷一次與反覆判斷',
 goal:'這一節學會讓 Karel 自己問問題，再用 `while` 和 `if` 決定要做什麼。路多長都能用同一份程式。',
 teach:[
  {h:'路的長度不一定，怎麼辦？',body:[
   {figs:[{W:4,H:1,k:[1,1,0],t:'4 格的路，要走 3 步'},{W:7,H:1,k:[1,1,0],t:'7 格的路，要走 6 步'}]},
   {p:'知道要做幾次，用 `for`。可是 `range(3)` 只走得完 4 格的路。換成 7 格就不夠，換成 2 格就撞牆。'},
   {p:'不知道要做幾次，就讓 Karel 自己問：「前面還可以走嗎？」'}]},
  {h:'Karel 會回答的問句',body:[
   {cols:['問句','在問什麼'],rows:[['`front_is_clear()`','前面那一格走得過去嗎？（前面沒有牆嗎？）'],['`on_beeper()`','腳下這一格有 Beeper 嗎？']]},
   {figs:[{W:3,H:1,k:[1,1,0],t:'前面可以走：是。腳下有 Beeper：不是'},{W:3,H:1,k:[3,1,0],b:{'3,1':1},t:'前面可以走：不是。腳下有 Beeper：是'}]},
   {p:'答案只有「是」和「不是」兩種。這種問句叫做「條件」。問句只回答，不會讓 Karel 動。'}]},
  {h:'while：一直問，問到「不是」',body:[
   {code:'def main():\n    while front_is_clear():\n        move()',map:{W:5,H:1,k:[1,1,0]},to:{k:[5,1,0]},end:'走到底，停在第 5 格'},
   {cols:['Karel 在','前面可以走嗎？','接著做什麼'],rows:[['第 1 格','是','走一步，回去再問'],['第 2 格','是','走一步，回去再問'],['第 3 格','是','走一步，回去再問'],['第 4 格','是','走一步，回去再問'],['第 5 格','不是','離開 `while`，做下面的程式']]},
   {p:'問了 5 次，走了 4 步。縮在 `while` 下面的，是答案為「是」的時候要做的事。'},
   {ask:'路只有一格，Karel 的前面就是牆。上面那份程式會走幾步？',figs:[{W:1,H:1,k:[1,1,0],t:'只有一格'}],a:'0 步。第一次問就回答「不是」，`while` 裡面的事一次都沒做。'}]},
  {h:'if：只問一次',body:[
   {code:'def main():\n    if front_is_clear():\n        move()',map:{W:5,H:1,k:[1,1,0]},to:{k:[2,1,0]},end:'只走一步'},
   {p:'和剛才只差一個字。`if` 問一次，答「是」就做一次，然後繼續往下。它不會回頭再問。'}]},
  {h:'else：不是的話，做另一件事',body:[
   {code:'def main():\n    if front_is_clear():\n        move()\n    else:\n        turn_left()',map:{W:3,H:2,k:[3,1,0]},to:{k:[3,1,1]},end:'前面是牆，所以左轉'},
   {p:'能走就走，不能走就左轉。兩件事只會做其中一件。`else` 後面也要有冒號，而且要和 `if` 對齊。'}]},
  {h:'not：把答案反過來',body:[
   {code:'def main():\n    if not front_is_clear():\n        turn_left()',map:{W:3,H:2,k:[3,1,0]},to:{k:[3,1,1]},end:'前面是牆，所以左轉'},
   {p:'`not` 會把「是」變成「不是」，把「不是」變成「是」。這兩行唸作：前面不能走，就左轉。'}]},
  {h:'if 可以放進 while 裡面',body:[
   {p:'每走到新的一格，就問一次腳下。`if` 在 `while` 裡面，要多縮一層；`if` 要做的事再縮一層。'},
   {code:'def main():\n    while front_is_clear():\n        move()\n        if on_beeper():\n            put_beeper()',map:{W:5,H:1,k:[1,1,0],b:{'2,1':1,'4,1':1}},to:{k:[5,1,0],b:{'2,1':2,'4,1':2}},end:'原本有的，都變成 2 個'},
   {ask:'換成下面這張圖，第 1 格也有一個 Beeper。跑完同一份程式，第 1 格和第 3 格各有幾個？',figs:[{W:4,H:1,k:[1,1,0],b:{'1,1':1,'3,1':1},t:'開始'}],a:'第 1 格還是 1 個，第 3 格變成 2 個。Karel 先走才問，所以第 1 格從來沒有問到。先走再問，或先問再走，漏掉的格子不一樣。'}]}],
 bugs:[
  {h:'問一次，卻走兩步',body:[{code:'def main():\n    while front_is_clear():\n        move()\n        move()',map:{W:4,H:1,k:[1,1,0]},to:{k:[4,1,0]},crash:'wall',end:'走到第 4 格，下一步撞牆'},{p:'問一次，只能保證前面「一格」可以走。每走一步之前，都要重新問。'}]},
  {h:'停不下來',body:[{code:'def main():\n    while on_beeper():\n        turn_left()',map:{W:3,H:1,k:[1,1,0],b:{'1,1':1}},loop:true,end:'一直轉，停不下來'},{p:'左轉不會讓 Beeper 不見，所以答案永遠是「是」。這叫「無限迴圈」。`while` 裡面一定要有一行會改變答案。'}]},
  {h:'最後一格沒有處理',body:[{figs:[{W:6,H:1,k:[1,1,0],t:'開始：6 格空的路'},{W:6,H:1,k:[6,1,0],b:{'1,1':1,'2,1':1,'3,1':1,'4,1':1,'5,1':1},t:'結束：第 6 格是空的'}]},{p:'每一輪「先放一個，再走一步」。6 格的路只走 5 步，所以只做了 5 輪。走到第 6 格的時候前面是牆，`while` 就結束了，這一格沒有輪到。'},{p:'要記得：`while` 停下來的那一格，還沒有處理。'}]}],
 try:{map:{W:6,H:1,b:{'2,1':1,'5,1':1}},text:'從第 1 格走到第 6 格。每走一步，先猜下面兩個問句的答案，再看對不對。走到第幾格，「前面可以走嗎」會變成「不是」？'},
 quiz:{q:'while ___():\n    move()\n要讓 Karel 走到牆邊停下來，填入問「前面可以走嗎」的函式名稱。',figs:[{W:5,H:1,k:[1,1,0],t:'開始'},{W:5,H:1,k:[5,1,0],t:'結束'}],a:['front_is_clear'],hint:'前面是 front，沒有東西擋住是 clear。中間用底線接起來。'},
 task:{text:'路上有些格子已經有 Beeper。讓每一格都剛好有一個。同一份程式要通過三張地圖。',
  rows:[['Karel','(1, 1)，面向東','停在哪裡都可以'],['Beeper','有些格子有，有些沒有','8 格都剛好一個']],
  start:{W:8,H:1,k:[1,1,0],b:{'2,1':1,'4,1':1,'7,1':1}},end:{b:fill(8,1,()=>1),t:'結束（三張圖都一樣）'},
  more:[{W:8,H:1,k:[1,1,0],b:{'2,1':1,'4,1':1,'7,1':1,'8,1':1},t:'地圖 2：最後一格本來就有'},{W:8,H:1,k:[1,1,0],t:'地圖 3：整條路都是空的'}],
  steps:['先用中文說一遍：站在一格上，要問什麼？答「是」怎麼做？答「不是」怎麼做？','先讓 Karel 從頭走到尾，什麼都不放。','再加上「每一格要做的事」，用地圖 1 執行。看有沒有哪一格變成 2 個，或還是空的。','特別看第 1 格和第 8 格。它們都問到了嗎？','按「全部測試」，三張地圖一起跑。'],
  checks:['每一格的數字都是 1','第 1 格和最後一格都處理了','三張地圖都通過']},
 reflect:'「停不下來」和「少做一次」都和 `while` 有關。它們的原因有什麼不同？你今天遇到哪一個？'},

{title:'跨欄挑戰',file:'Steeplechase',concept:'判斷的時間點會改變答案',
 goal:'這一節學會問左邊、右邊和方向，分清楚兩種 `if` 的寫法，再把「跨一道牆」拆成三段。',
 teach:[
  {h:'Karel 會回答的八個問句',body:[
   {cols:['問句','在問什麼'],rows:[['`front_is_clear()`','前面可以走嗎？'],['`left_is_clear()`','左手邊可以走嗎？'],['`right_is_clear()`','右手邊可以走嗎？'],['`on_beeper()`','腳下有 Beeper 嗎？'],['`facing_east()`　`facing_west()`','現在面向東（西）嗎？'],['`facing_north()`　`facing_south()`','現在面向北（南）嗎？']]},
   {p:'問句要放在 `if`、`while` 後面，前面可以加 `not`。它只回答「是」或「不是」，不會讓 Karel 動。'}]},
  {h:'左和右，是 Karel 的左和右',body:[
   {figs:[{W:3,H:3,k:[2,2,0],w:[[2,2,0]],t:'面向東：左手邊是北，右手邊是南'},{W:3,H:3,k:[2,2,1],w:[[2,2,0]],t:'面向北：左手邊是西，右手邊是東'}]},
   {cols:['同一格、同一道牆','面向東','面向北'],rows:[['前面可以走嗎？','不是','是'],['左手邊可以走嗎？','是','是'],['右手邊可以走嗎？','是','不是']]},
   {p:'牆沒有動，Karel 轉了身，答案就不一樣。看不出來的時候，把講義轉一個方向，讓 Karel 的尖角朝上再看。'},
   {ask:'Karel 面向南，站在牆的左邊。這時候牆在它的左手邊還是右手邊？',figs:[{W:3,H:3,k:[2,2,3],w:[[2,2,0]],t:'面向南'}],a:'左手邊。面向南的時候，左手邊是東。'}]},
  {h:'轉到想要的方向為止',body:[
   {code:'def main():\n    while not facing_north():\n        turn_left()',map:{W:2,H:2,k:[1,1,0]},to:{k:[1,1,1]},end:'面向北就停'},
   {p:'還沒面向北，就再左轉一次。不管一開始面向哪裡，最後都會面向北。'},
   {ask:'如果一開始面向南，`turn_left()` 會做幾次？',figs:[{W:1,H:1,k:[1,1,3],t:'開始，面向南'}],a:'2 次。第一次轉到東，第二次轉到北。'}]},
  {h:'兩個 if，和 if 裡面的 if',body:[
   {p:'第一種：兩個 `if` 對齊。各問各的，兩個都會問到。'},
   {code:'def main():\n    if front_is_clear():\n        move()\n    if on_beeper():\n        pick_beeper()',map:{W:2,H:1,k:[1,1,0],b:{'1,1':1},w:[[1,1,0]]},to:{k:[1,1,0]},end:'沒有走，但是撿了'},
   {p:'第二種：第二個 `if` 多縮一層，放在第一個裡面。外面答「不是」，裡面連問都不會問。'},
   {code:'def main():\n    if front_is_clear():\n        move()\n        if on_beeper():\n            pick_beeper()',map:{W:2,H:1,k:[1,1,0],b:{'1,1':1},w:[[1,1,0]]},to:{k:[1,1,0],b:{'1,1':1}},end:'什麼都沒做'},
   {ask:'換成這張圖，前面沒有牆。用第一種寫法，第二個 `if` 問的是哪一格？最後會撿到嗎？',figs:[{W:3,H:1,k:[1,1,0],b:{'2,1':1},t:'開始'}],a:'問的是第 2 格，因為 Karel 已經走過去了。那一格有 Beeper，所以會撿到。問句看的是「問的那一刻」Karel 站的地方。'}]},
  {h:'每道牆高度不同，用 while',body:[
   {figs:[{W:5,H:4,k:[1,1,0],w:[...up(2,3),...up(4,1)],t:'第一道牆高 3 格，第二道高 1 格'}]},
   {p:'用 `for` 寫死「往上 3 步」，只跨得過第一道。要讓 Karel 一邊往上，一邊問，問到夠高為止。'},
   {p:'往上爬的時候 Karel 面向北。看一下圖：牆在它的哪一隻手邊？那就是該問的方向。'}]},
  {h:'跨一道牆，拆成三段',body:[
   {figs:[{W:4,H:4,k:[2,1,0],w:up(2,2),t:'開始：牆的左邊，面向東'},{W:4,H:4,k:[2,3,1],w:up(2,2),t:'爬上去：剛好比牆高，面向北'},{W:4,H:4,k:[3,3,3],w:up(2,2),t:'跨過去：牆的另一邊，面向南'},{W:4,H:4,k:[3,1,0],w:up(2,2),t:'走下來：回到地面，面向東'}]},
   {p:'一段寫成一個函式。上一張圖的樣子，就是下一個函式的開始。先寫好每一段的開始和結束，再寫裡面的指令。'}]}],
 bugs:[
  {h:'走下來，忘了面向東',body:[{figs:[{W:4,H:4,k:[3,1,3],w:up(2,2),t:'回到地面，卻還面向南'}]},{p:'下一次問 `front_is_clear()`，問到的是下面的牆，不是前面的路。走下來以後要轉回面向東。'}]},
  {h:'沒有牆也去爬',body:[{figs:[{W:4,H:4,k:[1,1,0],w:up(2,2),t:'前面沒有牆，直接走就好'}]},{p:'有些格子前面有牆，有些沒有。每一格都要先問，再決定是往前走，還是跨過去。'}]},
  {h:'把最右邊的牆也當成欄',body:[{figs:[{W:4,H:4,k:[4,1,0],t:'已經在最右邊'}]},{p:'最右邊的外牆也是牆，`front_is_clear()` 分不出來。所以要先想好：從第 1 欄到最後一欄，一共要往東幾次？'}]}],
 try:{map:{W:4,H:4,w:up(2,2)},text:'每按一次 `turn_left()`，先猜四個問句的答案，再看表格。然後試著用按鈕跨過這道高 2 格的牆，一邊走一邊看，爬到哪裡的時候答案變了。'},
 quiz:{q:'while not ___():\n    turn_left()\n要讓 Karel 最後面向西，填入函式名稱。',figs:[{W:1,H:1,k:[1,1,0],t:'開始'},{W:1,H:1,k:[1,1,2],t:'結束'}],a:['facing_west'],hint:'面向是 facing，西是 west。中間用底線接起來。'},
 task:{text:'路上有高高低低的牆。讓 Karel 一道一道跨過去，走到底列的最右邊。',
  rows:[['Karel','(1, 1)，面向東','(12, 1)，面向東'],['Beeper','地圖上沒有','一個都不留']],
  start:{W:12,H:13,k:[1,1,0],w:HURDLES},end:{k:[12,1,0]},
  steps:['先只處理第一道牆。從第 1 格走到牆邊，再寫「爬上去」的函式，按「執行」，看它停的位置是不是剛好比牆高。','接著寫「跨過去」和「走下來」。每寫完一個就執行一次，對照上面四張圖。','再處理整條路：每一格先問前面有沒有牆，再決定做哪一件事。','從第 1 欄到第 12 欄，要往東幾次？這個數字用在哪裡？'],
  checks:['Karel 停在 (12, 1)，面向東','地上沒有留下 Beeper','程式裡沒有寫死任何一道牆的高度','每個函式都寫了開始和結束']},
 reflect:'爬到比牆高的時候，Karel 面向哪裡？這時候它的哪一邊從「不能走」變成「可以走」？'},

{title:'取回報紙',file:'CollectNewspaperKarel',source:'作業一 · 第 1 題',concept:'用位置和方向銜接函式',
 goal:'作業一開始了。這一題沒有新指令，重點是自己讀懂題目、拆成兩個函式、寫清楚註解。',
 teach:[
  {h:'這一題用得到什麼',body:[
   {cols:['學過的','在哪一節','這一題怎麼用'],rows:[['四個指令、左轉三次等於右轉','第 1 節','走到報紙、撿起來、放下'],['用 `def` 寫函式','第 2 節','去程一個，回程一個'],['開始和結束的樣子','第 2 節','讓兩個函式接得起來'],['`#` 和三個引號的註解','第 1、2 節','說明每個函式在做什麼']]},
   {p:'忘記的話，回去看那一節的講義。'}]},
  {h:'讀題先問三件事',body:[
   {list:['開始的時候，Karel 在哪一格？面向哪裡？','結束的時候，Karel 要在哪一格？面向哪裡？','Beeper 一開始在哪裡？最後要在哪裡？']},
   {p:'三件事都說得出來，才開始寫程式。作業一的每一題都先這樣問。'}]},
  {h:'原路走回來，順序要倒過來',body:[
   {p:'這是別的路線，不是報紙的路線。'},
   {figs:[{W:5,H:3,k:[1,1,0],path:[[1,1],[4,1],[4,2]],t:'去：走 3 步、左轉、走 1 步'},{W:5,H:3,k:[4,2,3],path:[[4,2],[4,1],[1,1]],t:'回：先向後轉，再走 1 步、右轉、走 3 步'}]},
   {list:['到了以後先向後轉，就是左轉兩次。','去的時候最後走的那一段，回來最先走。','轉彎的方向相反。去的時候左轉，回來就右轉。','回到起點時，Karel 面向的是來的反方向。要再轉一次，才會和開始一樣。']},
   {ask:'換一條路。去的時候「走 1 步、右轉、走 2 步」。向後轉以後，回程怎麼走？',figs:[{W:4,H:3,k:[1,3,0],path:[[1,3],[2,3],[2,1]],t:'去程'}],a:'走 2 步、左轉、走 1 步。'}]},
  {h:'兩個函式要接得起來',body:[
   {p:'下面的 `walk_two()` 是照「前面有兩格路」寫的。第二次呼叫的時候，Karel 已經面向北了。'},
   {code:'def walk_two():\n    move()\n    move()\n\n\ndef main():\n    walk_two()\n    turn_left()\n    walk_two()',map:{W:4,H:2,k:[1,1,0]},to:{k:[3,2,1]},crash:'wall',end:'往北只有一格路，撞牆'},
   {p:'Karel 不會自己轉向。前一個函式結束的樣子，就是下一個函式開始的樣子。寫回程之前，先說出去程結束時 Karel 在哪裡、面向哪裡。'}]},
  {h:'註解怎麼寫',body:[
   {code:'"""\n這份程式讓 Karel 往前走一格，\n再轉身面向西邊。\n"""\n\n\ndef turn_around():\n    """\n    開始：面向任何一個方向\n    結束：站在同一格，面向相反的方向\n    """\n    turn_left()\n    turn_left()\n\n\ndef main():\n    move()\n    turn_around()',map:{W:3,H:1,k:[1,1,0]},to:{k:[2,1,2]},end:'停在 (2, 1)，面向西'},
   {list:['程式最上面：這整份程式在做什麼。','每個函式下面：開始是什麼樣子，結束是什麼樣子。','只寫「讓 Karel 走路」幫助不大。要寫出位置和方向。']}]},
  {h:'名字要讓人看得懂',body:[
   {cols:['看不懂','看得懂'],rows:[['`a()`','`turn_around()`'],['`go2()`','`climb_up()`'],['`abc()`','`put_three()`']]},
   {p:'用小寫英文，字和字中間用底線。看到名字，就猜得到這個函式做什麼。'}]}],
 bugs:[
  {h:'沒有從門口出去',body:[{figs:[{W:7,H:7,k:[5,4,0],b:{'6,3':1},w:HOUSE,dead:true,hit:[5,4,0],t:'這一列的東邊是牆'}]},{p:'右邊的牆只有一個缺口。先在圖上找到缺口在第幾列，再決定怎麼走。'}]},
  {h:'還沒站到報紙上就撿',body:[{p:'報紙在前面一格的時候，腳下是空的，撿了會出錯。要走到報紙那一格才撿。'}]},
  {h:'回到家就以為寫完了',body:[{figs:[{W:7,H:7,k:[3,4,2],w:HOUSE,t:'位置對了，還差兩件事'}]},{p:'圖上的 Karel 回到 (3, 4) 了。可是報紙還沒放下，也還沒有面向東。'}]}],
 try:{map:{W:5,H:3,b:{'4,2':1}},text:'照上面的路線練習：走 3 步、左轉、走 1 步，撿起 Beeper。再沿原路走回 (1, 1)，放下它，最後面向東。右轉要按三次 `turn_left()`。'},
 quiz:{q:'去的時候「走 2 步、右轉、走 1 步」。\n向後轉以後，回程是「走 1 步、向___轉、走 2 步」。\n填「左」或「右」。',figs:[{W:4,H:2,k:[1,2,0],path:[[1,2],[3,2],[3,1]],t:'去程'}],a:['左','左轉','向左','向左轉'],hint:'回程的轉彎方向，和去程相反。也可以用手指在圖上走一次。'},
 task:{homework:true,text:'Karel 在家裡，報紙在門外。讓它出門拿報紙，回到原來的位置，把報紙放下。',
  rows:[['Karel','(3, 4)，面向東','(3, 4)，面向東'],['報紙（Beeper）','門外的 (6, 3)','放在 (3, 4)']],
  start:{W:7,H:7,k:[3,4,0],b:{'6,3':1},w:HOUSE},end:{k:[3,4,0],b:{'3,4':1}},
  rules:['去程和回程至少要分成兩個函式。可以再多寫 `turn_right()` 這種小函式。','要寫註解。老師會打開程式來看。'],
  steps:['在紙上畫出去程的每一步，標出每次轉彎。','只寫去程的函式：走到 (6, 3)，撿起報紙。執行看看，Karel 有沒有站在 (6, 3)？面向哪裡？','把去程結束的樣子寫進註解。這就是回程的開始。','再寫回程，執行看看有沒有回到 (3, 4)。','確認報紙放下了，方向也對了。'],
  checks:['報紙在 (3, 4)，數字是 1','Karel 在 (3, 4)，面向東','去程和回程是兩個函式',...STYLE]},
 reflect:'用一句話寫出：去程結束時，Karel 在哪裡、面向哪裡、報紙撿起來了嗎？'},

{title:'修復石柱',file:'StoneMasonKarel',source:'作業一 · 第 2 題',concept:'補缺口前先檢查',
 goal:'這一題要重複做同一件事，直到最後一根柱子。重點是每一輪都從同樣的樣子開始，而且不把次數寫死。',
 teach:[
  {h:'這一題用得到什麼',body:[
   {cols:['學過的','在哪一節','這一題怎麼用'],rows:[['`if`、`not`、`on_beeper()`','第 3 節','補之前，先問這一格有沒有'],['`while front_is_clear()`','第 3 節','不知道有幾根柱子，讓 Karel 自己問'],['最後一格沒有處理','第 3 節','最後一根柱子會不會漏掉'],['開始和結束的樣子','第 2 節','讓函式可以一輪接一輪']]}]},
  {h:'先問再做，做兩次也不會錯',body:[
   {code:'def main():\n    if on_beeper():\n        pick_beeper()\n    if on_beeper():\n        pick_beeper()',map:{W:3,H:1,k:[1,1,0],b:{'1,1':1}},to:{k:[1,1,0]},end:'撿走 1 個，沒有出錯'},
   {p:'第一個 `if` 答「是」，撿走一個。第二個 `if` 再問一次，已經空了，就跳過。'},
   {p:'這個例子是「有才撿」。這一題要的是「沒有才放」。第 3 節學過把答案反過來的字，想想看要加在哪裡。'}]},
  {h:'要重複用的函式，結束要和開始一樣',body:[
   {p:'下面的 `mark_above()` 會到上面那一格放一個 Beeper，再回到原來的格子，轉回面向東。'},
   {code:'def turn_around():\n    turn_left()\n    turn_left()\n\n\ndef mark_above():\n    """\n    開始：站在底列，面向東\n    結束：回到同一格，面向東，\n    　　　上面那一格多一個 Beeper\n    """\n    turn_left()\n    move()\n    put_beeper()\n    turn_around()\n    move()\n    turn_left()\n\n\ndef main():\n    for i in range(3):\n        mark_above()\n        move()',map:{W:4,H:3,k:[1,1,0]},to:{k:[4,1,0],b:{'1,2':1,'2,2':1,'3,2':1}},end:'做了 3 輪，停在第 4 欄'},
   {p:'每一輪都從「底列、面向東」開始，所以第 2 輪、第 3 輪做的事都一樣。'},
   {ask:'上面做了 3 輪。第 4 欄的上面有 Beeper 嗎？為什麼？',a:'沒有。每一輪是「先標記，再走一步」。走到第 4 欄時已經做完 3 輪，這一欄還沒有標記。'}]},
  {h:'柱子比間隔多一',body:[
   {figs:[{W:13,H:1,k:[1,1,0],b:{'1,1':1,'5,1':1,'9,1':1,'13,1':1},t:'每隔 4 欄一個：第 1、5、9、13 欄'}]},
   {p:'圖上有 4 個 Beeper，中間只有 3 段路。「補一根、走到下一根」做 3 輪以後，Karel 站在第 4 根柱子底下，那一根還沒補。'},
   {ask:'換成 5 根柱子，從第一根走到最後一根，要走幾段？',figs:[{W:17,H:1,k:[1,1,0],b:{'1,1':1,'5,1':1,'9,1':1,'13,1':1,'17,1':1},t:'5 根柱子的位置'}],a:'4 段。5 根柱子中間有 4 個間隔。'}]},
  {h:'不要把柱子的數量寫死',body:[
   {p:'這一題有兩張地圖，一張 4 根柱子，一張 5 根。寫死「重複 4 次」，換一張圖就錯了。'},
   {p:'兩張圖有一個地方一樣：最後一根柱子的右邊就是牆。所以站在柱子底下、面向東的時候，Karel 可以問什麼？'}]}],
 bugs:[
  {h:'補完柱子，沒有回到底列',body:[{figs:[{W:13,H:8,k:[1,5,0],b:{...fill(13,5,(x)=>x===1),'5,1':1,'5,2':1,'5,4':1,'13,1':1,'13,3':1,'13,5':1},w:ARCH,t:'停在柱子頂端就往東走'}]},{p:'下一根柱子要從底部開始補。先走回底列，轉回面向東，再往下一根走。'}]},
  {h:'已經有的又放一個',body:[{figs:[{W:1,H:5,k:[1,5,1],b:{'1,1':1,'1,2':1,'1,3':1,'1,4':2,'1,5':2},t:'本來就有的兩格變成 2 個'}]},{p:'第 4、5 格本來就有。放之前沒有先問，就會多放。'}]},
  {h:'最後一根沒有補',body:[{figs:[{W:13,H:8,k:[13,1,0],b:{...fill(13,5,x=>x===1||x===5||x===9),'13,1':1,'13,3':1,'13,5':1},w:ARCH,t:'走到最後一根，程式就結束了'}]},{p:'和第 3 節的「最後一格」是同一件事。迴圈結束以後，看看還有沒有事沒做完。'}]}],
 try:{map:{W:4,H:3},text:'用按鈕做一次 `mark_above()`：左轉、前進、放一個、左轉兩次、前進、左轉。做完以後，你有沒有回到同一格、面向東？再走一步，能不能馬上再做一次？'},
 quiz:{q:'5 根柱子，每兩根中間要走 4 步。\n從第一根的底部走到最後一根的底部，一共走幾步？',figs:[{W:17,H:1,k:[1,1,0],b:{'1,1':1,'5,1':1,'9,1':1,'13,1':1,'17,1':1},t:'5 根柱子的位置'}],a:['16','16步'],hint:'先數有幾段路，再乘以 4。也可以看圖：從第 1 欄走到第 17 欄。'},
 task:{homework:true,text:'石柱上的石塊掉了一些。讓 Karel 把每一根柱子缺的地方補起來。兩張地圖都要通過。',
  rows:[['Karel','(1, 1)，面向東','底列最右邊，面向東'],['Beeper','有些格子有，有些沒有','每根柱子 5 格，每格剛好一個']],
  start:{W:13,H:8,k:[1,1,0],b:{'1,4':1,'1,5':1,'5,1':1,'5,2':1,'5,4':1,'13,1':1,'13,3':1,'13,5':1},w:ARCH},end:{k:[13,1,0],b:fill(13,5,x=>x%4===1)},
  rules:['第一根柱子在第 1 欄。從一根柱子往東走 4 步就是下一根，所以是第 1、5、9、13 欄。最後一根靠著右邊的牆。','每根柱子從第 1 列到第 5 列。第 5 列的上面就是牆。','已經有 Beeper 的格子不能再放。','第二張地圖有 5 根柱子，缺的格子也不一樣。'],
  steps:['先寫「補一根柱子」。`main()` 只呼叫它，看第 1 欄的 5 格是不是都是 1。','讓它結束時回到柱子底部，面向東。','再寫「走到下一根」，看 Karel 有沒有停在第 5 欄。','想好兩件事要輪流做到什麼時候，最後一根由誰來補。','按「全部測試」，兩張地圖一起跑。'],
  checks:['每根柱子 5 格，數字都是 1','Karel 停在底列最右邊，面向東','兩張地圖都通過，柱子的數量沒有寫死',...STYLE]},
 reflect:'你的程式怎麼知道已經是最後一根柱子？如果柱子變成 10 根，需要改哪一行？'},

{title:'棋盤鋪點',file:'CheckerboardKarel',source:'作業一 · 第 3 題',concept:'測試單列、單欄和奇偶寬度',
 goal:'這一題的指令都學過了，難的是想法。重點是先在紙上走一次，再拆成小函式，最後用大小不同的地圖測試。',
 teach:[
  {h:'這一題用得到什麼',body:[
   {cols:['學過的','在哪一節','這一題怎麼用'],rows:[['`while front_is_clear()`','第 3 節','地圖寬度不一定，走到底為止'],['問一次只走一步','第 3 節','隔一格放一個的時候，容易撞牆'],['`if`、`else`、`on_beeper()`','第 3 節','看腳下有沒有，再決定做什麼'],['左手邊、右手邊','第 4 節','走到牆邊，問上面還有沒有路'],['拆成函式','第 2 節','鋪一列、換到上面一列，分開寫']]}]},
  {h:'棋盤是什麼樣子',body:[
   {figs:[{W:4,H:3,b:fill(4,3,chess),t:'4 欄 3 列'},{W:3,H:3,b:fill(3,3,chess),t:'3 欄 3 列'}]},
   {list:['左下角一定有一個 Beeper。','左右相鄰的兩格，一格有、一格沒有。','上下相鄰的兩格，也是一格有、一格沒有。']},
   {ask:'5 格寬的地圖，底列已經鋪好了。上面打問號的五格，哪幾格要放？',figs:[{W:5,H:2,b:{'1,1':1,'3,1':1,'5,1':1},q:[[1,2],[2,2],[3,2],[4,2],[5,2]]}],a:'第 2 格和第 4 格。上面一列要和底列剛好相反。'}]},
  {h:'看腳下，再決定做什麼',body:[
   {p:'Karel 不會記得剛才放了沒有，可是它可以看腳下。同一份程式，腳下不一樣，結果就不一樣。'},
   {code:'def main():\n    if on_beeper():\n        turn_left()\n    else:\n        move()',map:{W:3,H:2,k:[1,1,0],b:{'1,1':1}},to:{k:[1,1,1],b:{'1,1':1}},end:'腳下有，所以左轉'},
   {code:'def main():\n    if on_beeper():\n        turn_left()\n    else:\n        move()',map:{W:3,H:2,k:[1,1,0]},to:{k:[2,1,0]},end:'腳下沒有，所以往前走'}]},
  {h:'最需要想的一格：換到上面一列',body:[
   {figs:[{W:4,H:2,k:[4,1,0],b:{'1,1':1,'3,1':1},q:[[4,2]],t:'4 格寬，走到底列盡頭'},{W:3,H:2,k:[3,1,0],b:{'1,1':1,'3,1':1},q:[[3,2]],t:'3 格寬，走到底列盡頭'}]},
   {p:'打問號的那一格要不要放？兩張圖的答案不一樣。先用棋盤的規則想出答案，再想 Karel 可以看什麼來決定。'},
   {ask:'兩張圖打問號的那一格，各要放還是不放？',a:'照棋盤的規則：4 格寬的要放，3 格寬的不放。所以每次換列，第一格放不放可能不一樣。'}]},
  {h:'哪幾張地圖最特別',body:[
   {figs:[{W:6,H:1,k:[1,1,0],t:'只有一列'},{W:1,H:4,k:[1,1,0],t:'只有一欄'},{W:1,H:1,k:[1,1,0],t:'只有一格'}]},
   {cols:['地圖','要注意什麼'],rows:[['只有一列','鋪完就結束，上面沒有路'],['只有一欄','一開始前面就是牆，每一列只有一格'],['只有一格','不能往前走，也不能往上走，但是那一格要放'],['寬度是單數或雙數','一列的最後一格，有時候要放，有時候不放']]}]}],
 bugs:[
  {h:'一開始就往前走',body:[{code:'def main():\n    put_beeper()\n    move()',map:{W:1,H:3,k:[1,1,0]},to:{k:[1,1,0],b:{'1,1':1}},crash:'wall',end:'只有一欄，前面就是牆'},{p:'走之前沒有先問。平常的地圖不會錯，換到只有一欄的地圖就撞牆。'}]},
  {h:'每一列都從「放一個」開始',body:[{figs:[{W:4,H:3,b:fill(4,3,x=>x%2===1),t:'排成直條，上下相鄰的都有'}]},{p:'左右是對的，上下連在一起了。每一列的第一格放不放，要先想過才決定。'}]},
  {h:'問一次，走兩步',body:[{figs:[{W:4,H:1,k:[4,1,0],b:{'1,1':1,'3,1':1},dead:true,hit:[4,1,0],t:'4 格的路，在最後撞牆'}]},{p:'隔一格放一個，很容易寫成「問一次、走兩步」。寬度是單數時剛好沒事，雙數時就撞牆。'}]}],
 try:{map:{W:4,H:3},text:'用按鈕把這張 4 欄 3 列的地圖鋪成棋盤。走到一列的盡頭時停一下，說出「接下來要去哪一格、面向哪裡、那一格要不要放」。做錯就按「重設練習」。'},
 quiz:{q:'一列有 7 格，從第 1 格開始，一格放、一格不放。\n一共要放幾個 Beeper？',figs:[{W:7,H:1,b:{'1,1':1},t:'第 1 格已經放好'}],a:['4','4個'],hint:'列出要放的格子：第 1、3、5、7 格。'},
 task:{homework:true,text:'從左下角開始，把整張地圖鋪成棋盤。同一份程式要通過八張大小不同的地圖。',
  rows:[['Karel','(1, 1)，面向東','停在哪裡、面向哪裡都可以'],['Beeper','地圖上沒有','鋪成棋盤，左下角一定有一個']],
  start:{W:8,H:8,k:[1,1,0]},end:{b:fill(8,8,chess)},
  rules:['每一格最多一個 Beeper。','地圖有大有小，寬度和高度都不能用數的。'],
  steps:['在紙上畫 4 欄 3 列和 3 欄 3 列，用筆尖當 Karel 各走一次。','先寫「鋪好一列」的函式，用只有一列的地圖 5 測試。','再寫「換到上面一列」。先說清楚開始和結束時，Karel 在哪裡、面向哪裡。','用地圖 1（8 × 8）測試雙數寬，再用地圖 4（7 × 7）測試單數寬。','最後換地圖 6（只有一欄）和地圖 7（只有一格）。','按「全部測試」，八張一起跑。'],
  checks:['左下角有 Beeper，左右、上下相鄰的都是一格有一格沒有','寬度是單數和雙數的地圖都對','只有一列、一欄、一格的地圖都對',...STYLE]},
 reflect:'哪一張地圖最先讓你的程式出錯？錯在哪一格？原因是什麼？'},

{title:'尋找中點',file:'MidpointKarel',source:'作業一 · 第 4 題',concept:'用環境保存資訊',
 goal:'這一題不能數格子，要用 Beeper 在地上做記號。重點是想清楚記號代表什麼，還有什麼時候該停。',
 teach:[
  {h:'這一題用得到什麼',body:[
   {cols:['學過的','在哪一節','這一題怎麼用'],rows:[['`while`、`not`、`on_beeper()`','第 3 節','走到有記號的地方'],['`if`、`else`','第 3 節','看現在的樣子，決定做什麼'],['向後轉、右轉','第 1、2 節','在兩邊來回走'],['只有一格的地圖','第 7 節','走之前要先問']]}]},
  {h:'這一題多一條規定：不能數',body:[
   {cols:['寫法','可以嗎？','說明'],rows:[['`n = 5`','不行','這是變數，用一個名字把數字記起來'],['`for i in range(3):`','不行','`for` 會數次數'],['`def walk(n):`','不行','括號裡的 `n` 也是在記數字'],['`while`、`if`、`else`、`not`','可以','只問 Karel 現在看到什麼'],['`def turn_around():`','可以','括號裡是空的']]},
   {p:'用了不行的寫法，Karel Lab 不會執行，會請你改用地上的記號。'},
   {p:'右轉也不能用 `for`。這一題要老實寫三行：'},
   {code:'def turn_right():\n    turn_left()\n    turn_left()\n    turn_left()\n\n\ndef main():\n    move()\n    turn_right()',map:{W:3,H:2,k:[1,2,0]},to:{k:[2,2,3]},end:'停在 (2, 2)，面向南'}]},
  {h:'把事情記在地上',body:[
   {p:'書看到一半，夾一張書籤，就不用背頁數。Karel 也可以這樣做：把 Beeper 放在地上當記號，走回來的時候再問腳下有沒有。'},
   {cols:['指令','當成記號來用'],rows:[['`put_beeper()`','在這一格做記號'],['`on_beeper()`','問「這一格有記號嗎？」'],['`pick_beeper()`','把記號收走']]},
   {code:'def main():\n    while not on_beeper():\n        move()',map:{W:6,H:1,k:[1,1,0],b:{'4,1':1}},to:{k:[4,1,0],b:{'4,1':1}},end:'走到有記號的那一格就停'},
   {p:'還沒踩到記號，就再走一步。Karel 不知道記號在第幾格，也找得到。'},
   {ask:'如果記號改放在第 6 格，`move()` 會做幾次？',figs:[{W:6,H:1,k:[1,1,0],b:{'6,1':1},t:'開始'}],a:'5 次。從第 1 格走到第 6 格要 5 步。程式一個字都不用改。'}]},
  {h:'中點在哪裡',body:[
   {figs:[{W:5,H:1,k:[3,1,0],b:{'3,1':1},t:'5 格：第 3 格'},{W:6,H:1,q:[[3,1],[4,1]],t:'6 格：第 3 或第 4 格，選一格'},{W:2,H:1,q:[[1,1],[2,1]],t:'2 格：哪一格都可以'},{W:1,H:1,k:[1,1,0],b:{'1,1':1},t:'1 格：就是那一格'}]},
   {p:'格數是單數，正中央只有一格。格數是雙數，中間有兩格，放哪一格都算對，可是只能放一個。'},
   {ask:'7 格的路，中點是第幾格？',figs:[{W:7,H:1,t:'7 格'}],a:'第 4 格。它的左邊有 3 格，右邊也有 3 格。'}]},
  {h:'先在紙上想，再寫程式',body:[
   {p:'題目的提示是：在兩端各放一個記號，一輪一輪往中間移。你也可以用別的方法，只要不數格子。'},
   {figs:[{W:5,H:1,b:{'1,1':1,'5,1':1},t:'5 格，兩端做了記號'},{W:6,H:1,b:{'1,1':1,'6,1':1},t:'6 格，兩端做了記號'}]},
   {p:'拿兩枚硬幣當記號，在紙上各走一次，回答這四個問題：'},
   {list:['把一個記號往中間移一格，Karel 要做哪幾件事？','Karel 怎麼知道另一個記號就在旁邊了？','兩個記號最後會變成什麼樣子？5 格和 6 格一樣嗎？','多出來的記號什麼時候收走？']}]}],
 bugs:[
  {h:'地上沒有記號，就一直往前走',body:[{code:'def main():\n    while not on_beeper():\n        move()',map:{W:4,H:1,k:[1,1,0]},to:{k:[4,1,0]},crash:'wall',end:'一直沒踩到記號，最後撞牆'},{p:'這個問句只看腳下，沒有看前面有沒有牆。用它之前，要確定前面真的有記號。'}]},
  {h:'記號沒有收乾淨',body:[{figs:[{W:5,H:1,k:[3,1,0],b:{'1,1':1,'3,1':1,'5,1':1},t:'中點對了，旁邊還有記號'}]},{p:'結束的時候，地上只能有中點那一個 Beeper。'}]},
  {h:'中點放了兩個',body:[{figs:[{W:5,H:1,k:[3,1,0],b:{'3,1':2},t:'兩個記號疊在同一格'}]},{p:'兩個記號走到同一格，數字會變成 2。題目只要 1 個。'}]},
  {h:'在 1 格的地圖撞牆',body:[{figs:[{W:1,H:1,k:[1,1,0],dead:true,hit:[1,1,0],t:'一開始前面就是牆'}]},{p:'只有一格時，左端和右端是同一格。往前走之前要先問。'}]}],
 try:{map:{W:5,H:1},text:'先走到第 5 格放一個記號，再回到第 1 格放一個記號。然後把兩個記號輪流往中間移，直到只剩第 3 格有 1 個。移的時候，說出你按了哪些按鈕。'},
 quiz:{q:'底列有 8 格。可以當中點的格子有幾格？',figs:[{W:8,H:1,t:'8 格'}],a:['2','2格','2個'],hint:'第 4 格和第 5 格都在中間。'},
 task:{homework:true,text:'在底列的正中央留下一個 Beeper，Karel 也停在那一格。四張地圖都要通過。',
  rows:[['Karel','(1, 1)，面向東','底列正中央，面向哪裡都可以'],['Beeper','地圖上沒有','只有正中央有一個']],
  start:{W:5,H:5,k:[1,1,0]},end:{k:[3,1,0],b:{'3,1':1}},
  rules:['不能用變數、不能用 `for`，函式的括號裡不能放東西。','過程中可以放很多 Beeper，結束前要收乾淨。','四張地圖都是正方形，底列各有 5 格、1 格、2 格、8 格。'],
  steps:['先在紙上用 5 格走通，把每一步用中文寫下來。','把中文的每一段變成一個函式，寫好開始和結束。','一次只寫一個函式，執行看看，再寫下一個。','地圖 1（5 格）通過以後，換地圖 4（8 格）。','最後換地圖 3（2 格）和地圖 2（1 格），再按「全部測試」。'],
  checks:['只有中點那一格有 Beeper，數字是 1','Karel 停在那個 Beeper 上','5 格、8 格、2 格、1 格都通過','沒有用變數、`for`，函式的括號裡都是空的',...STYLE]},
 reflect:'在 1 格和 2 格的地圖上，你的 `while` 為什麼會停下來？地上的 Beeper 幫 Karel 記住了什麼？'}
]

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const rich=s=>esc(s).replace(/`([^`]+)`/g,'<code>$1</code>')
const WAY='東北西南'
// 圖的文字說明，給讀螢幕的工具用，也給測試核對
const describe=m=>['地圖 '+m.W+' 欄 '+m.H+' 列',m.k&&'Karel 在 ('+m.k[0]+', '+m.k[1]+') 面向'+WAY[m.k[2]]+(m.dead?'，出錯停下來':''),Object.keys(m.b||{}).length&&'Beeper：'+Object.entries(m.b).map(([c,n])=>'('+c.replace(',',', ')+') '+n+' 個').join('、')].filter(Boolean).join('；')
// 畫法和 Karel Lab 的模擬世界（app.js 的 draw）一致：白底、灰格線、粗牆、黃色 Beeper、紫色 Karel；出錯時反白打叉、撞到的牆變紅
function map(m){
 const {W,H,k,b={},w=[],q=[],path,dead,hit}=m,n=Math.max(W,H)
 const fs=Math.max(.23,Math.min(.6,n*.038)),gap=fs*1.25+.26,num=n>6?.3:.22,cell=H===1&&n>10?40:n>10?26:n>6?42:44
 const side=([a,y,s])=>'M'+(a-s)+' '+(H-y)+(s?'h1':'v1')
 let s='<svg role="img" aria-label="'+esc(describe(m))+'" style="width:'+Math.round((W+gap+.2)*cell)+'px" viewBox="'+-gap+' -.13 '+(W+gap+.2)+' '+(H+gap+.2)+'"><rect width="'+W+'" height="'+H+'" rx=".06" fill="#fff" stroke="#8189a7" stroke-width=".045"/>'
 for(let i=1;i<W;i++)s+='<path d="M'+i+' 0v'+H+'" stroke="#dfe2ed" stroke-width=".022"/>'
 for(let i=1;i<H;i++)s+='<path d="M0 '+i+'h'+W+'" stroke="#dfe2ed" stroke-width=".022"/>'
 for(let i=1;i<=W;i++)s+='<text x="'+(i-.5)+'" y="'+(H+.16+fs)+'" font-size="'+fs+'" fill="#5f6780" text-anchor="middle">'+i+'</text>'
 for(let i=1;i<=H;i++)s+='<text x="'+-gap/2+'" y="'+(H-i+.5+fs*.35)+'" font-size="'+fs+'" fill="#5f6780" text-anchor="middle">'+i+'</text>'
 for(const [a,y] of q)s+='<rect x="'+(a-.86)+'" y="'+(H-y+.14)+'" width=".72" height=".72" rx=".1" fill="#fff8dc" stroke="#b98a1d" stroke-width=".035" stroke-dasharray=".1 .08"/><text x="'+(a-.5)+'" y="'+(H-y+.67)+'" font-size=".48" font-weight="bold" fill="#8a6100" text-anchor="middle">?</text>'
 for(const v of w)s+='<path d="'+side(v)+'" stroke="#333851" stroke-linecap="round" stroke-width=".094"/>'
 let under=''
 for(const c in b){
  const [a,y]=c.split(',').map(Number),here=k&&k[0]===a&&k[1]===y,size=String(b[c]).length>1?.2:num
  const one='<g transform="translate('+(a-.5+(here?.29:0))+' '+(H-y+.5+(here?.29:0))+') scale('+(here?.72:1)+')"><path d="M0 -.26L.25 0 0 .26 -.25 0Z" fill="#ffc451" stroke="#df881b" stroke-width=".04"/><text y="'+size*.35+'" font-weight="bold" font-size="'+size+'" text-anchor="middle" fill="#764500">'+b[c]+'</text></g>'
  if(here)under=one;else s+=one
 }
 if(path){
  const p=path.map(([a,y])=>[a-.5,H-y+.5]),[ex,ey]=p.at(-1),[bx,by]=p.at(-2),dx=Math.sign(ex-bx),dy=Math.sign(ey-by)
  s+='<path d="M'+p.map(v=>v.join(' ')).join('L')+'" fill="none" stroke="#28644f" stroke-width=".07" stroke-linejoin="round" stroke-dasharray=".16 .1"/><path d="M'+(ex+dx*.24)+' '+(ey+dy*.24)+'L'+(ex-dy*.15)+' '+(ey+dx*.15)+'L'+(ex+dy*.15)+' '+(ey-dx*.15)+'Z" fill="#28644f"/>'
 }
 if(hit)s+='<path d="'+side(hit)+'" stroke="#e5484d" stroke-linecap="round" stroke-width=".13"/>'
 if(k)s+='<g transform="translate('+(k[0]-.5)+' '+(H-k[1]+.5)+') rotate('+-90*k[2]+')">'+(dead
  ?'<rect x="-.46" y="-.46" width=".92" height=".92" rx=".16" fill="#e5484d" opacity=".16"/><path d="M0 -.22V-.36" stroke="#333851" stroke-width=".045"/><circle cy="-.35" r=".058" fill="#fff" stroke="#333851" stroke-width=".025"/><rect x="-.34" y="-.22" width=".64" height=".51" rx=".15" fill="#fff" stroke="#333851" stroke-width=".035"/><rect x="-.24" y="-.125" width=".45" height=".26" rx=".09" fill="#fff" stroke="#333851" stroke-width=".025"/><path d="M-.145 -.045l.09 .09M-.055 -.045l-.09 .09M.039 -.045l.09 .09M.129 -.045l-.09 .09" stroke="#e5484d" stroke-width=".035" stroke-linecap="round"/><path d="M.345 -.114L.48 0 .345 .114Z" fill="#fff" stroke="#333851" stroke-width=".025"/>'
  :'<rect x="-.46" y="-.46" width=".92" height=".92" rx=".16" fill="#7655ed" opacity=".09"/><path d="M0 -.22V-.36" stroke="#5035af" stroke-width=".045"/><circle cy="-.35" r=".058" fill="#8b64fb"/><rect x="-.34" y="-.22" width=".64" height=".51" rx=".15" fill="#7051e5" stroke="#4c37ac" stroke-width=".025"/><rect x="-.24" y="-.125" width=".45" height=".26" rx=".09" fill="#292352"/><g fill="#fff"><circle cx="-.10" r=".045"/><circle cx=".084" r=".045"/></g><path d="M.345 -.114L.48 0 .345 .114Z" fill="#4d33b3"/>')+'</g>'
 return s+under+'</svg>'
}
// 例子跑完的圖：沿用開始那張的大小和牆，換上結果
const result=e=>{
 if(e.loop)return {...e.map,t:'結果：'+e.end}
 const m={...e.map,b:undefined,...e.to,t:'結果：'+e.end,dead:!!e.crash}
 if(e.crash==='wall'){const [x,y,d]=m.k;m.hit=[[x,y,0],[x,y,1],[x-1,y,0],[x,y-1,1]][d]}
 return m
}
const after=t=>({W:t.start.W,H:t.start.H,w:t.start.w,t:'結束',...t.end})
const figs=list=>'<div class="figs">'+list.map(m=>'<figure>'+map(m)+(m.t?'<figcaption>'+esc(m.t)+'</figcaption>':'')+'</figure>').join('')+'</div>'
const table=(cols,rows)=>'<div class="scroll"><table><thead><tr>'+cols.map(c=>'<th>'+rich(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((c,i)=>i?'<td>'+rich(c)+'</td>':'<th>'+rich(c)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>'
const block=e=>e.ask?'<div class="ask"><p><b>先想再看</b>　'+rich(e.ask)+'</p>'+(e.code?'<pre>'+esc(e.code)+'</pre>':'')+(e.figs?figs(e.figs):'')+'<details><summary>看答案</summary><p>'+rich(e.a)+'</p></details></div>'
 :e.code?(e.map?'<div class="ex"><pre>'+esc(e.code)+'</pre>'+figs([{...e.map,t:'開始'},result(e)])+'</div>':'<pre>'+esc(e.code)+'</pre>')
 :e.p?'<p>'+rich(e.p)+'</p>'
 :e.list?'<ul>'+e.list.map(s=>'<li>'+rich(s)+'</li>').join('')+'</ul>'
 :e.figs?figs(e.figs):table(e.cols,e.rows)
const blocks=a=>a.map(block).join('')

function start(){
const by=id=>document.getElementById(id)
let current=0,x,y,d,dots,log
const memos={},ticks={}
const room=()=>units[current].try.map
// 和 engine.py 的 blocked 同一個算法：走出地圖或中間有牆就不能走
const blocked=k=>{
 const {W,H,w=[]}=room(),[a,b]=[[1,0],[0,1],[-1,0],[0,-1]][k%4]
 return x+a<1||x+a>W||y+b<1||y+b>H||w.some(v=>v[0]===x+Math.min(0,a)&&v[1]===y+Math.min(0,b)&&v[2]===k%2)
}
function render(message=''){
 by('grid').innerHTML=map({...room(),k:[x,y,d],b:Object.fromEntries(Object.entries(dots).filter(v=>v[1]))})
 const here=dots[x+','+y]||0,yes=v=>v?'是':'不是'
 by('state').textContent=(message&&message+'　')+'('+x+', '+y+') 朝'+WAY[d]+'，腳下 '+here+' 個'
 by('history').textContent=log.slice(-6).join('\n')
 const ask=[['front_is_clear()',!blocked(d)],...(current>2?[['left_is_clear()',!blocked(d+1)],['right_is_clear()',!blocked(d+3)]]:[]),['on_beeper()',here>0]]
 by('sense').innerHTML=current<2?'':table(['現在問 Karel','它會回答'],ask.map(([q,v])=>['`'+q+'`',yes(v)]))
}
function act(name){
 if(name==='reset'){x=1;y=1;d=0;dots={...room().b};log=[];render();return}
 const key=x+','+y
 if(name==='move'){
  if(blocked(d))return render('前方有牆，先轉向。')
  x+=[1,0,-1,0][d];y+=[0,1,0,-1][d]
 }else if(name==='turn_left')d=(d+1)%4
 else if(name==='pick_beeper'){
  if(!dots[key])return render('腳下沒有 Beeper，先移動或放一個。')
  dots[key]--
 }else dots[key]=(dots[key]||0)+(name==='repeat'?99:1)
 log.push(name==='repeat'?'for i in range(99):\n    put_beeper()':name+'()')
 render()
}
function show(n){
 current=n
 by('unit').value=n
 const u=units[n],t=u.task
 by('topic').textContent=u.title
 by('source').textContent=u.source||u.file
 by('concept').textContent=u.concept
 by('goal').innerHTML=rich(u.goal)
 by('teach').innerHTML=u.teach.map((s,i)=>'<section><h2>'+(i+1)+'　'+rich(s.h)+'</h2>'+blocks(s.body)+'</section>').join('')
 by('bugList').innerHTML=u.bugs.map(s=>'<h3>'+rich(s.h)+'</h3>'+blocks(s.body)).join('')
 by('tryText').innerHTML=rich(u.try.text)
 by('question').textContent=u.quiz.q
 by('quizFigs').innerHTML=u.quiz.figs?figs(u.quiz.figs):''
 by('taskName').textContent=(t.homework?u.source.replace(' · ','')+'：':'今天的題目：')+u.title
 by('taskBody').innerHTML='<p>'+rich(t.text)+'</p>'+(t.homework&&HOMEWORK?'<p>'+rich(HOMEWORK)+'</p>':'')+table(['','開始','結束'],t.rows)
  +figs([{...t.start,t:'開始'+(t.more?'（地圖 1）':'')},...(t.more||[]),after(t)])
  +(t.rules?'<h3>規定</h3>'+block({list:t.rules}):'')
  +'<h3>一步一步試</h3><ol>'+t.steps.map(s=>'<li>'+rich(s)+'</li>').join('')+'</ol>'
  +'<h3>交之前，自己檢查</h3><div class="checks">'+t.checks.map((s,i)=>'<label><input type="checkbox" data-i="'+i+'"'+(ticks[n]?.[i]?' checked':'')+'><span>'+rich(s)+'</span></label>').join('')+'</div>'
 by('reflect').innerHTML=rich(u.reflect)
 by('answer').value=by('feedback').textContent=''
 by('memo').value=memos[n]||''
 by('memoPrint').textContent=by('memo').value
 by('mine').hidden=true
 by('buttons').querySelector('[data-step=repeat]').hidden=n!==1
 document.title='Karel '+(n+1)+' · '+u.title
 act('reset')
}
by('buttons').onclick=e=>{if(e.target.dataset.step)act(e.target.dataset.step)}
by('jump').onclick=e=>{if(e.target.dataset.go)by(e.target.dataset.go).scrollIntoView({block:'start'})}
by('taskBody').onchange=e=>{if(e.target.dataset.i)(ticks[current]??={})[e.target.dataset.i]=e.target.checked}
by('memo').oninput=e=>by('memoPrint').textContent=memos[current]=e.target.value
by('quiz').onsubmit=e=>{
 e.preventDefault()
 // 全形數字和括號、多打的空白都算對；問函式名稱時，多寫一對括號也算對
 const value=by('answer').value.normalize('NFKC').replace(/\s/g,''),{a,hint}=units[current].quiz
 by('feedback').textContent=a.includes(value)||a.includes(value.replace(/\(\)$/,''))?'答對了！請再說明理由。':'再想想。'+hint
}
by('print').onclick=()=>window.print()
units.forEach((u,i)=>by('unit').add(new Option((i+1)+' · '+u.title,i)))
by('unit').onchange=e=>show(+e.target.value)
const n=Number(new URLSearchParams(location.search).get('task'))
show(units[n]?n:0)
// 從作業打開（&at=task）：直接捲到題目說明，觀念往上捲就看得到
const at=new URLSearchParams(location.search).get('at')
if(at&&by(at))by(at).scrollIntoView({block:'start'})
if(parent!==window){
 by('unit').disabled=true
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==parent||e.data?.kind!=='review'||typeof e.data.code!=='string')return
  by('program').textContent=e.data.code
  by('score').textContent=e.data.result
  by('mine').hidden=false
 })
 parent.postMessage({kind:'notesReady'},location.origin)
}
}
if(typeof document!=='undefined')start()
