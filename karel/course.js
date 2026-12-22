const lessons=[
 ['登上階梯','StepUp','撿起前方的 Beeper，爬上階梯，在 (4, 2) 放下它。最後走到 (5, 2)，面向東方。','想想看，連續左轉三次，等於往哪邊轉？','StepUp'],
 ['修補坑洞','PotholeFilling','在底列第 2、4、6 格各放一個 Beeper。最後停在 (7, 2)，面向東方。','把下坑、放置、回到路面寫成一個 fill_hole()。','PotholeFilling'],
 ['沿路補點','BeeperRowAdv','讓每一格剛好有一個 Beeper。已有的點不能重複放置，試著一次通過三張圖。','while 結束後，最後一格有檢查嗎？','BeeperRowAdv BeeperRowAdv2 MoveToTheEnd'],
 ['跨欄挑戰','Steeplechase','跨越高低不同的牆，抵達底列最右邊的 (12, 1)，面向東方。不要留下 Beeper。','先向北爬到右方暢通，越過後再下到地面。可使用地圖上方的空間。','Steeplechase'],
 ['取回報紙','CollectNewspaperKarel','從家門出去拿報紙，帶回 (3, 4) 放下，面向東方。請分成去程、回程兩個函式，並寫註解。','先找到牆上缺口，再考慮回程的方向。函式與註解由老師檢閱。','CollectNewspaperKarel'],
 ['修復石柱','StoneMasonKarel','從第 1 欄開始，每隔 4 欄補齊一根高 5 格的柱子，每格恰好一點。最後停在右下角朝東。','修好一根柱子後先回到底列，檢查是否還有下一根。','StoneMasonKarel StoneMasonKarelTest'],
 ['棋盤鋪點','CheckerboardKarel','從左下角開始交錯放置 Beeper，讓相鄰兩格只有一格有點。終點和方向不限。','先試只有一列的圖，再看換列時如何決定第一格。','CheckerboardKarel Checkerboard3x5 Checkerboard6x5 Checkerboard7x7 Checkerboard1x8 Checkerboard8x1 Checkerboard1x1 Checkerboard40x40'],
 ['尋找中點','MidpointKarel','底列中央只留一個 Beeper，Karel 停在該點。偶數寬可選兩個中點之一。請勿使用變數。','從兩端各放一個標記，逐輪向內移動，想想何時會相遇。','MidpointKarel Midpoint1 Midpoint2 Midpoint8']
].map(([title,file,goal,hint,list,body])=>({title,file,goal,hint,maps:list.split(' '),code:'def main():\n    '+(body||'# 在這裡寫下你的指令\n    pass')+'\n'}))
// 挑戰題：掛在某一節的基本題下面，從課堂平台開啟時才會出現分頁（基本題通過後依序打開）。
// 代號固定是 c1、c2，和平台那一頁的 challenges 數目對應。check 是過關條件，引擎照它判定：
//   beepers 是「哪幾格要有幾個」（沒寫到的格子都要是 0 個）；end 是最後的 [欄, 列, 方向]，方向 0 東 1 北 2 西 3 南，
//   只寫 [欄, 列] 就不管方向，整個不寫就不管停在哪裡；maxLines 是行數上限（不算註解和空行）。
//   有好幾張地圖、每張的答案不一樣時，check 寫成陣列，順序和 maps 一樣，一張地圖一份。
const extra=(i,list)=>lessons[i].extra=list.map(c=>({code:lessons[i].code,...c}))
extra(0,[
 {id:'c1',title:'來回一趟',file:'RoundTrip',maps:['StepUp'],
  goal:'和基本題同一張地圖。先把 Beeper 送到 (4, 2)，再走回起點 (1, 1)，面向東方。結束時地圖上只有 (4, 2) 有一個 Beeper。',
  hint:'先定義自己的 turn_right()，之後要右轉只要寫一行。回程就是把去程倒過來：去的時候最後走的那一段，回來的時候最先走。',
  check:{beepers:{'4,2':1},end:[1,1,0]}},
 {id:'c2',title:'斜斜放三個',file:'Diagonal',maps:['3x3'],
  goal:'一張 3 × 3 的空地圖，沒有 Beeper 可以撿。在 (1, 1)、(2, 2)、(3, 3) 各放一個 Beeper，排成一條斜線。最後停在哪裡、面向哪裡都可以。',
  hint:'把「放一個，再走到右上那一格」寫成一個函式，然後重複使用。放完最後一個之後，還需要再走嗎？',
  check:{beepers:{'1,1':1,'2,2':1,'3,3':1}}}
])
extra(1,[
 {id:'c1',title:'坑變多了',file:'MorePotholes',maps:['RegularPotholes'],
  goal:'路變長了，坑也從三個變成五個，在第 2、4、6、8、10 格。每個坑各放一個 Beeper，最後停在 (11, 2)，面向東方。',
  hint:'坑和坑之間的距離和基本題一樣，所以「補一個坑」的函式可以原封不動拿來用。要改的只有一個地方：同樣的事要重複幾次？',
  check:{beepers:{'2,1':1,'4,1':1,'6,1':1,'8,1':1,'10,1':1},end:[11,2,0]}},
 {id:'c2',title:'每個坑放 99 個',file:'Potholes99',maps:['PotholeFilling'],
  goal:'回到基本題的地圖，但這次每個坑要放 99 個 Beeper，最後一樣停在 (7, 2)，面向東方。程式不能超過 30 行（不算註解和空行）。',
  hint:'put_beeper() 寫 99 行一定超過行數。同一件事要做很多次的時候，可以用什麼？先把「放 99 個」做成一個函式，補坑的時候再呼叫它。執行前把速度調成 10× 或「瞬間」，看結果比較快。',
  check:{beepers:{'2,1':99,'4,1':99,'6,1':99},end:[7,2,0],maxLines:30}}
])
extra(2,[
 {id:'c1',title:'一路撿乾淨',file:'CleanUp',maps:['1x8RandomBeepers','1x8RandomBeepers2'],
  goal:'路上散著幾個 Beeper，兩張地圖散的位置不一樣。把路上的 Beeper 全部撿起來，最後停在最右邊的 (8, 1)，面向東方。同一份程式要通過兩張地圖。',
  hint:'沒有 Beeper 的格子硬要撿，程式會出錯停下來，所以撿之前先問一句。寫好之後按「全部測試」：第一格和最後一格都檢查到了嗎？',
  check:{beepers:{},end:[8,1,0]}},
 {id:'c2',title:'通通反過來',file:'FlipRow',maps:['1x8RandomBeepers','1x8RandomBeepers2'],
  goal:'把整條路反過來：原本有 Beeper 的格子要撿走，原本沒有的格子要放一個。最後停在哪裡都可以。同一份程式要通過兩張地圖。',
  hint:'每一格只做一件事：撿，或是放。如果連續寫兩個 if，剛放下去的會不會馬上又被撿走？想想「二選一」該怎麼寫。',
  check:[{beepers:{'1,1':1,'3,1':1,'6,1':1,'7,1':1,'8,1':1}},{beepers:{'2,1':1,'4,1':1,'5,1':1,'6,1':1}}]}
])
extra(3,[
 {id:'c1',title:'繞場一圈',file:'Lap',maps:['3x3','Checkerboard6x5'],
  goal:'沿著牆繞空地一圈，在四個角落各放一個 Beeper，最後回到起點 (1, 1)，面向東方。兩張地圖大小不一樣，同一份程式都要通過。',
  hint:'每一邊有幾格不要用數的，讓 Karel 自己問「前面還有路嗎」。走到牆邊就左轉，這件事要做幾次才會回到原點？',
  check:[{beepers:{'1,1':1,'3,1':1,'3,3':1,'1,3':1},end:[1,1,0]},{beepers:{'1,1':1,'5,1':1,'5,6':1,'1,6':1},end:[1,1,0]}]},
 {id:'c2',title:'有坑才補',file:'AnyPotholes',maps:['AllPotholes1','AllPotholes2'],
  goal:'這條路的坑沒有固定位置，有些坑已經補過了（坑裡有一個 Beeper）。讓每個坑都剛好有一個 Beeper：空的坑補一個，補過的不能再放。最後停在哪裡都可以。同一份程式要通過兩張地圖。',
  hint:'Karel 面向東走在路面上，坑會在它的右手邊。哪一個判斷指令可以問「右邊有沒有路」？下到坑裡之後，放之前再問一句。別忘了第一格和最後一格。',
  check:[{beepers:{'1,1':1,'3,1':1,'6,1':1,'7,1':1,'8,1':1}},{beepers:{'2,1':1,'3,1':1,'6,1':1,'7,1':1}}]}
])
// 課後任務：每節一題，下課後回家寫、回家交（從自己的課後任務連結打開才會出現）。格式和挑戰題一樣，代號固定是 hw。
// 用的都是現成的地圖；參考解答不放在這裡。check 多一個 noVars：和上課的中點題一樣不能用變數、for 和函式參數。
const homework=(i,c)=>lessons[i].homework={id:'hw',code:lessons[i].code,...c}
homework(0,{title:'搭一座拱門',file:'Arch',maps:['3x3'],
 goal:'一張 3 × 3 的空地圖。沿著左邊往上、橫過最上面、再沿著右邊往下，一路放 Beeper，排成一座拱門：(1, 1)、(1, 2)、(1, 3)、(2, 3)、(3, 3)、(3, 2)、(3, 1) 各一個。最後停在 (3, 1)，面向南方。',
 hint:'往上走到頂之後要右轉，走到右上角又要右轉，先定義自己的 turn_right()。每一邊都是「放一個、走一步」；放完最後一個之後，還需要再走嗎？',
 check:{beepers:{'1,1':1,'1,2':1,'1,3':1,'2,3':1,'3,3':1,'3,2':1,'3,1':1},end:[3,1,3]}})
