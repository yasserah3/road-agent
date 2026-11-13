import {buildWebHTML,loadWebLibraries} from './web-export.js';
export async function request(url,options){const r=await fetch(url,options),d=await r.json();if(!r.ok)throw new Error(typeof d.detail==='string'?d.detail:JSON.stringify(d.detail));return d;}
export const post=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function handles(){return new Promise((resolve,reject)=>{const r=indexedDB.open('road-html-file-handles',1);r.onupgradeneeded=()=>r.result.createObjectStore('handles');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function handleStore(id,value){try{const db=await handles();return await new Promise((resolve,reject)=>{const tx=db.transaction('handles',value?'readwrite':'readonly'),r=value?tx.objectStore('handles').put(value,id):tx.objectStore('handles').get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.oncomplete=()=>db.close();});}catch(e){if(value)throw e;return null;}}
export async function ensureOriginalPermission(project){const handle=await handleStore(project.id);if(handle&&await handle.queryPermission({mode:'readwrite'})!=='granted'&&await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Allow write access to update the original HTML file.');}
export async function writeOriginal(project){const handle=await handleStore(project.id);if(!handle)return false;if(await handle.queryPermission({mode:'readwrite'})!=='granted'&&await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Allow write access to the selected original HTML to finish updating it. The linked viewer is already saved.');const response=await fetch('/api/html-projects/'+project.id+'/document');if(!response.ok)throw new Error('Cannot read the saved HTML.');const writer=await handle.createWritable();try{await writer.write(await response.blob());await writer.close();}catch(e){await writer.abort();throw e;}return true;}
export async function upgradeHTML(html){const doc=new DOMParser().parseFromString(html,'text/html'),state=JSON.parse(doc.getElementById('road-scene')?.textContent||'null');if(state?.format!=='road-agent-web')throw new Error('Choose an HTML scene exported by this system.');const libs=await loadWebLibraries(),fresh=new DOMParser().parseFromString(buildWebHTML(state,libs),'text/html');const runtime=[...doc.scripts].find(s=>s.textContent.trim().startsWith('(async function viewerRuntime()'));const replacement=[...fresh.scripts].find(s=>s.textContent.trim().startsWith('(async function viewerRuntime()'));if(!runtime||!replacement)throw new Error('This HTML viewer version cannot be linked. Export it once with the updated app.');runtime.textContent=replacement.textContent;doc.getElementById('road-libraries').textContent=fresh.getElementById('road-libraries').textContent;return '<!doctype html>\n'+doc.documentElement.outerHTML;}
export async function selectOriginalHTML(onStatus=()=>{}){
 if(window.showOpenFilePicker){
  try{
   const [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'Road Agent web scene',accept:{'text/html':['.html']}}]});
   if(await handle.requestPermission({mode:'readwrite'})==='granted'){
    const file=await handle.getFile();return {html:await file.text(),name:file.name,handle};
   }
  }catch(e){
   if(e.name==='AbortError')return null;
   if(!['NotAllowedError','SecurityError','NotSupportedError'].includes(e.name))throw e;
  }
  onStatus('This browser cannot grant file-write access. Choose the original HTML in the desktop file window instead.');
 }else onStatus('Choose the original HTML in the desktop file window.');
 const selected=await post('/api/html-projects/pick-original',{});
 return selected.cancelled?null:selected;
}
export async function linkOriginal(onStatus){
 const selected=await selectOriginalHTML(onStatus);if(!selected)return null;
 const {html:original,name,handle,selection}=selected;
 const project=await post('/api/html-projects',{html:await upgradeHTML(original),name,selection});if(handle){await handleStore(project.id,handle);await writeOriginal(project);}return project;
}
export async function importHTMLCopy(file){return post('/api/html-projects',{name:file.name,html:await upgradeHTML(await file.text())});}
export async function updateProject(project,patch){const current=await request('/api/html-projects/'+project.id);const next=await post('/api/html-projects/'+project.id,{revision:current.revision,...patch});next.original_written=(await writeOriginal(next))||next.original_linked;return next;}
export function viewerURL(project){return location.origin+'/api/html-projects/'+project.id+'/document';}
