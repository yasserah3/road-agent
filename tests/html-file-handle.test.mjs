import test from 'node:test';
import assert from 'node:assert/strict';
import {writeOriginal} from '../road_texture/ui/html-project-api.js';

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