homework(1,{title:'坑不一樣遠',file:'UnevenPotholes',maps:['TwoPotholes'],
 goal:'路上有兩個坑，在第 2 格和第 5 格，兩個坑離得不一樣遠。每個坑各放一個 Beeper，最後停在 (6, 2)，面向東方。',
 hint:'「補一個坑」的函式可以照課堂上的寫法，開始和結束的樣子要寫清楚。兩個坑之間要多走幾步？這一次不能用同一個 for 重複，主程式要自己把中間的路走完。',
 check:{beepers:{'2,1':1,'5,1':1},end:[6,2,0]}})
homework(2,{title:'每格兩個',file:'TwoEach',maps:['BeeperRowAdv','BeeperRowAdv2','MoveToTheEnd'],
 goal:'和上課同樣的三張路況圖。這一次每一格最後都要剛好有兩個 Beeper：原本有一個的再放一個，原本沒有的放兩個。最後停在哪裡都可以。同一份程式要通過三張地圖。',
 hint:'每一格先問「腳下有 Beeper 嗎？」，答案是「是」和「不是」要做的事不一樣。走到最後一格時迴圈停下來了，那一格處理了嗎？',
 check:{beepers:{'1,1':2,'2,1':2,'3,1':2,'4,1':2,'5,1':2,'6,1':2,'7,1':2,'8,1':2}}})
