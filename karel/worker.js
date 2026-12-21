importScripts('./pyodide/pyodide.js')
const ready=Promise.all([loadPyodide({indexURL:'./pyodide/'}),fetch('./engine.py').then(r=>r.text())]).then(([py,src])=>{
 py.runPython(src)
 postMessage({ready:true})
 return py
})
onmessage=async e=>{
 try{
 const py=await ready
 py.globals.set('request',JSON.stringify(e.data))
 postMessage({runs:JSON.parse(py.runPython('evaluate(request)'))})
 }catch(e){postMessage({error:String(e).slice(-230)})}
}
