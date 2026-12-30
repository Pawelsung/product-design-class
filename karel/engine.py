import ast, json, re, sys

CHECK=3  # 判定程式的版本，worker.js 會回報給畫面：1 看得懂題目自帶的過關條件；2 行數上限不算三引號說明、一行擠好幾個指令照指令數算；3 看得懂 noVars（不能用變數）

def count_lines(code):
    # 行數上限怎麼算：空行、# 註解、三引號寫的說明都不算。
    # 一行擠好幾個指令（用分號，或冒號後面不換行）時，每個指令各算一行。回傳（行數, 有沒有擠在一起）。
    nodes=[n for n in ast.walk(ast.parse(code)) if isinstance(n,ast.stmt)]
    doc=[n for n in nodes if isinstance(n,ast.Expr) and isinstance(n.value,ast.Constant) and isinstance(n.value.value,str)]
    real=len(nodes)-len(doc)
    starts={n.lineno for n in nodes if not any(n is m for m in doc)}
    skip={i for n in doc for i in range(n.lineno,n.end_lineno+1)}-starts
    text=sum(1 for i,l in enumerate(code.splitlines(),1) if l.strip() and not l.strip().startswith('#') and i not in skip)
    return text+real-len(starts),real>len(starts)

class Crash(ValueError):
    # Karel 撞壞了：kind 是 wall（撞牆）或 beeper（腳下沒有 Beeper 還去撿），畫面會照這個畫撞壞的樣子
    def __init__(self,message,kind):
        super().__init__(message)
        self.kind=kind

def explain(e,variables=()):
    # Python 的錯誤訊息是英文，換成學生看得懂的話。認不出來的就說這一行有錯，不把英文丟給學生
    # variables 是程式裡給過值的名字，用來分辨找不到的是變數還是函式
    text=str(getattr(e,'msg','') or e)
    if isinstance(e,SyntaxError):
        for part,say in (
            ("expected ':'",'這一行最後少了冒號 :'),
            ('expected an indented block','冒號下面的指令要往右縮 4 格（按一次 Tab）。'),
            ('unexpected indent','這一行前面多了空格，要和上一行對齊。'),
            ('unindent does not match','這一行的縮排和上面對不齊。'),
            ('inconsistent use of tabs','這一行的縮排混用了 Tab 和空格，刪掉重新縮排。'),
            ('was never closed','有一個括號只開了頭，後面少了另一半。'),
            ('unmatched','這一行多了一個括號。'),
            ('invalid character','這一行有全形符號，括號和冒號要用英文輸入法打。'),
            ('invalid non-printable','這一行有看不見的特殊字元，刪掉這一行重打。')):
            if part in text: return say
        return '這一行 Python 看不懂。檢查有沒有打錯字、少了括號或冒號。'
    if isinstance(e,RecursionError): return '函式一直呼叫自己，停不下來。'
    if isinstance(e,NameError):
        # 變數還沒有值就拿來用時（UnboundLocalError），錯誤不會附上名字，要從英文訊息裡找
        found=re.search(r"'([^']+)'",text)
        name=getattr(e,'name','') or (found[1] if found else '')
        # 最常見的是 n = n + 1 之前沒有先寫 n = 0，或是 n 寫在另一個函式裡
        if name and (isinstance(e,UnboundLocalError) or name in variables): return f'{name} 還沒有數字。在同一個函式裡，用它之前先寫 {name} = 0。'
        return f'找不到 {name or "這個名字"}。看看有沒有拼錯，或是還沒有用 def 寫出這個函式。'
    if isinstance(e,TypeError):
        if 'not iterable' in text: return 'for 的 in 後面要寫 range(次數)，例如 range(3)。'
        if 'argument' in text: return '括號裡放的東西數量不對。Karel 的指令括號裡都是空的。'
        return '這一行的寫法不對，檢查括號和名字。'
    return text[:180]

