// Progressive offline folder: one compressed record per resource; no city-sized JSON string.
import {encodeWebState,readWebState} from './web-state.js';
import {buildWebHTML,mobileWebHTML,unpackImages,unpackMeshes} from './web-export.js';
import {createHTMLFileCache} from './html-file-cache.js';
import {packageResourceCache} from './package-resource-cache.js';

const mobileReadme=name=>"\r\n\r\nPHONES AND TABLETS: "+name+"-mobile.html\r\nIt needs the ui and objects folders beside it, which a phone cannot load from its own storage. Open it from a web address (a web server, or a folder a web server publishes).\r\nTo put the scene on a phone as one file, use the 3D tab's Mobile version section: it makes a single HTML file with everything inside, which opens on the phone with no network.\r\nQuality (the gear button) sets resolution, shadows and plant detail; the phone remembers it.";

export function planWebPackage(state){
 const resources=[],lookup=new Map();
 const add=(kind,value)=>{const id=kind+'/'+value.uuid;resources.push({id,kind,value});lookup.set(value.uuid,id);return id;};
 for(const kind of ['images','textures','materials','geometries'])for(const value of state.scene[kind]||[])add(kind,value);
 const patches=[];let batch=[],triangles=0;
 const flush=()=>{if(batch.length){patches.push(batch);batch=[];triangles=0;}};
 const skeleton=node=>{if(node.type==='SkinnedMesh')throw new Error('Use Single portable HTML for scenes containing skinned animation.');const copy={...node};copy.children=[];for(const child of node.children||[]){
  if(child.geometry){const g=state.scene.geometries?.find(g=>g.uuid===child.geometry),packed=state.scene.rtaMeshes?.[g?.userData?.rtaMesh],n=(packed?.indices||g?.data?.index?.array?.length||g?.data?.attributes?.position?.array?.length/3||0)/3;if(triangles+n>400000)flush();triangles+=n;batch.push({parent:node.uuid,object:child});if(batch.length>=128)flush();}
  else copy.children.push(skeleton(child));
 }return copy;};
 const object=skeleton(state.scene.object);flush();
 return {resources,lookup,patches,initial:{...state,progressivePackage:true,scene:{...state.scene,object,geometries:[],materials:[],textures:[],images:[],rtaMeshes:{}}}};
}

