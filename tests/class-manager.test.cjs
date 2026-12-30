const vm=require('vm'),fs=require('fs'),assert=require('assert');
const root=require('path').join(__dirname,'../');
const ctx=vm.createContext({URLSearchParams,URL,location:{search:'',href:'https://pawelsung.github.io/product-design-class/teacher.html'},localStorage:{getItem:()=>null},document:{getElementById:()=>null,addEventListener:()=>{},body:{classList:{add:()=>{}}}},window:{addEventListener:()=>{}},setTimeout,clearTimeout,setInterval:()=>{},console});
for(const f of ['content','catalog','courses/g8-energy','courses/g8-energy-l1','courses/g8-energy-l2','courses/g8-energy-l3','courses/g8-energy-l4','courses/g8-energy-l5','courses/g8-energy-l6','common','tools','makeup','class-manager','qr-desk',...require("./helpers/env.cjs").partNames("teacher")])vm.runInContext(fs.readFileSync(root+'js/'+f+'.js','utf8').replace(/\nboot\(\);/,''),ctx);
for(const f of fs.readdirSync(root+'js/tools'))vm.runInContext(fs.readFileSync(root+'js/tools/'+f,'utf8'),ctx);
vm.runInContext(`
const f=CM.form(); f.roster=f.roster.filter(n=>![4,6].includes(n)); f.absent=[8]; f.groupValue=6;CM.auto(f);
if(f.roster.length!==28||CM.present(f).length!==27)throw Error('attendance count');
if(CM.activeMap(f)[4]||CM.activeMap(f)[6]||CM.activeMap(f)[8]||!CM.activeMap(f)[30])throw Error('noncontiguous seats');
const sizes=Object.values(groupSeats(CM.activeMap(f))).map(g=>g.length);if(Math.max(...sizes)-Math.min(...sizes)>1)throw Error('unbalanced');
f.groupMode='size';f.groupValue=5;CM.auto(f,true);if(Object.values(groupSeats(CM.activeMap(f))).some(g=>g.length>5))throw Error('group size');
if(CM.validate(f))throw Error(CM.validate(f));
for(const bad of ['1,1','0,2','1,foo','121']){let threw=false;try{CM.parseSeats(bad)}catch(e){threw=true;}if(!threw)throw Error('bad import accepted');}
if(CM.parseSeats('1\\n2\\n3\\n5\\n30').join(',')!=='1,2,3,5,30')throw Error('import failed');
T.form=f;T.session={lesson:1,seats:27,groups:CM.activeMap(f),state:{pages:{}},class_label:'九年 1 班'};
if(loginTab().includes('>4</button>')||loginTab().includes('>6</button>')||!loginTab().includes('>30</button>'))throw Error('login grid wrong');
{const vp=LESSONS[1].pages.find(x=>x.type==='vote');T.responses=[{page:vp.id,owner:'p1',sent:{a:1},data:{a:1}},{page:vp.id,owner:'p2',sent:null,data:{a:2}},{page:vp.id,owner:'p3',sent:null,data:{}}];const pr=progress(vp);
if(!pr.includes('已送出 1 / 27')||!pr.includes('class="on" title="1 號・已送出"')||!pr.includes('class="warn" title="2 號・作答中"')||!pr.includes('class="" title="3 號・還沒動"')||!pr.includes('>30</span>')||pr.includes('>4</span>'))throw Error('progress seat grid wrong');T.responses=[];}
if(missingList([1,2,3,5,7,...Array.from({length:22},(_,i)=>i+9)]).includes('4 號'))throw Error('missing list uses count');
{const keep=CM.classes;CM.classes=[{id:'a',label:'甲班',roster:[1,2],groups:{1:1,2:1},max_seat:2},{id:'b',label:'乙班',roster:[1],groups:{1:1},max_seat:1,archived_at:'2026-12-12T00:00:00Z'}];const h=CM.tiles();
if(!h.includes('data-cm="archive" data-id="a"')||h.includes('data-cm="open" data-id="b"')||!h.includes('data-cm="restore" data-id="b"')||!h.includes('已移除的班級（1）'))throw Error('archived classes not split');
CM.classes=[CM.classes[0]];if(CM.tiles().includes('已移除的班級'))throw Error('empty archive list shown');CM.classes=keep;}
if(parseRoster('1,2\\n30',[1,2,30]).error)throw Error('advanced roster blocks sparse seats');
if(!CM.view(f).includes('班級 QR Code 自動建立'))throw Error('new form missing');
// 課程目錄：九年級班預設只列九年級課程，選課後列出該課程的節次；改名稱後標頭與清單都用新名稱
f.grade=9;delete f.cgrade;f.lesson=11;
if(!CM.courseStep(f).includes('產品設計的流程')||!CM.courseStep(f).includes('data-v="12"'))throw Error('course step missing lessons');
f.cgrade='8';if(CM.courseStep(f).includes('data-v="11"'))throw Error('grade filter ignored');
f.cgrade='9';f.cbi=true;if(!CM.courseStep(f).includes('這個年級還沒有雙語課'))throw Error('bilingual filter ignored');
f.cgrade='';if(!CM.courseStep(f).includes('Spin to Win')||CM.courseStep(f).includes('產品設計的流程'))throw Error('bilingual filter wrong');
f.cbi=false;
setCourseNames({'g9-design':'九上・產品設計'});if(lessonFull(11)!=='九上・產品設計｜第 1 節（新版）')throw Error('rename not applied: '+lessonFull(11));
if(!CM.courseStep(f).includes('原名：產品設計的流程'))throw Error('original name hint missing');
setCourseNames({});if(lessonFull(2)!=='產品設計的流程｜第 2 節')throw Error('reset failed');
if(COURSES.some(c=>c.lessons.some(n=>!LESSONS[n])))throw Error('catalog points to missing lesson');
// Spin to Win 雙語課：6 節都在、頁面代號不重複、每個頁面類型都有人處理（內建或工具外掛）
{const en=courseById('g8-energy');if(!en||!en.bilingual||en.lessons.length!==6)throw Error('energy course missing');
 const builtin=['login','vote','wall','reveal','info','sort','judge','form','rubric','feedback','survey','wsq','qwall','presort','glove','voice','cards','needcheck','aicompare','tricolor','pickone','roles'];
 en.lessons.forEach(n=>{const ids=LESSONS[n].pages.map(p=>p.id);if(new Set(ids).size!==ids.length)throw Error('dup page id '+n);
  LESSONS[n].pages.forEach(p=>{if(p.id.length>64)throw Error('page id too long');if(p.type==='slides'&&!(p.slides||[]).every(k=>k>=1&&k<=121))throw Error('bad slide '+p.id);
   if(!builtin.includes(p.type)&&!TOOLS[p.type])throw Error('no handler for '+p.type);if(p.scope==='g'&&!(LESSONS[n].slots||[]).includes(p.slot))throw Error('slot not listed '+p.id);});
  if(lessonFull(n).indexOf('第 '+LESSONS[n].period+' 節')<0)throw Error('period name '+n);});
 if(!answerable(pageById(801,'e1-sort'))||answerable(pageById(801,'e1-what')))throw Error('tool answerable');}
if(Object.keys(LESSONS).some(n=>!courseOfLesson(n)))throw Error('lesson not in any course');
`,ctx);
// 講解頁（type: lesson）：卡片種類合法、影片有 ID、照片檔存在、步驟數正確、三端都畫得出來
vm.runInContext(`globalThis.__lessonPages=[].concat(...courseById('g8-energy').lessons.map(n=>LESSONS[n].pages.filter(p=>p.type==='lesson')));`,ctx);
{const KINDS=['cover','points','big','vs','flow','quiz','youtube','photo','gallery','table','html','end'];
 for(const p of ctx.__lessonPages){
  if(!Array.isArray(p.cards)||!p.cards.length)throw Error('lesson without cards '+p.id);
  p.cards.forEach((c,i)=>{const at=p.id+' #'+(i+1);
   if(!KINDS.includes(c.kind))throw Error('bad card kind '+at+' '+c.kind);
   if(c.kind==='youtube'&&!/^[\w-]{11}$/.test(c.yt||''))throw Error('bad youtube id '+at);
   if(c.kind==='youtube'&&c.end&&c.start&&c.end<=c.start)throw Error('bad youtube segment '+at);
   if(c.kind==='quiz'&&c.items.some(it=>!(c.options||[]).includes(it.ans)))throw Error('quiz answer not in options '+at);
   const srcs=c.kind==='photo'?[c.src]:c.kind==='gallery'?c.items.map(x=>x.src):[];
   srcs.forEach(src=>{if(!fs.existsSync(root+src))throw Error('missing image '+at+' '+src);});
   if(c.kind==='html'&&c.reveal){for(let k=1;k<=c.reveal;k++)if(!c.html.includes('data-r="'+k+'"'))throw Error('html reveal '+k+' missing '+at);}
  });
  const tool=vm.runInContext('TOOLS.lesson',ctx), s=tool.steps(p,{step:0});
  if(!(s.total>=p.cards.length-1))throw Error('step count '+p.id);
  for(let n=0;n<=s.total;n++){const x={step:n};tool.screen(p,x,{isScreen:false});tool.student(p,{ps:()=>x});tool.controls(p,x,{});}
 }}
console.log('Passed: sparse roster, absence, balanced random and sequential groups, max group size, import validation, teacher grids, answer-progress seat grid, class setup and removed classes');
