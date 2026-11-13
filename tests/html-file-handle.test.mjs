import test from 'node:test';
import assert from 'node:assert/strict';
import {writeOriginal,selectOriginalHTML} from '../road_texture/ui/html-project-api.js';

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
 globalThis.fetch=async url=>{calls++;assert.equal(url,'/api/html-projects/pick-original');return Response.json({selection:'chosen-on-desktop',name:'villa.html',html:'source'});};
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
