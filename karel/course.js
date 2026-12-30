const lessons=[
 ['登上階梯','StepUp','撿起前方的 Beeper，爬上階梯，在 (4, 2) 放下它。最後走到 (5, 2)，面向東方。','想想看，連續左轉三次，等於往哪邊轉？','StepUp'],
 ['修補坑洞','PotholeFilling','在底列第 2、4、6 格各放一個 Beeper。最後停在 (7, 2)，面向東方。','把下坑、放置、回到路面寫成一個 fill_hole()。','PotholeFilling'],
 ['沿路補點','BeeperRowAdv','讓每一格剛好有一個 Beeper。已經有的不能再放，試著一次通過三張圖。','while 結束後，最後一格有檢查嗎？','BeeperRowAdv BeeperRowAdv2 MoveToTheEnd'],
 ['跨欄挑戰','Steeplechase','跨越高低不同的牆，抵達底列最右邊的 (12, 1)，面向東方。不要留下 Beeper。','先向北爬到右方暢通，越過後再下到地面。可使用地圖上方的空間。最右邊也是牆，Karel 分不出來，所以先想好：到 (12, 1) 一共要往東幾格？','Steeplechase'],
 ['取回報紙','CollectNewspaperKarel','從家裡出門拿報紙，帶回 (3, 4) 放下，面向東方。去程和回程至少寫成兩個函式，並寫註解。','先找到牆上缺口，再考慮回程的方向。函式與註解由老師檢閱。','CollectNewspaperKarel'],
 ['修復石柱','StoneMasonKarel','柱子從第 1 欄開始，每往東走 4 步就有一根（第 1、5、9、13 欄…）。把每根柱子的第 1 到第 5 格補滿，每格剛好一個 Beeper。最後停在底列最右邊，面向東方。','修好一根柱子後先回到底列，檢查是否還有下一根。','StoneMasonKarel StoneMasonKarelTest'],
 ['棋盤鋪點','CheckerboardKarel','用 Beeper 鋪成棋盤：左下角要放一個，左右、上下相鄰的兩格，都是一格有、一格沒有。停在哪裡、面向哪裡都可以。','先試只有一列的圖，再看換列時如何決定第一格。','CheckerboardKarel Checkerboard3x5 Checkerboard6x5 Checkerboard7x7 Checkerboard1x8 Checkerboard8x1 Checkerboard1x1 Checkerboard40x40'],
 ['尋找中點','MidpointKarel','在底列正中央留下一個 Beeper，Karel 也停在那一格。格數是雙數時，中間兩格選哪一格都可以。不能用變數和 for，函式的括號裡也不要放東西。','從兩端各放一個標記，逐輪向內移動，想想何時會相遇。','MidpointKarel Midpoint1 Midpoint2 Midpoint8']
].map(([title,file,goal,hint,list,body])=>({title,file,goal,hint,maps:list.split(' '),code:'def main():\n    '+(body||'# 把 pass 刪掉，在這裡寫下你的指令\n    pass')+'\n'}))
// 挑戰題：掛在某一節的基本題下面，從課堂平台開啟時才會出現分頁（基本題通過後依序打開）。
// 代號依序是 c1、c2、c3、c4（最多四題），和平台那一頁的 challenges 數目對應。check 是過關條件，引擎照它判定：
//   beepers 是「哪幾格要有幾個」（沒寫到的格子都要是 0 個）；end 是最後的 [欄, 列, 方向]，方向 0 東 1 北 2 西 3 南，
//   只寫 [欄, 列] 就不管方向，整個不寫就不管停在哪裡；maxLines 是行數上限（不算註解和空行）；
//   noVars 是不能用變數、for 和函式參數。
//   有好幾張地圖、每張的答案不一樣時，check 寫成陣列，順序和 maps 一樣，一張地圖一份。
const extra=(i,list)=>lessons[i].extra=list.map(c=>({code:lessons[i].code,...c}))
extra(0,[
 {id:'c1',title:'來回一趟',file:'RoundTrip',maps:['StepUp'],
  goal:'和基本題同一張地圖。先把 Beeper 送到 (4, 2)，再走回起點 (1, 1)，面向東方。結束時地圖上只有 (4, 2) 有一個 Beeper。',
  hint:'先定義自己的 turn_right()，之後要右轉只要寫一行。還沒學過怎麼定義的話，按「Karel 指令手冊」，下面的「定義新指令」有寫法。回程就是把去程倒過來：去的時候最後走的那一段，回來的時候最先走。',
  check:{beepers:{'4,2':1},end:[1,1,0]}},
 {id:'c2',title:'斜斜放三個',file:'Diagonal',maps:['3x3'],
  goal:'一張 3 × 3 的空地圖，沒有 Beeper 可以撿。在 (1, 1)、(2, 2)、(3, 3) 各放一個 Beeper，排成一條斜線。最後停在哪裡、面向哪裡都可以。',
  hint:'把「放一個，再走到右上那一格」寫成一個函式，然後重複使用。函式怎麼寫，看「Karel 指令手冊」下面的「定義新指令」。放完最後一個之後，還需要再走嗎？',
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
  check:{beepers:{'2,1':99,'4,1':99,'6,1':99},end:[7,2,0],maxLines:30}},
 // 2026-12-30 老師說前兩題太簡單，加兩題：一題要想清楚「重複的一段」從哪裡切，一題每一層都不一樣長、轉彎方向還會換
 {id:'c3',title:'圍一圈',file:'Fence',maps:['CheckerboardKarel'],
  goal:'一張 8 × 8 的空地圖。沿著最外面一圈放 Beeper，圍成一個方框：外圈 28 格每一格剛好一個，裡面都不放。最後回到起點 (1, 1)，面向東方。程式不能超過 12 行（不算註解和空行）。',
  hint:'四個角落最容易出錯：一個角落同時屬於兩條邊，很容易放到兩個。先在紙上把 28 格分成四段，讓每一段的格數一樣、走法也一樣，而且沒有一格重複。分好以後，把一段寫成函式。',
  check:{beepers:Object.fromEntries(Array.from({length:64},(_,n)=>[n%8+1,(n>>3)+1]).filter(([a,b])=>a===1||a===8||b===1||b===8).map(([a,b])=>[a+','+b,1])),end:[1,1,0],maxLines:12}},
 {id:'c4',title:'疊金字塔',file:'Pyramid',maps:['Checkerboard7x7'],
  goal:'一張 7 × 7 的空地圖。用 Beeper 疊一座四層的金字塔，每一格放一個。最下面的第 1 列放滿 7 個，往上每一列左右各少一格：第 2 列 5 個，第 3 列 3 個，第 4 列只放中間 1 個。最後停在塔頂 (4, 4)，面向哪裡都可以。程式不能超過 35 行（不算註解和空行）。',
  hint:'一層往東放，下一層就可以往西放，不用每次走回左邊。放完一層要爬到上一層的第一格：往東走完要往哪邊轉？往西走完呢？這兩種爬法各寫一個函式，用註解寫清楚開始和結束時面向哪裡。每一層的最後一格放完，還需要往前走嗎？',
  check:{beepers:Object.fromEntries([[1,1,7],[2,2,6],[3,3,5],[4,4,4]].flatMap(([y,a,b])=>Array.from({length:b-a+1},(_,n)=>[(a+n)+','+y,1]))),end:[4,4],maxLines:35}}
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
// 第 5–8 節就是作業一的四題（課堂和回家寫的是同一份），後面接的挑戰題都要多一個新的想法，不是把基本題改幾個字：
// 第 5 節靠牆找路（不能數步數）、第 6 節用變數數數量、第 7 節三列一個循環、第 8 節換方法。
// steps 是基本題的小步驟，Lab 按「執行」或「全部測試」之後自己打勾。r 是每一張地圖最近一次的執行結果
//（順序和 maps 一樣，還沒跑過的是 undefined）：ok 通過沒、last 是最後的 [欄, 列, 方向, Beeper]、events 是每一步。
const addSteps=(i,list)=>lessons[i].steps=list.map(([text,done])=>({text,done}))
const all=(r,...n)=>n.every(i=>r[i]?.ok)
// 最後地圖上這幾格是不是都符合要的數目
const cellsAre=(run,cells,want)=>!!run?.last&&cells.every(([a,b])=>(run.last[3][a+','+b]||0)===want(a,b))
const column=(a,h)=>Array.from({length:h},(_,n)=>[a,n+1])
addSteps(4,[
 ['走到報紙那一格 (6, 3)',r=>!!r[0]?.events?.some(e=>e[0]===6&&e[1]===3)],
 ['撿起報紙',r=>!!r[0]?.events?.some(e=>e[5]==='pick_beeper')],
 ['帶著報紙回到 (3, 4)',r=>!!r[0]?.last&&!r[0].crash&&r[0].last[0]===3&&r[0].last[1]===4&&r[0].events.some(e=>e[5]==='pick_beeper')],
 ['放下報紙，面向東方',r=>all(r,0)]
])
extra(4,[
 {id:'c1',title:'換了房子',file:'AnyHouse',maps:['CollectNewspaperKarel','House2','House3'],
  goal:'報紙要送到不同的房子了。三張地圖的房子大小不一樣，東邊牆上的門也有高有低。Karel 都從屋裡的左上角出發，報紙都在門口外面那一格。撿起報紙，回到出發的那一格放下，面向東方。同一份程式要通過三張地圖，所以走幾步不能寫死。',
  hint:'不能數步數，就靠牆：一直走到前面是牆為止。碰到東邊的牆以後往下走，每走一格就問：東邊那一側有沒有路？回程想一想，屋子的左上角靠著哪兩面牆？先走到哪一面，再走到哪一面？',
  check:[{beepers:{'3,4':1},end:[3,4,0]},{beepers:{'2,6':1},end:[2,6,0]},{beepers:{'4,5':1},end:[4,5,0]}]}
])
addSteps(5,[
 ['第 1 欄補滿 5 格，每格一個',r=>cellsAre(r[0],column(1,5),()=>1)],
 ['走到第 5 欄，也補滿',r=>cellsAre(r[0],column(5,5),()=>1)],
 ['地圖 1 的四根柱子都補好',r=>cellsAre(r[0],[1,5,9,13].flatMap(a=>column(a,5)),()=>1)],
 ['停在底列最右邊，面向東方',r=>!!r[0]?.last&&!r[0].crash&&r[0].last[0]===13&&r[0].last[1]===1&&r[0].last[2]===0],
 ['全部測試：兩張地圖都通過',r=>all(r,0,1)]
])
// 石塊落到底：每根柱子的數量不變。counts 是第 1、5、9…欄各有幾個，照兩張地圖原本的石塊數出來的
const fallen=counts=>({beepers:Object.fromEntries(counts.flatMap((n,i)=>Array.from({length:n},(_,k)=>[(i*4+1)+','+(k+1),1]))),end:[(counts.length-1)*4+1,1,0]})
extra(5,[
 {id:'c1',title:'石塊掉下來',file:'FallingStones',maps:['StoneMasonKarel','StoneMasonKarelTest'],
  goal:'和基本題同樣的兩張圖，這次不補石塊，讓石塊往下掉：每根柱子原本有幾個 Beeper，就從第 1 格開始往上疊幾個，中間不留空格。例如第 1 欄的 Beeper 原本在第 4、5 格，掉下來就在第 1、2 格。有的柱子一個都沒有。最後停在底列最右邊，面向東方。同一份程式要通過兩張地圖。',
  hint:'每根柱子走兩趟。第一趟往上走，把 Beeper 全部撿起來，順便數有幾個：出發前寫 n = 0，每撿一個就寫 n = n + 1。回到底下以後，for i in range(n): 會剛好做 n 次。疊完要怎麼回到底列？',
  check:[fallen([2,3,0,3]),fallen([2,4,1,4,1])]}
])
const chess=(a,b)=>(a+b)%2?0:1
addSteps(6,[
 ['只有一列的地圖 5 鋪對了',r=>all(r,4)],
 ['地圖 1 的第 1、2 列都鋪對了',r=>cellsAre(r[0],Array.from({length:16},(_,n)=>[n%8+1,(n>>3)+1]),chess)],
 ['地圖 1（8 × 8）整張鋪好',r=>all(r,0)],
 ['寬度是單數也對（地圖 2、3、4）',r=>all(r,1,2,3)],
 ['只有一欄、一格和 40 × 40 也對，八張都通過',r=>all(r,0,1,2,3,4,5,6,7)]
])
// 斜條紋：欄減列是 3 的倍數才放。第 1 列放 1、4、7，往上一列整列往右移一格，三列一個循環
const stripes=(W,H)=>({beepers:Object.fromEntries(Array.from({length:W*H},(_,n)=>[n%W+1,(n/W|0)+1]).filter(([a,b])=>(a-b)%3===0).map(([a,b])=>[a+','+b,1]))})
extra(6,[
 {id:'c1',title:'斜條紋',file:'Stripes',maps:['CheckerboardKarel','Checkerboard3x5','Checkerboard7x7','Checkerboard1x8','Checkerboard8x1'],
  goal:'把棋盤換成斜條紋。第 1 列從第 1 格開始，每三格放一個（第 1、4、7 格）。每往上一列，整列往右移一格：第 2 列放第 2、5、8 格，第 3 列放第 3、6 格。移到第 4 列時，第 1 格又要放，所以第 4 列和第 1 列一樣（第 1、4、7 格）。停在哪裡、面向哪裡都可以。同一份程式要通過五張地圖。',
  hint:'先在紙上畫 5 格寬、4 列高的圖。每一列都從最左邊開始往東鋪，會比左右來回容易想。第 1、2、3 列的第一個各在第幾格？第 4 列又和哪一列一樣？往前走的每一步都要先問有沒有路。',
  check:[stripes(8,8),stripes(5,3),stripes(7,7),stripes(8,1),stripes(1,8)]}
])
addSteps(7,[
 ['地圖 1（5 格）：停在底列正中央',r=>!!r[0]?.last&&!r[0].crash&&r[0].last[0]===3&&r[0].last[1]===1],
 ['地圖 1：只留下正中央那一個 Beeper',r=>all(r,0)],
 ['地圖 4（8 格，雙數）也通過',r=>all(r,0,3)],
 ['最窄的 2 格和 1 格也通過',r=>all(r,0,1,2,3)]
])
// 換一種方法找中點：雙數寬只算靠西的那一格（基本題是兩格都可以），所以每張地圖的答案只有一個。
// 最多再交四種，條件都一樣（SC001 作業一的延伸）。fresh：和前面交過的程式一樣（只改函式名字、註解也算一樣）就不收；方法是不是真的不同，由老師看程式。
const midpoint=W=>({beepers:{[((W+1)>>1)+',1']:1},end:[(W+1)>>1,1],noVars:true})
extra(7,['換一種方法','第三種方法','第四種方法','第五種方法'].map((title,n)=>({
 id:'c'+(n+1),title,fresh:true,file:'MidpointMethod'+(n+2),maps:['MidpointKarel','Midpoint1','Midpoint2','Midpoint8'],
 goal:'一樣在底列正中央只留一個 Beeper，Karel 停在那一格。這次要換一種方法：Karel 知道「到中間了」的理由（例如：兩個記號碰在一起了），要和前面用過的都不同，只改名字或順序不算。在程式最上面用註解寫出你的方法，老師會看。\n注意：格數是雙數時，這次只能停靠左邊的那一格（2 格停第 1 格，8 格停第 4 格）。一樣不能用變數和 for，函式的括號裡也不要放東西。',
 hint:['四張地圖都是正方形，可以往上走。先往上走兩格，再往右走一格，一直重複，上面不夠兩格就停。這時 Karel 在第幾欄？最後要回到底列。',
  '基本題如果是在兩端各放一個記號、一輪一輪往內收，這次試試：先把整列鋪滿，再從兩頭輪流撿掉，最後剩下的是哪一格？',
  '上面的空地也可以放記號。從左下角斜斜往上放一排，再從右下角斜斜往上走，會碰到什麼？斜著走一格要分成往左、往上兩小步，每一小步都看看腳下有沒有記號。先往左還是先往上，雙數格的時候碰到的欄不一樣。碰到以後先回到底列，在中點放一個記號，再去收斜線上的記號。斜線上的每一個都要收，包括左下角那個。',
  '函式可以呼叫自己。往東走兩格，就呼叫自己一次；只剩一格時，走一格也要呼叫一次。走到牆邊先向後轉，之後每結束一次，就往回走一格。最後會停在哪裡？先用 5 格在紙上走一遍，再用 8 格走一遍。'][n],
 check:[midpoint(5),midpoint(1),midpoint(2),midpoint(8)]
})))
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
 if(['RegularPotholes','AllPotholes1','AllPotholes2'].includes(name)){
 // 這三張的外牆畫在地圖檔裡：寬度看最右邊那道直的牆；高度和基本題的坑洞圖一樣只留 4 列，上面用不到的空地和牆不畫
 W=Math.max(...walls.filter(v=>!v[2]).map(v=>v[0]));H=4
 walls=walls.filter(([a,b])=>a<=W&&b<=H)
 }
 return {W,H,walls,points,x,y,name}
}
/* 「看完成的樣子」用的目標：挑戰題照 check 畫；原本八題的過關條件寫在 engine.py，這裡寫成同一個意思，只拿來畫圖，不拿來判定。
   回傳 {beepers, end}，沒有目標（自由練習）回傳 null。also 是另一個也算對的位置（找中點，寬度是偶數時）。 */
function goalOf(task,world){
 if(world.check)return world.check
 const {W,H}=world,cells=[]
 for(let b=1;b<=H;b++)for(let a=1;a<=W;a++)cells.push([a,b])
 const put=f=>Object.fromEntries(cells.filter(([a,b])=>f(a,b)).map(([a,b])=>[a+','+b,1]))
 return [
  ()=>({beepers:{'4,2':1},end:[5,2,0]}),
  ()=>({beepers:{'2,1':1,'4,1':1,'6,1':1},end:[7,2,0]}),
  ()=>({beepers:put((a,b)=>b===1)}),
  ()=>({beepers:{},end:[12,1,0]}),
  ()=>({beepers:{'3,4':1},end:[3,4,0]}),
  ()=>({beepers:put((a,b)=>b<=5&&a%4===1),end:[W,1,0]}),
  ()=>({beepers:put((a,b)=>(a+b)%2===0)}),
  ()=>({beepers:{[((W+1)>>1)+',1']:1},end:[(W+1)>>1,1],...(W%2?{}:{also:[W/2+1,1]})})
 ][task]?.()||null
}