// Classic scripts load from file:// as well as HTTP. The callback releases each resource
// after decoding; resources are never embedded in the HTML or concatenated into one string.
export async function runWebPackage(readState,unpackImages,unpackMeshes,cacheFactory,packageCache){
 const status=document.getElementById('status'),loading=document.getElementById('loading');
 const visible=()=>!document.hidden?Promise.resolve():new Promise(resolve=>{const resumed=()=>{if(!document.hidden){document.removeEventListener('visibilitychange',resumed);resolve();}};document.addEventListener('visibilitychange',resumed);});
 const load=path=>new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=path;script.onload=()=>{script.remove();const value=window.__roadResource;delete window.__roadResource;resolve(value);};script.onerror=()=>{script.remove();reject(new Error('Missing package file: '+path));};document.head.append(script);});
 const manifest=window.__roadPackage;
 const cached=await packageCache(document,manifest,cacheFactory);
 const read=async path=>cached.read(path,async()=>{const entry=await load(path);if(!entry)throw new Error('Empty package file: '+path);return readState({getElementById:id=>id==='road-scene'?{textContent:JSON.stringify(entry.header)}:{textContent:entry.parts[Number(id.slice(13))]}});});
 const initial=(await read(manifest.initial)).value;
 const environment={background:initial.scene.object.background,environment:initial.scene.object.environment};
 // Packed meshes are unpacked in background workers: on the page each step of the unpacking waited behind
 // the 3D view's frames, so a large scene took minutes. Same function, same result; the page's own copy
 // is used where a worker cannot start.
 const meshPool=(()=>{try{
  if(typeof Worker!=='function'||typeof Blob!=='function'||!URL?.createObjectURL)return null;
  const source='const unpackMeshes='+unpackMeshes.toString()+';\nself.onmessage=async({data})=>{try{const json=await unpackMeshes(data.json),moved=[];for(const g of json.geometries||[]){const d=g.data;if(!d)continue;for(const a of Object.values(d.attributes||{}))if(a.array?.buffer)moved.push(a.array.buffer);if(d.index?.array?.buffer)moved.push(d.index.array.buffer);}postMessage({id:data.id,json},[...new Set(moved)]);}catch(error){postMessage({id:data.id,error:String(error&&error.message||error)});}};';
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'})),size=Math.max(1,Math.min(4,(navigator.hardwareConcurrency||4)-1)),workers=[],jobs=new Map();let serial=0,turn=0,broken=false;
  const fail=()=>{broken=true;for(const job of jobs.values())job.fallback();jobs.clear();};
  for(let i=0;i<size;i++){const w=new Worker(url);w.onmessage=({data})=>{const job=jobs.get(data.id);if(!job)return;jobs.delete(data.id);data.error?job.fallback():job.resolve(data.json);};w.onerror=event=>{event.preventDefault?.();fail();};workers.push(w);}
  addEventListener('pagehide',event=>{if(!event.persisted){for(const w of workers)w.terminate();URL.revokeObjectURL(url);}},{once:true});
  return {run(json){if(broken)return null;return new Promise((resolve,reject)=>{const id=++serial;jobs.set(id,{resolve,reject,fallback:()=>unpackMeshes(json).then(resolve,reject)});try{workers[turn++%workers.length].postMessage({id,json});}catch(error){jobs.delete(id);unpackMeshes(json).then(resolve,reject);}});}};
 }catch{return null;}})();
 const unpackInWorker=async json=>{if(!json.rtaMeshes||!Object.keys(json.rtaMeshes).length||!meshPool)return unpackMeshes(json);return (await meshPool.run(json))||unpackMeshes(json);};
 const records=manifest.resources,loaderCache={},pending=new Map();let loader,THREE,geometries={},materials={},textures={},images={};
 const ensure=async id=>{
  await visible();
  if(!id||loaderCache[id])return;
  if(pending.has(id))return pending.get(id);
  const task=(async()=>{const entry=records[id];if(!entry)throw new Error('Unknown package resource '+id);const record=(await read(entry.path)).value;
   if(entry.kind==='images'){const json={images:[record]};unpackImages(json);Object.assign(images,await loader.parseImagesAsync(json.images));}
   if(entry.kind==='textures'){await ensure('images/'+record.image);Object.assign(textures,loader.parseTextures([record],images));}
   if(entry.kind==='materials'){const texIds=[];for(const key of Object.keys(record))if(typeof record[key]==='string'&&records['textures/'+record[key]])texIds.push('textures/'+record[key]);if(texIds.length)await Promise.all(texIds.map(ensure));Object.assign(materials,loader.parseMaterials([record],textures));}
   if(entry.kind==='geometries'){let json={geometries:[record],rtaMeshes:entry.packed?{[record.userData.rtaMesh]:(await read(entry.packed)).value}:{}};const own=json.rtaMeshes[record.userData?.rtaMesh];if(own?.base&&entry.base)json.rtaMeshes[own.base]=(await read(entry.base)).value;json=await unpackInWorker(json);Object.assign(geometries,loader.parseGeometries(json.geometries,loader.parseShapes(initial.scene.shapes||[])));}
   loaderCache[id]=true;
  })();pending.set(id,task);try{await task;}finally{pending.delete(id);}
 };
 window.__roadInitial=initial;
 // the loading screen shows the patches and details loading (its bar from 60 % to 98 %)
 const onScreen=(text,part)=>{const t=document.getElementById('loadText'),b=document.getElementById('loadBar');if(t)t.textContent=text;if(b)b.style.width=(60+38*Math.min(1,part)).toFixed(1)+'%';};
 // The regular viewer creates the controls/UI first; geometry patches follow it.
 window.addEventListener('road-viewer-ready',async()=>{try{
  const viewer=window.roadViewer;THREE=viewer.THREE;loader=new THREE.ObjectLoader();
  const scene=viewer.scene;
  const animations=loader.parseAnimations(initial.scene.animations||[]);
  for(const key of ['background','environment']){const uuid=environment[key];if(typeof uuid==='string'&&records['textures/'+uuid]){await ensure('textures/'+uuid);scene[key]=textures[uuid];}}
  let loaded=0,refreshDirty=false;
  const hasCached=typeof cached.has==='function';
  const allCached=hasCached&&manifest.patches.length>0&&manifest.patches.every(p=>cached.has(p));
  if(allCached){
   loading.textContent=`Restoring cached scene (${manifest.patches.length} parts)…`;
   onScreen(loading.textContent,0.1);
  }
  for(const path of manifest.patches){
   const isCached=hasCached&&cached.has(path);
   if(!allCached&&(!isCached||loaded%24===0)){
    await visible();
    const why=!isCached&&typeof cached.reason==='function'?cached.reason():'';
    loading.textContent=isCached?`Restoring cached scene ${loaded+1} / ${manifest.patches.length}…`:`Loading scene patches ${loaded+1} / ${manifest.patches.length}…${why?' (cache not used: '+why+')':''}`;
    onScreen(loading.textContent,loaded/(manifest.patches.length+manifest.details.length));
   }
   const patch=(await read(path)).value;
   const deps=new Set();
   const collect=node=>{if(node.geometry)deps.add('geometries/'+node.geometry);for(const uuid of [].concat(node.material||[]))deps.add('materials/'+uuid);for(const child of node.children||[])collect(child);};
   for(const item of patch)collect(item.object);
   const depList=[...deps].filter(id=>!loaderCache[id]);
   for(let d=0;d<depList.length;d+=8)await Promise.all(depList.slice(d,d+8).map(ensure));
   for(const item of patch){
    const parent=scene.getObjectByProperty('uuid',item.parent);if(!parent)throw new Error('Missing patch parent '+item.parent);
    parent.add(loader.parseObject(item.object,geometries,materials,textures,animations));
   }
   loaded++;
   refreshDirty=true;
   const hasVidLoader=!!document.getElementById('rtaVideoLoader');
   if(!isCached&&!hasVidLoader&&(loaded%24===0||loaded===manifest.patches.length)){
    await viewer.refreshObjects();
    refreshDirty=false;
   }
   if(isCached){
    if(loaded%64===0){
     onScreen(`Restoring cached scene (${loaded} / ${manifest.patches.length})…`,loaded/(manifest.patches.length+manifest.details.length));
     await new Promise(resolve=>setTimeout(resolve,0));
    }
   }else{
    window.dispatchEvent(new CustomEvent('road-package-progress',{detail:{loaded,total:manifest.patches.length}}));
    await new Promise(resolve=>setTimeout(resolve,hasVidLoader?28:4));
   }
  }
  if(allCached)window.dispatchEvent(new CustomEvent('road-package-progress',{detail:{loaded,total:manifest.patches.length}}));
  for(let i=0;i<manifest.details.length;i++){const detail=manifest.details[i];loading.textContent=`Loading building details ${i+1} / ${manifest.details.length}…`;onScreen(loading.textContent,(manifest.patches.length+i)/(manifest.patches.length+manifest.details.length));await viewer.mergeDetails(detail.kind,(await read(detail.path)).value);refreshDirty=true;if(document.getElementById('rtaVideoLoader'))await new Promise(r=>setTimeout(r,12));}
  if(refreshDirty||manifest.details.length||document.getElementById('rtaVideoLoader'))await viewer.refreshObjects();
  const actual=viewer.selection.list().length,expected=manifest.selectableObjects;
  if(expected!=null&&actual!==expected)throw new Error(`Expected ${expected} selectable objects; loaded ${actual}.`);
  const copies=new Set(viewer.selection.list().map(info=>info.copy_id));if(manifest.expectedBuildingCopies.some(id=>!copies.has(id)))throw new Error('Some building copies were not loaded.');
  viewer.packageLoaded=true;loading.hidden=true;status.textContent=`Loaded ${loaded} patches · ${actual} selectable buildings / objects`;
  await cached.finish();viewer.packageCache=cached.stats();
  window.dispatchEvent(new CustomEvent('road-package-ready',{detail:{patches:loaded,selectableObjects:actual}}));
 }catch(error){loading.hidden=false;loading.textContent='Could not load the complete scene: '+error.message;console.error(error);window.dispatchEvent(new CustomEvent('road-package-failed'));}} ,{once:true});
 // Restore background only once its image resource has been decoded.
 if(typeof initial.scene.object.background==='string')delete initial.scene.object.background;
 delete initial.scene.object.environment;
 const header=document.getElementById('road-scene');header.textContent=JSON.stringify(initial);
 const script=document.createElement('script');script.src='ui/viewer.js';document.body.append(script);
}

