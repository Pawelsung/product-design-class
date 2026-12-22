importScripts('./pyodide/pyodide.js')
const ready=Promise.all([loadPyodide({indexURL:'./pyodide/'}),fetch('./engine.py').then(r=>r.text())]).then(([py,src])=>{
 py.runPython(src)
 // check：判定程式的版本。1 以上看得懂題目自帶的過關條件（挑戰題要用），2 以上行數上限的算法才是新的，3 以上看得懂 noVars（不能用變數）
 postMessage({ready:true,check:+py.globals.get('CHECK')||0})
 return py
})
onmessage=async e=>{
 try{
 const py=await ready
 py.globals.set('request',JSON.stringify(e.data))
 postMessage({runs:JSON.parse(py.runPython('evaluate(request)'))})
 }catch(e){postMessage({error:String(e).slice(-230)})}
}