def run(data, w, trace):
    t=data['task']
    # 題目自帶的判定條件（挑戰題用）：{'beepers': {'x,y': n}, 'end': [x, y, d], 'maxLines': n, 'noVars': True}，end、maxLines、noVars 可省略。
    # 沒有 check 的就是原本八題，照下面寫好的目標判定。
    check=w.get('check') or data.get('check')
    # 舊版的畫面不會把條件分給每張地圖，整包（陣列）送過來：不能判，請學生重開拿新版的畫面
    if isinstance(check,list): return dict(events=[],ok=False,message='Karel Lab 剛更新，請關掉 Karel Lab，再開一次。')
    W,H=w['W'],w['H']
    x,y,d=w['x'],w['y'],0
    points=dict(w['points'])
    history=[]
    calls=0
    def key(a,b): return f'{a},{b}'
    def blocked(k):
        a,b=[(1,0),(0,1),(-1,0),(0,-1)][k%4]
        return not(1<=x+a<=W and 1<=y+b<=H) or [x+min(0,a),y+min(0,b),k%2] in w['walls']
    def command(name):
        def action():
            nonlocal x,y,d,calls
            calls+=1
            if calls>80000: raise ValueError('指令超過 80,000 次，Karel 停不下來。看看 while 裡面有沒有 move()，條件什麼時候會不成立。')
            k=key(x,y)
            if name=='move':
                if blocked(d): raise Crash(f'Karel 撞牆了！它在 ({x}, {y})，面向{"東北西南"[d]}方，前面是牆。'+('數一數這一段要走幾格，再看 Karel 面向哪裡。' if data['task']<2 else '先看它是不是走到你想的那一格；是的話，走之前用 front_is_clear() 問一下。'),'wall')
                a,b=[(1,0),(0,1),(-1,0),(0,-1)][d]
                x+=a
                y+=b
            elif name=='turn_left': d=(d+1)%4
            elif name=='pick_beeper':
                if not points.get(k): raise Crash('Karel 撞壞了！這一格沒有 Beeper 可以撿。','beeper')
                points[k]-=1
                if not points[k]: del points[k]
            elif name=='put_beeper': points[k]=points.get(k,0)+1
            elif name in ('on_beeper','beepers_present'): return k in points
            elif name=='no_beepers_present': return k not in points
            elif name.startswith('facing_'): return name=='facing_'+['east','north','west','south'][d]
            else: return not blocked(d+{'front':0,'left':1,'right':-1}[name.split('_')[0]])
            if trace: history.append([x,y,d,points.get(key(x,y),0),sys._getframe(1).f_lineno,name])
        return action
    variables=set()
    env={'__builtins__':{},'range':range,'__name__':'__main__'}
    for n in 'move turn_left put_beeper pick_beeper on_beeper beepers_present no_beepers_present facing_east facing_north facing_west facing_south front_is_clear left_is_clear right_is_clear'.split():
        env[n]=command(n)
    try:
        tree=ast.parse(data['code'])
        tree.body=[s for s in tree.body if not(isinstance(s,ast.ImportFrom) and s.module in ('karel.stanfordkarel','stanfordkarel'))]
        allowed='Module FunctionDef arguments arg Expr Call Name Load Store If While For Break Continue Pass Return Constant UnaryOp Not BoolOp And Or Assign Compare Eq NotEq Lt Gt LtE GtE BinOp Add Sub USub'.split()
        variables={n.id for n in ast.walk(tree) if isinstance(n,ast.Name) and isinstance(n.ctx,ast.Store)}
        called={id(n.func) for n in ast.walk(tree) if isinstance(n,ast.Call)}
        words={n for n in env if n[0]!='_' and n!='range'}|{n.name for n in tree.body if isinstance(n,ast.FunctionDef)}
        for node in ast.walk(tree):
            if isinstance(node,ast.AugAssign): raise ValueError(f'第 {node.lineno} 行：這裡還不能用 += 這種寫法，請寫成 n = n + 1。')
            if type(node).__name__ not in allowed: raise ValueError(f'第 {getattr(node,"lineno",1)} 行：本課尚未開放 {type(node).__name__}。')
            # 不能用變數：原本的中點題（第 8 題），或題目條件寫了 noVars
            if (check.get('noVars') if check else t==7) and isinstance(node,(ast.Assign,ast.For,ast.arg)): raise ValueError(f'第 {node.lineno} 行{"用了 for" if isinstance(node,ast.For) else "用了變數" if isinstance(node,ast.Assign) else "的括號裡放了東西"}。這一題不能用變數和 for，函式的括號裡也不能放東西。請用地上的 Beeper 當記號。')
            # 少了括號的指令不會執行，也不會出錯，學生看不出來，所以直接說
            if isinstance(node,ast.Name) and isinstance(node.ctx,ast.Load) and node.id in words and id(node) not in called: raise ValueError(f'第 {node.lineno} 行：{node.id} 後面少了括號，要寫成 {node.id}()。')
        exec(compile(tree,'Karel.py','exec'),env)
        if all(isinstance(s,(ast.FunctionDef,ast.Assign)) or (isinstance(s,ast.Expr) and isinstance(s.value,ast.Constant)) for s in tree.body):
            if 'main' not in env: raise ValueError('請定義 main()。')
            env['main']()
    except Exception as e:
        line=getattr(e,'lineno',None)
        tb=e.__traceback__
        while tb:
            if tb.tb_frame.f_code.co_filename=='Karel.py': line=tb.tb_lineno
            tb=tb.tb_next
        # crash：程式在執行中出錯，Karel 撞壞（畫面把它反白、眼睛變成 ×）
        return dict(events=history,ok=False,message=(f'第 {line} 行 · ' if line else '')+explain(e,variables),line=line,crash=getattr(e,'kind','error'),last=[x,y,d,points])
    if t==8 and not check: return dict(events=history,ok=True,message='執行完畢 · 自由練習不計分。')
    end=None
    target={}
    if check:
        target={k:n for k,n in (check.get('beepers') or {}).items() if n}
        end=check.get('end')
        t=None
        # 換方法找中點：先說停錯格，只說「多一個 Beeper」學生會以為是多放了
        if calls and check.get('noVars') and end and (x,y)!=tuple(end[:2]): return dict(events=history,ok=False,message=f'Karel 停在 ({x}, {y})。這張地圖要停在第 {end[0]} 格。',last=[x,y,d,points])
    if t==0: target={'4,2':1};end=(5,2,0)
    if t==1: target={key(i,1):1 for i in (2,4,6)};end=(7,2,0)
    if t==2: target={key(i,1):1 for i in range(1,W+1)}
    if t==3: end=(W,1,0)
    if t==4: target={'3,4':1};end=(3,4,0)
    if t==5: target={key(i,j):1 for i in range(1,W+1,4) for j in range(1,6)};end=(W,1,0)
    if t==6: target={key(i,j):1 for i in range(1,W+1) for j in range(1,H+1) if (i+j)%2==0}
    if t==7:
        if x not in ((W+1)//2,W//2+1) or y!=1: return dict(events=history,ok=False,message='Karel 沒有動。指令要寫在 main() 裡；自己寫的函式，也要在 main() 裡呼叫才會執行。' if not calls else f'Karel 停在 ({x}, {y})，不是底列的正中央。',last=[x,y,d,points])
        target={key(x,y):1}
    msg=''
    # 多放的先說，再說少放的；都從最下面一列、最左邊開始，學生才找得到第一個錯的地方
    for k in sorted({*target,*points},key=lambda k:(points.get(k,0)<=target.get(k,0),*map(int,reversed(k.split(','))))):
        if points.get(k,0)!=target.get(k,0):
            msg=f'座標 ({k}) 應有 {target.get(k,0)} 個 Beeper，目前有 {points.get(k,0)} 個。'
            break
    if not msg and end and (x,y,d)[:len(end)]!=tuple(end):
        msg=f'請停在 ({end[0]}, {end[1]})'+(f' 並面向{"東北西南"[end[2]]}方。' if len(end)>2 else '。')
    # 一個指令都沒做：多半是寫好函式卻忘了在 main() 裡呼叫
    if msg and not calls: msg='Karel 沒有動。指令要寫在 main() 裡；自己寫的函式，也要在 main() 裡呼叫才會執行。'
    if not msg and check and check.get('maxLines'):
        lines,packed=count_lines(data['code'])
        if lines>check['maxLines']: msg=f'目標都達成了，但程式有 {lines} 行。這一題最多 {check["maxLines"]} 行（不算註解和空行）。'+('一行寫好幾個指令的地方，每個指令各算一行。' if packed else '')
    return dict(events=history,ok=not msg,message=msg or '通過！所有目標條件皆已達成。',last=[x,y,d,points])

def evaluate(request):
    data=json.loads(request)
    return json.dumps([run(data,w,i==0) for i,w in enumerate(data['worlds'])],ensure_ascii=False)