// ZIP STORE, with streamed CRC calculation and Blob parts (no full archive ArrayBuffer).
// options.utf8: names flagged as UTF-8 (general purpose bit 11), so non-Latin names unpack unchanged.
export async function zipWebFiles(files,progress=()=>{},{utf8=false}={}){
 const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c;}
 const parts=[],central=[];let offset=0;
 const header=(size,signature)=>{const bytes=new Uint8Array(size);new DataView(bytes.buffer).setUint32(0,signature,true);return bytes;};
 let fileIndex=0;for(const [path,blob] of files){
  progress(`Archiving file ${++fileIndex} / ${files.size}…`);
  if(blob.size>0xffffffff)throw new Error('A package asset exceeds the ZIP size limit.');
  let crc=0xffffffff;for await(const bytes of blob.stream())for(let i=0,n=bytes.length;i<n;i++)crc=table[(crc^bytes[i])&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
  const name=new TextEncoder().encode(path),local=header(30,0x04034b50),v=new DataView(local.buffer);v.setUint16(4,20,true);if(utf8)v.setUint16(6,0x0800,true);v.setUint32(14,crc,true);v.setUint32(18,blob.size,true);v.setUint32(22,blob.size,true);v.setUint16(26,name.length,true);
  parts.push(local,name,blob);const directory=header(46,0x02014b50),d=new DataView(directory.buffer);d.setUint16(4,20,true);d.setUint16(6,20,true);if(utf8)d.setUint16(8,0x0800,true);d.setUint32(16,crc,true);d.setUint32(20,blob.size,true);d.setUint32(24,blob.size,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);central.push(directory,name);offset+=30+name.length+blob.size;
 }
 const centralSize=central.reduce((sum,p)=>sum+p.length,0);if(offset+centralSize>0xffffffff||files.size>65535)throw new Error('The package exceeds the ZIP size limit.');
 const end=header(22,0x06054b50),e=new DataView(end.buffer);e.setUint16(8,files.size,true);e.setUint16(10,files.size,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:'application/zip'});
}

