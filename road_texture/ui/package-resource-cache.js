// Embedded in the offline folder loader. Cache decoded records, never GPU objects.
export async function packageResourceCache(doc,manifest,factory,env=globalThis){
 if(manifest?.cacheEnabled===false){
  return {read:(_path,load)=>load(),finish:async()=>{},stats:()=>({hits:0,records:0,bytes:0,skipped:0,complete:true,disabled:true})};
 }
 const cache=factory({env}),identity=(env.location?.origin||'')+(env.location?.pathname||''),key='folder-records-v1:'+manifest.cacheKey;
 // newer exports count letters (cacheMaxRecordChars / cacheMaxTotalChars) and cache pictures too
 const byChars=Number.isFinite(manifest.cacheMaxRecordChars),maxRec=byChars?manifest.cacheMaxRecordChars:(manifest.cacheMaxRecordBytes||1048576),maxTotal=byChars?(manifest.cacheMaxTotalChars||1024*1048576):(manifest.cacheMaxTotalBytes||32*1048576);
 const sizeOf=text=>byChars?text.length:text.length*2;
 let folder=null,records=Object.create(null),bytes=0,complete=false,hits=0,skipped=0,dirty=false,idbLoaded=false,reason='';
 // bins: the scene-cache .bin files as downloaded ({key, blob}), kept in IndexedDB as they are;
 // fresh: records read from the package files during this visit (saved beside the bins);
 // waiting: path → the download of the .bin file that holds it
 const bins=[],fresh=new Set(),waiting=new Map();let downloads=null;
 // why the pre-built cache file was not used (shown on the loading screen, the button and the console)
 const skip=(what,error)=>{reason=what+(error?': '+(error.message||error):'');try{env.console?.warn?.('Road scene cache not used: '+reason);}catch{}};
 const excluded=new Set([manifest.initial,...(manifest.cacheImages?[]:Object.values(manifest.resources||{}).filter(r=>r.kind==='images').map(r=>r.path))]);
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
 const idbDel=async keys=>{const db=await idbOpen();if(!db)return;return new Promise(resolve=>{try{const tx=db.transaction('packages','readwrite');for(const k of keys)tx.objectStore('packages').delete(k);tx.oncomplete=tx.onabort=tx.onerror=()=>{db.close();resolve();};}catch{try{db.close();}catch{}resolve();}});};
 const take=bundle=>{let n=0;for(const [k,v] of Object.entries(bundle.records)){if(!Object.hasOwn(records,k)){records[k]=v;bytes+=sizeOf(v);n++;}}return n;};
 const partKey=i=>key+(i?'#'+i:'');
 // the scene-cache .bin files: several at a time; a path in one still on its way waits for it
 const downloadParts=async()=>{
  const parts=Array.isArray(manifest.preCacheParts)&&manifest.preCacheParts.length?manifest.preCacheParts:[{path:manifest.preCache}];
  let done=0,failed=0;const total=parts.length;
  const one=async(part,i)=>{
   try{
    const resp=await env.fetch(part.path);
    if(!resp?.ok){failed++;skip(part.path+' could not be downloaded (HTTP '+(resp?.status??'error')+')');return;}
    const blob=await resp.blob(),k=partKey(i),bundle=await readBundle(await cache.unpack(blob,k));
    if(bundle?.records){take(bundle);bins[i]={key:k,blob};dirty=true;}
    else{failed++;skip('this browser cannot unpack '+part.path);}
   }catch(e){failed++;skip(part.path+' could not be read',e);}
   finally{done++;if(total>1&&!complete)setLoadText('Downloading scene bundle '+done+' / '+total+'…');}
  };
  // at most 4 downloads at once, in file order
  const queue=[];let active=0;
  const slot=()=>active<4?(active++,Promise.resolve()):new Promise(r=>queue.push(r));
  const release=()=>{const r=queue.shift();if(r)r();else active--;};
  const jobs=parts.map((part,i)=>slot().then(()=>one(part,i)).finally(release));
  // each path waits only for its own file
  parts.forEach((part,i)=>{if(Array.isArray(part.paths))for(const p of part.paths)if(!Object.hasOwn(records,p))waiting.set(p,jobs[i]);});
  const all=Promise.all(jobs).then(()=>{waiting.clear();if(Object.keys(records).length)label('Scene cache loaded ('+Object.keys(records).length+' records'+(failed?', '+failed+' of '+total+' files failed':'')+')');});
  downloads=all;
  // the first file holds the scene's start and its patches; the others keep coming while the scene builds
  await jobs[0];
  if(parts.length===1||!parts.every(p=>Array.isArray(p.paths)))await all;
  return all;
 };
 // IndexedDB layout of newer exports: key → {v:2, bins:[keys], chunks:[keys]}; each bin a .bin file's
 // blob as downloaded, each chunk {recordsGzip, bytes} of records read from the files
 const readIDB=async()=>{
  const saved=await idbGet(key);if(!saved)return false;
  if(saved.v===2&&(Array.isArray(saved.bins)||Array.isArray(saved.chunks))){
   const got=await Promise.all((saved.bins||[]).map(async(k,i)=>{if(!k)return true;const entry=await idbGet(k);if(!entry?.blob)return false;const bundle=await readBundle(await cache.unpack(entry.blob,entry.key));if(!bundle?.records)return false;take(bundle);bins[i]={key:entry.key,blob:entry.blob};return true;}));
   if(got.includes(false))return false;
   for(const k of saved.chunks||[]){const entry=await idbGet(k);const bundle=await readBundle(entry);if(!bundle?.records)return false;take(bundle);for(const p of Object.keys(bundle.records))fresh.add(p);}
   return Object.keys(records).length>0;
  }
  const bundle=await readBundle(saved);if(!bundle?.records)return false;
  take(bundle);for(const p of Object.keys(bundle.records))fresh.add(p);return true;
 };
 const idbPut=async(k,v)=>{const db=await idbOpen();if(!db)return false;return new Promise(resolve=>{try{const tx=db.transaction('packages','readwrite');tx.objectStore('packages').put(v,k);tx.oncomplete=()=>{db.close();resolve(true);};tx.onabort=tx.onerror=()=>{db.close();resolve(false);};}catch{try{db.close();}catch{}resolve(false);}});};
 try{
  folder=await cache.restore(identity);
  if(folder&&manifest.cacheKey){const saved=await readBundle(await cache.read(folder,key));if(saved?.records){records=Object.assign(Object.create(null),saved.records);bytes=saved.bytes||0;label('Folder cache loaded');}}
  if(!Object.keys(records).length&&env.indexedDB&&manifest.cacheKey){
   try{setLoadText('Reading the browser cache…');if(await readIDB()){idbLoaded=true;label('HTML cache loaded ('+Object.keys(records).length+' records)');}else{records=Object.create(null);bytes=0;bins.length=0;fresh.clear();}}
   catch{records=Object.create(null);bytes=0;bins.length=0;fresh.clear();}
  }
  if(!Object.keys(records).length&&manifest.preCache&&typeof env.fetch==='function'&&env.location?.protocol!=='file:'&&typeof cache.unpack==='function'){
   setLoadText('Downloading scene bundle…');await downloadParts();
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
     const blob=new B(parts,{type:'application/octet-stream'}),bundle=await readBundle(await cache.unpack(blob,key));
     if(bundle?.records){take(bundle);if(manifest.preCacheParts)bins[0]={key,blob};dirty=true;label('Local cache loaded ('+Object.keys(records).length+' records)');}
     else skip('this browser cannot unpack '+manifest.preCacheScript);
    }else skip(manifest.preCacheScript+' holds no cache');
   }catch(e){skip(manifest.preCacheScript+' could not be read',e);}
  }
 }catch(e){skip('the cache could not be opened',e);}
 const startedEmpty=!Object.keys(records).length&&!waiting.size;
 if(startedEmpty&&reason)label('Cache not used: '+reason);
 async function save(){if(!folder||!manifest.cacheKey)return;label('Saving folder cache...');const result=await cache.write(folder,key,{records,bytes});label(result.saved?'Folder cache saved: '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)':'Cache not saved: '+result.reason);}
 const gzipRecords=async list=>{
  const parts=['{'];list.forEach((p,i)=>parts.push((i?',':'')+JSON.stringify(p)+':'+JSON.stringify(records[p])));parts.push('}');
  if(typeof env.CompressionStream==='function'&&typeof env.Response==='function'&&typeof env.Blob==='function'){
   try{return {recordsGzip:new Uint8Array(await new env.Response(new env.Blob(parts).stream().pipeThrough(new env.CompressionStream('gzip'))).arrayBuffer())};}catch{}
  }
  return {records:Object.fromEntries(list.map(p=>[p,records[p]]))};
 };
 async function saveIDB(){
  if(!env.indexedDB||!Object.keys(records).length)return false;
  // older exports: one value with every record, as before
  if(!byChars){
   let payload={records,bytes,savedAt:Date.now()};
   if(bytes>8*1048576){try{const gz=await gzipRecords(Object.keys(records));if(gz.recordsGzip)payload={recordsGzip:gz.recordsGzip,bytes,savedAt:Date.now()};}catch{}}
   return idbPut(key,payload);
  }
  // the .bin files as downloaded, then the other records in chunks of at most 40 M letters
  const old=await idbGet(key),keep=new Set(),binKeys=[],chunkKeys=[];
  for(const [i,bin] of bins.entries()){if(!bin)continue;const k=key+'#bin'+i;binKeys[i]=k;keep.add(k);if(!(old?.v===2&&old.bins?.[i]===k&&idbLoaded)&&!await idbPut(k,{key:bin.key,blob:bin.blob}))return false;}
  const inBins=new Set();for(const [i,part] of (manifest.preCacheParts||[]).entries())if(bins[i])for(const p of part.paths||[])inBins.add(p);
  const rest=Object.keys(records).filter(p=>!inBins.has(p)&&(fresh.has(p)||!bins.length));
  let group=[],chars=0;const groups=[];
  for(const p of rest){const n=records[p].length;if(group.length&&chars+n>40*1048576){groups.push(group);group=[];chars=0;}group.push(p);chars+=n;}
  if(group.length)groups.push(group);
  for(const [j,list] of groups.entries()){const k=key+'#rec'+j;chunkKeys.push(k);keep.add(k);if(!await idbPut(k,{...await gzipRecords(list),bytes:list.reduce((n,p)=>n+records[p].length,0)}))return false;}
  const ok=await idbPut(key,{v:2,bins:binKeys,chunks:chunkKeys,bytes,savedAt:Date.now()});
  if(old?.v===2){const stale=[...(old.bins||[]),...(old.chunks||[])].filter(k=>k&&!keep.has(k));if(stale.length)await idbDel(stale);}
  return ok;
 }
 button.onclick=async()=>{button.disabled=true;try{if(env.showDirectoryPicker||typeof cache.choose==='function'){const filename=env.location?.protocol==='file:'?decodeURIComponent((env.location.pathname||'').split('/').pop()):null;folder=await cache.choose(identity,filename);await save();}else if(env.indexedDB){const ok=await saveIDB();label(ok?'Browser cache saved: '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)':'Browser cache unavailable');}}catch(e){if(e.name!=='AbortError')label(e.message);}finally{button.disabled=false;}};
 return {
  async read(path,load){
   if(waiting.has(path))await waiting.get(path);
   if(Object.hasOwn(records,path)){hits++;return JSON.parse(records[path]);}
   const value=await load();
   if(!excluded.has(path)&&(manifest.sizes?.[path]||0)<maxRec){const text=JSON.stringify(value),size=sizeOf(text);if(size<=maxRec&&bytes+size<=maxTotal){records[path]=text;bytes+=size;fresh.add(path);dirty=true;}else skipped++;}else skipped++;
   return value;
  },
  async finish(){
   if(downloads)await downloads;
   complete=true;
   let idbSaved=idbLoaded;
   if(env.indexedDB&&(dirty||!idbLoaded)&&Object.keys(records).length)idbSaved=await saveIDB();
   if(folder)try{await save();}catch(e){label('Cache not saved: '+e.message);}
   else if(idbSaved)label('HTML cache active · '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)');
   else label('Enable folder cache ('+Object.keys(records).length+' records ready)');
  },
  stats:()=>({hits,records:Object.keys(records).length,bytes,skipped,complete,reason}),
  reason:()=>startedEmpty?reason:'',
  has:path=>Object.hasOwn(records,path)||waiting.has(path)
 };
}