homework(3,{title:'跨過去再跨回來',file:'SteeplechaseBack',maps:['Steeplechase'],
 goal:'和上課同一張跨欄地圖。先一道一道跨到最右邊的 (12, 1)，在那裡放一個 Beeper，證明你到過；再轉身一道一道跨回來，最後停在起點 (1, 1)，面向東方。地圖上只能有 (12, 1) 這一個 Beeper。',
 hint:'回程往北爬的時候，牆在 Karel 的左手邊還是右手邊？和去程一樣嗎？想想回程有哪幾個問句要換。',
 check:{beepers:{'12,1':1},end:[1,1,0]}})
// 第 5–8 節：上課的四題就是 SC001 作業一，課後任務改出變形題（2026-12-22 老師選的做法）
homework(4,{title:'繞到屋後',file:'NewspaperBackyard',maps:['CollectNewspaperKarel'],
 goal:'和上課同一張圖。出門拿到 (6, 3) 的報紙以後，不要從門口回家，改沿著房子外面繞到屋子西邊，把報紙放在 (2, 3)，最後面向東方，隔著牆對著家。一樣要分成幾個函式來寫，每個函式都寫註解。',
 hint:'先在紙上畫出路線：從報紙往北、往西、再往南。每一段寫成一個函式，開始和結束時 Karel 面向哪裡要寫清楚。繞過屋角時，牆在 Karel 的哪一邊？',
 check:{beepers:{'2,3':1},end:[2,3,0]}})
homework(5,{title:'拆除石柱',file:'StoneMasonClear',maps:['StoneMasonKarel','StoneMasonKarelTest'],
 goal:'和上課同樣的兩張石柱圖，這一次是拆除：把每一根柱子上的 Beeper 全部撿光，地圖上一個都不留。柱子上哪幾格有 Beeper 是隨機的，沒有 Beeper 的格子不能撿。最後停在底列最右邊，面向東方。同一份程式要通過兩張地圖。',
 hint:'一根柱子要從底爬到頂，每一格先問腳下有沒有 Beeper。爬到頂再回到底列，往東走 4 格就是下一根；最後一根的右邊是牆，Karel 怎麼知道拆完了？',
 check:[{beepers:{},end:[13,1,0]},{beepers:{},end:[17,1,0]}]})
