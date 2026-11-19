import test from 'node:test';
import assert from 'node:assert/strict';
import {writeOriginal,selectOriginalHTML,finishOriginalLink} from '../road_texture/ui/html-project-api.js';

test('original browser file handle writes the updated HTML and reports permission/write failures',async()=>{
 const saved={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch};let permission='granted',written='',closed=0,aborted=0,fail=false;
 const handle={queryPermission:async({mode})=>{assert.equal(mode,'readwrite');return permission;},requestPermission:async()=>permission,createWritable:async()=>({write:async blob=>{if(fail)throw new Error('disk full');written=await blob.text();},close:async()=>closed++,abort:async()=>aborted++})};
 globalThis.indexedDB={open(){
  const db={createObjectStore(){},close(){},transaction(){
   return {objectStore(){return {get(){const r={result:handle};queueMicrotask(()=>r.onsuccess());return r;}};}};
  }};
  const request={result:db};queueMicrotask(()=>request.onsuccess());return request;
 }};
 globalThis.fetch=async url=>{assert.match(url,/\/api\/html-projects\/test\/document/);return new Response('<html>saved original</html>',{status:200,headers:{'Content-Type':'text/html'}});};
 try{assert.equal(await writeOriginal({id:'test'}),true);assert.equal(written,'<html>saved original</html>');assert.equal(closed,1);permission='denied';await assert.rejects(writeOriginal({id:'test'}),/Allow write access/);assert.equal(closed,1);permission='granted';fail=true;await assert.rejects(writeOriginal({id:'test'}),/disk full/);assert.equal(aborted,1);}finally{for(const [name,value] of Object.entries(saved)){if(value===undefined)delete globalThis[name];else globalThis[name]=value;}}
});


test('link selection falls back to desktop picker when embedded browser denies write access',async()=>{
 const saved={window:globalThis.window,fetch:globalThis.fetch};let calls=0,message='';
 globalThis.window={showOpenFilePicker:async()=>[{requestPermission:async()=> 'denied'}]};
 globalThis.fetch=async url=>{if(url==='/api/html-projects/native-picker')return Response.json({available:false});calls++;assert.equal(url,'/api/html-projects/pick-original');return Response.json({selection:'chosen-on-desktop',name:'villa.html',html:'source'});};
 try{
  const result=await selectOriginalHTML(t=>message=t);assert.equal(result.selection,'chosen-on-desktop');assert.equal(result.handle,undefined);assert.match(message,/desktop file window/);assert.equal(calls,1);
  globalThis.window.showOpenFilePicker=async()=>{throw Object.assign(new Error('cancelled'),{name:'AbortError'});};
  assert.equal(await selectOriginalHTML(),null);assert.equal(calls,1);
  globalThis.window.showOpenFilePicker=async()=>{throw Object.assign(new Error('blocked'),{name:'SecurityError'});};
  assert.equal((await selectOriginalHTML()).selection,'chosen-on-desktop');assert.equal(calls,2);
  globalThis.fetch=async()=>Response.json({cancelled:true});assert.equal(await selectOriginalHTML(),null);
 }finally{for(const [k,v] of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
});

test('writable browser selection keeps its original handle without using desktop fallback',async()=>{
 const saved=globalThis.window;const handle={requestPermission:async()=> 'granted',getFile:async()=>({name:'villa.html',text:async()=> 'original'})};globalThis.window={showOpenFilePicker:async()=>[handle]};
 try{assert.deepEqual(await selectOriginalHTML(),{html:'original',name:'villa.html',handle});}finally{if(saved===undefined)delete globalThis.window;else globalThis.window=saved;}
});


test('a saved project still opens when original-file synchronization fails, and can retry',async()=>{
 const saved={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch};const handles=new Map();let fail=true,written='',opened=false;
 const handle={queryPermission:async()=> 'granted',createWritable:async()=>({write:async b=>written=await b.text(),close:async()=>{},abort:async()=>{}})};
 globalThis.indexedDB={open(){const db={close(){},transaction(){return {objectStore(){return {get(id){const r={result:handles.get(id)};queueMicrotask(()=>r.onsuccess());return r;},put(value,id){handles.set(id,value);const r={};queueMicrotask(()=>r.onsuccess());return r;}};}};}};const r={result:db};queueMicrotask(()=>r.onsuccess());return r;}};
 globalThis.fetch=async()=>{assert.equal(opened,true,'Toolkit must open before the original download starts');if(fail)throw new TypeError('Failed to fetch');return new Response('retry saved HTML');};
 try{
  const result=await finishOriginalLink({id:'saved',name:'Large scene'},handle,()=>{},async p=>{assert.equal(p.id,'saved');opened=true;});
  assert.equal(result.id,'saved');assert.match(result.original_write_error,/Project opened.*original HTML could not be updated/);assert.match(result.original_write_error,/Retry Update UI/);assert.equal(handles.get('saved'),handle);
  fail=false;assert.equal(await writeOriginal(result),true);assert.equal(written,'retry saved HTML');
 }finally{for(const [k,v] of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
});

test('large original HTML streams directly into the file writer',async()=>{
 const saved={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch};let chunks=0,bytes=0,closed=false;
 const writer=new WritableStream({write(chunk){chunks++;bytes+=chunk.byteLength;},close(){closed=true;}}),handle={queryPermission:async()=> 'granted',createWritable:async()=>writer};
 globalThis.indexedDB={open(){const db={close(){},transaction(){return {objectStore(){return {get(){const r={result:handle};queueMicrotask(()=>r.onsuccess());return r;}};}};}};const r={result:db};queueMicrotask(()=>r.onsuccess());return r;}};
 globalThis.fetch=async()=>({ok:true,body:new ReadableStream({start(c){for(let i=0;i<4;i++)c.enqueue(new Uint8Array(1024));c.close();}}),blob(){throw new Error('must not buffer whole HTML');}});
 try{assert.equal(await writeOriginal({id:'stream'}),true);assert.equal(chunks,4);assert.equal(bytes,4096);assert.equal(closed,true);}finally{for(const [k,v] of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
});

test('with the desktop window on this computer, linking opens only that window',async()=>{
 const saved={window:globalThis.window,fetch:globalThis.fetch};const asked=[];let browserPicker=0;
 globalThis.window={showOpenFilePicker:async()=>{browserPicker++;return [];}};
 globalThis.fetch=async url=>{asked.push(url);return Response.json(url.endsWith('native-picker')?{available:true}:{selection:'one-pick',name:'villa.html'});};
 try{
  const {selectOriginalHTML:select}=await import('../road_texture/ui/html-project-api.js?one-window');
  const result=await select();assert.equal(result.selection,'one-pick');assert.equal(browserPicker,0,'no second (browser) picker');
  assert.deepEqual(asked,['/api/html-projects/native-picker','/api/html-projects/pick-original']);
 }finally{for(const [k,v] of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
});
