import {buildWebHTML,loadWebLibraries} from './web-export.js';
export async function request(url,options){const r=await fetch(url,options),d=await r.json();if(!r.ok)throw new Error(typeof d.detail==='string'?d.detail:JSON.stringify(d.detail));return d;}
export const post=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function handles(){return new Promise((resolve,reject)=>{const r=indexedDB.open('road-html-file-handles',1);r.onupgradeneeded=()=>r.result.createObjectStore('handles');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function handleStore(id,value){try{const db=await handles();return await new Promise((resolve,reject)=>{const tx=db.transaction('handles',value?'readwrite':'readonly'),r=value?tx.objectStore('handles').put(value,id):tx.objectStore('handles').get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.oncomplete=()=>db.close();});}catch(e){if(value)throw e;return null;}}
export async function ensureOriginalPermission(project){const handle=await handleStore(project.id);if(handle&&await handle.queryPermission({mode:'readwrite'})!=='granted'&&await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Allow write access to update the original HTML file.');}
export async function writeOriginal(project){
 const handle=await handleStore(project.id);if(!handle)return false;
 if(await handle.queryPermission({mode:'readwrite'})!=='granted'&&await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Allow write access to the selected original HTML to finish updating it. The linked viewer is already saved.');
 let response;try{response=await fetch('/api/html-projects/'+project.id+'/document');}catch(e){throw new Error('The project is saved, but downloading it to update the original HTML failed. Retry Update UI. '+e.message);}
 if(!response.ok)throw new Error('Cannot read the saved HTML (HTTP '+response.status+').');
 const writer=await handle.createWritable();
 try{
  // FileSystemWritableFileStream accepts a response stream without buffering the entire export.
  if(response.body&&typeof writer.getWriter==='function')await response.body.pipeTo(writer);
  else{await writer.write(await response.blob());await writer.close();}
 }catch(e){try{await writer.abort();}catch{}throw e;}
 return true;
}
export async function finishOriginalLink(project,handle,onStatus=()=>{},onReady=async()=>{}){
 await onReady(project);if(!handle)return project;
 try{await handleStore(project.id,handle);onStatus('Writing the original HTML connection…');await writeOriginal(project);return project;}
 catch(e){return {...project,original_write_error:'Project opened. The original HTML could not be updated: '+e.message};}
}

const scriptPattern=id=>new RegExp('<script\\b(?=[^>]*\\bid=["\']'+id+'["\'])[^>]*>[\\s\\S]*?</script>','i');
const runtimePattern=/<script\b[^>]*>\s*\(async function viewerRuntime\(\)[\s\S]*?<\/script>/i;
let upgradePartsPromise;
export function replaceViewerRuntime(html,parts){
 const scene=html.match(scriptPattern('road-scene'))?.[0];
 if(!scene||!/["']format["']\s*:\s*["']road-agent-web["']/.test(scene.slice(0,500)))throw new Error('Choose an HTML scene exported by this system.');
 if(!runtimePattern.test(html)||!scriptPattern('road-libraries').test(html))throw new Error('This viewer version cannot be linked. Export it once with the updated app.');
 const oldBlock=html.match(scriptPattern('road-libraries'))?.[0],oldLibraries=JSON.parse(oldBlock.slice(oldBlock.indexOf('>')+1,oldBlock.lastIndexOf('</script>'))),newBlock=parts.libraries,newLibraries=JSON.parse(newBlock.slice(newBlock.indexOf('>')+1,newBlock.lastIndexOf('</script>')));
 for(const key of ['textureTranscoderJS','textureTranscoderWASM','textureCodecLicense'])if(oldLibraries[key])newLibraries[key]=oldLibraries[key];
 const libraries=newBlock.slice(0,newBlock.indexOf('>')+1)+JSON.stringify(newLibraries).replace(/</g,'\\u003c')+'</script>';
 return html.replace(runtimePattern,()=>parts.runtime).replace(scriptPattern('road-libraries'),()=>libraries);
}
export function upgradeParts(){return upgradePartsPromise??=(async()=>{const libs=await loadWebLibraries(),template=buildWebHTML({format:'road-agent-web',scene:{object:{children:[]}}},libs);return {runtime:template.match(runtimePattern)[0],libraries:template.match(scriptPattern('road-libraries'))[0]};})().catch(e=>{upgradePartsPromise=null;throw e;});}
export async function upgradeHTML(html){return replaceViewerRuntime(html,await upgradeParts());}
// One file window: when Road Agent runs on this computer, its desktop window picks the file and
// Road Agent reads and updates it by its path (a folder export's ui and objects folders too).
// The browser's own picker never tells Road Agent where the file is, so it is only the fallback.
let nativePicker;
async function desktopPicker(){try{return (nativePicker??=request('/api/html-projects/native-picker').then(r=>!!r.available,()=>false));}catch{return false;}}
export async function selectOriginalHTML(onStatus=()=>{}){
 if(await desktopPicker()){
  onStatus('Choose the original HTML in the file window (it may open behind this browser window).');
  const selected=await post('/api/html-projects/pick-original',{});
  return selected.cancelled?null:selected;
 }
 if(window.showOpenFilePicker){
  try{
   const [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'Road Agent web scene',accept:{'text/html':['.html']}}]});
   if(await handle.requestPermission({mode:'readwrite'})==='granted'){
    const file=await handle.getFile();onStatus('Reading '+file.name+' ('+Math.round(file.size/1048576)+' MB)…');return {html:await file.text(),name:file.name,handle};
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
// A folder export's road-scene.html only starts the viewer; its scene lives in ui/ and objects/.
export const isFolderExport=html=>/<script\s+src=["']ui\/package\.js["']/i.test(html||'');
export async function linkOriginal(onStatus=()=>{},onReady=async()=>{}){
 let selected=await selectOriginalHTML(onStatus);if(!selected)return null;
 if(selected.html&&isFolderExport(selected.html)){
  // The browser can only open that one file: the desktop window lets Road Agent read and
  // update the whole folder (road-scene.html with its ui and objects folders).
  // only reached when the desktop window is not available on this computer
  onStatus('This is a folder export. Choose the same road-scene.html in the desktop file window, so its ui and objects folders can be read and updated.');
  selected=await post('/api/html-projects/pick-original',{});if(selected.cancelled)return null;
 }
 const {html:original,name,handle,selection}=selected;
 onStatus('Preparing the viewer runtime…');const upgrade=await upgradeParts();
 onStatus('Registering '+name+' and saving its live connection. Large scenes can take time…');
 const payload={name,selection,kind:'original',summary:true,...(selection?{upgrade}:{html:replaceViewerRuntime(original,upgrade)})};
 const project=await post('/api/html-projects',payload);return finishOriginalLink(project,handle,onStatus,onReady);
}
export async function importHTMLCopy(file,onStatus=()=>{}){onStatus('Reading '+file.name+'…');const html=await file.text();if(isFolderExport(html))throw new Error('This is the start file of a folder export: its scene is in the ui and objects folders beside it. Use Link original HTML and choose this road-scene.html instead.');onStatus('Preparing and registering the HTML scene…');return post('/api/html-projects',{name:file.name,kind:'copy',html:await upgradeHTML(html),summary:true});}

// ---- the saved project list, shared by the UI Toolkit and the 3D tab
const KIND_LABEL={original:'Linked original',copy:'Working copy',unknown:'Earlier link'};
const KIND_GROUP={original:'Linked originals',copy:'Working copies',unknown:'Earlier links (before project tracking)'};
function when(seconds){
 if(!seconds)return '';const d=new Date(seconds*1000),today=new Date();
 const time=d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
 return d.toDateString()===today.toDateString()?'today '+time:d.toLocaleDateString([], {day:'numeric',month:'short'})+' '+time;
}
const size=bytes=>bytes>=1048576?Math.round(bytes/1048576)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';
export function projectLabel(p){return [p.name,KIND_LABEL[p.kind]||KIND_LABEL.unknown,when(p.updated),p.bytes?size(p.bytes):'',p.older_duplicate?'older duplicate':''].filter(Boolean).join(' · ');}
// Newest first inside each kind; older links of the same scene are marked, not hidden.
export function fillProjectChoice(select,projects,current,placeholder=''){
 const groups=new Map();for(const p of projects){const key=p.kind in KIND_GROUP?p.kind:'unknown';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}
 const children=placeholder?[new Option(placeholder,'')]:[];
 for(const key of ['original','copy','unknown']){const list=groups.get(key);if(!list)continue;const group=document.createElement('optgroup');group.label=KIND_GROUP[key]+' ('+list.length+')';for(const p of list){const option=new Option(projectLabel(p),p.id);option.title=p.name;group.append(option);}children.push(group);}
 select.replaceChildren(...children);if(current&&projects.some(p=>p.id===current))select.value=current;
}
export const listProjects=async()=>(await request('/api/html-projects')).projects;
export const deleteProject=id=>request('/api/html-projects/'+id,{method:'DELETE'});
export const cleanupDuplicates=(dryRun)=>post('/api/html-projects/cleanup',{dry_run:!!dryRun});
export const sizeText=size;
export async function updateProject(project,patch){const current=await request('/api/html-projects/'+project.id+'?summary=true');const next=await post('/api/html-projects/'+project.id,{revision:current.revision,...patch,summary:true});const result={...project,...next,...(patch.state?{state:patch.state}:{})};result.original_written=(await writeOriginal(result))||result.original_linked;return result;}
export function viewerURL(project){return location.origin+'/api/html-projects/'+project.id+'/document';}