// options.mobile: <name>-mobile.html beside <name>.html, on the same files; options.name: the project name; options.cache: embed HTML cache support + pre-built ui/scene-cache.bin in ZIP
export async function buildWebPackage(state,libraries,progress=()=>{},options={}){
 const name=options.name||'road-scene';
 const cacheEnabled=options.cache!==false;
 if(state.pendingMeshes?.size)throw new Error('Pack the large meshes before creating the folder export.');
 const plan=planWebPackage(state),files=new Map();let serial=0;
 const put=(path,value)=>files.set(path,new Blob([value],{type:path.endsWith('.js')?'text/javascript':'text/plain'}));
 // The scene cache holds the whole scene, in files of at most PART_CHARS letters of records each
 // (≤ 40 MB on disk, under the 50 MB / 100 MB file limits of GitHub and most hosts); the first is
 // scene-cache.bin, the others scene-cache-2.bin, scene-cache-3.bin… (manifest.preCacheParts).
 const PART_CHARS=40*1048576,RECORD_CHARS=96*1048576;
 const cacheParts=[];let partRecords=[],partChars=0,preCacheBytes=0,preCacheCount=0,preCacheBlob=null,preCacheScriptBlob=null,cacheError=null;
 const tierHigh=[],tierGeom=[],tierImg=[];
 const flushCachePart=async()=>{
  if(!partRecords.length)return;
  const index=cacheParts.length,records=partRecords,chars=partChars;partRecords=[];partChars=0;
  progress('Compressing scene cache bundle '+(index+1)+'…');
  let payload;
  if(typeof CompressionStream==='function'&&typeof Response==='function'){
   const jsonParts=['{'];records.forEach(([k,v],i)=>jsonParts.push((i?',':'')+JSON.stringify(k)+':'+JSON.stringify(v)));jsonParts.push('}');
   payload={recordsGzip:new Uint8Array(await new Response(new Blob(jsonParts).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()),bytes:chars};
  }else payload={records:Object.fromEntries(records),bytes:chars};
  const blob=await createHTMLFileCache().pack(payload,'folder-records-v1:'+manifest.cacheKey+(index?'#'+index:''));
  const path=index?'scene-cache-'+(index+1)+'.bin':'scene-cache.bin';
  files.set(path,blob);cacheParts.push({path,size:blob.size,paths:records.map(r=>r[0])});
  preCacheBytes+=blob.size;preCacheCount+=records.length;if(!index)preCacheBlob=blob;
 };
 const tryStageCache=async(path,value)=>{
  if(!cacheEnabled)return;
  let text;try{text=JSON.stringify({format:'road-resource',value});}catch{return;}
  if(text.length>RECORD_CHARS)return;
  if(partChars&&partChars+text.length>PART_CHARS)await flushCachePart();
  partRecords.push([path,text]);partChars+=text.length;
 };
 const resource=async (value,tier='high')=>{
  const path='objects/resource-'+serial+++'.js';
  const {header,blocks}=await encodeWebState({format:'road-resource',value});
  files.set(path,new Blob(['window.__roadResource={header:',JSON.stringify(header),',parts:[',...blocks.flatMap((block,i)=>[(i?',"':'"'),block.slice(block.indexOf('>')+1,block.indexOf('</script>')),'"']),']};'],{type:'text/javascript'}));
  if(cacheEnabled){
   if(tier==='high')tierHigh.push({path,value});
   else if(tier==='geom')tierGeom.push({path,value});
   else tierImg.push({path,value});
  }
  return path;
 };
 const manifest={cacheKey:crypto.randomUUID(),cacheEnabled,cacheMaxRecordBytes:32*1048576,cacheMaxTotalBytes:256*1048576,cacheMaxRecordChars:RECORD_CHARS,cacheMaxTotalChars:2048*1048576,cacheImages:true,sizes:{},resources:{},patches:[],details:[],selectableObjects:state.exportStats?.selectableObjects,expectedBuildingCopies:state.exportStats?.expectedBuildingCopies||[]};
 const basePaths=new Map();   // a mesh shared by baked copies (packWebMeshes shareBaked): one file
 for(const entry of plan.resources){progress('Packaging '+entry.kind+' '+(++serial)+'…');const tier=entry.kind==='images'?'img':entry.kind==='geometries'?'geom':'high';const record={kind:entry.kind,path:await resource(entry.value,tier)};if(entry.kind==='geometries'&&state.scene.rtaMeshes?.[entry.value.userData?.rtaMesh]){const own=state.scene.rtaMeshes[entry.value.userData.rtaMesh];record.packed=await resource(own,'geom');if(own.base&&state.scene.rtaMeshes[own.base]){if(!basePaths.has(own.base))basePaths.set(own.base,await resource(state.scene.rtaMeshes[own.base],'geom'));record.base=basePaths.get(own.base);}}manifest.resources[entry.id]=record;}
 for(const patch of plan.patches)manifest.patches.push(await resource(patch,'high'));
 for(const kind of ['floorCatalog','floorImages','propertyImages']){const values=plan.initial[kind]||{};plan.initial[kind]={};for(const [key,value] of Object.entries(values))manifest.details.push({kind,path:await resource({[key]:value},'high')});}
 manifest.initial=await resource(plan.initial,'high');
 for(const [path,blob] of files)manifest.sizes[path]=blob.size;
 if(cacheEnabled){
  try{
   for(const tier of [tierHigh,tierGeom,tierImg]){for(const item of tier)await tryStageCache(item.path,item.value);tier.length=0;}
   await flushCachePart();
   if(cacheParts.length){
    manifest.preCache='scene-cache.bin';manifest.preCacheParts=cacheParts;
    // file:// cannot fetch the .bin files: a small single-file cache is also written as a script
    if(cacheParts.length===1&&preCacheBlob.size<=48*1048576){
     const rawBytes=new Uint8Array(await preCacheBlob.arrayBuffer()),b64Parts=['window.__roadSceneCache=['],chunk=196608;
     for(let at=0;at<rawBytes.length;at+=chunk){
      const slice=rawBytes.subarray(at,Math.min(at+chunk,rawBytes.length));
      let b64;
      if(typeof slice.toBase64==='function')b64=slice.toBase64();
      else{let bin='';for(let k=0;k<slice.length;k+=8192)bin+=String.fromCharCode.apply(null,slice.subarray(k,k+8192));b64=btoa(bin);}
      b64Parts.push((at?',':'')+JSON.stringify(b64));
     }
     b64Parts.push('];');
     preCacheScriptBlob=new Blob(b64Parts,{type:'text/javascript'});
     files.set('scene-cache.js',preCacheScriptBlob);
     manifest.preCacheScript='scene-cache.js';
    }
   }
  }catch(e){
   cacheError=e?.message||String(e);
   console.warn('Scene cache bundle failed:',e);
   for(const part of cacheParts)files.delete(part.path);files.delete('scene-cache.js');cacheParts.length=0;preCacheBlob=null;preCacheScriptBlob=null;preCacheBytes=0;preCacheCount=0;delete manifest.preCache;delete manifest.preCacheParts;delete manifest.preCacheScript;
  }
 }
 let html=buildWebHTML({format:state.format,htmlCache:cacheEnabled,scene:{object:{children:[]}}},{});
 html=html.replace(/<script id="road-libraries"[^>]*>[\s\S]*?<\/script>/,'<script id="road-libraries" type="application/json"></script>');
 const start=html.lastIndexOf('<script>'),end=html.indexOf('</script>',start);
 let runtime=html.slice(start+8,end);
 // Populate the shared payload contract before starting the viewer. Do not rewrite
 // a particular runtime source line: cache-aware viewers read libraries in a callback.
 runtime="document.getElementById('road-libraries').textContent=JSON.stringify(window.__roadLibraries);\n"+runtime;
 put('ui/viewer.js',runtime);put('ui/libraries.js','window.__roadLibraries='+JSON.stringify(libraries)+';');
 const styles=[];html=html.replace(/<style>([\s\S]*?)<\/style>/g,(_,css)=>{styles.push(css);return '';});put('ui/styles.css',styles.join('\n'));html=html.replace('</head>','<link rel="stylesheet" href="ui/styles.css"></head>');
 const boot='window.__roadPackage='+JSON.stringify(manifest)+';('+runWebPackage.toString()+')('+readWebState.toString()+','+unpackImages.toString()+','+unpackMeshes.toString()+','+createHTMLFileCache.toString()+','+packageResourceCache.toString()+').catch(error=>{document.getElementById("loading").textContent=error.message;console.error(error);});';put('ui/package.js',boot);
 html=html.slice(0,html.lastIndexOf('<script>'))+'<script src="ui/libraries.js"></script><script src="ui/package.js"></script></body></html>';
 if(typeof options.customizeHtml==='function')html=await options.customizeHtml(html);
 put(name+'.html',html);if(options.mobile)put(name+'-mobile.html',mobileWebHTML(html));
 put('README.txt','Extract the entire ZIP into one folder, then upload all files (including scene-cache.bin and any scene-cache-2.bin, scene-cache-3.bin…, scene-cache.js, ui/, and objects/) or open '+name+'.html in Chrome or Edge. When hosted over HTTP/HTTPS, visitors download the scene-cache .bin files (a few at a time) on their first visit; on local file://, Chrome reads scene-cache.js on first open and reloads from browser cache thereafter.'+(options.mobile?mobileReadme(name):''));
 progress('Creating folder download…');const zip=await zipWebFiles(files,progress);zip.exportReport={textureCompression:state.textureCompression||null,packageBytes:zip.size,files:files.size,patches:manifest.patches.length,selectableObjects:manifest.selectableObjects,cacheEnabled,preCacheBytes,preCacheFiles:cacheParts.length,preCacheScriptBytes:preCacheScriptBlob?preCacheScriptBlob.size:0,preCacheRecords:preCacheCount,cacheError};return zip;
}

// Split a large static mesh into bounded triangle patches before compression.
// Triangles, UVs, normals, material groups and transforms are preserved.
export function splitWebPackageMeshes(THREE,state,maxTriangles=60000){
 const pending=state.pendingMeshes;if(!pending?.size)return 0;let count=0;
 for(const [key,entry] of [...pending]){
  const geometry=entry.geometry,total=geometry.index?.count??geometry.attributes.position.count;
  if(total<=maxTriangles*3||geometry.drawRange.start!==0||Number.isFinite(geometry.drawRange.count))continue;
  const users=[];const visit=node=>{if((state.scene.geometries||[]).some(g=>g.uuid===node.geometry&&g.userData?.rtaMesh===key))users.push(node);for(const child of node.children||[])visit(child);};visit(state.scene.object);
  if(!users.length||users.some(n=>n.type!=='Mesh'))continue;
  const chunks=[];
  for(let start=0;start<total;start+=maxTriangles*3){
   const end=Math.min(total,start+maxTriangles*3),map=new Map(),vertices=[],indices=[];
   for(let i=start;i<end;i++){const old=geometry.index?geometry.index.getX(i):i;if(!map.has(old)){map.set(old,vertices.length);vertices.push(old);}indices.push(map.get(old));}
   const part=new THREE.BufferGeometry();part.name=geometry.name;
   for(const [name,a] of Object.entries(geometry.attributes)){
    const source=a.isInterleavedBufferAttribute?a.data.array:a.array,stride=a.isInterleavedBufferAttribute?a.data.stride:a.itemSize,offset=a.isInterleavedBufferAttribute?a.offset:0,array=new source.constructor(vertices.length*a.itemSize);
    for(let i=0;i<vertices.length;i++)for(let c=0;c<a.itemSize;c++)array[i*a.itemSize+c]=source[vertices[i]*stride+offset+c];
    part.setAttribute(name,new THREE.BufferAttribute(array,a.itemSize,a.normalized));
   }
   part.setIndex(indices);if(geometry.rtaBakeSource?.orig)Object.defineProperty(part,'rtaBakeSource',{value:{geometry:geometry.rtaBakeSource.geometry,orig:Uint32Array.from(vertices,v=>geometry.rtaBakeSource.orig[v])},configurable:true});for(const group of geometry.groups){const lo=Math.max(start,group.start),hi=Math.min(end,group.start+group.count);if(hi>lo)part.addGroup(lo-start,hi-lo,group.materialIndex);}
   const placeholder=new THREE.BufferGeometry();placeholder.userData={...geometry.userData,rtaMesh:part.uuid};const json=placeholder.toJSON();state.scene.geometries.push(json);pending.set(part.uuid,{...entry,geometry:part});chunks.push(json.uuid);count++;
  }
  const oldIds=new Set(state.scene.geometries.filter(g=>g.userData?.rtaMesh===key).map(g=>g.uuid));state.scene.geometries=state.scene.geometries.filter(g=>!oldIds.has(g.uuid));pending.delete(key);
  for(const node of users){const pieces=chunks.map((id,i)=>{const piece={...node,uuid:THREE.MathUtils.generateUUID(),name:(node.name||'Mesh')+' · part '+(i+1),geometry:id,userData:{}};delete piece.matrix;delete piece.position;delete piece.rotation;delete piece.quaternion;delete piece.scale;delete piece.children;return piece;});node.type='Group';delete node.geometry;delete node.material;node.children=[...pieces,...node.children||[]];}
 }
 return count;
}
