import assert from 'node:assert/strict';
import test from 'node:test';
import {writeFile,mkdir} from 'node:fs/promises';
import {constants} from 'node:buffer';
import {stateRecords,encodeWebState,readWebState} from '../road_texture/ui/web-state.js';
import {buildWebHTMLBlob} from '../road_texture/ui/web-export.js';

function documentFor(html) {
 const scripts=new Map([...html.matchAll(/<script\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>[m[1],{textContent:m[2]}]));
 return {getElementById:id=>scripts.get(id)};
}
const basic=()=>({format:'road-agent-web',version:1,scene:{object:{children:[]}}});

test('bounded payload preserves arrays, long text, repeated assets and script-like user text',async()=>{
 const text='a'.repeat(4100)+'😀\u2028</script>\n\\"';
 const state={...basic(),floorImages:{first:text.repeat(30),second:text.repeat(30)},floorCatalog:{building:{floors:[{id:'floor_1',plan:{name:'</script><script>bad()</script>'}}]}},values:Array.from({length:15000},(_,i)=>i/3),mixed:[undefined,NaN,true,null,{nested:1},'hello'],empty:[]};
 Object.defineProperty(state,'private',{value:'not exported',enumerable:false});
 const records=[...stateRecords(state)];assert(records.every(line=>line.length<100000));assert(records.some(line=>line.startsWith('["r"')));
 const progress=[];const blob=await buildWebHTMLBlob(state,{},n=>progress.push(n)),html=await blob.text();
 assert.equal(blob.type,'text/html;charset=utf-8');assert(!html.includes('bad()</script>'));assert(!html.includes('READ_WEB_STATE'));assert(progress.at(-1)>0);
 assert.equal(blob.exportReport.htmlBytes,blob.size);assert(blob.exportReport.gzipBytes>0);assert(blob.exportReport.serializedCharsByCategory.floorImages>0);
 const restored=await readWebState(documentFor(html));assert.deepEqual(restored,JSON.parse(JSON.stringify(state)));assert.equal(restored.floorImages.first,restored.floorImages.second);
});

test('legacy JSON still loads and damaged payload parts fail explicitly',async()=>{
 const state=basic();assert.deepEqual(await readWebState(documentFor('<script id="road-scene">'+JSON.stringify(state)+'</script>')),state);
 const blob=await buildWebHTMLBlob(state,{}),doc=documentFor(await blob.text());
 const get=doc.getElementById;doc.getElementById=id=>id==='road-payload-0'?null:get(id);
 await assert.rejects(readWebState(doc),/incomplete.*payload part/);
});

test('payload restores own __proto__ keys without changing Object.prototype',async()=>{
 const state={...basic(),data:JSON.parse('{"__proto__":{"untrusted":"own"}}'),long:'z'.repeat(100000)};
 const html=await (await buildWebHTMLBlob(state,{})).text(),restored=await readWebState(documentFor(html));
 assert.equal(restored.data.__proto__.untrusted,'own');assert.equal({}.untrusted,undefined);
});

test('large repeated floor images stay compact without serializing the complete scene',async()=>{
 const image='data:image/png;base64,'+'ABCD'.repeat(Math.ceil((constants.MAX_STRING_LENGTH/456+1024)/4));
 assert(image.length*456>constants.MAX_STRING_LENGTH,'fixture exceeds this engine’s single-string limit');
 const state={...basic(),floorImages:Object.fromEntries(Array.from({length:456},(_,i)=>['floor_'+i,image]))};
 const original=JSON.stringify;
 JSON.stringify=function(value,...args){assert.ok(value!==state||typeof args[0]==='function','full-state traversal must be bounded');return original(value,...args);};
 let encoded;
 try{encoded=await encodeWebState(state);}finally{JSON.stringify=original;}
 assert(encoded.blocks.reduce((sum,s)=>sum+s.length,0)<100000,'repeated images stored once');
 const html='<script id="road-scene">'+JSON.stringify(encoded.header)+'</script>'+encoded.blocks.join('');
 const restored=await readWebState(documentFor(html));assert.equal(Object.keys(restored.floorImages).length,456);assert.equal(restored.floorImages.floor_455,image);
});

test('writes a cross-language fixture for the HTML project decoder',async()=>{
 const state={...basic(),longText:'x'.repeat(4095)+'😀'+'z'.repeat(20000),floorImages:{one:'data:image/png;base64,'+'ABCD'.repeat(20000)},floorCatalog:{villa:{available:true,floors:[{id:'floor_one',name:'أرضي 😀'}]}}};
 state.floorImages.two=state.floorImages.one;
 const directory=new URL('../.dev-workspace/web-state/',import.meta.url);await mkdir(directory,{recursive:true});
 await writeFile(new URL('records.html',directory),Buffer.from(await (await buildWebHTMLBlob(state,{})).arrayBuffer()));
 await writeFile(new URL('expected.json',directory),JSON.stringify(state));
});
