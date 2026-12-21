const lessons=[
 ['登上階梯','StepUp','撿起前方的 Beeper，爬上階梯，在 (4, 2) 放下它。最後走到 (5, 2)，面向東方。','想想看，連續左轉三次，等於往哪邊轉？','StepUp','move()\n    pick_beeper()\n    move()\n    turn_left()\n    move()\n    # 接著，讓 Karel 轉向東方'],
 ['修補坑洞','PotholeFilling','在底列第 2、4、6 格各放一個 Beeper。最後停在 (7, 2)，面向東方。','把下坑、放置、回到路面寫成一個 fill_hole()。','PotholeFilling'],
 ['沿路補點','BeeperRowAdv','讓每一格剛好有一個 Beeper。已有的點不能重複放置，試著一次通過三張圖。','while 結束後，最後一格有檢查嗎？','BeeperRowAdv BeeperRowAdv2 MoveToTheEnd'],
 ['跨欄挑戰','Steeplechase','跨越高低不同的牆，抵達底列最右邊的 (12, 1)，面向東方。不要留下 Beeper。','先向北爬到右方暢通，越過後再下到地面。可使用地圖上方的空間。','Steeplechase'],
 ['取回報紙','CollectNewspaperKarel','從家門出去拿報紙，帶回 (3, 4) 放下，面向東方。請分成去程、回程兩個函式，並寫註解。','先找到牆上缺口，再考慮回程的方向。函式與註解由老師檢閱。','CollectNewspaperKarel'],
 ['修復石柱','StoneMasonKarel','從第 1 欄開始，每隔 4 欄補齊一根高 5 格的柱子，每格恰好一點。最後停在右下角朝東。','修好一根柱子後先回到底列，檢查是否還有下一根。','StoneMasonKarel StoneMasonKarelTest'],
 ['棋盤鋪點','CheckerboardKarel','從左下角開始交錯放置 Beeper，讓相鄰兩格只有一格有點。終點和方向不限。','先試只有一列的圖，再看換列時如何決定第一格。','CheckerboardKarel Checkerboard3x5 Checkerboard6x5 Checkerboard7x7 Checkerboard1x8 Checkerboard8x1 Checkerboard1x1 Checkerboard40x40'],
 ['尋找中點','MidpointKarel','底列中央只留一個 Beeper，Karel 停在該點。偶數寬可選兩個中點之一。請勿使用變數。','從兩端各放一個標記，逐輪向內移動，想想何時會相遇。','MidpointKarel Midpoint1 Midpoint2 Midpoint8']
].map(([title,file,goal,hint,list,body])=>({title,file,goal,hint,maps:list.split(' '),code:'def main():\n    '+(body||'# 在這裡寫下你的指令\n    pass')+'\n'}))
function parse(raw,name){
 let [start,size,...lines]=raw.trim().split(/\r?\n/).filter(s=>s.trim())
 let [y,x]=start.split('-').map(Number), W=+size.split(' ')[1],H=W
 let walls=[],points={}
 for(let l of lines){
 let [type,...v]=l.trim().split(/\s+/),[a,b,c]=v.map(Number)
 if(type==='beepers')points[b+','+a]=c
 else for(let i=b;i<=c;i++)walls.push(type==='eastwestwalls'?[i,a,1]:[a,i,0])
 }
 if(name.startsWith('Checkerboard')||name.startsWith('Midpoint')||['BeeperRowAdv','BeeperRowAdv2','MoveToTheEnd'].includes(name)){
 W=walls.find(v=>!v[2])[0];H=walls.find(v=>v[2])[1]
 }
 if(name==='Steeplechase')H=13
 if(name.startsWith('StoneMason'))H=8
 if(name==='StepUp')H=4
 if(name==='PotholeFilling')H=4
 return {W,H,walls,points,x,y,name}
}
