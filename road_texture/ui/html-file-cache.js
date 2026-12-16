// Embedded verbatim into portable HTML. Cache only ordinary state, never GPU objects.
export function createHTMLFileCache(options={}){
 const env=options.env||globalThis,limit=options.entryBytes??128*1048576,totalLimit=options.totalBytes??256*1048576;
 const names=['.road-agent-cache-0.bin','.road-agent-cache-1.bin'],magic='RTAHC002',headerBytes=44,chunkBytes=262144;
 const encoder=new TextEncoder(),decoder=new TextDecoder(),types={Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array};
 const sha256=bytes=>{const u=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes.buffer||bytes,bytes.byteOffset||0,bytes.byteLength);const K=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];const H=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225];const l=u.length,p=(l+9+63)&~63,b=new Uint8Array(p),dv=new DataView(b.buffer),w=new Uint32Array(64);b.set(u);b[l]=128;dv.setUint32(p-8,Math.floor(l/536870912));dv.setUint32(p-4,(l<<3)>>>0);const R=(x,n)=>(x>>>n)|(x<<(32-n));for(let i=0;i<p;i+=64){for(let j=0;j<16;j++)w[j]=dv.getUint32(i+j*4);for(let j=16;j<64;j++){const s0=R(w[j-15],7)^R(w[j-15],18)^(w[j-15]>>>3),s1=R(w[j-2],17)^R(w[j-2],19)^(w[j-2]>>>10);w[j]=(w[j-16]+s0+w[j-7]+s1)>>>0;}let [a,bb,c,d,e,f,g,h]=H;for(let j=0;j<64;j++){const S1=R(e,6)^R(e,11)^R(e,25),ch=(e&f)^(~e&g),t1=(h+S1+ch+K[j]+w[j])>>>0,S0=R(a,2)^R(a,13)^R(a,22),maj=(a&bb)^(a&c)^(bb&c),t2=(S0+maj)>>>0;h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=bb;bb=a;a=(t1+t2)>>>0;}H[0]=(H[0]+a)>>>0;H[1]=(H[1]+bb)>>>0;H[2]=(H[2]+c)>>>0;H[3]=(H[3]+d)>>>0;H[4]=(H[4]+e)>>>0;H[5]=(H[5]+f)>>>0;H[6]=(H[6]+g)>>>0;H[7]=(H[7]+h)>>>0;}const out=new Uint8Array(32),odv=new DataView(out.buffer);H.forEach((v,i)=>odv.setUint32(i*4,v));return out;};
 const digest=async bytes=>env.crypto?.subtle?.digest?new Uint8Array(await env.crypto.subtle.digest('SHA-256',bytes)):sha256(bytes);
 const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 async function checksums(buffer){const hashes=[];for(let at=0;at<buffer.byteLength;at+=chunkBytes)hashes.push(hex(await digest(new Uint8Array(buffer,at,Math.min(chunkBytes,buffer.byteLength-at)))));return hashes;}
 async function pack(value,key){
  const marker='__rta_cache_'+(env.crypto?.randomUUID?.()||String(Math.random()).slice(2)),buffers=[],seen=new Map();let rawBytes=0;
  const remember=buffer=>{if(seen.has(buffer))return seen.get(buffer);const index=buffers.length;rawBytes+=buffer.byteLength;if(rawBytes>limit)throw new Error('Scene exceeds the cache size limit.');buffers.push(buffer);seen.set(buffer,index);return index;};
  const json=JSON.stringify(value,(k,v)=>{
   if(typeof v==='string'&&v.length>4096){if(v.length>limit)throw new Error('Scene exceeds the cache size limit.');const bytes=encoder.encode(v);return {[marker]:[remember(bytes.buffer),'String',0,bytes.byteLength]};}
   if(ArrayBuffer.isView(v)){if(!types[v.constructor.name])throw new Error('Unsupported cached buffer.');return {[marker]:[remember(v.buffer),v.constructor.name,v.byteOffset,v.length]};}
   if(v instanceof ArrayBuffer)return {[marker]:[remember(v),'ArrayBuffer',0,v.byteLength]};
   if(Array.isArray(v)&&v.length>256&&v.every(n=>typeof n==='number'&&Number.isFinite(n))){const array=new Float64Array(v);return {[marker]:[remember(array.buffer),'Array',0,v.length]};}
   return v;
  });
  const hashes=[];for(const buffer of buffers)hashes.push(await checksums(buffer));
  const meta=encoder.encode(JSON.stringify({version:2,key,savedAt:Date.now(),marker,value:json,buffers:buffers.map(b=>b.byteLength),checksums:hashes}));
  if(meta.byteLength>16*1048576||headerBytes+meta.byteLength+rawBytes>limit)throw new Error('Scene exceeds the cache size limit.');
  const header=new Uint8Array(headerBytes);header.set(encoder.encode(magic));new DataView(header.buffer).setUint32(8,meta.byteLength,true);header.set(await digest(meta),12);
  return new Blob([header,meta,...buffers],{type:'application/octet-stream'});
 }
 async function metadata(blob){
  if(blob.size<headerBytes||blob.size>limit)throw new Error('Invalid cache size.');
  const head=await blob.slice(0,headerBytes).arrayBuffer();if(decoder.decode(new Uint8Array(head,0,8))!==magic)throw new Error('Unknown cache version.');
  const metaLength=new DataView(head).getUint32(8,true);if(metaLength<1||metaLength>16*1048576||headerBytes+metaLength>blob.size)throw new Error('Invalid cache header.');
  const bytes=new Uint8Array(await blob.slice(headerBytes,headerBytes+metaLength).arrayBuffer()),actual=await digest(bytes),expected=new Uint8Array(head,12,32);
  if(actual.some((v,i)=>v!==expected[i]))throw new Error('Corrupted cache metadata.');
  return {meta:JSON.parse(decoder.decode(bytes)),offset:headerBytes+metaLength};
 }
 async function unpack(blob,key){
  const parsed=await metadata(blob),meta=parsed.meta;
  if(meta.version!==2||meta.key!==key||typeof meta.marker!=='string'||!Array.isArray(meta.buffers)||!Array.isArray(meta.checksums)||meta.checksums.length!==meta.buffers.length||typeof meta.value!=='string')throw new Error('Stale cache.');
  let offset=parsed.offset;const buffers=[];
  for(let index=0;index<meta.buffers.length;index++){
   const length=meta.buffers[index],expected=meta.checksums[index];if(!Number.isSafeInteger(length)||length<0||offset+length>blob.size||!Array.isArray(expected)||expected.length!==Math.ceil(length/chunkBytes))throw new Error('Incomplete cache.');
   const buffer=await blob.slice(offset,offset+length).arrayBuffer(),actual=await checksums(buffer);if(actual.some((v,i)=>v!==expected[i]))throw new Error('Corrupted cache buffer.');buffers.push(buffer);offset+=length;
  }
  if(offset!==blob.size)throw new Error('Invalid cache tail.');
  return JSON.parse(meta.value,(k,v)=>{
   if(!v||typeof v!=='object'||Object.keys(v).length!==1||!Object.hasOwn(v,meta.marker))return v;
   const ref=v[meta.marker];if(!Array.isArray(ref)||ref.length!==4)throw new Error('Invalid buffer reference.');const [index,type,start,length]=ref,buffer=buffers[index];
   if(!buffer||!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||start<0||length<0)throw new Error('Invalid buffer bounds.');
   if(type==='String'){if(start||length!==buffer.byteLength)throw new Error('Invalid cached string.');return decoder.decode(buffer);}
   if(type==='ArrayBuffer'){if(start||length!==buffer.byteLength)throw new Error('Invalid raw buffer.');return buffer;}
   const Type=type==='Array'?Float64Array:types[type];if(!Type||start%Type.BYTES_PER_ELEMENT||start+length*Type.BYTES_PER_ELEMENT>buffer.byteLength)throw new Error('Invalid typed buffer.');
   const array=new Type(buffer,start,length);return type==='Array'?Array.from(array):array;
  });
 }
 async function entries(folder){const result=[];for(const name of names){try{const handle=await folder.getFileHandle(name),file=await handle.getFile();result.push({name,handle,file,size:file.size,time:file.lastModified||0});}catch(e){if(e.name!=='NotFoundError')throw e;}}return result;}
 async function locked(work){return env.navigator?.locks?.request?env.navigator.locks.request('road-agent-html-file-cache-v2',work):work();}
 async function read(folder,key){if(!folder)return null;try{return await locked(async()=>{for(const entry of await entries(folder)){try{const value=await unpack(entry.file,key);return value;}catch{}}return null;});}catch{return null;}}
 async function write(folder,key,value){if(!folder)return {saved:false,reason:'Choose a cache folder first.'};let blob;try{blob=await pack(value,key);if(blob.size>totalLimit)throw new Error('Scene exceeds the total cache size limit.');}catch(e){return {saved:false,reason:e.message};}
  try{return await locked(async()=>{
   const old=await entries(folder);let target;for(const entry of old){try{if((await metadata(entry.file)).meta.key===key){target=entry.name;break;}}catch{}}
   if(!target)target=names.find(n=>!old.some(e=>e.name===n));if(!target)target=old.sort((a,b)=>a.time-b.time||a.name.localeCompare(b.name))[0].name;
   for(const entry of old)if(entry.name!==target&&(entry.size+blob.size>totalLimit||entry.size>limit))await folder.removeEntry(entry.name);
   const handle=await folder.getFileHandle(target,{create:true}),writer=await handle.createWritable();try{await writer.write(blob);await writer.close();}catch(e){try{await writer.abort();}catch{}throw e;}
   return {saved:true,name:target,bytes:blob.size};
  });}catch(e){return {saved:false,reason:'Cache could not be written: '+e.message};}
 }
 // Only the directory permission handle is stored in IndexedDB, never scene data.
 async function handleStore(identity,value){
  if(!env.indexedDB)return null;try{const db=await new Promise((resolve,reject)=>{const r=env.indexedDB.open('road-agent-html-cache-folders',1);r.onupgradeneeded=()=>r.result.createObjectStore('folders');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   return await new Promise((resolve,reject)=>{const tx=db.transaction('folders',value?'readwrite':'readonly'),r=value?tx.objectStore('folders').put(value,identity):tx.objectStore('folders').get(identity);let result=null;r.onsuccess=()=>result=r.result;r.onerror=()=>reject(r.error);tx.oncomplete=()=>{db.close();resolve(result);};tx.onabort=()=>{db.close();reject(tx.error);};});
  }catch{return null;}
 }
 async function permission(folder){try{return await folder.queryPermission({mode:'readwrite'})==='granted';}catch{return false;}}
 async function choose(identity,filename){
  if(!env.showDirectoryPicker)throw new Error('Use Chrome or Edge to choose the HTML cache folder.');
  const folder=await env.showDirectoryPicker({id:'road-html-cache',mode:'readwrite'});
  if(!await permission(folder)&&await folder.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Allow access to store the two cache files.');
  if(filename)await folder.getFileHandle(filename);await handleStore(identity,folder);return folder;
 }
 async function restore(identity){const folder=await handleStore(identity);return folder&&await permission(folder)?folder:null;}
 return {pack,unpack,read,write,choose,restore,entries,names,limit,totalLimit};
}

// No imports or closures: the exporter can embed this function verbatim.
export async function readCachedWebState(doc,decode,options={}){
 const env=options.env||globalThis,cache=options.cache||CREATE_HTML_FILE_CACHE({env}),identity=(env.location?.origin||'')+(env.location?.pathname||'');
 const text=id=>doc.getElementById(id)?.textContent||'';
 // The progressive folder loader owns its resource cache and permission button; also honor explicit htmlCache === false opt-out.
 let headerMeta={};
 try{headerMeta=JSON.parse(text('road-scene'))||{};if(headerMeta.progressivePackage||headerMeta.htmlCache===false)return decode(doc);}catch{}
 let folder=null,key=null,result=null,hit=false,cacheMessage='Enable HTML cache';try{folder=await cache.restore(identity);}catch{}
 const status=message=>{const el=doc.getElementById('status');if(el)el.textContent=message;};
 const idbOpen=()=>{if(!env.indexedDB)return Promise.resolve(null);return new Promise(resolve=>{try{const r=env.indexedDB.open('road-agent-html-auto-cache',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('scenes'))r.result.createObjectStore('scenes');};r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>resolve(null);}catch{resolve(null);}});};
 const idbGet=async k=>{const db=await idbOpen();if(!db)return null;return new Promise(resolve=>{try{const tx=db.transaction('scenes','readonly'),req=tx.objectStore('scenes').get(k);let out=null;req.onsuccess=()=>out=req.result||null;req.onerror=()=>resolve(null);tx.oncomplete=()=>{db.close();resolve(out);};tx.onabort=()=>{db.close();resolve(null);};}catch{try{db.close();}catch{}resolve(null);}});};
 const idbPut=async(k,v)=>{const db=await idbOpen();if(!db)return false;return new Promise(resolve=>{try{const tx=db.transaction('scenes','readwrite');tx.objectStore('scenes').put(v,k);tx.oncomplete=()=>{db.close();resolve(true);};tx.onabort=tx.onerror=()=>{db.close();resolve(false);};}catch{try{db.close();}catch{}resolve(false);}});};
 async function fingerprint(){
  const header=JSON.parse(text('road-scene')),config=(()=>{try{return JSON.parse(text('road-project-data'));}catch{return {};}})();
  // Hash bounded script chunks individually so changes invalidate even a same-name file.
  const nodes=[doc.getElementById('road-scene'),doc.getElementById('road-libraries')];
  for(let i=0;i<(header.storage?.parts||0);i++)nodes.push(doc.getElementById('road-payload-'+i));
  const hashes=[];for(const node of nodes){if(!node)throw new Error('Incomplete HTML payload.');const source=node.textContent;for(let at=0;at<source.length;at+=262144){const bytes=new TextEncoder().encode(source.slice(at,at+262144));hashes.push(Array.from(new Uint8Array(await env.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''));}}
  // Bump the decoded-state version whenever mesh/image unpacking changes.
  const seed=new TextEncoder().encode('rta-html-cache-v2-decoded-state-v1|'+(config.scene_revision||0)+'|'+hashes.join('|'));
  return Array.from(new Uint8Array(await env.crypto.subtle.digest('SHA-256',seed)),b=>b.toString(16).padStart(2,'0')).join('');
 }
 const needFingerprint=!!folder||!!env.indexedDB;
 try{
  if(needFingerprint){
   key=await fingerprint();
   if(folder){status('Reading HTML cache…');result=await cache.read(folder,key);hit=!!result;}
   if(!result&&env.indexedDB&&typeof cache.unpack==='function'){
    const entry=await idbGet(identity);
    if(entry?.key===key&&entry.blob){status('Reading browser cache…');try{result=await cache.unpack(entry.blob,key);hit=!!result;}catch{result=null;}}
   }
  }
 }catch{key=null;cacheMessage='HTML cache unavailable · scene opened normally';}
 if(hit)cacheMessage='HTML cache loaded';
 if(!result){
  status('Opening scene…');result=await decode(doc);
  if(folder&&key){status('Saving HTML cache…');try{const saved=await cache.write(folder,key,result);cacheMessage=saved?.saved?'HTML cache saved · two files maximum':'Cache not saved: '+(saved?.reason||'Storage unavailable.');}catch(e){cacheMessage='Cache not saved: '+e.message;}}
  if(env.indexedDB&&key&&typeof cache.pack==='function'){try{const blob=await cache.pack(result,key);if(await idbPut(identity,{key,blob,savedAt:Date.now()})&&!folder)cacheMessage='HTML cache active';}catch{}}
 }
 // Loading always succeeds without cache permission; the folder choice needs a click.
 if(env.showDirectoryPicker){
  const button=doc.createElement('button');button.type='button';button.dataset.roadInternal='';button.textContent=cacheMessage;button.title='Choose the folder containing this HTML. Only two Road Agent cache files are retained, with a bounded total size; baked light files (Baked ERT) go in a folder of their own beside them.';
  button.onclick=async()=>{button.disabled=true;try{const filename=options.filename||(env.location?.protocol==='file:'?decodeURIComponent((env.location.pathname||'').split('/').pop()):null);folder=await cache.choose(identity,filename);key=await fingerprint();const fresh=await decode(doc);const saved=await cache.write(folder,key,fresh);button.textContent=saved.saved?'HTML cache saved · two files maximum':saved.reason;}catch(e){if(e.name!=='AbortError')button.textContent=e.message;}finally{button.disabled=false;}};
  (doc.querySelector?.('footer')||doc.body).append(button);
 }
 return result;
}
