import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createHTMLFileCache,readCachedWebState} from '../road_texture/ui/html-file-cache.js';

function fakeFolder(){
 const files=new Map(),deleted=[];let stamp=1,fail=false;
 return {files,deleted,fail:()=>fail=true,queryPermission:async()=> 'granted',getFileHandle:async(name,options={})=>{
  if(!files.has(name)&&!options.create)throw Object.assign(new Error('missing'),{name:'NotFoundError'});
  return {getFile:async()=>{if(!files.has(name))throw Object.assign(new Error('missing'),{name:'NotFoundError'});return files.get(name);},createWritable:async()=>{
   let data;return {write:async value=>{if(fail){fail=false;throw new Error('quota');}data=value;},close:async()=>files.set(name,new File([data],name,{lastModified:stamp++})),abort:async()=>{}};
  }};
 },removeEntry:async name=>{assert.match(name,/^\.road-agent-cache-[01]\.bin$/);deleted.push(name);files.delete(name);}};
}
const scene=n=>({format:'road-agent-web',version:1,scene:{object:{name:'Scene '+n},attributes:{position:new Float32Array([n,2,3]),index:new Uint16Array([0,1,2])},large:Array.from({length:300},(_,i)=>i*.25)}});
const factory=options=>createHTMLFileCache({env:{crypto:webcrypto},...options});

test('binary cache restores arrays, typed buffer ranges and shared raw buffers exactly',async()=>{
 const cache=factory(),original=scene(1),shared=new Float32Array([1,2,3,4]);original.texture='data:image/png;base64,'+'A'.repeat(10000);original.shared=shared.buffer;original.view=shared.subarray(1,3);
 const blob=await cache.pack(original,'source');const read=await cache.unpack(blob,'source');assert.deepEqual(read,original);assert.ok(read.scene.attributes.position instanceof Float32Array);assert.ok(Array.isArray(read.scene.large));assert.equal(read.view.buffer,read.shared);assert.equal(read.view.byteOffset,4);
 await assert.rejects(cache.unpack(blob,'different-source'),/Stale/);await assert.rejects(cache.unpack(new Blob(['corrupted']),'source'),/size/);
 const bytes=new Uint8Array(await blob.arrayBuffer());bytes[0]=0;await assert.rejects(cache.unpack(new Blob([bytes]),'source'),/version/);
});

test('metadata and raw payload corruption reject the cache and allow a clean reload',async()=>{
 const cache=factory(),folder=fakeFolder(),blob=await cache.pack(scene(3),'source');
 const raw=new Uint8Array(await blob.arrayBuffer());raw[raw.length-1]^=1;await assert.rejects(cache.unpack(new Blob([raw]),'source'),/Corrupted/);
 const metadata=new Uint8Array(await blob.arrayBuffer());metadata[60]^=1;await assert.rejects(cache.unpack(new Blob([metadata]),'source'),/metadata/);
 folder.files.set(cache.names[0],new File([raw],cache.names[0]));assert.equal(await cache.read(folder,'source'),null);
});

test('only two visible cache files remain and FIFO replacement never touches other files',async()=>{
 const folder=fakeFolder(),cache=factory();folder.files.set('my-building.html',new File(['original'],'my-building.html'));
 for(const key of ['one','two','three'])assert.equal((await cache.write(folder,key,scene(key.length))).saved,true);
 assert.equal((await cache.entries(folder)).length,2);assert.equal(folder.files.size,3);assert.equal(await cache.read(folder,'one'),null);assert.ok(await cache.read(folder,'two'));assert.ok(await cache.read(folder,'three'));assert.equal(await folder.files.get('my-building.html').text(),'original');
 assert.equal((await cache.write(folder,'three',scene(4))).saved,true);assert.ok(await cache.read(folder,'two'));assert.equal((await cache.entries(folder)).length,2);
});

test('per-file and total byte budgets are enforced and failed writes preserve a usable old entry',async()=>{
 const folder=fakeFolder(),cache=factory({entryBytes:10000,totalBytes:5000});
 assert.equal((await cache.write(folder,'a',scene(1))).saved,true);assert.equal((await cache.write(folder,'b',scene(2))).saved,true);assert.ok((await cache.entries(folder)).reduce((n,e)=>n+e.size,0)<=5000);
 assert.equal((await cache.write(folder,'huge',{...scene(1),padding:'x'.repeat(20000)})).saved,false);assert.ok(folder.files.size<=2);
 assert.equal((await factory({totalBytes:200}).write(fakeFolder(),'total',scene(1))).saved,false);
 const safe=fakeFolder(),full=factory();await full.write(safe,'old',scene(1));safe.fail();assert.equal((await full.write(safe,'new',scene(2))).saved,false);assert.ok(await full.read(safe,'old'));
});

test('cache permission and storage failures never block scene loading or show enabled status',async()=>{
 const nodes=new Map([['road-scene',{textContent:'{}'}],['road-libraries',{textContent:'{}'}]]),buttons=[],env={crypto:webcrypto,showDirectoryPicker:()=>{},location:{origin:'http://localhost',pathname:'/scene.html'}},doc={getElementById:id=>nodes.get(id),createElement:()=>({dataset:{}}),body:{append:b=>buttons.push(b)}};
 let count=0;const decode=async()=>{count++;return scene(count);};
 const restoreThrows={restore:async()=>{throw new Error('denied');}};assert.ok(await readCachedWebState(doc,decode,{env,cache:restoreThrows}));assert.equal(buttons.at(-1).textContent,'Enable HTML cache');
 const writeThrows={restore:async()=>fakeFolder(),read:async()=>null,write:async()=>{throw new Error('quota');}};assert.ok(await readCachedWebState(doc,decode,{env,cache:writeThrows}));assert.match(buttons.at(-1).textContent,/not saved: quota/);
 const oversized={...writeThrows,write:async()=>({saved:false,reason:'Scene exceeds the cache size limit.'})};assert.ok(await readCachedWebState(doc,decode,{env,cache:oversized}));assert.match(buttons.at(-1).textContent,/not saved: Scene exceeds/);
});

test('runtime reuses decoded state, invalidates source changes and re-decodes when enabling a folder',async()=>{
 const folder=fakeFolder(),cache=factory(),nodes=new Map([['road-scene',{textContent:JSON.stringify({format:'road-agent-web',n:1})}],['road-libraries',{textContent:'{}'}]]),buttons=[];
 const doc={getElementById:id=>nodes.get(id),createElement:()=>({dataset:{}}),querySelector:()=>({append:b=>buttons.push(b)})};
 cache.restore=async()=>folder;cache.choose=async()=>folder;let decodes=0;const decode=async()=>{decodes++;return scene(JSON.parse(nodes.get('road-scene').textContent).n);};
 const env={crypto:webcrypto,location:{origin:'http://localhost',pathname:'/scene.html',protocol:'http:'},showDirectoryPicker:async()=>folder};
 assert.equal((await readCachedWebState(doc,decode,{env,cache})).scene.object.name,'Scene 1');assert.equal(decodes,1);
 assert.equal((await readCachedWebState(doc,decode,{env,cache})).scene.object.name,'Scene 1');assert.equal(decodes,1);assert.equal(buttons.at(-1).textContent,'HTML cache loaded');
 nodes.get('road-scene').textContent=JSON.stringify({format:'road-agent-web',n:2});await buttons.at(-1).onclick();assert.equal(decodes,2);assert.match(buttons.at(-1).textContent,/cache saved/);
 await readCachedWebState(doc,decode,{env,cache});assert.equal(decodes,2);assert.ok((await cache.entries(folder)).length<=2);
});
