// Embedded in the offline folder loader. Cache decoded records, never GPU objects.
export async function packageResourceCache(doc,manifest,factory,env=globalThis){
 if(manifest?.cacheEnabled===false){
  return {read:(_path,load)=>load(),finish:async()=>{},stats:()=>({hits:0,records:0,bytes:0,skipped:0,complete:true,disabled:true})};
 }
 const cache=factory({env}),identity=(env.location?.origin||'')+(env.location?.pathname||''),key='folder-records-v1:'+manifest.cacheKey;
 const maxRec=manifest.cacheMaxRecordBytes||1048576,maxTotal=manifest.cacheMaxTotalBytes||32*1048576;
 let folder=null,records=Object.create(null),bytes=0,complete=false,hits=0,skipped=0,dirty=false,idbLoaded=false,reason='';
 // why the pre-built cache file was not used (shown on the loading screen, the button and the console)
 const skip=(what,error)=>{reason=what+(error?': '+(error.message||error):'');try{env.console?.warn?.('Road scene cache not used: '+reason);}catch{}};
 const excluded=new Set([manifest.initial,...Object.values(manifest.resources||{}).filter(r=>r.kind==='images').map(r=>r.path)]);
 const button=doc.createElement('button');button.type='button';button.dataset.roadInternal='';button.textContent='Enable folder cache';button.title='Choose this export folder or use automatic browser cache so reloading skips decoding every file.';
 (doc.querySelector('footer')||doc.body).append(button);
 const label=message=>button.textContent=message;
 const setLoadText=message=>{const t=doc.getElementById?.('loadText');if(t)t.textContent=message;};
 const readBundle=async data=>{
  if(data?.records)return {records:data.records,bytes:data.bytes||0};
  if(data?.recordsGzip&&typeof env.DecompressionStream==='function'&&typeof env.Response==='function'&&typeof env.Blob==='function'){
   const text=await new env.Response(new env.Blob([data.recordsGzip]).stream().pipeThrough(new env.DecompressionStream('gzip'))).text();
   return {records:JSON.parse(text),bytes:data.bytes||text.length*2};
  }
  return null;
 };
 const idbOpen=()=>{if(!env.indexedDB)return Promise.resolve(null);return new Promise(resolve=>{try{const r=env.indexedDB.open('road-agent-package-cache-v1',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('packages'))r.result.createObjectStore('packages');};r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>resolve(null);}catch{resolve(null);}});};
 const idbGet=async k=>{const db=await idbOpen();if(!db)return null;return new Promise(resolve=>{try{const tx=db.transaction('packages','readonly'),req=tx.objectStore('packages').get(k);let out=null;req.onsuccess=()=>out=req.result||null;req.onerror=()=>resolve(null);tx.oncomplete=()=>{db.close();resolve(out);};tx.onabort=()=>{db.close();resolve(null);};}catch{try{db.close();}catch{}resolve(null);}});};
 const idbPut=async(k,v)=>{const db=await idbOpen();if(!db)return false;return new Promise(resolve=>{try{const tx=db.transaction('packages','readwrite');tx.objectStore('packages').put(v,k);tx.oncomplete=()=>{db.close();resolve(true);};tx.onabort=tx.onerror=()=>{db.close();resolve(false);};}catch{try{db.close();}catch{}resolve(false);}});};
 try{
  folder=await cache.restore(identity);
  if(folder&&manifest.cacheKey){const saved=await readBundle(await cache.read(folder,key));if(saved?.records){records=Object.assign(Object.create(null),saved.records);bytes=saved.bytes||0;label('Folder cache loaded');}}
  if(!Object.keys(records).length&&env.indexedDB&&manifest.cacheKey){const saved=await readBundle(await idbGet(key));if(saved?.records){records=Object.assign(Object.create(null),saved.records);bytes=saved.bytes||0;idbLoaded=true;label('HTML cache loaded ('+Object.keys(records).length+' records)');}}
  if(!Object.keys(records).length&&manifest.preCache&&typeof env.fetch==='function'&&env.location?.protocol!=='file:'&&typeof cache.unpack==='function'){
   try{setLoadText('Downloading scene bundle…');const resp=await env.fetch(manifest.preCache);if(resp?.ok){setLoadText('Unpacking scene bundle…');const bundle=await readBundle(await cache.unpack(await resp.blob(),key));if(bundle?.records){records=Object.assign(Object.create(null),bundle.records);bytes=bundle.bytes||0;dirty=true;label('Scene cache loaded ('+Object.keys(records).length+' records)');}else skip('this browser cannot unpack '+manifest.preCache);}else skip(manifest.preCache+' could not be downloaded (HTTP '+(resp?.status??'error')+')');}catch(e){skip(manifest.preCache+' could not be read',e);}
  }
  if(!Object.keys(records).length&&manifest.preCacheScript&&env.location?.protocol==='file:'&&typeof doc.createElement==='function'&&doc.head?.append&&typeof cache.unpack==='function'){
   try{
    setLoadText('Loading local scene cache…');
    await new Promise((resolve,reject)=>{const s=doc.createElement('script');s.src=manifest.preCacheScript;s.onload=()=>{s.remove?.();resolve();};s.onerror=()=>{s.remove?.();reject(new Error('Missing local cache script'));};doc.head.append(s);});
    const chunks=env.__roadSceneCache;delete env.__roadSceneCache;
    if(Array.isArray(chunks)&&chunks.length){
     setLoadText('Unpacking local scene cache…');
     const parts=chunks.map(c=>{const bin=(env.atob||atob)(c),arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);return arr;});
     const B=env.Blob||Blob;
     const bundle=await readBundle(await cache.unpack(new B(parts,{type:'application/octet-stream'}),key));
     if(bundle?.records){records=Object.assign(Object.create(null),bundle.records);bytes=bundle.bytes||0;dirty=true;label('Local cache loaded ('+Object.keys(records).length+' records)');}
     else skip('this browser cannot unpack '+manifest.preCacheScript);
    }else skip(manifest.preCacheScript+' holds no cache');
   }catch(e){skip(manifest.preCacheScript+' could not be read',e);}
  }
 }catch(e){skip('the cache could not be opened',e);}
 const startedEmpty=!Object.keys(records).length;
 if(startedEmpty&&reason)label('Cache not used: '+reason);
 async function save(){if(!folder||!manifest.cacheKey)return;label('Saving folder cache...');const result=await cache.write(folder,key,{records,bytes});label(result.saved?'Folder cache saved: '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)':'Cache not saved: '+result.reason);}
 async function saveIDB(){
  if(!env.indexedDB||!Object.keys(records).length)return false;
  let payload={records,bytes,savedAt:Date.now()};
  if(bytes>8*1048576&&typeof env.CompressionStream==='function'&&typeof env.Response==='function'&&typeof env.Blob==='function'){
   try{
    const parts=['{'];let first=true;
    for(const [k,v] of Object.entries(records)){parts.push((first?'':',')+JSON.stringify(k)+':'+JSON.stringify(v));first=false;}
    parts.push('}');
    const gz=await new env.Response(new env.Blob(parts).stream().pipeThrough(new env.CompressionStream('gzip'))).arrayBuffer();
    payload={recordsGzip:new Uint8Array(gz),bytes,savedAt:Date.now()};
   }catch{}
  }
  return idbPut(key,payload);
 }
 button.onclick=async()=>{button.disabled=true;try{if(env.showDirectoryPicker||typeof cache.choose==='function'){const filename=env.location?.protocol==='file:'?decodeURIComponent((env.location.pathname||'').split('/').pop()):null;folder=await cache.choose(identity,filename);await save();}else if(env.indexedDB){const ok=await saveIDB();label(ok?'Browser cache saved: '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)':'Browser cache unavailable');}}catch(e){if(e.name!=='AbortError')label(e.message);}finally{button.disabled=false;}};
 return {
  async read(path,load){
   if(Object.hasOwn(records,path)){hits++;return JSON.parse(records[path]);}
   const value=await load();
   if(!excluded.has(path)&&(manifest.sizes?.[path]||0)<maxRec){const text=JSON.stringify(value),size=text.length*2;if(size<=maxRec&&bytes+size<=maxTotal){records[path]=text;bytes+=size;dirty=true;}else skipped++;}else skipped++;
   return value;
  },
  async finish(){
   complete=true;
   let idbSaved=idbLoaded;
   if(env.indexedDB&&(dirty||!idbLoaded)&&Object.keys(records).length)idbSaved=await saveIDB();
   if(folder)try{await save();}catch(e){label('Cache not saved: '+e.message);}
   else if(idbSaved)label('HTML cache active · '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)');
   else label('Enable folder cache ('+Object.keys(records).length+' records ready)');
  },
  stats:()=>({hits,records:Object.keys(records).length,bytes,skipped,complete,reason}),
  reason:()=>startedEmpty?reason:'',
  has:path=>Object.hasOwn(records,path)
 };
}