// 反過來的棋盤：(1, 1) 空著，欄＋列是奇數的格子各一個
const flipped=(W,H)=>({beepers:Object.fromEntries(Array.from({length:W*H},(_,n)=>[n%W+1,(n/W|0)+1]).filter(([i,j])=>(i+j)%2).map(([i,j])=>[i+','+j,1]))})
homework(6,{title:'反過來的棋盤',file:'CheckerboardFlip',maps:['CheckerboardKarel','Checkerboard3x5','Checkerboard7x7','Checkerboard1x8','Checkerboard8x1'],
 goal:'和上課的棋盤相反：(1, 1) 要空著，從它旁邊那一格開始交錯放 Beeper，相鄰兩格還是只有一格有點。上課時有點的格子這次都要空著，空著的格子這次都要有一個。終點和方向不限。同一份程式要通過五張地圖。',
 hint:'先試只有一排的兩張圖（8 × 1 和 1 × 8）。換到下一列時，第一格要不要放，要看哪一格？',
 check:[flipped(8,8),flipped(5,3),flipped(7,7),flipped(8,1),flipped(1,8)]})
// 換一種方法找中點：偶數寬只算靠西的那一格（上課是兩格都可以），所以每張地圖的答案只有一個。
// bonus：做完以後最多再交幾種不同的方法，同一套條件判定，方法是不是真的不同由老師看程式（SC001 作業一的 extension）
const midpoint=W=>({beepers:{[((W+1)>>1)+',1']:1},end:[(W+1)>>1,1],noVars:true})
homework(7,{title:'換一種方法找中點',file:'MidpointAgain',maps:['MidpointKarel','Midpoint1','Midpoint2','Midpoint8'],bonus:4,
 goal:'和上課同一題：底列中點只留一個 Beeper，Karel 停在那一格，面向哪邊都可以，一樣不能用變數。不同的是：這一次要用和上課不一樣的方法；寬度是偶數時，一定要停在靠西邊的那一格。同一份程式要通過四張地圖。做完還想挑戰，可以再交最多四種不同的方法當加分。',
 hint:'幾個方向：兩端各放一個記號，一輪一輪往內收；先把整列鋪滿，再從兩頭輪流撿；地圖一定是正方形，走「往右一格、往上兩格」的階梯到頂，停的那一欄和寬度有什麼關係？偶數寬時你的方法停在哪一格，要怎麼調？',
 check:[midpoint(5),midpoint(1),midpoint(2),midpoint(8)]})
function parse(raw,name){
 let [start,size,...lines]=raw.trim().split(/\r?\n/).filter(s=>s.trim())
 let [y,x]=start.split('-').map(Number), W=+size.split(' ')[1],H=W
 let walls=[],points={}
 for(let l of lines){
 let [type,...v]=l.trim().split(/\s+/),[a,b,c]=v.map(Number)
 if(type==='beepers')points[b+','+a]=c
 else for(let i=b;i<=c;i++)walls.push(type==='eastwestwalls'?[i,a,1]:[a,i,0])
 }
 if(name.startsWith('Checkerboard')||name.startsWith('Midpoint')||['BeeperRowAdv','BeeperRowAdv2','MoveToTheEnd','3x3','1x8RandomBeepers','1x8RandomBeepers2'].includes(name)){
 W=walls.find(v=>!v[2])[0];H=walls.find(v=>v[2])[1]
 }
 if(name==='Steeplechase')H=13
 if(name.startsWith('StoneMason'))H=8
 if(name==='StepUp')H=4
 if(name==='PotholeFilling')H=4
 if(['RegularPotholes','AllPotholes1','AllPotholes2','TwoPotholes'].includes(name)){
 // 這幾張的外牆畫在地圖檔裡：寬度看最右邊那道直的牆；高度和基本題的坑洞圖一樣只留 4 列，上面用不到的空地和牆不畫
 W=Math.max(...walls.filter(v=>!v[2]).map(v=>v[0]));H=4
 walls=walls.filter(([a,b])=>a<=W&&b<=H)
 }
 return {W,H,walls,points,x,y,name}
}
