// 依 SC001 課堂範例的概念順序重新設計。範例與正式任務分開。
const units=[
 ['登上階梯','StepUp','讀懂 main() 與縮排',
 'Karel 每次只做一個動作。Python 用 def 定義函式，冒號下面縮排的程式屬於這個函式。# 後面是給人看的註解。實驗室會自動呼叫 main()，先從這裡開始讀。',
 'def main():\n    # 先向東，再向北\n    move()\n    turn_left()\n    move()',
 '從 (1, 1) 朝東出發，照上面三行依序按按鈕。你會停在 (2, 2) 朝北嗎？',
 'def main___:\n    move()\nmain 後面、冒號前面，還要補上什麼？','()','要放一對空括號。','用左轉組合出右轉。接著試試「前進、撿取、左轉、前進、放置」，哪些指令會改變座標？'],
 ['修補坑洞','PotholeFilling','讓一個函式只做一件事',
 '先描述進坑前的位置和方向，再描述出坑後應該在哪裡。這就是函式的前置與後置條件。把進坑、填補、出坑分開測試，主程式只需決定何時呼叫它們。',
 'def add_markers():\n    for i in range(99):\n        put_beeper()\n\ndef main():\n    add_markers()',
 '按一次下面的「執行 99 次放置」，再按一次，看看腳下的數量怎麼變。今天的基本題每個坑只放 1 個；每個坑放 99 個是挑戰二。',
 'for i in range(___):\n    turn_left()\n最少左轉幾次，會和右轉一次相同？','3','每次轉 90 度。','三個坑，每個坑放 99 個，一共放幾個？寫成程式時，哪一個 for 管「三個坑」，哪一個 for 管「放 99 個」？'],
 ['沿路補點','BeeperRowAdv','判斷一次與反覆判斷',
 'if 在執行到這行時檢查一次，while 會在每輪開始前再檢查。若起點就在牆邊，迴圈可能一次都不執行。檢查前方能走一步，不代表能走兩步。',
 'def main():\n    while front_is_clear():\n        move()',
 '一條路有 4 格，從第一格走到盡頭只會移動 3 次。若只在移動之前補 Beeper，哪一格會漏掉？',
 'while ___():\n    move()\n填入判斷前方是否暢通的函式名稱。','front_is_clear','觀察方向是 front，暢通是 clear。','地圖只有一格時，while front_is_clear() 裡面的事會做幾次？那一格檢查到了嗎？「停不下來」和「少做一次」的原因有什麼不同？'],
 ['跨欄挑戰','SteepleChase','判斷的時間點會改變答案',
 'front_is_clear()、left_is_clear() 和 right_is_clear() 都以 Karel 當下朝向為準。兩個連續的 if 分開判斷。把第二個 if 縮排進第一個，只有外層條件成立時才會判斷內層。',
 'def main():\n    if front_is_clear():\n        move()\n    if on_beeper():\n        pick_beeper()',
 '重設練習後照程式操作。第二個 if 檢查的是出發格還是抵達格？若起點前方有牆呢？',
 'if ___():\n    pick_beeper()\n填入檢查腳下有沒有 Beeper 的函式名稱。','on_beeper','要檢查的是腳下的 Beeper。','爬到比牆高的時候，Karel 面向哪裡？這時候它的哪一邊應該可以走？'],
 ['取回報紙','作業一 · 第 1 題','用位置和方向銜接函式','把出門和回家寫成兩個函式。先想像第一個函式結束時的位置、朝向及報紙狀態，再設計第二個函式。','def turn_back():\n    turn_left()\n    turn_left()','轉身後座標會改變嗎？這個函式有沒有改動地上的 Beeper？','def ___():\n    pass\n實驗室自動呼叫的主函式名稱是什麼？','main','主程式通常稱為 main。','用一句註解寫出去程結束的狀態。回家後要用哪個動作放下報紙？'],
 ['修復石柱','作業一 · 第 2 題','補缺口前先檢查','修好一根柱子後，先回到底列再決定要不要繼續。讓每輪的開始位置與方向符合相同規則。','def mark_empty():\n    if not on_beeper():\n        put_beeper()','在同一格連續執行兩次這個函式，最後會有幾個 Beeper？','if ___ on_beeper():\n    put_beeper()\n缺少哪個表示否定的關鍵字？','not','把條件的真假反過來。','把地圖換成更多柱子，原本寫死的重複次數還適用嗎？'],
 ['棋盤鋪點','作業一 · 第 3 題','測試單列、單欄和奇偶寬度','從左下角開始交錯放 Beeper，先畫出下一格的狀態。相鄰兩格必須一空一有，左右、上下都要符合。下面的 ● 是有 Beeper，○ 是空格。','● ○ ● ○\n○ ● ○ ●\n● ○ ● ○','從底列右端往上走一格，那一格該空著還是有 Beeper？試著改成寬 3 格。','一列有 7 格，從第 1 格開始隔格放 Beeper，共有幾個？','4','列出第 1、3、5、7 格。','自己畫一張最小的地圖，讓「每列都從有 Beeper 開始」的程式出錯。它有幾格寬、幾列高？'],
 ['尋找中點','作業一 · 第 4 題','用環境保存資訊','這題不用 Python 變數。用 Beeper 記錄左右兩端的進度，試著讓尚未處理的範圍逐漸縮小。最後只保留一個中央點。下面的 ● 是有 Beeper，○ 是空格。','5 格　○ ○ ● ○ ○\n6 格　○ ○ ● ○ ○ ○\n或　　○ ○ ○ ● ○ ○','什麼時候兩個記號會重疊？什麼時候它們只會相鄰？','底列有 8 格，可以接受幾個不同的中點位置？','2','第 4 格和第 5 格都可以。','寫完以後再回來答：在 1 格和 2 格的地圖上，你的 while 為什麼會停下來？']
]
const by=id=>document.getElementById(id)
let current=0,x,y,d,dots,log
function render(message=''){
 const grid=by('grid')
 grid.replaceChildren()
 for(let j=3;j>0;j--)for(let i=1;i<=4;i++){
  const cell=document.createElement('span'),n=dots[i+','+j]||0
  if(i===x&&j===y)cell.textContent='→↑←↓'[d]
  if(n){const count=document.createElement('b');count.textContent=n;cell.append(count)}
  grid.append(cell)
 }
 by('state').textContent=message+'　('+x+', '+y+') 朝'+ '東北西南'[d]+'，腳下 '+(dots[x+','+y]||0)+' 個'
 by('history').textContent=log.slice(-6).join('\n')
}
function act(name){
 if(name==='reset'){x=1;y=1;d=0;dots={'2,1':1};log=[];render();return}
 const key=x+','+y
 if(name==='move'){
  const a=x+[1,0,-1,0][d],b=y+[0,1,0,-1][d]
  if(a<1||a>4||b<1||b>3)return render('前方有牆，先轉向。')
  x=a;y=b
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
 const row=units[n]
 for(const [i,id] of ['topic','source','concept','explain','example','check','question'].entries())by(id).textContent=row[i]
 by('reflect').textContent=row[9]
 by('answer').value=by('feedback').textContent=''
 by('memo').value=memos[n]||''
 by('memoPrint').textContent=by('memo').value
 by('mine').hidden=true
 by('buttons').querySelector('[data-step=repeat]').hidden=n!==1
 document.title='Karel '+(n+1)+' · '+row[0]
 act('reset')
}
const memos={}
by('buttons').onclick=e=>{if(e.target.dataset.step)act(e.target.dataset.step)}
by('memo').oninput=e=>by('memoPrint').textContent=memos[current]=e.target.value
by('quiz').onsubmit=e=>{
 e.preventDefault()
 const value=by('answer').value.trim().replace(/[（）]/g,s=>s==='（'?'(':')')
 const answer=units[current][7]
 by('feedback').textContent=value===answer?'答對了！請再說明理由。':'再想想。'+units[current][8]
}
by('print').onclick=()=>window.print()
units.forEach((row,i)=>by('unit').add(new Option((i+1)+' · '+row[0],i)))
by('unit').onchange=e=>show(+e.target.value)
const n=Number(new URLSearchParams(location.search).get('task'))
show(units[n]?n:0)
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
