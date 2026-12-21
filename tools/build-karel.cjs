// 從相鄰的 Karel-Lab 產生靜態教室版，僅攜帶執行與作答所需檔案。
const fs=require('node:fs'), path=require('node:path')
const src=path.resolve(__dirname,'../../Karel-Lab'), out=path.resolve(__dirname,'../karel')
const read=f=>fs.readFileSync(path.join(src,f),'utf8')
function write(f,data){
 const dest=path.join(out,f)
 fs.mkdirSync(path.dirname(dest),{recursive:true})
 fs.writeFileSync(dest,data)
}
function copy(f){write(f,fs.readFileSync(path.join(src,'node_modules',f)))}
for(const name of ['pyodide.js','pyodide.asm.js','pyodide.asm.wasm','pyodide-lock.json','python_stdlib.zip','README.md']) copy('pyodide/'+name)
for(const name of ['lib/codemirror.css','lib/codemirror.js','mode/python/python.js','LICENSE'])copy('codemirror/'+name)
copy('lucide-static/LICENSE')
const html=read('public/index.html'), app=read('public/app.js')
const icons=new Set(Array.from((html+app).matchAll(/data-i="([a-z-]+)"/g),m=>m[1]))
for(const i of icons)copy('lucide-static/icons/'+i+'.svg')
write('index.html',html.replaceAll('href="/','href="./').replaceAll('src="/','src="./')
 .replace('</head>','<link rel="stylesheet" href="./class.css"></head>'))
write('app.js',app.replaceAll("'/worker.js'","'./worker.js'").replace('url(/lucide-static','url(./lucide-static'))
write('worker.js',read('public/worker.js').replaceAll("'/pyodide/","'./pyodide/").replace("'/engine.py'","'./engine.py'"))
for(const file of ['course.js','engine.py','style.css'])write(file,read('public/'+file))
const files=fs.readdirSync(path.join(src,'worlds')).filter(f=>f.endsWith('.kwld'))
write('worlds.json',JSON.stringify(Object.fromEntries(files.map(f=>[f.slice(0,-5),read('worlds/'+f)]))))
