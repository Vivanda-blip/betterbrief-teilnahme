/* Pinned Python runtime. Only public code is fetched; participant inputs stay here. */
let runtime;
async function initialize(){
  importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js');
  const python=await loadPyodide();
  await python.loadPackage('numpy');
  python.FS.mkdirTree('/site/app');
  for(const name of ['__init__','browser_analysis','statistics','display','ratings','preference_summary','tag_analysis']){
    const response=await fetch(new URL(`../python/app/${name}.py`,self.location.href));
    if(!response.ok)throw Error('Berechnungsmodul fehlt: '+name);
    python.FS.writeFile(`/site/app/${name}.py`,await response.text());
  }
  python.runPython("import sys; sys.path.insert(0, '/site')");
  return python;
}
let queue=Promise.resolve();
self.onmessage=event=>{
  queue=queue.then(async()=>{
    const {id,input}=event.data;
    try{
      runtime??=initialize();
      const python=await runtime;
      python.globals.set('request_json',JSON.stringify(input));
      const result=python.runPython(`
import json
from app.browser_analysis import browser_analysis
request = json.loads(request_json)
json.dumps(browser_analysis(**request), ensure_ascii=False, allow_nan=False)
`);
      self.postMessage({id,result:JSON.parse(result)});
    }catch(error){runtime=undefined;self.postMessage({id,error:String(error.message||error)});}
  });
};