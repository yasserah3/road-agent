import {textureCompressionPlan} from './texture-compression-plan.js';
export {textureCompressionPlan};
const VERSION='basis-1.60-fast-v2',CACHE_LIMIT=256*1048576;
let worker=null,serial=0,tail=Promise.resolve(),database=null,exporting=0,warmTimer=null,warmRoot=null,warmGeneration=0,memoryBytes=0;
const active=new Map(),memory=new Map(),liveSources=new Map(),sourceHashes=new WeakMap();
async function db(){if(database)return database;database=new Promise(resolve=>{try{const request=indexedDB.open('road-texture-compression',2);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('textures'))request.result.createObjectStore('textures');else request.transaction.objectStore('textures').clear();if(!request.result.objectStoreNames.contains('metadata'))request.result.createObjectStore('metadata');};request.onsuccess=()=>resolve(request.result);request.onerror=request.onblocked=()=>resolve(null);}catch{resolve(null);}});return database;}
function stash(key,record){if(memory.has(key)){memoryBytes-=memory.get(key).bytes?.byteLength||0;memory.delete(key);}memory.set(key,record);memoryBytes+=record.bytes?.byteLength||0;while(memoryBytes>64*1048576||memory.size>1024){const oldest=memory.keys().next().value;memoryBytes-=memory.get(oldest).bytes?.byteLength||0;memory.delete(oldest);}}
async function cached(key){if(memory.has(key)){const value=memory.get(key);stash(key,value);return value;}const store=await db();if(!store)return null;return new Promise(resolve=>{try{const r=store.transaction('textures').objectStore('textures').get(key);r.onsuccess=()=>{if(r.result)stash(key,r.result);resolve(r.result||null);};r.onerror=()=>resolve(null);}catch{resolve(null);}});}
async function remember(key,record){stash(key,record);const store=await db();if(!store)return;
 await new Promise(resolve=>{try{const transaction=store.transaction(['textures','metadata'],'readwrite'),object=transaction.objectStore('textures'),metadata=transaction.objectStore('metadata');object.put(record,key);metadata.put({key,bytes:record.bytes?.byteLength||0,touched:Date.now()},key);const all=metadata.openCursor(),items=[];let bytes=0;all.onsuccess=()=>{const cursor=all.result;if(cursor){items.push(cursor.value);bytes+=cursor.value.bytes;cursor.continue();}else{items.sort((a,b)=>a.touched-b.touched);while((bytes>CACHE_LIMIT||items.length>1024)&&items.length){const oldest=items.shift();object.delete(oldest.key);metadata.delete(oldest.key);bytes-=oldest.bytes;}}};transaction.oncomplete=transaction.onerror=()=>resolve();}catch{resolve();}});
}
async function hash(url,options,source){let checksum=source&&sourceHashes.get(source);if(checksum?.url!==url){const bytes=new TextEncoder().encode(url),digest=await crypto.subtle.digest('SHA-256',bytes);checksum={url,value:[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')};if(source)sourceHashes.set(source,checksum);}return VERSION+':'+checksum.value+':'+JSON.stringify(options);}
function encode(url,options){const task=async()=>{let bitmap;const image=options.source?.data;
  if(image?.width&&image?.height&&!image.data&&typeof createImageBitmap==='function'){const factor=Math.min(1,options.maxSize/Math.max(image.width,image.height));try{bitmap=await createImageBitmap(image,{resizeWidth:Math.max(4,Math.ceil(image.width*factor/4)*4),resizeHeight:Math.max(4,Math.ceil(image.height*factor/4)*4),resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none'});}catch{}}
  if(!worker)worker=new Worker(new URL('./texture-compress-worker.js',import.meta.url));const id=++serial,target=worker;
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{target.terminate();if(worker===target)worker=null;reject(new Error('Texture time limit reached; kept its original image.'));},options.timeout||6000);
   const done=()=>{clearTimeout(timer);target.onmessage=null;target.onerror=null;};
   target.onmessage=({data})=>{if(data.id!==id)return;done();data.error?reject(new Error(data.error)):resolve(data);};target.onerror=event=>{event.preventDefault();done();target.terminate();if(worker===target)worker=null;reject(new Error('Texture encoder unavailable; kept original images.'));};const {source,...settings}=options;try{target.postMessage({id,url:bitmap?null:url,...settings,bitmap},bitmap?[bitmap]:[]);}catch(error){bitmap?.close();try{target.postMessage({id,url,...settings});}catch(second){done();reject(second);}}});
 };const result=tail.then(task,task);tail=result.catch(()=>{});return result;}
async function compress(url,options){const key=await hash(url,{mode:options.mode,srgb:!!options.srgb,rdo:options.rdo||0,maxSize:options.maxSize,flipY:options.flipY,normal:options.normal,...(options.mips===false?{mips:false}:{})},options.source);if(options.source&&typeof WeakRef==='function'){liveSources.set(key,new WeakRef(options.source));while(liveSources.size>512)liveSources.delete(liveSources.keys().next().value);}else options={...options,source:liveSources.get(key)?.deref()};const hit=await cached(key);if(hit)return {...hit,hit:true};if(active.has(key))return {...await active.get(key),hit:true};
 const task=(async()=>{let record;try{const result=await encode(url,options);record={bytes:result.bytes,width:result.width,height:result.height,mode:options.mode,elapsed:result.elapsed};}catch(error){record={reason:error.message,elapsed:0};}await remember(key,record);return record;})();active.set(key,task);try{return {...await task,hit:false};}finally{active.delete(key);}}
const LIGHT_MAP_TIMEOUT=60000,LIGHT_MAP_BUDGET=600000;
// A baked light map as WebP (quality 0.95): from its canvas when the export has it, else from the PNG.
async function lightMapWebP(url,source){
 try{
  let canvas=source&&(source instanceof HTMLCanvasElement||(typeof OffscreenCanvas==='function'&&source instanceof OffscreenCanvas))?source:null;
  if(!canvas){const image=new Image();image.src=url;await image.decode();canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);}
  let out;
  if(canvas instanceof HTMLCanvasElement)out=canvas.toDataURL('image/webp',.95);
  else{const blob=await canvas.convertToBlob({type:'image/webp',quality:.95});out=blob.type==='image/webp'?await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);}):'';}
  if(!out.startsWith('data:image/webp;base64,'))return null;   // this browser cannot write WebP
  return {url:out,bytes:Math.floor((out.length-out.indexOf(',')-1)*3/4)};
 }catch{return null;}
}
function dataURL(bytes,type){let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return 'data:image/'+type+';base64,'+btoa(binary);}
export async function compressStateTextures(state,{enabled=true,quality='high',maxSize=1024,budgetMs=30000,progress=()=>{},cancelled=()=>false,minSavings=1100000,sources=new Map()}={}){
 if(!enabled)return null;exporting++;const start=performance.now(),plan=textureCompressionPlan(state,{quality,maxSize}),changes=[];
 const report={encoder:VERSION,quality,maxSize,budgetMs,images:plan.length,compressed:0,cacheHits:0,skipped:0,protected:0,beforeBytes:plan.reduce((n,p)=>n+p.bytes,0),afterBytes:0,elapsedMs:0,reasons:{}};
 // Baked light maps are made new by each bake, so they are rarely cached: their time does not count
 // against budgetMs (the other textures keep the whole budget), each may take up to LIGHT_MAP_TIMEOUT,
 // and all of them together up to LIGHT_MAP_BUDGET (Skip still stops them). A light map the encoder
 // cannot take (larger than 2048 px: a ground's joined tiles) or that runs out of time is written as
 // WebP (lightMapWebP: quality 0.95, nearer the original than the ETC1S light maps) instead of PNG.
 let lightMs=0;report.webp=0;
 try{let index=0;for(const entry of plan){index++;if(!entry.eligible||entry.bytes<16384){report.skipped++;if(entry.protected)report.protected++;report.afterBytes+=entry.bytes;continue;}
   const light=!!entry.lightMap,spent=performance.now()-start-lightMs;
   if(cancelled()||(light?lightMs>LIGHT_MAP_BUDGET:spent>budgetMs)){report.skipped++;report.afterBytes+=entry.bytes;report.reasons['time budget / skipped by user']=(report.reasons['time budget / skipped by user']||0)+1;continue;}
   progress(`Optimizing texture ${index} / ${plan.length} · ${entry.mode.toUpperCase()}${light?' light map':''} · ${report.cacheHits} cached…`);
   let deadlineTimer;const began=performance.now(),remaining=light?Math.max(0,LIGHT_MAP_BUDGET-lightMs):Math.max(0,budgetMs-spent);
   const result=await Promise.race([compress(entry.url,{mode:entry.mode,srgb:entry.srgb,rdo:entry.rdo,maxSize:entry.maxSize||maxSize,flipY:entry.flipY,normal:entry.normal,mips:entry.mips,source:sources.get(entry.url),timeout:light?LIGHT_MAP_TIMEOUT:entry.mode==='uastc'?30000:10000}),new Promise(resolve=>{deadlineTimer=setTimeout(()=>resolve({reason:'export time budget reached; original kept'}),remaining);})]);clearTimeout(deadlineTimer);if(result.hit)report.cacheHits++;
   // high quality: every texture compressed (GPU memory and one format), even when its JPEG is
   // smaller on disk; smallest files: only when that saves bytes
   if(result.bytes&&(quality==='high'||result.bytes.byteLength<entry.bytes*.98)){const url=dataURL(result.bytes,'ktx2');changes.push({entry,url});report.compressed++;report.afterBytes+=result.bytes.byteLength;}
   else{
    const webp=light&&!cancelled()?await lightMapWebP(entry.url,sources.get(entry.url)):null;
    if(webp&&webp.bytes<entry.bytes*.98){changes.push({entry,url:webp.url,sameImage:true});report.webp++;report.afterBytes+=webp.bytes;const reason=(result.reason||'original is smaller')+' · written as WebP';report.reasons[reason]=(report.reasons[reason]||0)+1;}
    else{report.skipped++;report.afterBytes+=entry.bytes;const reason=result.reason||'original is smaller';report.reasons[reason]=(report.reasons[reason]||0)+1;}
   }
   if(light)lightMs+=performance.now()-began;
  }
  // The decoder costs about 1 MB. Never make a small scene larger just to use KTX2.
  if(quality!=='high'&&report.beforeBytes-report.afterBytes<minSavings){report.reasons['decoder overhead exceeds savings']=report.compressed;report.skipped+=report.compressed;report.compressed=0;report.afterBytes=report.beforeBytes;const kept=changes.filter(c=>c.sameImage);changes.length=0;changes.push(...kept);for(const c of kept)report.afterBytes-=c.entry.bytes-Math.floor((c.url.length-c.url.indexOf(',')-1)*3/4);}
  // a WebP light map is the same picture as the PNG (its rows in the same order): its textures keep flipY
  for(const {entry,url,sameImage} of changes){for(const {image,floor} of entry.targets){if(floor)state.floorImages[floor]=url;else image.url=url;}if(sameImage)continue;for(const texture of entry.textures){texture.userData={...texture.userData,rtaOriginalFlipY:texture.flipY!==false};texture.flipY=false;}}
  report.elapsedMs=Math.round(performance.now()-start);state.textureCompression=report;return report;
 }finally{exporting--;const root=warmRoot?.deref();if(!exporting&&root)queueTextureWarmup(root);}
}
let libraryPromise;
export async function compressionLibraries(){return libraryPromise??=(async()=>{const js=await fetch(new URL('./vendor/basis/basis_transcoder.js',import.meta.url)),wasm=await fetch(new URL('./vendor/basis/basis_transcoder.wasm',import.meta.url));if(!js.ok||!wasm.ok)throw new Error('Offline texture decoder files are missing.');const license=await fetch(new URL('./vendor/basis/LICENSE',import.meta.url));if(!license.ok)throw new Error('Texture codec license is missing.');return {textureCodecLicense:await license.text(),textureTranscoderJS:await js.text(),textureTranscoderWASM:dataURL(new Uint8Array(await wasm.arrayBuffer()),'wasm').split(',')[1]};})().catch(error=>{libraryPromise=null;throw error;});}
export function exportTextureSources(root){const sources=new Map();root?.traverse(node=>{for(const m of [].concat(node.material||[]))for(const value of Object.values(m))if(value?.isTexture){const url=value.source?.rtaEncodedURL||value.rtaPackedPNG||value.image?.src;if(typeof url==='string'&&url.startsWith('data:image/'))sources.set(url,value.source);}});return sources;}
export function queueTextureWarmup(root){if(!root?.traverse||typeof document==='undefined')return;const generation=++warmGeneration;clearTimeout(warmTimer);if(!['on','small'].includes(document.getElementById('webTextureCompression')?.value))return;if(typeof WeakRef==='function')warmRoot=new WeakRef(root);warmTimer=setTimeout(async()=>{if(exporting||document.hidden)return;const images=new Map(),textures=[],materials=[],sources=exportTextureSources(root),protectedNodes=[];root.traverse(node=>{let protectedNode=false;for(let p=node;p;p=p.parent)if(p.userData?.rta_system_road===true||p.userData?.road_object?.scene_role==='layout'){protectedNode=true;break;}const nodeMaterials=[];for(const m of [].concat(node.material||[])){const record={uuid:m.uuid,userData:m.userData};for(const [slot,t] of Object.entries(m))if(t?.isTexture&&!t.isCompressedTexture){const url=t.source?.rtaEncodedURL||t.image?.src;if(typeof url!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(url))continue;images.set(t.source.uuid,{uuid:t.source.uuid,url});textures.push({uuid:t.uuid,image:t.source.uuid,flipY:t.flipY});record[slot]=t.uuid;}materials.push(record);if(protectedNode)nodeMaterials.push(m.uuid);}if(protectedNode&&nodeMaterials.length)protectedNodes.push({uuid:node.uuid,type:'Mesh',material:nodeMaterials,userData:{road_object:{scene_role:'layout'}}});});
  const maxSize=Number(document.getElementById('webTextureSize')?.value)||1024;
  const plan=textureCompressionPlan({scene:{object:{uuid:'warmup',type:'Scene',children:protectedNodes},images:[...images.values()],textures,materials}},{quality:document.getElementById('webTextureCompression')?.value==='small'?'small':'high',maxSize});
  let checked=0;const note=document.getElementById('webTextureCacheNote');for(const entry of plan){if(exporting||document.hidden||generation!==warmGeneration||!['on','small'].includes(document.getElementById('webTextureCompression')?.value))break;checked++;if(note)note.textContent=`Preparing texture cache ${checked} / ${plan.length}…`;if(entry.eligible&&entry.bytes>=16384)await compress(entry.url,{mode:entry.mode,srgb:entry.srgb,rdo:entry.rdo,maxSize:entry.maxSize||maxSize,flipY:entry.flipY,normal:entry.normal,mips:entry.mips,source:sources.get(entry.url),timeout:entry.mode==='uastc'?30000:10000});}if(note&&generation===warmGeneration)note.textContent=checked>=plan.length?'Texture cache ready · unchanged images are reused on export.':'Cached textures will be reused; remaining work resumes when available.';
 },1500);}

if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{const root=warmRoot?.deref();if(!document.hidden&&root)queueTextureWarmup(root);});
